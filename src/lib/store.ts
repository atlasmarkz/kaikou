import { useSyncExternalStore } from 'react';
import { badges, dayKey, fresh, freshCourse, restore, type Badge, type CourseState, type State } from './progress.ts';
import { review, type Mark } from './srs.ts';

const KEY = 'kaikou.v1';
function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = restore(JSON.parse(raw)); if (s) return s; localStorage.setItem(KEY + '.broken', raw); }
  } catch { /* storage blocked or unreadable: start clean, keep going in memory */ }
  return fresh(typeof navigator !== 'undefined' && !/^zh/i.test(navigator.language) ? 'en' : 'zh');
}
let state = load();
const subs = new Set<() => void>();
export const get = () => state;
export function set(patch: Partial<State> | ((s: State) => State)) {
  state = typeof patch === 'function' ? patch(state) : { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* full or blocked */ }
  subs.forEach((f) => f());
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { const s = restore(JSON.parse(e.newValue)); if (s) { state = s; subs.forEach((f) => f()); } } });
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, get);

/** Pick the interface text. Every component reads the store, so a language switch re-renders. */
export const T = (zh: string, en: string) => (state.ui === 'zh' ? zh : en);

export const courseState = (code: string): CourseState => state.courses[code] ?? freshCourse();

export interface Result { xp: number; earned: Badge[] }
/** Record a finished session: lesson, dialogue, jump test or review. */
export function finish(code: string, id: string | null, marks: Record<string, Mark>, accuracy: number, opts: { opens?: number; reviews?: number; base: number; seen?: string[] }): Result {
  const now = Date.now(); const today = dayKey();
  const xp = Math.round(opts.base + (opts.base ? (accuracy / 100) * 5 : 0));
  let earned: Badge[] = [];
  set((s) => {
    const c = s.courses[code] ?? freshCourse();
    const cards = { ...c.cards };
    for (const [k, m] of Object.entries(marks)) cards[k] = review(cards[k], m, now);
    const done = { ...c.done };
    if (id) done[id] = { best: Math.max(accuracy, done[id]?.best ?? 0), at: now, n: (done[id]?.n ?? 0) + 1 };
    const d = s.days[today] ?? { xp: 0, lessons: 0, reviews: 0 };
    const next: State = {
      ...s, current: code,
      courses: { ...s.courses, [code]: { ...c, cards, done, open: Math.max(c.open, opts.opens ?? 1), xp: c.xp + xp, last: now, seen: [...new Set([...c.seen, ...(opts.seen ?? [])])] } },
      days: { ...s.days, [today]: { xp: d.xp + xp, lessons: d.lessons + (id ? 1 : 0), reviews: d.reviews + (opts.reviews ?? 0) } },
    };
    earned = badges.filter((b) => !next.badges[b.id] && b.got(next));
    if (earned.length) next.badges = { ...next.badges, ...Object.fromEntries(earned.map((b) => [b.id, now])) };
    return next;
  });
  return { xp, earned };
}
