import { useRef, useState } from 'react';
import { langs, nameOf } from '../lib/course.ts';
import { badges, dayKey, fresh, longest, restore, shift, streak, type State } from '../lib/progress.ts';
import { T, get, set } from '../lib/store.ts';
import { hasRecordings } from '../lib/speech.ts';
import { Bullet, Dialog, lineStyle } from '../components/ui.tsx';

export function Me() {
  const s = get(); const ui = s.ui; const today = new Date();
  const total = Object.values(s.days).reduce((n, d) => n + d.xp, 0); const cards = Object.values(s.courses).reduce((n, c) => n + Object.keys(c.cards).length, 0);
  const start = shift(today, -(25 * 7 + ((today.getDay() + 6) % 7)));
  const cells = Array.from({ length: 26 * 7 }, (_, i) => { const d = shift(start, i); return { d, k: dayKey(d), xp: d > today ? -1 : s.days[dayKey(d)]?.xp ?? 0 }; });
  const lvl = (x: number) => (x < 0 ? 'x' : x === 0 ? 0 : x < s.goal / 2 ? 1 : x < s.goal ? 2 : 3);
  const studied = cells.filter((x) => x.xp > 0).length;
  const mine = Object.entries(s.courses).filter(([, c]) => c.last).sort((a, b) => b[1].last - a[1].last);
  return (
    <div className="me"><header className="pagehead"><h1>{T('我的学习', 'My learning')}</h1></header>
      <dl className="figures"><div><dt>{T('连续天数', 'Current streak')}</dt><dd>{streak(s.days)}</dd></div><div><dt>{T('最长连续', 'Longest streak')}</dt><dd>{longest(s.days)}</dd></div><div><dt>{T('学过的词句', 'Items learned')}</dt><dd>{cards}</dd></div><div><dt>{T('总经验值', 'Total XP')}</dt><dd>{total}</dd></div></dl>
      <section><h2>{T('过去半年', 'The last six months')}</h2><div className="heat" role="img" aria-label={T(`过去 26 周里有 ${studied} 天学习`, `Studied on ${studied} days in the last 26 weeks`)}>{cells.map((x) => <i key={x.k} className={`h${lvl(x.xp)}`} title={x.xp >= 0 ? `${x.k}  ${x.xp} XP` : undefined} />)}</div></section>
      {mine.length > 0 && <section><h2>{T('语言', 'Languages')}</h2><ul className="mylangs">{mine.map(([code, c]) => { const l = langs.find((x) => x.code === code); if (!l) return null; const p = Object.keys(c.done).filter((k) => /l4$/.test(k)).length; return <li key={code} style={lineStyle(l)}><a href={`#/c/${code}`}><Bullet l={l} size={34} /><span>{nameOf(l, ui)}</span><span className="bar"><i style={{ width: `${(p / l.stats.units) * 100}%` }} /></span><span className="muted">{p} / {l.stats.units}</span></a></li>; })}</ul></section>}
      <section><h2>{T('成就', 'Badges')}</h2><ul className="badges">{badges.map((b) => <li key={b.id} className={s.badges[b.id] ? 'got' : ''}><span className="emoji" aria-hidden="true">{b.icon}</span><span><strong>{b[ui]}</strong><span className="muted">{ui === 'zh' ? b.dzh : b.den}</span></span>{!s.badges[b.id] && <span className="sr">{T('未获得', 'Not earned yet')}</span>}</li>)}</ul></section>
      <Settings s={s} />
    </div>
  );
}

