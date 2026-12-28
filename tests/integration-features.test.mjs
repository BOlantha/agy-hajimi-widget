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
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8v9sAAAAASUVORK5CYII=';
const SESSION_ID = 'abcdef12-3456-7890-abcd-ef1234567890';
const FIXED_RESET = Date.now() + 3600_000;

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
async function waitFor(fn, label, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(120);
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
    models: [
      { id: 'model-a', label: 'Model A', remainingPct: five.toFixed(1) + '%', resetMs: FIXED_RESET },
      { id: 'model-b', label: 'Model B', remainingPct: five.toFixed(1) + '%', resetMs: FIXED_RESET },
    ],
    accounts: [{ id: 'demo@example.com', label: 'demo@example.com', latestAt: Date.now() - 60_000 }],
    thirdParty: { window: '3p-weekly', remainingPct: '42.0%', remainingRaw: 42, sampledAt: Date.now() - 60_000, account: 'demo@example.com', accountLabel: 'demo@example.com', fallback: false },
    liveError: '',
    warnings: [],
    freshness: { checkedAt: Date.now(), weeklyAgeMs: 60_000, weeklyStale: false, fiveHourAgeMs: 0, fiveHourStale: false, thirdPartyAgeMs: 60_000 },
    ...extra,
  };
}
function makeWav(seconds = 0.6, sampleRate = 48000, freq = 440) {
  const samples = Math.floor(seconds * sampleRate);
  const dataSize = samples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < samples; i += 1) {
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * freq * i) / sampleRate) * 9000), 44 + i * 2);
  }
  return buf;
}

