import { useMemo, useState } from 'react';
import type { Course, Note, SoundGroup } from '../lib/types.ts';
import { curriculum, gloss, langs, nameOf } from '../lib/course.ts';
import { fold, norm } from '../lib/text.ts';
import { shuffle } from '../lib/exercises.ts';
import { speak, useVoice } from '../lib/speech.ts';
import { strength } from '../lib/srs.ts';
import { T, courseState, get } from '../lib/store.ts';
import { Bullet, Icon, NoVoice, PageHead, Rich, Say, Target, lineStyle } from '../components/ui.tsx';
import { Trace } from '../components/Trace.tsx';
import compareJson from '../generated/compare.json';

const SCRIPT = new Set(['ja', 'ko', 'ru', 'ar', 'th', 'uk', 'el', 'he', 'fa', 'hi', 'bn']);

export function Sounds({ c }: { c: Course }) {
  const code = c.meta.code; const ui = get().ui; const voice = useVoice(code);
  const glyphs = useMemo(() => c.sounds.flatMap((g) => g.items.map((x) => ({ g: x.g.replace(/–/g, 'อ').split(/[\s,،،、]/)[0], s: x.s, say: x.ex ?? x.g }))), [c]);
  const [trace, setTrace] = useState<number | null>(null); const [quiz, setQuiz] = useState(0);
  let at = -1;
  return (
    <div style={lineStyle(c.meta)}>
      <PageHead c={c} title={T('发音与字母', 'Sounds and letters')} note={T('点一格听例词。', 'Tap a tile to hear the example.')} />
      <NoVoice code={code} />
      {SCRIPT.has(code) && <div className="row"><button className="btn" onClick={() => setQuiz(quiz + 1)}>{T('认字测验', 'Letter quiz')}</button><button className="btn plain" onClick={() => setTrace(0)}><Icon name="pen" />{T('描写练习', 'Trace letters')}</button></div>}
      {quiz > 0 && <LetterQuiz key={quiz} c={c} onClose={() => setQuiz(0)} onAgain={() => setQuiz(quiz + 1)} />}
      {c.sounds.map((g) => (
        <section key={g.en} className="sgroup"><h2>{g[ui]}</h2>{(ui === 'zh' ? g.nzh : g.nen) && <p>{ui === 'zh' ? g.nzh : g.nen}</p>}
          <ul className={`sgrid${g.items.some((x) => x.ex) ? '' : ' kana'}`}>{g.items.map((x, i) => { at++; const me = at; return (
            <li key={i}><button className="snd" disabled={!voice && !SCRIPT.has(code)} onClick={() => { if (!speak(x.ex ?? x.g, code) && SCRIPT.has(code)) setTrace(me); }}><span className="snd-g" lang={c.meta.tag}>{x.g}</span><span className="snd-s read">{x.s}</span>{x.ex && <span className="snd-ex"><span lang={c.meta.tag}>{x.ex}</span><span className="muted">{gloss(x, code, ui)}</span></span>}</button></li>); })}</ul>
        </section>))}
      {trace !== null && <Trace glyphs={glyphs} start={trace} code={code} tag={c.meta.tag} onClose={() => setTrace(null)} />}
    </div>
  );
}

function LetterQuiz({ c, onClose, onAgain }: { c: Course; onClose: () => void; onAgain: () => void }) {
  const code = c.meta.code;
  const [qs] = useState(() => {
    const pool = c.sounds.flatMap((g: SoundGroup) => g.items.map((x) => ({ ...x, s: x.s.trim() }))).filter((x) => !/sign|silent|carrier|pause|long|break/.test(x.s));
    return shuffle(pool).slice(0, 10).map((x) => { const opts = [x.s]; for (const y of shuffle(pool)) if (opts.length < 4 && !opts.includes(y.s) && !pool.some((p) => p.g === x.g && p.s === y.s)) opts.push(y.s); return { x, opts: shuffle(opts) }; });
  });
  const [i, setI] = useState(0); const [pick, setPick] = useState(''); const [ok, setOk] = useState(0);
  if (i >= qs.length) return <div className="quiz" role="status"><p className="side-title">{T(`${qs.length} 题答对 ${ok} 题`, `${ok} of ${qs.length} correct`)}</p><div className="row"><button className="btn" onClick={onAgain}>{T('再来一组', 'Another round')}</button><button className="btn plain" onClick={onClose}>{T('结束', 'Finish')}</button></div></div>;
  const { x, opts } = qs[i];
  return (
    <div className="quiz"><p className="muted">{i + 1} / {qs.length}{T('，这个字母怎么读？', '. What sound is this?')}</p><p className="quiz-g" lang={c.meta.tag}>{x.g}</p>
      <div className="options four">{opts.map((o) => <button key={o} disabled={!!pick} className={`opt read${pick ? (o === x.s ? ' right' : o === pick ? ' wrong' : ' dim') : ''}`} onClick={() => { setPick(o); if (o === x.s) setOk(ok + 1); speak(x.ex ?? x.g, code); }}>{o}</button>)}</div>
      <div className="row">{pick && <button className="btn" autoFocus onClick={() => { setPick(''); setI(i + 1); }}>{T('继续', 'Continue')}</button>}<button className="link" onClick={onClose}>{T('结束测验', 'End the quiz')}</button></div></div>
  );
}

