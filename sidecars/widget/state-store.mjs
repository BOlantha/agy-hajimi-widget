import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  sanitizeSettings,
} from './settings.mjs';
import {
  defaultDataDir,
  normalizeSnapshot,
  StorageMirror,
} from './storage.mjs';

const MAX_RECORDS = 2000;
const RECORD_SLACK = 200;
const RECORD_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_RESOURCES = 64;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_OBSERVATIONS = 20000;
const DAILY_SUMMARY_DAYS = 365;
const FIVE_HOUR_WINDOW_MAX_MS = 6 * 60 * 60 * 1000;
const RESOURCE_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const DATA_URI = /^data:((?:image|audio)\/[a-z0-9.+-]+);base64,([a-zA-Z0-9+/=\s]+)$/i;
const IMAGE_MIME = /^image\/(png|jpeg|jpg|webp|gif)$/i;
const AUDIO_MIME = /^audio\/(mpeg|mp3|wav|ogg|webm|mp4|x-m4a)$/i;
const RESOURCE_KIND = new Set(['role', 'gif', 'audio', 'bubble']);

function dailyKeyOf(ts) {
  const d = new Date(Number(ts) || 0);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function emptyTokens() {
  return { input: 0, cache: 0, output: 0, total: 0 };
}
function addTokenCounts(target, src) {
  for (const key of ['input', 'cache', 'output', 'total']) target[key] += Number(src && src[key]) || 0;
}
function recordDayMix(rec) {
  let tokens = rec.tokens || null;
  if (!tokens && rec.modelUsage) {
    tokens = emptyTokens();
    for (const usage of Object.values(rec.modelUsage)) addTokenCounts(tokens, usage.tokens || {});
  }
  if (!tokens) tokens = emptyTokens();
  const mix = rec.modelUsage && Object.keys(rec.modelUsage).length
    ? Object.entries(rec.modelUsage).map(([name, usage]) => [name, usage.tokens || {}])
    : (rec.model ? [[rec.model, tokens]] : []);
  return { tokens, mix };
}
function sanitizeDailyTokens(raw) {
  const out = {};
  for (const key of ['input', 'cache', 'output', 'total']) {
    const n = Math.round(Number(raw && raw[key]) || 0);
    out[key] = Math.max(0, Number.isFinite(n) ? n : 0);
  }
  return out;
}
function sanitizeDailySummary(raw) {
  const out = { version: 1, updatedAt: Math.max(0, Number(raw && raw.updatedAt) || 0), days: {} };
  const src = raw && raw.days && typeof raw.days === 'object' ? raw.days : {};
  for (const key of Object.keys(src).slice(0, DAILY_SUMMARY_DAYS + 60)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const bucket = src[key] && typeof src[key] === 'object' ? src[key] : {};
    const byModel = {};
    const models = bucket.byModel && typeof bucket.byModel === 'object' ? bucket.byModel : {};
    for (const model of Object.keys(models).slice(0, 60)) {
      byModel[model] = sanitizeDailyTokens(models[model]);
    }
    out.days[key] = {
      key,
      records: Math.max(0, Math.round(Number(bucket.records) || 0)),
      tokens: sanitizeDailyTokens(bucket.tokens),
      byModel,
    };
  }
  return out;
}

export function atomicWriteFile(filePath, data, options = {}) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath =
    filePath +
    '.tmp-' +
    process.pid +
    '-' +
    Math.random().toString(36).slice(2, 8);
  let tempAlive = false;
  try {
    fs.writeFileSync(tempPath, data, options);
    tempAlive = true;
    try {
      fs.renameSync(tempPath, filePath);
      tempAlive = false;
    } catch {
      fs.writeFileSync(filePath, data, options);
    }
  } finally {
    if (tempAlive) {
      try {
        fs.unlinkSync(tempPath);
      } catch {}
    }
  }
}

function readJsonFile(filePath) {
  try {
    return { ok: true, value: JSON.parse(fs.readFileSync(filePath, 'utf8')) };
  } catch {
    return { ok: false };
  }
}

