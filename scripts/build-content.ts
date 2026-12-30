import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { pinyin } from 'pinyin-pro';
import ToJyutping from 'to-jyutping';
import { jaTokenRomaji, koRoman, ruRoman, ukRoman, bgRoman, elRoman } from './romanize.ts';
import { languages } from '../content/languages.ts';

type Item = { t: string; r?: string; k?: string[]; y?: string[] };
const errors: string[] = [];
const root = new URL('..', import.meta.url).pathname;
const out = root + 'src/generated/';
mkdirSync(out + 'lang', { recursive: true });
const split = (s: string) => s.split('|').map((x) => x.trim());

// ---------- curriculum ----------
type Unit = { zh: string; en: string; icon: string; words: { zh: string; en: string; e?: string }[]; sents: { zh: string; en: string }[] };
const units: Unit[] = [];
const talks: { after: number; zh: string; en: string; dzh: string; den: string; icon: string; lines: { who: string; zh: string; en: string }[] }[] = [];
for (const line of readFileSync(root + 'content/curriculum.txt', 'utf8').split('\n')) {
  if (line.startsWith('## ')) { const [, zh, en, icon] = split(line.slice(3)); units.push({ zh, en, icon, words: [], sents: [] }); }
  else if (line.startsWith('@@ ')) { const [, a, zh, en, dzh, den, icon] = split(line.slice(3)); talks.push({ after: +a.replace('after ', ''), zh, en, dzh, den, icon, lines: [] }); }
  else if (line.startsWith('w ')) { const [zh, en, e] = split(line.slice(2)); units.at(-1)!.words.push(e ? { zh, en, e } : { zh, en }); }
  else if (line.startsWith('s ')) { const [zh, en] = split(line.slice(2)); units.at(-1)!.sents.push({ zh, en }); }
  else if (/^[AB] /.test(line)) { const [zh, en] = split(line.slice(2)); talks.at(-1)!.lines.push({ who: line[0], zh, en }); }
}
units.forEach((u, i) => { if (u.words.length !== 10 || u.sents.length !== 6) errors.push(`curriculum unit ${i + 1}: ${u.words.length} words, ${u.sents.length} sentences`); });
talks.forEach((d, i) => { if (d.lines.length !== 6) errors.push(`curriculum dialogue ${i + 1}: ${d.lines.length} lines`); });
writeFileSync(out + 'curriculum.json', JSON.stringify({ units, talks }));

