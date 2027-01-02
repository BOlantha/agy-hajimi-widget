import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
import {
  getQuotaInfo,
  observationFromQuota,
  quotaRefreshInterval,
} from './quota-service.mjs';
import { TranscriptTurnTracker } from './transcripts.mjs';
import { StateStore } from './state-store.mjs';
import { defaultDataDir } from './storage.mjs';
import { buildInjectScript } from './renderer.mjs';
import { WIDGET_PROTOCOL } from './protocol.mjs';

export { buildInjectScript, getQuotaInfo };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const assetsDir = path.resolve(__dirname, '../../assets');
const onceMode = process.argv.includes('--once');
const TICK_MS = 800;
const IDLE_TICK_MS = 1800;
const OBSERVATION_HEARTBEAT_MS = 10 * 60 * 1000;
const CDP_TIMEOUT_MS = 8000;

const BUILTIN_ASSETS = {
  mascot: ['hajimi-chan.png', 'image/png'],
  'role:hoodie': ['hajimi-hoodie.png', 'image/png'],
  'role:dsniang': ['dsniang.png', 'image/png'],
  'role:rua': ['rua.gif', 'image/gif'],
  'press:duck:0': ['Ya1.mp3', 'audio/mpeg'],
  'press:duck:1': ['Ya2.mp3', 'audio/mpeg'],
  'press:d1:0': ['D1.mp3', 'audio/mpeg'],
  'press:d1:1': ['D2.mp3', 'audio/mpeg'],
  'done:cost': ['cost-default.wav', 'audio/wav'],
  'done:exp': ['minecraft-exp-orb.wav', 'audio/wav'],
  'done:a': ['task-end-a.wav', 'audio/wav'],
  'done:meow': ['hajimi-meow.wav', 'audio/wav'],
};
const builtinAssetCache = new Map();

function getBuiltinAsset(key) {
  if (builtinAssetCache.has(key)) return builtinAssetCache.get(key);
  const spec = Object.prototype.hasOwnProperty.call(BUILTIN_ASSETS, key)
    ? BUILTIN_ASSETS[key]
    : null;
  if (!spec) return null;
  let uri = null;
  try {
    const file = path.join(assetsDir, spec[0]);
    if (fs.existsSync(file)) {
      uri = `data:${spec[1]};base64,` + fs.readFileSync(file).toString('base64');
    }
  } catch {}
  builtinAssetCache.set(key, uri);
  return uri;
}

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

function sessionIdFromUrl(rawUrl) {
  try {
    const pathname = new URL(String(rawUrl || '')).pathname;
    const match = /^\/c\/([^/]+)\/?$/i.exec(pathname);
    return match ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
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
const recentErrors = [];

function maskErrorText(text) {
  return String(text || '').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, (match) => {
    const at = match.indexOf('@');
    return at > 1 ? match.slice(0, 2) + '***' + match.slice(at) : '***' + match.slice(at);
  });
}

export function reportError(scope, error) {
  const now = Date.now();
  const message = maskErrorText(String(error?.message || error || 'unknown error')).slice(0, 260);
  const last = recentErrors[recentErrors.length - 1];
  if (last && last.scope === scope && last.message === message && now - last.at < 30_000) {
    last.at = now;
    last.count = (last.count || 1) + 1;
  } else {
    recentErrors.push({ at: now, scope: String(scope || ''), message, count: 1 });
    if (recentErrors.length > 30) recentErrors.shift();
  }
  if (now - (lastLoggedAt.get(scope) || 0) < 30_000) return;
  lastLoggedAt.set(scope, now);
  console.error(
    `[agy-hajimi-widget] ${scope}: ${message}`
  );
}

export function getRuntimeDiagnostics() {
  let trackerStates = 0;
  let activeTurn = false;
  try {
    trackerStates = runtime?.tracker?.states?.size || 0;
    activeTurn = Boolean(runtime?.tracker?.hasActiveTurn?.());
  } catch {}
  return {
    lastTickAt: runtime?.lastTickAt || 0,
    lastTickMs: runtime?.lastTickMs || 0,
    lastPollAt: runtime?.lastPollAt || 0,
    lastEventAt: runtime?.lastEventAt || 0,
    pollCount: runtime?.pollCount || 0,
    trackerStates,
    activeTurn,
    recentErrors: recentErrors.slice(-12).map((item) => ({ ...item })),
  };
}

export function nextTickDelay(rt, nowMs = Date.now()) {
  if (!rt) return IDLE_TICK_MS;
  let active = false;
  try {
    active = Boolean(rt.tracker?.hasActiveTurn?.());
  } catch {}
  if (active || nowMs - (rt.lastEventAt || 0) < 15_000) return TICK_MS;
  return IDLE_TICK_MS;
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
    store: new StateStore({ dataDir: defaultDataDir() }),
    allowedOrigins,
    tracker: new TranscriptTurnTracker({
      brainDir: path.join(os.homedir(), '.gemini', 'antigravity', 'brain'),
    }),
    quotaCache: null,
    quotaAt: 0,
    lastObservation: null,
    lastObservationAt: 0,
    lastTickAt: 0,
    lastTickMs: 0,
    lastPollAt: 0,
    lastEventAt: 0,
    pollCount: 0,
  };
  return runtime;
}

