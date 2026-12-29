#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'agy-hajimi-widget');
const file = path.join(dataDir, 'todos.json');

function load() {
  try {
    if (!fs.existsSync(file)) return [];
    const arr = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function save(list) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list.slice(0, 30), null, 2), 'utf8');
}

const [cmd = 'list', ...rest] = process.argv.slice(2);
const arg = rest.join(' ').trim();
const list = load();

if (cmd === 'add') {
  if (!arg) { console.error('Usage: node todo.mjs add <text>'); process.exit(1); }
  list.unshift({ id: 'td_' + Date.now().toString(36), text: arg.slice(0, 60), done: false });
  save(list);
  console.log('ADDED:', arg.slice(0, 60));
} else if (cmd === 'done' || cmd === 'undone') {
  const idx = Number(arg) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
    console.error('Invalid index'); process.exit(1);
  }
  list[idx].done = cmd === 'done';
  save(list);
  console.log((cmd === 'done' ? 'DONE:' : 'UNDONE:'), list[idx].text);
} else if (cmd === 'del' || cmd === 'remove') {
  const idx = Number(arg) - 1;
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) {
    console.error('Invalid index'); process.exit(1);
  }
  const [removed] = list.splice(idx, 1);
  save(list);
  console.log('DELETED:', removed.text);
} else if (cmd === 'clear') {
  save(list.filter((t) => !t.done));
  console.log('CLEARED_DONE');
} else {
  if (!list.length) console.log('(empty)');
  else list.forEach((t, i) => console.log(`${i + 1}. [${t.done ? 'x' : ' '}] ${t.text}`));
}
