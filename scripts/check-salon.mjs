import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// Full balance and fairness simulations are available as individual, longer runs.
const simulations = new Set(['ai-fairness', 'balance-three', 'modes', 'xujiayin-v3-mixed']);
for (const name of readdirSync('scripts/salon').sort()) {
  if (!name.endsWith('-check.ts') || simulations.has(name.slice(0, -'-check.ts'.length))) continue;
  console.log(name);
  const result = spawnSync(process.execPath, ['scripts/run-local-check.mjs', 'scripts/salon/' + name], {stdio:'inherit'});
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
