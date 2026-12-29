import type { Course, Entry, Unit } from './types.ts';
import { fold, norm, tokens } from './text.ts';

export type Ex =
  | { t: 'intro'; e: Entry }
  | { t: 'choose'; mode: 'meaning' | 'target' | 'listen' | 'picture'; e: Entry; options: Entry[] }
  | { t: 'match'; pairs: Entry[] }
  | { t: 'build'; e: Entry; listen: boolean; tiles: string[] }
  | { t: 'cloze'; e: Entry; at: number; options: string[] }
  | { t: 'type'; e: Entry; listen: boolean }
  | { t: 'speak'; e: Entry };

export interface Opts { audio: boolean; speaking: boolean; rnd?: () => number }

export function shuffle<T>(xs: readonly T[], rnd: () => number = Math.random): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Two entries may not compete as answers if they share a word, a reading of the word, or a meaning. */
export const clash = (a: Entry, b: Entry) => fold(a.it.t) === fold(b.it.t) || norm(a.it.t) === norm(b.it.t) || a.zh === b.zh || a.en === b.en;

export function pickOptions(e: Entry, near: Entry[], far: Entry[], n: number, rnd: () => number, ok: (x: Entry) => boolean = () => true): Entry[] {
  const out = [e];
  for (const x of [...shuffle(near, rnd), ...shuffle(far, rnd)]) {
    if (out.length === n) break;
    if (ok(x) && !out.some((o) => clash(o, x))) out.push(x);
  }
  return shuffle(out, rnd);
}

const allWords = (c: Course) => c.units.flatMap((u) => u.words);
const allSents = (c: Course) => c.units.flatMap((u) => u.sents);
const unitOf = (c: Course, e: Entry): Unit => c.units[e.unit - 1];

export function choose(c: Course, e: Entry, mode: 'meaning' | 'target' | 'listen' | 'picture', rnd: () => number): Ex {
  const word = e.kind === 'word';
  const near = word ? unitOf(c, e).words : unitOf(c, e).sents;
  const far = word ? allWords(c) : allSents(c);
  const ok = mode === 'picture' ? (x: Entry) => !!x.e && x.e !== e.e : undefined;
  return { t: 'choose', mode, e, options: pickOptions(e, near, far, word ? 4 : 3, rnd, ok) };
}

export function build(c: Course, e: Entry, listen: boolean, rnd: () => number): Ex {
  const want = tokens(e.it);
  const have = new Set(want.map((w) => norm(w)));
  const extra: string[] = [];
  for (const w of shuffle(unitOf(c, e).sents.filter((s) => s.id !== e.id).flatMap((s) => tokens(s.it)), rnd)) {
    if (extra.length >= (want.length > 5 ? 2 : 3)) break;
    if (!have.has(norm(w))) { have.add(norm(w)); extra.push(w); }
  }
  return { t: 'build', e, listen, tiles: shuffle([...want, ...extra], rnd) };
}

export function cloze(c: Course, e: Entry, rnd: () => number): Ex | null {
  const toks = tokens(e.it);
  if (toks.length < 3) return null;
  // Hide one of the longer words: they carry the meaning.
  const ranked = toks.map((w, i) => ({ w, i })).sort((a, b) => b.w.length - a.w.length).slice(0, 2);
  const { w, i } = ranked[Math.floor(rnd() * ranked.length)];
  const used = new Set(toks.map((x) => fold(x)));
  const options = [w];
  const pool = [...shuffle(unitOf(c, e).sents, rnd), ...shuffle(allSents(c), rnd)].flatMap((s) => tokens(s.it));
  for (const near of [true, false]) for (const x of pool) {
    if (options.length >= 4) break;
    if (near && Math.abs(x.length - w.length) > 3) continue;
    if (x.length > 1 === w.length > 1 && !used.has(fold(x)) && fold(x)) { used.add(fold(x)); options.push(x); }
  }
  return options.length < 3 ? null : { t: 'cloze', e, at: i, options: shuffle(options, rnd) };
}

export function match(entries: Entry[], rnd: () => number): Ex | null {
  const pairs: Entry[] = [];
  for (const e of shuffle(entries, rnd)) if (pairs.length < 5 && !pairs.some((p) => clash(p, e))) pairs.push(e);
  return pairs.length < 3 ? null : { t: 'match', pairs };
}

