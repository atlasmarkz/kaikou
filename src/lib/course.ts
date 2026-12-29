import type { Course, Entry, Item, LangInfo, Note, SoundGroup, Ui } from './types.ts';
import langsJson from '../generated/languages.json';
import curriculumJson from '../generated/curriculum.json';

export const langs = langsJson as LangInfo[];
export const lang = (code: string) => langs.find((l) => l.code === code);
interface Cur { units: { zh: string; en: string; icon: string; words: { zh: string; en: string; e?: string }[]; sents: { zh: string; en: string }[] }[]; talks: { after: number; zh: string; en: string; dzh: string; den: string; icon: string; lines: { who: string; zh: string; en: string }[] }[] }
export const curriculum = curriculumJson as Cur;
interface Raw { units: { w: Item[]; s: Item[] }[]; talks: Item[][]; sounds: SoundGroup[]; grammar: Note[] }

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
  return { meta, units, talks, sounds: raw.sounds, grammar: [...raw.grammar].sort((a, b) => a.u - b.u), byId };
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

export interface Stop { id: string; unit: number; kind: 'words' | 'sents' | 'check' | 'talk'; zh: string; en: string }
export function stops(c: Course, n: number): Stop[] {
  const out: Stop[] = [
    { id: `u${n}l1`, unit: n, kind: 'words', zh: '生词（一）', en: 'Words, part 1' },
    { id: `u${n}l2`, unit: n, kind: 'words', zh: '生词（二）', en: 'Words, part 2' },
    { id: `u${n}l3`, unit: n, kind: 'sents', zh: '句子', en: 'Sentences' },
  ];
  c.talks.filter((d) => d.after === n).forEach((d) => out.push({ id: `d${d.n}`, unit: n, kind: 'talk', zh: `对话：${d.zh}`, en: `Dialogue: ${d.en}` }));
  out.push({ id: `u${n}l4`, unit: n, kind: 'check', zh: '出站小测', en: 'Checkpoint' });
  return out;
}
export function nextStop(c: Course, st: { open: number; done: Record<string, unknown> }): Stop | null {
  // the earliest unfinished stop of the furthest open unit, else anything unfinished before it
  const order = [Math.min(st.open, c.units.length), ...c.units.map((u) => u.n).filter((n) => n < st.open)];
  for (const n of order) { const s = stops(c, n).find((x) => !st.done[x.id]); if (s) return s; }
  return null;
}
