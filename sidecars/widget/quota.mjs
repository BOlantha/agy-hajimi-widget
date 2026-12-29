const DAY_MS = 24 * 60 * 60 * 1000;
const FIVE_HOUR_WINDOW_MAX_MS = 6 * 60 * 60 * 1000;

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

export function parseQuotaRecordId(rawId) {
  const id = String(rawId || '');
  const sep = id.lastIndexOf('::');
  if (sep < 0) return { account: '', window: id };
  return { account: id.slice(0, sep), window: id.slice(sep + 2) };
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

function cloneRecord(rec) {
  return {
    ...rec,
    checkpoints: Array.isArray(rec?.checkpoints)
      ? rec.checkpoints.map((cp) => ({ ...cp }))
      : [],
  };
}

export function listQuotaAccounts(records) {
  const byAccount = new Map();
  if (!Array.isArray(records)) return [];
  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    const parsed = parseQuotaRecordId(rec.id);
    if (!/^(?:gemini-(?:weekly|5h)|3p-weekly)$/i.test(parsed.window)) continue;
    const normalized = recordStamp(rec);
    if (!normalized.cps.length) continue;
    const prev = byAccount.get(parsed.account);
    if (!prev || normalized.stamp > prev.latestAt) {
      byAccount.set(parsed.account, {
        id: parsed.account,
        label: parsed.account || '默认账号',
        latestAt: normalized.stamp,
      });
    }
  }
  return [...byAccount.values()].sort((a, b) => b.latestAt - a.latestAt);
}

/**
 * Merge the sidecar's own observation ledger into window sample records.
 * Weekly observations for one account are merged into that account's newest
 * weekly record so history is not lost; 5h observations are grouped by reset
 * window so multiple active windows stay separate.
 */
export function augmentRecordsWithObservations(records, observations) {
  const output = (Array.isArray(records) ? records : [])
    .filter((rec) => rec && typeof rec === 'object')
    .map(cloneRecord);
  if (!Array.isArray(observations) || !observations.length) return output;

  const weeklyByAccount = new Map();
  const fiveByKey = new Map();
  const thirdByAccount = new Map();
  for (const obs of observations) {
    if (!obs || typeof obs !== 'object') continue;
    const atMs = Number(obs.atMs);
    if (!Number.isFinite(atMs) || atMs <= 0) continue;
    const account = typeof obs.account === 'string' ? obs.account : '';
    const weekly = Number(obs.weeklyFraction);
    if (Number.isFinite(weekly) && weekly >= 0 && weekly <= 1) {
      if (!weeklyByAccount.has(account)) weeklyByAccount.set(account, []);
      weeklyByAccount.get(account).push({ atMs, fraction: weekly });
    }
    const third = Number(obs.thirdPartyFraction);
    if (Number.isFinite(third) && third >= 0 && third <= 1) {
      if (!thirdByAccount.has(account)) thirdByAccount.set(account, []);
      thirdByAccount.get(account).push({ atMs, fraction: third });
    }
    const obsModel = String(obs.model || '').toLowerCase();
    const isNonGeminiObs = Boolean(obsModel) && !obsModel.includes('gemini');
    const five = Number(obs.fiveHourFraction);
    const resetMs = Number(obs.fiveHourResetMs);
    if (
      !isNonGeminiObs &&
      Number.isFinite(five) &&
      five >= 0 &&
      five <= 1 &&
      Number.isFinite(resetMs) &&
      resetMs > atMs &&
      resetMs - atMs <= FIVE_HOUR_WINDOW_MAX_MS
    ) {
      const key = account + '\u0000' + resetMs;
      if (!fiveByKey.has(key)) {
        fiveByKey.set(key, { account, resetMs, cps: [] });
      }
      fiveByKey.get(key).cps.push({ atMs, fraction: five });
    }
  }

  for (const [account, cps] of weeklyByAccount) {
    const candidates = [];
    output.forEach((rec, index) => {
      const parsed = parseQuotaRecordId(rec.id);
      if (parsed.window === 'gemini-weekly' && parsed.account === account) {
        candidates.push({ rec, index, ...recordStamp(rec) });
      }
    });
    candidates.sort((a, b) => b.stamp - a.stamp);
    if (candidates.length) {
      const target = candidates[0].rec;
      target.checkpoints = normalizeCheckpoints([
        ...target.checkpoints,
        ...cps,
      ]);
      target.lastAt = Math.max(Number(target.lastAt) || 0, ...cps.map((c) => c.atMs));
    } else {
      output.push({
        id: account ? account + '::gemini-weekly' : 'gemini-weekly',
        lastAt: Math.max(...cps.map((c) => c.atMs)),
        checkpoints: cps,
      });
    }
  }

  for (const [account, cps] of thirdByAccount) {
    const candidates = [];
    output.forEach((rec, index) => {
      const parsed = parseQuotaRecordId(rec.id);
      if (parsed.window === '3p-weekly' && parsed.account === account) {
        candidates.push({ rec, index, ...recordStamp(rec) });
      }
    });
    candidates.sort((a, b) => b.stamp - a.stamp);
    if (candidates.length) {
      const target = candidates[0].rec;
      target.checkpoints = normalizeCheckpoints([...target.checkpoints, ...cps]);
      target.lastAt = Math.max(Number(target.lastAt) || 0, ...cps.map((c) => c.atMs));
    } else {
      output.push({
        id: account ? account + '::3p-weekly' : '3p-weekly',
        lastAt: Math.max(...cps.map((c) => c.atMs)),
        checkpoints: cps,
      });
    }
  }

  for (const { account, resetMs, cps } of fiveByKey.values()) {
    const id = account ? account + '::gemini-5h' : 'gemini-5h';
    let target = null;
    for (const rec of output) {
      if (String(rec.id || '') !== id) continue;
      if (Number(rec.resetTimeMs) !== resetMs) continue;
      target = rec;
      break;
    }
    if (!target) {
      target = { id, resetTimeMs: resetMs, checkpoints: [] };
      output.push(target);
    }
    target.checkpoints = normalizeCheckpoints([...target.checkpoints, ...cps]);
    target.lastAt = Math.max(Number(target.lastAt) || 0, ...cps.map((c) => c.atMs));
  }
  return output;
}

