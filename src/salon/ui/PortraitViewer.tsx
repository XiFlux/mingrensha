import { UiIcon } from './UiIcon';
import { useEffect, useRef, useState } from 'react';
import { displayOf, type CharacterDef, type Form } from '../game/characters';

export function PortraitViewer({ character, onClose }: { character: CharacterDef; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<Form>(false);
  const portrait = displayOf(character.id, form);
  const choices: { form: Form; label: string }[] = character.forms
    ? [{ form: false, label: '青年' }, { form: 'success', label: '中年 · 架空' }, { form: 'fail', label: '晚年' }]
    : [{ form: false, label: character.name }, ...(character.awakenedName ? [{ form: true, label: character.awakenedName }] : [])];

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return <dialog ref={dialog} className="portrait-viewer" aria-label={character.name + '立绘'}
    onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <article className="portrait-print">
      <img className="print-art" src={portrait.portrait} alt={portrait.name + (choices.length > 1 ? ' · ' + choices.find(c => c.form === form)?.label : '')} />
      <footer className="print-caption"><strong>{portrait.name}</strong>
        {choices.length > 1 && <div className="print-forms" role="group" aria-label="立绘形态">
          {choices.map(choice => <button type="button" key={String(choice.form)} aria-pressed={form === choice.form} onClick={() => setForm(choice.form)}>{choice.label}</button>)}
        </div>}
      </footer>
      <button type="button" aria-label="关闭立绘" title="关闭立绘" className="sheet-close collection-icon-button" onClick={onClose}><UiIcon name="close" size={19} /></button>
    </article>
  </dialog>;
}