function readRequestedAssets(keys, store) {
  const assets = {};
  const missing = [];
  for (const key of keys) {
    if (typeof key !== 'string' || !key) continue;
    let uri = null;
    if (key.startsWith('bubble:')) {
      uri = store.readResourceDataUri(key.slice(key.indexOf(':') + 1)) || getBuiltinAsset(key);
    } else if (key.startsWith('role:') || key.startsWith('gif:') || key.startsWith('clip:')) {
      uri = store.readResourceDataUri(key.slice(key.indexOf(':') + 1)) || getBuiltinAsset(key);
    } else {
      uri = getBuiltinAsset(key);
    }
    if (uri) assets[key] = uri;
    else missing.push(key);
  }
  return { assets, missing };
}

export function maybeRecordObservation(rt, quota, nowMs) {
  const obs = observationFromQuota(quota, nowMs);
  if (!obs) return false;
  const prev = rt.lastObservation;
  const changed =
    !prev ||
    Math.abs((obs.weeklyFraction ?? -1) - (prev.weeklyFraction ?? -1)) >= 0.0005 ||
    Math.abs((obs.fiveHourFraction ?? -1) - (prev.fiveHourFraction ?? -1)) >= 0.0005 ||
    Math.abs((obs.thirdPartyFraction ?? -1) - (prev.thirdPartyFraction ?? -1)) >= 0.0005 ||
    obs.account !== prev.account ||
    obs.model !== prev.model ||
    obs.fiveHourResetMs !== prev.fiveHourResetMs;
  const elapsed = nowMs - (rt.lastObservationAt || 0);
  if (!prev || elapsed >= OBSERVATION_HEARTBEAT_MS || (changed && elapsed >= 10_000)) {
    rt.store.appendObservation(obs);
    rt.lastObservation = obs;
    rt.lastObservationAt = nowMs;
    return true;
  }
  return false;
}

const targetStates = new Map();

function rememberProcessed(processed, item) {
  processed.set(item.id, item);
  if (processed.size > 500) {
    const oldest = processed.keys().next().value;
    processed.delete(oldest);
  }
}

function sanitizeTodosList(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 30)) {
    if (typeof item === 'string' && item.trim()) {
      out.push({ id: 'td_' + out.length + '_' + Date.now().toString(36), text: item.trim().slice(0, 60), done: false });
    } else if (item && typeof item === 'object' && typeof item.text === 'string' && item.text.trim()) {
      out.push({
        id: String(item.id || ('td_' + out.length)).slice(0, 40),
        text: item.text.trim().slice(0, 60),
        done: Boolean(item.done),
      });
    }
  }
  return out;
}

function readTodosFile(dataDir) {
  if (!dataDir) return null;
  const file = path.join(dataDir, 'todos.json');
  try {
    if (!fs.existsSync(file)) return null;
    return sanitizeTodosList(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return null;
  }
}

function writeTodosFile(dataDir, list) {
  if (!dataDir) return;
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'todos.json');
  fs.writeFileSync(file, JSON.stringify(sanitizeTodosList(list), null, 2), 'utf8');
}

