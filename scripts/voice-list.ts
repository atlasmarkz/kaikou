// Everything the site says out loud, once per text and language: { code, key, text, voice, ids }
// Voices: f and g are women, m is the learner, n is the waiter in "The wrong dish".
import { readFileSync } from 'node:fs';
import { languages } from '../content/languages.ts';
import { voiceKey } from '../src/lib/text.ts';
import type { Item } from '../src/lib/types.ts';

const gen = new URL('../src/generated/', import.meta.url).pathname;
const read = (f: string) => JSON.parse(readFileSync(gen + f, 'utf8'));
const S = read('scenes.json'); const cur = read('curriculum.json');
const role: Record<string, string> = {}; const give = (id: string, v: string) => { role[id] ??= v; };
for (const s of S.scenes) for (const n of Object.values(s.nodes) as { say: string; replies: { id: string }[] }[]) { give(n.say, s.voice === 'm' ? 'n' : s.voice); }
for (const s of S.scenes) for (const n of Object.values(s.nodes) as { replies: { id: string }[] }[]) n.replies.forEach((r) => give(r.id, 'm'));
for (const u of S.quick) for (const x of u) { give(x.q, 'f'); x.a.forEach((a: string) => give(a, 'm')); }
const talkVoice = ['fm', 'fm', 'mg', 'fm', 'gm', 'fm', 'gm', 'fm'];
cur.talks.forEach((d: { lines: { who: string }[] }, i: number) => d.lines.forEach((l, k) => { role[`d${i + 1}l${k}`] = talkVoice[i][l.who === 'A' ? 0 : 1]; }));
Object.assign(role, { u1s3: 'f', h1: 'f', h2: 'm', h3: 'm', h4: 'f' });

export interface Say { code: string; key: string; text: string; voice: string; ids: string[]; it: Item }
export function voiceList(code: string): Say[] {
  const L = read(`lang/${code}.json`); const out = new Map<string, Say>();
  const add = (id: string, it: Item, v?: string) => {
    const key = voiceKey(it.t, code); const had = out.get(key);
    if (had) { if (voiceKey(had.text, code) !== key || had.text.toLowerCase() !== it.t.toLowerCase()) { /* same sound, other punctuation */ } had.ids.push(id); return; }
    out.set(key, { code, key, text: it.t, voice: v ?? role[id] ?? 'm', ids: [id], it });
  };
  // conversation lines first: their speaker decides
  L.talks.forEach((d: Item[], i: number) => d.forEach((it, k) => add(`d${i + 1}l${k}`, it)));
  for (const [id, it] of Object.entries(L.extra) as [string, Item][]) add(id, it);
  L.units.forEach((u: { w: Item[]; s: Item[] }, i: number) => { u.s.forEach((it, k) => add(`u${i + 1}s${k}`, it)); u.w.forEach((it, k) => add(`u${i + 1}w${k}`, it, 'f')); });
  L.grammar.forEach((g: { ex: Item[] }, i: number) => g.ex.forEach((it, k) => add(`g${i}e${k}`, it, 'f')));
  L.sounds.forEach((g: { items: { g: string; ex?: string }[] }, i: number) => g.items.forEach((x, k) => { if (x.ex) add(`o${i}i${k}`, { t: x.ex }, 'f'); }));
  return [...out.values()];
}
if (process.argv[1]?.endsWith('voice-list.ts')) {
  const all = languages.flatMap((l) => voiceList(l.code));
  if (process.argv[2] === '--json') console.log(JSON.stringify(all.map(({ it, ...x }) => ({ ...x, ...(it.k ? { k: it.k } : {}) }))));
  else { const n: Record<string, number> = {}; all.forEach((x) => { n[x.code] = (n[x.code] ?? 0) + 1; }); console.log(n, all.length); }
}
