import type { LanguageMeta } from '../../content/languages.ts';
export type Ui = 'zh' | 'en';
/** t: text, r: reading in Latin letters, k: tokens, y: reading per token (Japanese, Chinese, Cantonese) */
export interface Item { t: string; r?: string; k?: string[]; y?: string[] }
export interface Entry { id: string; kind: 'word' | 'sent' | 'line'; it: Item; zh: string; en: string; e?: string; unit: number; who?: string }
export interface LangInfo extends LanguageMeta { stats: { units: number; words: number; sents: number; talks: number; notes: number; scenes: number; chats: number }; hello: Item; show: { t: string; zh: string; en: string } }
export interface Unit { n: number; zh: string; en: string; icon: string; words: Entry[]; sents: Entry[] }
export interface Talk { n: number; after: number; zh: string; en: string; dzh: string; den: string; icon: string; lines: Entry[] }
export interface SoundGroup { zh: string; en: string; nzh: string; nen: string; items: { g: string; s: string; ex?: string; zh?: string; en?: string }[] }
export interface Note { u: number; zh: string; en: string; bzh: string; ben: string; ex: (Item & { zh: string; en: string })[] }
export interface Course { meta: LangInfo; units: Unit[]; talks: Talk[]; sounds: SoundGroup[]; grammar: Note[]; chats: Chat[]; watch: Watch[]; byId: Map<string, Entry> }

/** One moment of a conversation: the other person says a line, the learner picks where it goes. Quick talks end on a node without a line. */
export interface ChatNode { say?: Entry; replies: { e: Entry; to: string }[]; end?: { zh: string; en: string } }
/** s1..s10 are stories with several endings, q1..q24 are the short talk of each station. */
export interface Chat { id: string; story: boolean; unit: number; zh: string; en: string; dzh: string; den: string; icon: string; wzh: string; wen: string; nodes: Record<string, ChatNode>; ends: string[] }

/** A show or a learning site elsewhere on the web. t is its own title, where the place that hosts it. */
export interface Watch { kind: 'tv' | 'site'; level: string; url: string; t: string; zh: string; en: string; year?: number; where: string; nzh: string; nen: string }
