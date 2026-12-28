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
  const now = Date.now();
  const first = { ts: now, spent5h: null, spendKnown: false, remWeekly: '--%', rem5h: '--%' };
  store.applyOps([{ id: '1', type: 'records.add', record: first }]);
  const size1 = fs.statSync(path.join(dir, 'records.jsonl')).size;
  store.applyOps([{ id: '2', type: 'records.add', record: { ...first, ts: now + 1 } }]);
  const size2 = fs.statSync(path.join(dir, 'records.jsonl')).size;
  assert.ok(size2 > size1);
  assert.deepEqual(store.records.map((r) => r.ts), [now + 1, now]);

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
  const rec = { ts: Date.now(), opId: 'op-1', tokens: { input: 1, output: 2, total: 3 } };
  store.addRecord(rec);
  const rev = store.rev;
  store.addRecord(rec);
  assert.equal(store.records.length, 1);
  assert.equal(store.rev, rev);
  assert.deepEqual(store.applyOps([{ id: 'del', type: 'resources.delete', resourceId: 'nope' }]), [{ id: 'del', ok: true }]);
});

test('turnKey makes multi-window records idempotent and per-model usage survives reload', (t) => {
  const dir = tempDir(t);
  const now = Date.now();
  const store = new StateStore({ dataDir: dir, now: () => now });
  const base = {
    ts: now,
    turnKey: 'session-a@1234@evt',
    model: 'model-final',
    modelUsage: {
      'model-a': { tokens: { input: 100, cache: 20, output: 10, total: 130 }, steps: 2 },
      'model-b': { tokens: { input: 40, cache: 0, output: 8, total: 48 }, steps: 1 },
    },
  };
  store.addRecord({ ...base, opId: 'window-1' });
  store.addRecord({ ...base, opId: 'window-2' });
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].opId, 'window-1');
  assert.equal(store.records[0].modelUsage['model-a'].tokens.total, 130);

  const reloaded = new StateStore({ dataDir: dir, now: () => now });
  assert.equal(reloaded.records.length, 1);
  assert.equal(reloaded.records[0].turnKey, base.turnKey);
  assert.equal(reloaded.records[0].modelUsage['model-b'].tokens.output, 8);
});

test('records compact at 2000 + slack, archive older overflow and enforce 90-day retention', (t) => {
  const dir = tempDir(t);
  const now = 200 * 24 * 60 * 60 * 1000;
  const store = new StateStore({ dataDir: dir, now: () => now });
  for (let i = 0; i < 2201; i += 1) {
    store.addRecord({
      ts: now - i * 1000,
      turnKey: 'turn-' + i,
      model: 'm',
      tokens: { input: 1, output: 1, total: 2 },
    });
  }
  assert.equal(store.records.length, 2000);
  assert.equal(store.records[0].turnKey, 'turn-2200');
  assert.equal(store.records.at(-1).turnKey, 'turn-201');
  const archiveLines = fs.readFileSync(path.join(dir, 'records-archive.jsonl'), 'utf8').trim().split('\n');
  assert.equal(archiveLines.length, 201);
  assert.equal(JSON.parse(archiveLines[0]).turnKey, 'turn-0');
  assert.equal(JSON.parse(archiveLines.at(-1)).turnKey, 'turn-200');
  const activeLines = fs.readFileSync(path.join(dir, 'records.jsonl'), 'utf8').trim().split('\n');
  assert.equal(activeLines.length, 2000);
  const reloaded = new StateStore({ dataDir: dir, now: () => now });
  assert.equal(reloaded.records.length, 2000);
  assert.equal(reloaded.records[0].turnKey, 'turn-2200');

  const oldDir = tempDir(t);
  const oldStore = new StateStore({ dataDir: oldDir, now: () => now });
  oldStore.addRecord({ ts: now - 91 * 24 * 60 * 60 * 1000, turnKey: 'expired', tokens: { total: 1 } });
  oldStore.addRecord({ ts: now - 1000, turnKey: 'fresh', tokens: { total: 1 } });
  assert.deepEqual(oldStore.records.map((r) => r.turnKey), ['fresh']);
  assert.equal(fs.readFileSync(path.join(oldDir, 'records-archive.jsonl'), 'utf8').includes('"expired"'), true);
});