function pickWindowRecord(records, preferredAccount = 'auto', windowName = 'gemini-weekly') {
  const candidates = [];
  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    const parsed = parseQuotaRecordId(rec.id);
    if (parsed.window.toLowerCase() !== windowName.toLowerCase()) continue;
    const normalized = recordStamp(rec);
    if (!normalized.cps.length) continue;
    candidates.push({
      rec,
      account: parsed.account,
      accountLabel: parsed.account || '默认账号',
      cps: normalized.cps,
      stamp: normalized.stamp,
    });
  }
  if (!candidates.length) return { selected: null, fellBack: false };
  const auto = candidates.slice().sort((a, b) => b.stamp - a.stamp)[0];
  if (!preferredAccount || preferredAccount === 'auto') {
    return { selected: auto, fellBack: false };
  }
  const wanted = preferredAccount === 'default' ? '' : preferredAccount;
  const explicit = candidates
    .filter((c) => c.account === wanted)
    .sort((a, b) => b.stamp - a.stamp)[0];
  return explicit
    ? { selected: explicit, fellBack: false }
    : { selected: auto, fellBack: true };
}

function pickWeeklyRecord(records, preferredAccount = 'auto') {
  return pickWindowRecord(records, preferredAccount, 'gemini-weekly');
}

export function buildSimpleWindowQuota(records, nowMs = Date.now(), windowName = '3p-weekly', preferredAccount = 'auto') {
  if (!Array.isArray(records)) return null;
  const { selected, fellBack } = pickWindowRecord(records, preferredAccount, windowName);
  if (!selected) return null;
  const last = selected.cps[selected.cps.length - 1];
  const remainingRaw = Number((last.fraction * 100).toFixed(6));
  return {
    window: windowName,
    remainingRaw,
    remainingPct: formatPct(remainingRaw),
    sampledAt: last.atMs,
    account: selected.account,
    accountLabel: selected.accountLabel,
    fallback: fellBack,
  };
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

export function buildWeeklyQuota(records, nowMs = Date.now(), preferredAccount = 'auto') {
  if (!Array.isArray(records)) return null;
  const { selected, fellBack } = pickWeeklyRecord(records, preferredAccount);
  if (!selected) return null;
  const { cps, rec, account, accountLabel } = selected;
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
    const dayStart = day.getTime();
    const dayEnd = next.getTime() - 1;
    const label =
      String(day.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(day.getDate()).padStart(2, '0');
    const spent = sumObservedDrop(cps, dayStart, dayEnd);
    const hasData = cps.some((cp) => cp.atMs >= dayStart && cp.atMs <= dayEnd);
    daily7.push({
      label,
      spent: Number(spent.toFixed(1)),
      hasData,
    });
  }

  const remainingRaw = Number((last.fraction * 100).toFixed(6));
  return {
    remainingRaw,
    remainingPct: formatPct(remainingRaw),
    usedTodayRaw,
    usedTodayPct: formatPct(usedTodayRaw),
    daily7,
    sampledAt: last.atMs,
    account,
    accountLabel,
    fallback: fellBack,
    checkpointCount: cps.length,
    resetTimeMs: Number.isFinite(asEpochMs(rec.resetTimeMs))
      ? asEpochMs(rec.resetTimeMs)
      : 0,
  };
}

/**
 * Cache fallback only: never present an expired 5h window as current.
 * `account` may be 'auto' (newest active across accounts) or an exact account.
 */
export function getFiveHourFallback(records, nowMs = Date.now(), account = 'auto') {
  if (!Array.isArray(records)) return null;
  const candidates = [];
  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    const parsed = parseQuotaRecordId(rec.id);
    if (!/^gemini-5h$/i.test(parsed.window)) continue;
    if (account && account !== 'auto' && parsed.account !== account) continue;
    const normalized = recordStamp(rec);
    if (!normalized.cps.length) continue;
    const resetMs = asEpochMs(rec.resetTimeMs);
    const horizonMs =
      Number.isFinite(resetMs) && resetMs > 0
        ? resetMs - normalized.cps[normalized.cps.length - 1].atMs
        : NaN;
    candidates.push({
      stamp: normalized.stamp,
      account: parsed.account,
      last: normalized.cps[normalized.cps.length - 1],
      resetMs: Number.isFinite(resetMs) ? resetMs : 0,
      validHorizon:
        Number.isFinite(horizonMs) &&
        horizonMs > 0 &&
        horizonMs <= FIVE_HOUR_WINDOW_MAX_MS,
    });
  }
  if (!candidates.length) return null;

  const chosen = candidates
    .filter((item) => item.validHorizon && item.resetMs > nowMs)
    .sort((a, b) => b.stamp - a.stamp)[0];
  if (!chosen) return null;

  const raw = Number((chosen.last.fraction * 100).toFixed(6));
  return {
    fiveHourRaw: raw,
    fiveHourPct: formatPct(raw),
    fiveHourResetMs: chosen.resetMs,
    sampledAt: chosen.last.atMs,
    account: chosen.account,
  };
}

