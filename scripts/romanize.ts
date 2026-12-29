// Rule-based romanisation for scripts where the reading can be derived from the spelling.

const DIG: Record<string, string> = {
  きゃ:'kya',きゅ:'kyu',きょ:'kyo',しゃ:'sha',しゅ:'shu',しょ:'sho',ちゃ:'cha',ちゅ:'chu',ちょ:'cho',にゃ:'nya',にゅ:'nyu',にょ:'nyo',
  ひゃ:'hya',ひゅ:'hyu',ひょ:'hyo',みゃ:'mya',みゅ:'myu',みょ:'myo',りゃ:'rya',りゅ:'ryu',りょ:'ryo',ぎゃ:'gya',ぎゅ:'gyu',ぎょ:'gyo',
  じゃ:'ja',じゅ:'ju',じょ:'jo',びゃ:'bya',びゅ:'byu',びょ:'byo',ぴゃ:'pya',ぴゅ:'pyu',ぴょ:'pyo',
  ふぁ:'fa',ふぃ:'fi',ふぇ:'fe',ふぉ:'fo',てぃ:'ti',でぃ:'di',うぃ:'wi',うぇ:'we',うぉ:'wo',じぇ:'je',しぇ:'she',ちぇ:'che',つぁ:'tsa',でゅ:'dyu',
};
const KANA: Record<string, string> = {};
('あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno ' +
 'はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をo んn がga ぎgi ぐgu げge ごgo ' +
 'ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu ぁa ぃi ぅu ぇe ぉo ゃya ゅyu ょyo')
  .split(' ').forEach((p) => { KANA[p[0]] = p.slice(1); });

export const toHira = (s: string) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const MACRON: Record<string, string> = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };

export function kanaToRomaji(kana: string): string {
  const s = toHira(kana);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (s[i] === 'っ') {
      const next = DIG[s.slice(i + 1, i + 3)] ?? KANA[s[i + 1]] ?? '';
      out += next.startsWith('ch') ? 't' : (next[0] ?? '');
    } else if (s[i] === 'ー') {
      const last = out.slice(-1);
      out = out.slice(0, -1) + (MACRON[last] ?? last);
    } else if (DIG[two]) { out += DIG[two]; i++; }
    else if (s[i] === 'ん' && /[あいうえおやゆよ]/.test(s[i + 1] ?? '')) out += "n'";
    else out += KANA[s[i]] ?? s[i];
  }
  return out;
}
const JA_WORD: Record<string, string> = { は: 'wa', へ: 'e', を: 'o', こんにちは: 'konnichiwa', こんばんは: 'konbanwa', では: 'dewa', には: 'niwa', とは: 'towa', じゃあ: 'jaa', おはようございます: 'ohayou gozaimasu', どういたしまして: 'dou itashimashite' };
export function jaTokenRomaji(reading: string): string {
  const m = reading.match(/^(.*?)([。、？！…・]*)$/u)!;
  const punct: Record<string, string> = { '。': '.', '、': ',', '？': '?', '！': '!' };
  return (JA_WORD[m[1]] ?? kanaToRomaji(m[1])) + [...m[2]].map((c) => punct[c] ?? c).join('');
}

// ---- Korean (Revised Romanisation, with the common sound changes) ----
const L = ['g','kk','n','d','tt','r','m','b','pp','s','ss','','j','jj','ch','k','t','p','h'];
const V = ['a','ae','ya','yae','eo','e','yeo','ye','o','wa','wae','oe','yo','u','wo','we','wi','yu','eu','ui','i'];
// final: [sound when closed, what stays, what moves to the next empty initial (index into L)]
const T: [string, string, number][] = [
  ['', '', -1], ['k','',0], ['k','',1], ['k','k',9], ['n','',2], ['n','n',12], ['n','',2], ['t','',3], ['l','',5], ['k','l',0],
  ['m','l',6], ['l','l',7], ['l','l',9], ['l','l',16], ['p','l',17], ['l','',5], ['m','',6], ['p','',7], ['p','p',9], ['t','',9],
  ['t','',10], ['ng','ng',-1], ['t','',12], ['t','',14], ['k','',15], ['t','',16], ['p','',17], ['t','',-2],
];
export function koRoman(text: string): string {
  const cs = [...text];
  const syl = cs.map((c) => {
    const n = c.charCodeAt(0) - 0xac00;
    return n >= 0 && n < 11172 ? { l: Math.floor(n / 588), v: Math.floor((n % 588) / 28), t: n % 28, i: '', f: '' } : null;
  });
  syl.forEach((s) => { if (s) { s.i = L[s.l]; s.f = T[s.t][0]; } });
  for (let k = 0; k < syl.length; k++) {
    const a = syl[k]; const b = syl[k + 1];
    if (!a || !b || !a.t) continue;
    const [closed, stay, move] = T[a.t];
    const hEnd = a.t === 27 || a.t === 6 || a.t === 15;
    if (b.l === 11) { // empty initial: liaison
      if (a.t === 21) continue;
      if (a.t === 27) { a.f = ''; continue; }
      if ((a.t === 7 || a.t === 25) && b.v === 20) { a.f = ''; b.i = a.t === 7 ? 'j' : 'ch'; continue; }
      a.f = stay; if (move >= 0) b.i = L[move];
      if (a.t === 8 || a.t === 15) b.i = 'r';
    } else if (hEnd && [0, 3, 12].includes(b.l)) { a.f = a.t === 27 ? '' : closed; b.i = { 0: 'k', 3: 't', 12: 'ch' }[b.l]!; }
    else if (b.l === 18) { if (closed === 'k') { a.f = ''; b.i = 'k'; } else if (closed === 't') { a.f = ''; b.i = a.t === 22 ? 'ch' : 't'; } else if (closed === 'p') { a.f = ''; b.i = 'p'; } }
    else if (b.l === 2 || b.l === 6) { a.f = { k: 'ng', t: 'n', p: 'm', l: 'l' }[closed] ?? closed; if (closed === 'l' && b.l === 2) b.i = 'l'; }
    else if (b.l === 5) {
      if (closed === 'n' || closed === 'l') { a.f = 'l'; b.i = 'l'; }
      else if (closed) { b.i = 'n'; a.f = { k: 'ng', t: 'n', p: 'm' }[closed] ?? closed; }
    }
  }
  return cs.map((c, k) => (syl[k] ? syl[k]!.i + V[syl[k]!.v] + syl[k]!.f : c)).join('');
}

