import type { LanguageMeta } from '../../content/languages.ts';
export type Ui = 'zh' | 'en';
/** t: text, r: reading in Latin letters, k: tokens, y: reading per token (Japanese, Chinese, Cantonese) */
export interface Item { t: string; r?: string; k?: string[]; y?: string[] }
export interface Entry { id: string; kind: 'word' | 'sent' | 'line'; it: Item; zh: string; en: string; e?: string; unit: number; who?: string }
export interface LangInfo extends LanguageMeta { stats: { units: number; words: number; sents: number; talks: number; notes: number }; hello: Item }
export interface Unit { n: number; zh: string; en: string; icon: string; words: Entry[]; sents: Entry[] }
export interface Talk { n: number; after: number; zh: string; en: string; dzh: string; den: string; icon: string; lines: Entry[] }
export interface SoundGroup { zh: string; en: string; nzh: string; nen: string; items: { g: string; s: string; ex?: string; zh?: string; en?: string }[] }
export interface Note { u: number; zh: string; en: string; bzh: string; ben: string; ex: (Item & { zh: string; en: string })[] }
export interface Course { meta: LangInfo; units: Unit[]; talks: Talk[]; sounds: SoundGroup[]; grammar: Note[]; byId: Map<string, Entry> }
