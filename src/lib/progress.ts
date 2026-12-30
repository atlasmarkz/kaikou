import type { Stored } from './srs.ts';
import type { Ui } from './types.ts';

export interface CourseState { open: number; done: Record<string, { best: number; at: number; n: number }>; cards: Record<string, Stored>; xp: number; last: number; /** endings found and levels finished: s2:bye, s2+build */ seen: string[] }
export interface Day { xp: number; lessons: number; reviews: number }
export interface State {
  v: 1; ui: Ui; theme: 'auto' | 'light' | 'dark'; goal: number; rate: number; reading: boolean; sfx: boolean; listening: boolean; speaking: boolean;
  current: string | null; courses: Record<string, CourseState>; days: Record<string, Day>; badges: Record<string, number>;
}
export const fresh = (ui: Ui = 'zh'): State => ({
  v: 1, ui, theme: 'auto', goal: 30, rate: 1, reading: true, sfx: true, listening: true, speaking: true, current: null, courses: {}, days: {}, badges: {},
});
export const freshCourse = (): CourseState => ({ open: 1, done: {}, cards: {}, xp: 0, last: 0, seen: [] });

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function shift(d: Date, days: number) { const x = new Date(d); x.setDate(x.getDate() + days); return x; }

/** Consecutive study days ending today, or yesterday when today has not started yet. */
export function streak(days: Record<string, Day>, today = new Date()): number {
  const has = (d: Date) => (days[dayKey(d)]?.xp ?? 0) > 0;
  let d = has(today) ? today : shift(today, -1);
  let n = 0;
  while (has(d)) { n++; d = shift(d, -1); }
  return n;
}
export function longest(days: Record<string, Day>): number {
  let best = 0; let run = 0; let prev = '';
  for (const k of Object.keys(days).filter((x) => days[x].xp > 0).sort()) {
    const [y, m, d] = k.split('-').map(Number);
    run = prev === dayKey(shift(new Date(y, m - 1, d), -1)) ? run + 1 : 1;
    best = Math.max(best, run); prev = k;
  }
  return best;
}

export interface Badge { id: string; icon: string; zh: string; en: string; dzh: string; den: string; got: (s: State) => boolean }
const cs = (s: State) => Object.values(s.courses);
const lessons = (s: State) => cs(s).reduce((n, c) => n + Object.keys(c.done).length, 0);
const cards = (s: State) => cs(s).reduce((n, c) => n + Object.keys(c.cards).length, 0);
const reviews = (s: State) => Object.values(s.days).reduce((n, d) => n + d.reviews, 0);
const unitsDone = (s: State) => cs(s).reduce((n, c) => n + Object.keys(c.done).filter((k) => /^u\d+l4$/.test(k)).length, 0);
const ends = (s: State, kind = '') => cs(s).reduce((n, c) => n + c.seen.filter((x) => x.includes(':') && x.startsWith(kind)).length, 0);
export const badges: Badge[] = [
  { id: 'first', icon: '🎫', zh: '检票进站', en: 'Ticket punched', dzh: '完成第一课', den: 'Finish your first lesson', got: (s) => lessons(s) >= 1 },
  { id: 'chat1', icon: '💬', zh: '开口了', en: 'You spoke up', dzh: '完成第一次互动对话', den: 'Finish your first conversation', got: (s) => ends(s) >= 1 },
  { id: 'unit1', icon: '🚉', zh: '第一站', en: 'First station', dzh: '通过第一个单元的小测', den: 'Pass the checkpoint of a unit', got: (s) => unitsDone(s) >= 1 },
  { id: 'unit5', icon: '🚆', zh: '五站直达', en: 'Five stations', dzh: '通过 5 个单元的小测', den: 'Pass 5 checkpoints', got: (s) => unitsDone(s) >= 5 },
  { id: 'unit24', icon: '🏁', zh: '全线贯通', en: 'End of the line', dzh: '走完一门完整课程的 24 站', den: 'Pass all 24 checkpoints of one course', got: (s) => cs(s).some((c) => !!c.done.u24l4) },
  { id: 'ends10', icon: '🎭', zh: '十种结局', en: 'Ten endings', dzh: '在剧情对话里走到 10 个不同的结局', den: 'Reach 10 different story endings', got: (s) => ends(s, 's') >= 10 },
  { id: 'free5', icon: '🎙️', zh: '脱稿', en: 'Off script', dzh: '用“自由说”完成 5 段对话', den: 'Finish 5 conversations on the free level', got: (s) => cs(s).reduce((n, c) => n + c.seen.filter((x) => x.endsWith('+free')).length, 0) >= 5 },
  { id: 'perfect', icon: '💯', zh: '零失误', en: 'No mistakes', dzh: '一次全对完成一课', den: 'Finish a lesson without a mistake', got: (s) => cs(s).some((c) => Object.values(c.done).some((d) => d.best >= 100)) },
  { id: 'streak3', icon: '🔥', zh: '连续三天', en: 'Three in a row', dzh: '连续学习 3 天', den: 'Study 3 days in a row', got: (s) => longest(s.days) >= 3 },
  { id: 'streak7', icon: '📅', zh: '一周不断', en: 'A full week', dzh: '连续学习 7 天', den: 'Study 7 days in a row', got: (s) => longest(s.days) >= 7 },
  { id: 'streak30', icon: '🗓️', zh: '月票持有人', en: 'Monthly pass', dzh: '连续学习 30 天', den: 'Study 30 days in a row', got: (s) => longest(s.days) >= 30 },
  { id: 'words50', icon: '📗', zh: '五十词', en: 'Fifty items', dzh: '学过 50 个词句', den: 'Learn 50 words and sentences', got: (s) => cards(s) >= 50 },
  { id: 'words300', icon: '📚', zh: '三百词', en: 'Three hundred items', dzh: '学过 300 个词句', den: 'Learn 300 words and sentences', got: (s) => cards(s) >= 300 },
  { id: 'review100', icon: '🔁', zh: '温故知新', en: 'Second look', dzh: '完成 100 次复习', den: 'Do 100 reviews', got: (s) => reviews(s) >= 100 },
  { id: 'poly', icon: '🔀', zh: '换乘站', en: 'Interchange', dzh: '学过 3 门语言', den: 'Take lessons in 3 languages', got: (s) => cs(s).filter((c) => Object.keys(c.done).length).length >= 3 },
];

