import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const meta = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
const version = String(meta.version || '0.0.0');
const stageName = `agy-hajimi-widget-${version}`;
const distDir = path.join(root, 'dist');
const stageDir = path.join(distDir, stageName);
const tarPath = path.join(distDir, `${stageName}.tar.gz`);
const include = ['plugin.json', 'README.md', 'README.en.md', 'LICENSE', 'PROVENANCE.md', 'THIRD_PARTY_NOTICES.md', 'agy-market.json', 'assets', 'sidecars'];

// Official Antigravity v1 plugin.json allowed top-level keys.
const allowedKeys = new Set(['$schema', 'name', 'displayName', 'description', 'version', 'disabled', 'logo', 'suggestedPrompts', 'skills', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions']);
const badKeys = Object.keys(meta).filter((k) => !allowedKeys.has(k));
if (badKeys.length) throw new Error('plugin.json has unsupported top-level keys: ' + badKeys.join(', '));
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.name || '')) throw new Error('plugin.json name must be kebab-case');
if (meta.logo && !fs.existsSync(path.join(root, meta.logo))) throw new Error('plugin.json logo path missing: ' + meta.logo);

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
const copyFilter = (src) => {
  const st = fs.lstatSync(src);
  if (st.isSymbolicLink()) return false;
  const base = path.basename(src);
  if (base === '.DS_Store' || base === 'node_modules' || base === '.git') return false;
  return true;
};
for (const rel of include) {
  const src = path.join(root, rel);
  if (!fs.existsSync(src)) throw new Error('release input missing: ' + rel);
  fs.cpSync(src, path.join(stageDir, rel), { recursive: true, filter: copyFilter });
}
// Self-contained sanity checks for the staged package.
const required = ['plugin.json', 'README.md', 'assets/logo.png', 'assets/hajimi-chan.png', 'sidecars/widget/sidecar.json', 'sidecars/widget/main.mjs', 'sidecars/widget/renderer.mjs', 'sidecars/widget/settings.mjs'];
for (const rel of required) {
  if (!fs.existsSync(path.join(stageDir, rel))) throw new Error('staged release missing: ' + rel);
}
const sidecarMeta = JSON.parse(fs.readFileSync(path.join(stageDir, 'sidecars/widget/sidecar.json'), 'utf8'));
if (!sidecarMeta.command && !sidecarMeta.builtin) throw new Error('sidecar.json must declare command or builtin');
if (sidecarMeta.agent_permissions && Object.keys(sidecarMeta.agent_permissions).some((k) => !['workspace_uris', 'access_grants'].includes(k))) {
  throw new Error('sidecar.json has unsupported agent_permissions fields');
}
const tar = spawnSync('tar', ['-czf', tarPath, '-C', distDir, stageName], { stdio: 'inherit' });
if (tar.status !== 0) throw new Error('tar failed with exit ' + tar.status);
const size = fs.statSync(tarPath).size;
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(tarPath)).digest('hex');
const listing = spawnSync('tar', ['-tzf', tarPath], { encoding: 'utf8' });
const files = String(listing.stdout || '').split(/\r?\n/).filter(Boolean);
console.log(JSON.stringify({ stage: stageDir, tarball: tarPath, bytes: size, sha256, entries: files.length, sample: files.slice(0, 12) }, null, 2));
