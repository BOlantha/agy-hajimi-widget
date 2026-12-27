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

/**
 * Watches Antigravity *.system_generated/logs/transcript.jsonl files.
 *
 * Main session transcripts contain USER_INPUT; sub-agent transcripts do not.
 * This avoids the old "< 3000 bytes" heuristic, which both missed short real
 * sessions and let large sub-agents trigger completion sounds.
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

  _newState(file, stat, replay, sessionId) {
    return {
      file,
      sessionId,
      offset: replay ? 0 : stat.size,
      buffer: Buffer.alloc(0),
      sawUserInput: replay ? false : this._scanForUserInput(file),
      pendingSince: 0,
      pendingKey: '',
      lastModifiedMs: stat.mtimeMs,
    };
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
      state.pendingSince = 0;
      state.pendingKey = '';
      this.startQueue.push({
        key: this._eventKey(state, lineEndOffset, entry),
        sessionId: state.sessionId,
        at: nowMs,
      });
      return;
    }
    if (!state.sawUserInput) return;
    if (entry.type === 'PLANNER_RESPONSE') {
      if (isFinalPlanner(entry)) {
        state.pendingSince = nowMs;
        state.pendingKey = this._eventKey(state, lineEndOffset, entry);
      } else {
        state.pendingSince = 0;
        state.pendingKey = '';
      }
    } else {
      // A tool output / checkpoint / system event after a would-be final reply
      // means the turn is still in progress (or continued); cancel completion.
      state.pendingSince = 0;
      state.pendingKey = '';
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
        state = this._newState(item.file, item.stat, replay, item.sessionId);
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
      if (!state.sawUserInput || state.pendingSince <= 0) continue;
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
      };
      state.pendingSince = 0;
      state.pendingKey = '';
    }
    if (!started.length && !done) return null;
    return { started, done };
  }
}
