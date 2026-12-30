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
  syncOnce,
} from '../sidecars/widget/main.mjs';
import { StateStore } from '../sidecars/widget/state-store.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const SESSION_ID = 'abcdef12-3456-7890-abcd-ef1234567890';
const FIXED_RESET = Date.now() + 3600_000;
const PLUGIN_VERSION = JSON.parse(fs.readFileSync(new URL('../plugin.json', import.meta.url), 'utf8')).version;

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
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
async function waitFor(fn, label, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try { const value = await fn(); if (value) return value; } catch (error) { lastError = error; }
    await sleep(120);
  }
  throw new Error('Timed out waiting for ' + label + (lastError ? ': ' + lastError.message : ''));
}
async function getTargets(port) { return (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); }
function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} }
  else { try { child.kill('SIGKILL'); } catch {} }
}
function quota(remaining = 65, five = 80, extra = {}) {
  return {
    remainingRaw: remaining,
    remainingPct: remaining.toFixed(1) + '%',
    usedTodayRaw: 12.3,
    usedTodayPct: '12.3%',
    daily7: [{ label: '12-28', spent: 12.3, hasData: true }],
    weeklySampledAt: Date.now() - 60_000,
    weeklySource: 'sample',
    fiveHourRaw: five,
    fiveHourPct: five.toFixed(1) + '%',
    fiveHourResetMs: FIXED_RESET,
    fiveHourSource: 'live',
    fiveHourSampledAt: Date.now(),
    account: 'demo@example.com',
    accountLabel: 'demo@example.com',
    activeAccount: 'demo@example.com',
    fiveHourAccount: 'demo@example.com',
    requestedAccount: 'auto',
    accountFallback: false,
    model: 'model-a',
    modelLabel: 'Model A',
    requestedModel: 'auto',
    modelFallback: false,
    models: [{ id: 'model-a', label: 'Model A', remainingPct: five.toFixed(1) + '%', resetMs: FIXED_RESET }],
    accounts: [{ id: 'demo@example.com', label: 'demo@example.com', latestAt: Date.now() - 60_000 }],
    thirdParty: { window: '3p-weekly', remainingPct: '42.0%', remainingRaw: 42, sampledAt: Date.now() - 60_000, account: 'demo@example.com', accountLabel: 'demo@example.com', fallback: false },
    liveError: '',
    warnings: [],
    freshness: { checkedAt: Date.now(), weeklyAgeMs: 60_000, weeklyStale: false, fiveHourAgeMs: 0, fiveHourStale: false, thirdPartyAgeMs: 60_000 },
    ...extra,
  };
}