/**
 * Extract the current 5h window from GetUserStatus. Only still-active windows
 * are accepted. A preferred model can be fixed by name/label; otherwise a
 * Gemini candidate is preferred over image/embedding models.
 */
export function extractLiveFiveHour(data, nowMs = Date.now(), preferredModel = 'auto') {
  const configs =
    data?.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
  if (!Array.isArray(configs)) return null;

  const candidates = [];
  const models = [];
  configs.forEach((config, index) => {
    const info = config?.quotaInfo;
    if (!info || info.remainingFraction == null) return;
    const fraction = Number(info.remainingFraction);
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) return;

    const resetMs = asEpochMs(info.resetTime);
    if (!Number.isFinite(resetMs) || resetMs <= nowMs) return;
    // Some model configs expose the weekly window in quotaInfo. Only a window
    // that resets within roughly the 5h horizon belongs to the 5h bucket.
    if (resetMs - nowMs > FIVE_HOUR_WINDOW_MAX_MS) return;
    const model = String(
      config?.modelOrAlias?.model || config?.model || config?.id || ''
    ).trim();
    const label = String(
      config?.label || config?.displayName || config?.modelOrAlias?.displayName || model || '模型'
    ).trim();
    const key = model || label;
    const name = (model + ' ' + label).toLowerCase();
    let score = 1;
    if (name.includes('gemini')) score += 2;
    if (/image|imagen|embedding/.test(name)) score -= 2;
    const candidate = {
      key,
      model,
      label,
      score,
      index,
      raw: Number((fraction * 100).toFixed(6)),
      resetMs,
    };
    candidates.push(candidate);
  });
  if (!candidates.length) return null;
  const buckets = new Map();
  for (const candidate of candidates) {
    const bucketKey = candidate.raw.toFixed(6) + '@' + candidate.resetMs;
    if (!buckets.has(bucketKey)) buckets.set(bucketKey, []);
    buckets.get(bucketKey).push(candidate);
  }
  for (const bucket of buckets.values()) {
    const rep = bucket[0];
    models.push({
      id: rep.key,
      label: bucket.length > 1
        ? (rep.label || rep.model || rep.key) + ' 等 ' + bucket.length + ' 个模型（同额度）'
        : (rep.label || rep.model || rep.key),
      remainingPct: formatPct(rep.raw),
      resetMs: rep.resetMs,
    });
  }

  const wanted = preferredModel && preferredModel !== 'auto' ? String(preferredModel) : '';
  const explicit = wanted
    ? candidates.find((c) => c.key === wanted || c.model === wanted || c.label === wanted)
    : null;
  const auto = candidates
    .slice()
    .sort((a, b) => b.score - a.score || a.index - b.index)[0];
  const chosen = explicit || auto;
  return {
    fiveHourRaw: chosen.raw,
    fiveHourPct: formatPct(chosen.raw),
    fiveHourResetMs: chosen.resetMs,
    model: chosen.key,
    modelLabel: chosen.label,
    isGemini: (chosen.model + ' ' + chosen.label).toLowerCase().includes('gemini'),
    models,
    modelFallback: Boolean(wanted && !explicit),
  };
}