// ---------- conversations ----------
type Turn = { say: string; replies: { id: string; to: string }[]; end?: { zh: string; en: string } };
type Scene = { id: string; unit: number; zh: string; en: string; dzh: string; den: string; icon: string; wzh: string; wen: string; voice: string; nodes: Record<string, Turn> };
const lines: Record<string, { zh: string; en: string }> = {}; // new lines only, by id
const perBlock: Record<string, { n: number; starter: number }> = {};
const quick: { q: string; a: string[] }[][] = [];
const scenes: Scene[] = [];
{
  let block = ''; let scene: Scene | null = null; let node: Turn | null = null; let qUnit = 0;
  const bad = (w: string, m: string) => errors.push(`scenes ${w}: ${m}`);
  const newLine = (raw: string, w: string) => {
    const [zh, en] = split(raw); if (!zh || !en) bad(w, `needs both languages: ${raw}`);
    const c = (perBlock[block] ??= { n: 0, starter: 0 }); c.n++;
    if (block === 'h' || (block === 'q' ? qUnit <= 5 : scene!.unit <= 5)) c.starter = c.n;
    const id = block[0] === 's' ? `${block}n${c.n}` : `${block}${c.n}`; lines[id] = { zh, en }; return id;
  };
  const ref = (raw: string, w: string) => (/^@\d+$/.test(raw) ? `${block}n${raw.slice(1)}` : raw.startsWith('@') ? raw.slice(1) : newLine(raw, w));
  readFileSync(root + 'content/scenes.txt', 'utf8').split('\n').forEach((l0, i) => {
    const l = l0.trim(); const w = `line ${i + 1}`;
    if (!l || l.startsWith('//')) return;
    if (l.startsWith('# ')) {
      const h = split(l.slice(2)); block = h[0]; scene = null; node = null;
      if (block[0] === 's') { const [id, u, zh, en, dzh, den, icon, wzh, wen, voice] = h; if (!/^[fgm]$/.test(voice ?? '')) bad(w, 'scene head'); scene = { id, unit: +u.replace('unit ', ''), zh, en, dzh, den, icon, wzh, wen, voice, nodes: {} }; scenes.push(scene); }
    } else if (block === 'h') newLine(l.slice(2), w);
    else if (block === 'q') {
      if (l.startsWith('@ ')) { qUnit = +l.slice(2); quick.push([]); if (quick.length !== qUnit) bad(w, 'unit order'); }
      else if (l.startsWith('Q ')) quick.at(-1)!.push({ q: ref(l.slice(2), w), a: [] });
      else if (l.startsWith('A ')) quick.at(-1)!.at(-1)!.a.push(ref(l.slice(2), w)); else bad(w, l);
    } else if (l.startsWith(':')) scene!.nodes[l.slice(1)] = node = { say: '', replies: [] };
    else if (l.startsWith('N ')) node!.say = ref(l.slice(2), w);
    else if (l.startsWith('R ')) { const m = l.slice(2).match(/^(.*?)\s+>\s+(\w+)$/); if (!m) bad(w, l); else node!.replies.push({ id: ref(m[1], w), to: m[2] }); }
    else if (l.startsWith('* ')) { const [zh, en] = split(l.slice(2)); node!.end = { zh, en }; } else bad(w, l);
  });
  const known = (id: string, starter: boolean) => { if (lines[id]) return true; const u = id.match(/^u(\d+)[ws]\d+$/); if (u) return +u[1] <= (starter ? 5 : 24); const d = id.match(/^d(\d)l[0-5]$/); return !!d && +d[1] <= (starter ? 3 : 8); };
  quick.forEach((qs, i) => qs.forEach((x) => { if (!x.a.length) bad(`unit ${i + 1}`, `no answer to ${x.q}`); [x.q, ...x.a].forEach((id) => { if (!known(id, i < 5)) bad(`unit ${i + 1}`, `unknown line ${id}`); }); }));
  if (quick.length !== units.length) bad('quick', `${quick.length} units`);
  for (const s of scenes) {
    const seen = new Set<string>(); const go = (k: string) => { if (seen.has(k)) return; seen.add(k); const t = s.nodes[k]; if (!t) return bad(s.id, `no node ${k}`); if (!t.say || !known(t.say, s.unit <= 5)) bad(s.id, `${k}: line ${t.say}`); if (!t.end === !t.replies.length) bad(s.id, `${k} needs either replies or an ending`); t.replies.forEach((r) => { if (!known(r.id, s.unit <= 5)) bad(s.id, `${k}: line ${r.id}`); go(r.to); }); };
    go('start'); for (const k of Object.keys(s.nodes)) if (!seen.has(k)) bad(s.id, `${k} cannot be reached`);
    if (Object.values(s.nodes).filter((t) => t.end).length < 2) bad(s.id, 'needs two endings');
    const ends = new Set(Object.keys(s.nodes).filter((k) => s.nodes[k].end));
    for (let n = -1; n !== ends.size;) { n = ends.size; for (const [k, t] of Object.entries(s.nodes)) if (t.replies.some((r) => ends.has(r.to))) ends.add(k); }
    for (const k of Object.keys(s.nodes)) if (!ends.has(k)) bad(s.id, `no ending can be reached from ${k}`);
  }
}
writeFileSync(out + 'scenes.json', JSON.stringify({ lines, quick, scenes }));
export const conversation = { lines, quick, scenes, talks };

