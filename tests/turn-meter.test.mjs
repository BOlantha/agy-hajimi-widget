import assert from 'node:assert/strict';
import test from 'node:test';
import { createTurnMeter } from '../sidecars/widget/turn-meter.mjs';

function q(fiveHourRaw, remaining = 50) {
  return {
    fiveHourRaw,
    fiveHourPct: fiveHourRaw.toFixed(1) + '%',
    remainingRaw: remaining,
    remainingPct: remaining.toFixed(1) + '%',
    usedTodayPct: '12.3%',
  };
}

test('turn spend is measured against the baseline, not the last poll', () => {
  let now = 1_000_000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(80));
  now += 1000;
  meter.observe(q(79.9)); // live telemetry during the turn must not move the baseline
  now += 5000;
  meter.observe(q(79.6));
  assert.equal(meter.getBaseline(), 80);

  const result = meter.complete(q(79.6), 4.5);
  assert.equal(result.spentNum, 0.4);
  assert.equal(result.spentText, '-0.40%');
  assert.equal(result.recordSpent, '-0.40%');
  assert.equal(result.spendKnown, true);
  assert.equal(meter.getBaseline(), 79.6);

  const view = meter.view(q(79.6));
  assert.equal(view.inSummary, true);
  assert.equal(view.title, '本次 5h 额度花费');
  assert.equal(view.big, '-0.40%');
  assert.equal(view.sub, '周剩余 50.0%');
});

test('auto-close zero keeps the summary visible until dismissed', () => {
  let now = 1_000_000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(80));
  const result = meter.complete(q(70), 0);
  assert.equal(result.pinned, true);
  now += 24 * 3600 * 1000;
  const view = meter.view(q(70));
  assert.equal(view.inSummary, true);
  assert.equal(view.big, '-10.00%');
  meter.dismiss();
  assert.equal(meter.view(q(70)).title, 'Gemini 周额度');
});

test('summary expires after positive TTL', () => {
  let now = 1_000_000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(80));
  meter.complete(q(75), 2);
  now += 1999;
  assert.equal(meter.view(q(75)).inSummary, true);
  now += 1;
  const view = meter.view(q(75));
  assert.equal(view.inSummary, false);
  assert.equal(view.title, 'Gemini 周额度');
  assert.equal(view.big, '50.0%');
});

test('quota reset during a turn is reported without inventing consumption', () => {
  let now = 1_000_000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(25));
  const result = meter.complete(q(100), 5);
  assert.equal(result.spendKnown, false);
  assert.equal(result.spentNum, null);
  assert.equal(result.label, '5h 已重置 · 当前剩余');
  assert.equal(meter.view(q(100)).big, '100.0%');
  assert.equal(meter.getBaseline(), 100);
});

test('tiny noise and missing baseline never produce a fake spent record', () => {
  const noBaseline = createTurnMeter({ now: () => 1000 });
  let pending = noBaseline.complete(q(99.5), 5);
  assert.equal(pending.spendKnown, false);
  assert.equal(pending.recordSpent, null);

  let now = 5000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(80));
  now += 1000;
  pending = meter.complete(q(79.999), 5);
  assert.equal(pending.spendKnown, false);
  assert.equal(pending.label, '本轮已完成 · 5h 剩余');
});

test('a rise while observing rearms the baseline for the next turn', () => {
  let now = 1000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(30));
  meter.observe(q(100));
  assert.equal(meter.getBaseline(), 100);
  const result = meter.complete(q(99.5), 5);
  assert.equal(result.spentText, '-0.50%');
});

test('a changed 5h reset window is detected even if the new fraction is below the old baseline', () => {
  let now = 1000;
  const meter = createTurnMeter({ now: () => now });
  const oldWindow = { ...q(95), fiveHourResetMs: now + 3600_000 };
  const newWindow = { ...q(90), fiveHourResetMs: now + 5 * 3600_000 };
  meter.observe(oldWindow);
  const result = meter.complete(newWindow, 5);
  assert.equal(result.spendKnown, false);
  assert.equal(result.spentNum, null);
  assert.equal(result.label, '5h 已重置 · 当前剩余');
  assert.equal(meter.view(newWindow).big, '90.0%');
  assert.equal(meter.getBaseline(), 90);
});

test('reset observed during a turn is not erased by telemetry before completion', () => {
  let now = 1000;
  const meter = createTurnMeter({ now: () => now });
  const oldWindow = { ...q(80), fiveHourResetMs: now + 3600_000 };
  const newWindow = { ...q(90), fiveHourResetMs: now + 5 * 3600_000 };
  meter.beginTurn(oldWindow);
  meter.observe(newWindow); // the 1s telemetry tick runs before the turn finishes
  const result = meter.complete(newWindow, 5);
  assert.equal(result.spendKnown, false);
  assert.equal(result.spentNum, null);
  assert.equal(result.label, '5h 已重置 · 当前剩余');
  assert.equal(meter.view(newWindow).big, '90.0%');
  assert.equal(meter.getBaseline(), 90);

  const nextTurn = meter.beginTurn(newWindow);
  assert.equal(nextTurn.baseline, 90);
  const nextResult = meter.complete({ ...q(89.5), fiveHourResetMs: newWindow.fiveHourResetMs }, 5);
  assert.equal(nextResult.spentText, '-0.50%');
});

test('beginTurn anchors at turn start so an idle drop is not charged to the next turn', () => {
  let now = 1000;
  const meter = createTurnMeter({ now: () => now });
  meter.observe(q(80));
  meter.observe(q(75)); // another device / idle consumption before this turn
  const anchored = meter.beginTurn(q(75));
  assert.equal(anchored.baseline, 75);
  const result = meter.complete(q(74.5), 5);
  assert.equal(result.spentText, '-0.50%');
});
