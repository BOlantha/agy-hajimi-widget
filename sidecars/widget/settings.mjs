export const DEFAULT_QUOTES = [
  '哈基米正在认真盯着你的额度～',
  '再写一行代码就休息一下吧 ✨',
  '今天也要优雅地省着点用额度哦！',
  '摸摸头，Bug 退散！🐾',
  '5h 额度会回来的，别慌～',
  '哈基米记账本已就绪 📒',
];

export const DEFAULT_SETTINGS = {
  right: 14,
  bottom: 0,
  width: 196,
  volume: 75,
  doneVolume: 75,
  pressPack: 'duck',
  doneSoundKey: 'cost',
  duckSound: true,
  doneSound: true,
  turnBubbleOn: true,
  turnAutoCloseSec: 4.5,
  bubbleOn: true,
  clickQueueOn: true,
  gifBubbleOn: true,
  quoteBubbleOn: true,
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
  activeGifId: 'petpet',
  alertWeeklyLow: 20,
  alertTodayHigh: 30,
  alertOn: true,
  sessionScope: 'current',
  quotaAccount: 'auto',
  quotaModel: 'auto',
  waitSound: false,
  waitBubbleOn: true,
  waitSoundKey: 'a',
  waitVolume: 75,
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

export function sanitizeSettings(raw, fallback = DEFAULT_SETTINGS) {
  const base = fallback && typeof fallback === 'object' ? fallback : DEFAULT_SETTINGS;
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const merged = Object.assign({}, DEFAULT_SETTINGS, base, src);

  merged.right = clampNumber(merged.right, 0, 20000, 14);
  merged.bottom = clampNumber(merged.bottom, 0, 20000, 0);
  merged.width = clampNumber(merged.width, 120, 260, 196);
  merged.volume = clampNumber(merged.volume, 0, 100, 75);
  merged.doneVolume = clampNumber(merged.doneVolume, 0, 100, merged.volume);
  merged.waitVolume = clampNumber(merged.waitVolume, 0, 100, merged.doneVolume);
  merged.turnAutoCloseSec = clampNumber(merged.turnAutoCloseSec, 0, 3600, 4.5);
  merged.scrollbarWidth = clampNumber(merged.scrollbarWidth, 0, 60, 17);
  merged.snapLeft = clampNumber(merged.snapLeft, 0, 300, 36);
  merged.snapRight = clampNumber(merged.snapRight, 0, 300, 36);
  merged.snapBottom = clampNumber(merged.snapBottom, 0, 300, 160);
  merged.snapTop = clampNumber(merged.snapTop, 0, 300, 0);
  merged.alertWeeklyLow = clampNumber(merged.alertWeeklyLow, 0, 100, 20);
  merged.alertTodayHigh = clampNumber(merged.alertTodayHigh, 0, 100, 30);

  merged.pressPack = merged.pressPack === 'd1' ? 'd1' : 'duck';
  merged.doneSoundKey = ['cost', 'exp', 'a'].includes(merged.doneSoundKey)
    ? merged.doneSoundKey
    : 'cost';
  merged.waitSoundKey = ['cost', 'exp', 'a'].includes(merged.waitSoundKey)
    ? merged.waitSoundKey
    : 'a';
  merged.sessionScope = merged.sessionScope === 'all' ? 'all' : 'current';
  merged.quotaAccount = cleanString(merged.quotaAccount, 160, 'auto');
  merged.quotaModel = cleanString(merged.quotaModel, 120, 'auto');

  for (const key of [
    'duckSound',
    'doneSound',
    'turnBubbleOn',
    'bubbleOn',
    'clickQueueOn',
    'gifBubbleOn',
    'quoteBubbleOn',
    'avoidScrollbar',
    'snapOn',
    'flipOn',
    'hideBurger',
    'hidden',
    'alertOn',
    'waitSound',
    'waitBubbleOn',
  ]) {
    merged[key] = Boolean(merged[key]);
  }

  merged.activeRoleId = cleanString(merged.activeRoleId, 100, 'default');
  merged.activeGifId = cleanString(merged.activeGifId, 100, 'petpet');
  merged.quotes = Array.isArray(merged.quotes)
    ? merged.quotes
        .filter((q) => typeof q === 'string' && q.trim())
        .map((q) => q.trim().slice(0, 500))
    : [];
  if (!merged.quotes.length) merged.quotes = DEFAULT_QUOTES.slice();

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
