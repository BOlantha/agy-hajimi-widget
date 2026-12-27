import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  buildWeeklyQuota,
  extractLiveFiveHour,
  formatPct,
  getFiveHourFallback,
} from './quota.mjs';
import { TranscriptTurnTracker } from './transcripts.mjs';
import { StorageMirror, defaultDataDir } from './storage.mjs';
import { buildInjectScript } from './renderer.mjs';
import { WIDGET_PROTOCOL } from './protocol.mjs';
export { buildInjectScript };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const assetsDir = path.resolve(__dirname, '../../assets');
const onceMode = process.argv.includes('--once');
const TICK_MS = 800;
const QUOTA_REFRESH_MS = 2000;
const LS_TIMEOUT_MS = 1500;
const CDP_TIMEOUT_MS = 8000;

let pluginMetaCache = null;
function readPluginMeta() {
  if (pluginMetaCache) return pluginMetaCache;
  try {
    pluginMetaCache = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'plugin.json'), 'utf8')
    );
  } catch {
    pluginMetaCache = {};
  }
  return pluginMetaCache;
}

function readAssetUri(filename, mime) {
  const p = path.join(assetsDir, filename);
  if (!fs.existsSync(p)) return '';
  return `data:${mime};base64,` + fs.readFileSync(p).toString('base64');
}

let assetsCache = null;
function loadAssets() {
  if (assetsCache) return assetsCache;
  assetsCache = {
    mascot: readAssetUri('hajimi-chan.png', 'image/png'),
    pressPacks: {
      duck: [
        readAssetUri('Ya1.mp3', 'audio/mpeg'),
        readAssetUri('Ya2.mp3', 'audio/mpeg'),
      ],
      d1: [
        readAssetUri('D1.mp3', 'audio/mpeg'),
        readAssetUri('D2.mp3', 'audio/mpeg'),
      ],
    },
    doneSounds: {
      cost: readAssetUri('cost-default.wav', 'audio/wav'),
      exp: readAssetUri('minecraft-exp-orb.wav', 'audio/wav'),
      a: readAssetUri('task-end-a.wav', 'audio/wav'),
    },
  };
  return assetsCache;
}

function safeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function getCdpPort() {
  const candidates = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'Antigravity', 'DevToolsActivePort'),
    path.join(os.homedir(), 'AppData', 'Roaming', 'Antigravity', 'DevToolsActivePort'),
    path.join(os.homedir(), '.config', 'Antigravity', 'DevToolsActivePort'),
    path.join(os.homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'),
  ].filter(Boolean);
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        const line = fs.readFileSync(file, 'utf8').split(/\r?\n/)[0].trim();
        const port = Number(line);
        if (Number.isInteger(port) && port > 0 && port < 65536) return port;
      }
    } catch {}
  }
  return 0;
}

/**
 * The Antigravity app UI is served from the same loopback port as
 * ANTIGRAVITY_LS_ADDRESS (verified live: localhost:2571 vs page
 * http://127.0.0.1:2571). Derive an explicit origin allowlist from that
 * trusted launch environment instead of trusting a page title or URL pathname.
 */
export function originsFromLsAddress(rawAddress) {
  let value = String(rawAddress || '').trim();
  if (!value) return [];
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = 'http://' + value;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return [];
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return [];
  const hostname = parsed.hostname.toLowerCase();
  const loopback = ['localhost', '127.0.0.1', '[::1]', '::1'];
  if (!loopback.includes(hostname)) return [];
  const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  return [
    parsed.protocol + '//127.0.0.1:' + port,
    parsed.protocol + '//localhost:' + port,
    parsed.protocol + '//[::1]:' + port,
  ];
}

function normalizeAllowedOrigins(list) {
  const out = new Set();
  if (!Array.isArray(list)) return [];
  for (const item of list) {
    try {
      const url = new URL(String(item));
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      out.add(url.origin);
    } catch {}
  }
  return [...out];
}

function allowedOriginsPath() {
  return path.join(defaultDataDir(), 'allowed-origins.json');
}