/** One question suited to the entry. `level` 0 recognises, 1 recalls, 2 produces. */
export function question(c: Course, e: Entry, level: number, o: Opts): Ex {
  const rnd = o.rnd ?? Math.random;
  const coin = rnd();
  if (e.kind === 'word') {
    if (level <= 0) return e.e && coin < 0.4 ? choose(c, e, 'picture', rnd) : choose(c, e, 'meaning', rnd);
    if (level === 1) return o.audio && coin < 0.5 ? choose(c, e, 'listen', rnd) : choose(c, e, 'target', rnd);
    return { t: 'type', e, listen: o.audio && coin < 0.35 };
  }
  if (level <= 0) return choose(c, e, 'meaning', rnd);
  if (tokens(e.it).length < 3) return choose(c, e, 'target', rnd);
  if (level === 1) return (coin < 0.5 && cloze(c, e, rnd)) || build(c, e, false, rnd);
  return build(c, e, o.audio && coin < 0.5, rnd);
}

export type LessonId = string; // u3l2, j7 (jump test into unit 7)
export function lesson(c: Course, id: LessonId, o: Opts): Ex[] {
  const rnd = o.rnd ?? Math.random;
  const out: (Ex | null)[] = [];
  const jump = id.match(/^j(\d+)$/);
  if (jump) {
    const before = c.units.slice(0, +jump[1] - 1);
    const recent = before.slice(-6);
    const ws = shuffle(recent.flatMap((u) => u.words), rnd).slice(0, 7);
    const ss = shuffle(recent.flatMap((u) => u.sents), rnd).slice(0, 7);
    ws.forEach((e, i) => out.push(question(c, e, i % 2 ? 1 : 2, o)));
    ss.forEach((e, i) => out.push(question(c, e, i % 3 ? 1 : 0, o)));
    return shuffle(out.filter((x): x is Ex => !!x), rnd);
  }
  const m = id.match(/^u(\d+)l([1-4])$/)!;
  const u = c.units[+m[1] - 1]; const part = +m[2];
  if (part <= 2) {
    const ws = part === 1 ? u.words.slice(0, 5) : u.words.slice(5);
    const older = part === 2 ? u.words.slice(0, 5) : u.n > 1 ? c.units[u.n - 2].words : [];
    out.push({ t: 'intro', e: ws[0] }, { t: 'intro', e: ws[1] }, question(c, ws[0], 0, o), question(c, ws[1], 0, o));
    out.push({ t: 'intro', e: ws[2] }, question(c, ws[2], 0, o), question(c, ws[0], 1, o));
    out.push({ t: 'intro', e: ws[3] }, { t: 'intro', e: ws[4] }, question(c, ws[3], 0, o), question(c, ws[4], 0, o));
    out.push(match(ws, rnd));
    if (older.length) out.push(question(c, shuffle(older, rnd)[0], 1, o));
    if (o.speaking && o.audio) out.push({ t: 'speak', e: shuffle(ws, rnd)[0] });
    shuffle(ws, rnd).forEach((e, i) => out.push(question(c, e, i < 3 ? 1 : 2, o)));
  } else if (part === 3) {
    const ss = u.sents;
    for (let i = 0; i < 6; i += 2) {
      out.push({ t: 'intro', e: ss[i] }, question(c, ss[i], 0, o), { t: 'intro', e: ss[i + 1] }, question(c, ss[i + 1], 0, o));
      out.push(question(c, ss[i], 1, o), question(c, ss[i + 1], 2, o));
      if (o.speaking && o.audio) out.push({ t: 'speak', e: ss[i] });
    }
  } else {
    out.push(match(u.words, rnd));
    const qs = [...u.words.map((e, i) => question(c, e, i % 2 ? 2 : 1, o)), ...u.sents.map((e, i) => question(c, e, i % 2 ? 2 : 1, o))];
    out.push(...shuffle(qs, rnd));
  }
  return out.filter((x): x is Ex => !!x);
}

export const entriesOf = (x: Ex): Entry[] => (x.t === 'match' ? x.pairs : [x.e]);
