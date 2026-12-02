import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { UiIcon } from './UiIcon';
import '../styles/collection-controls.css';

export function GalleryHeader({ title, onBack, children }: { title: string; onBack: () => void; children?:ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const opener = document.activeElement;
    heading.current?.focus({ preventScroll: true });
    return () => {
      // The table releases its inert state during the same React commit.
      queueMicrotask(() => {
        if (document.activeElement === document.body && opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, []);
  return <header className="codex-header">
    <button type="button" className="collection-icon-button" aria-label="返回" title="返回" onClick={onBack}><UiIcon name="back" /></button>
    <div className="codex-heading"><h1 ref={heading} tabIndex={-1}>{title}</h1></div>{children}
  </header>;
}

interface SearchProps {
  label: string;
  placeholder: string;
  count: string;
  query: string;
  onChange: (value: string) => void;
}

export function GallerySearch({ label, placeholder, count, query, onChange }: SearchProps) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="codex-search" role="search">
    <UiIcon name="search" size={19} />
    <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={query} onChange={e => onChange(e.target.value)} />
    <small className="gallery-count" aria-live="polite">{count}</small>
    {query && <button type="button" aria-label="清空搜索" title="清空搜索" onClick={() => { onChange(''); input.current?.focus(); }}><UiIcon name="close" size={17} /></button>}
  </div>;
}
