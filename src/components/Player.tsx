import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Course, Entry } from '../lib/types.ts';
import { entriesOf, shuffle, type Ex } from '../lib/exercises.ts';
import { gloss, glossUi } from '../lib/course.ts';
import { checkBuilt, checkTyped, isRight, similarity, tokenReadings, tokens, type Verdict } from '../lib/text.ts';
import { canListen, chime, hush, listen, speak } from '../lib/speech.ts';
import { T, get } from '../lib/store.ts';
import type { Mark } from '../lib/srs.ts';
import { Icon, Ruby, Say, Target, lineStyle } from './ui.tsx';

export interface Outcome { accuracy: number; marks: Record<string, Mark>; asked: number }
/** `retry` counts how often this question has come back; after three it is left to the review plan. */
interface Turn { ex: Ex; retry: number }
type Answer = { v: Verdict; said?: string };

const quiet = (x: Ex): Ex | null => {
  if (x.t === 'speak') return null;
  if (x.t === 'choose' && x.mode === 'listen') return { ...x, mode: 'target' };
  if ('listen' in x) return { ...x, listen: false };
  return x;
};
const graded = (x: Ex) => x.t !== 'intro' && x.t !== 'speak';

export function Player({ c, exs, onDone, onQuit }: { c: Course; exs: Ex[]; onDone: (o: Outcome) => void; onQuit: () => void }) {
  const code = c.meta.code;
  const [queue, setQueue] = useState<Turn[]>(() => exs.map((ex) => ({ ex, retry: 0 })));
  const [at, setAt] = useState(0);
  const [ans, setAns] = useState<Answer | null>(null);
  const [leaving, setLeaving] = useState(false);
  const tally = useRef({ first: 0, right: 0, marks: {} as Record<string, Mark> });
  const box = useRef<HTMLDivElement>(null);
  const turn = queue[at];

  const answer = useCallback((v: Verdict, said?: string) => {
    if (ans) return;
    setAns({ v, said });
    const { ex, retry } = queue[at];
    const t = tally.current;
    if (graded(ex)) {
      const ok = isRight(v);
      chime(ok ? 'right' : 'wrong');
      if (!retry) { t.first++; if (ok) t.right++; }
      for (const e of entriesOf(ex)) {
        const now: Mark = ok ? (v === 'typo' ? 'hard' : 'good') : v === 'order' ? 'hard' : 'again';
        const was = t.marks[e.id];
        t.marks[e.id] = was === 'again' || (was === 'hard' && now === 'good') ? was : now;
      }
      if (!ok && retry < 3) setQueue((q) => [...q, { ex, retry: retry + 1 }]);
    }
  }, [ans, at, queue]);

  const end = useCallback(() => {
    const t = tally.current;
    onDone({ accuracy: t.first ? Math.round((t.right / t.first) * 100) : 100, marks: t.marks, asked: t.first });
  }, [onDone]);
  const next = useCallback(() => {
    hush();
    if (at + 1 >= queue.length) end(); else { setAt(at + 1); setAns(null); }
  }, [at, queue.length, end]);

  useEffect(() => { box.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, [at]);
  useEffect(() => () => hush(), []);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing || leaving || (e.target instanceof Element && e.target.closest('.say, .player-top'))) return;
      if (ans || turn.ex.t === 'intro') { e.preventDefault(); next(); }
    };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, [ans, next, turn, leaving]);

  const mute = () => {
    hush();
    const rest = queue.slice(at).map((x) => { const ex = quiet(x.ex); return ex && { ...x, ex }; }).filter((x): x is Turn => !!x);
    if (rest.length) setQueue([...queue.slice(0, at), ...rest]); else end();
  };
  const usesAudio = turn.ex.t === 'speak' || (turn.ex.t === 'choose' && turn.ex.mode === 'listen') || ('listen' in turn.ex && turn.ex.listen);
  const ok = ans && isRight(ans.v);

  return (
    <div className="player" style={lineStyle(c.meta)}>
      <div className="player-top">
        <button className="iconbtn" aria-label={T('退出', 'Leave')} onClick={() => (at > 0 ? setLeaving(true) : onQuit())}><Icon name="close" /></button>
        <div className="track" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={at} aria-label={T('进度', 'Progress')}><i style={{ width: `${(at / queue.length) * 100}%` }} /></div>
      </div>
      {leaving ? (
        <div className="stage leave">
          <h1>{T('现在退出吗？', 'Leave now?')}</h1>
          <p>{T('这一次的练习不会被记录。', 'This session will not be saved.')}</p>
          <div className="row"><button className="btn" autoFocus onClick={() => setLeaving(false)}>{T('继续练习', 'Keep going')}</button><button className="btn plain" onClick={onQuit}>{T('退出', 'Leave')}</button></div>
        </div>
      ) : (
        <div className="stage" ref={box} tabIndex={-1} key={at}>
          {turn.retry > 0 && <p className="again">{T('再试一次', 'Once more')}</p>}
          <View c={c} ex={turn.ex} ans={ans} answer={answer} next={next} />
          {usesAudio && !ans && <button className="link quiet" onClick={mute}>{T('现在不方便听或说', "Can't listen or speak now")}</button>}
        </div>
      )}
      {ans && !leaving && (
        <div className={`foot ${ok ? 'ok' : ans.v === 'order' ? 'near' : 'bad'}`} role="status">
          <div className="foot-in">
            <div className="foot-msg"><Feedback ex={turn.ex} ans={ans} code={code} /></div>
            <button className="btn" autoFocus onClick={next}>{T('继续', 'Continue')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Feedback({ ex, ans, code }: { ex: Ex; ans: Answer; code: string }) {
  if (ex.t === 'match') return <strong>{T('全部配对', 'All matched')}</strong>;
  if (ex.t === 'speak') return <strong>{ans.said ?? T('读完了', 'Done')}</strong>;
  const e = ex.e; const ui = get().ui;
  const head: Record<Verdict, string> = {
    ok: T('正确', 'Correct'), accent: T('正确，注意附加符号', 'Correct. Mind the accents'), article: T('正确，记得带上冠词', 'Correct. Learn it with its article'),
    roman: T('正确，原文这样写', 'Correct. In the original script'), typo: T('基本正确，有一处拼写不同', 'Almost. One letter differs'),
    order: T('词都对，语序和参考答案不同', 'Right words, different order from the reference'), wrong: T('正确答案', 'The answer is'),
  };
  const show = ex.t === 'build' || ex.t === 'cloze' || ex.t === 'type' || (ex.t === 'choose' && ex.mode === 'listen') || ans.v !== 'ok';
  return <><strong>{head[ans.v]}</strong>{show && <span className="foot-ans"><Target it={e.it} code={code} /><span className="foot-gloss">{gloss(e, code, ui)}</span></span>}</>;
}

interface V<X extends Ex['t']> { c: Course; ex: Extract<Ex, { t: X }>; ans: Answer | null; answer: (v: Verdict, said?: string) => void }
function View({ ex, ...p }: { c: Course; ex: Ex; ans: Answer | null; answer: (v: Verdict, said?: string) => void; next: () => void }) {
  switch (ex.t) {
    case 'intro': return <Intro {...p} ex={ex} />;
    case 'choose': return <Choose {...p} ex={ex} />;
    case 'match': return <Match {...p} ex={ex} />;
    case 'build': return <Build {...p} ex={ex} />;
    case 'cloze': return <Cloze {...p} ex={ex} />;
    case 'type': return <Type {...p} ex={ex} />;
    case 'speak': return <Speak {...p} ex={ex} />;
  }
}

const useAuto = (text: string | null, code: string) => useEffect(() => { if (text) { const t = setTimeout(() => speak(text, code), 250); return () => clearTimeout(t); } }, [text, code]);
const G = ({ e, code, className = '' }: { e: Entry; code: string; className?: string }) => <span className={className} lang={glossUi(code, get().ui) === 'zh' ? 'zh-CN' : 'en'}>{gloss(e, code, get().ui)}</span>;
const ListenBox = ({ text, code }: { text: string; code: string }) => <div className="listenbox"><Say text={text} code={code} big /><Say text={text} code={code} slow /></div>;

function Intro({ c, ex, next }: V<'intro'> & { next: () => void }) {
  const code = c.meta.code; const e = ex.e;
  useAuto(e.it.t, code);
  return (
    <>
      <h1 className="ask">{e.kind === 'word' ? T('新词', 'New word') : T('新句子', 'New sentence')}</h1>
      <div className="sign intro">
        <div className="sign-main">{e.e && <span className="emoji" aria-hidden="true">{e.e}</span>}<Target it={e.it} code={code} className={e.kind === 'word' ? 'xl' : 'lg'} reading /><Say text={e.it.t} code={code} /></div>
        <div className="sign-band"><G e={e} code={code} /></div>
      </div>
      <div className="act"><button className="btn wide" onClick={next}>{T('继续', 'Continue')}</button></div>
    </>
  );
}

function Choose({ c, ex, ans, answer }: V<'choose'>) {
  const code = c.meta.code; const { e, mode, options } = ex;
  const [pick, setPick] = useState<string | null>(null);
  useAuto(mode === 'listen' || mode === 'meaning' || mode === 'picture' ? e.it.t : null, code);
  const choose = useCallback((o: Entry) => { if (!pick) { setPick(o.id); if (mode === 'target') speak(o.it.t, code); answer(o.id === e.id ? 'ok' : 'wrong'); } }, [pick, mode, code, answer, e.id]);
  useEffect(() => {
    const on = (k: KeyboardEvent) => { const o = options[+k.key - 1]; if (o && !ans) choose(o); };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  }, [options, choose, ans]);
  const title = { meaning: T('这是什么意思？', 'What does this mean?'), target: T('怎么说？', 'How do you say this?'), listen: T('听到的是哪一个？', 'Which one do you hear?'), picture: T('选出对应的图', 'Pick the picture') }[mode];
  return (
    <>
      <h1 className="ask">{title}</h1>
      <div className="prompt">
        {mode === 'listen' ? <ListenBox text={e.it.t} code={code} /> : mode === 'target' ? <G e={e} code={code} className="gloss-lg" /> : <><Say text={e.it.t} code={code} /><Target it={e.it} code={code} className="lg" /></>}
      </div>
      <div className={`options ${mode === 'picture' ? 'pics' : ''}`}>
        {options.map((o, i) => (
          <button key={o.id} disabled={!!pick} onClick={() => choose(o)} className={`opt${pick ? (o.id === e.id ? ' right' : o.id === pick ? ' wrong' : ' dim') : ''}`}>
            <kbd>{i + 1}</kbd>
            {mode === 'picture' ? <><span className="emoji" aria-hidden="true">{o.e}</span><G e={o} code={code} /></> : mode === 'meaning' ? <G e={o} code={code} /> : <Target it={o.it} code={code} reading={mode !== 'listen' && get().reading} />}
          </button>
        ))}
      </div>
    </>
  );
}

function Match({ c, ex, answer }: V<'match'>) {
  const code = c.meta.code;
  const right = useMemo(() => shuffle(ex.pairs), [ex]);
  const [sel, setSel] = useState<{ side: 'a' | 'b'; id: string } | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const [bad, setBad] = useState<string[]>([]);
  const slips = useRef(0);
  const tap = (side: 'a' | 'b', e: Entry) => {
    if (side === 'a') speak(e.it.t, code);
    if (!sel || sel.side === side) { setSel({ side, id: e.id }); return; }
    if (sel.id === e.id) {
      const d = [...done, e.id]; setDone(d); setSel(null);
      if (d.length === ex.pairs.length) answer(slips.current > 2 ? 'typo' : 'ok');
    } else { slips.current++; setBad([sel.side + sel.id, side + e.id]); setSel(null); setTimeout(() => setBad([]), 450); }
  };
  const cell = (side: 'a' | 'b', e: Entry) => (
    <button key={e.id} disabled={done.includes(e.id)} aria-pressed={sel?.side === side && sel.id === e.id} onClick={() => tap(side, e)}
      className={`opt${done.includes(e.id) ? ' matched' : ''}${sel?.side === side && sel.id === e.id ? ' sel' : ''}${bad.includes(side + e.id) ? ' wrong' : ''}`}>
      {side === 'a' ? <Target it={e.it} code={code} /> : <G e={e} code={code} />}
    </button>
  );
  return <><h1 className="ask">{T('配对', 'Match the pairs')}</h1><div className="match"><div>{ex.pairs.map((e) => cell('a', e))}</div><div>{right.map((e) => cell('b', e))}</div></div></>;
}

/** Readings for the words of a sentence and its unit, so tiles and options can show them. */
export function wordReadings(c: Course, e: Entry): Map<string, string> {
  const m = new Map<string, string>();
  if (get().reading) for (const s of [e, ...c.units.flatMap((u) => (u.n === e.unit ? [...u.sents, ...u.words] : []))]) { const r = tokenReadings(s.it); if (r) tokens(s.it).forEach((w, i) => { if (!m.has(w) && r[i] && r[i] !== w) m.set(w, r[i]); }); }
  return m;
}

function Build({ c, ex, ans, answer }: V<'build'>) {
  const code = c.meta.code; const { e, listen: aud, tiles } = ex;
  const [picked, setPicked] = useState<number[]>([]);
  useAuto(aud ? e.it.t : null, code);
  const check = () => { const v = checkBuilt(picked.map((i) => tiles[i]), e.it, code); if (!aud) speak(e.it.t, code); answer(v); };
  useEffect(() => {
    const on = (k: KeyboardEvent) => { if (!ans && k.key === 'Enter' && picked.length && !(k.target instanceof HTMLButtonElement)) { k.preventDefault(); k.stopImmediatePropagation(); check(); } if (!ans && k.key === 'Backspace') setPicked((p) => p.slice(0, -1)); };
    addEventListener('keydown', on, true); return () => removeEventListener('keydown', on, true);
  });
  const l = c.meta;
  const reads = useMemo(() => wordReadings(c, e), [c, e]);
  const tile = (i: number, inBank: boolean) => (
    <button key={i} className={`tile${inBank && picked.includes(i) ? ' used' : ''}`} disabled={!!ans || (inBank && picked.includes(i))} lang={l.tag}
      onClick={() => setPicked((p) => (inBank ? [...p, i] : p.filter((x) => x !== i)))}>{tiles[i]}{reads.get(tiles[i]) && <small className="read" dir="ltr">{reads.get(tiles[i])}</small>}</button>
  );
  return (
    <>
      <h1 className="ask">{aud ? T('听写：拼出听到的句子', 'Listen and build the sentence') : T('拼出这句话', 'Build this sentence')}</h1>
      <div className="prompt">{aud ? <ListenBox text={e.it.t} code={code} /> : <G e={e} code={code} className="gloss-lg" />}</div>
      <div className="slots" dir={l.rtl ? 'rtl' : 'ltr'} aria-label={T('你的句子', 'Your sentence')}>{picked.map((i) => tile(i, false))}</div>
      <div className="bank" dir={l.rtl ? 'rtl' : 'ltr'}>{tiles.map((_, i) => tile(i, true))}</div>
      {!ans && <div className="act"><button className="btn wide" disabled={!picked.length} onClick={check}>{T('检查', 'Check')}</button></div>}
    </>
  );
}

function Cloze({ c, ex, ans, answer }: V<'cloze'>) {
  const code = c.meta.code; const l = c.meta; const { e, at, options } = ex;
  const [pick, setPick] = useState<string | null>(null);
  const toks = tokens(e.it); const reads = useMemo(() => wordReadings(c, e), [c, e]);
  const word = (w: string) => (reads.get(w) ? <Ruby base={w} read={reads.get(w)!} code={code} /> : w);
  const choose = useCallback((o: string) => { if (!pick) { setPick(o); speak(e.it.t, code); answer(o === toks[at] ? 'ok' : 'wrong'); } }, [pick, e, code, answer, toks, at]);
  useEffect(() => { const on = (k: KeyboardEvent) => { const o = options[+k.key - 1]; if (o && !ans) choose(o); }; addEventListener('keydown', on); return () => removeEventListener('keydown', on); }, [options, choose, ans]);
  const gap = ['ja', 'zh', 'yue', 'th'].includes(code) ? '' : ' ';
  return (
    <>
      <h1 className="ask">{T('填上缺的词', 'Fill the gap')}</h1>
      <div className="prompt col"><p className="target lg"><span className="tt" lang={l.tag} dir={l.rtl ? 'rtl' : 'ltr'}>{toks.map((w, i) => <span key={i}>{i === at ? <span className={`gap${pick ? ' filled' : ''}`}>{pick ? word(w) : '\u00a0'}</span> : word(w)}{gap}</span>)}</span></p><G e={e} code={code} className="muted" /></div>
      <div className="options two">{options.map((o, i) => <button key={o} disabled={!!pick} onClick={() => choose(o)} className={`opt${pick ? (o === toks[at] ? ' right' : o === pick ? ' wrong' : ' dim') : ''}`}><kbd>{i + 1}</kbd><span className="target"><span className="tt" lang={l.tag}>{o}</span>{reads.get(o) && <small className="roman" dir="ltr">{reads.get(o)}</small>}</span></button>)}</div>
    </>
  );
}

function Type({ c, ex, ans, answer }: V<'type'>) {
  const code = c.meta.code; const { e, listen: aud } = ex; const l = c.meta;
  const [v, setV] = useState('');
  const [hint, setHint] = useState(0);
  useAuto(aud ? e.it.t : null, code);
  const others = useMemo(() => c.units.flatMap((u) => u.words).filter((x) => x.id !== e.id).map((x) => x.it.t), [c, e]);
  const check = () => { if (v.trim() && !ans) { const r = checkTyped(v, e.it, code, others); if (!aud) speak(e.it.t, code); answer(hint > 0 && isRight(r) ? 'typo' : r, v); } };
  const chars = [...(e.it.r && !/[a-z]/i.test(e.it.t) ? e.it.r : e.it.t)];
  return (
    <>
      <h1 className="ask">{aud ? T('写下听到的词', 'Type what you hear') : T('写出这个词', 'Type this word')}</h1>
      <div className="prompt">{aud ? <><ListenBox text={e.it.t} code={code} /><G e={e} code={code} className="muted" /></> : <>{e.e && <span className="emoji" aria-hidden="true">{e.e}</span>}<G e={e} code={code} className="gloss-lg" /></>}</div>
      <form className="typebox" onSubmit={(x) => { x.preventDefault(); x.stopPropagation(); check(); }}>
        <input value={v} onChange={(x) => setV(x.target.value)} readOnly={!!ans} autoFocus autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} lang={l.tag} dir="auto" enterKeyHint="done" aria-label={T(`用${l.zh}输入`, `Type in ${l.en}`)}
          onKeyDown={(x) => { if (x.key === 'Enter' && !x.nativeEvent.isComposing && !ans) { x.preventDefault(); x.nativeEvent.stopImmediatePropagation(); check(); } }} />
      </form>
      <p className="muted small">{e.it.r ? T('没有对应的键盘也可以输入拉丁字母注音，不用标声调和符号。', 'No keyboard for this script? Type the reading in Latin letters, without accents.') : T('不方便输入的附加符号可以省略。', 'You can leave out accents you cannot type.')}</p>
      {hint > 0 && !ans && <p className="hint" lang={l.tag}>{chars.slice(0, hint).join('')}{'…'}</p>}
      {!ans && <div className="act"><button className="btn wide" disabled={!v.trim()} onClick={check}>{T('检查', 'Check')}</button>
        <button className="link" onClick={() => setHint((h) => Math.min(chars.length, h + 1))}>{T('提示一个字母', 'Show a letter')}</button>
        <button className="link" onClick={() => answer('wrong')}>{T('不会', "I don't know")}</button></div>}
    </>
  );
}

function Speak({ c, ex, ans, answer }: V<'speak'>) {
  const code = c.meta.code; const e = ex.e;
  const [st, setSt] = useState<'idle' | 'rec' | 'again' | 'fail'>('idle');
  const [heard, setHeard] = useState('');
  const stop = useRef<() => void>(undefined);
  useAuto(e.it.t, code);
  useEffect(() => () => stop.current?.(), []);
  const rec = async () => {
    setSt('rec');
    try {
      const r = listen(code); stop.current = r.stop;
      const alts = await r.result;
      const best = alts.map((a) => ({ a, s: similarity(a, e.it, code) })).sort((x, y) => y.s - x.s)[0];
      setHeard(best.a);
      if (best.s >= 0.7) answer('ok', T('听清楚了，读得不错', 'Understood. Well said')); else setSt('again');
    } catch { setSt('fail'); }
  };
  return (
    <>
      <h1 className="ask">{T('听一遍，然后大声读出来', 'Listen, then say it out loud')}</h1>
      <div className="sign intro"><div className="sign-main"><Target it={e.it} code={code} className="lg" reading /><Say text={e.it.t} code={code} /><Say text={e.it.t} code={code} slow /></div><div className="sign-band"><G e={e} code={code} /></div></div>
      <p className="muted" role="status">{st === 'rec' ? T('正在听，请开始读', 'Listening. Go ahead') : st === 'again' ? T(`听到的是“${heard}”。可以再试一次，或直接继续。`, `Heard "${heard}". Try again, or move on.`) : st === 'fail' ? T('没有听到声音，或浏览器不允许使用麦克风。', 'Nothing was heard, or the browser blocked the microphone.') : ''}</p>
      {!ans && <div className="act"><button className="btn wide" onClick={() => { stop.current?.(); answer('ok'); }}>{T('我读完了', 'I said it')}</button>
        {canListen && <button className="btn plain" disabled={st === 'rec'} onClick={rec}><Icon name="mic" />{T('用麦克风检查', 'Check with the microphone')}</button>}</div>}
      {canListen && <p className="muted small">{T('识别由浏览器提供，录音可能会发送给浏览器厂商。', 'Recognition is done by your browser, which may send the audio to its maker.')}</p>}
    </>
  );
}