function sanitizeNumber(value, fallback, min = -Infinity, max = Infinity) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const ts = Number(raw.ts);
  if (!Number.isFinite(ts)) return null;
  const rec = {
    ts,
    spent5h: typeof raw.spent5h === 'string' ? raw.spent5h.slice(0, 40) : null,
    remWeekly: typeof raw.remWeekly === 'string' ? raw.remWeekly.slice(0, 24) : '--%',
    rem5h: typeof raw.rem5h === 'string' ? raw.rem5h.slice(0, 24) : '--%',
  };
  if (typeof raw.spendKnown === 'boolean') rec.spendKnown = raw.spendKnown;
  if (typeof raw.sessionId === 'string' && raw.sessionId) {
    rec.sessionId = raw.sessionId.slice(0, 100);
  }
  if (typeof raw.opId === 'string' && raw.opId) {
    rec.opId = raw.opId.slice(0, 100);
  }
  if (typeof raw.turnKey === 'string' && raw.turnKey) {
    rec.turnKey = raw.turnKey.slice(0, 120);
  }
  if (typeof raw.model === 'string' && raw.model) {
    rec.model = raw.model.slice(0, 120);
  }
  if (raw.tokens && typeof raw.tokens === 'object') {
    const tokens = {};
    for (const key of ['input', 'cache', 'output', 'total']) {
      const n = Number(raw.tokens[key]);
      if (Number.isFinite(n) && n >= 0) tokens[key] = Math.round(n);
    }
    if (Object.keys(tokens).length) rec.tokens = tokens;
  }
  if (raw.modelUsage && typeof raw.modelUsage === 'object' && !Array.isArray(raw.modelUsage)) {
    const usage = {};
    let count = 0;
    for (const [model, value] of Object.entries(raw.modelUsage)) {
      if (count >= 20 || !value || typeof value !== 'object') continue;
      const tokens = {};
      for (const key of ['input', 'cache', 'output', 'total']) {
        const n = Number(value.tokens?.[key] ?? value[key]);
        if (Number.isFinite(n) && n >= 0) tokens[key] = Math.round(n);
      }
      if (!Object.keys(tokens).length) continue;
      usage[String(model).slice(0, 120)] = {
        tokens,
        steps: Math.max(0, Math.round(Number(value.steps) || 0)),
      };
      count += 1;
    }
    if (count) rec.modelUsage = usage;
  }
  if (Number.isFinite(Number(raw.tokenSteps)) && Number(raw.tokenSteps) > 0) {
    rec.tokenSteps = Math.round(Number(raw.tokenSteps));
  }
  return rec;
}

function parseDataUri(dataUri, kind) {
  if (typeof dataUri !== 'string') return null;
  const match = DATA_URI.exec(dataUri);
  if (!match) return null;
  let mime = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (kind === 'audio') {
    if (!AUDIO_MIME.test(mime)) return null;
    if (mime === 'audio/mp3') mime = 'audio/mpeg';
    if (mime === 'audio/x-m4a') mime = 'audio/mp4';
  } else {
    if (!IMAGE_MIME.test(mime)) return null;
    if (mime === 'image/jpg') mime = 'image/jpeg';
  }
  const bytes = Buffer.from(base64, 'base64');
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) return null;
  return { mime, bytes };
}

function resourceFileName(id) {
  return id + '.bin';
}

