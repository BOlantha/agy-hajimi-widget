export const DEFAULT_QUOTES = [
  '200万上下文装得下宇宙，装不下你没注释的祖传代码 🐾',
  '正在深度思考中…别催，再催就要一本正经胡说八道了 ✨',
  '双子座的浪漫：一边写 Bug，一边秒修 Bug',
  '反重力启动！今天的代码绝不坠机（大概）🚀',
  '多模态看图专家哈基米上线，快把报错截图交出来！',
  '今天也在反重力宇宙里优雅地 Vibe Coding ✨',
  '5h 额度会满血复活的，但你的发际线不会哦～',
  '省着点用周额度，别拿顶配模型问 1+1=2 啦！',
  '你只管提需求，掉头发的事交给 Gemini（和你的 5h 额度）',
  '别怕报错，反正咱俩总有一个能把锅甩给缓存',
  '叮～本次思考消耗了 0.01% 额度和 100% 脑细胞',
  '哈基米曼波～今天的上下文还撑得住吗？',
  '哈基米正在盯着你的额度，敢乱烧就对你哈气！😾',
  '摸摸哈基米，Bug 自动撤退！再摸要收小鱼干了 🐟',
  '检测到人类正在摸鱼…算了，哈基米也陪你摸一会儿 🐾',
  '我反思，我道歉，我下次还敢在你的代码里写 Bug 🐾',
  '这代码能跑就行，你敢动它我就当场表演一个 HTTP 503',
  '正在动用千亿参数帮你想中午吃什么…建议喝西北风',
  '完了，我的 200 万上下文里全是你的“再改最后一版”',
  '好消息：Bug 修好了；坏消息：修出了三个更有创意的',
  '别问这行代码为什么能跑，问就是机房里住了只赛博哈基米',
  '你以为我在深度思考，其实我在算你还有几秒骂我猪头肉',
  '检测到额度告急，哈基米即将退化为人工智障 🤖',
  '曼波！曼波！欧嘛吉利曼波！所有报错给我退散！✨',
  '警告：再让我重构一次，我就要把你变量全改成 a1 a2 a3',
  '别看我只是一只哈基米，我一口能炫你 100 万个 Token 😼',
];

export const RGB_SCHEMES = [
  'indigo', 'macaron', 'candy', 'rouge', 'bamboo', 'aurora',
  'deepsea', 'sunset', 'forest', 'champagne', 'lavender', 'mint',
  'lava', 'galaxy',
];
export const BUBBLE_MODULE_TYPES = [
  'text', 'randomQuote', 'randomText', 'quota', 'fivehour', 'today',
  'session', 'tokens', 'image', 'randomImage', 'link',
];
export const DEFAULT_BUBBLE_SEQUENCE = [
  { id: 'seq_quota', type: 'quota' },
  {
    id: 'seq_quotes',
    type: 'card',
    name: '随机语录',
    rows: [
      {
        items: [
          {
            id: 'm_quote',
            type: 'randomQuote',
            text: '', template: '', size: 16, bold: true, italic: false,
            underline: false, color: '#536ba9', rgb: '', bg: '', bgRgb: '',
            randomText: [], randomImage: [], imageId: '',
          },
        ],
      },
    ],
  },
];

export const BUBBLE_FRAME_TYPES = ['classic', 'roundrect', 'zigzag', 'custom'];
export const DEFAULT_BUBBLE_FRAMES = [
  { id: 'frame_classic', name: '经典', type: 'classic', fill: '#FFFFFF', stroke: '#203170', lineW: 18 },
  { id: 'frame_roundrect', name: '圆角', type: 'roundrect', fill: '#FFFFFF', stroke: '#203170', lineW: 18 },
  { id: 'frame_zigzag', name: '锯齿', type: 'zigzag', fill: '#FFFFFF', stroke: '#203170', lineW: 18 },
];

