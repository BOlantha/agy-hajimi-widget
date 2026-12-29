import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { getQuotaInfo, observationFromQuota, quotaRefreshInterval } from '../sidecars/widget/quota-service.mjs';
import { maybeRecordObservation } from '../sidecars/widget/main.mjs';
import {
  augmentRecordsWithObservations,
  buildSimpleWindowQuota,
  buildWeeklyQuota,
  extractLiveFiveHour,
  getFiveHourFallback,
  listQuotaAccounts,
  normalizeCheckpoints,
  sumObservedDrop,
} from '../sidecars/widget/quota.mjs';

function local(y, m, d, h = 0, min = 0) {
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

test('weekly usage sums observed drops, ignores resets and duplicate checkpoints', () => {
  const now = local(2026, 12, 28, 11, 30);
  const checkpoints = [
    { atMs: local(2026, 12, 27, 23, 0), fraction: 0.8 },
    { atMs: local(2026, 12, 28, 2, 0), fraction: 0.75 },
    { atMs: local(2026, 12, 28, 8, 0), fraction: 0.7 },
    { atMs: local(2026, 12, 28, 9, 0), fraction: 0.7 },
    { atMs: local(2026, 12, 28, 10, 0), fraction: 0.6 },
    { atMs: local(2026, 12, 28, 11, 0), fraction: 0.95 },
  ];
  const records = [
    {
      id: 'stale::gemini-weekly',
      lastAt: local(2026, 12, 27, 1, 0),
      checkpoints: [{ atMs: local(2026, 12, 27, 1, 0), fraction: 0.1 }],
    },
    {
      id: 'person@example.com::gemini-weekly',
      lastAt: local(2026, 12, 28, 11, 0),
      checkpoints,
    },
  ];

  const result = buildWeeklyQuota(records, now);
  assert.equal(result.remainingRaw, 95);
  assert.equal(result.usedTodayRaw, 20);
  assert.equal(result.usedTodayPct, '20.0%');
  assert.equal(result.daily7.length, 7);
  assert.deepEqual(result.daily7.at(-1), { label: '12-28', spent: 20, hasData: true });
});

test('a large genuine drop is usage, not a reset', () => {
  const start = local(2026, 12, 28, 0);
  const cps = [
    { atMs: start, fraction: 0.9 },
    { atMs: start + 60_000, fraction: 0.05 },
  ];
  assert.ok(Math.abs(sumObservedDrop(cps, start, start + 120_000) - 85) < 1e-9);
});

test('first sample of a day becomes the baseline when no prior sample exists', () => {
  const start = local(2026, 12, 28, 0);
  const cps = [
    { atMs: start + 3600_000, fraction: 0.5 },
    { atMs: start + 7200_000, fraction: 0.4 },
  ];
  assert.ok(Math.abs(sumObservedDrop(cps, start, start + 86400_000) - 10) < 1e-9);
});

test('checkpoint normalization sorts, deduplicates and drops invalid values', () => {
  const cps = normalizeCheckpoints([
    { atMs: 20, fraction: 0.5 },
    { atMs: 10, fraction: 0.9 },
    { atMs: 20, fraction: 0.4 },
    { atMs: 30, fraction: 1.5 },
    { atMs: 40, fraction: 'nope' },
    { atMs: NaN, fraction: 0.2 },
  ]);
  assert.deepEqual(cps, [
    { atMs: 10, fraction: 0.9 },
    { atMs: 20, fraction: 0.4 },
  ]);
});

test('5h cache fallback refuses an expired window and prefers the newest active one', () => {
  const now = local(2026, 12, 28, 11, 30);
  const records = [
    {
      id: 'a::gemini-5h',
      lastAt: now - 5000,
      resetTimeMs: now - 1000,
      checkpoints: [{ atMs: now - 5000, fraction: 0.1 }],
    },
    {
      id: 'a::gemini-5h',
      lastAt: now - 60_000,
      resetTimeMs: now + 3600_000,
      checkpoints: [{ atMs: now - 60_000, fraction: 0.6 }],
    },
    {
      id: 'b::gemini-5h',
      lastAt: now - 120_000,
      resetTimeMs: now + 7200_000,
      checkpoints: [{ atMs: now - 120_000, fraction: 0.7 }],
    },
  ];
  const active = getFiveHourFallback(records, now);
  assert.equal(active.fiveHourRaw, 60);
  assert.equal(active.fiveHourResetMs, now + 3600_000);
  assert.equal(getFiveHourFallback(records.slice(0, 1), now), null);
});

test('live quota extraction prefers a future Gemini window', () => {
  const now = local(2026, 12, 28, 11, 30);
  const data = {
    userStatus: {
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: 'imagen',
            quotaInfo: { remainingFraction: 0.1, resetTime: new Date(now - 1000).toISOString() },
          },
          {
            modelOrAlias: { model: 'gemini-3-pro' },
            quotaInfo: { remainingFraction: 0.42, resetTime: new Date(now + 600_000).toISOString() },
          },
          {
            label: 'other',
            quotaInfo: { remainingFraction: 0.8, resetTime: new Date(now + 600_000).toISOString() },
          },
        ],
      },
    },
  };
  const result = extractLiveFiveHour(data, now);
  assert.equal(result.fiveHourRaw, 42);
  assert.equal(result.fiveHourPct, '42.0%');
  assert.equal(result.fiveHourResetMs, now + 600_000);
  assert.equal(extractLiveFiveHour({}, now), null);
});

