import type { Course, Watch as Link } from '../lib/types.ts';
import { nameOf, nextStop, stopHref } from '../lib/course.ts';
import { T, courseState, get } from '../lib/store.ts';
import { PageHead, lineStyle } from '../components/ui.tsx';

const LEVEL: Record<string, [string, string]> = { A1: ['零基础可看', 'From zero'], A2: ['会一点再看', 'After the basics'], B1: ['中级', 'Intermediate'], B2: ['进阶', 'Advanced'] };

/** Shows and learning sites elsewhere on the web, with a way to turn watching into talking. */
export function Watch({ c }: { c: Course }) {
  const { meta } = c; const ui = get().ui; const nxt = nextStop(c, courseState(meta.code)); const name = nameOf(meta, ui, true);
  const level = (x: Link) => <span className="level"><b>{x.level}</b> {T(...LEVEL[x.level])}</span>;
  const own = (x: Link) => (x[ui] === x.t ? null : <span className="muted">{x[ui]}</span>);
  const out = <span className="sr">{T('（在新标签页打开）', ' (opens in a new tab)')}</span>;
  return (
    <div style={lineStyle(meta)}>
      <PageHead c={c} title={T('看与听', 'Watch and listen')} note={T(`当地的剧和学${name}的好资源，都在别的网站上，点开就能看。`, `Local shows and good places to learn ${name}, all hosted elsewhere on the web.`)} />
      <section className="how"><h2>{T('怎么看才会变成自己的话', 'Turn watching into talking')}</h2>
        <ol><li><strong>{T('先看三五分钟', 'Watch a few minutes')}</strong><span>{T('开当地语言的字幕，不用每句都懂，能跟上情节就行。', 'Turn on subtitles in the language itself. Following the plot is enough.')}</span></li>
          <li><strong>{T('挑一句，演一遍', 'Pick one line and act it')}</strong><span>{T('暂停，学演员的语气大声说，说到顺为止。', 'Pause and say it aloud the way the actor did, until it comes easily.')}</span></li>
          <li><strong>{T('回来接着聊', 'Come back and talk')}</strong><span>{T('趁耳朵还热，做一段互动对话。', 'Do a conversation while it is still in your ear.')}</span></li></ol>
        <a className="btn" href={nxt?.kind === 'chat' ? stopHref(meta.code, nxt) : `#/c/${meta.code}/talks`}>{T('现在聊一段', 'Have a chat now')}</a></section>
      <section className="chats"><h2>{T('影视', 'Shows and films')}</h2><ul className="shows">{c.watch.filter((x) => x.kind === 'tv').map((x) => (
        <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer"><strong lang={meta.tag} dir="auto">{x.t}</strong>{own(x)}<p>{ui === 'zh' ? x.nzh : x.nen}</p><span className="show-foot">{level(x)}<span>{x.where}{x.year ? T(`，${x.year} 年`, `, ${x.year}`) : ''}</span></span>{out}</a></li>))}</ul></section>
      <section className="chats"><h2>{T('学习资源', 'Learning sites')}</h2><ul className="talks sites">{c.watch.filter((x) => x.kind === 'site').map((x) => (
        <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer"><span><span><strong dir="auto">{x.t}</strong> {own(x)}</span><span>{ui === 'zh' ? x.nzh : x.nen}</span></span><span className="site-end">{level(x)}<span className="muted small">{x.where}</span></span>{out}</a></li>))}</ul></section>
      <p className="muted small">{T('这些网站和 Kaikou 没有关系，内容和收费以它们自己的说明为准。Netflix 等平台的片单因地区而异，YouTube 和 Netflix 在中国大陆不能直接访问。链接在 2026 年 12 月检查过。', 'These sites are not connected with Kaikou, and some charge for part of what they offer. Netflix catalogues differ by region, and YouTube and Netflix are not directly available in mainland China. Links were checked in December 2026.')}</p>
    </div>
  );
}
