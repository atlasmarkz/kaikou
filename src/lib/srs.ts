import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs';

// Day-level scheduling: a card seen in a lesson comes back tomorrow at the earliest.
const engine = fsrs({ enable_short_term: false, enable_fuzz: true, request_retention: 0.9, maximum_interval: 365 });

/** Compact stored card: [due, last review, stability, difficulty, reps, lapses, state, scheduled days] */
export type Stored = [number, number, number, number, number, number, number, number];

export function toCard(s: Stored): Card {
  return { ...createEmptyCard(new Date(s[1])), due: new Date(s[0]), last_review: new Date(s[1]), stability: s[2], difficulty: s[3], reps: s[4], lapses: s[5], state: s[6], scheduled_days: s[7] } as Card;
}
const pack = (c: Card, now: number): Stored => [c.due.getTime(), now, +c.stability.toFixed(3), +c.difficulty.toFixed(3), c.reps, c.lapses, c.state as number, c.scheduled_days];

export type Mark = 'again' | 'hard' | 'good' | 'easy';
const RATE: Record<Mark, Grade> = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy };

export function review(prev: Stored | undefined, mark: Mark, now = Date.now()): Stored {
  const card = prev ? toCard(prev) : createEmptyCard(new Date(now));
  return pack(engine.next(card, new Date(now), RATE[mark]).card, now);
}
/** Due any time on its day, so yesterday evening's lesson is ready to review this morning. */
export const isDue = (s: Stored, now = Date.now()) => s[0] <= new Date(now).setHours(23, 59, 59, 999);
/** new -> learning -> known, for the word list */
export const strength = (s?: Stored): 0 | 1 | 2 | 3 => (!s ? 0 : s[2] < 7 ? 1 : s[2] < 30 ? 2 : 3);
