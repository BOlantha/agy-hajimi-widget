function createTurnMeter(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const defaultTtlSec =
    typeof options.defaultTtlSec === 'number' ? options.defaultTtlSec : 4.5;
  const RESET_JUMP = 0.5;
  const MIN_USAGE = 0.01;

  let baseline5h = null;
  let baselineResetMs = 0;
  let turnActive = false;
  let rolledInTurn = false;
  let summaryUntil = 0;
  let lastResult = {
    spentNum: null,
    spentText: '',
    recordSpent: null,
    spendKnown: false,
    label: '本轮已完成 · 5h 剩余',
    pinned: false,
    ttlMs: defaultTtlSec * 1000,
  };

  function cur5(q) {
    return q && typeof q.fiveHourRaw === 'number' && Number.isFinite(q.fiveHourRaw)
      ? q.fiveHourRaw
      : null;
  }

  function curReset(q) {
    const value = Number(q?.fiveHourResetMs);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function isNewWindow(resetMs) {
    return Boolean(resetMs && baselineResetMs && resetMs - baselineResetMs > 1000);
  }

  function adoptBaseline(cur, resetMs) {
    baseline5h = cur;
    if (resetMs) baselineResetMs = resetMs;
  }

  function beginTurn(q) {
    const cur = cur5(q);
    const resetMs = curReset(q);
    turnActive = true;
    rolledInTurn = false;
    baseline5h = cur;
    baselineResetMs = resetMs;
    return { baseline: baseline5h, resetMs: baselineResetMs };
  }

  function observe(q) {
    const cur = cur5(q);
    if (cur === null) return;
    const resetMs = curReset(q);
    if (turnActive) {
      if (baseline5h === null) {
        adoptBaseline(cur, resetMs);
        return;
      }
      if (
        isNewWindow(resetMs) ||
        cur - baseline5h >= RESET_JUMP
      ) {
        // Remember that the window changed during this turn. Telemetry must
        // not erase that fact before complete() gets to judge the turn.
        rolledInTurn = true;
        adoptBaseline(cur, resetMs);
      }
      return;
    }
    if (baseline5h === null) {
      adoptBaseline(cur, resetMs);
    } else if (isNewWindow(resetMs)) {
      adoptBaseline(cur, resetMs);
    } else if (cur - baseline5h >= RESET_JUMP) {
      // A window reset / large top-up while idle: start a fresh baseline.
      adoptBaseline(cur, resetMs);
    }
  }

  function complete(q, ttlSec) {
    const cur = cur5(q);
    const resetMs = curReset(q);
    const rolledWindow =
      rolledInTurn ||
      isNewWindow(resetMs) ||
      (cur !== null &&
        baseline5h !== null &&
        cur - baseline5h >= RESET_JUMP);
    let spentNum = null;
    let label = '本轮已完成 · 5h 剩余';

    if (rolledWindow) {
      label = '5h 已重置 · 当前剩余';
    } else if (cur !== null && baseline5h !== null) {
      const diff = baseline5h - cur;
      if (diff >= MIN_USAGE) {
        spentNum = Math.min(100, Math.round(diff * 10000) / 10000);
        label = '本次 5h 额度花费';
      } else if (diff <= -RESET_JUMP) {
        label = '5h 已重置 · 当前剩余';
      }
    }

    // The next turn starts from what is actually left after this turn.
    if (cur !== null) baseline5h = cur;
    if (resetMs) baselineResetMs = resetMs;
    turnActive = false;
    rolledInTurn = false;

    const rawTtl = Number(ttlSec);
    const ttl =
      rawTtl === 0
        ? 0
        : Number.isFinite(rawTtl) && rawTtl > 0
          ? rawTtl
          : defaultTtlSec;
    const ttlMs = ttl * 1000;
    lastResult = {
      spentNum,
      spentText: spentNum === null ? '' : '-' + spentNum.toFixed(2) + '%',
      recordSpent: spentNum === null ? null : '-' + spentNum.toFixed(2) + '%',
      spendKnown: spentNum !== null,
      label,
      pinned: ttl === 0,
      ttlMs,
    };
    summaryUntil = ttl === 0 ? Infinity : now() + ttlMs;
    return lastResult;
  }

  function view(q) {
    observe(q);
    if (now() < summaryUntil) {
      return {
        inSummary: true,
        title: lastResult.label,
        big:
          lastResult.spendKnown && lastResult.spentText
            ? lastResult.spentText
            : q?.fiveHourPct || '--%',
        sub: '周剩余 ' + (q?.remainingPct || '--%'),
      };
    }
    return {
      inSummary: false,
      title: 'Gemini 周额度',
      big: q?.remainingPct || '--%',
      sub: '今日已用 ' + (q?.usedTodayPct || '--%'),
    };
  }

  function dismiss() {
    summaryUntil = 0;
  }

  return {
    beginTurn,
    observe,
    complete,
    view,
    dismiss,
    getBaseline: () => baseline5h,
    getSummaryUntil: () => summaryUntil,
  };
}

export { createTurnMeter };
