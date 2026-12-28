import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SETTINGS,
  RGB_SCHEMES,
  sanitizeBubbleSequence,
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
