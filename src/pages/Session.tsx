import { useCallback, useMemo, useState } from 'react';
import type { Course, Entry, Item } from '../lib/types.ts';
import { lesson, question, shuffle, type Ex } from '../lib/exercises.ts';
import { gloss, nameOf, nextStop } from '../lib/course.ts';
import { T, courseState, finish, get, type Result } from '../lib/store.ts';
import { chime, useVoice } from '../lib/speech.ts';
import { isDue, strength } from '../lib/srs.ts';
import { go } from '../lib/router.ts';
import { Player, type Outcome } from '../components/Player.tsx';
import { Say, Target, lineStyle } from '../components/ui.tsx';

const PASS = 80;

/** Waits until we know whether this device can speak the language, then runs the session once. */
function Ready({ c, make, children }: { c: Course; make: (audio: boolean) => Ex[]; children: (exs: Ex[]) => React.ReactNode }) {
  const voice = useVoice(c.meta.code);
  if (voice === undefined) return <p className="wait" role="status">{T('正在准备', 'Getting ready')}</p>;
  return <Made make={() => make(voice)}>{children}</Made>;
}
function Made({ make, children }: { make: () => Ex[]; children: (exs: Ex[]) => React.ReactNode }) { const [exs] = useState(make); return <>{children(exs)}</>; }
const options = (voice: boolean) => ({ audio: voice && get().listening, speaking: get().speaking });

export function Lesson({ c, id }: { c: Course; id: string }) {
  const code = c.meta.code; const m = id.match(/^(u|j)(\d+)(?:l([1-4]))?$/);
  const n = m ? +m[2] : 0;
  const valid = m && n >= 1 && n <= c.units.length && (m[1] === 'u' ? !!m[3] : n > 1);
  const [res, setRes] = useState<{ o: Outcome; r: Result; passed: boolean } | null>(null);
  const [round, setRound] = useState(0);
  const jump = m?.[1] === 'j'; const test = jump || m?.[3] === '4';
  const done = useCallback((o: Outcome) => {
    const passed = !test || o.accuracy >= PASS;
    const opens = passed && test ? Math.min(c.units.length, jump ? n : n + 1) : undefined;
    // an unpassed test still earns practice, but does not count as the stop being done
    const r = finish(code, passed ? id : null, jump ? {} : o.marks, o.accuracy, { opens, base: passed ? (test ? 20 : 10) : 5 });
    chime('done'); setRes({ o, r, passed });
  }, [c, code, id, jump, n, test]);
  if (!valid) return <div className="empty"><h1>{T('没有这一课', 'There is no such lesson')}</h1><a className="btn" href={`#/c/${code}`}>{T('回到课程', 'Back to the course')}</a></div>;
  if (!jump && n > courseState(code).open && !res) return <div className="empty"><h1>{T('这一站还没有开放', 'This station is still locked')}</h1><p>{T('先通过上一站的出站小测，或做一次跳站测试。', 'Pass the previous checkpoint first, or take the skip test.')}</p><div className="row center"><a className="btn" href={`#/c/${code}/lesson/j${n}`}>{T('做跳站测试', 'Take the skip test')}</a><a className="btn plain" href={`#/c/${code}`}>{T('回到课程', 'Back to the course')}</a></div></div>;
  if (res) return <Arrive c={c} {...res} test={test} title={c.units[n - 1][get().ui]} name={c.units[n - 1].words[0].it} again={() => { setRes(null); setRound(round + 1); }} />;
  return <Ready key={round} c={c} make={(v) => lesson(c, id, options(v))}>{(exs) => <Player c={c} exs={exs} onDone={done} onQuit={() => go(`c/${code}`)} />}</Ready>;
}