export function NoteView({ n, c, open }: { n: Note; c: Course; open?: boolean }) {
  const ui = get().ui; const tag = c.meta.tag; const code = c.meta.code;
  return (
    <details className="note" open={open}><summary><span>{n[ui]}</span><span className="muted small">{T(`第 ${n.u} 站`, `Station ${n.u}`)}</span></summary>
      <div className="note-in"><p><Rich text={ui === 'zh' ? n.bzh : n.ben} tag={tag} /></p>
        <ul className="wordlist">{n.ex.map((e, i) => <li key={i}><Say text={e.t} code={code} /><Target it={e} code={code} /><span className="muted">{gloss(e, code, ui)}</span></li>)}</ul></div></details>
  );
}
export function Grammar({ c }: { c: Course }) {
  const st = courseState(c.meta.code); const here = c.grammar.filter((n) => n.u <= st.open).at(-1);
  return <div style={lineStyle(c.meta)}><PageHead c={c} title={T('语法', 'Grammar')} note={T('每条只讲一件事，配上可以直接用的例句。', 'One idea at a time, with sentences you can use.')} />{c.grammar.map((n) => <NoteView key={n.en} n={n} c={c} open={n === here} />)}</div>;
}

export function UnitGuide({ c, n }: { c: Course; n: number }) {
  const u = c.units[n - 1]; const ui = get().ui; const code = c.meta.code;
  if (!u) return <p className="empty-line">{T('没有这个单元。', 'There is no such unit.')}</p>;
  const notes = c.grammar.filter((g) => g.u === n);
  const list = (es: typeof u.words) => <ul className="wordlist">{es.map((e) => <li key={e.id}><Say text={e.it.t} code={code} /><Target it={e.it} code={code} /><span className="muted">{gloss(e, code, ui)}</span></li>)}</ul>;
  return (
    <div style={lineStyle(c.meta)}><PageHead c={c} title={T(`第 ${n} 站：${u.zh}`, `Station ${n}: ${u.en}`)} /><NoVoice code={code} />
      {notes.length > 0 && <section><h2>{T('语法', 'Grammar')}</h2>{notes.map((g) => <NoteView key={g.en} n={g} c={c} open />)}</section>}
      <section><h2>{T('生词', 'Words')}</h2>{list(u.words)}</section><section><h2>{T('句子', 'Sentences')}</h2>{list(u.sents)}</section>
      <div className="act"><a className="btn" href={n <= courseState(code).open ? `#/c/${code}/lesson/u${n}l1` : `#/c/${code}/lesson/j${n}`}>{n <= courseState(code).open ? T('开始练习', 'Start practising') : T('跳到这一站', 'Skip to this station')}</a></div></div>
  );
}