test('audio and bubble image resources validate kind, delete and reload; observations keep 3p fraction', (t) => {
  const dir = tempDir(t);
  const store = new StateStore({ dataDir: dir });
  const wav = 'data:audio/wav;base64,AA==';
  assert.equal(store.addResource({ id: 'clip_test', name: 'Clip', kind: 'audio', dataUri: wav }).ok, true);
  assert.equal(store.readResourceDataUri('clip_test'), wav);
  assert.equal(store.addResource({ id: 'bubble_test', name: 'Bubble', kind: 'bubble', dataUri: TINY_PNG }).ok, true);
  assert.equal(store.addResource({ id: 'wrong_kind', name: 'Wrong', kind: 'role', dataUri: wav }).ok, false);
  assert.equal(store.addResource({ id: 'wrong_audio', name: 'Wrong', kind: 'audio', dataUri: TINY_PNG }).ok, false);
  assert.equal(store.resources.find((r) => r.id === 'clip_test').mime, 'audio/wav');
  assert.equal(store.resources.find((r) => r.id === 'bubble_test').kind, 'bubble');
  assert.equal(store.deleteResource('clip_test').ok, true);
  assert.equal(fs.existsSync(path.join(dir, 'resources', 'clip_test.bin')), false);
  assert.equal(store.appendObservation({ atMs: 5000, account: 'a@example.com', weeklyFraction: 0.5, thirdPartyFraction: 0.3 }), true);
  const reloaded = new StateStore({ dataDir: dir });
  assert.equal(reloaded.resources.length, 1);
  assert.equal(reloaded.resources[0].kind, 'bubble');
  assert.equal(reloaded.observations[0].thirdPartyFraction, 0.3);
});

test('settings/resources rotate .bak and recover corrupt JSON and missing binaries', (t) => {
  const dir = tempDir(t);
  const now = Date.now();
  const store = new StateStore({ dataDir: dir, now: () => now });
  store.applySettingsPatch({ width: 220 });
  store.applySettingsPatch({ width: 230 });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json.bak'), 'utf8')).width, 220);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).width, 230);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{broken', 'utf8');
  const recovered = new StateStore({ dataDir: dir, now: () => now });
  assert.equal(recovered.settings.width, 220);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).width, 220, 'main file is repaired from backup');

  store.addResource({ id: 'r_bak', name: 'v1', kind: 'role', dataUri: TINY_PNG });
  store.addResource({ id: 'r_bak', name: 'v2', kind: 'role', dataUri: TINY_PNG });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'resources.json.bak'), 'utf8')).items[0].name, 'v1');
  assert.equal(fs.existsSync(path.join(dir, 'resources', 'r_bak.bin.bak')), true);
  fs.writeFileSync(path.join(dir, 'resources.json'), '{broken', 'utf8');
  fs.unlinkSync(path.join(dir, 'resources', 'r_bak.bin'));
  const recoveredResources = new StateStore({ dataDir: dir, now: () => now });
  assert.equal(recoveredResources.resources.length, 1);
  assert.equal(recoveredResources.resources[0].name, 'v1');
  assert.equal(recoveredResources.resources[0].id, 'r_bak');
  assert.equal(fs.existsSync(path.join(dir, 'resources', 'r_bak.bin')), true, 'missing binary is restored from .bak');
  assert.equal(recoveredResources.readResourceDataUri('r_bak'), TINY_PNG);
});

