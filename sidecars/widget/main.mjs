import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pngPath = path.resolve(__dirname, '../../assets/hajimi-chan.png');
const assetsDir = path.resolve(__dirname, '../../assets');
const onceMode = process.argv.includes('--once');

function readAssetUri(filename, mime) {
  const p = path.join(assetsDir, filename);
  if (!fs.existsSync(p)) return '';
  return `data:${mime};base64,` + fs.readFileSync(p).toString('base64');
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

let latestTranscriptMtime = 0;
let pendingFinalAt = 0;
let lastNotifiedAt = 0;
function checkTranscriptTurnDone() {
  try {
    const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
    if (!fs.existsSync(brainDir)) return false;
    let maxMtime = 0;
    let maxPath = '';
    for (const d of fs.readdirSync(brainDir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const logPath = path.join(brainDir, d.name, '.system_generated', 'logs', 'transcript.jsonl');
      try {
        const st = fs.statSync(logPath);
        // Skip tiny single-turn subagent transcripts (e.g. image-generator)
        if (st.size < 3000) continue;
        if (st.mtimeMs > maxMtime) {
          maxMtime = st.mtimeMs;
          maxPath = logPath;
        }
      } catch {}
    }
    if (latestTranscriptMtime === 0) {
      latestTranscriptMtime = maxMtime;
      return false;
    }
    if (maxMtime > latestTranscriptMtime && maxPath) {
      latestTranscriptMtime = maxMtime;
      const st = fs.statSync(maxPath);
      const readSize = Math.min(st.size, 4096);
      const fd = fs.openSync(maxPath, 'r');
      const buf = Buffer.alloc(readSize);
      fs.readSync(fd, buf, 0, readSize, Math.max(0, st.size - readSize));
      fs.closeSync(fd);
      const lines = buf.toString('utf8').trim().split(/\r?\n/);
      const tail = lines[lines.length - 1] || '';
      try {
        const obj = JSON.parse(tail);
        const isFinalReply = obj && obj.type === 'PLANNER_RESPONSE' && (!Array.isArray(obj.tool_calls) || obj.tool_calls.length === 0);
        pendingFinalAt = isFinalReply ? Date.now() : 0;
      } catch {
        pendingFinalAt = 0;
      }
      return false;
    }
    // Fire strictly after 1.5s of complete silence, with 8s cooldown
    if (pendingFinalAt > 0 && (Date.now() - pendingFinalAt) >= 1500) {
      pendingFinalAt = 0;
      if (Date.now() - lastNotifiedAt < 8000) return false;
      lastNotifiedAt = Date.now();
      return true;
    }
  } catch {}
  return false;
}

function getLocalTodayStats() {
  try {
    const brainDir = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
    if (!fs.existsSync(brainDir)) return { sessionsToday: 0, totalSessions: 0 };
    const entries = fs.readdirSync(brainDir, { withFileTypes: true }).filter(d => d.isDirectory());
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const cutoff = startOfDay.getTime();
    let today = 0;
    for (const d of entries) {
      try {
        const st = fs.statSync(path.join(brainDir, d.name));
        if (st.mtimeMs >= cutoff) today++;
      } catch {}
    }
    return { sessionsToday: today, totalSessions: entries.length };
  } catch {
    return { sessionsToday: 0, totalSessions: 0 };
  }
}

async function getQuotaInfo() {
  const out = {
    remainingPct: '--%',
    remainingRaw: null,
    usedTodayPct: '0.0%',
    usedTodayRaw: 0,
    fiveHourPct: '--%',
    fiveHourRaw: null,
    fiveHourResetMs: 0,
    daily7: []
  };
  try {
    const qFile = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-max', 'quota-samples.json');
    if (fs.existsSync(qFile)) {
      const arr = JSON.parse(fs.readFileSync(qFile, 'utf8'));
      const rec = Array.isArray(arr)
        ? arr.filter(x => x && /gemini-weekly$/i.test(String(x.id || ''))).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))[0]
        : null;
      const cps = Array.isArray(rec?.checkpoints) ? rec.checkpoints : [];
      const last = cps[cps.length - 1];
      if (last && typeof last.fraction === 'number') {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const dayMs = startOfDay.getTime();
        let base = cps.find(c => (c.atMs || 0) >= dayMs) || cps[0];
        for (let i = cps.length - 1; i >= 0; i--) {
          if ((cps[i].atMs || 0) < dayMs) { base = cps[i]; break; }
        }
        const usedToday = Math.max(0, ((base?.fraction ?? last.fraction) - last.fraction) * 100);
        out.remainingRaw = last.fraction * 100;
        out.remainingPct = out.remainingRaw.toFixed(1) + '%';
        out.usedTodayRaw = usedToday;
        out.usedTodayPct = usedToday.toFixed(1) + '%';

        // Compute last 7 days consumption from checkpoints
        const days = [];
        for (let d = 6; d >= 0; d--) {
          const dt = new Date(dayMs - d * 86400000);
          const dStart = dt.getTime();
          const dEnd = dStart + 86400000;
          const label = `${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
          const inDay = cps.filter(c => (c.atMs || 0) >= dStart && (c.atMs || 0) < dEnd && typeof c.fraction === 'number');
          let spent = 0;
          if (inDay.length > 0) {
            let prev = inDay[0];
            for (let i = cps.length - 1; i >= 0; i--) {
              if ((cps[i].atMs || 0) < dStart && typeof cps[i].fraction === 'number') { prev = cps[i]; break; }
            }
            for (const c of inDay) {
              const diff = (prev.fraction - c.fraction) * 100;
              if (diff > 0 && diff < 80) spent += diff;
              prev = c;
            }
          }
          days.push({ label, spent: Number(spent.toFixed(1)) });
        }
        out.daily7 = days;
      }
      const rec5h = Array.isArray(arr)
        ? arr.filter(x => x && /gemini-5h$/i.test(String(x.id || ''))).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))[0]
        : null;
      const last5h = rec5h?.checkpoints?.[rec5h.checkpoints.length - 1];
      if (last5h && typeof last5h.fraction === 'number') {
        out.fiveHourRaw = last5h.fraction * 100;
        out.fiveHourPct = out.fiveHourRaw.toFixed(1) + '%';
        if (rec5h.resetTimeMs) out.fiveHourResetMs = Number(rec5h.resetTimeMs);
      }
    }
  } catch {}
  try {
    const addr = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.ANTIGRAVITY_CSRF_TOKEN) {
      headers['x-codeium-csrf-token'] = process.env.ANTIGRAVITY_CSRF_TOKEN;
    }
    const res = await fetch(`http://${addr}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
      method: 'POST',
      headers,
      body: '{}'
    });
    const data = await res.json();
    const configs = data?.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
    const withQuota = configs.find(c => c?.quotaInfo && typeof c.quotaInfo.remainingFraction === 'number');
    if (withQuota) {
      out.fiveHourRaw = withQuota.quotaInfo.remainingFraction * 100;
      out.fiveHourPct = out.fiveHourRaw.toFixed(1) + '%';
      if (withQuota.quotaInfo.resetTime) {
        const ts = Date.parse(withQuota.quotaInfo.resetTime);
        if (Number.isFinite(ts)) out.fiveHourResetMs = ts;
      }
    }
  } catch {}
  return out;
}

function buildInjectScript(assets, localStats, quota) {
  return `(() => {
    const ROOT_ID = '__hajimi_floating_widget__';
    const prev = document.getElementById(ROOT_ID);
    if (prev) prev.remove();

    const styleId = '__hajimi_floating_style__';
    const prevStyle = document.getElementById(styleId);
    if (prevStyle) prevStyle.remove();

    if (window.__hajimi_telemetry_timer__) clearInterval(window.__hajimi_telemetry_timer__);

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = \`
      #\${ROOT_ID} {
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
        bottom: 194px;
        right: 78px;
        z-index: 2;
        pointer-events: none;
        visibility: hidden;
        transition: visibility 0s linear 0.28s;
      }
      #\${ROOT_ID}.flipped .hj-thought-wrap {
        right: auto;
        left: 78px;
      }
      #\${ROOT_ID}.top-half .hj-thought-wrap {
        bottom: auto;
        top: 196px;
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
        left: 72px;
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
        left: 112px;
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
      #\${ROOT_ID}.flipped .hj-dot1 { left: auto; right: 72px; }
      #\${ROOT_ID}.flipped .hj-dot2 { left: auto; right: 112px; }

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
      @keyframes hj-shimmer {
        0%, 62% { background-position: 100% 0; }
        100% { background-position: -100% 0; }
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
        <div class="hj-ver">v1.1.0</div>
      </div>
      <div class="hj-stage" id="hj-stage" title="左键互动 / 右键或点☰打开设置 / 拖动磁吸 / Alt+H 隐藏">
        <button class="hj-burger" id="hj-burger" title="设置">☰</button>
        <img class="hj-img" id="hj-img" draggable="false" />
      </div>
    \`;
    document.body.appendChild(root);

    const ASSETS = ${JSON.stringify(assets)};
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
    const state = Object.assign({}, defState, JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    if (!Array.isArray(state.quotes) || state.quotes.length === 0) state.quotes = defQuotes.slice();

    function loadRes() {
      try {
        const r = JSON.parse(localStorage.getItem(RES_KEY) || '{}');
        return {
          roles: Array.isArray(r.roles) ? r.roles : [],
          gifs: Array.isArray(r.gifs) ? r.gifs : []
        };
      } catch { return { roles: [], gifs: [] }; }
    }
    function saveRes(r) {
      try { localStorage.setItem(RES_KEY, JSON.stringify(r)); } catch { alert('图片过大，超出本地存储限制'); }
    }
    function loadRecords() {
      try {
        const a = JSON.parse(localStorage.getItem(REC_KEY) || '[]');
        return Array.isArray(a) ? a : [];
      } catch { return []; }
    }
    function addRecord(rec) {
      const list = loadRecords();
      list.unshift(rec);
      if (list.length > 200) list.length = 200;
      try { localStorage.setItem(REC_KEY, JSON.stringify(list)); } catch {}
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

    window.__hajimi_quota__ = ${JSON.stringify(quota)};
    let pinnedOpen = false;
    let autoHideTimer = null;
    let lastKnown5h = null;
    let showTurnSummaryUntil = 0;
    let lastTurnSpent = '';
    let lastTurnLabel = '本轮已完成';
    let clickStep = 0;
    let lastQuoteIdx = -1;
    let alertedWeekly = false;
    let alertedToday = false;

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

    window.__hajimi_turn_done__ = () => {
      if (Date.now() - (window.__hajimi_last_done_ts__ || 0) < 5000) return;
      window.__hajimi_last_done_ts__ = Date.now();
      const q = window.__hajimi_quota__ || { remainingPct: '--%', fiveHourPct: '--%', fiveHourRaw: null };
      const cur5 = typeof q.fiveHourRaw === 'number' ? q.fiveHourRaw : parseFloat(q.fiveHourPct);
      let spentNum = 0;
      if (Number.isFinite(cur5) && lastKnown5h !== null && (lastKnown5h - cur5) >= 0.01) {
        spentNum = Number((lastKnown5h - cur5).toFixed(2));
        lastTurnSpent = '-' + spentNum.toFixed(2) + '%';
        lastTurnLabel = '本次 5h 额度花费';
        lastKnown5h = cur5;
      } else {
        lastTurnSpent = q.fiveHourPct || '--%';
        lastTurnLabel = '本轮已完成 · 5h 剩余';
      }
      addRecord({
        ts: Date.now(),
        spent5h: spentNum > 0 ? ('-' + spentNum.toFixed(2) + '%') : '0.00%',
        remWeekly: q.remainingPct || '--%',
        rem5h: q.fiveHourPct || '--%'
      });
      const ttlMs = Math.max(0, Number(state.turnAutoCloseSec ?? 4.5)) * 1000;
      showTurnSummaryUntil = Date.now() + (ttlMs || 60000);
      pinnedOpen = ttlMs === 0;
      clickStep = 0;
      setBubbleMode('quota');
      playTaskEnd();
      pop('✨ 完成');
      if (state.turnBubbleOn) flashBubble(ttlMs);
      bigEl.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.08)' },
        { transform: 'scale(1)' }
      ], { duration: 280, easing: 'ease-out' });
      readTelemetry();
    };

    function fmtDur(ms) {
      const s = Math.max(0, Math.floor(ms / 1000));
      const hh = String(Math.floor(s / 3600)).padStart(2, '0');
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return \`\${hh}:\${mm}:\${ss}\`;
    }

    function save() {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    }
    function applyPos() {
      const rightPad = state.avoidScrollbar ? Math.max(0, Number(state.scrollbarWidth) || 0) : 0;
      const effectiveRight = state.right <= 20 ? Math.max(state.right, rightPad) : state.right;
      root.style.right = effectiveRight + 'px';
      root.style.bottom = state.bottom + 'px';
      root.classList.toggle('flipped', Boolean(state.flipOn) && effectiveRight > window.innerWidth / 2);
      root.classList.toggle('hidden', Boolean(state.hidden));
      root.classList.toggle('hide-burger', Boolean(state.hideBurger));
      const w = Math.max(120, Math.min(260, Number(state.width) || 196));
      const h = Math.round(w * 1.12);
      const isTopHalf = state.bottom > window.innerHeight / 2;
      root.classList.toggle('top-half', isTopHalf);
      img.style.width = w + 'px';
      img.style.maxHeight = h + 'px';
      if (isTopHalf) {
        menuEl.style.bottom = 'auto';
        menuEl.style.top = (h + 10) + 'px';
      } else {
        menuEl.style.top = 'auto';
        menuEl.style.bottom = (h + 10) + 'px';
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
      if (!state.alertOn || !state.bubbleOn) return;
      if (typeof q.remainingRaw === 'number' && state.alertWeeklyLow > 0 && q.remainingRaw <= state.alertWeeklyLow && !alertedWeekly) {
        alertedWeekly = true;
        setBubbleMode('quote', \`⚠️ 周额度预警：当前仅剩 \${q.remainingPct}\`);
        flashBubble(6000);
      } else if (typeof q.usedTodayRaw === 'number' && state.alertTodayHigh > 0 && q.usedTodayRaw >= state.alertTodayHigh && !alertedToday) {
        alertedToday = true;
        setBubbleMode('quote', \`💸 今日预算提醒：今日已用 \${q.usedTodayPct}\`);
        flashBubble(6000);
      }
    }

    function readTelemetry() {
      try {
        const q = window.__hajimi_quota__ || { remainingPct: '--%', usedTodayPct: '0.0%', fiveHourPct: '--%', fiveHourResetMs: 0 };
        const cur5 = typeof q.fiveHourRaw === 'number' ? q.fiveHourRaw : parseFloat(q.fiveHourPct);

        if (Number.isFinite(cur5)) {
          if (lastKnown5h !== null && (lastKnown5h - cur5) >= 0.01) {
            const diff = '-' + (lastKnown5h - cur5).toFixed(2) + '%';
            if (Date.now() < showTurnSummaryUntil) {
              lastTurnSpent = diff;
              lastTurnLabel = '本次 5h 额度花费';
            }
          }
          lastKnown5h = cur5;
        }
        checkAlerts(q);

        const inTurnSummary = !pinnedOpen && Date.now() < showTurnSummaryUntil;
        if (inTurnSummary) {
          titleEl.textContent = lastTurnLabel;
          bigEl.textContent = lastTurnSpent || (q.fiveHourPct || '--%');
          subEl.textContent = \`周剩余 \${q.remainingPct || '--%'}\`;
        } else {
          titleEl.textContent = 'Gemini 周额度';
          bigEl.textContent = q.remainingPct || '--%';
          subEl.textContent = \`今日已用 \${q.usedTodayPct || '0.0%'}\`;
        }
        tagEl.textContent = '5h';
        if (q.fiveHourResetMs) {
          const left = q.fiveHourResetMs - Date.now();
          const cd = left > 0 ? fmtDur(left) : '已恢复';
          timerEl.textContent = \`\${q.fiveHourPct || '--%'} · \${cd}\`;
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
      showTurnSummaryUntil = 0;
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
      showTurnSummaryUntil = 0;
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
      const maxBottom = Math.max(0, window.innerHeight - curW);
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
        const maxBottom = Math.max(0, window.innerHeight - curW);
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

    function pickImageFile(cb) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'image/png,image/gif,image/webp,image/jpeg';
      inp.onchange = () => {
        const f = inp.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => cb(f.name.replace(/\\.[^.]+$/, ''), String(reader.result || ''));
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
        bd.querySelector('#m-ttl').onchange = (e) => { state.turnAutoCloseSec = Math.max(0, Number(e.target.value) || 0); save(); };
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
        bd.querySelector('#ms-l').onchange = (e) => { state.snapLeft = Math.max(0, Number(e.target.value) || 0); save(); };
        bd.querySelector('#ms-r').onchange = (e) => { state.snapRight = Math.max(0, Number(e.target.value) || 0); save(); };
        bd.querySelector('#ms-b').onchange = (e) => { state.snapBottom = Math.max(0, Number(e.target.value) || 0); save(); };
        bd.querySelector('#ms-t').onchange = (e) => { state.snapTop = Math.max(0, Number(e.target.value) || 0); save(); };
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
            <textarea class="hj-textarea" id="mb-lines" style="min-height:130px;">\${(state.quotes || defQuotes).join('\\n')}</textarea>
            <div class="hj-mrow" style="justify-content:flex-end;">
              <button class="hj-mbtn ghost" id="mb-def">恢复默认</button>
              <button class="hj-mbtn" id="mb-save">保存语录</button>
            </div>
          </div>
        \`;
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
              return \`<div class="hj-bar-col"><div class="hj-bar-val">\${d.spent > 0 ? d.spent + '%' : ''}</div><div class="hj-bar" style="height:\${h}px;"></div><div class="hj-bar-d">\${d.label}</div></div>\`;
            }).join('')
          : '<div style="color:#94a3b8;margin:auto;">暂无 7 天采样数据</div>';
        const recs = loadRecords();
        const recsHtml = recs.length
          ? recs.slice(0, 30).map(r => {
              const t = new Date(r.ts);
              const ts = \`\${String(t.getMonth()+1).padStart(2,'0')}-\${String(t.getDate()).padStart(2,'0')} \${String(t.getHours()).padStart(2,'0')}:\${String(t.getMinutes()).padStart(2,'0')}\`;
              return \`<div class="hj-rec-item"><span style="color:#64748b;">\${ts}</span><b>5h \${r.spent5h}</b><span style="color:#223670;">周剩 \${r.remWeekly}</span></div>\`;
            }).join('')
          : '<div style="color:#94a3b8;text-align:center;padding:12px 0;">暂无本轮记录（对话完成后自动记账）</div>';

        bd.innerHTML = \`
          <div class="hj-stat-grid">
            <div class="hj-stat-box"><div class="hj-stat-k">周额度剩余</div><div class="hj-stat-v">\${q.remainingPct || '--%'}</div></div>
            <div class="hj-stat-box"><div class="hj-stat-k">今日已用</div><div class="hj-stat-v">\${q.usedTodayPct || '0.0%'}</div></div>
            <div class="hj-stat-box"><div class="hj-stat-k">5h 剩余</div><div class="hj-stat-v">\${q.fiveHourPct || '--%'}</div></div>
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
        bd.querySelector('#ml-w').onchange = (e) => { state.alertWeeklyLow = Math.max(0, Number(e.target.value) || 0); alertedWeekly = false; save(); };
        bd.querySelector('#ml-d').onchange = (e) => { state.alertTodayHigh = Math.max(0, Number(e.target.value) || 0); alertedToday = false; save(); };
        bd.querySelector('#ml-clr').onclick = () => {
          localStorage.removeItem(REC_KEY);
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
          ].map(r => \`
            <div class="hj-res-item">
              <img class="hj-res-thumb" src="\${r.uri}" />
              <span style="flex:1;font-weight:600;">\${r.name}</span>
              <button class="hj-mbtn \${state.activeRoleId === r.id ? '' : 'ghost'}" data-use-role="\${r.id}">\${state.activeRoleId === r.id ? '使用中' : '切换'}</button>
              \${r.builtin ? '' : \`<button class="hj-mbtn danger" data-del-role="\${r.id}">删</button>\`}
            </div>
          \`).join('');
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
            const id = 'r_' + Date.now();
            cur.roles.push({ id, name, uri });
            saveRes(cur);
            state.activeRoleId = id;
            save(); refreshRoleSelect(); render();
          });
          bd.querySelectorAll('[data-use-role]').forEach(btn => {
            btn.onclick = () => { state.activeRoleId = btn.dataset.useRole; save(); refreshRoleSelect(); render(); };
          });
          bd.querySelectorAll('[data-del-role]').forEach(btn => {
            btn.onclick = () => {
              const cur = loadRes();
              cur.roles = cur.roles.filter(x => x.id !== btn.dataset.delRole);
              saveRes(cur);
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
        const id = 'r_' + Date.now();
        cur.roles.push({ id, name, uri });
        saveRes(cur);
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
    document.addEventListener('pointerdown', (e) => {
      if (!root.contains(e.target) && !modalMask.contains(e.target)) {
        menuEl.classList.remove('open');
        if (pinnedOpen) {
          pinnedOpen = false;
          thought.classList.remove('open');
        }
      }
    });

    refreshRoleSelect();
    applyPos();
    save();
    return 'INJECTED_OK';
  })();`;
}

async function evalOnTarget(wsUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('timeout'));
    }, 5000);
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        id: 1,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true }
      }));
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.id === 1) {
          clearTimeout(timer);
          ws.close();
          resolve(msg.result?.result?.value);
        }
      } catch {}
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