function loadAllowedOriginsFromDisk() {
  try {
    const parsed = JSON.parse(fs.readFileSync(allowedOriginsPath(), 'utf8'));
    return normalizeAllowedOrigins(parsed?.origins);
  } catch {
    return [];
  }
}

function saveAllowedOriginsToDisk(origins) {
  try {
    const file = allowedOriginsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      JSON.stringify({ version: 1, origins: normalizeAllowedOrigins(origins) }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
  } catch {}
}

export async function getQuotaInfo(options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const out = {
    remainingPct: '--%',
    remainingRaw: null,
    usedTodayPct: '--%',
    usedTodayRaw: 0,
    fiveHourPct: '--%',
    fiveHourRaw: null,
    fiveHourResetMs: 0,
    daily7: [],
  };

  try {
    const qFile =
      options.samplesPath ||
      path.join(
        os.homedir(),
        '.gemini',
        'antigravity',
        'plugin_data',
        'agy-max',
        'quota-samples.json'
      );
    if (fs.existsSync(qFile)) {
      const records = JSON.parse(fs.readFileSync(qFile, 'utf8'));
      const weekly = buildWeeklyQuota(records, nowMs);
      if (weekly) {
        out.remainingRaw = weekly.remainingRaw;
        out.remainingPct = weekly.remainingPct;
        out.usedTodayRaw = weekly.usedTodayRaw;
        out.usedTodayPct = weekly.usedTodayPct;
        out.daily7 = weekly.daily7;
      }
      const cached = getFiveHourFallback(records, nowMs);
      if (cached) {
        out.fiveHourRaw = cached.fiveHourRaw;
        out.fiveHourPct = cached.fiveHourPct;
        out.fiveHourResetMs = cached.fiveHourResetMs;
      }
    }
  } catch {}

  try {
    const addr = env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
    const headers = { 'Content-Type': 'application/json' };
    if (env.ANTIGRAVITY_CSRF_TOKEN) {
      headers['x-codeium-csrf-token'] = env.ANTIGRAVITY_CSRF_TOKEN;
    }
    const signal =
      typeof AbortSignal !== 'undefined' &&
      typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(LS_TIMEOUT_MS)
        : undefined;
    const res = await fetchImpl(
      `http://${addr}/exa.language_server_pb.LanguageServerService/GetUserStatus`,
      { method: 'POST', headers, body: '{}', signal }
    );
    if (res && res.ok === false) throw new Error('LS HTTP ' + res.status);
    const data = await res.json();
    const live = extractLiveFiveHour(data, nowMs);
    if (live) {
      out.fiveHourRaw = live.fiveHourRaw;
      out.fiveHourPct = live.fiveHourPct;
      out.fiveHourResetMs = live.fiveHourResetMs;
    }
  } catch {}
  out.fiveHourPct = formatPct(out.fiveHourRaw);
  return out;
}

export async function evalOnTarget(wsUrl, expression, options = {}) {
  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : CDP_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    let settled = false;
    let ws = null;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {}
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(
      () => finish(new Error('CDP evaluate timeout')),
      timeoutMs
    );
    try {
      ws = new WebSocket(wsUrl);
    } catch (error) {
      finish(error);
      return;
    }
    ws.addEventListener('open', () => {
      try {
        ws.send(
          JSON.stringify({
            id: 1,
            method: 'Runtime.evaluate',
            params: { expression, returnByValue: true, awaitPromise: true },
          })
        );
      } catch (error) {
        finish(error);
      }
    });
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.id !== 1) return;
      if (msg.error) {
        finish(new Error(msg.error.message || 'CDP error'));
        return;
      }
      const exception = msg.result?.exceptionDetails;
      if (exception) {
        finish(
          new Error(
            exception.exception?.description ||
              exception.text ||
              'Runtime.evaluate failed'
          )
        );
        return;
      }
      finish(null, msg.result?.result?.value);
    });
    ws.addEventListener('error', () =>
      finish(new Error('CDP websocket error'))
    );
    ws.addEventListener('close', () => {
      if (!settled) finish(new Error('CDP websocket closed'));
    });
  });
}

