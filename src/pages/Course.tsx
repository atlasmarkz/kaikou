import { useEffect, useState } from 'react';
import type { Course } from '../lib/types.ts';
import { nameOf, nextStop, stops } from '../lib/course.ts';
import { T, courseState, get } from '../lib/store.ts';
import { dayKey, streak } from '../lib/progress.ts';
import { isDue } from '../lib/srs.ts';
import { Bullet, Icon, NoVoice, Target, lineStyle } from '../components/ui.tsx';

export function CourseHome({ c }: { c: Course }) {
  const { meta } = c; const code = meta.code; const s = get(); const ui = s.ui; const st = courseState(code);
  const nxt = nextStop(c, st);
  const [open, setOpen] = useState<number | null>(nxt?.unit ?? null);
  useEffect(() => { if (nxt && nxt.unit > 2 && innerWidth > 900) document.getElementById(`unit-${nxt.unit}`)?.scrollIntoView({ block: 'center' }); }, []);
  const due = Object.values(st.cards).filter((k) => isDue(k)).length;
  const today = s.days[dayKey()]?.xp ?? 0; const run = streak(s.days);
  const nu = nxt && c.units[nxt.unit - 1];
  return (
    <div className="course" style={lineStyle(meta)}>
      <header className="course-head">
        <Bullet l={meta} size={64} />
        <div><h1>{nameOf(meta, ui)}</h1><p className="muted"><span lang={meta.tag}>{meta.native}</span>{T('，', ', ')}{ui === 'zh' ? `${meta.familyZh}，${meta.speakersZh}` : `${meta.familyEn}, ${meta.speakersEn}`}</p><p className="lede">{ui === 'zh' ? meta.introZh : meta.introEn}</p></div>
      </header>
      <aside className="side">
        {nxt && nu && <div className="side-next"><p className="muted">{T(`第 ${nxt.unit} 站，${nu.zh}`, `Station ${nxt.unit}, ${nu.en}`)}</p><p className="side-title">{nxt[ui]}</p><a className="btn wide" href={nxt.kind === 'talk' ? `#/c/${code}/talk/${nxt.id.slice(1)}` : `#/c/${code}/lesson/${nxt.id}`}>{Object.keys(st.done).length ? T('继续学习', 'Continue') : T('开始第一课', 'Start the first lesson')}</a></div>}
        {!nxt && <div className="side-next"><p className="side-title">{T('全线走完了', 'You reached the end of the line')}</p><p className="muted">{T('接下来靠复习把它们留住。', 'Keep it alive with reviews.')}</p></div>}
        <a className={`side-review${due ? ' has' : ''}`} href={`#/c/${code}/review`}><span>{T('复习', 'Review')}</span><strong>{due ? T(`${due} 个到期`, `${due} due`) : T('没有到期的', 'Nothing due')}</strong></a>
        <div className="goal"><div className="goal-top"><span>{T('今日目标', "Today's goal")}</span><span>{today} / {s.goal} XP</span></div><div className="bar"><i style={{ width: `${Math.min(100, (today / s.goal) * 100)}%` }} /></div><p className="muted small">{run ? T(`已连续学习 ${run} 天`, `${run}-day streak`) : T('今天学一课，开始连续记录', 'Do a lesson today to start a streak')}</p></div>
        <nav className="tools" aria-label={T('课程工具', 'Course tools')}>
          {([['sounds', T('发音与字母', 'Sounds and letters'), ''], ['grammar', T('语法', 'Grammar'), T(`${c.grammar.length} 条`, `${c.grammar.length}`)], ...(c.talks.length ? [['talks', T('情景对话', 'Dialogues'), T(`${c.talks.length} 段`, `${c.talks.length}`)]] : []), ['words', T('词句本', 'Words and phrases'), T(`已学 ${Object.keys(st.cards).length}`, `${Object.keys(st.cards).length} learned`)]] as string[][]).map(([p, t, n]) => <a key={p} href={`#/c/${code}/${p}`}><span>{t}</span><span className="muted">{n}</span></a>)}
        </nav>
      </aside>
      <div className="linemap">
        <NoVoice code={code} />
        <ol className="stations">
          {c.units.map((u) => {
            const isOpen = u.n <= st.open; const list = stops(c, u.n); const n = list.filter((x) => st.done[x.id]).length; const passed = !!st.done[`u${u.n}l4`];
            const ex = open === u.n;
            return (
              <li key={u.n} id={`unit-${u.n}`} className={`station${passed ? ' passed' : ''}${isOpen ? '' : ' locked'}${nxt?.unit === u.n ? ' here' : ''}`}>
                <button className="station-btn" aria-expanded={ex} onClick={() => setOpen(ex ? null : u.n)}>
                  <span className="dot" aria-hidden="true">{passed ? <Icon name="check" size={18} /> : isOpen ? u.n : <Icon name="lock" size={15} />}</span>
                  <span className="station-name"><strong>{u[ui]}</strong><Target it={u.words[0].it} code={code} reading={false} className="muted" /></span>
                  <span className="emoji-sm" aria-hidden="true">{u.icon}</span>
                  <span className="station-n">{isOpen ? `${n}/${list.length}` : T('未开放', 'Locked')}</span>
                </button>
                {ex && <div className="stops">
                  {isOpen ? list.map((x) => { const d = st.done[x.id]; return (
                    <a key={x.id} className={`stop${d ? ' done' : ''}${nxt?.id === x.id ? ' next' : ''}`} href={x.kind === 'talk' ? `#/c/${code}/talk/${x.id.slice(1)}` : `#/c/${code}/lesson/${x.id}`}><i aria-hidden="true" /><span>{x[ui]}</span><span className="muted">{d ? T(`最好 ${d.best}%`, `best ${d.best}%`) : nxt?.id === x.id ? T('下一课', 'Up next') : ''}</span></a>); })
                    : <div className="jump"><p>{T('通过上一站的出站小测后开放。已经会了？做一次跳站测试，14 题答对八成即可到达。', 'Opens after the previous checkpoint. Know this already? Take the skip test: 14 questions, 80% to pass.')}</p><a className="btn plain" href={`#/c/${code}/lesson/j${u.n}`}>{T('跳到这一站', 'Skip to this station')}</a></div>}
                  <a className="stop guide" href={`#/c/${code}/unit/${u.n}`}><i aria-hidden="true" /><span>{T('查看本站词句和语法', 'See the words, sentences and grammar')}</span></a>
                </div>}
              </li>);
          })}
        </ol>
        {!meta.full && <p className="muted end-note">{T('这是入门课程，到第 5 站为止。想继续深入，可以选一门完整课程。', 'This is a starter course and ends at station 5.')}</p>}
      </div>
    </div>
  );
}
