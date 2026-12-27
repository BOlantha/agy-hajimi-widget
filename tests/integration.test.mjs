import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  evalOnTarget,
  selectInjectedTargets,
  syncOnce,
} from '../sidecars/widget/main.mjs';
import { StorageMirror } from '../sidecars/widget/storage.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8v9sAAAAASUVORK5CYII=';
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
  throw new Error(
    `Timed out waiting for ${label}${lastError ? ': ' + lastError.message : ''}`
  );
}

async function getTargets(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  return response.json();
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } catch {}
  } else {
    try {
      child.kill('SIGKILL');
    } catch {}
  }
}

function quota(fiveHourRaw) {
  return {
    remainingRaw: 65,
    remainingPct: '65.0%',
    usedTodayRaw: 12.3,
    usedTodayPct: '12.3%',
    fiveHourRaw,
    fiveHourPct: fiveHourRaw.toFixed(1) + '%',
    fiveHourResetMs: FIXED_RESET,
    daily7: [{ label: '12-28', spent: 12.3 }],
  };
}

test(
  'headless Edge: injection, turn spend, escaping, TTL=0 and disk recovery',
  { timeout: 90_000 },
  async (t) => {
    const edge = EDGE_PATHS.find((candidate) => fs.existsSync(candidate));
    if (!edge) {
      t.skip('Microsoft Edge is not installed');
      return;
    }

    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-e2e-'));
    const profileDir = path.join(tempRoot, 'edge-profile');
    const storagePath = path.join(tempRoot, 'storage.json');
    const debugPort = await freePort();
    const pagePort = await freePort();
    const pageUrl = `http://127.0.0.1:${pagePort}/c/abcdef12-3456-7890-abcd-ef1234567890`;

    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        '<!doctype html><html><head><meta charset="utf-8">' +
          '<title>Hajimi E2E - Antigravity</title></head>' +
          '<body><main id="app">integration target</main></body></html>'
      );
    });
    await new Promise((resolve) =>
      server.listen(pagePort, '127.0.0.1', resolve)
    );

    const child = spawn(
      edge,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-extensions',
        '--remote-allow-origins=*',
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${profileDir}`,
        pageUrl,
      ],
      { stdio: 'ignore', windowsHide: true }
    );

    t.after(async () => {
      killTree(child);
      await new Promise((resolve) => server.close(resolve));
      await sleep(300);
      try {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      } catch {}
    });

    const findPage = async () => {
      const targets = await getTargets(debugPort);
      return targets.find(
        (target) =>
          target.type === 'page' &&
          String(target.url || '').startsWith(`http://127.0.0.1:${pagePort}/`) &&
          /antigravity/i.test(String(target.title || ''))
      );
    };
    const page = await waitFor(findPage, 'Edge test page', 20_000);
    const allowedOrigins = [`http://127.0.0.1:${pagePort}`];
    assert.equal(selectInjectedTargets([page], allowedOrigins).length, 1);
    const evalPage = (expression) =>
      evalOnTarget(page.webSocketDebuggerUrl, expression);
    await waitFor(
      async () => (await evalPage('document.readyState')) === 'complete',
      'page ready'
    );

    const mirror = new StorageMirror({ filePath: storagePath });
    const maliciousName =
      '<img id="role-xss" src=x onerror="window.__roleXss=1">';
    const seeded = mirror.save({
      rev: 5,
      settings: JSON.stringify({ width: 196 }),
      records: '[]',
      resources: JSON.stringify({
        roles: [{ id: 'r_demo', name: maliciousName, uri: TINY_PNG }],
        gifs: [],
      }),
    });
    assert.deepEqual(seeded, { saved: true, rev: 5 });

    const states = new Map();
    const sync = (extra = {}) =>
      syncOnce({
        port: debugPort,
        mirror,
        targetStates: states,
        allowedOrigins,
        ...extra,
      });
    const initialQuota = quota(80);
    assert.equal(await sync({ quota: initialQuota }), 1);

    const snapshot = JSON.parse(
      await evalPage(`JSON.stringify({
        root: Boolean(document.getElementById('__hajimi_floating_widget__')),
        title: document.querySelector('#hj-title')?.textContent,
        big: document.querySelector('#hj-big')?.textContent,
        version: document.querySelector('.hj-ver')?.textContent,
        update: typeof window.__hajimi_widget_update__,
        started: typeof window.__hajimi_turn_started__,
        protocol: window.__hajimi_widget_protocol__,
        quota: window.__hajimi_quota__?.fiveHourRaw,
        width: document.querySelector('#hj-img')?.style.width
      })`)
    );
    assert.equal(snapshot.root, true);
    assert.equal(snapshot.title, 'Gemini 周额度');
    assert.equal(snapshot.big, '65.0%');
    assert.equal(snapshot.version, 'v1.2.1');
    assert.equal(snapshot.update, 'function');
    assert.equal(snapshot.started, 'function');
    assert.equal(snapshot.protocol, 2);
    assert.equal(snapshot.quota, 80);
    assert.equal(snapshot.width, '196px');

    // Host DOM removal must self-heal instead of leaving a live update() with no root.
    await evalPage(`document.getElementById('__hajimi_floating_widget__').remove(); true`);
    assert.equal(await sync({ quota: initialQuota }), 1);
    assert.equal(
      await evalPage(`Boolean(document.getElementById('__hajimi_floating_widget__')?.isConnected) && window.__hajimi_widget_protocol__ === 2`),
      true
    );

    // Resource names come from filenames / disk: they must render as text.
    await evalPage(`document.querySelector('#hj-s-res-panel').click(); true`);
    const roleModal = JSON.parse(
      await evalPage(`JSON.stringify({
        probe: Boolean(document.querySelector('#role-xss')),
        flag: window.__roleXss || 0,
        text: Array.from(document.querySelectorAll('#__hajimi_modal_mask__ .hj-res-item span'))
          .map((el) => el.textContent).join(' | '),
        thumbOk: document.querySelectorAll('#__hajimi_modal_mask__ .hj-res-item')[1]?.querySelector('.hj-res-thumb')?.src
          === ${JSON.stringify(TINY_PNG)}
      })`)
    );
    assert.equal(roleModal.probe, false);
    assert.equal(roleModal.flag, 0);
    assert.match(roleModal.text, /<img id="role-xss"/);
    assert.equal(roleModal.thumbOk, true);
    await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

    // Quota falls during the turn; the baseline must stay at 80.
    assert.equal(await sync({ quota: initialQuota, turnStarted: true }), 0);
    assert.equal(await sync({ quota: quota(79.5) }), 0);
    await sleep(1100);
    assert.equal(await sync({ quota: quota(79.0), turnDone: true }), 0);
    const spentView = JSON.parse(
      await evalPage(`JSON.stringify({
        title: document.querySelector('#hj-title')?.textContent,
        big: document.querySelector('#hj-big')?.textContent,
        sub: document.querySelector('#hj-sub')?.textContent,
        open: document.querySelector('#hj-thought')?.classList.contains('open')
      })`)
    );
    assert.deepEqual(spentView, {
      title: '本次 5h 额度花费',
      big: '-1.00%',
      sub: '周剩余 65.0%',
      open: true,
    });
    const savedRecord = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
    const record = JSON.parse(savedRecord.records)[0];
    assert.equal(record.spendKnown, true);
    assert.equal(record.spent5h, '-1.00%');
    assert.equal(savedRecord.rev, 6);

    // TTL=0: summary persists across telemetry ticks instead of snapping back.
    await evalPage(`(() => {
      document.querySelector('#hj-s-sound-panel').click();
      const ttl = document.querySelector('#m-ttl');
      ttl.value = '0';
      ttl.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#hj-modal-close').click();
      localStorage.removeItem('hajimi_last_notify_v1');
      window.__hajimi_last_done_ts__ = 0;
      return true;
    })()`);
    await sync({ quota: quota(79.0), turnStarted: true });
    await sync({ quota: quota(78.5), turnDone: true });
    const pinnedResult = await evalPage(`(() => {
      const thought = document.querySelector('#hj-thought');
      window.__pinnedFirst = { title: document.querySelector('#hj-title').textContent, big: document.querySelector('#hj-big').textContent, open: thought.classList.contains('open') };
      return JSON.stringify(window.__pinnedFirst);
    })()`);
    assert.deepEqual(JSON.parse(pinnedResult), {
      title: '本次 5h 额度花费',
      big: '-0.50%',
      open: true,
    });
    await sleep(1300);
    assert.deepEqual(
      JSON.parse(
        await evalPage(`JSON.stringify({
          title: document.querySelector('#hj-title').textContent,
          big: document.querySelector('#hj-big').textContent,
          open: document.querySelector('#hj-thought').classList.contains('open')
        })`)
      ),
      { title: '本次 5h 额度花费', big: '-0.50%', open: true }
    );

    // Quote text must not break out of the textarea.
    const payload =
      '</textarea><img id="xss-probe" src=x onerror="window.__xss=1">\nsecond line';
    const quoteCheck = JSON.parse(
      await evalPage(`(() => {
        document.querySelector('#hj-s-bubble-panel').click();
        document.querySelector('#mb-lines').value = ${JSON.stringify(payload)};
        document.querySelector('#mb-save').click();
        document.querySelector('#hj-s-bubble-panel').click();
        return JSON.stringify({
          probe: Boolean(document.querySelector('#xss-probe')),
          flag: window.__xss || 0,
          value: document.querySelector('#mb-lines').value
        });
      })()`)
    );
    assert.equal(quoteCheck.probe, false);
    assert.equal(quoteCheck.flag, 0);
    assert.equal(quoteCheck.value, payload);
    await evalPage(`document.querySelector('#hj-modal-close').click(); true`);

    // Persist a real setting change, clear renderer storage, reload, and recover from disk.
    await evalPage(`(() => {
      const size = document.querySelector('#hj-s-size');
      size.value = '220';
      size.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await sync({ quota: quota(78.5) });
    const persisted = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
    const persistedSettings = JSON.parse(persisted.settings);
    assert.equal(persistedSettings.width, 220);
    assert.equal(persistedSettings.turnAutoCloseSec, 0);
    assert.match(persistedSettings.quotes.join('\n'), /xss-probe/);

    await evalPage(`(() => {
      localStorage.clear();
      setTimeout(() => location.reload(), 20);
      return 'reloading';
    })()`).catch(() => {});
    await sleep(500);
    await waitFor(
      async () =>
        (await evalPage(`document.readyState === 'complete' && !document.getElementById('__hajimi_floating_widget__')`)) === true,
      'page reload without widget'
    );
    const reloadedPage = await waitFor(findPage, 'reloaded Edge test page');
    assert.equal(await sync({ quota: quota(78.5) }), 1);
    const recovered = JSON.parse(
      await evalOnTarget(reloadedPage.webSocketDebuggerUrl, `JSON.stringify({
        root: Boolean(document.getElementById('__hajimi_floating_widget__')),
        width: document.querySelector('#hj-img')?.style.width,
        cachedSettings: JSON.parse(localStorage.getItem('hajimi_floating_state_v2') || 'null'),
        cachedRev: localStorage.getItem('hajimi_storage_rev_v1'),
        probe: Boolean(document.querySelector('#xss-probe')),
        roleProbe: Boolean(document.querySelector('#role-xss')),
        roleText: Array.from(document.querySelectorAll('#hj-s-role option')).map((o) => o.textContent).join('|')
      })`)
    );
    assert.equal(recovered.root, true);
    assert.equal(recovered.width, '220px');
    assert.equal(recovered.probe, false);
    assert.equal(recovered.roleProbe, false);
    assert.match(recovered.roleText, /<img id="role-xss"/);
    assert.equal(recovered.cachedSettings.width, 220);
    assert.match(recovered.cachedSettings.quotes.join('\n'), /xss-probe/);
    assert.equal(Number(recovered.cachedRev) >= 6, true);
    assert.equal(mirror.rev > 6, true);

    // A renderer cache newer than disk must not be lost when reload beats the 800ms mirror.
    const revBeforeFastReload = mirror.rev;
    await evalOnTarget(
      reloadedPage.webSocketDebuggerUrl,
      `(() => {
        const size = document.querySelector('#hj-s-size');
        size.value = '230';
        size.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`
    );
    await evalOnTarget(
      reloadedPage.webSocketDebuggerUrl,
      `(() => { setTimeout(() => location.reload(), 20); return 'reloading'; })()`
    ).catch(() => {});
    await sleep(500);
    await waitFor(
      async () => {
        try {
          return (
            (await evalOnTarget(
              reloadedPage.webSocketDebuggerUrl,
              `document.readyState === 'complete' && !document.getElementById('__hajimi_floating_widget__')`
            )) === true
          );
        } catch {
          return false;
        }
      },
      'second reload without widget'
    );
    assert.equal(await sync({ quota: quota(78.5) }), 1);
    assert.equal(await sync({ quota: quota(78.5) }), 0);
    const fastRecovered = JSON.parse(
      await evalOnTarget(
        reloadedPage.webSocketDebuggerUrl,
        `JSON.stringify({
          width: document.querySelector('#hj-img')?.style.width,
          rev: window.__hajimi_widget_snapshot__()?.rev
        })`
      )
    );
    assert.equal(fastRecovered.width, '230px');
    assert.equal(fastRecovered.rev, revBeforeFastReload + 1);
    assert.equal(mirror.rev, revBeforeFastReload + 1);
  }
);