export function Review({ c }: { c: Course }) {
  const code = c.meta.code; const st = courseState(code);
  const [res, setRes] = useState<{ o: Outcome; r: Result } | null>(null);
  const [batch, setBatch] = useState<{ list: Entry[]; n: number } | null>(() => { const l = due(c); return l.length ? { list: l, n: 0 } : null; });
  const done = useCallback((o: Outcome) => { const k = Object.keys(o.marks).length; const r = finish(code, null, o.marks, o.accuracy, { base: Math.max(3, Math.round(k * 0.8)), reviews: k }); chime('done'); setRes({ o, r }); }, [code]);
  if (res) return <Arrive c={c} o={res.o} r={res.r} passed test={false} title={T('复习完成', 'Review done')} left={due(c, 9999).length} again={() => { const l = due(c); setRes(null); setBatch(l.length ? { list: l, n: (batch?.n ?? 0) + 1 } : null); }} />;
  if (!batch) {
    const cards = Object.entries(st.cards); const soon = cards.map(([, k]) => k[0]).sort((a, b) => a - b)[0];
    const weak = cards.sort((a, b) => a[1][2] - b[1][2]).slice(0, 15).map(([id]) => c.byId.get(id)).filter((x): x is Entry => !!x);
    return (
      <div className="empty" style={lineStyle(c.meta)}>
        <h1>{cards.length ? T('现在没有要复习的', 'Nothing to review right now') : T('先学一课，再来复习', 'Learn a lesson first')}</h1>
        <p>{cards.length ? T(`下一批在${new Date(soon).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })}到期。间隔是按你的记忆情况算的，提前练也可以。`, `The next ones are due on ${new Date(soon).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. You can practise early if you like.`) : T('学过的词句会在快要忘记的时候出现在这里。', 'Words and sentences show up here just before you would forget them.')}</p>
        <div className="row center">{weak.length > 3 && <button className="btn" onClick={() => setBatch({ list: weak, n: 1 })}>{T('提前练最薄弱的', 'Practise the weakest')}</button>}<a className={`btn${weak.length > 3 ? ' plain' : ''}`} href={`#/c/${code}`}>{T('回到课程', 'Back to the course')}</a></div>
      </div>);
  }
  return <Ready key={batch.n} c={c} make={(v) => shuffle(batch.list).map((e) => question(c, e, Math.max(0, strength(st.cards[e.id]) - 1) + (Math.random() < 0.4 ? 1 : 0), options(v)))}>{(exs) => <Player c={c} exs={exs} onDone={done} onQuit={() => go(`c/${code}`)} />}</Ready>;
}
const due = (c: Course, max = 20) => Object.entries(courseState(c.meta.code).cards).filter(([, k]) => isDue(k)).sort((a, b) => a[1][0] - b[1][0]).slice(0, max).map(([id]) => c.byId.get(id)).filter((x): x is Entry => !!x);

export function Arrive({ c, o, r, passed, test, title, name, left, again }: { c: Course; o: Outcome; r: Result; passed: boolean; test: boolean; title: string; name?: Item; left?: number; again: () => void }) {
  const code = c.meta.code; const ui = get().ui; const nxt = nextStop(c, courseState(code));
  const hard = useMemo(() => Object.entries(o.marks).filter(([, m]) => m === 'again').map(([id]) => c.byId.get(id)).filter((x): x is Entry => !!x), [o, c]);
  return (
    <div className="arrive" style={lineStyle(c.meta)}>
      <h1>{passed ? (test ? T('通过，下一站已开放', 'Passed. The next station is open') : T('到站', 'You have arrived')) : T(`这次 ${o.accuracy}%，需要 ${PASS}%`, `${o.accuracy}% this time. You need ${PASS}%`)}</h1>
      <div className="sign intro"><div className="sign-main">{name && <Target it={name} code={code} className="xl" />}<span className="lg target">{title}</span></div><div className="sign-band"><span>{T(`正确率 ${o.accuracy}%`, `${o.accuracy}% correct`)}</span><span>+{r.xp} XP</span></div></div>
      {r.earned.map((b) => <p key={b.id} className="earned"><span aria-hidden="true">{b.icon}</span><strong>{T('获得成就：', 'New badge: ')}{b[ui]}</strong><span>{ui === 'zh' ? b.dzh : b.den}</span></p>)}
      {hard.length > 0 && <section><h2>{T('再看一眼这些', 'Look at these once more')}</h2><ul className="wordlist">{hard.map((e) => <li key={e.id}><Say text={e.it.t} code={code} /><Target it={e.it} code={code} /><span className="muted">{gloss(e, code, ui)}</span></li>)}</ul></section>}
      <div className="row center">
        {!passed || left ? <button className="btn" onClick={again}>{left ? T(`继续复习，还有 ${left} 个`, `Keep reviewing, ${left} left`) : T('再试一次', 'Try again')}</button>
          : nxt && <a className="btn" href={nxt.kind === 'talk' ? `#/c/${code}/talk/${nxt.id.slice(1)}` : `#/c/${code}/lesson/${nxt.id}`}>{T('下一课：', 'Next: ')}{nxt[ui]}</a>}
        <a className="btn plain" href={`#/c/${code}`}>{T(`回到${nameOf(c.meta, ui, true)}课程`, `Back to ${nameOf(c.meta, ui, true)}`)}</a>
      </div>
    </div>
  );
}
