import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { getQuotaInfo } from '../sidecars/widget/main.mjs';
import {
  buildWeeklyQuota,
  extractLiveFiveHour,
  getFiveHourFallback,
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
  assert.deepEqual(result.daily7.at(-1), { label: '12-28', spent: 20 });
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
