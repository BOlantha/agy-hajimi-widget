import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  RGB_SCHEMES,
  sanitizeBubbleSequence,
  sanitizeBubbleFrames,
  sanitizeSettings,
} from '../sidecars/widget/settings.mjs';

test('new settings default safely and bubble sequence resets to the two-card default', () => {
  const s = sanitizeSettings({});
  assert.equal(s.version, undefined);
  assert.equal(s.approvalSound, false);
  assert.equal(s.waitCharClose, false);
  assert.equal(s.subagentNotify, false);
  assert.equal(s.snapMode, 'px');
  assert.equal(s.costEstimateOn, false);
  assert.equal(s.priceCurrency, 'CNY');
  assert.equal(s.bubbleSequence.length, 2);
  assert.equal(s.bubbleSequence[0].type, 'quota');
  assert.equal(s.bubbleSequence[1].rows[0].items[0].type, 'randomQuote');
  assert.deepEqual(s.customSoundGroups, []);
  assert.equal(s.volume, DEFAULT_SETTINGS.volume);
  assert.equal(s.doneSoundKey, 'exp');
  assert.equal(s.doneVolumeFollow, true);
  assert.equal(s.waitVolumeFollow, true);
  assert.equal(s.approvalVolumeFollow, true);
  assert.equal(s.alertAutoCloseSec, 6);
  assert.equal(s.waitAutoCloseSec, 0);
  assert.deepEqual(s.moduleLibrary, []);
  assert.deepEqual(s.reminderCards, { turn: null, alert: null, wait: null });
  assert.equal(s.bubbleFrameId, 'frame_classic');
  assert.deepEqual(s.bubbleFrames.map((f) => f.type), ['roundrect', 'zigzag', 'classic']);
  assert.equal(s.sessionNameKeep, 12);
});

test('bubble frames sanitize colors, stroke width and per-step frame ids', () => {
  const rawFrames = [
    { id: 'frame_classic', name: '经典', type: 'classic', fill: '#fff', stroke: '#203170', lineW: 18 },
    { id: 'frame_bad', name: '恶意', type: 'evil', fill: 'url(x)', stroke: 'javascript:1', lineW: 999 },
    { id: 'frame_custom', name: '自定义圆角', type: 'roundrect', fill: '#eef2ff', stroke: '#4f6ef7', lineW: -3 },
    {
      id: 'frame_custom2', name: '自定义路径', type: 'custom', path: 'M 10 10 L 90 10 L 90 90 Z',
      fillAlpha: 2, lineAlpha: -1, dash: '18 10', cap: 'flat', join: 'miter',
      safe: { x: -5, y: 660, w: 2000, h: 10 },
      slots: {
        big: { dx: 9999, dy: 0, scale: 0, kind: 'image', imgId: 'petpet', imgScale: 9, imgOpacity: -1 },
        small1: { on: false, dx: 5, dy: 6, scale: 2, kind: 'image', imgId: '../bad' },
        small2: { on: true },
      },
    },
    { id: 'frame_badpath', type: 'custom', path: '<script>alert(1)</script>', dash: '18;url(x)' },
  ];
  const frames = sanitizeBubbleFrames(rawFrames);
  assert.equal(frames.length, 5);
  assert.deepEqual(frames.map((f) => f.id), ['frame_bad', 'frame_custom', 'frame_custom2', 'frame_badpath', 'frame_classic']);
  const bad = frames.find((f) => f.id === 'frame_bad');
  assert.equal(bad.type, 'classic');
  assert.equal(bad.fill, '#FFFFFF');
  assert.equal(bad.stroke, '#203170');
  assert.equal(bad.lineW, 60);
  const round = frames.find((f) => f.id === 'frame_custom');
  assert.equal(round.type, 'roundrect');
  assert.equal(round.lineW, 0);
  const custom2 = frames.find((f) => f.id === 'frame_custom2');
  assert.equal(custom2.type, 'custom');
  assert.equal(custom2.path, 'M 10 10 L 90 10 L 90 90 Z');
  assert.equal(custom2.fillAlpha, 1);
  assert.equal(custom2.lineAlpha, 0);
  assert.equal(custom2.dash, '18 10');
  assert.equal(custom2.cap, 'round');
  assert.equal(custom2.join, 'miter');
  assert.deepEqual(custom2.safe, { x: 0, y: 660, w: 1026, h: 40 });
  assert.equal(custom2.slots.big.dx, 1026);
  assert.equal(custom2.slots.big.scale, 0.2);
  assert.equal(custom2.slots.big.kind, 'image');
  assert.equal(custom2.slots.big.imgId, 'petpet');
  assert.equal(custom2.slots.big.imgScale, 6);
  assert.equal(custom2.slots.big.imgOpacity, 0);
  assert.deepEqual(custom2.slots.small1, { dx: 5, dy: 6, scale: 2, on: false, kind: 'svg', imgId: '', imgScale: 1, imgOpacity: 1 });
  assert.equal(custom2.slots.small2.kind, 'svg');
  const badpath = frames.find((f) => f.id === 'frame_badpath');
  assert.equal(badpath.path, '');
  assert.equal(badpath.dash, '');
  const classic = frames.find((f) => f.id === 'frame_classic');
  assert.equal(classic.type, 'classic');
  assert.equal(classic.lineW, 18);
  assert.deepEqual(sanitizeBubbleFrames([]).map((f) => f.id), ['frame_classic', 'frame_roundrect', 'frame_zigzag']);
  const seq = sanitizeBubbleSequence([
    { id: 's0', type: 'quota', frameId: 'frame_roundrect' },
    { id: 's1', type: 'card', frameId: 'frame_custom', name: 'c', rows: [] },
    { id: 's2', type: 'choice', frameId: 'frame_classic', options: [
      { id: 'o1', type: 'quota', weight: 1, frameId: 'frame_roundrect' },
      { id: 'o2', type: 'card', weight: 2, frameId: 'frame_custom', name: 'b', rows: [] },
    ] },
  ]);
  assert.equal(seq[0].frameId, 'frame_roundrect');
  assert.equal(seq[1].frameId, 'frame_custom');
  assert.equal(seq[2].frameId, 'frame_classic');
  assert.equal(seq[2].options[0].frameId, 'frame_roundrect');
  assert.equal(seq[2].options[1].frameId, 'frame_custom');
  const settings = sanitizeSettings({ bubbleFrames: rawFrames, bubbleFrameId: 'missing' });
  assert.equal(settings.bubbleFrameId, 'frame_classic');
});

