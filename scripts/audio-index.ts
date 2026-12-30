// Lists the languages that have recordings in public/audio and the texts still without one: { fr: ["key", …] }
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { languages } from '../content/languages.ts';
import { voiceList } from './voice-list.ts';

const root = new URL('..', import.meta.url).pathname; const out: Record<string, string[]> = {};
let clips = 0;
for (const { code } of languages) {
  const dir = root + `public/audio/${code}`; if (!existsSync(dir)) continue;
  const have = new Set(readdirSync(dir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)));
  const want = voiceList(code).map((x) => x.key);
  if (!have.size) continue;
  const missing = want.filter((k) => !have.has(k));
  // two voices in one conversation sound wrong, so a language joins once nearly everything is recorded
  if (missing.length > want.length * 0.03) { console.log(`${code}: ${want.length - missing.length} of ${want.length} recorded, not used yet`); continue; }
  out[code] = missing; clips += want.length - missing.length;
}
writeFileSync(root + 'src/generated/audio.json', JSON.stringify(out));
console.log(`recordings: ${clips} in ${Object.keys(out).length} languages, ${Object.values(out).flat().length} texts without one`);
