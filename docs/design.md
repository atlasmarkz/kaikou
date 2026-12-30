# Kaikou 开口: design and plan

## Intent
A website where a person can pick any of 30+ human languages and learn it from zero, in Chinese or in English,
with nothing to install, no account and no running cost. Deployed publicly on GitHub Pages.

## Goals
- 13 full courses: en ja ko fr de es it pt ru ar th vi zh (zh added so the English interface has it as a target).
- 20+ starter courses that share the first five units of the same curriculum.
- Bilingual interface. Meanings are shown in the interface language, except when it equals the target language.
- Lessons (teach, then practise), spaced review, sounds, grammar, dialogues, word list, one-phrase-in-every-language page.
- Progress in localStorage with export and import. Works offline after the first visit.

## Non-goals
Accounts, cloud sync, live AI chat (tried in the design of round 2, dropped by the user), paid audio, leaderboards.

## Anti-goals
- Marking a right answer wrong (same words in another order, missing accents, romanised typing are handled softly).
- A listening question on a device that has no voice for that language.
- Claiming native-speaker review that did not happen.

## Approaches considered
1. Shared concept curriculum + one plain-text file per language (chosen): meanings are written once in zh and en, every
   language aligns to them by position, a validator checks counts and scripts.
2. Independent course per language: more idiomatic, several times the work, no cross-language page.
3. Runtime generation with an LLM: any language, but needs a key, a backend and money. Rejected by the user.

## Shape
- `content/curriculum.txt`: 24 units x (10 words + 6 sentences) + 8 dialogues x 6 lines, zh | en.
- `content/langs/<code>.txt`: the same slots in the target language, plus sounds and grammar.
- `scripts/build-content.ts`: parse, romanise, validate, write `src/generated/*.json`. Any mismatch fails the build.
- `src/lib`: pure logic (exercise generator, answer checking, scheduling, progress). Unit tested.
- `src/pages`: Home, Course, Lesson, Unit, Review, Sounds, Grammar, Talks, Words, Compare, Me, About.
- Lessons per unit: words 1-5, words 6-10, sentences, checkpoint. Some units add a dialogue stop.
- A locked unit can be reached by passing a jump test.

## Look
Every language brings its own light (redesigned 2026-12-30; the first look was navy station signage and its dark mode was dull).
- Colour: a language supplies only a hue (`hueOf` in `src/lib/theme.ts`). The theme sets lightness and strength in OKLCH, so
  35 colours sit together in light and dark. `--fill` is the bright field with dark ink on it, `--tint` a quiet surface,
  `--line-ink` the colour as text. The whole page takes the hue of the course; on the home page, of the greeting on show.
- Depth: surfaces get lighter as they come forward. No outlines, coloured edges or soft shadows. Only things you pick up
  (answers, word tiles) have a lower edge, and they sink when pressed.
- Shape: the speech bubble, one tight corner. Used for the greeting, language marks, course cards, prompts and lines.
- Yellow is for the next step. On a bright field the button is dark instead.
- Type: rounded and friendly (Google Sans Flex with full roundness, Chiron GoRound for Chinese, Zen Maru Gothic,
  NanumSquare Round, SN Pro), large for whatever is being said.
- The course is still a line with stations. Every text and background pair keeps at least 4.5:1 for every hue.

## Review focus (each has a test)
1. Two concepts with the same word in a language (he/she in Turkish) never appear as competing options.
2. A correct set of words in another order is not punished like a wrong answer.
3. Typing without accents, or in romanisation, is accepted with a note.
4. A corrupt or foreign backup file is refused and leaves current progress untouched.
5. Streak survives "not studied yet today", and day boundaries use local time.

## Order of work
1. Content pipeline and validator. 2. Curriculum. 3. Logic with tests. 4. Interface. 5. Language files.
6. Browser check on desktop, mobile, dark, RTL. 7. Deploy through GitHub Actions and verify the live URL.

## Round 2: conversation first (2026-12-30)
Learning lists of words did not work well enough, so conversation is now the main path and words serve it.
- `content/scenes.txt`: 10 branching stories (3 in starters) and a quick talk for every station; the lines per language are in `@@talk`.
- Every station: opening talk, words, sentences, a dialogue to listen to, a story or a second round of the talk, checkpoint.
- Three levels for the same conversation: follow (read and choose), build (tiles from the meaning), free (listen, then type or speak).
- Off-topic choices and unrecognised answers get "sorry, I did not understand", as a person would say, never a red cross.
- Voices: recordings generated once with VoxCPM2 (Apache-2.0) and served as files; device voices only where there is no recording.
- Watch and listen: local shows and learning sites per language, official sources first.
- Cantonese became the 14th full course (asked for by the user), written in spoken Cantonese with Jyutping.