test('live quota extraction rejects expired or resetless windows', () => {
  const now = local(2026, 12, 28, 11, 30);
  const data = {
    userStatus: {
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            modelOrAlias: { model: 'gemini-3-pro' },
            quotaInfo: { remainingFraction: 0.1, resetTime: new Date(now - 1).toISOString() },
          },
          {
            modelOrAlias: { model: 'gemini-3-flash' },
            quotaInfo: { remainingFraction: 0.2 },
          },
        ],
      },
    },
  };
  assert.equal(extractLiveFiveHour(data, now), null);
  const noReset = {
    id: 'a::gemini-5h',
    lastAt: now - 1000,
    checkpoints: [{ atMs: now - 1000, fraction: 0.6 }],
  };
  assert.equal(getFiveHourFallback([noReset], now), null);
});

test('expired live status cannot overwrite an unexpired cached 5h window', async (t) => {
  const now = local(2026, 12, 28, 11, 30);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-quota-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const samplesPath = path.join(dir, 'quota-samples.json');
  fs.writeFileSync(
    samplesPath,
    JSON.stringify([
      {
        id: 'account::gemini-5h',
        lastAt: now - 5000,
        resetTimeMs: now + 3600_000,
        checkpoints: [{ atMs: now - 5000, fraction: 0.6 }],
      },
    ]),
    'utf8'
  );
  const fetchImpl = async () => ({
    ok: true,
    json: async () => ({
      userStatus: {
        cascadeModelConfigData: {
          clientModelConfigs: [
            {
              label: 'gemini-3-pro',
              quotaInfo: {
                remainingFraction: 0.1,
                resetTime: new Date(now - 1000).toISOString(),
              },
            },
          ],
        },
      },
    }),
  });
  const result = await getQuotaInfo({
    nowMs: now,
    samplesPath,
    fetchImpl,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:2571' },
  });
  assert.equal(result.fiveHourRaw, 60);
  assert.equal(result.fiveHourPct, '60.0%');
  assert.equal(result.fiveHourResetMs, now + 3600_000);
});