function Settings({ s }: { s: State }) {
  const file = useRef<HTMLInputElement>(null); const [msg, setMsg] = useState(''); const [wipe, setWipe] = useState(false); const [incoming, setIncoming] = useState<State | null>(null);
  const toggle = (k: 'reading' | 'sfx' | 'listening' | 'speaking', label: string, note: string) => <label className="setting"><span><strong>{label}</strong><span className="muted">{note}</span></span><input type="checkbox" role="switch" checked={s[k]} onChange={(e) => set({ [k]: e.target.checked })} /></label>;
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(get())], { type: 'application/json' })); a.download = `kaikou-${dayKey()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); setMsg(T('备份文件已下载。', 'Backup downloaded.')); };
  const pick = async (f?: File) => { if (!f) return; let r: State | null = null; try { r = restore(JSON.parse(await f.text())); } catch { /* not JSON */ } if (r) setIncoming(r); else setMsg(T('这不是 Kaikou 的备份文件，进度没有改动。', 'That is not a Kaikou backup. Nothing was changed.')); if (file.current) file.current.value = ''; };
  const count = (x: State) => Object.values(x.courses).reduce((n, c) => n + Object.keys(c.cards).length, 0);
  return (
    <section className="settings" id="settings"><h2>{T('设置', 'Settings')}</h2>
      <label className="setting"><span><strong>{T('每日目标', 'Daily goal')}</strong><span className="muted">{T('一课大约 10 到 15 XP', 'A lesson is worth about 10 to 15 XP')}</span></span><select value={s.goal} onChange={(e) => set({ goal: +e.target.value })}>{[15, 30, 50, 80].map((g) => <option key={g} value={g}>{g} XP</option>)}</select></label>
      <label className="setting"><span><strong>{T('朗读速度', 'Speaking speed')}</strong><span className="muted">{s.rate.toFixed(1)}×</span></span><input type="range" min="0.5" max="1.2" step="0.1" value={s.rate} onChange={(e) => set({ rate: +e.target.value })} /></label>
      <label className="setting"><span><strong>{T('外观', 'Appearance')}</strong></span><select value={s.theme} onChange={(e) => set({ theme: e.target.value as State['theme'] })}><option value="auto">{T('跟随系统', 'Match the system')}</option><option value="light">{T('浅色', 'Light')}</option><option value="dark">{T('深色', 'Dark')}</option></select></label>
      {toggle('reading', T('显示注音', 'Show readings'), T('拼音、假名、罗马字等', 'Pinyin, furigana, romanisation'))}
      {toggle('listening', T('听力题', 'Listening questions'), T('不方便出声时可以关掉', 'Turn off when you cannot play sound'))}
      {toggle('speaking', T('跟读题', 'Speaking prompts'), T('听一遍再大声读', 'Listen, then say it out loud'))}
      {toggle('sfx', T('提示音', 'Sound effects'), T('答对、答错和完成时', 'On right, wrong and finished'))}
      <div className="setting"><span><strong>{T('备份进度', 'Back up progress')}</strong><span className="muted">{T('进度只存在这个浏览器里。换设备或清理浏览器前先下载备份。', 'Progress lives only in this browser. Download a backup before switching devices or clearing it.')}</span></span><span className="row"><button className="btn plain" onClick={save}>{T('下载备份', 'Download backup')}</button><button className="btn plain" onClick={() => file.current?.click()}>{T('导入备份', 'Import backup')}</button><input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => pick(e.target.files?.[0])} /></span></div>
      <div className="setting"><span><strong>{T('清除全部进度', 'Erase all progress')}</strong><span className="muted">{T('无法恢复', 'This cannot be undone')}</span></span><button className="btn danger" onClick={() => setWipe(true)}>{T('清除', 'Erase')}</button></div>
      <p role="status" className="muted">{msg}</p>
      {wipe && <Dialog title={T('清除全部进度？', 'Erase all progress?')} onClose={() => setWipe(false)}><p>{T('所有语言的课程进度、复习记录和成就都会删除，无法恢复。', 'Lessons, reviews and badges in every language will be deleted for good.')}</p><div className="row"><button className="btn danger" onClick={() => { set((x) => ({ ...fresh(x.ui), theme: x.theme })); setWipe(false); setMsg(T('进度已清除。', 'Progress erased.')); }}>{T('清除', 'Erase')}</button><button className="btn plain" autoFocus onClick={() => setWipe(false)}>{T('保留', 'Keep it')}</button></div></Dialog>}
      {incoming && <Dialog title={T('用备份替换当前进度？', 'Replace your progress with the backup?')} onClose={() => setIncoming(null)}><p>{T(`备份里有 ${count(incoming)} 个学过的词句，当前有 ${count(s)} 个。导入后当前进度会被替换。`, `The backup holds ${count(incoming)} learned items; you have ${count(s)} now. Importing replaces what is here.`)}</p><div className="row"><button className="btn" onClick={() => { set(() => incoming); setIncoming(null); setMsg(T('备份已导入。', 'Backup imported.')); }}>{T('替换', 'Replace')}</button><button className="btn plain" onClick={() => setIncoming(null)}>{T('取消', 'Cancel')}</button></div></Dialog>}
    </section>
  );
}

export function About() {
  const full = langs.filter((l) => l.full).length; const recorded = langs.filter((l) => hasRecordings(l.code)).length;
  return (
    <div className="about"><header className="pagehead"><h1>{T('关于 Kaikou', 'About Kaikou')}</h1></header>
      {get().ui === 'zh' ? <>
        <p>Kaikou 是一个免费的语言学习网站，目前有 {langs.length} 门语言，其中 {full} 门是 24 个单元的完整课程，其余是 5 个单元的入门课程。没有账号，没有广告。</p>
        <h2>怎么学</h2><p>靠聊天学。每一站从一段对话开始，也用对话收尾，中间的 10 个生词、6 个句子和语法都是为了让你下一次聊得更顺。剧情对话有几条走向，你说什么，故事就往哪里走。同一段可以做三遍：跟着说，自己拼，脱稿说。对话是事先写好的分支，不是和 AI 实时聊天。</p><p>说过、学过的词句进入复习计划，用 FSRS 间隔重复算法安排，在你快要忘记的时候回来。</p>
        <h2>内容的可靠程度</h2><p>课程内容由 AI 编写，经过程序校验（条目对应、文字种类、注音对齐、重音标注），但没有经过母语者审校。常用语言的把握较大，使用人数较少的语言更可能有不自然的说法。用于考试或正式场合前，请再核对一次。注音中，中文、粤语、日语、韩语、俄语、乌克兰语和希腊语由规则或词典自动生成，个别连读和变调可能与实际读音不同。</p>
        <h2>发音</h2><p>{recorded} 门语言的朗读是预先录好的，声音由 AI 语音模型 VoxCPM2 生成，不是真人录音，并用语音识别抽查过。其余 {langs.length - recorded} 门语言，以及少数没有录音的句子，使用你设备自带的语音，不同设备听起来不一样，有的设备可能没有。</p>
        <h2>字体</h2><p>界面使用 Google Sans Flex、SN Pro、昭源环方、寒蝉半圆体、M PLUS Rounded、Zen Maru Gothic 和 NanumSquare Round，都以 SIL 开源字体许可发布。</p>
        <h2>你的数据</h2><p>学习进度只存在你的浏览器里，不会上传。换设备时，在“我的学习”里下载备份再导入。只有在你点“用麦克风检查”时才会使用麦克风，识别由浏览器完成。</p>
      </> : <>
        <p>Kaikou ("open your mouth and speak" in Chinese) is a free language site with {langs.length} languages: {full} full courses of 24 units and starter courses of 5 units for the rest. No account, no ads.</p>
        <h2>How it works</h2><p>By talking. Every station opens and closes with a conversation, and its 10 words, 6 sentences and grammar are there to make the next one easier. Stories branch: what you say decides what happens. Do each one three ways: follow along, build it, then speak freely. The conversations are written in advance; this is not a live chat with an AI.</p><p>Everything you say or learn joins a review plan scheduled with the FSRS spaced repetition algorithm, returning just before you would forget it.</p>
        <h2>How far to trust the content</h2><p>The courses were written by AI and checked by program for alignment, script, readings and stress marks. They have not been reviewed by native speakers. Expect more slips in less widely used languages, and double-check before an exam or anything formal. Readings for Chinese, Cantonese, Japanese, Korean, Russian, Ukrainian and Greek are generated by rules or dictionaries and may miss some sound changes.</p>
        <h2>Voices</h2><p>{recorded} languages have recordings made in advance with VoxCPM2, an AI speech model. They are not human speakers; they were checked by speech recognition. The other {langs.length - recorded} languages, and a few lines without a recording, use the voices on your device, so they differ from one device to the next and may be missing on some.</p>
        <h2>Fonts</h2><p>The interface is set in Google Sans Flex, SN Pro, Chiron GoRound, ChillRound, M PLUS Rounded, Zen Maru Gothic and NanumSquare Round, all under the SIL Open Font License.</p>
        <h2>Your data</h2><p>Progress stays in your browser and is never uploaded. To move to another device, download a backup under My learning and import it there. The microphone is only used when you press "Check with the microphone"; your browser does the recognition.</p>
      </>}
    </div>
  );
}