export function Words({ c }: { c: Course }) {
  const code = c.meta.code; const ui = get().ui; const st = courseState(code);
  const [q, setQ] = useState(''); const [unit, setUnit] = useState(0); const [kind, setKind] = useState('all'); const [max, setMax] = useState(80);
  const list = useMemo(() => {
    const k = q.trim(); const kn = norm(k); const kf = fold(k, code);
    return [...c.byId.values()].filter((e) => (!unit || e.unit === unit) && (kind === 'all' || (kind === 'learned' ? !!st.cards[e.id] : e.kind === kind)) &&
      (!k || norm(e.zh).includes(kn) || norm(e.en).includes(kn) || (kf && (fold(e.it.t, code).includes(kf) || (e.it.r && fold(e.it.r).includes(kf))))));
  }, [c, q, unit, kind, code, st]);
  const lv = [T('未学', 'New'), T('学习中', 'Learning'), T('较熟', 'Familiar'), T('牢固', 'Solid')];
  return (
    <div style={lineStyle(c.meta)}><PageHead c={c} title={T('词句本', 'Words and phrases')} /><NoVoice code={code} />
      <div className="filters">
        <label className="search"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setMax(80); }} placeholder={T('搜原文、注音或意思', 'Search text, reading or meaning')} aria-label={T('搜索词句', 'Search')} /></label>
        <label className="pick">{T('范围', 'Show')} <select value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">{T('全部', 'Everything')}</option><option value="word">{T('生词', 'Words')}</option><option value="sent">{T('句子', 'Sentences')}</option><option value="learned">{T('学过的', 'Learned')}</option></select></label>
        <label className="pick">{T('单元', 'Unit')} <select value={unit} onChange={(e) => setUnit(+e.target.value)}><option value={0}>{T('全部', 'All')}</option>{c.units.map((u) => <option key={u.n} value={u.n}>{u.n}. {u[ui]}</option>)}</select></label>
      </div>
      <p className="muted" role="status">{T(`${list.length} 条`, `${list.length} entries`)}</p>
      <ul className="wordlist">{list.slice(0, max).map((e) => { const s = strength(st.cards[e.id]); return <li key={e.id}><Say text={e.it.t} code={code} /><Target it={e.it} code={code} /><span className="muted">{gloss(e, code, ui)}</span><span className={`lv lv${s}`} title={lv[s]}><span className="sr">{lv[s]}</span><i /><i /><i /></span></li>; })}</ul>
      {!list.length && <p className="empty-line">{kind === 'learned' && !q ? T('还没有学过的词句。完成一课后就会出现在这里。', 'Nothing learned yet. Finish a lesson and it will show up here.') : T('没有找到。换个词，或放宽范围和单元。', 'No match. Try another word or widen the filters.')}</p>}
      {list.length > max && <div className="act"><button className="btn plain" onClick={() => setMax(max + 120)}>{T('显示更多', 'Show more')}</button></div>}
    </div>
  );
}

type Cmp = Record<string, { w: { t: string; r?: string }[][]; s: { t: string; r?: string }[][] }>;
const cmp = compareJson as Cmp;
export function Compare() {
  const ui = get().ui; const [sel, setSel] = useState('s-0-4'); const [sort, setSort] = useState('family');
  const [k, u, i] = sel.split('-'); const kind = k as 'w' | 's';
  const text = (x: { zh: string; en: string }) => x[ui].replace('{L}', T('这门语言', 'this language'));
  const list = [...langs].sort((a, b) => (sort === 'family' ? a.familyEn.localeCompare(b.familyEn) || a.en.localeCompare(b.en) : ui === 'zh' ? a.zh.localeCompare(b.zh, 'zh') : a.en.localeCompare(b.en)));
  let fam = '';
  return (
    <div className="compare"><header className="pagehead"><h1>{T('同一句话，35 种说法', 'One sentence, 35 ways')}</h1><p className="lede">{T('按语系排列时，亲缘语言会排在一起，相似之处一眼可见。', 'Sorted by family, related languages sit together and the resemblances show.')}</p></header>
      <div className="filters"><label className="pick grow">{T('词句', 'Phrase')} <select value={sel} onChange={(e) => setSel(e.target.value)}>{curriculum.units.slice(0, 5).map((x, ui0) => <optgroup key={ui0} label={x[ui]}>{x.sents.map((s, j) => <option key={'s' + j} value={`s-${ui0}-${j}`}>{text(s)}</option>)}{x.words.map((w, j) => <option key={'w' + j} value={`w-${ui0}-${j}`}>{text(w)}</option>)}</optgroup>)}</select></label>
        <label className="pick">{T('排序', 'Sort')} <select value={sort} onChange={(e) => setSort(e.target.value)}><option value="family">{T('按语系', 'By family')}</option><option value="name">{T('按名称', 'By name')}</option></select></label></div>
      <ul className="cmp">{list.map((l) => { const it = cmp[l.code][kind][+u][+i]; const f = ui === 'zh' ? l.familyZh : l.familyEn; const head = sort === 'family' && f !== fam ? (fam = f) : ''; return (
        <li key={l.code}>{head && <h2>{head}</h2>}<div className="cmp-row" style={lineStyle(l)}><a href={`#/c/${l.code}`}><Bullet l={l} size={34} /><span>{nameOf(l, ui)}</span></a><Target it={it} code={l.code} reading /><Say text={it.t} code={l.code} /></div></li>); })}</ul></div>
  );
}