test('account selection is explicit and falls back visibly when requested account has no sample', () => {
  const now = local(2026, 12, 28, 11, 30);
  const records = [
    {
      id: 'a@example.com::gemini-weekly',
      lastAt: now - 60_000,
      checkpoints: [{ atMs: now - 60_000, fraction: 0.8 }],
    },
    {
      id: 'b@example.com::gemini-weekly',
      lastAt: now - 1000,
      checkpoints: [{ atMs: now - 1000, fraction: 0.3 }],
    },
    {
      id: 'a@example.com::gemini-5h',
      lastAt: now - 1000,
      resetTimeMs: now + 3600_000,
      checkpoints: [{ atMs: now - 1000, fraction: 0.7 }],
    },
    {
      id: 'b@example.com::gemini-5h',
      lastAt: now - 500,
      resetTimeMs: now + 3600_000,
      checkpoints: [{ atMs: now - 500, fraction: 0.2 }],
    },
  ];
  const accounts = listQuotaAccounts(records);
  assert.deepEqual(accounts.map((a) => a.id), ['b@example.com', 'a@example.com']);

  const auto = buildWeeklyQuota(records, now, 'auto');
  assert.equal(auto.account, 'b@example.com');
  assert.equal(auto.remainingRaw, 30);
  assert.equal(auto.accountLabel, 'b@example.com');

  const chosen = buildWeeklyQuota(records, now, 'a@example.com');
  assert.equal(chosen.account, 'a@example.com');
  assert.equal(chosen.remainingRaw, 80);
  assert.equal(chosen.fallback, false);
  assert.equal(getFiveHourFallback(records, now, 'a@example.com').fiveHourRaw, 70);

  const missing = buildWeeklyQuota(records, now, 'missing@example.com');
  assert.equal(missing.account, 'b@example.com');
  assert.equal(missing.fallback, true);
});

test('own observations augment account history and group 5h windows by reset time', () => {
  const now = local(2026, 12, 28, 11, 30);
  const records = [
    {
      id: 'a@example.com::gemini-weekly',
      updatedAt: now - 3600_000,
      checkpoints: [{ atMs: now - 3600_000, fraction: 0.8 }],
    },
    {
      id: 'a@example.com::gemini-5h',
      resetTimeMs: now + 3600_000,
      checkpoints: [{ atMs: now - 1800_000, fraction: 0.7 }],
    },
  ];
  const observations = [
    { atMs: now - 600_000, account: 'a@example.com', weeklyFraction: 0.75, fiveHourFraction: 0.65, fiveHourResetMs: now + 3600_000 },
    { atMs: now - 120_000, account: 'a@example.com', weeklyFraction: 0.7, fiveHourFraction: 0.6, fiveHourResetMs: now + 3600_000 },
    { atMs: now - 60_000, account: 'a@example.com', fiveHourFraction: 0.9, fiveHourResetMs: now + 5 * 3600_000 },
  ];
  const merged = augmentRecordsWithObservations(records, observations);
  const weekly = buildWeeklyQuota(merged, now, 'a@example.com');
  assert.equal(weekly.remainingRaw, 70);
  assert.ok(weekly.usedTodayRaw >= 10);
  const firstWindow = merged.find((r) => r.id.endsWith('gemini-5h') && r.resetTimeMs === now + 3600_000);
  assert.equal(normalizeCheckpoints(firstWindow.checkpoints).length, 3);
  const secondWindow = merged.find((r) => r.id.endsWith('gemini-5h') && r.resetTimeMs === now + 5 * 3600_000);
  assert.equal(normalizeCheckpoints(secondWindow.checkpoints).length, 1);
});

test('preferred live model is honored and a missing model falls back visibly', () => {
  const now = local(2026, 12, 28, 11, 30);
  const data = {
    userStatus: {
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            modelOrAlias: { model: 'gemini-3-pro' },
            label: 'Gemini Pro',
            quotaInfo: { remainingFraction: 0.42, resetTime: new Date(now + 600_000).toISOString() },
          },
          {
            modelOrAlias: { model: 'other-model' },
            label: 'Other',
            quotaInfo: { remainingFraction: 0.75, resetTime: new Date(now + 600_000).toISOString() },
          },
        ],
      },
    },
  };
  const chosen = extractLiveFiveHour(data, now, 'other-model');
  assert.equal(chosen.fiveHourRaw, 75);
  assert.equal(chosen.model, 'other-model');
  assert.equal(chosen.modelFallback, false);
  assert.equal(chosen.models.length, 2);

  const missing = extractLiveFiveHour(data, now, 'missing');
  assert.equal(missing.model, 'gemini-3-pro');
  assert.equal(missing.modelFallback, true);
});