test('settings sanitize custom sound groups, clip keys and numeric ranges', () => {
  const s = sanitizeSettings({
    customSoundGroups: [
      { id: 'group_1', name: '  Mine  ', press: 'clip_a', release: '' },
      { id: '../bad', name: 'bad', press: 'x', release: 'y' },
      { id: 'group_2', name: 'x'.repeat(100), press: 'bad key!', release: 'clip_b' },
    ],
    pressPack: 'group_1',
    doneSoundKey: 'clip:clip_a',
    waitSoundKey: 'not-valid',
    approvalSoundKey: 'clip:../bad',
    volume: 999,
    doneVolume: -2,
    snapMode: 'ratio',
    snapLeftRatio: 4,
    snapRightRatio: -1,
    priceInput: -5,
    priceOutput: 1e12,
    priceCurrency: 'usd',
    usdRate: 0,
    sessionNameKeep: 999,
    modelPrices: {
      'model-a': { input: 2, cache: 0.5, output: 4, currency: 'USD' },
      'bad model': { input: -1, cache: 1e12, output: 3, currency: 'EUR' },
      '': { input: 5 },
    },
    approvalVolume: 150,
  });
  assert.equal(s.volume, 100);
  assert.equal(s.doneVolume, 0);
  assert.equal(s.approvalVolume, 100);
  assert.equal(s.snapMode, 'ratio');
  assert.equal(s.snapLeftRatio, 0.5);
  assert.equal(s.snapRightRatio, 0);
  assert.equal(s.priceInput, 0);
  assert.equal(s.priceOutput, 1e9);
  assert.equal(s.priceCurrency, 'USD');
  assert.equal(s.usdRate, 0.01);
  assert.equal(s.sessionNameKeep, 120);
  assert.deepEqual(s.modelPrices['model-a'], { input: 2, cache: 0.5, output: 4, currency: 'USD' });
  assert.deepEqual(s.modelPrices['bad model'], { input: 0, cache: 1e9, output: 3, currency: 'CNY' });
  assert.equal(Object.prototype.hasOwnProperty.call(s.modelPrices, ''), false);
  assert.equal(s.doneSoundKey, 'clip:clip_a');
  assert.equal(s.waitSoundKey, 'a');
  assert.equal(s.approvalSoundKey, 'a');
  assert.equal(s.pressPack, 'group_1');
  assert.equal(s.customSoundGroups.length, 2);
  assert.equal(s.customSoundGroups[0].name, 'Mine');
  assert.equal(s.customSoundGroups[1].press, '');
  assert.equal(s.customSoundGroups[1].release, 'clip_b');

  const missingGroup = sanitizeSettings({ ...s, pressPack: 'deleted-group' });
  assert.equal(missingGroup.pressPack, 'duck');
});