test('audio manager, bubble editor, manual refresh, guarded approval, snap/mobile, ledger and diagnostics', { timeout: 180_000 }, async (t) => {
  const edge = EDGE_PATHS.find((candidate) => fs.existsSync(candidate));
  if (!edge) {
    t.skip('Microsoft Edge is not installed');
    return;
  }
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-e2e-features-'));
  const profileDir = path.join(tempRoot, 'edge-profile');
  const dataDir = path.join(tempRoot, 'widget-data');
  const debugPort = await freePort();
  const pagePort = await freePort();
  const pageUrl = `http://127.0.0.1:${pagePort}/c/${SESSION_ID}`;
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><meta charset="utf-8"><title>Hajimi E2E Features</title></head><body><main id="app">feature target</main></body></html>');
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
    /Hajimi E2E Features/i.test(String(target.title || ''))
  );
  const page = await waitFor(findPage, 'Edge feature page', 20_000);
  const allowedOrigins = [`http://127.0.0.1:${pagePort}`];
  const evalPage = (expression) =>
    evalOnTarget(page.webSocketDebuggerUrl, expression).catch((error) => {
      console.error('EVAL_FAILED:', expression.replace(/\s+/g, ' ').slice(0, 180));
      throw error;
    });
  await waitFor(async () => (await evalPage('document.readyState')) === 'complete', 'page ready');

  const store = new StateStore({ dataDir });
  const now = Date.now();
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
    {
      id: 'seed-r2', type: 'records.add', record: {
        ts: now - 10 * 86400_000, turnKey: 'seed-r2', model: 'model-b', spendKnown: true, spent5h: '-0.50%', remWeekly: '70.0%', rem5h: '85.0%',
        tokens: { input: 1000, cache: 0, output: 0, total: 1000 },
      },
    },
  ]);
  const states = new Map();
  let quotaNow = quota();
  const sync = (extra = {}) => syncOnce({
    port: debugPort, quota: quotaNow, store, targetStates: states, allowedOrigins, ...extra,
  });
  const script = buildInjectScript({ quota: quotaNow, bootstrap: store.getStateBundle(), version: '0.1.0', force: false });
  assert.ok(Buffer.byteLength(script) < 240_000);
  assert.equal(await sync(), 1);
  await sync();
  assert.equal(await evalPage(`Boolean(document.getElementById('__hajimi_floating_widget__'))`), true);
  const initialThird = JSON.parse(await evalPage(`JSON.stringify({
    text: document.querySelector('#hj-third').textContent,
    display: document.querySelector('#hj-third').style.display
  })`));
  assert.equal(initialThird.text, '3P 周剩余 42.0%');
  assert.equal(initialThird.display, '');

  const roleClick = async () => {
    await evalPage(`(() => {
      const el = document.querySelector('#hj-stage');
      const r = el.getBoundingClientRect();
      const init = { bubbles: true, cancelable: true, button: 0, pointerId: 77, pointerType: 'mouse', clientX: r.left + 15, clientY: r.top + 15 };
      el.dispatchEvent(new PointerEvent('pointerdown', init));
      el.dispatchEvent(new PointerEvent('pointerup', init));
      return true;
    })()`);
  };
  const uploadThroughPicker = async (buttonSelector, name, mime, bytes) => {
    const b64 = Buffer.from(bytes).toString('base64');
    await evalPage(`(() => {
      window.__pickedInput = null;
      window.__origInputClick = HTMLInputElement.prototype.click;
      HTMLInputElement.prototype.click = function () { window.__pickedInput = this; };
      document.querySelector(${JSON.stringify(buttonSelector)}).click();
      return true;
    })()`);
    await evalPage(`(() => {
      const inp = window.__pickedInput;
      HTMLInputElement.prototype.click = window.__origInputClick;
      delete window.__origInputClick;
      if (!inp) return false;
      const bin = atob(${JSON.stringify(b64)});
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], ${JSON.stringify(name)}, { type: ${JSON.stringify(mime)} }));
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
  };

  // --- Audio import, decode, crop/save, preview DOM, custom group, sound selection ---
  const wav = makeWav();
  await evalPage(`document.querySelector('#hj-s-audio-panel').click(); true`);
  await uploadThroughPicker('#au-add', '测试音频.wav', 'audio/wav', wav);
  await waitFor(async () => (await evalPage(`Boolean(document.querySelector('#au-save-clip'))`)) === true, 'audio decode and crop editor');
  const cropLabels = JSON.parse(await evalPage(`JSON.stringify({
    start: document.querySelector('#au-start')?.max,
    preview: Boolean(document.querySelector('#au-full-audio')?.src.startsWith('data:audio/wav;base64,'))
  })`));
  assert.ok(Number(cropLabels.start) > 0.5);
  assert.equal(cropLabels.preview, true);
  await evalPage(`(() => {
    const start = document.querySelector('#au-start'); start.value = '0.05'; start.dispatchEvent(new Event('input', { bubbles: true }));
    const end = document.querySelector('#au-end'); end.value = '0.22'; end.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#au-preview').click();
    document.querySelector('#au-save-clip').click();
    return true;
  })()`);
  await waitFor(async () => (await evalPage(`Boolean(document.querySelector('[data-edit-audio]'))`)) === true, 'saved audio clip UI');
  await sync();
  await sync();
  const audioClip = store.resources.find((r) => r.kind === 'audio');
  assert.ok(audioClip, 'audio resource persisted');
  assert.equal(audioClip.mime, 'audio/wav');
  const fullWavBytes = wav.length;
  assert.ok(audioClip.size < fullWavBytes, 'cropped WAV is smaller than the full source');
  const audioDom = JSON.parse(await evalPage(`JSON.stringify({
    audio: Boolean(document.querySelector('audio[controls]')?.src.startsWith('data:audio/wav;base64,')),
    originalSize: ${audioClip.size}
  })`));
  assert.equal(audioDom.audio, true);

  await evalPage(`document.querySelector('#au-add-group').click(); true`);
  const groupId = await waitFor(async () => {
    const snap = JSON.parse(await evalPage(`JSON.stringify(window.__hajimi_widget_snapshot__().settings)`));
    return snap.customSoundGroups?.[0]?.id || '';
  }, 'new custom sound group');
  await evalPage(`(() => {
    const sel = document.querySelector('[data-group-slot="press:${groupId}"]');
    sel.value = ${JSON.stringify(audioClip.id)};
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.customSoundGroups[0].press, audioClip.id);
  await evalPage(`document.querySelector('#hj-modal-close').click(); document.querySelector('#hj-s-sound-panel').click(); true`);
  const packOptions = await evalPage(`Array.from(document.querySelectorAll('#m-pack option')).map(o => o.value).join('|')`);
  assert.match(packOptions, new RegExp(groupId));
  await evalPage(`(() => {
    const sel = document.querySelector('#m-pack'); sel.value = ${JSON.stringify(groupId)}; sel.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('#hj-draft-save').click();
    return true;
  })()`);
  await sync();
  assert.equal(store.settings.pressPack, groupId);

  // --- Guarded approval wait: heuristic alone never displays; visible Allow/Deny unlocks it ---
  await sync({ waits: [{ id: 'heuristic-without-controls', sessionId: SESSION_ID, kind: 'approval', heuristic: true, prompt: '工具调用等待确认' }] });
  const hiddenApproval = JSON.parse(await evalPage(`JSON.stringify({
    display: getComputedStyle(document.querySelector('#hj-bubble-wait')).display,
    seen: JSON.parse(localStorage.getItem('hajimi_wait_seen_v1') || '[]')
  })`));
  assert.equal(hiddenApproval.display, 'none');
  assert.equal(hiddenApproval.seen.includes('heuristic-without-controls'), false);

  await evalPage(`(() => { const d = document.createElement('div'); d.id = 'fake-approval'; d.setAttribute('role', 'dialog'); d.innerHTML = '<button>Allow once</button><button>Deny</button>'; document.body.appendChild(d); return true; })()`);
  const approvalWait = { id: 'heuristic-with-dialog', sessionId: SESSION_ID, kind: 'approval', heuristic: true, prompt: '工具调用等待确认：run_command' };
  await sync({ waits: [approvalWait] });
  const shownApproval = JSON.parse(await evalPage(`JSON.stringify({
    display: document.querySelector('#hj-bubble-wait').style.display,
    title: document.querySelector('#hj-wait-title').textContent,
    text: document.querySelector('#hj-wait-text').textContent
  })`));
  assert.deepEqual(shownApproval, { display: 'flex', title: '等待你授权', text: '工具调用等待确认：run_command' });
  await roleClick();
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-wait').style.display`), 'flex', 'role click must not dismiss wait by default');
  store.applySettingsPatch({ waitCharClose: true });
  await sync({ waits: [approvalWait] });
  await roleClick();
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-wait').style.display`), 'none', 'role click closes wait when enabled');
  await sync({ waits: [approvalWait], refreshQuota: async () => quotaNow });
  await evalPage(`document.querySelector('#fake-approval').remove(); true`);
  await sync({ waits: [] });

  // --- Manual quota refresh through the mascot click / outbox / reply loop, including failure tag ---
  quotaNow = quota(65, 80, { liveError: 'old error' });
  await sync();
  const refreshQuota = quota(55, 90, {
    liveError: 'LS HTTP 401',
    warnings: ['5h 实时：LS HTTP 401'],
    thirdParty: { window: '3p-weekly', remainingPct: '33.0%', remainingRaw: 33, sampledAt: Date.now(), account: 'demo@example.com', accountLabel: 'demo@example.com', fallback: false },
    freshness: { checkedAt: Date.now(), weeklyAgeMs: 60_000, weeklyStale: false, fiveHourAgeMs: 0, fiveHourStale: false, thirdPartyAgeMs: 0 },
  });
  // Host tick still carries the old snapshot; only the refresh op reply carries the new values.
  await roleClick();
  const outboxDuring = Number(await evalPage(`window.__hajimi_widget_snapshot__().outbox`));
  assert.ok(outboxDuring > 0, 'mascot click queues a quota.refresh operation');
  await sync({ quota: quota(65, 80, { liveError: 'old error' }), refreshQuota: async () => refreshQuota });
  await sync({ quota: refreshQuota });
  const refreshed = JSON.parse(await evalPage(`JSON.stringify({
    pct: window.__hajimi_quota__.remainingPct,
    five: window.__hajimi_quota__.fiveHourPct,
    third: window.__hajimi_quota__.thirdParty?.remainingPct,
    thirdText: document.querySelector('#hj-third').textContent,
    tag: document.querySelector('#hj-tag').textContent
  })`));
  assert.equal(refreshed.pct, '55.0%');
  assert.equal(refreshed.five, '90.0%');
  assert.equal(refreshed.third, '33.0%');
  assert.equal(refreshed.thirdText, '3P 周剩余 33.0%');
  assert.equal(refreshed.tag, '5h');
  await sleep(1100);
  assert.equal(await evalPage(`document.querySelector('#hj-big').textContent`), '55.0%');

  // Failure is visible as a short-lived retry marker on the 5h tag.
  await roleClick();
  await sync({ quota: refreshQuota, refreshQuota: async () => { throw new Error('simulated refresh failure'); } });
  assert.equal(await evalPage(`document.querySelector('#hj-tag').textContent`), '!');
  quotaNow = refreshQuota;

  // --- Snap ratio mode with preview and persistence ---
  await evalPage(`document.querySelector('#hj-s-snap-panel').click(); true`);
  await evalPage(`(() => {
    const mode = document.querySelector('#ms-mode'); mode.value = 'ratio'; mode.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await evalPage(`(() => {
    const left = document.querySelector('#ms-l'); left.value = '20'; left.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  const snapPreview = JSON.parse(await evalPage(`JSON.stringify({
    zone: document.querySelectorAll('.hj-snap-zone')[0]?.style.width,
    leftValue: document.querySelector('#ms-l')?.value
  })`));
  assert.equal(snapPreview.zone, '20%');
  await evalPage(`document.querySelector('#hj-draft-save').click(); true`);
  await sync();
  assert.equal(store.settings.snapMode, 'ratio');
  assert.equal(store.settings.snapLeftRatio, 0.2);

  // --- Mobile long press opens the menu (synthetic touch pointer) ---
  await evalPage(`(() => {
    const el = document.querySelector('#hj-stage');
    const r = el.getBoundingClientRect();
    window.__touchInit = { bubbles: true, cancelable: true, button: 0, pointerId: 91, pointerType: 'touch', clientX: r.left + 15, clientY: r.top + 15 };
    el.dispatchEvent(new PointerEvent('pointerdown', window.__touchInit));
    return true;
  })()`);
  await sleep(780);
  assert.equal(await evalPage(`document.querySelector('#hj-menu').classList.contains('open')`), true, 'long press opens menu');
  await evalPage(`document.querySelector('#hj-stage').dispatchEvent(new PointerEvent('pointerup', window.__touchInit)); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-menu').classList.contains('open')`), false);

  // --- Bubble gallery, card editor (text/randomText/image/styles), drag reorder, save & reset ---
  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); true`);
  await uploadThroughPicker('#be-add-img', 'pixel.png', 'image/png', Buffer.from(TINY_PNG.split(',')[1], 'base64'));
  const bubbleImage = await waitFor(async () => {
    const snap = JSON.parse(await evalPage(`JSON.stringify(window.__hajimi_widget_snapshot__().resources)`));
    return snap > 1 ? 'bubble-present' : '';
  }, 'bubble gallery upload');
  assert.equal(bubbleImage, 'bubble-present');
  await sync();
  await sync();
  const bubbleId = store.resources.find((r) => r.kind === 'bubble')?.id;
  assert.ok(bubbleId);
  await waitFor(async () => (await evalPage(`document.querySelectorAll('.hj-gallery-item img').length`)) === 1, 'bubble gallery thumbnail');

  await evalPage(`document.querySelector('#be-add-card').click(); true`);
  await evalPage(`(() => {
    const name = document.querySelector('#be-card-name'); name.value = '测试卡'; name.dispatchEvent(new Event('input', { bubbles: true }));
    const mod = document.querySelector('.hj-edit-item[data-row="0"][data-item="0"]');
    const text = mod.querySelector('[data-field="text"]'); text.value = 'Hello {quota}'; text.dispatchEvent(new Event('input', { bubbles: true }));
    const size = mod.querySelector('[data-field="size"]'); size.value = '20'; size.dispatchEvent(new Event('input', { bubbles: true }));
    const rgb = mod.querySelector('[data-field="rgb"]'); rgb.value = 'galaxy'; rgb.dispatchEvent(new Event('change', { bubbles: true }));
    const bg = mod.querySelector('[data-field="bg"]'); bg.value = '#eef2ff'; bg.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-row-add="0"]').click();
    return true;
  })()`);
  await evalPage(`(() => {
    const type = document.querySelector('.hj-edit-item[data-row="0"][data-item="1"] [data-field="type"]');
    type.value = 'randomText'; type.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  await evalPage(`(() => {
    const area = document.querySelector('.hj-edit-item[data-row="0"][data-item="1"] [data-field="randomText"]');
    area.value = ${JSON.stringify('3|Alpha\n1|Beta')}; area.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#be-add-row').click();
    document.querySelector('[data-row-add="1"]').click();
    const type = document.querySelector('.hj-edit-item[data-row="1"][data-item="0"] [data-field="type"]');
    type.value = 'image'; type.dispatchEvent(new Event('change', { bubbles: true }));
    const imgSel = document.querySelector('.hj-edit-item[data-row="1"][data-item="0"] [data-field="imageId"]');
    imgSel.value = ${JSON.stringify(bubbleId)}; imgSel.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  // Drag the image row (row 1) before the text row (row 0) through real DragEvent objects.
  const dragResult = await evalPage(`(() => {
    const handle = document.querySelector('.hj-edit-row[data-row="1"] .hj-drag-handle[data-drag="row"]');
    const target = document.querySelector('.hj-edit-row[data-row="0"]');
    const dt = new DataTransfer();
    const fire = (el, type) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    fire(handle, 'dragstart');
    fire(target, 'dragover');
    fire(target, 'drop');
    fire(handle, 'dragend');
    return JSON.stringify({ firstType: document.querySelector('.hj-edit-item[data-row="0"][data-item="0"] [data-field="type"]')?.value });
  })()`);
  assert.equal(JSON.parse(dragResult).firstType, 'image', 'drag reorders rows');
  await evalPage(`document.querySelector('#be-back').click(); true`);
  const seqAfter = await evalPage(`Array.from(document.querySelectorAll('.hj-seq-item')).length`);
  assert.equal(seqAfter, 3);
  await sync();
  const seq = store.settings.bubbleSequence;
  assert.equal(seq.length, 3);
  const card = seq[2];
  assert.equal(card.name, '测试卡');
  assert.equal(card.rows[0].items[0].type, 'image');
  assert.equal(card.rows[0].items[0].imageId, bubbleId);
  const textMod = card.rows[1].items[0];
  assert.equal(textMod.type, 'text');
  assert.equal(textMod.text, 'Hello {quota}');
  assert.equal(textMod.size, 20);
  assert.equal(textMod.rgb, 'galaxy');
  assert.equal(textMod.bg, '#eef2ff');
  const randomMod = card.rows[1].items[1];
  assert.equal(randomMod.type, 'randomText');
  assert.deepEqual(randomMod.randomText, [{ text: 'Alpha', weight: 3 }, { text: 'Beta', weight: 1 }]);

  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);
  // Closed -> quota (index 0); oval click -> default quote card (index 1); oval click -> custom card (index 2).
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-title').textContent`), 'Gemini 周额度');
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-custom').style.display`), 'flex');
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-template').style.display`), 'flex');
  assert.ok((await evalPage(`document.querySelector('#hj-bubble-template').textContent`)).length > 0);
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  const tpl = JSON.parse(await evalPage(`JSON.stringify({
    open: document.querySelector('#hj-thought').classList.contains('open'),
    text: document.querySelector('#hj-bubble-template').textContent,
    img: document.querySelector('.hj-tpl-img')?.src?.slice(0, 22) || '',
    galaxy: Boolean(document.querySelector('.hj-tpl-text.hj-rgb-galaxy')),
    size: document.querySelector('.hj-tpl-text')?.style.fontSize || '',
    bg: Array.from(document.querySelectorAll('.hj-tpl-item')).map((el) => el.style.background || '').join('|')
  })`));
  assert.equal(tpl.open, true);
  assert.match(tpl.text, /Hello 55\.0%/);
  assert.match(tpl.text, /Alpha|Beta/);
  assert.equal(tpl.img, 'data:image/png;base64,');
  assert.equal(tpl.galaxy, true);
  assert.equal(tpl.size, '20px');
  assert.ok(tpl.bg.includes('238') || /eef2ff/i.test(tpl.bg), 'module background persists into the rendered card');
  const chosenText = tpl.text;
  await sync();
  await sleep(1150);
  assert.equal(await evalPage(`document.querySelector('#hj-bubble-template').textContent`), chosenText, 'random text stays stable for this bubble session');
  await evalPage(`document.querySelector('#hj-oval').click(); true`);
  assert.equal(await evalPage(`document.querySelector('#hj-thought').classList.contains('open')`), false, 'clicking the last sequence item closes the bubble');

  await evalPage(`document.querySelector('#hj-s-bubble-editor').click(); document.querySelector('#be-reset').click(); true`);
  await sync();
  assert.equal(store.settings.bubbleSequence.length, 2);
  assert.equal(store.settings.bubbleSequence[0].type, 'quota');
  assert.equal(store.settings.bubbleSequence[1].rows[0].items[0].type, 'randomQuote');
  await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

  // --- Ledger: optional cost, per-model aggregate, range/model/text filters and persistence ---
  await evalPage(`document.querySelector('#hj-s-ledger').click(); true`);
  const ledgerInitial = await evalPage(`document.querySelector('#hj-modal-bd').textContent`);
  assert.match(ledgerInitial, /按模型 token 聚合/);
  assert.match(ledgerInitial, /未启用/);
  await evalPage(`(() => { const c = document.querySelector('#ml-cost-on'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  for (const [sel, value] of [['#ml-pi', '2'], ['#ml-pc', '0.5'], ['#ml-po', '4'], ['#ml-cur', 'USD']]) {
    await evalPage(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  }
  const ledgerCost = await evalPage(`document.querySelector('#hj-modal-bd').textContent`);
  assert.match(ledgerCost, /\$4\.0020/);
  assert.match(ledgerCost, /model-a/);
  assert.match(ledgerCost, /model-b/);
  assert.match(ledgerCost, /显示 2 \/ 活动账本 2 条/);
  await evalPage(`(() => { const el = document.querySelector('#ml-model'); el.value = 'model-a'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  assert.match(await evalPage(`document.querySelector('#hj-modal-bd').textContent`), /显示 1 \/ 活动账本 2 条/);
  await evalPage(`(() => { const el = document.querySelector('#ml-search'); el.value = 'definitely-no-match'; el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  assert.match(await evalPage(`document.querySelector('#hj-modal-bd').textContent`), /显示 0 \/ 活动账本 2 条/);
  await evalPage(`(() => { const el = document.querySelector('#ml-search'); el.value = ''; el.dispatchEvent(new Event('change', { bubbles: true })); const m = document.querySelector('#ml-model'); m.value = 'all'; m.dispatchEvent(new Event('change', { bubbles: true })); const r = document.querySelector('#ml-range'); r.value = 'today'; r.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  assert.match(await evalPage(`document.querySelector('#hj-modal-bd').textContent`), /显示 1 \/ 活动账本 2 条/);
  await evalPage(`document.querySelector('#hj-draft-save').click(); true`);
  await sync();
  assert.equal(store.settings.costEstimateOn, true);
  assert.equal(store.settings.priceInput, 2);
  assert.equal(store.settings.priceCache, 0.5);
  assert.equal(store.settings.priceOutput, 4);
  assert.equal(store.settings.priceCurrency, 'USD');

  // --- Diagnostics live refresh, masked accounts, 3p/live error, subagent setting & notification ---
  await evalPage(`document.querySelector('#hj-s-diag').click(); true`);
  const diagOpen = await evalPage(`document.querySelector('#hj-modal-bd').textContent`);
  assert.match(diagOpen, /de\*\*\*@example\.com/);
  assert.equal(diagOpen.includes('demo@example.com'), false, 'diagnostics must mask the account email');
  const diagLiveBefore = await evalPage(`document.querySelector('#diag-live').textContent`);
  assert.match(diagLiveBefore, /3P周：33\.0%/);
  assert.match(diagLiveBefore, /LS HTTP 401/);
  const diagUpdate = quota(71, 95, {
    liveError: 'refreshed live error',
    warnings: ['5h 实时：refreshed live error'],
    thirdParty: { window: '3p-weekly', remainingPct: '44.0%', remainingRaw: 44, sampledAt: Date.now(), account: 'demo@example.com', accountLabel: 'demo@example.com', fallback: false },
    freshness: { checkedAt: Date.now(), weeklyAgeMs: 60_000, weeklyStale: false, fiveHourAgeMs: 0, fiveHourStale: false, thirdPartyAgeMs: 0 },
  });
  quotaNow = diagUpdate;
  await sync();
  const diagLiveAfter = await evalPage(`document.querySelector('#diag-live').textContent`);
  assert.match(diagLiveAfter, /71\.0%/);
  assert.match(diagLiveAfter, /44\.0%/);
  assert.match(diagLiveAfter, /refreshed live error/, 'open diagnostics self-refresh on host telemetry');
  const diagRefreshNext = quota(73, 96, { liveError: '', warnings: [], thirdParty: diagUpdate.thirdParty });
  await evalPage(`document.querySelector('#md-refresh').click(); true`);
  await sync({ quota: diagUpdate, refreshQuota: async () => diagRefreshNext });
  assert.match(await evalPage(`document.querySelector('#diag-live').textContent`), /73\.0%/, 'diagnostic refresh button uses manual refresh');
  quotaNow = diagRefreshNext;
  await evalPage(`(() => { const c = document.querySelector('#md-subagent'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#hj-draft-save').click(); return true; })()`);
  await sync();
  assert.equal(store.settings.subagentNotify, true);

  // A subagent completion is routed to the page only when the subagent setting is enabled.
  quotaNow = quota(73, 96, { liveError: '', warnings: [], thirdParty: diagUpdate.thirdParty });
  await sync({ events: { started: [{ sessionId: 'sub-session-1', key: 'sub-start-1', at: Date.now(), subagent: true }], done: null } });
  quotaNow = quota(72.5, 95.5, { liveError: '', warnings: [], thirdParty: diagUpdate.thirdParty });
  await sync({ events: { started: [], done: { sessionId: 'sub-session-1', key: 'sub-done-1', at: Date.now(), subagent: true, tokenUsage: { input: 10, output: 2, total: 12 }, tokenSteps: 1, model: 'sub-model' } } });
  assert.equal(store.records[0].sessionId, 'sub-session-1');
  assert.equal(await evalPage(`document.querySelector('#hj-title').textContent`), '本次 5h 额度花费');

  // Delete the audio clip through the UI; the sidecar resource must disappear after sync.
  await roleClick();
  await sync({ quota: quotaNow, refreshQuota: async () => quotaNow });
  await evalPage(`document.querySelector('#hj-s-audio-panel').click(); true`);
  await waitFor(async () => (await evalPage(`Boolean(document.querySelector('[data-del-audio]'))`)) === true, 'audio clip in manager');
  await evalPage(`document.querySelector('[data-del-audio]').click(); true`);
  await sync();
  assert.equal(store.resources.some((r) => r.kind === 'audio'), false);
});