// ---------- languages ----------
const NOSPACE = new Set(['ja', 'zh', 'th', 'yue']);
const P = `\\s\\d.,!?;:'"’‘“”„«»()¿¡…\\-–—/%`;
const latin = `\\p{Script=Latin}\\p{M}`;
const ALLOW: Record<string, RegExp> = {
  ja: /^[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}ー。、？！・\sA-Za-z\-\d]+$/u,
  zh: /^[\p{Script=Han}。，？！、\sA-Za-z\-\d]+$/u, yue: /^[\p{Script=Han}。，？！、\sA-Za-z\-\d]+$/u,
  ko: new RegExp(`^[\\p{Script=Hangul}A-Za-z${P}]+$`, 'u'), th: new RegExp(`^[\\p{Script=Thai}A-Za-z${P}]+$`, 'u'),
  ru: new RegExp(`^[\\p{Script=Cyrillic}\\p{M}A-Za-z${P}]+$`, 'u'), uk: new RegExp(`^[\\p{Script=Cyrillic}ʼA-Za-z${P}]+$`, 'u'), bg: new RegExp(`^[\\p{Script=Cyrillic}A-Za-z${P}]+$`, 'u'),
  el: new RegExp(`^[\\p{Script=Greek}A-Za-z·${P}]+$`, 'u'), he: new RegExp(`^[\\p{Script=Hebrew}A-Za-z${P}]+$`, 'u'),
  ar: new RegExp(`^[\\p{Script=Arabic}\\p{M}،؟؛A-Za-z${P}]+$`, 'u'), fa: new RegExp(`^[\\p{Script=Arabic}\\p{M}\\u200c،؟؛A-Za-z${P}]+$`, 'u'),
  hi: new RegExp(`^[\\p{Script=Devanagari}।A-Za-z${P}]+$`, 'u'), bn: new RegExp(`^[\\p{Script=Bengali}।৳A-Za-z${P}]+$`, 'u'),
};
const EXPLICIT = new Set(['ar', 'he', 'fa', 'hi', 'bn', 'th']); // need "= reading"
const AUTO: Record<string, (s: string) => string> = { ko: koRoman, ru: ruRoman, uk: ukRoman, bg: bgRoman, el: elRoman };
const zhPunct: Record<string, string> = { '。': '.', '，': ',', '？': '?', '！': '!', '、': ',' };
const fixPunct = (s: string) => s.replace(/[。，？！、]/g, (c) => zhPunct[c]);

// Neutral tones and readings the dictionary gets wrong for a word on its own.
const ZH: Record<string, string> = { 谢谢:'xièxie',早上:'zǎoshang',晚上:'wǎnshang',客气:'kèqi',什么:'shénme',名字:'míngzi',认识:'rènshi',朋友:'péngyou',学生:'xuésheng',
  女儿:"nǚ'ér",妻子:'qīzi',丈夫:'zhàngfu',姐姐:'jiějie',鞋子:'xiézi',肚子:'dùzi',眼睛:'yǎnjing',空:'kòng',得:'de',意思:'yìsi',有意思:'yǒu yìsi',行李:'xíngli',
  衣服:'yīfu',喜欢:'xǐhuan',漂亮:'piàoliang',窗户:'chuānghu',舒服:'shūfu',看看:'kànkan',下面:'xiàmian',外面:'wàimian',里面:'lǐmian',哪里:'nǎlǐ',安娜:'Ānnà',汤姆:'Tāngmǔ',
  中国:'Zhōngguó',中文:'Zhōngwén',日本:'Rìběn',北京:'Běijīng',加拿大:'Jiānádà',欧元:'ōuyuán',时候:'shíhou',过:'guo',用不了:'yòng bu liǎo',你好:'nǐ hǎo',您好:'nín hǎo',
  只:'zhī',还:'hái',的:'de',了:'le',都:'dōu',地:'de',种:'zhǒng',会:'huì',孩子:'háizi',右边:'yòubian',左边:'zuǒbian',那边:'nàbian',主意:'zhǔyi',一下:'yíxià',为什么:'wèishénme',便宜:'piányi' };