test('weekly reset windows exposed on model configs are not mistaken for the 5h window', () => {
  const now = local(2026, 12, 28, 12, 0);
  const data = {
    userStatus: {
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            modelOrAlias: { model: 'gemini-weekly-looking' },
            label: 'Gemini Neon (High)',
            quotaInfo: { remainingFraction: 0.13, resetTime: new Date(now + 60 * 3600_000).toISOString() },
          },
          {
            modelOrAlias: { model: 'MODEL_5H' },
            label: 'Gemini 5h bucket',
            quotaInfo: { remainingFraction: 1, resetTime: new Date(now + 4.8 * 3600_000).toISOString() },
          },
        ],
      },
    },
  };
  const live = extractLiveFiveHour(data, now);
  assert.ok(live);
  assert.equal(live.fiveHourRaw, 100);
  assert.equal(live.modelLabel, 'Gemini 5h bucket');
  assert.equal(live.models.length, 1);
  assert.equal(live.models[0].label, 'Gemini 5h bucket');

  assert.equal(extractLiveFiveHour({ userStatus: { cascadeModelConfigData: { clientModelConfigs: [data.userStatus.cascadeModelConfigData.clientModelConfigs[0]] } } }, now), null);
});

test('quota service keeps multiple accounts isolated and skips live for a manually selected other account', async (t) => {
  const now = local(2026, 12, 28, 11, 30);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-quota-multi-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const samplesPath = path.join(dir, 'quota-samples.json');
  const resetMs = now + 3600_000;
  fs.writeFileSync(
    samplesPath,
    JSON.stringify([
      {
        id: 'a@example.com::gemini-weekly',
        lastAt: now - 5000,
        checkpoints: [{ atMs: now - 5000, fraction: 0.8 }],
      },
      {
        id: 'b@example.com::gemini-weekly',
        lastAt: now - 1000,
        checkpoints: [{ atMs: now - 1000, fraction: 0.4 }],
      },
      {
        id: 'a@example.com::gemini-5h',
        resetTimeMs: resetMs,
        checkpoints: [{ atMs: now - 5000, fraction: 0.6 }],
      },
      {
        id: 'b@example.com::gemini-5h',
        resetTimeMs: resetMs,
        checkpoints: [{ atMs: now - 1000, fraction: 0.2 }],
      },
    ]),
    'utf8'
  );
  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    return {
      ok: true,
      json: async () => ({
        userStatus: {
          cascadeModelConfigData: {
            clientModelConfigs: [
              {
                modelOrAlias: { model: 'gemini-3-pro' },
                quotaInfo: { remainingFraction: 0.3, resetTime: new Date(resetMs).toISOString() },
              },
            ],
          },
        },
      }),
    };
  };
  const auto = await getQuotaInfo({
    nowMs: now,
    samplesPath,
    fetchImpl,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:2571' },
  });
  assert.equal(auto.account, 'b@example.com');
  assert.equal(auto.remainingRaw, 40);
  assert.equal(auto.fiveHourRaw, 30);
  assert.equal(auto.fiveHourSource, 'live');
  assert.equal(auto.model, 'gemini-3-pro');
  assert.equal(fetchCalls, 1);

  const manual = await getQuotaInfo({
    nowMs: now,
    samplesPath,
    fetchImpl,
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:2571' },
    preferredAccount: 'a@example.com',
  });
  assert.equal(manual.account, 'a@example.com');
  assert.equal(manual.remainingRaw, 80);
  assert.equal(manual.fiveHourRaw, 60);
  assert.equal(manual.fiveHourSource, 'cache');
  assert.equal(fetchCalls, 1, 'manual non-active account must not use the active account live window');
  assert.ok(manual.warnings.some((w) => w.includes('不是当前登录账号')));
});

test('adaptive quota refresh is fast during a turn and slow while idle', () => {
  assert.equal(quotaRefreshInterval(true), 2000);
  assert.equal(quotaRefreshInterval(false), 15000);
  assert.ok(quotaRefreshInterval(true) < quotaRefreshInterval(false));
});

