import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  augmentRecordsWithObservations,
  buildSimpleWindowQuota,
  buildWeeklyQuota,
  extractLiveFiveHour,
  extractLiveQuotaSummary,
  extractLiveWeekly,
  formatPct,
  getFiveHourFallback,
  listQuotaAccounts,
} from './quota.mjs';

const LS_TIMEOUT_MS = 1500;
const IDLE_QUOTA_REFRESH_MS = 15_000;
const ACTIVE_QUOTA_REFRESH_MS = 2_000;
const WEEKLY_STALE_MS = 2 * 60 * 60 * 1000;
const FIVE_HOUR_STALE_MS = 10 * 60 * 1000;

export function quotaRefreshInterval(hasActiveTurn) {
  return hasActiveTurn ? ACTIVE_QUOTA_REFRESH_MS : IDLE_QUOTA_REFRESH_MS;
}

export async function getQuotaInfo(options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const preferredAccount =
    typeof options.preferredAccount === 'string' && options.preferredAccount
      ? options.preferredAccount
      : 'auto';
  const preferredModel =
    typeof options.preferredModel === 'string' && options.preferredModel
      ? options.preferredModel
      : 'auto';

  const out = {
    remainingPct: '--%',
    remainingRaw: null,
    usedTodayPct: '--%',
    usedTodayRaw: null,
    daily7: [],
    weeklySampledAt: null,
    weeklyResetMs: 0,
    weeklySource: 'none',
    fiveHourPct: '--%',
    fiveHourRaw: null,
    fiveHourResetMs: 0,
    fiveHourSource: 'none',
    fiveHourSampledAt: null,
    account: '',
    accountLabel: '',
    requestedAccount: preferredAccount,
    accountFallback: false,
    activeAccount: '',
    fiveHourAccount: '',
    model: '',
    modelLabel: '',
    requestedModel: preferredModel,
    modelFallback: false,
    models: [],
    accounts: [],
    thirdParty: null,
    liveError: '',
    warnings: [],
    freshness: {
      weeklyAgeMs: null,
      weeklyStale: false,
      fiveHourAgeMs: null,
      fiveHourStale: true,
    },
  };

  let records = [];
  try {
    const qFile =
      options.samplesPath ||
      path.join(
        os.homedir(),
        '.gemini',
        'antigravity',
        'plugin_data',
        'hajimi-widget',
        'quota-samples.json'
      );
    if (fs.existsSync(qFile)) {
      const loaded = JSON.parse(fs.readFileSync(qFile, 'utf8'));
      if (Array.isArray(loaded)) records = loaded;
    }
  } catch {}

  const augmented = augmentRecordsWithObservations(
    records,
    options.observations || []
  );
  out.accounts = listQuotaAccounts(augmented);

  const autoWeekly = buildWeeklyQuota(augmented, nowMs, 'auto');
  const activeAccount = autoWeekly?.account ?? out.accounts[0]?.id ?? '';
  out.activeAccount = activeAccount;

  const weekly = buildWeeklyQuota(augmented, nowMs, preferredAccount);
  if (weekly) {
    out.remainingRaw = weekly.remainingRaw;
    out.remainingPct = weekly.remainingPct;
    out.usedTodayRaw = weekly.usedTodayRaw;
    out.usedTodayPct = weekly.usedTodayPct;
    out.daily7 = weekly.daily7;
    out.weeklySampledAt = weekly.sampledAt;
    out.weeklyResetMs = Number(weekly.resetTimeMs) || 0;
    out.weeklySource = 'sample';
    out.account = weekly.account;
    out.accountLabel = weekly.accountLabel;
    out.accountFallback = weekly.fallback;
  } else if (preferredAccount !== 'auto') {
    out.account = preferredAccount === 'default' ? '' : preferredAccount;
    out.accountLabel = out.account || '默认账号';
  }
  const third =
    buildSimpleWindowQuota(records, nowMs, '3p-weekly', preferredAccount) ||
    buildSimpleWindowQuota(augmented, nowMs, '3p-weekly', preferredAccount);
  if (third) {
    out.thirdParty = {
      window: '3p-weekly',
      remainingPct: third.remainingPct,
      remainingRaw: third.remainingRaw,
      sampledAt: third.sampledAt,
      account: third.account,
      accountLabel: third.accountLabel,
      fallback: third.fallback,
    };
  }

  const selectedAccount =
    preferredAccount === 'auto'
      ? weekly?.account ?? (activeAccount || 'auto')
      : preferredAccount === 'default'
        ? ''
        : preferredAccount;
  const canUseLive =
    preferredAccount === 'auto' || selectedAccount === activeAccount;
  out.fiveHourAccount = selectedAccount === 'auto' ? '' : selectedAccount;

  const sampleCached = getFiveHourFallback(records, nowMs, selectedAccount);
  // Any still-open gemini-5h sample beats a live bucket that only contains third-party
  // models — in auto mode those buckets must never be shown as the Gemini 5h window.
  const validSampleGemini = sampleCached && sampleCached.fiveHourResetMs > nowMs ? sampleCached : null;
  const cached =
    validSampleGemini ||
    getFiveHourFallback(augmented, nowMs, selectedAccount);
  if (cached) {
    out.fiveHourRaw = cached.fiveHourRaw;
    out.fiveHourPct = cached.fiveHourPct;
    out.fiveHourResetMs = cached.fiveHourResetMs;
    out.fiveHourSampledAt = cached.sampledAt;
    out.fiveHourSource = 'cache';
    out.fiveHourAccount = cached.account;
  }

  if (canUseLive) {
    try {
      const rawAddr = String(env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387').trim();
      const baseUrl = /^https?:\/\//i.test(rawAddr) ? rawAddr.replace(/\/+$/, '') : `http://${rawAddr}`;
      const headers = { 'Content-Type': 'application/json' };
      if (env.ANTIGRAVITY_CSRF_TOKEN) {
        headers['x-codeium-csrf-token'] = env.ANTIGRAVITY_CSRF_TOKEN;
      }
      const mkSignal = () =>
        typeof AbortSignal !== 'undefined' &&
        typeof AbortSignal.timeout === 'function'
          ? AbortSignal.timeout(LS_TIMEOUT_MS)
          : undefined;
      const isAutoModel = !preferredModel || preferredModel === 'auto';

      let summary = null;
      let userStatusData = null;
      let summaryHttpError = '';

      // Primary RPC: RetrieveUserQuotaSummary returns authoritative independent
      // buckets (gemini-weekly, gemini-5h, 3p-weekly, 3p-5h) in one request.
      if (isAutoModel) {
        const sRes = await fetchImpl(
          `${baseUrl}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`,
          { method: 'POST', headers, body: '{}', signal: mkSignal() }
        );
        if (sRes && sRes.ok === false) {
          summaryHttpError = 'LS HTTP ' + sRes.status;
        } else {
          const sData = await sRes.json();
          summary = extractLiveQuotaSummary(sData, nowMs);
          if (!summary && sData?.userStatus) userStatusData = sData;
        }
      }

      if (summary) {
        if (summary.geminiWeekly) {
          const liveWeeklyObs = [
            ...(options.observations || []),
            {
              atMs: nowMs,
              account: activeAccount || '',
              weeklyFraction: summary.geminiWeekly.remainingRaw / 100,
              source: 'live',
            },
          ];
          const recomputed = buildWeeklyQuota(
            augmentRecordsWithObservations(records, liveWeeklyObs),
            nowMs,
            preferredAccount
          );
          out.remainingRaw = summary.geminiWeekly.remainingRaw;
          out.remainingPct = summary.geminiWeekly.remainingPct;
          out.weeklySampledAt = nowMs;
          out.weeklyResetMs = Number(summary.geminiWeekly.resetMs) || 0;
          out.weeklySource = 'live';
          if (recomputed) {
            out.usedTodayRaw = recomputed.usedTodayRaw;
            out.usedTodayPct = recomputed.usedTodayPct;
            out.daily7 = recomputed.daily7;
          } else {
            out.usedTodayRaw = 0;
            out.usedTodayPct = '0.0%';
          }
        }
        if (summary.thirdWeekly) {
          out.thirdParty = {
            window: '3p-weekly',
            remainingPct: summary.thirdWeekly.remainingPct,
            remainingRaw: summary.thirdWeekly.remainingRaw,
            resetMs: Number(summary.thirdWeekly.resetMs) || 0,
            sampledAt: nowMs,
            account: activeAccount || '',
            accountLabel: activeAccount || '默认账号',
            fallback: false,
          };
        }
        if (summary.models.length) out.models = summary.models;
        if (summary.gemini5h) {
          out.fiveHourRaw = summary.gemini5h.remainingRaw;
          out.fiveHourPct = summary.gemini5h.remainingPct;
          out.fiveHourResetMs = summary.gemini5h.resetMs;
          out.fiveHourSource = 'live';
          out.fiveHourSampledAt = nowMs;
          out.model = 'gemini-5h';
          out.modelLabel = 'Gemini Models';
          if (!out.fiveHourAccount && activeAccount) out.fiveHourAccount = activeAccount;
        }
      } else {
        if (!userStatusData) {
          const res = await fetchImpl(
            `${baseUrl}/exa.language_server_pb.LanguageServerService/GetUserStatus`,
            { method: 'POST', headers, body: '{}', signal: mkSignal() }
          );
          if (res && res.ok === false) throw new Error('LS HTTP ' + res.status);
          userStatusData = await res.json();
        }
        const liveWeekly = extractLiveWeekly(userStatusData, nowMs);
        if (liveWeekly.gemini && (out.remainingRaw == null || (out.weeklySampledAt != null && nowMs - out.weeklySampledAt > 10 * 1000))) {
          const prevRaw = out.remainingRaw;
          out.remainingRaw = liveWeekly.gemini.remainingRaw;
          out.remainingPct = liveWeekly.gemini.remainingPct;
          out.weeklySampledAt = nowMs;
          out.weeklyResetMs = Number(liveWeekly.gemini.resetMs) || 0;
          out.weeklySource = 'live';
          if (prevRaw == null) {
            out.usedTodayRaw = 0;
            out.usedTodayPct = '0.0%';
          }
        }
        if (liveWeekly.thirdParty && !out.thirdParty) {
          out.thirdParty = {
            window: '3p-weekly',
            remainingPct: liveWeekly.thirdParty.remainingPct,
            remainingRaw: liveWeekly.thirdParty.remainingRaw,
            resetMs: Number(liveWeekly.thirdParty.resetMs) || 0,
            sampledAt: nowMs,
            account: activeAccount || '',
            accountLabel: activeAccount || '默认账号',
            fallback: false,
          };
        }
        const live = extractLiveFiveHour(userStatusData, nowMs, preferredModel);
        if (live) {
          out.models = live.models;
          out.modelFallback = live.modelFallback;
          if (isAutoModel && !live.isGemini) {
            if (validSampleGemini) {
              out.fiveHourRaw = validSampleGemini.fiveHourRaw;
              out.fiveHourPct = validSampleGemini.fiveHourPct;
              out.fiveHourResetMs = validSampleGemini.fiveHourResetMs;
              out.fiveHourSource = 'cache';
              out.fiveHourSampledAt = validSampleGemini.sampledAt;
              out.fiveHourAccount = validSampleGemini.account;
            }
          } else {
            out.fiveHourRaw = live.fiveHourRaw;
            out.fiveHourPct = live.fiveHourPct;
            out.fiveHourResetMs = live.fiveHourResetMs;
            out.fiveHourSource = 'live';
            out.fiveHourSampledAt = nowMs;
            out.model = live.model;
            out.modelLabel = live.modelLabel;
            if (!out.fiveHourAccount && activeAccount) out.fiveHourAccount = activeAccount;
          }
        } else if (summaryHttpError) {
          out.liveError = summaryHttpError;
        } else {
          out.liveError = '无有效 5h 实时窗口';
        }
      }
    } catch (error) {
      out.liveError = String(error?.message || error || '实时额度读取失败').slice(0, 160);
    }
  }

  out.fiveHourPct = formatPct(out.fiveHourRaw);
  const weeklyAgeMs =
    out.weeklySampledAt == null ? null : Math.max(0, nowMs - out.weeklySampledAt);
  const fiveAgeMs =
    out.fiveHourSampledAt == null ? null : Math.max(0, nowMs - out.fiveHourSampledAt);
  out.freshness = {
    checkedAt: nowMs,
    weeklyAgeMs,
    weeklyStale: weeklyAgeMs != null && weeklyAgeMs > WEEKLY_STALE_MS,
    fiveHourAgeMs: fiveAgeMs,
    fiveHourStale:
      out.fiveHourSource === 'none' ||
      (fiveAgeMs != null && fiveAgeMs > FIVE_HOUR_STALE_MS),
    thirdPartyAgeMs:
      out.thirdParty?.sampledAt == null ? null : Math.max(0, nowMs - out.thirdParty.sampledAt),
  };

  if (out.remainingRaw == null) out.warnings.push('暂无周额度采样');
  if (weeklyAgeMs != null && out.freshness.weeklyStale) {
    out.warnings.push('周额度样本较旧');
  }
  if (out.accountFallback) out.warnings.push('所选账号暂无样本，已回退到最新账号');
  if (out.fiveHourSource === 'none') {
    out.warnings.push('5h 额度暂无有效数据');
  } else if (out.fiveHourSource === 'cache') {
    out.warnings.push('5h 额度来自缓存');
  }
  if (
    preferredAccount !== 'auto' &&
    preferredAccount !== 'default' &&
    selectedAccount !== activeAccount
  ) {
    out.warnings.push('所选账号不是当前登录账号，5h 仅使用该账号缓存');
  }
  if (out.modelFallback) out.warnings.push('所选模型无有效窗口，已回退到自动选择');
  if (out.liveError) out.warnings.push('5h 实时：' + out.liveError);

  return out;
}

export function observationFromQuota(quota, atMs = Date.now()) {
  if (!quota) return null;
  const weeklyFraction =
    typeof quota.remainingRaw === 'number' ? quota.remainingRaw / 100 : null;
  const fiveHourFraction =
    typeof quota.fiveHourRaw === 'number' ? quota.fiveHourRaw / 100 : null;
  const resetMs = Number(quota.fiveHourResetMs) || 0;
  const thirdFraction =
    typeof quota.thirdParty?.remainingRaw === 'number'
      ? quota.thirdParty.remainingRaw / 100
      : null;
  const modelStr = String(quota.modelLabel || quota.model || '').toLowerCase();
  const isNonGeminiModel = Boolean(modelStr) && !modelStr.includes('gemini');
  const validFiveHour =
    !isNonGeminiModel &&
    fiveHourFraction != null &&
    resetMs > atMs &&
    resetMs - atMs <= 6 * 60 * 60 * 1000;
  if (weeklyFraction == null && !validFiveHour && thirdFraction == null) return null;
  return {
    atMs,
    account: quota.fiveHourAccount || quota.account || '',
    model: quota.model || '',
    weeklyFraction,
    fiveHourFraction: validFiveHour ? fiveHourFraction : null,
    fiveHourResetMs: validFiveHour ? resetMs : 0,
    thirdPartyFraction: thirdFraction,
    source: quota.fiveHourSource || quota.weeklySource || 'none',
  };
}