test('archive query, archived turnKey dedupe and single-record correction with batch meta', (t) => {
  const dir = tempDir(t);
  const now = Date.now();
  fs.mkdirSync(dir, { recursive: true });
  const archive = [
    { ts: now - 10_000, turnKey: 'arch-old', model: 'm', tokens: { input: 10, output: 2, total: 12 } },
    { ts: now - 5_000, turnKey: 'arch-new', model: 'other', tokens: { input: 20, output: 4, total: 24 } },
  ];
  fs.writeFileSync(path.join(dir, 'records-archive.jsonl'), archive.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');
  const store = new StateStore({ dataDir: dir, now: () => now });
  assert.equal(store.archiveCount, 2);
  const duplicate = store.addRecord({ ts: now, turnKey: 'arch-new', tokens: { total: 1 } });
  assert.equal(duplicate.turnKey, 'arch-new');
  assert.equal(store.records.length, 0, 'archived turnKey must not be re-added as a new active record');
  assert.equal(store.rev, 0);

  const page = store.queryArchive({ limit: 1, offset: 0 });
  assert.equal(page.total, 2);
  assert.equal(page.matched, 2);
  assert.equal(page.archiveCount, 2);
  assert.equal(page.records.length, 1);
  assert.equal(page.records[0].turnKey, 'arch-new');
  assert.deepEqual(store.queryArchive({ model: 'm' }).records.map((r) => r.turnKey), ['arch-old']);
  assert.deepEqual(store.queryArchive({ text: '20' }).records.map((r) => r.turnKey), ['arch-new']);
  assert.deepEqual(store.queryArchive({ cutoff: now - 7_000 }).records.map((r) => r.turnKey), ['arch-new']);
  assert.equal(store.queryArchive({ limit: 1, offset: 1 }).records[0].turnKey, 'arch-old');

  const results = store.applyOps([
    { id: 's1', type: 'settings.patch', changes: { width: 220 } },
    { id: 'r1', type: 'records.add', record: { ts: now, turnKey: 'active-del', tokens: { input: 3, output: 1, total: 4 } } },
    { id: 's2', type: 'settings.patch', changes: { width: 230 } },
  ]);
  assert.deepEqual(results.map((r) => r.ok), [true, true, true]);
  assert.equal(store.rev, 3, 'three operations bump rev three times');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'store-meta.json'), 'utf8')).rev, 3, 'meta is written once after the batch');
  assert.equal(store.records.length, 1);

  assert.deepEqual(store.applyOps([{ id: 'del', type: 'records.delete', recordKey: 'active-del' }]), [{ id: 'del', ok: true }]);
  assert.equal(store.records.length, 0);
  assert.equal(store.rev, 4);
  store.addRecord({ ts: now, turnKey: 'active-del', tokens: { total: 1 } });
  assert.equal(store.records.length, 1, 'an active record that was corrected can be re-added/undone');
});

