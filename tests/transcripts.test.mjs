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

test('per-turn token usage sums every planner step and includes the final reply', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'main');
  append(
    file,
    USER,
    {
      type: 'PLANNER_RESPONSE',
      tool_calls: [{ name: 'read_file', args: {} }],
      model: 'gemini-test',
      input_tokens: 100,
      cache_read_tokens: 20,
      output_tokens: 10,
    },
    GENERIC
  );
  clock += 2000;
  let events = tracker.poll(clock);
  assert.equal(events.started.length, 1);
  assert.equal(tracker.hasActiveTurn(), true);
  append(file, {
    ...FINAL,
    model: 'gemini-test',
    input_tokens: 50,
    cache_read_tokens: 30,
    output_tokens: 5,
  });
  clock += 2000;
  events = tracker.poll(clock);
  assert.equal(events?.done ?? null, null, 'new final needs its own silence window');
  clock += 1600;
  events = tracker.poll(clock);
  assert.equal(events.done.tokenUsage.input, 150);
  assert.equal(events.done.tokenUsage.cache, 50);
  assert.equal(events.done.tokenUsage.output, 15);
  assert.equal(events.done.tokenUsage.total, 215);
  assert.equal(events.done.tokenSteps, 2);
  assert.equal(events.done.model, 'gemini-test');
  assert.equal(tracker.hasActiveTurn(), false);

  append(file, USER, FINAL);
  tracker.poll(clock);
  assert.equal(tracker.hasActiveTurn(), true);
});

test('ask_question becomes an active wait and the next event resolves it', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'main');
  append(
    file,
    USER,
    {
      type: 'PLANNER_RESPONSE',
      created_at: '2026-12-28T01:00:01Z',
      input_tokens: 50,
      output_tokens: 5,
      tool_calls: [
        {
          name: 'ask_question',
          args: { questions: JSON.stringify([{ question: '选红色还是蓝色？', options: ['红', '蓝'] }]) },
        },
      ],
    }
  );
  clock += 2000;
  tracker.poll(clock);
  let waits = tracker.getWaits();
  assert.equal(waits.length, 1);
  assert.equal(waits[0].kind, 'question');
  assert.equal(waits[0].prompt, '选红色还是蓝色？');
  assert.equal(waits[0].sessionId, 'main');
  assert.match(waits[0].id, /:wait$/);

  append(file, { type: 'GENERIC', content: 'A1: 红' });
  clock += 200;
  tracker.poll(clock);
  waits = tracker.getWaits();
  assert.equal(waits.length, 0);
});

test('priming detects an unanswered ask_question at EOF without replaying old completions', (t) => {
  const root = setup(t);
  const pending = logFile(root, 'pending');
  append(
    pending,
    USER,
    {
      type: 'PLANNER_RESPONSE',
      tool_calls: [{ name: 'ask_question', args: { questions: [{ question: '确认继续吗？' }] } }],
    }
  );
  const answered = logFile(root, 'answered');
  append(
    answered,
    USER,
    {
      type: 'PLANNER_RESPONSE',
      tool_calls: [{ name: 'ask_question', args: { questions: [{ question: '旧问题' }] } }],
    },
    { type: 'GENERIC', content: 'A1: 好的' },
    FINAL
  );
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => Date.now() + 100 });
  assert.equal(tracker.poll(Date.now() + 100), null);
  const waits = tracker.getWaits();
  assert.equal(waits.length, 1);
  assert.equal(waits[0].sessionId, 'pending');
  assert.equal(waits[0].prompt, '确认继续吗？');
  assert.equal(tracker.hasActiveTurn(), true, 'a pending ask still belongs to an unfinished turn');
});

