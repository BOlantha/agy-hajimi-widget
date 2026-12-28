import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getRuntimeDiagnostics,
  nextTickDelay,
  reportError,
} from '../sidecars/widget/main.mjs';

test('idle polling backs off while active/recent events keep the fast cadence', () => {
  const active = { tracker: { hasActiveTurn: () => true }, lastEventAt: 0 };
  assert.equal(nextTickDelay(active, 100_000), 800);
  const idle = { tracker: { hasActiveTurn: () => false }, lastEventAt: 0 };
  assert.equal(nextTickDelay(idle, 100_000), 1800);
  idle.lastEventAt = 100_000;
  assert.equal(nextTickDelay(idle, 110_000), 800);
  assert.equal(nextTickDelay(idle, 115_001), 1800);
  assert.equal(nextTickDelay(null, 100_000), 1800);
});

test('recent sidecar errors are kept in a bounded deduplicated diagnostics ring', () => {
  const before = getRuntimeDiagnostics();
  reportError('unit-test-scope', new Error('unit test failure user@example.com'));
  reportError('unit-test-scope', new Error('unit test failure user@example.com'));
  const after = getRuntimeDiagnostics();
  const found = after.recentErrors.filter((item) => item.scope === 'unit-test-scope');
  assert.equal(found.length, 1);
  assert.equal(found[0].count >= 2, true);
  assert.equal(found[0].message, 'unit test failure us***@example.com');
  assert.ok(after.recentErrors.length <= 12);
  assert.ok(Array.isArray(after.recentErrors));
  assert.equal(typeof after.lastTickMs, 'number');
  assert.ok(before.recentErrors.length <= 12);
});
