import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { assemble, langs, nextStop, stops } from '../src/lib/course.ts';
import { checkBuilt, checkTyped, fold, matchReply, norm, tokens } from '../src/lib/text.ts';
import { clash, entriesOf, lesson, type Ex } from '../src/lib/exercises.ts';
import { dayKey, fresh, freshCourse, longest, restore, shift, streak } from '../src/lib/progress.ts';
import { isDue, review } from '../src/lib/srs.ts';
import { hueOf } from '../src/lib/theme.ts';
import { jaTokenRomaji, koRoman, ruRoman } from '../scripts/romanize.ts';

const course = (code: string) => assemble(langs.find((l) => l.code === code)!, JSON.parse(readFileSync(`src/generated/lang/${code}.json`, 'utf8')));
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

describe('every lesson in every language', () => {
  for (const l of langs) it(l.code, () => {
    const c = course(l.code);
    for (const u of c.units) for (let part = 1; part <= 4; part++) for (const audio of [true, false]) {
      const xs = lesson(c, `u${u.n}l${part}`, { audio, speaking: true, rnd: seeded(u.n * 10 + part) });
      expect(xs.length).toBeGreaterThan(9);
      for (const x of xs) check(x, l.code, audio);
    }
    if (c.units.length > 1) expect(lesson(c, 'j3', { audio: true, speaking: true, rnd: seeded(5) }).length).toBe(14);
  });
});

function check(x: Ex, code: string, audio: boolean) {
  const where = `${code} ${entriesOf(x)[0].id} ${x.t}`;
  if (!audio) expect(x.t === 'speak' || ('listen' in x && x.listen) || (x.t === 'choose' && x.mode === 'listen'), where).toBe(false);
  if (x.t === 'choose') {
    expect(x.options.length, where).toBe(x.e.kind === 'word' ? 4 : 3);
    expect(x.options.filter((o) => o.id === x.e.id).length, where).toBe(1);
    x.options.forEach((a, i) => x.options.slice(i + 1).forEach((b) => expect(clash(a, b), `${where}: ${a.it.t} / ${b.it.t}`).toBe(false)));
  }
  if (x.t === 'match') x.pairs.forEach((a, i) => x.pairs.slice(i + 1).forEach((b) => expect(clash(a, b), where).toBe(false)));
  if (x.t === 'build') {
    expect(checkBuilt(tokens(x.e.it), x.e.it, code), where).toBe('ok');
    for (const w of tokens(x.e.it)) expect(x.tiles, where).toContain(w);
  }
  if (x.t === 'cloze') {
    expect(x.options.filter((o) => o === tokens(x.e.it)[x.at]).length, where).toBe(1);
    expect(new Set(x.options.map((o) => fold(o))).size, where).toBe(x.options.length);
  }
  if (x.t === 'type') expect(checkTyped(x.e.it.t, x.e.it, code), where).toBe('ok');
}

describe('answers', () => {
  it('never offers two words that look the same (Turkish he and she)', () => {
    const c = course('tr'); const [he, she] = [c.units[1].words[2], c.units[1].words[3]];
    expect(norm(he.it.t)).toBe(norm(she.it.t));
    for (let s = 1; s < 200; s++) for (const x of lesson(c, 'u2l1', { audio: true, speaking: false, rnd: seeded(s) }))
      if (x.t === 'choose') expect(x.options.filter((o) => o.id === he.id || o.id === she.id).length).toBeLessThan(2);
  });
  it('treats the same tiles in another order as an order issue', () => {
    const it = { t: 'Morgen fahre ich nach Hause.' };
    expect(checkBuilt(['Ich', 'fahre', 'morgen', 'nach', 'Hause'].map((w) => w.toLowerCase()), it, 'de')).toBe('order');
    expect(checkBuilt(['Morgen', 'fahre', 'nach', 'Hause'], it, 'de')).toBe('wrong');
  });
  it('accepts missing accents, articles, readings and one slip', () => {
    expect(checkTyped('l’étudiant', { t: "l'étudiant" }, 'fr')).toBe('ok');
    expect(checkTyped('etudiant', { t: "l'étudiant" }, 'fr')).toBe('article');
    expect(checkTyped('l etudiant', { t: "l'étudiant" }, 'fr')).toBe('accent');
    expect(checkTyped('ohayogozaimasu', { t: 'おはようございます', r: 'ohayougozaimasu', k: ['おはようございます'], y: [''] }, 'ja')).toBe('roman');
    expect(checkTyped('koohii', { t: 'コーヒー', r: 'kōhī', k: ['コーヒー'], y: [''] }, 'ja')).toBe('roman');
    expect(checkTyped('みず', { t: '水', r: 'mizu', k: ['水'], y: ['みず'] }, 'ja')).toBe('ok');
    expect(checkTyped('привет', { t: 'приве́т', r: 'privét' }, 'ru')).toBe('ok');
    expect(checkTyped('bahnhoff', { t: 'der Bahnhof' }, 'de')).toBe('wrong');
    expect(checkTyped('der Bahnhoff', { t: 'der Bahnhof' }, 'de')).toBe('typo');
    expect(checkTyped('   ', { t: 'ja' }, 'de')).toBe('wrong');
  });
  it('does not call another word of the course a typo', () => {
    expect(checkTyped('la cama', { t: 'la casa' }, 'es', ['la cama'])).toBe('wrong');
  });
});