function resourceBackupFileName(id) {
  return id + '.bin.bak';
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function sanitizeObservation(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const atMs = Number(raw.atMs);
  if (!Number.isFinite(atMs) || atMs <= 0) return null;
  const weekly = Number(raw.weeklyFraction);
  const five = Number(raw.fiveHourFraction);
  const third = Number(raw.thirdPartyFraction);
  const resetMs = Number(raw.fiveHourResetMs) || 0;
  const validWeekly =
    raw.weeklyFraction != null && Number.isFinite(weekly) && weekly >= 0 && weekly <= 1;
  const validFive =
    raw.fiveHourFraction != null &&
    Number.isFinite(five) &&
    five >= 0 &&
    five <= 1 &&
    resetMs > atMs &&
    resetMs - atMs <= FIVE_HOUR_WINDOW_MAX_MS;
  const validThird =
    raw.thirdPartyFraction != null &&
    Number.isFinite(third) &&
    third >= 0 &&
    third <= 1;
  if (!validWeekly && !validFive && !validThird) return null;
  return {
    atMs,
    account: typeof raw.account === 'string' ? raw.account.slice(0, 160) : '',
    model: typeof raw.model === 'string' ? raw.model.slice(0, 120) : '',
    weeklyFraction: validWeekly ? weekly : null,
    fiveHourFraction: validFive ? five : null,
    fiveHourResetMs: validFive ? resetMs : 0,
    thirdPartyFraction: validThird ? third : null,
    source: typeof raw.source === 'string' ? raw.source.slice(0, 24) : '',
  };
}

export class StateStore {
  constructor(options = {}) {
    this.dataDir = path.resolve(options.dataDir || defaultDataDir());
    this.settingsPath = path.join(this.dataDir, 'settings.json');
    this.settingsBackupPath = path.join(this.dataDir, 'settings.json.bak');
    this.recordsPath = path.join(this.dataDir, 'records.jsonl');
    this.recordsArchivePath = path.join(this.dataDir, 'records-archive.jsonl');
    this.dailySummaryPath = path.join(this.dataDir, 'daily-summary.json');
    this.resourcesIndexPath = path.join(this.dataDir, 'resources.json');
    this.resourcesIndexBackupPath = path.join(this.dataDir, 'resources.json.bak');
    this.resourcesDir = path.join(this.dataDir, 'resources');
    this.metaPath = path.join(this.dataDir, 'store-meta.json');
    this.observationsPath = path.join(this.dataDir, 'quota-observations.jsonl');
    this.legacyPath = path.join(this.dataDir, 'storage.json');
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.rev = 0;
    this.settings = cloneJson(DEFAULT_SETTINGS);
    this.records = [];
    this.resources = [];
    this.observations = [];
    this.archivedTurnKeys = new Set();
    this.archiveCount = 0;
    this.dailySummary = { version: 1, updatedAt: 0, days: {} };
    this._batchDepth = 0;
    this._batchDirty = false;
    this.migratedLegacy = false;
    this._load();
  }

  _exists(filePath) {
    try {
      return fs.existsSync(filePath);
    } catch {
      return false;
    }
  }

  _readJsonWithBackup(mainPath, backupPath) {
    const main = readJsonFile(mainPath);
    if (main.ok) return { value: main.value, recovered: false };
    const backup = readJsonFile(backupPath);
    if (!backup.ok) return null;
    try {
      atomicWriteFile(mainPath, fs.readFileSync(backupPath), { mode: 0o600 });
    } catch {}
    return { value: backup.value, recovered: true };
  }

  _writeWithBackup(filePath, backupPath, data, options = {}) {
    try {
      if (this._exists(filePath)) {
        const previous = fs.readFileSync(filePath);
        let validJson = true;
        try { JSON.parse(previous.toString('utf8')); } catch { validJson = false; }
        if (validJson) atomicWriteFile(backupPath, previous, { mode: 0o600 });
      }
    } catch {}
    atomicWriteFile(filePath, data, options);
  }

  _load() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.resourcesDir, { recursive: true });
    const metaRead = readJsonFile(this.metaPath);
    const meta = metaRead.ok ? metaRead.value : null;

    const newLayoutExists =
      this._exists(this.settingsPath) ||
      this._exists(this.recordsPath) ||
      this._exists(this.resourcesIndexPath) ||
      this._exists(this.settingsBackupPath) ||
      this._exists(this.resourcesIndexBackupPath) ||
      Boolean(meta);

    if (!newLayoutExists && this._exists(this.legacyPath)) {
      this._migrateLegacy();
    } else {
      if (this._exists(this.settingsPath) || this._exists(this.settingsBackupPath)) {
        const settingsRead = this._readJsonWithBackup(this.settingsPath, this.settingsBackupPath);
        if (settingsRead) this.settings = sanitizeSettings(settingsRead.value);
      }
      this.records = [];
      if (this._exists(this.recordsPath)) {
        try {
          const lines = fs
            .readFileSync(this.recordsPath, 'utf8')
            .split(/\r?\n/)
            .filter(Boolean);
          const parsed = [];
          for (const line of lines.slice(-(MAX_RECORDS + RECORD_SLACK))) {
            try {
              const rec = sanitizeRecord(JSON.parse(line));
              if (rec) parsed.push(rec);
            } catch {}
          }
          this.records = parsed.slice(-(MAX_RECORDS + RECORD_SLACK)).reverse();
        } catch {}
      }
      this.resources = [];
      if (this._exists(this.resourcesIndexPath) || this._exists(this.resourcesIndexBackupPath)) {
        const resourcesRead = this._readJsonWithBackup(this.resourcesIndexPath, this.resourcesIndexBackupPath);
        const raw = resourcesRead?.value;
        if (raw) {
          try {
          const items = Array.isArray(raw?.items) ? raw.items : [];
          for (const item of items) {
            if (!item || !RESOURCE_ID.test(String(item.id || ''))) continue;
            const file = path.join(this.resourcesDir, resourceFileName(item.id));
            const backup = path.join(this.resourcesDir, resourceBackupFileName(item.id));
            if (!this._exists(file) && this._exists(backup)) {
              try { atomicWriteFile(file, fs.readFileSync(backup), { mode: 0o600 }); } catch {}
            }
            if (!this._exists(file)) continue;
            this.resources.push({
              id: item.id,
              name: String(item.name || '').trim().slice(0, 80) || '自定义角色',
              mime: String(item.mime || 'image/png'),
              kind: RESOURCE_KIND.has(item.kind) ? item.kind : 'role',
              size: sanitizeNumber(item.size, 0, 0),
              createdAt: sanitizeNumber(item.createdAt, 0, 0),
            });
          }
          } catch {}
        }
      }
      this.rev = sanitizeNumber(meta?.rev, 0, 0);
    }

    this.archivedTurnKeys.clear();
    this.archiveCount = 0;
    if (this._exists(this.recordsArchivePath)) {
      try {
        const lines = fs.readFileSync(this.recordsArchivePath, 'utf8').split(/\r?\n/).filter(Boolean);
        this.archiveCount = lines.length;
        for (const line of lines) {
          try {
            const rec = sanitizeRecord(JSON.parse(line));
            if (rec?.turnKey) this.archivedTurnKeys.add(rec.turnKey);
          } catch {}
        }
      } catch {}
    }

    this.observations = [];
    if (this._exists(this.observationsPath)) {
      try {
        const lines = fs
          .readFileSync(this.observationsPath, 'utf8')
          .split(/\r?\n/)
          .filter(Boolean);
        for (const line of lines.slice(-MAX_OBSERVATIONS)) {
          try {
            const obs = sanitizeObservation(JSON.parse(line));
            if (obs) this.observations.push(obs);
          } catch {}
        }
      } catch {}
    }

    // 365 天持久化日汇总：优先读表；缺失/损坏/旧版本数据则在启动时从活动 + 归档重建一次。
    let summaryLoaded = false;
    if (this._exists(this.dailySummaryPath)) {
      const summaryRead = readJsonFile(this.dailySummaryPath);
      if (summaryRead.ok && summaryRead.value && summaryRead.value.days && typeof summaryRead.value.days === 'object') {
        this.dailySummary = sanitizeDailySummary(summaryRead.value);
        summaryLoaded = true;
      }
    }
    if (!summaryLoaded) this._rebuildDailySummary();
  }

  _migrateLegacy() {
    let legacy = null;
    try {
      legacy = new StorageMirror({ filePath: this.legacyPath }).snapshot;
    } catch {}
    const snap = normalizeSnapshot(legacy);
    if (!snap) {
      this._writeSettings();
      this._writeResourcesIndex();
      this._writeMeta();
      return;
    }
    this.migratedLegacy = true;
    this.rev = snap.rev;
    try {
      this.settings = sanitizeSettings(JSON.parse(snap.settings));
    } catch {
      this.settings = cloneJson(DEFAULT_SETTINGS);
    }
    try {
      const recs = JSON.parse(snap.records);
      if (Array.isArray(recs)) {
        this.records = recs
          .map(sanitizeRecord)
          .filter(Boolean)
          .slice(0, MAX_RECORDS);
      }
    } catch {}
    let legacyResources = { roles: [], gifs: [] };
    try {
      legacyResources = JSON.parse(snap.resources);
    } catch {}
    for (const kind of ['roles', 'gifs']) {
      const list = Array.isArray(legacyResources[kind]) ? legacyResources[kind] : [];
      for (const item of list.slice(0, MAX_RESOURCES)) {
        const id = String(item?.id || '');
        if (!RESOURCE_ID.test(id)) continue;
        const parsed = parseDataUri(item.uri);
        if (!parsed) continue;
        try {
          atomicWriteFile(
            path.join(this.resourcesDir, resourceFileName(id)),
            parsed.bytes,
            { mode: 0o600 }
          );
          this.resources.push({
            id,
            name: String(item.name || '').trim().slice(0, 80) || '自定义角色',
            mime: parsed.mime,
            kind: kind === 'gifs' ? 'gif' : 'role',
            size: parsed.bytes.length,
            createdAt: this.now(),
          });
        } catch {}
      }
    }
    this._writeSettings();
    this._writeRecords();
    this._writeResourcesIndex();
    this._writeMeta();
  }

  _writeSettings() {
    this._writeWithBackup(
      this.settingsPath,
      this.settingsBackupPath,
      JSON.stringify(this.settings, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
  }

  _writeRecords() {
    const chronological = this.records.slice().reverse();
    const body = chronological.map((r) => JSON.stringify(r)).join('\n');
    atomicWriteFile(
      this.recordsPath,
      body ? body + '\n' : '',
      { encoding: 'utf8', mode: 0o600 }
    );
  }

  _writeResourcesIndex() {
    this._writeWithBackup(
      this.resourcesIndexPath,
      this.resourcesIndexBackupPath,
      JSON.stringify({ version: 1, items: this.resources }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
  }

  _writeMeta() {
    atomicWriteFile(
      this.metaPath,
      JSON.stringify({ version: 1, rev: this.rev, updatedAt: new Date(this.now()).toISOString() }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
  }

  _accumulateDailyRecord(rec) {
    if (!rec) return;
    const key = dailyKeyOf(rec.ts);
    const days = this.dailySummary.days;
    if (!days[key]) days[key] = { key, records: 0, tokens: emptyTokens(), byModel: {} };
    const bucket = days[key];
    const { tokens, mix } = recordDayMix(rec);
    bucket.records += 1;
    addTokenCounts(bucket.tokens, tokens);
    for (const [model, modelTokens] of mix) {
      if (!bucket.byModel[model]) bucket.byModel[model] = emptyTokens();
      addTokenCounts(bucket.byModel[model], modelTokens);
    }
  }

  _pruneDailySummary() {
    const cutoffKey = dailyKeyOf(this.now() - DAILY_SUMMARY_DAYS * 24 * 60 * 60 * 1000);
    const days = this.dailySummary.days;
    for (const key of Object.keys(days)) {
      if (key < cutoffKey) delete days[key];
    }
    const keys = Object.keys(days).sort();
    for (let i = 0; i < keys.length - (DAILY_SUMMARY_DAYS + 1); i += 1) delete days[keys[i]];
  }

  _writeDailySummary() {
    this._pruneDailySummary();
    this.dailySummary.version = 1;
    this.dailySummary.updatedAt = this.now();
    try {
      atomicWriteFile(
        this.dailySummaryPath,
        JSON.stringify(this.dailySummary),
        { encoding: 'utf8', mode: 0o600 }
      );
    } catch {}
  }

  _rebuildDailySummary() {
    this.dailySummary = { version: 1, updatedAt: 0, days: {} };
    for (const rec of this.records) this._accumulateDailyRecord(rec);
    if (this._exists(this.recordsArchivePath)) {
      try {
        const lines = fs.readFileSync(this.recordsArchivePath, 'utf8').split(/\r?\n/).filter(Boolean);
        for (const line of lines) {
          try {
            const rec = sanitizeRecord(JSON.parse(line));
            if (rec) this._accumulateDailyRecord(rec);
          } catch {}
        }
      } catch {}
    }
    this._writeDailySummary();
  }

  _bump() {
    this.rev += 1;
    if (this._batchDepth > 0) {
      this._batchDirty = true;
      return;
    }
    this._writeMeta();
  }

  getStateBundle() {
    return {
      rev: this.rev,
      settings: cloneJson(this.settings),
      records: cloneJson(this.records.slice(0, MAX_RECORDS)),
      resources: cloneJson(this.resources),
    };
  }

  _archiveRecords(list) {
    if (!Array.isArray(list) || !list.length) return;
    const body = list.slice().reverse().map((r) => JSON.stringify(r)).join('\n') + '\n';
    let appended = false;
    try {
      fs.appendFileSync(this.recordsArchivePath, body, { encoding: 'utf8', mode: 0o600 });
      appended = true;
    } catch {
      try {
        fs.mkdirSync(path.dirname(this.recordsArchivePath), { recursive: true });
        fs.appendFileSync(this.recordsArchivePath, body, { encoding: 'utf8', mode: 0o600 });
        appended = true;
      } catch {}
    }
    if (appended) {
      this.archiveCount += list.length;
      for (const rec of list) {
        if (rec && rec.turnKey) this.archivedTurnKeys.add(rec.turnKey);
      }
    }
  }

  addRecord(rawRecord) {
    const rec = sanitizeRecord(rawRecord);
    if (!rec) return null;
    if (rec.opId) {
      const existing = this.records.find((r) => r.opId === rec.opId);
      if (existing) return existing;
    }
    if (rec.turnKey) {
      const existing = this.records.find((r) => r.turnKey === rec.turnKey);
      if (existing) return existing;
      if (this.archivedTurnKeys.has(rec.turnKey)) return rec;
    }
    this.records.unshift(rec);
    const cutoff = this.now() - RECORD_RETENTION_MS;
    const oldest = this.records[this.records.length - 1];
    if (this.records.length > MAX_RECORDS + RECORD_SLACK || (oldest && oldest.ts < cutoff)) {
      const keep = [];
      const archive = [];
      for (const item of this.records) {
        if (archive.length === 0 && keep.length < MAX_RECORDS && item.ts >= cutoff) keep.push(item);
        else archive.push(item);
      }
      this.records = keep;
      this._archiveRecords(archive);
      this._writeRecords();
    } else {
      try {
        fs.appendFileSync(this.recordsPath, JSON.stringify(rec) + '\n', {
          encoding: 'utf8',
          mode: 0o600,
        });
      } catch {
        this._writeRecords();
      }
    }
    this._accumulateDailyRecord(rec);
    this._writeDailySummary();
    this._bump();
    return rec;
  }

  clearRecords() {
    this.records = [];
    this._writeRecords();
    this._rebuildDailySummary();
    this._bump();
  }

  deleteRecord(recordKey) {
    const key = String(recordKey || '');
    if (!key) return { ok: false, error: 'missing record key' };
    const idx = this.records.findIndex((r) => r.turnKey === key || r.opId === key);
    if (idx < 0) return { ok: true, missing: true };
    const removed = this.records.splice(idx, 1)[0];
    this._writeRecords();
    this._rebuildDailySummary();
    this._bump();
    return { ok: true, removed };
  }

  queryArchive(op = {}) {
    const cutoff = Number.isFinite(Number(op.cutoff)) ? Number(op.cutoff) : 0;
    const model = typeof op.model === 'string' && op.model && op.model !== 'all' ? op.model : '';
    const text = typeof op.text === 'string' ? op.text.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(200, Math.round(Number(op.limit) || 60)));
    const offset = Math.max(0, Math.min(100000, Math.round(Number(op.offset) || 0)));
    let lines = [];
    try {
      lines = fs.readFileSync(this.recordsArchivePath, 'utf8').split(/\r?\n/).filter(Boolean);
    } catch {}
    let total = 0;
    let matched = 0;
    const records = [];
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      let rec;
      try { rec = sanitizeRecord(JSON.parse(lines[i])); } catch {}
      if (!rec) continue;
      total += 1;
      if (cutoff > 0 && rec.ts < cutoff) continue;
      if (model && rec.model !== model) continue;
      if (text) {
        const hay = [rec.model, rec.sessionId, rec.spent5h, rec.remWeekly, rec.rem5h, JSON.stringify(rec.tokens || {}), JSON.stringify(rec.modelUsage || {})].join(' ').toLowerCase();
        if (!hay.includes(text)) continue;
      }
      matched += 1;
      if (matched > offset && records.length < limit) records.push(rec);
    }
    return { records, total, matched, offset, limit, archiveCount: this.archiveCount || lines.length };
  }

  exportArchive() {
    let jsonl = '';
    let count = 0;
    try {
      jsonl = fs.readFileSync(this.recordsArchivePath, 'utf8');
      count = jsonl.split(/\r?\n/).filter(Boolean).length;
    } catch {}
    return { ok: true, jsonl, count };
  }

  summarizeLedger(op = {}) {
    const cutoff = Number.isFinite(Number(op.cutoff)) ? Number(op.cutoff) : 0;
    const model = typeof op.model === 'string' && op.model && op.model !== 'all' ? op.model : '';
    const text = typeof op.text === 'string' ? op.text.trim().toLowerCase() : '';
    const matches = (rec) => {
      if (!rec) return false;
      if (cutoff > 0 && rec.ts < cutoff) return false;
      if (model && rec.model !== model) return false;
      if (text) {
        const hay = [rec.model, rec.sessionId, rec.spent5h, rec.remWeekly, rec.rem5h, JSON.stringify(rec.tokens || {}), JSON.stringify(rec.modelUsage || {})].join(' ').toLowerCase();
        if (!hay.includes(text)) return false;
      }
      return true;
    };
    const records = [];
    for (const rec of this.records) if (matches(rec)) records.push(rec);
    try {
      const lines = fs.readFileSync(this.recordsArchivePath, 'utf8').split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        let rec;
        try { rec = sanitizeRecord(JSON.parse(line)); } catch {}
        if (rec && matches(rec)) records.push(rec);
      }
    } catch {}
    const emptyTokens = () => ({ input: 0, cache: 0, output: 0, total: 0 });
    const addTokens = (target, src) => {
      for (const key of ['input', 'cache', 'output', 'total']) target[key] += Number(src && src[key]) || 0;
    };
    const totals = { records: 0, tokens: emptyTokens(), byModel: {} };
    const byDay = new Map();
    const byMonth = new Map();
    const byModel = new Map();
    for (const rec of records) {
      let tokens = rec.tokens || null;
      if (!tokens && rec.modelUsage) {
        tokens = emptyTokens();
        for (const usage of Object.values(rec.modelUsage)) addTokens(tokens, usage.tokens || {});
      }
      if (!tokens) tokens = emptyTokens();
      const d = new Date(rec.ts);
      const dayKey = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const monthKey = dayKey.slice(0, 7);
      totals.records += 1;
      addTokens(totals.tokens, tokens);
      for (const [key, map] of [[dayKey, byDay], [monthKey, byMonth]]) {
        if (!map.has(key)) map.set(key, { key, records: 0, tokens: emptyTokens(), byModel: {} });
        const bucket = map.get(key);
        bucket.records += 1;
        addTokens(bucket.tokens, tokens);
      }
      const mix = rec.modelUsage && Object.keys(rec.modelUsage).length
        ? Object.entries(rec.modelUsage).map(([name, usage]) => [name, usage.tokens || {}, usage.steps || 0])
        : (rec.model ? [[rec.model, tokens, rec.tokenSteps || 0]] : []);
      for (const [name, modelTokens, steps] of mix) {
        for (const bag of [totals.byModel, byDay.get(dayKey).byModel, byMonth.get(monthKey).byModel]) {
          if (!bag[name]) bag[name] = emptyTokens();
          addTokens(bag[name], modelTokens);
        }
        if (!byModel.has(name)) byModel.set(name, { model: name, records: 0, steps: 0, tokens: emptyTokens() });
        const bucket = byModel.get(name);
        bucket.records += 1;
        bucket.steps += Number(steps) || 0;
        addTokens(bucket.tokens, modelTokens);
      }
    }
    return {
      generatedAt: this.now(),
      totals,
      byDay: Array.from(byDay.values()).sort((a, b) => b.key.localeCompare(a.key)),
      byMonth: Array.from(byMonth.values()).sort((a, b) => b.key.localeCompare(a.key)),
      byModel: Array.from(byModel.values()).sort((a, b) => b.tokens.total - a.tokens.total),
      history: {
        updatedAt: this.dailySummary.updatedAt,
        days: Object.values(this.dailySummary.days).slice().sort((a, b) => b.key.localeCompare(a.key)),
      },
    };
  }

  addResource(raw) {
    const id = String(raw?.id || '');
    if (!RESOURCE_ID.test(id)) return { ok: false, error: 'invalid resource id' };
    const name =
      (typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '') ||
      '自定义角色';
    const kind = RESOURCE_KIND.has(raw.kind) ? raw.kind : 'role';
    const parsed = parseDataUri(raw.dataUri, kind);
    if (!parsed) return { ok: false, error: 'invalid image data' };
    const existing = this.resources.find((r) => r.id === id);
    if (!existing && this.resources.length >= MAX_RESOURCES) {
      return { ok: false, error: 'too many resources' };
    }
    try {
      const mainPath = path.join(this.resourcesDir, resourceFileName(id));
      if (existing && this._exists(mainPath)) {
        try {
          atomicWriteFile(
            path.join(this.resourcesDir, resourceBackupFileName(id)),
            fs.readFileSync(mainPath),
            { mode: 0o600 }
          );
        } catch {}
      }
      atomicWriteFile(
        mainPath,
        parsed.bytes,
        { mode: 0o600 }
      );
    } catch {
      return { ok: false, error: 'resource write failed' };
    }
    const meta = {
      id,
      name,
      mime: parsed.mime,
      kind,
      size: parsed.bytes.length,
      createdAt: existing?.createdAt || this.now(),
    };
    if (existing) Object.assign(existing, meta);
    else this.resources.push(meta);
    this._writeResourcesIndex();
    this._bump();
    return { ok: true, resource: cloneJson(meta) };
  }

  deleteResource(id) {
    const idx = this.resources.findIndex((r) => r.id === id);
    if (idx < 0) return { ok: true, missing: true };
    this.resources.splice(idx, 1);
    try {
      fs.unlinkSync(path.join(this.resourcesDir, resourceFileName(id)));
    } catch {}
    try {
      fs.unlinkSync(path.join(this.resourcesDir, resourceBackupFileName(id)));
    } catch {}
    this._writeResourcesIndex();
    this._bump();
    return { ok: true };
  }

  readResourceDataUri(id) {
    if (!RESOURCE_ID.test(String(id || ''))) return null;
    const meta = this.resources.find((r) => r.id === id);
    if (!meta) return null;
    try {
      const bytes = fs.readFileSync(
        path.join(this.resourcesDir, resourceFileName(id))
      );
      if (bytes.length > MAX_UPLOAD_BYTES) return null;
      return 'data:' + meta.mime + ';base64,' + bytes.toString('base64');
    } catch {}
    try {
      const bytes = fs.readFileSync(
        path.join(this.resourcesDir, resourceBackupFileName(id))
      );
      if (bytes.length > MAX_UPLOAD_BYTES) return null;
      return 'data:' + meta.mime + ';base64,' + bytes.toString('base64');
    } catch {}
    return null;
  }

  applySettingsPatch(changes) {
    const before = JSON.stringify(this.settings);
    this.settings = mergeSettings(this.settings, changes);
    if (JSON.stringify(this.settings) !== before) {
      this._writeSettings();
      this._bump();
      return true;
    }
    return false;
  }

  applyOps(ops) {
    const results = [];
    if (!Array.isArray(ops)) return results;
    this._batchDepth += 1;
    try {
      for (const op of ops) {
        if (!op || typeof op !== 'object') continue;
        const id = String(op.id || '');
        try {
          switch (op.type) {
            case 'settings.patch':
              this.applySettingsPatch(op.changes || {});
              results.push({ id, ok: true });
              break;
            case 'records.add':
              if (!this.addRecord(op.record)) throw new Error('invalid record');
              results.push({ id, ok: true });
              break;
            case 'records.clear':
              this.clearRecords();
              results.push({ id, ok: true });
              break;
            case 'records.delete': {
              const res = this.deleteRecord(String(op.recordKey || op.turnKey || op.key || ''));
              if (!res.ok) throw new Error(res.error || 'record delete failed');
              results.push({ id, ok: true });
              break;
            }
            case 'resources.add': {
              const res = this.addResource(op.resource || {});
              if (!res.ok) throw new Error(res.error || 'resource add failed');
              results.push({ id, ok: true });
              break;
            }
            case 'resources.delete': {
              const res = this.deleteResource(String(op.id2 || op.resourceId || ''));
              if (!res.ok) throw new Error(res.error || 'resource delete failed');
              results.push({ id, ok: true });
              break;
            }
            default:
              results.push({ id, ok: false, error: 'unknown operation' });
          }
        } catch (error) {
          results.push({ id, ok: false, error: String(error?.message || error) });
        }
      }
    } finally {
      this._batchDepth = Math.max(0, this._batchDepth - 1);
      if (this._batchDepth === 0 && this._batchDirty) {
        this._batchDirty = false;
        this._writeMeta();
      }
    }
    return results;
  }

  appendObservation(obs) {
    if (!obs || typeof obs !== 'object') return false;
    const clean = sanitizeObservation(obs);
    if (!clean) return false;
    this.observations.push(clean);
    if (this.observations.length > MAX_OBSERVATIONS) {
      this.observations = this.observations.slice(-MAX_OBSERVATIONS);
      this._writeObservations();
    } else {
      try {
        fs.appendFileSync(this.observationsPath, JSON.stringify(clean) + '\n', {
          encoding: 'utf8',
          mode: 0o600,
        });
      } catch {
        this._writeObservations();
      }
    }
    return true;
  }

  _writeObservations() {
    const body = this.observations.map((o) => JSON.stringify(o)).join('\n');
    atomicWriteFile(
      this.observationsPath,
      body ? body + '\n' : '',
      { encoding: 'utf8', mode: 0o600 }
    );
  }

  getDiagnostics() {
    return {
      dataDir: this.dataDir,
      rev: this.rev,
      migratedLegacy: this.migratedLegacy,
      settingsFile: path.basename(this.settingsPath),
      recordsFile: path.basename(this.recordsPath),
      recordCount: this.records.length,
      archiveCount: this.archiveCount,
      dailySummaryDays: Object.keys(this.dailySummary.days).length,
      resourceCount: this.resources.length,
      observationCount: this.observations.length,
    };
  }
}