export async function syncOnce(options = {}) {
  const force = options.force === true;
  const port = options.port || getCdpPort();
  if (!port) return 0;
  const store = options.store || getRuntime().store;
  const allowedOrigins =
    options.allowedOrigins !== undefined
      ? options.allowedOrigins
      : getRuntime().allowedOrigins;
  const states = options.targetStates || targetStates;
  const quota =
    options.quota ||
    (await getQuotaInfo({
      nowMs: options.nowMs,
      samplesPath: options.samplesPath,
      env: options.env,
      fetchImpl: options.fetchImpl,
      observations: store.observations,
      preferredAccount: store.settings.quotaAccount,
      preferredModel: store.settings.quotaModel,
    }));
  const events = {
    started: Array.isArray(options.events?.started) ? options.events.started : [],
    done: options.events?.done || null,
  };
  const waits = Array.isArray(options.waits) ? options.waits : [];

  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2000),
  });
  if (res && res.ok === false) throw new Error('CDP HTTP ' + res.status);
  const targets = await res.json();
  const eligible = selectInjectedTargets(targets, allowedOrigins);
  let injected = 0;
  const doneSessionId = events.done?.sessionId || '';
  const scope = store.settings.sessionScope === 'all' ? 'all' : 'current';
  let notifyTargetId = '';
  if (events.done && eligible.length) {
    if (events.done.subagent === true) {
      if (store.settings.subagentNotify === true) notifyTargetId = eligible[0].id;
    } else {
      const matching = eligible.find((t) => sessionIdFromUrl(t.url) === doneSessionId);
      if (scope === 'all') notifyTargetId = (matching || eligible[0]).id;
      else if (matching) notifyTargetId = matching.id;
      else if (eligible.every((t) => !sessionIdFromUrl(t.url))) notifyTargetId = eligible[0].id;
    }
  }

  for (const target of eligible) {
    let ts = states.get(target.id);
    if (!ts) {
      ts = { processed: new Map(), sentStoreRev: -1, deliveredDoneKeys: new Set() };
      states.set(target.id, ts);
    }
    if (!ts.deliveredDoneKeys) ts.deliveredDoneKeys = new Set();
    const activeSessionId = sessionIdFromUrl(target.url);
    const storeDiag = store.getDiagnostics();
    const runtimeDiag = getRuntimeDiagnostics();
    const diag = {
      rev: storeDiag.rev,
      dataDir: storeDiag.dataDir,
      recordCount: storeDiag.recordCount,
      archiveCount: storeDiag.archiveCount,
      resourceCount: storeDiag.resourceCount,
      observationCount: storeDiag.observationCount,
      lastTickAt: runtimeDiag.lastTickAt,
      lastTickMs: runtimeDiag.lastTickMs,
      pollCount: runtimeDiag.pollCount,
      trackerStates: runtimeDiag.trackerStates,
      activeTurn: runtimeDiag.activeTurn,
      recentErrors: runtimeDiag.recentErrors,
    };
    const doneKey = events.done?.key || '';
    const doneAlreadyDelivered = Boolean(doneKey && ts.deliveredDoneKeys.has(doneKey));
    const targetEvents = doneAlreadyDelivered
      ? { started: events.started, done: null }
      : (events.done
          ? { started: events.started, done: { ...events.done, notify: target.id === notifyTargetId } }
          : events);
    const diskTodos = readTodosFile(storeDiag.dataDir);
    const hostPayload = {
      quota,
      activeSessionId,
      events: targetEvents,
      waits,
      store: ts.sentStoreRev !== store.rev ? store.getStateBundle() : null,
      diag,
      ...(diskTodos !== null ? { todos: diskTodos } : {}),
    };
    const updateExpression =
      `(() => { const u = window.__hajimi_widget_update__; ` +
      `if (typeof u !== 'function' || Number(window.__hajimi_widget_protocol__) !== ${WIDGET_PROTOCOL} || !document.getElementById('__hajimi_floating_widget__')?.isConnected) return { alive: false }; ` +
      `try { const result = u(${safeInlineJson(hostPayload)}); return { alive: true, result, error: window.__hajimi_last_signal_error__ || null }; } ` +
      `catch (e) { return { alive: false, error: String(e) }; } })()`;

    let alive = false;
    let refreshedQuota = null;
    let archiveReply = null;
    let archiveExportReply = null;
    let ledgerSummaryReply = null;
    try {
      const updateResult = await evalOnTarget(
        target.webSocketDebuggerUrl,
        updateExpression
      );
      alive = Boolean(updateResult?.alive);
      if (alive) {
        if (updateResult.error) reportError('signal', new Error(updateResult.error));
        if (hostPayload.store && !updateResult.error) ts.sentStoreRev = store.rev;
        const pageResult = updateResult.result;
        if (events.done && doneKey && !doneAlreadyDelivered && pageResult && pageResult.ok && !updateResult.error) {
          ts.deliveredDoneKeys.add(doneKey);
          while (ts.deliveredDoneKeys.size > 200) {
            const oldest = ts.deliveredDoneKeys.values().next().value;
            ts.deliveredDoneKeys.delete(oldest);
          }
        }
        if (pageResult && Array.isArray(pageResult.ops)) {
          const results = [];
          const requestedKeys = [];
          const pendingStoreOps = [];
          for (const op of pageResult.ops) {
            if (!op || typeof op.id !== 'string' || !op.id) continue;
            if (op.type === 'assets.request') {
              results.push({ id: op.id, ok: true });
              if (Array.isArray(op.keys)) {
                for (const key of op.keys) {
                  if (typeof key === 'string' && key) requestedKeys.push(key);
                }
              }
              continue;
            }
            if (op.type === 'todos.save') {
              try {
                writeTodosFile(storeDiag.dataDir, op.todos);
                results.push({ id: op.id, ok: true });
              } catch (error) {
                results.push({ id: op.id, ok: false, error: String(error?.message || error) });
              }
              continue;
            }
            if (op.type === 'plugin.update') {
              try {
                const repoRoot = path.resolve(__dirname, '../..');
                let updatedByGit = false;
                if (fs.existsSync(path.join(repoRoot, '.git'))) {
                  try {
                    await execFileAsync('git', ['-C', repoRoot, 'pull', '--ff-only'], { timeout: 15000 });
                    updatedByGit = true;
                  } catch (gitErr) {
                    if (gitErr && gitErr.code !== 'ENOENT') throw gitErr;
                  }
                }
                if (!updatedByGit) {
                  const zipUrl = 'https://github.com/BOlantha/agy-hajimi-widget/archive/refs/heads/main.zip';
                  const resp = await fetch(zipUrl, { signal: AbortSignal.timeout(25000) });
                  if (!resp.ok) throw new Error('ZIP HTTP ' + resp.status);
                  const buf = Buffer.from(await resp.arrayBuffer());
                  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-upd-'));
                  const zipPath = path.join(tmpBase, 'main.zip');
                  const extDir = path.join(tmpBase, 'ext');
                  try {
                    fs.writeFileSync(zipPath, buf);
                    if (process.platform === 'win32') {
                      await execFileAsync('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extDir.replace(/'/g, "''")}' -Force`], { timeout: 25000 });
                    } else {
                      fs.mkdirSync(extDir, { recursive: true });
                      await execFileAsync('unzip', ['-oq', zipPath, '-d', extDir], { timeout: 25000 });
                    }
                    const entries = fs.readdirSync(extDir, { withFileTypes: true }).filter((d) => d.isDirectory());
                    const srcDir = entries.length ? path.join(extDir, entries[0].name) : extDir;
                    fs.cpSync(srcDir, repoRoot, { recursive: true, force: true });
                  } finally {
                    try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch {}
                  }
                }
                results.push({ id: op.id, ok: true });
                if (!onceMode) setTimeout(() => process.exit(0), 600);
              } catch (error) {
                results.push({ id: op.id, ok: false, error: String(error?.stderr || error?.message || error).trim().slice(0, 160) });
              }
              continue;
            }
            if (op.type === 'quota.refresh') {
              try {
                refreshedQuota = typeof options.refreshQuota === 'function'
                  ? await options.refreshQuota()
                  : await getQuotaInfo({
                      nowMs: Date.now(),
                      observations: store.observations,
                      preferredAccount: store.settings.quotaAccount,
                      preferredModel: store.settings.quotaModel,
                    });
                if (runtime && runtime.store === store) {
                  runtime.quotaCache = refreshedQuota;
                  runtime.quotaAt = Date.now();
                  maybeRecordObservation(runtime, refreshedQuota, runtime.quotaAt);
                }
                results.push({ id: op.id, ok: true });
              } catch (error) {
                results.push({ id: op.id, ok: false, error: String(error?.message || error) });
              }
              continue;
            }
            if (op.type === 'records.archive.query') {
              try {
                archiveReply = store.queryArchive(op);
                results.push({ id: op.id, ok: true });
              } catch (error) {
                archiveReply = { error: String(error?.message || error) };
                results.push({ id: op.id, ok: false, error: String(error?.message || error) });
              }
              continue;
            }
            if (op.type === 'records.archive.export') {
              try {
                archiveExportReply = store.exportArchive();
                results.push({ id: op.id, ok: true });
              } catch (error) {
                archiveExportReply = { ok: false, error: String(error?.message || error) };
                results.push({ id: op.id, ok: false, error: String(error?.message || error) });
              }
              continue;
            }
            if (op.type === 'records.ledger.summary') {
              try {
                ledgerSummaryReply = Object.assign({ filterKey: op.filterKey || '' }, store.summarizeLedger(op));
                results.push({ id: op.id, ok: true });
              } catch (error) {
                ledgerSummaryReply = { error: String(error?.message || error) };
                results.push({ id: op.id, ok: false, error: String(error?.message || error) });
              }
              continue;
            }
            if (ts.processed.has(op.id)) {
              results.push(ts.processed.get(op.id));
              continue;
            }
            pendingStoreOps.push(op);
          }
          if (pendingStoreOps.length) {
            const batchResults = store.applyOps(pendingStoreOps);
            for (let i = 0; i < batchResults.length; i += 1) {
              const result = batchResults[i] || {
                id: pendingStoreOps[i]?.id || '',
                ok: false,
                error: 'empty operation result',
              };
              rememberProcessed(ts.processed, result);
              results.push(result);
            }
          }
          if (results.length) {
            const assetReply = readRequestedAssets([...new Set(requestedKeys)], store);
            const reply = {
              results,
              store: store.getStateBundle(),
              assets: assetReply.assets,
              missingAssets: assetReply.missing,
              quota: refreshedQuota || undefined,
              archive: archiveReply || undefined,
              archiveExport: archiveExportReply || undefined,
              ledgerSummary: ledgerSummaryReply || undefined,
            };
            try {
              await evalOnTarget(
                target.webSocketDebuggerUrl,
                `(() => { const b = window.__hajimiWidgetBridge__; if (!b || typeof b.onHostReply !== 'function') return false; return b.onHostReply(${safeInlineJson(reply)}); })()`
              );
              ts.sentStoreRev = store.rev;
            } catch (error) {
              reportError('reply', error);
            }
          }
        }
        states.set(target.id, ts);
        if (!force) continue;
      }
    } catch (error) {
      reportError('update', error);
    }

    try {
      const script = buildInjectScript({
        quota,
        bootstrap: store.getStateBundle(),
        version: readPluginMeta().version || '0.1.1',
        force,
      });
      const out = await evalOnTarget(target.webSocketDebuggerUrl, script);
      if (out === 'INJECTED_OK' || out === 'ALREADY_INJECTED') {
        states.set(target.id, {
          processed: new Map(),
          sentStoreRev: out === 'INJECTED_OK' ? store.rev : -1,
          deliveredDoneKeys: out === 'INJECTED_OK' ? new Set() : (ts?.deliveredDoneKeys || new Set()),
        });
        if (out === 'INJECTED_OK') injected += 1;
      }
    } catch (error) {
      reportError('inject', error);
    }
  }
  return injected;
}

