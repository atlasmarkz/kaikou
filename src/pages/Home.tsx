import { useEffect, useMemo, useState } from 'react';
import type { LangInfo } from '../lib/types.ts';
import { langs, nameOf } from '../lib/course.ts';
import { T, get } from '../lib/store.ts';
import { isDue } from '../lib/srs.ts';
import { Bullet, Icon, Say, lineStyle } from '../components/ui.tsx';

const full = langs.filter((l) => l.full); const starters = langs.filter((l) => !l.full);
const Hello = ({ l }: { l: LangInfo }) => <span lang={l.tag} dir={l.rtl ? 'rtl' : 'ltr'}>{l.hello.t}</span>;

export function Home() {
  const s = get(); const ui = s.ui;
  const mine = Object.entries(s.courses).filter(([, c]) => c.last).sort((a, b) => b[1].last - a[1].last).map(([code, c]) => ({ l: langs.find((x) => x.code === code)!, c })).filter((x) => x.l);
  const [q, setQ] = useState('');
  const hit = useMemo(() => { const k = q.trim().toLowerCase(); return (l: LangInfo) => !k || [l.zh, l.en, l.native, l.familyZh, l.familyEn, l.code].some((x) => x.toLowerCase().includes(k)); }, [q]);
  // the language someone reads in is rarely the one they want to learn
  const shown = full.filter((l) => l.code !== ui);
  const f = shown.filter(hit); const st = starters.filter(hit); const self = full.filter((l) => l.code === ui && q && hit(l));
  return (
    <>
      <section className="hero">
        <h1>{T('选一门语言，从第一句话开始', 'Pick a language. Start with the first sentence.')}</h1>
        <Board list={shown} />
      </section>
      {mine.length > 0 && (
        <section className="mine" aria-labelledby="mine-h">
          <h2 id="mine-h">{T('继续学习', 'Continue')}</h2>
          <div className="mine-list">{mine.map(({ l, c }) => {
            const due = Object.values(c.cards).filter((k) => isDue(k)).length; const passed = Object.keys(c.done).filter((k) => /l4$/.test(k)).length;
            return <a key={l.code} href={`#/c/${l.code}`} className="mine-card" style={lineStyle(l)}><Bullet l={l} size={48} /><span><strong>{nameOf(l, ui)}</strong><span className="muted">{T(`已通过 ${passed} / ${l.stats.units} 站`, `${passed} of ${l.stats.units} stations passed`)}{due > 0 && <b className="due">{T(`${due} 个待复习`, `${due} to review`)}</b>}</span></span><Icon name="right" /></a>;
          })}</div>
        </section>
      )}
      <section aria-labelledby="full-h">
        <div className="list-head">
          <div><h2 id="full-h">{T('完整课程', 'Full courses')}</h2><p className="muted">{T('24 个单元，从问好到谈论世界，配有语法、对话和小测。', '24 units, from saying hello to talking about the world, with grammar, dialogues and checkpoints.')}</p></div>
          <label className="search"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T('搜索语言', 'Search languages')} aria-label={T('搜索语言', 'Search languages')} /></label>
        </div>
        <div className="plates">{[...self, ...f].map((l) => (
          <a key={l.code} href={`#/c/${l.code}`} className="plate" style={lineStyle(l)}>
            <span className="plate-hello"><Hello l={l} /></span>
            <span className="plate-names"><Bullet l={l} size={34} /><span><strong>{nameOf(l, ui)}</strong><span lang={l.tag} className="muted">{l.native}</span></span></span>
            <span className="plate-band">{ui === 'zh' ? l.speakersZh : l.speakersEn}</span>
          </a>))}</div>
      </section>
      <section aria-labelledby="st-h">
        <h2 id="st-h">{T('入门课程', 'Starter courses')}</h2>
        <p className="muted">{T('5 个单元：问好、介绍自己、数字、吃喝、问路。去旅行之前正好学完。', '5 units: greetings, about me, numbers, food and getting around. Enough before a trip.')}</p>
        <div className="minis">{st.map((l) => (
          <a key={l.code} href={`#/c/${l.code}`} className="mini" style={lineStyle(l)}><Bullet l={l} size={34} /><span><strong>{nameOf(l, ui)}</strong><span className="muted"><Hello l={l} /></span></span></a>))}</div>
        {!f.length && !st.length && !self.length && <p className="empty-line">{T(`没有找到“${q}”。目前有 ${langs.length} 门语言，可以试试中文名、英文名或当地写法。`, `No match for "${q}". There are ${langs.length} languages: try the English, Chinese or native name.`)}</p>}
      </section>
      <section className="cmp-teaser">
        <div><h2>{T('同一句话，35 种说法', 'One sentence, 35 ways')}</h2><p>{T('挑一个词或一句话，看它在每门语言里怎么写、怎么读。', 'Choose a word or a sentence and see how every language writes and says it.')}</p><a className="btn plain" href="#/compare">{T('打开对照表', 'Open the comparison')}</a></div>
        <ul aria-hidden="true">{['ja', 'ar', 'fr', 'ko', 'ru', 'hi', 'th', 'el'].map((c) => langs.find((l) => l.code === c)!).map((l) => <li key={l.code} style={lineStyle(l)}><Hello l={l} /></li>)}</ul>
      </section>
    </>
  );
}

/** The station sign: a greeting, its reading, and the neighbouring "stations" to step through. */
function Board({ list }: { list: LangInfo[] }) {
  const ui = get().ui;
  const [i, setI] = useState(() => Math.floor(Math.random() * list.length));
  const [auto, setAuto] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { if (!auto) return; const t = setInterval(() => setI((n) => (n + 1) % list.length), 4200); return () => clearInterval(t); }, [auto, list.length]);
  const at = i % list.length; const l = list[at]; const prev = list[(at - 1 + list.length) % list.length]; const nxt = list[(at + 1) % list.length];
  const step = (d: number) => { setAuto(false); setI((at + d + list.length) % list.length); };
  return (
    <div className="board" style={lineStyle(l)} onPointerEnter={() => setAuto(false)} onFocus={() => setAuto(false)}>
      <div className="board-main" key={l.code}>
        <p className={`board-hello${l.hello.t.length > 11 ? ' long' : ''}`}><Hello l={l} /></p>
        <p className="board-read">{l.hello.r && <span className="read">{l.hello.r}</span>}<Say text={l.hello.t} code={l.code} /></p>
      </div>
      <div className="board-band">
        <button onClick={() => step(-1)} aria-label={T(`上一门：${prev.zh}`, `Previous: ${prev.en}`)}><Icon name="left" /><span>{nameOf(prev, ui, true)}</span></button>
        <span className="board-here"><Bullet l={l} size={44} /></span>
        <button onClick={() => step(1)} aria-label={T(`下一门：${nxt.zh}`, `Next: ${nxt.en}`)}><span>{nameOf(nxt, ui, true)}</span><Icon name="right" /></button>
      </div>
      <div className="board-foot"><p><strong>{nameOf(l, ui)}</strong> {ui === 'zh' ? l.introZh : l.introEn}</p><a className="btn" href={`#/c/${l.code}`}>{T(`开始学${nameOf(l, ui, true)}`, `Start ${nameOf(l, ui, true)}`)}</a></div>
    </div>
  );
}