test('module sequence is bounded, sanitized and never renders arbitrary HTML types', () => {
  const module = (type, extra = {}) => ({ id: 'm_' + type, type, ...extra });
  const raw = [
    { id: 'seq_quota', type: 'quota' },
    {
      id: 'card 1',
      type: 'card',
      name: '  My card  ',
      rows: Array.from({ length: 9 }, (_, r) => ({
        items: Array.from({ length: 9 }, (_, i) => module(i % 2 ? 'randomText' : 'text', {
          text: ' t '.repeat(200),
          size: 500,
          bold: 1,
          rgb: i === 0 ? 'galaxy' : 'not-a-scheme',
          bgRgb: 'lava',
          randomText: [{ weight: 1000, text: ' a ' }, { weight: 0, text: 'b' }, { weight: 2, text: 'c'.repeat(300) }],
          randomImage: [{ weight: 3, imageId: 'img_1' }],
        })),
      })),
    },
    { id: 'bad-card', type: 'card', name: 'empty', rows: [{ items: [module('script')] }] },
    { type: 'unknown' },
  ];
  const out = sanitizeBubbleSequence(raw);
  assert.equal(out.length, 3);
  assert.equal(out[0].id, 'seq_quota');
  assert.equal(out[1].id, 'card_1');
  assert.equal(out[1].name, 'My card');
  assert.equal(out[1].rows.length, 6);
  assert.equal(out[1].rows[0].items.length, 6);
  const first = out[1].rows[0].items[0];
  assert.equal(first.size, 40);
  assert.equal(first.bold, true);
  assert.equal(first.rgb, 'galaxy');
  assert.equal(first.bgRgb, 'lava');
  assert.equal(first.text.length, 240);
  assert.equal(first.randomText.length, 3);
  assert.equal(first.randomText[0].text, 'a');
  assert.equal(first.randomText[0].weight, 100);
  assert.equal(out[1].rows[0].items[1].rgb, '');
  assert.equal(out[1].rows[0].items[1].type, 'randomText');
  // An empty card falls back to one editable text module; malformed sequences use defaults.
  assert.equal(out[2].rows[0].items[0].type, 'text');
  assert.equal(sanitizeBubbleSequence([]).length, 2);
  assert.equal(sanitizeBubbleSequence('bad').length, 2);
  assert.equal(new Set(RGB_SCHEMES).size, RGB_SCHEMES.length);
});

test('prompt templates and volume-follow flags sanitize with safe defaults', () => {
  const s = sanitizeSettings({
    doneVolumeFollow: true,
    waitVolumeFollow: 1,
    approvalVolumeFollow: 'yes',
    bubbleTitle: ' 额度 {quota} ',
    turnSpentTitle: '',
    turnUnknownTitle: 'x'.repeat(300),
    quotaSubTemplate: '今日 {today} / 周 {weekly}',
    turnSubTemplate: 123,
    alertWeeklyText: '周额度告急 {weekly}（阈值 {threshold}）',
    alertTodayText: '',
  });
  assert.equal(s.doneVolumeFollow, true);
  assert.equal(s.waitVolumeFollow, true);
  assert.equal(s.approvalVolumeFollow, true);
  assert.equal(s.bubbleTitle, '额度 {quota}');
  assert.equal(s.turnSpentTitle, DEFAULT_SETTINGS.turnSpentTitle);
  assert.equal(s.turnUnknownTitle.length, 80);
  assert.equal(s.quotaSubTemplate, '今日 {today} / 周 {weekly}');
  assert.equal(s.turnSubTemplate, DEFAULT_SETTINGS.turnSubTemplate);
  assert.equal(s.alertWeeklyText, '周额度告急 {weekly}（阈值 {threshold}）');
  assert.equal(s.alertTodayText, DEFAULT_SETTINGS.alertTodayText);
});

