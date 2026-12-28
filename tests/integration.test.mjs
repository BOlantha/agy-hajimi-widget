import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildInjectScript,
  evalOnTarget,
  selectInjectedTargets,
  syncOnce,
} from '../sidecars/widget/main.mjs';
import { StateStore } from '../sidecars/widget/state-store.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8v9sAAAAASUVORK5CYII=';
const FIXED_RESET = Date.now() + 3600_000;
const SESSION_ID = 'abcdef12-3456-7890-abcd-ef1234567890';
const PLUGIN_VERSION = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8')).version;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}
async function waitFor(fn, label, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}${lastError ? ': ' + lastError.message : ''}`);
}
async function getTargets(port) {
  return (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
}
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
  } else {
    try { child.kill('SIGKILL'); } catch {}
  }
}
function quota(fiveHourRaw, remaining = 65) {
  return {
    remainingRaw: remaining,
    remainingPct: remaining.toFixed(1) + '%',
    usedTodayRaw: 12.3,
    usedTodayPct: '12.3%',
    daily7: [{ label: '12-28', spent: 12.3, hasData: true }],
    weeklySampledAt: Date.now() - 60_000,
    weeklySource: 'sample',
    fiveHourRaw,
    fiveHourPct: fiveHourRaw.toFixed(1) + '%',
    fiveHourResetMs: FIXED_RESET,
    fiveHourSource: 'live',
    fiveHourSampledAt: Date.now(),
    account: 'demo@example.com',
    accountLabel: 'demo@example.com',
    activeAccount: 'demo@example.com',
    fiveHourAccount: 'demo@example.com',
    requestedAccount: 'auto',
    accountFallback: false,
    model: 'gemini-test',
    modelLabel: 'Gemini Test',
    requestedModel: 'auto',
    modelFallback: false,
    models: [{ id: 'gemini-test', label: 'Gemini Test', remainingPct: fiveHourRaw.toFixed(1) + '%', resetMs: FIXED_RESET }],
    accounts: [{ id: 'demo@example.com', label: 'demo@example.com', latestAt: Date.now() - 60_000 }],
    warnings: [],
    freshness: { weeklyAgeMs: 60_000, weeklyStale: false, fiveHourAgeMs: 0, fiveHourStale: false },
  };
}

test('on-demand renderer protocol 3, per-session tokens, waits, drafts and single-writer store', { timeout: 120_000 }, async (t) => {
  const edge = EDGE_PATHS.find((candidate) => fs.existsSync(candidate));
  if (!edge) {
    t.skip('Microsoft Edge is not installed');
    return;
  }
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-e2e-v2-'));
  const profileDir = path.join(tempRoot, 'edge-profile');
  const dataDir = path.join(tempRoot, 'widget-data');
  const debugPort = await freePort();
  const pagePort = await freePort();
  const pageUrl = `http://127.0.0.1:${pagePort}/c/${SESSION_ID}`;
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><meta charset="utf-8"><title>Hajimi E2E - Antigravity</title></head><body><main id="app">integration target</main></body></html>');
  });
  await new Promise((resolve) => server.listen(pagePort, '127.0.0.1', resolve));
  const child = spawn(edge, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-extensions', '--remote-allow-origins=*',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profileDir}`, pageUrl,
  ], { stdio: 'ignore', windowsHide: true });
  t.after(async () => {
    killTree(child);
    await new Promise((resolve) => server.close(resolve));
    await sleep(300);
    try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  });

  const findPage = async () => (await getTargets(debugPort)).find((target) =>
    target.type === 'page' &&
    String(target.url || '').startsWith(`http://127.0.0.1:${pagePort}/`) &&
    /antigravity/i.test(String(target.title || ''))
  );
  const page = await waitFor(findPage, 'Edge test page', 20_000);
  const allowedOrigins = [`http://127.0.0.1:${pagePort}`];
  assert.equal(selectInjectedTargets([page], allowedOrigins).length, 1);
  const evalPage = (expression) =>
    evalOnTarget(page.webSocketDebuggerUrl, expression).catch((error) => {
      console.error('EVAL_FAILED:', expression.replace(/\s+/g, ' ').slice(0, 140));
      throw error;
    });
  await waitFor(async () => (await evalPage('document.readyState')) === 'complete', 'page ready');

  const maliciousName = '<img id="role-xss" src=x onerror="window.__roleXss=1">';
  const store = new StateStore({ dataDir });
  const seed = store.applyOps([
    { id: 'seed-settings', type: 'settings.patch', changes: { width: 196, quotes: ['hello quote'] } },
    { id: 'seed-role', type: 'resources.add', resource: { id: 'r_demo', name: maliciousName, kind: 'role', dataUri: TINY_PNG } },
  ]);
  assert.deepEqual(seed.map((r) => r.ok), [true, true]);
  const states = new Map();
  let quotaNow = quota(80);
  const sync = (extra = {}) => syncOnce({
    port: debugPort, quota: quotaNow, store, targetStates: states, allowedOrigins, ...extra,
  });

  // Injection itself carries no asset base64; assets are requested via the outbox.
  const injectedScript = buildInjectScript({ quota: quotaNow, bootstrap: store.getStateBundle(), version: PLUGIN_VERSION, force: false });
  assert.equal(injectedScript.includes(TINY_PNG.split(',')[1]), false);
  assert.ok(Buffer.byteLength(injectedScript) < 380_000);
  assert.equal(await sync(), 1);
  assert.equal(await sync(), 0, 'asset request round-trip');

  const initial = JSON.parse(await evalPage(`JSON.stringify({
    root: Boolean(document.getElementById('__hajimi_floating_widget__')),
    title: document.querySelector('#hj-title')?.textContent,
    big: document.querySelector('#hj-big')?.textContent,
    version: document.querySelector('.hj-ver')?.textContent,
    protocol: window.__hajimi_widget_protocol__,
    bridge: typeof window.__hajimiWidgetBridge__?.onHostTick,
    reply: typeof window.__hajimiWidgetBridge__?.onHostReply,
    width: document.querySelector('#hj-img')?.style.width,
    img: (document.querySelector('#hj-img')?.src || '').slice(0, 22),
    debug: window.__hajimi_widget_snapshot__()
  })`));
  assert.equal(initial.root, true);
  assert.equal(initial.title, 'Gemini 周额度');
  assert.equal(initial.big, '65.0%');
  assert.ok(String(initial.version || '').startsWith('v' + PLUGIN_VERSION));
  assert.equal(initial.protocol, 3);
  assert.equal(initial.bridge, 'function');
  assert.equal(initial.reply, 'function');
  assert.equal(initial.width, '196px');
  assert.equal(initial.img, 'data:image/png;base64,');
  assert.equal(initial.debug.resources, 1);

  // Match dsh-whale-widget motion: indigo 10-stop marquee (1.5–4.5s random
  // duration), weight 800, 300ms-open + 700ms cubic-out number roll.
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  const motion = JSON.parse(await evalPage(`(() => {
    const big = document.querySelector('#hj-big');
    const cs = getComputedStyle(big);
    return JSON.stringify({
      duration: big.style.animationDuration,
      weight: cs.fontWeight,
      background: cs.backgroundImage,
      open: document.querySelector('#hj-thought').classList.contains('open')
    });
  })()`));
  assert.equal(motion.open, true);
  assert.equal(motion.weight, '800');
  assert.match(motion.background, /rgb\(32, 49, 112\)/);
  const marqueeMs = Number.parseInt(motion.duration, 10);
  assert.ok(marqueeMs >= 1500 && marqueeMs <= 4500, 'marquee duration must be 1.5–4.5s');
  quotaNow = quota(80, 70);
  await sync();
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '65.0%');
  await sleep(1100);
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '70.0%');
  await sleep(1200);
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '70.0%', 'periodic telemetry must not restart the roll');
  quotaNow = quota(80, 65);
  await sync();
  await sleep(1100);
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '65.0%');

  // Host DOM removal must self-heal.
  await evalPage(`document.getElementById('__hajimi_floating_widget__').remove(); true`);
  assert.equal(await sync(), 1);
  await sync();

  // Resource thumbnails are loaded on demand and untrusted names stay text.
  await evalPage(`document.querySelector('#hj-s-res-panel').click(); true`);
  await sync();
  const roleModal = JSON.parse(await evalPage(`JSON.stringify({
    role: document.querySelector('#hj-modal')?.getAttribute('role'),
    modal: document.querySelector('#hj-modal')?.getAttribute('aria-modal'),
    probe: Boolean(document.querySelector('#role-xss')),
    flag: window.__roleXss || 0,
    text: Array.from(document.querySelectorAll('#__hajimi_modal_mask__ .hj-res-item span')).map((el) => el.textContent).join(' | '),
    thumb: document.querySelector('#__hajimi_modal_mask__ [data-use-role="r_demo"]')?.closest('.hj-res-item')?.querySelector('.hj-res-thumb')?.src
  })`));
  assert.equal(roleModal.role, 'dialog');
  assert.equal(roleModal.modal, 'true');
  assert.equal(roleModal.probe, false);
  assert.equal(roleModal.flag, 0);
  assert.match(roleModal.text, /<img id="role-xss"/);
  assert.equal(roleModal.thumb, TINY_PNG);
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

  // Draft modal: changing then Cancel must not persist.
  const draftCancel = JSON.parse(await evalPage(`(() => {
    document.querySelector('#hj-s-sound-panel').click();
    const ttl = document.querySelector('#m-ttl');
    ttl.value = '9';
    ttl.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#hj-draft-cancel').click();
    return JSON.stringify({
      open: document.querySelector('#__hajimi_modal_mask__').classList.contains('open'),
      ttl: window.__hajimi_widget_snapshot__().settings.turnAutoCloseSec
    });
  })()`));
  assert.deepEqual(draftCancel, { open: false, ttl: 4.5 });

  // Draft Save with TTL=0 commits through the sidecar store.
  await evalPage(`(() => {
    document.querySelector('#hj-s-sound-panel').click();
    const ttl = document.querySelector('#m-ttl');
    ttl.value = '0';
    ttl.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#hj-draft-save').click();
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.turnAutoCloseSec, 0);

  // Start anchors the baseline; in-turn drops do not move it; token usage is recorded.
  quotaNow = quota(80);
  await sync({ events: { started: [{ sessionId: SESSION_ID, key: 'start-1', at: Date.now() }], done: null } });
  quotaNow = quota(79.5);
  await sync();
  await sleep(1050);
  quotaNow = quota(79.0);
  await sync({
    events: {
      started: [],
      done: {
        sessionId: SESSION_ID, key: 'done-1', at: Date.now(),
        tokenUsage: { input: 120, cache: 30, output: 15, total: 165 },
        tokenSteps: 2, model: 'gemini-test',
      },
    },
  });
  const spent = JSON.parse(await evalPage(`JSON.stringify({
    title: document.querySelector('#hj-title')?.textContent,
    big: document.querySelector('#hj-big')?.textContent,
    sub: document.querySelector('#hj-sub')?.textContent,
    open: document.querySelector('#hj-thought')?.classList.contains('open')
  })`));
  assert.deepEqual(spent, { title: '本次 5h 额度花费', big: '-1.00%', sub: '周剩余 65.0%', open: true });
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].tokens.total, 165);
  assert.equal(store.records[0].tokenSteps, 2);
  assert.equal(store.records[0].sessionId, SESSION_ID);
  assert.equal(store.records[0].model, 'gemini-test');
  assert.match(fs.readFileSync(path.join(dataDir, 'records.jsonl'), 'utf8'), /"tokens":\{"input":120/);

  // Second rapid turn + TTL=0 summary stays pinned across telemetry ticks.
  quotaNow = quota(79.0);
  await sync({ events: { started: [{ sessionId: SESSION_ID, key: 'start-2', at: Date.now() }], done: null } });
  quotaNow = quota(78.5);
  await sync({
    events: {
      started: [],
      done: {
        sessionId: SESSION_ID, key: 'done-2', at: Date.now(),
        tokenUsage: { input: 80, cache: 20, output: 5, total: 105 }, tokenSteps: 1, model: 'gemini-test',
      },
    },
  });
  const pinned = JSON.parse(await evalPage(`JSON.stringify({ title: document.querySelector('#hj-title').textContent, big: document.querySelector('#hj-big').textContent, open: document.querySelector('#hj-thought').classList.contains('open') })`));
  assert.deepEqual(pinned, { title: '本次 5h 额度花费', big: '-0.50%', open: true });
  await sleep(1300);
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '-0.50%');
  assert.equal(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`), true);

  // Scope=current: background completion is recorded but does not replace the visible summary.
  const OTHER = '99999999-aaaa-bbbb-cccc-dddddddddddd';
  quotaNow = quota(78.5);
  await sync({ events: { started: [{ sessionId: OTHER, key: 'other-start-1', at: Date.now() }], done: null } });
  quotaNow = quota(78.0);
  await sync({ events: { started: [], done: { sessionId: OTHER, key: 'other-done-1', at: Date.now(), tokenUsage: { input: 10, output: 2, total: 12 }, tokenSteps: 1, model: 'other-model' } } });
  assert.equal(store.records[0].sessionId, OTHER);
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '-0.50%');
  assert.equal(await evalPage(`window.__hajimi_widget_snapshot__().settings.sessionScope`), 'current');

  // Diagnostics modal: role/aria, Esc closes, draft can switch scope to all.
  const escClosed = await evalPage(`(() => {
    document.querySelector('#hj-s-diag').click();
    const openBefore = document.querySelector('#__hajimi_modal_mask__').classList.contains('open');
    document.querySelector('#__hajimi_modal_mask__').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return JSON.stringify({ openBefore, openAfter: document.querySelector('#__hajimi_modal_mask__').classList.contains('open') });
  })()`);
  assert.deepEqual(JSON.parse(escClosed), { openBefore: true, openAfter: false });
  const diagText = await evalPage(`(() => { document.querySelector('#hj-s-diag').click(); return document.querySelector('#hj-modal-bd').textContent; })()`);
  assert.match(diagText, /sidecar 单写者增量文件/);
  await evalPage(`(() => {
    const scope = document.querySelector('#md-scope');
    scope.value = 'all';
    scope.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#hj-draft-save').click();
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.sessionScope, 'all');

  // With scope=all a background completion notifies.
  quotaNow = quota(78.0);
  await sync({ events: { started: [{ sessionId: OTHER, key: 'other-start-2', at: Date.now() }], done: null } });
  quotaNow = quota(77.0);
  await sync({ events: { started: [], done: { sessionId: OTHER, key: 'other-done-2', at: Date.now(), tokenUsage: { input: 11, output: 3, total: 14 }, tokenSteps: 1, model: 'other-model' } } });
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '-1.00%');

  // Switch back to current through the draft modal.
  await evalPage(`(() => {
    document.querySelector('#hj-s-diag').click();
    const scope = document.querySelector('#md-scope'); scope.value = 'current'; scope.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#hj-draft-save').click(); return true;
  })()`);
  await sync();
  assert.equal(store.settings.sessionScope, 'current');

  // Wait detection: persistent bubble, dedupe ledger, then resolves on empty waits.
  quotaNow = quota(77.0);
  await sync({ waits: [{ id: 'wait-1', sessionId: SESSION_ID, kind: 'question', prompt: '确认继续吗？', createdAt: Date.now() }] });
  const waitView = JSON.parse(await evalPage(`JSON.stringify({
    display: document.querySelector('#hj-bubble-wait').style.display,
    title: document.querySelector('#hj-wait-title').textContent,
    text: document.querySelector('#hj-wait-text').textContent,
    seen: JSON.parse(localStorage.getItem('hajimi_wait_seen_v1') || '[]')
  })`));
  assert.equal(waitView.display, 'flex');
  assert.equal(waitView.title, '需要你回答');
  assert.equal(waitView.text, '确认继续吗？');
  assert.deepEqual(waitView.seen, ['wait-1']);
  await sync({ waits: [] });
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-wait').style.display`), 'none');

  // Quote draft commits via textarea input, persists, and never injects HTML.
  const payload = '</textarea><img id="xss-probe" src=x onerror="window.__xss=1">\nsecond line';
  const quoteCheck = JSON.parse(await evalPage(`(() => {
    document.querySelector('#hj-s-bubble-panel').click();
    const area = document.querySelector('#mb-lines');
    area.value = ${JSON.stringify(payload)};
    area.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#hj-draft-save').click();
    document.querySelector('#hj-s-bubble-panel').click();
    return JSON.stringify({
      probe: Boolean(document.querySelector('#xss-probe')),
      flag: window.__xss || 0,
      value: document.querySelector('#mb-lines').value
    });
  })()`));
  assert.equal(quoteCheck.probe, false);
  assert.equal(quoteCheck.flag, 0);
  assert.equal(quoteCheck.value, payload);
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  await sync();
  assert.equal(store.settings.quotes[0], payload.split('\n')[0]);

  // Incremental settings write; clear localStorage + reload and recover from store files.
  await evalPage(`(() => { const s = document.querySelector('#hj-s-size'); s.value = '220'; s.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await sync();
  assert.equal(store.settings.width, 220);
  await evalPage(`(() => { localStorage.clear(); setTimeout(() => location.reload(), 20); return 'reloading'; })()`).catch(() => {});
  await sleep(500);
  await waitFor(async () => (await evalPage(`document.readyState === 'complete' && !document.getElementById('__hajimi_floating_widget__')`)) === true, 'reload without widget');
  const reloadedPage = await waitFor(findPage, 'reloaded page');
  assert.equal(await sync(), 1);
  await sync();
  const recovered = JSON.parse(await evalOnTarget(reloadedPage.webSocketDebuggerUrl, `JSON.stringify({
    root: Boolean(document.getElementById('__hajimi_floating_widget__')),
    width: document.querySelector('#hj-img')?.style.width,
    img: (document.querySelector('#hj-img')?.src || '').slice(0, 22),
    roleText: Array.from(document.querySelectorAll('#hj-s-role option')).map((o) => o.textContent).join('|'),
    probe: Boolean(document.querySelector('#xss-probe')),
    cacheKey: localStorage.getItem('hajimi_floating_state_v2'),
    debug: window.__hajimi_widget_snapshot__()
  })`));
  assert.equal(recovered.root, true);
  assert.equal(recovered.width, '220px');
  assert.equal(recovered.img, 'data:image/png;base64,');
  assert.match(recovered.roleText, /<img id="role-xss"/);
  assert.equal(recovered.probe, false);
  assert.equal(recovered.cacheKey, null, 'state is no longer mirrored into localStorage');
  assert.equal(recovered.debug.rev, store.rev);
  assert.equal(fs.existsSync(path.join(dataDir, 'settings.json')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'records.jsonl')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'resources', 'r_demo.bin')), true);
  assert.equal(store.records.length >= 4, true);
});
