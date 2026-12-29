import { useEffect, useRef, useState } from 'react';
import { T } from '../lib/store.ts';
import { Dialog, Icon, Say } from './ui.tsx';

export interface Glyph { g: string; s: string; say: string }
/** Practise writing a letter by tracing a faint model with finger, pen or mouse. */
export function Trace({ glyphs, start, code, tag, onClose }: { glyphs: Glyph[]; start: number; code: string; tag: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [model, setModel] = useState(true);
  const cv = useRef<HTMLCanvasElement>(null);
  const pen = useRef<{ x: number; y: number } | null>(null);
  const cur = glyphs[i];
  const clear = () => { const c = cv.current; c?.getContext('2d')!.clearRect(0, 0, c.width, c.height); };
  useEffect(clear, [i]);
  const pos = (e: React.PointerEvent) => { const c = cv.current!; const r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height }; };
  const move = (e: React.PointerEvent) => {
    if (!pen.current) return;
    const p = pos(e); const x = cv.current!.getContext('2d')!;
    x.strokeStyle = getComputedStyle(cv.current!).color; x.lineWidth = 16; x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(pen.current.x, pen.current.y); x.lineTo(p.x, p.y); x.stroke(); pen.current = p;
  };
  const step = (d: number) => setI((n) => (n + d + glyphs.length) % glyphs.length);
  return (
    <Dialog title={T('描写练习', 'Trace the letter')} onClose={onClose}>
      <p className="trace-info"><strong className="read">{cur.s}</strong><Say text={cur.say} code={code} /><span className="muted">{i + 1} / {glyphs.length}</span></p>
      <div className="trace">
        {model && <span className="trace-model" lang={tag} aria-hidden="true" style={{ fontSize: `${Math.min(220, 330 / Math.max(1, [...cur.g].length * 0.75))}px` }}>{cur.g}</span>}
        <canvas ref={cv} width={600} height={600} aria-label={T(`书写区：${cur.g}`, `Writing area: ${cur.g}`)}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pen.current = pos(e); move(e); }} onPointerMove={move} onPointerUp={() => { pen.current = null; }} onPointerCancel={() => { pen.current = null; }} />
      </div>
      <div className="row trace-ctl">
        <button className="iconbtn" onClick={() => step(-1)} aria-label={T('上一个', 'Previous')}><Icon name="left" /></button>
        <button className="btn plain" onClick={clear}>{T('擦掉', 'Clear')}</button>
        <button className="btn plain" aria-pressed={!model} onClick={() => setModel(!model)}>{model ? T('隐藏范字', 'Hide the model') : T('显示范字', 'Show the model')}</button>
        <button className="iconbtn" onClick={() => step(1)} aria-label={T('下一个', 'Next')}><Icon name="right" /></button>
      </div>
      <p className="muted small">{T('这里不检查笔顺，只帮助你记住字形。', 'Stroke order is not checked. This is for remembering the shape.')}</p>
    </Dialog>
  );
}