export function extractLiveQuotaSummary(data, nowMs = Date.now()) {
  const groups = data?.response?.groups || data?.groups;
  if (!Array.isArray(groups) || !groups.length) return null;

  const parseFraction = (bucket) => {
    const raw =
      bucket?.remaining?.case === 'remainingFraction'
        ? bucket.remaining.value
        : bucket?.remainingFraction;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 && n <= 1 ? n : null;
  };

  let geminiWeekly = null;
  let gemini5h = null;
  let thirdWeekly = null;
  let third5h = null;
  const models = [];

  for (const group of groups) {
    if (!group || typeof group !== 'object') continue;
    const gName = String(group.displayName || group.name || '').trim();
    const isGeminiGroup = /gemini/i.test(gName);
    const buckets = Array.isArray(group.buckets) ? group.buckets : [];
    for (const bucket of buckets) {
      if (!bucket || typeof bucket !== 'object') continue;
      const frac = parseFraction(bucket);
      if (frac == null) continue;
      const raw = Number((frac * 100).toFixed(6));
      const bId = String(bucket.bucketId || bucket.id || '').trim().toLowerCase();
      const win = String(bucket.window || '').trim().toLowerCase();
      const resetMs = asEpochMs(bucket.resetTime);
      const validResetMs = Number.isFinite(resetMs) && resetMs > nowMs ? resetMs : 0;
      const entry = {
        bucketId: bId,
        remainingRaw: raw,
        remainingPct: formatPct(raw),
        resetMs: validResetMs,
      };
      const isWeekly = win === 'weekly' || bId.includes('weekly');
      const is5h = win === '5h' || bId.includes('5h');
      const isGeminiBucket = bId.startsWith('gemini') || (isGeminiGroup && !bId.startsWith('3p'));
      if (isWeekly) {
        if (isGeminiBucket) {
          if (!geminiWeekly) geminiWeekly = entry;
        } else if (!thirdWeekly) {
          thirdWeekly = entry;
        }
      } else if (is5h) {
        models.push({
          id: bId || gName || '5h',
          label: gName || bId || '模型组',
          remainingPct: entry.remainingPct,
          resetMs: validResetMs,
        });
        if (isGeminiBucket) {
          if (!gemini5h) gemini5h = entry;
        } else if (!third5h) {
          third5h = entry;
        }
      }
    }
  }
  if (!geminiWeekly && !gemini5h && !thirdWeekly && !third5h) return null;
  return { geminiWeekly, gemini5h, thirdWeekly, third5h, models };
}

export function extractLiveWeekly(data, nowMs = Date.now()) {
  const configs =
    data?.userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
  if (!Array.isArray(configs)) return { gemini: null, thirdParty: null };

  let gemini = null;
  let thirdParty = null;
  for (const config of configs) {
    const info = config?.quotaInfo;
    if (!info || info.remainingFraction == null) continue;
    const fraction = Number(info.remainingFraction);
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) continue;
    const resetMs = asEpochMs(info.resetTime);
    if (!Number.isFinite(resetMs) || resetMs <= nowMs) continue;
    // Weekly windows reset strictly beyond the 5h horizon.
    if (resetMs - nowMs <= FIVE_HOUR_WINDOW_MAX_MS) continue;
    const model = String(config?.modelOrAlias?.model || config?.model || config?.id || '').trim();
    const label = String(config?.label || config?.displayName || config?.modelOrAlias?.displayName || model || '').trim();
    const name = (model + ' ' + label).toLowerCase();
    if (/image|imagen|embedding/.test(name)) continue;
    const raw = Number((fraction * 100).toFixed(6));
    const entry = { remainingRaw: raw, remainingPct: formatPct(raw), resetMs };
    if (name.includes('gemini')) {
      if (!gemini) gemini = entry;
    } else if (/claude|opus|sonnet|haiku|gpt|openai|anthropic/i.test(name)) {
      if (!thirdParty) thirdParty = entry;
    }
  }
  return { gemini, thirdParty };
}

export const __test = { asEpochMs, DAY_MS };
