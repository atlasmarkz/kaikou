import type { Chat, ChatNode, Course, Entry, Item, LangInfo, Note, SoundGroup, Ui, Watch } from './types.ts';
import langsJson from '../generated/languages.json';
import curriculumJson from '../generated/curriculum.json';
import scenesJson from '../generated/scenes.json';

export const langs = langsJson as LangInfo[];
export const lang = (code: string) => langs.find((l) => l.code === code);
interface Cur { units: { zh: string; en: string; icon: string; words: { zh: string; en: string; e?: string }[]; sents: { zh: string; en: string }[] }[]; talks: { after: number; zh: string; en: string; dzh: string; den: string; icon: string; lines: { who: string; zh: string; en: string }[] }[] }
export const curriculum = curriculumJson as Cur;
interface Scenes {
  lines: Record<string, { zh: string; en: string }>; quick: { q: string; a: string[] }[][];
  scenes: { id: string; unit: number; zh: string; en: string; dzh: string; den: string; icon: string; wzh: string; wen: string; nodes: Record<string, { say: string; replies: { id: string; to: string }[]; end?: { zh: string; en: string } }> }[];
}
const scenes = scenesJson as unknown as Scenes;
interface Raw { extra: Record<string, Item & { zh?: string; en?: string }>; units: { w: Item[]; s: Item[] }[]; talks: Item[][]; sounds: SoundGroup[]; grammar: Note[]; watch: Watch[] }

const short = (s: string) => s.replace(/\s*[（(].*[)）]/, '');
export const nameOf = (l: { zh: string; en: string }, ui: Ui, brief = false) => (brief ? short(l[ui]) : l[ui]);

export function assemble(meta: LangInfo, raw: Raw): Course {
  const fill = (s: string, ui: Ui) => s.replaceAll('{L}', short(meta[ui]));
  const byId = new Map<string, Entry>();
  const add = (e: Entry) => { byId.set(e.id, e); return e; };
  const units = raw.units.map((u, i) => {
    const c = curriculum.units[i]; const n = i + 1;
    return {
      n, zh: c.zh, en: c.en, icon: c.icon,
      words: u.w.map((it, k) => add({ id: `u${n}w${k}`, kind: 'word', it, unit: n, ...c.words[k] })),
      sents: u.s.map((it, k) => add({ id: `u${n}s${k}`, kind: 'sent', it, unit: n, zh: fill(c.sents[k].zh, 'zh'), en: fill(c.sents[k].en, 'en') })),
    };
  });
  const talks = raw.talks.map((lines, i) => {
    const c = curriculum.talks[i]; const n = i + 1;
    return { n, after: c.after, zh: c.zh, en: c.en, dzh: c.dzh, den: c.den, icon: c.icon,
      lines: lines.map((it, k) => add({ id: `d${n}l${k}`, kind: 'line', it, unit: c.after, who: c.lines[k].who, zh: fill(c.lines[k].zh, 'zh'), en: fill(c.lines[k].en, 'en') })) };
  });
  for (const [id, x] of Object.entries(raw.extra)) {
    const g = scenes.lines[id]; const { zh, en, ...it } = x;
    const unit = id[0] === 's' ? scenes.scenes.find((s) => s.id === id.split('n')[0])!.unit : id[0] === 'q' ? scenes.quick.findIndex((q) => q.some((t) => t.q === id)) + 1 : 1;
    add({ id, kind: 'line', it, unit, zh: fill(zh ?? g.zh, 'zh'), en: fill(en ?? g.en, 'en') });
  }
  return { meta, units, talks, chats: chatsOf(units.length, byId), sounds: raw.sounds, grammar: [...raw.grammar].sort((a, b) => a.u - b.u), watch: raw.watch, byId };
}

