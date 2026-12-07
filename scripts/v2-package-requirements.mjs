import {readFileSync} from 'node:fs';

// Go embeds the same language and capability registry for native and Wasm.
const language = JSON.parse(readFileSync(new URL('../backend/internal/ruleprogram/engine_requirements.json', import.meta.url), 'utf8'));
const supported = new Set([language.core, ...language.capabilities]);

export function validateV2Requirements(id, manifest, skills, modes) {
  const declared = manifest.requires?.engineCapabilities ?? [];
  if (!Array.isArray(declared) || declared.length > 64 || declared.some(cap => !supported.has(cap))) {
    throw new Error(id + '/manifest.json requires.engineCapabilities: invalid or unsupported capability');
  }
  if (manifest.kind === 'skin') return;
  const required = new Set([language.core]);
  function scanTable(table, location) {
    if (!Array.isArray(table)) throw new Error(location + ': expected a skill list');
    const bound = new Set();
    for (const skill of table) {
      const path = location + '/' + skill.id + '/program';
      const program = skill.program;
      if (!program || typeof program !== 'object' || Array.isArray(program)) throw new Error(path + ': missing rule program');
      for (const cap of program.capabilities ?? []) {
        if (!language.capabilities.includes(cap) || bound.has(cap)) throw new Error(path + ': unknown or repeated capability ' + cap);
        bound.add(cap);
        required.add(cap);
      }
      function use(section, name) {
        if (!language[section].includes(name)) throw new Error(path + ': unsupported ' + section + ' entry ' + name);
        const dependency = language.requirements[section]?.[name];
        if (dependency) required.add(dependency);
      }
      for (const zone of program.usableZones ?? []) use('usableZones', zone);
      for (const key of Object.keys(program.modifiers ?? {})) use('modifiers', key);
      for (const adjustment of program.adjustments ?? []) use('modifiers', adjustment.stat);
      for (const trigger of program.triggers ?? []) {
        use('events', trigger.event);
        for (const step of trigger.effects ?? []) use('operations', step.op);
      }
      for (const steps of Object.values(program.procedures ?? {})) {
        for (const step of steps) use('operations', step.op);
      }
    }
    for (const [cap, dependency] of Object.entries(language.bindingDependencies)) {
      if (bound.has(cap) && !bound.has(dependency)) throw new Error(location + ': ' + cap + ' requires a binding for ' + dependency);
    }
  }
  scanTable(skills, id + '/skills');
  for (const [mode, profile] of Object.entries(modes ?? {})) {
    if (profile.skills != null) scanTable(profile.skills, id + '/modes.json/' + mode + '/skills');
  }
  const omitted = [...required].sort().filter(cap => !declared.includes(cap));
  if (omitted.length) throw new Error(id + '/manifest.json requires.engineCapabilities: missing ' + omitted.join(', '));
}