// ---- Cyrillic ----
const RU: Record<string, string> = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ы:'y',ь:'’',э:'e',ю:'yu',я:'ya' };
const UK: Record<string, string> = { ...RU, г:'h',ґ:'g',е:'e',є:'ye',и:'y',і:'i',ї:'yi',"'":'','’':'',"ʼ":'' };
const BG: Record<string, string> = { ...RU, щ:'sht',ъ:'ǎ',ь:'y' };
const ACUTE = '\u0301';
function mapWord(w: string, table: Record<string, string>, ye: boolean): string {
  let out = '';
  const cs = [...w.normalize('NFD').replace(/и\u0306/g, 'й').replace(/И\u0306/g, 'Й').replace(/е\u0308/g, 'ё').replace(/Е\u0308/g, 'Ё').replace(/і\u0308/g, 'ї').replace(/І\u0308/g, 'Ї')];
  cs.forEach((c, i) => {
    const low = c.toLowerCase();
    if (c === ACUTE) { out = out.replace(/([aeiouy])([^aeiouy]*)$/i, `$1${ACUTE}$2`); return; }
    let r = table[low];
    if (r === undefined) { out += c; return; }
    const prev = cs.slice(0, i).filter((x) => x !== ACUTE).pop()?.toLowerCase() ?? '';
    if (ye && low === 'е' && (prev === '' || /[аеёиоуыэюяьъ]/.test(prev))) r = 'ye';
    out += c !== low && r ? r[0].toUpperCase() + r.slice(1) : r;
  });
  return out.normalize('NFC');
}
const words = (s: string, f: (w: string) => string) => s.replace(/[\p{L}\p{M}'’ʼ]+/gu, f);
export const ruRoman = (s: string) => words(s, (w) => {
  const plain = w.replace(/\u0301/g, '').toLowerCase();
  if (plain === 'что') return w[0] === 'Ч' ? 'Shto' : 'shto';
  if (plain === 'конечно') return w[0] === 'К' ? 'Konéshno' : 'konéshno';
  let r = mapWord(w, RU, true);
  if (/(ого|его)$/.test(plain) && !/^(много|немного|строго|дорого)$/.test(plain)) r = r.replace(/g(o\u0301?|ó)$/, 'v$1');
  return r;
});
export const ukRoman = (s: string) => words(s, (w) => mapWord(w, UK, false));
export const bgRoman = (s: string) => words(s, (w) => mapWord(w, BG, false));

// ---- Greek ----
export const elRoman = (s: string) => words(s.replace(/;/g, '?'), (w) => {
  const cap = w[0] !== w[0].toLowerCase();
  let r = w.toLowerCase().normalize('NFC');
  const voiced = /[αεηιουωάέήίόύώβγδζλμνρ]/;
  r = r.replace(/([αεάέ])([υύ])(.|$)/g, (_, a, u, n) => {
    const v = n && voiced.test(n) ? 'v' : 'f';
    const base = a === 'α' || a === 'ά' ? 'a' : 'e';
    return (u === 'ύ' || a === 'ά' || a === 'έ' ? (base === 'a' ? 'á' : 'é') : base) + v + n;
  });
  const pairs: [RegExp, string][] = [
    [/ού/g,'ú'],[/ου/g,'u'],[/αί/g,'é'],[/αι/g,'e'],[/εί|οί|υί/g,'í'],[/ει|οι|υι/g,'i'],[/^μπ/g,'b'],[/μπ/g,'mb'],[/^ντ/g,'d'],[/ντ/g,'nd'],
    [/^γκ/g,'g'],[/γκ|γγ/g,'ng'],[/γχ/g,'nkh'],[/γ(?=[ιίεέηήυύeéií])/g,'y'],
  ];
  pairs.forEach(([a, b]) => { r = r.replace(a, b); });
  const m: Record<string, string> = { α:'a',ά:'á',β:'v',γ:'g',δ:'d',ε:'e',έ:'é',ζ:'z',η:'i',ή:'í',θ:'th',ι:'i',ί:'í',ϊ:'i',ΐ:'í',κ:'k',λ:'l',μ:'m',ν:'n',ξ:'x',ο:'o',ό:'ó',π:'p',ρ:'r',σ:'s',ς:'s',τ:'t',υ:'i',ύ:'í',ϋ:'i',φ:'f',χ:'ch',ψ:'ps',ω:'o',ώ:'ó' };
  r = [...r].map((c) => m[c] ?? c).join('');
  return cap ? r[0].toUpperCase() + r.slice(1) : r;
});
