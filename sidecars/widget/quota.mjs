const DAY_MS = 24 * 60 * 60 * 1000;

function asEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

export function formatPct(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toFixed(1) + '%'
    : '--%';
}

export function normalizeCheckpoints(list) {
  const byTime = new Map();
  if (!Array.isArray(list)) return [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const atMs = Number(item.atMs);
    const fraction = Number(item.fraction);
    if (!Number.isFinite(atMs) || atMs <= 0) continue;
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) continue;
    byTime.set(atMs, { atMs, fraction });
  }
  return [...byTime.values()].sort((a, b) => a.atMs - b.atMs);
}

function recordStamp(rec) {
  const cps = normalizeCheckpoints(rec?.checkpoints);
  const lastCp = cps[cps.length - 1];
  const lastAt = Number(rec?.lastAt);
  const stamp = Math.max(
    lastCp ? lastCp.atMs : 0,
    Number.isFinite(lastAt) ? lastAt : 0
  );
  return { cps, stamp };
}

function latestRecord(records, idPattern) {
  let best = null;
  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    if (!idPattern.test(String(rec.id || ''))) continue;
    const normalized = recordStamp(rec);
    if (!normalized.cps.length) continue;
    if (!best || normalized.stamp > best.stamp) {
      best = { rec, ...normalized };
    }
  }
  return best;
}

/**
 * Sum observed drops between checkpoints in [startMs, endMs].
 * Increases are treated as resets/top-ups and never subtract from usage.
 */
export function sumObservedDrop(checkpoints, startMs, endMs) {
  const cps = normalizeCheckpoints(checkpoints);
  if (!cps.length || endMs < startMs) return 0;

  let baseline = null;
  const inRange = [];
  for (const cp of cps) {
    if (cp.atMs <= startMs) baseline = cp;
    else if (cp.atMs <= endMs) inRange.push(cp);
  }
  if (!baseline) {
    if (!inRange.length) return 0;
    baseline = inRange.shift();
  }

  let previous = baseline;
  let usedFraction = 0;
  for (const cp of inRange) {
    if (cp.fraction < previous.fraction) {
      usedFraction += previous.fraction - cp.fraction;
    }
    previous = cp;
  }
  return Number((usedFraction * 100).toFixed(6));
}

export function buildWeeklyQuota(records, nowMs = Date.now()) {
  if (!Array.isArray(records)) return null;
  const selected = latestRecord(records, /(?:^|::)gemini-weekly$/i);
  if (!selected) return null;
  const { cps } = selected;
  const last = cps[cps.length - 1];

  const todayStartDate = new Date(nowMs);
  todayStartDate.setHours(0, 0, 0, 0);
  const todayStart = todayStartDate.getTime();
  const usedTodayRaw = sumObservedDrop(cps, todayStart, nowMs);

  const daily7 = [];
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(
      todayStartDate.getFullYear(),
      todayStartDate.getMonth(),
      todayStartDate.getDate() - offset
    );
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    const label =
      String(day.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(day.getDate()).padStart(2, '0');
    const spent = sumObservedDrop(cps, day.getTime(), next.getTime() - 1);
    daily7.push({ label, spent: Number(spent.toFixed(1)) });
  }

  const remainingRaw = Number((last.fraction * 100).toFixed(6));
  return {
    remainingRaw,
    remainingPct: formatPct(remainingRaw),
    usedTodayRaw,
    usedTodayPct: formatPct(usedTodayRaw),
    daily7,
    sampledAt: last.atMs,
  };
}

/**
 * Cache fallback only: never present an expired 5h window as current.
 */
export function getFiveHourFallback(records, nowMs = Date.now()) {
  if (!Array.isArray(records)) return null;
  const candidates = [];
  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    if (!/(?:^|::)gemini-5h$/i.test(String(rec.id || ''))) continue;
    const normalized = recordStamp(rec);
    if (!normalized.cps.length) continue;
    const resetMs = asEpochMs(rec.resetTimeMs);
    candidates.push({
      stamp: normalized.stamp,
      last: normalized.cps[normalized.cps.length - 1],
      resetMs: Number.isFinite(resetMs) ? resetMs : 0,
    });
  }
  if (!candidates.length) return null;

  const chosen = candidates
    .filter((item) => item.resetMs > nowMs)
    .sort((a, b) => b.stamp - a.stamp)[0];
  if (!chosen) return null;

  const raw = Number((chosen.last.fraction * 100).toFixed(6));
  return {
    fiveHourRaw: raw,
    fiveHourPct: formatPct(raw),
    fiveHourResetMs: chosen.resetMs,
    sampledAt: chosen.last.atMs,
  };
}

/**
 * Extract the current 5h window from GetUserStatus.
 * The response can contain several model configs. Only a still-active window
 * is accepted; an expired/missing reset time must never overwrite valid cache.
 */
export function extractLiveFiveHour(data, nowMs = Date.now()) {
  const configs =
    data?.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
  if (!Array.isArray(configs)) return null;

  const candidates = [];
  for (const config of configs) {
    const info = config?.quotaInfo;
    if (!info || info.remainingFraction == null) continue;
    const fraction = Number(info.remainingFraction);
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) continue;

    const resetMs = asEpochMs(info.resetTime);
    if (!Number.isFinite(resetMs) || resetMs <= nowMs) continue;
    const name = String(
      config?.modelOrAlias?.model ||
        config?.model ||
        config?.label ||
        config?.id ||
        ''
    ).toLowerCase();
    let score = 0;
    if (name.includes('gemini')) score += 2;
    score += 1;
    if (/image|imagen|embedding/.test(name)) score -= 2;
    candidates.push({
      score,
      raw: Number((fraction * 100).toFixed(6)),
      resetMs,
    });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0];
  return {
    fiveHourRaw: chosen.raw,
    fiveHourPct: formatPct(chosen.raw),
    fiveHourResetMs: chosen.resetMs,
  };
}

export const __test = { asEpochMs, DAY_MS };
