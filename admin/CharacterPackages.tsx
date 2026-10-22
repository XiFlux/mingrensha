import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '../contracts/account';
import type { CatalogDraft, CharacterDefinition } from '../contracts/content';
import { api } from './api';
import { packageExportURL, type PackageCapabilities, type PackageMetadata } from './packageApi';

export function CharacterPackages({ session, draft, capabilities, onImported }: { session: Session; draft: CatalogDraft; capabilities: PackageCapabilities | null; onImported: (draft: CatalogDraft) => void }) {
  const [items, setItems] = useState<PackageMetadata[]>([]), [file, setFile] = useState<File | null>(null), [reason, setReason] = useState(''), [replaceId, setReplaceId] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [result, setResult] = useState<{ before?: CharacterDefinition; after?: CharacterDefinition; metadata: PackageMetadata; duplicate: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const reload = () => api<{ items: PackageMetadata[] }>('/admin/character-packages').then(value => setItems(value.items));
  useEffect(() => { void reload().catch(e => setError(e.message)); }, []);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!file || !capabilities) return;
    setError(''); setBusy(true); setResult(null);
    try {
      if (file.size > capabilities.limits.compressedBytes) throw new Error('角色包超过服务器允许的压缩文件大小。');
      const body = new FormData(); body.append('file', file); body.append('revision', String(draft.revision)); body.append('reason', reason.trim());
      if (replaceId) body.append('replaceId', replaceId);
      const value = await api<{ draft: CatalogDraft; package: PackageMetadata; duplicate: boolean }>('/admin/character-packages/import', 'POST', body, session.csrfToken);
      const id = value.package.characterId;
      setResult({ metadata: value.package, duplicate: value.duplicate, before: draft.document.characters.find(c => c.id === id), after: value.draft.document.characters.find(c => c.id === id) });
      onImported(value.draft); setFile(null); if (fileInput.current) fileInput.current.value = ''; setReason(''); setReplaceId(''); await reload();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const changes = result ? [...new Set([...Object.keys(result.before ?? {}), ...Object.keys(result.after ?? {})])].filter(key => JSON.stringify((result.before as unknown as Record<string, unknown>)?.[key]) !== JSON.stringify((result.after as unknown as Record<string, unknown>)?.[key])) : [];
  return <div aria-label="角色包管理">
    <h3>导入角色包</h3><p className="admin-muted">ZIP 只包含角色定义和图片。导入会更新草稿；新角色默认停用，请检查模式设置并启用后发布。现有牌局保留原配置。ZIP 内声明未知规则能力时，服务器会拒绝并说明缺少什么。</p>
    {error && <p className="content-alert" role="alert">{error}</p>}
    {!capabilities && <p role="status">正在读取服务器能力；读取成功后可以导入。</p>}
    <form onSubmit={submit}><fieldset disabled={busy || !capabilities}>
      <label>标准角色包 ZIP<input ref={fileInput} aria-label="标准角色包 ZIP" type="file" accept=".zip,application/zip" required onChange={e => { setFile(e.target.files?.[0] ?? null); setResult(null); }} /></label>
      {capabilities && <p className="admin-muted">压缩包上限 {Math.floor(capabilities.limits.compressedBytes / 1024 / 1024)} MB · 解压上限 {Math.floor(capabilities.limits.expandedBytes / 1024 / 1024)} MB · 至多 {capabilities.limits.files} 个文件 · 图片 PNG/JPEG</p>}
      <label>替换已有角色<select aria-label="替换已有角色" value={replaceId} onChange={e => setReplaceId(e.target.value)}><option value="">作为新角色导入</option>{draft.document.characters.map(c => <option key={c.id} value={c.id}>{c.name}（{c.id}）</option>)}</select></label>
      <p className="admin-muted">包内角色 ID 已存在时，必须明确选择同一角色进行替换；不会覆盖其他角色。</p>
      <label>导入原因<textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <button className="admin-primary" disabled={!file || !reason.trim()}>校验并导入草稿</button>
    </fieldset></form>
    {result && <section className="content-notice" role="status"><h3>{result.duplicate ? '角色包已存在，已核对草稿' : '角色包已导入草稿'}</h3><p>{result.metadata.packageId} · {result.metadata.version} · {result.before ? '替换已有角色' : '新增角色'}</p><p>变更字段：{changes.join('、') || '无差异'}。请检查角色和模式设置，再前往「发布与回滚」发布。</p><details><summary>查看导入前后配置</summary><div className="admin-content-columns"><pre className="package-json">{JSON.stringify(result.before ?? null, null, 2)}</pre><pre className="package-json">{JSON.stringify(result.after ?? null, null, 2)}</pre></div></details></section>}
    <h3>下载角色包</h3><p>当前草稿导出包含实际立绘、技能与模式配置，可以重新导入到另一台服务器。</p>
    <a className="package-download" href="/api/v1/admin/character-packages/export-all?source=draft">下载全部角色集合包</a>
    <div className="admin-table-wrap"><table><thead><tr><th>角色</th><th>包版本</th><th>下载</th></tr></thead><tbody>{draft.document.characters.map(c => <tr key={c.id}><td>{c.name}<small>{c.id}</small></td><td>{c.packageRef ? `${c.packageRef.id} · ${c.packageRef.version}` : '内置角色 / 未绑定包'}</td><td><a href={packageExportURL(c.id)}>下载当前草稿角色包</a></td></tr>)}</tbody></table></div>
    <h3>已导入的原始版本</h3><p className="admin-muted">原始下载保留上传时的包内容；当前草稿中的后续编辑请使用上方导出。</p>
    {items.length === 0 ? <p>尚无上传记录；内置角色可直接导出。</p> : <div className="admin-table-wrap"><table><thead><tr><th>角色 / 包</th><th>版本</th><th>导入时间</th><th>下载</th></tr></thead><tbody>{items.map(item => <tr key={`${item.characterId}-${item.version}-${item.digest}`}><td>{item.characterId}<small>{item.packageId}</small></td><td>{item.version}<small title={item.digest}>{item.digest.slice(0, 12)}</small></td><td>{new Date(item.createdAt).toLocaleString('zh-CN')}</td><td><a href={packageExportURL(item.characterId, 'version', item.version, item.packageId)}>下载原始包</a></td></tr>)}</tbody></table></div>}
  </div>;
}
