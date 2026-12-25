// Download the pinned official ONNX Runtime native library and stage it
// as a Tauri resource (src-tauri/resources/ort/), so installers bundle
// it instead of relying on a system-wide library or a build-machine
// download inside ort-sys. The archive SHA-256 is pinned; the staged
// library is gitignored build input, never committed.
// Currently pinned: Linux x86_64 (the verified installer target).
// Other platforms fail loudly here until their asset + checksum are
// pinned and verified the same way.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, copyFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '1.22.0';
const ASSETS = {
  'linux-x64': {
    file: `onnxruntime-linux-x64-${VERSION}.tgz`,
    sha256: '8344d55f93d5bc5021ce342db50f62079daf39aaafb5d311a451846228be49b3',
    lib: 'lib/libonnxruntime.so.1.22.0',
    staged: 'libonnxruntime.so.1',
  },
};
const key = `${process.platform}-${process.arch}`;
const asset = ASSETS[key];
if (!asset) {
  console.error(`prepare-ort: no pinned ONNX Runtime ${VERSION} asset for ${key} yet; ` +
    'pin the official release archive + SHA-256 in scripts/prepare-ort.mjs first.');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = path.join(root, 'src-tauri', 'target', 'ort-cache');
const stagedDir = path.join(root, 'src-tauri', 'resources', 'ort');
mkdirSync(cache, { recursive: true });
mkdirSync(stagedDir, { recursive: true });
const archive = path.join(cache, asset.file);
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
// Fast path for repeated desktop:dev runs: staged files present and the
// cached archive still matches the pinned checksum.
const staged = [asset.staged, 'LICENSE', 'ThirdPartyNotices.txt']
  .map((f) => path.join(stagedDir, f));
if (staged.every((f) => existsSync(f)) && existsSync(archive) && sha(archive) === asset.sha256) {
  console.log(`prepare-ort: ONNX Runtime ${VERSION} (${key}) already staged`);
  process.exit(0);
}
if (!existsSync(archive) || sha(archive) !== asset.sha256) {
  const url = `https://github.com/microsoft/onnxruntime/releases/download/v${VERSION}/${asset.file}`;
  console.log(`prepare-ort: downloading ${url}`);
  // curl/wget honour the system proxy environment; Node fetch does not.
  let r = spawnSync('curl', ['-fL', '--retry', '2', '-o', archive, url], { stdio: 'inherit' });
  if (r.error || r.status !== 0) {
    r = spawnSync('wget', ['-O', archive, url], { stdio: 'inherit' });
  }
  if (r.error || r.status !== 0) { console.error('prepare-ort: download failed (need curl or wget)'); process.exit(1); }
}
const actual = sha(archive);
if (actual !== asset.sha256) {
  console.error(`prepare-ort: SHA-256 mismatch for ${asset.file}: got ${actual}, pinned ${asset.sha256}`);
  process.exit(1);
}
const extract = path.join(cache, 'extract');
rmSync(extract, { recursive: true, force: true });
mkdirSync(extract, { recursive: true });
const tar = spawnSync('tar', ['xzf', archive, '--no-same-owner', '-C', extract], { stdio: 'inherit' });
if (tar.error || tar.status !== 0) { console.error('prepare-ort: tar extraction failed'); process.exit(1); }
const base = path.join(extract, asset.file.replace(/\.tgz$/, ''));
copyFileSync(path.join(base, asset.lib), path.join(stagedDir, asset.staged));
copyFileSync(path.join(base, 'LICENSE'), path.join(stagedDir, 'LICENSE'));
copyFileSync(path.join(base, 'ThirdPartyNotices.txt'), path.join(stagedDir, 'ThirdPartyNotices.txt'));
console.log(`prepare-ort: ONNX Runtime ${VERSION} (${key}) staged at ${path.join(stagedDir, asset.staged)}`);