test('identical 5h live values are merged into one bucket while a preferred model still resolves', () => {
  const now = local(2026, 12, 28, 11, 30);
  const resetTime = new Date(now + 2 * 3600_000).toISOString();
  const configs = [
    ['claude-a', 'Claude A', 0.5],
    ['claude-b', 'Claude B', 0.5],
    ['claude-c', 'Claude C', 0.5],
    ['gemini-x', 'Gemini X', 0.7],
  ].map(([model, label, remainingFraction]) => ({
    modelOrAlias: { model },
    label,
    quotaInfo: { remainingFraction, resetTime },
  }));
  const data = { userStatus: { cascadeModelConfigData: { clientModelConfigs: configs } } };
  const live = extractLiveFiveHour(data, now);
  assert.equal(live.models.length, 2);
  const bucket = live.models.find((m) => m.label.includes('等 3 个模型'));
  assert.ok(bucket);
  assert.match(bucket.label, /同额度/);
  assert.equal(bucket.remainingPct, '50.0%');
  // A hidden same-bucket model is still honored explicitly without modelFallback.
  const chosen = extractLiveFiveHour(data, now, 'claude-b');
  assert.equal(chosen.model, 'claude-b');
  assert.equal(chosen.fiveHourRaw, 50);
  assert.equal(chosen.modelFallback, false);
});

test('3p-weekly records and owned observations produce a separate third-party window', () => {
  const now = local(2026, 12, 28, 11, 30);
  const records = [
    { id: 'a@example.com::gemini-weekly', lastAt: now - 5000, checkpoints: [{ atMs: now - 5000, fraction: 0.8 }] },
    { id: 'a@example.com::3p-weekly', lastAt: now - 4000, checkpoints: [{ atMs: now - 4000, fraction: 0.6 }] },
    { id: 'b@example.com::3p-weekly', lastAt: now - 1000, checkpoints: [{ atMs: now - 1000, fraction: 0.25 }] },
  ];
  assert.deepEqual(listQuotaAccounts(records).map((a) => a.id), ['b@example.com', 'a@example.com']);
  const under = buildSimpleWindowQuota(records, now, '3p-weekly', 'auto');
  assert.equal(under.account, 'b@example.com');
  assert.equal(under.remainingRaw, 25);
  assert.equal(under.remainingPct, '25.0%');
  assert.equal(buildSimpleWindowQuota(records, now, '3p-weekly', 'a@example.com').remainingRaw, 60);
  assert.equal(buildSimpleWindowQuota(records, now, '3p-weekly', 'missing@example.com').fallback, true);

  const merged = augmentRecordsWithObservations(
    [{ id: 'a@example.com::gemini-weekly', lastAt: now - 5000, checkpoints: [{ atMs: now - 5000, fraction: 0.8 }] }],
    [{ atMs: now - 2000, account: 'a@example.com', weeklyFraction: 0.75, thirdPartyFraction: 0.4 }]
  );
  const synthesized = merged.find((r) => r.id === 'a@example.com::3p-weekly');
  assert.ok(synthesized);
  assert.equal(normalizeCheckpoints(synthesized.checkpoints)[0].fraction, 0.4);
  assert.equal(buildSimpleWindowQuota(merged, now, '3p-weekly', 'a@example.com').remainingRaw, 40);
});

