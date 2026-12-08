import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '../contracts/account';
import type { CardDefinition, CatalogDocument, CatalogDraft, CatalogRelease, CharacterDefinition, DeckCard, MediaAsset } from '../contracts/content';
import { api } from './api';
import { CharacterPackages } from './CharacterPackages';
import { CharacterRulesEditor } from './CharacterRulesEditor';
import { DraftTrial } from './DraftTrial';
import { canLeaveEditor } from './leaveEditor';
import { FormalRules } from './FormalRules';
import { ReleaseWorkbench } from './ReleaseWorkbench';
import standard from '../content/base/standard.json';
import type { PackageCapabilities } from './packageApi';

const imageURL = (path: string) => path.startsWith('assets/') ? `/admin/media/${path.slice(7)}` : path;
const assetURL = (id: string) => `/api/v1/assets/${id}`;
const suits: Record<string, string> = { spade: '♠ 黑桃', heart: '♥ 红桃', club: '♣ 梅花', diamond: '♦ 方块' };
type ItemEditor = { kind: 'cards'; item: CardDefinition; create: boolean } | { kind: 'characters'; item: CharacterDefinition; create: boolean };
type Editor = ItemEditor | { kind: 'decks'; id: string; items: DeckCard[] };

export function CatalogManager({ session }: { session: Session }) {
  const [draft, setDraft] = useState<CatalogDraft | null>(null), [templates, setTemplates] = useState<CatalogDocument | null>(null);
  const [releases, setReleases] = useState<CatalogRelease[]>([]), [assets, setAssets] = useState<MediaAsset[]>([]);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<'formalCards' | 'formalDecks' | 'trial' | 'cards' | 'characters' | 'packages' | 'decks' | 'assets' | 'history'>('formalCards');
  const [preferredMode,setMode] = useState('landlord3'), [checked,setChecked] = useState<number | null>(null);
  const [linkedCard,setLinkedCard] = useState('sha');
  const legacy = group==='cards' || group==='decks' || group==='characters' || group==='assets';
  const [search, setSearch] = useState(''), [editor, setEditor] = useState<Editor | null>(null), [reason, setReason] = useState('');
  const [capabilities, setCapabilities] = useState<PackageCapabilities | null>(null);
  const [rollbackID, setRollbackID] = useState(''), [conflict, setConflict] = useState(false);
  const [deckKind, setDeckKind] = useState('sha'), [deckSuit, setDeckSuit] = useState('spade'), [deckRank, setDeckRank] = useState(1), [deckCount, setDeckCount] = useState(1);

  const load = async () => {
    const [d, t, r, a] = await Promise.all([
      api<CatalogDraft>('/admin/catalog/draft'), api<CatalogDocument>('/admin/catalog/templates'),
      api<{ items: CatalogRelease[] }>('/admin/catalog/releases'), api<{ items: MediaAsset[] }>('/admin/assets'),
    ]);
    setDraft(d); setTemplates(t); setReleases(r.items); setAssets(a.items); setConflict(false);
    setCapabilities(await api<PackageCapabilities>('/admin/character-packages/capabilities'));
  };
  useEffect(() => { let active = true;
    // This component belongs to one logged-in session and is unmounted on logout.
    load().catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const fail = (e: unknown) => { setError((e as Error).message); if ((e as { code?: string }).code === 'REVISION_CONFLICT') setConflict(true); };
  const act = async (work: () => Promise<void>) => { setBusy(true); setError(''); setNotice(''); try { await work(); } catch (e) { fail(e); } finally { setBusy(false); } };
  const open = (value: ItemEditor) => {
    const next = structuredClone(value); setEditor(next); setReason(''); setError(''); setNotice('');
    if (next.kind === 'characters' && next.create) delete next.item.packageRef;
  };
  const updateCard = (patch: Partial<CardDefinition>) => setEditor(v => v?.kind === 'cards' ? { ...v, item: { ...v.item, ...patch } } : v);
  const updateCharacter = (patch: Partial<CharacterDefinition>) => setEditor(v => v?.kind === 'characters' ? { ...v, item: { ...v.item, ...patch } } : v);
  const save = (event: FormEvent) => { event.preventDefault(); if (!editor || !draft) return;
    void act(async () => {
      let item: unknown;
      if (editor.kind === 'decks') item = editor.items;
      else if (editor.kind === 'cards') item = editor.item;
      else { const c = { ...editor.item };
        if (!c.awakenedName && !c.awakenedPortrait) { delete c.awakenedName; delete c.awakenedPortrait; }
        item = c;
      }
      const create = editor.kind !== 'decks' && editor.create;
      const id = editor.kind === 'decks' ? editor.id : editor.item.id;
      const d = await api<CatalogDraft>(`/admin/catalog/${editor.kind}${create ? '' : `/${id}`}`, create ? 'POST' : 'PUT', { revision: draft.revision, reason, item }, session.csrfToken);
      setDraft(d); setEditor(null); setReason(''); setNotice('草稿已保存到数据库，尚未发布。');
    });
  };
  const upload = (file?: File) => { if (!file) return; if (file.size > 5 * 1024 * 1024) { setError('图片不能超过5 MB。'); return; }
    void act(async () => { const data = new FormData(); data.append('file', file);
      const result = await api<{ asset: MediaAsset; path: string }>('/admin/assets', 'POST', data, session.csrfToken);
      setAssets(v => [result.asset, ...v.filter(a => a.id !== result.asset.id)].slice(0, 100));
      if (editor?.kind === 'cards') updateCard({ artwork: { ...editor.item.artwork, path: result.path } });
      else if (editor?.kind === 'characters') updateCharacter({ portrait: result.path });
      setNotice('图片已上传并保存；请保存草稿以关联到卡牌或角色。');
    });
  };
  const publish = () => { if (!draft) return; void act(async () => {
    if(checked!==draft.revision) await api('/admin/workbench/preview','POST',{revision:draft.revision},session.csrfToken);
    const d = await api<CatalogDraft>('/admin/catalog/publish', 'POST', { revision: draft.revision, reason }, session.csrfToken);
    setDraft(d); setReason(''); setEditor(null); setReleases((await api<{ items: CatalogRelease[] }>('/admin/catalog/releases')).items); setNotice('新目录版本已发布，将用于后续新牌局。正在进行的牌局保留原配置。');
  }); };
  const rollback = () => { if (!draft || !rollbackID) return; void act(async () => {
    await api('/admin/catalog/rollback', 'POST', { revision: draft.revision, releaseId: rollbackID, reason }, session.csrfToken);
    await load(); setRollbackID(''); setReason(''); setNotice('已回滚到所选版本。');
  }); };
  const discard = () => { if (!draft) return; void act(async () => {
    setDraft(await api<CatalogDraft>('/admin/catalog/discard', 'POST', { revision: draft.revision, reason }, session.csrfToken));
    setReason(''); setEditor(null); setNotice('未发布草稿已放弃，已恢复当前发布版。');
  }); };
  const applyAsset = (path: string) => { if (editor?.kind === 'cards') updateCard({ artwork: { ...editor.item.artwork, path } }); else if (editor?.kind === 'characters') updateCharacter({ portrait: path }); };

  if (loading) return <p role="status">正在加载内容草稿…</p>;
  if (!draft || !templates) return <section className="admin-paper"><p role="alert">{error || '无法加载目录。'}</p><button onClick={() => void act(load)}>重新加载</button></section>;
  const doc = draft.document;
  const base = doc.baseRules ?? standard;
  const modes = (capabilities?.formalModes?.local ?? []).filter(id => id in base.profiles);
  const mode = modes.includes(preferredMode) ? preferredMode : modes[0] ?? '';
  const onlineSupported = capabilities?.formalModes?.online.includes(mode) ?? false;
  const preview = editor?.kind === 'cards' ? editor.item.artwork.path : editor?.kind === 'characters' ? editor.item.portrait : '';
  const focus = editor?.kind === 'cards' ? editor.item.artwork.focus : editor?.kind === 'characters' ? editor.item.focus : '50% 50%';
  return <section className="admin-paper admin-content" aria-label="内容管理">
    <div className="admin-section-head"><h2>卡牌配置工作台</h2><span>草稿 #{draft.revision} · {draft.hasChanges ? '有未发布变更' : '与当前版本一致'}</span></div>
    <div className="workbench-toolbar"><div><small>当前发布</small><strong>{draft.baseReleaseId}</strong>{draft.legacySalon && <small>此历史版本沿用内置角色目录</small>}</div>
      <label>当前模式<select value={mode} disabled={busy || !!editor} onChange={e=>{if(canLeaveEditor())setMode(e.target.value)}}>{modes.map(id=><option key={id} value={id}>{(base.modes as Record<string,{name:string}>)[id]?.name ?? id}</option>)}</select></label>
      <button disabled={busy || !!editor} onClick={()=>{if(group!=='trial' && canLeaveEditor())setGroup('trial')}}>试打</button><button className="admin-primary" disabled={busy || !!editor} onClick={()=>{if(group!=='history' && canLeaveEditor())setGroup('history')}}>发布</button></div>
    {error && <p role="alert" className="content-alert">{error}</p>}{notice && <p role="status" className="content-notice">{notice}</p>}
    {capabilities && !capabilities.formalModes && <p role="alert" className="content-alert">请将管理端和游戏服务器更新到同一版本，再编辑正式配置。</p>}
    {conflict && <button disabled={busy} onClick={() => void act(async () => { await load(); setEditor(null); setNotice('已重新加载最新草稿，请重新应用需要的修改。'); })}>放弃本地编辑并加载最新草稿</button>}
    {!editor ? <>
      <nav className="admin-content-tabs" aria-label="内容分类">{([['formalCards','游戏牌'],['formalDecks','牌堆与模式'],['packages','角色与角色包'],['history','发布记录'],['cards','兼容配置']] as const).map(([key, name]) => <button key={key} disabled={busy} aria-current={group === key || (key==='cards' && legacy) ? 'page' : undefined} onClick={() => { if(group!==key && !canLeaveEditor())return; setGroup(key); setSearch(''); setError(''); setNotice(''); setReason(''); }}>{name}</button>)}</nav>
      {legacy && <><p className="admin-muted">以下配置供兼容角色包房使用。正式牌桌请使用「游戏牌」「牌堆与模式」及「角色与角色包」。</p><nav className="admin-content-tabs" aria-label="兼容配置分类">{([['cards','卡牌'],['characters','角色'],['decks','牌组'],['assets','素材库']] as const).map(([key,label])=><button key={key} disabled={busy} aria-current={group===key?'page':undefined} onClick={()=>{setGroup(key);setSearch('');}}>{label}</button>)}</nav></>}
      {(group==='formalCards' || group==='formalDecks') && <FormalRules session={session} draft={draft} onDraft={setDraft} page={group==='formalCards'?'cards':'decks'} mode={mode} initialCard={linkedCard}/>}
      {group==='trial' && <DraftTrial key={mode+'-'+draft.revision} draft={draft} session={session} mode={mode} onlineSupported={onlineSupported} onChecked={setChecked}/>}
      {group === 'packages' && <CharacterPackages session={session} draft={draft} capabilities={capabilities} onImported={setDraft} mode={mode} onCard={id=>{setLinkedCard(id);setGroup('formalCards');}} />}
      {(group === 'cards' || group === 'characters') && <>
        <div className="admin-search"><label>搜索内容<input value={search} onChange={e => setSearch(e.target.value)} placeholder="名称或标识" /></label><button disabled={busy} onClick={() => {
          if (group === 'cards') open({ kind: 'cards', item: { ...structuredClone(templates.cards[0]), id: '', name: '新卡牌' }, create: true });
          else { const item = structuredClone(templates.characters[0]); delete item.packageRef; delete item.modeProfiles; delete item.presentation; delete item.forms; delete item.awakenedName; delete item.awakenedPortrait; open({ kind: 'characters', item: { ...item, id: '', name: '新角色', skills: [] }, create: true }); }
        }}>新增{group === 'cards' ? '卡牌' : '角色'}</button></div>
        <div className="admin-definition-list">{(group === 'cards' ? doc.cards : doc.characters).filter(c => `${c.id} ${c.name}`.includes(search)).map(c => <article key={c.id}>
          <img loading="lazy" src={imageURL('artwork' in c ? c.artwork.path : c.portrait)} alt={c.name} /><div><h3>{c.name}</h3><p>{c.id} · {c.enabled === false ? '已停用' : '启用'}</p><div className="content-actions"><button disabled={busy} onClick={() => open(group === 'cards' ? { kind: 'cards', item: c as CardDefinition, create: false } : { kind: 'characters', item: c as CharacterDefinition, create: false })}>编辑{c.name}</button><button disabled={busy} onClick={() => open(group === 'cards' ? { kind: 'cards', item: { ...c as CardDefinition, id: '', name: `${c.name}副本` }, create: true } : { kind: 'characters', item: { ...c as CharacterDefinition, id: '', name: `${c.name}副本` }, create: true })}>复制</button></div></div>
        </article>)}</div>
      </>}
      {group === 'decks' && <div className="admin-card-list">{Object.entries(doc.decks).map(([id, cards]) => <article key={id}><h3>{id === 'basic' ? '基础牌组' : '军争牌组'}</h3><p>{cards.length} 张牌 · 花色、点数、卡牌类型逐张配置</p><button onClick={() => { setEditor({ kind: 'decks', id, items: structuredClone(cards) }); setReason(''); }}>编辑牌组 {id}</button></article>)}</div>}
      {group === 'assets' && <><label className="content-upload">上传图片（PNG/JPEG，≤5 MB）<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label><p className="admin-muted">显示最近100张图片。历史发布版本引用的素材会永久保留；未引用素材可填写原因后清理。</p><label>素材删除原因<input maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label><div className="admin-asset-grid">{assets.map(a => <article key={a.id}><img loading="lazy" src={`${assetURL(a.id)}/thumbnail`} alt="已上传素材" /><p>{a.width} × {a.height} · {Math.ceil(a.bytes / 1024)} KB</p><small>{a.published ? '历史发布引用' : '未发布'} · {a.id.slice(0, 12)}</small><button disabled={busy || a.published || !reason.trim()} onClick={() => void act(async () => { await api(`/admin/assets/${a.id}`, 'DELETE', { reason }, session.csrfToken); setAssets(v => v.filter(x => x.id !== a.id)); setNotice('未引用素材已删除。'); })}>删除未引用图片</button></article>)}</div></>}
      {group === 'history' && <>
        <ReleaseWorkbench draft={draft} session={session} releases={releases} onSaved={setDraft}/>
        <div className="content-actions"><button disabled={busy} onClick={()=>void act(async()=>{const result=await api<{revision:number}>('/admin/workbench/preview','POST',{revision:draft.revision},session.csrfToken);setChecked(result.revision);})}>预检草稿</button>{checked===draft.revision && <span role="status">草稿 #{checked} 已通过预检</span>}</div>
        <label>发布或回滚原因<textarea maxLength={500} required value={reason} onChange={e => setReason(e.target.value)} /></label>
        <button className="admin-primary" disabled={busy || !draft.hasChanges || !reason.trim()} onClick={publish}>发布当前草稿</button>
        <p className="admin-muted">放弃草稿会清除整批未发布修改，恢复当前发布版；此操作不改变公开目录。</p><button disabled={busy || !draft.hasChanges || !reason.trim()} onClick={discard}>放弃草稿并恢复当前发布版</button>
        <div className="admin-table-wrap"><table><thead><tr><th>选择</th><th>版本</th><th>创建时间</th><th>内容</th></tr></thead><tbody>{releases.map(r => <tr key={r.id}><td><input aria-label={`选择版本 ${r.id}`} type="radio" name="rollback" checked={rollbackID === r.id} disabled={r.current || busy || draft.hasChanges} onChange={() => setRollbackID(r.id)} /></td><td>{r.current ? '当前 · ' : ''}{r.id}</td><td>{new Date(r.createdAt).toLocaleString('zh-CN')}</td><td>正式 {r.formalCards} 类游戏牌 · {r.formalCharacters} 位角色<br/>兼容 {r.cards} 类牌 · {r.characters} 位角色</td></tr>)}</tbody></table></div>
        <button disabled={busy || draft.hasChanges || !rollbackID || !reason.trim()} onClick={rollback}>回滚到所选版本</button>
      </>}
    </> : <form onSubmit={save} aria-label="内容编辑表单">
      <div className="admin-section-head"><h3>{editor.kind === 'decks' ? '编辑牌组' : `${editor.create ? '新增' : '编辑'}${editor.kind === 'cards' ? '卡牌' : '角色'}`}</h3><button type="button" disabled={busy} onClick={() => setEditor(null)}>取消编辑</button></div>
      <fieldset disabled={busy}><legend>内容设置</legend>
      {editor.kind === 'cards' && <div className="admin-content-columns"><div>
        <label>卡牌标识<input required pattern="[a-z][a-z0-9_]{0,63}" maxLength={64} disabled={!editor.create} value={editor.item.id} onChange={e => updateCard({ id: e.target.value })} /></label>
        <label>卡牌名称<input required maxLength={40} value={editor.item.name} onChange={e => updateCard({ name: e.target.value })} /></label>
        <label>行为模板<select aria-label="行为模板" value={editor.item.behaviorKey} onChange={e => { const base = templates.cards.find(c => c.behaviorKey === e.target.value)!; updateCard({ behaviorKey: base.behaviorKey, kind: base.kind, type: base.type, needsTarget: base.needsTarget, equip: base.equip ? { ...base.equip } : undefined }); }}>{templates.cards.map(c => <option key={c.id} value={c.behaviorKey}>{c.name} · {c.type}</option>)}</select></label>
        <p className="admin-muted">复用内置行为；类型、选目标方式及装备槽随模板匹配。新增行为需要后续规则开发。</p>
        {editor.item.equip?.slot === 'weapon' && <label>武器射程<input type="number" min={1} max={10} required value={editor.item.equip.range ?? 1} onChange={e => updateCard({ equip: { slot: 'weapon', range: Number(e.target.value) } })} /></label>}
        <label>卡牌说明<textarea aria-label="卡牌说明" required maxLength={4000} value={editor.item.text} onChange={e => updateCard({ text: e.target.value })} /></label>
        {(['timing', 'target', 'effect'] as const).map((key, i) => <label key={key}>{['使用时机', '目标说明', '效果说明'][i]}<textarea aria-label={['使用时机', '目标说明', '效果说明'][i]} maxLength={key === 'effect' ? 4000 : 2000} value={editor.item.rules[key]} onChange={e => updateCard({ rules: { ...editor.item.rules, [key]: e.target.value } })} /></label>)}
        <label className="content-check"><input type="checkbox" checked={editor.item.enabled} onChange={e => updateCard({ enabled: e.target.checked })} />启用卡牌</label>
        <label>卡面缩放<input type="number" required step={0.05} min={0.5} max={3} value={editor.item.artwork.zoom} onChange={e => updateCard({ artwork: { ...editor.item.artwork, zoom: Number(e.target.value) } })} /></label>
        <label>卡面焦点<input required placeholder="50% 50%" value={editor.item.artwork.focus} onChange={e => updateCard({ artwork: { ...editor.item.artwork, focus: e.target.value } })} /></label>
      </div><div>{renderImage()}</div></div>}
      {editor.kind === 'characters' && <div className="admin-content-columns"><div>
        <label>角色标识<input required pattern="[a-z][a-z0-9_]{0,63}" maxLength={64} disabled={!editor.create} value={editor.item.id} onChange={e => updateCharacter({ id: e.target.value })} /></label>
        <label>角色名称<input required maxLength={40} value={editor.item.name} onChange={e => updateCharacter({ name: e.target.value })} /></label>
        <label>势力<input required maxLength={40} value={editor.item.faction} onChange={e => updateCharacter({ faction: e.target.value })} /></label>
        <label className="content-check"><input type="checkbox" checked={editor.item.female} onChange={e => updateCharacter({ female: e.target.checked })} />女性角色</label>
        <label className="content-check"><input type="checkbox" checked={editor.item.enabled !== false} onChange={e => updateCharacter({ enabled: e.target.checked })} />启用角色</label>
        <label>初始体力<input type="number" required min={1} max={10} value={editor.item.hp} onChange={e => { const hp = Number(e.target.value); updateCharacter({ hp, ...(editor.item.initialHp === undefined ? {} : { initialHp: hp }) }); }} /></label>
        <label>体力上限<input type="number" required min={1} max={10} value={editor.item.maxHp} onChange={e => updateCharacter({ maxHp: Number(e.target.value) })} /></label>
        <label>人物短句<textarea aria-label="人物短句" maxLength={500} value={editor.item.brief} onChange={e => updateCharacter({ brief: e.target.value })} /></label>
        <label>人物传记<textarea aria-label="人物传记" maxLength={10000} value={editor.item.biography} onChange={e => updateCharacter({ biography: e.target.value })} /></label>
        <label>立绘焦点<input required value={editor.item.focus} onChange={e => updateCharacter({ focus: e.target.value })} /></label>
        {editor.item.tone.map((color, i) => <label key={i}>色调 {i + 1}<input type="color" value={color} onChange={e => updateCharacter({ tone: editor.item.tone.map((v, j) => j === i ? e.target.value : v) })} /></label>)}
        <CharacterRulesEditor character={editor.item} templates={templates.characters.flatMap(c => c.skills)} baseline={templates.characters} capabilities={capabilities} onChange={updateCharacter} />
      </div><div>{renderImage()}</div></div>}
      {editor.kind === 'decks' && <>
        <p>{editor.id} · 共 {editor.items.length} 张牌</p><div className="content-deck-add">
          <label>添加卡牌<select aria-label="添加卡牌" value={deckKind} onChange={e => setDeckKind(e.target.value)}>{doc.cards.map(c => <option key={c.id} value={c.id}>{c.name}（{c.id}）</option>)}</select></label>
          <label>花色<select aria-label="花色" value={deckSuit} onChange={e => setDeckSuit(e.target.value)}>{Object.entries(suits).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>点数<input type="number" min={1} max={13} value={deckRank} onChange={e => setDeckRank(Number(e.target.value))} /></label>
          <label>张数<input type="number" min={1} max={100} value={deckCount} onChange={e => setDeckCount(Number(e.target.value))} /></label>
          <button type="button" disabled={!Number.isInteger(deckCount) || deckCount < 1 || deckCount > 100 || editor.items.length + deckCount > 1000} onClick={() => setEditor({ ...editor, items: [...editor.items, ...Array.from({ length: deckCount }, () => ({ id: `c_${crypto.randomUUID().replace(/-/g, '')}`, kind: deckKind, suit: deckSuit, rank: deckRank }))] })}>添加到牌组</button>
        </div><div className="admin-table-wrap content-deck-table"><table><thead><tr><th>卡牌</th><th>花色</th><th>点数</th><th>操作</th></tr></thead><tbody>{editor.items.map((c, i) => <tr key={c.id}><td><select aria-label={`卡牌 ${i + 1}`} value={c.kind} onChange={e => setEditor({ ...editor, items: editor.items.map((v, j) => j === i ? { ...v, kind: e.target.value } : v) })}>{doc.cards.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></td><td><select aria-label={`花色 ${i + 1}`} value={c.suit} onChange={e => setEditor({ ...editor, items: editor.items.map((v, j) => j === i ? { ...v, suit: e.target.value } : v) })}>{Object.entries(suits).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></td><td><input aria-label={`点数 ${i + 1}`} required type="number" min={1} max={13} value={c.rank} onChange={e => setEditor({ ...editor, items: editor.items.map((v, j) => j === i ? { ...v, rank: Number(e.target.value) } : v) })} /></td><td><button type="button" onClick={() => setEditor({ ...editor, items: editor.items.filter((_, j) => i !== j) })}>移除</button></td></tr>)}</tbody></table></div>
      </>}
      <label>本次修改原因<textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <div className="admin-pagination"><button className="admin-primary" disabled={conflict}>保存草稿</button></div>
      </fieldset>
    </form>}
  </section>;

  function renderImage() {
    return <aside className="admin-image-editor"><h3>图片与构图预览</h3><div className="admin-image-preview"><img src={imageURL(preview)} alt="当前配置预览" style={{ objectPosition: focus, transform: `scale(${editor?.kind === 'cards' ? editor.item.artwork.zoom : 1})` }} /></div>
      <label>图片路径<input required value={preview} onChange={e => applyAsset(e.target.value)} /></label>
      <label>上传替换图片<input type="file" accept="image/png,image/jpeg" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <p className="admin-muted">PNG/JPEG，≤5 MB，宽高32至4096像素，总像素≤1200万。此处预览图片与构图，完整游戏牌框预览在后续接入。</p>
      <div className="admin-asset-picker">{assets.map(a => <button type="button" title={`使用图片 ${a.id}`} key={a.id} onClick={() => applyAsset(assetURL(a.id))}><img loading="lazy" src={`${assetURL(a.id)}/thumbnail`} alt={`选择素材 ${a.id.slice(0, 8)}`} /></button>)}</div>
    </aside>;
  }
}