test('A/B choices, link/font modules, module library and reminder cards sanitize safely', () => {
  const out = sanitizeSettings({
    alertAutoCloseSec: 9999,
    waitAutoCloseSec: -4,
    moduleLibrary: [
      { id: 'm1', type: 'link', text: 'docs', href: 'javascript:alert(1)', font: 'Georgia; color:red', moduleName: ' Docs ' },
      { id: 'm2', type: 'link', text: 'ok', href: 'https://example.com/a', moduleName: 'Link' },
      { type: 'unknown' },
    ],
    reminderCards: {
      turn: { name: '消耗', rows: [{ items: [{ type: 'text', text: '本轮 {spent}', font: 'Arial' }] }] },
      alert: { name: '预警', rows: [{ items: [{ type: 'image', imageId: 'petpet' }, { type: 'link', text: 'more', href: 'https://example.com' }] }] },
      wait: null,
    },
    bubbleSequence: [
      { id: 'seq_quota', type: 'quota' },
      {
        id: 'choice_1', type: 'choice',
        options: [
          { id: 'a', type: 'quota', weight: 2 },
          { id: 'b', type: 'card', name: 'B', weight: 150, rows: [{ items: [{ type: 'text', text: 'hello', font: 'x{y}' }] }] },
          { type: 'unknown' },
        ],
      },
    ],
  });
  assert.equal(out.alertAutoCloseSec, 3600);
  assert.equal(out.waitAutoCloseSec, 0);
  assert.equal(out.moduleLibrary.length, 2);
  assert.equal(out.moduleLibrary[0].href, '', 'non-http links are rejected');
  assert.equal(out.moduleLibrary[0].font, 'Georgia colorred');
  assert.equal(out.moduleLibrary[0].moduleName, 'Docs');
  assert.equal(out.moduleLibrary[1].href, 'https://example.com/a');
  assert.equal(out.reminderCards.turn.rows[0].items[0].font, 'Arial');
  assert.equal(out.reminderCards.alert.rows[0].items[0].imageId, 'petpet');
  assert.equal(out.reminderCards.wait, null);
  assert.equal(out.bubbleSequence[1].type, 'choice');
  assert.equal(out.bubbleSequence[1].options.length, 2);
  assert.equal(out.bubbleSequence[1].options[0].weight, 2);
  assert.equal(out.bubbleSequence[1].options[1].weight, 100);
  assert.equal(out.bubbleSequence[1].options[1].rows[0].items[0].font, 'xy');
});

test('image modules are normalized to an exclusive row and only one per card', () => {
  const out = sanitizeBubbleSequence([{
    id: 'card_img', type: 'card', name: 'img rule',
    rows: [
      { items: [{ type: 'text', text: 'before' }, { type: 'image', imageId: 'petpet' }, { type: 'text', text: 'after' }] },
      { items: [{ type: 'randomImage', randomImage: [{ weight: 1, imageId: 'money1' }] }, { type: 'text', text: 'tail' }] },
    ],
  }]);
  const card = out[0];
  assert.equal(card.rows.length, 4);
  assert.deepEqual(card.rows.map((row) => row.items.map((m) => m.type)), [
    ['text'],
    ['image'],
    ['text'],
    ['text'],
  ]);
  assert.equal(card.rows.flatMap((row) => row.items).filter((m) => m.type === 'image' || m.type === 'randomImage').length, 1);
  assert.equal(card.rows[1].items[0].imageId, 'petpet');
});

