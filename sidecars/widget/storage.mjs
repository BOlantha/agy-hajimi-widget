import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const STORAGE_VERSION = 1;
const LIMITS = {
  settings: 2 * 1024 * 1024,
  records: 8 * 1024 * 1024,
  resources: 48 * 1024 * 1024,
};

export function defaultDataDir() {
  if (process.env.AGY_HAJIMI_DATA_DIR) return path.resolve(process.env.AGY_HAJIMI_DATA_DIR);
  if (process.env.HAJIMI_DATA_DIR) return path.resolve(process.env.HAJIMI_DATA_DIR);
  const base = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data');
  const next = path.join(base, 'agy-hajimi-widget');
  const legacy = path.join(base, 'hajimi-widget');
  try {
    const hasState = (dir) => fs.existsSync(path.join(dir, 'settings.json')) || fs.existsSync(path.join(dir, 'store-meta.json')) || fs.existsSync(path.join(dir, 'records.jsonl'));
    if (!hasState(next) && hasState(legacy)) {
      // 插件改名 agy-hajimi-widget：首次启动时把旧 hajimi-widget 数据目录复制到新目录（不删旧数据）。
      fs.mkdirSync(next, { recursive: true });
      const items = [
        'settings.json', 'settings.json.bak', 'records.jsonl', 'records-archive.jsonl',
        'daily-summary.json', 'quota-observations.jsonl', 'resources.json', 'resources.json.bak',
        'storage.json', 'storage.json.bak', 'store-meta.json', 'resources', 'allowed-origins.json',
      ];
      for (const name of items) {
        const src = path.join(legacy, name);
        const dst = path.join(next, name);
        try {
          if (fs.existsSync(src) && !fs.existsSync(dst)) fs.cpSync(src, dst, { recursive: true });
        } catch {}
      }
      if (!hasState(next) && hasState(legacy)) return legacy;
    }
  } catch {}
  return next;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validJsonString(value, expected) {
  if (typeof value !== 'string') return false;
  try {
    const parsed = JSON.parse(value);
    if (expected === 'array') return Array.isArray(parsed);
    if (expected === 'object') return isPlainObject(parsed);
    return parsed !== undefined;
  } catch {
    return false;
  }
}

/**
 * Accepts a snapshot from the injected page or from disk and returns a safe,
 * bounded, plain object. Payloads from the page are treated as untrusted input.
 */
export function normalizeSnapshot(raw) {
  if (!isPlainObject(raw)) return null;
  if (raw.version !== undefined && raw.version !== STORAGE_VERSION) return null;
  const rev = Number(raw.rev);
  if (!Number.isSafeInteger(rev) || rev < 0) return null;

  const expected = { settings: 'object', records: 'array', resources: 'object' };
  const out = {
    version: STORAGE_VERSION,
    rev,
    updatedAt:
      typeof raw.updatedAt === 'string' && Number.isFinite(Date.parse(raw.updatedAt))
        ? raw.updatedAt
        : new Date().toISOString(),
  };
  for (const key of Object.keys(LIMITS)) {
    const value = raw[key];
    if (!validJsonString(value, expected[key])) return null;
    if (Buffer.byteLength(value, 'utf8') > LIMITS[key]) return null;
    out[key] = value;
  }
  return out;
}

export class StorageMirror {
  constructor(options = {}) {
    this.filePath =
      options.filePath || path.join(defaultDataDir(), 'storage.json');
    this.backupPath = this.filePath + '.bak';
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.snapshot = null;
    this.load();
  }

  get rev() {
    return this.snapshot ? this.snapshot.rev : 0;
  }

  load() {
    const candidates = [];
    for (const [candidate, main] of [
      [this.filePath, true],
      [this.backupPath, false],
    ]) {
      const parsed = this._readValid(candidate);
      if (parsed) candidates.push({ parsed, main });
    }
    candidates.sort((a, b) => b.parsed.rev - a.parsed.rev || Number(b.main) - Number(a.main));
    if (candidates.length) {
      this.snapshot = candidates[0].parsed;
      return true;
    }
    this.snapshot = null;
    return false;
  }

  _readValid(filePath) {
    try {
      const parsed = normalizeSnapshot(
        JSON.parse(fs.readFileSync(filePath, 'utf8'))
      );
      return parsed && parsed.version === STORAGE_VERSION ? parsed : null;
    } catch {
      return null;
    }
  }

  getBootstrap() {
    if (!this.snapshot) return null;
    return {
      version: this.snapshot.version,
      rev: this.snapshot.rev,
      settings: this.snapshot.settings,
      records: this.snapshot.records,
      resources: this.snapshot.resources,
    };
  }

  save(raw) {
    const normalized = normalizeSnapshot(raw);
    if (!normalized) return null;
    if (this.snapshot && normalized.rev < this.snapshot.rev) {
      return { saved: false, stale: true, rev: this.snapshot.rev };
    }

    const same =
      this.snapshot &&
      this.snapshot.rev === normalized.rev &&
      this.snapshot.settings === normalized.settings &&
      this.snapshot.records === normalized.records &&
      this.snapshot.resources === normalized.resources;
    if (same) {
      return { saved: true, unchanged: true, rev: this.snapshot.rev };
    }

    normalized.updatedAt = new Date(this.now()).toISOString();
    this._write(normalized);
    this.snapshot = normalized;
    return { saved: true, rev: normalized.rev };
  }

  _write(snapshot) {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const data = JSON.stringify(snapshot, null, 2);
    const tempPath =
      this.filePath +
      '.tmp-' +
      process.pid +
      '-' +
      Math.random().toString(36).slice(2, 8);
    let wroteTemp = false;
    try {
      fs.writeFileSync(tempPath, data, { encoding: 'utf8', mode: 0o600 });
      wroteTemp = true;
      try {
        const current = this._readValid(this.filePath);
        const backup = this._readValid(this.backupPath);
        // Never rotate a corrupt main file over the only good backup. Also
        // keep a newer valid backup if one exists.
        if (current && (!backup || current.rev >= backup.rev)) {
          fs.copyFileSync(this.filePath, this.backupPath);
        }
      } catch {}
      try {
        fs.renameSync(tempPath, this.filePath);
        wroteTemp = false;
      } catch (renameError) {
        // Antivirus / indexers can briefly hold the destination on Windows.
        // Fall back to an in-place write; the previous valid copy remains in .bak.
        fs.writeFileSync(this.filePath, data, { encoding: 'utf8', mode: 0o600 });
      }
    } finally {
      if (wroteTemp) {
        try {
          fs.unlinkSync(tempPath);
        } catch {}
      }
    }
  }
}
