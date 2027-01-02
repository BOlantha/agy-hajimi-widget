import { createTurnMeter } from './turn-meter.mjs';
import { WIDGET_PROTOCOL } from './protocol.mjs';
import { DEFAULT_SETTINGS, sanitizeSvgCode } from './settings.mjs';

function safeInlineJson(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildInjectScript({
  quota,
  bootstrap = null,
  version = '',
  force = false,
}) {
  const payload = {
    quota,
    bootstrap,
    version,
    force: Boolean(force),
    protocol: WIDGET_PROTOCOL,
    defaults: DEFAULT_SETTINGS,
  };
  return `(() => {
    const APP = ${safeInlineJson(payload)};
    const cleanSvgCode = ${sanitizeSvgCode.toString()};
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
    try {
      const prevWco = navigator.windowControlsOverlay;
      if (window.__hajimi_geometry__ && prevWco && typeof prevWco.removeEventListener === 'function') prevWco.removeEventListener('geometrychange', window.__hajimi_geometry__);
    } catch {}

    const createTurnMeter = ${createTurnMeter.toString()};
    const BOOTSTRAP = APP.bootstrap;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = \`
      #\${ROOT_ID} {
        --hj-img-w: 196px;
        --hj-img-h: 219px;
        --hj-base: calc(var(--hj-img-w) / 0.5945);
        --hj-u: calc(var(--hj-base) / 1026);
        position: fixed;
        right: 0px;
        bottom: 0;
        width: var(--hj-base);
        height: var(--hj-base);
        z-index: 2147483000;
        pointer-events: none;
        user-select: none;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      #\${ROOT_ID}.snapping {
        transition: right 0.16s ease, bottom 0.16s ease;
      }
      #\${ROOT_ID} .hj-body {
        position: absolute;
        left: 0;
        top: 0;
        width: 100%;
        height: 100%;
        transform-origin: 50% 100%;
        transition: transform 0.22s cubic-bezier(.34,1.56,.64,1);
      }
      #\${ROOT_ID} .hj-thought-wrap {
        position: absolute;
        left: 0;
        top: calc(var(--hj-u) * -78);
        width: 100%;
        aspect-ratio: 1026 / 700;
        z-index: 2;
        pointer-events: none;
        visibility: hidden;
        transition: visibility 0s linear 0.5s;
      }
      #\${ROOT_ID}.flipped .hj-thought-wrap {
        left: auto;
        right: 0;
      }
      #\${ROOT_ID}.flipped .hj-shapewrap > svg {
        transform: scaleX(-1);
      }
      #\${ROOT_ID} .hj-thought-wrap.open {
        visibility: visible;
        transition: visibility 0s linear 0s;
      }
      #\${ROOT_ID} .hj-oval {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        cursor: pointer;
      }
      #\${ROOT_ID} .hj-shapewrap {
        position: absolute;
        left: 0;
        top: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        opacity: 0;
        transform: scale(0.7);
        transform-origin: 50% 50%;
        will-change: transform, opacity;
        backface-visibility: hidden;
        transition: opacity 0.2s ease, transform 0.2s ease;
      }
      #\${ROOT_ID} .hj-thought-wrap.open .hj-shapewrap {
        opacity: 1;
        transform: scale(1);
      }
      #\${ROOT_ID} .hj-shapewrap svg {
        display: block;
        width: 100%;
        height: 100%;
        pointer-events: none;
        transform-origin: 50% 50%;
      }
      #\${ROOT_ID} .hj-shapewrap svg * { pointer-events: none; cursor: pointer; }
      #\${ROOT_ID} .hj-thought-wrap.open .hj-shapewrap svg * { pointer-events: visiblePainted; }
      #\${ROOT_ID} .hj-shapewrap svg image { pointer-events: none !important; }
      #\${ROOT_ID} .hj-oval > .hj-bubble-layer {
        position: absolute;
        left: var(--hj-safe-x, 44.25%);
        top: var(--hj-safe-y, 36%);
        width: var(--hj-safe-w, 66%);
        height: var(--hj-safe-h, 64%);
        transform: translate(-50%, -50%);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        font-variant-numeric: tabular-nums;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.14s ease, transform 0.3s ease;
      }
      #\${ROOT_ID}.flipped .hj-oval > .hj-bubble-layer {
        left: calc(100% - var(--hj-safe-x, 44.25%));
      }
      #\${ROOT_ID} .hj-thought-wrap.open .hj-oval > .hj-bubble-layer {
        opacity: 1;
        transition: opacity 0.14s ease 0.26s, transform 0.3s ease;
      }
      #\${ROOT_ID} .hj-thought-wrap.open.swap-in .hj-oval > .hj-bubble-layer {
        transition: opacity 0.14s ease 0s, transform 0.3s ease;
      }
      #\${ROOT_ID} .hj-thought-wrap.swapping .hj-oval > .hj-bubble-layer {
        opacity: 0 !important;
        transition: opacity 0.12s ease !important;
      }

      #\${ROOT_ID} .hj-title-row {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: calc(var(--hj-u) * 10);
        max-width: 100%;
      }
      #\${ROOT_ID} .hj-wreset {
        display: inline-flex;
        align-items: center;
        padding: calc(var(--hj-u) * 3) calc(var(--hj-u) * 12);
        border-radius: 999px;
        background: #eef2ff;
        border: 1px solid rgba(79, 99, 154, 0.22);
        color: #4f639a;
        font-size: calc(var(--hj-u) * 26);
        font-weight: 700;
        line-height: 1.15;
        white-space: nowrap;
      }
      #\${ROOT_ID} .hj-title {
        font-size: calc(var(--hj-u) * 52);
        font-weight: 700;
        color: var(--hj-frame-text, #536ba9);
        letter-spacing: 0.3px;
        line-height: 1.14;
      }
      #\${ROOT_ID} .hj-big {
        font-size: calc(var(--hj-u) * 132);
        font-weight: 800;
        background-image: linear-gradient(90deg, rgb(32, 49, 112), rgb(52, 76, 146), rgb(74, 102, 180), rgb(100, 126, 210), rgb(130, 132, 224), rgb(130, 132, 224), rgb(100, 126, 210), rgb(74, 102, 180), rgb(52, 76, 146), rgb(32, 49, 112));
        background-size: 200% auto;
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        -webkit-text-fill-color: transparent;
        text-shadow: none;
        animation: hj-shimmer 2.8s linear infinite;
        line-height: 1.02;
        margin: calc(var(--hj-u) * 2) 0 calc(var(--hj-u) * 4);
      }
      @keyframes hj-shimmer {
        0% { background-position: 0% 0; }
        100% { background-position: 200% 0; }
      }
      #\${ROOT_ID} .hj-sub {
        font-size: calc(var(--hj-u) * 45);
        font-weight: 400;
        color: #9fb0d9;
        margin-bottom: 0;
        letter-spacing: 0.2px;
        line-height: 1.15;
      }
      #\${ROOT_ID} #hj-third {
        font-size: calc(var(--hj-u) * 35);
        color: #9fb0d9;
        line-height: 1.15;
        margin-bottom: 0;
      }
      #\${ROOT_ID} #hj-third::before {
        content: '·';
        margin-right: calc(var(--hj-u) * 6);
        color: #9fb0d9;
      }
      #\${ROOT_ID} .hj-info-row {
        display: flex;
        align-items: baseline;
        justify-content: center;
        gap: calc(var(--hj-u) * 6);
        white-space: nowrap;
        margin-bottom: calc(var(--hj-u) * 4);
      }
      #\${ROOT_ID} .hj-status-row {
        display: inline-flex;
        align-items: center;
        gap: calc(var(--hj-u) * 7);
        max-width: 100%;
        font-size: calc(var(--hj-u) * 37);
        font-weight: 800;
        white-space: nowrap;
      }
      #\${ROOT_ID} .hj-tag {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: calc(var(--hj-u) * 2) calc(var(--hj-u) * 7);
        border-radius: 6px;
        background: linear-gradient(145deg, #5ee077 0%, #2ec458 55%, #1fa847 100%);
        color: #ffffff;
        font-size: calc(var(--hj-u) * 29);
        font-weight: 800;
        line-height: 1.25;
        flex: 0 0 auto;
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 1px 4px rgba(34, 197, 94, 0.25);
      }
      #\${ROOT_ID} .hj-timer {
        color: #34c759;
        border-bottom: 1.5px solid #34c759;
        padding-bottom: 0px;
        line-height: 1.15;
        white-space: nowrap;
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
      #\${ROOT_ID} .hj-thinking {
        position: absolute;
        top: calc(var(--hj-base) - var(--hj-img-h) + 6px);
        right: calc(var(--hj-img-w) - 46px);
        left: auto;
        z-index: 3;
        pointer-events: none;
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 4px 8px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.92);
        border: 1.5px solid #243573;
        box-shadow: 0 3px 10px rgba(36, 53, 115, 0.22);
        opacity: 0;
        transform: translate3d(0, 4px, 0) scale(0.85);
        transition: opacity 0.22s ease, transform 0.22s ease;
      }
      #\${ROOT_ID}.flipped .hj-thinking { right: auto; left: calc(var(--hj-img-w) - 46px); }
      #\${ROOT_ID}.thinking .hj-thinking {
        opacity: 1;
        transform: translate3d(0, 0, 0) scale(1);
      }
      #\${ROOT_ID} .hj-mood {
        position: absolute;
        top: calc(var(--hj-base) - var(--hj-img-h) + 6px);
        right: calc(var(--hj-img-w) - 34px);
        left: auto;
        z-index: 3;
        pointer-events: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        height: 24px;
        padding: 0 5px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.94);
        border: 1.5px solid #243573;
        box-shadow: 0 3px 10px rgba(36, 53, 115, 0.22);
        font-size: 13px;
        line-height: 1;
        opacity: 0;
        transform: translate3d(0, 4px, 0) scale(0.82);
        transition: opacity 0.22s ease, transform 0.22s ease;
      }
      #\${ROOT_ID}.flipped .hj-mood { right: auto; left: calc(var(--hj-img-w) - 34px); }
      #\${ROOT_ID}[data-mood="low"] .hj-mood {
        opacity: 1;
        border-color: #ef4444;
        background: #fef2f2;
        transform: translate3d(0, 0, 0) scale(1);
        animation: hj-mood-shake 2.4s ease-in-out infinite;
      }
      #\${ROOT_ID}[data-mood="full"] .hj-mood {
        opacity: 1;
        border-color: #6366f1;
        background: #eef2ff;
        transform: translate3d(0, 0, 0) scale(1);
        animation: hj-mood-float 2.6s ease-in-out infinite;
      }
      #\${ROOT_ID}.thinking .hj-mood { opacity: 0 !important; }
      @keyframes hj-mood-shake {
        0%, 84%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
        88% { transform: translate3d(-1.5px, 0, 0) rotate(-6deg); }
        92% { transform: translate3d(1.5px, 0, 0) rotate(6deg); }
        96% { transform: translate3d(-1px, 0, 0) rotate(-3deg); }
      }
      @keyframes hj-mood-float {
        0%, 100% { transform: translate3d(0, 0, 0) scale(1); }
        50% { transform: translate3d(0, -3px, 0) scale(1.06); }
      }
      #\${ROOT_ID} .hj-thinking i {
        width: 5px;
        height: 5px;
        border-radius: 50%;
        background: #5a70c4;
        display: block;
        animation: hj-think-dot 1.2s ease-in-out infinite;
      }
      #\${ROOT_ID} .hj-thinking i:nth-child(2) { animation-delay: 0.18s; }
      #\${ROOT_ID} .hj-thinking i:nth-child(3) { animation-delay: 0.36s; }
      @keyframes hj-think-dot {
        0%, 80%, 100% { transform: scale(0.65); opacity: 0.4; }
        40% { transform: scale(1.15); opacity: 1; }
      }
      #\${ROOT_ID} .hj-burger {
        position: absolute;
        top: calc(var(--hj-base) - var(--hj-img-h) + 6px);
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

      #\${ROOT_ID} .hj-status-row.warn .hj-tag {
        background: linear-gradient(145deg, #fbbf24 0%, #f59e0b 55%, #d97706 100%);
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 1px 4px rgba(245, 158, 11, 0.28);
      }
      #\${ROOT_ID} .hj-status-row.warn .hj-timer {
        color: #d97706;
        border-bottom-color: #d97706;
      }
      #\${ROOT_ID} .hj-status-row.low .hj-tag {
        background: linear-gradient(145deg, #f87171 0%, #ef4444 55%, #dc2626 100%);
        box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 1px 4px rgba(239, 68, 68, 0.28);
      }
      #\${ROOT_ID} .hj-status-row.low .hj-timer {
        color: #dc2626;
        border-bottom-color: #dc2626;
      }
      #\${ROOT_ID} .hj-menu {
        color-scheme: light;
        position: absolute;
        bottom: calc(var(--hj-img-h) + 10px);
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
        transform: scale(0.96) translateY(10px);
        transform-origin: bottom right;
        will-change: transform, opacity;
        backface-visibility: hidden;
        transition: transform 0.22s cubic-bezier(.34,1.3,.6,1), opacity 0.22s ease, visibility 0s linear 0.22s;
      }
      #\${ROOT_ID}.flipped .hj-menu { right: auto; left: 0; transform-origin: bottom left; }
      #\${ROOT_ID}.top-half .hj-menu { transform-origin: top right; }
      #\${ROOT_ID}.top-half .hj-menu { bottom: auto; top: calc(100% + 10px); }
      #\${ROOT_ID}.top-half.flipped .hj-menu { transform-origin: top left; }
      #\${ROOT_ID} .hj-menu.open {
        pointer-events: auto;
        opacity: 1;
        visibility: visible;
        transform: scale(1) translateY(0);
        transition: transform 0.22s cubic-bezier(.34,1.3,.6,1), opacity 0.22s ease, visibility 0s linear 0s;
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
      #\${ROOT_ID} .hj-chk, .hj-chk {
        color-scheme: light;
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
        border-radius: 7px;
        padding: 4px 9px;
        font-size: 11.5px;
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
        width: 100%;
        border: none;
        background: transparent;
        font-family: inherit;
        cursor: pointer;
      }
      #\${ROOT_ID} .hj-ver:hover { color: #4f6ef7; text-decoration: underline; }
      #\${ROOT_ID} .hj-stage {
        position: absolute;
        opacity: var(--hj-idle-opacity, 1);
        right: 0;
        left: auto;
        bottom: 0;
        width: var(--hj-img-w);
        pointer-events: auto;
        cursor: grab;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        transition: opacity 0.22s ease, transform 0.3s ease;
      }
      #\${ROOT_ID} .hj-stage:active { cursor: grabbing; }
      #\${ROOT_ID} .hj-img {
        width: 100%;
        height: auto;
        max-height: 216px;
        object-fit: contain;
        transform-origin: bottom center;
        backface-visibility: hidden;
        transition: width 0.2s ease, opacity 0.2s ease;
        display: block;
        touch-action: none;
      }
      #\${ROOT_ID}:hover .hj-stage,
      #\${ROOT_ID}.thinking .hj-stage,
      #\${ROOT_ID} .hj-thought-wrap.open ~ .hj-stage,
      #\${ROOT_ID} .hj-menu.open ~ .hj-stage {
        opacity: 1;
      }
      #\${ROOT_ID}.flipped .hj-stage {
        right: auto;
        left: 0;
        transform: scaleX(-1);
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
        font-size: calc(var(--hj-u) * 50);
        font-weight: 800;
        color: var(--hj-frame-text, #223670);
        line-height: 1.5;
        max-width: 192px;
        word-break: break-word;
      }
      #\${ROOT_ID} .hj-tpl-row {
        display: flex; align-items: center; justify-content: center;
        gap: 4px; flex-wrap: nowrap; max-width: 192px;
      }
      #\${ROOT_ID} #hj-bubble-template {
        display: none; width: 100%; flex-direction: column;
        align-items: center; justify-content: center; gap: 3px;
      }
      #\${ROOT_ID} .hj-tpl-item {
        position: relative; display: inline-flex; align-items: center; justify-content: center;
        padding: 1px 5px; border-radius: 7px; line-height: 1.2;
        max-width: 188px; box-sizing: border-box;
      }
      #\${ROOT_ID} .hj-tpl-link {
        color: #3b5bdb !important; text-decoration: underline; cursor: pointer;
        -webkit-text-fill-color: currentColor;
        pointer-events: auto;
      }
      #\${ROOT_ID} .hj-quick-edit {
        position: absolute; top: -9px; right: -7px; width: 16px; height: 16px;
        padding: 0; border: 1px solid #cbd5e1; border-radius: 50%;
        background: #fff; color: #4f6ef7; font-size: 10px; line-height: 14px;
        cursor: pointer; opacity: 0; transition: opacity .15s ease; z-index: 2;
        pointer-events: auto;
      }
      #\${ROOT_ID} .hj-tpl-item:hover .hj-quick-edit,
      #\${ROOT_ID} .hj-quick-edit:focus { opacity: 1; }
      @media (hover: none) { #\${ROOT_ID} .hj-quick-edit { opacity: .7; } }
      #\${ROOT_ID} .hj-tpl-text { display: inline-block; white-space: normal; word-break: normal; overflow-wrap: break-word; color: var(--hj-frame-text, #536ba9); }
      #\${ROOT_ID} .hj-tpl-img { display: block; max-width: 150px; max-height: 80px; border-radius: 8px; object-fit: contain; }
      /* 安全区文字层：只在非经典框或改过经典框安全区时启用；
         宽度由 --hj-safe-w 决定，高度 auto（以安全区中心上下对称生长），可换行、不拆数字。 */
      #\${ROOT_ID} .hj-oval.hj-textsafe > .hj-bubble-layer {
        height: auto !important;
        max-height: none;
        white-space: normal;
        overflow: visible;
      }
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-title,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-big,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-sub,
      #\${ROOT_ID} .hj-oval.hj-textsafe #hj-third,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-info-row,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-status-row,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-timer,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-bubble-quote,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-tpl-row,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-tpl-item,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-tpl-text,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-wait-title,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-wait-text {
        white-space: normal;
        word-break: normal;
        overflow-wrap: normal;
        max-width: 100%;
      }
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-info-row,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-status-row,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-tpl-row {
        flex-wrap: wrap;
      }
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-sub,
      #\${ROOT_ID} .hj-oval.hj-textsafe #hj-third,
      #\${ROOT_ID} .hj-oval.hj-textsafe .hj-tpl-item {
        flex: 0 1 auto;
      }
      #\${ROOT_ID} .hj-rgb {
        background-size: 200% auto; -webkit-background-clip: text; background-clip: text;
        color: transparent; -webkit-text-fill-color: transparent; text-shadow: none;
        animation: hj-shimmer 2.8s linear infinite;
      }
      #\${ROOT_ID} .hj-bgrgb { background-size: 200% auto; animation: hj-shimmer 2.8s linear infinite; }
      #\${ROOT_ID} .hj-rgb-indigo { background-image: linear-gradient(90deg, rgb(32,49,112), rgb(52,76,146), rgb(74,102,180), rgb(100,126,210), rgb(130,132,224), rgb(130,132,224), rgb(100,126,210), rgb(74,102,180), rgb(52,76,146), rgb(32,49,112)); }
      #\${ROOT_ID} .hj-rgb-macaron { background-image: linear-gradient(90deg, rgb(255,180,200), rgb(255,205,170), rgb(255,225,165), rgb(245,240,180), rgb(190,240,210), rgb(180,230,245), rgb(190,215,250), rgb(220,200,245), rgb(240,200,230), rgb(255,180,200)); }
      #\${ROOT_ID} .hj-rgb-candy { background-image: linear-gradient(90deg, rgb(255,145,170), rgb(255,170,130), rgb(255,195,110), rgb(240,220,115), rgb(140,220,175), rgb(115,210,205), rgb(130,195,240), rgb(160,170,235), rgb(210,155,230), rgb(235,135,190), rgb(255,145,170)); }
      #\${ROOT_ID} .hj-rgb-rouge { background-image: linear-gradient(90deg, rgb(140,25,45), rgb(175,35,60), rgb(120,20,55), rgb(160,40,75), rgb(190,55,80), rgb(130,30,65), rgb(140,25,45)); }
      #\${ROOT_ID} .hj-rgb-bamboo { background-image: linear-gradient(90deg, rgb(70,180,85), rgb(95,200,105), rgb(55,165,70), rgb(110,215,120), rgb(80,190,95), rgb(60,172,78), rgb(70,180,85)); }
      #\${ROOT_ID} .hj-rgb-aurora { background-image: linear-gradient(90deg, rgb(70,240,200), rgb(90,200,255), rgb(120,140,255), rgb(180,120,255), rgb(240,140,255), rgb(70,240,200)); }
      #\${ROOT_ID} .hj-rgb-deepsea { background-image: linear-gradient(90deg, rgb(20,90,180), rgb(30,140,210), rgb(40,180,220), rgb(20,120,190), rgb(50,160,230), rgb(25,100,200), rgb(20,90,180)); }
      #\${ROOT_ID} .hj-rgb-sunset { background-image: linear-gradient(90deg, rgb(255,180,80), rgb(255,130,90), rgb(255,90,110), rgb(220,90,150), rgb(160,90,190), rgb(255,180,80)); }
      #\${ROOT_ID} .hj-rgb-forest { background-image: linear-gradient(90deg, rgb(30,100,60), rgb(60,140,80), rgb(90,180,90), rgb(140,200,80), rgb(180,210,90), rgb(30,100,60)); }
      #\${ROOT_ID} .hj-rgb-champagne { background-image: linear-gradient(90deg, rgb(220,180,100), rgb(240,205,130), rgb(255,225,160), rgb(230,190,110), rgb(245,210,140), rgb(220,180,100)); }
      #\${ROOT_ID} .hj-rgb-lavender { background-image: linear-gradient(90deg, rgb(180,150,255), rgb(200,170,255), rgb(230,180,240), rgb(255,190,220), rgb(240,160,200), rgb(180,150,255)); }
      #\${ROOT_ID} .hj-rgb-mint { background-image: linear-gradient(90deg, rgb(120,230,180), rgb(150,240,200), rgb(170,240,230), rgb(140,220,240), rgb(120,200,220), rgb(120,230,180)); }
      #\${ROOT_ID} .hj-rgb-lava { background-image: linear-gradient(90deg, rgb(255,60,40), rgb(255,110,30), rgb(255,170,40), rgb(255,210,70), rgb(255,140,50), rgb(255,60,40)); }
      #\${ROOT_ID} .hj-rgb-galaxy { background-image: linear-gradient(90deg, rgb(40,30,90), rgb(70,50,130), rgb(110,70,170), rgb(160,90,190), rgb(220,120,180), rgb(40,30,90)); }
      #\${ROOT_ID} .hj-bgrgb-indigo { background-image: linear-gradient(90deg, rgb(32,49,112), rgb(52,76,146), rgb(74,102,180), rgb(100,126,210), rgb(130,132,224), rgb(130,132,224), rgb(100,126,210), rgb(74,102,180), rgb(52,76,146), rgb(32,49,112)); }
      #\${ROOT_ID} .hj-bgrgb-macaron { background-image: linear-gradient(90deg, rgb(255,180,200), rgb(255,205,170), rgb(255,225,165), rgb(245,240,180), rgb(190,240,210), rgb(180,230,245), rgb(190,215,250), rgb(220,200,245), rgb(240,200,230), rgb(255,180,200)); }
      #\${ROOT_ID} .hj-bgrgb-candy { background-image: linear-gradient(90deg, rgb(255,145,170), rgb(255,170,130), rgb(255,195,110), rgb(240,220,115), rgb(140,220,175), rgb(115,210,205), rgb(130,195,240), rgb(160,170,235), rgb(210,155,230), rgb(235,135,190), rgb(255,145,170)); }
      #\${ROOT_ID} .hj-bgrgb-rouge { background-image: linear-gradient(90deg, rgb(140,25,45), rgb(175,35,60), rgb(120,20,55), rgb(160,40,75), rgb(190,55,80), rgb(130,30,65), rgb(140,25,45)); }
      #\${ROOT_ID} .hj-bgrgb-bamboo { background-image: linear-gradient(90deg, rgb(70,180,85), rgb(95,200,105), rgb(55,165,70), rgb(110,215,120), rgb(80,190,95), rgb(60,172,78), rgb(70,180,85)); }
      #\${ROOT_ID} .hj-bgrgb-aurora { background-image: linear-gradient(90deg, rgb(70,240,200), rgb(90,200,255), rgb(120,140,255), rgb(180,120,255), rgb(240,140,255), rgb(70,240,200)); }
      #\${ROOT_ID} .hj-bgrgb-deepsea { background-image: linear-gradient(90deg, rgb(20,90,180), rgb(30,140,210), rgb(40,180,220), rgb(20,120,190), rgb(50,160,230), rgb(25,100,200), rgb(20,90,180)); }
      #\${ROOT_ID} .hj-bgrgb-sunset { background-image: linear-gradient(90deg, rgb(255,180,80), rgb(255,130,90), rgb(255,90,110), rgb(220,90,150), rgb(160,90,190), rgb(255,180,80)); }
      #\${ROOT_ID} .hj-bgrgb-forest { background-image: linear-gradient(90deg, rgb(30,100,60), rgb(60,140,80), rgb(90,180,90), rgb(140,200,80), rgb(180,210,90), rgb(30,100,60)); }
      #\${ROOT_ID} .hj-bgrgb-champagne { background-image: linear-gradient(90deg, rgb(220,180,100), rgb(240,205,130), rgb(255,225,160), rgb(230,190,110), rgb(245,210,140), rgb(220,180,100)); }
      #\${ROOT_ID} .hj-bgrgb-lavender { background-image: linear-gradient(90deg, rgb(180,150,255), rgb(200,170,255), rgb(230,180,240), rgb(255,190,220), rgb(240,160,200), rgb(180,150,255)); }
      #\${ROOT_ID} .hj-bgrgb-mint { background-image: linear-gradient(90deg, rgb(120,230,180), rgb(150,240,200), rgb(170,240,230), rgb(140,220,240), rgb(120,200,220), rgb(120,230,180)); }
      #\${ROOT_ID} .hj-bgrgb-lava { background-image: linear-gradient(90deg, rgb(255,60,40), rgb(255,110,30), rgb(255,170,40), rgb(255,210,70), rgb(255,140,50), rgb(255,60,40)); }
      #\${ROOT_ID} .hj-bgrgb-galaxy { background-image: linear-gradient(90deg, rgb(40,30,90), rgb(70,50,130), rgb(110,70,170), rgb(160,90,190), rgb(220,120,180), rgb(40,30,90)); }
      .hj-snap-preview { position: relative; height: 86px; border: 1px dashed #9aa7c7; border-radius: 10px; background: #f8fafc; overflow: hidden; margin: 4px 0 2px; }
      .hj-snap-zone { position: absolute; background: rgba(79,110,247,.14); border: 1px solid rgba(79,110,247,.35); }
      .hj-edit-row { border: 1px dashed #b8c2db; border-radius: 9px; padding: 8px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
      .hj-edit-item { border: 1px solid #e2e8f0; border-radius: 8px; padding: 7px; background: #f8fafc; display: flex; flex-direction: column; gap: 5px; }
      .hj-edit-item.dragging, .hj-edit-row.dragging { opacity: .45; }
      .hj-edit-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .hj-edit-bar .hj-textarea { min-height: 0; padding: 4px 6px; }
      .hj-drag-handle { cursor: grab; user-select: none; color: #64748b; font-size: 15px; }
      .hj-seq-item, .hj-row-item { display: flex; align-items: center; gap: 6px; padding: 7px 8px; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; }
      .hj-gallery { display: flex; flex-wrap: wrap; gap: 7px; }
      .hj-gallery-item { width: 72px; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 5px; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; font-size: 10px; }
      .hj-gallery-item img { width: 52px; height: 38px; object-fit: contain; background: #f1f5f9; border-radius: 5px; }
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
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
      }
      .hj-modal .hj-sel, .hj-modal .hj-num {
        color-scheme: light;
        background: #ffffff;
        color: #1e293b;
        border: 1px solid #cbd5e1;
        border-radius: 7px;
        padding: 3px 7px;
        font-size: 12px;
        outline: none;
      }
      .hj-modal .hj-sel:focus, .hj-modal .hj-num:focus { border-color: #4f6ef7; }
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
        flex-direction: column;
        align-items: stretch;
        gap: 3px;
        padding: 6px 8px;
        border-radius: 7px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        font-size: 11.5px;
      }
      .hj-rec-main {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .hj-rec-sub { font-size: 10.5px; color: #64748b; line-height: 1.45; }
      .hj-warn {
        margin-top: 6px;
        padding: 6px 8px;
        border-radius: 7px;
        background: #fff7ed;
        color: #9a3412;
        font-size: 11px;
        line-height: 1.55;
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
      .hj-bubble-wait {
        display: none;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        text-align: center;
      }
      .hj-wait-tag { font-size: 22px; line-height: 1; }
      .hj-wait-title { font-size: 17px; font-weight: 800; color: #b45309; }
      .hj-wait-text {
        font-size: 13px; line-height: 1.45; color: var(--hj-frame-text, #223670);
        font-weight: 700; max-width: 196px; word-break: break-word;
      }
      .hj-modal-ft {
        display: none;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        background: #ffffff;
        border-top: 1px solid #e2e8f0;
      }
      .hj-modal-ft .hj-spacer { flex: 1; }
      #\${ROOT_ID} [role="button"]:focus-visible,
      #\${ROOT_ID} button:focus-visible,
      #\${ROOT_ID} input:focus-visible,
      #\${ROOT_ID} select:focus-visible,
      #\${ROOT_ID} textarea:focus-visible,
      .hj-modal-mask button:focus-visible,
      .hj-modal-mask input:focus-visible,
      .hj-modal-mask select:focus-visible,
      .hj-modal-mask textarea:focus-visible {
        outline: 2px solid #4f6ef7;
        outline-offset: 2px;
      }
      .hj-bar.missing { opacity: 0.25; }
      /* 气泡模式不可用时的居中兜底卡片（对齐原版提醒兜底） */
      #\${ROOT_ID} .hj-notice-mask {
        position: fixed; inset: 0; display: none; align-items: center; justify-content: center;
        z-index: 2147483600; pointer-events: none;
      }
      #\${ROOT_ID} .hj-notice-mask.open { display: flex; }
      #\${ROOT_ID} .hj-notice-card {
        position: relative; width: min(340px, calc(100vw - 32px)); max-height: min(70vh, 520px);
        overflow: auto; background: #ffffff; color: #223670;
        border: 1px solid rgba(32, 49, 112, 0.16); border-radius: 16px;
        box-shadow: 0 18px 48px rgba(15, 23, 42, 0.28); padding: 18px 18px 14px;
        pointer-events: auto; user-select: text; animation: hj-notice-in 0.18s ease;
      }
      @keyframes hj-notice-in { from { opacity: 0; transform: translateY(6px) scale(0.97); } to { opacity: 1; transform: none; } }
      #\${ROOT_ID} .hj-notice-close {
        position: absolute; top: 6px; right: 8px; width: 24px; height: 24px; padding: 0;
        border: none; border-radius: 50%; background: #eef2f7; color: #475569;
        font-size: 16px; line-height: 22px; cursor: pointer; pointer-events: auto;
      }
      #\${ROOT_ID} .hj-notice-close:hover { background: #dbe3ef; }
      #\${ROOT_ID} .hj-notice-body { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center; }
      #\${ROOT_ID} .hj-notice-body .hj-tpl-row { max-width: 100%; flex-wrap: wrap; }
      #\${ROOT_ID} .hj-notice-body .hj-tpl-item { max-width: 100%; }
      #\${ROOT_ID} .hj-notice-body .hj-tpl-text { white-space: normal; word-break: normal; overflow-wrap: normal; }
      #\${ROOT_ID} .hj-notice-text { font-size: 14px; line-height: 1.55; color: #223670; white-space: pre-wrap; word-break: normal; overflow-wrap: break-word; }
      @media (prefers-reduced-motion: reduce) {
        #\${ROOT_ID}, #\${ROOT_ID} *, .hj-modal-mask, .hj-modal-mask * {
          animation-duration: 0.01ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 0.01ms !important;
        }
      }
    \`;
    document.head.appendChild(style);

    const prevMask = document.getElementById('__hajimi_modal_mask__');
    if (prevMask) prevMask.remove();
    const modalMask = document.createElement('div');
    modalMask.id = '__hajimi_modal_mask__';
    modalMask.className = 'hj-modal-mask';
    modalMask.innerHTML = \`
      <div class="hj-modal" id="hj-modal" role="dialog" aria-modal="true" aria-labelledby="hj-modal-title" tabindex="-1">
        <div class="hj-modal-hd">
          <span id="hj-modal-title">设置</span>
          <button class="hj-modal-x" id="hj-modal-close" aria-label="关闭设置">×</button>
        </div>
        <div class="hj-modal-bd" id="hj-modal-bd"></div>
        <div class="hj-modal-ft" id="hj-modal-ft"></div>
      </div>
    \`;
    document.body.appendChild(modalMask);
    modalMask.setAttribute('aria-hidden', 'true');

    const root = document.createElement('div');
    root.id = ROOT_ID;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', '哈基米额度挂件');
    root.innerHTML = \`
      <div class="hj-thought-wrap" id="hj-thought">
        <div class="hj-oval" id="hj-oval">
          <div class="hj-shapewrap">
            <svg viewBox="0 0 1026 700" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
              <path class="hj-bshape" fill="#FFFFFF" stroke="#203170" stroke-width="18" stroke-linejoin="round" stroke-linecap="round" d="M 827 248 A 373 232 0 1 0 81 246 A 373 232 0 0 0 301 465 A 57 32 10 0 0 413 484 A 373 232 0 0 0 827 248 Z"/>
              <ellipse class="hj-b1" cx="352" cy="561" rx="37.5" ry="26" fill="#FFFFFF" stroke="#203170" stroke-width="18"/>
              <ellipse class="hj-b2" cx="442" cy="646" rx="24.5" ry="18" fill="#FFFFFF" stroke="#203170" stroke-width="18"/>
            </svg>
          </div>
          <div class="hj-bubble-layer" id="hj-bubble-quota">
            <div class="hj-title-row">
              <div class="hj-title" id="hj-title">Gemini 周额度</div>
              <span class="hj-wreset" id="hj-wreset" style="display:none;"></span>
            </div>
            <div class="hj-big" id="hj-big">${quota.remainingPct}</div>
            <div class="hj-info-row">
              <div class="hj-sub" id="hj-sub">今日已用 ${quota.usedTodayPct}</div>
              <div id="hj-third" style="display:none;"></div>
            </div>
            <div class="hj-status-row">
              <span class="hj-tag" id="hj-tag">5h</span>
              <span class="hj-timer" id="hj-timer">${quota.fiveHourPct}</span>
            </div>
          </div>
          <div class="hj-bubble-custom hj-bubble-layer" id="hj-bubble-custom" style="display:none;">
            <div class="hj-bubble-quote" id="hj-bubble-quote"></div>
            <div id="hj-bubble-template"></div>
          </div>
          <div class="hj-bubble-wait hj-bubble-layer" id="hj-bubble-wait" style="display:none;">
            <div class="hj-wait-tag">⏳</div>
            <div class="hj-wait-title" id="hj-wait-title">需要你回答</div>
            <div class="hj-wait-text" id="hj-wait-text"></div>
          </div>
        </div>
      </div>
      <div class="hj-notice-mask" id="hj-notice-mask" aria-hidden="true">
        <div class="hj-notice-card" role="alertdialog" aria-label="提醒">
          <button class="hj-notice-close" id="hj-notice-close" type="button" aria-label="关闭提醒">×</button>
          <div class="hj-notice-body" id="hj-notice-body"></div>
        </div>
      </div>
      <div class="hj-menu" id="hj-menu" style="padding:10px 12px 8px;gap:6px;width:274px;">
        <div class="hj-row" id="hj-quick-bar" style="gap:5px;padding-bottom:2px;">
          <button class="hj-nbtn ghost" id="hj-q-refresh" style="flex:1;padding:4px 4px;font-size:11px;" title="立即刷新额度">🔄 刷新</button>
          <button class="hj-nbtn ghost" id="hj-q-pomo" style="flex:1;padding:4px 4px;font-size:11px;" title="一键开启/取消 25 分钟番茄钟">🍅 番茄</button>
          <button class="hj-nbtn ghost" id="hj-q-dnd" style="flex:1;padding:4px 4px;font-size:11px;" title="勿扰模式：一键静音所有音效">🔕 勿扰</button>
          <button class="hj-nbtn ghost" id="hj-q-share" style="flex:1;padding:4px 4px;font-size:11px;" title="一键生成分享战报 PNG">📸 战报</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:34px;">角色</span>
          <select class="hj-sel" id="hj-s-role"></select>
          <button class="hj-nbtn" id="hj-s-import-role">导入</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:34px;">大小</span>
          <input class="hj-range" id="hj-s-size" type="range" min="120" max="260" step="2" />
          <input class="hj-num" id="hj-s-size-n" type="number" min="120" max="260" style="width:48px;" />
        </div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:34px;">音效</span>
          <button class="hj-nbtn" id="hj-s-sound-panel" style="flex:1;">音效/提示设置</button>
          <button class="hj-nbtn ghost" id="hj-s-audio-panel" style="flex:1;">音频管理</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:34px;">气泡</span>
          <input class="hj-chk" id="hj-s-bubble" type="checkbox" title="气泡全局开关" />
          <button class="hj-nbtn" id="hj-s-bubble-panel" style="flex:1;">语录</button>
          <button class="hj-nbtn ghost" id="hj-s-bubble-editor" style="flex:1;">气泡编辑</button>
        </div>
        <div class="hj-div"></div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:44px;">避滚动</span>
          <input class="hj-chk" id="hj-s-sb" type="checkbox" title="避让滚动条" />
          <input class="hj-num" id="hj-s-sbw" type="number" min="0" max="60" style="width:40px;" title="滚动条宽度(px)" />
          <span style="font-size:11px;color:#64748b;">px</span>
          <span class="hj-lbl" style="margin-left:auto;min-width:0;">隐藏☰</span>
          <input class="hj-chk" id="hj-s-hideb" type="checkbox" title="隐藏菜单按钮" />
        </div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:34px;">位置</span>
          <button class="hj-nbtn" id="hj-s-snap-panel">吸附设置</button>
          <button class="hj-nbtn ghost" id="hj-s-reset">重置</button>
          <button class="hj-nbtn ghost" id="hj-s-hide" style="margin-left:auto;">隐藏(Alt+H)</button>
        </div>
        <div class="hj-row">
          <span class="hj-lbl" style="min-width:34px;">更多</span>
          <button class="hj-nbtn ghost" id="hj-s-res-panel" style="flex:1;">资源管理</button>
          <button class="hj-nbtn ghost" id="hj-s-diag" style="flex:1;">额度与诊断</button>
        </div>
        <button class="hj-banner" id="hj-s-ledger" style="padding:6px 0;font-size:12.5px;">- = 哈基米记账 = -</button>
        <button class="hj-ver" id="hj-s-about" type="button" title="关于 / 检查更新 / 自检">v${version || '0.2.1'} · 关于与检查更新</button>
      </div>
      <div class="hj-stage" id="hj-stage" role="button" tabindex="0" aria-label="哈基米角色：左键互动，右键或点菜单打开设置，拖动磁吸" title="左键互动 / 右键或点☰打开设置 / 拖动磁吸 / Alt+H 隐藏">
        <img class="hj-img" id="hj-img" draggable="false" />
      </div>
      <div class="hj-thinking" id="hj-thinking" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="hj-mood" id="hj-mood" aria-hidden="true"></div>
      <button class="hj-burger" id="hj-burger" title="设置" aria-label="打开挂件设置" aria-expanded="false">☰</button>
    \`;
    document.body.appendChild(root);

    const img = root.querySelector('#hj-img');
    const thought = root.querySelector('#hj-thought');
    const stage = root.querySelector('#hj-stage');
    const bubbleQuotaEl = root.querySelector('#hj-bubble-quota');
    const bubbleCustomEl = root.querySelector('#hj-bubble-custom');
    const bubbleQuoteEl = root.querySelector('#hj-bubble-quote');
    const bubbleTemplateEl = root.querySelector('#hj-bubble-template');
    const bubbleWaitEl = root.querySelector('#hj-bubble-wait');
    const bubbleWaitTitleEl = root.querySelector('#hj-wait-title');
    const bubbleWaitTextEl = root.querySelector('#hj-wait-text');
    const noticeMask = root.querySelector('#hj-notice-mask');
    const noticeBody = root.querySelector('#hj-notice-body');
    const noticeCloseBtn = root.querySelector('#hj-notice-close');
    let noticeTimer = null;
    let noticeMode = '';
    const ovalEl = root.querySelector('#hj-oval');
    ovalEl.setAttribute('role', 'button');
    ovalEl.setAttribute('tabindex', '0');
    ovalEl.setAttribute('aria-label', '额度气泡：点击显示随机语录');
    const titleEl = root.querySelector('#hj-title');
    const wresetEl = root.querySelector('#hj-wreset');
    const bigEl = root.querySelector('#hj-big');
    const subEl = root.querySelector('#hj-sub');
    const thirdEl = root.querySelector('#hj-third');
    const tagEl = root.querySelector('#hj-tag');
    const timerEl = root.querySelector('#hj-timer');
    const menuEl = root.querySelector('#hj-menu');
    const burgerBtn = root.querySelector('#hj-burger');
    const thinkingEl = root.querySelector('#hj-thinking');
    const moodEl = root.querySelector('#hj-mood');
    const bodyEl = document.createElement('div');
    bodyEl.className = 'hj-body';
    bodyEl.id = 'hj-body';
    root.insertBefore(bodyEl, thought);
    bodyEl.appendChild(thought);
    bodyEl.appendChild(stage);
    if (thinkingEl) bodyEl.appendChild(thinkingEl);
    if (moodEl) bodyEl.appendChild(moodEl);
    if (burgerBtn) bodyEl.appendChild(burgerBtn);
    root.insertBefore(burgerBtn, menuEl);
    const sRole = root.querySelector('#hj-s-role');
    const sSize = root.querySelector('#hj-s-size');
    const sSizeN = root.querySelector('#hj-s-size-n');
    const sBubble = root.querySelector('#hj-s-bubble');
    const sSb = root.querySelector('#hj-s-sb');
    const sSbw = root.querySelector('#hj-s-sbw');
    const sHideB = root.querySelector('#hj-s-hideb');
    const modalTitle = modalMask.querySelector('#hj-modal-title');
    const modalBd = modalMask.querySelector('#hj-modal-bd');
    const modalFt = modalMask.querySelector('#hj-modal-ft');

    const NOTIFY_KEY = 'hajimi_last_notify_v1';
    const NOTIFY_LEGACY_KEY = 'hajimi_last_notify_legacy_v1';
    const WAIT_SEEN_KEY = 'hajimi_wait_seen_v1';
    const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
    const defState = APP.defaults;
    const defQuotes = defState.quotes.slice();
    const FRAME_CLASSIC_D = 'M 827 248 A 373 232 0 1 0 81 246 A 373 232 0 0 0 301 465 A 57 32 10 0 0 413 484 A 373 232 0 0 0 827 248 Z';
    const FRAME_ROUNDRECT_D = 'M 146 15 H 762 A 65 65 0 0 1 827 80 V 414 A 65 65 0 0 1 762 479 H 146 A 65 65 0 0 1 81 414 V 80 A 65 65 0 0 1 146 15 Z';
    function buildZigzagPath() {
      const b = { x: 81, y: 15, w: 746, h: 464 };
      const r2 = (n) => Math.round(n * 100) / 100;
      const tooth = b.h * 0.04;
      const unit = (2 * (b.w + b.h)) / 24;
      const oddCount = (len) => {
        let n = Math.max(3, Math.round(len / unit));
        if (n % 2 === 0) n++;
        return n;
      };
      const nT = oddCount(b.w);
      const nS = oddCount(b.h);
      let d = '';
      const seg = (x, y) => { d += (d ? ' L ' : 'M ') + r2(x) + ' ' + r2(y); };
      let i;
      for (i = 0; i < nT; i++) {
        const xa = b.x + b.w * i / nT, xb = b.x + b.w * (i + 1) / nT;
        const lv = (i % 2 === 0) ? b.y : b.y + tooth;
        seg(xa, lv); seg(xb, lv);
      }
      for (i = 0; i < nS; i++) {
        const ya = b.y + b.h * i / nS, yb = b.y + b.h * (i + 1) / nS;
        const lv = (i % 2 === 0) ? b.x + b.w : b.x + b.w - tooth;
        seg(lv, ya); seg(lv, yb);
      }
      for (i = 0; i < nT; i++) {
        const xa = b.x + b.w - b.w * i / nT, xb = b.x + b.w - b.w * (i + 1) / nT;
        const lv = (i % 2 === 0) ? b.y + b.h : b.y + b.h - tooth;
        seg(xa, lv); seg(xb, lv);
      }
      for (i = 0; i < nS; i++) {
        const ya = b.y + b.h - b.h * i / nS, yb = b.y + b.h - b.h * (i + 1) / nS;
        const lv = (i % 2 === 0) ? b.x : b.x + tooth;
        seg(lv, ya); seg(lv, yb);
      }
      return d + ' Z';
    }
    const FRAME_D = { classic: FRAME_CLASSIC_D, roundrect: FRAME_ROUNDRECT_D, zigzag: buildZigzagPath() };
    const FRAME_TYPE_LABEL = { classic: '经典', roundrect: '圆角', zigzag: '锯齿', custom: '自定义' };
    // 经典大泡包络（81,15,746,464）与小泡基准盒，平移/缩放/图片铺放都按原版几何计算。
    const FRAME_BOX = { x: 81, y: 15, w: 746, h: 464 };
    const FRAME_SMALL_BOX = {
      small1: { x: 352 - 37.5, y: 561 - 26, w: 75, h: 52 },
      small2: { x: 442 - 24.5, y: 646 - 18, w: 49, h: 36 },
    };
    function bubbleImageUri(id) {
      if (!id) return '';
      const res = resourcesIndex.find((r) => r.kind === 'bubble' && r.id === id);
      return res ? resourceUri(res) : '';
    }
    function bubbleFramesList() {
      const list = Array.isArray(state.bubbleFrames) ? state.bubbleFrames.filter((f) => f && typeof f === 'object' && f.id) : [];
      if (list.length) return list;
      const defaults = Array.isArray(defState.bubbleFrames) && defState.bubbleFrames.length ? defState.bubbleFrames : [{ id: 'frame_classic', name: '经典', type: 'classic', fill: '#FFFFFF', stroke: '#203170', lineW: 18 }];
      return cloneJson(defaults);
    }
    function frameById(id) {
      const frames = bubbleFramesList();
      return frames.find((f) => f.id === id) || frames.find((f) => f.id === state.bubbleFrameId) || frames[0];
    }
    function frameSelectOptions(current, includeDefault) {
      const frames = bubbleFramesList();
      return (includeDefault ? '<option value="">默认框</option>' : '') +
        frames.map((f) => '<option value="' + escHtml(f.id) + '"' + (f.id === current ? ' selected' : '') + '>' + escHtml(f.name || FRAME_TYPE_LABEL[f.type] || f.type) + '</option>').join('');
    }
    let activeFrameId = '';
    function frameSafeOf(f) {
      const s = f && f.safe && typeof f.safe === 'object' ? f.safe : {};
      const w = Math.max(40, Math.min(1026, clampNumber(s.w, 40, 1026, 677)));
      const h = Math.max(40, Math.min(700, clampNumber(s.h, 40, 700, 448)));
      return {
        x: clampNumber(s.x, 0, 1026 - w, 115.5),
        y: clampNumber(s.y, 0, 700 - h, 28),
        w, h,
      };
    }
    function framePathOf(f) {
      if (f && f.type === 'custom' && typeof f.path === 'string' && f.path.trim()) return f.path.trim();
      return FRAME_D[f && f.type] || FRAME_CLASSIC_D;
    }
    function frameSlotOf(f, kind) {
      const raw = f && f.slots && f.slots[kind] && typeof f.slots[kind] === 'object' ? f.slots[kind] : {};
      const svgPreset = ['classic', 'roundrect', 'zigzag', 'star', 'heart', 'diamond'].includes(raw.svgPreset) ? raw.svgPreset : '';
      const svgCode = typeof raw.svgCode === 'string' ? cleanSvgCode(raw.svgCode) : '';
      return {
        dx: clampNumber(raw.dx, -1026, 1026, 0),
        dy: clampNumber(raw.dy, -700, 700, 0),
        scale: clampNumber(raw.scale, 0.2, 4, 1),
        on: kind === 'big' ? true : (raw.on === false ? false : true),
        kind: raw.kind === 'image' ? 'image' : 'svg',
        imgId: typeof raw.imgId === 'string' ? raw.imgId : '',
        imgScale: clampNumber(raw.imgScale, 0.1, 6, 1),
        imgOpacity: clampNumber(raw.imgOpacity, 0, 1, 1),
        svgPreset,
        svgCode,
      };
    }
    function frameSlotTransform(kind, slot) {
      const base = kind === 'big' ? [454, 247] : (kind === 'small1' ? [352, 561] : [442, 646]);
      const dx = slot.dx, dy = slot.dy, sc = slot.scale;
      if (!dx && !dy && sc === 1) return '';
      return 'translate(' + dx + ' ' + dy + ') translate(' + base[0] + ' ' + base[1] + ') scale(' + sc + ') translate(' + (-base[0]) + ' ' + (-base[1]) + ')';
    }
    function frameImageGeom(box, dx, dy, sc, slot) {
      const s = Number(sc) > 0 ? Number(sc) : 1;
      const k = clampNumber(slot && slot.imgScale, 0.1, 6, 1);
      const w = box.w * s * k;
      const h = box.h * s * k;
      const x = box.x * s + (box.x + box.w / 2) * (1 - s) + (Number(dx) || 0) + (box.w * s * (1 - k)) / 2;
      const y = box.y * s + (box.y + box.h / 2) * (1 - s) + (Number(dy) || 0) + (box.h * s * (1 - k)) / 2;
      return { x, y, w, h, opacity: clampNumber(slot && slot.imgOpacity, 0, 1, 1) };
    }
    function frameImageRect(f, kind) {
      const slot = frameSlotOf(f, kind);
      if (slot.kind !== 'image' || !slot.imgId) return null;
      const uri = bubbleImageUri(slot.imgId);
      if (!uri) return null;
      if (kind === 'big') return { uri, slot, rect: frameImageGeom(FRAME_BOX, 0, 0, 1, slot), transform: frameSlotTransform('big', slot) };
      return { uri, slot, rect: frameImageGeom(FRAME_SMALL_BOX[kind], slot.dx, slot.dy, slot.scale, slot), transform: '' };
    }
    function frameImageMarkup(img, hit) {
      if (!img) return '';
      const r = img.rect;
      const x = r.x.toFixed(2), y = r.y.toFixed(2), w = r.w.toFixed(2), h = r.h.toFixed(2);
      const image = '<image href="' + escHtml(img.uri) + '" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" preserveAspectRatio="xMidYMid meet"' + (r.opacity < 1 ? ' opacity="' + r.opacity + '"' : '') + '/>';
      if (!hit) return image;
      // 命中形状：极低不透明度白矩形，透明边框仍穿透，整张图片区域可点（点击推进气泡）。
      return image + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#FFFFFF" fill-opacity="0.004" stroke="none"/>';
    }
    function measureFrameSafe(f) {
      try {
        if (typeof Path2D !== 'function') return null;
        const W = 256, H = Math.round(256 * 700 / 1026);
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.setTransform(W / 1026, 0, 0, H / 700, 0, 0);
        const safeSlot = frameSlotOf(f, 'big');
        const safePreset = safeSlot.kind === 'svg' && !safeSlot.svgCode ? slotPresetPath('big', safeSlot.svgPreset) : null;
        const path = new Path2D((safePreset && safePreset.d) || framePathOf(f));
        ctx.fillStyle = '#000';
        ctx.fill(path);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = (Number(f.lineW) || 0) + 14;
        ctx.lineJoin = 'round';
        ctx.stroke(path);
        const img = ctx.getImageData(0, 0, W, H).data;
        const heights = new Int32Array(W);
        let best = { area: 0, x: 0, y: 0, w: 0, h: 0 };
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const idx = (y * W + x) * 4;
            const inside = img[idx + 3] > 16 && img[idx] < 128;
            heights[x] = inside ? heights[x] + 1 : 0;
          }
          const stack = [];
          for (let x = 0; x <= W; x++) {
            const cur = x < W ? heights[x] : 0;
            while (stack.length && heights[stack[stack.length - 1]] >= cur) {
              const h = heights[stack.pop()];
              const left = stack.length ? stack[stack.length - 1] + 1 : 0;
              const area = h * (x - left);
              if (area > best.area) best = { area, x: left, y: y - h + 1, w: x - left, h };
            }
            stack.push(x);
          }
        }
        if (best.area < 40) return null;
        const sx = 1026 / W, sy = 700 / H;
        const w = Math.max(40, Math.min(1026, (best.w - 2) * sx));
        const h = Math.max(40, Math.min(700, (best.h - 2) * sy));
        const x = Math.max(0, Math.min(1026 - w, (best.x + 1) * sx));
        const y = Math.max(0, Math.min(700 - h, (best.y + 1) * sy));
        return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      } catch { return null; }
    }
    function measureRasterSafe(svgMarkup) {
      return new Promise((resolve) => {
        try {
          const W = 308, H = 210;
          const im = new Image();
          im.onload = () => {
            try {
              const canvas = document.createElement('canvas');
              canvas.width = W; canvas.height = H;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (!ctx) { resolve(null); return; }
              ctx.clearRect(0, 0, W, H);
              ctx.drawImage(im, 0, 0, W, H);
              const img = ctx.getImageData(0, 0, W, H).data;
              const heights = new Int32Array(W);
              let best = { area: 0, x: 0, y: 0, w: 0, h: 0 };
              for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                  const inside = img[(y * W + x) * 4 + 3] > 24;
                  heights[x] = inside ? heights[x] + 1 : 0;
                }
                const stack = [];
                for (let x = 0; x <= W; x++) {
                  const cur = x < W ? heights[x] : 0;
                  while (stack.length && heights[stack[stack.length - 1]] >= cur) {
                    const h = heights[stack.pop()];
                    const left = stack.length ? stack[stack.length - 1] + 1 : 0;
                    const area = h * (x - left);
                    if (area > best.area) best = { area, x: left, y: y - h + 1, w: x - left, h };
                  }
                  stack.push(x);
                }
              }
              if (best.area < 40) { resolve(null); return; }
              const sx = 1026 / W, sy = 700 / H;
              const pad = 0.01;
              const w = Math.max(40, Math.min(1026, best.w * sx * (1 - pad * 2)));
              const h = Math.max(40, Math.min(700, best.h * sy * (1 - pad * 2)));
              const x = clampNumber(best.x * sx + best.w * sx * pad, 0, 1026 - w, 0);
              const y = clampNumber(best.y * sy + best.h * sy * pad, 0, 700 - h, 0);
              resolve({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
            } catch { resolve(null); }
          };
          im.onerror = () => resolve(null);
          im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
        } catch { resolve(null); }
      });
    }
    function bigSlotShapeSvg(f) {
      const slot = frameSlotOf(f, 'big');
      if (slot.kind === 'image') return '';
      const paint = mergeSlotPaint(f, null, 'big');
      const t = frameSlotTransform('big', slot);
      const attrs = slotPaintAttrs(paint) + (t ? ' transform="' + escHtml(t) + '"' : '');
      let inner = '';
      if (slot.svgCode) inner = '<g' + attrs + '>' + slot.svgCode + '</g>';
      else {
        const preset = slotPresetPath('big', slot.svgPreset);
        inner = '<path d="' + escHtml((preset && preset.d) || framePathOf(f)) + '"' + attrs + '/>';
      }
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1026 700" preserveAspectRatio="none">' + inner + '</svg>';
    }
    function measureImageOpaque(uri) {
      return new Promise((resolve) => {
        try {
          const im = new Image();
          im.onload = () => {
            try {
              const w = im.naturalWidth, h = im.naturalHeight;
              if (!w || !h) { resolve(null); return; }
              const scale = Math.min(1, 256 / Math.max(w, h));
              const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
              const canvas = document.createElement('canvas');
              canvas.width = cw; canvas.height = ch;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (!ctx) { resolve(null); return; }
              ctx.drawImage(im, 0, 0, cw, ch);
              const data = ctx.getImageData(0, 0, cw, ch).data;
              let minX = cw, minY = ch, maxX = -1, maxY = -1, count = 0;
              for (let y = 0; y < ch; y++) {
                for (let x = 0; x < cw; x++) {
                  if (data[(y * cw + x) * 4 + 3] >= 24) {
                    count += 1;
                    if (x < minX) minX = x; if (x > maxX) maxX = x;
                    if (y < minY) minY = y; if (y > maxY) maxY = y;
                  }
                }
              }
              if (count < 16) { resolve(null); return; }
              resolve({ fx: minX / cw, fy: minY / ch, fw: (maxX - minX + 1) / cw, fh: (maxY - minY + 1) / ch, ar: w / h });
            } catch { resolve(null); }
          };
          im.onerror = () => resolve(null);
          im.src = uri;
        } catch { resolve(null); }
      });
    }
    async function measureFrameAutoSafe(f) {
      const big = frameSlotOf(f, 'big');
      const img = frameImageRect(f, 'big');
      if (big.kind === 'image' && img) {
        const ob = await measureImageOpaque(img.uri);
        if (ob) {
          const g = img.rect;
          const dw = ob.ar > g.w / g.h ? g.w : g.h * ob.ar;
          const dh = dw / ob.ar;
          const ox = g.x + (g.w - dw) / 2, oy = g.y + (g.h - dh) / 2;
          const pad = 0.01;
          let x = ox + dw * ob.fx + dw * ob.fw * pad;
          let y = oy + dh * ob.fy + dh * ob.fh * pad;
          let w = Math.max(40, dw * ob.fw * (1 - pad * 2));
          let h = Math.max(40, dh * ob.fh * (1 - pad * 2));
          const sc = big.scale, cx = 454, cy = 247;
          x = cx + (x - cx) * sc + big.dx; y = cy + (y - cy) * sc + big.dy;
          w *= sc; h *= sc;
          w = Math.min(1026, w); h = Math.min(700, h);
          x = clampNumber(x, 0, 1026 - w, 0); y = clampNumber(y, 0, 700 - h, 0);
          return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
        }
      }
      if (big.kind === 'svg' && (big.svgCode || big.svgPreset)) {
        const safe = await measureRasterSafe(bigSlotShapeSvg(f));
        if (safe) return safe;
      }
      return measureFrameSafe(f);
    }
    function mergeSlotPaint(f, override, kind) {
      const ov = override && typeof override === 'object' ? override : null;
      const so = ov && ov.slots && ov.slots[kind] && typeof ov.slots[kind] === 'object' ? ov.slots[kind] : null;
      const sp = f && f.slots && f.slots[kind] && f.slots[kind].paint && typeof f.slots[kind].paint === 'object' ? f.slots[kind].paint : null;
      // 对齐原版 mergeSlotPaint：框级默认 ← 槽位默认 paint ← 逐项顶层覆盖 ← 逐项槽位覆盖。
      const pick = (k, def) => {
        for (const src of [so, ov, sp, f]) {
          if (src && src[k] !== undefined && src[k] !== '') return src[k];
        }
        return def;
      };
      const bgOn = pick('bgOn', true) !== false;
      const lineOn = pick('lineOn', true) !== false;
      const dashOn = pick('dashOn', true) !== false;
      const rawDash = pick('dash', '');
      const dash = dashOn && typeof rawDash === 'string' ? rawDash.trim() : '';
      return {
        fill: bgOn ? String(pick('fill', '#FFFFFF') || '#FFFFFF') : 'none',
        stroke: lineOn ? String(pick('stroke', '#203170') || '#203170') : 'none',
        lineW: String(Math.max(0, Math.min(60, Number(pick('lineW', 18)) || 0))),
        fillAlpha: String(clampNumber(pick('fillAlpha', 1), 0, 1, 1)),
        lineAlpha: String(clampNumber(pick('lineAlpha', 1), 0, 1, 1)),
        cap: ['butt', 'square', 'round'].includes(pick('cap', 'round')) ? pick('cap', 'round') : 'round',
        join: ['miter', 'bevel', 'round'].includes(pick('join', 'round')) ? pick('join', 'round') : 'round',
        dash,
      };
    }
    // Geometry is authored once in the 1026x700 frame coordinates (centred on the big
    // bubble's envelope 454/247) and mapped into each small bubble's classic box — the
    // same trick the original widget uses for small roundrect/zigzag presets.
    function slotPresetPath(kind, preset) {
      if (!preset || preset === 'classic') return '';
      const cx = 454, cy = 247;
      let d = '';
      if (preset === 'roundrect') d = FRAME_ROUNDRECT_D;
      else if (preset === 'zigzag') d = FRAME_D.zigzag;
      else if (preset === 'diamond') d = 'M' + cx + ' ' + (cy - 232) + ' L' + (cx + 373) + ' ' + cy + ' L' + cx + ' ' + (cy + 232) + ' L' + (cx - 373) + ' ' + cy + ' Z';
      else if (preset === 'star') {
        const pts = [];
        for (let i = 0; i < 10; i++) {
          const ang = -Math.PI / 2 + i * Math.PI / 5;
          const rad = (i % 2 === 0 ? 1 : 0.48) * 232;
          pts.push((i === 0 ? 'M' : 'L') + (cx + Math.cos(ang) * rad).toFixed(1) + ' ' + (cy + Math.sin(ang) * rad).toFixed(1));
        }
        d = pts.join(' ') + ' Z';
      } else if (preset === 'heart') {
        const r = 232;
        d = 'M' + cx + ' ' + (cy + r * 0.85) + ' C' + (cx - r * 1.25) + ' ' + (cy + r * 0.1) + ' ' + (cx - r * 0.9) + ' ' + (cy - r * 0.95) + ' ' + cx + ' ' + (cy - r * 0.25) + ' C' + (cx + r * 0.9) + ' ' + (cy - r * 0.95) + ' ' + (cx + r * 1.25) + ' ' + (cy + r * 0.1) + ' ' + cx + ' ' + (cy + r * 0.85) + ' Z';
      }
      if (!d) return '';
      if (kind === 'big') return { d, map: '' };
      const rb = kind === 'small1' ? { cx: 352, cy: 561, rx: 37.5, ry: 26 } : { cx: 442, cy: 646, rx: 24.5, ry: 18 };
      return {
        d,
        map: 'translate(' + rb.cx + ' ' + rb.cy + ') scale(' + (rb.rx / 373).toFixed(6) + ' ' + (rb.ry / 232).toFixed(6) + ') translate(-454 -247)',
      };
    }
    function slotPaintAttrs(p) {
      return ' fill="' + escHtml(p.fill) + '" stroke="' + escHtml(p.stroke) + '" stroke-width="' + escHtml(p.lineW) + '" fill-opacity="' + escHtml(p.fillAlpha) + '" stroke-opacity="' + escHtml(p.lineAlpha) + '" stroke-linecap="' + escHtml(p.cap) + '" stroke-linejoin="' + escHtml(p.join) + '"' + (p.dash ? ' stroke-dasharray="' + escHtml(p.dash) + '"' : '');
    }
    let activeFrameOverride = null;
    function applyFrame(frameId, frameOverride) {
      const f = frameById(frameId || state.bubbleFrameId);
      const ov = frameOverride !== undefined ? frameOverride : null;
      activeFrameOverride = ov;
      const svg = ovalEl.querySelector('.hj-shapewrap svg');
      if (!svg) return;
      const d = framePathOf(f);
      const bigPaint = mergeSlotPaint(f, ov, 'big');
      const shape = svg.querySelector('.hj-bshape');
      const bigSlot = frameSlotOf(f, 'big');
      const bigImg = frameImageRect(f, 'big');
      const bigPreset = !bigImg && !bigSlot.svgCode ? slotPresetPath('big', bigSlot.svgPreset) : null;
      let imgMarkup = '';
      let slotSvgMarkup = '';
      if (shape) {
        shape.style.display = (bigImg || bigSlot.svgCode) ? 'none' : '';
        shape.setAttribute('d', (bigPreset && bigPreset.d) || d);
        shape.setAttribute('fill', bigPaint.fill);
        shape.setAttribute('stroke', bigPaint.stroke);
        shape.setAttribute('stroke-width', bigPaint.lineW);
        shape.setAttribute('fill-opacity', bigPaint.fillAlpha);
        shape.setAttribute('stroke-opacity', bigPaint.lineAlpha);
        shape.setAttribute('stroke-linecap', bigPaint.cap);
        shape.setAttribute('stroke-linejoin', bigPaint.join);
        if (bigPaint.dash) shape.setAttribute('stroke-dasharray', bigPaint.dash); else shape.removeAttribute('stroke-dasharray');
        const bigT = frameSlotTransform('big', bigSlot);
        if (bigT) shape.setAttribute('transform', bigT); else shape.removeAttribute('transform');
      }
      if (!bigImg && bigSlot.svgCode) {
        const bigT = frameSlotTransform('big', bigSlot);
        slotSvgMarkup += '<g data-slot="big"' + slotPaintAttrs(bigPaint) + (bigT ? ' transform="' + escHtml(bigT) + '"' : '') + '>' + bigSlot.svgCode + '</g>';
      }
      if (bigImg) {
        imgMarkup += '<g' + (bigImg.transform ? ' transform="' + escHtml(bigImg.transform) + '"' : '') + '>' + frameImageMarkup(bigImg, true) + '</g>';
      }
      [['.hj-b1', 'small1'], ['.hj-b2', 'small2']].forEach(([sel, kind]) => {
        const el = svg.querySelector(sel);
        if (!el) return;
        const slot = frameSlotOf(f, kind);
        const sp = mergeSlotPaint(f, ov, kind);
        const img = slot.on ? frameImageRect(f, kind) : null;
        const customSvg = slot.on && !img && slot.svgCode ? slot.svgCode : '';
        const preset = slot.on && !img && !customSvg ? slotPresetPath(kind, slot.svgPreset) : null;
        el.style.display = slot.on && !img && !customSvg && !preset ? '' : 'none';
        el.setAttribute('fill', sp.fill);
        el.setAttribute('stroke', sp.stroke);
        el.setAttribute('stroke-width', sp.lineW);
        el.setAttribute('fill-opacity', sp.fillAlpha);
        el.setAttribute('stroke-opacity', sp.lineAlpha);
        if (sp.dash) el.setAttribute('stroke-dasharray', sp.dash); else el.removeAttribute('stroke-dasharray');
        const t = frameSlotTransform(kind, slot);
        if (t) el.setAttribute('transform', t); else el.removeAttribute('transform');
        if (customSvg) {
          slotSvgMarkup += '<g data-slot="' + kind + '"' + slotPaintAttrs(sp) + (t ? ' transform="' + escHtml(t) + '"' : '') + '>' + customSvg + '</g>';
        } else if (preset) {
          slotSvgMarkup += '<g data-slot="' + kind + '"' + slotPaintAttrs(sp) + (t ? ' transform="' + escHtml(t) + '"' : '') + '><path d="' + escHtml(preset.d) + '"' + (preset.map ? ' transform="' + escHtml(preset.map) + '"' : '') + '/></g>';
        }
        if (img) imgMarkup += frameImageMarkup(img, true);
      });
      let slotSvgGroup = svg.querySelector('.hj-fslot-svg');
      if (slotSvgMarkup) {
        if (!slotSvgGroup) {
          slotSvgGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          slotSvgGroup.setAttribute('class', 'hj-fslot-svg');
          svg.appendChild(slotSvgGroup);
        }
        slotSvgGroup.innerHTML = slotSvgMarkup;
      } else if (slotSvgGroup) {
        slotSvgGroup.innerHTML = '';
      }
      let imgGroup = svg.querySelector('.hj-fimgs');
      if (!imgGroup) {
        imgGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        imgGroup.setAttribute('class', 'hj-fimgs');
        svg.appendChild(imgGroup);
      }
      imgGroup.innerHTML = imgMarkup;
      const safe = frameSafeOf(f);
      const stockClassicSafe = Math.abs(safe.x - 115.5) < 0.01 && Math.abs(safe.y - 28) < 0.01 && Math.abs(safe.w - 677) < 0.01 && Math.abs(safe.h - 448) < 0.01;
      // 对齐原版 applyBubbleTextFrame：只有自定义安全框（或改了安全区的经典框）才开启换行；
      // 默认经典框保持原样（不换行、固定 66%×64%），避免回归用户已确认的气泡排版。
      ovalEl.classList.toggle('hj-textsafe', !(f.id === 'frame_classic' && stockClassicSafe));
      ovalEl.style.setProperty('--hj-safe-x', ((safe.x + safe.w / 2) / 1026 * 100).toFixed(3) + '%');
      ovalEl.style.setProperty('--hj-safe-y', ((safe.y + safe.h / 2) / 700 * 100).toFixed(3) + '%');
      ovalEl.style.setProperty('--hj-safe-w', (safe.w / 1026 * 100).toFixed(3) + '%');
      ovalEl.style.setProperty('--hj-safe-h', (safe.h / 700 * 100).toFixed(3) + '%');
      activeFrameId = f.id;
      ovalEl.dataset.frame = f.id;
      if (f && f.textColor) ovalEl.style.setProperty('--hj-frame-text', f.textColor);
      else ovalEl.style.removeProperty('--hj-frame-text');
    }
    function framePreviewSvg(f, width, height, interactive = false) {
      const d = framePathOf(f);
      const bigSlot = frameSlotOf(f, 'big');
      const bigT = frameSlotTransform('big', bigSlot);
      const bigPaint = mergeSlotPaint(f, null, 'big');
      const bigPreset = !bigSlot.svgCode ? slotPresetPath('big', bigSlot.svgPreset) : null;
      const bigImg = frameImageRect(f, 'big');
      let body = '';
      if (bigImg) body += '<g' + (bigT ? ' transform="' + escHtml(bigT) + '"' : '') + '>' + frameImageMarkup(bigImg, false) + '</g>';
      else if (bigSlot.svgCode) body += '<g' + slotPaintAttrs(bigPaint) + (bigT ? ' transform="' + escHtml(bigT) + '"' : '') + '>' + bigSlot.svgCode + '</g>';
      else body += '<path d="' + escHtml((bigPreset && bigPreset.d) || d) + '"' + slotPaintAttrs(bigPaint) + (bigT ? ' transform="' + escHtml(bigT) + '"' : '') + '/>';
      for (const kind of ['small1', 'small2']) {
        const slot = frameSlotOf(f, kind);
        if (!slot.on) continue;
        const t = frameSlotTransform(kind, slot);
        const img = frameImageRect(f, kind);
        if (img) { body += frameImageMarkup(img, false); continue; }
        const paint = mergeSlotPaint(f, null, kind);
        const preset = slot.svgCode ? null : slotPresetPath(kind, slot.svgPreset);
        if (slot.svgCode) body += '<g' + slotPaintAttrs(paint) + (t ? ' transform="' + escHtml(t) + '"' : '') + '>' + slot.svgCode + '</g>';
        else if (preset) body += '<g' + slotPaintAttrs(paint) + (t ? ' transform="' + escHtml(t) + '"' : '') + '><path d="' + escHtml(preset.d) + '"' + (preset.map ? ' transform="' + escHtml(preset.map) + '"' : '') + '/></g>';
        else {
          const rb = kind === 'small1' ? [352, 561, 37.5, 26] : [442, 646, 24.5, 18];
          body += '<ellipse cx="' + rb[0] + '" cy="' + rb[1] + '" rx="' + rb[2] + '" ry="' + rb[3] + '"' + slotPaintAttrs(paint) + (t ? ' transform="' + escHtml(t) + '"' : '') + '/>';
        }
      }
      let overlays = '';
      if (interactive) {
        const slotOverlay = (kind, box) => {
          const s = frameSlotOf(f, kind);
          if (kind !== 'big' && !s.on) return '';
          if (s.kind === 'image') {
            const img = frameImageRect(f, kind);
            if (img) return '<g' + (img.transform ? ' transform="' + escHtml(img.transform) + '"' : '') + '><rect x="' + img.rect.x.toFixed(1) + '" y="' + img.rect.y.toFixed(1) + '" width="' + img.rect.w.toFixed(1) + '" height="' + img.rect.h.toFixed(1) + '" fill="transparent" stroke="none" data-drag-slot="' + kind + '" style="cursor:move;pointer-events:all"/></g>';
          }
          const t = frameSlotTransform(kind, s);
          return '<g' + (t ? ' transform="' + escHtml(t) + '"' : '') + '><rect x="' + box.x + '" y="' + box.y + '" width="' + box.w + '" height="' + box.h + '" fill="transparent" stroke="none" data-drag-slot="' + kind + '" style="cursor:move;pointer-events:all"/></g>';
        };
        overlays += slotOverlay('big', { x: 81, y: 15, w: 746, h: 464 });
        overlays += slotOverlay('small1', { x: 352 - 37.5, y: 561 - 26, w: 75, h: 52 });
        overlays += slotOverlay('small2', { x: 442 - 24.5, y: 646 - 18, w: 49, h: 36 });
        const safe = frameSafeOf(f);
        const handle = (mode, hx, hy) => '<rect x="' + (hx - 8) + '" y="' + (hy - 8) + '" width="16" height="16" rx="3" fill="#4f6ef7" stroke="#ffffff" stroke-width="1.5" data-drag-safe="' + mode + '" style="cursor:' + (mode === 'nw' || mode === 'se' ? 'nwse-resize' : 'nesw-resize') + ';pointer-events:all"/>';
        overlays += '<rect x="' + safe.x + '" y="' + safe.y + '" width="' + safe.w + '" height="' + safe.h + '" fill="rgba(79,110,247,0.10)" stroke="#4f6ef7" stroke-width="2" stroke-dasharray="8 5" data-drag-safe="move" style="cursor:move;pointer-events:all"/>';
        overlays += handle('nw', safe.x, safe.y) + handle('ne', safe.x + safe.w, safe.y) + handle('sw', safe.x, safe.y + safe.h) + handle('se', safe.x + safe.w, safe.y + safe.h);
      }
      return '<svg viewBox="0 0 1026 700" width="' + width + '" height="' + height + '" style="flex:0 0 auto;display:block;" xmlns="http://www.w3.org/2000/svg">' + body + overlays + '</svg>';
    }
    function readLocal(key) {
      try { return localStorage.getItem(key); } catch { return null; }
    }
    function writeLocal(key, value) {
      try { localStorage.setItem(key, value); return true; } catch { return false; }
    }
    function parseJson(text, fallback) {
      try { return JSON.parse(text); } catch { return fallback; }
    }
    function cloneJson(value) {
      return JSON.parse(JSON.stringify(value));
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
      s.idleOpacity = Math.round(clampNumber(s.idleOpacity, 20, 100, 100));
      s.volume = clampNumber(s.volume, 0, 100, 75);
      s.doneVolume = clampNumber(s.doneVolume, 0, 100, s.volume);
      s.waitVolume = clampNumber(s.waitVolume, 0, 100, s.doneVolume);
      s.approvalVolume = clampNumber(s.approvalVolume, 0, 100, s.doneVolume);
      s.turnAutoCloseSec = clampNumber(s.turnAutoCloseSec, 0, 3600, 4.5);
      s.scrollbarWidth = clampNumber(s.scrollbarWidth, 0, 60, 17);
      s.snapLeft = clampNumber(s.snapLeft, 0, 300, 36);
      s.snapRight = clampNumber(s.snapRight, 0, 300, 36);
      s.snapBottom = clampNumber(s.snapBottom, 0, 300, 160);
      s.snapTop = clampNumber(s.snapTop, 0, 300, 0);
      s.alertWeeklyLow = clampNumber(s.alertWeeklyLow, 0, 100, 20);
      s.alertTodayHigh = clampNumber(s.alertTodayHigh, 0, 100, 30);
      s.snapLeftRatio = clampNumber(s.snapLeftRatio, 0, 0.5, 0.12);
      s.snapRightRatio = clampNumber(s.snapRightRatio, 0, 0.5, 0.12);
      s.snapBottomRatio = clampNumber(s.snapBottomRatio, 0, 0.5, 0.18);
      s.snapTopRatio = clampNumber(s.snapTopRatio, 0, 0.5, 0);
      s.priceInput = clampNumber(s.priceInput, 0, 1e9, 0);
      s.priceCache = clampNumber(s.priceCache, 0, 1e9, 0);
      s.priceOutput = clampNumber(s.priceOutput, 0, 1e9, 0);
      s.priceCurrency = String(s.priceCurrency || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CNY';
      s.usdRate = clampNumber(s.usdRate, 0.01, 1000, 7.2);
      const rawModelPrices = s.modelPrices && typeof s.modelPrices === 'object' && !Array.isArray(s.modelPrices) ? s.modelPrices : {};
      const cleanModelPrices = {};
      for (const [model, val] of Object.entries(rawModelPrices).slice(0, 60)) {
        const key = String(model || '').trim().slice(0, 120);
        if (!key || !val || typeof val !== 'object') continue;
        cleanModelPrices[key] = {
          input: clampNumber(val.input, 0, 1e9, 0),
          cache: clampNumber(val.cache, 0, 1e9, 0),
          output: clampNumber(val.output, 0, 1e9, 0),
          currency: String(val.currency || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CNY',
        };
      }
      s.modelPrices = cleanModelPrices;
      s.alertAutoCloseSec = clampNumber(s.alertAutoCloseSec, 0, 3600, 6);
      s.waitAutoCloseSec = clampNumber(s.waitAutoCloseSec, 0, 3600, 0);
      s.sessionNameKeep = Math.round(clampNumber(s.sessionNameKeep, 0, 120, 12));
      s.pinnedRoleIds = Array.isArray(s.pinnedRoleIds)
        ? Array.from(new Set(s.pinnedRoleIds.map((id) => String(id || '').trim().slice(0, 100)).filter(Boolean))).slice(0, 28)
        : [];
      s.roleOrder = Array.isArray(s.roleOrder)
        ? Array.from(new Set(s.roleOrder.map((id) => String(id || '').trim().slice(0, 100)).filter(Boolean))).slice(0, 28)
        : [];
      s.moduleLibrary = Array.isArray(s.moduleLibrary) ? cloneJson(s.moduleLibrary) : [];
      s.reminderCards = s.reminderCards && typeof s.reminderCards === 'object' && !Array.isArray(s.reminderCards) ? cloneJson(s.reminderCards) : { turn: null, alert: null, wait: null };
      s.bubbleFrames = Array.isArray(s.bubbleFrames) && s.bubbleFrames.length
        ? cloneJson(s.bubbleFrames).filter((f) => f && typeof f === 'object' && f.id)
        : cloneJson(Array.isArray(defState.bubbleFrames) && defState.bubbleFrames.length ? defState.bubbleFrames : [{ id: 'frame_classic', name: '经典', type: 'classic', fill: '#FFFFFF', stroke: '#203170', lineW: 18 }]);
      if (!s.bubbleFrames.length) s.bubbleFrames = [{ id: 'frame_classic', name: '经典', type: 'classic', fill: '#FFFFFF', stroke: '#203170', lineW: 18 }];
      if (!s.bubbleFrames.some((f) => f.id === s.bubbleFrameId)) s.bubbleFrameId = s.bubbleFrames[0].id;
      s.bubbleTitle = typeof s.bubbleTitle === 'string' && s.bubbleTitle.trim() ? s.bubbleTitle.trim().slice(0, 80) : 'Gemini 周额度';
      s.turnSpentTitle = typeof s.turnSpentTitle === 'string' && s.turnSpentTitle.trim() ? s.turnSpentTitle.trim().slice(0, 80) : '本次 5h 额度花费';
      s.turnUnknownTitle = typeof s.turnUnknownTitle === 'string' && s.turnUnknownTitle.trim() ? s.turnUnknownTitle.trim().slice(0, 80) : '本轮已完成 · 5h 剩余';
      s.turnResetTitle = typeof s.turnResetTitle === 'string' && s.turnResetTitle.trim() ? s.turnResetTitle.trim().slice(0, 80) : '5h 已重置 · 当前剩余';
      s.quotaSubTemplate = typeof s.quotaSubTemplate === 'string' && s.quotaSubTemplate.trim() ? s.quotaSubTemplate.trim().slice(0, 120) : '今日已用 {today}';
      s.turnSubTemplate = typeof s.turnSubTemplate === 'string' && s.turnSubTemplate.trim() ? s.turnSubTemplate.trim().slice(0, 120) : '周剩余 {weekly}';
      s.alertWeeklyText = typeof s.alertWeeklyText === 'string' && s.alertWeeklyText.trim() ? s.alertWeeklyText.trim().slice(0, 180) : '⚠️ 周额度预警：当前仅剩 {weekly}';
      s.alertTodayText = typeof s.alertTodayText === 'string' && s.alertTodayText.trim() ? s.alertTodayText.trim().slice(0, 180) : '💸 今日预算提醒：今日已用 {today}';
      s.snapMode = s.snapMode === 'ratio' ? 'ratio' : 'px';
      s.customSoundGroups = Array.isArray(s.customSoundGroups)
        ? s.customSoundGroups.filter((g) => g && typeof g.id === 'string' && /^[a-zA-Z0-9_-]+$/.test(g.id)).slice(0, 24).map((g) => ({
            id: g.id, name: String(g.name || '自定义音效组').slice(0, 40),
            press: typeof g.press === 'string' ? g.press : '',
            release: typeof g.release === 'string' ? g.release : ''
          }))
        : [];
      s.pressPack = (s.pressPack === 'd1' || s.pressPack === 'duck' || s.customSoundGroups.some((g) => g.id === s.pressPack)) ? s.pressPack : 'duck';
      const soundKey = (value, fallback) => ['cost', 'exp', 'a', 'meow'].includes(value) || (typeof value === 'string' && /^clip:[a-zA-Z0-9_-]{1,80}$/.test(value)) ? value : fallback;
      s.doneSoundKey = soundKey(s.doneSoundKey, 'exp');
      s.waitSoundKey = soundKey(s.waitSoundKey, 'a');
      s.approvalSoundKey = soundKey(s.approvalSoundKey, 'a');
      s.sessionScope = s.sessionScope === 'all' ? 'all' : 'current';
      s.quotaAccount = typeof s.quotaAccount === 'string' && s.quotaAccount.trim() ? s.quotaAccount.trim().slice(0, 160) : 'auto';
      s.quotaModel = typeof s.quotaModel === 'string' && s.quotaModel.trim() ? s.quotaModel.trim().slice(0, 120) : 'auto';
      [
        'duckSound', 'doneSound', 'turnBubbleOn', 'bubbleOn', 'avoidScrollbar',
        'snapOn', 'flipOn', 'hideBurger', 'hidden', 'alertOn',
        'waitSound', 'waitBubbleOn', 'approvalSound', 'waitCharClose',
        'subagentNotify', 'costEstimateOn', 'doneVolumeFollow',
        'waitVolumeFollow', 'approvalVolumeFollow', 'moodAutoSwitch', 'dndMode'
      ].forEach((key) => { s[key] = Boolean(s[key]); });
      s.shareCardTheme = ['starry', 'sky', 'sakura'].includes(s.shareCardTheme) ? s.shareCardTheme : 'starry';
      s.uiLang = ['auto', 'zh', 'en'].includes(s.uiLang) ? s.uiLang : 'auto';
      s.activeRoleId = typeof s.activeRoleId === 'string' && s.activeRoleId ? s.activeRoleId.slice(0, 100) : 'default';
      s.quotes = Array.isArray(s.quotes)
        ? s.quotes.filter((q) => typeof q === 'string' && q.trim()).map((q) => q.trim().slice(0, 500))
        : [];
      if (!s.quotes.length) s.quotes = defQuotes.slice();
      s.bubbleSequence = Array.isArray(s.bubbleSequence) && s.bubbleSequence.length
        ? cloneJson(s.bubbleSequence) : cloneJson(defState.bubbleSequence);
      const out = {};
      for (const key of Object.keys(defState)) out[key] = s[key];
      return out;
    }
    function validImageUri(uri) {
      return typeof uri === 'string' &&
        uri.length <= 12 * 1024 * 1024 &&
        /^data:image\\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\\s]+$/i.test(uri);
    }
    function validAssetUri(uri) {
      return typeof uri === 'string' &&
        uri.length <= 12 * 1024 * 1024 &&
        /^data:(?:image|audio)\\/(?:png|jpe?g|webp|gif|mpeg|mp3|wav|ogg|webm|mp4|x-m4a);base64,[a-z0-9+/=\\s]+$/i.test(uri);
    }
    function validAudioUri(uri) {
      return typeof uri === 'string' && uri.length <= 12 * 1024 * 1024 &&
        /^data:audio\\/(?:mpeg|mp3|wav|ogg|webm|mp4|x-m4a);base64,[a-z0-9+/=\\s]+$/i.test(uri);
    }
    function sanitizeResourceIndex(raw) {
      if (!Array.isArray(raw)) return [];
      const out = [];
      for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id.slice(0, 80) : '';
        if (!id || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) continue;
        if (out.some((x) => x.id === id)) continue;
        out.push({
          id,
          name: String(item.name || '自定义角色').trim().slice(0, 80),
          mime: String(item.mime || 'image/png').slice(0, 40),
          kind: ['gif', 'audio', 'bubble'].includes(item.kind) ? item.kind : 'role',
          size: clampNumber(item.size, 0, 1e9, 0),
          createdAt: clampNumber(item.createdAt, 0, 1e15, Date.now())
        });
        if (out.length >= 64) break;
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
        if (typeof item.sessionId === 'string' && item.sessionId) rec.sessionId = item.sessionId.slice(0, 100);
        if (typeof item.opId === 'string' && item.opId) rec.opId = item.opId.slice(0, 100);
        if (typeof item.turnKey === 'string' && item.turnKey) rec.turnKey = item.turnKey.slice(0, 120);
        if (typeof item.model === 'string' && item.model) rec.model = item.model.slice(0, 120);
        if (item.tokens && typeof item.tokens === 'object') {
          const tokens = {};
          for (const key of ['input', 'cache', 'output', 'total']) {
            const n = Number(item.tokens[key]);
            if (Number.isFinite(n) && n >= 0) tokens[key] = Math.round(n);
          }
          if (Object.keys(tokens).length) rec.tokens = tokens;
        }
        if (item.modelUsage && typeof item.modelUsage === 'object' && !Array.isArray(item.modelUsage)) {
          const usage = {};
          let count = 0;
          for (const [model, value] of Object.entries(item.modelUsage)) {
            if (count >= 20 || !value || typeof value !== 'object') continue;
            const tokens = {};
            for (const key of ['input', 'cache', 'output', 'total']) {
              const n = Number(value.tokens?.[key] ?? value[key]);
              if (Number.isFinite(n) && n >= 0) tokens[key] = Math.round(n);
            }
            if (!Object.keys(tokens).length) continue;
            usage[String(model).slice(0, 120)] = { tokens, steps: Math.max(0, Math.round(Number(value.steps) || 0)) };
            count += 1;
          }
          if (count) rec.modelUsage = usage;
        }
        if (Number.isFinite(Number(item.tokenSteps)) && Number(item.tokenSteps) > 0) rec.tokenSteps = Math.round(Number(item.tokenSteps));
        out.push(rec);
        if (out.length >= 2000) break;
      }
      return out;
    }

    const bootSource = BOOTSTRAP && typeof BOOTSTRAP === 'object' ? BOOTSTRAP : {};
    let storeRev = Number.isFinite(Number(bootSource.rev)) ? Number(bootSource.rev) : 0;
    let state = sanitizeState(bootSource.settings || {});
    let recordsState = sanitizeRecords(bootSource.records || []);
    let resourcesIndex = sanitizeResourceIndex(bootSource.resources || []);
    const assetCache = new Map();
    const pendingAssetKeys = new Set();
    const outbox = [];
    let opSeq = 0;
    let lastQueuedForSettings = cloneJson(state);
    let lastHostError = '';
    let hostDiag = {};
    let activeSessionId = '';
    let summarySessionId = '';
    let openModalRefresh = null;
    let currentHostQuota = APP.quota || {};
    window.__hajimi_quota__ = currentHostQuota;
    [
      'hajimi_floating_state_v2',
      'hajimi_turn_records_v1',
      'hajimi_custom_res_v1',
      'hajimi_storage_rev_v1'
    ].forEach((legacyKey) => {
      try { localStorage.removeItem(legacyKey); } catch {}
    });

    function newOpId() {
      opSeq += 1;
      return 'op-' + Date.now().toString(36) + '-' + opSeq;
    }
    function queueOp(type, payload) {
      const op = Object.assign({ id: newOpId(), type }, payload || {});
      outbox.push(op);
      return op;
    }
    function save() {
      const changes = {};
      for (const key of Object.keys(defState)) {
        if (JSON.stringify(state[key]) !== JSON.stringify(lastQueuedForSettings[key])) {
          changes[key] = state[key];
        }
      }
      if (!Object.keys(changes).length) return;
      let unsent = null;
      for (let i = outbox.length - 1; i >= 0; i--) {
        if (outbox[i].type === 'settings.patch' && !outbox[i]._sent) {
          unsent = outbox[i];
          break;
        }
      }
      if (unsent) unsent.changes = Object.assign({}, unsent.changes, changes);
      else outbox.push({ id: newOpId(), type: 'settings.patch', changes });
      lastQueuedForSettings = cloneJson(state);
      preloadSelectedAssets();
    }
    function addRecord(rec) {
      const normalized = sanitizeRecords([rec])[0];
      if (!normalized) return;
      const id = newOpId();
      normalized.opId = id;
      recordsState.unshift(normalized);
      if (recordsState.length > 2000) recordsState.length = 2000;
      outbox.push({ id, type: 'records.add', record: normalized });
    }
    function loadRecords() {
      return recordsState;
    }
    function clearRecords() {
      recordsState = [];
      queueOp('records.clear', {});
    }
    function applyStoreBundle(bundle) {
      if (!bundle || typeof bundle !== 'object') return;
      storeRev = Number.isFinite(Number(bundle.rev)) ? Number(bundle.rev) : storeRev;
      let nextSettings = sanitizeState(bundle.settings || {});
      for (const op of outbox) {
        if (op.type === 'settings.patch') {
          nextSettings = sanitizeState(Object.assign({}, nextSettings, op.changes || {}));
        }
      }
      state = nextSettings;
      let nextRecords = sanitizeRecords(bundle.records || []);
      for (const op of outbox) {
        if (op.type === 'records.clear') nextRecords = [];
        else if (op.type === 'records.delete') nextRecords = nextRecords.filter((r) => recordKey(r) !== op.recordKey);
        else if (op.type === 'records.add') {
          const rec = sanitizeRecords([op.record])[0];
          if (rec) nextRecords = [rec].concat(nextRecords).slice(0, 2000);
        }
      }
      recordsState = nextRecords;
      resourcesIndex = sanitizeResourceIndex(bundle.resources || []);
      const liveKeys = new Set();
      for (const r of resourcesIndex) liveKeys.add(resourceAssetKey(r.kind, r.id));
      for (const r of BUILTIN_ROLES) if (r.asset && r.asset !== 'mascot') liveKeys.add(r.asset);
      for (const key of Array.from(assetCache.keys())) {
        if ((key.indexOf('role:') === 0 || key.indexOf('gif:') === 0 || key.indexOf('clip:') === 0 || key.indexOf('bubble:') === 0) && !liveKeys.has(key)) assetCache.delete(key);
      }
      lastQueuedForSettings = cloneJson(state);
      applyPos();
      refreshRoleSelect();
      applyFrame(thought.classList.contains('open') ? activeFrameId : state.bubbleFrameId, thought.classList.contains('open') ? activeFrameOverride : null);
      if (openModalRefresh) openModalRefresh();
    }
    function requestAsset(key) {
      if (!key || assetCache.has(key) || pendingAssetKeys.has(key)) return;
      pendingAssetKeys.add(key);
      for (let i = outbox.length - 1; i >= 0; i--) {
        const op = outbox[i];
        if (op.type === 'assets.request' && !op._sent) {
          if (!op.keys.includes(key)) op.keys.push(key);
          return;
        }
      }
      outbox.push({ id: newOpId(), type: 'assets.request', keys: [key] });
    }
    function getAsset(key) {
      if (assetCache.has(key)) return assetCache.get(key);
      requestAsset(key);
      return '';
    }
    function applyAssets(assets, missingKeys) {
      let changed = false;
      if (assets && typeof assets === 'object') {
        for (const key of Object.keys(assets)) {
          if (validAssetUri(assets[key])) {
            assetCache.set(key, assets[key]);
            pendingAssetKeys.delete(key);
            changed = true;
          } else {
            pendingAssetKeys.delete(key);
          }
        }
      }
      if (Array.isArray(missingKeys)) {
        for (const key of missingKeys) pendingAssetKeys.delete(key);
      }
      if (changed) {
        refreshRoleSelect();
        if (openModalRefresh) openModalRefresh();
        applyPos();
        applyFrame(activeFrameId || state.bubbleFrameId);
      }
    }
    function loadRes() {
      return {
        roles: resourcesIndex.filter((r) => r.kind === 'role')
      };
    }
    function resourceUri(resource) {
      const key = resourceAssetKey(resource.kind, resource.id);
      const uri = assetCache.get(key);
      if (!uri) requestAsset(key);
      return uri || '';
    }
    function resourceAssetKey(kind, id) {
      if (kind === 'gif') return 'gif:' + id;
      if (kind === 'audio') return 'clip:' + id;
      if (kind === 'bubble') return 'bubble:' + id;
      return 'role:' + id;
    }
    function addResource(input) {
      if (!input || typeof input !== 'object') return false;
      const id = String(input.id || '');
      const kind = ['gif', 'audio', 'bubble'].includes(input.kind) ? input.kind : 'role';
      const name = String(input.name || '').trim().slice(0, 80) || (kind === 'audio' ? '音频片段' : kind === 'bubble' ? '气泡图片' : '自定义角色');
      const uri = String(input.uri || '');
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return false;
      if (kind === 'audio' ? !validAudioUri(uri) : !validImageUri(uri)) return false;
      const existing = resourcesIndex.findIndex((r) => r.id === id);
      const sameKind = resourcesIndex.filter((r) => r.kind === kind).length;
      if (existing < 0 && (sameKind >= 24 || resourcesIndex.length >= 64)) {
        alert('同类资源最多保存 24 个');
        return false;
      }
      const mime = uri.slice(5, uri.indexOf(';')) || 'image/png';
      const descriptor = {
        id, name, mime, kind,
        size: Math.round(uri.length * 0.75),
        createdAt: existing >= 0 ? resourcesIndex[existing].createdAt : Date.now()
      };
      if (existing >= 0) resourcesIndex[existing] = descriptor;
      else resourcesIndex.push(descriptor);
      assetCache.set(resourceAssetKey(kind, id), uri);
      queueOp('resources.add', { resource: { id, name, kind, dataUri: uri } });
      return true;
    }
    function deleteResource(id) {
      resourcesIndex = resourcesIndex.filter((r) => r.id !== id);
      ['role', 'gif', 'audio', 'bubble'].forEach((kind) => assetCache.delete(resourceAssetKey(kind, id)));
      queueOp('resources.delete', { resourceId: id });
    }
    function getDebugSnapshot() {
      return {
        rev: storeRev,
        settings: cloneJson(state),
        records: recordsState.length,
        resources: resourcesIndex.length,
        outbox: outbox.length,
        error: lastHostError
      };
    }

    const BUILTIN_ROLES = [
      { id: 'default', name: '哈基米娘·星空裙', asset: 'mascot' },
      { id: 'hoodie', name: '哈基米娘·经典卫衣', asset: 'role:hoodie' },
      { id: 'dsniang', name: 'DSniang', asset: 'role:dsniang' },
      { id: 'rua', name: 'rua', asset: 'role:rua' },
    ];
    function updateRoleHitMask() {
      try {
        const w = img.naturalWidth || 0, h = img.naturalHeight || 0;
        if (!w || !h) { stage.style.clipPath = ''; return; }
        const scale = Math.min(1, 112 / Math.max(w, h));
        const cw = Math.max(2, Math.round(w * scale)), ch = Math.max(2, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) { stage.style.clipPath = ''; return; }
        ctx.drawImage(img, 0, 0, cw, ch);
        const data = ctx.getImageData(0, 0, cw, ch).data;
        const pts = [];
        let opaque = 0;
        for (let y = 0; y < ch; y++) {
          for (let x = 0; x < cw; x++) {
            if (data[(y * cw + x) * 4 + 3] >= 24) {
              opaque += 1;
              pts.push([x + 0.5, y + 0.5]);
            }
          }
        }
        if (opaque < 16 || opaque > cw * ch * 0.985) { stage.style.clipPath = ''; return; }
        pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const lower = [];
        for (const p of pts) {
          while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
          lower.push(p);
        }
        const upper = [];
        for (let i = pts.length - 1; i >= 0; i--) {
          const p = pts[i];
          while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
          upper.push(p);
        }
        const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
        if (hull.length < 3) { stage.style.clipPath = ''; return; }
        let area = 0;
        for (let i = 0; i < hull.length; i++) {
          const a = hull[i], b = hull[(i + 1) % hull.length];
          area += a[0] * b[1] - b[0] * a[1];
        }
        area = Math.abs(area) / 2;
        if (area / (cw * ch) > 0.93) { stage.style.clipPath = ''; return; }
        const poly = hull.map((p) => ((p[0] / cw * 100).toFixed(2) + '% ' + (p[1] / ch * 100).toFixed(2) + '%')).join(', ');
        stage.style.clipPath = 'polygon(' + poly + ')';
      } catch {
        stage.style.clipPath = '';
      }
    }
    function getActiveRoleUri() {
      if (state.activeRoleId) {
        const builtin = BUILTIN_ROLES.find((r) => r.id === state.activeRoleId);
        if (builtin) return getAsset(builtin.asset);
        const found = loadRes().roles.find((r) => r.id === state.activeRoleId);
        if (found) return resourceUri(found);
      }
      return getAsset('mascot');
    }
    function orderedRoleEntries(res) {
      const base = [
        ...BUILTIN_ROLES.map((r) => ({ id: r.id, name: r.name, kind: 'role', builtin: true, asset: r.asset })),
        ...(res && Array.isArray(res.roles) ? res.roles : []),
      ];
      const pinned = new Set(Array.isArray(state.pinnedRoleIds) ? state.pinnedRoleIds : []);
      const order = Array.isArray(state.roleOrder) ? state.roleOrder : [];
      const orderIdx = new Map(order.map((id, i) => [id, i]));
      return base
        .map((item, idx) => ({ item, idx, isPinned: pinned.has(item.id), oIdx: orderIdx.has(item.id) ? orderIdx.get(item.id) : 1e6 + idx }))
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          if (a.oIdx !== b.oIdx) return a.oIdx - b.oIdx;
          return a.idx - b.idx;
        })
        .map((x) => Object.assign({}, x.item, { pinned: x.isPinned }));
    }
    function refreshRoleSelect() {
      const res = loadRes();
      const ordered = orderedRoleEntries(res);
      sRole.innerHTML = '';
      for (const r of ordered) {
        const opt = document.createElement('option');
        opt.value = r.id;
        const baseLabel = r.builtin
          ? (r.id === 'default'
              ? tr('哈基米娘·星空裙 (默认)', 'Hajimi · Idol (Default)')
              : (r.id === 'hoodie' ? tr('哈基米娘·经典卫衣', 'Hajimi · Hoodie') : r.name))
          : (r.name || tr('自定义角色', 'Custom Role'));
        opt.textContent = (r.pinned ? '★ ' : '') + baseLabel;
        sRole.appendChild(opt);
      }
      if (!Array.from(sRole.options).some((o) => o.value === (state.activeRoleId || 'default'))) {
        state.activeRoleId = 'default';
        save();
      }
      sRole.value = state.activeRoleId || 'default';
      const uri = getActiveRoleUri();
      if (uri) img.src = uri;
      else img.removeAttribute('src');
      if (img.complete && img.naturalWidth) setTimeout(updateRoleHitMask, 0);
    }
    function preloadSelectedAssets() {
      requestAsset('mascot');
      const pack = resolvePressPack(state.pressPack || 'duck');
      if (pack.press) requestAsset(pack.press);
      if (pack.release) requestAsset(pack.release);
      requestAsset(soundKeyToAsset(state.doneSoundKey || 'cost'));
      requestAsset(soundKeyToAsset(state.waitSoundKey || 'a'));
      requestAsset(soundKeyToAsset(state.approvalSoundKey || 'a'));
      const builtin = BUILTIN_ROLES.find((r) => r.id === state.activeRoleId);
      if (builtin && builtin.asset !== 'mascot') requestAsset(builtin.asset);
      else if (state.activeRoleId && !builtin) requestAsset('role:' + state.activeRoleId);
    }
    function resolvePressPack(pack) {
      if (pack === 'duck' || pack === 'd1') {
        return { press: 'press:' + pack + ':0', release: 'press:' + pack + ':1' };
      }
      const group = (state.customSoundGroups || []).find((g) => g.id === pack);
      if (!group) return { press: 'press:duck:0', release: 'press:duck:1' };
      return {
        press: group.press ? 'clip:' + group.press : '',
        release: group.release ? 'clip:' + group.release : ''
      };
    }
    function soundKeyToAsset(key) {
      if (['cost', 'exp', 'a', 'meow'].includes(key)) return 'done:' + key;
      if (typeof key === 'string' && key.startsWith('clip:')) return key;
      return 'done:cost';
    }

    let curPressA = null;
    function playPress(idx, packOverride, volOverride) {
      if (!packOverride && (state.dndMode || !state.duckSound)) return null;
      const pack = resolvePressPack(packOverride || state.pressPack || 'duck');
      const key = idx === 0 ? pack.press : pack.release;
      if (!key) return null;
      const uri = getAsset(key);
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
      if (!packOverride && (state.dndMode || !state.duckSound)) return;
      if (curPressA && !curPressA.ended && !curPressA.paused) {
        const ref = curPressA;
        ref.addEventListener('ended', () => playPress(1, packOverride, volOverride), { once: true });
      } else {
        playPress(1, packOverride, volOverride);
      }
    }
    function effectiveVolume(kind) {
      if (kind === 'done') return state.doneVolumeFollow ? state.volume : (state.doneVolume ?? state.volume ?? 75);
      if (kind === 'wait') return state.waitVolumeFollow ? state.volume : (state.waitVolume ?? state.doneVolume ?? state.volume ?? 75);
      if (kind === 'approval') return state.approvalVolumeFollow ? state.volume : (state.approvalVolume ?? state.doneVolume ?? state.volume ?? 75);
      return state.volume ?? 75;
    }
    function playTaskEnd(keyOverride, volOverride) {
      if (!keyOverride && (state.dndMode || !state.doneSound)) return;
      const key = keyOverride || state.doneSoundKey || 'cost';
      const uri = getAsset(soundKeyToAsset(key));
      if (!uri) return;
      try {
        const a = new Audio(uri);
        const v = volOverride != null ? volOverride : effectiveVolume('done');
        a.volume = Math.max(0, Math.min(1, v / 100));
        a.play().catch(() => {});
      } catch {}
    }

    const meters = new Map();
    function getMeter(sessionId) {
      const sid = sessionId || activeSessionId || 'legacy';
      let meter = meters.get(sid);
      if (!meter) {
        meter = createTurnMeter({ now: () => Date.now() });
        meters.set(sid, meter);
      }
      return meter;
    }
    let pinnedOpen = false;
    let autoHideTimer = null;
    let clickStep = 0;
    let lastQuoteIdx = -1;
    let alertedWeekly = false;
    let alertedToday = false;
    let alertDayKey = new Date().toDateString();
    let displayedWait = null;
    let bubbleTemplateItem = null;
    let bubbleSeqIndex = -1;
    let bubbleCurrentMode = 'quota';
    let bubbleWaitShown = false;
    let bubbleSwapTimer = null;
    const BUBBLE_MS = 5000;
    let lastWaitKey = '';
    const dismissedWaitIds = new Set();
    let quotaRefreshOpId = null;
    let quotaRefreshTimer = null;
    let quotaRefreshFailedAt = 0;
    let waitAutoCloseTimer = null;

    function setBubbleMode(mode, payload, extraVars, waitCard = false, frameId = '') {
      bubbleCurrentMode = mode;
      bubbleWaitShown = (mode === 'wait') || (mode === 'template' && waitCard);
      applyFrame(frameId || (payload && payload.frameId) || state.bubbleFrameId, payload && payload.frameOverride ? payload.frameOverride : null);
      bubbleWaitEl.style.display = 'none';
      bubbleTemplateEl.style.display = 'none';
      bubbleQuoteEl.style.display = '';
      bubbleTemplateItem = null;
      bubbleTemplateExtraVars = null;
      waitTemplateActive = false;
      if (mode === 'quota') {
        bubbleQuotaEl.style.display = '';
        bubbleCustomEl.style.display = 'none';
      } else if (mode === 'quote') {
        bubbleQuotaEl.style.display = 'none';
        bubbleCustomEl.style.display = 'flex';
        bubbleQuoteEl.textContent = payload || '';
      } else if (mode === 'template') {
        bubbleQuotaEl.style.display = 'none';
        bubbleCustomEl.style.display = 'flex';
        bubbleQuoteEl.style.display = 'none';
        bubbleTemplateEl.style.display = 'flex';
        bubbleTemplateItem = payload || null;
        bubbleTemplateExtraVars = extraVars || null;
        waitTemplateActive = Boolean(waitCard);
        renderTemplateCard(bubbleTemplateItem, true, bubbleTemplateExtraVars);
      } else if (mode === 'wait') {
        bubbleQuotaEl.style.display = 'none';
        bubbleCustomEl.style.display = 'none';
        bubbleWaitEl.style.display = 'flex';
        const wait = payload || {};
        bubbleWaitTitleEl.textContent = wait.kind === 'approval' ? '等待你授权' : '需要你回答';
        bubbleWaitTextEl.textContent = wait.prompt || '请在 Antigravity 中处理';
      }
    }
    function closeBubbleVisual() {
      if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
      if (bubbleSwapTimer) { clearTimeout(bubbleSwapTimer); bubbleSwapTimer = null; }
      thought.classList.remove('open', 'swapping', 'swap-in');
      clickStep = 0;
      bubbleSeqIndex = -1;
    }
    function showWaitBubble(wait) {
      const card = state.reminderCards && state.reminderCards.wait;
      if (card && Array.isArray(card.rows) && card.rows.length) {
        setBubbleMode('template', card, {
          prompt: wait.prompt || '',
          session: sessionLabel(wait.sessionId || activeSessionId),
          kind: wait.kind || 'question'
        }, true);
      } else {
        setBubbleMode('wait', wait);
      }
    }
    function scheduleWaitAutoClose(wait) {
      if (waitAutoCloseTimer) clearTimeout(waitAutoCloseTimer);
      waitAutoCloseTimer = null;
      const sec = Number(state.waitAutoCloseSec) || 0;
      if (sec <= 0 || !wait) return;
  waitAutoCloseTimer = setTimeout(() => {
        if (displayedWait && displayedWait.id === wait.id) {
          dismissedWaitIds.add(wait.id);
          closeBubbleVisual();
          if (noticeMode === 'wait') closeNoticeCard();
        }
      }, sec * 1000);
    }
    function showQuotaOrWait() {
      if (displayedWait && !dismissedWaitIds.has(displayedWait.id) && state.waitBubbleOn && state.bubbleOn) {
        showWaitBubble(displayedWait);
        flashBubble(0);
      } else {
        setBubbleMode('quota');
      }
    }
    function approvalControlVisible() {
      const pos = /(?:^|\\b)(allow|approve|accept|run|always allow|允许|批准|接受|运行)(?:\\b|$)/i;
      const neg = /(?:^|\\b)(deny|reject|decline|cancel|不允许|拒绝|取消)(?:\\b|$)/i;
      const containers = Array.from(document.querySelectorAll(
        '[role="dialog"],[role="alertdialog"],[aria-modal="true"],[class*="approval"],[class*="permission"],[class*="confirm"],[data-testid*="approval"]'
      ));
      for (const container of containers) {
        if (root.contains(container) || modalMask.contains(container) || container.getClientRects().length === 0) continue;
        const labels = Array.from(container.querySelectorAll('button,[role="button"]'))
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).trim());
        if (labels.some((t) => pos.test(t)) && labels.some((t) => neg.test(t))) return true;
      }
      return false;
    }
    function handleWaits(waits) {
      const list = Array.isArray(waits) ? waits.filter((w) => w && w.id) : [];
      const usable = list.filter((w) => w.kind !== 'approval' || !w.heuristic || approvalControlVisible());
      const scope = state.sessionScope || 'current';
      const visible = usable.filter((w) => scope === 'all' || !activeSessionId || w.sessionId === activeSessionId);
      const next = visible[0] || null;
      const nextKey = visible.map((w) => w.id).join('|');
      if (next && nextKey !== lastWaitKey) {
        displayedWait = next;
        const seen = parseJson(readLocal(WAIT_SEEN_KEY), []);
        const seenIds = Array.isArray(seen) ? seen : [];
        const isNew = !seenIds.includes(next.id);
        if (isNew) {
          seenIds.unshift(next.id);
          writeLocal(WAIT_SEEN_KEY, JSON.stringify(seenIds.slice(0, 64)));
          const isApproval = next.kind === 'approval';
          const soundOn = isApproval ? state.approvalSound : state.waitSound;
          if (soundOn) {
            playTaskEnd(
              isApproval ? (state.approvalSoundKey || 'a') : (state.waitSoundKey || 'a'),
              isApproval ? effectiveVolume('approval') : effectiveVolume('wait')
            );
          }
        }
        if (isNew && state.waitBubbleOn && state.bubbleOn) {
          showWaitBubble(next);
          pinnedOpen = true;
          flashBubble(0);
          scheduleWaitAutoClose(next);
        } else if (isNew && state.waitBubbleOn && !state.bubbleOn) {
          showWaitNotice(next);
          scheduleWaitAutoClose(next);
        } else if (displayedWait && !dismissedWaitIds.has(displayedWait.id) && state.waitBubbleOn && state.bubbleOn) {
          showWaitBubble(next);
          pinnedOpen = true;
          flashBubble(0);
          scheduleWaitAutoClose(next);
        }
      } else if (!next && lastWaitKey) {
        displayedWait = null;
        if (waitAutoCloseTimer) clearTimeout(waitAutoCloseTimer);
        waitAutoCloseTimer = null;
        if (noticeMode === 'wait') closeNoticeCard();
        if (bubbleWaitEl.style.display !== 'none' || waitTemplateActive) {
          setBubbleMode('quota');
          if (!pinnedOpen) closeBubbleVisual();
        }
      }
      lastWaitKey = nextKey;
    }
    function startTurnEvent(ev, q) {
      const sid = ev && ev.sessionId ? ev.sessionId : (activeSessionId || 'legacy');
      getMeter(sid).beginTurn(q || currentHostQuota);
    }
    function finishQuotaRefresh(ok) {
      if (ok === false) quotaRefreshFailedAt = Date.now();
      quotaRefreshOpId = null;
      if (quotaRefreshTimer) clearTimeout(quotaRefreshTimer);
      quotaRefreshTimer = null;
      readTelemetry();
    }
    function requestQuotaRefresh() {
      if (quotaRefreshOpId) return;
      const op = queueOp('quota.refresh', {});
      quotaRefreshOpId = op.id;
      tagEl.textContent = '↻';
      if (quotaRefreshTimer) clearTimeout(quotaRefreshTimer);
      quotaRefreshTimer = setTimeout(() => finishQuotaRefresh(false), 5000);
    }
    function handleTurnDone(ev, q) {
      const nowMs = Date.now();
      const sid = ev && ev.sessionId ? ev.sessionId : (activeSessionId || 'legacy');
      const key = (ev && ev.key) || (sid + '@' + nowMs);
      if (window.__hajimi_last_done_key__ === key) return false;
      const recentRaw = parseJson(readLocal(NOTIFY_KEY), []);
      const recent = Array.isArray(recentRaw) ? recentRaw : [];
      if (recent.some((item) => item && item.key === key)) return false;
      window.__hajimi_last_done_key__ = key;
      window.__hajimi_last_done_ts__ = nowMs;
      recent.unshift({ key, ts: nowMs });
      writeLocal(NOTIFY_KEY, JSON.stringify(recent.filter((item) => item && nowMs - Number(item.ts || 0) < 10 * 60 * 1000).slice(0, 32)));
      const meter = getMeter(sid);
      const result = meter.complete(q, state.turnAutoCloseSec);
      addRecord({
        ts: nowMs,
        spent5h: result.recordSpent,
        spendKnown: result.spendKnown,
        remWeekly: q.remainingPct || '--%',
        rem5h: q.fiveHourPct || '--%',
        sessionId: sid,
        turnKey: key,
        model: ev && ev.model ? ev.model : (q.model || ''),
        tokens: ev && ev.tokenUsage ? ev.tokenUsage : null,
        modelUsage: ev && ev.modelUsage ? ev.modelUsage : null,
        tokenSteps: ev && ev.tokenSteps ? ev.tokenSteps : 0
      });
      const notify = !ev || ev.notify !== false;
      if (!notify) {
        meter.dismiss();
        return false;
      }
      summarySessionId = sid;
      bubbleSeqIndex = 0;
      pinnedOpen = result.pinned;
      clickStep = 0;
      if (displayedWait && !dismissedWaitIds.has(displayedWait.id) && state.waitBubbleOn) {
        showQuotaOrWait();
      } else {
        const turnCard = state.reminderCards && state.reminderCards.turn;
        const spent = result.spendKnown ? result.recordSpent : (q.fiveHourPct || '--%');
        const vars = {
          spent,
          cost: result.spendKnown ? result.recordSpent : '',
          weekly: q.remainingPct || '--%',
          fivehour: q.fiveHourPct || '--%',
          today: q.usedTodayPct || '--%',
          session: sessionLabel(sid)
        };
        if (state.turnBubbleOn && !state.bubbleOn) {
          // 气泡全局关闭时，本轮消耗提醒退化为居中卡片（含模块/图片渲染）。
          const fallbackText = renderUserText(state.turnSpentTitle || '本轮消耗', bubbleTemplateVars(q, vars)) + ' ' + spent;
          showNoticeCard('turn', turnCard, fallbackText, vars, state.turnAutoCloseSec);
        } else {
          if (turnCard && Array.isArray(turnCard.rows) && turnCard.rows.length) {
            setBubbleMode('template', turnCard, vars);
          } else {
            setBubbleMode('quota');
          }
          if (state.turnBubbleOn) flashBubble(result.ttlMs);
        }
      }
      playTaskEnd();
      readTelemetry();
      return true;
    }


    function fmtDur(ms) {
      const s = Math.max(0, Math.floor(ms / 1000));
      const hh = String(Math.floor(s / 3600)).padStart(2, '0');
      const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      return \`\${hh}:\${mm}:\${ss}\`;
    }

    // 桌面窗口控件带（Electron titleBarOverlay）不进入挂件可移动范围，对齐原版 widgetTopMin。
    function desktopTitlebarBottom() {
      let wco = null;
      try { wco = navigator.windowControlsOverlay; } catch { wco = null; }
      if (!wco || wco.visible === false) return 0;
      try {
        if (typeof wco.getTitlebarAreaRect === 'function') {
          const r = wco.getTitlebarAreaRect();
          if (r && Number.isFinite(r.y) && Number.isFinite(r.height) && r.height > 0) return Math.max(0, Math.round(r.y + r.height));
        }
      } catch {}
      return 44;
    }
    function widgetTopMin() {
      try { return Math.max(0, desktopTitlebarBottom()); } catch { return 0; }
    }
    function isEn() {
      if (state && state.uiLang === 'en') return true;
      if (state && state.uiLang === 'zh') return false;
      return /^en/i.test(String(navigator.language || ''));
    }
    function tr(zh, en) { return isEn() ? en : zh; }
    function applyUiLang() {
      const en = isEn();
      const setTxt = (sel, zh, enText) => { const el = root.querySelector(sel); if (el) el.textContent = en ? enText : zh; };
      const lbls = Array.from(menuEl.querySelectorAll('.hj-lbl'));
      const lblMap = [
        ['角色', 'Role'], ['大小', 'Size'], ['音效', 'Audio'], ['气泡', 'Bubble'],
        ['避滚动', 'Scroll'], ['隐藏☰', 'Hide ☰'], ['位置', 'Snap'], ['更多', 'More']
      ];
      lbls.forEach((el, i) => {
        if (lblMap[i]) {
          el.textContent = en ? lblMap[i][1] : lblMap[i][0];
          el.style.whiteSpace = 'nowrap';
        }
      });
      setTxt('#hj-q-refresh', '🔄 刷新', '🔄 Sync');
      setTxt('#hj-q-pomo', '🍅 番茄', '🍅 25m');
      setTxt('#hj-q-dnd', state.dndMode ? '🔇 已静音' : '🔕 勿扰', state.dndMode ? '🔇 Muted' : '🔕 DND');
      setTxt('#hj-q-share', '📸 战报', '📸 Card');
      const dndBtn = root.querySelector('#hj-q-dnd');
      if (dndBtn) {
        dndBtn.classList.toggle('ghost', !state.dndMode);
        dndBtn.style.background = state.dndMode ? '#dc2626' : '';
      }
      const pomoBtn = root.querySelector('#hj-q-pomo');
      if (pomoBtn) {
        const ft = getFocusTimer();
        const activeFt = Boolean(ft && ft.endAt > Date.now());
        pomoBtn.classList.toggle('ghost', !activeFt);
        pomoBtn.style.background = activeFt ? '#16a34a' : '';
      }
      setTxt('#hj-s-import-role', '导入', 'Import');
      setTxt('#hj-s-sound-panel', '音效/提示设置', 'Sound & Alerts');
      setTxt('#hj-s-audio-panel', '音频管理', 'Audio Clips');
      setTxt('#hj-s-bubble-panel', '语录', 'Quotes');
      setTxt('#hj-s-bubble-editor', '气泡编辑', 'Editor');
      setTxt('#hj-s-snap-panel', '吸附设置', 'Snap');
      setTxt('#hj-s-reset', '重置', 'Reset');
      setTxt('#hj-s-hide', '隐藏(Alt+H)', 'Hide');
      setTxt('#hj-s-res-panel', '资源管理', 'Assets');
      setTxt('#hj-s-diag', '额度与诊断', 'Quota & Diag');
      setTxt('#hj-s-ledger', '- = 哈基米记账 = -', '- = Token Ledger = -');
      setTxt('#hj-s-about', 'v' + (APP.version || '0.2.1') + ' · 关于与检查更新', 'v' + (APP.version || '0.2.1') + ' · About & Updates');
    }

    function applyPos() {
      const w = Math.max(120, Math.min(260, Number(state.width) || 196));
      const idleOp = Math.max(0.2, Math.min(1, (Number(state.idleOpacity ?? 100) || 100) / 100));
      root.style.setProperty('--hj-idle-opacity', String(idleOp));
      const fallbackH = Math.round(w * 1.12);
      img.style.width = w + 'px';
      img.style.maxHeight = fallbackH + 'px';
      const rect = img.getBoundingClientRect();
      const renderedH = rect.height > 0 ? Math.round(rect.height) : fallbackH;
      const base = Math.ceil(w / 0.5945);
      root.style.setProperty('--hj-img-w', w + 'px');
      root.style.setProperty('--hj-img-h', renderedH + 'px');

      const maxRight = Math.max(0, window.innerWidth - base);
      const maxBottom = Math.max(0, window.innerHeight - base - widgetTopMin());
      state.right = clampNumber(state.right, 0, maxRight, 0);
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
      root.setAttribute('aria-hidden', state.hidden ? 'true' : 'false');

      const isTopHalf = state.bottom > window.innerHeight / 2;
      root.classList.toggle('top-half', isTopHalf);
      sSize.value = String(w);
      sSizeN.value = String(w);
      sBubble.checked = Boolean(state.bubbleOn);
      sSb.checked = Boolean(state.avoidScrollbar);
      sSbw.value = String(state.scrollbarWidth ?? 17);
      sHideB.checked = Boolean(state.hideBurger);
      applyUiLang();
    }
    function randomMarqueeMs() {
      return Math.round(1500 + Math.random() * 3000);
    }
    function flashBubble(ms = BUBBLE_MS) {
      if (!state.bubbleOn) return;
      menuEl.classList.remove('open');
      if (bubbleSwapTimer) { clearTimeout(bubbleSwapTimer); bubbleSwapTimer = null; }
      thought.classList.remove('swapping', 'swap-in');
      thought.classList.add('open');
      bigEl.style.animationDuration = randomMarqueeMs() + 'ms';
      clearTimeout(autoHideTimer);
      if (ms > 0 && !pinnedOpen) {
        autoHideTimer = setTimeout(() => {
          autoHideTimer = null;
          if (!pinnedOpen) closeBubbleVisual();
        }, ms);
      }
    }
    // Bubble open/swap behavior: opening plays the SVG shape pop; swapping
    // content while the bubble is already visible only crossfades the text layer.
    function sceneOpen(renderFn, ms = BUBBLE_MS, opts = {}) {
      if (!state.bubbleOn) return;
      menuEl.classList.remove('open');
      const wasOpen = thought.classList.contains('open');
      if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
      if (bubbleSwapTimer) { clearTimeout(bubbleSwapTimer); bubbleSwapTimer = null; }
      const finish = () => {
        renderFn();
        thought.classList.remove('swapping');
        thought.classList.add('open');
        bigEl.style.animationDuration = randomMarqueeMs() + 'ms';
        if (wasOpen && opts.swap) {
          thought.classList.add('swap-in');
          bubbleSwapTimer = setTimeout(() => {
            bubbleSwapTimer = null;
            thought.classList.remove('swap-in');
          }, 180);
        }
        if (ms > 0 && !pinnedOpen) {
          autoHideTimer = setTimeout(() => {
            autoHideTimer = null;
            if (!pinnedOpen) closeBubbleVisual();
          }, ms);
        }
      };
      if (wasOpen && opts.swap) {
        thought.classList.remove('swap-in');
        thought.classList.add('swapping');
        bubbleSwapTimer = setTimeout(() => {
          bubbleSwapTimer = null;
          finish();
        }, 120);
      } else {
        finish();
      }
    }

    function renderUserText(template, vars) {
      return String(template || '').replace(/\\{(\\w+)\\}/g, (match, key) => (
        Object.prototype.hasOwnProperty.call(vars || {}, key) && vars[key] != null ? String(vars[key]) : match
      ));
    }
    function fmtResetShort(ms) {
      const resetMs = Number(ms) || 0;
      if (!resetMs) return '';
      const diff = resetMs - Date.now();
      if (diff <= 0) return '即将';
      const totalMin = Math.floor(diff / 60000);
      const d = Math.floor(totalMin / 1440);
      const h = Math.floor((totalMin % 1440) / 60);
      const m = totalMin % 60;
      if (d > 0) return d + '天' + (h > 0 ? h + 'h' : '');
      if (h > 0) return h + 'h' + (m > 0 ? m + 'm' : '');
      return Math.max(1, m) + 'm';
    }
    function fmtResetCompact(ms) {
      const resetMs = Number(ms) || 0;
      if (!resetMs) return '';
      const diff = resetMs - Date.now();
      if (diff <= 0) return '即将重置';
      const totalMin = Math.floor(diff / 60000);
      const d = Math.floor(totalMin / 1440);
      const h = Math.floor((totalMin % 1440) / 60);
      const m = totalMin % 60;
      if (d > 0) return d + '天' + (h > 0 ? h + '小时' : '');
      if (h > 0) return h + '小时' + (m > 0 ? m + '分' : '');
      return Math.max(1, m) + '分钟';
    }
    const FOCUS_KEY = 'hajimi_focus_timer_v1';
    function getFocusTimer() {
      try {
        const raw = JSON.parse(readLocal(FOCUS_KEY) || 'null');
        if (!raw || !Number(raw.endAt)) return null;
        return { endAt: Number(raw.endAt), mins: Number(raw.mins) || 25, label: String(raw.label || '专注'), loop: Boolean(raw.loop) };
      } catch { return null; }
    }
    function setFocusTimer(mins, label, loop) {
      if (!mins) {
        writeLocal(FOCUS_KEY, '');
        return null;
      }
      const t = { endAt: Date.now() + mins * 60000, mins, label: label || '专注', loop: Boolean(loop) };
      writeLocal(FOCUS_KEY, JSON.stringify(t));
      return t;
    }
    function checkFocusTimer() {
      const ft = getFocusTimer();
      if (!ft || Date.now() < ft.endAt) return;
      if (ft.loop) {
        setFocusTimer(ft.mins, ft.label, true);
      } else {
        setFocusTimer(0);
      }
      const msg = ft.label === '喝水'
        ? '💧 已经过去 ' + ft.mins + ' 分钟啦，快起来喝口水伸个懒腰吧 🐾'
        : '🍅 专注 ' + ft.mins + ' 分钟完成！起来活动一下眼睛和脖子吧 ✨';
      if (state.doneSound) playTaskEnd('meow', state.doneVolumeFollow ? state.volume : state.doneVolume);
      if (state.bubbleOn) {
        sceneOpen(() => setBubbleMode('quote', msg), 9000);
      }
    }
    const TODO_KEY = 'hajimi_todos_v1';
    function getTodos() {
      try {
        const arr = JSON.parse(readLocal(TODO_KEY) || '[]');
        return Array.isArray(arr) ? arr.filter((x) => x && typeof x.text === 'string').slice(0, 30) : [];
      } catch { return []; }
    }
    function saveTodos(list, syncToHost = true) {
      const clean = (Array.isArray(list) ? list : []).slice(0, 30);
      writeLocal(TODO_KEY, JSON.stringify(clean));
      if (syncToHost) queueOp('todos.save', { todos: clean });
    }
    const PET_KEY = 'hajimi_pet_stats_v1';
    function getPetStats() {
      const today = new Date().toISOString().slice(0, 10);
      try {
        const raw = JSON.parse(readLocal(PET_KEY) || '{}');
        const total = Math.max(0, Number(raw.total) || 0);
        const dayCount = raw.day === today ? Math.max(0, Number(raw.today) || 0) : 0;
        return { day: today, today: dayCount, total };
      } catch {
        return { day: today, today: 0, total: 0 };
      }
    }
    function recordPetClick() {
      const cur = getPetStats();
      cur.today += 1;
      cur.total += 1;
      writeLocal(PET_KEY, JSON.stringify(cur));
      return cur;
    }
    function calcDailyBudget(q) {
      const rem = typeof q?.remainingRaw === 'number' ? q.remainingRaw : null;
      const resetMs = Number(q?.weeklyResetMs) || 0;
      if (rem == null || !resetMs || resetMs <= Date.now()) return null;
      const daysLeft = Math.max(0.01, (resetMs - Date.now()) / 86400000);
      const daily = Math.min(rem, rem / Math.max(1, daysLeft));
      const usedToday = typeof q?.usedTodayRaw === 'number' ? q.usedTodayRaw : 0;
      let tag = tr('健康', 'Healthy');
      let color = '#2563eb';
      let bg = '#eff6ff';
      if (daysLeft >= 1 && usedToday > daily * 1.15 && usedToday >= 3) {
        tag = tr('偏快', 'Fast'); color = '#b45309'; bg = '#fef3c7';
      } else if (daily < 8) {
        tag = tr('省着用', 'Conserve'); color = '#b91c1c'; bg = '#fee2e2';
      } else if (daily >= 25) {
        tag = tr('宽裕', 'Generous'); color = '#15803d'; bg = '#dcfce7';
      }
      return { daily, dailyText: daily.toFixed(1) + tr('%/天', '%/day'), daysLeft, tag, color, bg };
    }
    function bubbleTemplateVars(q, extra) {
      const pct = (value) => value || '--%';
      const budget = calcDailyBudget(q);
      const pet = getPetStats();
      const openTodos = getTodos().filter((x) => !x.done).length;
      return Object.assign({
        weekly: pct(q.remainingPct),
        weekly_reset: fmtResetCompact(q.weeklyResetMs) || '--',
        third_reset: fmtResetCompact(q.thirdParty && q.thirdParty.resetMs) || '--',
        daily_budget: budget ? budget.dailyText : '--',
        pet_today: String(pet.today),
        pet_total: String(pet.total),
        todo_count: String(openTodos),
        today: pct(q.usedTodayPct),
        fivehour: pct(q.fiveHourPct),
        quota: pct(q.remainingPct),
        spent: '',
        threshold: '',
        session: sessionLabel(activeSessionId)
      }, extra || {});
    }
    function checkAlerts(q) {
      if (!state.alertOn || displayedWait) return;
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
      if (!weeklyDue && !todayDue) return;
      if (weeklyDue) alertedWeekly = true;
      if (todayDue) alertedToday = true;

      let message = '';
      if (weeklyDue) {
        message = renderUserText(state.alertWeeklyText, bubbleTemplateVars(q, {
          threshold: state.alertWeeklyLow + '%'
        }));
      }
      if (todayDue) {
        if (message) message += '；';
        message += renderUserText(state.alertTodayText, bubbleTemplateVars(q, {
          threshold: state.alertTodayHigh + '%'
        }));
      }
      const alertCard = state.reminderCards && state.reminderCards.alert;
      const cardVars = bubbleTemplateVars(q, {
        threshold: weeklyDue ? state.alertWeeklyLow + '%' : state.alertTodayHigh + '%',
        weeklyThreshold: state.alertWeeklyLow + '%',
        todayThreshold: state.alertTodayHigh + '%'
      });
      if (!state.bubbleOn) {
        // 气泡全局关闭时额度预警退化为居中卡片。
        showNoticeCard('alert', alertCard, message, cardVars, state.alertAutoCloseSec);
        return;
      }
      if (alertCard && Array.isArray(alertCard.rows) && alertCard.rows.length) {
        setBubbleMode('template', alertCard, cardVars);
      } else {
        setBubbleMode('quote', message);
      }
      flashBubble(Math.max(0, Number(state.alertAutoCloseSec) || 0) * 1000);
    }

    let bigAnimFrame = null;
    let bigAnimTimer = null;
    let bigShown = null;
    let bigAnimTarget = null;
    function parsePctText(text) {
      const match = /^(-?\\d+(?:\\.\\d+)?)%$/.exec(String(text || '').trim());
      return match ? Number(match[1]) : null;
    }
    function setBigText(nextText, allowAnimate) {
      const next = parsePctText(nextText);
      const from = bigShown;
      if (allowAnimate && next !== null && next === bigAnimTarget && (bigAnimTimer || bigAnimFrame)) {
        return;
      }
      if (!allowAnimate || next === null || from === null || Math.abs(from - next) < 0.005) {
        if (bigAnimTimer) clearTimeout(bigAnimTimer);
        bigAnimTimer = null;
        if (bigAnimFrame) cancelAnimationFrame(bigAnimFrame);
        bigAnimFrame = null;
        bigAnimTarget = null;
        bigShown = next;
        if (bigEl.textContent !== nextText) bigEl.textContent = nextText;
        return;
      }
      if (bigAnimTimer) clearTimeout(bigAnimTimer);
      bigAnimTarget = next;
      bigAnimTimer = setTimeout(() => {
        bigAnimTimer = null;
        if (bigAnimFrame) cancelAnimationFrame(bigAnimFrame);
        const startShown = bigShown === null ? from : bigShown;
        const startedAt = performance.now();
        const duration = 700;
        const step = (ts) => {
          const t = Math.min(1, (ts - startedAt) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          const value = startShown + (next - startShown) * eased;
          bigShown = value;
          bigEl.textContent = value.toFixed(1) + '%';
          if (t < 1) {
            bigAnimFrame = requestAnimationFrame(step);
          } else {
            bigAnimFrame = null;
            bigAnimTarget = null;
            bigShown = next;
            bigEl.textContent = nextText;
          }
        };
        bigAnimFrame = requestAnimationFrame(step);
      }, 300);
    }

    function readTelemetry() {
      try {
        const q = window.__hajimi_quota__ || { remainingPct: '--%', usedTodayPct: '--%', fiveHourPct: '--%', fiveHourResetMs: 0 };
        let meter = getMeter(summarySessionId || activeSessionId || 'legacy');
        let view = meter.view(q);
        if (!view.inSummary && summarySessionId) {
          summarySessionId = '';
          meter = getMeter(activeSessionId || 'legacy');
          view = meter.view(q);
        }
        if (view.inSummary && !summarySessionId) summarySessionId = activeSessionId || 'legacy';
        checkAlerts(q);
        const vars = bubbleTemplateVars(q, { spent: view.big || '' });
        let displayTitle = view.title;
        if (view.title === 'Gemini 周额度') displayTitle = (isEn() && state.bubbleTitle === 'Gemini 周额度') ? 'Gemini Weekly' : renderUserText(state.bubbleTitle, vars);
        else if (view.title === '本次 5h 额度花费') displayTitle = (isEn() && state.turnSpentTitle === '本次 5h 额度花费') ? 'Turn 5h Usage' : renderUserText(state.turnSpentTitle, vars);
        else if (view.title === '本轮已完成 · 5h 剩余') displayTitle = (isEn() && state.turnUnknownTitle === '本轮已完成 · 5h 剩余') ? 'Turn Done · 5h Left' : renderUserText(state.turnUnknownTitle, vars);
        else if (view.title === '5h 已重置 · 当前剩余') displayTitle = (isEn() && state.turnResetTitle === '5h 已重置 · 当前剩余') ? '5h Reset · Left' : renderUserText(state.turnResetTitle, vars);
        titleEl.textContent = displayTitle;
        if (wresetEl) {
          if (!view.inSummary && q.weeklyResetMs && q.weeklyResetMs > Date.now()) {
            wresetEl.textContent = '↻ ' + fmtResetShort(q.weeklyResetMs);
            wresetEl.style.display = '';
          } else {
            wresetEl.style.display = 'none';
            wresetEl.textContent = '';
          }
        }
        setBigText(view.big, !view.inSummary && thought.classList.contains('open'));
        const subTpl = view.inSummary
          ? ((isEn() && state.turnSubTemplate === '周剩余 {weekly}') ? 'Weekly {weekly}' : state.turnSubTemplate)
          : ((isEn() && state.quotaSubTemplate === '今日已用 {today}') ? 'Today {today}' : state.quotaSubTemplate);
        subEl.textContent = renderUserText(subTpl, vars);
        if (q.thirdParty && q.thirdParty.remainingPct) {
          thirdEl.style.display = '';
          thirdEl.textContent = tr('第三方周 ', '3P ') + q.thirdParty.remainingPct;
        } else {
          thirdEl.style.display = 'none';
          thirdEl.textContent = '';
        }
        const statusRowEl = tagEl ? tagEl.parentElement : null;
        if (statusRowEl) {
          const f5 = typeof q.fiveHourRaw === 'number' ? q.fiveHourRaw : null;
          statusRowEl.classList.toggle('low', f5 != null && f5 < 20);
          statusRowEl.classList.toggle('warn', f5 != null && f5 >= 20 && f5 < 50);
        }
        tagEl.textContent = quotaRefreshOpId ? '↻' : (Date.now() - quotaRefreshFailedAt < 6000 ? '!' : '5h');
        if (q.fiveHourResetMs) {
          const left = q.fiveHourResetMs - Date.now();
          const cd = left > 0 ? fmtDur(left) : '已恢复';
          // Live/cache can flap while the network recovers; never append a source suffix
          // here or the row visibly jumps. Source stays in the tooltip and diagnostics.
          timerEl.textContent = (q.fiveHourPct || '--%') + ' · ' + cd;
        } else {
          timerEl.textContent = q.fiveHourPct || '--%';
        }
        const isThinking = Boolean(hostDiag && hostDiag.activeTurn) && !thought.classList.contains('open') && !menuEl.classList.contains('open');
        root.classList.toggle('thinking', isThinking);
        if (moodEl) {
          const panelOpen = thought.classList.contains('open') || menuEl.classList.contains('open');
          const f5 = typeof q.fiveHourRaw === 'number' ? q.fiveHourRaw : null;
          const fw = typeof q.remainingRaw === 'number' ? q.remainingRaw : null;
          let mood = '';
          if (state.moodAutoSwitch !== false && !panelOpen && !isThinking) {
            if ((f5 != null && f5 < 20) || (fw != null && fw < 20)) mood = 'low';
            else if (fw != null && fw >= 99.5 && (f5 == null || f5 >= 99.5)) mood = 'full';
          }
          if (mood) {
            root.dataset.mood = mood;
            moodEl.textContent = mood === 'low' ? '💢' : '✨';
          } else {
            delete root.dataset.mood;
            moodEl.textContent = '';
          }
        }
        checkFocusTimer();
        const sourceLabel = q.fiveHourSource === 'live' ? '实时' : (q.fiveHourSource === 'cache' ? '缓存' : '无数据');
        ovalEl.title = '账号 ' + (q.accountLabel || '--') + ' · 模型 ' + (q.modelLabel || '自动') + ' · 5h ' + sourceLabel + (q.warnings && q.warnings.length ? ' · ' + q.warnings[0] : '');
        if (bubbleTemplateItem && bubbleCustomEl.style.display !== 'none') renderTemplateCard(bubbleTemplateItem, false, bubbleTemplateExtraVars);
      } catch {}
    }

    window.__hajimi_telemetry_timer__ = setInterval(readTelemetry, 1000);
    readTelemetry();

    function buildLiveQuotePool() {
      const q = window.__hajimi_quota__ || {};
      const out = [];
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const todayTurns = (recordsState || []).filter((r) => r && Number(r.ts) >= dayStart.getTime()).length;
      const b = calcDailyBudget(q);
      if (b && q.remainingPct && q.remainingPct !== '--%') {
        out.push('周额度还剩 ' + q.remainingPct + '，建议每天 ' + b.dailyText + '，节奏' + b.tag + ' ✨');
      }
      if (todayTurns > 0 && q.usedTodayPct && q.usedTodayPct !== '--%') {
        out.push('今天已陪你完成 ' + todayTurns + ' 轮对话，今日已用 ' + q.usedTodayPct + ' 🐾');
      }
      if (q.weeklyResetMs && q.weeklyResetMs > Date.now()) {
        out.push('距离周额度满血复活还有 ' + fmtResetCompact(q.weeklyResetMs) + '～');
      }
      const pet = getPetStats();
      if (pet.today >= 3) {
        out.push('今天已经被你摸了 ' + pet.today + ' 次头啦，累计 ' + pet.total + ' 次 🐾');
      }
      const pendingTodos = getTodos().filter((x) => !x.done);
      if (pendingTodos.length > 0) {
        out.push('小本本里还有 ' + pendingTodos.length + ' 条待办没做完哦：' + pendingTodos[0].text.slice(0, 18) + ' 📝');
      }
      return out;
    }
    function pickQuote() {
      const base = state.quotes && state.quotes.length ? state.quotes : defQuotes;
      const live = buildLiveQuotePool();
      const arr = live.length ? base.concat(live) : base;
      if (arr.length === 1) return arr[0];
      let idx = Math.floor(Math.random() * arr.length);
      if (idx === lastQuoteIdx) idx = (idx + 1) % arr.length;
      lastQuoteIdx = idx;
      return arr[idx];
    }
    const lastWeightedChoice = {};
    let templateSessionCache = {};
    let bubbleTemplateExtraVars = null;
    let waitTemplateActive = false;
    function chooseWeighted(list, key, moduleId) {
      if (!Array.isArray(list) || !list.length) return '';
      const total = list.reduce((sum, item) => sum + Math.max(1, Number(item.weight) || 1), 0);
      let roll = Math.random() * total;
      let chosen = list[0];
      for (const item of list) {
        roll -= Math.max(1, Number(item.weight) || 1);
        if (roll <= 0) { chosen = item; break; }
      }
      let value = chosen?.[key] || '';
      if (list.length > 1 && value && lastWeightedChoice[moduleId] === value) {
        const alternatives = list.filter((item) => item?.[key] && item[key] !== value);
        if (alternatives.length) value = alternatives[Math.floor(Math.random() * alternatives.length)][key];
      }
      if (value) lastWeightedChoice[moduleId] = value;
      return value;
    }
    function bubbleImageResources() {
      return resourcesIndex.filter((r) => r.kind === 'bubble');
    }
    function templateText(mod, extra) {
      const q = currentHostQuota || {};
      const lastTokens = recordsState[0] && recordsState[0].tokens;
      const vals = bubbleTemplateVars(q, Object.assign({
        session: sessionLabel(activeSessionId),
        tokens: lastTokens && Number.isFinite(Number(lastTokens.total)) ? formatTokens(lastTokens.total) : '--'
      }, extra || {}));
      switch (mod.type) {
        case 'text':
        case 'link': return renderUserText(mod.text || (mod.type === 'link' ? mod.href : ''), vals);
        case 'randomQuote': return pickQuote();
        case 'randomText': return renderUserText(chooseWeighted(mod.randomText, 'text', mod.id), vals);
        case 'quota': return q.remainingPct || '--%';
        case 'fivehour': return q.fiveHourPct || '--%';
        case 'today': return q.usedTodayPct || '--%';
        case 'session': return sessionLabel(activeSessionId);
        case 'tokens': {
          const rec = recordsState[0];
          const tokens = rec && rec.tokens;
          return tokens && Number.isFinite(Number(tokens.total)) ? formatTokens(tokens.total) : '--';
        }
        default: return '';
      }
    }
    function renderTemplateCard(item, fresh, extraVars, targetEl) {
      const container = targetEl || bubbleTemplateEl;
      if (!container) return;
      if (fresh) { templateSessionCache = {}; }
      const extra = extraVars !== undefined ? extraVars : bubbleTemplateExtraVars;
      container.innerHTML = '';
      if (!item || !Array.isArray(item.rows)) return;
      for (const row of item.rows.slice(0, 6)) {
        const rowEl = document.createElement('div');
        rowEl.className = 'hj-tpl-row';
        for (const mod of (row.items || []).slice(0, 6)) {
          const wrap = document.createElement('span');
          wrap.className = 'hj-tpl-item';
          wrap.dataset.modId = mod.id;
          if (mod.bgRgb) {
            wrap.classList.add('hj-bgrgb', 'hj-bgrgb-' + mod.bgRgb);
            wrap.style.animationDuration = randomMarqueeMs() + 'ms';
          } else if (mod.bg) {
            wrap.style.background = mod.bg;
          }
          if (mod.type === 'image' || mod.type === 'randomImage') {
            let imageId = mod.imageId || '';
            if (mod.type === 'randomImage') {
              const cacheKey = item.id + ':' + mod.id;
              if (!templateSessionCache[cacheKey]) templateSessionCache[cacheKey] = chooseWeighted(mod.randomImage, 'imageId', mod.id);
              imageId = templateSessionCache[cacheKey];
            }
            if (imageId) {
              const key = 'bubble:' + imageId;
              let uri = assetCache.get(key) || '';
              if (!uri) requestAsset(key);
              if (uri) {
                const image = document.createElement('img');
                image.className = 'hj-tpl-img';
                image.alt = '';
                image.src = uri;
                wrap.appendChild(image);
              } else {
                const placeholder = document.createElement('span');
                placeholder.className = 'hj-tpl-text';
                placeholder.textContent = '[图片]';
                wrap.appendChild(placeholder);
              }
            }
          } else {
            let inner;
            if (mod.type === 'link' && /^https?:\\/\\//i.test(mod.href || '')) {
              inner = document.createElement('a');
              inner.className = 'hj-tpl-text hj-tpl-link';
              inner.href = mod.href;
              inner.target = '_blank';
              inner.rel = 'noopener noreferrer';
              inner.addEventListener('click', (event) => event.stopPropagation());
            } else {
              inner = document.createElement('span');
              inner.className = 'hj-tpl-text';
            }
            if (mod.type === 'randomQuote' || mod.type === 'randomText') {
              const cacheKey = item.id + ':' + mod.id;
              if (!templateSessionCache[cacheKey]) templateSessionCache[cacheKey] = templateText(mod, extra);
              inner.textContent = templateSessionCache[cacheKey];
            } else {
              inner.textContent = templateText(mod, extra);
            }
            if (mod.font) inner.style.fontFamily = mod.font;
            // Module font sizes scale with --hj-u so the
            // bubble text stays proportional when the widget is resized.
            inner.style.fontSize = 'calc(var(--hj-u) * ' + (Math.max(8, Math.min(40, Number(mod.size) || 14)) * 3.112).toFixed(2) + ')';
            inner.style.fontWeight = mod.bold ? '800' : '500';
            inner.style.fontStyle = mod.italic ? 'italic' : 'normal';
            inner.style.textDecoration = mod.underline ? 'underline' : 'none';
            if (mod.rgb) {
              inner.classList.add('hj-rgb', 'hj-rgb-' + mod.rgb);
              inner.style.animationDuration = randomMarqueeMs() + 'ms';
            } else if (mod.color) inner.style.color = mod.color;
            wrap.appendChild(inner);
            if (['text', 'randomQuote', 'randomText', 'link'].includes(mod.type)) {
              const quick = document.createElement('button');
              quick.type = 'button';
              quick.className = 'hj-quick-edit';
              quick.dataset.quickEdit = '1';
              quick.title = '快速编辑';
              quick.setAttribute('aria-label', '快速编辑模块');
              quick.textContent = '✎';
              quick.addEventListener('click', (event) => {
                event.stopPropagation();
                openQuickEditModule(item, mod.id);
              });
              wrap.appendChild(quick);
            }
          }
          rowEl.appendChild(wrap);
        }
        container.appendChild(rowEl);
      }
    }
    // 气泡模式不可用（气泡全局开关关闭）时，提醒退化为居中卡片；仍渲染模块化内容与图片。
    function closeNoticeCard() {
      if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
      noticeMask.classList.remove('open');
      noticeMask.setAttribute('aria-hidden', 'true');
      noticeBody.innerHTML = '';
      noticeMode = '';
    }
    function showNoticeCard(mode, card, text, extraVars, autoCloseSec = 0) {
      if (!noticeMask || !noticeBody) return;
      noticeMode = mode;
      if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
      noticeBody.innerHTML = '';
      if (card && Array.isArray(card.rows) && card.rows.length) {
        renderTemplateCard(card, true, extraVars || null, noticeBody);
      } else {
        const p = document.createElement('div');
        p.className = 'hj-notice-text';
        p.textContent = String(text || '');
        noticeBody.appendChild(p);
      }
      noticeMask.classList.add('open');
      noticeMask.setAttribute('aria-hidden', 'false');
      const sec = Math.max(0, Number(autoCloseSec) || 0);
      if (sec > 0) {
        noticeTimer = setTimeout(() => { closeNoticeCard(); }, sec * 1000);
      }
    }
    function showWaitNotice(wait) {
      const card = state.reminderCards && state.reminderCards.wait;
      const isApproval = wait.kind === 'approval';
      const fallbackText = (isApproval ? '等待你授权' : '需要你回答') + (wait.prompt ? '：' + wait.prompt : '');
      showNoticeCard('wait', card, fallbackText, {
        prompt: wait.prompt || '',
        session: sessionLabel(wait.sessionId || activeSessionId),
        kind: wait.kind || 'question'
      }, 0);
    }
    function bubbleSequence() {
      return Array.isArray(state.bubbleSequence) && state.bubbleSequence.length
        ? state.bubbleSequence : (defState.bubbleSequence || [{ type: 'quota' }]);
    }
    const lastChoicePick = {};
    function pickChoiceOption(item) {
      const options = Array.isArray(item && item.options) ? item.options : [];
      if (!options.length) return { type: 'quota' };
      if (options.length === 1) return options[0];
      let chosen = null;
      for (let tries = 0; tries < 4; tries += 1) {
        const total = options.reduce((sum, opt) => sum + Math.max(1, Number(opt.weight) || 1), 0);
        let roll = Math.random() * total;
        let candidate = options[0];
        for (const opt of options) {
          roll -= Math.max(1, Number(opt.weight) || 1);
          if (roll <= 0) { candidate = opt; break; }
        }
        chosen = candidate;
        if (chosen.id !== lastChoicePick[item.id] || tries === 3) break;
      }
      lastChoicePick[item.id] = chosen.id;
      return chosen;
    }
    function showSequenceItem(item) {
      const target = item && item.type === 'choice' ? pickChoiceOption(item) : item;
      // 对齐原版 bubbleShowSeqNext 的 frameCtx 规则：
      //   选中项有自己的 frameId ⇒ 只用选中项自己的 frameOverride（忽略步骤级）；
      //   选中项没设 frameId 且步骤设了 ⇒ 用步骤 frameId + (选中项 override || 步骤 override)，整份替换不合并；
      //   其它情况 ⇒ 用选中项自己的 frameId / frameOverride。
      let frameId = target && target.frameId;
      let frameOverride = target && target.frameOverride ? target.frameOverride : null;
      if (item && target && item !== target && !target.frameId && item.frameId) {
        frameId = item.frameId;
        frameOverride = target.frameOverride || item.frameOverride || null;
      }
      frameId = frameId || state.bubbleFrameId;
      if (!target || target.type === 'quota') {
        bubbleSeqIndex = Math.max(0, bubbleSeqIndex);
        setBubbleMode('quota', frameOverride ? { frameOverride } : null, null, false, frameId);
      } else {
        setBubbleMode('template', frameOverride ? Object.assign({}, target, { frameOverride }) : target, null, false, frameId);
      }
      readTelemetry();
    }
    function advanceBubbleSequence() {
      if (!state.bubbleOn) return;
      const seq = bubbleSequence();
      const nonQuota = seq.map((item, index) => ({ item, index })).filter((entry) => entry.item && entry.item.type !== 'quota');
      const isOpen = thought.classList.contains('open');
      if (!isOpen) {
        if (!nonQuota.length) {
          bubbleSeqIndex = -1;
          sceneOpen(() => { setBubbleMode('quote', pickQuote()); }, BUBBLE_MS);
          return;
        }
        bubbleSeqIndex = nonQuota[0].index;
        sceneOpen(() => showSequenceItem(nonQuota[0].item), BUBBLE_MS);
        return;
      }
      const quotaIndex = seq.findIndex((item) => item && item.type === 'quota');
      const currentPos = nonQuota.findIndex((entry) => entry.index === bubbleSeqIndex);
      const onPureQuota = bubbleSeqIndex === quotaIndex && bubbleCurrentMode === 'quota';
      const showingQuote = currentPos >= 0 && !onPureQuota && !bubbleWaitShown;
      if (showingQuote && currentPos === nonQuota.length - 1) {
        closeBubbleVisual();
        return;
      }
      const next = showingQuote ? nonQuota[(currentPos + 1) % nonQuota.length] : (nonQuota[0] || null);
      if (!next) {
        bubbleSeqIndex = -1;
        sceneOpen(() => { setBubbleMode('quote', pickQuote()); }, BUBBLE_MS, { swap: true });
        return;
      }
      bubbleSeqIndex = next.index;
      sceneOpen(() => showSequenceItem(next.item), BUBBLE_MS, { swap: true });
    }

    function handleMascotClick() {
      recordPetClick();
      if (displayedWait && (bubbleWaitEl.style.display !== 'none' || waitTemplateActive)) {
        playReleasePress();
        // During a wait prompt the character click only
        // dismisses it when waitCharClose is enabled; it never opens the quota round here.
        if (state.waitCharClose) {
          pinnedOpen = false;
          dismissedWaitIds.add(displayedWait.id);
          closeBubbleVisual();
          setBubbleMode('quota');
        }
        return;
      }
      pinnedOpen = false;
      if (summarySessionId) {
        getMeter(summarySessionId).dismiss();
        summarySessionId = '';
      } else {
        getMeter(activeSessionId || 'legacy').dismiss();
      }
      if (displayedWait) dismissedWaitIds.add(displayedWait.id);
      playReleasePress();
      requestQuotaRefresh();
      if (!state.bubbleOn) return;
      const seq = bubbleSequence();
      const quotaIndex = seq.findIndex((item) => item && item.type === 'quota');
      // While the first quota item is already visible,
      // a click on the character only renews the TTL (no re-pop, no content switch).
      if (thought.classList.contains('open') && !bubbleSwapTimer && bubbleCurrentMode === 'quota' && bubbleSeqIndex === quotaIndex) {
        flashBubble(BUBBLE_MS);
        return;
      }
      bubbleSeqIndex = quotaIndex >= 0 ? quotaIndex : -1;
      const quotaStep = quotaIndex >= 0 ? seq[quotaIndex] : null;
      const quotaFrame = (quotaStep && quotaStep.frameId) || state.bubbleFrameId;
      const quotaOverride = quotaStep && quotaStep.frameOverride ? quotaStep.frameOverride : null;
      const swap = thought.classList.contains('open');
      sceneOpen(() => {
        setBubbleMode('quota', quotaOverride ? { frameOverride: quotaOverride } : null, null, false, quotaFrame);
        readTelemetry();
      }, BUBBLE_MS, { swap });
    }

    ovalEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!state.bubbleOn) return;
      if (displayedWait && (bubbleWaitEl.style.display !== 'none' || waitTemplateActive)) {
        dismissedWaitIds.add(displayedWait.id);
        pinnedOpen = false;
        closeBubbleVisual();
        return;
      }
      pinnedOpen = false;
      if (summarySessionId) {
        getMeter(summarySessionId).dismiss();
        summarySessionId = '';
      } else {
        getMeter(activeSessionId || 'legacy').dismiss();
      }
      advanceBubbleSequence();
    });
    ovalEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        ovalEl.click();
      }
    });
    stage.addEventListener('keydown', (e) => {
      if (e.target === stage && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleMascotClick();
      }
    });

    let dragging = false, moved = false, startX = 0, startY = 0, startRight = 0, startBottom = 0;
    const SQUISH = 'scaleY(0.88) scaleX(1.05)';
    let pressVisualStartedAt = 0;
    let longPressTimer = null;
    let longPressFired = false;
    function getSnapDistances() {
      if (state.snapMode === 'ratio') {
        return {
          right: window.innerWidth * state.snapRightRatio,
          left: window.innerWidth * state.snapLeftRatio,
          bottom: window.innerHeight * state.snapBottomRatio,
          top: window.innerHeight * state.snapTopRatio
        };
      }
      return {
        right: Math.max(0, Number(state.snapRight) || 0),
        left: Math.max(0, Number(state.snapLeft) || 0),
        bottom: Math.max(0, Number(state.snapBottom) || 0),
        top: Math.max(0, Number(state.snapTop) || 0)
      };
    }
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target === burgerBtn) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startRight = state.right;
      startBottom = state.bottom;
      try { stage.setPointerCapture(e.pointerId); } catch {}
      pressVisualStartedAt = performance.now();
      bodyEl.style.transform = SQUISH;
      curPressA = playPress(0);
      longPressFired = false;
      if (longPressTimer) clearTimeout(longPressTimer);
      if (e.pointerType !== 'mouse') {
        longPressTimer = setTimeout(() => {
          if (!dragging || moved) return;
          longPressFired = true;
          dragging = false;
          bodyEl.style.transform = 'scaleY(1) scaleX(1)';
          try { stage.releasePointerCapture(e.pointerId); } catch {}
          menuEl.classList.remove('open');
          toggleMenu();
        }, 1500);
      }
    });
    stage.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        if (longPressTimer) clearTimeout(longPressTimer);
        if (!moved) bodyEl.style.transform = 'scaleY(1) scaleX(1)';
        moved = true;
      }
      if (!moved) return;
      const curW = Math.max(120, Math.min(260, Number(state.width) || 196));
      const curBase = Math.ceil(curW / 0.5945);
      const maxRight = Math.max(0, window.innerWidth - curBase);
      const maxBottom = Math.max(0, window.innerHeight - curBase - widgetTopMin());
      let nextRight = Math.max(0, Math.min(maxRight, startRight - dx));
      let nextBottom = Math.max(0, Math.min(maxBottom, startBottom - dy));
      if (state.snapOn) {
        const sd = getSnapDistances();
        const sR = sd.right, sL = sd.left, sB = sd.bottom, sT = sd.top;
        if (sR > 0 && nextRight < sR) nextRight = 0;
        else if (sL > 0 && nextRight > maxRight - sL) nextRight = maxRight;
        if (sB > 0 && nextBottom < Math.min(sB, 42)) nextBottom = 0;
        else if (sT > 0 && nextBottom > maxBottom - sT) nextBottom = maxBottom;
      }
      state.right = nextRight;
      state.bottom = nextBottom;
      applyPos();
    });
    stage.addEventListener('pointerup', (e) => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
      if (longPressFired) {
        longPressFired = false;
        return;
      }
      if (!dragging) return;
      dragging = false;
      if (!moved && performance.now() - pressVisualStartedAt < 32) {
        const previous = bodyEl.style.transition;
        bodyEl.style.transition = 'none';
        bodyEl.style.transform = SQUISH;
        void bodyEl.offsetWidth;
        bodyEl.style.transition = previous;
      }
      bodyEl.style.transform = 'scaleY(1) scaleX(1)';
      try { stage.releasePointerCapture(e.pointerId); } catch {}
      if (moved) {
        const curW = Math.max(120, Math.min(260, Number(state.width) || 196));
        const curBase = Math.ceil(curW / 0.5945);
        const maxRight = Math.max(0, window.innerWidth - curBase);
        const maxBottom = Math.max(0, window.innerHeight - curBase - widgetTopMin());
        if (state.snapOn) {
          const sd = getSnapDistances();
          const sR = sd.right, sL = sd.left, sB = sd.bottom, sT = sd.top;
          if (sR > 0 || sL > 0) {
            state.right = state.right > maxRight / 2 ? (sL > 0 ? maxRight : state.right) : (sR > 0 ? 0 : state.right);
          }
          if (sB > 0 && state.bottom <= sB) state.bottom = 0;
          else if (sT > 0 && state.bottom >= maxBottom - sT) state.bottom = maxBottom;
          root.classList.add('snapping');
          applyPos();
          setTimeout(() => root.classList.remove('snapping'), 180);
        }
        save();
      } else {
        handleMascotClick();
      }
    });
    stage.addEventListener('pointercancel', () => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
      longPressFired = false;
      dragging = false;
      bodyEl.style.transform = 'scaleY(1) scaleX(1)';
    });

    let modalReturnFocus = null;
    let diagnosticsLiveRefresh = null;
    let ledgerArchiveListener = null;
    let ledgerSummaryListener = null;
    let archiveExportListener = null;
    function modalFocus() {
      const modal = modalMask.querySelector('.hj-modal');
      if (modal) modal.focus();
    }
    function closeModal() {
      if (!modalMask.classList.contains('open')) return;
      modalMask.classList.remove('open');
      modalMask.setAttribute('aria-hidden', 'true');
      openModalRefresh = null;
      diagnosticsLiveRefresh = null;
      ledgerArchiveListener = null;
      ledgerSummaryListener = null;
      archiveExportListener = null;
      const target = modalReturnFocus;
      modalReturnFocus = null;
      if (target && typeof target.focus === 'function' && document.contains(target)) {
        try { target.focus(); } catch {}
      }
    }
    function prepareModal(title) {
      menuEl.classList.remove('open');
      burgerBtn.setAttribute('aria-expanded', 'false');
      modalTitle.textContent = title;
      modalBd.innerHTML = '';
      modalFt.innerHTML = '';
      modalFt.style.display = 'none';
      openModalRefresh = null;
      diagnosticsLiveRefresh = null;
      ledgerArchiveListener = null;
      ledgerSummaryListener = null;
      archiveExportListener = null;
      modalReturnFocus = document.activeElement;
      modalMask.classList.add('open');
      modalMask.setAttribute('aria-hidden', 'false');
    }
    function openModal(title, renderFn) {
      prepareModal(title);
      renderFn(modalBd);
      modalFocus();
    }
    function openDraftModal(options) {
      let draft = cloneJson(options.initial);
      const draw = () => {
        if (!modalMask.classList.contains('open')) prepareModal(options.title);
        modalBd.innerHTML = '';
        modalFt.innerHTML = '';
        options.render(modalBd, draft, draw);
        modalFt.style.display = 'flex';
        modalFt.innerHTML = '<button class="hj-mbtn ghost" id="hj-draft-default">恢复默认</button><span class="hj-spacer"></span><button class="hj-mbtn ghost" id="hj-draft-cancel">取消</button><button class="hj-mbtn" id="hj-draft-save">保存</button>';
        modalFt.querySelector('#hj-draft-default').onclick = () => {
          draft = cloneJson(options.defaults);
          draw();
        };
        modalFt.querySelector('#hj-draft-cancel').onclick = closeModal;
        modalFt.querySelector('#hj-draft-save').onclick = () => {
          options.commit(draft);
          closeModal();
        };
        modalFocus();
      };
      draw();
    }
    modalMask.querySelector('#hj-modal-close').addEventListener('click', closeModal);
    modalMask.addEventListener('pointerdown', (e) => { if (e.target === modalMask) closeModal(); });
    modalMask.addEventListener('keydown', (e) => {
      if (!modalMask.classList.contains('open')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = Array.from(modalMask.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter((el) => !el.disabled && el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === modalMask.querySelector('.hj-modal'))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });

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
    function recordKey(r) {
      return (r && (r.turnKey || r.opId)) || '';
    }
    function newId(prefix) {
      return prefix + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }
    function maskAccount(label) {
      const s = String(label || '');
      if (!s || s === '默认账号' || s === 'auto') return s || '默认账号';
      const at = s.indexOf('@');
      if (at > 1) return s.slice(0, Math.min(2, at)) + '***' + s.slice(at);
      if (s.length <= 4) return s[0] + '***';
      return s.slice(0, 2) + '***' + s.slice(-2);
    }
    function maskEmails(text) {
      return String(text || '').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, (match) => maskAccount(match));
    }
    function recordTokens(r) {
      if (r && r.tokens) return r.tokens;
      if (r && r.modelUsage) {
        const sum = { input: 0, cache: 0, output: 0, total: 0 };
        for (const item of Object.values(r.modelUsage)) {
          for (const key of ['input', 'cache', 'output', 'total']) sum[key] += Number(item?.tokens?.[key]) || 0;
        }
        return sum;
      }
      return null;
    }
    function formatMoney(value, settings) {
      // All estimates are settled in CNY; USD unit prices are converted by usdRate.
      return '¥' + Number(value || 0).toFixed(4);
    }
    function priceForModel(model, settings) {
      const table = settings && settings.modelPrices && typeof settings.modelPrices === 'object' ? settings.modelPrices : {};
      const mp = model && table[model];
      if (mp && typeof mp === 'object') {
        return {
          input: Number(mp.input) || 0,
          cache: Number(mp.cache) || 0,
          output: Number(mp.output) || 0,
          currency: String(mp.currency || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CNY',
        };
      }
      return {
        input: Number(settings && settings.priceInput) || 0,
        cache: Number(settings && settings.priceCache) || 0,
        output: Number(settings && settings.priceOutput) || 0,
        currency: String((settings && settings.priceCurrency) || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CNY',
      };
    }
    function estimateTokenCost(tokens, model, settings) {
      if (!tokens || !settings) return 0;
      const p = priceForModel(model, settings);
      const raw = (Number(tokens.input) || 0) / 1e6 * p.input +
        (Number(tokens.cache) || 0) / 1e6 * p.cache +
        (Number(tokens.output) || 0) / 1e6 * p.output;
      const rate = p.currency === 'USD' ? (Number(settings.usdRate) || 7.2) : 1;
      return raw * rate;
    }
    function estimateCost(r, settings) {
      if (!settings || !settings.costEstimateOn) return null;
      if (r && r.modelUsage && Object.keys(r.modelUsage).length) {
        let total = 0;
        for (const [model, usage] of Object.entries(r.modelUsage)) {
          total += estimateTokenCost(usage && usage.tokens, model, settings);
        }
        return total;
      }
      const t = recordTokens(r);
      if (!t) return null;
      return estimateTokenCost(t, r && r.model, settings);
    }
    function diagnosticsLiveHtml(q) {
      const quote = q || {};
      const warn = Array.isArray(quote.warnings) && quote.warnings.length
        ? '<div class="hj-warn">' + quote.warnings.map((w) => escHtml(maskEmails(w))).join('<br>') + '</div>' : '';
      return '<div style="font-size:11.5px;color:#475569;line-height:1.7;">' +
        '账号：' + escHtml(maskAccount(quote.accountLabel || quote.account || '--')) +
        ' · 周：' + escHtml(quote.remainingPct || '--%') +
        ' · 第三方周：' + escHtml(quote.thirdParty?.remainingPct || '--%') +
        ' · 5h：' + escHtml(quote.fiveHourPct || '--%') + ' / ' + escHtml(sourceLabel(quote.fiveHourSource)) + '<br/>' +
        '模型：' + escHtml(quote.modelLabel || quote.model || '自动') +
        ' · 新近度：周 ' + escHtml(formatAge(quote.freshness ? quote.freshness.weeklyAgeMs : null)) +
        ' / 5h ' + escHtml(formatAge(quote.freshness ? quote.freshness.fiveHourAgeMs : null)) +
        ' / 第三方 ' + escHtml(formatAge(quote.freshness ? quote.freshness.thirdPartyAgeMs : null)) + '<br/>' +
        '实时检查：' + escHtml(maskEmails(quote.liveError || '正常')) + ' · 采样检查：' + escHtml((quote.freshness && quote.freshness.checkedAt) ? formatAge(Date.now() - quote.freshness.checkedAt) : '刚刚') +
        '</div>' + warn;
    }
    function formatTokens(n) {
      const value = Number(n);
      if (!Number.isFinite(value)) return '--';
      if (value >= 1000000) return (value / 1000000).toFixed(2) + 'M';
      if (value >= 1000) return (value / 1000).toFixed(1) + 'k';
      return String(Math.round(value));
    }
    function formatAge(ms) {
      if (ms == null || !Number.isFinite(Number(ms))) return '未知';
      const s = Math.max(0, Math.floor(Number(ms) / 1000));
      if (s < 60) return '刚刚';
      if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
      if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
      return Math.floor(s / 86400) + ' 天前';
    }
    function sourceLabel(source) {
      return source === 'live' ? '实时' : source === 'cache' ? '缓存' : '无数据';
    }
    function shortSession(id) {
      return id ? String(id).slice(0, 8) : '未知';
    }
    const sessionTitleCache = new Map();
    function cleanSessionTitle(raw) {
      let title = String(raw || '').trim();
      title = title.replace(/\s*[-–—|]\s*Antigravity\s*$/i, '').trim();
      if (/^(antigravity|untitled conversation|new conversation|新对话|未命名对话|无标题对话)$/i.test(title)) return '';
      return title;
    }
    function currentPageSessionId() {
      try {
        const m = String(location.pathname || '').match(/^\\/c\\/([^/?#]+)/);
        return m ? decodeURIComponent(m[1]) : '';
      } catch {
        return '';
      }
    }
    function sidebarSessionTitle(sid) {
      if (!sid) return '';
      try {
        const links = document.querySelectorAll('a[href^="/c/"]');
        for (const a of links) {
          const href = String(a.getAttribute('href') || '');
          const m = href.match(/^\\/c\\/([^/?#]+)/);
          if (!m) continue;
          const id = decodeURIComponent(m[1]);
          const label = cleanSessionTitle(a.getAttribute('aria-label') || a.getAttribute('title') || '');
          if (label) sessionTitleCache.set(id, label);
          if (id === sid && label) return label;
        }
      } catch {}
      return sessionTitleCache.get(sid) || '';
    }
    function conversationTitle() {
      let title = '';
      try { title = String(document.title || '').trim(); } catch {}
      return cleanSessionTitle(title);
    }
    function sessionLabel(id) {
      const pageSid = currentPageSessionId();
      const sid = id || activeSessionId || pageSid || '';
      const isCurrent = !id || id === activeSessionId || (pageSid && sid === pageSid);
      let title = '';
      if (isCurrent) {
        title = conversationTitle();
        if (title && sid) sessionTitleCache.set(sid, title);
      }
      if (!title && sid) title = sidebarSessionTitle(sid);
      if (!title && sid) title = sessionTitleCache.get(sid) || '';
      const raw = title || shortSession(sid);
      const keep = Math.round(clampNumber(state.sessionNameKeep, 0, 120, 12));
      return keep > 0 && raw.length > keep ? raw.slice(0, keep) + '…' : raw;
    }
    function pickFields(source, keys) {
      const out = {};
      for (const key of keys) out[key] = cloneJson(source[key]);
      return out;
    }

    function imageFileToDataUri(file) {
      return new Promise((resolve, reject) => {
        const isGif = file.type === 'image/gif';
        if (isGif) {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('read failed'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
          return;
        }
        const mime = file.type === 'image/jpeg' ? 'image/jpeg' : file.type === 'image/webp' ? 'image/webp' : 'image/png';
        const finalize = (source, width, height) => {
          try {
            const maxEdge = 1024;
            const scale = Math.min(1, maxEdge / Math.max(1, width, height));
            const targetW = Math.max(1, Math.round(width * scale));
            const targetH = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = targetW;
            canvas.height = targetH;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('canvas unavailable');
            if (mime === 'image/jpeg') {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, targetW, targetH);
            }
            ctx.drawImage(source, 0, 0, targetW, targetH);
            let uri = canvas.toDataURL(mime, mime === 'image/png' ? undefined : 0.9);
            if (uri.length * 0.75 > MAX_UPLOAD_BYTES && mime === 'image/png') {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, targetW, targetH);
              ctx.drawImage(source, 0, 0, targetW, targetH);
              uri = canvas.toDataURL('image/jpeg', 0.9);
            }
            if (typeof source.close === 'function') source.close();
            if (!validImageUri(uri) || uri.length * 0.75 > MAX_UPLOAD_BYTES) throw new Error('too large');
            resolve(uri);
          } catch (error) {
            reject(error);
          }
        };
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(file).then((bitmap) => finalize(bitmap, bitmap.width, bitmap.height)).catch(() => {
            const url = URL.createObjectURL(file);
            const image = new Image();
            image.onload = () => { finalize(image, image.naturalWidth, image.naturalHeight); URL.revokeObjectURL(url); };
            image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
            image.src = url;
          });
        } else {
          const url = URL.createObjectURL(file);
          const image = new Image();
          image.onload = () => { finalize(image, image.naturalWidth, image.naturalHeight); URL.revokeObjectURL(url); };
          image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
          image.src = url;
        }
      });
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
        imageFileToDataUri(f).then((uri) => {
          if (!validImageUri(uri)) {
            alert('图片读取失败或格式不受支持');
            return;
          }
          const name = (f.name.replace(/\\.[^.]+$/, '').trim().slice(0, 80)) || '自定义角色';
          cb(name, uri);
        }).catch(() => alert('图片读取或压缩失败，请换一张图片'));
      };
      inp.click();
    }

    function pickAudioFile(cb) {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/webm,audio/mp4';
      inp.onchange = () => {
        const f = inp.files?.[0];
        if (!f) return;
        if (!/^audio\\/(?:mpeg|mp3|wav|ogg|webm|mp4|x-m4a)$/i.test(f.type)) {
          alert('只支持 MP3 / WAV / OGG / WebM / M4A 音频');
          return;
        }
        if (f.size > MAX_UPLOAD_BYTES) {
          alert('单个音频不能超过 8 MB');
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => alert('音频读取失败');
        reader.onload = () => cb(String(f.name || '音频片段').replace(/\\.[^.]+$/, '').slice(0, 60), reader.result);
        reader.readAsArrayBuffer(f);
      };
      inp.click();
    }
    function writeWavAscii(view, offset, text) {
      for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
    }
    function encodeWavChannels(channels, sampleRate) {
      const count = channels.length;
      const length = channels[0] ? channels[0].length : 0;
      const dataSize = length * count * 2;
      const buffer = new ArrayBuffer(44 + dataSize);
      const view = new DataView(buffer);
      writeWavAscii(view, 0, 'RIFF');
      view.setUint32(4, 36 + dataSize, true);
      writeWavAscii(view, 8, 'WAVE');
      writeWavAscii(view, 12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, count, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * count * 2, true);
      view.setUint16(32, count * 2, true);
      view.setUint16(34, 16, true);
      writeWavAscii(view, 36, 'data');
      view.setUint32(40, dataSize, true);
      let offset = 44;
      for (let i = 0; i < length; i++) {
        for (let ch = 0; ch < count; ch++) {
          const sample = Math.max(-1, Math.min(1, channels[ch][i]));
          view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
          offset += 2;
        }
      }
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return { uri: 'data:audio/wav;base64,' + btoa(binary), durationSec: length / sampleRate };
    }
    function cropAudioToWav(audioBuffer, startSec, endSec, mono) {
      const sr = audioBuffer.sampleRate;
      const start = Math.max(0, Math.min(audioBuffer.duration, Number(startSec) || 0));
      const end = Math.max(start + 0.05, Math.min(audioBuffer.duration, Number(endSec) || audioBuffer.duration));
      const from = Math.floor(start * sr);
      const to = Math.max(from + 1, Math.min(audioBuffer.length, Math.floor(end * sr)));
      const channels = [];
      for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
        channels.push(audioBuffer.getChannelData(ch).slice(from, to));
      }
      if (mono && channels.length > 1) {
        const mixed = new Float32Array(to - from);
        for (const channel of channels) {
          for (let i = 0; i < mixed.length; i++) mixed[i] += channel[i] / channels.length;
        }
        channels.length = 0;
        channels.push(mixed);
      }
      return encodeWavChannels(channels, sr).uri;
    }
    async function decodeAudioData(arrayBuffer) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      try { return await ctx.decodeAudioData(arrayBuffer.slice(0)); }
      finally { try { await ctx.close(); } catch {} }
    }
    function audioClips() {
      return resourcesIndex.filter((r) => r.kind === 'audio');
    }

    function openAudioManager() {
      openModal('音频片段与音效组', (bd) => {
        let pending = null;
        let pendingBusy = false;
        let previewStopTimer = null;
        const render = () => {
          if (!modalMask.classList.contains('open')) return;
          const clips = audioClips();
          const clipOptions = '<option value="">（留空 = 静音）</option>' + clips.map((c) => '<option value="' + escHtml(c.id) + '">' + escHtml(c.name) + '</option>').join('');
          const clipRows = clips.length ? clips.map((c) => {
            const uri = resourceUri(c);
            return '<div class="hj-card" style="padding:8px 10px;"><div class="hj-card-t"><span>' + escHtml(c.name) + '</span><span style="font-weight:500;color:#64748b;">' + escHtml(c.mime) + ' · ' + Math.round((c.size || 0) / 1024) + ' KB</span></div>' +
              (uri ? '<audio controls preload="none" src="' + escHtml(uri) + '" style="width:100%;height:30px;"></audio>' : '<div style="font-size:11px;color:#94a3b8;">加载音频中…</div>') +
              '<div class="hj-mrow"><button class="hj-mbtn" data-edit-audio="' + escHtml(c.id) + '">裁剪 / 改名</button><button class="hj-mbtn danger" data-del-audio="' + escHtml(c.id) + '">删除</button></div></div>';
          }).join('') : '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:8px;">暂无自定义音频片段</div>';
          let editor = '';
          if (pending) {
            editor = '<div class="hj-card" style="border-color:#4f6ef7;">' +
              '<div class="hj-card-t">裁剪音频</div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">名称</span><input class="hj-textarea" id="au-name" style="min-height:0;padding:4px 8px;" value="' + escHtml(pending.name) + '" /></div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">波形</span><div style="flex:1;min-width:0;"><canvas id="au-wave" width="640" height="84" title="拖动选择裁剪区间；放大后滚轮平移" style="width:100%;height:84px;border-radius:8px;border:1px solid #dbe3f0;display:block;cursor:crosshair;touch-action:none;"></canvas></div></div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">波形缩放</span><input class="hj-range" id="au-zoom" type="range" min="1" max="16" step="1" value="' + (pending.zoom || 1) + '" /><span id="au-zoom-v" style="width:36px;text-align:right;">' + (pending.zoom || 1) + '×</span>' +
              '<span class="hj-mlbl" style="min-width:0;margin-left:6px;">视窗</span><input class="hj-range" id="au-offset" type="range" min="0" max="' + Math.max(0, 1 - 1 / (pending.zoom || 1)) + '" step="0.001" value="' + (pending.offset || 0) + '" /><span id="au-offset-v" style="width:40px;text-align:right;">' + Math.round((pending.offset || 0) * 100) + '%</span></div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">起点</span><input class="hj-range" id="au-start" type="range" min="0" max="' + pending.duration + '" step="0.05" value="' + pending.start + '" /><span id="au-start-v" style="width:42px;text-align:right;">' + pending.start.toFixed(2) + 's</span></div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">终点</span><input class="hj-range" id="au-end" type="range" min="0" max="' + pending.duration + '" step="0.05" value="' + pending.end + '" /><span id="au-end-v" style="width:42px;text-align:right;">' + pending.end.toFixed(2) + 's</span></div>' +
              '<div class="hj-mrow"><span style="font-size:11px;color:#64748b;">原长 ' + pending.duration.toFixed(2) + 's · 将保存裁剪为 WAV</span><span style="flex:1;"></span><button class="hj-mbtn ghost" id="au-preview">▶ 试听片段</button><button class="hj-mbtn" id="au-save-clip">保存片段</button><button class="hj-mbtn ghost" id="au-cancel-clip">取消</button></div>' +
              '<audio id="au-full-audio" preload="auto" src="' + escHtml(pending.previewUri) + '" style="display:none;"></audio></div>';
          }
          const groupRows = (state.customSoundGroups || []).map((g) => {
            const sel = (selected) => clipOptions.replace('value="' + escHtml(selected) + '"', 'value="' + escHtml(selected) + '" selected');
            return '<div class="hj-card" style="padding:8px 10px;"><div class="hj-mrow"><input class="hj-textarea" data-group-name="' + escHtml(g.id) + '" style="min-height:0;padding:4px 8px;" value="' + escHtml(g.name) + '" /><button class="hj-mbtn danger" data-del-group="' + escHtml(g.id) + '">删组</button></div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">按压槽</span><select class="hj-sel" data-group-slot="press:' + escHtml(g.id) + '">' + sel(g.press) + '</select></div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">松开槽</span><select class="hj-sel" data-group-slot="release:' + escHtml(g.id) + '">' + sel(g.release) + '</select></div></div>';
          }).join('');
          bd.innerHTML = '<div class="hj-card"><div class="hj-card-t"><span>音频片段</span><button class="hj-mbtn" id="au-add">+ 导入并裁剪音频</button></div>' + clipRows + editor +
            '<div style="font-size:10.5px;color:#64748b;">支持 MP3/WAV/OGG/WebM/M4A，单文件 ≤8MB；保存时解码并裁剪为 PCM WAV。</div></div>' +
            '<div class="hj-card"><div class="hj-card-t"><span>自定义音效组（按压 / 松开）</span><button class="hj-mbtn" id="au-add-group">+ 新建音效组</button></div>' +
            (groupRows || '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:8px;">暂无自定义音效组</div>') +
            '<div style="font-size:10.5px;color:#64748b;">每个槽位可选一个片段或留空（静音）。创建后可在“音效与提示”选择该音效组。</div></div>';
          bd.querySelector('#au-add').onclick = () => pickAudioFile(async (name, buf) => {
            if (pendingBusy) return;
            pendingBusy = true;
            try {
              const decoded = await decodeAudioData(buf);
              if (decoded.duration > 60) { alert('单个音频时长不能超过 60 秒'); return; }
              const full = encodeWavChannels(Array.from({ length: decoded.numberOfChannels }, (_, ch) => decoded.getChannelData(ch)), decoded.sampleRate);
              pending = { id: '', name: name || '音频片段', buffer: decoded, duration: decoded.duration, start: 0, end: decoded.duration, previewUri: full.uri, zoom: 1, offset: 0, peaks: null };
              render();
            } catch { alert('音频解码失败，请换一个文件'); }
            finally { pendingBusy = false; }
          });
          bd.querySelectorAll('[data-edit-audio]').forEach((btn) => {
            btn.onclick = async () => {
              if (pendingBusy) return;
              pendingBusy = true;
              try {
                const clip = clips.find((c) => c.id === btn.dataset.editAudio);
                const uri = assetCache.get('clip:' + btn.dataset.editAudio) || '';
                if (!clip || !uri) { alert('音频还未加载完成'); return; }
                const bytes = await (await fetch(uri)).arrayBuffer();
                const decoded = await decodeAudioData(bytes);
                const full = encodeWavChannels(Array.from({ length: decoded.numberOfChannels }, (_, ch) => decoded.getChannelData(ch)), decoded.sampleRate);
                pending = { id: clip.id, name: clip.name, buffer: decoded, duration: decoded.duration, start: 0, end: decoded.duration, previewUri: full.uri, zoom: 1, offset: 0, peaks: null };
                render();
              } catch { alert('音频解码失败'); }
              finally { pendingBusy = false; }
            };
          });
          bd.querySelectorAll('[data-del-audio]').forEach((btn) => {
            btn.onclick = () => {
              const id = btn.dataset.delAudio;
              deleteResource(id);
              setTimeout(render, 120);
            };
          });
          if (pending) {
            const nameInp = bd.querySelector('#au-name');
            const startInp = bd.querySelector('#au-start');
            const endInp = bd.querySelector('#au-end');
            const drawWave = () => {
              const canvas = bd.querySelector('#au-wave');
              if (!canvas || !pending) return;
              const ctx = canvas.getContext('2d');
              if (!ctx) return;
              const W = canvas.width, H = canvas.height;
              const buckets = 600;
              if (!pending.peaks) {
                const buf = pending.buffer;
                const len = buf.length;
                const peaks = new Float32Array(buckets);
                const channels = Math.min(2, buf.numberOfChannels || 1);
                for (let ch = 0; ch < channels; ch++) {
                  const data = buf.getChannelData(ch);
                  for (let i = 0; i < buckets; i++) {
                    const a = Math.floor(len * i / buckets);
                    const b = Math.max(a + 1, Math.floor(len * (i + 1) / buckets));
                    const stride = Math.max(1, Math.floor((b - a) / 64));
                    let peak = 0;
                    for (let k = a; k < b; k += stride) {
                      const v = Math.abs(data[k] || 0);
                      if (v > peak) peak = v;
                    }
                    if (peak > peaks[i]) peaks[i] = peak;
                  }
                }
                pending.peaks = peaks;
              }
              const zoom = Math.max(1, Math.min(16, Number(pending.zoom) || 1));
              const vis = 1 / zoom;
              const off = Math.max(0, Math.min(1 - vis, Number(pending.offset) || 0));
              pending.offset = off;
              ctx.clearRect(0, 0, W, H);
              ctx.fillStyle = '#f8fafc';
              ctx.fillRect(0, 0, W, H);
              const b0 = off * buckets;
              const b1 = (off + vis) * buckets;
              const bucketW = W / (b1 - b0);
              ctx.fillStyle = '#8fa3d4';
              for (let x = 0; x < W; x++) {
                const bi = Math.max(0, Math.min(buckets - 1, Math.floor(b0 + x / bucketW)));
                const peak = pending.peaks[bi] || 0;
                const h = Math.max(1, Math.round(peak * (H / 2 - 6)));
                ctx.fillRect(x, H / 2 - h, 1, h * 2);
              }
              const dur = Math.max(0.001, pending.duration);
              const xa = Math.max(0, Math.min(W, ((pending.start / dur - off) / vis) * W));
              const xb = Math.max(0, Math.min(W, ((pending.end / dur - off) / vis) * W));
              if (xb > xa) {
                ctx.fillStyle = 'rgba(79,110,247,0.14)';
                ctx.fillRect(xa, 0, xb - xa, H);
                ctx.fillStyle = '#4f6ef7';
                ctx.fillRect(xa, 0, 1.5, H);
                ctx.fillRect(xb - 1.5, 0, 1.5, H);
              }
              ctx.fillStyle = '#64748b';
              ctx.font = '10px sans-serif';
              ctx.fillText((off * dur).toFixed(2) + 's', 4, H - 4);
              const endLabel = ((off + vis) * dur).toFixed(2) + 's';
              ctx.fillText(endLabel, W - ctx.measureText(endLabel).width - 4, H - 4);
            };
            nameInp.oninput = () => { pending.name = nameInp.value; };
            startInp.oninput = () => {
              pending.start = Math.min(Number(startInp.value), pending.end - 0.05);
              startInp.value = String(pending.start);
              bd.querySelector('#au-start-v').textContent = pending.start.toFixed(2) + 's';
              drawWave();
            };
            endInp.oninput = () => {
              pending.end = Math.max(Number(endInp.value), pending.start + 0.05);
              endInp.value = String(pending.end);
              bd.querySelector('#au-end-v').textContent = pending.end.toFixed(2) + 's';
              drawWave();
            };
            const zoomInp = bd.querySelector('#au-zoom');
            const offsetInp = bd.querySelector('#au-offset');
            const zoomV = bd.querySelector('#au-zoom-v');
            const offsetV = bd.querySelector('#au-offset-v');
            const syncOffset = () => {
              const z = Math.max(1, Math.min(16, Number(pending.zoom) || 1));
              const maxOff = Math.max(0, 1 - 1 / z);
              pending.offset = Math.max(0, Math.min(maxOff, Number(pending.offset) || 0));
              offsetInp.max = String(maxOff);
              offsetInp.value = String(pending.offset);
              offsetInp.disabled = maxOff <= 0;
              zoomV.textContent = z + '×';
              offsetV.textContent = Math.round(pending.offset * 100) + '%';
            };
            zoomInp.oninput = () => {
              pending.zoom = clampNumber(zoomInp.value, 1, 16, 1);
              syncOffset();
              drawWave();
            };
            offsetInp.oninput = () => {
              pending.offset = Number(offsetInp.value) || 0;
              syncOffset();
              drawWave();
            };
            const canvas = bd.querySelector('#au-wave');
            let selAnchor = null;
            const xToTime = (clientX) => {
              const rect = canvas.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
              const z = Math.max(1, Math.min(16, Number(pending.zoom) || 1));
              const vis = 1 / z;
              const off = Math.max(0, Math.min(1 - vis, Number(pending.offset) || 0));
              return (off + ratio * vis) * pending.duration;
            };
            const setRangeFromTimes = (a, b) => {
              const dur = pending.duration;
              let s = Math.max(0, Math.min(Math.max(0, dur - 0.05), Math.min(a, b)));
              let e = Math.max(s + 0.05, Math.min(dur, Math.max(a, b)));
              if (e - s < 0.05) e = Math.min(dur, s + 0.05);
              s = Math.round(s * 100) / 100;
              e = Math.round(e * 100) / 100;
              pending.start = s;
              pending.end = Math.max(e, s + 0.05);
              startInp.value = String(pending.start);
              endInp.value = String(pending.end);
              bd.querySelector('#au-start-v').textContent = pending.start.toFixed(2) + 's';
              bd.querySelector('#au-end-v').textContent = pending.end.toFixed(2) + 's';
              drawWave();
            };
            canvas.addEventListener('pointerdown', (e) => {
              if (!pending) return;
              e.preventDefault();
              selAnchor = xToTime(e.clientX);
              try { canvas.setPointerCapture(e.pointerId); } catch {}
              setRangeFromTimes(selAnchor, Math.min(pending.duration, selAnchor + 0.05));
            });
            canvas.addEventListener('pointermove', (e) => {
              if (selAnchor == null || !pending) return;
              setRangeFromTimes(selAnchor, xToTime(e.clientX));
            });
            const endSel = () => { selAnchor = null; };
            canvas.addEventListener('pointerup', endSel);
            canvas.addEventListener('pointercancel', endSel);
            canvas.addEventListener('wheel', (e) => {
              const z = Math.max(1, Math.min(16, Number(pending.zoom) || 1));
              if (z <= 1) return;
              e.preventDefault();
              const vis = 1 / z;
              const dir = (e.deltaY > 0 || e.deltaX > 0) ? 1 : -1;
              pending.offset = Math.max(0, Math.min(1 - vis, (Number(pending.offset) || 0) + dir * vis * 0.25));
              syncOffset();
              drawWave();
            }, { passive: false });
            syncOffset();
            requestAnimationFrame(drawWave);
            bd.querySelector('#au-preview').onclick = () => {
              const audio = bd.querySelector('#au-full-audio');
              if (!audio) return;
              if (previewStopTimer) clearTimeout(previewStopTimer);
              try { audio.pause(); audio.currentTime = pending.start; audio.play().catch(() => {}); } catch {}
              previewStopTimer = setTimeout(() => { try { audio.pause(); } catch {} }, Math.max(100, (pending.end - pending.start) * 1000));
            };
            bd.querySelector('#au-save-clip').onclick = () => {
              let uri = cropAudioToWav(pending.buffer, pending.start, pending.end, false);
              if (uri.length * 0.75 > MAX_UPLOAD_BYTES) uri = cropAudioToWav(pending.buffer, pending.start, pending.end, true);
              if (uri.length * 0.75 > MAX_UPLOAD_BYTES) { alert('裁剪片段仍然超过 8 MB，请缩短片段'); return; }
              if (!validAudioUri(uri)) { alert('裁剪后的音频生成失败'); return; }
              const id = pending.id || newId('a_');
              if (!addResource({ id, name: pending.name || '音频片段', kind: 'audio', uri })) { alert('保存音频失败'); return; }
              pending = null;
              setTimeout(render, 120);
            };
            bd.querySelector('#au-cancel-clip').onclick = () => { pending = null; render(); };
          }
          bd.querySelector('#au-add-group').onclick = () => {
            const groups = (state.customSoundGroups || []).slice();
            groups.push({ id: newId('g_'), name: '自定义音效组' + (groups.length + 1), press: '', release: '' });
            state.customSoundGroups = groups;
            save();
            render();
          };
          bd.querySelectorAll('[data-group-name]').forEach((inp) => {
            inp.onchange = () => {
              const g = (state.customSoundGroups || []).find((x) => x.id === inp.dataset.groupName);
              if (g) { g.name = inp.value.trim().slice(0, 40) || g.name; save(); }
            };
          });
          bd.querySelectorAll('[data-group-slot]').forEach((sel) => {
            sel.onchange = () => {
              const parts = sel.dataset.groupSlot.split(':');
              const g = (state.customSoundGroups || []).find((x) => x.id === parts[1]);
              if (!g) return;
              if (parts[0] === 'press') g.press = sel.value;
              else g.release = sel.value;
              save();
            };
          });
          bd.querySelectorAll('[data-del-group]').forEach((btn) => {
            btn.onclick = () => {
              const id = btn.dataset.delGroup;
              state.customSoundGroups = (state.customSoundGroups || []).filter((g) => g.id !== id);
              if (state.pressPack === id) state.pressPack = 'duck';
              save();
              render();
            };
          });
        };
        openModalRefresh = render;
        render();
      });
    }

    function openSoundModal() {
      const keys = ['duckSound', 'pressPack', 'volume', 'turnBubbleOn', 'doneSound', 'doneSoundKey', 'doneVolume', 'doneVolumeFollow', 'turnAutoCloseSec', 'waitSound', 'waitSoundKey', 'waitBubbleOn', 'waitVolume', 'waitVolumeFollow', 'approvalSound', 'approvalSoundKey', 'approvalVolume', 'approvalVolumeFollow', 'waitCharClose', 'bubbleTitle', 'turnSpentTitle', 'turnUnknownTitle', 'turnResetTitle', 'quotaSubTemplate', 'turnSubTemplate', 'alertWeeklyText', 'alertTodayText', 'alertAutoCloseSec', 'waitAutoCloseSec'];
      ['press:duck:0', 'press:duck:1', 'press:d1:0', 'press:d1:1', 'done:cost', 'done:exp', 'done:a'].forEach(requestAsset);
      audioClips().forEach((clip) => requestAsset('clip:' + clip.id));
      openDraftModal({
        title: '音效与提示设置',
        initial: pickFields(state, keys),
        defaults: pickFields(defState, keys),
        render: (bd, d, redraw) => {
          const sel = (value, current) => value === current ? 'selected' : '';
          const checked = (value) => value ? 'checked' : '';
          const soundOptions = (current, includeDefault = false) => {
            const builtins = [['meow', '🐱 哈基米喵～ (猫叫)'], ['a', 'A (清脆提示)'], ['cost', '每轮消耗·默认'], ['exp', 'Minecraft·经验球']];
            let html = includeDefault ? '' : builtins.map(([v, label]) => '<option value="' + v + '"' + sel(v, current) + '>' + label + '</option>').join('');
            if (includeDefault) html += builtins.map(([v, label]) => '<option value="' + v + '"' + sel(v, current) + '>' + label + '</option>').join('');
            html += audioClips().map((clip) => '<option value="clip:' + escHtml(clip.id) + '"' + sel('clip:' + clip.id, current) + '>片段：' + escHtml(clip.name) + '</option>').join('');
            return html;
          };
          const packOptions = '<option value="duck"' + sel('duck', d.pressPack) + '>小黄鸭 (Ya1/Ya2)</option><option value="d1"' + sel('d1', d.pressPack) + '>音效1 (D1/D2)</option>' +
            (state.customSoundGroups || []).map((g) => '<option value="' + escHtml(g.id) + '"' + sel(g.id, d.pressPack) + '>自定义组：' + escHtml(g.name) + '</option>').join('');
          bd.innerHTML = \`
            <details class="hj-card hj-fold" open>
              <summary class="hj-card-t"><span>按压音效 · \${d.pressPack === 'duck' ? '小黄鸭' : d.pressPack === 'd1' ? '音效1' : '自定义组'} · \${d.volume}%</span><span style="font-weight:500;color:#64748b;">点击展开/收起</span></summary>
              <div class="hj-mrow">
                <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                  <input class="hj-chk" id="m-duck" type="checkbox" \${checked(d.duckSound)} /> 启用按压音效
                </label>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">音效组</span>
                <select class="hj-sel" id="m-pack">
                  \${packOptions}
                </select>
                <button class="hj-mbtn" id="m-test-press">▶ 试听</button>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">按压音量</span>
                <input class="hj-range" id="m-vol" type="range" min="0" max="100" step="5" value="\${d.volume}" />
                <span id="m-vol-v" style="min-width:34px;text-align:right;">\${d.volume}%</span>
              </div>
            </details>
            <details class="hj-card hj-fold" open>
              <summary class="hj-card-t"><span>每轮消耗提示 · 音量 \${d.doneVolumeFollow ? d.volume : d.doneVolume}% · 自动关 \${d.turnAutoCloseSec}s</span><span style="font-weight:500;color:#64748b;">点击展开/收起</span></summary>
              <div class="hj-mrow">
                <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                  <input class="hj-chk" id="m-tbub" type="checkbox" \${checked(d.turnBubbleOn)} /> 冒泡提示
                </label>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">任务结束音</span>
                <input class="hj-chk" id="m-done" type="checkbox" \${checked(d.doneSound)} />
                <select class="hj-sel" id="m-done-k">
                  \${soundOptions(d.doneSoundKey)}
                </select>
                <button class="hj-mbtn" id="m-test-done">▶</button>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">提示音量</span>
                <input class="hj-range" id="m-dvol" type="range" min="0" max="100" step="5" value="\${d.doneVolumeFollow ? d.volume : d.doneVolume}" />
                <span id="m-dvol-v" style="min-width:34px;text-align:right;">\${d.doneVolumeFollow ? d.volume : d.doneVolume}%</span>
                <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:11px;color:#64748b;"><input class="hj-chk" id="m-dfollow" type="checkbox" \${checked(d.doneVolumeFollow)} /> 跟随全局</label>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">自动关闭</span>
                <input class="hj-num" id="m-ttl" type="number" min="0" max="3600" step="0.5" value="\${d.turnAutoCloseSec}" style="width:64px;" />
                <span style="color:#64748b;">秒（0 = 不自动关闭）</span>
              </div>
            </details>
            <details class="hj-card hj-fold" open>
              <summary class="hj-card-t"><span>提问提示 · 等待\${d.waitSound ? '响' : '静'} · 关闭 \${d.waitAutoCloseSec === 0 ? '常驻' : d.waitAutoCloseSec + 's'}</span><span style="font-weight:500;color:#64748b;">点击展开/收起</span></summary>
              <div class="hj-mrow">
                <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                  <input class="hj-chk" id="m-wait-bubble" type="checkbox" \${checked(d.waitBubbleOn)} /> 冒泡提示（提问/授权共用）
                </label>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">等待音效</span>
                <input class="hj-chk" id="m-wait" type="checkbox" \${checked(d.waitSound)} />
                <select class="hj-sel" id="m-wait-k">
                  \${soundOptions(d.waitSoundKey)}
                </select>
                <button class="hj-mbtn" id="m-test-wait">▶</button>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">等待音量</span>
                <input class="hj-range" id="m-wvol" type="range" min="0" max="100" step="5" value="\${d.waitVolumeFollow ? d.volume : d.waitVolume}" />
                <span id="m-wvol-v" style="min-width:34px;text-align:right;">\${d.waitVolumeFollow ? d.volume : d.waitVolume}%</span>
                <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:11px;color:#64748b;"><input class="hj-chk" id="m-wfollow" type="checkbox" \${checked(d.waitVolumeFollow)} /> 跟随全局</label>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">等待自动关闭</span>
                <input class="hj-num" id="m-wait-ttl" type="number" min="0" max="3600" step="0.5" style="width:60px;" /><span style="font-size:11px;color:#64748b;">秒（0=常驻）</span>
              </div>
            </details>
            <details class="hj-card hj-fold" open>
              <summary class="hj-card-t"><span>授权提示 · 授权\${d.approvalSound ? '响' : '静'} · 音量 \${d.approvalVolumeFollow ? d.volume : d.approvalVolume}%</span><span style="font-weight:500;color:#64748b;">点击展开/收起</span></summary>
              <div class="hj-mrow">
                <span class="hj-mlbl">授权等待音</span>
                <input class="hj-chk" id="m-approval" type="checkbox" \${checked(d.approvalSound)} />
                <select class="hj-sel" id="m-approval-k">\${soundOptions(d.approvalSoundKey)}</select>
                <button class="hj-mbtn" id="m-test-approval">▶</button>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">授权音量</span>
                <input class="hj-range" id="m-avol" type="range" min="0" max="100" step="5" value="\${d.approvalVolumeFollow ? d.volume : d.approvalVolume}" />
                <span id="m-avol-v" style="min-width:34px;text-align:right;">\${d.approvalVolumeFollow ? d.volume : d.approvalVolume}%</span>
                <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;font-size:11px;color:#64748b;"><input class="hj-chk" id="m-afollow" type="checkbox" \${checked(d.approvalVolumeFollow)} /> 跟随全局</label>
                <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;margin-left:6px;"><input class="hj-chk" id="m-wait-char" type="checkbox" \${checked(d.waitCharClose)} /> 点角色也收起等待气泡</label>
              </div>
              <div style="font-size:11px;color:#64748b;">提问提示基于已核实的 ask_question；授权提示需同时检测到工具调用静默与页面批准/拒绝控件，避免长命令误报。</div>
            </details>
            <details class="hj-card hj-fold" open>
              <summary class="hj-card-t"><span>提示与预警文案 · 可展开编辑</span></summary>
              <div style="font-size:10.5px;color:#64748b;line-height:1.5;">支持占位符：{weekly} 周剩余 / {weekly_reset} 周重置 / {daily_budget} 每日建议预算 / {third_reset} 第三方周重置 / {today} 今日已用 / {fivehour} 5h 剩余 / {spent} 本轮消耗 / {threshold} 阈值 / {quota} 同 {weekly}。留空会恢复默认。</div>
              <div class="hj-mrow"><span class="hj-mlbl">气泡标题</span><input class="hj-textarea" id="m-tpl-bubble" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">本轮消耗</span><input class="hj-textarea" id="m-tpl-spent" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">本轮未观测</span><input class="hj-textarea" id="m-tpl-unknown" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">本轮已重置</span><input class="hj-textarea" id="m-tpl-reset" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">额度副标题</span><input class="hj-textarea" id="m-tpl-quota-sub" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">摘要副标题</span><input class="hj-textarea" id="m-tpl-turn-sub" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">周额度预警</span><input class="hj-textarea" id="m-tpl-weekly" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">今日预算提醒</span><input class="hj-textarea" id="m-tpl-today" style="min-height:0;padding:4px 7px;" /></div>
              <div class="hj-mrow"><span class="hj-mlbl">预警关闭秒</span><input class="hj-num" id="m-alert-ttl" type="number" min="0" max="3600" step="0.5" style="width:60px;" /><span style="font-size:11px;color:#64748b;">秒（0=不自动关闭）</span></div>
              <div style="font-size:10.5px;color:#64748b;">消耗 / 预警 / 等待也可以改成模块化气泡：气泡编辑器 → 模块化提醒。</div>
            </details>
          \`;
          bd.querySelector('#m-duck').onchange = (e) => { d.duckSound = e.target.checked; };
          bd.querySelector('#m-pack').onchange = (e) => {
            d.pressPack = e.target.value;
            const resolved = resolvePressPack(d.pressPack);
            if (resolved.press) requestAsset(resolved.press);
            if (resolved.release) requestAsset(resolved.release);
          };
          bd.querySelector('#m-vol').oninput = (e) => {
            d.volume = Number(e.target.value);
            bd.querySelector('#m-vol-v').textContent = d.volume + '%';
            if (d.doneVolumeFollow) { bd.querySelector('#m-dvol').value = String(d.volume); bd.querySelector('#m-dvol-v').textContent = d.volume + '%'; }
            if (d.waitVolumeFollow) { bd.querySelector('#m-wvol').value = String(d.volume); bd.querySelector('#m-wvol-v').textContent = d.volume + '%'; }
            if (d.approvalVolumeFollow) { bd.querySelector('#m-avol').value = String(d.volume); bd.querySelector('#m-avol-v').textContent = d.volume + '%'; }
          };
          bd.querySelector('#m-test-press').onclick = () => {
            curPressA = playPress(0, d.pressPack, d.volume);
            setTimeout(() => playReleasePress(d.pressPack, d.volume), 95);
          };
          bd.querySelector('#m-tbub').onchange = (e) => { d.turnBubbleOn = e.target.checked; };
          bd.querySelector('#m-done').onchange = (e) => { d.doneSound = e.target.checked; };
          bd.querySelector('#m-done-k').onchange = (e) => { d.doneSoundKey = e.target.value; requestAsset(soundKeyToAsset(d.doneSoundKey)); };
          bd.querySelector('#m-dvol').oninput = (e) => { d.doneVolume = Number(e.target.value); d.doneVolumeFollow = false; bd.querySelector('#m-dfollow').checked = false; bd.querySelector('#m-dvol-v').textContent = d.doneVolume + '%'; };
          bd.querySelector('#m-dfollow').onchange = (e) => { d.doneVolumeFollow = e.target.checked; redraw(); };
          bd.querySelector('#m-test-done').onclick = () => playTaskEnd(d.doneSoundKey, d.doneVolumeFollow ? d.volume : d.doneVolume);
          bd.querySelector('#m-ttl').onchange = (e) => { d.turnAutoCloseSec = clampNumber(e.target.value, 0, 3600, 4.5); };
          bd.querySelector('#m-wait-bubble').onchange = (e) => { d.waitBubbleOn = e.target.checked; };
          bd.querySelector('#m-wait').onchange = (e) => { d.waitSound = e.target.checked; };
          bd.querySelector('#m-wait-k').onchange = (e) => { d.waitSoundKey = e.target.value; requestAsset(soundKeyToAsset(d.waitSoundKey)); };
          bd.querySelector('#m-wvol').oninput = (e) => { d.waitVolume = Number(e.target.value); d.waitVolumeFollow = false; bd.querySelector('#m-wfollow').checked = false; bd.querySelector('#m-wvol-v').textContent = d.waitVolume + '%'; };
          bd.querySelector('#m-wfollow').onchange = (e) => { d.waitVolumeFollow = e.target.checked; redraw(); };
          bd.querySelector('#m-test-wait').onclick = () => playTaskEnd(d.waitSoundKey, d.waitVolumeFollow ? d.volume : d.waitVolume);
          bd.querySelector('#m-approval').onchange = (e) => { d.approvalSound = e.target.checked; };
          bd.querySelector('#m-approval-k').onchange = (e) => { d.approvalSoundKey = e.target.value; requestAsset(soundKeyToAsset(d.approvalSoundKey)); };
          bd.querySelector('#m-avol').oninput = (e) => { d.approvalVolume = Number(e.target.value); d.approvalVolumeFollow = false; bd.querySelector('#m-afollow').checked = false; bd.querySelector('#m-avol-v').textContent = d.approvalVolume + '%'; };
          bd.querySelector('#m-afollow').onchange = (e) => { d.approvalVolumeFollow = e.target.checked; redraw(); };
          bd.querySelector('#m-test-approval').onclick = () => playTaskEnd(d.approvalSoundKey, d.approvalVolumeFollow ? d.volume : d.approvalVolume);
          bd.querySelector('#m-wait-char').onchange = (e) => { d.waitCharClose = e.target.checked; };
          for (const [sel, key] of [
            ['#m-tpl-bubble', 'bubbleTitle'], ['#m-tpl-spent', 'turnSpentTitle'],
            ['#m-tpl-unknown', 'turnUnknownTitle'], ['#m-tpl-reset', 'turnResetTitle'],
            ['#m-tpl-quota-sub', 'quotaSubTemplate'], ['#m-tpl-turn-sub', 'turnSubTemplate'],
            ['#m-tpl-weekly', 'alertWeeklyText'], ['#m-tpl-today', 'alertTodayText']
          ]) {
            const inp = bd.querySelector(sel);
            inp.value = d[key] || '';
            inp.oninput = () => { d[key] = inp.value; };
          }
          for (const [sel, key, fallback] of [['#m-alert-ttl', 'alertAutoCloseSec', 6], ['#m-wait-ttl', 'waitAutoCloseSec', 0]]) {
            const inp = bd.querySelector(sel);
            inp.value = String(d[key] == null ? fallback : d[key]);
            inp.oninput = () => { d[key] = clampNumber(inp.value, 0, 3600, fallback); };
          }
        },
        commit: (d) => {
          Object.assign(state, d);
          save();
          preloadSelectedAssets();
        }
      });
    }

    function openSnapModal() {
      const keys = ['snapOn', 'flipOn', 'idleOpacity', 'moodAutoSwitch', 'snapMode', 'snapLeft', 'snapRight', 'snapBottom', 'snapTop', 'snapLeftRatio', 'snapRightRatio', 'snapBottomRatio', 'snapTopRatio', 'right', 'bottom'];
      openDraftModal({
        title: tr('吸附、外观与情绪', 'Snap, Opacity & Mood'),
        initial: pickFields(state, keys),
        defaults: pickFields(defState, keys),
        render: (bd, d, redraw) => {
          const checked = (value) => value ? 'checked' : '';
          const isRatio = d.snapMode === 'ratio';
          const L = isRatio ? d.snapLeftRatio * 100 : Math.min(50, d.snapLeft / (window.innerWidth || 1) * 100);
          const R = isRatio ? d.snapRightRatio * 100 : Math.min(50, d.snapRight / (window.innerWidth || 1) * 100);
          const T = isRatio ? d.snapTopRatio * 100 : Math.min(50, d.snapTop / (window.innerHeight || 1) * 100);
          const B = isRatio ? d.snapBottomRatio * 100 : Math.min(50, d.snapBottom / (window.innerHeight || 1) * 100);
          const zoneFields = isRatio
            ? '<div class="hj-mrow"><span class="hj-mlbl">左侧比例</span><input class="hj-num" id="ms-l" type="number" min="0" max="50" step="1" value="' + Math.round(d.snapLeftRatio * 100) + '" style="width:58px;"/>%<span class="hj-mlbl" style="margin-left:8px;">右侧</span><input class="hj-num" id="ms-r" type="number" min="0" max="50" step="1" value="' + Math.round(d.snapRightRatio * 100) + '" style="width:58px;"/>%</div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">底部比例</span><input class="hj-num" id="ms-b" type="number" min="0" max="50" step="1" value="' + Math.round(d.snapBottomRatio * 100) + '" style="width:58px;"/>%<span class="hj-mlbl" style="margin-left:8px;">顶部</span><input class="hj-num" id="ms-t" type="number" min="0" max="50" step="1" value="' + Math.round(d.snapTopRatio * 100) + '" style="width:58px;"/>%</div>'
            : '<div class="hj-mrow"><span class="hj-mlbl">左侧吸附</span><input class="hj-num" id="ms-l" type="number" min="0" max="300" value="' + d.snapLeft + '" style="width:54px;"/>px<span class="hj-mlbl" style="margin-left:8px;">右侧</span><input class="hj-num" id="ms-r" type="number" min="0" max="300" value="' + d.snapRight + '" style="width:54px;"/>px</div>' +
              '<div class="hj-mrow"><span class="hj-mlbl">底部吸附</span><input class="hj-num" id="ms-b" type="number" min="0" max="300" value="' + d.snapBottom + '" style="width:54px;"/>px<span class="hj-mlbl" style="margin-left:8px;">顶部</span><input class="hj-num" id="ms-t" type="number" min="0" max="300" value="' + d.snapTop + '" style="width:54px;"/>px</div>';
          bd.innerHTML = \`
            <div class="hj-card">
              <div class="hj-mrow">
                <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                  <input class="hj-chk" id="ms-snap" type="checkbox" \${checked(d.snapOn)} /> 启用边缘磁吸
                </label>
                <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;margin-left:14px;">
                  <input class="hj-chk" id="ms-flip" type="checkbox" \${checked(d.flipOn)} /> 贴左水平翻转
                </label>
              </div>
              <div class="hj-mrow">
                <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
                  <input class="hj-chk" id="ms-mood" type="checkbox" \${checked(d.moodAutoSwitch !== false)} /> 状态联动情绪徽章（低额度 💢 / 满血 ✨）
                </label>
              </div>
              <div class="hj-mrow">
                <span class="hj-mlbl">空闲透明度</span>
                <input class="hj-range" id="ms-idle-op" type="range" min="20" max="100" step="5" value="\${d.idleOpacity == null ? 100 : d.idleOpacity}" />
                <span id="ms-idle-op-v" style="min-width:34px;text-align:right;font-size:11.5px;color:#475569;">\${d.idleOpacity == null ? 100 : d.idleOpacity}%</span>
              </div>
              <div style="font-size:10.5px;color:#64748b;">低于 100% 开启专注半透明模式，鼠标移入、思考中或冒泡时自动恢复 100% 清晰。</div>
              <div class="hj-mrow">
                <span class="hj-mlbl">吸附模式</span>
                <select class="hj-sel" id="ms-mode">
                  <option value="px" \${d.snapMode === 'px' ? 'selected' : ''}>绝对像素</option>
                  <option value="ratio" \${d.snapMode === 'ratio' ? 'selected' : ''}>屏幕比例</option>
                </select>
              </div>
              <div style="font-size:11.5px;color:#64748b;">四边吸附范围，设为 0 表示关闭该方向吸附</div>
              \${zoneFields}
              <div class="hj-snap-preview"><div class="hj-snap-zone" style="left:0;top:0;bottom:0;width:\${L}%;"></div><div class="hj-snap-zone" style="right:0;top:0;bottom:0;width:\${R}%;"></div><div class="hj-snap-zone" style="left:0;right:0;top:0;height:\${T}%;"></div><div class="hj-snap-zone" style="left:0;right:0;bottom:0;height:\${B}%;"></div></div>
            </div>
          \`;
          bd.querySelector('#ms-snap').onchange = (e) => { d.snapOn = e.target.checked; };
          const opInp = bd.querySelector('#ms-idle-op');
          if (opInp) opInp.oninput = (e) => {
            d.idleOpacity = Math.round(clampNumber(e.target.value, 20, 100, 100));
            const vEl = bd.querySelector('#ms-idle-op-v');
            if (vEl) vEl.textContent = d.idleOpacity + '%';
            root.style.setProperty('--hj-idle-opacity', String(d.idleOpacity / 100));
          };
          bd.querySelector('#ms-flip').onchange = (e) => { d.flipOn = e.target.checked; };
          const moodChk = bd.querySelector('#ms-mood');
          if (moodChk) moodChk.onchange = (e) => { d.moodAutoSwitch = e.target.checked; };
          bd.querySelector('#ms-mode').onchange = (e) => { d.snapMode = e.target.value; redraw(); };
          const readSnap = (value, fallback) => isRatio ? clampNumber(Number(value) / 100, 0, 0.5, fallback) : clampNumber(value, 0, 300, fallback === 1 ? 36 : fallback);
          bd.querySelector('#ms-l').onchange = (e) => { if (isRatio) d.snapLeftRatio = readSnap(e.target.value, 0.12); else d.snapLeft = readSnap(e.target.value, 36); redraw(); };
          bd.querySelector('#ms-r').onchange = (e) => { if (isRatio) d.snapRightRatio = readSnap(e.target.value, 0.12); else d.snapRight = readSnap(e.target.value, 36); redraw(); };
          bd.querySelector('#ms-b').onchange = (e) => { if (isRatio) d.snapBottomRatio = readSnap(e.target.value, 0.18); else d.snapBottom = readSnap(e.target.value, 160); redraw(); };
          bd.querySelector('#ms-t').onchange = (e) => { if (isRatio) d.snapTopRatio = readSnap(e.target.value, 0); else d.snapTop = readSnap(e.target.value, 0); redraw(); };
        },
        commit: (d) => {
          Object.assign(state, d);
          applyPos();
          save();
        }
      });
    }

    function openBubbleModal() {
      openDraftModal({
        title: '哈基米语录设置',
        initial: { text: (state.quotes || defQuotes).join('\\n') },
        defaults: { text: defQuotes.join('\\n') },
        render: (bd, d) => {
          bd.innerHTML = \`
            <div class="hj-card">
              <div class="hj-card-t">点击气泡时随机显示（每行一条，不连续重复）</div>
              <textarea class="hj-textarea" id="mb-lines" style="min-height:130px;"></textarea>
            </div>
          \`;
          const textarea = bd.querySelector('#mb-lines');
          textarea.value = d.text;
          textarea.oninput = () => { d.text = textarea.value; };
        },
        commit: (d) => {
          const lines = String(d.text || '').split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean);
          state.quotes = lines.length ? lines : defQuotes.slice();
          save();
        }
      });
    }

    function recordTokenLine(r) {
      if (!r.tokens) return '暂无 token 明细';
      return '输入 ' + formatTokens(r.tokens.input) + ' · 缓存 ' + formatTokens(r.tokens.cache) + ' · 输出 ' + formatTokens(r.tokens.output) + ' · 共 ' + formatTokens(r.tokens.total);
    }

    function defaultBubbleSequence() {
      return cloneJson(defState.bubbleSequence || [{ id: 'seq_quota', type: 'quota' }]);
    }
    function rgbOptions(current) {
      return '<option value="">无</option>' + ['indigo','macaron','candy','rouge','bamboo','aurora','deepsea','sunset','forest','champagne','lavender','mint','lava','galaxy']
        .map((x) => '<option value="' + x + '"' + (x === current ? ' selected' : '') + '>' + x + '</option>').join('');
    }
    function blankBubbleModule(type, text) {
      return {
        id: newId('m_'), type: type || 'text', text: text || '', template: '', href: '', font: '',
        size: 14, bold: true, italic: false, underline: false, color: '#536ba9',
        rgb: '', bg: '', bgRgb: '', randomText: [], randomImage: [], imageId: ''
      };
    }
    function parseWeightedLines(text, key) {
      return String(text || '').split(/\\r?\\n/).map((line) => {
        const idx = line.indexOf('|');
        if (idx < 0) return null;
        const weight = Math.max(1, Number(line.slice(0, idx).trim()) || 1);
        const value = line.slice(idx + 1).trim();
        return value ? { weight, [key]: value } : null;
      }).filter(Boolean).slice(0, 40);
    }
    function findBubbleModule(cardId, modId) {
      const cards = [];
      const seq = bubbleSequence();
      for (const item of seq) {
        if (item.type === 'card') cards.push(item);
        else if (item.type === 'choice') {
          for (const opt of (item.options || [])) if (opt.type === 'card') cards.push(opt);
        }
      }
      const reminders = state.reminderCards || {};
      for (const key of ['turn', 'alert', 'wait']) if (reminders[key]) cards.push(reminders[key]);
      for (const card of cards) {
        if (card.id !== cardId) continue;
        for (const row of (card.rows || [])) {
          for (const mod of (row.items || [])) if (mod.id === modId) return mod;
        }
      }
      return null;
    }
    function openQuickEditModule(card, modId) {
      const mod = card && findBubbleModule(card.id, modId);
      if (!mod) return;
      if (mod.type === 'randomQuote') { openBubbleModal(); return; }
      const isRandom = mod.type === 'randomText';
      const isLink = mod.type === 'link';
      openDraftModal({
        title: '快速编辑：' + mod.type,
        initial: {
          text: isRandom ? (mod.randomText || []).map((x) => x.weight + '|' + x.text).join('\\n') : (mod.text || ''),
          href: mod.href || ''
        },
        defaults: { text: '', href: '' },
        render: (bd, d) => {
          bd.innerHTML = '<div class="hj-card"><div class="hj-card-t">' +
            (isRandom ? '每行：权重|随机文本' : isLink ? '链接文字与地址（仅 http/https）' : '文本内容（支持占位符）') +
            '</div><textarea class="hj-textarea" id="qe-text" style="min-height:90px;"></textarea>' +
            (isLink ? '<input class="hj-textarea" id="qe-href" placeholder="https://example.com" style="min-height:0;padding:5px 8px;"/>' : '') +
            '<div style="font-size:10.5px;color:#64748b;">保存后立即更新当前气泡。</div></div>';
          const ta = bd.querySelector('#qe-text');
          ta.value = d.text || '';
          ta.oninput = () => { d.text = ta.value; };
          const hi = bd.querySelector('#qe-href');
          if (hi) {
            hi.value = d.href || '';
            hi.oninput = () => { d.href = hi.value; };
          }
        },
        commit: (d) => {
          if (isRandom) mod.randomText = parseWeightedLines(d.text, 'text');
          else mod.text = String(d.text || '').slice(0, 240);
          if (isLink) mod.href = /^https?:\\/\\//i.test(String(d.href || '').trim()) ? String(d.href).trim().slice(0, 500) : '';
          save();
          if (bubbleTemplateItem) renderTemplateCard(bubbleTemplateItem, true, bubbleTemplateExtraVars);
          readTelemetry();
        }
      });
    }
    function openBubbleEditor() {
      openModal('气泡编辑器（点击序列 / 模块排版 / 图库）', (bd) => {
        let editingIndex = -1;
        let editingOption = null;
        let editingReminderKey = null;
        let editingCard = null;
        let dragged = null;
        const reminderLabels = { turn: '本轮消耗提示', alert: '额度预警提示', wait: '等待提示' };
        const defaultReminderCard = (key) => {
          if (key === 'turn') {
            return { id: newId('rem_'), type: 'card', name: '本轮消耗提示', rows: [
              { items: [Object.assign(blankBubbleModule('text', '本轮消耗 {spent}'), { size: 20 })] },
              { items: [Object.assign(blankBubbleModule('text', '周剩余 {weekly} · 5h {fivehour}'), { size: 13, bold: false })] }
            ] };
          }
          if (key === 'alert') {
            return { id: newId('rem_'), type: 'card', name: '额度预警提示', rows: [
              { items: [Object.assign(blankBubbleModule('text', '周额度预警：当前仅剩 {weekly}'), { size: 16 })] },
              { items: [Object.assign(blankBubbleModule('text', '今日已用 {today}（阈值 {threshold}）'), { size: 13, bold: false })] }
            ] };
          }
          return { id: newId('rem_'), type: 'card', name: '等待提示', rows: [
            { items: [Object.assign(blankBubbleModule('text', '需要你处理'), { size: 17 })] },
            { items: [Object.assign(blankBubbleModule('text', '{prompt}'), { size: 13, bold: false })] }
          ] };
        };
        const rememberRootFocus = () => document.activeElement;
        const renderRoot = () => {
          if (!modalMask.classList.contains('open')) return;
          const seq = bubbleSequence();
          const images = bubbleImageResources();
          const seqRows = seq.map((item, i) => {
            let label = '自定义卡片：' + (item.name || '未命名');
            let editButtons = '';
            if (item.type === 'quota') label = '额度卡片（内置周/5h/今日视图）';
            else if (item.type === 'card') editButtons = '<button class="hj-mbtn" data-seq-edit="' + i + '">编辑</button>';
            else if (item.type === 'choice') {
              const options = Array.isArray(item.options) ? item.options : [];
              label = 'A/B 加权选择：' + options.map((opt) => (opt.type === 'quota' ? '额度' : '卡片:' + (opt.name || '未命名')) + '(' + (opt.weight || 1) + ')').join(' / ');
              editButtons = options.map((opt, oi) => (opt.type === 'card' ? '<button class="hj-mbtn" data-seq-option-edit="' + i + ':' + oi + '">编辑 ' + String.fromCharCode(65 + oi) + '</button>' : '') +
                '<button class="hj-mbtn ghost" data-choice-toggle="' + i + ':' + oi + '">' + (opt.type === 'quota' ? '改卡片' : '改额度') + '</button>' +
                '<input class="hj-num" type="number" min="1" max="100" value="' + (opt.weight || 1) + '" data-choice-w="' + i + ':' + oi + '" title="A/B 权重" style="width:46px;"/>' +
                '<select class="hj-sel" data-opt-frame="' + i + ':' + oi + '" title="该选项气泡框" style="max-width:84px;">' + frameSelectOptions(opt.frameId || '', true) + '</select>').join('');
            }
            return '<div class="hj-seq-item" style="flex-wrap:wrap;"><b style="width:20px;">' + (i + 1) + '</b><span style="flex:1;min-width:130px;">' + escHtml(label) + '</span>' +
              '<span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;margin-left:auto;">' +
              editButtons +
              '<select class="hj-sel" data-seq-frame="' + i + '" title="此项使用的气泡框" style="max-width:92px;">' + frameSelectOptions(item.frameId || '', true) + '</select>' +
              '<button class="hj-mbtn ghost" data-seq-up="' + i + '"' + (i === 0 ? ' disabled' : '') + ' style="padding:2px 6px;">↑</button>' +
              '<button class="hj-mbtn ghost" data-seq-down="' + i + '"' + (i === seq.length - 1 ? ' disabled' : '') + ' style="padding:2px 6px;">↓</button>' +
              (seq.length > 1 ? '<button class="hj-mbtn danger" data-seq-del="' + i + '" style="padding:2px 7px;">删</button>' : '') + '</span></div>';
          }).join('');
          const galleryRows = images.length ? '<div class="hj-gallery">' + images.map((img) => {
            const uri = img.builtin ? getAsset('bubble:' + img.id) : resourceUri(img);
            return '<div class="hj-gallery-item"><img src="' + escHtml(uri || '') + '" alt=""/><span title="' + escHtml(img.name) + '">' + escHtml(img.name) + '</span><code style="font-size:9px;color:#64748b;max-width:64px;overflow:hidden;text-overflow:ellipsis;" title="' + escHtml(img.id) + '">' + escHtml(img.id) + '</code>' +
              (img.builtin ? '<small style="font-size:9px;color:#94a3b8;">内置</small>' : '<button class="hj-mbtn danger" data-del-bubble-img="' + escHtml(img.id) + '" style="padding:2px 7px;">删</button>') + '</div>';
          }).join('') + '</div>' : '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:8px;">暂无气泡图片 / GIF</div>';
          const reminders = state.reminderCards || {};
          const reminderRows = ['turn', 'alert', 'wait'].map((key) => {
            const card = reminders[key];
            return '<div class="hj-row-item"><span style="flex:1;">' + reminderLabels[key] + '：' + (card ? escHtml(card.name || reminderLabels[key]) + '（' + (card.rows || []).length + ' 行）' : '未启用，使用默认文本/额度卡') + '</span>' +
              '<button class="hj-mbtn" data-rem-edit="' + key + '">' + (card ? '编辑' : '启用/编辑') + '</button>' +
              (card ? '<button class="hj-mbtn danger" data-rem-clear="' + key + '">清除</button>' : '') + '</div>';
          }).join('');
          const lib = Array.isArray(state.moduleLibrary) ? state.moduleLibrary : [];
          const libRows = lib.length ? lib.map((m, i) => '<div class="hj-row-item"><span style="flex:1;">' + escHtml(m.moduleName || '常用模块') + ' · ' + escHtml(m.type) + '</span><button class="hj-mbtn danger" data-lib-del="' + i + '">删</button></div>').join('') : '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:6px;">暂无模块库条目；编辑卡片时点模块上的“存库”加入。</div>';
          const frames = bubbleFramesList();
          const frameAdvanced = (f) => {
            const id = escHtml(f.id);
            const safe = frameSafeOf(f);
            const slots = { big: frameSlotOf(f, 'big'), small1: frameSlotOf(f, 'small1'), small2: frameSlotOf(f, 'small2') };
            const fnum = (attr, label, val, min, max, step) => '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">' + label + '<input class="hj-num" type="number" ' + attr + '="' + id + '" value="' + escHtml(String(val)) + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" style="width:54px;"/></label>';
            const imgOptions = (cur) => '<option value="">（选图）</option>' + images.map((im) => '<option value="' + escHtml(im.id) + '"' + (im.id === cur ? ' selected' : '') + '>' + escHtml(im.name || im.id) + '</option>').join('');
            const presetOptions = (cur) => [['', '预设 经典'], ['roundrect', '圆角'], ['zigzag', '锯齿'], ['star', '星形'], ['heart', '心形'], ['diamond', '菱形']]
              .map(([v, label]) => '<option value="' + v + '"' + (v === (cur || '') ? ' selected' : '') + '>' + label + '</option>').join('');
            const slotImageRow = (kind, label, sl) => '<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:3px;">' +
              '<span style="font-size:10.5px;color:#64748b;width:32px;">' + label + '</span>' +
              '<select class="hj-sel" data-frame-slot-kind="' + id + '" data-slot="' + kind + '" style="width:68px;" title="槽位画法"><option value="svg"' + (sl.kind !== 'image' ? ' selected' : '') + '>SVG 形状</option><option value="image"' + (sl.kind === 'image' ? ' selected' : '') + '>图片</option></select>' +
              '<select class="hj-sel" data-frame-slot-img="' + id + '" data-slot="' + kind + '" style="width:104px;" title="槽位图片（来自气泡图库）">' + imgOptions(sl.imgId) + '</select>' +
              '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">图缩放<input class="hj-num" type="number" data-frame-slot-isc="' + id + '" data-slot="' + kind + '" value="' + escHtml(String(sl.imgScale)) + '" min="0.1" max="6" step="0.05" style="width:48px;"/></label>' +
              '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">透明<input class="hj-num" type="number" data-frame-slot-iop="' + id + '" data-slot="' + kind + '" value="' + escHtml(String(sl.imgOpacity)) + '" min="0" max="1" step="0.05" style="width:44px;"/></label>' +
              '</div>' +
              '<div style="display:flex;gap:4px;align-items:flex-start;margin-top:2px;">' +
              '<span style="font-size:10.5px;color:#64748b;width:32px;padding-top:4px;">' + label + '</span>' +
              '<select class="hj-sel" data-frame-slot-preset="' + id + '" data-slot="' + kind + '" style="width:88px;" title="槽位 SVG 预设（图片模式下无效；填了代码时代码优先）">' + presetOptions(sl.svgPreset) + '</select>' +
              '<textarea class="hj-textarea" data-frame-slot-code="' + id + '" data-slot="' + kind + '" placeholder="槽位 SVG 代码（留空=用预设），支持 path/circle/ellipse/rect/polygon/polyline/line/g；图片模式下无效" style="flex:1;min-width:120px;min-height:32px;font-size:10px;">' + escHtml(sl.svgCode || '') + '</textarea>' +
              '</div>';
            const cap = ['round', 'butt', 'square'].includes(f.cap) ? f.cap : 'round';
            const join = ['round', 'miter', 'bevel'].includes(f.join) ? f.join : 'round';
            const slotPaintRow = (kind, label) => {
              const p = f.slots && f.slots[kind] && f.slots[kind].paint && typeof f.slots[kind].paint === 'object' ? f.slots[kind].paint : {};
              const fld = (name, ph, w) => '<input class="hj-num" data-frame-slot-pf="' + id + '" data-slot="' + kind + '" data-pf="' + name + '" value="' + escHtml(p[name] == null ? '' : String(p[name])) + '" placeholder="' + ph + '" style="width:' + (w || 62) + 'px;" title="' + ph + '"/>';
              const sel = (name, opts) => '<select class="hj-sel" data-frame-slot-pf="' + id + '" data-slot="' + kind + '" data-pf="' + name + '" style="width:66px;"><option value="">沿用</option>' + opts.map((v) => '<option value="' + v + '"' + (p[name] === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>';
              const chk = (name, labelTxt) => '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;"><input class="hj-chk" type="checkbox" data-frame-slot-on="' + id + '" data-slot="' + kind + '" data-pf="' + name + '"' + (p[name] !== false ? ' checked' : '') + '/>' + labelTxt + '</label>';
              return '<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:3px;"><b style="font-size:10.5px;color:#475569;min-width:40px;">' + label + '</b>' + fld('fill', '底色 #hex', 72) + fld('stroke', '描边 #hex', 72) + fld('lineW', '粗细', 42) + fld('fillAlpha', '底色α 0-1', 56) + fld('lineAlpha', '描边α 0-1', 56) + fld('dash', '虚线 6 4', 62) + sel('cap', ['round', 'butt', 'square']) + sel('join', ['round', 'miter', 'bevel']) + chk('bgOn', '底色开') + chk('lineOn', '描边开') + '</div>';
            };
            return '<details style="width:100%;margin-top:2px;"><summary style="cursor:pointer;font-size:10.5px;color:#64748b;">高级：样式 / 槽位 / 安全区</summary>' +
              '<div style="font-size:10.5px;color:#64748b;margin-top:4px;">实时预览：拖动大泡/小1/小2可移动；拖蓝色安全框移动、拖四角缩放（松开即保存）</div>' +
              '<div data-frame-stage="' + id + '" style="width:300px;max-width:100%;margin-top:2px;">' + framePreviewSvg(f, 300, 205, true) + '</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">' +
                fnum('data-frame-fa', '底色α', clampNumber(f.fillAlpha, 0, 1, 1), 0, 1, 0.05) +
                fnum('data-frame-la', '描边α', clampNumber(f.lineAlpha, 0, 1, 1), 0, 1, 0.05) +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">文字色<input class="hj-num" data-frame-textcolor="' + id + '" value="' + escHtml(f.textColor || '') + '" placeholder="#hex 留空=默认" style="width:82px;" title="框级默认文字色（留空=默认；模块自身设了颜色时以模块为准）"/></label>' +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">虚线<input class="hj-num" data-frame-dash="' + id + '" value="' + escHtml(f.dash || '') + '" placeholder="如 18 10，留空=实线" style="width:64px;"/></label>' +
                '<select class="hj-sel" data-frame-cap="' + id + '" style="width:70px;" title="端点">' + ['round', 'butt', 'square'].map((v) => '<option value="' + v + '"' + (v === cap ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
                '<select class="hj-sel" data-frame-join="' + id + '" style="width:70px;" title="连接">' + ['round', 'miter', 'bevel'].map((v) => '<option value="' + v + '"' + (v === join ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
              '</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">' +
                fnum('data-frame-big-dx', '大泡X', slots.big.dx, -1026, 1026, 1) + fnum('data-frame-big-dy', '大泡Y', slots.big.dy, -700, 700, 1) + fnum('data-frame-big-sc', '大泡缩放', slots.big.scale, 0.2, 4, 0.05) +
                fnum('data-frame-s1-dx', '小1X', slots.small1.dx, -1026, 1026, 1) + fnum('data-frame-s1-dy', '小1Y', slots.small1.dy, -700, 700, 1) + fnum('data-frame-s1-sc', '小1缩放', slots.small1.scale, 0.2, 4, 0.05) +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;"><input class="hj-chk" type="checkbox" data-frame-s1-on="' + id + '"' + (slots.small1.on ? ' checked' : '') + '/>小1显示</label>' +
                fnum('data-frame-s2-dx', '小2X', slots.small2.dx, -1026, 1026, 1) + fnum('data-frame-s2-dy', '小2Y', slots.small2.dy, -700, 700, 1) + fnum('data-frame-s2-sc', '小2缩放', slots.small2.scale, 0.2, 4, 0.05) +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;"><input class="hj-chk" type="checkbox" data-frame-s2-on="' + id + '"' + (slots.small2.on ? ' checked' : '') + '/>小2显示</label>' +
              '</div>' +
              slotImageRow('big', '大泡图', slots.big) + slotImageRow('small1', '小1图', slots.small1) + slotImageRow('small2', '小2图', slots.small2) +
              '<details style="width:100%;margin-top:4px;"><summary style="cursor:pointer;font-size:10.5px;color:#64748b;">槽位默认 paint（可选，留空=沿用框级）</summary>' + slotPaintRow('big', '大泡') + slotPaintRow('small1', '小1') + slotPaintRow('small2', '小2') + '</details>' +
              '<div style="margin-top:4px;"><textarea class="hj-textarea" data-frame-path="' + id + '" placeholder="自定义 SVG path（类型=自定义时生效），支持 M/L/H/V/C/S/Q/T/A/Z 指令" style="min-height:38px;font-size:10.5px;">' + escHtml(f.path || '') + '</textarea></div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:4px;">' +
                fnum('data-frame-safe-x', '安全区x', safe.x, 0, 1026, 1) + fnum('data-frame-safe-y', '安全区y', safe.y, 0, 700, 1) + fnum('data-frame-safe-w', '宽', safe.w, 40, 1026, 1) + fnum('data-frame-safe-h', '高', safe.h, 40, 700, 1) +
                '<button class="hj-mbtn ghost" data-frame-autosafe="' + id + '" style="padding:2px 7px;">自动测量安全区</button>' +
              '</div></details>';
          };
          const customFrames = frames.filter((f) => f.id !== 'frame_classic');
          const framesHtml = '<div class="hj-card"><div class="hj-card-t"><span>气泡框库（' + frames.length + '）</span><span><select class="hj-sel" id="be-new-frame-type" style="width:84px;"><option value="classic">经典</option><option value="roundrect">圆角</option><option value="zigzag">锯齿</option><option value="custom">自定义</option></select> <button class="hj-mbtn" id="be-add-frame">+ 新建框</button></span></div>' +
            '<div class="hj-mrow"><span class="hj-mlbl">默认气泡框</span><select class="hj-sel" id="be-default-frame">' + frames.map((f) => '<option value="' + escHtml(f.id) + '"' + (f.id === state.bubbleFrameId ? ' selected' : '') + '>' + escHtml(f.name || '气泡框') + ' · ' + escHtml(FRAME_TYPE_LABEL[f.type] || f.type) + '</option>').join('') + '</select></div>' +
            '<div style="display:flex;flex-direction:column;gap:6px;">' + frames.map((f) => {
              if (f.id === 'frame_classic') {
                return '<div class="hj-row-item" style="flex-wrap:wrap;gap:6px;" data-frame-builtin="frame_classic">' +
                  framePreviewSvg(f, 72, 49) +
                  '<span style="flex:1;font-weight:600;">经典（内置只读）</span>' +
                  (f.id === state.bubbleFrameId ? '<span style="font-size:10.5px;color:#4f6ef7;font-weight:700;">默认</span>' : '<button class="hj-mbtn ghost" data-frame-use="frame_classic">设为默认</button>') +
                  '</div>';
              }
              const fi = customFrames.findIndex((x) => x.id === f.id);
              const pinnedVal = Number(f.pinned) || 0;
              const canUp = fi > 0 && (Number(customFrames[fi - 1].pinned) || 0) === pinnedVal;
              const canDown = fi >= 0 && fi < customFrames.length - 1 && (Number(customFrames[fi + 1].pinned) || 0) === pinnedVal;
              return '<div class="hj-row-item" style="flex-wrap:wrap;gap:6px;">' +
                framePreviewSvg(f, 72, 49) +
                '<input class="hj-num" data-frame-name="' + escHtml(f.id) + '" value="' + escHtml(f.name || '') + '" style="width:76px;" title="框名称"/>' +
                '<select class="hj-sel" data-frame-type="' + escHtml(f.id) + '" style="width:74px;" title="框类型">' + ['classic', 'roundrect', 'zigzag', 'custom'].map((t) => '<option value="' + t + '"' + (t === f.type ? ' selected' : '') + '>' + FRAME_TYPE_LABEL[t] + '</option>').join('') + '</select>' +
                '<span style="display:inline-flex;gap:3px;flex-shrink:0;">' +
                '<button class="hj-mbtn ghost" data-frame-pin="' + escHtml(f.id) + '" title="' + (pinnedVal ? '取消置顶' : '置顶') + '" style="padding:2px 6px;">' + (pinnedVal ? '★' : '☆') + '</button>' +
                '<button class="hj-mbtn ghost" data-frame-up="' + escHtml(f.id) + '" title="同组上移"' + (canUp ? '' : ' disabled') + ' style="padding:2px 6px;">↑</button>' +
                '<button class="hj-mbtn ghost" data-frame-down="' + escHtml(f.id) + '" title="同组下移"' + (canDown ? '' : ' disabled') + ' style="padding:2px 6px;">↓</button></span>' +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">底色<input type="color" data-frame-fill="' + escHtml(f.id) + '" value="' + escHtml(f.fill || '#FFFFFF') + '" style="width:24px;height:20px;padding:0;border:none;background:none;"/></label>' +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">描边<input type="color" data-frame-stroke="' + escHtml(f.id) + '" value="' + escHtml(f.stroke || '#203170') + '" style="width:24px;height:20px;padding:0;border:none;background:none;"/></label>' +
                '<label style="font-size:10.5px;color:#64748b;display:inline-flex;align-items:center;gap:3px;">粗细<input class="hj-num" type="number" min="0" max="60" data-frame-w="' + escHtml(f.id) + '" value="' + escHtml(String(f.lineW == null ? 18 : f.lineW)) + '" style="width:44px;"/></label>' +
                '<span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;margin-left:auto;">' +
                (f.id === state.bubbleFrameId ? '<span style="font-size:10.5px;color:#4f6ef7;font-weight:700;">默认</span>' : '<button class="hj-mbtn ghost" data-frame-use="' + escHtml(f.id) + '">设为默认</button>') +
                (frames.length > 1 ? '<button class="hj-mbtn danger" data-frame-del="' + escHtml(f.id) + '">删</button>' : '') + '</span>' + frameAdvanced(f) + '</div>';
            }).join('') + '</div>' +
            '<div style="font-size:10.5px;color:#64748b;">经典框为内置只读；其余框可新建/编辑/删。每步点击序列（含 A/B 每个选项）与卡片/提醒卡可指定框。高级里可改自定义 SVG path、底色/描边透明度、虚线/端点/连接、槽位默认 paint（底色/描边/开关）、槽位位移缩放/图片/预设或 SVG 代码、文字安全区（支持按形状或图片不透明范围自动测量）。</div></div>';
          bd.innerHTML = '<div class="hj-card"><div class="hj-card-t"><span>点击序列</span><span><button class="hj-mbtn" id="be-add-card">+ 自定义卡片</button> <button class="hj-mbtn" id="be-add-choice">+ A/B 加权选择</button> <button class="hj-mbtn ghost" id="be-reset">恢复默认</button></span></div>' +
            seqRows +
            '<div style="font-size:11px;color:#64748b;">点击交互：点角色时气泡关闭则从第 1 项弹出；正显示语录/卡片则回到第 1 项（额度卡）；已是第 1 项仅续时。点气泡在语录/自定义卡片之间切换（A/B 每轮按权重抽一个且不连续重复），最后一张再点收起。</div></div>' +
            framesHtml +
            '<div class="hj-card"><div class="hj-card-t">模块化提醒（本轮消耗 / 额度预警 / 等待）</div>' + reminderRows +
            '<div style="font-size:10.5px;color:#64748b;">卡片可自由排版文字、图片、随机语录等；占位符支持 {spent} {weekly} {today} {fivehour} {threshold} {prompt} {session} {tokens}。</div></div>' +
            '<div class="hj-card"><div class="hj-card-t"><span>模块库（' + lib.length + '）</span></div>' + libRows + '</div>' +
            '<div class="hj-card"><div class="hj-card-t"><span>气泡图库（PNG / GIF / WebP）</span><button class="hj-mbtn" id="be-add-img">+ 上传图片</button></div>' + galleryRows +
            '<div style="font-size:10.5px;color:#64748b;">图片模块和随机图片模块从图库取图，按权重随机且不连续重复。</div></div>';
          bd.querySelector('#be-add-card').onclick = () => {
            const nowSeq = bubbleSequence();
            if (nowSeq.length >= 12) { alert('点击序列最多 12 项'); return; }
            const card = { id: newId('card_'), type: 'card', name: '新卡片', rows: [{ items: [Object.assign(blankBubbleModule('text', '新模块'), { size: 16 })] }] };
            state.bubbleSequence = nowSeq.concat([card]); save();
            bubbleSeqIndex = -1;
            editingIndex = state.bubbleSequence.length - 1;
            editingOption = null;
            editingReminderKey = null;
            editingCard = cloneJson(card);
            renderEditor();
          };
          bd.querySelector('#be-add-choice').onclick = () => {
            const nowSeq = bubbleSequence();
            if (nowSeq.length >= 12) { alert('点击序列最多 12 项'); return; }
            const choice = {
              id: newId('choice_'), type: 'choice', name: 'A/B 加权选择',
              options: [
                { id: newId('opt_'), type: 'quota', weight: 1 },
                Object.assign({ id: newId('card_'), type: 'card', name: '选项 B', weight: 1, rows: [{ items: [Object.assign(blankBubbleModule('text', '新选项 B'), { size: 16 })] }] })
              ]
            };
            state.bubbleSequence = nowSeq.concat([choice]); save(); bubbleSeqIndex = -1; renderRoot();
          };
          bd.querySelector('#be-reset').onclick = () => { state.bubbleSequence = defaultBubbleSequence(); save(); bubbleSeqIndex = -1; renderRoot(); };
          bd.querySelector('#be-default-frame').onchange = (e) => { state.bubbleFrameId = e.target.value; activeFrameId = ''; save(); applyFrame(state.bubbleFrameId); renderRoot(); };
          bd.querySelector('#be-add-frame').onclick = () => {
            const typeSel = bd.querySelector('#be-new-frame-type');
            const type = ['classic', 'roundrect', 'zigzag', 'custom'].includes(typeSel.value) ? typeSel.value : 'classic';
            const list = bubbleFramesList().map((f) => Object.assign({}, f));
            if (list.filter((f) => f.id !== 'frame_classic').length >= 50) { alert('气泡框最多 50 个'); return; }
            list.unshift({
              id: newId('frame_'), name: FRAME_TYPE_LABEL[type] + '框 ' + (list.length + 1), type,
              pinned: 0, createdAt: Date.now(),
              fill: '#FFFFFF', stroke: '#203170', lineW: 18, fillAlpha: 1, lineAlpha: 1, textColor: '', dash: '', cap: 'round', join: 'round',
              path: type === 'custom' ? FRAME_CLASSIC_D : '',
              safe: { x: 115.5, y: 28, w: 677, h: 448 },
              slots: {
                big: { dx: 0, dy: 0, scale: 1, kind: 'svg', imgId: '', imgScale: 1, imgOpacity: 1 },
                small1: { dx: 0, dy: 0, scale: 1, on: true, kind: 'svg', imgId: '', imgScale: 1, imgOpacity: 1 },
                small2: { dx: 0, dy: 0, scale: 1, on: true, kind: 'svg', imgId: '', imgScale: 1, imgOpacity: 1 },
              },
            });
            state.bubbleFrames = list; save(); renderRoot();
          };
          bd.querySelectorAll('[data-seq-frame]').forEach((sel) => {
            sel.onchange = () => {
              const arr = bubbleSequence().slice();
              const i = Number(sel.dataset.seqFrame);
              if (!arr[i]) return;
              const item = Object.assign({}, arr[i]);
              if (sel.value) item.frameId = sel.value; else delete item.frameId;
              arr[i] = item; state.bubbleSequence = arr; save();
            };
          });
          bd.querySelectorAll('[data-opt-frame]').forEach((sel) => {
            sel.onchange = () => {
              const [si, oi] = sel.dataset.optFrame.split(':').map(Number);
              const arr = bubbleSequence().slice();
              const choice = cloneJson(arr[si]);
              if (!choice || !Array.isArray(choice.options) || !choice.options[oi]) return;
              if (sel.value) choice.options[oi].frameId = sel.value; else delete choice.options[oi].frameId;
              arr[si] = choice; state.bubbleSequence = arr; save();
            };
          });
          bd.querySelectorAll('[data-frame-use]').forEach((btn) => {
            btn.onclick = () => { state.bubbleFrameId = btn.dataset.frameUse; activeFrameId = ''; save(); applyFrame(state.bubbleFrameId); renderRoot(); };
          });
          bd.querySelectorAll('[data-frame-pin]').forEach((btn) => {
            btn.onclick = () => {
              const list = bubbleFramesList().map((f) => cloneJson(f));
              const f = list.find((x) => x.id === btn.dataset.framePin);
              if (!f) return;
              const on = !(Number(f.pinned) || 0);
              f.pinned = on ? 1 : 0;
              if (on) f.createdAt = Date.now();
              const classic = list.find((x) => x.id === 'frame_classic');
              const customs = list.filter((x) => x.id !== 'frame_classic').sort((a, b) => (b.pinned - a.pinned) || (b.createdAt - a.createdAt));
              state.bubbleFrames = customs.concat(classic ? [classic] : []);
              save(); renderRoot();
            };
          });
          const moveFrame = (id, delta) => {
            const list = bubbleFramesList().filter((f) => f.id !== 'frame_classic').map((f) => cloneJson(f));
            const i = list.findIndex((f) => f.id === id);
            const j = i + delta;
            if (i < 0 || j < 0 || j >= list.length) return;
            if ((Number(list[i].pinned) || 0) !== (Number(list[j].pinned) || 0)) return;
            const moved = list[i]; list[i] = list[j]; list[j] = moved;
            const base = Date.now() + list.length + 1;
            list.forEach((fr, idx) => { fr.createdAt = base - idx; });
            const classic = bubbleFramesList().find((x) => x.id === 'frame_classic');
            state.bubbleFrames = list.concat(classic ? [cloneJson(classic)] : []);
            save(); renderRoot();
          };
          bd.querySelectorAll('[data-frame-up]').forEach((btn) => { btn.onclick = () => moveFrame(btn.dataset.frameUp, -1); });
          bd.querySelectorAll('[data-frame-down]').forEach((btn) => { btn.onclick = () => moveFrame(btn.dataset.frameDown, 1); });
          bd.querySelectorAll('[data-frame-del]').forEach((btn) => {
            btn.onclick = () => {
              const id = btn.dataset.frameDel;
              const list = bubbleFramesList().filter((f) => f.id !== id);
              if (!list.length) return;
              state.bubbleFrames = list.map((f) => Object.assign({}, f));
              if (state.bubbleFrameId === id) state.bubbleFrameId = list[0].id;
              const clear = (obj) => { if (obj && obj.frameId === id) delete obj.frameId; };
              state.bubbleSequence = bubbleSequence().slice().map((item) => {
                const copy = cloneJson(item);
                clear(copy);
                if (Array.isArray(copy.options)) copy.options.forEach(clear);
                return copy;
              });
              if (state.reminderCards) Object.keys(state.reminderCards).forEach((k) => clear(state.reminderCards[k]));
              save(); applyFrame(state.bubbleFrameId); renderRoot();
            };
          });
          bd.querySelectorAll('[data-frame-name]').forEach((inp) => {
            inp.onchange = () => {
              const id = inp.dataset.frameName;
              const arr = bubbleFramesList().map((f) => Object.assign({}, f));
              const f = arr.find((x) => x.id === id);
              if (!f) return;
              f.name = String(inp.value || '').trim().slice(0, 24) || '气泡框';
              state.bubbleFrames = arr; save(); renderRoot();
            };
          });
          const patchFrame = (id, patch, rerender) => {
            const arr = bubbleFramesList().map((f) => Object.assign({}, f));
            const f = arr.find((x) => x.id === id);
            if (!f) return;
            Object.assign(f, patch);
            state.bubbleFrames = arr; save();
            applyFrame(activeFrameId || state.bubbleFrameId);
            if (rerender) renderRoot();
          };
          const slotsOfFrame = (f) => {
            if (!f.slots || typeof f.slots !== 'object') f.slots = {};
            for (const k of ['big', 'small1', 'small2']) {
              if (!f.slots[k] || typeof f.slots[k] !== 'object') f.slots[k] = { dx: 0, dy: 0, scale: 1, on: true, kind: 'svg', imgId: '', imgScale: 1, imgOpacity: 1 };
            }
            return f.slots;
          };
          const mutateFrame = (id, fn, rerender) => {
            const arr = bubbleFramesList().map((f) => cloneJson(f));
            const f = arr.find((x) => x.id === id);
            if (!f) return;
            fn(f);
            state.bubbleFrames = arr; save();
            applyFrame(activeFrameId || state.bubbleFrameId);
            if (rerender !== false) renderRoot();
          };
          bd.querySelectorAll('[data-frame-type]').forEach((sel) => {
            sel.onchange = () => {
              const id = sel.dataset.frameType;
              const next = ['classic', 'roundrect', 'zigzag', 'custom'].includes(sel.value) ? sel.value : 'classic';
              mutateFrame(id, (f) => { if (next === 'custom' && !f.path) f.path = FRAME_D[f.type] || FRAME_CLASSIC_D; f.type = next; });
            };
          });
          bd.querySelectorAll('[data-frame-fill]').forEach((inp) => { inp.onchange = () => patchFrame(inp.dataset.frameFill, { fill: /^#[0-9a-fA-F]{6}$/.test(inp.value) ? inp.value : '#FFFFFF' }, true); });
          bd.querySelectorAll('[data-frame-stroke]').forEach((inp) => { inp.onchange = () => patchFrame(inp.dataset.frameStroke, { stroke: /^#[0-9a-fA-F]{6}$/.test(inp.value) ? inp.value : '#203170' }, true); });
          bd.querySelectorAll('[data-frame-w]').forEach((inp) => { inp.onchange = () => patchFrame(inp.dataset.frameW, { lineW: clampNumber(inp.value, 0, 60, 18) }, true); });
          bd.querySelectorAll('[data-frame-textcolor]').forEach((inp) => {
            inp.onchange = () => {
              const raw = String(inp.value || '').trim();
              if (raw && !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) { alert('文字色请写 #RGB 或 #RRGGBB，留空=默认'); return; }
              patchFrame(inp.dataset.frameTextcolor, { textColor: raw }, true);
            };
          });
          const bindFrameNum = (attr, apply) => {
            bd.querySelectorAll('[' + attr + ']').forEach((inp) => {
              inp.onchange = () => mutateFrame(inp.getAttribute(attr), (f) => apply(f, inp.value));
            });
          };
          bindFrameNum('data-frame-fa', (f, v) => { f.fillAlpha = clampNumber(v, 0, 1, 1); });
          bindFrameNum('data-frame-la', (f, v) => { f.lineAlpha = clampNumber(v, 0, 1, 1); });
          bindFrameNum('data-frame-big-dx', (f, v) => { slotsOfFrame(f).big.dx = clampNumber(v, -1026, 1026, 0); });
          bindFrameNum('data-frame-big-dy', (f, v) => { slotsOfFrame(f).big.dy = clampNumber(v, -700, 700, 0); });
          bindFrameNum('data-frame-big-sc', (f, v) => { slotsOfFrame(f).big.scale = clampNumber(v, 0.2, 4, 1); });
          bindFrameNum('data-frame-s1-dx', (f, v) => { slotsOfFrame(f).small1.dx = clampNumber(v, -1026, 1026, 0); });
          bindFrameNum('data-frame-s1-dy', (f, v) => { slotsOfFrame(f).small1.dy = clampNumber(v, -700, 700, 0); });
          bindFrameNum('data-frame-s1-sc', (f, v) => { slotsOfFrame(f).small1.scale = clampNumber(v, 0.2, 4, 1); });
          bindFrameNum('data-frame-s2-dx', (f, v) => { slotsOfFrame(f).small2.dx = clampNumber(v, -1026, 1026, 0); });
          bindFrameNum('data-frame-s2-dy', (f, v) => { slotsOfFrame(f).small2.dy = clampNumber(v, -700, 700, 0); });
          bindFrameNum('data-frame-s2-sc', (f, v) => { slotsOfFrame(f).small2.scale = clampNumber(v, 0.2, 4, 1); });
          bd.querySelectorAll('[data-frame-s1-on]').forEach((inp) => { inp.onchange = () => mutateFrame(inp.dataset.frameS1On, (f) => { slotsOfFrame(f).small1.on = inp.checked; }); });
          bd.querySelectorAll('[data-frame-s2-on]').forEach((inp) => { inp.onchange = () => mutateFrame(inp.dataset.frameS2On, (f) => { slotsOfFrame(f).small2.on = inp.checked; }); });
          bd.querySelectorAll('[data-frame-slot-kind]').forEach((sel) => {
            sel.onchange = () => mutateFrame(sel.dataset.frameSlotKind, (f) => { const sl = slotsOfFrame(f)[sel.dataset.slot]; if (sl) sl.kind = sel.value === 'image' ? 'image' : 'svg'; });
          });
          bd.querySelectorAll('[data-frame-slot-img]').forEach((sel) => {
            sel.onchange = () => mutateFrame(sel.dataset.frameSlotImg, (f) => { const sl = slotsOfFrame(f)[sel.dataset.slot]; if (sl) sl.imgId = /^[a-zA-Z0-9_-]+$/.test(sel.value) ? sel.value : ''; });
          });
          bd.querySelectorAll('[data-frame-slot-isc]').forEach((inp) => {
            inp.onchange = () => mutateFrame(inp.dataset.frameSlotIsc, (f) => { const sl = slotsOfFrame(f)[inp.dataset.slot]; if (sl) sl.imgScale = clampNumber(inp.value, 0.1, 6, 1); });
          });
          bd.querySelectorAll('[data-frame-slot-iop]').forEach((inp) => {
            inp.onchange = () => mutateFrame(inp.dataset.frameSlotIop, (f) => { const sl = slotsOfFrame(f)[inp.dataset.slot]; if (sl) sl.imgOpacity = clampNumber(inp.value, 0, 1, 1); });
          });
          bd.querySelectorAll('[data-frame-slot-preset]').forEach((sel) => {
            sel.onchange = () => mutateFrame(sel.dataset.frameSlotPreset, (f) => {
              const sl = slotsOfFrame(f)[sel.dataset.slot];
              if (!sl) return;
              if (sel.value) sl.svgPreset = sel.value; else delete sl.svgPreset;
            });
          });
          bd.querySelectorAll('[data-frame-slot-code]').forEach((ta) => {
            ta.onchange = () => {
              const raw = String(ta.value || '').trim().slice(0, 4000);
              const cleaned = raw ? cleanSvgCode(raw) : '';
              if (raw && !cleaned) { alert('槽位 SVG 代码无效或包含不允许的标签/属性/外链'); return; }
              mutateFrame(ta.dataset.frameSlotCode, (f) => {
                const sl = slotsOfFrame(f)[ta.dataset.slot];
                if (!sl) return;
                if (cleaned) sl.svgCode = cleaned; else delete sl.svgCode;
              });
            };
          });
          const writeSlotPaint = (id, kind, pf, value) => mutateFrame(id, (f) => {
            const sl = slotsOfFrame(f)[kind];
            if (!sl) return;
            if (!sl.paint || typeof sl.paint !== 'object') sl.paint = {};
            if (value === undefined || value === '') delete sl.paint[pf]; else sl.paint[pf] = value;
            if (!Object.keys(sl.paint).length) delete sl.paint;
          });
          bd.querySelectorAll('[data-frame-slot-pf]').forEach((el) => {
            el.onchange = () => {
              const id = el.dataset.frameSlotPf, kind = el.dataset.slot, pf = el.dataset.pf;
              const raw = String(el.value == null ? '' : el.value).trim();
              if (!raw) { writeSlotPaint(id, kind, pf, ''); return; }
              if (pf === 'fill' || pf === 'stroke') {
                if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) { alert('颜色请写 #RGB 或 #RRGGBB'); return; }
                writeSlotPaint(id, kind, pf, raw);
              } else if (pf === 'lineW') writeSlotPaint(id, kind, pf, Math.round(clampNumber(raw, 0, 60, 18)));
              else if (pf === 'fillAlpha' || pf === 'lineAlpha') writeSlotPaint(id, kind, pf, clampNumber(raw, 0, 1, 1));
              else if (pf === 'dash') {
                if (!/^[0-9][0-9.,\\s]*$/.test(raw)) { alert('虚线请填数字，如 6 4'); return; }
                writeSlotPaint(id, kind, pf, raw);
              } else if (pf === 'cap' || pf === 'join') writeSlotPaint(id, kind, pf, raw);
            };
          });
          bd.querySelectorAll('[data-frame-slot-on]').forEach((cb) => {
            cb.onchange = () => writeSlotPaint(cb.dataset.frameSlotOn, cb.dataset.slot, cb.dataset.pf, cb.checked);
          });
          bd.querySelectorAll('[data-frame-dash]').forEach((inp) => {
            inp.onchange = () => {
              const raw = String(inp.value || '').trim().slice(0, 40);
              if (raw && !/^[0-9][0-9.,\\s]*$/.test(raw)) { alert('虚线格式示例：18 10（空格/逗号分隔的数字）'); return; }
              mutateFrame(inp.dataset.frameDash, (f) => { f.dash = raw; });
            };
          });
          bd.querySelectorAll('[data-frame-cap]').forEach((sel) => { sel.onchange = () => mutateFrame(sel.dataset.frameCap, (f) => { f.cap = ['round', 'butt', 'square'].includes(sel.value) ? sel.value : 'round'; }); });
          bd.querySelectorAll('[data-frame-join]').forEach((sel) => { sel.onchange = () => mutateFrame(sel.dataset.frameJoin, (f) => { f.join = ['round', 'miter', 'bevel'].includes(sel.value) ? sel.value : 'round'; }); });
          bd.querySelectorAll('[data-frame-path]').forEach((ta) => {
            ta.onchange = () => {
              const raw = String(ta.value || '').trim().slice(0, 4000);
              if (raw && !/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\\s+-]+$/.test(raw)) { alert('自定义 path 仅支持 SVG 路径指令（M/L/H/V/C/S/Q/T/A/Z）与数字'); return; }
              mutateFrame(ta.dataset.framePath, (f) => { f.path = raw; if (raw) f.type = 'custom'; });
            };
          });
          const bindSafe = (attr, field, min, max, fallback) => {
            bd.querySelectorAll('[' + attr + ']').forEach((inp) => {
              inp.onchange = () => mutateFrame(inp.getAttribute(attr), (f) => {
                const safe = frameSafeOf(f);
                safe[field] = clampNumber(inp.value, min, max, fallback == null ? safe[field] : fallback);
                if (field === 'w') safe.x = Math.min(safe.x, 1026 - safe.w);
                if (field === 'h') safe.y = Math.min(safe.y, 700 - safe.h);
                if (field === 'x') safe.x = Math.min(safe.x, 1026 - safe.w);
                if (field === 'y') safe.y = Math.min(safe.y, 700 - safe.h);
                f.safe = safe;
              });
            });
          };
          bindSafe('data-frame-safe-x', 'x', 0, 1026);
          bindSafe('data-frame-safe-y', 'y', 0, 700);
          bindSafe('data-frame-safe-w', 'w', 40, 1026);
          bindSafe('data-frame-safe-h', 'h', 40, 700);
          bd.querySelectorAll('[data-frame-autosafe]').forEach((btn) => {
            btn.onclick = async () => {
              const id = btn.dataset.frameAutosafe;
              const f = frameById(id);
              btn.disabled = true;
              btn.textContent = '测量中…';
              const safe = await measureFrameAutoSafe(f);
              btn.disabled = false;
              btn.textContent = '自动测量安全区';
              if (!safe) { alert('无法自动测量该框的安全区（形状路径无效或内部空间过小）'); return; }
              mutateFrame(id, (x) => { x.safe = safe; });
            };
          });
          // 框编辑预览：拖槽位 / 拖安全区 / 四角缩放安全区（松开即保存，拖动中仅重画预览）。
          bd.querySelectorAll('[data-frame-stage]').forEach((stage) => {
            const frameId = stage.dataset.frameStage;
            const pointFromEvent = (ev) => {
              const svg = stage.querySelector('svg');
              if (!svg) return null;
              const r = svg.getBoundingClientRect();
              return { x: (ev.clientX - r.left) / Math.max(1, r.width) * 1026, y: (ev.clientY - r.top) / Math.max(1, r.height) * 700 };
            };
            let drag = null;
            const clampSafeRect = (r) => {
              const w = Math.round(clampNumber(r.w, 40, 1026, 40));
              const h = Math.round(clampNumber(r.h, 40, 700, 40));
              return {
                x: Math.round(clampNumber(r.x, 0, 1026 - w, 0)),
                y: Math.round(clampNumber(r.y, 0, 700 - h, 0)),
                w, h
              };
            };
            const paintDraft = () => {
              if (!drag) return;
              stage.innerHTML = framePreviewSvg(drag.draft, 300, 205, true);
            };
            const finishDrag = (ev, commit) => {
              if (!drag) return;
              const current = drag;
              drag = null;
              window.removeEventListener('pointermove', onDragMove);
              window.removeEventListener('pointerup', onDragUp);
              window.removeEventListener('pointercancel', onDragCancel);
              try { if (current.el && current.el.releasePointerCapture) current.el.releasePointerCapture(ev.pointerId); } catch {}
              if (commit && current.moved) {
                mutateFrame(frameId, (f) => {
                  if (current.type === 'slot') {
                    const sl = slotsOfFrame(f)[current.kind];
                    const ds = current.draft.slots && current.draft.slots[current.kind];
                    if (sl && ds) { sl.dx = ds.dx; sl.dy = ds.dy; }
                  } else if (current.type === 'safe') {
                    f.safe = frameSafeOf(current.draft);
                  }
                });
              }
            };
            const onDragMove = (ev) => {
              if (!drag) return;
              ev.preventDefault();
              const p = pointFromEvent(ev);
              if (!p) return;
              const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
              if (Math.abs(dx) > 1 || Math.abs(dy) > 1) drag.moved = true;
              if (drag.type === 'slot') {
                const sl = drag.draft.slots && drag.draft.slots[drag.kind];
                if (!sl) return;
                sl.dx = Math.round(clampNumber(drag.origDx + dx, -1026, 1026, 0));
                sl.dy = Math.round(clampNumber(drag.origDy + dy, -700, 700, 0));
              } else {
                const o = drag.orig;
                if (drag.mode === 'move') {
                  drag.draft.safe = {
                    x: Math.round(clampNumber(o.x + dx, 0, 1026 - o.w, 0)),
                    y: Math.round(clampNumber(o.y + dy, 0, 700 - o.h, 0)),
                    w: o.w, h: o.h
                  };
                } else {
                  let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
                  if (drag.mode === 'nw' || drag.mode === 'sw') x1 = Math.round(clampNumber(o.x + dx, 0, 1026, 0));
                  if (drag.mode === 'ne' || drag.mode === 'se') x2 = Math.round(clampNumber(o.x + o.w + dx, 0, 1026, 0));
                  if (drag.mode === 'nw' || drag.mode === 'ne') y1 = Math.round(clampNumber(o.y + dy, 0, 700, 0));
                  if (drag.mode === 'sw' || drag.mode === 'se') y2 = Math.round(clampNumber(o.y + o.h + dy, 0, 700, 0));
                  if (x2 - x1 < 40) { if (drag.mode === 'nw' || drag.mode === 'sw') x1 = x2 - 40; else x2 = x1 + 40; }
                  if (y2 - y1 < 40) { if (drag.mode === 'nw' || drag.mode === 'ne') y1 = y2 - 40; else y2 = y1 + 40; }
                  drag.draft.safe = clampSafeRect({ x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
                }
              }
              paintDraft();
            };
            const onDragUp = (ev) => finishDrag(ev, true);
            const onDragCancel = (ev) => { finishDrag(ev, false); renderRoot(); };
            stage.addEventListener('pointerdown', (ev) => {
              const target = ev.target && ev.target.closest ? ev.target.closest('[data-drag-slot],[data-drag-safe]') : null;
              if (!target) return;
              const f = bubbleFramesList().find((x) => x.id === frameId);
              if (!f) return;
              const start = pointFromEvent(ev);
              if (!start) return;
              ev.preventDefault();
              ev.stopPropagation();
              const draft = cloneJson(f);
              slotsOfFrame(draft);
              if (target.hasAttribute('data-drag-slot')) {
                const kind = target.getAttribute('data-drag-slot');
                const sl = frameSlotOf(f, kind);
                drag = { type: 'slot', kind, draft, start, origDx: sl.dx, origDy: sl.dy, el: target, moved: false };
              } else {
                const mode = target.getAttribute('data-drag-safe') || 'move';
                drag = { type: 'safe', mode, draft, start, orig: frameSafeOf(f), el: target, moved: false };
              }
              try { target.setPointerCapture(ev.pointerId); } catch {}
              window.addEventListener('pointermove', onDragMove, { passive: false });
              window.addEventListener('pointerup', onDragUp);
              window.addEventListener('pointercancel', onDragCancel);
            });
          });
          bd.querySelector('#be-add-img').onclick = () => pickImageFile((name, uri) => {
            addResource({ id: newId('bi_'), name, kind: 'bubble', uri });
            setTimeout(() => { if (editingCard) renderEditor(); else renderRoot(); }, 150);
          });
          bd.querySelectorAll('[data-seq-up]').forEach((btn) => { btn.onclick = () => { const i = Number(btn.dataset.seqUp); if (i <= 0) return; const arr = bubbleSequence().slice(); [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; state.bubbleSequence = arr; save(); renderRoot(); }; });
          bd.querySelectorAll('[data-seq-down]').forEach((btn) => { btn.onclick = () => { const arr = bubbleSequence().slice(); const i = Number(btn.dataset.seqDown); if (i >= arr.length - 1) return; [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; state.bubbleSequence = arr; save(); renderRoot(); }; });
          bd.querySelectorAll('[data-seq-del]').forEach((btn) => { btn.onclick = () => { const arr = bubbleSequence().slice(); arr.splice(Number(btn.dataset.seqDel), 1); state.bubbleSequence = arr.length ? arr : defaultBubbleSequence(); save(); bubbleSeqIndex = -1; renderRoot(); }; });
          bd.querySelectorAll('[data-seq-edit]').forEach((btn) => { btn.onclick = () => { editingIndex = Number(btn.dataset.seqEdit); editingOption = null; editingReminderKey = null; editingCard = cloneJson(bubbleSequence()[editingIndex]); renderEditor(); }; });
          bd.querySelectorAll('[data-seq-option-edit]').forEach((btn) => { btn.onclick = () => { const [si, oi] = btn.dataset.seqOptionEdit.split(':').map(Number); const choice = bubbleSequence()[si]; if (!choice || !choice.options[oi]) return; editingIndex = si; editingOption = oi; editingReminderKey = null; editingCard = cloneJson(choice.options[oi]); renderEditor(); }; });
          bd.querySelectorAll('[data-choice-w]').forEach((inp) => { inp.onchange = () => { const [si, oi] = inp.dataset.choiceW.split(':').map(Number); const arr = bubbleSequence().slice(); const choice = cloneJson(arr[si]); if (!choice.options[oi]) return; choice.options[oi].weight = clampNumber(inp.value, 1, 100, 1); arr[si] = choice; state.bubbleSequence = arr; save(); renderRoot(); }; });
          bd.querySelectorAll('[data-choice-toggle]').forEach((btn) => { btn.onclick = () => { const [si, oi] = btn.dataset.choiceToggle.split(':').map(Number); const arr = bubbleSequence().slice(); const choice = cloneJson(arr[si]); const opt = choice && choice.options[oi]; if (!opt) return; const weight = opt.weight || 1; if (opt.type === 'quota') { const label = String.fromCharCode(65 + oi); choice.options[oi] = { id: newId('card_'), type: 'card', name: '选项 ' + label, weight, rows: [{ items: [Object.assign(blankBubbleModule('text', '新选项 ' + label), { size: 16 })] }] }; } else { choice.options[oi] = { id: newId('opt_'), type: 'quota', weight }; } arr[si] = choice; state.bubbleSequence = arr; save(); renderRoot(); }; });
          bd.querySelectorAll('[data-rem-edit]').forEach((btn) => { btn.onclick = () => { const key = btn.dataset.remEdit; editingReminderKey = key; editingIndex = -1; editingOption = null; const card = state.reminderCards && state.reminderCards[key]; editingCard = cloneJson(card || defaultReminderCard(key)); renderEditor(); }; });
          bd.querySelectorAll('[data-rem-clear]').forEach((btn) => { btn.onclick = () => { const key = btn.dataset.remClear; const cards = Object.assign({ turn: null, alert: null, wait: null }, state.reminderCards || {}); cards[key] = null; state.reminderCards = cards; save(); renderRoot(); }; });
          bd.querySelectorAll('[data-lib-del]').forEach((btn) => { btn.onclick = () => { const idx = Number(btn.dataset.libDel); const lib = (state.moduleLibrary || []).slice(); lib.splice(idx, 1); state.moduleLibrary = lib; save(); renderRoot(); }; });
          bd.querySelectorAll('[data-del-bubble-img]').forEach((btn) => { btn.onclick = () => {
            const imgId = btn.dataset.delBubbleImg;
            deleteResource(imgId);
            const frames = bubbleFramesList().map((f) => cloneJson(f));
            let used = false;
            frames.forEach((f) => {
              ['big', 'small1', 'small2'].forEach((k) => {
                const sl = f.slots && f.slots[k];
                if (sl && sl.imgId === imgId) { sl.imgId = ''; sl.kind = 'svg'; used = true; }
              });
            });
            if (used) { state.bubbleFrames = frames; save(); applyFrame(activeFrameId || state.bubbleFrameId); }
            setTimeout(renderRoot, 120);
          }; });
        };
        const renderEditor = () => {
          if (!modalMask.classList.contains('open')) return;
          const images = bubbleImageResources();
          const imageOpts = (current) => '<option value="">（请选择）</option>' + images.map((img) => '<option value="' + escHtml(img.id) + '"' + (img.id === current ? ' selected' : '') + '>' + escHtml(img.name) + '</option>').join('');
          const galleryHint = images.length
            ? '<div style="font-size:10.5px;color:#64748b;">可用图片ID：' + images.map((img) => escHtml(img.name) + ' = ' + escHtml(img.id)).join('；') + '</div>'
            : '<div style="font-size:10.5px;color:#94a3b8;">请先在气泡图库上传图片</div>';
          const modTypes = ['text','link','randomQuote','randomText','quota','fivehour','today','session','tokens','image','randomImage'];
          const rowsHtml = editingCard.rows.map((row, ri) => {
            const itemsHtml = row.items.map((mod, ii) => {
              let extra = '';
              if (mod.type === 'text') extra = '<input class="hj-textarea" data-field="text" placeholder="文字内容 / 支持占位符 {quota}{fivehour}{today}{weekly}{weekly_reset}{third_reset}{session}{tokens}{spent}{prompt}" style="min-height:0;padding:4px 6px;" value="' + escHtml(mod.text || '') + '"/>';
              else if (mod.type === 'link') extra = '<input class="hj-textarea" data-field="text" placeholder="链接文字" style="min-height:0;padding:4px 6px;" value="' + escHtml(mod.text || '') + '"/>' +
                '<input class="hj-textarea" data-field="href" placeholder="https://example.com" style="min-height:0;padding:4px 6px;" value="' + escHtml(mod.href || '') + '"/>';
              else if (mod.type === 'randomQuote') extra = '<div style="font-size:10.5px;color:#64748b;">从“哈基米语录设置”的语录库随机抽一条</div>';
              else if (mod.type === 'randomText') extra = '<textarea class="hj-textarea" data-field="randomText" placeholder="每行：权重|文本" style="min-height:44px;">' + escHtml((mod.randomText || []).map((x) => x.weight + '|' + x.text).join('\\n')) + '</textarea>';
              else if (mod.type === 'image') extra = '<select class="hj-sel" data-field="imageId">' + imageOpts(mod.imageId) + '</select>';
              else if (mod.type === 'randomImage') extra = '<textarea class="hj-textarea" data-field="randomImage" placeholder="每行：权重|图库图片ID" style="min-height:44px;">' + escHtml((mod.randomImage || []).map((x) => x.weight + '|' + x.imageId).join('\\n')) + '</textarea>' + galleryHint;
              else extra = '<div style="font-size:10.5px;color:#64748b;">动态值：' + escHtml(mod.type) + '</div>';
              return '<div class="hj-edit-item" data-row="' + ri + '" data-item="' + ii + '">' +
                '<div class="hj-edit-bar"><span class="hj-drag-handle" draggable="true" data-drag="item">⠿ 拖拽</span>' +
                '<select class="hj-sel" data-field="type" style="max-width:110px;">' + modTypes.map((t) => '<option value="' + t + '"' + (t === mod.type ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
                '<input class="hj-num" data-field="size" type="number" min="8" max="40" value="' + mod.size + '" style="width:48px;" title="字号 px"/>' +
                '<label><input class="hj-chk" data-field="bold" type="checkbox"' + (mod.bold ? ' checked' : '') + '/> B</label>' +
                '<label><input class="hj-chk" data-field="italic" type="checkbox"' + (mod.italic ? ' checked' : '') + '/> I</label>' +
                '<label><input class="hj-chk" data-field="underline" type="checkbox"' + (mod.underline ? ' checked' : '') + '/> U</label>' +
                '<span style="flex:1;"></span><button class="hj-mbtn ghost" data-mod-lib="' + ri + ':' + ii + '" title="存入模块库">存库</button>' +
                '<button class="hj-mbtn ghost" data-mod-up="' + ri + ':' + ii + '">↑</button><button class="hj-mbtn ghost" data-mod-down="' + ri + ':' + ii + '">↓</button>' +
                (ri > 0 ? '<button class="hj-mbtn ghost" data-mod-merge-up="' + ri + ':' + ii + '">并入上行</button>' : '') +
                '<button class="hj-mbtn ghost" data-mod-split="' + ri + ':' + ii + '">拆行</button><button class="hj-mbtn danger" data-mod-del="' + ri + ':' + ii + '">删</button></div>' +
                extra +
                '<div class="hj-edit-bar"><span style="font-size:10.5px;color:#64748b;">字体</span><input class="hj-num" data-field="font" placeholder="可选字体族" value="' + escHtml(mod.font || '') + '" style="width:96px;" title="自定义字体族"/>' +
                '<span style="font-size:10.5px;color:#64748b;">文字</span><select class="hj-sel" data-field="rgb" style="max-width:94px;">' + rgbOptions(mod.rgb) + '</select>' +
                '<input class="hj-num" data-field="color" value="' + escHtml(mod.color || '') + '" style="width:74px;" title="纯色 #hex"/>' +
                '<span style="font-size:10.5px;color:#64748b;">底色</span><select class="hj-sel" data-field="bgRgb" style="max-width:94px;">' + rgbOptions(mod.bgRgb) + '</select>' +
                '<input class="hj-num" data-field="bg" value="' + escHtml(mod.bg || '') + '" style="width:74px;" title="底色 #hex"/></div></div>';
            }).join('');
            return '<div class="hj-edit-row" data-row="' + ri + '"><div class="hj-edit-bar"><span class="hj-drag-handle" draggable="true" data-drag="row">⠿ 拖拽整行</span><b>第 ' + (ri + 1) + ' 行</b>' +
              '<button class="hj-mbtn ghost" data-row-up="' + ri + '">↑</button><button class="hj-mbtn ghost" data-row-down="' + ri + '">↓</button>' +
              (ri > 0 ? '<button class="hj-mbtn ghost" data-row-merge-up="' + ri + '">并入上行</button>' : '') +
              '<span style="flex:1;"></span><button class="hj-mbtn" data-row-add="' + ri + '">+ 模块</button><button class="hj-mbtn danger" data-row-del="' + ri + '">删行</button></div>' +
              (itemsHtml || '<div style="font-size:10.5px;color:#94a3b8;text-align:center;">空行</div>') + '</div>';
          }).join('');
          const lib = Array.isArray(state.moduleLibrary) ? state.moduleLibrary : [];
          const rowOptions = editingCard.rows.map((_, r) => '<option value="' + r + '">第 ' + (r + 1) + ' 行</option>').join('');
          const libEditor = '<div class="hj-card"><div class="hj-card-t">模块库（插入到所选行）</div>' +
            (editingCard.rows.length ? '<select class="hj-sel" id="be-lib-row" style="margin-bottom:6px;">' + rowOptions + '</select>' : '<div style="font-size:10.5px;color:#94a3b8;">当前卡片没有行，先添加一行。</div>') +
            (lib.length ? lib.map((m, i) => '<button class="hj-mbtn ghost" draggable="true" data-lib-insert="' + i + '" title="点击插入所选行，或拖到目标模块/行" style="margin:3px;">' + escHtml(m.moduleName || '常用模块') + ' · ' + escHtml(m.type) + '</button>').join('') : '<div style="font-size:11px;color:#94a3b8;">暂无模块库条目；点模块上的“存库”保存。</div>') + '</div>';
          bd.innerHTML = '<div class="hj-card"><div class="hj-card-t"><button class="hj-mbtn ghost" id="be-back">← 返回并保存</button><button class="hj-mbtn ghost" id="be-cancel-edit">返回不保存</button></div>' +
            '<div class="hj-mrow"><span class="hj-mlbl">卡片名</span><input class="hj-textarea" id="be-card-name" style="min-height:0;padding:4px 7px;" value="' + escHtml(editingCard.name || '') + '"/></div>' +
            '<div class="hj-mrow"><span class="hj-mlbl">气泡框</span><select class="hj-sel" id="be-card-frame">' + frameSelectOptions(editingCard.frameId || '', true) + '</select><span style="font-size:10.5px;color:#64748b;">此卡片/提醒使用</span></div>' +
            '<div style="font-size:10.5px;color:#64748b;">拖拽 ⠿ 可重排整行/模块；触摸端长按 ⠿ 0.4 秒后拖动；支持并入上行、拆行、模块库。每卡最多 6 行、每行 6 个模块。占位符 {quota} {fivehour} {today} {session} {tokens} {spent} {weekly} {prompt}。</div></div>' +
            '<div id="be-edit-body" style="display:flex;flex-direction:column;gap:8px;">' + rowsHtml + '</div>' +
            '<button class="hj-mbtn" id="be-add-row">+ 添加一行</button>' + libEditor;
          const isReminderEdit = Boolean(editingReminderKey);
          const finishEdit = (saveChanges) => {
            if (saveChanges) {
              if (isReminderEdit) {
                const cards = Object.assign({ turn: null, alert: null, wait: null }, state.reminderCards || {});
                cards[editingReminderKey] = cloneJson(editingCard);
                state.reminderCards = cards;
                save();
              } else if (editingIndex >= 0) {
                const arr = bubbleSequence().slice();
                if (editingOption !== null) {
                  const choice = cloneJson(arr[editingIndex]);
                  const weight = choice.options[editingOption]?.weight || 1;
                  choice.options[editingOption] = Object.assign({}, cloneJson(editingCard), { weight });
                  arr[editingIndex] = choice;
                } else {
                  arr[editingIndex] = cloneJson(editingCard);
                }
                state.bubbleSequence = arr;
                save();
              }
              bubbleSeqIndex = -1;
            }
            editingCard = null; editingIndex = -1; editingOption = null; editingReminderKey = null;
            renderRoot();
          };
          bd.querySelector('#be-card-name').oninput = (e) => { editingCard.name = e.target.value; };
          const cardFrameSel = bd.querySelector('#be-card-frame');
          if (cardFrameSel) cardFrameSel.onchange = () => {
            if (cardFrameSel.value) editingCard.frameId = cardFrameSel.value;
            else delete editingCard.frameId;
          };
          bd.querySelector('#be-back').onclick = () => finishEdit(true);
          bd.querySelector('#be-cancel-edit').onclick = () => finishEdit(false);
          bd.querySelector('#be-add-row').onclick = () => { if (editingCard.rows.length >= 6) return; editingCard.rows.push({ items: [] }); renderEditor(); };
          const body = bd.querySelector('#be-edit-body');
          const findItem = (r, i) => editingCard.rows[r] && editingCard.rows[r].items[i];
          bd.querySelectorAll('[data-row-up]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.rowUp); if (i <= 0) return; [editingCard.rows[i - 1], editingCard.rows[i]] = [editingCard.rows[i], editingCard.rows[i - 1]]; renderEditor(); }; });
          bd.querySelectorAll('[data-row-down]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.rowDown); if (i >= editingCard.rows.length - 1) return; [editingCard.rows[i + 1], editingCard.rows[i]] = [editingCard.rows[i], editingCard.rows[i + 1]]; renderEditor(); }; });
          bd.querySelectorAll('[data-row-add]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.rowAdd); if (editingCard.rows[i].items.length >= 6) return; editingCard.rows[i].items.push(blankBubbleModule('text', '新模块')); renderEditor(); }; });
          bd.querySelectorAll('[data-row-del]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.rowDel); editingCard.rows.splice(i, 1); renderEditor(); }; });
          bd.querySelectorAll('[data-mod-up]').forEach((b) => { b.onclick = () => { const [r, i] = b.dataset.modUp.split(':').map(Number); if (i <= 0) return; const arr = editingCard.rows[r].items; [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; renderEditor(); }; });
          bd.querySelectorAll('[data-mod-down]').forEach((b) => { b.onclick = () => { const [r, i] = b.dataset.modDown.split(':').map(Number); const arr = editingCard.rows[r].items; if (i >= arr.length - 1) return; [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; renderEditor(); }; });
          bd.querySelectorAll('[data-mod-del]').forEach((b) => { b.onclick = () => { const [r, i] = b.dataset.modDel.split(':').map(Number); editingCard.rows[r].items.splice(i, 1); renderEditor(); }; });
          bd.querySelectorAll('[data-mod-split]').forEach((b) => { b.onclick = () => { const [r, i] = b.dataset.modSplit.split(':').map(Number); if (editingCard.rows.length >= 6) { alert('卡片最多 6 行'); return; } const item = editingCard.rows[r].items.splice(i, 1)[0]; if (!item) return; editingCard.rows.splice(r + 1, 0, { items: [item] }); renderEditor(); }; });
          bd.querySelectorAll('[data-row-merge-up]').forEach((b) => { b.onclick = () => { const i = Number(b.dataset.rowMergeUp); if (i <= 0) return; const prev = editingCard.rows[i - 1].items; const cur = editingCard.rows[i].items; if (prev.some((m) => isImageModule(m)) || cur.some((m) => isImageModule(m))) { alert('图片模块必须独占一行，不能合并到其它行'); return; } if (prev.length + cur.length > 6) { alert('合并后超过每行 6 个模块'); return; } prev.push(...cur); editingCard.rows.splice(i, 1); renderEditor(); }; });
          bd.querySelectorAll('[data-mod-merge-up]').forEach((b) => { b.onclick = () => { const [r, i] = b.dataset.modMergeUp.split(':').map(Number); if (r <= 0) return; const target = editingCard.rows[r - 1].items; const item = findItem(r, i); if (!item) return; if (isImageModule(item) || target.some((m) => isImageModule(m))) { alert('图片模块必须独占一行，不能并入其它行'); return; } if (target.length >= 6) { alert('上一行已满 6 个模块'); return; } editingCard.rows[r].items.splice(i, 1); target.push(item); if (!editingCard.rows[r].items.length) editingCard.rows.splice(r, 1); renderEditor(); }; });
          bd.querySelectorAll('[data-mod-lib]').forEach((b) => { b.onclick = () => { const [r, i] = b.dataset.modLib.split(':').map(Number); const mod = findItem(r, i); if (!mod) return; const lib = (state.moduleLibrary || []).slice(); if (lib.length >= 40) { alert('模块库最多 40 项'); return; } const baseName = String(mod.text || mod.type || '常用模块').replace(/\\s+/g, ' ').trim().slice(0, 48) || '常用模块'; lib.push(Object.assign(cloneJson(mod), { id: newId('m_'), moduleName: baseName })); state.moduleLibrary = lib; save(); renderEditor(); }; });
          bd.querySelectorAll('[data-lib-insert]').forEach((b) => { b.onclick = () => { const idx = Number(b.dataset.libInsert); const lib = state.moduleLibrary || []; const src = lib[idx]; if (!src) return; const mod = Object.assign(cloneJson(src), { id: newId('m_') }); delete mod.moduleName; if (isImageModule(mod)) { if (editingCard.rows.some((row) => row.items.some((m) => isImageModule(m)))) { alert('每个气泡只允许一个图片模块'); return; } if (editingCard.rows.length >= 6) { alert('图片模块需要独占一行，卡片最多 6 行'); return; } const sel = bd.querySelector('#be-lib-row'); let row = sel ? Number(sel.value) : 0; if (!Number.isInteger(row) || row < 0 || row >= editingCard.rows.length) row = editingCard.rows.length - 1; editingCard.rows.splice(row + 1, 0, { items: [mod] }); renderEditor(); return; } if (!editingCard.rows.length) editingCard.rows.push({ items: [] }); const sel = bd.querySelector('#be-lib-row'); let row = sel ? Number(sel.value) : 0; if (!Number.isInteger(row) || row < 0 || row >= editingCard.rows.length) row = editingCard.rows.length - 1; if (editingCard.rows[row].items.length >= 6) { alert('该行已满 6 个模块'); return; } editingCard.rows[row].items.push(mod); renderEditor(); }; });
          bd.querySelectorAll('[data-lib-insert]').forEach((b) => {
            b.addEventListener('dragstart', (e) => {
              dragged = { kind: 'lib', index: Number(b.dataset.libInsert) };
              try { e.dataTransfer.setData('text/plain', 'lib'); e.dataTransfer.effectAllowed = 'copy'; } catch {}
            });
            b.addEventListener('dragend', () => {
              dragged = null;
              bd.querySelectorAll('.dragging,.drag-over').forEach((el) => el.classList.remove('dragging', 'drag-over'));
            });
          });
          const isImageModule = (mod) => Boolean(mod && (mod.type === 'image' || mod.type === 'randomImage'));
          const cardHasOtherImage = (skipR, skipI) => editingCard.rows.some((row, r) => row.items.some((mod, i) => (r !== skipR || i !== skipI) && isImageModule(mod)));
          bd.querySelectorAll('.hj-edit-item').forEach((el) => {
            const r = Number(el.dataset.row), i = Number(el.dataset.item);
            const mod = findItem(r, i);
            el.querySelectorAll('[data-field]').forEach((inp) => {
              const field = inp.dataset.field;
              const handler = () => {
                if (field === 'type') {
                  const nextType = inp.value;
                  if (isImageModule({ type: nextType })) {
                    if (cardHasOtherImage(r, i)) { alert('每个气泡只允许一个图片模块'); inp.value = mod.type; return; }
                    const row = editingCard.rows[r];
                    if (row.items.length > 1) {
                      if (editingCard.rows.length >= 6) { alert('图片模块需要独占一行，卡片最多 6 行'); inp.value = mod.type; return; }
                      mod.type = nextType;
                      const [moved] = row.items.splice(i, 1);
                      let insertAt = r;
                      if (!row.items.length) { editingCard.rows.splice(r, 1); insertAt = Math.min(r, editingCard.rows.length); }
                      else insertAt = r + 1;
                      editingCard.rows.splice(insertAt, 0, { items: [moved] });
                      renderEditor();
                      return;
                    }
                  }
                  mod.type = nextType;
                  renderEditor();
                  return;
                }
                if (field === 'randomText') { mod.randomText = parseWeightedLines(inp.value, 'text'); return; }
                if (field === 'randomImage') { mod.randomImage = parseWeightedLines(inp.value, 'imageId'); return; }
                if (field === 'size') mod.size = clampNumber(inp.value, 8, 40, 14);
                else if (field === 'bold' || field === 'italic' || field === 'underline') mod[field] = inp.checked;
                else if (field === 'imageId') mod.imageId = inp.value;
                else if (field === 'href') mod.href = /^https?:\\/\\//i.test(String(inp.value || '').trim()) ? String(inp.value).trim().slice(0, 500) : '';
                else mod[field] = inp.value;
              };
              inp.addEventListener('change', handler);
              if (inp.tagName !== 'SELECT' && inp.type !== 'checkbox' && field !== 'type') inp.addEventListener('input', handler);
            });
          });
          const dropDraft = (drag, overItem, overRow) => {
            if (!drag || !overRow) return false;
            if (drag.kind === 'lib') {
              const src = (state.moduleLibrary || [])[drag.index];
              if (!src) return false;
              const mod = Object.assign(cloneJson(src), { id: newId('m_') });
              delete mod.moduleName;
              const toRow = Number(overRow.dataset.row);
              if (!Number.isInteger(toRow) || toRow < 0 || toRow >= editingCard.rows.length) return false;
              if (isImageModule(mod)) {
                if (editingCard.rows.some((row) => row.items.some((m) => isImageModule(m)))) return false;
                if (editingCard.rows.length >= 6) return false;
                editingCard.rows.splice(toRow + 1, 0, { items: [mod] });
                return true;
              }
              const dest = editingCard.rows[toRow].items;
              if (dest.length >= 6) return false;
              let insertAt = overItem ? Number(overItem.dataset.item) : dest.length;
              if (!Number.isInteger(insertAt) || insertAt < 0 || insertAt > dest.length) insertAt = dest.length;
              dest.splice(insertAt, 0, mod);
              return true;
            }
            if (drag.kind === 'row') {
              const to = Number(overRow.dataset.row);
              if (!Number.isInteger(to) || to === drag.row || to < 0 || to >= editingCard.rows.length) return false;
              const moved = editingCard.rows.splice(drag.row, 1)[0];
              editingCard.rows.splice(to, 0, moved);
              return true;
            }
            const toRow = Number(overRow.dataset.row);
            if (!Number.isInteger(toRow) || toRow < 0 || toRow >= editingCard.rows.length) return false;
            const dest = editingCard.rows[toRow].items;
            const toItem = overItem ? Number(overItem.dataset.item) : dest.length;
            if (drag.row === toRow && (drag.item === toItem || drag.item + 1 === toItem)) return false;
            const moving = editingCard.rows[drag.row].items[drag.item];
            if (moving && (isImageModule(moving) || dest.some((m) => isImageModule(m)))) {
              if (!(drag.row !== toRow && dest.length === 0 && isImageModule(moving))) return false;
            }
            const moved = editingCard.rows[drag.row].items.splice(drag.item, 1)[0];
            if (!moved) return false;
            let insertAt = toItem;
            if (drag.row === toRow && drag.item < toItem) insertAt = Math.max(0, toItem - 1);
            dest.splice(Math.min(insertAt, dest.length), 0, moved);
            return true;
          };
          body.addEventListener('dragstart', (e) => {
            const handle = e.target.closest('.hj-drag-handle');
            if (!handle) return;
            if (handle.dataset.drag === 'item') {
              const itemEl = handle.closest('.hj-edit-item');
              dragged = { kind: 'item', row: Number(itemEl.dataset.row), item: Number(itemEl.dataset.item) };
              itemEl.classList.add('dragging');
            } else {
              const rowEl = handle.closest('.hj-edit-row');
              dragged = { kind: 'row', row: Number(rowEl.dataset.row) };
              rowEl.classList.add('dragging');
            }
            try { e.dataTransfer.setData('text/plain', dragged.kind); e.dataTransfer.effectAllowed = 'move'; } catch {}
          });
          body.addEventListener('dragover', (e) => { if (dragged) e.preventDefault(); });
          body.addEventListener('drop', (e) => {
            if (!dragged) return;
            e.preventDefault();
            const overItem = e.target.closest('.hj-edit-item');
            const overRow = e.target.closest('.hj-edit-row');
            const moved = dropDraft(dragged, overItem, overRow);
            dragged = null;
            if (moved) renderEditor();
          });
          body.addEventListener('dragend', () => { dragged = null; bd.querySelectorAll('.dragging,.drag-over').forEach((el) => el.classList.remove('dragging', 'drag-over')); });
          body.querySelectorAll('.hj-drag-handle').forEach((handle) => {
            handle.addEventListener('pointerdown', (e) => {
              if (e.pointerType === 'mouse') return;
              const itemEl = handle.closest('.hj-edit-item');
              const rowEl = handle.closest('.hj-edit-row');
              let touchDrag = null;
              let lastOverItem = null;
              let lastOverRow = null;
              let longTimer = null;
              const startX = e.clientX;
              const startY = e.clientY;
              const clearHighlights = () => bd.querySelectorAll('.dragging,.drag-over').forEach((el) => el.classList.remove('dragging', 'drag-over'));
              const onMove = (ev) => {
                if (!touchDrag) {
                  if (Math.abs(ev.clientX - startX) > 6 || Math.abs(ev.clientY - startY) > 6) { if (longTimer) clearTimeout(longTimer); longTimer = null; }
                  return;
                }
                ev.preventDefault();
                const target = document.elementFromPoint(ev.clientX, ev.clientY);
                lastOverItem = target ? target.closest('.hj-edit-item') : null;
                lastOverRow = target ? target.closest('.hj-edit-row') : null;
                bd.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
                if (lastOverItem) lastOverItem.classList.add('drag-over'); else if (lastOverRow) lastOverRow.classList.add('drag-over');
              };
              const onUp = () => {
                if (longTimer) clearTimeout(longTimer);
                longTimer = null;
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                if (touchDrag) {
                  const moved = [lastOverItem, lastOverRow];
                  const overItem = moved[0];
                  const overRow = moved[1];
                  const didMove = dropDraft(touchDrag, overItem, overRow);
                  touchDrag = null;
                  clearHighlights();
                  if (didMove) renderEditor();
                }
              };
              longTimer = setTimeout(() => {
                if (handle.dataset.drag === 'item') {
                  if (!itemEl) return;
                  touchDrag = { kind: 'item', row: Number(itemEl.dataset.row), item: Number(itemEl.dataset.item) };
                  itemEl.classList.add('dragging');
                } else {
                  touchDrag = { kind: 'row', row: Number(rowEl.dataset.row) };
                  rowEl.classList.add('dragging');
                }
              }, 400);
              window.addEventListener('pointermove', onMove, { passive: false });
              window.addEventListener('pointerup', onUp);
              window.addEventListener('pointercancel', onUp);
            });
          });
        };
        openModalRefresh = () => { if (editingCard) renderEditor(); else renderRoot(); };
        renderRoot();
      });
    }

    function openLedgerModal() {
      const keys = ['alertOn', 'alertWeeklyLow', 'alertTodayHigh', 'costEstimateOn', 'priceInput', 'priceCache', 'priceOutput', 'priceCurrency', 'usdRate', 'modelPrices'];
      let filterRange = 'all';
      let filterModel = 'all';
      let filterText = '';
      let archiveResult = null;
      let archiveLoading = false;
      let archiveError = '';
      let undoRecord = null;
      let summaryResult = null;
      let summaryLoading = false;
      let summaryError = '';
      let summaryRequestedKey = '';
      let activeSummaryKey = '';
      openDraftModal({
        title: '哈基米记账 · 用量记录',
        initial: pickFields(state, keys),
        defaults: pickFields(defState, keys),
        render: (bd, d, redraw) => {
          const q = currentHostQuota || {};
          const days = Array.isArray(q.daily7) ? q.daily7 : [];
          const maxSpent = Math.max(1, ...days.map((item) => item.spent || 0));
          const barsHtml = days.length
            ? days.map((item) => {
                const has = item.hasData === undefined ? (item.spent || 0) > 0 : Boolean(item.hasData);
                const h = has ? Math.max(4, Math.round(((item.spent || 0) / maxSpent) * 76)) : 2;
                const val = has ? (item.spent > 0 ? item.spent + '%' : '0%') : '—';
                return '<div class="hj-bar-col"><div class="hj-bar-val">' + escHtml(val) + '</div><div class="hj-bar' + (has ? '' : ' missing') + '" style="height:' + h + 'px;"></div><div class="hj-bar-d">' + escHtml(item.label || '') + '</div></div>';
              }).join('')
            : '<div style="color:#94a3b8;margin:auto;">暂无 7 天采样数据</div>';
          const allRecs = loadRecords();
          const now = Date.now();
          const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
          const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
          const cutoff = filterRange === 'today' ? dayStart.getTime() : filterRange === 'month' ? monthStart.getTime() : filterRange === '7d' ? now - 7 * 86400000 : filterRange === '30d' ? now - 30 * 86400000 : 0;
          const modelNames = Array.from(new Set(allRecs.map((r) => r.model).filter(Boolean))).sort();
          const filtered = allRecs.filter((r) => {
            if (r.ts < cutoff) return false;
            if (filterModel !== 'all' && r.model !== filterModel) return false;
            if (filterText) {
              const hay = [r.model, r.sessionId, r.spent5h, r.remWeekly, r.rem5h, JSON.stringify(r.tokens || {})].join(' ').toLowerCase();
              if (!hay.includes(filterText.toLowerCase())) return false;
            }
            return true;
          });
          let filteredCost = 0;
          for (const r of filtered) filteredCost += estimateCost(r, d) || 0;
          const modelAgg = {};
          for (const r of filtered) {
            const mix = r.modelUsage && Object.keys(r.modelUsage).length
              ? Object.fromEntries(Object.entries(r.modelUsage).map(([m, v]) => [m, { tokens: v.tokens || {}, steps: v.steps || 0 }]))
              : (r.model && r.tokens ? { [r.model]: { tokens: r.tokens, steps: r.tokenSteps || 0 } } : {});
            for (const [model, usage] of Object.entries(mix)) {
              const agg = modelAgg[model] || (modelAgg[model] = { tokens: { input: 0, cache: 0, output: 0, total: 0 }, steps: 0, rounds: 0 });
              for (const key of ['input', 'cache', 'output', 'total']) agg.tokens[key] += Number(usage.tokens?.[key]) || 0;
              agg.steps += Number(usage.steps) || 0;
              agg.rounds += 1;
            }
          }
          const modelTotal = Object.values(modelAgg).reduce((sum, agg) => sum + agg.tokens.total, 0);
          const modelPriceModels = Array.from(new Set([...modelNames, ...Object.keys(d.modelPrices || {})])).sort();
          const modelPricesHtml = modelPriceModels.length
            ? modelPriceModels.map((model) => {
                const mp = d.modelPrices && d.modelPrices[model] ? d.modelPrices[model] : null;
                const cur = mp && mp.currency === 'USD' ? 'USD' : 'CNY';
                const priceInput = (field, label) => '<input class="hj-num" type="number" min="0" step="0.01" data-mp-model="' + escHtml(model) + '" data-mp-field="' + field + '" placeholder="' + label + '" value="' + (mp && mp[field] != null ? escHtml(String(mp[field])) : '') + '" style="width:62px;" title="' + label + ' / 百万 token"/>';
                return '<div class="hj-mrow" style="flex-wrap:wrap;"><span class="hj-mlbl" style="width:100px;overflow:hidden;text-overflow:ellipsis;" title="' + escHtml(model) + '">' + escHtml(model) + '</span>' +
                  priceInput('input', '输入') + priceInput('cache', '缓存') + priceInput('output', '输出') +
                  '<select class="hj-sel" data-mp-cur="' + escHtml(model) + '" style="width:68px;"><option value="CNY"' + (cur === 'CNY' ? ' selected' : '') + '>CNY</option><option value="USD"' + (cur === 'USD' ? ' selected' : '') + '>USD</option></select></div>';
              }).join('')
            : '<div style="font-size:10.5px;color:#94a3b8;">暂无模型记录；有 token 记录后可逐模型填写。</div>';
          const modelAggHtml = Object.entries(modelAgg)
            .sort((a, b) => b[1].tokens.total - a[1].tokens.total)
            .map(([model, agg]) => {
              const shareValue = modelTotal > 0 ? agg.tokens.total / modelTotal * 100 : 0;
              const share = shareValue.toFixed(1) + '%';
              const cost = d.costEstimateOn ? estimateTokenCost(agg.tokens, model, d) : null;
              return '<div class="hj-mrow" style="align-items:flex-start;"><span class="hj-mlbl" style="width:130px;overflow:hidden;text-overflow:ellipsis;" title="' + escHtml(model) + '">' + escHtml(model) + '</span><span style="flex:1;font-size:11.5px;color:#475569;line-height:1.55;">' + share + ' · ' + escHtml(formatTokens(agg.tokens.total)) + ' tokens（输入 ' + escHtml(formatTokens(agg.tokens.input)) + ' / 缓存 ' + escHtml(formatTokens(agg.tokens.cache)) + ' / 输出 ' + escHtml(formatTokens(agg.tokens.output)) + '）· ' + agg.rounds + ' 轮' + (cost != null ? ' · 估算 ' + escHtml(formatMoney(cost, d)) : '') +
                '<div style="height:4px;background:#e2e8f0;border-radius:2px;margin-top:3px;overflow:hidden;"><div style="height:4px;width:' + shareValue.toFixed(1) + '%;background:#4f6ef7;border-radius:2px;"></div></div></span></div>';
            }).join('') || '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:6px;">当前筛选范围暂无 token 数据</div>';
          const shownRecs = filtered.slice(0, 60);
          const recGroups = {};
          for (const r of shownRecs) {
            const dk = new Date(r.ts);
            const dayKey = dk.getFullYear() + '-' + String(dk.getMonth() + 1).padStart(2, '0') + '-' + String(dk.getDate()).padStart(2, '0');
            if (!recGroups[dayKey]) recGroups[dayKey] = [];
            recGroups[dayKey].push(r);
          }
          const recsHtml = shownRecs.length
            ? Object.keys(recGroups).sort().reverse().map((dayKey) => {
                const rows = recGroups[dayKey];
                const dayTokens = rows.reduce((sum, r) => sum + Number(recordTokens(r)?.total || 0), 0);
                const dayCost = rows.reduce((sum, r) => sum + (estimateCost(r, d) || 0), 0);
                const body = rows.map((r) => {
                const t = new Date(r.ts);
                const ts = String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
                const tokenLine = recordTokenLine(r);
                const modelMix = r.modelUsage ? Object.entries(r.modelUsage).map(([m, v]) => m + ' ' + formatTokens(v.tokens?.total || 0)).join(' / ') : '';
                const cost = estimateCost(r, d);
                const key = recordKey(r);
                return '<div class="hj-rec-item"><div class="hj-rec-main"><span style="color:#64748b;">' + escHtml(ts) + '</span><b>5h ' + escHtml(recordSpentLabel(r)) + '</b><span style="color:#223670;">周剩 ' + escHtml(r.remWeekly) + '</span>' +
                  (key ? '<button class="hj-mbtn ghost" data-del-rec="' + escHtml(key) + '" title="删除误记记录（校正账本）" style="padding:2px 7px;font-size:10.5px;">删/校正</button>' : '') + '</div><div class="hj-rec-sub">' +
                  (r.model ? escHtml(r.model) + ' · ' : '') + escHtml(tokenLine) + (cost != null ? ' · 估算 ' + escHtml(formatMoney(cost, d)) : '') + (modelMix ? '<br/>模型：' + escHtml(modelMix) : '') + '</div></div>';
                }).join('');
                return '<details class="hj-day-group"><summary style="cursor:pointer;font-size:11.5px;color:#334155;padding:3px 0;">' + escHtml(dayKey) + ' · ' + rows.length + ' 条 · ' + escHtml(formatTokens(dayTokens)) + ' tokens' + (d.costEstimateOn ? ' · ' + escHtml(formatMoney(dayCost, d)) : '') + '</summary>' + body + '</details>';
              }).join('')
              : '<div style="color:#94a3b8;text-align:center;padding:12px 0;">暂无本轮记录（对话完成后自动记账）</div>';
          const summaryKey = String(cutoff) + '|' + filterModel + '|' + filterText;
          activeSummaryKey = summaryKey;
          if (summaryRequestedKey !== summaryKey) {
            summaryRequestedKey = summaryKey;
            summaryLoading = true;
            summaryError = '';
            summaryResult = null;
            queueOp('records.ledger.summary', { cutoff, model: filterModel, text: filterText, filterKey: summaryKey });
          }
          const bucketCost = (bucket) => {
            if (!d.costEstimateOn) return null;
            const bag = bucket && bucket.byModel && typeof bucket.byModel === 'object' ? bucket.byModel : null;
            if (bag && Object.keys(bag).length) {
              let sum = 0;
              for (const [model, tokens] of Object.entries(bag)) sum += estimateTokenCost(tokens, model, d);
              return sum;
            }
            return estimateTokenCost(bucket && bucket.tokens, '', d);
          };
          const summaryHtml = () => {
            if (summaryLoading) return '<div style="font-size:11.5px;color:#64748b;text-align:center;padding:8px;">正在汇总活动账本与归档…</div>';
            if (summaryError) return '<div class="hj-warn">' + escHtml(summaryError) + '</div>';
            if (!summaryResult) return '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:8px;">尚未获取汇总</div>';
            const s = summaryResult;
            const scannedDays = Array.isArray(s.byDay) ? s.byDay : [];
            const historyDays = s.history && Array.isArray(s.history.days) ? s.history.days : null;
            const useHistory = Boolean(historyDays && !filterModel && !filterText && !(Number(cutoff) > 0));
            const days = useHistory ? historyDays : scannedDays;
            const months = Array.isArray(s.byMonth) ? s.byMonth : [];
            const nowDate = new Date(now);
            const todayKey = nowDate.getFullYear() + '-' + String(nowDate.getMonth() + 1).padStart(2, '0') + '-' + String(nowDate.getDate()).padStart(2, '0');
            const monthKey = todayKey.slice(0, 7);
            const weekStart = new Date(now); weekStart.setDate(weekStart.getDate() - 6);
            const weekKey = weekStart.getFullYear() + '-' + String(weekStart.getMonth() + 1).padStart(2, '0') + '-' + String(weekStart.getDate()).padStart(2, '0');
            const tokenLine = (label, tokens, recordsCount, byModel) => {
              const t = tokens || {};
              const c = bucketCost({ tokens: t, byModel });
              return '<div class="hj-mrow" style="justify-content:space-between;"><span style="font-size:11.5px;color:#64748b;">' + escHtml(label) + ' · ' + escHtml(recordsCount || 0) + ' 轮</span><span style="font-size:11.5px;color:#334155;">' + escHtml(formatTokens(t.total || 0)) + ' tokens' + (c != null ? ' · ' + escHtml(formatMoney(c, d)) : '') + '</span></div>';
            };
            const mergeBucket = (acc, tokens, byModel) => {
              const t = tokens || {};
              for (const key of ['input', 'cache', 'output', 'total']) acc.tokens[key] += Number(t[key]) || 0;
              for (const [model, mt] of Object.entries(byModel || {})) {
                if (!acc.byModel[model]) acc.byModel[model] = { input: 0, cache: 0, output: 0, total: 0 };
                for (const key of ['input', 'cache', 'output', 'total']) acc.byModel[model][key] += Number(mt?.[key]) || 0;
              }
            };
            const sumDays = (filter) => days.filter(filter).reduce((acc, day) => {
              acc.records += Number(day.records) || 0;
              mergeBucket(acc, day.tokens, day.byModel);
              return acc;
            }, { records: 0, tokens: { input: 0, cache: 0, output: 0, total: 0 }, byModel: {} });
            const total = s.totals || { records: 0, tokens: {} };
            const todayAgg = sumDays((day) => day.key === todayKey);
            const monthAgg = sumDays((day) => day.key.startsWith(monthKey));
            const weekAgg = sumDays((day) => day.key >= weekKey);
            const monthRows = months.slice(0, 12).map((m) => tokenLine(m.key, m.tokens, m.records, m.byModel)).join('') || '<div style="font-size:11px;color:#94a3b8;">暂无月汇总</div>';
            const dayRows = days.slice(0, 30).map((day) => tokenLine(day.key, day.tokens, day.records, day.byModel)).join('');
            return tokenLine('今日', todayAgg.tokens, todayAgg.records, todayAgg.byModel) +
              tokenLine('本月', monthAgg.tokens, monthAgg.records, monthAgg.byModel) +
              tokenLine('近7天', weekAgg.tokens, weekAgg.records, weekAgg.byModel) +
              tokenLine('累计（活动+归档）', total.tokens, total.records, total.byModel || s.byModel) +
              '<details class="hj-day-group" style="margin-top:4px;"><summary style="cursor:pointer;font-size:11px;color:#64748b;">按月汇总（最近12个月）</summary>' + monthRows + '</details>' +
              '<details class="hj-day-group" style="margin-top:4px;"><summary style="cursor:pointer;font-size:11px;color:#64748b;">按日汇总（最近30天，共 ' + days.length + ' 天' + (useHistory ? '，持久化 365 天' : '') + '）</summary>' + (dayRows || '<div style="font-size:11px;color:#94a3b8;">暂无日汇总</div>') + '</details>';
          };
          const archiveHtml = () => {
            if (archiveLoading) return '<div style="font-size:11.5px;color:#64748b;text-align:center;padding:8px;">正在查询归档…</div>';
            if (archiveError) return '<div class="hj-warn">' + escHtml(archiveError) + '</div>';
            if (!archiveResult) return '<div style="font-size:11.5px;color:#94a3b8;text-align:center;padding:8px;">尚未查询。点击上方按钮从 records-archive.jsonl 读取。</div>';
            const rows = Array.isArray(archiveResult.records) ? archiveResult.records : [];
            const head = '<div style="font-size:11px;color:#64748b;">归档共 ' + escHtml(archiveResult.total == null ? '—' : archiveResult.total) + ' 条，当前筛选匹配 ' + escHtml(archiveResult.matched == null ? rows.length : archiveResult.matched) + ' 条，显示 ' + rows.length + ' 条</div>';
            if (!rows.length) return head + '<div style="color:#94a3b8;text-align:center;padding:10px 0;">归档中没有匹配记录</div>';
            return head + rows.map((r) => {
              const t = new Date(r.ts);
              const ts = String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0') + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0');
              const cost = estimateCost(r, d);
              return '<div class="hj-rec-item"><div class="hj-rec-main"><span style="color:#64748b;">' + escHtml(ts) + '</span><b>5h ' + escHtml(recordSpentLabel(r)) + '</b><span style="color:#223670;">周剩 ' + escHtml(r.remWeekly) + '</span></div><div class="hj-rec-sub">' + (r.model ? escHtml(r.model) + ' · ' : '') + escHtml(recordTokenLine(r)) + (cost != null ? ' · 估算 ' + escHtml(formatMoney(cost, d)) : '') + (r.turnKey ? '<br/>键：' + escHtml(r.turnKey) : '') + '</div></div>';
            }).join('');
          };
          const warnings = Array.isArray(q.warnings) && q.warnings.length
            ? '<div class="hj-warn">' + q.warnings.map(escHtml).join('<br>') + '</div>' : '';
          bd.innerHTML = \`
            \${undoRecord ? '<div class="hj-card" style="border-color:#f59e0b;"><div class="hj-mrow"><span style="font-size:11.5px;color:#92400e;flex:1;">已删除一条记录，可撤销恢复。</span><button class="hj-mbtn" id="ml-undo-del">撤销删除</button></div></div>' : ''}
            <div class="hj-stat-grid">
              <div class="hj-stat-box"><div class="hj-stat-k">\${tr('周额度剩余', 'Weekly Left')}</div><div class="hj-stat-v">\${escHtml(q.remainingPct || '--%')}</div>\${q.weeklyResetMs ? '<div style="font-size:10px;color:#64748b;margin-top:2px;">' + escHtml(fmtResetCompact(q.weeklyResetMs)) + tr(' 后重置', ' left') + '</div>' : ''}</div>
              <div class="hj-stat-box"><div class="hj-stat-k">\${tr('今日已用', 'Used Today')}</div><div class="hj-stat-v">\${escHtml(q.usedTodayPct || '--%')}</div></div>
              <div class="hj-stat-box"><div class="hj-stat-k">\${tr('5h 剩余', '5h Left')}</div><div class="hj-stat-v">\${escHtml(q.fiveHourPct || '--%')}</div>\${q.fiveHourResetMs && q.fiveHourResetMs > Date.now() ? '<div style="font-size:10px;color:#16a34a;margin-top:2px;">' + escHtml(fmtDur(q.fiveHourResetMs - Date.now())) + tr(' 后重置', ' left') + '</div>' : ''}</div>
            </div>
            \${(() => {
              const b = calcDailyBudget(q);
              const budgetPart = b
                ? '<span style="font-size:12px;font-weight:700;color:#223670;">' + tr('每日建议预算', 'Daily Budget') + ' <span style="color:#1e40af;">' + escHtml(b.dailyText) + '</span></span><span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;color:' + b.color + ';background:' + b.bg + ';">' + tr('节奏', 'Pace: ') + escHtml(b.tag) + '</span>'
                : '<span style="font-size:12px;font-weight:700;color:#223670;">' + tr('额度战报分享', 'Quota Share Card') + '</span>';
              const themeSel = '<select class="hj-sel" id="ml-share-theme" style="padding:2px 6px;font-size:11px;width:auto;"><option value="starry"' + (state.shareCardTheme === 'starry' ? ' selected' : '') + '>' + tr('🌌 星河', '🌌 Starry') + '</option><option value="sky"' + (state.shareCardTheme === 'sky' ? ' selected' : '') + '>' + tr('☁️ 晴空', '☁️ Sky') + '</option><option value="sakura"' + (state.shareCardTheme === 'sakura' ? ' selected' : '') + '>' + tr('🌸 樱花', '🌸 Sakura') + '</option></select>';
              return '<div class="hj-card" style="padding:8px 11px;"><div class="hj-mrow" style="justify-content:space-between;flex-wrap:wrap;gap:6px;">' + budgetPart + '<span style="display:inline-flex;align-items:center;gap:5px;margin-left:auto;">' + themeSel + '<button class="hj-mbtn" id="ml-share-card" style="padding:3px 10px;font-size:11px;">📸 ' + tr('生成战报图', 'Share Card') + '</button></span></div><div id="ml-share-box" style="display:none;margin-top:8px;text-align:center;"></div></div>';
            })()}
            \${(() => {
              const ft = getFocusTimer();
              const rem = ft && ft.endAt > Date.now() ? fmtDur(ft.endAt - Date.now()) : '';
              return '<div class="hj-card" style="padding:8px 11px;"><div class="hj-card-t"><span>🍅 专注 / 喝水提醒</span><span id="ml-ft-status" style="font-weight:600;color:' + (rem ? '#15803d' : '#64748b') + ';">' + (rem ? escHtml(ft.label + ' 剩余 ' + rem) : '未开启') + '</span></div>' +
                '<div class="hj-mrow" style="flex-wrap:wrap;gap:6px;"><button class="hj-mbtn ghost" data-ft-min="25" data-ft-lbl="番茄" style="padding:3px 8px;font-size:11px;">25分 番茄</button><button class="hj-mbtn ghost" data-ft-min="45" data-ft-lbl="喝水" style="padding:3px 8px;font-size:11px;">45分 喝水</button><button class="hj-mbtn ghost" data-ft-min="60" data-ft-lbl="久坐" style="padding:3px 8px;font-size:11px;">60分 久坐</button>' +
                '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:#475569;cursor:pointer;"><input class="hj-chk" id="ml-ft-loop" type="checkbox" ' + (ft && ft.loop ? 'checked' : '') + ' style="width:14px;height:14px;"/>循环</label>' +
                (rem ? '<button class="hj-mbtn danger" id="ml-ft-stop" style="padding:3px 8px;font-size:11px;margin-left:auto;">取消</button>' : '') + '</div></div>';
            })()}
            \${(() => {
              const todos = getTodos();
              const openCnt = todos.filter((x) => !x.done).length;
              const doneCnt = todos.length - openCnt;
              const itemsHtml = todos.length
                ? todos.map((t) => '<div class="hj-mrow" style="gap:6px;padding:3px 0;border-bottom:1px dashed #e2e8f0;"><input class="hj-chk" type="checkbox" data-todo-toggle="' + escHtml(t.id) + '" ' + (t.done ? 'checked' : '') + ' style="width:14px;height:14px;"/><span style="flex:1;font-size:12px;' + (t.done ? 'text-decoration:line-through;color:#94a3b8;' : 'color:#1e293b;') + '">' + escHtml(t.text) + '</span><button class="hj-mbtn ghost" data-todo-del="' + escHtml(t.id) + '" style="padding:1px 6px;font-size:10.5px;">×</button></div>').join('')
                : '<div style="font-size:11px;color:#94a3b8;text-align:center;padding:4px 0;">暂无待办，随手记一条吧～</div>';
              return '<details class="hj-card hj-fold" ' + (openCnt > 0 ? 'open' : '') + ' style="padding:8px 11px;"><summary class="hj-card-t"><span>📝 哈基米小便签</span><span style="font-weight:500;color:#64748b;">待办 ' + openCnt + ' 条</span></summary>' +
                '<div class="hj-mrow" style="gap:6px;margin-top:6px;"><input class="hj-sel" id="ml-todo-inp" type="text" maxlength="60" placeholder="输入临时待办，回车添加…"/><button class="hj-mbtn" id="ml-todo-add" style="padding:4px 10px;font-size:11.5px;">添加</button>' +
                (doneCnt > 0 ? '<button class="hj-mbtn ghost" id="ml-todo-clr" style="padding:4px 8px;font-size:11px;">清已完成</button>' : '') + '</div>' +
                '<div style="max-height:120px;overflow-y:auto;margin-top:4px;">' + itemsHtml + '</div></details>';
            })()}
            <div class="hj-card">
              <div class="hj-card-t"><span>额度来源与新鲜度</span><span style="font-weight:500;color:#64748b;">\${escHtml(maskAccount(q.accountLabel || q.account || '未选择账号'))}</span></div>
              <div style="font-size:11.5px;color:#475569;line-height:1.65;">
                账号：\${escHtml(maskAccount(q.accountLabel || q.account || '--'))}<br/>
                模型：\${escHtml(q.modelLabel || q.model || '自动')} · 5h：\${escHtml(sourceLabel(q.fiveHourSource))} · 第三方周：\${escHtml(q.thirdParty?.remainingPct || '--%')}\${q.thirdParty?.resetMs ? '（' + escHtml(fmtResetCompact(q.thirdParty.resetMs)) + '后重置）' : ''}<br/>
                周样本：\${escHtml(formatAge(q.freshness ? q.freshness.weeklyAgeMs : null))} · 5h 样本：\${escHtml(formatAge(q.freshness ? q.freshness.fiveHourAgeMs : null))}<br/>
                摸头互动：今日 \${escHtml(String(getPetStats().today))} 次 · 累计 \${escHtml(String(getPetStats().total))} 次 🐾
              </div>
              \${warnings}
            </div>
            <div class="hj-card">
              <div class="hj-card-t"><span>按模型 token 聚合（当前筛选）</span><span style="font-weight:500;color:#64748b;">共 \${escHtml(formatTokens(modelTotal))} tokens</span></div>
              \${modelAggHtml}
              <div style="font-size:10.5px;color:#64748b;">按每轮实际归属模型汇总输入/缓存/输出；旧记录没有 modelUsage 时回退到该轮最后使用的模型。</div>
            </div>
            \${(() => {
              const smap = new Map();
              for (const r of filtered) {
                const sid = String(r.sessionId || r.sessionName || 'unknown');
                const resolvedName = r.sessionName || (r.sessionId ? sessionLabel(r.sessionId) : '') || sid;
                const label = String(resolvedName || '未命名会话').slice(0, 28);
                const tok = (r.modelUsage && Object.keys(r.modelUsage).length)
                  ? Object.values(r.modelUsage).reduce((sum, v) => sum + (Number(v?.tokens?.total) || 0), 0)
                  : (Number(r.tokens?.total) || 0);
                const sp = typeof r.spent === 'number' && Number.isFinite(r.spent) ? r.spent : 0;
                const cur = smap.get(sid) || { label, tok: 0, turns: 0, spent: 0 };
                if (r.sessionName && cur.label === sid.slice(0, 28)) cur.label = String(r.sessionName).slice(0, 28);
                cur.tok += tok; cur.turns += 1; cur.spent += sp;
                smap.set(sid, cur);
              }
              const top = Array.from(smap.values()).sort((a, b) => (b.tok - a.tok) || (b.spent - a.spent)).slice(0, 5);
              if (!top.length) return '';
              const maxTok = Math.max(1, top[0].tok || 1);
              const rows = top.map((it, idx) => {
                const pct = Math.max(6, Math.round((it.tok / maxTok) * 100));
                return '<div style="margin:4px 0;"><div class="hj-mrow" style="justify-content:space-between;font-size:11.5px;"><span style="color:#1e293b;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:58%;">' + (idx + 1) + '. ' + escHtml(it.label) + '</span><span style="color:#475569;font-variant-numeric:tabular-nums;">' + escHtml(formatTokens(it.tok)) + ' · ' + it.turns + tr(' 轮', ' turns') + (it.spent > 0 ? ' · ' + it.spent.toFixed(1) + '%' : '') + '</span></div><div style="height:5px;border-radius:999px;background:#e2e8f0;overflow:hidden;margin-top:2px;"><div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#4f6ef7,#8b5cf6);border-radius:999px;"></div></div></div>';
              }).join('');
              return '<div class="hj-card"><div class="hj-card-t"><span>🔥 ' + tr('最烧额度会话 Top 5', 'Top 5 Sessions by Tokens') + '</span><span style="font-weight:500;color:#64748b;">' + tr('当前筛选', 'Filtered') + '</span></div>' + rows + '</div>';
            })()}
            <div class="hj-card">
              <div class="hj-card-t"><span>按日 / 月用量汇总（当前筛选，活动+归档）</span><button class="hj-mbtn ghost" id="ml-archive-export" style="padding:2px 8px;font-size:11px;">导出归档 JSONL</button></div>
              <div id="ml-summary">\${summaryHtml()}</div>
              <div style="font-size:10.5px;color:#64748b;">汇总读取活动账本与 records-archive.jsonl；日/月按本地时区分组；费用同样只按你填写的单价估算。<span id="ml-export-state"></span></div>
            </div>
            <div class="hj-card">
              <div class="hj-card-t">近 7 天周额度观测消耗 (%)</div>
              <div class="hj-chart">\${barsHtml}</div>
              <div style="font-size:10.5px;color:#94a3b8;">“—” 表示该自然日没有采样；观测值不等于精确账单金额。</div>
            </div>
            <div class="hj-card">
              <div class="hj-card-t"><span>费用估算（可选）</span><label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;"><input class="hj-chk" id="ml-cost-on" type="checkbox" \${d.costEstimateOn ? 'checked' : ''}/> 启用</label></div>
              <div class="hj-mrow"><span class="hj-mlbl">输入/百万</span><input class="hj-num" id="ml-pi" type="number" min="0" step="0.01" value="\${d.priceInput}" style="width:74px;"/><span class="hj-mlbl">缓存/百万</span><input class="hj-num" id="ml-pc" type="number" min="0" step="0.01" value="\${d.priceCache}" style="width:74px;"/></div>
              <div class="hj-mrow"><span class="hj-mlbl">输出/百万</span><input class="hj-num" id="ml-po" type="number" min="0" step="0.01" value="\${d.priceOutput}" style="width:74px;"/><span class="hj-mlbl">币种</span><select class="hj-sel" id="ml-cur" style="width:72px;"><option value="CNY"\${d.priceCurrency !== 'USD' ? ' selected' : ''}>CNY</option><option value="USD"\${d.priceCurrency === 'USD' ? ' selected' : ''}>USD</option></select></div>
              <div class="hj-mrow"><span class="hj-mlbl">USD→CNY 汇率</span><input class="hj-num" id="ml-rate" type="number" min="0.01" step="0.01" value="\${escHtml(String(d.usdRate == null ? 7.2 : d.usdRate))}" style="width:64px;"/><span style="font-size:10.5px;color:#64748b;">美元单价按此折算，账本统一显示 ¥</span></div>
              <div style="font-size:11px;color:#475569;font-weight:600;margin-top:4px;">逐模型单价（可选；留空或 0 沿用全局）</div>
              \${modelPricesHtml}
              <div style="font-size:10.5px;color:#64748b;">价格由你填写，插件不内置猜测价；按本轮各模型 input/cache/output token 估算，USD 按汇率折算为 ¥。当前筛选合计：\${d.costEstimateOn ? escHtml(formatMoney(filteredCost, d)) : '未启用'}</div>
            </div>
            <div class="hj-card">
              <div class="hj-card-t">
                <span>额度预警</span>
                <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                  <input class="hj-chk" id="ml-al" type="checkbox" \${d.alertOn ? 'checked' : ''} /> 启用
                </label>
              </div>
              <div class="hj-mrow">
                <span style="font-size:12px;">周剩余 ≤</span>
                <input class="hj-num" id="ml-w" type="number" min="0" max="100" value="\${d.alertWeeklyLow}" style="width:52px;" />%
                <span style="font-size:12px;margin-left:8px;">今日已用 ≥</span>
                <input class="hj-num" id="ml-d" type="number" min="0" max="100" value="\${d.alertTodayHigh}" style="width:52px;" />%
              </div>
            </div>
            <div class="hj-card">
              <div class="hj-card-t">
                <span>每轮消耗明细（显示 \${filtered.length} / 活动账本 \${allRecs.length} 条，保留 90 天）</span>
                <button class="hj-mbtn ghost" id="ml-clr" style="padding:2px 8px;font-size:11px;">清空</button>
              </div>
              <div class="hj-mrow">
                <select class="hj-sel" id="ml-range"><option value="all"\${filterRange==='all'?' selected':''}>累计</option><option value="today"\${filterRange==='today'?' selected':''}>今天</option><option value="month"\${filterRange==='month'?' selected':''}>本月</option><option value="7d"\${filterRange==='7d'?' selected':''}>近7天</option><option value="30d"\${filterRange==='30d'?' selected':''}>近30天</option></select>
                <select class="hj-sel" id="ml-model"><option value="all">全部模型</option>\${modelNames.map((m) => '<option value="' + escHtml(m) + '"' + (m===filterModel?' selected':'') + '>' + escHtml(m) + '</option>').join('')}</select>
                <input class="hj-textarea" id="ml-search" placeholder="搜索会话/模型/文本" value="\${escHtml(filterText)}" style="min-height:0;padding:4px 7px;"/>
              </div>
              <div class="hj-rec-list" id="ml-list">\${recsHtml}</div>
              <div style="font-size:10.5px;color:#94a3b8;">超出 2000 条或 90 天的记录写入 records-archive.jsonl 归档；支持按时间/模型/文本筛选。</div>
            </div>
            <div class="hj-card">
              <div class="hj-card-t"><span>归档账本（records-archive.jsonl）</span><span style="font-weight:500;color:#64748b;">归档 \${escHtml(hostDiag.archiveCount == null ? '—' : hostDiag.archiveCount)} 条</span></div>
              <div class="hj-mrow"><button class="hj-mbtn" id="ml-archive-query" \${archiveLoading ? 'disabled' : ''}>\${archiveLoading ? '查询中…' : '查询归档（当前筛选）'}</button><span style="font-size:10.5px;color:#64748b;">归档只读；按上方时间/模型/搜索筛选，显示最新 60 条</span></div>
              <div id="ml-archive">\${archiveHtml()}</div>
            </div>
          \`;
          bd.querySelector('#ml-al').onchange = (e) => { d.alertOn = e.target.checked; };
          bd.querySelector('#ml-w').onchange = (e) => { d.alertWeeklyLow = clampNumber(e.target.value, 0, 100, 20); };
          bd.querySelector('#ml-d').onchange = (e) => { d.alertTodayHigh = clampNumber(e.target.value, 0, 100, 30); };
          bd.querySelector('#ml-cost-on').onchange = (e) => { d.costEstimateOn = e.target.checked; redraw(); };
          const bindPrice = (id, key) => {
            const el = bd.querySelector(id);
            if (el) el.onchange = (e) => { d[key] = Math.max(0, Number(e.target.value) || 0); redraw(); };
          };
          bindPrice('#ml-pi', 'priceInput'); bindPrice('#ml-pc', 'priceCache'); bindPrice('#ml-po', 'priceOutput');
          const curSel = bd.querySelector('#ml-cur');
          if (curSel) curSel.onchange = (e) => { d.priceCurrency = e.target.value === 'USD' ? 'USD' : 'CNY'; redraw(); };
          const rateInp = bd.querySelector('#ml-rate');
          if (rateInp) rateInp.onchange = (e) => { d.usdRate = clampNumber(e.target.value, 0.01, 1000, 7.2); redraw(); };
          const applyModelPrice = (model) => {
            const next = Object.assign({}, d.modelPrices || {});
            const prev = next[model] && typeof next[model] === 'object' ? Object.assign({}, next[model]) : { input: '', cache: '', output: '', currency: 'CNY' };
            bd.querySelectorAll('[data-mp-model]').forEach((el) => {
              if (el.dataset.mpModel !== model) return;
              prev[el.dataset.mpField] = el.value === '' ? '' : Math.max(0, Number(el.value) || 0);
            });
            const cur = bd.querySelector('[data-mp-cur="' + CSS.escape(model) + '"]');
            if (cur) prev.currency = cur.value === 'USD' ? 'USD' : 'CNY';
            const filled = ['input', 'cache', 'output'].some((k) => prev[k] !== '' && Number(prev[k]) > 0) || prev.currency === 'USD';
            if (filled) next[model] = { input: Number(prev.input) || 0, cache: Number(prev.cache) || 0, output: Number(prev.output) || 0, currency: prev.currency === 'USD' ? 'USD' : 'CNY' };
            else delete next[model];
            d.modelPrices = next;
            redraw();
          };
          bd.querySelectorAll('[data-mp-model]').forEach((el) => { el.onchange = () => applyModelPrice(el.dataset.mpModel); });
          bd.querySelectorAll('[data-mp-cur]').forEach((el) => { el.onchange = () => applyModelPrice(el.dataset.mpCur); });
          const clearArchiveResult = () => { archiveResult = null; archiveError = ''; archiveLoading = false; };
          bd.querySelector('#ml-range').onchange = (e) => { filterRange = e.target.value; clearArchiveResult(); redraw(); };
          bd.querySelector('#ml-model').onchange = (e) => { filterModel = e.target.value; clearArchiveResult(); redraw(); };
          bd.querySelector('#ml-search').onchange = (e) => { filterText = e.target.value.trim(); clearArchiveResult(); redraw(); };
          bd.querySelectorAll('[data-del-rec]').forEach((btn) => {
            btn.onclick = () => {
              const key = btn.dataset.delRec;
              const idx = recordsState.findIndex((r) => recordKey(r) === key);
              if (idx < 0) return;
              undoRecord = recordsState.splice(idx, 1)[0];
              queueOp('records.delete', { recordKey: key });
              redraw();
            };
          });
          bd.querySelectorAll('[data-ft-min]').forEach((btn) => {
            btn.onclick = () => {
              const loop = Boolean(bd.querySelector('#ml-ft-loop')?.checked);
              setFocusTimer(Number(btn.dataset.ftMin) || 25, btn.dataset.ftLbl || '专注', loop);
              render();
            };
          });
          const ftStop = bd.querySelector('#ml-ft-stop');
          if (ftStop) ftStop.onclick = () => { setFocusTimer(0); render(); };
          const todoAdd = () => {
            const inp = bd.querySelector('#ml-todo-inp');
            const text = String(inp?.value || '').trim().slice(0, 60);
            if (!text) return;
            const list = getTodos();
            list.unshift({ id: 'td_' + Date.now().toString(36), text, done: false });
            saveTodos(list);
            render();
          };
          const todoBtn = bd.querySelector('#ml-todo-add');
          if (todoBtn) todoBtn.onclick = todoAdd;
          const todoInp = bd.querySelector('#ml-todo-inp');
          if (todoInp) todoInp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); todoAdd(); } };
          bd.querySelectorAll('[data-todo-toggle]').forEach((chk) => {
            chk.onchange = () => {
              const list = getTodos().map((t) => t.id === chk.dataset.todoToggle ? Object.assign({}, t, { done: chk.checked }) : t);
              saveTodos(list); render();
            };
          });
          bd.querySelectorAll('[data-todo-del]').forEach((btn) => {
            btn.onclick = () => {
              saveTodos(getTodos().filter((t) => t.id !== btn.dataset.todoDel));
              render();
            };
          });
          const todoClr = bd.querySelector('#ml-todo-clr');
          if (todoClr) todoClr.onclick = () => { saveTodos(getTodos().filter((t) => !t.done)); render(); };
          const shareBtn = bd.querySelector('#ml-share-card');
          const shareThemeSel = bd.querySelector('#ml-share-theme');
          const renderShareCard = () => {
            const box = bd.querySelector('#ml-share-box');
            if (!box) return;
            try {
              const W = 720, H = 400;
              const cv = document.createElement('canvas');
              cv.width = W; cv.height = H;
              const ctx = cv.getContext('2d');
              const rr = (x, y, w, h, r) => {
                ctx.beginPath();
                ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
                ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
                ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
              };
              const THEMES = {
                starry: { bg: ['#111834', '#1d295a', '#2b2458'], border: 'rgba(148,163,255,0.28)', star: 'rgba(199,210,254,0.42)', halo: 'rgba(99,102,241,0.18)', haloStroke: 'rgba(165,180,252,0.42)', brand: '#a5b4fc', hero: '#ffffff', sub: '#cbd5e1', cardBg: 'rgba(255,255,255,0.08)', cardBd: 'rgba(165,180,252,0.24)', cardK: '#94a3b8', cardV: '#f8fafc', meta1: '#e2e8f0', meta2: '#94a3b8', foot: 'rgba(165,180,252,0.65)' },
                sky:    { bg: ['#eff6ff', '#e0f2fe', '#eef2ff'], border: 'rgba(37,99,235,0.22)', star: 'rgba(59,130,246,0.22)', halo: 'rgba(59,130,246,0.12)', haloStroke: 'rgba(59,130,246,0.32)', brand: '#2563eb', hero: '#1e3a8a', sub: '#475569', cardBg: 'rgba(255,255,255,0.82)', cardBd: 'rgba(148,163,184,0.32)', cardK: '#64748b', cardV: '#1e293b', meta1: '#1e293b', meta2: '#475569', foot: 'rgba(37,99,235,0.65)' },
                sakura: { bg: ['#3b1230', '#581c4f', '#311a4f'], border: 'rgba(249,168,212,0.32)', star: 'rgba(251,207,232,0.42)', halo: 'rgba(244,114,182,0.20)', haloStroke: 'rgba(249,168,212,0.48)', brand: '#f9a8d4', hero: '#ffffff', sub: '#fbcfe8', cardBg: 'rgba(255,255,255,0.09)', cardBd: 'rgba(249,168,212,0.26)', cardK: '#f5d0fe', cardV: '#ffffff', meta1: '#fdf2f8', meta2: '#f5d0fe', foot: 'rgba(249,168,212,0.72)' },
              };
              const th = THEMES[state.shareCardTheme] || THEMES.starry;
              const grad = ctx.createLinearGradient(0, 0, W, H);
              grad.addColorStop(0, th.bg[0]); grad.addColorStop(0.55, th.bg[1]); grad.addColorStop(1, th.bg[2]);
              ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
              rr(12, 12, W - 24, H - 24, 16);
              ctx.strokeStyle = th.border; ctx.lineWidth = 2; ctx.stroke();
              ctx.fillStyle = th.star;
              [[52,48,3],[660,52,2.5],[620,120,2],[190,64,2],[520,350,2.5]].forEach(([sx,sy,sr]) => { ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill(); });
              if (img && img.complete && img.naturalWidth > 0) {
                const ar = img.naturalWidth / img.naturalHeight;
                const mh = 264, mw = Math.round(mh * ar);
                ctx.save();
                rr(13, 13, W - 26, H - 26, 15);
                ctx.clip();
                ctx.beginPath(); ctx.arc(132, 240, 104, 0, Math.PI * 2);
                ctx.fillStyle = th.halo; ctx.fill();
                ctx.strokeStyle = th.haloStroke; ctx.lineWidth = 2.5; ctx.stroke();
                ctx.drawImage(img, 132 - mw / 2, H - 13 - mh, mw, mh);
                ctx.restore();
                rr(12, 12, W - 24, H - 24, 16);
                ctx.strokeStyle = th.border; ctx.lineWidth = 2; ctx.stroke();
              }
              const rx = 262;
              ctx.fillStyle = th.brand; ctx.font = '700 14px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
              ctx.fillText('AGY HAJIMI WIDGET · ' + new Date().toISOString().slice(0, 10), rx, 56);
              ctx.fillStyle = th.hero; ctx.font = '800 58px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
              ctx.fillText(String(q.remainingPct || '--%'), rx, 124);
              ctx.fillStyle = th.sub; ctx.font = '600 16px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
              const resetTxt = q.weeklyResetMs && q.weeklyResetMs > Date.now() ? (' · ↻ ' + fmtResetShort(q.weeklyResetMs)) : '';
              ctx.fillText(tr('Gemini 周额度剩余', 'Gemini Weekly Remaining') + resetTxt, rx, 152);
              const cards = [
                [tr('今日已用', 'Used Today'), String(q.usedTodayPct || '--%')],
                [tr('5h 剩余', '5h Left'), String(q.fiveHourPct || '--%')],
                [tr('累计 Token', 'Tokens'), formatTokens(modelTotal)]
              ];
              cards.forEach(([k, v], i) => {
                const cx = rx + i * 144, cy = 174;
                rr(cx, cy, 134, 72, 12);
                ctx.fillStyle = th.cardBg; ctx.fill();
                ctx.strokeStyle = th.cardBd; ctx.lineWidth = 1; ctx.stroke();
                ctx.fillStyle = th.cardK; ctx.font = '600 13px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
                ctx.fillText(k, cx + 12, cy + 25);
                ctx.fillStyle = th.cardV; ctx.font = '800 22px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
                ctx.fillText(v, cx + 12, cy + 56);
              });
              const b = calcDailyBudget(q);
              const pet = getPetStats();
              const topModelEntry = Object.entries(modelAgg).sort((a, z) => z[1].tokens.total - a[1].tokens.total)[0];
              const topModelStr = topModelEntry ? (' · Top: ' + String(topModelEntry[0]).slice(0, 22)) : '';
              ctx.fillStyle = th.meta1; ctx.font = '600 15px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
              ctx.fillText((b ? (tr('每日建议预算：', 'Daily Budget: ') + b.dailyText + ' (' + b.tag + ')') : '') + '   ★ ' + tr('摸头 ', 'Pets ') + pet.today + '/' + pet.total, rx, 286);
              ctx.fillStyle = th.meta2; ctx.font = '500 13.5px "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif';
              ctx.fillText(tr('活动轮次：', 'Turns: ') + allRecs.length + ' · ' + tr('第三方周：', '3P: ') + String(q.thirdParty?.remainingPct || '--%') + topModelStr, rx, 316);
              ctx.fillStyle = th.foot; ctx.font = '600 13px "Segoe UI",sans-serif';
              ctx.fillText('github.com/BOlantha/agy-hajimi-widget · v' + (APP.version || '0.2.1'), rx, 366);
              const dataUrl = cv.toDataURL('image/png');
              box.style.display = 'block';
              box.innerHTML = '<img src="' + dataUrl + '" style="width:100%;border-radius:10px;border:1px solid rgba(36,53,115,0.2);display:block;"/>' +
                '<div class="hj-mrow" style="justify-content:center;gap:8px;margin-top:6px;"><button class="hj-mbtn" id="ml-share-copy" style="padding:3px 10px;font-size:11.5px;">📋 ' + tr('复制图片', 'Copy PNG') + '</button><button class="hj-mbtn ghost" id="ml-share-dl" style="padding:3px 10px;font-size:11.5px;">💾 ' + tr('下载 PNG', 'Download PNG') + '</button><span id="ml-share-msg" style="font-size:11px;color:#15803d;"></span></div>';
              const copyBtn = box.querySelector('#ml-share-copy');
              if (copyBtn) copyBtn.onclick = async () => {
                const msg = box.querySelector('#ml-share-msg');
                try {
                  const blob = await new Promise((res) => cv.toBlob(res, 'image/png'));
                  if (navigator.clipboard && window.ClipboardItem && blob) {
                    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
                    if (msg) msg.textContent = tr('✅ 已复制到剪贴板', '✅ Copied!');
                  } else {
                    if (msg) msg.textContent = tr('请点右侧下载 PNG', 'Use Download PNG');
                  }
                } catch {
                  if (msg) msg.textContent = tr('请点右侧下载 PNG', 'Use Download PNG');
                }
              };
              const dlBtn = box.querySelector('#ml-share-dl');
              if (dlBtn) dlBtn.onclick = () => {
                const a = document.createElement('a');
                a.href = dataUrl;
                a.download = 'hajimi-quota-report-' + new Date().toISOString().slice(0, 10) + '.png';
                document.body.appendChild(a); a.click(); a.remove();
              };
            } catch {}
          };
          if (shareBtn) shareBtn.onclick = renderShareCard;
          if (shareThemeSel) shareThemeSel.onchange = () => {
            state.shareCardTheme = ['starry', 'sky', 'sakura'].includes(shareThemeSel.value) ? shareThemeSel.value : 'starry';
            save();
            const box = bd.querySelector('#ml-share-box');
            if (box && box.style.display !== 'none') renderShareCard();
          };
          const undoBtn = bd.querySelector('#ml-undo-del');
          if (undoBtn) undoBtn.onclick = () => {
            if (!undoRecord) return;
            const rec = undoRecord;
            undoRecord = null;
            addRecord(rec);
            redraw();
          };
          const updateArchiveDom = () => {
            const el = bd.querySelector('#ml-archive');
            if (el) el.innerHTML = archiveHtml();
            const btn = bd.querySelector('#ml-archive-query');
            if (btn) {
              btn.disabled = archiveLoading;
              btn.textContent = archiveLoading ? '查询中…' : '查询归档（当前筛选）';
            }
          };
          ledgerArchiveListener = (result) => {
            if (result && result.error) {
              archiveResult = null;
              archiveError = String(result.error);
            } else {
              archiveResult = result || null;
              archiveError = '';
            }
            archiveLoading = false;
            updateArchiveDom();
          };
          const archiveBtn = bd.querySelector('#ml-archive-query');
          if (archiveBtn) archiveBtn.onclick = () => {
            if (archiveLoading) return;
            archiveLoading = true;
            archiveResult = null;
            archiveError = '';
            queueOp('records.archive.query', {
              cutoff: cutoff > 0 ? cutoff : 0,
              model: filterModel,
              text: filterText,
              limit: 60,
              offset: 0
            });
            redraw();
          };
          const paintSummary = () => {
            const el = bd.querySelector('#ml-summary');
            if (el) el.innerHTML = summaryHtml();
          };
          ledgerSummaryListener = (result) => {
            if (result && result.filterKey && result.filterKey !== activeSummaryKey) return;
            if (result && result.error) {
              summaryResult = null;
              summaryError = String(result.error);
            } else {
              summaryResult = result || null;
              summaryError = '';
            }
            summaryLoading = false;
            paintSummary();
          };
          archiveExportListener = (result) => {
            const st = bd.querySelector('#ml-export-state');
            if (!result || !result.ok) {
              if (st) st.textContent = ' 导出失败：' + String((result && result.error) || '未知错误');
              return;
            }
            try {
              const blob = new Blob([result.jsonl || ''], { type: 'application/x-ndjson' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'hajimi-records-archive.jsonl';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 1000);
              if (st) st.textContent = ' 已导出归档 ' + (result.count || 0) + ' 条';
            } catch (error) {
              if (st) st.textContent = ' 导出失败：' + String(error && error.message || error);
            }
          };
          const exportBtn = bd.querySelector('#ml-archive-export');
          if (exportBtn) exportBtn.onclick = () => {
            const st = bd.querySelector('#ml-export-state');
            if (st) st.textContent = ' 正在准备导出…';
            queueOp('records.archive.export', {});
          };
          bd.querySelector('#ml-clr').onclick = () => {
            clearRecords();
            undoRecord = null;
            alertedWeekly = false;
            alertedToday = false;
            redraw();
          };
        },
        commit: (d) => {
          Object.assign(state, d);
          alertedWeekly = false;
          alertedToday = false;
          save();
        }
      });
    }

    function copyPlainText(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).catch(() => {
            try {
              const ta = document.createElement('textarea');
              ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
              document.body.appendChild(ta); ta.select();
              document.execCommand('copy');
              ta.remove();
            } catch {}
          });
          return true;
        }
      } catch {}
      try {
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch { return false; }
    }
    function buildAboutDiagnostics() {
      const q = currentHostQuota || {};
      const lines = [
        'Hajimi Widget v' + (APP.version || '0.2.0') + ' · protocol ' + APP.protocol,
        'dataDir: ' + (hostDiag.dataDir || '(未获取)'),
        'store rev: ' + (hostDiag.rev == null ? storeRev : hostDiag.rev),
        'records: ' + (hostDiag.recordCount == null ? recordsState.length : hostDiag.recordCount) + ' · archive: ' + (hostDiag.archiveCount == null ? '—' : hostDiag.archiveCount) + ' · resources: ' + (hostDiag.resourceCount == null ? resourcesIndex.length : hostDiag.resourceCount) + ' · observations: ' + (hostDiag.observationCount == null ? '—' : hostDiag.observationCount),
        'poll: count=' + (hostDiag.pollCount == null ? '—' : hostDiag.pollCount) + ' lastTickMs=' + (hostDiag.lastTickMs == null ? '—' : hostDiag.lastTickMs) + ' tracker=' + (hostDiag.trackerStates == null ? '—' : hostDiag.trackerStates) + ' active=' + (hostDiag.activeTurn ? 'yes' : 'no'),
        'quota: account=' + maskAccount(q.accountLabel || q.account || '--') + ' weekly=' + (q.remainingPct || '--%') + ' 5h=' + (q.fiveHourPct || '--%') + ' 3p=' + (q.thirdParty?.remainingPct || '--%') + ' fiveHourSource=' + (q.fiveHourSource || 'none') + ' liveError=' + maskEmails(q.liveError || ''),
        'outbox: ' + outbox.length + ' · pageError: ' + maskEmails(lastHostError || '无'),
        'sidecarErrors: ' + (Array.isArray(hostDiag.recentErrors) && hostDiag.recentErrors.length ? hostDiag.recentErrors.map((e) => '[' + (e.scope || '') + '] ' + maskEmails(e.message || '')).join(' | ') : '无')
      ];
      return lines.join('\\n');
    }
    function openAboutModal() {
      openModal(tr('关于 / 自检', 'About & Self-Check'), (bd) => {
        const paint = () => {
          const q = currentHostQuota || {};
          const recent = Array.isArray(hostDiag.recentErrors) ? hostDiag.recentErrors : [];
          const errorHtml = recent.length
            ? recent.map((item) => {
                const at = item && item.at ? new Date(item.at).toLocaleTimeString() : '--:--:--';
                return escHtml(maskEmails(at + ' [' + (item?.scope || 'error') + '] ' + (item?.message || ''))) + (item && item.count > 1 ? escHtml(' ×' + item.count) : '');
              }).join('<br/>')
            : '无';
          bd.innerHTML = '<div class="hj-card"><div class="hj-card-t"><span>Hajimi Widget</span><span style="font-weight:500;color:#64748b;">v' + escHtml(APP.version || '0.2.0') + ' · protocol ' + escHtml(APP.protocol) + '</span></div>' +
            '<div style="font-size:11.5px;color:#475569;line-height:1.7;">' +
            '数据目录：<code style="word-break:break-all;">' + escHtml(hostDiag.dataDir || '（等待 sidecar 回传）') + '</code><br/>' +
            '存储：rev ' + escHtml(hostDiag.rev == null ? storeRev : hostDiag.rev) + ' · 活动记录 ' + escHtml(hostDiag.recordCount == null ? recordsState.length : hostDiag.recordCount) + ' 条 · 归档 ' + escHtml(hostDiag.archiveCount == null ? '—' : hostDiag.archiveCount) + ' 条 · 资源 ' + escHtml(hostDiag.resourceCount == null ? resourcesIndex.length : hostDiag.resourceCount) + ' 个 · 观测 ' + escHtml(hostDiag.observationCount == null ? '—' : hostDiag.observationCount) + ' 条<br/>' +
            '轮询：tick ' + escHtml(hostDiag.lastTickMs == null ? '—' : hostDiag.lastTickMs + 'ms') + ' · 次数 ' + escHtml(hostDiag.pollCount == null ? '—' : hostDiag.pollCount) + ' · tracker ' + escHtml(hostDiag.trackerStates == null ? '—' : hostDiag.trackerStates) + ' · 活跃回合 ' + (hostDiag.activeTurn ? '是' : '否') + '<br/>' +
            '额度：周 ' + escHtml(q.remainingPct || '--%') + ' · 5h ' + escHtml(q.fiveHourPct || '--%') + ' · 第三方 ' + escHtml(q.thirdParty?.remainingPct || '--%') + ' · 来源 ' + escHtml(sourceLabel(q.fiveHourSource)) + ' · 实时检查 ' + escHtml(maskEmails(q.liveError || '正常')) + '<br/>' +
            '页面待确认操作：' + outbox.length + ' · 页面最后错误：' + escHtml(maskEmails(lastHostError || '无')) +
            '</div></div>' +
            '<div class="hj-card"><div class="hj-card-t">sidecar 最近错误</div><div id="about-errors" style="font-size:11px;color:#475569;line-height:1.65;">' + errorHtml + '</div></div>' +
            '<div class="hj-card"><div class="hj-card-t">自检操作</div>' +
            '<div class="hj-mrow" style="flex-wrap:wrap;gap:6px;"><button class="hj-mbtn" id="about-copy" style="white-space:nowrap;">复制诊断信息</button><button class="hj-mbtn ghost" id="about-update" style="white-space:nowrap;">检查更新</button><a class="hj-mbtn ghost" href="https://github.com/BOlantha/agy-hajimi-widget" target="_blank" rel="noreferrer noopener" style="text-decoration:none;white-space:nowrap;">GitHub 仓库</a></div>' +
            '<div id="about-status" style="font-size:11.5px;color:#334155;font-weight:600;"></div>' +
            '<div style="font-size:10.5px;color:#64748b;">仓库地址：github.com/BOlantha/agy-hajimi-widget（点击“检查更新”查询最新 Release / Tag）。</div></div>' +
            '<div class="hj-card"><div class="hj-card-t">' + tr('界面语言 / UI Language', 'UI Language / 界面语言') + '</div>' +
            '<div class="hj-mrow" style="gap:8px;"><select class="hj-sel" id="about-lang" style="max-width:190px;"><option value="auto"' + (state.uiLang === 'auto' ? ' selected' : '') + '>Auto (跟随系统)</option><option value="zh"' + (state.uiLang === 'zh' ? ' selected' : '') + '>简体中文</option><option value="en"' + (state.uiLang === 'en' ? ' selected' : '') + '>English</option></select><span style="font-size:11px;color:#64748b;">' + tr('切换后菜单与气泡即时生效', 'Updates menu & bubble immediately') + '</span></div></div>' +
            '<div class="hj-card"><div class="hj-card-t">配置备份与迁移</div>' +
            '<div class="hj-mrow" style="flex-wrap:wrap;gap:6px;"><button class="hj-mbtn" id="about-export-cfg" style="white-space:nowrap;">导出配置 JSON</button><button class="hj-mbtn ghost" id="about-import-cfg" style="white-space:nowrap;">导入配置 JSON</button></div>' +
            '<div id="about-cfg-status" style="font-size:11px;color:#475569;min-height:14px;">导出当前所有气泡框、语录、音量、吸附与角色排序设置，换机或重装可一键恢复。</div></div>';
          const langSel = bd.querySelector('#about-lang');
          if (langSel) langSel.onchange = () => {
            state.uiLang = ['auto', 'zh', 'en'].includes(langSel.value) ? langSel.value : 'auto';
            save();
            applyUiLang();
            refreshRoleSelect();
            readTelemetry();
            paint();
          };
          const expCfg = bd.querySelector('#about-export-cfg');
          if (expCfg) expCfg.onclick = () => {
            try {
              const payload = {
                app: 'agy-hajimi-widget',
                version: APP.version || '0.2.0',
                exportedAt: new Date().toISOString(),
                settings: cloneJson(state),
              };
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'hajimi-widget-config-' + new Date().toISOString().slice(0, 10) + '.json';
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              const cst = bd.querySelector('#about-cfg-status');
              if (cst) cst.textContent = '✅ 已导出配置 JSON 文件';
            } catch {
              const cst = bd.querySelector('#about-cfg-status');
              if (cst) cst.textContent = '导出失败，请重试';
            }
          };
          const impCfg = bd.querySelector('#about-import-cfg');
          if (impCfg) impCfg.onclick = () => {
            const inp = document.createElement('input');
            inp.type = 'file';
            inp.accept = '.json,application/json';
            inp.onchange = () => {
              const f = inp.files && inp.files[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                const cst = bd.querySelector('#about-cfg-status');
                try {
                  const parsed = JSON.parse(String(reader.result || ''));
                  const rawSettings = parsed && typeof parsed === 'object' && parsed.settings && typeof parsed.settings === 'object'
                    ? parsed.settings
                    : parsed;
                  if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) {
                    throw new Error('无效的配置文件格式');
                  }
                  const clean = sanitizeClientSettings(Object.assign({}, state, rawSettings));
                  Object.assign(state, clean);
                  save();
                  applyPos();
                  applyFrame(state.bubbleFrameId);
                  refreshRoleSelect();
                  readTelemetry();
                  if (cst) cst.textContent = '✅ 已导入配置并立即生效';
                } catch (err) {
                  if (cst) cst.textContent = '导入失败：' + String(err?.message || 'JSON 格式无效');
                }
              };
              reader.readAsText(f);
            };
            inp.click();
          };
          const copy = bd.querySelector('#about-copy');
          if (copy) copy.onclick = () => {
            const ok = copyPlainText(buildAboutDiagnostics());
            const st = bd.querySelector('#about-status');
            if (st) st.textContent = ok ? '已复制诊断信息' : '复制失败，请检查剪贴板权限';
          };
          const upd = bd.querySelector('#about-update');
          if (upd) upd.onclick = async () => {
            const st = bd.querySelector('#about-status');
            if (upd.dataset.updateReady) {
              upd.disabled = true;
              upd.textContent = '正在更新…';
              if (st) st.textContent = '正在从 GitHub 拉取最新代码并自动重载，请稍候…';
              queueOp('plugin.update', {});
              setTimeout(() => {
                if (bd.isConnected && upd.disabled) {
                  upd.disabled = false;
                  upd.textContent = '重新检查';
                  delete upd.dataset.updateReady;
                  if (st) st.textContent = '更新指令已执行；若未自动刷新（或为无 Git 压缩包安装），请重新运行 README 一行安装命令或重启 Antigravity';
                }
              }, 10000);
              return;
            }
            const cur = String(APP.version || '0.2.0').replace(/^v/i, '');
            if (st) st.textContent = '正在检查 GitHub 更新…';
            const cmpVer = (a, b) => {
              const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
              const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
              for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
                if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
              }
              return 0;
            };
            try {
              const candidates = [];
              const r = await fetch('https://api.github.com/repos/BOlantha/agy-hajimi-widget/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
              if (r.ok) {
                const j = await r.json();
                if (j?.tag_name) candidates.push(String(j.tag_name).trim());
              }
              const tr = await fetch('https://api.github.com/repos/BOlantha/agy-hajimi-widget/tags?per_page=10', { headers: { Accept: 'application/vnd.github+json' } });
              if (tr.ok) {
                const tj = await tr.json();
                if (Array.isArray(tj)) {
                  for (const item of tj) if (item?.name) candidates.push(String(item.name).trim());
                }
              }
              candidates.sort((a, b) => cmpVer(b, a));
              const latest = candidates[0] || '';
              if (!latest) {
                if (st) st.textContent = '当前 v' + cur + '（仓库暂无 Release / Tag）';
              } else if (cmpVer(latest, cur) > 0) {
                upd.dataset.updateReady = latest;
                upd.classList.remove('ghost');
                upd.textContent = '立即更新到 ' + latest;
                if (st) st.textContent = '发现新版本 ' + latest + '（当前 v' + cur + '），点击按钮一键自动更新';
              } else {
                if (st) st.textContent = '已是最新版本 v' + cur;
              }
            } catch {
              if (st) st.textContent = '检查失败，请直接访问 GitHub 仓库';
            }
          };
        };
        paint();
      });
    }
    function openDiagnosticsModal() {
      const keys = ['sessionScope', 'quotaAccount', 'quotaModel', 'subagentNotify', 'sessionNameKeep'];
      openDraftModal({
        title: '额度来源、提示范围与诊断',
        initial: pickFields(state, keys),
        defaults: pickFields(defState, keys),
        render: (bd, d) => {
          const q = currentHostQuota || {};
          const accounts = Array.isArray(q.accounts) ? q.accounts.slice() : [];
          if (d.quotaAccount !== 'auto' && !accounts.some((a) => a.id === d.quotaAccount)) {
            accounts.push({ id: d.quotaAccount, label: d.quotaAccount });
          }
          const models = Array.isArray(q.models) ? q.models.slice() : [];
          if (d.quotaModel !== 'auto' && !models.some((m) => m.id === d.quotaModel)) {
            models.push({ id: d.quotaModel, label: d.quotaModel });
          }
          const opt = (value, label, current) => '<option value="' + escHtml(value) + '"' + (value === current ? ' selected' : '') + '>' + escHtml(label) + '</option>';
          const accountOptions = opt('auto', '自动（最新活跃账号）', d.quotaAccount) + accounts.map((a) => opt(a.id, maskAccount(a.label || a.id || '默认账号'), d.quotaAccount)).join('');
          const modelOptions = opt('auto', '自动（优先 Gemini）', d.quotaModel) + models.map((m) => opt(m.id, m.label || m.id || '模型', d.quotaModel)).join('');
          bd.innerHTML = \`
            <div class="hj-card">
              <div class="hj-card-t">额度数据源</div>
              <div class="hj-mrow"><span class="hj-mlbl">账号</span><select class="hj-sel" id="md-account">\${accountOptions}</select></div>
              <div class="hj-mrow"><span class="hj-mlbl">5h 模型</span><select class="hj-sel" id="md-model">\${modelOptions}</select></div>
              <div class="hj-mrow"><span class="hj-mlbl">提示范围</span><select class="hj-sel" id="md-scope">
                <option value="current" \${d.sessionScope === 'current' ? 'selected' : ''}>仅当前会话</option>
                <option value="all" \${d.sessionScope === 'all' ? 'selected' : ''}>全部主会话</option>
              </select></div>
              <div class="hj-mrow"><span class="hj-mlbl">对话名保留</span><input class="hj-num" id="md-session-keep" type="number" min="0" max="120" value="\${escHtml(String(d.sessionNameKeep == null ? 12 : d.sessionNameKeep))}" style="width:56px;"/><span style="font-size:10.5px;color:#64748b;">字（0=不截断；优先读当前页面对话标题，读不到用短会话 ID）</span></div>
              <div class="hj-mrow"><input class="hj-chk" id="md-subagent" type="checkbox" \${d.subagentNotify ? 'checked' : ''}/><span style="font-size:11.5px;color:#475569;flex:1;">子代理完成也提示（实验性：跟踪没有 USER_INPUT 的会话，完成后计入账本并提示一次）</span></div>
              <div id="diag-live">\${diagnosticsLiveHtml(q)}</div>
              <div class="hj-mrow"><button class="hj-mbtn" id="md-refresh">↻ 手动刷新额度</button><span style="font-size:11px;color:#64748b;" id="md-refresh-state">点击角色也会刷新</span></div>
            </div>
            <div class="hj-card">
              <div class="hj-card-t">运行与存储诊断</div>
              <div id="diag-store" style="font-size:11.5px;color:#475569;line-height:1.7;"></div>
            </div>
          \`;
          bd.querySelector('#md-account').onchange = (e) => { d.quotaAccount = e.target.value; };
          bd.querySelector('#md-model').onchange = (e) => { d.quotaModel = e.target.value; };
          bd.querySelector('#md-scope').onchange = (e) => { d.sessionScope = e.target.value; };
          bd.querySelector('#md-session-keep').onchange = (e) => { d.sessionNameKeep = Math.round(clampNumber(e.target.value, 0, 120, 12)); };
          bd.querySelector('#md-subagent').onchange = (e) => { d.subagentNotify = e.target.checked; };
          bd.querySelector('#md-refresh').onclick = () => {
            requestQuotaRefresh();
            const st = bd.querySelector('#md-refresh-state');
            if (st) st.textContent = '正在刷新…';
          };
          const paintDiag = () => {
            const live = document.getElementById('diag-live');
            if (live) live.innerHTML = diagnosticsLiveHtml(currentHostQuota || {});
            const storeEl = document.getElementById('diag-store');
            if (storeEl) {
              const recentErrors = Array.isArray(hostDiag.recentErrors) ? hostDiag.recentErrors : [];
              const recentHtml = recentErrors.length
                ? recentErrors.map((item) => {
                    const at = item && item.at ? new Date(item.at).toLocaleTimeString() : '--:--:--';
                    const count = item && item.count > 1 ? ' ×' + item.count : '';
                    return escHtml(maskEmails(at + ' [' + (item?.scope || 'error') + '] ' + (item?.message || ''))) + escHtml(count);
                  }).join('<br/>')
                : '无';
              const lastTickText = hostDiag.lastTickAt
                ? (new Date(hostDiag.lastTickAt).toLocaleTimeString() + ' · ' + (hostDiag.lastTickMs == null ? '—' : hostDiag.lastTickMs + 'ms'))
                : '尚未采集';
              storeEl.innerHTML = '版本：v' + escHtml(APP.version) + ' · 协议：' + escHtml(APP.protocol) + '<br/>' +
                '存储：sidecar 单写者增量文件 · rev ' + escHtml(hostDiag.rev == null ? storeRev : hostDiag.rev) + '<br/>' +
                '记录：' + escHtml(hostDiag.recordCount == null ? recordsState.length : hostDiag.recordCount) + ' 条（活动保留 2000/90 天，超出归档） · 资源：' + escHtml(hostDiag.resourceCount == null ? resourcesIndex.length : hostDiag.resourceCount) + ' 个<br/>' +
                '归档账本：' + escHtml(hostDiag.archiveCount == null ? '—' : hostDiag.archiveCount) + ' 条 · 自维护观测：' + escHtml(hostDiag.observationCount == null ? '—' : hostDiag.observationCount) + ' 条<br/>' +
                '当前会话：' + escHtml(sessionLabel(activeSessionId)) + ' · 会话跟踪：' + meters.size + '<br/>' +
                '轮询：最近 ' + escHtml(lastTickText) + ' · 次数 ' + escHtml(hostDiag.pollCount == null ? '—' : hostDiag.pollCount) + ' · tracker ' + escHtml(hostDiag.trackerStates == null ? '—' : hostDiag.trackerStates) + ' · 活跃回合 ' + escHtml(hostDiag.activeTurn ? '是' : '否') + '<br/>' +
                '待确认写队列：' + outbox.length + ' 项 · 页面最后错误：' + escHtml(lastHostError || '无') + '<br/>' +
                '<span style="font-weight:700;color:#334155;">sidecar 最近错误：</span><br/>' + recentHtml;
            }
            const refreshState = document.getElementById('md-refresh-state');
            if (refreshState) refreshState.textContent = quotaRefreshOpId ? '正在刷新…' : '点击角色也会刷新';
          };
          paintDiag();
          diagnosticsLiveRefresh = paintDiag;
        },
        commit: (d) => {
          Object.assign(state, d);
          save();
          if (d.sessionScope === 'current') handleWaits(hostDiag.waits || []);
          readTelemetry();
        }
      });
    }

    function openResModal() {
      openModal('资源管理（图片 / 音频）', (bd) => {
        let render;
        render = () => {
          if (!modalMask.classList.contains('open')) return;
          const res = loadRes();
          const orderedRoles = orderedRoleEntries(res);
          const roleRows = orderedRoles.map((r, idx) => {
            const active = state.activeRoleId === r.id;
            const safeId = escHtml(r.id);
            const safeName = escHtml(r.builtin ? (r.name + ' (内置)') : (r.name || '自定义角色'));
            const uri = r.builtin ? getAsset(r.asset || 'mascot') : resourceUri(r);
            const safeUri = escHtml(uri || '');
            const prevSameGroup = idx > 0 && orderedRoles[idx - 1].pinned === r.pinned;
            const nextSameGroup = idx < orderedRoles.length - 1 && orderedRoles[idx + 1].pinned === r.pinned;
            return \`
              <div class="hj-res-item" data-role-row="\${safeId}">
                <img class="hj-res-thumb" src="\${safeUri}" alt="" />
                <span style="flex:1;font-weight:600;">\${r.pinned ? '★ ' : ''}\${safeName}</span>
                <button class="hj-mbtn \${r.pinned ? '' : 'ghost'}" data-pin-role="\${safeId}" title="\${r.pinned ? '取消置顶' : '置顶角色'}" style="padding:2px 6px;">\${r.pinned ? '★' : '☆'}</button>
                <button class="hj-mbtn ghost" data-move-role-up="\${safeId}" title="上移" style="padding:2px 6px;" \${prevSameGroup ? '' : 'disabled'}>↑</button>
                <button class="hj-mbtn ghost" data-move-role-down="\${safeId}" title="下移" style="padding:2px 6px;" \${nextSameGroup ? '' : 'disabled'}>↓</button>
                <button class="hj-mbtn \${active ? '' : 'ghost'}" data-use-role="\${safeId}">\${active ? '使用中' : '切换'}</button>
                \${r.builtin ? '' : \`<button class="hj-mbtn danger" data-del-role="\${safeId}">删</button>\`}
              </div>
            \`;
          }).join('');
          const bubbleImages = bubbleImageResources();
          const imageRows = bubbleImages.map((img) => {
            const uri = img.builtin ? getAsset('bubble:' + img.id) : resourceUri(img);
            return '<div class="hj-row-item hj-bubble-res-item"><img src="' + escHtml(uri || '') + '" alt="" style="width:34px;height:26px;object-fit:contain;border-radius:5px;background:#f1f5f9;"/><span style="flex:1;font-weight:600;">' + escHtml(img.name) + '</span>' +
              (img.builtin ? '<small style="font-size:9px;color:#94a3b8;">内置</small>' : '<button class="hj-mbtn danger" data-del-bubble-inline="' + escHtml(img.id) + '" style="padding:2px 7px;">删</button>') + '</div>';
          }).join('');
          const clipList = audioClips();
          const clipName = (id) => (clipList.find((c) => c.id === id) || {}).name || '';
          const audioRows = clipList.length ? clipList.map((c) => {
            const uri = resourceUri(c);
            return '<div class="hj-row-item"><span style="flex:1;font-weight:600;">' + escHtml(c.name) + '</span>' +
              (uri ? '<audio controls preload="none" src="' + escHtml(uri) + '" style="width:92px;height:26px;"></audio>' : '<span style="font-size:10px;color:#94a3b8;">加载中…</span>') +
              '<button class="hj-mbtn danger" data-del-audio-inline="' + escHtml(c.id) + '" style="padding:2px 7px;">删</button></div>';
          }).join('') : '<div style="font-size:11px;color:#94a3b8;text-align:center;padding:6px;">暂无音频片段</div>';
          const groups = state.customSoundGroups || [];
          const groupRows = groups.length ? groups.map((g) => '<div class="hj-row-item"><span style="flex:1;font-weight:600;">' + escHtml(g.name) + '</span><span style="font-size:10.5px;color:#64748b;">按压 ' + escHtml(clipName(g.press) || '静音') + ' · 松开 ' + escHtml(clipName(g.release) || '静音') + '</span></div>').join('') : '<div style="font-size:11px;color:#94a3b8;text-align:center;padding:6px;">暂无自定义音效组</div>';
          bd.innerHTML = \`
            <details class="hj-card hj-fold hj-res-fold">
              <summary class="hj-card-t"><span>图片</span><span style="font-weight:500;color:#64748b;">角色 \${res.roles.length + BUILTIN_ROLES.length} · 气泡图 \${bubbleImages.length}</span></summary>
              <div class="hj-mrow"><button class="hj-mbtn" id="mr-add-role">+ 导入角色</button><button class="hj-mbtn ghost" id="mr-upload-bubble">+ 上传气泡图</button><button class="hj-mbtn ghost" id="mr-open-bubble-editor">气泡图库 / 编辑器</button></div>
              <div style="font-size:11px;color:#64748b;">角色立绘</div>
              \${roleRows}
              <div style="font-size:11px;color:#64748b;margin-top:4px;">气泡图库（内置不可删）</div>
              \${imageRows}
              <div style="font-size:10.5px;color:#64748b;">单张 ≤ 8MB，角色最多 24 个；非 GIF 自动压缩到 ≤1024px 并去元数据。</div>
            </details>
            <details class="hj-card hj-fold hj-res-fold">
              <summary class="hj-card-t"><span>音频</span><span style="font-weight:500;color:#64748b;">音效组 \${groups.length} · 片段 \${clipList.length}</span></summary>
              <div class="hj-mrow"><button class="hj-mbtn" id="mr-open-audio">音频管理 / 导入裁剪 / 音效组</button></div>
              <div style="font-size:11px;color:#64748b;margin-top:4px;">音频片段</div>
              \${audioRows}
              <div style="font-size:11px;color:#64748b;margin-top:4px;">自定义音效组</div>
              \${groupRows}
              <div style="font-size:10.5px;color:#64748b;">点音频管理可导入/裁剪/试听/删除片段并编辑音效组；收起/展开时会暂停试听。</div>
            </details>
          \`;
          const pauseInside = (el) => { if (!el) return; el.querySelectorAll('audio').forEach((a) => { try { a.pause(); } catch {} }); };
          bd.querySelectorAll('.hj-res-fold').forEach((d) => {
            d.addEventListener('toggle', () => { if (!d.open) pauseInside(d); });
          });
          bd.querySelector('#mr-add-role').onclick = () => pickImageFile((name, uri) => {
            const id = 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
            if (!addResource({ id, name, kind: 'role', uri })) return;
            state.activeRoleId = id;
            save();
            refreshRoleSelect();
            render();
          });
          bd.querySelector('#mr-upload-bubble').onclick = () => pickImageFile((name, uri) => {
            addResource({ id: 'bi_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), name, kind: 'bubble', uri });
            setTimeout(render, 150);
          });
          bd.querySelectorAll('[data-use-role]').forEach((btn) => {
            btn.onclick = () => { state.activeRoleId = btn.dataset.useRole; save(); refreshRoleSelect(); render(); };
          });
          bd.querySelectorAll('[data-pin-role]').forEach((btn) => {
            btn.onclick = () => {
              const id = btn.dataset.pinRole;
              const cur = Array.isArray(state.pinnedRoleIds) ? state.pinnedRoleIds.slice() : [];
              const i = cur.indexOf(id);
              if (i >= 0) cur.splice(i, 1);
              else cur.unshift(id);
              state.pinnedRoleIds = cur;
              save(); refreshRoleSelect(); render();
            };
          });
          const moveRole = (id, delta) => {
            const list = orderedRoleEntries(loadRes());
            const ids = list.map((x) => x.id);
            const i = ids.indexOf(id);
            const j = i + delta;
            if (i < 0 || j < 0 || j >= ids.length) return;
            if (list[i].pinned !== list[j].pinned) return;
            const tmp = ids[i]; ids[i] = ids[j]; ids[j] = tmp;
            state.roleOrder = ids;
            save(); refreshRoleSelect(); render();
          };
          bd.querySelectorAll('[data-move-role-up]').forEach((btn) => {
            btn.onclick = () => moveRole(btn.dataset.moveRoleUp, -1);
          });
          bd.querySelectorAll('[data-move-role-down]').forEach((btn) => {
            btn.onclick = () => moveRole(btn.dataset.moveRoleDown, 1);
          });
          bd.querySelectorAll('[data-del-role]').forEach((btn) => {
            btn.onclick = () => {
              const id = btn.dataset.delRole;
              deleteResource(id);
              state.pinnedRoleIds = (state.pinnedRoleIds || []).filter((x) => x !== id);
              state.roleOrder = (state.roleOrder || []).filter((x) => x !== id);
              if (state.activeRoleId === id) state.activeRoleId = 'default';
              save(); refreshRoleSelect(); render();
            };
          });
          bd.querySelectorAll('[data-del-bubble-inline]').forEach((btn) => {
            btn.onclick = () => { deleteResource(btn.dataset.delBubbleInline); setTimeout(render, 120); };
          });
          bd.querySelector('#mr-open-audio').onclick = () => openAudioManager();
          bd.querySelector('#mr-open-bubble-editor').onclick = () => openBubbleEditor();
          bd.querySelectorAll('[data-del-audio-inline]').forEach((btn) => {
            btn.onclick = () => {
              deleteResource(btn.dataset.delAudioInline);
              setTimeout(render, 120);
            };
          });
        };
        openModalRefresh = render;
        render();
      });
    }


    function toggleMenu() {
      const opening = !menuEl.classList.contains('open');
      menuEl.classList.toggle('open', opening);
      burgerBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
      if (opening) {
        pinnedOpen = false;
        closeBubbleVisual();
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
        const id = 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        if (!addResource({ id, name, kind: 'role', uri })) return;
        state.activeRoleId = id;
        save(); refreshRoleSelect();
      });
    });
    sSize.addEventListener('input', () => { state.width = Number(sSize.value); applyPos(); save(); });
    sSizeN.addEventListener('change', () => { state.width = Math.max(120, Math.min(260, Number(sSizeN.value) || 196)); applyPos(); save(); });
    root.querySelector('#hj-s-sound-panel').addEventListener('click', openSoundModal);
    root.querySelector('#hj-s-bubble-panel').addEventListener('click', openBubbleModal);
    root.querySelector('#hj-s-bubble-editor').addEventListener('click', openBubbleEditor);
    root.querySelector('#hj-s-audio-panel').addEventListener('click', openAudioManager);
    root.querySelector('#hj-s-snap-panel').addEventListener('click', openSnapModal);
    root.querySelector('#hj-s-res-panel').addEventListener('click', openResModal);
    root.querySelector('#hj-s-ledger').addEventListener('click', openLedgerModal);
    const qRefBtn = root.querySelector('#hj-q-refresh');
    if (qRefBtn) qRefBtn.addEventListener('click', () => {
      if (!quotaRefreshOpId) {
        quotaRefreshOpId = queueOp('quota.refresh', {});
        readTelemetry();
      }
      menuEl.classList.remove('open');
      flashBubble(BUBBLE_MS);
    });
    const qPomoBtn = root.querySelector('#hj-q-pomo');
    if (qPomoBtn) qPomoBtn.addEventListener('click', () => {
      const ft = getFocusTimer();
      if (ft && ft.endAt > Date.now()) setFocusTimer(0);
      else setFocusTimer(25, tr('番茄', 'Focus'), false);
      applyUiLang();
    });
    const qDndBtn = root.querySelector('#hj-q-dnd');
    if (qDndBtn) qDndBtn.addEventListener('click', () => {
      state.dndMode = !state.dndMode;
      save();
      applyUiLang();
    });
    const qShareBtn = root.querySelector('#hj-q-share');
    if (qShareBtn) qShareBtn.addEventListener('click', () => {
      menuEl.classList.remove('open');
      openLedgerModal();
      setTimeout(() => { const b = document.querySelector('#ml-share-card'); if (b) b.click(); }, 120);
    });
    root.querySelector('#hj-s-diag').addEventListener('click', openDiagnosticsModal);
    root.querySelector('#hj-s-about').addEventListener('click', openAboutModal);
    sBubble.addEventListener('change', () => {
      state.bubbleOn = sBubble.checked;
      if (!state.bubbleOn) closeBubbleVisual();
      save();
    });
    sSb.addEventListener('change', () => { state.avoidScrollbar = sSb.checked; applyPos(); save(); });
    sSbw.addEventListener('change', () => { state.scrollbarWidth = Math.max(0, Math.min(60, Number(sSbw.value) || 17)); applyPos(); save(); });
    sHideB.addEventListener('change', () => { state.hideBurger = sHideB.checked; applyPos(); save(); });
    root.querySelector('#hj-s-reset').addEventListener('click', () => {
      state.right = 0; state.bottom = 0; applyPos(); save();
    });
    root.querySelector('#hj-s-hide').addEventListener('click', () => {
      menuEl.classList.remove('open');
      burgerBtn.setAttribute('aria-expanded', 'false');
      state.hidden = true; applyPos(); save();
    });
    if (noticeCloseBtn) noticeCloseBtn.addEventListener('click', (e) => { e.stopPropagation(); closeNoticeCard(); });
    img.addEventListener('load', () => { applyPos(); updateRoleHitMask(); });
    if (window.__hajimi_keydown__) window.removeEventListener('keydown', window.__hajimi_keydown__);
    window.__hajimi_keydown__ = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'h' || e.key === 'H')) {
        if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
        e.preventDefault();
        state.hidden = !state.hidden;
        menuEl.classList.remove('open');
        burgerBtn.setAttribute('aria-expanded', 'false');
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
          closeBubbleVisual();
        }
      }
    };
    document.addEventListener('pointerdown', window.__hajimi_doc_pointerdown__);
    window.__hajimi_resize__ = () => applyPos();
    window.addEventListener('resize', window.__hajimi_resize__);
    try {
      const wco = navigator.windowControlsOverlay;
      if (wco && typeof wco.addEventListener === 'function') {
        window.__hajimi_geometry__ = () => applyPos();
        wco.addEventListener('geometrychange', window.__hajimi_geometry__);
      }
    } catch {}

    refreshRoleSelect();
    applyPos();
    applyFrame(state.bubbleFrameId);

    function handleHostPayload(payload) {
      if (!payload || typeof payload !== 'object') return;
      if (payload.quota) {
        currentHostQuota = payload.quota;
        window.__hajimi_quota__ = payload.quota;
      }
      if (typeof payload.activeSessionId === 'string') activeSessionId = payload.activeSessionId;
      if (payload.store) applyStoreBundle(payload.store);
      if (Array.isArray(payload.todos) && !outbox.some((op) => op && op.type === 'todos.save')) {
        const curJson = readLocal(TODO_KEY) || '[]';
        const nextJson = JSON.stringify(payload.todos.slice(0, 30));
        if (curJson !== nextJson) {
          saveTodos(payload.todos, false);
        }
      }
      if (payload.diag && typeof payload.diag === 'object') hostDiag = Object.assign({}, payload.diag);
      if (Array.isArray(payload.waits)) hostDiag.waits = payload.waits;
      if (payload.events && typeof payload.events === 'object') {
        const started = Array.isArray(payload.events.started) ? payload.events.started : [];
        for (const ev of started) startTurnEvent(ev, currentHostQuota);
        if (payload.events.done) handleTurnDone(payload.events.done, currentHostQuota);
      }
      if (Array.isArray(payload.waits)) handleWaits(payload.waits);
      preloadSelectedAssets();
      readTelemetry();
      if (diagnosticsLiveRefresh) diagnosticsLiveRefresh();
    }
    const updateWidget = (hostPayload) => {
      window.__hajimi_last_signal_error__ = null;
      try {
        handleHostPayload(hostPayload);
      } catch (error) {
        window.__hajimi_last_signal_error__ = String(error?.message || error);
      }
      const ops = outbox.map((op) => {
        op._sent = true;
        return cloneJson(op);
      });
      return { ok: true, ops };
    };
    function receiveHostReply(reply) {
      if (!reply || typeof reply !== 'object') return false;
      try {
        const results = Array.isArray(reply.results) ? reply.results : [];
        const acked = new Set();
        for (const result of results) {
          if (!result || !result.id) continue;
          acked.add(result.id);
          if (!result.ok) lastHostError = String(result.error || 'operation failed');
        }
        for (let i = outbox.length - 1; i >= 0; i--) {
          if (acked.has(outbox[i].id)) outbox.splice(i, 1);
        }
        if (reply.store) applyStoreBundle(reply.store);
        if (reply.assets || reply.missingAssets) applyAssets(reply.assets, reply.missingAssets);
        const refreshResult = quotaRefreshOpId ? results.find((r) => r && r.id === quotaRefreshOpId) : null;
        if (reply.quota) {
          currentHostQuota = reply.quota;
          window.__hajimi_quota__ = reply.quota;
          if (quotaRefreshOpId) finishQuotaRefresh(true);
        } else if (refreshResult && quotaRefreshOpId) {
          finishQuotaRefresh(false);
        }
        if (reply.archive && ledgerArchiveListener) ledgerArchiveListener(reply.archive);
        if (reply.ledgerSummary && ledgerSummaryListener) ledgerSummaryListener(reply.ledgerSummary);
        if (reply.archiveExport && archiveExportListener) archiveExportListener(reply.archiveExport);
        if (diagnosticsLiveRefresh) diagnosticsLiveRefresh();
        return true;
      } catch (error) {
        lastHostError = String(error?.message || error);
        return false;
      }
    }
    window.__hajimiWidgetBridge__ = {
      onHostTick: updateWidget,
      onHostReply: receiveHostReply
    };
    window.__hajimi_widget_update__ = updateWidget;
    window.__hajimi_widget_snapshot__ = () => getDebugSnapshot();
    const teardown = () => {
      if (window.__hajimiWidgetBridge__ && window.__hajimiWidgetBridge__.onHostTick === updateWidget) delete window.__hajimiWidgetBridge__;
      if (window.__hajimi_widget_update__ === updateWidget) delete window.__hajimi_widget_update__;
      if (window.__hajimi_teardown__ === teardown) delete window.__hajimi_teardown__;
      try { delete window.__hajimi_widget_protocol__; } catch {}
      delete window.__hajimi_widget_snapshot__;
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
      try {
        const wco = navigator.windowControlsOverlay;
        if (window.__hajimi_geometry__ && wco && typeof wco.removeEventListener === 'function') wco.removeEventListener('geometrychange', window.__hajimi_geometry__);
        try { delete window.__hajimi_geometry__; } catch {}
      } catch {}
      clearTimeout(autoHideTimer);
      if (noticeTimer) { clearTimeout(noticeTimer); noticeTimer = null; }
    };
    window.__hajimi_teardown__ = teardown;
    preloadSelectedAssets();

    return 'INJECTED_OK';
  })();`;
}
