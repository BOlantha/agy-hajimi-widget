import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { StateStore } from '../sidecars/widget/state-store.mjs';

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8v9sAAAAASUVORK5CYII=';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-state-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('new store creates incremental layout and patches only settings', (t) => {
  const dir = tempDir(t);
  const store = new StateStore({ dataDir: dir, now: () => 1000 });
  assert.equal(store.rev, 0);
  assert.equal(store.settings.width, 196);

  const results = store.applyOps([
    { id: 'a', type: 'settings.patch', changes: { width: 220, bogus: true } },
    { id: 'b', type: 'records.add', record: { ts: 50, spent5h: '-0.50%', spendKnown: true, remWeekly: '65%', rem5h: '70%', sessionId: 's1', tokens: { input: 10, cache: 4, output: 3, total: 17 } } },
    { id: 'c', type: 'resources.add', resource: { id: 'r_demo', name: 'Demo', dataUri: TINY_PNG, kind: 'role' } },
    { id: 'd', type: 'nope' },
  ]);
  assert.deepEqual(results.map((r) => r.ok), [true, true, true, false]);
  assert.equal(store.settings.width, 220);
  assert.equal('bogus' in store.settings, false);
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].tokens.total, 17);
  assert.equal(store.resources.length, 1);
  assert.ok(store.rev >= 3);

  const settings = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  assert.equal(settings.width, 220);
  assert.equal(fs.readFileSync(path.join(dir, 'records.jsonl'), 'utf8').trim().split('\n').length, 1);
  assert.equal(
    fs.readFileSync(path.join(dir, 'resources', 'r_demo.bin')).toString('base64'),
    TINY_PNG.split(',')[1]
  );
  assert.equal(
    store.readResourceDataUri('r_demo'),
    TINY_PNG
  );

  const reloaded = new StateStore({ dataDir: dir });
  assert.equal(reloaded.settings.width, 220);
  assert.equal(reloaded.records.length, 1);
  assert.equal(reloaded.records[0].sessionId, 's1');
  assert.equal(reloaded.resources[0].mime, 'image/png');
  assert.equal(reloaded.rev, store.rev);
});

test('records are appended incrementally and cleared by truncation', (t) => {
  const dir = tempDir(t);
  const store = new StateStore({ dataDir: dir });
  const first = { ts: 1, spent5h: null, spendKnown: false, remWeekly: '--%', rem5h: '--%' };
  store.applyOps([{ id: '1', type: 'records.add', record: first }]);
  const size1 = fs.statSync(path.join(dir, 'records.jsonl')).size;
  store.applyOps([{ id: '2', type: 'records.add', record: { ...first, ts: 2 } }]);
  const size2 = fs.statSync(path.join(dir, 'records.jsonl')).size;
  assert.ok(size2 > size1);
  assert.deepEqual(store.records.map((r) => r.ts), [2, 1]);

  store.applyOps([{ id: '3', type: 'records.clear' }]);
  assert.equal(store.records.length, 0);
  assert.equal(fs.readFileSync(path.join(dir, 'records.jsonl'), 'utf8'), '');
});

test('resources can be deleted and invalid/traversal ids are rejected', (t) => {
  const dir = tempDir(t);
  const store = new StateStore({ dataDir: dir });
  assert.equal(store.addResource({ id: '../evil', name: 'x', dataUri: TINY_PNG }).ok, false);
  assert.equal(store.addResource({ id: 'r_ok', name: 'ok', dataUri: 'data:text/html;base64,QQ==' }).ok, false);
  assert.equal(store.addResource({ id: 'r_ok', name: 'ok', dataUri: TINY_PNG }).ok, true);
  assert.equal(store.applyOps([{ id: 'del', type: 'resources.delete', resourceId: 'r_ok' }])[0].ok, true);
  assert.equal(store.resources.length, 0);
  assert.equal(fs.existsSync(path.join(dir, 'resources', 'r_ok.bin')), false);
});

test('legacy snapshot storage.json is migrated into settings, jsonl records and binary resources', (t) => {
  const dir = tempDir(t);
  const legacy = {
    version: 1,
    rev: 7,
    updatedAt: new Date().toISOString(),
    settings: JSON.stringify({ width: 234, quotes: ['hello'] }),
    records: JSON.stringify([{ ts: 100, spent5h: '-1.00%', spendKnown: true, remWeekly: '80%', rem5h: '90%' }]),
    resources: JSON.stringify({ roles: [{ id: 'r_old', name: 'Old', uri: TINY_PNG }], gifs: [] }),
  };
  fs.writeFileSync(path.join(dir, 'storage.json'), JSON.stringify(legacy), 'utf8');
  const store = new StateStore({ dataDir: dir });
  assert.equal(store.migratedLegacy, true);
  assert.equal(store.rev, 7);
  assert.equal(store.settings.width, 234);
  assert.equal(store.records[0].ts, 100);
  assert.equal(store.resources[0].id, 'r_old');
  assert.equal(store.readResourceDataUri('r_old'), TINY_PNG);
  assert.equal(fs.existsSync(path.join(dir, 'storage.json')), true, 'legacy backup remains intact');
  assert.equal(fs.existsSync(path.join(dir, 'settings.json')), true);

  // A second load must use the new layout, not migrate again.
  store.applySettingsPatch({ width: 250 });
  const reloaded = new StateStore({ dataDir: dir });
  assert.equal(reloaded.settings.width, 250);
  assert.equal(reloaded.migratedLegacy, false);
  assert.equal(reloaded.records.length, 1);
});

test('observations are appended, bounded and reloadable', (t) => {
  const dir = tempDir(t);
  const store = new StateStore({ dataDir: dir });
  assert.equal(store.appendObservation({ atMs: 1000, account: 'a', weeklyFraction: 0.5 }), true);
  assert.equal(store.appendObservation({ atMs: 2000, account: 'a', weeklyFraction: 0.4, fiveHourFraction: 0.7, fiveHourResetMs: 9999, source: 'live' }), true);
  assert.equal(store.appendObservation({ atMs: 'bad' }), false);
  const reloaded = new StateStore({ dataDir: dir });
  assert.equal(reloaded.observations.length, 2);
  assert.equal(reloaded.observations[1].weeklyFraction, 0.4);
  assert.equal(reloaded.observations[1].source, 'live');
});

test('record operations are idempotent across retries and missing resource delete succeeds', (t) => {
  const dir = tempDir(t);
  const store = new StateStore({ dataDir: dir });
  const rec = { ts: 1, opId: 'op-1', tokens: { input: 1, output: 2, total: 3 } };
  store.addRecord(rec);
  const rev = store.rev;
  store.addRecord(rec);
  assert.equal(store.records.length, 1);
  assert.equal(store.rev, rev);
  assert.deepEqual(store.applyOps([{ id: 'del', type: 'resources.delete', resourceId: 'nope' }]), [{ id: 'del', ok: true }]);
});