test('per-model token usage accumulates separately when a turn switches models', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'multi-model');
  append(
    file,
    USER,
    {
      type: 'PLANNER_RESPONSE',
      tool_calls: [{ name: 'read_file', args: {} }],
      model: 'model-a',
      input_tokens: 100,
      cache_read_tokens: 20,
      output_tokens: 10,
    },
    GENERIC
  );
  clock += 2000;
  tracker.poll(clock);
  append(file, {
    ...FINAL,
    model: 'model-b',
    input_tokens: 50,
    cache_read_tokens: 5,
    output_tokens: 7,
  });
  clock += 100;
  assert.equal(tracker.poll(clock), null);
  clock += 1600;
  const events = tracker.poll(clock);
  const done = events.done;
  assert.equal(done.model, 'model-b');
  assert.equal(done.tokenUsage.total, 192);
  assert.deepEqual(done.modelUsage['model-a'], {
    tokens: { input: 100, cache: 20, output: 10, total: 130 },
    steps: 1,
  });
  assert.deepEqual(done.modelUsage['model-b'], {
    tokens: { input: 50, cache: 5, output: 7, total: 62 },
    steps: 1,
  });
});

test('tool call silence produces a guarded approval candidate that clears on the next event', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'approval-main');
  append(file, USER, {
    type: 'PLANNER_RESPONSE',
    created_at: '2026-12-28T01:00:01Z',
    tool_calls: [{ name: 'run_command', args: { command: 'echo hi' } }],
  });
  clock += 100;
  tracker.poll(clock);
  assert.deepEqual(tracker.getWaits(), [], 'must stay silent during the observation window');
  clock += 2500;
  const waits = tracker.getWaits();
  assert.equal(waits.length, 1);
  assert.equal(waits[0].kind, 'approval');
  assert.equal(waits[0].heuristic, true);
  assert.equal(waits[0].sessionId, 'approval-main');
  assert.deepEqual(waits[0].tools, ['run_command']);
  assert.match(waits[0].id, /:toolwait$/);
  append(file, GENERIC);
  clock += 100;
  tracker.poll(clock);
  assert.deepEqual(tracker.getWaits(), [], 'tool result resolves the candidate');
});

test('subagent notifications are opt-in and emit their own start/done events only when enabled', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const sub = logFile(root, 'sub-agent-opt-in');
  tracker.includeSubagents = true;
  append(
    sub,
    {
      type: 'PLANNER_RESPONSE',
      tool_calls: [{ name: 'read_file', args: {} }],
      model: 'sub-model',
      input_tokens: 30,
      output_tokens: 5,
    },
    GENERIC
  );
  clock += 2000;
  let events = tracker.poll(clock);
  assert.equal(events.started.length, 1);
  assert.equal(events.started[0].sessionId, 'sub-agent-opt-in');
  assert.equal(events.started[0].subagent, true);
  assert.equal(tracker.hasActiveTurn(), true);

  append(sub, { ...FINAL, model: 'sub-model', input_tokens: 20, output_tokens: 3 });
  clock += 100;
  assert.equal(tracker.poll(clock), null);
  clock += 1600;
  events = tracker.poll(clock);
  assert.ok(events.done);
  assert.equal(events.done.subagent, true);
  assert.equal(events.done.tokenUsage.total, 58);
  assert.equal(events.done.model, 'sub-model');
  assert.equal(tracker.hasActiveTurn(), false);

  // Disabling hides already-pending subagent turns without ever emitting a late completion.
  tracker.includeSubagents = false;
  append(sub, {
    type: 'PLANNER_RESPONSE',
    tool_calls: [{ name: 'read_file', args: {} }],
    model: 'sub-model',
  });
  clock += 100;
  tracker.poll(clock);
  append(sub, { ...FINAL, model: 'sub-model' });
  clock += 2000;
  assert.equal(tracker.poll(clock), null);
  assert.equal(tracker.hasActiveTurn(), false);
});

test('non-approval read-only tools never emit an approval wait candidate', (t) => {
  const root = setup(t);
  let clock = Date.now() + 100;
  const tracker = new TranscriptTurnTracker({ brainDir: root, now: () => clock });
  tracker.poll(clock);
  const file = logFile(root, 'readonly-main');
  append(file, USER, {
    type: 'PLANNER_RESPONSE',
    created_at: '2026-12-28T01:05:00Z',
    tool_calls: [
      { name: 'read_file', args: { Path: 'a.js' } },
      { name: 'update_focus', args: { focus: 'reading' } },
      { name: 'search_web', args: { query: 'test' } },
    ],
  });
  clock += 100;
  tracker.poll(clock);
  clock += 5000;
  assert.deepEqual(tracker.getWaits(), [], 'read-only/status tools must not trigger approval waits');
});
