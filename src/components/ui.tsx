import { hueOf } from '../lib/theme.ts';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Course, Item, LangInfo } from '../lib/types.ts';
import { lang, loadCourse } from '../lib/course.ts';
import { speak, useVoice } from '../lib/speech.ts';
import { T, get } from '../lib/store.ts';
import { stripEdge } from '../lib/text.ts';

const PATHS = {
  sound: 'M4 9v6h4l5 4V5L8 9H4zM16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12',
  close: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', left: 'M14.5 5.5L8 12l6.5 6.5', right: 'M9.5 5.5L16 12l-6.5 6.5',
  mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM6 11a6 6 0 0012 0M12 17v4', search: 'M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM15.5 15.5L20 20',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', pen: 'M5 19l1-4L16 5l3 3L9 18l-4 1z', sun: 'M12 8a4 4 0 110 8 4 4 0 010-8zM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1', moon: 'M19 14.5A7.5 7.5 0 019.5 5 7.5 7.5 0 1019 14.5z',
  slow: 'M4 16c0-5 3-8 7-8s7 3 7 8H4zM18 14h2.5M7 16v2.5M15 16v2.5',
};
export const Icon = ({ name, size = 20 }: { name: keyof typeof PATHS; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

export const lineStyle = (l: { color: string }) => ({ '--h': hueOf(l.color) }) as CSSProperties;
export const Bullet = ({ l, size = 40 }: { l: LangInfo; size?: number }) => (
  <span className="bullet" style={{ ...lineStyle(l), width: size, height: size, fontSize: size * (l.bullet.length > 2 ? 0.34 : l.bullet.length > 1 ? 0.42 : 0.54) }} lang={l.tag} aria-hidden="true">{l.bullet}</span>
);

export function Say({ text, code, slow, big, label }: { text: string; code: string; slow?: boolean; big?: boolean; label?: string }) {
  const has = useVoice(code);
  const [on, setOn] = useState(false);
  if (!has) return null;
  return (
    <button type="button" className={`say${big ? ' say-big' : ''}${on ? ' on' : ''}`} aria-label={label ?? (slow ? T('慢速播放', 'Play slowly') : T('播放发音', 'Play sound'))}
      onClick={(e) => { e.stopPropagation(); e.preventDefault(); setOn(true); if (!speak(text, code, slow, () => setOn(false))) setOn(false); }}>
      <Icon name={slow ? 'slow' : 'sound'} size={big ? 30 : 20} />
    </button>
  );
}

/** Show furigana only over the part of a word that is not kana already. */
function trim(base: string, read: string): [string, string, string, string] {
  let a = 0; while (a < base.length && a < read.length - 1 && base[a] === read[a]) a++;
  let b = 0; while (b < base.length - a && b < read.length - a - 1 && base[base.length - 1 - b] === read[read.length - 1 - b]) b++;
  return [base.slice(0, a), base.slice(a, base.length - b), read.slice(a, read.length - b), base.slice(base.length - b)];
}
export function Ruby({ base, read, code }: { base: string; read: string; code: string }) {
  if (!read) return <>{base}</>;
  const core = stripEdge(base); const at = base.indexOf(core);
  const [pre, mid, rt, post] = code === 'ja' ? trim(core, read) : ['', core, read, ''];
  return <>{base.slice(0, at)}{pre}<ruby>{mid}<rt>{rt}</rt></ruby>{post}{base.slice(at + core.length)}</>;
}

/** Text in the language being learned, with its reading when the learner wants one. */
export function Target({ it, code, className = '', reading = get().reading }: { it: Item; code: string; className?: string; reading?: boolean }) {
  const l = lang(code)!;
  const ruby = reading && it.k && it.y?.some(Boolean);
  const roman = reading && it.r && (code === 'ja' || !it.y);
  return (
    <span className={`target ${className}`}>
      <span className="tt" lang={l.tag} dir={l.rtl ? 'rtl' : 'ltr'}>
        {ruby ? it.k!.map((k, i) => <Ruby key={i} base={k} read={it.y![i]} code={code} />) : it.t}
      </span>
      {roman && <span className="roman" dir="ltr">{it.r}</span>}
    </span>
  );
}

/** Explanations mark target-language bits with *stars*. */
export const Rich = ({ text, tag }: { text: string; tag: string }) => <>{text.split(/\*(.+?)\*/g).map((p, i) => (i % 2 ? <b key={i} className="key" lang={tag}>{p}</b> : p))}</>;

export function useCourse(code: string): Course | null | 'error' {
  const [c, setC] = useState<{ code: string; v: Course | 'error' } | null>(null);
  useEffect(() => {
    let live = true;
    loadCourse(code).then((v) => live && setC({ code, v }), () => live && setC({ code, v: 'error' }));
    return () => { live = false; };
  }, [code]);
  return c?.code === code ? c.v : null;
}
export function WithCourse({ code, children }: { code: string; children: (c: Course) => ReactNode }) {
  const c = useCourse(code);
  if (c === null) return <p className="wait" role="status">{T('正在加载课程', 'Loading the course')}</p>;
  if (c === 'error') return (
    <div className="empty"><h1>{T('课程没有加载成功', 'The course did not load')}</h1><p>{T('检查网络后刷新页面。学过一次的语言离线也能打开。', 'Check your connection and reload. Languages you have opened before also work offline.')}</p>
      <button className="btn" onClick={() => location.reload()}>{T('刷新', 'Reload')}</button></div>
  );
  return <>{children(c)}</>;
}

export function PageHead({ c, title, note }: { c: Course; title: string; note?: ReactNode }) {
  return (
    <header className="pagehead">
      <a className="back" href={`#/c/${c.meta.code}`}><Icon name="left" size={18} />{c.meta[get().ui]}</a>
      <h1>{title}</h1>
      {note && <p className="lede">{note}</p>}
    </header>
  );
}

export function NoVoice({ code }: { code: string }) {
  const has = useVoice(code);
  if (has !== false) return null;
  const l = lang(code)!;
  return <p className="notice">{T(`这台设备没有${l.zh}语音，所以没有朗读和听力题。读音请参考注音；换一个浏览器或在系统设置里添加该语音后即可使用。`, `This device has no ${l.en} voice, so there is no playback or listening practice. Use the written readings, or add the voice in your system settings.`)}</p>;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className="dialog" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-in"><div className="dialog-top"><h2>{title}</h2><button className="iconbtn" onClick={onClose} aria-label={T('关闭', 'Close')}><Icon name="close" /></button></div>{children}</div>
    </dialog>
  );
}
