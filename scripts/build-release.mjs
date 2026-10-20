import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a numeric release version');
const label = `mingrensha-v${version}`;
const output = join(root, 'output', 'releases');
mkdirSync(output, { recursive: true });
const logPath = join(output, `build-${Date.now()}.log`);
const log = [];
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', ...options });
  log.push(`$ ${command} ${args.join(' ')}\n${result.stdout || ''}${result.stderr || ''}`);
  writeFileSync(logPath, log.join('\n'));
  if (result.error || result.status !== 0) throw new Error(`Command failed: ${command}; see ${logPath}`, { cause: result.error });
  return result.stdout.trim();
}
const sourceCommit = run('git', ['rev-parse', 'HEAD']);
const dirty = run('git', ['status', '--porcelain']).length > 0;
if (dirty && !process.argv.includes('--allow-dirty')) throw new Error('Commit source changes before building a release');
console.log(`Building ${label} from ${sourceCommit}${dirty ? ' (working tree modified)' : ''}`);
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run using npm run build:release');
run(process.execPath, [npmCli, 'run', 'build']);
run(process.execPath, [npmCli, 'run', 'build:admin']);
const stage = join(output, `stage-${Date.now()}`, label);
mkdirSync(stage, { recursive: true });
for (const file of ['Dockerfile.api', 'Dockerfile.web', 'compose.yaml', '.dockerignore']) {
  copyFileSync(join(root, 'deploy', 'release', file), join(stage, file));
}
copyFileSync(join(root, 'deploy', 'release', '部署说明.md'), join(stage, 'DEPLOY.md'));
for (const file of ['Caddyfile', '.env.example']) copyFileSync(join(root, 'deploy', 'linux', file), join(stage, file));
const go = process.env.GO_BINARY || (existsSync(join(root, '.tools', 'go', 'bin', 'go.exe')) ? join(root, '.tools', 'go', 'bin', 'go.exe') : 'go');
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
for (const arch of ['amd64', 'arm64']) {
  console.log(`Compiling linux/${arch}`);
  const dir = join(stage, 'bin', `linux-${arch}`);
  mkdirSync(dir, { recursive: true });
  const binary = join(dir, 'mingrensha');
  run(go, ['build', '-trimpath', '-ldflags=-s -w', '-o', binary, './cmd/server'], {
    cwd: join(root, 'backend'), env: { ...process.env, CGO_ENABLED: '0', GOOS: 'linux', GOARCH: arch },
  });
  const bytes = readFileSync(binary);
  if (bytes.subarray(0, 4).toString('hex') !== '7f454c46' || bytes.readUInt16LE(18) !== (arch === 'amd64' ? 62 : 183)) throw new Error(`Invalid ELF binary for ${arch}`);
}
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);
}
console.log('Collecting production web assets');
for (const file of files(join(root, 'dist'))) {
  const target = join(stage, 'web', relative(join(root, 'dist'), file));
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(file, target);
}
// Both Vite builds emit the same public assets. Reject conflicting copies.
for (const file of files(join(root, 'output', 'admin-dist'))) {
  const target = join(stage, 'web', relative(join(root, 'output', 'admin-dist'), file));
  if (existsSync(target) && sha(file) !== sha(target)) throw new Error(`Conflicting web asset: ${target}`);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(file, target);
}
for (const required of ['web/index.html', 'web/admin/index.html', 'bin/linux-amd64/mingrensha', 'bin/linux-arm64/mingrensha']) {
  if (!existsSync(join(stage, required))) throw new Error(`Missing ${required}`);
}
writeFileSync(join(stage, 'RELEASE.json'), JSON.stringify({
  version, sourceCommit, dirty, builtAt: new Date().toISOString(), platforms: ['linux/amd64', 'linux/arm64'],
  goVersion: run(go, ['version']), stage: 'account-and-admin-foundation', multiplayer: false,
  validation: 'Cross-compiled; Docker and Linux server runtime validation pending',
}, null, 2) + '\n');
const manifest = files(stage).sort().map(file => `${sha(file)}  ${relative(stage, file).replaceAll('\\', '/')}`).join('\n') + '\n';
writeFileSync(join(stage, 'SHA256SUMS'), manifest);
const zip = join(output, `${label}-linux.zip`);
if (existsSync(zip)) throw new Error(`Archive already exists: ${zip}; move it aside before rebuilding`);
console.log('Creating deployment archive');
run(process.platform === 'win32' ? 'tar.exe' : 'zip', process.platform === 'win32'
  ? ['-a', '-cf', zip, '-C', dirname(stage), label]
  : ['-r', zip, label], process.platform === 'win32' ? {} : { cwd: dirname(stage) });
writeFileSync(`${zip}.sha256`, `${sha(zip)}  ${label}-linux.zip\n`);
console.log(JSON.stringify({ zip, sha256: sha(zip), files: files(stage).length, stage, buildLog: logPath }, null, 2));
