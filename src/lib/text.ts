import type { Item } from './types.ts';

const EDGE = /^[\s¿¡.,!?;:…"“”«»()。、？！，،؟؛।—–-]+|[\s.,!?;:…"“”«»()。、？！，،؟؛।—–-]+$/gu;
const PUNCT = /[¿¡.,!?;:…"“”«»()。、？！，،؟؛।—–・]/gu;
export const stripEdge = (s: string) => s.replace(EDGE, '');

/** Text as a voice or a dictionary wants it: without the teaching stress marks used for Russian. */
export const plain = (t: string, code: string) => (code === 'ru' ? t.normalize('NFD').replace(/\u0301/g, '').normalize('NFC') : t);

/** Name of the recording of a text: same words, same file, whatever the punctuation at the ends or the capitals. */
export function voiceKey(t: string, code: string): string {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(stripEdge(plain(t, code)).toLowerCase().normalize('NFC'))) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  return h.toString(36);
}

export const NOSPACE = new Set(['ja', 'zh', 'yue', 'th']);

/** Tiles for the word bank: tokens without surrounding punctuation. */
export function tokens(it: Item): string[] {
  return (it.k ?? it.t.split(/\s+/)).map(stripEdge).filter(Boolean);
}

/** Reading for each tile, when the readings line up with the tokens. */
export function tokenReadings(it: Item): string[] | null {
  const raw = it.k ?? it.t.split(/\s+/);
  const rs = it.y ?? it.r?.split(/\s+/);
  if (!rs || rs.length !== raw.length) return null;
  const out: string[] = [];
  raw.forEach((k, i) => { if (stripEdge(k)) out.push(stripEdge(rs[i])); });
  return out;
}