export async function pollOnce(options = {}) {
  const rt = getRuntime();
  const startedAt = Date.now();
  rt.lastTickAt = startedAt;
  rt.lastPollAt = startedAt;
  rt.pollCount = (rt.pollCount || 0) + 1;
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  rt.tracker.includeSubagents = rt.store.settings.subagentNotify === true;
  try {
    const tick = rt.tracker.poll(nowMs);
    const started = Array.isArray(tick?.started) ? tick.started : [];
    const done = tick?.done || null;
    const waits = rt.tracker.getWaits();
    const hasActiveTurn = rt.tracker.hasActiveTurn();
    if (started.length || done || waits.length) rt.lastEventAt = Date.now();
    const wallNow = Date.now();
    const due = wallNow - rt.quotaAt >= quotaRefreshInterval(hasActiveTurn);
    if (started.length || done || !rt.quotaCache || due) {
      rt.quotaCache = await getQuotaInfo({
        nowMs: wallNow,
        observations: rt.store.observations,
        preferredAccount: rt.store.settings.quotaAccount,
        preferredModel: rt.store.settings.quotaModel,
      });
      rt.quotaAt = Date.now();
      maybeRecordObservation(rt, rt.quotaCache, rt.quotaAt);
    }
    return await syncOnce({
      quota: rt.quotaCache,
      events: { started, done },
      waits,
      store: rt.store,
    });
  } finally {
    rt.lastTickMs = Date.now() - startedAt;
  }
}

export async function runOnce(options = {}) {
  const rt = getRuntime();
  const nowMs = Date.now();
  rt.tracker.poll(nowMs);
  const quota =
    options.quota ||
    (await getQuotaInfo({
      nowMs,
      observations: rt.store.observations,
      preferredAccount: rt.store.settings.quotaAccount,
      preferredModel: rt.store.settings.quotaModel,
      env: options.env,
      fetchImpl: options.fetchImpl,
      samplesPath: options.samplesPath,
    }));
  return syncOnce({
    quota,
    waits: rt.tracker.getWaits(),
    events: { started: [], done: null },
    store: rt.store,
    ...options,
    force: options.force !== false,
  });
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
  let timer = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(tick, nextTickDelay(getRuntime()));
  };
  const tick = async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      await pollOnce();
    } catch (error) {
      reportError('loop', error);
    } finally {
      inFlight = false;
      schedule();
    }
  };
  tick();
}

if (isMainModule()) start();
