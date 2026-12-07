import { UiIcon } from './UiIcon';
import { useEffect, useRef, useState } from 'react';
import { displayOf, type CharacterDef, type Form } from '../game/characters';

export function PortraitViewer({ character, onClose }: { character: CharacterDef; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<Form>(false);
  const portrait = displayOf(character.id, form);
  const [failed,setFailed]=useState<string[]>([]);
  const image=[portrait.fullPortrait,portrait.portrait,...portrait.fallbacks].find(url=>url&&!failed.includes(url));
  const forms=Object.entries(character.forms??{});
  const choices:{form:Form;label:string}[]=[{form:false,label:character.name},...(character.awakenedName?[{form:true,label:character.awakenedName}]:[]),
    ...forms.map(([key,def])=>({form:key,label:def.name??({success:'任务成功',fail:'任务失败'} as Record<string,string>)[key]??key}))];

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return <dialog ref={dialog} className="portrait-viewer" aria-label={character.name + '立绘'}
    onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <article className="portrait-print">
      <img className="print-art" src={image} style={{ background: `linear-gradient(160deg, ${character.tone[0]}, ${character.tone[1]})` }}
        onError={()=>{if(image)setFailed(v=>[...v,image]);}} alt={portrait.name + (choices.length > 1 ? ' · ' + choices.find(c => c.form === form)?.label : '')} />
      <footer className="print-caption"><strong>{portrait.name}</strong>
        {choices.length > 1 && <div className="print-forms" role="group" aria-label="立绘形态">
          {choices.map(choice => <button type="button" key={String(choice.form)} aria-pressed={form === choice.form} onClick={() => setForm(choice.form)}>{choice.label}</button>)}
        </div>}
      </footer>
      <button type="button" aria-label="关闭立绘" title="关闭立绘" className="sheet-close collection-icon-button" onClick={onClose}><UiIcon name="close" size={19} /></button>
    </article>
  </dialog>;
}