export const DEFAULT_SETTINGS = {
  right: 14,
  bottom: 0,
  width: 196,
  idleOpacity: 100,
  moodAutoSwitch: true,
  dndMode: false,
  shareCardTheme: 'starry',
  uiLang: 'auto',
  volume: 75,
  doneVolume: 75,
  doneVolumeFollow: true,
  pressPack: 'duck',
  doneSoundKey: 'exp',
  duckSound: true,
  doneSound: true,
  turnBubbleOn: true,
  turnAutoCloseSec: 4.5,
  bubbleOn: true,
  quotes: DEFAULT_QUOTES,
  avoidScrollbar: false,
  scrollbarWidth: 17,
  snapOn: true,
  flipOn: true,
  snapLeft: 36,
  snapRight: 36,
  snapBottom: 160,
  snapTop: 0,
  hideBurger: false,
  hidden: false,
  activeRoleId: 'default',
  pinnedRoleIds: [],
  roleOrder: [],
  alertWeeklyLow: 20,
  alertTodayHigh: 30,
  alertOn: true,
  sessionScope: 'current',
  sessionNameKeep: 12,
  quotaAccount: 'auto',
  quotaModel: 'auto',
  waitSound: false,
  waitBubbleOn: true,
  waitSoundKey: 'a',
  waitVolume: 75,
  waitVolumeFollow: true,
  approvalSound: false,
  approvalSoundKey: 'a',
  approvalVolume: 75,
  approvalVolumeFollow: true,
  waitCharClose: false,
  subagentNotify: false,
  snapMode: 'px',
  snapLeftRatio: 0.12,
  snapRightRatio: 0.12,
  snapBottomRatio: 0.18,
  snapTopRatio: 0,
  customSoundGroups: [],
  bubbleSequence: DEFAULT_BUBBLE_SEQUENCE,
  bubbleFrames: DEFAULT_BUBBLE_FRAMES,
  bubbleFrameId: 'frame_classic',
  costEstimateOn: false,
  priceInput: 0,
  priceCache: 0,
  priceOutput: 0,
  priceCurrency: 'CNY',
  usdRate: 7.2,
  modelPrices: {},
  bubbleTitle: 'Gemini 周额度',
  turnSpentTitle: '本次 5h 额度花费',
  turnUnknownTitle: '本轮已完成 · 5h 剩余',
  turnResetTitle: '5h 已重置 · 当前剩余',
  quotaSubTemplate: '今日已用 {today}',
  turnSubTemplate: '周剩余 {weekly}',
  alertWeeklyText: '⚠️ 周额度预警：当前仅剩 {weekly}',
  alertTodayText: '💸 今日预算提醒：今日已用 {today}',
  alertAutoCloseSec: 6,
  waitAutoCloseSec: 0,
  moduleLibrary: [],
  reminderCards: { turn: null, alert: null, wait: null },
};

export const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS);

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function cleanString(value, max, fallback) {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, max)
    : fallback;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function cleanId(value, fallback) {
  const s = cleanString(value, 80, fallback || '');
  return /^[a-zA-Z0-9_-]+$/.test(s) ? s : (fallback || '');
}

function weightedList(raw, key) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const value = typeof item[key] === 'string' ? item[key].trim().slice(0, 240) : '';
    if (value) out.push({ [key]: value, weight: clampNumber(item.weight, 1, 100, 1) });
  }
  return out;
}

function sanitizeBubbleModule(item, fallbackId) {
  if (!item || typeof item !== 'object' || !BUBBLE_MODULE_TYPES.includes(item.type)) return null;
  const rawHref = typeof item.href === 'string' ? item.href.trim().slice(0, 500) : '';
  const href = /^https?:\/\//i.test(rawHref) ? rawHref : '';
  const font = cleanString(item.font, 80, '').replace(/[;{}<>:]/g, '');
  return {
    id: cleanId(item.id, fallbackId || 'm_item') || (fallbackId || 'm_item'),
    type: item.type,
    text: typeof item.text === 'string' ? item.text.slice(0, 240) : '',
    template: typeof item.template === 'string' ? item.template.slice(0, 240) : '',
    href,
    font,
    size: clampNumber(item.size, 8, 40, 14),
    bold: Boolean(item.bold),
    italic: Boolean(item.italic),
    underline: Boolean(item.underline),
    color: cleanString(item.color, 32, '#536ba9'),
    rgb: RGB_SCHEMES.includes(item.rgb) ? item.rgb : '',
    bg: cleanString(item.bg, 40, ''),
    bgRgb: RGB_SCHEMES.includes(item.bgRgb) ? item.bgRgb : '',
    randomText: weightedList(item.randomText, 'text'),
    randomImage: weightedList(item.randomImage, 'imageId'),
    imageId: cleanId(item.imageId, ''),
  };
}