describe('course order', () => {
  it('puts dialogues before the checkpoint and finds the next stop', () => {
    const c = course('fr');
    expect(stops(c, 2).map((s) => s.id)).toEqual(['q2', 'u2l1', 'u2l2', 'u2l3', 'd1', 's1', 'u2l4']);
    expect(nextStop(c, freshCourse())!.id).toBe('q1');
    expect(nextStop(c, { open: 5, done: {} })!.id).toBe('q5');
  });
  it('every station opens and closes with a conversation', () => {
    for (const l of langs) { const c = course(l.code); for (const u of c.units) { const s = stops(c, u.n); expect(s[0].kind).toBe('chat'); expect(s.at(-1)!.kind).toBe('check'); expect(s.at(-2)!.kind).toBe('chat'); } }
  });
  it('fills in the language name', () => { expect(course('pt').byId.get('u2s4')!.zh).toBe('我会说一点葡萄牙语。'); });
});

describe('conversations', () => {
  for (const l of langs) it(`${l.code}: every path ends, every reply can be recognised`, () => {
    const c = course(l.code); expect(c.chats.filter((x) => x.story).length).toBe(l.full ? 10 : 3);
    for (const chat of c.chats) {
      const names = Object.keys(chat.nodes); const back: Record<string, string[]> = {};
      for (const [id, n] of Object.entries(chat.nodes)) {
        if (n.end) { expect(n.replies.length).toBe(0); continue; }
        expect(n.say, `${chat.id} ${id}`).toBeTruthy(); expect(n.replies.length, `${chat.id} ${id}`).toBeGreaterThan(0);
        const items = n.replies.map((r) => r.e.it);
        n.replies.forEach((r, i) => { expect(names, `${chat.id} ${id}`).toContain(r.to); (back[r.to] ??= []).push(id); expect(matchReply(r.e.it.t, items, l.code), `${l.code} ${r.e.id}`).toEqual({ at: i, exact: true }); });
      }
      // going round again is fine (try another size), getting stuck or never being reached is not
      const reach = (from: string[], next: (id: string) => string[]) => { const s = new Set(from); for (const id of s) next(id).forEach((x) => s.add(x)); return [...s].sort(); };
      expect(reach(['start'], (id) => chat.nodes[id].replies.map((r) => r.to)), chat.id).toEqual([...names].sort());
      expect(reach(chat.ends, (id) => back[id] ?? []), chat.id).toEqual([...names].sort());
      if (chat.story) expect(chat.ends.length, chat.id).toBeGreaterThan(1);
    }
  });
});

describe('resources', () => {
  it('every language has shows and sites, with no address twice', () => {
    for (const l of langs) { const w = course(l.code).watch; expect(w.filter((x) => x.kind === 'site').length, l.code).toBeGreaterThan(1); expect(new Set(w.map((x) => x.url)).size, l.code).toBe(w.length); expect(l.show.t, l.code).toBeTruthy(); }
  });
});

describe('recordings', () => {
  const missing = JSON.parse(readFileSync('src/generated/audio.json', 'utf8')) as Record<string, string[]>;
  it('a language with recordings has nearly all of them', () => {
    for (const [code, m] of Object.entries(missing)) { const n = readdirSync(`public/audio/${code}`).filter((f) => f.endsWith('.mp3')).length; expect(m.length / (n + m.length), code).toBeLessThan(0.03); }
  });
});

