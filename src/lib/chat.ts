import type { Chat, Course, Entry } from './types.ts';
import { shuffle } from './exercises.ts';

/** follow: read, listen and choose. build: know what to say, put it together. free: hear it and answer in your own words. */
export type Level = 'follow' | 'build' | 'free';
export const levels: { id: Level; zh: string; en: string; dzh: string; den: string }[] = [
  { id: 'follow', zh: '跟着说', en: 'Follow along', dzh: '有原文、读音和翻译，挑一句来回答', den: 'Text, readings and translation. Pick a reply' },
  { id: 'build', zh: '自己拼', en: 'Build it', dzh: '只看意思，用词块拼出要说的话', den: 'See only the meaning and build the sentence' },
  { id: 'free', zh: '自由说', en: 'Speak freely', dzh: '只听声音，打字或开口回答', den: 'Listen, then type or say your answer' },
];
/** r3 is the second round of q3. */
export const chatOf = (c: Course, id: string): Chat | undefined => c.chats.find((x) => x.id === id.replace(/^r/, 'q'));
export function startLevel(id: string, seen: string[]): Level {
  const past = levels.filter((l) => seen.includes(`${id}+${l.id}`) || (id[0] === 'r' && seen.includes(`q${id.slice(1)}+${l.id}`)));
  const next = levels[past.length ? Math.min(2, levels.indexOf(past[past.length - 1]) + 1) : 0].id;
  return id[0] === 'r' && next === 'follow' ? 'build' : next;
}

// Sentences that answer almost nothing. Each is left out of the talks where someone might really say it.
const ASIDE: [string, string][] = [
  ['u3s5', 's7 s8 q3 q7 q10 q14 q19 q22'], ['u2s1', 's1 q2 q6 q18 q22'], ['u3s4', 's1 q3'], ['u3s3', 's1 q2 q6'],
  ['u6s2', 's6 q6 q13 q14'], ['u7s1', 's7 s8 q7 q14 q22'], ['u8s2', 'q8'], ['u9s3', 'q9 q17'], ['u10s0', 's1 q10 q16'],
];
export function asides(c: Course, chat: Chat, n: number, rnd: () => number = Math.random): Entry[] {
  const own = new Set(Object.values(chat.nodes).flatMap((x) => [x.say?.id, ...x.replies.map((r) => r.e.id)]));
  const pool = ASIDE.filter(([id, not]) => !not.split(' ').includes(chat.id) && !own.has(id)).map(([id]) => c.byId.get(id)).filter((e): e is Entry => !!e && e.unit <= Math.max(5, chat.unit));
  return shuffle(pool, rnd).slice(0, n);
}