test('observationFromQuota carries third-party fraction and heartbeat throttles unchanged telemetry', () => {
  const now = local(2026, 12, 28, 11, 30);
  const q = {
    remainingRaw: 80,
    fiveHourRaw: 70,
    fiveHourResetMs: now + 3600_000,
    thirdParty: { remainingRaw: 45, remainingPct: '45.0%' },
    account: 'a@example.com',
    model: 'gemini-test',
    fiveHourSource: 'live',
  };
  const obs = observationFromQuota(q, now);
  assert.equal(obs.thirdPartyFraction, 0.45);
  assert.equal(obs.weeklyFraction, 0.8);

  const appended = [];
  const rt = {
    store: { appendObservation: (value) => { appended.push(value); return true; } },
    lastObservation: null,
    lastObservationAt: 0,
  };
  assert.equal(maybeRecordObservation(rt, q, now), true);
  assert.equal(appended.length, 1);
  // No change: even 10s / 60s ticks stay silent; only the 10-minute heartbeat writes.
  assert.equal(maybeRecordObservation(rt, q, now + 10_000), false);
  assert.equal(maybeRecordObservation(rt, q, now + 60_000), false);
  assert.equal(maybeRecordObservation(rt, q, now + 10 * 60_000 - 1), false);
  assert.equal(maybeRecordObservation(rt, q, now + 10 * 60_000), true);
  assert.equal(appended.length, 2);
  // A genuine 3p change is recorded after the 10s minimum gap.
  const changed = { ...q, thirdParty: { remainingRaw: 40, remainingPct: '40.0%' } };
  assert.equal(maybeRecordObservation(rt, changed, now + 10 * 60_000 + 9_999), false);
  assert.equal(maybeRecordObservation(rt, changed, now + 10 * 60_000 + 10_000), true);
  assert.equal(appended.at(-1).thirdPartyFraction, 0.4);
  assert.equal(appended.length, 3);
});

test('auto 5h keeps a valid gemini-5h sample when live status only returns third-party models', async (t) => {
  const now = local(2026, 12, 28, 19, 20);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-quota-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const samplesPath = path.join(dir, 'quota-samples.json');
  const resetMs = now + 2 * 3600_000;
  const writeSample = (fraction, atMs) => fs.writeFileSync(
    samplesPath,
    JSON.stringify([{
      id: 'account::gemini-5h',
      lastAt: atMs,
      resetTimeMs: resetMs,
      checkpoints: [{ atMs, fraction }],
    }]),
    'utf8'
  );
  const urls = [];
  const makeFetch = (configs) => async (url) => {
    urls.push(String(url));
    return { ok: true, json: async () => ({ userStatus: { cascadeModelConfigData: { clientModelConfigs: configs } } }) };
  };
  const nonGemini = [{
    model: 'claude-opus-5-5',
    label: 'Claude Opus 5.5',
    quotaInfo: { remainingFraction: 1, resetTime: new Date(resetMs).toISOString() },
  }];
  writeSample(0.6, now - 5000);
  const cached = await getQuotaInfo({
    nowMs: now,
    samplesPath,
    fetchImpl: makeFetch(nonGemini),
    env: { ANTIGRAVITY_LS_ADDRESS: 'http://127.0.0.1:2571/' },
  });
  assert.equal(cached.fiveHourRaw, 60, 'third-party live 100% must not overwrite the gemini-5h bucket');
  assert.equal(cached.fiveHourSource, 'cache');
  assert.equal(cached.liveError, '');
  assert.ok(urls[0].startsWith('http://127.0.0.1:2571/exa.'), 'env address with http:// prefix must not become http://http://');
  assert.equal(urls[0].includes('http://http'), false);

  // A sample older than 30 minutes is still the only Gemini-specific data while the
  // window has not reset, so it must keep winning over third-party live buckets.
  writeSample(0.55, now - 45 * 60_000);
  const older = await getQuotaInfo({
    nowMs: now,
    samplesPath,
    fetchImpl: makeFetch(nonGemini),
    env: { ANTIGRAVITY_LS_ADDRESS: 'http://127.0.0.1:2571/' },
  });
  assert.equal(older.fiveHourRaw, 55);
  assert.equal(older.fiveHourSource, 'cache');

  // When live actually carries a Gemini model, live still wins.
  writeSample(0.6, now - 5000);
  const geminiLive = await getQuotaInfo({
    nowMs: now,
    samplesPath,
    fetchImpl: makeFetch([{
      model: 'gemini-3-pro',
      label: 'Gemini 3 Pro',
      quotaInfo: { remainingFraction: 0.3, resetTime: new Date(resetMs).toISOString() },
    }]),
    env: { ANTIGRAVITY_LS_ADDRESS: '127.0.0.1:2571' },
  });
  assert.equal(geminiLive.fiveHourRaw, 30);
  assert.equal(geminiLive.fiveHourSource, 'live');
  assert.equal(geminiLive.model, 'gemini-3-pro');
});