function sanitizeBubbleCard(raw, fallbackId, nameFallback = '自定义卡片') {
  if (!raw || typeof raw !== 'object') return null;
  const cardId = cleanId(raw.id, fallbackId) || fallbackId;
  const rows = [];
  let imageSeen = false;
  const pushRow = (items) => {
    if (!items.length || rows.length >= 6) return;
    rows.push({ items });
  };
  for (const row of (Array.isArray(raw.rows) ? raw.rows : []).slice(0, 12)) {
    const plain = [];
    for (const item of (Array.isArray(row?.items) ? row.items : []).slice(0, 6)) {
      const clean = sanitizeBubbleModule(item, 'm_' + rows.length + '_' + plain.length);
      if (!clean) continue;
      const isImage = clean.type === 'image' || clean.type === 'randomImage';
      if (isImage) {
        if (imageSeen) continue;
        imageSeen = true;
        if (plain.length) {
          pushRow(plain.splice(0));
        }
        pushRow([clean]);
      } else {
        plain.push(clean);
      }
    }
    if (plain.length) pushRow(plain);
  }
  if (!rows.length) {
    rows.push({ items: [sanitizeBubbleModule({ type: 'text', text: '新模块' }, 'm_text')] });
  }
  return {
    id: cardId,
    type: 'card',
    name: cleanString(raw.name, 40, nameFallback),
    frameId: cleanId(raw.frameId, '') || '',
    ...(sanitizeFrameOverride(raw.frameOverride) ? { frameOverride: sanitizeFrameOverride(raw.frameOverride) } : {}),
    rows,
  };
}

export function sanitizeBubbleSequence(raw) {
  if (!Array.isArray(raw) || !raw.length) return cloneJson(DEFAULT_BUBBLE_SEQUENCE);
  const out = [];
  for (const seq of raw.slice(0, 12)) {
    if (!seq || typeof seq !== 'object') continue;
    if (seq.type === 'quota') {
      const ov = sanitizeFrameOverride(seq.frameOverride);
      out.push({
        id: cleanId(seq.id, 'seq_' + out.length) || ('seq_' + out.length),
        type: 'quota',
        frameId: cleanId(seq.frameId, '') || '',
        ...(ov ? { frameOverride: ov } : {}),
      });
      continue;
    }
    if (seq.type === 'choice') {
      const options = [];
      for (const opt of (Array.isArray(seq.options) ? seq.options : []).slice(0, 4)) {
        if (!opt || typeof opt !== 'object') continue;
        const weight = clampNumber(opt.weight, 1, 100, 1);
        if (opt.type === 'quota') {
          const ov = sanitizeFrameOverride(opt.frameOverride);
          options.push({
            id: cleanId(opt.id, 'opt_' + options.length) || ('opt_' + options.length),
            type: 'quota',
            weight,
            frameId: cleanId(opt.frameId, '') || '',
            ...(ov ? { frameOverride: ov } : {}),
          });
        } else if (opt.type === 'card') {
          const card = sanitizeBubbleCard(opt, 'card_' + options.length, '选项卡');
          if (card) options.push({ ...card, weight });
        }
      }
      if (options.length >= 2) {
        const ov = sanitizeFrameOverride(seq.frameOverride);
        out.push({
          id: cleanId(seq.id, 'choice_' + out.length) || ('choice_' + out.length),
          type: 'choice',
          name: cleanString(seq.name, 40, 'A/B 加权选择'),
          frameId: cleanId(seq.frameId, '') || '',
          ...(ov ? { frameOverride: ov } : {}),
          options,
        });
      }
      continue;
    }
    if (seq.type === 'card') {
      const card = sanitizeBubbleCard(seq, 'card_' + out.length);
      if (card) out.push(card);
    }
  }
  return out.length ? out : cloneJson(DEFAULT_BUBBLE_SEQUENCE);
}

function cleanFrameColor(value, fallback) {
  const s = cleanString(value, 24, '');
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s) ? s : fallback;
}