test('advanced bubble editor, modular reminders, about panel and ledger summary/export', { timeout: 180_000 }, async (t) => {
  const edge = EDGE_PATHS.find((candidate) => fs.existsSync(candidate));
  if (!edge) { t.skip('Microsoft Edge is not installed'); return; }
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-e2e-advanced-'));
  const profileDir = path.join(tempRoot, 'edge-profile');
  const dataDir = path.join(tempRoot, 'widget-data');
  const debugPort = await freePort();
  const pagePort = await freePort();
  const pageUrl = `http://127.0.0.1:${pagePort}/c/${SESSION_ID}`;
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><meta charset="utf-8"><title>Hajimi E2E Advanced</title></head><body><main id="app">advanced target</main></body></html>');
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
    /Hajimi E2E Advanced/i.test(String(target.title || ''))
  );
  const page = await waitFor(findPage, 'Edge advanced page', 20_000);
  const allowedOrigins = [`http://127.0.0.1:${pagePort}`];
  const evalPage = (expression) =>
    evalOnTarget(page.webSocketDebuggerUrl, expression).catch((error) => {
      console.error('EVAL_FAILED:', expression.replace(/\s+/g, ' ').slice(0, 200));
      throw error;
    });
  await waitFor(async () => (await evalPage('document.readyState')) === 'complete', 'page ready');
  const roleClick = async () => {
    await evalPage(`(() => {
      const el = document.querySelector('#hj-stage');
      const r = el.getBoundingClientRect();
      const init = { bubbles: true, cancelable: true, button: 0, pointerId: 88, pointerType: 'mouse', clientX: r.left + 15, clientY: r.top + 15 };
      el.dispatchEvent(new PointerEvent('pointerdown', init));
      el.dispatchEvent(new PointerEvent('pointerup', init));
      return true;
    })()`);
  };
  const uploadCanvasImage = async (buttonSelector, name, mime, width, height) => {
    await evalPage(`(() => {
      window.__pickedInput = null;
      window.__origInputClick = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () { window.__pickedInput = this; };
      document.querySelector(${JSON.stringify(buttonSelector)}).click();
      return true;
    })()`);
    await evalPage(`(async () => {
      const inp = window.__pickedInput;
      HTMLInputElement.prototype.click = window.__origInputClick;
      delete window.__origInputClick;
      if (!inp) return false;
      const canvas = document.createElement('canvas');
      canvas.width = ${width};
      canvas.height = ${height};
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#e11d48';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, ${JSON.stringify(mime)}, 0.92));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], ${JSON.stringify(name)}, { type: ${JSON.stringify(mime)} }));
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  };

  const now = Date.now();
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, 'records-archive.jsonl'),
    [
      { ts: now - 40 * 86400_000, turnKey: 'archive-a', model: 'model-a', spendKnown: true, spent5h: '-2.00%', remWeekly: '50.0%', rem5h: '60.0%', tokens: { input: 500_000, cache: 0, output: 0, total: 500_000 } },
      { ts: now - 50 * 86400_000, turnKey: 'archive-b', model: 'model-b', spendKnown: true, spent5h: '-3.00%', remWeekly: '48.0%', rem5h: '62.0%', tokens: { input: 10_000, cache: 0, output: 0, total: 10_000 } },
    ].map((r) => JSON.stringify(r)).join('\n') + '\n',
    'utf8'
  );
  const store = new StateStore({ dataDir });
  store.applyOps([
    {
      id: 'seed-r1', type: 'records.add', record: {
        ts: now - 3600_000, turnKey: 'seed-r1', model: 'model-a', spendKnown: true, spent5h: '-1.00%', remWeekly: '65.0%', rem5h: '80.0%',
        tokens: { input: 1_000_000, cache: 0, output: 500_000, total: 1_500_000 },
        modelUsage: {
          'model-a': { tokens: { input: 1_000_000, cache: 0, output: 500_000, total: 1_500_000 }, steps: 2 },
          'model-b': { tokens: { input: 200_000, cache: 0, output: 0, total: 200_000 }, steps: 1 },
        },
      },
    },
  ]);
  const states = new Map();
  let quotaNow = quota();
  const sync = (extra = {}) => syncOnce({
    port: debugPort, quota: quotaNow, store, targetStates: states, allowedOrigins, ...extra,
  });
  const script = buildInjectScript({ quota: quotaNow, bootstrap: store.getStateBundle(), version: PLUGIN_VERSION, force: false });
  assert.ok(Buffer.byteLength(script) < 420_000);
  assert.equal(await sync(), 1);
  await sync();
  assert.equal(await evalPage(`Boolean(document.getElementById('__hajimi_floating_widget__'))`), true);

  // Clicking the character always shows quota (and opens the bubble); clicking the bubble shows quotes.
  await roleClick();
  const quotaView = JSON.parse(await evalPage(`JSON.stringify({
    open: document.querySelector('#hj-thought').classList.contains('open'),
    quotaDisplay: document.querySelector('#hj-bubble-quota').style.display,
    templateDisplay: document.querySelector('#hj-bubble-template').style.display,
    title: document.querySelector('#hj-title').textContent,
    big: document.querySelector('#hj-big').textContent
  })`));
  assert.equal(quotaView.open, true);
  assert.equal(quotaView.quotaDisplay, '');
  assert.equal(quotaView.templateDisplay, 'none');
  assert.equal(quotaView.title, 'Gemini 周额度');
  assert.equal(quotaView.big, '65.0%');
  await waitFor(async () => {
    const state = JSON.parse(await evalPage(`JSON.stringify({
      open: document.querySelector('#hj-thought').classList.contains('open'),
      opacity: getComputedStyle(document.querySelector('.hj-shapewrap')).opacity,
      transform: getComputedStyle(document.querySelector('.hj-shapewrap')).transform
    })`));
    return state.open && state.opacity === '1' && state.transform === 'matrix(1, 0, 0, 1, 0, 0)';
  }, 'quota bubble SVG pop-in animation');
  // Use the widest real quota text and assert every corner stays inside the classic
  // dsh-whale-widget bubble ellipse (rx 373 - stroke 9, ry 232 - stroke 9 in a 1026x700 frame).
  const quotaFit = JSON.parse(await evalPage(`(() => {
    document.querySelector('#hj-timer').textContent = '100.0% · 04:59:12 · 缓存';
    const pop = document.querySelector('#hj-oval');
    const quota = document.querySelector('#hj-bubble-quota');
    const box = pop.getBoundingClientRect();
    const cx = box.left + box.width * (454 / 1026);
    const cy = box.top + box.height * (247 / 700);
    const rx = box.width * (364 / 1026);
    const ry = box.height * (223 / 700);
    let maxRatio = 0;
    let worst = '';
    const check = (r, label) => {
      if (!r.width || !r.height) return;
      for (const [x, y, corner] of [[r.left, r.top, 'tl'], [r.right, r.top, 'tr'], [r.left, r.bottom, 'bl'], [r.right, r.bottom, 'br']]) {
        const ratio = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (ratio > maxRatio) { maxRatio = ratio; worst = label + ' ' + corner; }
      }
    };
    const walker = document.createTreeWalker(quota, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      if (!node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) check(rect, node.textContent.trim().slice(0, 24));
    }
    for (const el of Array.from(quota.querySelectorAll('.hj-tag,.hj-timer'))) check(el.getBoundingClientRect(), el.id);
    const rr = (el) => {
      const b = el.getBoundingClientRect();
      return { l: +b.left.toFixed(1), t: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), r: +b.right.toFixed(1), b: +b.bottom.toFixed(1) };
    };
    return JSON.stringify({
      maxRatio, worst, width: box.width, height: box.height,
      cx: +cx.toFixed(1), cy: +cy.toFixed(1), rx: +rx.toFixed(1), ry: +ry.toFixed(1),
      title: rr(quota.querySelector('.hj-title')), big: rr(quota.querySelector('.hj-big')),
      info: rr(quota.querySelector('.hj-info-row')), sub: rr(quota.querySelector('.hj-sub')), third: rr(quota.querySelector('#hj-third')),
      status: rr(quota.querySelector('.hj-status-row')),
    });
  })()`));
  assert.ok(quotaFit.maxRatio < 0.96, 'quota text and underline stay inside the speech bubble: ' + JSON.stringify(quotaFit));
  const repeated = JSON.parse(await evalPage(`(() => {
    const el = document.querySelector('#hj-stage');
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, button: 0, pointerId: 88, pointerType: 'mouse', clientX: r.left + 15, clientY: r.top + 15 };
    el.dispatchEvent(new PointerEvent('pointerdown', init));
    el.dispatchEvent(new PointerEvent('pointerup', init));
    return JSON.stringify({
      open: document.querySelector('#hj-thought').classList.contains('open'),
      quotaDisplay: document.querySelector('#hj-bubble-quota').style.display,
      templateDisplay: document.querySelector('#hj-bubble-template').style.display,
      shapeAnimations: document.querySelector('.hj-shapewrap').getAnimations().length
    });
  })()`));
  assert.equal(repeated.open, true);
  assert.equal(repeated.quotaDisplay, '');
  assert.equal(repeated.templateDisplay, 'none', 'repeated character click stays on quota');
  assert.equal(repeated.shapeAnimations, 0, 'repeated character click on the quota item only renews TTL (no re-pop)');
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(220);
  const quoteView = JSON.parse(await evalPage(`JSON.stringify({
    open: document.querySelector('#hj-thought').classList.contains('open'),
    quotaDisplay: document.querySelector('#hj-bubble-quota').style.display,
    templateDisplay: document.querySelector('#hj-bubble-template').style.display,
    text: document.querySelector('#hj-bubble-template').textContent
  })`));
  assert.equal(quoteView.open, true);
  assert.equal(quoteView.quotaDisplay, 'none');
  assert.equal(quoteView.templateDisplay, 'flex');
  assert.ok(quoteView.text.length > 0, 'bubble click shows a quote/card');
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`), false, 'last quote closes the bubble');
  await roleClick();

  // Cache fallback must not append a flickering source suffix inside the bubble;
  // the current source stays available in the hover title and diagnostics.
  quotaNow = quota(65, 80, { fiveHourSource: 'cache', warnings: ['5h 额度来自缓存'] });
  await sync({ refreshQuota: async () => quotaNow });
  const cacheView = JSON.parse(await evalPage(`JSON.stringify({
    timer: document.querySelector('#hj-timer').textContent,
    title: document.querySelector('#hj-oval').title
  })`));
  assert.equal(cacheView.timer.includes('缓存'), false);
  assert.match(cacheView.timer, /^\d+(?:\.\d+)?% · \d\d:\d\d:\d\d$/);
  assert.match(cacheView.title, /5h 缓存/);
  quotaNow = quota(65, 80);
  await sync({ refreshQuota: async () => quotaNow });

  // Conversation title comes from the page title (with suffix stripped) and respects sessionNameKeep.
  await evalPage(`window.__origTitle = document.title; document.title = '打磨测试对话 - Antigravity'; true`);
  await evalPage(`document.querySelector('#hj-s-diag').click(); true`);
  assert.match(await evalPage(`document.querySelector('#diag-store').textContent`), /当前会话：打磨测试对话/);
  await evalPage(`(() => {
    const el = document.querySelector('#md-session-keep'); el.value = '2'; el.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#hj-draft-save').click();
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.sessionNameKeep, 2);
  await evalPage(`document.querySelector('#hj-s-diag').click(); true`);
  assert.match(await evalPage(`document.querySelector('#diag-store').textContent`), /当前会话：打磨…/);
  await evalPage(`document.querySelector('#hj-modal-close').click(); document.title = window.__origTitle; delete window.__origTitle; true`);

  // Original built-in role assets are selectable from the role menu and requested on demand.
  const roleOptions = await evalPage(`Array.from(document.querySelectorAll('#hj-s-role option')).map((o) => o.value).join(',')`);
  assert.match(roleOptions, /hoodie/);
  assert.match(roleOptions, /dsniang/);
  assert.match(roleOptions, /rua/);
  await evalPage(`(() => { const sel = document.querySelector('#hj-s-role'); sel.value = 'dsniang'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  await sync();
  assert.equal(await evalPage(`document.querySelector('#hj-img').src.slice(0, 22)`), 'data:image/png;base64,');
  assert.equal(store.settings.activeRoleId, 'dsniang');
  await evalPage(`(() => { const sel = document.querySelector('#hj-s-role'); sel.value = 'default'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  await sync();
  assert.equal(store.settings.activeRoleId, 'default');

  // P2: role pin/order in the resource manager drives the role dropdown and persists.
  await evalPage(`document.querySelector('#hj-s-res-panel').click(); true`);
  await waitFor(async () => evalPage(`Boolean(document.querySelector('[data-pin-role="rua"]'))`), 'resource manager role rows');
  await evalPage(`document.querySelector('[data-pin-role="rua"]').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-s-role').options[0].value`), 'rua');
  assert.match(await evalPage(`document.querySelector('#hj-s-role').options[0].textContent`), /^★ /);
  await evalPage(`document.querySelector('[data-move-role-up="dsniang"]').click(); true`);
  const roleOrderNow = JSON.parse(await evalPage(`JSON.stringify(Array.from(document.querySelector('#hj-s-role').options).map((o) => o.value))`));
  assert.deepEqual(roleOrderNow, ['rua', 'default', 'dsniang', 'hoodie']);
  await sync();
  assert.ok(store.settings.pinnedRoleIds.includes('rua'), 'pinned role persisted');
  assert.deepEqual(store.settings.roleOrder, ['rua', 'default', 'dsniang', 'hoodie']);
  await evalPage(`document.querySelector('[data-pin-role="rua"]').click(); true`);
  await sync();
  assert.equal(store.settings.pinnedRoleIds.includes('rua'), false, 'unpin persists');
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

  // Bubble frame library: presets, stroke/width editing and per-step frame selection.
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  const frameUi = JSON.parse(await evalPage(`JSON.stringify({
    typeSelects: document.querySelectorAll('[data-frame-type]').length,
    defaultOptions: document.querySelector('#be-default-frame').options.length,
    stepSelects: document.querySelectorAll('[data-seq-frame]').length
  })`));
  assert.equal(frameUi.typeSelects, 2, 'classic frame is read-only (only the two editable frames have type selects)');
  assert.equal(frameUi.defaultOptions, 3);
  assert.equal(frameUi.stepSelects, 2);
  await evalPage(`(() => {
    const sel = document.querySelector('[data-seq-frame="0"]');
    sel.value = 'frame_roundrect'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    const w = document.querySelector('[data-frame-w="frame_roundrect"]');
    w.value = '12'; w.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.bubbleSequence[0].frameId, 'frame_roundrect');
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === 'frame_roundrect').lineW, 12);
  await evalPage(`document.querySelector('#hj-modal-close').click(); document.querySelector('#hj-thought').classList.remove('open'); true`);
  await roleClick();
  await sleep(150);
  const frameView = JSON.parse(await evalPage(`JSON.stringify({
    frame: document.querySelector('#hj-oval').dataset.frame,
    path: document.querySelector('.hj-bshape').getAttribute('d').slice(0, 18),
    strokeWidth: document.querySelector('.hj-bshape').getAttribute('stroke-width'),
    dots: document.querySelectorAll('.hj-b1,.hj-b2').length
  })`));
  assert.equal(frameView.frame, 'frame_roundrect');
  assert.match(frameView.path, /^M 146 15 H 762/);
  assert.equal(frameView.strokeWidth, '12');
  assert.equal(frameView.dots, 2);
  // restore the classic frame and default stroke for the remaining checks
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await evalPage(`(() => {
    const sel = document.querySelector('[data-seq-frame="0"]');
    sel.value = ''; sel.dispatchEvent(new Event('change', { bubbles: true }));
    const w = document.querySelector('[data-frame-w="frame_roundrect"]');
    w.value = '18'; w.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sync();
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  assert.equal(store.settings.bubbleSequence[0].frameId, '');
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === 'frame_roundrect').lineW, 18);

  // Custom SVG frame: path, alpha/dash, slot transforms, safe area auto-measure and rendering.
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  // Classic frame is built-in read-only: no name/type/fill/stroke/delete controls, showing a read-only badge.
  const classicRow = JSON.parse(await evalPage(`JSON.stringify({
    builtinRow: Boolean(document.querySelector('[data-frame-builtin="frame_classic"]')),
    editableControls: Boolean(document.querySelector('[data-frame-name="frame_classic"], [data-frame-del="frame_classic"], [data-frame-fill="frame_classic"], [data-frame-type="frame_classic"]')),
    text: document.querySelector('[data-frame-builtin="frame_classic"]')?.textContent || ''
  })`));
  assert.equal(classicRow.builtinRow, true);
  assert.equal(classicRow.editableControls, false);
  assert.match(classicRow.text, /内置只读/);
  assert.equal(await evalPage(`Boolean(document.querySelector('[data-seq-ov], [data-opt-ov], #be-card-override'))`), false, 'per-item override UI is removed (data model compatibility only)');
  const customFrameId = await evalPage(`(() => {
    const before = new Set(Array.from(document.querySelectorAll('[data-frame-type]')).map((e) => e.dataset.frameType));
    const t = document.querySelector('#be-new-frame-type'); t.value = 'custom';
    document.querySelector('#be-add-frame').click();
    return Array.from(document.querySelectorAll('[data-frame-type]')).find((e) => !before.has(e.dataset.frameType))?.dataset.frameType || '';
  })()`);
  assert.match(customFrameId, /^frame_/);
  await evalPage(`(() => { const ta = document.querySelector('[data-frame-path="${customFrameId}"]'); ta.value = 'M 100 20 H 900 V 480 H 100 Z'; ta.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-fa="${customFrameId}"]'); el.value = '0.5'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-dash="${customFrameId}"]'); el.value = '18 10'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-big-dx="${customFrameId}"]'); el.value = '25'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-s1-on="${customFrameId}"]'); el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`document.querySelector('[data-frame-autosafe="${customFrameId}"]').click(); true`);
  await sync();
  // Per-slot default paint (aligns original frameSlotDefaults.paint): fill/stroke/lines and bgOn toggle.
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-pf="${customFrameId}"][data-slot="big"][data-pf="fill"]'); el.value = '#ffeedd'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-pf="${customFrameId}"][data-slot="big"][data-pf="stroke"]'); el.value = '#334455'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-on="${customFrameId}"][data-slot="small2"][data-pf="bgOn"]'); el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-textcolor="${customFrameId}"]'); el.value = '#aa3300'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  const cf = store.settings.bubbleFrames.find((f) => f.id === customFrameId);
  assert.equal(cf.type, 'custom');
  assert.equal(cf.path, 'M 100 20 H 900 V 480 H 100 Z');
  assert.equal(cf.fillAlpha, 0.5);
  assert.equal(cf.dash, '18 10');
  assert.equal(cf.slots.big.dx, 25);
  assert.equal(cf.slots.small1.on, false);
  assert.equal(cf.slots.big.paint.fill, '#ffeedd');
  assert.equal(cf.slots.big.paint.stroke, '#334455');
  assert.equal(cf.slots.small2.paint.bgOn, false);
  assert.equal(cf.textColor, '#aa3300');
  assert.ok(cf.safe.w >= 40 && cf.safe.h >= 40 && cf.safe.x + cf.safe.w <= 1026 && cf.safe.y + cf.safe.h <= 700, 'auto-measured safe area stays inside the frame');
  await evalPage(`(() => { const sel = document.querySelector('#be-default-frame'); sel.value = ${JSON.stringify(customFrameId)}; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  assert.equal(store.settings.bubbleFrameId, customFrameId);
  await evalPage(`document.querySelector('#hj-modal-close').click(); document.querySelector('#hj-thought').classList.remove('open'); true`);
  await roleClick();
  await sleep(150);
  const customView = JSON.parse(await evalPage(`JSON.stringify({
    frame: document.querySelector('#hj-oval').dataset.frame,
    d: document.querySelector('.hj-bshape').getAttribute('d'),
    dash: document.querySelector('.hj-bshape').getAttribute('stroke-dasharray'),
    fillOpacity: document.querySelector('.hj-bshape').getAttribute('fill-opacity'),
    transform: document.querySelector('.hj-bshape').getAttribute('transform') || '',
    bigFill: document.querySelector('.hj-bshape').getAttribute('fill'),
    bigStroke: document.querySelector('.hj-bshape').getAttribute('stroke'),
    s2Fill: document.querySelector('.hj-b2').getAttribute('fill'),
    titleColor: getComputedStyle(document.querySelector('#hj-title')).color,
    s1Display: document.querySelector('.hj-b1').style.display,
    safeW: document.querySelector('#hj-oval').style.getPropertyValue('--hj-safe-w')
  })`));
  assert.equal(customView.frame, customFrameId);
  assert.equal(customView.d, 'M 100 20 H 900 V 480 H 100 Z');
  assert.equal(customView.dash, '18 10');
  assert.equal(customView.fillOpacity, '0.5');
  assert.equal(customView.bigFill, '#ffeedd', 'slot paint overrides the frame fill');
  assert.equal(customView.bigStroke, '#334455', 'slot paint overrides the frame stroke');
  assert.equal(customView.s2Fill, 'none', 'slot bgOn=false renders fill none');
  assert.equal(customView.titleColor, 'rgb(170, 51, 0)', 'frame textColor drives the default title color');
  assert.match(customView.transform, /^translate\(25 0\)/);
  assert.equal(customView.s1Display, 'none');
  assert.ok(customView.safeW.endsWith('%') && parseFloat(customView.safeW) > 40 && parseFloat(customView.safeW) < 95);
  // Interactive frame preview drag: slot, safe-box move and SE-handle resize (commit on pointerup).
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await evalPage(`(() => {
    const stage = document.querySelector('[data-frame-stage="${customFrameId}"]');
    stage.closest('details').open = true;
    const svg = stage.querySelector('svg');
    const r = svg.getBoundingClientRect();
    const pt = (fx, fy) => ({ clientX: r.left + fx / 1026 * r.width, clientY: r.top + fy / 700 * r.height });
    const el = stage.querySelector('[data-drag-slot="big"]');
    const a = pt(110, 25), b = pt(210, 25);
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 71, clientX: a.clientX, clientY: a.clientY }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 71, clientX: b.clientX, clientY: b.clientY }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 71, clientX: b.clientX, clientY: b.clientY }));
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === customFrameId).slots.big.dx, 125, 'dragging the big slot updates dx');
  const safeBeforeDrag = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
  await evalPage(`(() => {
    const stage = document.querySelector('[data-frame-stage="${customFrameId}"]');
    stage.closest('details').open = true;
    const svg = stage.querySelector('svg'); const r = svg.getBoundingClientRect();
    const pt = (fx, fy) => ({ clientX: r.left + fx / 1026 * r.width, clientY: r.top + fy / 700 * r.height });
    const safe = ${JSON.stringify(safeBeforeDrag)};
    const el = stage.querySelector('[data-drag-safe="move"]');
    const a = pt(safe.x + safe.w / 2, safe.y + safe.h / 2), b = pt(safe.x + safe.w / 2 + 40, safe.y + safe.h / 2 + 25);
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 72, clientX: a.clientX, clientY: a.clientY }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 72, clientX: b.clientX, clientY: b.clientY }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 72, clientX: b.clientX, clientY: b.clientY }));
    return true;
  })()`);
  await sync();
  const safeMoved = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
  assert.equal(safeMoved.w, safeBeforeDrag.w);
  assert.equal(safeMoved.h, safeBeforeDrag.h);
  assert.ok(Math.abs(safeMoved.x - (safeBeforeDrag.x + 40)) <= 2 && Math.abs(safeMoved.y - (safeBeforeDrag.y + 25)) <= 2, 'dragging the safe box moves it');
  await evalPage(`(() => {
    const stage = document.querySelector('[data-frame-stage="${customFrameId}"]');
    stage.closest('details').open = true;
    const svg = stage.querySelector('svg'); const r = svg.getBoundingClientRect();
    const pt = (fx, fy) => ({ clientX: r.left + fx / 1026 * r.width, clientY: r.top + fy / 700 * r.height });
    const safe = ${JSON.stringify(safeMoved)};
    const el = stage.querySelector('[data-drag-safe="se"]');
    const a = pt(safe.x + safe.w, safe.y + safe.h), b = pt(safe.x + safe.w - 60, safe.y + safe.h - 40);
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 73, clientX: a.clientX, clientY: a.clientY }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 73, clientX: b.clientX, clientY: b.clientY }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 73, clientX: b.clientX, clientY: b.clientY }));
    return true;
  })()`);
  await sync();
  const safeResized = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
  assert.equal(safeResized.x, safeMoved.x);
  assert.equal(safeResized.y, safeMoved.y);
  assert.ok(Math.abs(safeResized.w - (safeMoved.w - 60)) <= 2 && Math.abs(safeResized.h - (safeMoved.h - 40)) <= 2, 'dragging the SE handle resizes the safe box');
  // restore dx=25 through the numeric field for later assertions
  await evalPage(`(() => { const el = document.querySelector('[data-frame-big-dx="${customFrameId}"]'); el.value = '25'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === customFrameId).slots.big.dx, 25);
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  // restore classic default for the rest of the flow
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await evalPage(`(() => { const sel = document.querySelector('#be-default-frame'); sel.value = 'frame_classic'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  assert.equal(store.settings.bubbleFrameId, 'frame_classic');

  // Frame library pin / same-group reorder / createdAt persistence (50-cap is covered by the settings unit test).
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await evalPage(`document.querySelector('[data-frame-pin="frame_zigzag"]').click(); true`);
  assert.equal(await evalPage(`document.querySelector('[data-frame-type]').dataset.frameType`), 'frame_zigzag', 'pinned frame sorts first among editable frames');
  await sync();
  assert.equal(store.settings.bubbleFrames[0].id, 'frame_zigzag');
  assert.equal(Number(store.settings.bubbleFrames[0].pinned), 1);
  await evalPage(`document.querySelector('[data-frame-up="frame_roundrect"]').click(); true`);
  await sync();
  assert.deepEqual(store.settings.bubbleFrames.map((f) => f.id), ['frame_zigzag', 'frame_roundrect', customFrameId, 'frame_classic']);
  await evalPage(`document.querySelector('[data-frame-pin="frame_zigzag"]').click(); true`);
  await sync();
  assert.deepEqual(store.settings.bubbleFrames.map((f) => f.id), ['frame_zigzag', 'frame_roundrect', customFrameId, 'frame_classic'], 'unpinned frame keeps its createdAt order');
  assert.equal(Number(store.settings.bubbleFrames[0].pinned), 0);
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

  // Bubble gallery has no bundled images (DSH petpet/money1 removed); only user uploads.
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  assert.equal(await evalPage(`document.querySelectorAll('.hj-gallery-item img').length`), 0);
  assert.equal(await evalPage(`document.querySelector('#hj-modal-bd').textContent.includes('petpet') || document.querySelector('#hj-modal-bd').textContent.includes('money1')`), false);
  await uploadCanvasImage('#be-add-img', 'slot-frame.png', 'image/png', 128, 128);
  const uploadedImgId = await waitFor(async () => {
    await sync();
    return await evalPage(`Array.from(document.querySelectorAll('.hj-gallery-item code')).map((e) => e.textContent).find((t) => /^bi_/.test(t)) || ''`);
  }, 'bubble gallery user upload');
  assert.match(uploadedImgId, /^bi_/);
  await waitFor(async () => (await evalPage(`document.querySelectorAll('.hj-gallery-item img').length`)) === 1, 'single gallery thumbnail after upload');

  // Image slot frames: use a gallery image as the big bubble, with image scale/opacity and auto safe area.
  await evalPage(`(() => { const sel = document.querySelector('[data-frame-slot-kind="${customFrameId}"][data-slot="big"]'); sel.value = 'image'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const sel = document.querySelector('[data-frame-slot-img="${customFrameId}"][data-slot="big"]'); sel.value = ${JSON.stringify(uploadedImgId)}; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-isc="${customFrameId}"][data-slot="big"]'); el.value = '1.25'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-iop="${customFrameId}"][data-slot="big"]'); el.value = '0.8'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const sel = document.querySelector('#be-default-frame'); sel.value = ${JSON.stringify(customFrameId)}; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  await roleClick();
  await sleep(250);
  const imageFrameView = JSON.parse(await evalPage(`JSON.stringify({
    frame: document.querySelector('#hj-oval').dataset.frame,
    shapeDisplay: document.querySelector('.hj-bshape').style.display,
    images: document.querySelectorAll('.hj-fimgs image').length,
    href: document.querySelector('.hj-fimgs image')?.getAttribute('href')?.slice(0, 22) || '',
    imgOpacity: document.querySelector('.hj-fimgs image')?.getAttribute('opacity') || '',
    hitRects: document.querySelectorAll('.hj-fimgs rect').length,
    hitFillOpacity: document.querySelector('.hj-fimgs rect')?.getAttribute('fill-opacity') || '',
    imgWidth: Number(document.querySelector('.hj-fimgs image')?.getAttribute('width') || 0)
  })`));
  assert.equal(imageFrameView.frame, customFrameId);
  assert.equal(imageFrameView.shapeDisplay, 'none', 'SVG big shape is hidden when the big slot is an image');
  assert.equal(imageFrameView.images, 1);
  assert.equal(imageFrameView.href, 'data:image/png;base64,');
  assert.equal(imageFrameView.imgOpacity, '0.8');
  assert.equal(imageFrameView.hitRects, 1, 'image slots expose a clickable hit rect');
  assert.equal(imageFrameView.hitFillOpacity, '0.004');
  assert.ok(imageFrameView.imgWidth > 900, 'image scale 1.25 enlarges the 746u bubble box');
  await sync();
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === customFrameId).slots.big.kind, 'image');
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === customFrameId).slots.big.imgId, uploadedImgId);

  // Auto safe area for an image frame follows the opaque part of the image.
  const safeBeforeImage = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await evalPage(`document.querySelector('[data-frame-autosafe="${customFrameId}"]').click(); true`);
  await waitFor(async () => {
    await sync();
    const safe = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
    return safe && (safe.x !== safeBeforeImage.x || safe.y !== safeBeforeImage.y || safe.w !== safeBeforeImage.w || safe.h !== safeBeforeImage.h);
  }, 'image frame auto safe area', 6000);
  const safeAfterImage = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
  assert.ok(safeAfterImage.w >= 40 && safeAfterImage.h >= 40 && safeAfterImage.x + safeAfterImage.w <= 1026);

  // P4: slot-level svgPreset / svgCode through editor UI -> sanitized persistence -> render + preview.
  await evalPage(`(() => { const cb = document.querySelector('[data-frame-s1-on="${customFrameId}"]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-kind="${customFrameId}"][data-slot="big"]'); el.value = 'svg'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-preset="${customFrameId}"][data-slot="big"]'); el.value = 'roundrect'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-preset="${customFrameId}"][data-slot="small1"]'); el.value = 'star'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-code="${customFrameId}"][data-slot="small1"]'); el.value = '<circle cx="352" cy="561" r="18" onload="evil()" onclick="x()"/>'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-preset="${customFrameId}"][data-slot="small2"]'); el.value = 'zigzag'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  const slotSettings = store.settings.bubbleFrames.find((f) => f.id === customFrameId);
  assert.equal(slotSettings.slots.big.svgPreset, 'roundrect');
  assert.equal(slotSettings.slots.small1.svgPreset, 'star');
  assert.equal(slotSettings.slots.small1.svgCode, '<circle cx="352" cy="561" r="18"/>');
  assert.equal(slotSettings.slots.small2.svgPreset, 'zigzag');
  const previewHtml = await evalPage(`document.querySelector('[data-frame-name="${customFrameId}"]').previousElementSibling.innerHTML`);
  assert.match(previewHtml, /<circle[^>]*cx="352"[^>]*cy="561"[^>]*r="18"/, 'frame preview renders the slot svgCode');
  assert.match(previewHtml, /translate\(442 646\) scale\(/, 'frame preview maps the small slot preset into its classic box');
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  await roleClick();
  await sleep(250);
  const slotSvgView = JSON.parse(await evalPage(`JSON.stringify({
    frame: document.querySelector('#hj-oval').dataset.frame,
    bigShapeDisplay: document.querySelector('.hj-bshape').style.display,
    bigD: document.querySelector('.hj-bshape').getAttribute('d').slice(0, 20),
    s1EllipseDisplay: document.querySelector('.hj-b1').style.display,
    s1CircleR: document.querySelector('.hj-fslot-svg [data-slot="small1"] circle')?.getAttribute('r') || '',
    s1HasEvil: /onload|onclick/i.test(document.querySelector('.hj-fslot-svg [data-slot="small1"]')?.innerHTML || ''),
    s2PathTransform: document.querySelector('.hj-fslot-svg [data-slot="small2"] path')?.getAttribute('transform') || '',
    s2PathD: (document.querySelector('.hj-fslot-svg [data-slot="small2"] path')?.getAttribute('d') || '').slice(0, 1),
    s1Fill: document.querySelector('.hj-fslot-svg [data-slot="small1"]')?.getAttribute('fill') || ''
  })`));
  assert.equal(slotSvgView.frame, customFrameId);
  assert.equal(slotSvgView.bigShapeDisplay, '');
  assert.match(slotSvgView.bigD, /^M 146 15 H 762/, 'big slot svgPreset replaces the custom frame path');
  assert.equal(slotSvgView.s1EllipseDisplay, 'none');
  assert.equal(slotSvgView.s1CircleR, '18', 'small1 svgCode wins over its preset');
  assert.equal(slotSvgView.s1HasEvil, false, 'event handlers are stripped before persisting');
  assert.match(slotSvgView.s2PathTransform, /^translate\(442 646\) scale\(/, 'small2 preset is anchored to the classic small2 box');
  assert.equal(slotSvgView.s2PathD, 'M');
  assert.equal(slotSvgView.s1Fill, '#FFFFFF');

  // Big slot svgCode: replaces .hj-bshape with the sanitized custom geometry group.
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-preset="${customFrameId}"][data-slot="big"]'); el.value = ''; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const el = document.querySelector('[data-frame-slot-code="${customFrameId}"][data-slot="big"]'); el.value = '<rect x="200" y="100" width="400" height="300" fill="#00ff00"/>'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  await roleClick();
  await sleep(250);
  const bigCodeView = JSON.parse(await evalPage(`JSON.stringify({
    shapeDisplay: document.querySelector('.hj-bshape').style.display,
    rectFill: document.querySelector('.hj-fslot-svg [data-slot="big"] rect')?.getAttribute('fill') || ''
  })`));
  assert.equal(bigCodeView.shapeDisplay, 'none', 'big svgCode hides the built-in big shape');
  assert.equal(bigCodeView.rectFill, '#00ff00');
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === customFrameId).slots.big.svgCode, '<rect x="200" y="100" width="400" height="300" fill="#00ff00"/>');
  // Close the bubble before later drag/long-press checks and clear the slot SVG overrides.
  for (let i = 0; i < 5; i += 1) {
    if (!(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`))) break;
    await evalPage(`document.querySelector('#hj-oval').click(); true`);
    await sleep(260);
  }
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  // Auto safe area for a big-slot svgCode follows the rendered shape (rect 200..600 x 100..400), not the frame path.
  await evalPage(`document.querySelector('[data-frame-autosafe="${customFrameId}"]').click(); true`);
  const codeSafe = await waitFor(async () => {
    await sync();
    const safe = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
    return safe && safe.w > 150 && safe.w < 480 && safe.h > 150 ? safe : '';
  }, 'svgCode shape auto safe area', 6000);
  assert.ok(codeSafe.x >= 200 && codeSafe.x + codeSafe.w <= 650, 'svgCode safe area follows the rect x span (including the big slot dx=25 shift)');
  assert.ok(codeSafe.y >= 75 && codeSafe.y + codeSafe.h <= 425, 'svgCode safe area follows the rect y span');
  await evalPage(`(() => {
    for (const sel of ['[data-frame-slot-code="${customFrameId}"][data-slot="big"]', '[data-frame-slot-code="${customFrameId}"][data-slot="small1"]']) { const el = document.querySelector(sel); el.value = ''; el.dispatchEvent(new Event('change', { bubbles: true })); }
    for (const presets of [['big', ''], ['small1', ''], ['small2', '']]) { const el = document.querySelector('[data-frame-slot-preset="${customFrameId}"][data-slot="' + presets[0] + '"]'); el.value = presets[1]; el.dispatchEvent(new Event('change', { bubbles: true })); }
    return true;
  })()`);
  await sync();

  // Safe-area wrapping (original .dshwv-textsafe): narrow custom frame wraps text and grows vertically.
  await evalPage(`(() => {
    const put = (attr, value) => { const el = document.querySelector('[data-frame-' + attr + '="${customFrameId}"]'); el.value = String(value); el.dispatchEvent(new Event('change', { bubbles: true })); };
    put('safe-h', 200); put('safe-w', 300); put('safe-x', 363); put('safe-y', 250);
    return true;
  })()`);
  await sync();
  const narrowSafe = store.settings.bubbleFrames.find((f) => f.id === customFrameId).safe;
  assert.deepEqual(narrowSafe, { x: 363, y: 250, w: 300, h: 200 });
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  await roleClick();
  await sleep(250);
  const wrapView = JSON.parse(await evalPage(`JSON.stringify((() => {
    const oval = document.querySelector('#hj-oval');
    const layer = document.querySelector('#hj-bubble-quota');
    const ovalR = oval.getBoundingClientRect(), layerR = layer.getBoundingClientRect();
    const title = document.querySelector('#hj-title'), info = document.querySelector('.hj-info-row');
    const status = document.querySelector('.hj-status-row'), timer = document.querySelector('#hj-timer');
    return {
      textsafe: oval.classList.contains('hj-textsafe'),
      whiteSpace: getComputedStyle(info).whiteSpace,
      flexWrap: getComputedStyle(info).flexWrap,
      layerOverflow: getComputedStyle(layer).overflow,
      layerH: layerR.height, safeHpx: ovalR.height * (200 / 700),
      layerW: layerR.width, safeWpx: ovalR.width * (300 / 1026),
      titleH: title.getBoundingClientRect().height, titleFont: parseFloat(getComputedStyle(title).fontSize),
      statusH: status.getBoundingClientRect().height, timerH: timer.getBoundingClientRect().height,
      timerWhite: getComputedStyle(timer).whiteSpace
    };
  })())`));
  assert.equal(wrapView.textsafe, true);
  assert.equal(wrapView.whiteSpace, 'normal');
  assert.equal(wrapView.flexWrap, 'wrap');
  assert.equal(wrapView.layerOverflow, 'visible');
  assert.equal(wrapView.timerWhite, 'normal');
  assert.ok(Math.abs(wrapView.layerW - wrapView.safeWpx) < 2, 'text layer width equals the safe width');
  assert.ok(wrapView.layerH > wrapView.safeHpx, 'text layer height is auto and grows beyond the safe box');
  assert.ok(wrapView.titleH > wrapView.titleFont * 1.8, 'quota title wraps onto multiple lines');
  assert.ok(wrapView.statusH > wrapView.timerH * 1.4, 'status row wraps the timer below the 5h tag');
  // Card modules inherit the same wrap rules; then close the bubble again.
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  const tplWrapView = JSON.parse(await evalPage(`JSON.stringify({
    open: document.querySelector('#hj-thought').classList.contains('open'),
    itemWhite: getComputedStyle(document.querySelector('.hj-tpl-item')).whiteSpace,
    itemMaxW: getComputedStyle(document.querySelector('.hj-tpl-item')).maxWidth,
    rowWrap: getComputedStyle(document.querySelector('.hj-tpl-row')).flexWrap,
    itemW: document.querySelector('.hj-tpl-item').getBoundingClientRect().width,
    layerW: document.querySelector('#hj-bubble-template').getBoundingClientRect().width
  })`));
  assert.equal(tplWrapView.open, true, 'card step opened');
  assert.equal(tplWrapView.itemWhite, 'normal');
  assert.equal(tplWrapView.rowWrap, 'wrap');
  assert.ok(tplWrapView.itemW <= tplWrapView.layerW + 1, 'card item stays within the safe width');
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  assert.equal(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`), false, 'last non-quota card closes the bubble');

  // Restore the classic default and SVG big slot before the remaining checks.
  await evalPage(`(() => { const kind = document.querySelector('[data-frame-slot-kind="${customFrameId}"][data-slot="big"]'); kind.value = 'svg'; kind.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`(() => { const sel = document.querySelector('#be-default-frame'); sel.value = 'frame_classic'; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  assert.equal(store.settings.bubbleFrameId, 'frame_classic');
  assert.equal(store.settings.bubbleFrames.find((f) => f.id === customFrameId).slots.big.kind, 'svg');
  // Stock classic frame keeps the legacy nowrap / fixed-height look.
  await roleClick();
  await sleep(250);
  const classicWrapView = JSON.parse(await evalPage(`JSON.stringify({
    textsafe: document.querySelector('#hj-oval').classList.contains('hj-textsafe'),
    whiteSpace: getComputedStyle(document.querySelector('.hj-info-row')).whiteSpace,
    flexWrap: getComputedStyle(document.querySelector('.hj-info-row')).flexWrap
  })`));
  assert.equal(classicWrapView.textsafe, false);
  assert.equal(classicWrapView.whiteSpace, 'nowrap');
  assert.equal(classicWrapView.flexWrap, 'nowrap');
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  assert.equal(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`), false);

  // Desktop titlebar overlay (windowControlsOverlay) is excluded from the widget's movable range.
  await evalPage(`(() => {
    Object.defineProperty(navigator, 'windowControlsOverlay', { configurable: true, value: { visible: true, getTitlebarAreaRect: () => ({ x: 0, y: 0, width: window.innerWidth, height: 60 }) } });
    window.dispatchEvent(new Event('resize'));
    return true;
  })()`);
  await evalPage(`(() => {
    const el = document.querySelector('#hj-stage'); const r = el.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, button: 0, pointerId: 90, pointerType: 'mouse', clientX: r.left + 15 };
    el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, base, { clientY: r.top + 15 })));
    el.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, base, { clientY: r.top - 900 })));
    el.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, base, { clientY: r.top - 900 })));
    return true;
  })()`);
  const titlebarClamp = JSON.parse(await evalPage(`JSON.stringify({ innerH: window.innerHeight, bottom: window.__hajimi_widget_snapshot__().settings.bottom, width: document.querySelector('#hj-img').getBoundingClientRect().width || 196 })`));
  const titlebarBase = Math.ceil(titlebarClamp.width / 0.5945);
  assert.ok(titlebarClamp.bottom <= Math.max(0, titlebarClamp.innerH - titlebarBase - 60), 'top drag stops below the 60px titlebar overlay');
  await evalPage(`(() => { Object.defineProperty(navigator, 'windowControlsOverlay', { configurable: true, value: { visible: false } }); window.dispatchEvent(new Event('resize')); return true; })()`);
  await sync();

  // Touch long-press with the menu button hidden opens the menu after 1.5s (not earlier).
  await evalPage(`document.querySelector('#hj-burger').click(); true`);
  await evalPage(`(() => { const cb = document.querySelector('#hj-s-hideb'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  assert.equal(store.settings.hideBurger, true);
  await evalPage(`document.querySelector('#hj-menu').classList.remove('open'); true`);
  await evalPage(`(() => {
    const el = document.querySelector('#hj-stage'); const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, button: 0, pointerId: 91, pointerType: 'touch', clientX: r.left + 15, clientY: r.top + 15 };
    window.__lpInit = init; el.dispatchEvent(new PointerEvent('pointerdown', init));
    return true;
  })()`);
  await sleep(800);
  assert.equal(await evalPage(`document.querySelector('#hj-menu').classList.contains('open')`), false, 'long press does not fire before 1.5s');
  await sleep(900);
  assert.equal(await evalPage(`document.querySelector('#hj-menu').classList.contains('open')`), true, 'long press opens the menu at 1.5s');
  await evalPage(`(() => {
    const el = document.querySelector('#hj-stage'); const init = Object.assign({}, window.__lpInit, { clientY: window.__lpInit.clientY + 900 });
    el.dispatchEvent(new PointerEvent('pointerup', init));
    delete window.__lpInit;
    return true;
  })()`);
  await evalPage(`(() => { const cb = document.querySelector('#hj-s-hideb'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`document.querySelector('#hj-burger').click(); true`);
  await sync();
  assert.equal(store.settings.hideBurger, false);

  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);

  // Choice A/B, module library, link/font, split/merge and reminder cards.
  await evalPage(`document.querySelector('#be-add-choice').click(); true`);
  assert.match(await evalPage(`document.querySelector('#hj-modal-bd').textContent`), /A\/B 加权选择/);
  await evalPage(`document.querySelector('[data-seq-option-edit="2:1"]').click(); true`);
  await evalPage(`(() => {
    const name = document.querySelector('#be-card-name'); name.value = '选项 B 卡片'; name.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-row-add="0"]').click();
    return true;
  })()`);
  await evalPage(`(() => {
    const type = document.querySelector('.hj-edit-item[data-row="0"][data-item="1"] [data-field="type"]');
    type.value = 'link'; type.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await evalPage(`(() => {
    const link = document.querySelector('.hj-edit-item[data-row="0"][data-item="1"]');
    const text = link.querySelector('[data-field="text"]'); text.value = '测试链接'; text.dispatchEvent(new Event('input', { bubbles: true }));
    const href = link.querySelector('[data-field="href"]'); href.value = 'https://example.com/docs'; href.dispatchEvent(new Event('input', { bubbles: true }));
    const font = document.querySelector('.hj-edit-item[data-row="0"][data-item="0"] [data-field="font"]'); font.value = 'Georgia'; font.dispatchEvent(new Event('input', { bubbles: true }));
    window.__origPrompt = window.prompt; window.prompt = () => '测试模块库';
    document.querySelector('[data-mod-lib="0:1"]').click();
    window.prompt = window.__origPrompt;
    return true;
  })()`);
  await evalPage(`document.querySelector('[data-mod-split="0:1"]').click(); true`);
  assert.equal(await evalPage(`document.querySelectorAll('.hj-edit-row').length`), 2, 'module split creates a new row');
  await evalPage(`document.querySelector('[data-row-merge-up="1"]').click(); true`);
  assert.equal(await evalPage(`document.querySelectorAll('.hj-edit-row').length`), 1, 'row merge collapses rows');
  await evalPage(`document.querySelector('[data-lib-insert="0"]').click(); true`);
  assert.equal(await evalPage(`document.querySelectorAll('.hj-edit-row[data-row="0"] .hj-edit-item').length`), 3, 'module library insertion');
  await evalPage(`document.querySelector('#be-back').click(); true`);
  // Alert reminder card with an image module; wait/turn default reminder cards.
  await evalPage(`document.querySelector('[data-rem-edit="alert"]').click(); true`);
  await evalPage(`(() => {
    document.querySelector('[data-row-add="0"]').click();
    return true;
  })()`);
  await evalPage(`(() => {
    const type = document.querySelector('.hj-edit-item[data-row="0"][data-item="1"] [data-field="type"]');
    type.value = 'image'; type.dispatchEvent(new Event('change', { bubbles: true }));
    const sel = document.querySelector('.hj-edit-item [data-field="imageId"]');
    sel.value = ${JSON.stringify(uploadedImgId)}; sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await evalPage(`document.querySelector('#be-back').click(); true`);
  await evalPage(`document.querySelector('[data-rem-edit="wait"]').click(); document.querySelector('#be-back').click(); true`);
  await evalPage(`document.querySelector('[data-rem-edit="turn"]').click(); document.querySelector('#be-back').click(); true`);
  await evalPage(`(() => { const sel = document.querySelector('[data-opt-frame="2:1"]'); sel.value = ${JSON.stringify(customFrameId)}; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  await sync();
  const settings = store.settings;
  assert.equal(settings.bubbleSequence[2].type, 'choice');
  assert.equal(settings.bubbleSequence[2].options.length, 2);
  const optionB = settings.bubbleSequence[2].options[1];
  assert.equal(optionB.frameId, customFrameId, 'A/B option frame selection persists');
  const linkMod = optionB.rows[0].items.find((m) => m.type === 'link');
  assert.ok(linkMod, 'link module persisted');
  assert.equal(linkMod.href, 'https://example.com/docs');
  assert.equal(optionB.rows[0].items[0].font, 'Georgia');
  assert.equal(settings.moduleLibrary.length, 1);
  assert.equal(settings.moduleLibrary[0].moduleName, '测试链接');
  assert.ok(settings.reminderCards.alert && settings.reminderCards.wait && settings.reminderCards.turn);
  assert.ok(settings.reminderCards.alert.rows.some((row) => row.items.some((m) => m.type === 'image' && m.imageId === uploadedImgId)));

  // Per-item paint overrides remain a data-model/render feature (original v827 removed their UI):
  // no editor controls, but manually persisted frameOverride still renders with original semantics.
  assert.equal(await evalPage(`Boolean(document.querySelector('[data-seq-ov], [data-opt-ov], #be-card-override'))`), false);
  store.settings.bubbleSequence[0].frameOverride = { fill: '#ffeeaa', slots: { big: { fill: '#112233' } } };
  store.settings.bubbleSequence[1].frameOverride = { fill: '#fedcba' };
  store.settings.bubbleSequence[2].frameId = 'frame_roundrect';
  store.settings.bubbleSequence[2].frameOverride = { fill: '#ddeeff', dash: '6 4' };
  store.settings.bubbleSequence[2].options[0].frameOverride = { fill: '#aabbcc' };
  store.rev += 1;
  await sync();
  // Clicking the mascot shows the quota step with its own override; slot override beats top-level.
  await roleClick();
  await sleep(250);
  const stepOverridePaint = JSON.parse(await evalPage(`JSON.stringify({ bigFill: document.querySelector('.hj-bshape').getAttribute('fill'), smallFill: document.querySelector('.hj-b1').getAttribute('fill') })`));
  assert.equal(stepOverridePaint.bigFill, '#112233');
  assert.equal(stepOverridePaint.smallFill, '#ffeeaa');
  // Click once -> card step (card-level frameOverride).
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  assert.equal(await evalPage(`document.querySelector('.hj-bshape').getAttribute('fill')`), '#fedcba');
  // Second click -> choice. Option A has no own frameId, so it inherits the step frameId and uses
  // item.frameOverride || step.frameOverride (whole override wins; step dash is not merged).
  await evalPage(`window.__origRandom = Math.random; Math.random = () => 0; document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  const choiceOptionPaint = JSON.parse(await evalPage(`JSON.stringify({ fill: document.querySelector('.hj-bshape').getAttribute('fill'), dash: document.querySelector('.hj-bshape').getAttribute('stroke-dasharray') || '', quota: document.querySelector('#hj-bubble-quota').style.display, template: document.querySelector('#hj-bubble-template').style.display, frame: document.querySelector('#hj-oval').dataset.frame })`));
  assert.equal(choiceOptionPaint.frame, 'frame_roundrect');
  assert.equal(choiceOptionPaint.quota, '');
  assert.equal(choiceOptionPaint.template, 'none', 'option A is the quota option');
  assert.equal(choiceOptionPaint.fill, '#aabbcc', 'option override replaces the step override rather than deep-merging');
  assert.equal(choiceOptionPaint.dash, '', 'step dash must not leak through when the item frameOverride wins');
  // Close, then remove option A's override and reopen the same option: the step override now applies.
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(260);
  delete store.settings.bubbleSequence[2].options[0].frameOverride;
  store.rev += 1;
  await sync();
  await roleClick();
  await sleep(200);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(220);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(220);
  const stepFallbackPaint = JSON.parse(await evalPage(`JSON.stringify({ fill: document.querySelector('.hj-bshape').getAttribute('fill'), dash: document.querySelector('.hj-bshape').getAttribute('stroke-dasharray') || '', frame: document.querySelector('#hj-oval').dataset.frame })`));
  assert.equal(stepFallbackPaint.frame, 'frame_roundrect');
  assert.equal(stepFallbackPaint.fill, '#ddeeff', 'step override + step frameId apply when the option has neither');
  assert.equal(stepFallbackPaint.dash, '6 4');
  await evalPage(`Math.random = window.__origRandom; delete window.__origRandom; true`);

  // Force the weighted choice to option B and verify link/font/quick edit.
  await evalPage(`window.__origRandom = Math.random; Math.random = () => 0.99; true`);
  await roleClick();
  await sleep(200);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(220);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sleep(220);
  const choiceView = JSON.parse(await evalPage(`JSON.stringify({
    open: document.querySelector('#hj-thought').classList.contains('open'),
    hasLink: Boolean(document.querySelector('.hj-tpl-link')),
    href: document.querySelector('.hj-tpl-link')?.getAttribute('href') || '',
    font: document.querySelector('.hj-tpl-text')?.style.fontFamily || '',
    hasQuick: Boolean(document.querySelector('.hj-quick-edit'))
  })`));
  assert.equal(choiceView.open, true);
  assert.equal(choiceView.hasLink, true);
  assert.equal(choiceView.href, 'https://example.com/docs');
  assert.match(choiceView.font, /Georgia/);
  assert.equal(choiceView.hasQuick, true);
  assert.equal(await evalPage(`document.querySelector('.hj-bshape').getAttribute('fill')`), '#ffeedd', 'an option with its own frameId ignores the step override and uses its frame paint');
  // Quick edit is opened from the rendered text module via its pencil button.
  const quickOpen = await evalPage(`(() => {
    if (document.querySelector('#__hajimi_modal_mask__').classList.contains('open')) document.querySelector('#hj-modal-close').click();
    document.querySelector('#hj-thought').classList.add('open');
    const target = document.querySelector('.hj-tpl-item .hj-quick-edit');
    if (!target) return false;
    target.click();
    return Boolean(document.querySelector('#qe-text'));
  })()`);
  assert.equal(quickOpen, true, 'quick edit opens for rendered bubble text');
  await evalPage(`(() => {
    const ta = document.querySelector('#qe-text'); ta.value = '快速修改后的文本'; ta.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#hj-draft-save').click();
    return true;
  })()`);
  assert.ok((await evalPage(`document.querySelector('#hj-bubble-template').textContent`)).includes('快速修改后的文本'));
  await evalPage(`Math.random = window.__origRandom; delete window.__origRandom; true`);

  // Turn reminder card shows the spent placeholder.
  quotaNow = quota(65, 80);
  await sync();
  await sync({ events: { started: [{ sessionId: SESSION_ID, key: 'adv-start', at: Date.now() }], done: null } });
  quotaNow = quota(64.5, 79.5);
  await sync({ events: { started: [], done: { sessionId: SESSION_ID, key: 'adv-done', at: Date.now(), tokenUsage: { input: 1, output: 1, total: 2 }, tokenSteps: 1, model: 'model-a' } } });
  const turnReminder = await evalPage(`document.querySelector('#hj-bubble-template').textContent`);
  assert.match(turnReminder, /本轮消耗 -0\.50%/);
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-template').style.display`), 'flex');
  // The sidecar suppresses a replayed done key for the same target even if page-local dedupe is gone.
  await evalPage(`window.__hajimi_last_done_key__ = null; localStorage.removeItem('hajimi_last_notify_v1'); true`);
  await sync({ events: { started: [], done: { sessionId: SESSION_ID, key: 'adv-done', at: Date.now(), tokenUsage: { input: 1, output: 1, total: 2 }, tokenSteps: 1, model: 'model-a' } } });
  assert.equal(await evalPage(`window.__hajimi_last_done_key__`), null, 'duplicate done must not be redelivered by sidecar');

  // Wait reminder card shows prompt text and can be dismissed by clicking the bubble.
  quotaNow = quota(65, 80);
  await sync({ waits: [{ id: 'adv-wait', sessionId: SESSION_ID, kind: 'question', prompt: '需要你回答的测试问题', createdAt: Date.now() }] });
  const waitReminder = JSON.parse(await evalPage(`JSON.stringify({ display: document.querySelector('#hj-bubble-template').style.display, text: document.querySelector('#hj-bubble-template').textContent })`));
  assert.equal(waitReminder.display, 'flex');
  assert.match(waitReminder.text, /需要你回答的测试问题/);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`), false);
  await sync({ waits: [] });

  // Modular alert card with built-in image.
  quotaNow = quota(10, 80, { usedTodayRaw: 40, usedTodayPct: '40.0%' });
  await sync();
  await sync();
  const alertView = JSON.parse(await evalPage(`JSON.stringify({
    display: document.querySelector('#hj-bubble-template').style.display,
    text: document.querySelector('#hj-bubble-template').textContent,
    img: document.querySelector('.hj-tpl-img')?.src?.slice(0, 22) || '',
    quoteShown: document.querySelector('#hj-bubble-quote').style.display !== 'none'
  })`));
  assert.equal(alertView.display, 'flex');
  assert.equal(alertView.quoteShown, false);
  assert.match(alertView.text, /周额度预警/);
  assert.equal(alertView.img, 'data:image/png;base64,');

  // Centered fallback cards when bubble mode is globally off (wait / turn / alert; modules + images).
  quotaNow = quota(65, 80);
  await sync();
  await evalPage(`(() => { const cb = document.querySelector('#hj-s-bubble'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  assert.equal(store.settings.bubbleOn, false);
  await sync({ waits: [{ id: 'notice-wait', sessionId: SESSION_ID, kind: 'question', prompt: '兜底卡片问题', createdAt: Date.now() }] });
  const noticeWait = JSON.parse(await evalPage(`JSON.stringify({ open: document.querySelector('#hj-notice-mask').classList.contains('open'), text: document.querySelector('#hj-notice-body').textContent, bubble: document.querySelector('#hj-thought').classList.contains('open') })`));
  assert.equal(noticeWait.open, true, 'wait reminder falls back to centered card when bubble is off');
  assert.equal(noticeWait.bubble, false);
  assert.match(noticeWait.text, /兜底卡片问题/);
  await evalPage(`document.querySelector('#hj-notice-close').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-notice-mask').classList.contains('open')`), false, 'fallback card closes via its close button');
  await sync({ waits: [] });
  await sync({ events: { started: [{ sessionId: SESSION_ID, key: 'notice-start', at: Date.now() }], done: { sessionId: SESSION_ID, key: 'notice-turn', at: Date.now(), tokenUsage: { input: 1, output: 1, total: 2 }, tokenSteps: 1, model: 'model-a' } } });
  const noticeTurn = JSON.parse(await evalPage(`JSON.stringify({ open: document.querySelector('#hj-notice-mask').classList.contains('open'), text: document.querySelector('#hj-notice-body').textContent, bubble: document.querySelector('#hj-thought').classList.contains('open') })`));
  assert.equal(noticeTurn.open, true, 'turn reminder falls back to centered card when bubble is off');
  assert.equal(noticeTurn.bubble, false);
  assert.match(noticeTurn.text, /本轮消耗/);
  await evalPage(`document.querySelector('#hj-notice-close').click(); true`);
  quotaNow = quota(10, 80, { usedTodayRaw: 40, usedTodayPct: '40.0%' });
  await sync();
  await waitFor(async () => { await sync(); return evalPage(`document.querySelector('#hj-notice-mask').classList.contains('open')`); }, 'alert centered fallback card', 5000);
  const noticeAlert = JSON.parse(await evalPage(`JSON.stringify({ text: document.querySelector('#hj-notice-body').textContent, img: document.querySelector('#hj-notice-body .hj-tpl-img')?.src?.slice(0, 22) || '' })`));
  assert.match(noticeAlert.text, /周额度预警/);
  assert.equal(noticeAlert.img, 'data:image/png;base64,', 'alert fallback renders the image module');
  await evalPage(`document.querySelector('#hj-notice-close').click(); true`);
  await evalPage(`(() => { const cb = document.querySelector('#hj-s-bubble'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sync();
  assert.equal(store.settings.bubbleOn, true);

  // P1: background/other-session titles come from sidebar link aria-label, unknown sessions fall back to short ID.
  await evalPage(`(() => { const a = document.createElement('a'); a.id = 'test-sidebar-link'; a.setAttribute('href', '/c/bg-session-1234'); a.setAttribute('aria-label', '后台打磨会话 - Antigravity'); document.body.appendChild(a); return true; })()`);
  store.settings.reminderCards.wait.rows[0].items[0].text = '{session}';
  store.settings.sessionScope = 'all';
  store.settings.sessionNameKeep = 0;
  store.rev += 1;
  await sync();
  await sync({ waits: [{ id: 'p1-wait-bg', sessionId: 'bg-session-1234', kind: 'question', prompt: 'P1测试', createdAt: Date.now() }] });
  const bgTitle = await waitFor(async () => { const t = await evalPage(`document.querySelector('#hj-bubble-template').textContent`); return /后台打磨会话/.test(t) ? t : ''; }, 'sidebar session title used', 5000);
  assert.match(bgTitle, /后台打磨会话/);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sync({ waits: [] });
  await evalPage(`document.querySelector('#test-sidebar-link').remove(); true`);
  await sync({ waits: [{ id: 'p1-wait-unknown', sessionId: 'zz-session-9999', kind: 'question', prompt: 'P1未知', createdAt: Date.now() }] });
  const unknownTitle = await waitFor(async () => { const t = await evalPage(`document.querySelector('#hj-bubble-template').textContent`); return /zz-sessi/.test(t) ? t : ''; }, 'short session id fallback', 5000);
  assert.match(unknownTitle, /zz-sessi/);
  assert.equal(unknownTitle.includes('后台打磨会话'), false);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  await sync({ waits: [] });
  store.settings.reminderCards.wait.rows[0].items[0].text = '需要你处理';
  store.settings.sessionScope = 'current';
  store.settings.sessionNameKeep = 2;
  store.rev += 1;
  await sync();

  // About/self-check panel opened from the clickable version line.
  await evalPage(`document.querySelector('#hj-s-about').click(); true`);
  const aboutText = await evalPage(`document.querySelector('#hj-modal-bd').textContent`);
  assert.ok(aboutText.includes('v' + PLUGIN_VERSION), 'about panel shows the current plugin version');
  assert.match(aboutText, /protocol 3/);
  assert.match(aboutText, /数据目录/);
  await evalPage(`document.querySelector('#about-copy').click(); document.querySelector('#about-update').click(); true`);
  assert.match(await evalPage(`document.querySelector('#about-status').textContent`), /GitHub|已复制|复制失败/);
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

  // Ledger summary (active + archive), date folding, model share bars and archive export.
  await evalPage(`document.querySelector('#hj-s-ledger').click(); true`);
  await waitFor(async () => {
    await sync();
    return (await evalPage(`document.querySelector('#ml-summary')?.textContent || ''`)).includes('累计（活动+归档）');
  }, 'ledger summary reply');
  const summaryText = await evalPage(`document.querySelector('#ml-summary').textContent`);
  assert.match(summaryText, /今日/);
  assert.match(summaryText, /累计（活动\+归档）/);
  assert.match(summaryText, /1\.71M|1\.70M|2\.01M/);
  assert.ok((await evalPage(`document.querySelectorAll('details.hj-day-group').length`)) >= 2, 'date/month collapsible groups');
  assert.ok((await evalPage(`Boolean(document.querySelector('#hj-modal-bd div[style*="background:#4f6ef7"], #hj-modal-bd div[style*="background: rgb(79, 110, 247)"]'))`)), 'model share bar rendered');
  // The export button triggers a real anchor download; stub it during E2E so test runs
  // never write hajimi-records-archive*.jsonl into the user's Downloads folder. Capture
  // the Blob and download name instead, then verify the exported content.
  await evalPage(`(() => {
    window.__archiveExport = { name: '' };
    window.__archiveOrigCreate = URL.createObjectURL;
    window.__archiveOrigClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = (blob) => { window.__archiveBlob = blob; return 'blob:hajimi-e2e-archive'; };
    HTMLAnchorElement.prototype.click = function () { if (this.download) window.__archiveExport.name = this.download; };
    return true;
  })()`);
  try {
    await evalPage(`document.querySelector('#ml-archive-export').click(); true`);
    await sync();
    assert.match(await evalPage(`document.querySelector('#ml-export-state').textContent`), /已导出归档 2 条/);
    const exported = JSON.parse(await evalPage(`(async () => {
      const text = window.__archiveBlob ? await window.__archiveBlob.text() : '';
      return JSON.stringify({ name: window.__archiveExport.name, text });
    })()`));
    assert.equal(exported.name, 'hajimi-records-archive.jsonl');
    assert.match(exported.text, /archive-a/);
    assert.match(exported.text, /archive-b/);
  } finally {
    await evalPage(`(() => {
      URL.createObjectURL = window.__archiveOrigCreate;
      HTMLAnchorElement.prototype.click = window.__archiveOrigClick;
      delete window.__archiveBlob;
      delete window.__archiveExport;
      return true;
    })()`);
  }
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
});