/**
 * Only inject into Antigravity's own app origin. `allowedOrigins` comes from
 * the launch env ANTIGRAVITY_LS_ADDRESS (or an explicit test override), never
 * from a title/pathname supplied by the page itself.
 */
export function selectInjectedTargets(targets, allowedOrigins = []) {
  if (!Array.isArray(targets)) return [];
  const allowed = new Set(normalizeAllowedOrigins(allowedOrigins));
  if (!allowed.size) return [];
  const selected = [];
  for (const target of targets) {
    if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) continue;
    const url = String(target.url || '');
    if (/^(?:devtools|data|about|blob|chrome|chrome-extension|plugin|edge|view-source):/i.test(url)) {
      continue;
    }
    if (!/^https?:/i.test(url)) continue;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (!allowed.has(parsed.origin)) continue;
    const pathname = parsed.pathname;
    const title = String(target.title || '');
    if (
      /antigravity/i.test(title) ||
      /^\/c\/[0-9a-f-]{8,}\/?$/i.test(pathname)
    ) {
      selected.push(target);
    }
  }
  return selected;
}

const lastLoggedAt = new Map();
function reportError(scope, error) {
  const now = Date.now();
  if (now - (lastLoggedAt.get(scope) || 0) < 30_000) return;
  lastLoggedAt.set(scope, now);
  console.error(
    `[hajimi-widget] ${scope}: ${String(error?.message || error || 'unknown error')}`
  );
}

let runtime = null;
function getRuntime() {
  if (runtime) return runtime;
  const envOrigins = normalizeAllowedOrigins(
    originsFromLsAddress(process.env.ANTIGRAVITY_LS_ADDRESS)
  );
  const allowedOrigins = envOrigins.length
    ? envOrigins
    : loadAllowedOriginsFromDisk();
  if (envOrigins.length) saveAllowedOriginsToDisk(envOrigins);
  runtime = {
    mirror: new StorageMirror({
      filePath: path.join(defaultDataDir(), 'storage.json'),
    }),
    tracker: new TranscriptTurnTracker({
      brainDir: path.join(
        os.homedir(),
        '.gemini',
        'antigravity',
        'brain'
      ),
    }),
    allowedOrigins,
    quotaCache: null,
    quotaAt: 0,
  };
  return runtime;
}

const targetStates = new Map();
let manualTurnSerial = 0;

