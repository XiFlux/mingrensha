// Mirror explicit references in the Go package language. Unstructured prose
// and host capabilities without a declared card mapping are not searchable.
export function skillCardReferences(program: unknown): Map<string,string> {
  const result = new Map<string,string>();
  if (!program || typeof program !== 'object' || Array.isArray(program)) return result;
  const p = program as Record<string,unknown>;
  const add = (kind: unknown, relation: string) => {
    if (typeof kind === 'string' && !result.has(kind)) result.set(kind,relation);
  };
  if (Array.isArray(p.immuneTo)) for (const kind of p.immuneTo) add(kind,'排除此牌');
  for (const [group,field,relation] of [
    ['responses','card','响应此牌'],['targetRules','card','修改目标'],['deckAdditions','kind','加入牌堆'],
  ]) {
    const list=p[group];
    if (Array.isArray(list)) for (const item of list) add(item?.[field],relation);
  }
  if (Array.isArray(p.capabilities) && p.capabilities.includes('out-of-turn-dodge')) {
    for (const kind of ['nanman','wanjian']) add(kind,'旧包群攻排除');
  }
  return result;
}
