// Paste into the page (dev or live). Plays the current session like a learner: guesses, reads the
// feedback, remembers it, and answers correctly when the question returns. Returns a transcript.
SpeechSynthesis.prototype.speak = function (u) { window.__said = u.text; setTimeout(() => u.dispatchEvent(new Event('end')), 5); }; // silent, but remembers what was said
window.student = async (max = 200, slipRate = 0.15) => {
  const wait = (n) => new Promise((r) => setTimeout(r, n)); const $ = (q, r = document) => r.querySelector(q); const $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const know = (window.__know ??= {}); const log = []; const text = (e) => (e?.innerText ?? '').replace(/\s+/g, ' ').trim(); const orig = (e) => { const c = e.cloneNode(true); c.querySelectorAll('rt,small,.roman').forEach((x) => x.remove()); return c.textContent.trim(); };
  const bare = (x) => x.replace(/[\s\p{P}]/gu, '').toLowerCase(); const until = async (f, n = 40) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await wait(25); } return null; };
  for (let s = 0; s < max; s++) {
    await wait(30);
    if ($('.arrive')) { log.push('ARRIVED ' + text($('.arrive'))); return log; }
    const stage = $('.stage'); if (!stage) { log.push('NO STAGE ' + text($('main'))); return log; }
    const ask = text($('.ask')); if ($('.listenbox')) await until(() => window.__said, 14); const key = ask + '|' + text($('.prompt')) + ($('.listenbox') ? window.__said : ''); window.__said = ''; const slip = Math.random() < slipRate; let kind = '?';
    if ($('.match')) { kind = 'match'; const [a, b] = $$('.match > div'); for (const x of $$('button', a)) for (const y of $$('button', b)) { if (x.disabled) break; if (y.disabled) continue; if (x.getAttribute('aria-pressed') !== 'true') x.click(); await wait(12); y.click(); await wait(12); } }
    else if ($('.bank')) { kind = 'build'; const goal = know[key]; let rest = goal && !slip ? goal : null; if (rest) { for (let g = 0; g < 20; g++) { const t = $$('.bank .tile:not(.used)').map((x) => [x, bare(orig(x))]).filter(([, w]) => rest.startsWith(w)).sort((p, q) => q[1].length - p[1].length)[0]; if (!t) break; t[0].click(); rest = rest.slice(t[1].length); await wait(12); } } else for (const t of $$('.bank .tile')) { t.click(); await wait(12); } $('.act .btn').click(); }
    else if ($('.typebox')) { kind = 'type'; const i = $('.typebox input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, (!slip && know[key]) || 'zzz'); i.dispatchEvent(new Event('input', { bubbles: true })); await wait(20); $('.act .btn').click(); }
    else if ($('.options')) { kind = 'choose'; const o = $$('.opt'); const k = know[key]; (o.find((x) => k && !slip && orig(x.lastElementChild) === k) ?? o[Math.floor(Math.random() * o.length)]).click(); await wait(20); const r = $('.opt.right'); if (r) know[key] = orig(r.lastElementChild); }
    else { kind = ask; $('.act .btn').click(); await wait(20); }
    if (kind !== ask) await until(() => $('.foot'), 30);
    else await wait(30);
    if ($('.foot')) { const a = $('.foot-ans .tt'); if (a && kind === 'build') know[key] = bare(orig(a)); if (a && kind === 'type') know[key] = orig(a); log.push(`${kind}: ${text($('.foot-msg'))}`); await until(() => $('.foot .btn')); $('.foot .btn').click(); await until(() => !$('.foot') || $('.arrive')); } else log.push(kind);
  }
  log.push('STOPPED at limit'); return log;
};

/** Fill in the answers for a course (Chinese interface, dev server), to test the paths a good learner takes. */
window.teach = async (code) => {
  const c = await (await import('/src/lib/course.ts')).loadCourse(code); const { gloss } = await import('/src/lib/course.ts'); const k = (window.__know ??= {}); const bare = (x) => x.replace(/[\s\p{P}]/gu, '').toLowerCase();
  for (const e of c.byId.values()) { const t = e.it.t; const g = gloss(e, code, 'zh'); const shown = e.it.r ? `${t} ${e.it.r}` : t; const em = e.e ? e.e + ' ' : '';
    k[`这是什么意思？|${shown}`] = g; k[`选出对应的图|${shown}`] = g; k[`怎么说？|${g}`] = t; k[`听到的是哪一个？|${t}`] = t; k[`拼出这句话|${g}`] = bare(t); k[`听写：拼出听到的句子|${t}`] = bare(t); k[`写出这个词|${em}${g}`] = t; k[`写下听到的词|${g}${t}`] = t; }
};

/** Holds a whole conversation (dev server). Needs a page at #/c/<code>/chat/<id>. path picks the reply at each turn; slip gives a wrong answer first. */
window.converse = async (code, id, level = 'follow', { path = [], slip = 0.2, max = 40 } = {}) => {
  const wait = (n) => new Promise((r) => setTimeout(r, n)); const $ = (q, r = document) => r.querySelector(q); const $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const until = async (f, n = 200) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await wait(25); } return null; };
  Audio.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event('ended')), 5); return Promise.resolve(); };
  const { loadCourse } = await import('/src/lib/course.ts'); const { chatOf } = await import('/src/lib/chat.ts'); const { tokens } = await import('/src/lib/text.ts');
  const c = await loadCourse(code); const chat = chatOf(c, id); let at = 'start'; let turn = 0; const log = [];
  location.hash = '#/'; await wait(60); location.hash = `#/c/${code}/chat/${id}`; await until(() => $('.levels'));
  $$('.levels input')[['follow', 'build', 'free'].indexOf(level)].click(); await wait(20); (await until(() => { const b = $('.scene .btn.wide'); return b && !b.disabled && b; })).click();
  const own = (el) => { const x = el.cloneNode(true); x.querySelectorAll('rt,small,.roman,.read').forEach((y) => y.remove()); return x.textContent.trim(); };
  while (turn < max) {
    const ready = await until(() => $('.the-end') || $('.replies, .bank, .say-row')); if (!ready) { log.push('STUCK at ' + at); return log; }
    if ($('.the-end')) { log.push(`end ${at}`); $('.the-end .btn').click(); const a = await until(() => $('.arrive')); log.push(a ? 'ARRIVED ' + a.innerText.replace(/\s+/g, ' ').slice(0, 160) : 'NO END SCREEN'); return log; }
    const n = chat.nodes[at]; const k = Math.min(path[turn] ?? 0, n.replies.length - 1); const r = n.replies[k]; const wrong = Math.random() < slip; const before = $$('.msg').length; turn++;
    if (level === 'follow') {
      const good = $$('.replies .opt').filter((o) => own($('.target', o)) === r.e.it.t || own($('.target', o)).replace(/\s/g, '') === r.e.it.t.replace(/\s/g, ''));
      if (good.length !== 1) { log.push(`NO MATCH ${at}: ${r.e.it.t} in ${$$('.replies .target').map(own)}`); return log; }
      const bad = $$('.replies .opt').find((o) => !o.disabled && !n.replies.some((x) => x.e.it.t.replace(/\s/g, '') === own($('.target', o)).replace(/\s/g, '')));
      if (wrong && bad) { bad.click(); await until(() => $$('.msg.npc').length && $('.replies .opt:disabled') || $('.lost')); await until(() => $('.replies')); log.push('slip'); if (!$('.lost')) { log.push('NO REACTION'); return log; } const again = await until(() => $$('.replies .opt').find((o) => own($('.target', o)).replace(/\s/g, '') === r.e.it.t.replace(/\s/g, ''))); again.click(); } else good[0].click();
    } else if (level === 'build') {
      if (n.replies.length > 1) { $$('.replies .opt')[k].click(); await until(() => $('.bank')); }
      const put = async (list) => { for (const w of list) { const t = $$('.bank .tile:not(.used)').find((x) => own(x) === w); if (!t) { log.push(`NO TILE ${w} at ${at}`); return false; } t.click(); await wait(15); } return true; };
      const want = tokens(r.e.it); if (wrong && want.length > 1) { await put(want.slice(0, 1)); $('.act .btn').click(); await until(() => $('.hintline')); log.push('slip'); for (const t of $$('.slots .tile')) t.click(); await wait(20); }
      if (!(await put(want))) return log; $('.act .btn').click();
    } else {
      const type = async (v) => { const i = $('.say-row input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); await wait(20); $('.say-row .btn').click(); };
      if (wrong) { await type('zzz qqq'); await until(() => $('.lost')); await until(() => $('.say-row')); log.push('slip'); } await type(r.e.it.t);
    }
    if (!(await until(() => $$('.msg').length > before && !$('.composer .replies, .composer .bank, .composer .say-row') || $('.the-end')))) { log.push(`NO PROGRESS at ${at}`); return log; }
    at = r.to; await until(() => $('.the-end') || !$('.waiting')); await wait(30);
  }
  log.push('STOPPED'); return log;
};
/** One path to every ending of a chat, as lists of reply numbers. */
window.paths = async (code, id) => {
  const c = await (await import('/src/lib/course.ts')).loadCourse(code); const chat = (await import('/src/lib/chat.ts')).chatOf(c, id); const out = {}; const q = [['start', [], new Set()]];
  while (q.length) { const [at, p, been] = q.shift(); const n = chat.nodes[at]; if (n.end) { out[at] ??= p; continue; } if (been.has(at)) continue; n.replies.forEach((r, i) => q.push([r.to, [...p, i], new Set([...been, at])])); }
  return out;
};