describe('fonts', () => {
  it('cover every Chinese character on the site', () => {
    const css = readFileSync('src/styles/fonts.css', 'utf8'); const has = new Set<number>();
    for (const f of css.matchAll(/url\([^)]*\/(zh-400|ja-500)\.woff2\).*?unicode-range: ([^;]+);/g)) for (const r of f[2].split(',')) { const [a, b] = r.replace('U+', '').split('-').map((x) => parseInt(x, 16)); for (let i = a; i <= (b ?? a); i++) has.add(i); }
    const files = [...readdirSync('src', { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/${f}`), ...readdirSync('content', { recursive: true }).map(String).filter((f) => /\.(txt|ts)$/.test(f)).map((f) => `content/${f}`)].filter((f) => existsSync(f));
    const lost = new Set(files.flatMap((f) => [...readFileSync(f, 'utf8')]).filter((ch) => /[\u3400-\u9fff]/.test(ch) && !has.has(ch.codePointAt(0)!)));
    expect([...lost].join('')).toBe('');
  });
});

describe('progress', () => {
  const now = new Date(2026, 2, 1, 0, 30); // just after local midnight, month boundary
  const days = (...ago: number[]) => Object.fromEntries(ago.map((n) => [dayKey(shift(now, -n)), { xp: 10, lessons: 1, reviews: 0 }]));
  it('keeps the streak until today is over', () => {
    expect(streak(days(1, 2, 3), now)).toBe(3);
    expect(streak(days(0, 1, 2), now)).toBe(3);
    expect(streak(days(2, 3), now)).toBe(0);
    expect(longest(days(0, 1, 5, 6, 7))).toBe(3);
  });
  it('refuses foreign files and cleans damaged ones', () => {
    for (const bad of [null, 3, 'x', [], {}, { v: 2, courses: {}, days: {} }, { v: 1, courses: [], days: {} }]) expect(restore(bad)).toBeNull();
    const s = restore({ v: 1, ui: 'en', goal: 'lots', courses: { ja: { open: 99, done: { u1l1: { best: 400 }, evil: { best: 1 } }, cards: { u1w0: ['x'], u1w1: [1, 1, 1, 1, 1, 0, 2, 1] } }, __proto: 1 }, days: { nope: { xp: 1 } } })!;
    expect(s.goal).toBe(30); expect(s.courses.ja.open).toBe(24); expect(s.courses.ja.done).toEqual({ u1l1: { best: 100, at: 0, n: 1 } });
    expect(Object.keys(s.courses.ja.cards)).toEqual(['u1w1']); expect(s.days).toEqual({});
  });
  it('survives a round trip', () => { const s = fresh('en'); s.courses.fr = { ...freshCourse(), cards: { u1w0: review(undefined, 'good') } }; expect(restore(JSON.parse(JSON.stringify(s)))).toEqual(s); });
  it('spaces reviews further apart after good answers', () => {
    const t0 = Date.UTC(2026, 0, 1); const a = review(undefined, 'good', t0);
    expect(isDue(a, t0)).toBe(false); expect(a[0] - t0).toBeGreaterThanOrEqual(86400000 * 0.9);
    const b = review(a, 'good', a[0]); expect(b[0] - a[0]).toBeGreaterThan(a[0] - t0);
    const lost = review(b, 'again', b[0]); expect(lost[0] - b[0]).toBeLessThan(b[0] - a[0]);
  });
});

describe('readings', () => {
  it('Japanese', () => { expect(['は', 'きっぷ', 'コーヒー', 'しんよう', 'ちょっと'].map(jaTokenRomaji)).toEqual(['wa', 'kippu', 'kōhī', "shin'you", 'chotto']); });
  it('Korean', () => { expect(['감사합니다', '박물관', '독립', '같이', '신라', '없어요', '좋아요', '한국어'].map(koRoman)).toEqual(['gamsahamnida', 'bangmulgwan', 'dongnip', 'gachi', 'silla', 'eopseoyo', 'joayo', 'hangugeo']); });
  it('Russian', () => { expect(ruRoman('Его́ зову́т Ива́н, что?')).toBe('Yevó zovút Iván, shto?'); });
});

describe('theme', () => {
  it('reads the OKLCH hue of a colour', () => { expect([hueOf('#FF0000'), hueOf('#00FF00'), hueOf('#0000FF')]).toEqual([29, 142, 264]); });
});
