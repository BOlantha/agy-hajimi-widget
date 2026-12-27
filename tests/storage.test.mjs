import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  normalizeSnapshot,
  StorageMirror,
} from '../sidecars/widget/storage.mjs';

function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'nested', 'storage.json');
}

function snapshot(rev, overrides = {}) {
  return {
    rev,
    settings: JSON.stringify({ width: 196 }),
    records: '[]',
    resources: JSON.stringify({ roles: [], gifs: [] }),
    ...overrides,
  };
}

test('snapshot validation rejects malformed JSON, bad rev and oversized payloads', () => {
  assert.equal(normalizeSnapshot(null), null);
  assert.equal(normalizeSnapshot(snapshot(-1)), null);
  assert.equal(normalizeSnapshot(snapshot(1.5)), null);
  assert.equal(normalizeSnapshot(snapshot(1, { settings: '{bad' })), null);
  assert.equal(normalizeSnapshot(snapshot(1, { records: '{}' })), null);
  assert.equal(normalizeSnapshot(snapshot(1, { resources: '[]' })), null);
  assert.equal(normalizeSnapshot({ ...snapshot(1), version: 2 }), null);
  assert.equal(
    normalizeSnapshot(snapshot(1, { settings: '{"x":"' + 'a'.repeat(2 * 1024 * 1024) + '"}' })),
    null
  );
});

test('mirror writes, reloads and ignores stale revisions', (t) => {
  const file = tempFile(t);
  let clock = Date.now();
  const mirror = new StorageMirror({ filePath: file, now: () => clock });
  assert.equal(mirror.getBootstrap(), null);

  assert.deepEqual(mirror.save(snapshot(0)), { saved: true, rev: 0 });
  assert.deepEqual(mirror.save(snapshot(1, { settings: '{"width":220}' })), {
    saved: true,
    rev: 1,
  });
  assert.deepEqual(mirror.save(snapshot(0, { settings: '{"width":100}' })), {
    saved: false,
    stale: true,
    rev: 1,
  });
  assert.equal(mirror.getBootstrap().settings, '{"width":220}');

  clock += 1000;
  assert.equal(mirror.save(snapshot(1, { settings: '{"width":220}' })).unchanged, true);
  const onDisk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(onDisk.version, 1);
  assert.equal(onDisk.rev, 1);
  assert.equal(onDisk.settings, '{"width":220}');

  const reloaded = new StorageMirror({ filePath: file });
  assert.equal(reloaded.rev, 1);
  assert.equal(reloaded.getBootstrap().settings, '{"width":220}');
});

test('corrupt main file falls back to the previous valid backup', (t) => {
  const file = tempFile(t);
  const mirror = new StorageMirror({ filePath: file });
  mirror.save(snapshot(1, { settings: '{"width":200}' }));
  mirror.save(snapshot(2, { settings: '{"width":240}' }));
  assert.equal(fs.existsSync(file + '.bak'), true);
  fs.writeFileSync(file, '{not valid json', 'utf8');

  const recovered = new StorageMirror({ filePath: file });
  assert.equal(recovered.rev, 1);
  assert.equal(recovered.getBootstrap().settings, '{"width":200}');
});

test('writes leave no temporary files behind', (t) => {
  const file = tempFile(t);
  const mirror = new StorageMirror({ filePath: file });
  mirror.save(snapshot(1));
  mirror.save(snapshot(2));
  const names = fs.readdirSync(path.dirname(file));
  assert.equal(names.some((name) => name.includes('.tmp-')), false);
  assert.deepEqual(names.sort(), ['storage.json', 'storage.json.bak']);
});

test('writing after .bak recovery never overwrites the good backup with the corrupt main file', (t) => {
  const file = tempFile(t);
  const mirror = new StorageMirror({ filePath: file });
  mirror.save(snapshot(1, { settings: '{"width":200}' }));
  mirror.save(snapshot(2, { settings: '{"width":240}' }));
  fs.writeFileSync(file, '{corrupt', 'utf8');

  const recovered = new StorageMirror({ filePath: file });
  assert.equal(recovered.rev, 1);
  assert.equal(recovered.save(snapshot(3, { settings: '{"width":260}' })).saved, true);

  const backup = JSON.parse(fs.readFileSync(file + '.bak', 'utf8'));
  assert.equal(backup.rev, 1);
  assert.equal(backup.settings, '{"width":200}');

  // If the freshly written main file is corrupted again, the backup still recovers.
  fs.writeFileSync(file, '{corrupt-again', 'utf8');
  const recoveredAgain = new StorageMirror({ filePath: file });
  assert.equal(recoveredAgain.rev, 1);
  assert.equal(recoveredAgain.getBootstrap().settings, '{"width":200}');
});

test('load prefers the higher valid revision when backup is newer than main', (t) => {
  const file = tempFile(t);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    JSON.stringify({ ...snapshot(4), version: 1, updatedAt: new Date().toISOString() }),
    'utf8'
  );
  fs.writeFileSync(
    file + '.bak',
    JSON.stringify({ ...snapshot(6), version: 1, updatedAt: new Date().toISOString() }),
    'utf8'
  );
  const mirror = new StorageMirror({ filePath: file });
  assert.equal(mirror.rev, 6);
  assert.equal(mirror.getBootstrap().settings, '{"width":196}');
});
