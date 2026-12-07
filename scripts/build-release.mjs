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
// The Baota archive includes the complete sealed art tree; use its own origin.
const webEnv = { ...process.env, VITE_MRS_ART_DELIVERY: 'local' };
run(process.execPath, [process.env.npm_execpath, 'run', 'build'], {env: webEnv});
run(process.execPath, [process.env.npm_execpath, 'run', 'build:admin'], {env: webEnv});
run(process.execPath, [join(root, 'scripts/check-static-build.mjs')]);
const stage = join(out, `baota-stage-${Date.now()}`, label); mkdirSync(stage, { recursive: true });
const releaseID = `v${version}-${commit.slice(0, 12)}`;
const release = join(stage, 'releases', releaseID); mkdirSync(join(release, 'bin'), { recursive: true });
const go = process.env.GO_BIN || 'go';
run(go, ['build', '-buildvcs=false', '-mod=readonly', '-trimpath', '-ldflags=-s -w', '-o', join(release, 'bin/mingrensha'), './cmd/server'], { cwd: join(root, 'backend'), env: { ...process.env, GOTOOLCHAIN: 'local', CGO_ENABLED: '0', GOOS: 'linux', GOARCH: 'amd64' } });
const bytes = readFileSync(join(release, 'bin/mingrensha'));
if (bytes.subarray(0, 4).toString('hex') !== '7f454c46' || bytes.readUInt16LE(18) !== 62) throw new Error('Invalid amd64 ELF');
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]); }
function copy(from, to) { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); }
for (const file of files(join(root, 'dist'))) copy(file, join(release, 'web', relative(join(root, 'dist'), file)));
run(process.execPath, ['scripts/stage-character-packages.mjs', join(release, 'character-packages')]);
copy(join(root,'docs/角色包框架与资源更新.md'), join(stage,'角色包框架与资源更新.md'));
for (const name of ['角色包规则接口-v2.md','正式角色包管理与恢复.md']) copy(join(root,'docs',name),join(stage,name));
copy(join(root,'docs/schemas/character-package-v2.schema.json'),join(stage,'schemas/character-package-v2.schema.json'));
copy(join(root,'content/base/standard.json'),join(release,'rules/standard.json'));
copy(join(root,'examples/firstguest-1.0.0.mrs-character.zip'),join(stage,'examples/firstguest-1.0.0.mrs-character.zip'));
run(go,['build','-buildvcs=false','-mod=readonly','-trimpath','-ldflags=-s -w','-o',join(release,'bin/packctl'),'./cmd/packctl'],
  {cwd:join(root,'backend'),env:{...process.env,GOTOOLCHAIN:'local',CGO_ENABLED:'0',GOOS:'linux',GOARCH:'amd64'}});
copy(join(root, 'docs/v0.1.5.9本地Go引擎迁移说明.md'), join(stage, 'LOCAL_ENGINE.md'));
const releaseNotes=join(root,`docs/v${version}更新说明.md`);
if(existsSync(releaseNotes))copy(releaseNotes,join(stage,'RELEASE_NOTES.md'));
for (const file of ['start.sh', 'stop.sh', '.env.example', 'scripts/lib/lifecycle.sh', 'scripts/activate.sh', 'scripts/rollback.sh', 'scripts/backup.sh', 'scripts/render-nginx.sh', 'deploy/baota/nginx.conf.example', 'deploy/baota/DEPLOY.md']) copy(join(root, file), join(stage, file));
copy(join(root, 'deploy/baota/DEPLOY.md'), join(stage, 'DEPLOY.md'));
copy(join(root, 'deploy/baota/ONLINE.md'), join(stage, 'ONLINE.md'));
copy(join(root, 'deploy/baota/ONLINE.md'), join(stage, 'deploy/baota/ONLINE.md'));
const metadata = { version, commit, dirty, builtAt: new Date().toISOString(), go: run(go, ['version']), platform: 'linux/amd64', deployment: 'baota-native-nginx', schema: readdirSync(join(root,'backend/migrations')).filter(name => /^\d+_.*\.sql$/.test(name)).length, localEngine:'local-go-wasm-v1',localAssets:JSON.parse(readFileSync(join(root,'output/local-engine/assets.json'),'utf8')), multiplayer: 'salon-v4', compatibleEngines: ['identity5-basic-v1','identity5-skills-v2','identity5-packages-v3','salon-v4'], linuxRuntimeVerified: false };
writeFileSync(join(release, 'release.json'), JSON.stringify(metadata, null, 2) + '\n');
mkdirSync(join(stage, 'run'), { recursive: true }); writeFileSync(join(stage, 'run/candidate'), releaseID + '\n');
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
writeFileSync(join(stage, 'SHA256SUMS'), files(stage).sort().map(f => `${sha(f)}  ${relative(stage, f).replaceAll('\\', '/')}`).join('\n') + '\n');
if (process.platform === 'win32') run('tar.exe', ['-a', '--options', 'zip:hdrcharset=UTF-8', '-cf', zip, '-C', dirname(stage), label]);
else run('zip', ['-r', zip, label], { cwd: dirname(stage) });
writeFileSync(`${zip}.sha256`, `${sha(zip)}  ${label}-baota-linux-amd64.zip\n`);
console.log(JSON.stringify({ zip, sha256: sha(zip), stage, files: files(stage).length, commit, dirty, buildLog: logPath }, null, 2));
