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
import { createTurnMeter } from './turn-meter.mjs';
import { TranscriptTurnTracker } from './transcripts.mjs';
import { StorageMirror, defaultDataDir } from './storage.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const assetsDir = path.resolve(__dirname, '../../assets');
const onceMode = process.argv.includes('--once');
const TICK_MS = 800;
const QUOTA_REFRESH_MS = 2000;
const LS_TIMEOUT_MS = 1500;
const CDP_TIMEOUT_MS = 8000;
const WIDGET_PROTOCOL = 2;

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

export function buildInjectScript({
  assets,
  quota,
  bootstrap = null,
  version = '',
  force = false,
}) {
  const payload = {
    assets,
    quota,
    bootstrap,
    version,
    force: Boolean(force),
    protocol: WIDGET_PROTOCOL,
  };
  return `(() => {
    const APP = ${safeInlineJson(payload)};
    const ROOT_ID = '__hajimi_floating_widget__';
    const existingRoot = document.getElementById(ROOT_ID);
    if (!APP.force && existingRoot &&
        typeof window.__hajimi_widget_update__ === 'function' &&
        Number(window.__hajimi_widget_protocol__) === Number(APP.protocol)) return 'ALREADY_INJECTED';
    try { if (typeof window.__hajimi_teardown__ === 'function') window.__hajimi_teardown__(); } catch {}
    window.__hajimi_widget_protocol__ = APP.protocol;
    const prev = existingRoot;
    if (prev) prev.remove();

    const styleId = '__hajimi_floating_style__';
    const prevStyle = document.getElementById(styleId);
    if (prevStyle) prevStyle.remove();

    if (window.__hajimi_telemetry_timer__) clearInterval(window.__hajimi_telemetry_timer__);
    if (window.__hajimi_keydown__) window.removeEventListener('keydown', window.__hajimi_keydown__);
    if (window.__hajimi_doc_pointerdown__) document.removeEventListener('pointerdown', window.__hajimi_doc_pointerdown__);
    if (window.__hajimi_resize__) window.removeEventListener('resize', window.__hajimi_resize__);

    const createTurnMeter = ${createTurnMeter.toString()};
    const ASSETS = APP.assets;
    const BOOTSTRAP = APP.bootstrap;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = \`
      #\${ROOT_ID} {
        --hj-img-w: 196px;
        --hj-img-h: 219px;
        position: fixed;
        right: 14px;
        bottom: 0;
        z-index: 2147483000;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        pointer-events: none;
        user-select: none;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      #\${ROOT_ID}.snapping {
        transition: right 0.28s cubic-bezier(.22,1.25,.36,1), bottom 0.28s cubic-bezier(.22,1.25,.36,1);
      }
      #\${ROOT_ID}.flipped {
        align-items: flex-start;
      }
      #\${ROOT_ID} .hj-thought-wrap {
        position: absolute;
        bottom: calc(var(--hj-img-h) - 25px);
        right: calc(var(--hj-img-w) * 0.398);
        z-index: 2;
        pointer-events: none;
        visibility: hidden;
        transition: visibility 0s linear 0.28s;
      }
      #\${ROOT_ID}.flipped .hj-thought-wrap {
        right: auto;
        left: calc(var(--hj-img-w) * 0.398);
      }
      #\${ROOT_ID}.top-half .hj-thought-wrap {
        bottom: auto;
        top: calc(var(--hj-img-h) - 24px);
      }
      #\${ROOT_ID}.top-half .hj-dot1 { bottom: auto; top: -24px; }
      #\${ROOT_ID}.top-half .hj-dot2 { bottom: auto; top: -46px; }
      #\${ROOT_ID} .hj-thought-wrap.open {
        pointer-events: auto;
        visibility: visible;
        transform: translate3d(0, 0, 0) scale(1);
        transition: transform 0.3s cubic-bezier(.22, 1.35, .36, 1), visibility 0s linear 0s;
      }
      #\${ROOT_ID}.pressing .hj-thought-wrap.open {
        transform: translate3d(0, 18px, 0) scale(0.97, 0.94);
        transition: transform 0.1s ease-out, visibility 0s linear 0s;
      }
      #\${ROOT_ID} .hj-oval {
        width: 258px;
        min-height: 158px;
        box-sizing: border-box;
        padding: 20px 28px 18px;
        background: #ffffff;
        border: 5px solid #24305e;
        border-radius: 50%;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.3);
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        font-variant-numeric: tabular-nums;
        transform: translate3d(12px, 12px, 0) scale(0.6);
        opacity: 0;
        transform-origin: bottom right;
        contain: layout style;
        will-change: transform, opacity;
        backface-visibility: hidden;
        transition: transform 0.16s cubic-bezier(.4,0,1,1) 0s, opacity 0.14s ease 0s;
      }
      #\${ROOT_ID}.flipped .hj-oval {
        transform: translate3d(-16px, 16px, 0) scale(0.45);
        transform-origin: bottom left;
      }
      #\${ROOT_ID} .hj-thought-wrap.open .hj-oval {
        transform: translate3d(0, 0, 0) scale(1);
        opacity: 1;
        transition: transform 0.34s cubic-bezier(.22,1.22,.36,1) 0.19s, opacity 0.22s ease 0.19s;
      }
      #\${ROOT_ID} .hj-dot1 {
        position: absolute;
        bottom: -24px;
        left: calc(var(--hj-img-w) * 0.367);
        width: 26px;
        height: 16px;
        background: #ffffff;
        border: 4px solid #24305e;
        border-radius: 50%;
        box-shadow: 0 4px 10px rgba(0,0,0,0.28);
        transform: translate3d(0, 0, 0) scale(0);
        opacity: 0;
        will-change: transform, opacity;
        transition: transform 0.14s ease 0.06s, opacity 0.12s ease 0.06s;
      }
      #\${ROOT_ID} .hj-thought-wrap.open .hj-dot1 {
        transform: translate3d(0, 0, 0) scale(1);
        opacity: 1;
        transition: transform 0.26s cubic-bezier(.22,1.28,.36,1) 0.095s, opacity 0.16s ease 0.095s;
      }
      #\${ROOT_ID} .hj-dot2 {
        position: absolute;
        bottom: -46px;
        left: calc(var(--hj-img-w) * 0.571);
        width: 14px;
        height: 9px;
        background: #ffffff;
        border: 3px solid #24305e;
        border-radius: 50%;
        box-shadow: 0 3px 8px rgba(0,0,0,0.25);
        transform: translate3d(0, 0, 0) scale(0);
        opacity: 0;
        will-change: transform, opacity;
        transition: transform 0.12s ease 0.12s, opacity 0.12s ease 0.12s;
      }
      #\${ROOT_ID} .hj-thought-wrap.open .hj-dot2 {
        transform: translate3d(0, 0, 0) scale(1);
        opacity: 1;
        transition: transform 0.22s cubic-bezier(.22,1.28,.36,1) 0s, opacity 0.14s ease 0s;
      }
      #\${ROOT_ID}.flipped .hj-dot1 { left: auto; right: calc(var(--hj-img-w) * 0.367); }
      #\${ROOT_ID}.flipped .hj-dot2 { left: auto; right: calc(var(--hj-img-w) * 0.571); }

      #\${ROOT_ID} .hj-title {
        font-size: 19px;
        font-weight: 700;
        color: #5266a6;
        letter-spacing: 0.3px;
        line-height: 1.2;
      }
      #\${ROOT_ID} .hj-big {
        font-size: 44px;
        font-weight: 900;
        background: linear-gradient(105deg, #273a7e 0%, #3d54a6 24%, #7b90e2 50%, #3d54a6 76%, #273a7e 100%);
        background-size: 200% 100%;
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        animation: hj-shimmer 7.5s linear infinite;
        letter-spacing: -1px;
        line-height: 1.06;
        margin: 4px 0 5px;
      }
      @keyframes hj-shimmer {
        0% { background-position: 200% 0; }
        100% { background-position: 0% 0; }
      }
      #\${ROOT_ID} .hj-sub {
        font-size: 15px;
        font-weight: 400;
        color: #94a2c6;
        margin-bottom: 6px;
        letter-spacing: 0.2px;
      }
      #\${ROOT_ID} .hj-status-row {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 15.5px;
        font-weight: 800;
      }
      #\${ROOT_ID} .hj-tag {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 2px 7px;
        border-radius: 6px;
        background: linear-gradient(145deg, #5ee077 0%, #2ec458 55%, #1fa847 100%);
        color: #ffffff;
        font-size: 13px;
        font-weight: 800;
        line-height: 1.25;
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 1px 4px rgba(34, 197, 94, 0.25);
      }
      #\${ROOT_ID} .hj-timer {
        color: #34c759;
        border-bottom: 2px solid #34c759;
        padding-bottom: 0px;
        line-height: 1.15;
      }
      #\${ROOT_ID} .hj-say {
        font-size: 14px;
        font-weight: 700;
        color: #3b4a7a;
        line-height: 1.45;
        padding: 4px 2px;
      }

      #\${ROOT_ID}.hidden {
        display: none !important;
      }
      #\${ROOT_ID} .hj-burger {
        position: absolute;
        top: 6px;
        right: 2px;
        z-index: 3;
        pointer-events: auto;
        width: 32px;
        height: 32px;
        border-radius: 8px;
        border: none;
        background: #243573;
        color: #ffffff;
        font-size: 17px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
        transition: transform 0.14s ease, background 0.15s ease;
      }
      #\${ROOT_ID} .hj-burger:hover { background: #2f448f; transform: scale(1.06); }
      #\${ROOT_ID} .hj-burger:active { transform: scale(0.94); }
      #\${ROOT_ID}.flipped .hj-burger { right: auto; left: 2px; }
      #\${ROOT_ID}.hide-burger .hj-burger { display: none; }

      #\${ROOT_ID} .hj-menu {
        position: absolute;
        bottom: 204px;
        right: 0;
        z-index: 5;
        pointer-events: none;
        width: 288px;
        background: #f2f4f8;
        color: #2c3a5e;
        border: 1px solid rgba(36, 53, 115, 0.16);
        border-radius: 16px;
        padding: 14px 15px 10px;
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
        display: flex;
        flex-direction: column;
        gap: 10px;
        font-size: 13px;
        opacity: 0;
        visibility: hidden;
        transform: translate3d(0, 14px, 0) scale(0.92);
        transform-origin: bottom right;
        will-change: transform, opacity;
        backface-visibility: hidden;
        transition: transform 0.22s cubic-bezier(.22,1.2,.36,1), opacity 0.16s ease, visibility 0s linear 0.22s;
      }
      #\${ROOT_ID}.flipped .hj-menu { right: auto; left: 0; transform-origin: bottom left; }
      #\${ROOT_ID}.top-half .hj-menu { transform-origin: top right; }
      #\${ROOT_ID}.top-half.flipped .hj-menu { transform-origin: top left; }
      #\${ROOT_ID} .hj-menu.open {
        pointer-events: auto;
        opacity: 1;
        visibility: visible;
        transform: translate3d(0, 0, 0) scale(1);
        transition: transform 0.26s cubic-bezier(.22,1.22,.36,1), opacity 0.18s ease, visibility 0s linear 0s;
      }
      #\${ROOT_ID} .hj-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #\${ROOT_ID} .hj-lbl {
        color: #3a4a72;
        font-weight: 600;
        white-space: nowrap;
        min-width: 62px;
      }
      #\${ROOT_ID} .hj-range {
        flex: 1;
        accent-color: #243573;
        cursor: pointer;
        height: 5px;
      }
      #\${ROOT_ID} .hj-num {
        width: 56px;
        padding: 3px 4px;
        border: 1px solid #b8c2db;
        border-radius: 7px;
        background: #ffffff;
        color: #243573;
        font-size: 12.5px;
        font-weight: 700;
        text-align: center;
        outline: none;
      }
      #\${ROOT_ID} .hj-chk {
        width: 17px;
        height: 17px;
        accent-color: #243573;
        cursor: pointer;
        margin: 0;
      }
      #\${ROOT_ID} .hj-nbtn {
        background: #243573;
        color: #ffffff;
        border: none;
        border-radius: 8px;
        padding: 5px 11px;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.15s ease, transform 0.1s ease;
        white-space: nowrap;
      }
      #\${ROOT_ID} .hj-nbtn:hover { background: #2f448f; }
      #\${ROOT_ID} .hj-nbtn:active { transform: scale(0.96); }
      #\${ROOT_ID} .hj-nbtn.ghost {
        background: #e5e9f2;
        color: #243573;
        border: 1px dashed #9aa7c7;
      }
      #\${ROOT_ID} .hj-nbtn.ghost:hover { background: #dbe1ef; }
      #\${ROOT_ID} .hj-div {
        height: 1px;
        background: #d5dce9;
        margin: 1px 0;
      }
      #\${ROOT_ID} .hj-banner {
        width: 100%;
        background: #243573;
        color: #ffffff;
        border: none;
        border-radius: 9px;
        padding: 7px 0;
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.5px;
        cursor: pointer;
      }
      #\${ROOT_ID} .hj-banner:hover { background: #2f448f; }
      #\${ROOT_ID} .hj-ver {
        text-align: center;
        font-size: 11px;
        color: #8b95b5;
        margin-top: -5px;
      }
      #\${ROOT_ID} .hj-stage {
        position: relative;
        pointer-events: auto;
        cursor: grab;
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }
      #\${ROOT_ID} .hj-stage:active { cursor: grabbing; }
      #\${ROOT_ID} .hj-stage:hover .hj-img {
        filter: drop-shadow(0 10px 20px rgba(129, 140, 248, 0.45));
      }
      #\${ROOT_ID} .hj-img {
        width: 196px;
        height: auto;
        max-height: 216px;
        object-fit: contain;
        transform-origin: bottom center;
        will-change: transform;
        backface-visibility: hidden;
        transform: translate3d(0, 0, 0);
        transition: width 0.2s ease, opacity 0.2s ease;
        display: block;
      }
      #\${ROOT_ID} .hj-img.squished {
        animation: hj-squish-in 0.18s cubic-bezier(.22,1,.36,1) forwards;
      }
      #\${ROOT_ID}.working .hj-img {
        animation: hj-work 0.72s ease-in-out infinite;
      }
      #\${ROOT_ID}.flipped .hj-stage {
        transform: scaleX(-1);
      }
      #\${ROOT_ID} .hj-img.boing {
        animation: hj-boing 0.38s cubic-bezier(.25,1,.5,1);
      }
      #\${ROOT_ID} .hj-pop {
        position: absolute;
        pointer-events: none;
        font-size: 14px;
        font-weight: 800;
        color: #c084fc;
        text-shadow: 0 2px 8px rgba(192, 132, 252, 0.7);
        animation: hj-rise 0.8s ease-out forwards;
      }
      @keyframes hj-breathe {
        0%, 100% { transform: translateY(0) scale(1, 1) rotate(0deg); }
        30% { transform: translateY(-6px) scale(0.985, 1.025) rotate(-1.4deg); }
        70% { transform: translateY(-4px) scale(1.015, 0.985) rotate(1.4deg); }
      }
      @keyframes hj-work {
        0%, 100% { transform: translateY(0) scale(1, 1) rotate(0deg); }
        25% { transform: translateY(-9px) scale(0.96, 1.05) rotate(-2.5deg); }
        50% { transform: translateY(1px) scale(1.05, 0.95) rotate(0deg); }
        75% { transform: translateY(-7px) scale(0.97, 1.04) rotate(2.5deg); }
      }
      @keyframes hj-squish-in {
        0% { transform: scale(1, 1) translateY(0); }
        65% { transform: scale(1.06, 0.93) translateY(3px); }
        100% { transform: scale(1.045, 0.945) translateY(2px); }
      }
      @keyframes hj-boing {
        0% { transform: scale(1.045, 0.945) translateY(2px); }
        40% { transform: scale(0.98, 1.025) translateY(-1.5px); }
        72% { transform: scale(1.01, 0.992) translateY(0.5px); }
        100% { transform: scale(1, 1) translateY(0); }
      }
      @keyframes hj-bubble-float {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-5px); }
      }
      @keyframes hj-rise {
        0% { opacity: 1; transform: translateY(0) scale(0.9); }
        100% { opacity: 0; transform: translateY(-42px) scale(1.2); }
      }
      #\${ROOT_ID} .hj-bubble-custom {
        display: none;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        text-align: center;
      }
      #\${ROOT_ID} .hj-bubble-gif {
        max-width: 118px;
        max-height: 92px;
        border-radius: 10px;
        object-fit: contain;
        display: block;
      }
      #\${ROOT_ID} .hj-bubble-quote {
        font-size: 16px;
        font-weight: 800;
        color: #223670;
        line-height: 1.5;
        max-width: 192px;
        word-break: break-word;
      }
      #\${ROOT_ID} .hj-sel {
        flex: 1;
        min-width: 0;
        height: 28px;
        border: 1px solid #cbd5e1;
        border-radius: 7px;
        background: #ffffff;
        color: #1e293b;
        font-size: 12px;
        padding: 0 8px;
        outline: none;
      }
      .hj-modal-mask {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        background: rgba(15, 23, 42, 0.42);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
      }
      .hj-modal-mask.open {
        opacity: 1;
        pointer-events: auto;
      }
      .hj-modal {
        width: 390px;
        max-width: calc(100vw - 28px);
        max-height: min(560px, calc(100vh - 40px));
        background: #f3f5fa;
        color: #24305e;
        border: 1px solid rgba(36, 48, 94, 0.14);
        border-radius: 16px;
        box-shadow: 0 20px 50px rgba(15, 23, 42, 0.35);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        transform: scale(0.94) translateY(8px);
        transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .hj-modal-mask.open .hj-modal {
        transform: scale(1) translateY(0);
      }
      .hj-modal-hd {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 13px 16px;
        background: #ffffff;
        border-bottom: 1px solid #e2e8f0;
        font-size: 14px;
        font-weight: 800;
        color: #223670;
      }
      .hj-modal-x {
        width: 26px;
        height: 26px;
        border: none;
        border-radius: 7px;
        background: #eef2ff;
        color: #223670;
        font-size: 16px;
        font-weight: 700;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .hj-modal-x:hover { background: #dbeafe; }
      .hj-modal-bd {
        padding: 14px 16px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 11px;
        font-size: 12.5px;
      }
      .hj-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 11px;
        padding: 11px 12px;
        display: flex;
        flex-direction: column;
        gap: 9px;
      }
      .hj-card-t {
        font-size: 12.5px;
        font-weight: 800;
        color: #223670;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .hj-mrow {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .hj-mlbl {
        color: #475569;
        font-size: 12px;
        min-width: 72px;
      }
      .hj-mbtn {
        border: none;
        border-radius: 7px;
        background: #223670;
        color: #ffffff;
        font-size: 12px;
        font-weight: 600;
        padding: 5px 11px;
        cursor: pointer;
      }
      .hj-mbtn:hover { background: #2d4691; }
      .hj-mbtn.ghost {
        background: #eef2ff;
        color: #223670;
      }
      .hj-mbtn.danger {
        background: #fee2e2;
        color: #b91c1c;
      }
      .hj-textarea {
        width: 100%;
        min-height: 92px;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
        padding: 8px;
        font-size: 12px;
        color: #1e293b;
        resize: vertical;
        box-sizing: border-box;
        font-family: inherit;
      }
      .hj-stat-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
      }
      .hj-stat-box {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 9px 8px;
        text-align: center;
      }
      .hj-stat-k { font-size: 11px; color: #64748b; }
      .hj-stat-v { font-size: 16px; font-weight: 800; color: #223670; margin-top: 3px; }
      .hj-chart {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 6px;
        height: 112px;
        padding: 18px 6px 4px;
      }
      .hj-bar-col {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        height: 100%;
        justify-content: flex-end;
      }
      .hj-bar-val { font-size: 10px; color: #475569; font-weight: 700; }
      .hj-bar {
        width: 100%;
        max-width: 28px;
        min-height: 4px;
        border-radius: 5px 5px 2px 2px;
        background: linear-gradient(180deg, #6366f1, #223670);
        transition: height 0.25s ease;
      }
      .hj-bar-d { font-size: 10px; color: #64748b; }
      .hj-rec-list {
        max-height: 145px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 5px;
      }
      .hj-rec-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 8px;
        border-radius: 7px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        font-size: 11.5px;
      }
      .hj-res-item {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 6px 8px;
        border-radius: 8px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
      }
      .hj-res-thumb {
        width: 36px;
        height: 36px;
        border-radius: 7px;
        object-fit: contain;
        background: #e2e8f0;
      }
    \`;
    document.head.appendChild(style);

    const prevMask = document.getElementById('__hajimi_modal_mask__');
    if (prevMask) prevMask.remove();
    const modalMask = document.createElement('div');
    modalMask.id = '__hajimi_modal_mask__';
    modalMask.className = 'hj-modal-mask';
    modalMask.innerHTML = \`
      <div class="hj-modal" id="hj-modal">
        <div class="hj-modal-hd">
          <span id="hj-modal-title">设置</span>
          <button class="hj-modal-x" id="hj-modal-close">×</button>
        </div>
        <div class="hj-modal-bd" id="hj-modal-bd"></div>
      </div>
    \`;
    document.body.appendChild(modalMask);

    const root = document.createElement('div');
    root.id = ROOT_ID;
    root.innerHTML = \`
      <div class="hj-thought-wrap" id="hj-thought">
        <div class="hj-oval" id="hj-oval">
          <div id="hj-bubble-quota">
            <div class="hj-title" id="hj-title">Gemini 周额度</div>
            <div class="hj-big" id="hj-big">${quota.remainingPct}</div>
            <div class="hj-sub" id="hj-sub">今日已用 ${quota.usedTodayPct}</div>
            <div class="hj-status-row">
              <span class="hj-tag" id="hj-tag">5h</span>
              <span class="hj-timer" id="hj-timer">${quota.fiveHourPct}</span>
            </div>
          </div>
          <div class="hj-bubble-custom" id="hj-bubble-custom">
            <div class="hj-bubble-quote" id="hj-bubble-quote"></div>
          </div>
        </div>
        <div class="hj-dot1"></div>
        <div class="hj-dot2"></div>
      </div>
      <div class="hj-menu" id="hj-menu">
        <div class="hj-row">
          <span class="hj-lbl">角色</span>
          <select class="hj-sel" id="hj-s-role"></select>
          <button class="hj-nbtn" id="hj-s-import-role">导入</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl">大小</span>
          <input class="hj-range" id="hj-s-size" type="range" min="120" max="260" step="2" />
          <input class="hj-num" id="hj-s-size-n" type="number" min="120" max="260" />
        </div>
        <div class="hj-row">
          <span class="hj-lbl">音效与提示</span>
          <button class="hj-nbtn" id="hj-s-sound-panel" style="flex:1;">音效/提示泡泡设置</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl">气泡全局开关</span>
          <input class="hj-chk" id="hj-s-bubble" type="checkbox" />
          <button class="hj-nbtn" id="hj-s-bubble-panel" style="flex:1;">哈基米语录设置</button>
        </div>
        <div class="hj-div"></div>
        <div class="hj-row">
          <span class="hj-lbl">避让滚动条</span>
          <input class="hj-chk" id="hj-s-sb" type="checkbox" />
          <span style="font-size:12px;color:#64748b;margin-left:4px;">宽度</span>
          <input class="hj-num" id="hj-s-sbw" type="number" min="0" max="60" style="width:44px;" />
          <span style="font-size:12px;color:#64748b;">px</span>
        </div>
        <div class="hj-row">
          <span class="hj-lbl">吸附与翻转</span>
          <button class="hj-nbtn" id="hj-s-snap-panel">自定义</button>
          <button class="hj-nbtn ghost" id="hj-s-reset" style="margin-left:auto;">重置右下角</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl">隐藏菜单按钮</span>
          <input class="hj-chk" id="hj-s-hideb" type="checkbox" />
          <button class="hj-nbtn ghost" id="hj-s-hide" style="margin-left:auto;">隐藏挂件 (Alt+H)</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl">资源管理</span>
          <button class="hj-nbtn ghost" id="hj-s-res-panel" style="flex:1;">管理</button>
        </div>
        <button class="hj-banner" id="hj-s-ledger">- = 哈基米记账 = -</button>
        <div class="hj-ver">v${version || '1.2.1'}</div>
      </div>
      <div class="hj-stage" id="hj-stage" title="左键互动 / 右键或点☰打开设置 / 拖动磁吸 / Alt+H 隐藏">
        <button class="hj-burger" id="hj-burger" title="设置">☰</button>
        <img class="hj-img" id="hj-img" draggable="false" />
      </div>
    \`;
    document.body.appendChild(root);

    const img = root.querySelector('#hj-img');
    const thought = root.querySelector('#hj-thought');
    const stage = root.querySelector('#hj-stage');
    const bubbleQuotaEl = root.querySelector('#hj-bubble-quota');
    const bubbleCustomEl = root.querySelector('#hj-bubble-custom');
    const bubbleQuoteEl = root.querySelector('#hj-bubble-quote');
    const ovalEl = root.querySelector('#hj-oval');
    const titleEl = root.querySelector('#hj-title');
    const bigEl = root.querySelector('#hj-big');
    const subEl = root.querySelector('#hj-sub');
    const tagEl = root.querySelector('#hj-tag');
    const timerEl = root.querySelector('#hj-timer');
    const menuEl = root.querySelector('#hj-menu');
    const burgerBtn = root.querySelector('#hj-burger');
    const sRole = root.querySelector('#hj-s-role');
    const sSize = root.querySelector('#hj-s-size');
    const sSizeN = root.querySelector('#hj-s-size-n');
    const sBubble = root.querySelector('#hj-s-bubble');
    const sSb = root.querySelector('#hj-s-sb');
    const sSbw = root.querySelector('#hj-s-sbw');
    const sHideB = root.querySelector('#hj-s-hideb');
    const modalTitle = modalMask.querySelector('#hj-modal-title');
    const modalBd = modalMask.querySelector('#hj-modal-bd');

    const STORE_KEY = 'hajimi_floating_state_v2';
    const REC_KEY = 'hajimi_turn_records_v1';
    const RES_KEY = 'hajimi_custom_res_v1';
    const REV_KEY = 'hajimi_storage_rev_v1';
    const NOTIFY_KEY = 'hajimi_last_notify_v1';
    const NOTIFY_LEGACY_KEY = 'hajimi_last_notify_legacy_v1';
    const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
    const MAX_RESOURCE_CHARS = 40 * 1024 * 1024;
    const defQuotes = [
      '哈基米正在认真盯着你的额度～',
      '再写一行代码就休息一下吧 ✨',
      '今天也要优雅地省着点用额度哦！',
      '摸摸头，Bug 退散！🐾',
      '5h 额度会回来的，别慌～',
      '哈基米记账本已就绪 📒'
    ];
    const defState = {
      right: 14, bottom: 0, width: 196,
      volume: 75, doneVolume: 75,
      pressPack: 'duck', doneSoundKey: 'cost',
      duckSound: true, doneSound: true, turnBubbleOn: true,
      turnAutoCloseSec: 4.5,
      bubbleOn: true,
      clickQueueOn: true, gifBubbleOn: true, quoteBubbleOn: true,
      quotes: defQuotes,
      avoidScrollbar: false, scrollbarWidth: 17,
      snapOn: true, flipOn: true,
      snapLeft: 36, snapRight: 36, snapBottom: 160, snapTop: 0,
      hideBurger: false, hidden: false,
      activeRoleId: 'default', activeGifId: 'petpet',
      alertWeeklyLow: 20, alertTodayHigh: 30, alertOn: true
    };
    function readLocal(key) {
      try { return localStorage.getItem(key); } catch { return null; }
    }
    function writeLocal(key, value) {
      try { localStorage.setItem(key, value); return true; } catch { return false; }
    }
    function removeLocal(key) {
      try { localStorage.removeItem(key); } catch {}
    }
    function parseJson(text, fallback) {
      try { return JSON.parse(text); } catch { return fallback; }
    }
    function clampNumber(value, min, max, fallback) {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
    }
    function sanitizeState(raw) {
      const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const s = Object.assign({}, defState, src);
      s.right = clampNumber(s.right, 0, 20000, 14);
      s.bottom = clampNumber(s.bottom, 0, 20000, 0);
      s.width = clampNumber(s.width, 120, 260, 196);
      s.volume = clampNumber(s.volume, 0, 100, 75);
      s.doneVolume = clampNumber(s.doneVolume, 0, 100, s.volume);
      s.turnAutoCloseSec = clampNumber(s.turnAutoCloseSec, 0, 3600, 4.5);
      s.scrollbarWidth = clampNumber(s.scrollbarWidth, 0, 60, 17);
      s.snapLeft = clampNumber(s.snapLeft, 0, 300, 36);
      s.snapRight = clampNumber(s.snapRight, 0, 300, 36);
      s.snapBottom = clampNumber(s.snapBottom, 0, 300, 160);
      s.snapTop = clampNumber(s.snapTop, 0, 300, 0);
      s.alertWeeklyLow = clampNumber(s.alertWeeklyLow, 0, 100, 20);
      s.alertTodayHigh = clampNumber(s.alertTodayHigh, 0, 100, 30);
      s.pressPack = src.pressPack === 'd1' ? 'd1' : 'duck';
      s.doneSoundKey = ['cost', 'exp', 'a'].includes(src.doneSoundKey) ? src.doneSoundKey : 'cost';
      [
        'duckSound', 'doneSound', 'turnBubbleOn', 'bubbleOn', 'avoidScrollbar',
        'snapOn', 'flipOn', 'hideBurger', 'hidden', 'alertOn'
      ].forEach((key) => { s[key] = Boolean(s[key]); });
      s.activeRoleId = typeof src.activeRoleId === 'string' && src.activeRoleId ? src.activeRoleId.slice(0, 100) : 'default';
      s.activeGifId = typeof src.activeGifId === 'string' && src.activeGifId ? src.activeGifId.slice(0, 100) : 'petpet';
      s.quotes = Array.isArray(src.quotes)
        ? src.quotes.filter((q) => typeof q === 'string' && q.trim()).map((q) => q.trim().slice(0, 500))
        : [];
      if (!s.quotes.length) s.quotes = defQuotes.slice();
      const out = {};
      for (const key of Object.keys(defState)) out[key] = s[key];
      return out;
    }
    function validImageUri(uri) {
      return typeof uri === 'string' &&
        uri.length <= MAX_RESOURCE_CHARS &&
        /^data:image\\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\\s]+$/i.test(uri);
    }
    function sanitizeResources(raw) {
      const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const out = { roles: [], gifs: [] };
      let totalChars = 0;
      for (const key of ['roles', 'gifs']) {
        const arr = Array.isArray(src[key]) ? src[key] : [];
        for (const item of arr) {
          if (!item || typeof item !== 'object') continue;
          const id = typeof item.id === 'string' ? item.id.slice(0, 100) : '';
          const name = typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '';
          if (!id || !name || !validImageUri(item.uri)) continue;
          if (out[key].some((x) => x.id === id)) continue;
          if (totalChars + item.uri.length > MAX_RESOURCE_CHARS) continue;
          totalChars += item.uri.length;
          out[key].push({ id, name, uri: item.uri });
          if (out[key].length >= 24) break;
        }
      }
      return out;
    }
    function sanitizeRecords(raw) {
      if (!Array.isArray(raw)) return [];
      const out = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const ts = Number(item.ts);
        if (!Number.isFinite(ts)) continue;
        const rec = {
          ts,
          spent5h: typeof item.spent5h === 'string' ? item.spent5h.slice(0, 40) : null,
          remWeekly: typeof item.remWeekly === 'string' ? item.remWeekly.slice(0, 24) : '--%',
          rem5h: typeof item.rem5h === 'string' ? item.rem5h.slice(0, 24) : '--%'
        };
        if (typeof item.spendKnown === 'boolean') rec.spendKnown = item.spendKnown;
        out.push(rec);
        if (out.length >= 200) break;
      }
      return out;
    }

    const boot = BOOTSTRAP && BOOTSTRAP.version === 1 &&
      Number.isSafeInteger(Number(BOOTSTRAP.rev)) && Number(BOOTSTRAP.rev) >= 0
      ? BOOTSTRAP : null;
    let storageRev = 0;
    let storageNeedsSync = false;
    let state;
    let recordsState;
    let resState;
    const cachedRevRaw = Math.floor(Number(readLocal(REV_KEY)));
    const cachedRev = Number.isFinite(cachedRevRaw) && cachedRevRaw > 0 ? cachedRevRaw : 0;
    if (boot) {
      // A very fast reload can beat the 800ms disk mirror. If the renderer
      // cache has a newer revision, keep its settings/records and let the next
      // update push that revision to disk. Resources remain disk-canonical.
      const useLocalNewer = cachedRev > Number(boot.rev);
      storageRev = useLocalNewer ? cachedRev : Number(boot.rev);
      const cachedSettings = useLocalNewer ? parseJson(readLocal(STORE_KEY), null) : null;
      state = sanitizeState(
        cachedSettings && typeof cachedSettings === 'object' && !Array.isArray(cachedSettings)
          ? cachedSettings
          : parseJson(boot.settings, {})
      );
      const cachedRecords = useLocalNewer ? parseJson(readLocal(REC_KEY), null) : null;
      recordsState = sanitizeRecords(
        Array.isArray(cachedRecords) ? cachedRecords : parseJson(boot.records, [])
      );
      resState = sanitizeResources(parseJson(boot.resources, {}));
      // Keep the renderer cache in step with the disk-canonical snapshot.
      writeLocal(STORE_KEY, JSON.stringify(state));
      writeLocal(REC_KEY, JSON.stringify(recordsState));
      writeLocal(REV_KEY, String(storageRev));
    } else {
      storageRev = cachedRev;
      state = sanitizeState(parseJson(readLocal(STORE_KEY), {}));
      recordsState = sanitizeRecords(parseJson(readLocal(REC_KEY), []));
      resState = sanitizeResources(parseJson(readLocal(RES_KEY), {}));
      storageNeedsSync = true;
    }

    function bumpStorage() {
      storageRev = Math.min(Number.MAX_SAFE_INTEGER, storageRev + 1);
      writeLocal(REV_KEY, String(storageRev));
    }
    function save() {
      writeLocal(STORE_KEY, JSON.stringify(state));
      bumpStorage();
    }
    function loadRes() {
      return resState;
    }
    function saveRes(r) {
      const next = sanitizeResources(r);
      if (JSON.stringify(next).length > MAX_RESOURCE_CHARS) {
        alert('自定义角色总大小超出上限，请先删除不用的角色');
        return false;
      }
      resState = next;
      bumpStorage();
      return true;
    }
    function loadRecords() {
      return recordsState;
    }
    function addRecord(rec) {
      recordsState.unshift(rec);
      if (recordsState.length > 200) recordsState.length = 200;
      writeLocal(REC_KEY, JSON.stringify(recordsState));
      bumpStorage();
    }
    function clearRecords() {
      recordsState = [];
      removeLocal(REC_KEY);
      bumpStorage();
    }
    function makeStorageSnapshot() {
      return {
        rev: storageRev,
        settings: JSON.stringify(state),
        records: JSON.stringify(recordsState),
        resources: JSON.stringify(resState)
      };
    }

    function getActiveRoleUri() {
      if (state.activeRoleId && state.activeRoleId !== 'default') {
        const found = loadRes().roles.find(r => r.id === state.activeRoleId);
        if (found?.uri) return found.uri;
      }
      return ASSETS.mascot;
    }
    function getActiveGifUri() {
      if (state.activeGifId && state.activeGifId !== 'petpet') {
        const found = loadRes().gifs.find(g => g.id === state.activeGifId);
        if (found?.uri) return found.uri;
      }
      return ASSETS.gifs?.petpet || '';
    }
    function refreshRoleSelect() {
      const res = loadRes();
      sRole.innerHTML = '';
      const opt0 = document.createElement('option');
      opt0.value = 'default'; opt0.textContent = '哈基米娘 (默认)';
      sRole.appendChild(opt0);
      for (const r of res.roles) {
        const o = document.createElement('option');
        o.value = r.id; o.textContent = r.name || '自定义角色';
        sRole.appendChild(o);
      }
      if (!Array.from(sRole.options).some((o) => o.value === (state.activeRoleId || 'default'))) {
        state.activeRoleId = 'default';
        save();
      }
      sRole.value = state.activeRoleId || 'default';
      img.src = getActiveRoleUri();
    }

    let curPressA = null;
    function playPress(idx, packOverride, volOverride) {
      if (!packOverride && !state.duckSound) return null;
      const pack = ASSETS.pressPacks?.[packOverride || state.pressPack || 'duck'] || ASSETS.pressPacks?.duck || [];
      const uri = pack[idx];
      if (!uri) return null;
      try {
        const a = new Audio(uri);
        const v = volOverride != null ? volOverride : (state.volume ?? 75);
        a.volume = Math.max(0, Math.min(1, v / 100));
        a.play().catch(() => {});
        return a;
      } catch { return null; }
    }
    function playReleasePress(packOverride, volOverride) {
      if (!packOverride && !state.duckSound) return;
      if (curPressA && !curPressA.ended && !curPressA.paused) {
        const ref = curPressA;
        ref.addEventListener('ended', () => playPress(1, packOverride, volOverride), { once: true });
      } else {
        playPress(1, packOverride, volOverride);
      }
    }
    function playTaskEnd(keyOverride, volOverride) {
      if (!keyOverride && !state.doneSound) return;
      const uri = ASSETS.doneSounds?.[keyOverride || state.doneSoundKey || 'cost'] || ASSETS.doneSounds?.cost || '';
      if (!uri) return;
      try {
        const a = new Audio(uri);
        const v = volOverride != null ? volOverride : (state.doneVolume ?? state.volume ?? 75);
        a.volume = Math.max(0, Math.min(1, v / 100));
        a.play().catch(() => {});
      } catch {}
    }

    window.__hajimi_quota__ = ${safeInlineJson(quota)};
    const turnMeter = createTurnMeter({ now: () => Date.now() });
    let pinnedOpen = false;
    let autoHideTimer = null;
    let clickStep = 0;
    let lastQuoteIdx = -1;
    let alertedWeekly = false;
    let alertedToday = false;
    let alertDayKey = new Date().toDateString();

    function setBubbleMode(mode, payload) {
      if (mode === 'quota') {
        bubbleQuotaEl.style.display = '';
        bubbleCustomEl.style.display = 'none';
      } else if (mode === 'quote') {
        bubbleQuotaEl.style.display = 'none';
        bubbleCustomEl.style.display = 'flex';
        bubbleQuoteEl.textContent = payload || '';
      }
    }

    window.__hajimi_turn_started__ = (nextQuota) => {
      turnMeter.beginTurn(nextQuota || window.__hajimi_quota__ || {});
      return true;
    };

    window.__hajimi_turn_done__ = (turnKey) => {
      const nowMs = Date.now();
      const key = typeof turnKey === 'string' ? turnKey : '';
      if (key) {
        if (window.__hajimi_last_done_key__ === key) return false;
        const recentRaw = parseJson(readLocal(NOTIFY_KEY), []);
        const recent = Array.isArray(recentRaw) ? recentRaw : [];
        if (recent.some((item) => item && item.key === key)) return false;
        window.__hajimi_last_done_key__ = key;
        window.__hajimi_last_done_ts__ = nowMs;
        recent.unshift({ key, ts: nowMs });
        const kept = recent
          .filter((item) => item && nowMs - Number(item.ts || 0) < 10 * 60 * 1000)
          .slice(0, 32);
        writeLocal(NOTIFY_KEY, JSON.stringify(kept));
      } else {
        if (nowMs - (window.__hajimi_last_done_ts__ || 0) < 5000) return false;
        const lastLegacy = Number(readLocal(NOTIFY_LEGACY_KEY) || 0) || 0;
        if (nowMs - lastLegacy < 5000) return false;
        window.__hajimi_last_done_ts__ = nowMs;
        writeLocal(NOTIFY_LEGACY_KEY, String(nowMs));
      }
      const q = window.__hajimi_quota__ || { remainingPct: '--%', fiveHourPct: '--%', fiveHourRaw: null };
      const result = turnMeter.complete(q, state.turnAutoCloseSec);
      addRecord({
        ts: nowMs,
        spent5h: result.recordSpent,
        spendKnown: result.spendKnown,
        remWeekly: q.remainingPct || '--%',
        rem5h: q.fiveHourPct || '--%'
      });
      pinnedOpen = result.pinned;
      clickStep = 0;
      setBubbleMode('quota');
      playTaskEnd();
      pop('✨ 完成');
      if (state.turnBubbleOn) flashBubble(result.ttlMs);
      bigEl.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.08)' },
        { transform: 'scale(1)' }
      ], { duration: 280, easing: 'ease-out' });
      readTelemetry();
      return true;
    };

    function fmtDur(ms) {
      const s = Math.max(0, Math.floor(ms / 1000));
      const hh = String(Math.floor(s / 3600)).padStart(2, '0');
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return \`\${hh}:\${mm}:\${ss}\`;
    }

    function applyPos() {
      const w = Math.max(120, Math.min(260, Number(state.width) || 196));
      const fallbackH = Math.round(w * 1.12);
      img.style.width = w + 'px';
      img.style.maxHeight = fallbackH + 'px';
      const rect = img.getBoundingClientRect();
      const renderedH = rect.height > 0 ? Math.round(rect.height) : fallbackH;
      root.style.setProperty('--hj-img-w', w + 'px');
      root.style.setProperty('--hj-img-h', renderedH + 'px');

      const maxRight = Math.max(0, window.innerWidth - w - 14);
      const maxBottom = Math.max(0, window.innerHeight - renderedH);
      state.right = clampNumber(state.right, 0, maxRight, Math.min(14, maxRight));
      state.bottom = clampNumber(state.bottom, 0, maxBottom, 0);
      const rightPad = state.avoidScrollbar ? Math.max(0, Number(state.scrollbarWidth) || 0) : 0;
      const effectiveRight = clampNumber(
        state.right <= 20 ? Math.max(state.right, rightPad) : state.right,
        0, maxRight, 0
      );
      root.style.right = effectiveRight + 'px';
      root.style.bottom = state.bottom + 'px';
      root.classList.toggle('flipped', Boolean(state.flipOn) && effectiveRight > window.innerWidth / 2);
      root.classList.toggle('hidden', Boolean(state.hidden));
      root.classList.toggle('hide-burger', Boolean(state.hideBurger));

      const isTopHalf = state.bottom > window.innerHeight / 2;
      root.classList.toggle('top-half', isTopHalf);
      if (isTopHalf) {
        menuEl.style.bottom = 'auto';
        menuEl.style.top = (renderedH + 10) + 'px';
      } else {
        menuEl.style.top = 'auto';
        menuEl.style.bottom = (renderedH + 10) + 'px';
      }
      sSize.value = String(w);
      sSizeN.value = String(w);
      sBubble.checked = Boolean(state.bubbleOn);
      sSb.checked = Boolean(state.avoidScrollbar);
      sSbw.value = String(state.scrollbarWidth ?? 17);
      sHideB.checked = Boolean(state.hideBurger);
    }
    function pop(text) {
      img.classList.remove('boing');
      void img.offsetWidth;
      img.classList.add('boing');
      const el = document.createElement('div');
      el.className = 'hj-pop';
      el.textContent = text;
      el.style.left = (36 + Math.random() * 90) + 'px';
      el.style.top = (16 + Math.random() * 28) + 'px';
      stage.appendChild(el);
      setTimeout(() => el.remove(), 820);
    }
    function flashBubble(ms = 4500) {
      if (!state.bubbleOn) return;
      menuEl.classList.remove('open');
      thought.classList.add('open');
      clearTimeout(autoHideTimer);
      if (ms > 0 && !pinnedOpen) {
        autoHideTimer = setTimeout(() => {
          if (!pinnedOpen) {
            thought.classList.remove('open');
            clickStep = 0;
          }
        }, ms);
      }
    }

    function checkAlerts(q) {
      if (!state.alertOn) return;
      const todayKey = new Date().toDateString();
      if (todayKey !== alertDayKey) {
        alertDayKey = todayKey;
        alertedWeekly = false;
        alertedToday = false;
      }

      let weeklyDue = false;
      let todayDue = false;
      if (typeof q.remainingRaw === 'number' && state.alertWeeklyLow > 0) {
        if (q.remainingRaw > state.alertWeeklyLow + 2) alertedWeekly = false;
        if (q.remainingRaw <= state.alertWeeklyLow && !alertedWeekly) weeklyDue = true;
      }
      if (typeof q.usedTodayRaw === 'number' && state.alertTodayHigh > 0) {
        if (q.usedTodayRaw < Math.max(0, state.alertTodayHigh - 2)) alertedToday = false;
        if (q.usedTodayRaw >= state.alertTodayHigh && !alertedToday) todayDue = true;
      }
      if ((!weeklyDue && !todayDue) || !state.bubbleOn) return;
      if (weeklyDue) alertedWeekly = true;
      if (todayDue) alertedToday = true;

      let message = '';
      if (weeklyDue) message = '⚠️ 周额度预警：当前仅剩 ' + (q.remainingPct || '--%');
      if (todayDue) {
        if (message) message += '；';
        message += '💸 今日预算提醒：今日已用 ' + (q.usedTodayPct || '--%');
      }
      setBubbleMode('quote', message);
      flashBubble(6000);
    }

    function readTelemetry() {
      try {
        const q = window.__hajimi_quota__ || { remainingPct: '--%', usedTodayPct: '--%', fiveHourPct: '--%', fiveHourResetMs: 0 };
        turnMeter.observe(q);
        checkAlerts(q);
        const view = turnMeter.view(q);
        titleEl.textContent = view.title;
        bigEl.textContent = view.big;
        subEl.textContent = view.sub;
        tagEl.textContent = '5h';
        if (q.fiveHourResetMs) {
          const left = q.fiveHourResetMs - Date.now();
          const cd = left > 0 ? fmtDur(left) : '已恢复';
          timerEl.textContent = (q.fiveHourPct || '--%') + ' · ' + cd;
        } else {
          timerEl.textContent = q.fiveHourPct || '--%';
        }
      } catch {}
    }

    window.__hajimi_telemetry_timer__ = setInterval(readTelemetry, 1000);
    readTelemetry();

    function pickQuote() {
      const arr = state.quotes && state.quotes.length ? state.quotes : defQuotes;
      if (arr.length === 1) return arr[0];
      let idx = Math.floor(Math.random() * arr.length);
      if (idx === lastQuoteIdx) idx = (idx + 1) % arr.length;
      lastQuoteIdx = idx;
      return arr[idx];
    }

    function handleMascotClick() {
      pinnedOpen = false;
      turnMeter.dismiss();
      playReleasePress();
      pop('✨');
      if (!state.bubbleOn) return;
      setBubbleMode('quota');
      readTelemetry();
      flashBubble(4500);
    }

    ovalEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!state.bubbleOn) return;
      pinnedOpen = false;
      turnMeter.dismiss();
      setBubbleMode('quote', pickQuote());
      flashBubble(4500);
      ovalEl.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.05)' },
        { transform: 'scale(1)' }
      ], { duration: 180, easing: 'ease-out' });
    });

    let dragging = false, moved = false, startX = 0, startY = 0, startRight = 0, startBottom = 0;
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target === burgerBtn) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startRight = state.right;
      startBottom = state.bottom;
      stage.setPointerCapture(e.pointerId);
      img.classList.remove('boing');
      img.classList.add('squished');
      root.classList.add('pressing');
      curPressA = playPress(0);
    });
    stage.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        if (!moved) { img.classList.remove('squished'); root.classList.remove('pressing'); }
        moved = true;
      }
      if (!moved) return;
      const curW = Math.max(120, Math.min(260, Number(state.width) || 196));
      const maxRight = Math.max(0, window.innerWidth - curW - 14);
      const maxBottom = Math.max(0, window.innerHeight - (img.getBoundingClientRect().height || curW * 1.12));
      let nextRight = Math.max(0, Math.min(maxRight, startRight - dx));
      let nextBottom = Math.max(0, Math.min(maxBottom, startBottom - dy));
      if (state.snapOn) {
        const sR = Math.max(0, Number(state.snapRight) || 0);
        const sL = Math.max(0, Number(state.snapLeft) || 0);
        const sB = Math.max(0, Number(state.snapBottom) || 0);
        const sT = Math.max(0, Number(state.snapTop) || 0);
        if (sR > 0 && nextRight < sR) nextRight = 14;
        else if (sL > 0 && nextRight > maxRight - sL) nextRight = maxRight;
        if (sB > 0 && nextBottom < Math.min(sB, 42)) nextBottom = 0;
        else if (sT > 0 && nextBottom > maxBottom - sT) nextBottom = maxBottom;
      }
      state.right = nextRight;
      state.bottom = nextBottom;
      applyPos();
    });
    stage.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      img.classList.remove('squished');
      root.classList.remove('pressing');
      try { stage.releasePointerCapture(e.pointerId); } catch {}
      if (moved) {
        const curW = Math.max(120, Math.min(260, Number(state.width) || 196));
        const maxRight = Math.max(0, window.innerWidth - curW - 14);
        const maxBottom = Math.max(0, window.innerHeight - (img.getBoundingClientRect().height || curW * 1.12));
        if (state.snapOn) {
          const sR = Math.max(0, Number(state.snapRight) || 0);
          const sL = Math.max(0, Number(state.snapLeft) || 0);
          const sB = Math.max(0, Number(state.snapBottom) || 0);
          const sT = Math.max(0, Number(state.snapTop) || 0);
          if (sR > 0 || sL > 0) {
            state.right = state.right > maxRight / 2 ? (sL > 0 ? maxRight : state.right) : (sR > 0 ? 14 : state.right);
          }
          if (sB > 0 && state.bottom <= sB) state.bottom = 0;
          else if (sT > 0 && state.bottom >= maxBottom - sT) state.bottom = maxBottom;
          root.classList.add('snapping');
          applyPos();
          setTimeout(() => root.classList.remove('snapping'), 320);
        }
        save();
      } else {
        handleMascotClick();
      }
    });
    stage.addEventListener('pointercancel', () => {
      dragging = false;
      img.classList.remove('squished');
      root.classList.remove('pressing');
    });

    function closeModal() { modalMask.classList.remove('open'); }
    function openModal(title, renderFn) {
      menuEl.classList.remove('open');
      modalTitle.textContent = title;
      modalBd.innerHTML = '';
      renderFn(modalBd);
      modalMask.classList.add('open');
    }
    modalMask.querySelector('#hj-modal-close').addEventListener('click', closeModal);
    modalMask.addEventListener('pointerdown', (e) => { if (e.target === modalMask) closeModal(); });

    function escHtml(value) {
      return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
        if (ch === '&') return '&amp;';
        if (ch === '<') return '&lt;';
        if (ch === '>') return '&gt;';
        if (ch === '"') return '&quot;';
        return '&#39;';
      });
    }
    function recordSpentLabel(r) {
      if (r && r.spendKnown === false) return '未观测';
      if (r && typeof r.spent5h === 'string' && r.spent5h) return r.spent5h;
      return '未观测';
    }

    function pickImageFile(cb) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/png,image/gif,image/webp,image/jpeg';
      inp.onchange = () => {
        const f = inp.files?.[0];
        if (!f) return;
        if (!/^image\\/(?:png|gif|webp|jpeg)$/i.test(f.type)) {
          alert('只支持 PNG / GIF / WebP / JPEG 图片');
          return;
        }
        if (f.size > MAX_UPLOAD_BYTES) {
          alert('单张图片不能超过 8 MB');
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => alert('图片读取失败，请重新选择');
        reader.onload = () => {
          const uri = String(reader.result || '');
          if (!validImageUri(uri)) {
            alert('图片读取失败或格式不受支持');
            return;
          }
          const name = (f.name.replace(/\\.[^.]+$/, '').trim().slice(0, 80)) || '自定义角色';
          cb(name, uri);
        };
        reader.readAsDataURL(f);
      };
      inp.click();
    }

    function openSoundModal() {
      openModal('音效与提示设置', (bd) => {
        bd.innerHTML = \`
          <div class="hj-card">
            <div class="hj-card-t">
              <span>按压音效</span>
              <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                <input class="hj-chk" id="m-duck" type="checkbox" \${state.duckSound ? 'checked' : ''} /> 启用
              </label>
            </div>
            <div class="hj-mrow">
              <span class="hj-mlbl">音效组</span>
              <select class="hj-sel" id="m-pack">
                <option value="duck" \${state.pressPack === 'duck' ? 'selected' : ''}>小黄鸭 (Ya1/Ya2)</option>
                <option value="d1" \${state.pressPack === 'd1' ? 'selected' : ''}>音效1 (D1/D2)</option>
              </select>
              <button class="hj-mbtn" id="m-test-press">▶ 试听</button>
            </div>
            <div class="hj-mrow">
              <span class="hj-mlbl">按压音量</span>
              <input class="hj-range" id="m-vol" type="range" min="0" max="100" step="5" value="\${state.volume ?? 75}" />
              <span id="m-vol-v" style="min-width:34px;text-align:right;">\${state.volume ?? 75}%</span>
            </div>
          </div>
          <div class="hj-card">
            <div class="hj-card-t">
              <span>每轮消耗提示</span>
              <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                <input class="hj-chk" id="m-tbub" type="checkbox" \${state.turnBubbleOn ? 'checked' : ''} /> 冒泡提示
              </label>
            </div>
            <div class="hj-mrow">
              <span class="hj-mlbl">任务结束音</span>
              <input class="hj-chk" id="m-done" type="checkbox" \${state.doneSound ? 'checked' : ''} />
              <select class="hj-sel" id="m-done-k">
                <option value="cost" \${state.doneSoundKey === 'cost' ? 'selected' : ''}>每轮消耗·默认</option>
                <option value="exp" \${state.doneSoundKey === 'exp' ? 'selected' : ''}>Minecraft·经验球</option>
                <option value="a" \${state.doneSoundKey === 'a' ? 'selected' : ''}>A (清脆提示)</option>
              </select>
              <button class="hj-mbtn" id="m-test-done">▶</button>
            </div>
            <div class="hj-mrow">
              <span class="hj-mlbl">提示音量</span>
              <input class="hj-range" id="m-dvol" type="range" min="0" max="100" step="5" value="\${state.doneVolume ?? 75}" />
              <span id="m-dvol-v" style="min-width:34px;text-align:right;">\${state.doneVolume ?? 75}%</span>
            </div>
            <div class="hj-mrow">
              <span class="hj-mlbl">自动关闭</span>
              <input class="hj-num" id="m-ttl" type="number" min="0" max="60" step="0.5" value="\${state.turnAutoCloseSec ?? 4.5}" style="width:64px;" />
              <span style="color:#64748b;">秒（0 = 不自动关闭）</span>
            </div>
          </div>
        \`;
        bd.querySelector('#m-duck').onchange = (e) => { state.duckSound = e.target.checked; save(); };
        bd.querySelector('#m-pack').onchange = (e) => { state.pressPack = e.target.value; save(); };
        bd.querySelector('#m-vol').oninput = (e) => {
          state.volume = Number(e.target.value);
          bd.querySelector('#m-vol-v').textContent = state.volume + '%';
          save();
        };
        bd.querySelector('#m-test-press').onclick = () => {
          curPressA = playPress(0, state.pressPack, state.volume);
          setTimeout(() => playReleasePress(state.pressPack, state.volume), 95);
        };
        bd.querySelector('#m-tbub').onchange = (e) => { state.turnBubbleOn = e.target.checked; save(); };
        bd.querySelector('#m-done').onchange = (e) => { state.doneSound = e.target.checked; save(); };
        bd.querySelector('#m-done-k').onchange = (e) => { state.doneSoundKey = e.target.value; save(); };
        bd.querySelector('#m-dvol').oninput = (e) => {
          state.doneVolume = Number(e.target.value);
          bd.querySelector('#m-dvol-v').textContent = state.doneVolume + '%';
          save();
        };
        bd.querySelector('#m-test-done').onclick = () => playTaskEnd(state.doneSoundKey, state.doneVolume);
        bd.querySelector('#m-ttl').onchange = (e) => { state.turnAutoCloseSec = clampNumber(e.target.value, 0, 3600, 4.5); save(); };
      });
    }

    function openSnapModal() {
      openModal('吸附与翻转自定义', (bd) => {
        bd.innerHTML = \`
          <div class="hj-card">
            <div class="hj-mrow">
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                <input class="hj-chk" id="ms-snap" type="checkbox" \${state.snapOn ? 'checked' : ''} /> 启用边缘磁吸
              </label>
              <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;margin-left:14px;">
                <input class="hj-chk" id="ms-flip" type="checkbox" \${state.flipOn ? 'checked' : ''} /> 贴左水平翻转
              </label>
            </div>
            <div style="font-size:11.5px;color:#64748b;">四边吸附范围（px，设为 0 表示关闭该方向吸附）</div>
            <div class="hj-mrow">
              <span class="hj-mlbl">左侧吸附</span>
              <input class="hj-num" id="ms-l" type="number" min="0" max="300" value="\${state.snapLeft}" style="width:68px;" /> px
              <span class="hj-mlbl" style="margin-left:8px;">右侧吸附</span>
              <input class="hj-num" id="ms-r" type="number" min="0" max="300" value="\${state.snapRight}" style="width:68px;" /> px
            </div>
            <div class="hj-mrow">
              <span class="hj-mlbl">底部吸附</span>
              <input class="hj-num" id="ms-b" type="number" min="0" max="300" value="\${state.snapBottom}" style="width:68px;" /> px
              <span class="hj-mlbl" style="margin-left:8px;">顶部吸附</span>
              <input class="hj-num" id="ms-t" type="number" min="0" max="300" value="\${state.snapTop}" style="width:68px;" /> px
            </div>
            <div class="hj-mrow" style="justify-content:flex-end;margin-top:4px;">
              <button class="hj-mbtn ghost" id="ms-rst">重置默认并回右下角</button>
            </div>
          </div>
        \`;
        bd.querySelector('#ms-snap').onchange = (e) => { state.snapOn = e.target.checked; save(); };
        bd.querySelector('#ms-flip').onchange = (e) => { state.flipOn = e.target.checked; applyPos(); save(); };
        bd.querySelector('#ms-l').onchange = (e) => { state.snapLeft = clampNumber(e.target.value, 0, 300, 36); save(); };
        bd.querySelector('#ms-r').onchange = (e) => { state.snapRight = clampNumber(e.target.value, 0, 300, 36); save(); };
        bd.querySelector('#ms-b').onchange = (e) => { state.snapBottom = clampNumber(e.target.value, 0, 300, 160); save(); };
        bd.querySelector('#ms-t').onchange = (e) => { state.snapTop = clampNumber(e.target.value, 0, 300, 0); save(); };
        bd.querySelector('#ms-rst').onclick = () => {
          state.snapLeft = 36; state.snapRight = 36; state.snapBottom = 160; state.snapTop = 0;
          state.right = 14; state.bottom = 0;
          applyPos(); save(); closeModal();
        };
      });
    }

    function openBubbleModal() {
      openModal('哈基米语录设置', (bd) => {
        bd.innerHTML = \`
          <div class="hj-card">
            <div class="hj-card-t">点击气泡时随机显示（每行一条，不连续重复）</div>
            <textarea class="hj-textarea" id="mb-lines" style="min-height:130px;"></textarea>
            <div class="hj-mrow" style="justify-content:flex-end;">
              <button class="hj-mbtn ghost" id="mb-def">恢复默认</button>
              <button class="hj-mbtn" id="mb-save">保存语录</button>
            </div>
          </div>
        \`;
        bd.querySelector('#mb-lines').value = (state.quotes || defQuotes).join('\\n');
        bd.querySelector('#mb-def').onclick = () => {
          bd.querySelector('#mb-lines').value = defQuotes.join('\\n');
          state.quotes = defQuotes.slice(); save();
        };
        bd.querySelector('#mb-save').onclick = () => {
          const lines = bd.querySelector('#mb-lines').value.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean);
          state.quotes = lines.length ? lines : defQuotes.slice();
          save(); closeModal();
        };
      });
    }

    function openLedgerModal() {
      openModal('哈基米记账 · 用量记录', (bd) => {
        const q = window.__hajimi_quota__ || {};
        const days = Array.isArray(q.daily7) && q.daily7.length ? q.daily7 : [];
        const maxSpent = Math.max(1, ...days.map(d => d.spent || 0));
        const barsHtml = days.length
          ? days.map(d => {
              const h = Math.max(4, Math.round(((d.spent || 0) / maxSpent) * 76));
              return \`<div class="hj-bar-col"><div class="hj-bar-val">\${d.spent > 0 ? d.spent + '%' : ''}</div><div class="hj-bar" style="height:\${h}px;"></div><div class="hj-bar-d">\${escHtml(d.label)}</div></div>\`;
            }).join('')
          : '<div style="color:#94a3b8;margin:auto;">暂无 7 天采样数据</div>';
        const recs = loadRecords();
        const recsHtml = recs.length
          ? recs.slice(0, 30).map(r => {
              const t = new Date(r.ts);
              const ts = \`\${String(t.getMonth()+1).padStart(2,'0')}-\${String(t.getDate()).padStart(2,'0')} \${String(t.getHours()).padStart(2,'0')}:\${String(t.getMinutes()).padStart(2,'0')}\`;
              const spentText = recordSpentLabel(r);
              return \`<div class="hj-rec-item"><span style="color:#64748b;">\${ts}</span><b>5h \${escHtml(spentText)}</b><span style="color:#223670;">周剩 \${escHtml(r.remWeekly)}</span></div>\`;
            }).join('')
          : '<div style="color:#94a3b8;text-align:center;padding:12px 0;">暂无本轮记录（对话完成后自动记账）</div>';

        bd.innerHTML = \`
          <div class="hj-stat-grid">
            <div class="hj-stat-box"><div class="hj-stat-k">周额度剩余</div><div class="hj-stat-v">\${escHtml(q.remainingPct || '--%')}</div></div>
            <div class="hj-stat-box"><div class="hj-stat-k">今日已用</div><div class="hj-stat-v">\${escHtml(q.usedTodayPct || '--%')}</div></div>
            <div class="hj-stat-box"><div class="hj-stat-k">5h 剩余</div><div class="hj-stat-v">\${escHtml(q.fiveHourPct || '--%')}</div></div>
          </div>
          <div class="hj-card">
            <div class="hj-card-t">近 7 天周额度消耗 (%)</div>
            <div class="hj-chart">\${barsHtml}</div>
          </div>
          <div class="hj-card">
            <div class="hj-card-t">
              <span>额度预警</span>
              <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                <input class="hj-chk" id="ml-al" type="checkbox" \${state.alertOn ? 'checked' : ''} /> 启用
              </label>
            </div>
            <div class="hj-mrow">
              <span style="font-size:12px;">周剩余 ≤</span>
              <input class="hj-num" id="ml-w" type="number" min="0" max="100" value="\${state.alertWeeklyLow}" style="width:52px;" />%
              <span style="font-size:12px;margin-left:8px;">今日已用 ≥</span>
              <input class="hj-num" id="ml-d" type="number" min="0" max="100" value="\${state.alertTodayHigh}" style="width:52px;" />%
            </div>
          </div>
          <div class="hj-card">
            <div class="hj-card-t">
              <span>每轮消耗明细（近 30 条）</span>
              <button class="hj-mbtn ghost" id="ml-clr" style="padding:2px 8px;font-size:11px;">清空</button>
            </div>
            <div class="hj-rec-list" id="ml-list">\${recsHtml}</div>
          </div>
        \`;
        bd.querySelector('#ml-al').onchange = (e) => { state.alertOn = e.target.checked; alertedWeekly = false; alertedToday = false; save(); };
        bd.querySelector('#ml-w').onchange = (e) => { state.alertWeeklyLow = clampNumber(e.target.value, 0, 100, 20); alertedWeekly = false; save(); };
        bd.querySelector('#ml-d').onchange = (e) => { state.alertTodayHigh = clampNumber(e.target.value, 0, 100, 30); alertedToday = false; save(); };
        bd.querySelector('#ml-clr').onclick = () => {
          clearRecords();
          bd.querySelector('#ml-list').innerHTML = '<div style="color:#94a3b8;text-align:center;padding:12px 0;">已清空</div>';
        };
      });
    }

    function openResModal() {
      openModal('资源管理（角色立绘）', (bd) => {
        function render() {
          const res = loadRes();
          const roleRows = [
            { id: 'default', name: '哈基米娘 (内置)', uri: ASSETS.mascot, builtin: true },
            ...res.roles
          ].map(r => {
            const active = state.activeRoleId === r.id;
            const safeId = escHtml(r.id);
            const safeName = escHtml(r.name);
            const safeUri = escHtml(r.uri);
            return \`
              <div class="hj-res-item">
                <img class="hj-res-thumb" src="\${safeUri}" />
                <span style="flex:1;font-weight:600;">\${safeName}</span>
                <button class="hj-mbtn \${active ? '' : 'ghost'}" data-use-role="\${safeId}">\${active ? '使用中' : '切换'}</button>
                \${r.builtin ? '' : \`<button class="hj-mbtn danger" data-del-role="\${safeId}">删</button>\`}
              </div>
            \`;
          }).join('');
          bd.innerHTML = \`
            <div class="hj-card">
              <div class="hj-card-t">
                <span>角色立绘</span>
                <button class="hj-mbtn" id="mr-add-role">+ 导入角色</button>
              </div>
              \${roleRows}
            </div>
          \`;
          bd.querySelector('#mr-add-role').onclick = () => pickImageFile((name, uri) => {
            const cur = loadRes();
            if (cur.roles.length >= 24) { alert('最多保存 24 个自定义角色'); return; }
            const id = 'r_' + Date.now();
            if (!saveRes({ roles: cur.roles.concat([{ id, name, uri }]), gifs: cur.gifs })) return;
            state.activeRoleId = id;
            save(); refreshRoleSelect(); render();
          });
          bd.querySelectorAll('[data-use-role]').forEach(btn => {
            btn.onclick = () => { state.activeRoleId = btn.dataset.useRole; save(); refreshRoleSelect(); render(); };
          });
          bd.querySelectorAll('[data-del-role]').forEach(btn => {
            btn.onclick = () => {
              const cur = loadRes();
              const roles = cur.roles.filter(x => x.id !== btn.dataset.delRole);
              if (!saveRes({ roles, gifs: cur.gifs })) return;
              if (state.activeRoleId === btn.dataset.delRole) state.activeRoleId = 'default';
              save(); refreshRoleSelect(); render();
            };
          });
        }
        render();
      });
    }

    function toggleMenu() {
      const opening = !menuEl.classList.contains('open');
      menuEl.classList.toggle('open', opening);
      if (opening) {
        pinnedOpen = false;
        clearTimeout(autoHideTimer);
        thought.classList.remove('open');
      }
    }
    burgerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMenu();
    });
    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleMenu();
    });
    sRole.addEventListener('change', () => { state.activeRoleId = sRole.value; save(); refreshRoleSelect(); });
    root.querySelector('#hj-s-import-role').addEventListener('click', () => {
      pickImageFile((name, uri) => {
        const cur = loadRes();
        if (cur.roles.length >= 24) { alert('最多保存 24 个自定义角色'); return; }
        const id = 'r_' + Date.now();
        if (!saveRes({ roles: cur.roles.concat([{ id, name, uri }]), gifs: cur.gifs })) return;
        state.activeRoleId = id;
        save(); refreshRoleSelect();
      });
    });
    sSize.addEventListener('input', () => { state.width = Number(sSize.value); applyPos(); save(); });
    sSizeN.addEventListener('change', () => { state.width = Math.max(120, Math.min(260, Number(sSizeN.value) || 196)); applyPos(); save(); });
    root.querySelector('#hj-s-sound-panel').addEventListener('click', openSoundModal);
    root.querySelector('#hj-s-bubble-panel').addEventListener('click', openBubbleModal);
    root.querySelector('#hj-s-snap-panel').addEventListener('click', openSnapModal);
    root.querySelector('#hj-s-res-panel').addEventListener('click', openResModal);
    root.querySelector('#hj-s-ledger').addEventListener('click', openLedgerModal);
    sBubble.addEventListener('change', () => {
      state.bubbleOn = sBubble.checked;
      if (!state.bubbleOn) thought.classList.remove('open');
      save();
    });
    sSb.addEventListener('change', () => { state.avoidScrollbar = sSb.checked; applyPos(); save(); });
    sSbw.addEventListener('change', () => { state.scrollbarWidth = Math.max(0, Math.min(60, Number(sSbw.value) || 17)); applyPos(); save(); });
    sHideB.addEventListener('change', () => { state.hideBurger = sHideB.checked; applyPos(); save(); });
    root.querySelector('#hj-s-reset').addEventListener('click', () => {
      state.right = 14; state.bottom = 0; applyPos(); save();
    });
    root.querySelector('#hj-s-hide').addEventListener('click', () => {
      menuEl.classList.remove('open');
      state.hidden = true; applyPos(); save();
    });
    img.addEventListener('load', applyPos);
    if (window.__hajimi_keydown__) window.removeEventListener('keydown', window.__hajimi_keydown__);
    window.__hajimi_keydown__ = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        state.hidden = !state.hidden;
        menuEl.classList.remove('open');
        applyPos();
        save();
      }
    };
    window.addEventListener('keydown', window.__hajimi_keydown__);
    window.__hajimi_doc_pointerdown__ = (e) => {
      if (!root.contains(e.target) && !modalMask.contains(e.target)) {
        menuEl.classList.remove('open');
        if (pinnedOpen) {
          pinnedOpen = false;
          thought.classList.remove('open');
        }
      }
    };
    document.addEventListener('pointerdown', window.__hajimi_doc_pointerdown__);
    window.__hajimi_resize__ = () => applyPos();
    window.addEventListener('resize', window.__hajimi_resize__);

    refreshRoleSelect();
    applyPos();

    window.__hajimi_widget_snapshot__ = () => makeStorageSnapshot();
    const updateWidget = (nextQuota, turnSignal, knownRev) => {
      window.__hajimi_quota__ = nextQuota;
      window.__hajimi_last_signal_error__ = null;
      try {
        if (turnSignal && turnSignal.started) window.__hajimi_turn_started__?.(nextQuota);
        if (turnSignal && typeof turnSignal.key === 'string' && turnSignal.key) {
          window.__hajimi_turn_done__?.(turnSignal.key);
        }
      } catch (error) {
        window.__hajimi_last_signal_error__ = String(error?.message || error);
      }
      if (!storageNeedsSync && storageRev === Number(knownRev)) return null;
      storageNeedsSync = false;
      return makeStorageSnapshot();
    };
    window.__hajimi_widget_update__ = updateWidget;
    const teardown = () => {
      if (window.__hajimi_widget_update__ === updateWidget) delete window.__hajimi_widget_update__;
      if (window.__hajimi_teardown__ === teardown) delete window.__hajimi_teardown__;
      try { delete window.__hajimi_widget_protocol__; } catch {}
      clearInterval(window.__hajimi_telemetry_timer__);
      try { delete window.__hajimi_telemetry_timer__; } catch {}
      if (window.__hajimi_keydown__) {
        window.removeEventListener('keydown', window.__hajimi_keydown__);
        try { delete window.__hajimi_keydown__; } catch {}
      }
      if (window.__hajimi_doc_pointerdown__) {
        document.removeEventListener('pointerdown', window.__hajimi_doc_pointerdown__);
        try { delete window.__hajimi_doc_pointerdown__; } catch {}
      }
      if (window.__hajimi_resize__) {
        window.removeEventListener('resize', window.__hajimi_resize__);
        try { delete window.__hajimi_resize__; } catch {}
      }
      clearTimeout(autoHideTimer);
    };
    window.__hajimi_teardown__ = teardown;
    return 'INJECTED_OK';
  })();`;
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
