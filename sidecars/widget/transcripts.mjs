import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_LINE_BYTES = 8 * 1024 * 1024;
const FRESH_FILE_WINDOW_MS = 10_000;

export function isFinalPlanner(entry) {
  return (
    Boolean(entry) &&
    entry.type === 'PLANNER_RESPONSE' &&
    (!Array.isArray(entry.tool_calls) || entry.tool_calls.length === 0)
  );
}

function textHasUserInput(text) {
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    try {
      if (JSON.parse(rawLine)?.type === 'USER_INPUT') return true;
    } catch {}
  }
  return false;
}

function numericToken(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function addUsage(turn, entry) {
  if (!turn || !entry || typeof entry !== 'object') return;
  const input = numericToken(entry.input_tokens);
  const cache = numericToken(entry.cache_read_tokens);
  const output = numericToken(entry.output_tokens);
  const hasUsage =
    Object.prototype.hasOwnProperty.call(entry, 'input_tokens') ||
    Object.prototype.hasOwnProperty.call(entry, 'cache_read_tokens') ||
    Object.prototype.hasOwnProperty.call(entry, 'output_tokens');
  if (!hasUsage) return;
  turn.tokens.input += input;
  turn.tokens.cache += cache;
  turn.tokens.output += output;
  turn.tokens.total = turn.tokens.input + turn.tokens.cache + turn.tokens.output;
  turn.steps += 1;
  if (typeof entry.model === 'string' && entry.model) turn.model = entry.model.slice(0, 120);
  const model = turn.model || 'unknown';
  if (!turn.modelUsage) turn.modelUsage = {};
  if (!turn.modelUsage[model]) turn.modelUsage[model] = { tokens: { input: 0, cache: 0, output: 0, total: 0 }, steps: 0 };
  const usage = turn.modelUsage[model];
  usage.tokens.input += input;
  usage.tokens.cache += cache;
  usage.tokens.output += output;
  usage.tokens.total += input + cache + output;
  usage.steps += 1;
}

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

const NON_APPROVAL_TOOLS = new Set([
  'read_file',
  'update_focus',
  'update_steps',
  'list_resources',
  'read_resource',
  'list_plugin_accounts',
  'search_web',
  'search_marketplace',
  'mcp_agy-fast_fast_batch_search',
  'mcp_agy-fast_fast_quick_outline',
  'mcp_agy-fast_fast_read_slices',
  'mcp_gemini-api_gemini-api-docs_gemini_search_docs',
  'mcp_gemini-api_gemini-api-docs_gemini_get_doc',
]);

function isApprovalCandidateTool(name) {
  const n = String(name || '').trim();
  if (!n) return false;
  if (NON_APPROVAL_TOOLS.has(n)) return false;
  return true;
}

function extractAskQuestion(entry) {
  if (!entry || entry.type !== 'PLANNER_RESPONSE' || !Array.isArray(entry.tool_calls)) {
    return null;
  }
  for (const call of entry.tool_calls) {
    const name = String(
      call?.name || call?.tool_name || call?.function?.name || ''
    );
    if (name !== 'ask_question') continue;
    let args = parseMaybeJson(
      call?.args ?? call?.arguments ?? call?.input ?? call?.function?.arguments ?? {}
    );
    if (typeof args === 'string') args = parseMaybeJson(args);
    let questions = parseMaybeJson(args?.questions);
    if (!Array.isArray(questions)) questions = questions ? [questions] : [];
    let prompt = '';
    for (const q of questions) {
      const text = typeof q === 'string' ? q : q?.question || q?.prompt || q?.text || '';
      if (String(text).trim()) {
        prompt = String(text).replace(/\s+/g, ' ').trim().slice(0, 120);
        break;
      }
    }
    return {
      kind: 'question',
      prompt: prompt || '需要你回答一个问题',
    };
  }
  return null;
}

function cloneTurn(turn) {
  if (!turn) return null;
  return {
    startKey: turn.startKey,
    startedAtMs: turn.startedAtMs,
    model: turn.model,
    modelUsage: turn.modelUsage ? JSON.parse(JSON.stringify(turn.modelUsage)) : {},
    steps: turn.steps,
    tokens: { ...turn.tokens },
  };
}

/**
 * Watches Antigravity *.system_generated/logs/transcript.jsonl files.
 *
 * Main session transcripts contain USER_INPUT; sub-agent transcripts do not.
 * By default only main sessions emit start/done, avoiding the old
 * "< 3000 bytes" heuristic. Sub-agent tracking is opt-in via the setting.
 */
export class TranscriptTurnTracker {
  constructor(options = {}) {
    this.brainDir =
      options.brainDir ||
      path.join(
        options.homeDir || os.homedir(),
        '.gemini',
        'antigravity',
        'brain'
      );
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.silenceMs = Math.max(0, Number(options.silenceMs) || 1500);
    this.includeSubagents = options.includeSubagents === true;
    this.states = new Map();
    this.startQueue = [];
    this.primed = false;
  }

  _discover() {
    const found = [];
    let entries;
    try {
      entries = fs.readdirSync(this.brainDir, { withFileTypes: true });
    } catch {
      return found;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const file = path.join(
        this.brainDir,
        entry.name,
        '.system_generated',
        'logs',
        'transcript.jsonl'
      );
      try {
        const stat = fs.statSync(file);
        if (stat.isFile()) found.push({ file, stat, sessionId: entry.name });
      } catch {}
    }
    return found;
  }

  _scanForUserInput(file) {
    try {
      return textHasUserInput(fs.readFileSync(file, 'utf8'));
    } catch {
      return false;
    }
  }

  _newState(file, stat, replay, sessionId, nowMs) {
    const state = {
      file,
      sessionId,
      offset: replay ? 0 : stat.size,
      buffer: Buffer.alloc(0),
      sawUserInput: false,
      pendingSince: 0,
      pendingKey: '',
      pendingTurn: null,
      turn: null,
      activeWait: null,
      pendingToolWait: null,
      silent: !replay,
      lastModifiedMs: stat.mtimeMs,
    };
    if (!replay) {
      try {
        state.buffer = fs.readFileSync(file);
        this._consumeBuffer(state, nowMs);
      } catch {}
      state.buffer = Buffer.alloc(0);
      state.pendingSince = 0;
      state.pendingKey = '';
      state.pendingTurn = null;
      state.pendingToolWait = null;
      state.silent = false;
    }
    return state;
  }

  _eventKey(state, lineEndOffset, entry) {
    return (
      state.sessionId +
      '@' +
      lineEndOffset +
      '@' +
      String(entry?.created_at || entry?.step_index || '')
    );
  }

  _applyEntry(state, entry, nowMs, lineEndOffset) {
    if (!entry || typeof entry !== 'object') return;
    if (entry.type === 'USER_INPUT') {
      state.sawUserInput = true;
      state.activeWait = null;
      state.pendingToolWait = null;
      state.pendingSince = 0;
      state.pendingKey = '';
      state.pendingTurn = null;
      const key = this._eventKey(state, lineEndOffset, entry);
      state.turn = {
        startKey: key,
        startedAtMs: nowMs,
        model: '',
        steps: 0,
        tokens: { input: 0, cache: 0, output: 0, total: 0 },
        modelUsage: {},
      };
      if (!state.silent) {
        this.startQueue.push({
          key,
          sessionId: state.sessionId,
          at: nowMs,
        });
      }
      return;
    }
    if (!state.sawUserInput) {
      if (!this.includeSubagents) return;
      if (entry.type !== 'PLANNER_RESPONSE') return;
      if (!state.turn) {
        const key = this._eventKey(state, lineEndOffset, entry);
        state.turn = {
          startKey: key,
          startedAtMs: nowMs,
          model: '',
          steps: 0,
          tokens: { input: 0, cache: 0, output: 0, total: 0 },
          modelUsage: {},
        };
        if (!state.silent) {
          this.startQueue.push({
            key,
            sessionId: state.sessionId,
            at: nowMs,
            subagent: true,
          });
        }
      }
    }
    // Any event after a pending ask_question is its tool result / continuation.
    if (state.activeWait) state.activeWait = null;
    if (state.pendingToolWait) state.pendingToolWait = null;
    if (entry.type === 'PLANNER_RESPONSE') {
      addUsage(state.turn, entry);
      const ask = extractAskQuestion(entry);
      if (ask) {
        state.activeWait = {
          id: this._eventKey(state, lineEndOffset, entry) + ':wait',
          sessionId: state.sessionId,
          kind: ask.kind,
          prompt: ask.prompt,
          createdAt: nowMs,
        };
      } else if (Array.isArray(entry.tool_calls) && entry.tool_calls.length) {
        const tools = entry.tool_calls
          .map((call) => String(call?.name || call?.tool_name || call?.function?.name || ''))
          .filter((name) => isApprovalCandidateTool(name));
        if (tools.length) {
          state.pendingToolWait = {
            id: this._eventKey(state, lineEndOffset, entry) + ':toolwait',
            sessionId: state.sessionId,
            tools,
            prompt: '工具调用等待确认：' + (tools.slice(0, 3).join(' / ') || '工具'),
            createdAt: nowMs,
            observedAt: nowMs,
          };
        }
      }
      if (isFinalPlanner(entry)) {
        if (state.silent) {
          state.turn = null;
        } else {
          state.pendingSince = nowMs;
          state.pendingKey = this._eventKey(state, lineEndOffset, entry);
          state.pendingTurn = cloneTurn(state.turn);
        }
      } else {
        state.pendingSince = 0;
        state.pendingKey = '';
        state.pendingTurn = null;
      }
    } else {
      // A tool output / checkpoint / system event after a would-be final reply
      // means the turn is still in progress (or continued); cancel completion.
      state.pendingSince = 0;
      state.pendingKey = '';
      state.pendingTurn = null;
    }
  }

  _consumeBuffer(state, nowMs) {
    let lineStartOffset = state.offset - state.buffer.length;
    let newlineAt;
    while ((newlineAt = state.buffer.indexOf(0x0a)) !== -1) {
      const lineEndOffset = lineStartOffset + newlineAt;
      let lineBuffer = state.buffer.subarray(0, newlineAt);
      state.buffer = state.buffer.subarray(newlineAt + 1);
      lineStartOffset = lineEndOffset + 1;
      if (lineBuffer.length && lineBuffer[lineBuffer.length - 1] === 0x0d) {
        lineBuffer = lineBuffer.subarray(0, lineBuffer.length - 1);
      }
      if (!lineBuffer.length) continue;
      if (lineBuffer.length > MAX_LINE_BYTES) continue;
      try {
        this._applyEntry(
          state,
          JSON.parse(lineBuffer.toString('utf8')),
          nowMs,
          lineEndOffset
        );
      } catch {}
    }

    if (state.buffer.length > MAX_LINE_BYTES) {
      state.buffer = Buffer.alloc(0);
      return;
    }
    if (state.buffer.length) {
      const tail = state.buffer.toString('utf8').trim();
      if (tail.endsWith('}')) {
        try {
          this._applyEntry(state, JSON.parse(tail), nowMs, state.offset);
          state.buffer = Buffer.alloc(0);
        } catch {}
      }
    }
  }

  _readAppend(state, stat, nowMs) {
    const size = stat.size;
    if (size < state.offset) {
      // Truncated or replaced: re-read from the beginning, but don't carry a
      // stale pending completion across the reset.
      state.offset = 0;
      state.buffer = Buffer.alloc(0);
      state.sawUserInput = false;
      state.pendingSince = 0;
      state.pendingKey = '';
      state.pendingTurn = null;
      state.turn = null;
    }
    if (size > state.offset) {
      const length = size - state.offset;
      const chunk = Buffer.alloc(length);
      const fd = fs.openSync(state.file, 'r');
      let bytesRead = 0;
      try {
        bytesRead = fs.readSync(fd, chunk, 0, length, state.offset);
      } finally {
        fs.closeSync(fd);
      }
      state.offset += bytesRead;
      if (bytesRead > 0) {
        state.buffer = Buffer.concat([
          state.buffer,
          chunk.subarray(0, bytesRead),
        ]);
        this._consumeBuffer(state, nowMs);
      }
    }
    state.lastModifiedMs = stat.mtimeMs;
  }

  poll(nowArg) {
    const nowMs = Number.isFinite(nowArg) ? nowArg : this.now();
    const found = this._discover();
    const present = new Set();

    for (const item of found) {
      present.add(item.file);
      let state = this.states.get(item.file);
      if (!state) {
        const replay =
          this.primed &&
          nowMs - item.stat.mtimeMs <= FRESH_FILE_WINDOW_MS;
        state = this._newState(item.file, item.stat, replay, item.sessionId, nowMs);
        this.states.set(item.file, state);
      }
      try {
        this._readAppend(state, item.stat, nowMs);
      } catch {}
    }
    for (const file of this.states.keys()) {
      if (!present.has(file)) this.states.delete(file);
    }
    this.primed = true;

    const started = this.startQueue.splice(0);
    let candidate = null;
    for (const [file, state] of this.states) {
      if (!state.sawUserInput && !this.includeSubagents) {
        state.turn = null;
        state.pendingSince = 0;
        state.pendingKey = '';
        state.pendingTurn = null;
        continue;
      }
      if (state.pendingSince <= 0) continue;
      const quietMs = nowMs - Math.max(state.pendingSince, state.lastModifiedMs);
      if (quietMs < this.silenceMs) continue;
      if (
        !candidate ||
        state.lastModifiedMs > candidate.state.lastModifiedMs
      ) {
        candidate = { file, state };
      }
    }
    let done = null;
    if (candidate) {
      const { state, file } = candidate;
      done = {
        key: state.pendingKey,
        sessionId: state.sessionId,
        file,
        at: nowMs,
        tokenUsage: state.pendingTurn ? { ...state.pendingTurn.tokens } : null,
        model: state.pendingTurn?.model || '',
        modelUsage: state.pendingTurn?.modelUsage || {},
        tokenSteps: state.pendingTurn?.steps || 0,
        subagent: !state.sawUserInput,
      };
      state.pendingSince = 0;
      state.pendingKey = '';
      state.pendingTurn = null;
      state.turn = null;
    }
    if (!started.length && !done) return null;
    return { started, done };
  }

  getWaits() {
    const waits = [];
    const nowMs = this.now();
    for (const state of this.states.values()) {
      if (state.sawUserInput && state.activeWait) {
        waits.push({ ...state.activeWait });
      }
      if (state.sawUserInput && state.pendingToolWait && nowMs - state.pendingToolWait.observedAt >= 2500) {
        waits.push({ ...state.pendingToolWait, kind: 'approval', heuristic: true });
      }
    }
    return waits;
  }

  hasActiveTurn() {
    for (const state of this.states.values()) {
      if ((state.sawUserInput || this.includeSubagents) && state.turn) return true;
    }
    return false;
  }
}