function chatsOf(units: number, byId: Map<string, Entry>): Chat[] {
  const at = (id: string) => byId.get(id)!;
  const quick = scenes.quick.slice(0, units).map((turns, i): Chat => {
    const c = curriculum.units[i]; const nodes: Record<string, ChatNode> = {};
    turns.forEach((t, k) => { const to = k + 1 < turns.length ? `n${k + 1}` : 'bye'; nodes[k ? `n${k}` : 'start'] = { say: at(t.q), replies: t.a.map((a) => ({ e: at(a), to })) }; });
    nodes.bye = { replies: [], end: { zh: `“${c.zh}”这个话题，你已经聊过一轮了。`, en: `You have talked your way through "${c.en}".` } };
    return { id: `q${i + 1}`, story: false, unit: i + 1, zh: c.zh, en: c.en, dzh: 'Anna 想和你聊几句。', den: 'Anna would like a word with you.', icon: c.icon, wzh: 'Anna', wen: 'Anna', nodes, ends: ['bye'] };
  });
  const stories = scenes.scenes.filter((s) => s.unit <= units).map((s): Chat => {
    const nodes = Object.fromEntries(Object.entries(s.nodes).map(([k, n]) => [k, { say: at(n.say), replies: n.replies.map((r) => ({ e: at(r.id), to: r.to })), end: n.end }]));
    return { id: s.id, story: true, unit: s.unit, zh: s.zh, en: s.en, dzh: s.dzh, den: s.den, icon: s.icon, wzh: s.wzh, wen: s.wen, nodes, ends: Object.keys(nodes).filter((k) => nodes[k].end) };
  });
  return [...stories, ...quick];
}

/** Meanings follow the interface, unless that is the language being learned. */
export const glossUi = (code: string, ui: Ui): Ui => (code === 'en' ? 'zh' : code === 'zh' ? 'en' : ui);
export const gloss = (e: { zh?: string; en?: string }, code: string, ui: Ui) => e[glossUi(code, ui)] ?? '';

const files = import.meta.glob('../generated/lang/*.json', { import: 'default' }) as Record<string, () => Promise<Raw>>;
const cache = new Map<string, Promise<Course>>();
export function loadCourse(code: string): Promise<Course> {
  const meta = lang(code); const file = files[`../generated/lang/${code}.json`];
  if (!meta || !file) return Promise.reject(new Error('unknown language'));
  if (!cache.has(code)) cache.set(code, file().then((raw) => assemble(meta, raw)).catch((e) => { cache.delete(code); throw e; }));
  return cache.get(code)!;
}

export interface Stop { id: string; unit: number; kind: 'chat' | 'words' | 'sents' | 'check' | 'talk'; zh: string; en: string }
/** Every station opens with a conversation and comes back to one before the checkpoint. */
export function stops(c: Course, n: number): Stop[] {
  const story = c.chats.filter((x) => x.story && x.unit === n);
  return [
    { id: `q${n}`, unit: n, kind: 'chat', zh: '开场：和 Anna 聊几句', en: 'Opening: a short chat with Anna' },
    { id: `u${n}l1`, unit: n, kind: 'words', zh: '生词（一）', en: 'Words, part 1' },
    { id: `u${n}l2`, unit: n, kind: 'words', zh: '生词（二）', en: 'Words, part 2' },
    { id: `u${n}l3`, unit: n, kind: 'sents', zh: '句子', en: 'Sentences' },
    ...c.talks.filter((d) => d.after === n).map((d): Stop => ({ id: `d${d.n}`, unit: n, kind: 'talk', zh: `听一段：${d.zh}`, en: `Listen in: ${d.en}` })),
    ...story.map((x): Stop => ({ id: x.id, unit: n, kind: 'chat', zh: `剧情：${x.zh}`, en: `Story: ${x.en}` })),
    ...(story.length ? [] : [{ id: `r${n}`, unit: n, kind: 'chat', zh: '再聊一次：自己组句', en: 'Chat again: in your own words' } as Stop]),
    { id: `u${n}l4`, unit: n, kind: 'check', zh: '出站小测', en: 'Checkpoint' },
  ];
}
export const stopHref = (code: string, s: Stop) => `#/c/${code}/${s.kind === 'chat' ? `chat/${s.id}` : s.kind === 'talk' ? `talk/${s.id.slice(1)}` : `lesson/${s.id}`}`;
export function nextStop(c: Course, st: { open: number; done: Record<string, unknown> }): Stop | null {
  // the earliest unfinished stop of the furthest open unit, else anything unfinished before it
  const order = [Math.min(st.open, c.units.length), ...c.units.map((u) => u.n).filter((n) => n < st.open)];
  for (const n of order) { const s = stops(c, n).find((x) => !st.done[x.id]); if (s) return s; }
  return null;
}