// Spoken readings where the dictionary gives the reading used inside compounds.
const YUE: Record<string, string> = { 嗎: 'maa3', 呢度: 'ni1 dou6', 女: 'neoi2', 房: 'fong2', 袋: 'doi2', 相: 'soeng2', 坐: 'co5', 使: 'sai2', 覺: 'gaau3', 位: 'wai2',
  睇吓: 'tai2 haa5', 啱身: 'ngaam1 san1', 出面: 'ceot1 min6', 驚訝: 'ging1 ngaa6', 訂: 'deng6', 訂咗: 'deng6 zo2', 預訂: 'jyu6 deng6' };
function parseItem(raw: string, code: string, where: string, spaced = true): Item {
  const [text, roman] = raw.split(' = ').map((x) => x.trim());
  if (!text) { errors.push(`${code} ${where}: empty`); return { t: '' }; }
  if (EXPLICIT.has(code) && !roman) errors.push(`${code} ${where}: missing reading: ${text}`);
  if (!EXPLICIT.has(code) && roman) errors.push(`${code} ${where}: unexpected "=": ${raw}`);
  if (roman && !new RegExp(`^[${latin}ʔʕʼʾʿ${P}]+$`, 'u').test(roman)) errors.push(`${code} ${where}: odd characters in reading: ${roman}`);
  const check = (s: string) => { const re = ALLOW[code] ?? new RegExp(`^[${latin}ʻʼ·${P}]+$`, 'u'); if (!re.test(s)) errors.push(`${code} ${where}: unexpected script: ${s}`); };
  if (code === 'ja') {
    const toks = text.split(/\s+/).map((tk) => {
      const m = tk.match(/^(.*?)\[(.+?)\](.*)$/);
      const base = m ? m[1] + m[3] : tk; const read = m ? m[2] + m[3] : tk;
      if (!m && /\p{Script=Han}/u.test(tk)) errors.push(`ja ${where}: kanji without reading: ${tk}`);
      if (m && /\p{Script=Han}/u.test(read)) errors.push(`ja ${where}: kanji in reading: ${tk}`);
      return { base, read, m: !!m };
    });
    const t = toks.map((x) => x.base).join(''); check(t);
    return { t, r: toks.map((x) => jaTokenRomaji(x.read)).join(' '), k: toks.map((x) => x.base), y: toks.map((x) => (x.m ? x.read.replace(/[。、？！]/g, '') : '')) };
  }
  if (code === 'zh' || code === 'yue') {
    const k = text.split(/\s+/); const t = k.join(''); check(t);
    const y = k.map((tk) => {
      const han = tk.replace(/[^\p{Script=Han}]/gu, '');
      if (!han) return '';
      if (code === 'yue') return YUE[han] ?? (ToJyutping.getJyutpingList(han) as [string, string | null][]).map(([c, j]) => j ?? c).join(' ');
      return ZH[han] ?? pinyin(han, { type: 'array' }).map((p, i) => (i && /^[aoeāáǎàōóǒòēéěè]/.test(p) ? "'" + p : p)).join('');
    });
    const r = k.map((tk, j) => (y[j] || tk.replace(/[。，？！、]/g, '')) + fixPunct(tk.match(/[。，？！、]+$/)?.[0] ?? '')).join(' ');
    return { t, r, k, y };
  }
  check(text);
  if (code === 'th') { const k = text.split(/\s+/); return { t: k.join(''), r: roman, k }; }
  if (code === 'ru') {
    for (const w of text.match(/[\p{Script=Cyrillic}\u0301]+/gu) ?? []) {
      const vowels = w.match(/[аеёиоуыэюя]/gi)?.length ?? 0;
      if (vowels > 1 && w !== 'нибудь' && !/[\u0301ёЁ]/.test(w)) errors.push(`ru ${where}: stress missing: ${w}`);
    }
  }
  const r = roman ?? AUTO[code]?.(text);
  return r ? { t: text, r } : { t: text };
}