const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** Rebuild a state from untrusted JSON. Returns null when it is not one of our backups. */
export function restore(raw: unknown): State | null {
  const r = obj(raw);
  if (!r || r.v !== 1 || !obj(r.courses) || !obj(r.days)) return null;
  const s = fresh(r.ui === 'en' ? 'en' : 'zh');
  if (r.theme === 'light' || r.theme === 'dark') s.theme = r.theme;
  s.goal = num(r.goal, 10, 200, s.goal); s.rate = num(r.rate, 0.4, 1.3, s.rate);
  for (const k of ['reading', 'sfx', 'listening', 'speaking'] as const) if (typeof r[k] === 'boolean') s[k] = r[k];
  if (typeof r.current === 'string') s.current = r.current;
  for (const [code, c0] of Object.entries(obj(r.courses)!)) {
    const c = obj(c0); if (!c || !/^[a-z]{2,3}$/.test(code)) continue;
    const out = freshCourse();
    out.open = num(c.open, 1, 24, 1); out.xp = num(c.xp, 0, 1e9, 0); out.last = num(c.last, 0, 1e15, 0);
    for (const [id, d0] of Object.entries(obj(c.done) ?? {})) { const d = obj(d0); if (d && /^(u\d+l[1-4]|d\d|j\d+|[qrs]\d+)$/.test(id)) out.done[id] = { best: num(d.best, 0, 100, 0), at: num(d.at, 0, 1e15, 0), n: num(d.n, 1, 1e6, 1) }; }
    for (const [id, k] of Object.entries(obj(c.cards) ?? {})) if (/^(u\d+[ws]\d+|d\dl\d|[hq]\d+|s\d+n\d+)$/.test(id) && Array.isArray(k) && k.length === 8 && k.every((n) => typeof n === 'number' && Number.isFinite(n))) out.cards[id] = k as Stored;
    if (Array.isArray(c.seen)) out.seen = [...new Set(c.seen.filter((x): x is string => typeof x === 'string' && /^[qrs]\d+[:+][a-z0-9]{1,12}$/.test(x)))];
    s.courses[code] = out;
  }
  for (const [k, d0] of Object.entries(obj(r.days)!)) { const d = obj(d0); if (d && /^\d{4}-\d\d-\d\d$/.test(k)) s.days[k] = { xp: num(d.xp, 0, 1e6, 0), lessons: num(d.lessons, 0, 1e5, 0), reviews: num(d.reviews, 0, 1e6, 0) }; }
  for (const [k, t] of Object.entries(obj(r.badges) ?? {})) if (badges.some((b) => b.id === k) && typeof t === 'number') s.badges[k] = t;
  return s;
}