const injectedTargets = new Set();

async function syncOnce() {
  const port = getCdpPort();
  if (!port || !fs.existsSync(pngPath)) return 0;
  const assets = {
    mascot: readAssetUri('hajimi-chan.png', 'image/png'),
    pressPacks: {
      duck: [readAssetUri('Ya1.mp3', 'audio/mpeg'), readAssetUri('Ya2.mp3', 'audio/mpeg')],
      d1: [readAssetUri('D1.mp3', 'audio/mpeg'), readAssetUri('D2.mp3', 'audio/mpeg')]
    },
    doneSounds: {
      cost: readAssetUri('cost-default.wav', 'audio/wav'),
      exp: readAssetUri('minecraft-exp-orb.wav', 'audio/wav'),
      a: readAssetUri('task-end-a.wav', 'audio/wav')
    }
  };
  const localStats = getLocalTodayStats();
  const quota = await getQuotaInfo();
  const turnDone = !onceMode && checkTranscriptTurnDone();
  const script = buildInjectScript(assets, localStats, quota);
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  const targets = await res.json();
  let count = 0;
  for (const t of targets) {
    if (t.type !== 'page' || !t.webSocketDebuggerUrl) continue;
    if (String(t.url || '').startsWith('devtools://')) continue;
    if (!onceMode && injectedTargets.has(t.id)) {
      try {
        const alive = await evalOnTarget(t.webSocketDebuggerUrl, `Boolean(document.getElementById('__hajimi_floating_widget__'))`);
        if (alive) {
          await evalOnTarget(t.webSocketDebuggerUrl, `window.__hajimi_quota__ = ${JSON.stringify(quota)};${turnDone ? ' window.__hajimi_turn_done__?.();' : ''}`);
          continue;
        }
        injectedTargets.delete(t.id);
      } catch {}
    }
    try {
      const out = await evalOnTarget(t.webSocketDebuggerUrl, script);
      if (out === 'INJECTED_OK') {
        injectedTargets.add(t.id);
        count++;
      }
    } catch {}
  }
  return count;
}

if (onceMode) {
  syncOnce().then((n) => {
    console.log(`HAJIMI_INJECTED_PAGES=${n}`);
    process.exit(0);
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else {
  syncOnce().catch(() => {});
  setInterval(() => { syncOnce().catch(() => {}); }, 800);
}