test('standalone mode extracts live weekly Gemini and 3P quotas directly from GetUserStatus without agy-max', async () => {
  const nowMs = Date.parse('2026-12-29T02:00:00Z');
  const q = await getQuotaInfo({
    nowMs,
    samplesPath: '/nonexistent/quota-samples.json',
    observations: [],
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        userStatus: {
          cascadeModelConfigData: {
            clientModelConfigs: [
              { label: 'Gemini Neon (High)', quotaInfo: { remainingFraction: 0.425, resetTime: '2026-12-31T00:00:00Z' } },
              { label: 'Claude Opus 5.5 (High)', quotaInfo: { remainingFraction: 0.123, resetTime: '2026-12-31T00:00:00Z' } },
            ],
          },
        },
      }),
    }),
  });
  assert.equal(q.remainingPct, '42.5%');
  assert.equal(q.weeklySource, 'live');
  assert.equal(q.thirdParty?.remainingPct, '12.3%');
});

test('observationFromQuota never records non-Gemini 5h into gemini-5h and standalone weekly emits no false warning', async () => {
  const nowMs = Date.parse('2026-12-29T02:00:00Z');
  const obs = observationFromQuota({
    remainingRaw: 10,
    fiveHourRaw: 100,
    fiveHourResetMs: nowMs + 3600000,
    model: 'MODEL_CLAUDE_OPUS',
    modelLabel: 'Claude Opus 5.5 (Low)',
  }, nowMs);
  assert.equal(obs.fiveHourFraction, null);
  assert.equal(obs.weeklyFraction, 0.1);

  const q = await getQuotaInfo({
    nowMs,
    samplesPath: '/nonexistent/quota-samples.json',
    observations: [],
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        userStatus: {
          cascadeModelConfigData: {
            clientModelConfigs: [
              { label: 'Gemini Neon (High)', quotaInfo: { remainingFraction: 0.25, resetTime: '2026-12-31T00:00:00Z' } },
              { label: 'Claude Opus 5.5 (Low)', quotaInfo: { remainingFraction: 1.0, resetTime: '2026-12-29T05:00:00Z' } },
            ],
          },
        },
      }),
    }),
  });
  assert.equal(q.remainingPct, '25.0%');
  assert.equal(q.fiveHourPct, '--%', 'Claude 100% must not impersonate Gemini 5h in auto mode');
  assert.ok(!q.warnings.includes('暂无周额度采样'));
});

test('RetrieveUserQuotaSummary authoritatively updates weekly, 5h, and 3P quotas including resets from 5% to 100%', async () => {
  const nowMs = Date.parse('2026-12-29T01:00:00Z');
  const q = await getQuotaInfo({
    nowMs,
    samplesPath: '/nonexistent/quota-samples.json',
    observations: [
      { atMs: nowMs - 3600000, account: '', weeklyFraction: 0.05, fiveHourFraction: 0.5, fiveHourResetMs: nowMs + 1000000 },
    ],
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        response: {
          groups: [
            {
              displayName: 'Gemini Models',
              buckets: [
                { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 1, resetTime: '2026-12-30T07:17:06Z' },
                { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.92, resetTime: '2026-12-29T05:34:46Z' },
              ],
            },
            {
              displayName: 'Claude and GPT models',
              buckets: [
                { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.023, resetTime: '2026-12-30T07:27:43Z' },
                { bucketId: '3p-5h', window: '5h', remainingFraction: 1 },
              ],
            },
          ],
        },
      }),
    }),
  });
  assert.equal(q.remainingPct, '100.0%');
  assert.equal(q.weeklySource, 'live');
  assert.equal(q.fiveHourPct, '92.0%');
  assert.equal(q.fiveHourSource, 'live');
  assert.equal(q.thirdParty?.remainingPct, '2.3%');
  assert.equal(q.usedTodayPct, '0.0%', 'upward reset from 5% to 100% must not count as consumption');
});
