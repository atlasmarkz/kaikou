import { useCallback, useRef, useState } from 'react';
import type { Course } from '../lib/types.ts';
import { gloss, nextStop } from '../lib/course.ts';
import { build, cloze, choose, type Ex } from '../lib/exercises.ts';
import { tokens } from '../lib/text.ts';
import { chime, hush, speak, useVoice } from '../lib/speech.ts';
import { T, courseState, finish, get, type Result } from '../lib/store.ts';
import { Player, type Outcome } from '../components/Player.tsx';
import { NoVoice, PageHead, Say, Target, lineStyle } from '../components/ui.tsx';
import { Arrive } from './Session.tsx';

export function Talks({ c }: { c: Course }) {
  const st = courseState(c.meta.code); const ui = get().ui;
  return (
    <div style={lineStyle(c.meta)}>
      <PageHead c={c} title={T('情景对话', 'Dialogues')} note={T('先听，再分角色读，最后做几道题。', 'Listen, take a role, then answer a few questions.')} />
      {c.talks.length ? <ul className="talks">{c.talks.map((d) => { const open = d.after <= st.open; return (
        <li key={d.n}><a href={`#/c/${c.meta.code}/talk/${d.n}`}><span className="emoji" aria-hidden="true">{d.icon}</span><span><strong>{d[ui]}</strong><span className="muted">{ui === 'zh' ? d.dzh : d.den}</span></span><span className="muted small">{st.done[`d${d.n}`] ? T('已完成', 'Done') : open ? '' : T(`建议学完第 ${d.after} 站后再来`, `Best after station ${d.after}`)}</span></a></li>); })}</ul>
        : <p className="empty-line">{T('入门课程暂时没有对话。', 'Starter courses have no dialogues yet.')}</p>}
    </div>
  );
}

export function TalkPage({ c, n }: { c: Course; n: number }) {
  const code = c.meta.code; const ui = get().ui; const d = c.talks[n - 1]; const voice = useVoice(code);
  const [trans, setTrans] = useState(true); const [role, setRole] = useState<'' | 'A' | 'B'>('');
  const [shown, setShown] = useState<string[]>([]); const [playing, setPlaying] = useState<number | null>(null);
  const [mode, setMode] = useState<'read' | 'quiz'>('read'); const [exs, setExs] = useState<Ex[]>([]);
  const [res, setRes] = useState<{ o: Outcome; r: Result } | null>(null);
  const run = useRef(0);
  const stop = () => { run.current++; setPlaying(null); hush(); };
  const play = (i: number, id = ++run.current) => { if (id !== run.current) return; if (i >= d.lines.length) { setPlaying(null); return; } setPlaying(i); if (!speak(d.lines[i].it.t, code, false, () => setTimeout(() => play(i + 1, id), 350))) setPlaying(null); };
  const done = useCallback((o: Outcome) => { const r = finish(code, `d${n}`, o.marks, o.accuracy, { base: 15 }); chime('done'); setRes({ o, r }); }, [code, n]);
  if (!d) return <p className="empty-line">{T('没有这段对话。', 'There is no such dialogue.')}</p>;
  const quiz = () => {
    stop(); const R = Math.random;
    const good = d.lines.filter((e) => tokens(e.it).length <= 11);
    const list: (Ex | null)[] = d.lines.map((e, i) => (i % 3 === 0 ? choose({ ...c, units: c.units }, e, 'meaning', R) : i % 3 === 1 ? cloze(c, e, R) : good.includes(e) ? build(c, e, false, R) : cloze(c, e, R)));
    // options come from the dialogue itself, so the answer is not the only one that fits the scene
    setExs(list.filter((x): x is Ex => !!x).map((x) => (x.t === 'choose' ? { ...x, options: [x.e, ...d.lines.filter((l) => l.id !== x.e.id).sort(() => R() - 0.5).slice(0, 2)].sort(() => R() - 0.5) } : x)));
    setMode('quiz'); setRes(null);
  };
  if (res) return <Arrive c={c} o={res.o} r={res.r} passed test={false} title={d[ui]} again={quiz} />;
  if (mode === 'quiz') return <Player key={exs[0]?.t + String(exs.length)} c={c} exs={exs} onDone={done} onQuit={() => setMode('read')} />;
  const nxt = nextStop(c, courseState(code));
  return (
    <div className="talk" style={lineStyle(c.meta)}>
      <PageHead c={c} title={d[ui]} note={ui === 'zh' ? d.dzh : d.den} />
      <NoVoice code={code} />
      <div className="talk-ctl">
        {voice && <button className="btn plain" onClick={() => (playing === null ? play(0) : stop())}>{playing === null ? T('播放整段', 'Play all') : T('停止', 'Stop')}</button>}
        <button className="btn plain" aria-pressed={trans} onClick={() => setTrans(!trans)}>{trans ? T('隐藏翻译', 'Hide translation') : T('显示翻译', 'Show translation')}</button>
        <label className="pick">{T('我来扮演', 'My role')} <select value={role} onChange={(e) => { setRole(e.target.value as ''); setShown([]); }}><option value="">{T('只听', 'Just listen')}</option><option value="A">A</option><option value="B">B</option></select></label>
      </div>
      {role && <p className="muted">{T('轮到你时，先看着意思自己说出来，再点开核对。', 'On your turn, say the line from its meaning, then tap to check.')}</p>}
      <ol className="lines">{d.lines.map((e, i) => { const mine = role === e.who && !shown.includes(e.id); return (
        <li key={e.id} className={`${e.who === 'A' ? 'a' : 'b'}${playing === i ? ' on' : ''}`}><span className="who" aria-hidden="true">{e.who}</span>
          {mine ? <button className="cover" onClick={() => { setShown([...shown, e.id]); speak(e.it.t, code); }}><span>{gloss(e, code, ui)}</span><small>{T('说完点这里核对', 'Say it, then tap to check')}</small></button>
            : <div className="line"><Target it={e.it} code={code} />{trans && <span className="muted">{gloss(e, code, ui)}</span>}</div>}
          {!mine && <Say text={e.it.t} code={code} />}</li>); })}</ol>
      <div className="act"><button className="btn wide" onClick={quiz}>{courseState(code).done[`d${n}`] ? T('再做一次练习', 'Practise again') : T('做练习', 'Practise')}</button>{courseState(code).done[`d${n}`] && nxt && <a className="link" href={`#/c/${code}`}>{T('回到课程', 'Back to the course')}</a>}</div>
    </div>
  );
}
