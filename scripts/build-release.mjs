import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = pkg.releaseVersion ?? pkg.version;
if (!/^\d+\.\d+(?:\.\d+){0,2}$/.test(version)) throw new Error('Invalid release version');
const out = join(root, 'output/releases'); mkdirSync(out, { recursive: true });
const logPath = join(out, `baota-build-${Date.now()}.log`); const logs = [];
function run(command, args, options = {}) {
  const r = spawnSync(command, args, { cwd: root, encoding: 'utf8', ...options });
  logs.push(`$ ${command} ${args.join(' ')}\n${r.stdout || ''}${r.stderr || ''}`); writeFileSync(logPath, logs.join('\n'));
  if (r.error || r.status !== 0) throw new Error(`Build failed; see ${logPath}`, { cause: r.error }); return r.stdout.trim();
}
const commit = run('git', ['rev-parse', 'HEAD']);
const dirty = !!run('git', ['status', '--porcelain']);
if (dirty && !process.argv.includes('--allow-dirty')) throw new Error('Commit source changes first');
if (!process.env.npm_execpath) throw new Error('Use npm run build:release');
const label = `mingrensha-v${version}`; const zip = join(out, `${label}-baota-linux-amd64.zip`);
if (existsSync(zip)) throw new Error(`Archive already exists: ${zip}`);
console.log(`Building native Linux Baota package ${version}`);
run(process.execPath, [process.env.npm_execpath, 'run', 'build']);
run(process.execPath, [process.env.npm_execpath, 'run', 'build:admin']);
run(process.execPath, [join(root, 'scripts/check-static-build.mjs')]);
const stage = join(out, `baota-stage-${Date.now()}`, label); mkdirSync(stage, { recursive: true });
const releaseID = `v${version}-${commit.slice(0, 12)}`;
const release = join(stage, 'releases', releaseID); mkdirSync(join(release, 'bin'), { recursive: true });
const go = process.env.GO_BIN || 'go';
run(go, ['build', '-mod=readonly', '-trimpath', '-ldflags=-s -w', '-o', join(release, 'bin/mingrensha'), './cmd/server'], { cwd: join(root, 'backend'), env: { ...process.env, GOTOOLCHAIN: 'local', CGO_ENABLED: '0', GOOS: 'linux', GOARCH: 'amd64' } });
const bytes = readFileSync(join(release, 'bin/mingrensha'));
if (bytes.subarray(0, 4).toString('hex') !== '7f454c46' || bytes.readUInt16LE(18) !== 62) throw new Error('Invalid amd64 ELF');
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]); }
function copy(from, to) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); }
for (const file of files(join(root, 'dist'))) copy(file, join(release, 'web', relative(join(root, 'dist'), file)));
for (const file of ['start.sh', 'stop.sh', '.env.example', 'scripts/lib/lifecycle.sh', 'scripts/activate.sh', 'scripts/rollback.sh', 'scripts/backup.sh', 'scripts/render-nginx.sh', 'deploy/baota/nginx.conf.example', 'deploy/baota/DEPLOY.md']) copy(join(root, file), join(stage, file));
copy(join(root, 'deploy/baota/DEPLOY.md'), join(stage, 'DEPLOY.md'));
copy(join(root, 'deploy/baota/ONLINE.md'), join(stage, 'ONLINE.md'));
copy(join(root, 'deploy/baota/ONLINE.md'), join(stage, 'deploy/baota/ONLINE.md'));
const metadata = { version, commit, dirty, builtAt: new Date().toISOString(), go: run(go, ['version']), platform: 'linux/amd64', deployment: 'baota-native-nginx', schema: 7, multiplayer: 'identity5-skills-v2', compatibleEngines: ['identity5-basic-v1','identity5-skills-v2'], linuxRuntimeVerified: false };
writeFileSync(join(release, 'release.json'), JSON.stringify(metadata, null, 2) + '\n');
mkdirSync(join(stage, 'run'), { recursive: true }); writeFileSync(join(stage, 'run/candidate'), releaseID + '\n');
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
writeFileSync(join(stage, 'SHA256SUMS'), files(stage).sort().map(f => `${sha(f)}  ${relative(stage, f).replaceAll('\\', '/')}`).join('\n') + '\n');
if (process.platform === 'win32') run('tar.exe', ['-a', '-cf', zip, '-C', dirname(stage), label]);
else run('zip', ['-r', zip, label], { cwd: dirname(stage) });
writeFileSync(`${zip}.sha256`, `${sha(zip)}  ${label}-baota-linux-amd64.zip\n`);
console.log(JSON.stringify({ zip, sha256: sha(zip), stage, files: files(stage).length, commit, dirty, buildLog: logPath }, null, 2));