test('ledger summary aggregates active and archived records by day/month/model and exports archive JSONL', (t) => {
  const dir = tempDir(t);
  const now = new Date(2026, 11, 28, 12, 0, 0).getTime();
  fs.mkdirSync(dir, { recursive: true });
  const archive = [
    { ts: new Date(2026, 11, 20, 9, 0, 0).getTime(), turnKey: 'sum-a', model: 'm1', tokens: { input: 100, cache: 10, output: 20, total: 130 } },
    { ts: new Date(2026, 10, 5, 9, 0, 0).getTime(), turnKey: 'sum-b', model: 'm2', tokens: { input: 50, cache: 0, output: 5, total: 55 } },
  ];
  const archiveBody = archive.map((r) => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(path.join(dir, 'records-archive.jsonl'), archiveBody, 'utf8');
  const store = new StateStore({ dataDir: dir, now: () => now });
  store.addRecord({
    ts: new Date(2026, 11, 28, 10, 0, 0).getTime(),
    turnKey: 'sum-active',
    model: 'm1',
    modelUsage: {
      m1: { tokens: { input: 200, cache: 20, output: 40, total: 260 }, steps: 2 },
      m3: { tokens: { input: 30, cache: 0, output: 10, total: 40 }, steps: 1 },
    },
    tokens: { input: 230, cache: 20, output: 50, total: 300 },
  });
  const summary = store.summarizeLedger({});
  assert.equal(summary.totals.records, 3);
  assert.equal(summary.totals.tokens.total, 485);
  assert.equal(summary.byDay.length, 3);
  assert.equal(summary.byDay[0].key, '2026-12-28');
  assert.equal(summary.byDay[0].tokens.total, 300);
  assert.equal(summary.byMonth.length, 2);
  assert.equal(summary.byMonth[0].key, '2026-12');
  assert.equal(summary.byMonth[0].tokens.total, 430);
  assert.equal(summary.byModel.find((m) => m.model === 'm1').tokens.total, 390);
  assert.equal(summary.byModel.find((m) => m.model === 'm3').steps, 1);
  assert.equal(summary.totals.byModel.m1.total, 390);
  assert.equal(summary.totals.byModel.m2.total, 55);
  assert.equal(summary.byDay[0].byModel.m1.total, 260);
  assert.equal(summary.byDay[0].byModel.m3.total, 40);
  assert.equal(summary.byMonth[0].byModel.m1.total, 390);
  assert.equal(summary.byMonth[0].byModel.m3.total, 40);
  assert.equal(summary.history.days.length, 3, '365-day persisted table covers active and archived days');
  assert.equal(summary.history.days[0].key, '2026-12-28');
  assert.equal(summary.history.days[0].byModel.m3.total, 40);
  assert.ok(fs.existsSync(path.join(dir, 'daily-summary.json')));

  const filtered = store.summarizeLedger({ model: 'm2' });
  assert.equal(filtered.totals.records, 1);
  assert.equal(filtered.totals.tokens.total, 55);
  assert.equal(store.summarizeLedger({ cutoff: new Date(2026, 11, 15).getTime() }).totals.records, 2);
  assert.equal(store.summarizeLedger({ text: 'sum-active' }).totals.records, 0, 'text search does not match internal turnKey');

  const exported = store.exportArchive();
  assert.equal(exported.ok, true);
  assert.equal(exported.count, 2);
  assert.equal(exported.jsonl, archiveBody);
});

test('365-day daily summary persists across restarts, prunes old buckets and rebuilds after corrections', (t) => {
  const dir = tempDir(t);
  const now = new Date(2026, 11, 28, 12, 0, 0).getTime();
  const store = new StateStore({ dataDir: dir, now: () => now });
  store.addRecord({ ts: now, turnKey: 'ds-today1', model: 'm1', tokens: { input: 80, cache: 0, output: 20, total: 100 } });
  store.addRecord({ ts: now - 400 * 86400_000, turnKey: 'ds-old', model: 'm1', tokens: { input: 10, cache: 0, output: 0, total: 10 } });
  const file = path.join(dir, 'daily-summary.json');
  let saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(saved.days['2026-12-28'].records, 1);
  assert.equal(Object.keys(saved.days).length, 1, 'buckets older than 365 days are pruned from the table');

  store.addRecord({
    ts: now, turnKey: 'ds-today2', model: 'm2',
    modelUsage: { m2: { tokens: { input: 5, cache: 0, output: 5, total: 10 }, steps: 1 } },
    tokens: { input: 5, cache: 0, output: 5, total: 10 },
  });
  const reloaded = new StateStore({ dataDir: dir, now: () => now });
  let day = reloaded.summarizeLedger({}).history.days.find((d) => d.key === '2026-12-28');
  assert.equal(day.records, 2);
  assert.equal(day.tokens.total, 110);
  assert.equal(day.byModel.m2.total, 10);

  reloaded.deleteRecord('ds-today1');
  day = reloaded.summarizeLedger({}).history.days.find((d) => d.key === '2026-12-28');
  assert.equal(day.records, 1, 'deleting a record rebuilds the daily table');
  assert.equal(day.tokens.total, 10);
  assert.equal(day.byModel.m1, undefined);

  reloaded.clearRecords();
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).days).length, 0, 'clearing active records rebuilds from archive');

  fs.writeFileSync(file, '{broken', 'utf8');
  const recovered = new StateStore({ dataDir: dir, now: () => now });
  assert.deepEqual(recovered.summarizeLedger({}).history.days, [], 'a corrupt table is rebuilt instead of crashing');
});
