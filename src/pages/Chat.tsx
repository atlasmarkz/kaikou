import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Chat as ChatT, Course, Entry } from '../lib/types.ts';
import { asides, chatOf, levels, startLevel, type Level } from '../lib/chat.ts';
import { gloss, glossUi, nameOf, nextStop, stopHref } from '../lib/course.ts';
import { build, shuffle } from '../lib/exercises.ts';
import { checkBuilt, isRight, matchReply } from '../lib/text.ts';
import { canListen, chime, hush, listen, preload, speak, useVoice } from '../lib/speech.ts';
import { T, courseState, finish, get, type Result } from '../lib/store.ts';
import type { Mark } from '../lib/srs.ts';
import { go } from '../lib/router.ts';
import { wordReadings } from '../components/Player.tsx';
import { Icon, NoVoice, Say, Target, lineStyle } from '../components/ui.tsx';

interface Outcome { end: string; accuracy: number; marks: Record<string, Mark>; mine: Entry[] }
const Gloss = ({ e, code, className = '' }: { e: Entry; code: string; className?: string }) => <span className={className} lang={glossUi(code, get().ui) === 'zh' ? 'zh-CN' : 'en'}>{gloss(e, code, get().ui)}</span>;

export function ChatPage({ c, id }: { c: Course; id: string }) {
  const code = c.meta.code; const ui = get().ui; const chat = /^[qrs]\d+$/.test(id) ? chatOf(c, id) : undefined;
  const [level, setLevel] = useState<Level>(() => startLevel(id, courseState(code).seen));
  const [stage, setStage] = useState<'intro' | 'talk'>('intro'); const [round, setRound] = useState(0);
  const [res, setRes] = useState<{ o: Outcome; r: Result } | null>(null);
  const voice = useVoice(code);
  const done = useCallback((o: Outcome) => {
    const r = finish(code, id, o.marks, o.accuracy, { base: { follow: 10, build: 14, free: 18 }[level], seen: [`${chat!.id}:${o.end}`, `${id}+${level}`] });
    chime('done'); setRes({ o, r });
  }, [code, id, level, chat]);
  if (!chat) return <div className="empty"><h1>{T('没有这段对话', 'There is no such conversation')}</h1><a className="btn" href={`#/c/${code}/talks`}>{T('看看有哪些对话', 'See the conversations')}</a></div>;
  const start = (l = level) => { setLevel(l); setRes(null); setRound(round + 1); setStage('talk'); };
  if (res) return <Ended c={c} id={id} chat={chat} level={level} {...res} again={start} />;
  if (stage === 'talk' && voice !== undefined) return <Conversation key={round} c={c} chat={chat} level={level} voice={voice} onDone={done} onQuit={() => { hush(); setStage('intro'); }} />;
  const st = courseState(code); const found = chat.ends.filter((e) => st.seen.includes(`${chat.id}:${e}`)).length;
  return (
    <div className="player" style={lineStyle(c.meta)}>
      <div className="player-top"><button className="iconbtn" aria-label={T('退出', 'Leave')} onClick={() => go(`c/${code}`)}><Icon name="close" /></button></div>
      <div className="stage scene">
        <span className="emoji scene-icon" aria-hidden="true">{chat.icon}</span>
        <h1>{chat[ui]}</h1>
        <p className="lede">{ui === 'zh' ? chat.dzh : chat.den}</p>
        {chat.story && <p className="muted">{T(`这个故事有 ${chat.ends.length} 种结局，你走到过 ${found} 种。`, `This story has ${chat.ends.length} endings. You have reached ${found}.`)}</p>}
        <fieldset className="levels"><legend>{T('怎么聊？', 'How do you want to talk?')}</legend>
          {levels.map((l) => <label key={l.id} className={level === l.id ? 'on' : ''}><input type="radio" name="level" checked={level === l.id} onChange={() => setLevel(l.id)} /><span><strong>{l[ui]}</strong><span className="muted">{ui === 'zh' ? l.dzh : l.den}</span></span></label>)}
        </fieldset>
        <NoVoice code={code} />
        <button className="btn wide" onClick={() => start()} disabled={voice === undefined}>{T('开始聊', 'Start talking')}</button>
      </div>
    </div>
  );
}