export async function syncOnce(options = {}) {
  const force = options.force === true;
  const port = options.port || getCdpPort();
  if (!port) return 0;
  const assets = loadAssets();
  if (!assets.mascot) {
    reportError('assets', 'assets/hajimi-chan.png is missing');
    return 0;
  }
  const mirror = options.mirror || getRuntime().mirror;
  const states = options.targetStates || targetStates;
  const allowedOrigins =
    options.allowedOrigins !== undefined
      ? options.allowedOrigins
      : getRuntime().allowedOrigins;
  const quota =
    options.quota ||
    (await getQuotaInfo({
      nowMs: options.nowMs,
      samplesPath: options.samplesPath,
      env: options.env,
      fetchImpl: options.fetchImpl,
    }));
  const turnStarted = options.turnStarted === true;
  let turnKey = '';
  if (typeof options.turnKey === 'string' && options.turnKey) {
    turnKey = options.turnKey;
  } else if (typeof options.turnToken === 'string' && options.turnToken) {
    turnKey = options.turnToken;
  } else if (options.turnDone) {
    turnKey = 'manual@' + Date.now() + '@' + ++manualTurnSerial;
  }
  const turnSignal = { started: turnStarted, key: turnKey || null };
  const quotaJson = safeInlineJson(quota);
  const turnSignalJson = safeInlineJson(turnSignal);

  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2000),
  });
  if (res && res.ok === false) throw new Error('CDP HTTP ' + res.status);
  const targets = await res.json();
  const eligible = selectInjectedTargets(targets, allowedOrigins);
  let injected = 0;

  for (const target of eligible) {
    const prior = states.get(target.id);
    const knownRev = prior
      ? prior.knownRev
      : mirror.getBootstrap()
        ? mirror.rev
        : -1;
    const knownJson = JSON.stringify(Number.isFinite(knownRev) ? knownRev : -1);
    const updateExpression =
      `(() => { const u = window.__hajimi_widget_update__; ` +
      `if (typeof u !== 'function' || Number(window.__hajimi_widget_protocol__) !== ${WIDGET_PROTOCOL} || !document.getElementById('__hajimi_floating_widget__')?.isConnected) return { alive: false }; ` +
      `try { const snapshot = u(${quotaJson}, ${turnSignalJson}, ${knownJson}); return { alive: true, snapshot, error: window.__hajimi_last_signal_error__ || null }; } ` +
      `catch (e) { return { alive: false, error: String(e) }; } })()`;

    let alive = false;
    let replace = false;
    try {
      const updateResult = await evalOnTarget(
        target.webSocketDebuggerUrl,
        updateExpression
      );
      alive = Boolean(updateResult?.alive);
      if (alive) {
        if (updateResult.error) {
          reportError('signal', new Error(updateResult.error));
        }
        let nextRev = knownRev;
        if (updateResult.snapshot) {
          const saved = mirror.save(updateResult.snapshot);
          if (saved?.stale) {
            replace = true;
          } else if (saved?.saved) {
            nextRev = saved.rev;
          } else {
            reportError('storage', 'snapshot rejected; keeping previous revision');
          }
        }
        states.set(target.id, { knownRev: nextRev });
        if (!force && !replace) continue;
      }
    } catch (error) {
      reportError('update', error);
    }

    try {
      const script = buildInjectScript({
        assets,
        quota,
        bootstrap: mirror.getBootstrap(),
        version: readPluginMeta().version || '1.2.1',
        force: force || replace,
      });
      const out = await evalOnTarget(target.webSocketDebuggerUrl, script);
      if (out === 'INJECTED_OK' || out === 'ALREADY_INJECTED') {
        states.set(target.id, {
          knownRev: mirror.getBootstrap() ? mirror.rev : -1,
        });
        if (out === 'INJECTED_OK') injected++;
      }
    } catch (error) {
      reportError('inject', error);
    }
  }
  return injected;
}

export async function pollOnce(options = {}) {
  const rt = getRuntime();
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const tick = rt.tracker.poll(nowMs);
  const started = Array.isArray(tick?.started) ? tick.started : [];
  const done = tick?.done || null;
  const hasEvent = started.length > 0 || Boolean(done);
  const wallNow = Date.now();
  if (
    hasEvent ||
    !rt.quotaCache ||
    wallNow - rt.quotaAt >= QUOTA_REFRESH_MS
  ) {
    rt.quotaCache = await getQuotaInfo({ nowMs: wallNow });
    rt.quotaAt = Date.now();
  }
  return syncOnce({
    quota: rt.quotaCache,
    turnStarted: started.length > 0,
    turnKey: done?.key || null,
  });
}

export async function runOnce(options = {}) {
  const quota = options.quota || (await getQuotaInfo({ nowMs: Date.now() }));
  return syncOnce({ ...options, quota, force: options.force !== false });
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    const a = fs.realpathSync(process.argv[1]);
    const b = fs.realpathSync(fileURLToPath(import.meta.url));
    return process.platform === 'win32'
      ? a.toLowerCase() === b.toLowerCase()
      : a === b;
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
}

function start() {
  if (onceMode) {
    runOnce()
      .then((count) => {
        console.log(`HAJIMI_INJECTED_PAGES=${count}`);
        process.exit(0);
      })
      .catch((error) => {
        console.error(error?.stack || error);
        process.exit(1);
      });
    return;
  }

  let inFlight = false;
  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      await pollOnce();
    } catch (error) {
      reportError('loop', error);
    } finally {
      inFlight = false;
    }
  };
  tick();
  setInterval(tick, TICK_MS);
}

if (isMainModule()) start();