export function norm(s: string, code = ''): string {
  return plain(s.normalize('NFKC'), code).toLowerCase().replace(/[’‘ʼ`´]/g, "'").replace(PUNCT, ' ').replace(/\s+/g, ' ').trim();
}
const FOLD: Record<string, string> = { ß: 'ss', œ: 'oe', æ: 'ae', ø: 'o', ł: 'l', đ: 'd', ı: 'i', ɛ: 'e', ɔ: 'o', ə: 'e', ʉ: 'u', أ: 'ا', إ: 'ا', آ: 'ا', ى: 'ي', ة: 'ه' };
/** Forgiving form: no accents, no vowel marks, no spaces or apostrophes. */
export function fold(s: string, code = ''): string {
  return norm(s, code).normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652\u0591-\u05c7]/g, '').normalize('NFC')
    .replace(/[ßœæøłđıɛɔəʉأإآىة]/g, (c) => FOLD[c]).replace(/[\s'\-ʔʕʾʿ\u200c]/g, '');
}
const shortVowels = (s: string) => s.replace(/ou/g, 'o').replace(/([aeiou])\1+/g, '$1');
const toHira = (s: string) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const ARTICLES: Record<string, RegExp> = {
  fr: /^(le |la |les |l'|un |une )/, de: /^(der |die |das )/, es: /^(el |la |los |las )/, it: /^(il |lo |la |i |gli |le |l')/, pt: /^(o |a |os |as )/,
  nl: /^(de |het )/, el: /^(ο |η |το |τα |οι )/, hu: /^(az? )/, en: /^(to |the |an? )/,
};

export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

export type Verdict = 'ok' | 'accent' | 'article' | 'roman' | 'typo' | 'order' | 'wrong';
export const isRight = (v: Verdict) => v !== 'wrong' && v !== 'order';

/** Judge a typed answer. `others` are different words of the course: hitting one of them is never a mere typo. */
export function checkTyped(input: string, it: Item, code: string, others: string[] = []): Verdict {
  const a = norm(input, code); const b = norm(it.t, code);
  if (!a) return 'wrong';
  if (a === b) return 'ok';
  if (NOSPACE.has(code) && a.replace(/ /g, '') === b.replace(/ /g, '')) return 'ok';
  if (code === 'ja') {
    const kana = (it.k ?? [it.t]).map((k, i) => it.y?.[i] || k).join('');
    if (toHira(norm(kana)).replace(/ /g, '') === toHira(a).replace(/ /g, '')) return 'ok';
  }
  const fa = fold(input, code); const fb = fold(it.t, code);
  if (others.some((o) => norm(o, code) === a)) return 'wrong';
  if (fa && fa === fb) return 'accent';
  const art = ARTICLES[code];
  if (art && fold(a.replace(art, ''), code) === fold(b.replace(art, ''), code)) return 'article';
  if (it.r) {
    const digits = (s: string) => (code === 'yue' ? s.replace(/\d/g, '') : s);
    const ra = shortVowels(digits(fold(input))); const rb = shortVowels(digits(fold(it.r)));
    if (ra && ra === rb) return 'roman';
  }
  if (fb.length >= 5 && distance(fa, fb) === 1 && !others.some((o) => fold(o, code) === fa)) return 'typo';
  return 'wrong';
}

/** Judge a word-bank answer. Same tiles in another order is its own verdict, not a plain error. */
export function checkBuilt(picked: string[], it: Item, code: string): Verdict {
  const want = tokens(it);
  const j = (x: string[]) => norm(x.join(' '), code);
  if (j(picked) === j(want)) return 'ok';
  const bag = (x: string[]) => x.map((w) => norm(w, code)).sort().join(' ');
  if (picked.length === want.length && bag(picked) === bag(want)) return 'order';
  return 'wrong';
}

/** 0..1 similarity for speech recognition results. */
export function similarity(heard: string, it: Item, code: string): number {
  const a = fold(heard, code); 
  const targets = [fold(it.t, code), it.y ? fold(it.k!.map((k, i) => it.y![i] || k).join(''), code) : ''].filter(Boolean);
  return Math.max(...targets.map((b) => 1 - distance(a, b) / Math.max(a.length, b.length, 1)));
}

/** How much of a line is covered by what was said, weighted by word length. `only` limits it to some of its words. */
function cover(said: string, it: Item, code: string, only?: (w: string) => boolean): number {
  const words = norm(said, code).split(' ').map((w) => fold(w, code)); const all = fold(said, code); const reads = tokenReadings(it);
  let got = 0; let sum = 0;
  tokens(it).forEach((t, i) => {
    const w = fold(t, code); if (!w || (only && !only(w))) return;
    sum += w.length;
    const r = reads && reads[i] ? fold(reads[i], code) : '';
    const near = (x: string) => x === w || (w.length >= 5 && distance(x, w) === 1);
    if (NOSPACE.has(code) ? all.includes(w) || (r.length > 1 && all.includes(r)) : words.some(near) || (r.length > 2 && words.includes(r))) got += w.length;
  });
  return sum ? got / sum : 0;
}

/** Find which of the possible replies someone meant. Short answers count when they hold the word that sets one reply apart. */
export function matchReply(said: string, options: Item[], code: string): { at: number; exact: boolean } | null {
  if (!fold(said, code)) return null;
  const exact = options.findIndex((o) => isRight(checkTyped(said, o, code)));
  if (exact >= 0) return { at: exact, exact: true };
  const roman = (o: Item) => { if (!o.r) return 0; const a = shortVowels(fold(said)); const b = shortVowels(fold(o.r)); return 1 - distance(a, b) / Math.max(a.length, b.length, 1); };
  const best = (xs: number[], least: number, gap: number) => { const s = xs.map((x, i) => [x, i]).sort((a, b) => b[0] - a[0]); return s[0][0] >= least && s[0][0] - (s[1]?.[0] ?? 0) >= gap ? s[0][1] : -1; };
  const whole = best(options.map((o) => Math.max(similarity(said, o, code), roman(o), cover(said, o, code))), 0.62, 0.05);
  if (whole >= 0) return { at: whole, exact: false };
  const sets = options.map((o) => new Set(tokens(o).map((t) => fold(t, code))));
  const apart = best(options.map((o, i) => cover(said, o, code, (w) => !sets.some((s, k) => k !== i && s.has(w)))), 0.4, 0.2);
  return apart >= 0 ? { at: apart, exact: false } : null;
}
