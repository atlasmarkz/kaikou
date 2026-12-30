import { useEffect } from 'react';
import { T, set, useStore } from './lib/store.ts';
import { useRoute } from './lib/router.ts';
import { lang, nameOf } from './lib/course.ts';
import { dayKey, streak } from './lib/progress.ts';
import { applyTheme, followSystem, isDark, setPageHue } from './lib/theme.ts';
import { Icon, WithCourse } from './components/ui.tsx';
import { Home } from './pages/Home.tsx';
import { CourseHome } from './pages/Course.tsx';
import { Lesson, Review } from './pages/Session.tsx';
import { TalkPage, Talks } from './pages/Talks.tsx';
import { ChatPage } from './pages/Chat.tsx';
import { Compare, Grammar, Sounds, UnitGuide, Words } from './pages/Reference.tsx';
import { Watch } from './pages/Watch.tsx';
import { About, Me } from './pages/Me.tsx';

export function App() {
  const s = useStore(); const r = useRoute(); const path = r.join('/');
  const [page, code, sub, arg] = r; const l = page === 'c' ? lang(code) : undefined;
  const focus = page === 'c' && (sub === 'lesson' || sub === 'review' || sub === 'chat');
  useEffect(() => { const d = document.documentElement; d.lang = s.ui === 'zh' ? 'zh-CN' : 'en'; applyTheme(s.theme); return s.theme === 'auto' ? followSystem(() => applyTheme('auto')) : undefined; }, [s.ui, s.theme]);
  useEffect(() => { if (page) setPageHue(l?.color); }, [page, l]); // the home page follows the greeting on show
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  useEffect(() => { const site = T('开口 Kaikou', 'Kaikou 开口'); document.title = l ? T(`学${nameOf(l, 'zh', true)}｜${site}`, `Learn ${nameOf(l, 'en', true)} | ${site}`) : page === 'compare' ? T(`35 种说法｜${site}`, `35 ways | ${site}`) : page === 'me' ? T(`我的学习｜${site}`, `My learning | ${site}`) : T(`${site}｜选一门语言，现在就聊起来`, `${site} | Learn 35 languages by talking`); }, [path, s.ui, l, page]);

  let view;
  if (!page) view = <Home />;
  else if (page === 'compare') view = <Compare />;
  else if (page === 'me') view = <Me />;
  else if (page === 'about') view = <About />;
  else if (l) view = (
    <WithCourse key={code} code={code}>{(c) => {
      switch (sub) {
        case undefined: return <CourseHome c={c} />;
        case 'lesson': return <Lesson key={arg} c={c} id={arg ?? ''} />;
        case 'review': return <Review c={c} />;
        case 'sounds': return <Sounds c={c} />;
        case 'grammar': return <Grammar c={c} />;
        case 'chat': return <ChatPage key={arg} c={c} id={arg ?? ''} />;
        case 'talks': return <Talks c={c} />;
        case 'talk': return <TalkPage key={arg} c={c} n={+arg} />;
        case 'watch': return <Watch c={c} />;
        case 'words': return <Words c={c} />;
        case 'unit': return <UnitGuide c={c} n={+arg} />;
        default: return <Lost />;
      }
    }}</WithCourse>);
  else view = <Lost />;

  if (focus) return <main className="focus">{view}</main>;
  const run = streak(s.days); const studied = (s.days[dayKey()]?.xp ?? 0) > 0;
  const nav = (to: string, on: boolean, text: string) => <a href={`#/${to}`} aria-current={on ? 'page' : undefined}>{text}</a>;
  const dark = isDark(s.theme);
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{T('跳到正文', 'Skip to content')}</a>
      <header className="top"><div className="top-in">
        <a className="brand" href="#/" aria-label={T('开口，首页', 'Kaikou, home')}><span lang="zh-CN">开口</span><i aria-hidden="true" /><small>Kaikou</small></a>
        <nav aria-label={T('主导航', 'Main')}>{nav('', !page || page === 'c', T('语言', 'Languages'))}{nav('compare', page === 'compare', T('对照', 'Compare'))}{nav('me', page === 'me', T('我的', 'Me'))}</nav>
        <div className="top-end">
          {run > 0 && <a className={`run${studied ? '' : ' cold'}`} href="#/me" title={studied ? undefined : T('今天还没有学', 'Not studied yet today')}><span aria-hidden="true">🔥</span>{run}<span className="sr">{T('天连续学习', 'day streak')}</span></a>}
          <button className="iconbtn" onClick={() => set({ theme: dark ? 'light' : 'dark' })} aria-label={dark ? T('切换到浅色', 'Switch to light') : T('切换到深色', 'Switch to dark')}><Icon name={dark ? 'sun' : 'moon'} /></button>
          <button className="ui-switch" onClick={() => set({ ui: s.ui === 'zh' ? 'en' : 'zh' })} lang={s.ui === 'zh' ? 'en' : 'zh-CN'}>{s.ui === 'zh' ? 'English' : '中文'}</button>
        </div>
      </div></header>
      <main id="main" tabIndex={-1} className={`page p-${sub ?? page ?? 'home'}`}>{view}</main>
      <footer className="bottom"><span>{T('免费，不用注册，进度只存在你的浏览器里。', 'Free, no account. Progress stays in your browser.')}</span><a href="#/about">{T('关于与内容说明', 'About and content notes')}</a></footer>
    </>
  );
}
const Lost = () => <div className="empty"><h1>{T('没有这个页面', 'There is no such page')}</h1><p>{T('链接可能写错了。', 'The link may be mistyped.')}</p><a className="btn" href="#/">{T('选一门语言', 'Pick a language')}</a></div>;