test('pinnedRoleIds and roleOrder sanitize, deduplicate, and cap cleanly', () => {
  const s = sanitizeSettings({
    pinnedRoleIds: ['dsniang', 'default', 'dsniang', '', 123, 'x'.repeat(150)],
    roleOrder: ['rua', 'dsniang', 'rua', '  ', 'default'],
  });
  assert.deepEqual(s.pinnedRoleIds, ['dsniang', 'default', 'x'.repeat(100)]);
  assert.deepEqual(s.roleOrder, ['rua', 'dsniang', 'default']);
  assert.deepEqual(sanitizeSettings({ pinnedRoleIds: 'bad', roleOrder: null }).pinnedRoleIds, []);
  assert.deepEqual(sanitizeSettings({ pinnedRoleIds: 'bad', roleOrder: null }).roleOrder, []);
});

test('slot svgCode strips malicious tags, event handlers, and external refs', async () => {
  const { sanitizeSvgCode, sanitizeFrameOverride } = await import('../sidecars/widget/settings.mjs');
  assert.equal(sanitizeSvgCode('<script>alert(1)</script><circle cx="10" cy="10" r="5" onload="evil()"/>'), '<circle cx="10" cy="10" r="5"/>');
  assert.equal(sanitizeSvgCode('<path d="M0 0 L10 10 Z" fill="url(https://evil.test/x)"/>'), '');
  assert.equal(sanitizeSvgCode('<foreignObject><div>xss</div></foreignObject><rect x="1" y="2" width="3" height="4" fill="#123456"/>'), '<rect x="1" y="2" width="3" height="4" fill="#123456"/>');
  assert.equal(sanitizeSvgCode('<image href="javascript:alert(1)"/>'), '');

  const frames = sanitizeBubbleFrames([{
    id: 'f_slot',
    type: 'classic',
    slots: {
      small1: { svgPreset: 'star', svgCode: '<circle cx="432" cy="562" r="40" onclick="x()"/>' },
      small2: { svgPreset: 'invalid_preset', svgCode: '<script>bad</script>' },
    },
  }]);
  assert.equal(frames[0].slots.small1.svgPreset, 'star');
  assert.equal(frames[0].slots.small1.svgCode, '<circle cx="432" cy="562" r="40"/>');
  assert.equal(frames[0].slots.small2.svgPreset, undefined);
  assert.equal(frames[0].slots.small2.svgCode, undefined);
  assert.equal(frames[1].id, 'frame_classic', 'classic frame is appended when missing');
  assert.equal(frames[1].type, 'classic');
  assert.equal(frames[1].lineW, 18);

  const ov = sanitizeFrameOverride({
    fill: '#FFEEAA',
    stroke: 'not-a-color',
    dash: '6 4',
    slots: {
      small1: { fill: '#112233', lineW: 12 },
      badSlot: { fill: '#000000' },
    },
  });
  assert.deepEqual(ov, {
    fill: '#FFEEAA',
    dash: '6 4',
    slots: { small1: { fill: '#112233', lineW: 12 } },
  });
  assert.equal(sanitizeFrameOverride({ fill: 'bad' }), null);
});

test('classic frame is built-in read-only and slot paint sanitizes with bg/line toggles', () => {
  const tampered = sanitizeBubbleFrames([
    { id: 'frame_classic', name: '篡改', type: 'custom', fill: '#123456', stroke: '#654321', lineW: 60, textColor: '#abcdef', path: 'M 0 0 L 10 10 Z', safe: { x: 0, y: 0, w: 50, h: 50 } },
    {
      id: 'f_paint', type: 'roundrect', textColor: '#abcdef',
      slots: {
        big: { paint: { fill: '#ffeeaa', stroke: '#112233', lineW: 9, fillAlpha: 0.4, lineAlpha: 0.7, dash: '5 3', cap: 'butt', join: 'miter', bgOn: false, lineOn: false, dashOn: false, unknown: 1 } },
        small1: { paint: { fill: 'url(x)', lineW: 999, bgOn: 'nope' } },
        small2: { paint: {} },
      },
    },
  ]);
  const classic = tampered.find((f) => f.id === 'frame_classic');
  assert.equal(classic.name, '经典');
  assert.equal(classic.type, 'classic');
  assert.equal(classic.fill, '#FFFFFF');
  assert.equal(classic.stroke, '#203170');
  assert.equal(classic.lineW, 18);
  assert.equal(classic.textColor, '');
  assert.equal(classic.path, '');
  assert.deepEqual(classic.safe, { x: 115.5, y: 28, w: 677, h: 448 });
  assert.equal(classic.slots.big.kind, 'svg');
  assert.equal(classic.slots.big.paint, undefined);
  const custom = tampered.find((f) => f.id === 'f_paint');
  assert.equal(custom.textColor, '#abcdef');
  assert.deepEqual(custom.slots.big.paint, {
    fill: '#ffeeaa', stroke: '#112233', lineW: 9, fillAlpha: 0.4, lineAlpha: 0.7, dash: '5 3',
    bgOn: false, lineOn: false, dashOn: false, cap: 'butt', join: 'miter',
  });
  assert.equal(custom.slots.big.paint.unknown, undefined);
  assert.deepEqual(custom.slots.small1.paint, { lineW: 60 });
  assert.equal(custom.slots.small2.paint, undefined);
  assert.equal(tampered.length, 2, 'tampered classic counts once and is never duplicated');
  const noClassic = sanitizeBubbleFrames([{ id: 'f_only', type: 'roundrect' }]);
  assert.deepEqual(noClassic.map((f) => f.id), ['f_only', 'frame_classic']);
});

