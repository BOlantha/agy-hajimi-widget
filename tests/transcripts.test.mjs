import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  isFinalPlanner,
  TranscriptTurnTracker,
} from '../sidecars/widget/transcripts.mjs';

const USER = { type: 'USER_INPUT', content: 'hi', created_at: '2026-12-28T01:00:00Z' };
const TOOL = { type: 'PLANNER_RESPONSE', tool_calls: [{ id: 1 }], content: 'work' };
const GENERIC = { type: 'GENERIC', content: 'tool result' };
const FINAL = { type: 'PLANNER_RESPONSE', content: 'done', created_at: '2026-12-28T01:00:01Z' };

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hajimi-turn-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function logFile(root, session) {
  const file = path.join(
    root,
    session,
    '.system_generated',
    'logs',
    'transcript.jsonl'
  );
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return file;
}

function append(file, ...entries) {
  fs.appendFileSync(
    file,
    entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n',
    'utf8'
  );
}

test('final planner detection handles missing, empty and non-empty tool_calls', () => {
  assert.equal(isFinalPlanner({ type: 'PLANNER_RESPONSE' }), true);
  assert.equal(isFinalPlanner({ type: 'PLANNER_RESPONSE', tool_calls: [] }), true);
  assert.equal(isFinalPlanner({ type: 'PLANNER_RESPONSE', tool_calls: [{}] }), false);
  assert.equal(isFinalPlanner({ type: 'GENERIC' }), false);
});

test('existing completed history is primed silently, then a new turn emits start and done', (t) => {
  const root = setup(t);
  const file = logFile(root, 'main-session');
  append(file, USER, FINAL);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({
    brainDir: root,
    now: () => clock,
  });

  assert.equal(tracker.poll(clock), null, 'history must not ring on startup');

  append(file, USER, TOOL, GENERIC);
  let events = tracker.poll(clock);
  assert.equal(events.done, null);
  assert.equal(events.started.length, 1);
  assert.equal(events.started[0].sessionId, 'main-session');

  append(file, FINAL);
  clock += 100;
  assert.equal(tracker.poll(clock), null, 'must wait for silence');
  clock += 1600;
  events = tracker.poll(clock);
  assert.equal(events.done.sessionId, 'main-session');
  assert.ok(events.done.key.includes('main-session@'));
  assert.equal(events.started.length, 0);
  assert.equal(tracker.poll(clock), null, 'same final must not fire twice');
});

test('main sessions shorter than 3000 bytes work and large subagents are ignored', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({
    brainDir: root,
    now: () => clock,
  });
  tracker.poll(clock);

  const sub = logFile(root, 'sub-agent');
  append(
    sub,
    { type: 'SYSTEM_MESSAGE', content: 'x'.repeat(5000) },
    TOOL,
    { type: 'GENERIC', content: 'x'.repeat(5000) },
    FINAL
  );
  clock += 2000;
  assert.equal(tracker.poll(clock), null);

  const main = logFile(root, 'short-main');
  append(main, USER, FINAL);
  clock += 2000;
  let events = tracker.poll(clock);
  assert.equal(events.done, null);
  assert.equal(events.started.length, 1);
  assert.equal(events.started[0].sessionId, 'short-main');
  clock += 2000;
  events = tracker.poll(clock);
  assert.equal(events.done.sessionId, 'short-main');
});

test('touching a transcript without appending does not re-fire it', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'main');
  append(file, USER, FINAL);
  clock += 2000;
  tracker.poll(clock); // start event
  clock += 2000;
  assert.ok(tracker.poll(clock).done);
  clock += 2000;
  const touched = new Date(clock);
  fs.utimesSync(file, touched, touched);
  clock += 2000;
  assert.equal(tracker.poll(clock), null);
});

test('two real completions inside the old 8s window are both emitted with distinct keys', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'main');
  append(file, USER, FINAL);
  clock += 2000;
  assert.equal(tracker.poll(clock).done, null);
  clock += 2000;
  const first = tracker.poll(clock).done;
  assert.ok(first?.key);

  append(file, USER, FINAL);
  clock += 100;
  const secondStart = tracker.poll(clock);
  assert.equal(secondStart.started.length, 1);
  clock += 2000;
  const second = tracker.poll(clock).done;
  assert.ok(second?.key);
  assert.notEqual(second.key, first.key, 'a new turn must not reuse the old dedupe key');
  assert.equal(tracker.poll(clock), null);
});

test('two pending main sessions are delivered without a time cooldown swallowing the second', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  append(logFile(root, 'main-a'), USER, TOOL, FINAL);
  append(logFile(root, 'main-b'), USER, TOOL, FINAL);
  clock += 2000;
  const events = tracker.poll(clock);
  assert.equal(events.started.length, 2);
  assert.equal(events.done, null);
  clock += 2000;
  const first = tracker.poll(clock).done;
  const second = tracker.poll(clock).done;
  assert.ok(first?.key && second?.key);
  assert.notEqual(first.key, second.key);
  assert.deepEqual(new Set([first.sessionId, second.sessionId]), new Set(['main-a', 'main-b']));
});

test('tool output or system events after a candidate final cancel completion', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({
    brainDir: root,
    silenceMs: 100,
    now: () => clock,
  });
  tracker.poll(clock);
  append(
    logFile(root, 'main'),
    USER,
    TOOL,
    FINAL,
    { type: 'SYSTEM_MESSAGE', content: 'continued' }
  );
  let events = tracker.poll(clock);
  assert.equal(events.started.length, 1);
  clock += 200;
  assert.equal(tracker.poll(clock), null);
});

test('a final line without trailing newline is still parsed', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({
    brainDir: root,
    silenceMs: 100,
    now: () => clock,
  });
  tracker.poll(clock);
  const file = logFile(root, 'main');
  fs.appendFileSync(file, JSON.stringify(USER) + '\n' + JSON.stringify(FINAL), 'utf8');
  assert.equal(tracker.poll(clock).started.length, 1);
  clock += 100;
  assert.ok(tracker.poll(clock).done);
});

test('a UTF-8 character split across writes and later completion flush are parsed', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({
    brainDir: root,
    silenceMs: 100,
    now: () => clock,
  });
  tracker.poll(clock);
  const file = logFile(root, 'main');
  append(file, USER, TOOL);
  const finalLine = Buffer.from(
    JSON.stringify({ ...FINAL, content: '完成了 🐟' }) + '\n',
    'utf8'
  );
  const split = finalLine.indexOf(Buffer.from('🐟')) + 2; // inside the 4-byte emoji
  fs.appendFileSync(file, finalLine.subarray(0, split));
  let events = tracker.poll(clock);
  assert.equal(events.started.length, 1);
  assert.equal(events.done, null);
  fs.appendFileSync(file, finalLine.subarray(split));
  clock += 200;
  assert.equal(tracker.poll(clock)?.done ?? null, null, 'must still wait for the 100ms silence gate');
  clock += 100;
  events = tracker.poll(clock);
  assert.equal(events.done.sessionId, 'main');
});