interface Msg { n: number; who: 'npc' | 'me'; e?: Entry; raw?: string; lost?: boolean; note?: string }
type Turn = 'them' | 'me' | 'over';

function Conversation({ c, chat, level, voice, onDone, onQuit }: { c: Course; chat: ChatT; level: Level; voice: boolean; onDone: (o: Outcome) => void; onQuit: () => void }) {
  const code = c.meta.code; const ui = get().ui; const name = ui === 'zh' ? chat.wzh : chat.wen;
  const line = useCallback((id: string) => c.byId.get(id)!, [c]);
  const [msgs, setMsgs] = useState<Msg[]>([]); const [at, setAt] = useState('start'); const [turn, setTurn] = useState<Turn>('them');
  const [misses, setMisses] = useState(0); const [leaving, setLeaving] = useState(false);
  const live = useRef(0); const count = useRef(0); const foot = useRef<HTMLDivElement>(null); const list = useRef<HTMLOListElement>(null);
  const tally = useRef({ marks: {} as Record<string, Mark>, turns: 0, clean: 0, mine: [] as Entry[] });
  const node = chat.nodes[at];

  const push = (m: Omit<Msg, 'n'>) => setMsgs((x) => [...x, { ...m, n: count.current++ }]);
  /** Go on once the line has been heard, or after a moment when there is nothing to hear. */
  const then = useCallback((e: Entry | null, slow: boolean, next: () => void) => {
    const my = live.current; let over = false;
    const once = () => { if (!over && my === live.current) { over = true; next(); } };
    if (!e || !speak(e.it.t, code, slow, () => setTimeout(once, 250))) { setTimeout(once, 650); return; }
    setTimeout(once, 5000 + e.it.t.length * 220);
  }, [code]);
  const enter = useCallback((id: string) => {
    const my = live.current; const n = chat.nodes[id]; setAt(id); setTurn('them'); setMisses(0);
    preload([n.say?.it.t, ...n.replies.flatMap((r) => [r.e.it.t, chat.nodes[r.to].say?.it.t])].filter((x): x is string => !!x), code);
    if (!n.say) { setTurn('over'); return; }
    setTimeout(() => {
      if (my !== live.current) return;
      push({ who: 'npc', e: n.say }); setTurn(n.replies.length ? 'me' : 'over'); speak(n.say!.it.t, code);
    }, 550);
  }, [chat, code]);
  useEffect(() => { live.current++; count.current = 0; setMsgs([]); enter('start'); return () => { live.current++; hush(); }; }, [enter]);
  useEffect(() => { const f = foot.current; if (!f) return; const fit = () => list.current?.style.setProperty('--foot', `${f.offsetHeight}px`); fit(); const o = new ResizeObserver(() => { fit(); window.scrollTo({ top: document.body.scrollHeight }); }); o.observe(f); return () => o.disconnect(); }, []);
  useEffect(() => { window.scrollTo({ top: document.body.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [msgs, turn]);

  const reply = (e: Entry, to: string, o: { helped?: boolean; said?: string; spoken?: boolean; note?: string } = {}) => {
    const t = tally.current; const clean = misses === 0 && !o.helped;
    t.turns++; if (clean) t.clean++; t.mine.push(e);
    t.marks[e.id] = clean ? 'good' : misses > 1 || t.marks[e.id] === 'again' ? 'again' : 'hard';
    push({ who: 'me', e, raw: o.said, note: o.note }); setTurn('them');
    then(o.spoken ? null : e, false, () => enter(to));
  };
  const lost = (m: Omit<Msg, 'n' | 'who'>) => {
    setMisses(misses + 1); push({ who: 'me', ...m, lost: true }); setTurn('them');
    then(null, false, () => { push({ who: 'npc', e: line('h1') }); setTurn('me'); speak(line('h1').it.t, code); });
  };
  const ask = (id: 'h2' | 'h3') => {
    push({ who: 'me', e: line(id) }); setTurn('them');
    then(line(id), false, () => { push({ who: 'npc', e: line('h4') }); then(line('h4'), false, () => { push({ who: 'npc', e: node.say }); setTurn('me'); speak(node.say!.it.t, code, id === 'h3'); }); });
  };
  const end = () => { const t = tally.current; hush(); onDone({ end: at, accuracy: t.turns ? Math.round((t.clean / t.turns) * 100) : 100, marks: t.marks, mine: t.mine }); };
  const turnProps = { c, chat, node, misses, reply, lost };
  return (
    <div className="player chat" style={lineStyle(c.meta)}>
      <div className="player-top"><button className="iconbtn" aria-label={T('退出', 'Leave')} onClick={() => (tally.current.turns && turn !== 'over' ? setLeaving(true) : onQuit())}><Icon name="close" /></button><h1 className="chat-title">{chat[ui]}</h1><span className="muted small">{levels.find((l) => l.id === level)![ui]}</span></div>
      <ol className="msgs" ref={list} aria-live="polite">
        {msgs.map((m) => <Bubble key={m.n} m={m} c={c} name={name} level={level} voice={voice} />)}
        {turn === 'them' && <li className="msg npc" aria-hidden="true"><span className="face">{name[0]}</span><span className="bubble dots"><i /><i /><i /></span></li>}
      </ol>
      <div className="composer" ref={foot}><div className="composer-in">
        {leaving ? <div className="leave-row"><p>{T('现在退出，这次对话不会被记录。', 'If you leave now, this conversation is not saved.')}</p><div className="row"><button className="btn" autoFocus onClick={() => setLeaving(false)}>{T('继续聊', 'Keep talking')}</button><button className="btn plain" onClick={onQuit}>{T('退出', 'Leave')}</button></div></div>
          : turn === 'over' ? <div className="the-end"><p>{node.end![ui]}</p><button className="btn wide" autoFocus onClick={end}>{T('看看这次聊得怎么样', 'See how it went')}</button></div>
          : turn === 'them' ? <p className="muted waiting">{T(`${name}正在说话`, `${name} is speaking`)}</p>
          : level === 'follow' ? <Follow key={at} {...turnProps} />
          : level === 'build' ? <BuildTurn key={at} {...turnProps} />
          : <Free key={at} {...turnProps} ask={ask} />}
      </div></div>
    </div>
  );
}

function Bubble({ m, c, name, level, voice }: { m: Msg; c: Course; name: string; level: Level; voice: boolean }) {
  const code = c.meta.code; const npc = m.who === 'npc'; const [shown, setShown] = useState(0); // 0 as the level wants it, 1 text, 2 text and meaning
  const hidden = npc && level === 'free' && voice && shown === 0; const e = m.e;
  const meaning = e && (level === 'follow' || shown === 2);
  return (
    <li className={`msg ${m.who}${m.lost ? ' lost' : ''}`}>
      {npc && <span className="face" aria-hidden="true">{name[0]}</span>}
      <div className="bubble">
        <span className="sr">{npc ? name : T('你', 'You')}: </span>
        {m.raw && <span className="raw" lang={c.meta.tag} dir="auto">{m.raw}</span>}
        {e && (hidden ? <button className="reveal" onClick={() => setShown(1)}>{T('只听声音，点这里看文字', 'Audio only. Tap for the text')}</button>
          : <>{m.raw && <span className="muted small">{T('更常见的说法：', 'A more usual way to say it:')}</span>}<Target it={e.it} code={code} />{meaning && <Gloss e={e} code={code} className="muted" />}
            {!meaning && !m.lost && <button className="reveal" onClick={() => setShown(2)}>{T('翻译', 'Translate')}</button>}</>)}
        {m.note && <span className="small near-note">{m.note}</span>}
      </div>
      {e && !m.lost && <Say text={e.it.t} code={code} />}
    </li>
  );
}

interface TurnProps { c: Course; chat: ChatT; node: ChatT['nodes'][string]; misses: number; reply: (e: Entry, to: string, o?: { helped?: boolean; said?: string; spoken?: boolean; note?: string }) => void; lost: (m: { e?: Entry; raw?: string }) => void }

/** Record one answer and compare it with what could be said here. */
function Mic({ c, node, reply, lost, helped = false }: Pick<TurnProps, 'c' | 'node' | 'reply' | 'lost'> & { helped?: boolean }) {
  const [st, setSt] = useState<'idle' | 'rec' | 'fail'>('idle'); const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);
  if (!canListen) return null;
  const rec = async () => {
    if (st === 'rec') { stop.current?.(); return; }
    setSt('rec');
    try {
      const r = listen(c.meta.code); stop.current = r.stop; const alts = await r.result; const items = node.replies.map((x) => x.e.it);
      const hits = alts.map((a) => ({ a, m: matchReply(a, items, c.meta.code) })).filter((x) => x.m); const hit = hits.find((x) => x.m!.exact) ?? hits[0];
      if (hit) { const x = node.replies[hit.m!.at]; reply(x.e, x.to, { helped, spoken: true, said: hit.m!.exact ? undefined : hit.a }); } else lost({ raw: alts[0] });
    } catch { setSt('fail'); }
  };
  return <><button type="button" className={`btn plain mic${st === 'rec' ? ' rec' : ''}`} onClick={rec}><Icon name="mic" />{st === 'rec' ? T('正在听，请说', 'Listening. Go ahead') : T('开口说', 'Say it')}</button>{st === 'fail' && <span className="muted small" role="status">{T('没有听到声音，或浏览器不允许使用麦克风。', 'Nothing was heard, or the browser blocked the microphone.')}</span>}</>;
}

function Follow({ c, chat, node, reply, lost }: TurnProps) {
  const code = c.meta.code; const [gone, setGone] = useState<string[]>([]);
  const options = useMemo(() => shuffle([...node.replies, ...asides(c, chat, node.replies.length > 1 ? 1 : 2).map((e) => ({ e, to: '' }))]), [c, chat, node]);
  const pick = (x: { e: Entry; to: string }) => { if (x.to) reply(x.e, x.to); else { setGone([...gone, x.e.id]); lost({ e: x.e }); } };
  useEffect(() => { const on = (k: KeyboardEvent) => { const o = options[+k.key - 1]; if (o && !gone.includes(o.e.id) && !(k.target instanceof HTMLInputElement)) pick(o); }; addEventListener('keydown', on); return () => removeEventListener('keydown', on); });
  return (
    <>
      <p className="muted small">{T('挑一句来回答。先点喇叭听听，跟着读一遍更好。', 'Pick a reply. Tap the speaker first and say it along.')}</p>
      <ul className="replies">{options.map((x, i) => <li key={x.e.id}><button className="opt" disabled={gone.includes(x.e.id)} onClick={() => pick(x)}><kbd>{i + 1}</kbd><span className="line"><Target it={x.e.it} code={code} /><Gloss e={x.e} code={code} className="muted" /></span></button><Say text={x.e.it.t} code={code} /></li>)}</ul>
      <div className="act"><Mic c={c} node={node} reply={reply} lost={lost} /></div>
    </>
  );
}

const Intents = ({ node, code, onPick }: { node: TurnProps['node']; code: string; onPick: (i: number) => void }) => (
  <ul className="replies">{node.replies.map((x, i) => <li key={x.e.id}><button className="opt" onClick={() => onPick(i)}><Gloss e={x.e} code={code} /></button></li>)}</ul>
);

function BuildTurn({ c, node, reply }: TurnProps) {
  const [i, setI] = useState<number | null>(node.replies.length === 1 ? 0 : null);
  if (i === null) return <><p className="muted small">{T('你想说什么？', 'What do you want to say?')}</p><Intents node={node} code={c.meta.code} onPick={setI} /></>;
  return <Tiles key={i} c={c} r={node.replies[i]} back={node.replies.length > 1 ? () => setI(null) : undefined} done={reply} />;
}
function Tiles({ c, r, back, done }: { c: Course; r: { e: Entry; to: string }; back?: () => void; done: TurnProps['reply'] }) {
  const { e, to } = r; const code = c.meta.code; const l = c.meta; const [tiles] = useState(() => { const x = build(c, e, false, Math.random); return x.t === 'build' ? x.tiles : []; });
  const reads = useMemo(() => wordReadings(c, e), [c, e]);
  const [picked, setPicked] = useState<number[]>([]); const [bad, setBad] = useState(0);
  const check = () => {
    const v = checkBuilt(picked.map((i) => tiles[i]), e.it, code);
    if (isRight(v)) reply({ helped: bad > 0 }); else if (v === 'order') reply({ helped: true, note: T('词都对，语序一般是这样。', 'Right words. This is the usual order.') }); else { chime('wrong'); setBad(bad + 1); }
  };
  const reply = (o: { helped?: boolean; note?: string }) => done(e, to, o);
  useEffect(() => {
    const on = (k: KeyboardEvent) => { if (k.key === 'Enter' && picked.length && !(k.target instanceof HTMLButtonElement)) { k.preventDefault(); check(); } if (k.key === 'Backspace') setPicked((p) => p.slice(0, -1)); };
    addEventListener('keydown', on); return () => removeEventListener('keydown', on);
  });
  const tile = (i: number, bank: boolean) => <button key={i} className={`tile${bank && picked.includes(i) ? ' used' : ''}`} disabled={bank && picked.includes(i)} lang={l.tag} onClick={() => setPicked((p) => (bank ? [...p, i] : p.filter((x) => x !== i)))}>{tiles[i]}{reads.get(tiles[i]) && <small className="read" dir="ltr">{reads.get(tiles[i])}</small>}</button>;
  return (
    <>
      <p className="want"><Gloss e={e} code={code} className="gloss-lg" />{back && <button className="link" onClick={back}>{T('换一个说法', 'Say something else')}</button>}</p>
      <div className="slots" dir={l.rtl ? 'rtl' : 'ltr'} aria-label={T('你的句子', 'Your sentence')}>{picked.map((i) => tile(i, false))}</div>
      {bad > 0 && <p className="hintline" role="status">{bad === 1 ? T('还不对，再调整一下。', 'Not yet. Try moving things around.') : <><span>{T('照着拼一次：', 'Build it like this:')}</span><Target it={e.it} code={code} /><Say text={e.it.t} code={code} /></>}</p>}
      <div className="bank" dir={l.rtl ? 'rtl' : 'ltr'}>{tiles.map((_, i) => tile(i, true))}</div>
      <div className="act"><button className="btn wide" disabled={!picked.length} onClick={check}>{T('说出这句', 'Say this')}</button></div>
    </>
  );
}

function Free({ c, node, misses, reply, lost, ask }: TurnProps & { ask: (id: 'h2' | 'h3') => void }) {
  const code = c.meta.code; const l = c.meta; const [v, setV] = useState(''); const [hint, setHint] = useState(misses > 0); const [seen, setSeen] = useState<number | null>(null);
  const send = (ev: FormEvent) => {
    ev.preventDefault(); if (!v.trim()) return;
    const m = matchReply(v, node.replies.map((x) => x.e.it), code);
    if (m) { const x = node.replies[m.at]; reply(x.e, x.to, { helped: seen !== null, said: m.exact ? undefined : v.trim() }); } else lost({ raw: v.trim() });
  };
  const answerIn = T(`用${nameOf(l, 'zh', true)}回答`, `Answer in ${nameOf(l, 'en', true)}`);
  const line = seen === null ? null : node.replies[seen].e;
  return (
    <>
      {hint && <><p className="muted small">{T('这里可以说下面的意思，点开能看到原句。', 'You could say one of these. Tap to see the sentence.')}</p><Intents node={node} code={code} onPick={setSeen} /></>}
      {line && <p className="hintline"><Target it={line.it} code={code} /><Say text={line.it.t} code={code} /></p>}
      <form className="typebox say-row" onSubmit={send}>
        <input value={v} onChange={(x) => setV(x.target.value)} autoFocus={matchMedia('(pointer: fine)').matches} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} lang={l.tag} dir="auto" enterKeyHint="send" placeholder={answerIn} aria-label={answerIn} />
        <button className="btn" disabled={!v.trim()}>{T('发送', 'Send')}</button>
      </form>
      <div className="act tight"><Mic c={c} node={node} reply={reply} lost={lost} helped={seen !== null} />
        {(['h2', 'h3'] as const).map((id) => <button key={id} className="chip" lang={l.tag} dir="auto" onClick={() => ask(id)} title={gloss(c.byId.get(id)!, code, get().ui)}>{c.byId.get(id)!.it.t}</button>)}
        {!hint && <button className="link" onClick={() => setHint(true)}>{T('给点提示', 'Give me a hint')}</button>}</div>
    </>
  );
}

function Ended({ c, id, chat, level, o, r, again }: { c: Course; id: string; chat: ChatT; level: Level; o: Outcome; r: Result; again: (l?: Level) => void }) {
  const code = c.meta.code; const ui = get().ui; const st = courseState(code); const nxt = nextStop(c, st);
  const found = chat.ends.filter((e) => st.seen.includes(`${chat.id}:${e}`)); const up = levels[levels.findIndex((l) => l.id === level) + 1];
  const mine = [...new Map(o.mine.map((e) => [e.id, e])).values()];
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="arrive" style={lineStyle(c.meta)}>
      <h1>{T(`用${nameOf(c.meta, 'zh', true)}聊完了一段`, `You held a conversation in ${nameOf(c.meta, 'en', true)}`)}</h1>
      <div className="sign intro"><div className="sign-main"><span className="emoji" aria-hidden="true">{chat.icon}</span><p className="ending">{chat.nodes[o.end].end![ui]}</p></div>
        <div className="sign-band">{chat.story && <span>{T(`结局 ${found.length} / ${chat.ends.length}`, `Ending ${found.length} of ${chat.ends.length}`)}</span>}<span>+{r.xp} XP</span></div></div>
      {r.earned.map((b) => <p key={b.id} className="earned"><span aria-hidden="true">{b.icon}</span><strong>{T('获得成就：', 'New badge: ')}{b[ui]}</strong><span>{ui === 'zh' ? b.dzh : b.den}</span></p>)}
      <section><h2>{T('你说过的话', 'What you said')}</h2><p className="muted">{T('这些句子会进入复习，卡住过的先回来。', 'These go into your reviews. The ones that gave you trouble come back first.')}</p>
        <ul className="wordlist">{mine.map((e) => <li key={e.id}><Say text={e.it.t} code={code} /><Target it={e.it} code={code} /><Gloss e={e} code={code} className="muted" />{o.marks[e.id] !== 'good' && <span className="tag">{T('多练练', 'Practise')}</span>}</li>)}</ul></section>
      <div className="row center">
        {nxt && nxt.id !== id && <a className="btn" href={stopHref(code, nxt)}>{T('下一步：', 'Next: ')}{nxt[ui]}</a>}
        {chat.story && found.length < chat.ends.length && <button className="btn plain" onClick={() => again()}>{T('换个回答，看别的结局', 'Answer differently, find another ending')}</button>}
        {up && <button className="btn plain" onClick={() => again(up.id)}>{T(`用“${up.zh}”再聊一次`, `Talk again on "${up.en}"`)}</button>}
        <a className="link" href={`#/c/${code}`}>{T('回到课程', 'Back to the course')}</a>
      </div>
    </div>
  );
}