// content/resources.txt: shows and learning sites per language
const watch: Record<string, object[]> = {}; let wcode = '';
readFileSync(root + 'content/resources.txt', 'utf8').split('\n').forEach((line, i) => {
  if (!line.trim() || line.startsWith('#')) return;
  if (line.startsWith('@@')) { wcode = line.slice(2).trim(); watch[wcode] = []; return; }
  const [kind, level, url, t, zh, en, year, where, nzh, nen, more] = line.split('|').map((x) => x.trim());
  if (!/^(tv|site)$/.test(kind) || !/^[AB][12]$/.test(level) || !/^https?:\/\/[^ ]+$/.test(url) || !t || !zh || !en || !/^(\d{4})?$/.test(year ?? '') || !where || !nzh || !nen || more !== undefined) errors.push(`resources line ${i + 1}: ${line}`);
  watch[wcode].push({ kind, level, url, t, zh, en, ...(year ? { year: +year } : {}), where, nzh, nen });
});

const compareItems: Record<string, { w: Item[][]; s: Item[][] }> = {};
const stats: Record<string, { units: number; words: number; sents: number; talks: number; scenes: number; chats: number; notes: number }> = {};
for (const lang of languages) {
  const { code } = lang;
  const file = root + `content/langs/${code}.txt`;
  if (!existsSync(file)) { errors.push(`${code}: no content file`); continue; }
  const res = { units: [] as { w: Item[]; s: Item[] }[], talks: [] as Item[][], sounds: [] as unknown[], grammar: [] as unknown[], extra: {} as Record<string, Item & { zh?: string; en?: string }>, watch: watch[code] ?? [] };
  const blocks: Record<string, number> = {}; let block = '';
  let mode = ''; let cur: { w: Item[]; s: Item[] } | null = null; let talk: Item[] | null = null;
  let sound: { zh: string; en: string; nzh: string; nen: string; items: unknown[] } | null = null;
  let gram: { u: number; zh: string; en: string; bzh: string; ben: string; ex: unknown[] } | null = null;
  readFileSync(file, 'utf8').split('\n').forEach((line0, ln) => {
    const line = line0.trim(); const where = `line ${ln + 1}`;
    if (!line || line.startsWith('//')) return;
    if (line.startsWith('@@')) { mode = line.slice(2).trim(); return; }
    if (mode === 'units') {
      if (/^# d\d/.test(line)) { talk = []; cur = null; res.talks.push(talk); }
      else if (line.startsWith('# ')) { cur = { w: [], s: [] }; talk = null; res.units.push(cur); if (+line.slice(2) !== res.units.length) errors.push(`${code} ${where}: unit number ${line}`); }
      else if (talk) talk.push(parseItem(line, code, where));
      else if (cur && !cur.w.length) cur.w = split(line).map((x) => parseItem(x, code, where));
      else cur!.s.push(parseItem(line, code, where));
    } else if (mode === 'talk') {
      if (/^# d\d/.test(line)) { talk = []; res.talks.push(talk); }
      else if (line.startsWith('# ')) { talk = null; block = line.slice(2); blocks[block] = 0; }
      else if (talk) talk.push(parseItem(line, code, where));
      else { const [text, own] = line.split(' ~ '); const n = ++blocks[block]; const [zh, en] = own ? split(own) : []; res.extra[block[0] === 's' ? `${block}n${n}` : `${block}${n}`] = { ...parseItem(text, code, where), ...(own ? { zh, en } : {}) }; }
    } else if (mode === 'sounds') {
      if (line.startsWith('[')) { const [zh, en, nzh = '', nen = ''] = split(line.replace(/^\[|\]$/g, '')); sound = { zh, en, nzh, nen, items: [] }; res.sounds.push(sound); }
      else { const [g, s, ex = '', zh = '', en = ''] = split(line); if (!g || !s) errors.push(`${code} ${where}: sound row: ${line}`); sound!.items.push({ g, s, ...(ex ? { ex, zh, en } : {}) }); }
    } else if (mode === 'grammar') {
      if (line.startsWith('## ')) { const [u, zh, en] = split(line.slice(3)); if (!en) errors.push(`${code} ${where}: grammar head`); gram = { u: +u, zh, en, bzh: '', ben: '', ex: [] }; res.grammar.push(gram); }
      else if (line.startsWith('- ')) { const [t, zh, en] = split(line.slice(2)); if (!en) errors.push(`${code} ${where}: grammar example: ${line}`); gram!.ex.push({ ...parseItem(t, code, where), zh, en }); }
      else if (!gram!.bzh) gram!.bzh = line; else if (!gram!.ben) gram!.ben = line; else errors.push(`${code} ${where}: extra grammar line: ${line}`);
    }
  });
  const want = lang.full ? 24 : 5;
  if (res.units.length !== want) errors.push(`${code}: ${res.units.length} units, want ${want}`);
  res.units.forEach((u, i) => { if (u.w.length !== 10 || u.s.length !== 6) errors.push(`${code} unit ${i + 1}: ${u.w.length} words, ${u.s.length} sentences`); });
  if (res.talks.length !== (lang.full ? 8 : 3)) errors.push(`${code}: ${res.talks.length} dialogues`);
  res.talks.forEach((d, i) => { if (d.length !== 6) errors.push(`${code} dialogue ${i + 1}: ${d.length} lines`); });
  for (const [b, c] of Object.entries(perBlock)) { const n = lang.full ? c.n : c.starter; if ((blocks[b] ?? 0) !== n) errors.push(`${code} # ${b}: ${blocks[b] ?? 0} lines, want ${n}`); }
  if (!res.sounds.length) errors.push(`${code}: no sounds`);
  if (!res.grammar.length) errors.push(`${code}: no grammar`);
  for (const k of ['tv', 'site']) if (!res.watch.some((x) => (x as { kind: string }).kind === k)) errors.push(`${code}: no ${k} in resources.txt`);
  writeFileSync(out + `lang/${code}.json`, JSON.stringify(res));
  compareItems[code] = { w: res.units.slice(0, 5).map((u) => u.w.map(({ t, r }) => ({ t, r }))), s: res.units.slice(0, 5).map((u) => u.s.map(({ t, r }) => ({ t, r }))) };
  stats[code] = { units: res.units.length, words: res.units.length * 10, sents: res.units.length * 6 + res.talks.length * 6 + Object.keys(res.extra).length, talks: res.talks.length, scenes: scenes.filter((s) => s.unit <= want).length, chats: want, notes: res.grammar.length };
}
writeFileSync(out + 'compare.json', JSON.stringify(compareItems));
writeFileSync(out + 'languages.json', JSON.stringify(languages.map((l) => ({ ...l, stats: stats[l.code], hello: compareItems[l.code]?.w[0][0], show: ((x) => x && { t: x.t, zh: x.zh, en: x.en })((watch[l.code] as { kind: string; t: string; zh: string; en: string }[])?.find((x) => x.kind === 'tv')) }))));
const extra = readdirSync(root + 'content/langs').filter((f) => !languages.some((l) => f === l.code + '.txt'));
if (extra.length) errors.push(`files without a language entry: ${extra}`);
if (errors.length) { console.error(errors.slice(0, 60).join('\n') + `\n${errors.length} content errors`); process.exit(1); }
const full = languages.filter((l) => l.full).length;
console.log(`content ok: ${languages.length} languages (${full} full), ${Object.values(stats).reduce((a, s) => a + s.words + s.sents, 0)} items`);
