import type { CharacterDefinition, CharacterModeProfile, SkillDefinition } from '../contracts/content';
import type { PackageCapabilities, SkillCapability } from './packageApi';

const MODES = [['online.identity5', '在线 · 五人身份场'], ['local.identity5', '本地 · 五人身份场'], ['local.team4', '本地 · 双人协作'], ['local.landlord3', '本地 · 斗地主']] as const;
const handlerOf = (skill: SkillDefinition) => skill.implementation?.handler ?? `builtin/${skill.id}@1`;

function SkillFields({ skills, templates, capabilities, mode, onChange }: { skills: SkillDefinition[]; templates: SkillDefinition[]; capabilities: SkillCapability[]; mode?: string; onChange: (skills: SkillDefinition[]) => void }) {
  const update = (index: number, patch: Partial<SkillDefinition>) => onChange(skills.map((s, i) => i === index ? { ...s, ...patch } : s));
  const unique = templates.filter((s, i, all) => all.findIndex(t => t.id === s.id) === i);
  return <div className="character-skill-editor">
    {skills.map((skill, index) => {
      const handler = handlerOf(skill), cap = capabilities.find(c => c.handler === handler), unsupported = capabilities.length > 0 && (!cap || !!mode && !cap.modes.includes(mode));
      return <section className="character-rule-box" key={index} aria-label={`技能 ${index + 1}`}>
        <div className="admin-section-head"><h4>{skill.name || `技能 ${index + 1}`}</h4><button type="button" onClick={() => onChange(skills.filter((_, i) => i !== index))}>移除技能</button></div>
        <label>技能标识<input required pattern="[a-z][a-z0-9_]{0,63}" maxLength={64} value={skill.id} onChange={e => update(index, { id: e.target.value })} /></label>
        <label>技能名称<input required maxLength={40} value={skill.name} onChange={e => update(index, { name: e.target.value })} /></label>
        <label>技能标签<input required maxLength={40} value={skill.tag} onChange={e => update(index, { tag: e.target.value })} /></label>
        <label>技能说明<textarea required maxLength={4000} value={skill.text} onChange={e => update(index, { text: e.target.value })} /></label>
        <label className="content-check"><input type="checkbox" checked={!!skill.derived} onChange={e => update(index, { derived: e.target.checked })} />派生技能（由规则获得后生效）</label>
        <label>执行能力<select aria-label={`执行能力 ${index + 1}`} value={handler} onChange={e => { const next = capabilities.find(c => c.handler === e.target.value)!; update(index, { implementation: { type: next.type, handler: next.handler }, params: Object.fromEntries(Object.entries(next.params ?? {}).map(([key, p]) => [key, p.default])) }); }}>
          {!cap && <option value={handler}>{handler} · {capabilities.length ? '当前服务器不支持' : '正在加载能力'}</option>}
          {capabilities.map(c => <option key={c.handler} value={c.handler} disabled={!!mode && !c.modes.includes(mode)}>{unique.find(s => handlerOf(s) === c.handler)?.name ?? c.handler} · {c.type === 'template' ? '通用模板' : 'Go 技能'}</option>)}
        </select></label>
        {unsupported && <p className="content-alert">当前模式缺少能力 {handler}，请更换能力或关闭该模式；不能只修改技能说明获得新规则。</p>}
        {Object.entries(cap?.params ?? {}).map(([key, p]) => <label key={key}>{key === 'amount' ? '数值' : key}（{p.min}—{p.max}）<input aria-label={`技能 ${index + 1} 参数 ${key}`} required type="number" step={1} min={p.min} max={p.max} value={skill.params?.[key] ?? p.default} onChange={e => update(index, { params: { ...skill.params, [key]: Number(e.target.value) } })} /></label>)}
        {cap?.type === 'native' && <p className="admin-muted">此能力使用经过编译的 Go 规则；没有开放的数值参数。</p>}
      </section>;
    })}
    <label>添加技能<select aria-label={mode ? `${mode} 添加技能` : '添加技能'} value="" onChange={e => {
      const entry = unique.find(s => s.id === e.target.value);
      if (entry) onChange([...skills, structuredClone(entry)]);
      else { const cap = capabilities.find(c => c.handler === e.target.value); if (cap) onChange([...skills, { id: `custom_${skills.length + 1}`, name: '新技能', tag: '锁定技', text: '请填写与执行能力一致的说明。', implementation: { type: cap.type, handler: cap.handler }, params: Object.fromEntries(Object.entries(cap.params ?? {}).map(([key, p]) => [key, p.default])) }]); }
    }}><option value="">请选择已有技能或通用模板</option>{unique.filter(s => !skills.some(v => v.id === s.id)).map(s => <option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}{capabilities.filter(c => c.type === 'template' && (!mode || c.modes.includes(mode))).map(c => <option key={c.handler} value={c.handler}>{c.handler}</option>)}</select></label>
  </div>;
}

export function CharacterRulesEditor({ character: c, templates, baseline, capabilities, onChange }: { character: CharacterDefinition; templates: SkillDefinition[]; baseline: CharacterDefinition[]; capabilities: PackageCapabilities | null; onChange: (patch: Partial<CharacterDefinition>) => void }) {
  const caps = capabilities?.skillCapabilities ?? [];
  const forms = c.presentation?.forms ?? {}, effects = c.presentation?.effects ?? {};
  return <>
    {c.packageRef && <p className="admin-muted">包：{c.packageRef.id} · {c.packageRef.version}<br />摘要：{c.packageRef.checksum}</p>}
    <details open><summary>技能与规则能力</summary><p className="admin-muted">说明用于展示；实际规则由执行能力控制。完全新机制需要开发并发布引擎能力。</p><SkillFields skills={c.skills} templates={templates} capabilities={caps} onChange={skills => onChange({ skills })} /></details>
    <details><summary>按模式启用与编辑</summary><p className="admin-muted">未覆盖的数值和技能继承角色基础设置。在线双人协作、在线斗地主尚无引擎，不可开启。司令等模式额外体力仍由模式规则处理。</p>
      {MODES.map(([id, name]) => {
        const profile = c.modeProfiles?.[id], skills = profile?.skills ?? c.skills;
        const missing = caps.length ? skills.filter(s => !caps.some(cap => cap.handler === handlerOf(s) && cap.modes.includes(id))).map(s => handlerOf(s)) : [];
        const signature = (list: SkillDefinition[]) => list.some(s => handlerOf(s) !== `builtin/${s.id}@1` || Object.keys(s.params ?? {}).length > 0) ? null : list.map(s => `${s.id}:${!!s.derived}`).sort().join(',');
        if (id.startsWith('local.') && (signature(skills) === null || signature(skills) !== (baseline.find(v => v.id === c.id) ? signature(baseline.find(v => v.id === c.id)!.skills) : ''))) missing.push('本地引擎尚未适配此角色的技能组合');
        const enabled = profile?.enabled ?? missing.length === 0;
        const set = (patch: Partial<CharacterModeProfile>) => onChange({ modeProfiles: { ...c.modeProfiles, [id]: { enabled: profile?.enabled ?? true, ...profile, ...patch } } });
        return <section className="character-rule-box" key={id} aria-label={name}><h4>{name}</h4>
          <label className="content-check"><input aria-label={`启用 ${name}`} type="checkbox" checked={enabled} disabled={missing.length > 0 && !enabled} onChange={e => set({ enabled: e.target.checked })} />启用此模式</label>
          {missing.length > 0 && <p className="content-alert">缺少能力：{missing.join('、')}。请更换该模式技能；保存或发布时服务器会校验。</p>}
          <label>此模式初始体力<input aria-label={`${name} 初始体力`} type="number" min={1} max={10} placeholder={`继承 ${c.initialHp ?? c.hp}`} value={profile?.initialHp ?? ''} onChange={e => set({ initialHp: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
          <label>此模式体力上限<input aria-label={`${name} 体力上限`} type="number" min={1} max={10} placeholder={`继承 ${c.maxHp}`} value={profile?.maxHp ?? ''} onChange={e => set({ maxHp: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
          <label className="content-check"><input type="checkbox" checked={profile?.skills !== undefined} onChange={e => set({ skills: e.target.checked ? structuredClone(c.skills) : undefined })} />为此模式单独配置技能</label>
          {profile?.skills !== undefined && <SkillFields skills={profile.skills} templates={templates} capabilities={caps} mode={id} onChange={skills => set({ skills })} />}
          {profile && <button type="button" onClick={() => { const next = { ...c.modeProfiles }; delete next[id]; onChange({ modeProfiles: next }); }}>恢复继承基础配置</button>}
        </section>;
      })}
    </details>
    <details><summary>形态与技能演出</summary>
      <p className="admin-muted">使用预置条件和演出模板；立绘使用素材库中的图片路径。</p>
      <label>旧觉醒名称<input maxLength={40} value={c.awakenedName ?? ''} onChange={e => onChange({ awakenedName: e.target.value })} /></label>
      <label>旧觉醒立绘路径<input value={c.awakenedPortrait ?? ''} onChange={e => onChange({ awakenedPortrait: e.target.value })} /></label>
      {Object.entries(c.forms ?? {}).map(([key, form]) => <div className="character-rule-box" key={key}><h4>旧任务形态 · {key}</h4><label>显示名称<input maxLength={40} value={form.name ?? ''} onChange={e => onChange({ forms: { ...c.forms, [key]: { ...form, name: e.target.value } } })} /></label><label>立绘路径<input required value={form.portrait} onChange={e => onChange({ forms: { ...c.forms, [key]: { ...form, portrait: e.target.value } } })} /></label></div>)}
      {Object.entries(forms).map(([key, form]) => <div className="character-rule-box" key={key}><h4>形态 · {key}</h4><label>触发条件<select value={form.condition} onChange={e => onChange({ presentation: { ...c.presentation, forms: { ...forms, [key]: { ...form, condition: e.target.value as typeof form.condition } } } })}><option value="awakened">觉醒</option><option value="mission_success">任务成功</option><option value="mission_fail">任务失败</option></select></label><label>显示名称<input maxLength={40} value={form.name ?? ''} onChange={e => onChange({ presentation: { ...c.presentation, forms: { ...forms, [key]: { ...form, name: e.target.value } } } })} /></label><label>立绘路径<input required value={form.portrait} onChange={e => onChange({ presentation: { ...c.presentation, forms: { ...forms, [key]: { ...form, portrait: e.target.value } } } })} /></label><button type="button" onClick={() => { const next = { ...forms }; delete next[key]; onChange({ presentation: { ...c.presentation, forms: next } }); }}>移除形态</button></div>)}
      <button type="button" onClick={() => onChange({ presentation: { ...c.presentation, forms: { ...forms, [`form_${Object.keys(forms).length + 1}`]: { condition: 'awakened', portrait: c.portrait } } } })}>添加形态</button>
      {Object.entries(effects).map(([event, effect]) => <div className="character-rule-box" key={event}><h4>技能事件 · {event}</h4><label>演出模板<select value={effect.preset} onChange={e => onChange({ presentation: { ...c.presentation, effects: { ...effects, [event]: { ...effect, preset: e.target.value as typeof effect.preset } } } })}><option value="wave">水浪</option><option value="petals">花瓣</option><option value="transform">形态切换</option></select></label><label>可选覆盖图片路径<input value={effect.asset ?? ''} onChange={e => onChange({ presentation: { ...c.presentation, effects: { ...effects, [event]: { ...effect, asset: e.target.value || undefined } } } })} /></label><button type="button" onClick={() => { const next = { ...effects }; delete next[event]; onChange({ presentation: { ...c.presentation, effects: next } }); }}>移除演出</button></div>)}
      <label>添加演出<select value="" onChange={e => { const event = e.target.value; onChange({ presentation: { ...c.presentation, effects: { ...effects, [event]: { preset: event === 'huidi' ? 'wave' : event === 'fenggong' ? 'petals' : 'transform' } } } }); }}><option value="">请选择技能事件</option>{[...new Set([...c.skills.map(s => s.id), 'fenggong', 'huidi', 'chaocuo-success', 'chaocuo-fail'])].filter(id => !effects[id]).map(id => <option key={id} value={id}>{id}</option>)}</select></label>
    </details>
    <details><summary>查看角色配置 JSON（只读）</summary><pre className="package-json">{JSON.stringify(c, null, 2)}</pre></details>
  </>;
}