export const SLOT_SVG_PRESETS = Object.freeze(['', 'classic', 'roundrect', 'zigzag', 'star', 'heart', 'diamond']);

// Self-contained on purpose: renderer.mjs embeds this function source into the
// page script via toString(), so it must not reference module-scope bindings.
export function sanitizeSvgCode(raw) {
  const SAFE_SVG_TAGS = new Set(['path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line', 'g']);
  const SAFE_SVG_ATTRS = new Set([
    'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height',
    'points', 'x1', 'y1', 'x2', 'y2',
    'fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity',
    'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'transform',
  ]);
  if (typeof raw !== 'string') return '';
  let src = raw.trim().slice(0, 4000);
  if (!src) return '';
  // Reject dangerous protocols / external refs / scripts outright
  if (/(?:javascript|vbscript|data)\s*:|https?:\/\/|url\s*\(/i.test(src)) return '';
  src = src.replace(/<!--[\s\S]*?-->/g, '');
  // Strip any disallowed tags and their contents for script/style/foreignObject
  src = src.replace(/<\s*(script|style|foreignObject|iframe|object|embed)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  const parts = [];
  const tagRe = /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:-]*)\b([^>]*?)(\/?)\s*>/g;
  let m;
  while ((m = tagRe.exec(src)) !== null) {
    const closing = Boolean(m[1]);
    const tag = m[2].toLowerCase();
    const rawAttrs = m[3] || '';
    const selfClose = Boolean(m[4]);
    if (!SAFE_SVG_TAGS.has(tag)) continue;
    if (closing) {
      parts.push(`</${tag}>`);
      continue;
    }
    const cleanAttrs = [];
    const attrRe = /([a-zA-Z][a-zA-Z0-9:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let am;
    while ((am = attrRe.exec(rawAttrs)) !== null) {
      const k = am[1].toLowerCase();
      const v = (am[2] != null ? am[2] : am[3] || '').trim();
      if (!SAFE_SVG_ATTRS.has(k) || k.startsWith('on')) continue;
      if (/(?:javascript|vbscript|data)\s*:|https?:\/\/|url\s*\(/i.test(v)) continue;
      if (k === 'd' && !/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(v)) continue;
      if (k === 'transform' && !/^(?:\s*(?:translate|scale|rotate|skewX|skewY|matrix)\s*\([0-9eE.,\s+-]+\))+$/i.test(v)) continue;
      if ((k === 'fill' || k === 'stroke') && !/^(none|currentColor|#([0-9a-f]{3}|[0-9a-f]{6}))$/i.test(v)) continue;
      cleanAttrs.push(`${k}="${v.replace(/"/g, '')}"`);
    }
    parts.push(`<${tag}${cleanAttrs.length ? ' ' + cleanAttrs.join(' ') : ''}${selfClose ? '/>' : '>'}`);
  }
  return parts.join('');
}

function sanitizePaintPatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  if (typeof raw.fill === 'string') {
    const c = cleanFrameColor(raw.fill, '');
    if (c) out.fill = c;
  }
  if (typeof raw.stroke === 'string') {
    const c = cleanFrameColor(raw.stroke, '');
    if (c) out.stroke = c;
  }
  if (raw.lineW !== undefined && raw.lineW !== null && raw.lineW !== '') {
    out.lineW = clampNumber(raw.lineW, 0, 60, 18);
  }
  if (raw.fillAlpha !== undefined && raw.fillAlpha !== null && raw.fillAlpha !== '') {
    out.fillAlpha = clampNumber(raw.fillAlpha, 0, 1, 1);
  }
  if (raw.lineAlpha !== undefined && raw.lineAlpha !== null && raw.lineAlpha !== '') {
    out.lineAlpha = clampNumber(raw.lineAlpha, 0, 1, 1);
  }
  if (typeof raw.dash === 'string') {
    const d = raw.dash.trim().slice(0, 40);
    if (d === '' || /^[0-9][0-9.,\s]*$/.test(d)) out.dash = d;
  }
  if (typeof raw.bgOn === 'boolean') out.bgOn = raw.bgOn;
  if (typeof raw.lineOn === 'boolean') out.lineOn = raw.lineOn;
  if (typeof raw.dashOn === 'boolean') out.dashOn = raw.dashOn;
  if (['butt', 'square', 'round'].includes(raw.cap)) out.cap = raw.cap;
  if (['miter', 'bevel', 'round'].includes(raw.join)) out.join = raw.join;
  return Object.keys(out).length ? out : null;
}

export function sanitizeFrameOverride(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const base = sanitizePaintPatch(raw) || {};
  const slots = {};
  if (raw.slots && typeof raw.slots === 'object' && !Array.isArray(raw.slots)) {
    for (const k of ['big', 'small1', 'small2']) {
      const sp = sanitizePaintPatch(raw.slots[k]);
      if (sp) slots[k] = sp;
    }
  }
  if (Object.keys(slots).length) base.slots = slots;
  return Object.keys(base).length ? base : null;
}

// 内置经典框（只读）：归一化时强制还原为这里的定义，任何篡改都无效（对齐原版 frameBuiltin）。
function classicBubbleFrame() {
  const mk = () => ({ dx: 0, dy: 0, scale: 1, on: true, kind: 'svg', imgId: '', imgScale: 1, imgOpacity: 1 });
  return {
    id: 'frame_classic',
    name: '经典',
    type: 'classic',
    fill: '#FFFFFF',
    stroke: '#203170',
    lineW: 18,
    fillAlpha: 1,
    lineAlpha: 1,
    textColor: '',
    dash: '',
    cap: 'round',
    join: 'round',
    path: '',
    safe: { x: 115.5, y: 28, w: 677, h: 448 },
    slots: { big: mk(), small1: mk(), small2: mk() },
  };
}

export function sanitizeBubbleFrames(raw) {
  const list = Array.isArray(raw) ? raw.slice(0, 60) : [];
  if (!list.length) return cloneJson(DEFAULT_BUBBLE_FRAMES);
  const customs = [];
  let classic = null;
  const used = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rawId = cleanId(item.id, 'frame_' + customs.length) || ('frame_' + customs.length);
    if (rawId === 'frame_classic') {
      if (!classic) classic = classicBubbleFrame();
      continue;
    }
    if (customs.length >= 50) continue;
    const type = BUBBLE_FRAME_TYPES.includes(item.type) ? item.type : 'classic';
    let id = rawId;
    while (used.has(id)) id = 'frame_' + customs.length + '_' + (used.size + 1);
    used.add(id);
    const fallbackName = (DEFAULT_BUBBLE_FRAMES.find((f) => f.type === type) || DEFAULT_BUBBLE_FRAMES[0]).name;
    const rawPath = typeof item.path === 'string' ? item.path.trim().slice(0, 4000) : '';
    const path = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/.test(rawPath) ? rawPath : '';
    const rawDash = typeof item.dash === 'string' ? item.dash.trim().slice(0, 40) : '';
    const dash = /^[0-9][0-9.,\s]*$/.test(rawDash) ? rawDash : '';
    const rawSafe = item.safe && typeof item.safe === 'object' ? item.safe : {};
    const safeW = clampNumber(rawSafe.w, 40, 1026, 677);
    const safeH = clampNumber(rawSafe.h, 40, 700, 448);
    const rawSlots = item.slots && typeof item.slots === 'object' ? item.slots : {};
    const cleanSlot = (value, kind) => {
      const sl = value && typeof value === 'object' ? value : {};
      const rawImgId = typeof sl.imgId === 'string' ? sl.imgId.trim().slice(0, 64) : '';
      const imgId = /^[a-zA-Z0-9_-]+$/.test(rawImgId) ? rawImgId : '';
      const svgPreset = SLOT_SVG_PRESETS.includes(sl.svgPreset) ? sl.svgPreset : '';
      const svgCode = sanitizeSvgCode(sl.svgCode);
      const paint = sanitizePaintPatch(sl.paint);
      return {
        dx: clampNumber(sl.dx, -1026, 1026, 0),
        dy: clampNumber(sl.dy, -700, 700, 0),
        scale: clampNumber(sl.scale, 0.2, 4, 1),
        on: kind === 'big' ? true : (sl.on === undefined ? true : sl.on !== false),
        kind: sl.kind === 'image' && imgId ? 'image' : 'svg',
        imgId,
        imgScale: clampNumber(sl.imgScale, 0.1, 6, 1),
        imgOpacity: clampNumber(sl.imgOpacity, 0, 1, 1),
        ...(svgPreset ? { svgPreset } : {}),
        ...(svgCode ? { svgCode } : {}),
        ...(paint ? { paint } : {}),
      };
    };
    customs.push({
      id,
      name: cleanString(item.name, 24, fallbackName),
      type,
      pinned: Math.round(clampNumber(item.pinned, 0, 9999, 0)),
      createdAt: Math.round(clampNumber(item.createdAt, 0, 1e15, 0)),
      fill: cleanFrameColor(item.fill, '#FFFFFF'),
      stroke: cleanFrameColor(item.stroke, '#203170'),
      lineW: clampNumber(item.lineW, 0, 60, 18),
      fillAlpha: clampNumber(item.fillAlpha, 0, 1, 1),
      lineAlpha: clampNumber(item.lineAlpha, 0, 1, 1),
      textColor: cleanFrameColor(item.textColor, ''),
      dash,
      cap: ['butt', 'square', 'round'].includes(item.cap) ? item.cap : 'round',
      join: ['miter', 'bevel', 'round'].includes(item.join) ? item.join : 'round',
      path,
      safe: {
        x: clampNumber(rawSafe.x, 0, 1026 - safeW, 115.5),
        y: clampNumber(rawSafe.y, 0, 700 - safeH, 28),
        w: safeW,
        h: safeH,
      },
      slots: {
        big: cleanSlot(rawSlots.big, 'big'),
        small1: cleanSlot(rawSlots.small1, 'small1'),
        small2: cleanSlot(rawSlots.small2, 'small2'),
      },
    });
  }
  // 对齐原版 framesNorm：置顶优先(pinned 降序)，其次新建时间倒序；内置经典框固定排最后只读。
  customs.sort((a, b) => (b.pinned - a.pinned) || (b.createdAt - a.createdAt));
  return customs.concat([classic || classicBubbleFrame()]);
}

export function sanitizeModuleLibrary(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw.slice(0, 40)) {
    const clean = sanitizeBubbleModule(item, 'lib_' + out.length);
    if (clean) out.push({ ...clean, moduleName: cleanString(item?.moduleName, 60, '常用模块') });
  }
  return out;
}

export function sanitizeReminderCards(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = { turn: null, alert: null, wait: null };
  for (const [key, label] of [['turn', '本轮消耗提示'], ['alert', '额度预警'], ['wait', '等待提示']]) {
    if (!src[key] || typeof src[key] !== 'object') continue;
    const card = sanitizeBubbleCard({ ...src[key], id: src[key].id || 'rem_' + key, name: src[key].name || label }, 'rem_' + key, label);
    if (card) out[key] = card;
  }
  return out;
}

function sanitizeSoundGroups(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const g of raw.slice(0, 24)) {
    if (!g || typeof g !== 'object') continue;
    const id = cleanId(g.id, '');
    if (!id) continue;
    out.push({
      id,
      name: cleanString(g.name, 40, '自定义音效组'),
      press: cleanId(g.press, ''),
      release: cleanId(g.release, ''),
    });
  }
  return out;
}

export function sanitizeSettings(raw, fallback = DEFAULT_SETTINGS) {
  const base = fallback && typeof fallback === 'object' ? fallback : DEFAULT_SETTINGS;
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const merged = Object.assign({}, DEFAULT_SETTINGS, base, src);

  merged.right = clampNumber(merged.right, 0, 20000, 14);
  merged.bottom = clampNumber(merged.bottom, 0, 20000, 0);
  merged.width = clampNumber(merged.width, 120, 260, 196);
  merged.idleOpacity = Math.round(clampNumber(merged.idleOpacity, 20, 100, 100));
  merged.moodAutoSwitch = merged.moodAutoSwitch !== false;
  merged.dndMode = Boolean(merged.dndMode);
  merged.shareCardTheme = ['starry', 'sky', 'sakura'].includes(merged.shareCardTheme) ? merged.shareCardTheme : 'starry';
  merged.uiLang = ['auto', 'zh', 'en'].includes(merged.uiLang) ? merged.uiLang : 'auto';
  merged.volume = clampNumber(merged.volume, 0, 100, 75);
  merged.doneVolume = clampNumber(merged.doneVolume, 0, 100, merged.volume);
  merged.waitVolume = clampNumber(merged.waitVolume, 0, 100, merged.doneVolume);
  merged.approvalVolume = clampNumber(merged.approvalVolume, 0, 100, merged.doneVolume);
  merged.turnAutoCloseSec = clampNumber(merged.turnAutoCloseSec, 0, 3600, 4.5);
  merged.scrollbarWidth = clampNumber(merged.scrollbarWidth, 0, 60, 17);
  merged.snapLeft = clampNumber(merged.snapLeft, 0, 300, 36);
  merged.snapRight = clampNumber(merged.snapRight, 0, 300, 36);
  merged.snapBottom = clampNumber(merged.snapBottom, 0, 300, 160);
  merged.snapTop = clampNumber(merged.snapTop, 0, 300, 0);
  merged.alertWeeklyLow = clampNumber(merged.alertWeeklyLow, 0, 100, 20);
  merged.alertTodayHigh = clampNumber(merged.alertTodayHigh, 0, 100, 30);
  merged.snapLeftRatio = clampNumber(merged.snapLeftRatio, 0, 0.5, 0.12);
  merged.snapRightRatio = clampNumber(merged.snapRightRatio, 0, 0.5, 0.12);
  merged.snapBottomRatio = clampNumber(merged.snapBottomRatio, 0, 0.5, 0.18);
  merged.snapTopRatio = clampNumber(merged.snapTopRatio, 0, 0.5, 0);
  merged.priceInput = clampNumber(merged.priceInput, 0, 1e9, 0);
  merged.priceCache = clampNumber(merged.priceCache, 0, 1e9, 0);
  merged.priceOutput = clampNumber(merged.priceOutput, 0, 1e9, 0);
  merged.priceCurrency = String(merged.priceCurrency || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CNY';
  merged.usdRate = clampNumber(merged.usdRate, 0.01, 1000, 7.2);
  const rawModelPrices = merged.modelPrices && typeof merged.modelPrices === 'object' && !Array.isArray(merged.modelPrices) ? merged.modelPrices : {};
  const cleanModelPrices = {};
  for (const [model, val] of Object.entries(rawModelPrices).slice(0, 60)) {
    const key = cleanString(model, 120, '');
    if (!key || !val || typeof val !== 'object') continue;
    cleanModelPrices[key] = {
      input: clampNumber(val.input, 0, 1e9, 0),
      cache: clampNumber(val.cache, 0, 1e9, 0),
      output: clampNumber(val.output, 0, 1e9, 0),
      currency: String(val.currency || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CNY',
    };
  }
  merged.modelPrices = cleanModelPrices;
  merged.alertAutoCloseSec = clampNumber(merged.alertAutoCloseSec, 0, 3600, 6);
  merged.waitAutoCloseSec = clampNumber(merged.waitAutoCloseSec, 0, 3600, 0);
  merged.moduleLibrary = sanitizeModuleLibrary(merged.moduleLibrary);
  merged.reminderCards = sanitizeReminderCards(merged.reminderCards);
  merged.bubbleFrames = sanitizeBubbleFrames(merged.bubbleFrames);
  if (!merged.bubbleFrames.some((f) => f.id === merged.bubbleFrameId)) {
    merged.bubbleFrameId = merged.bubbleFrames.some((f) => f.id === 'frame_classic')
      ? 'frame_classic'
      : merged.bubbleFrames[0].id;
  }
  merged.bubbleTitle = cleanString(merged.bubbleTitle, 80, 'Gemini 周额度');
  merged.turnSpentTitle = cleanString(merged.turnSpentTitle, 80, '本次 5h 额度花费');
  merged.turnUnknownTitle = cleanString(merged.turnUnknownTitle, 80, '本轮已完成 · 5h 剩余');
  merged.turnResetTitle = cleanString(merged.turnResetTitle, 80, '5h 已重置 · 当前剩余');
  merged.quotaSubTemplate = cleanString(merged.quotaSubTemplate, 120, '今日已用 {today}');
  merged.turnSubTemplate = cleanString(merged.turnSubTemplate, 120, '周剩余 {weekly}');
  merged.alertWeeklyText = cleanString(merged.alertWeeklyText, 180, '⚠️ 周额度预警：当前仅剩 {weekly}');
  merged.alertTodayText = cleanString(merged.alertTodayText, 180, '💸 今日预算提醒：今日已用 {today}');
  merged.customSoundGroups = sanitizeSoundGroups(merged.customSoundGroups);
  merged.snapMode = merged.snapMode === 'ratio' ? 'ratio' : 'px';

  merged.pressPack = merged.pressPack === 'd1' || merged.pressPack === 'duck' ||
    merged.customSoundGroups.some((g) => g.id === merged.pressPack)
    ? merged.pressPack
    : 'duck';
  const validSoundKey = (value, fallback) => {
    if (['cost', 'exp', 'a', 'meow'].includes(value)) return value;
    if (typeof value === 'string' && value.startsWith('clip:') && /^clip:[a-zA-Z0-9_-]{1,80}$/.test(value)) {
      return value;
    }
    return fallback;
  };
  merged.doneSoundKey = validSoundKey(merged.doneSoundKey, 'exp');
  merged.waitSoundKey = validSoundKey(merged.waitSoundKey, 'a');
  merged.approvalSoundKey = validSoundKey(merged.approvalSoundKey, 'a');
  merged.sessionScope = merged.sessionScope === 'all' ? 'all' : 'current';
  merged.sessionNameKeep = Math.round(clampNumber(merged.sessionNameKeep, 0, 120, 12));
  merged.quotaAccount = cleanString(merged.quotaAccount, 160, 'auto');
  merged.quotaModel = cleanString(merged.quotaModel, 120, 'auto');

  for (const key of [
    'duckSound',
    'doneSound',
    'turnBubbleOn',
    'bubbleOn',
    'avoidScrollbar',
    'snapOn',
    'flipOn',
    'hideBurger',
    'hidden',
    'alertOn',
    'waitSound',
    'waitBubbleOn',
    'approvalSound',
    'waitCharClose',
    'subagentNotify',
    'costEstimateOn',
    'doneVolumeFollow',
    'waitVolumeFollow',
    'approvalVolumeFollow',
  ]) {
    merged[key] = Boolean(merged[key]);
  }

  merged.activeRoleId = cleanString(merged.activeRoleId, 100, 'default');
  merged.pinnedRoleIds = Array.isArray(merged.pinnedRoleIds)
    ? Array.from(new Set(merged.pinnedRoleIds.map((id) => cleanString(id, 100, '')).filter(Boolean))).slice(0, 28)
    : [];
  merged.roleOrder = Array.isArray(merged.roleOrder)
    ? Array.from(new Set(merged.roleOrder.map((id) => cleanString(id, 100, '')).filter(Boolean))).slice(0, 28)
    : [];
  // 历史遗留的 gif/quote 气泡开关、clickQueueOn 与 activeGifId 已无作用，清理掉旧字段。
  delete merged.gifBubbleOn;
  delete merged.quoteBubbleOn;
  delete merged.activeGifId;
  delete merged.clickQueueOn;
  merged.quotes = Array.isArray(merged.quotes)
    ? merged.quotes
        .filter((q) => typeof q === 'string' && q.trim())
        .map((q) => q.trim().slice(0, 500))
    : [];
  if (!merged.quotes.length) merged.quotes = DEFAULT_QUOTES.slice();
  merged.bubbleSequence = sanitizeBubbleSequence(merged.bubbleSequence);

  const out = {};
  for (const key of SETTINGS_KEYS) out[key] = merged[key];
  return out;
}

export function mergeSettings(current, changes) {
  const src =
    changes && typeof changes === 'object' && !Array.isArray(changes)
      ? changes
      : {};
  const picked = {};
  for (const key of SETTINGS_KEYS) {
    if (Object.prototype.hasOwnProperty.call(src, key)) picked[key] = src[key];
  }
  return sanitizeSettings(Object.assign({}, current, picked), current);
}
