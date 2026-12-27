import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { getQuotaInfo, quotaRefreshInterval } from '../sidecars/widget/quota-service.mjs';
import {
  augmentRecordsWithObservations,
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