test('frame library sorts pinned/createdAt, keeps classic last and caps 50 custom frames', () => {
  const frames = sanitizeBubbleFrames([
    { id: 'f_old', type: 'roundrect', createdAt: 100 },
    { id: 'f_new', type: 'roundrect', createdAt: 300 },
    { id: 'f_pin', type: 'roundrect', pinned: 2, createdAt: 50 },
    { id: 'frame_classic', type: 'custom', fill: '#000000' },
  ]);
  assert.deepEqual(frames.map((f) => f.id), ['f_pin', 'f_new', 'f_old', 'frame_classic']);
  assert.equal(frames[0].pinned, 2);
  assert.equal(frames[3].fill, '#FFFFFF');
  const many = [];
  for (let i = 0; i < 60; i += 1) many.push({ id: 'f_' + i, type: 'roundrect', createdAt: i });
  const capped = sanitizeBubbleFrames(many);
  assert.equal(capped.length, 51);
  assert.equal(capped.filter((f) => f.id !== 'frame_classic').length, 50);
  assert.equal(capped[50].id, 'frame_classic');
  const settings = sanitizeSettings({ bubbleFrames: [{ id: 'f_only', type: 'roundrect' }], bubbleFrameId: 'bogus' });
  assert.equal(settings.bubbleFrameId, 'frame_classic');
});

test('legacy gif/quote/clickQueue bubble settings are stripped', () => {
  const s = sanitizeSettings({
    activeGifId: 'petpet',
    gifBubbleOn: true,
    quoteBubbleOn: true,
    clickQueueOn: true,
    bubbleOn: true,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(s, 'activeGifId'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(s, 'gifBubbleOn'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(s, 'quoteBubbleOn'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(s, 'clickQueueOn'), false);
  assert.equal(s.bubbleOn, true);
  assert.equal(Object.prototype.hasOwnProperty.call(sanitizeSettings({}), 'activeGifId'), false);
});

test('moodAutoSwitch and uiLang sanitize with safe defaults', () => {
  assert.equal(sanitizeSettings({}).moodAutoSwitch, true);
  assert.equal(sanitizeSettings({ moodAutoSwitch: false }).moodAutoSwitch, false);
  assert.equal(sanitizeSettings({}).uiLang, 'auto');
  assert.equal(sanitizeSettings({ uiLang: 'en' }).uiLang, 'en');
  assert.equal(sanitizeSettings({ uiLang: 'zh' }).uiLang, 'zh');
  assert.equal(sanitizeSettings({ uiLang: 'jp' }).uiLang, 'auto');
  assert.equal(sanitizeSettings({}).dndMode, false);
  assert.equal(sanitizeSettings({ dndMode: true }).dndMode, true);
  assert.equal(sanitizeSettings({}).shareCardTheme, 'starry');
  assert.equal(sanitizeSettings({ shareCardTheme: 'sakura' }).shareCardTheme, 'sakura');
  assert.equal(sanitizeSettings({ shareCardTheme: 'neon' }).shareCardTheme, 'starry');
});
