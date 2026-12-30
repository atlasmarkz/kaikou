"""Records every line of list.json.gz with VoxCPM2 on a GPU, listens to each take with Whisper and keeps the best one.

Made for a Google Colab T4. It can stop at any moment: finished clips are packed into one zip per
language in the --save folder, and the next run carries on from there.
"""
import argparse, collections, difflib, gzip, json, os, queue, re, subprocess, sys, threading, time, traceback, unicodedata, zipfile
from pathlib import Path
import numpy as np, soundfile as sf

HERE = Path(__file__).parent
ORDER = 'zh yue ja ko fr es de it pt ru ar th vi nl sv nb da fi pl el tr he hi id tl sw'.split()
STYLE = {  # one description per voice; f and g are women, m and n are men
    'f': 'A young woman in her twenties, warm, friendly and natural, clear pronunciation, conversational pace, clean studio recording',
    'g': 'A woman in her forties, calm, kind and natural, slightly lower voice, clear pronunciation, conversational pace, clean studio recording',
    'm': 'A young man in his twenties, relaxed, friendly and natural, clear pronunciation, conversational pace, clean studio recording',
    'n': 'A man in his forties, warm deep voice, polite and natural, clear pronunciation, conversational pace, clean studio recording'}
GOOD = .86
HAN = re.compile(r'[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]')
END = re.compile(r'[.!?。！？؟।…]$')

# ---------------------------------------------------------------- sound
def tidy(a, sr):
    """Cut silence, set an even loudness, soften the ends. Returns nothing when there is no voice in it."""
    if len(a) < sr // 10 or np.abs(a).max() < .04: return a[:0]
    w = sr // 100; n = len(a) // w; e = np.sqrt((a[:n * w].reshape(n, w) ** 2).mean(1) + 1e-12)
    on = np.where(e > max(e.max() * .02, 1e-4))[0]
    a = a[max(0, on[0] * w - int(.05 * sr)):min(len(a), (on[-1] + 1) * w + int(.12 * sr))].copy()
    v = e[on]; v = v[v > v.max() * .2]; a *= .11 / np.sqrt((v ** 2).mean()); pk = np.abs(a).max()
    if pk > .95: a *= .95 / pk
    f = int(.01 * sr); a[:f] *= np.linspace(0, 1, f); f = int(.05 * sr); a[-f:] *= np.linspace(1, 0, f)
    return a

def pieces(a, sr):
    """The parts of a clip that are separated by silence."""
    w = sr // 100; n = len(a) // w; e = np.sqrt((a[:n * w].reshape(n, w) ** 2).mean(1) + 1e-12); on = e > e.max() * .06
    out = []; start = None; quiet = 0
    for i, x in enumerate(on):
        if x: start = i if start is None else start; quiet = 0
        elif start is not None:
            quiet += 1
            if quiet >= 6: out.append((start, i - quiet + 1)); start = None; quiet = 0
    if start is not None: out.append((start, n))
    return [a[max(0, s - 3) * w:(t + 3) * w] for s, t in out if t - s >= 6]

def mp3(a, sr, path):
    tmp = str(path) + '.part'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '48k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', tmp],
                   input=a.astype(np.float32).tobytes(), check=True)
    os.replace(tmp, path)

def expect(t):
    """Seconds a line should take."""
    h = len(HAN.findall(t)); return .45 + h * .21 + len(re.sub(r'[\W_]', '', HAN.sub('', t))) * .075
def fits(a, sr, t): d = len(a) / sr - .17; e = expect(t); return .05 < d < .9 if one(t) else .12 < d < e * 2.1 + .5  # 책 or 역 is over in a moment

# ---------------------------------------------------------------- listening
SIMPLE = str.maketrans(json.loads((HERE / 'hans.json').read_text()))
def letters(s):
    s = unicodedata.normalize('NFD', s.lower().translate(SIMPLE))
    s = ''.join(c for c in s if not unicodedata.combining(c) or 0x0e00 <= ord(c) < 0x0e7f or 0x0900 <= ord(c) < 0x0980 or c in '\u3099\u309a')
    return re.sub(r'[^\w\u0e00-\u0e7f\u0900-\u097f]', '', unicodedata.normalize('NFC', s))
def alike(a, b): return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() if len(a) and len(b) else 0

# Whisper often writes Cantonese speech down as standard Chinese: 邊度 as 哪里. Both sides are put in the same words before they are compared.
CANTO = [(p.translate(SIMPLE), q.translate(SIMPLE)) for p, q in [('幾多錢','多少錢'),('幾多','多少'),('唔好意思','不好意思'),('唔使客氣','不客氣'),('唔使','不用'),('唔該','麻煩'),('唔係','不是'),('對唔住','對不起'),('係咪','是不是'),('有冇','有沒有'),('我哋','我們'),('你哋','你們'),('佢哋','他們'),('呢度','這裡'),('嗰度','那裡'),('嗰邊','那邊'),('邊度','哪裡'),('邊個','誰'),('點樣','怎麼樣'),('點解','為什麼'),('做咩','做什麼'),('呢個','這個'),('呢件','這件'),('呢啲','這些'),('呢間','這間'),('聽日','明天'),('今日','今天'),('尋日','昨天'),('而家','現在'),('朝早','早上'),('夜晚','晚上'),('鍾意','喜歡'),('瞓覺','睡覺'),('冇','沒有'),('唔','不'),('係','是'),('喺','在'),('嘅','的'),('咗','了'),('喇','了'),('咩','什麼'),('佢','他'),('她','他'),('啲','點'),('食','吃'),('飲','喝'),('睇','看'),('畀','給'),('搵','找'),('嚟','來'),('嘢','東西'),('靚','漂亮'),('攰','累'),('嬲','生氣'),('屋企','家'),('呀','啊'),('枱','桌')]]
def standard(t):
    t = letters(t)
    for p, q in CANTO: t = t.replace(p, q)
    return t

_kks = None
def sounds(t, code):
    """How a line is pronounced, so that 输 counts as a correct reading of 书."""
    global _kks
    raw, t = t, letters(t)
    if code == 'zh':
        from pypinyin import lazy_pinyin, Style
        return lazy_pinyin(t, style=Style.TONE3, neutral_tone_with_five=True)
    if code == 'yue':
        import ToJyutping
        return [s for _, j in ToJyutping.get_jyutping_list(raw) for s in (j or '').split()]
    if code == 'ja':
        if _kks is None: import pykakasi; _kks = pykakasi.kakasi()
        return list(''.join(x['hira'] for x in _kks.convert(t)))
    return []
def score(heard, text, code):
    s = alike(letters(heard), letters(text))
    if code == 'yue': s = max(s, alike(standard(heard), standard(text)))
    if s < 1 and code in ('zh', 'yue', 'ja'):
        try:
            a, b = sounds(heard, code), sounds(text, code); s = max(s, alike(a, b))
            if code != 'ja': bare = lambda x: [re.sub(r'\d', '', y) for y in x]; s = max(s, .8 * alike(bare(a), bare(b)))  # right syllable, wrong tone
        except Exception as e:
            if not getattr(score, 'told', 0): score.told = 1; print('pronunciation check is off:', repr(e), flush=True)
    return s

class Ear:
    def __init__(self, size='large-v3-turbo'):
        from faster_whisper import WhisperModel
        self.m = WhisperModel(size, device='cuda', compute_type='float16')
    def lang(self, code): return {'nb': 'no', 'yue': 'yue' if 'yue' in self.m.supported_languages else 'zh'}.get(code, code)
    def words(self, code):
        from faster_whisper.tokenizer import Tokenizer
        return Tokenizer(self.m.hf_tokenizer, True, task='transcribe', language=self.lang(code))
    def listen(self, clips, sr):
        import soxr
        from faster_whisper.audio import pad_or_trim
        f = [self.m.feature_extractor(np.pad(soxr.resample(a, sr, 16000).astype(np.float32), (0, 6400))) for a in clips]
        return self.m.encode(np.stack([pad_or_trim(x) for x in f])), [min(x.shape[-1], 3000) for x in f]
    def __call__(self, clips, sr, code):
        """What is said in each clip."""
        if not clips: return []
        tk = self.words(code); enc, _ = self.listen(clips, sr)
        r = self.m.model.generate(enc, [[*tk.sot_sequence, tk.no_timestamps]] * len(clips), beam_size=3, max_length=110, suppress_blank=True, suppress_tokens=[-1])
        return [tk.decode(x.sequences_ids[0]).strip() for x in r]
    def choose(self, clips, sr, code, words):
        """How well each word fits each clip. One syllable is too short to write down, but not too short for multiple choice."""
        tk = self.words(code); gap = np.zeros(int(.35 * sr), np.float32); T = [tk.encode('，'.join([w] * 3) + '。') for w in words]; out = []
        for i in range(0, len(clips), 8):
            part = clips[i:i + 8]; enc, n = self.listen([np.concatenate([a, gap] * 3) for a in part], sr); col = []
            for t in T:
                r = self.m.model.align(enc, list(tk.sot_sequence), [t] * len(part), n)
                col.append([float(np.log(np.maximum(x.text_token_probs[:len(t)], 1e-9)).mean()) for x in r])
            out.append(np.array(col).T)
        return np.concatenate(out)

# ---------------------------------------------------------------- speaking
class Voice:
    """VoxCPM2, saying many lines at once: each of the rows works on its own line and takes the next one as soon as it is done."""
    def __init__(self, fast=True, rows=16, room=512):
        import torch, voxcpm.model.voxcpm2 as model, voxcpm.modules.minicpm4.model as lm
        import voxcpm.modules.locenc.local_encoder as enc
        from voxcpm import VoxCPM
        enc.rearrange = lambda x, how, b=None: x.flatten(0, 1) if b is None else x.unflatten(0, (b, -1))  # same result; torch.compile cannot follow einops here
        def step(self, hidden_states, position_emb, position_id, kv_cache):  # as in the package, but every row has its own position
            b = hidden_states.size(0); keys, values = kv_cache; at = torch.arange(b, device=hidden_states.device)
            q = self.q_proj(hidden_states).view(b, 1, self.num_heads, self.head_dim).transpose(1, 2)
            k, v = (p(hidden_states).view(b, 1, self.num_key_value_heads, self.head_dim).transpose(1, 2) for p in (self.k_proj, self.v_proj))
            if position_emb is not None: q, k = lm.apply_rotary_pos_emb(q, k, *(p[:, None, None] for p in position_emb))
            keys[at, :, position_id] = k[:, :, 0]; values[at, :, position_id] = v[:, :, 0]
            mask = (torch.arange(keys.size(2), device=q.device)[None] <= position_id[:, None])[:, None, None]
            return self.o_proj(torch.nn.functional.scaled_dot_product_attention(q.contiguous(), keys, values, attn_mask=mask, enable_gqa=True).transpose(1, 2).reshape(b, -1))
        lm.MiniCPMAttention.forward_step = step
        kind = 'bfloat16' if torch.cuda.is_bf16_supported(including_emulation=False) else 'float16'  # a T4 only imitates bfloat16, slowly
        model.pick_runtime_dtype = lambda device, wanted: kind
        with torch.device('cuda'):  # built on the GPU: a small Colab machine has too little memory to build it first and move it later
            t = self.t = VoxCPM.from_pretrained('openbmb/VoxCPM2', load_denoiser=False, optimize=False).tts_model
        self.torch, self.kind, self.sr, self.rows, self.room, self.cache = torch, getattr(torch, kind), t.sample_rate, rows, room, {}
        for part in (t.base_lm, t.residual_lm): part.setup_cache(rows, room, t.device, self.kind)  # every step reads the whole cache; lines are short
        if fast: t.optimize()
        self.run = torch.inference_mode()(self.run)

    def begin(self, row, text, ref):
        """Reads the voice sample and the text of a new line into a row."""
        t, torch = self.t, self.torch; ids = torch.tensor([*t.text_tokenizer(text), t.audio_start_token], dtype=torch.int32); feat = torch.zeros((len(ids), t.patch_size, t.audio_vae.latent_dim)); said = torch.ones(len(ids)); 
        if ref:
            if ref not in self.cache: self.cache[ref] = t._make_ref_prefix(t._encode_wav(ref).cpu(), torch.device('cpu'))
            a, b, c, _ = self.cache[ref]; ids = torch.cat([a, ids]); feat = torch.cat([b, feat]); said = torch.cat([c.float(), said])
        n = len(ids); ids = ids[None].to(t.device).long(); feat = feat[None].to(t.device, self.kind); said = said[None, :, None].to(t.device, self.kind); heard = 1 - said
        f = t.enc_to_lm_proj(getattr(t, '_feat_encoder_raw', t.feat_encoder)(feat)); c = t.config.lm_config
        h, kv = t.base_lm(inputs_embeds=said * t.base_lm.embed_tokens(ids) * (c.scale_emb if c.use_mup else 1.0) + heard * f, is_causal=True)
        h = t.fsq_layer(h) * heard + h * said
        r, kv2 = t.residual_lm(inputs_embeds=t.fusion_concat_proj(torch.cat((h, heard * f), dim=-1)), is_causal=True)
        for part, past in ((t.base_lm, kv), (t.residual_lm, kv2)):
            for i, (k, v) in enumerate(past): part.kv_cache.kv_cache[0, i, row, :, :n] = k[0]; part.kv_cache.kv_cache[1, i, row, :, :n] = v[0]
        return n, h[0, -1], r[0, -1], feat[0, -1]

    def run(self, ask, done, steps=10):
        """ask() gives the next (tag, text, ref), None for not yet, or False when all is finished; done(tag, sound) takes each clip."""
        t, torch = self.t, self.torch; B, d, k = self.rows, t.device, self.kind; H = t.config.lm_config.hidden_size
        lm = torch.zeros(B, H, device=d, dtype=k); res = lm.clone(); cond = torch.zeros(B, t.patch_size, t.audio_vae.latent_dim, device=d, dtype=k); pos = torch.zeros(B, device=d, dtype=torch.long); busy = [None] * B
        while True:
            for i in range(B):
                if busy[i] is None and (j := ask()):
                    n, lm[i], res[i], cond[i] = self.begin(i, j[1], j[2]); pos[i] = n; busy[i] = (j[0], [], min(limit(j[1]) + 8, self.room - n - 1))
            if not any(busy):
                if ask() is False: return
                time.sleep(.02); continue
            now = t.feat_decoder(mu=torch.cat((t.lm_to_dit_proj(lm), t.res_to_dit_proj(res)), dim=-1), patch_size=t.patch_size, cond=cond.transpose(1, 2).contiguous(), n_timesteps=steps, cfg_value=2.0).transpose(1, 2).contiguous()
            stop = t.stop_head(t.stop_actn(t.stop_proj(lm))).argmax(-1).tolist()
            x = t.enc_to_lm_proj(t.feat_encoder(now.unsqueeze(1)))[:, 0].clone()
            lm = t.fsq_layer(t.base_lm.forward_step(x, pos).clone()); res = t.residual_lm.forward_step(t.fusion_concat_proj(torch.cat((lm, x), dim=-1)), pos).clone()
            cond = now.clone(); pos = (pos + 1).clamp(max=self.room - 1)
            for i, b in enumerate(busy):
                if b is None: continue
                b[1].append(now[i].clone())
                if (stop[i] == 1 and len(b[1]) > 3) or len(b[1]) >= b[2]:
                    busy[i] = None; z = torch.cat(b[1]).T[None].float(); done(b[0], t.audio_vae.decode(z).flatten().cpu().numpy())

# ---------------------------------------------------------------- work
plain = lambda s: s.replace('\u0301', '')  # stress marks are for readers
def ended(t): return t if END.search(t) else t + ('。' if HAN.search(t) else '।' if re.search(r'[\u0900-\u097f]', t) else '.')  # without a full stop short words come out silent
def limit(t): return int((expect(t) * 2.4 + 1.5) / .16) + 4
def one(t): return len(letters(t)) == 1 and HAN.search(t) is not None

class Studio:
    def __init__(self, out, save, voice, ear):
        self.out, self.save, self.voice, self.ear = Path(out), Path(save) if save else None, voice, ear
        self.out.mkdir(parents=True, exist_ok=True); self.made = 0; self.t0 = time.time(); self.packed = 0
        if self.save: self.save.mkdir(parents=True, exist_ok=True); [self.unpack(z) for z in sorted(self.save.glob('*.zip'))]
    def unpack(self, z):
        code = z.stem; d = self.out / code
        if d.exists(): return
        try:
            with zipfile.ZipFile(z) as f:
                for n in f.namelist():
                    if re.fullmatch(r'[\w-]+\.(mp3|jsonl|flac|ok)', n): d.mkdir(exist_ok=True); (d / n).write_bytes(f.read(n))
        except zipfile.BadZipFile: print('damaged, starting this one again:', z.name)
    def pack(self, code):
        if not self.save: return
        tmp = self.save / f'{code}.part'
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_STORED) as f:
            for p in sorted((self.out / code).iterdir()):
                if not p.name.endswith('.part'): f.write(p, p.name)
        os.replace(tmp, self.save / f'{code}.zip'); self.packed = time.time()
    def done(self, code):
        d = self.out / code; log = d / 'takes.jsonl'
        return {k for k in (json.loads(l)['key'] for l in log.read_text().splitlines() if l.strip()) if (d / f'{k}.mp3').exists()} if log.exists() else set()

    def work(self, jobs, heard):
        """Speaks (tag, text, ref) jobs while a second thread listens. heard([(tag, sound)]) may return more jobs."""
        todo = collections.deque(jobs); q = queue.Queue(); left = [len(todo)]; lock = threading.Lock()
        def listen():
            while (first := q.get()) is not None:
                got = [first]
                while len(got) < 12:
                    try: g = q.get_nowait()
                    except queue.Empty: break
                    if g is None: q.put(None); break
                    got.append(g)
                try: more = heard(got) or []
                except Exception: traceback.print_exc(); more = []
                with lock: todo.extend(more); left[0] += len(more) - len(got)
        def ask():
            with lock: return todo.popleft() if todo else None if left[0] > 0 else False
        th = threading.Thread(target=listen, daemon=True); th.start()
        try: self.voice.run(ask, lambda tag, a: q.put((tag, a)))
        finally: q.put(None); th.join()

    def refs(self, code, lines, need):
        """Each voice of a language gets one recording that all its lines are modelled on."""
        out = {}; text = {}; best = {}
        for v in need:
            given = HERE / 'ref' / f'{code}_{v}.flac'; p = self.out / code / f'ref_{v}.flac'; out[v] = str(given if given.exists() else p)
            if given.exists() or p.with_suffix('.ok').exists(): continue
            mine = sorted((x for x in lines if x['voice'] == v and len(x['text']) > 8), key=lambda x: -len(x['text']))[1:4] or sorted(lines, key=lambda x: -len(x['text']))[1:4]
            text[v] = ' '.join(ended(plain(x['text'])) for x in mine)
        def heard(got):
            clips = [(v, tidy(a, self.voice.sr)) for v, a in got]; clips = [c for c in clips if len(c[1])]
            for (v, a), h in zip(clips, self.ear([a for _, a in clips], self.voice.sr, code)):
                s = score(h, text[v], code)
                if v not in best or s > best[v][0]: best[v] = (s, a)
        if text: self.work([(v, f'({STYLE[v]}){t}', None) for v, t in text.items() for _ in range(5)], heard)
        for v, (s, a) in best.items():
            p = self.out / code / f'ref_{v}.flac'; sf.write(p, a, self.voice.sr); p.with_suffix('.ok').write_text(f'{s:.2f} {text[v]}'); print(f'  voice {code}_{v}: {s:.2f}', flush=True)
        return out

    def judge(self, code, got):
        """Score, tidied sound and what was heard, for each (line, sound)."""
        sr = self.voice.sr; clips = [tidy(a, sr) for _, a in got]; full = [i for i, a in enumerate(clips) if len(a)]; r = [[0, a, ''] for a in clips]
        for lang in ('yue', 'zh') if code == 'yue' else (code,):  # some Cantonese lines are only caught by the Mandarin setting
            ask = [i for i in full if r[i][0] < GOOD]
            for i, h in zip(ask, self.ear([clips[i] for i in ask], sr, lang)):
                t = plain(got[i][0]['text']); s = score(h, t, code) * (1 if fits(clips[i], sr, t) else .5)
                if s > r[i][0] or not r[i][2]: r[i][0], r[i][2] = s, h
        return r

    def lines(self, code, todo, total):
        best = {}; job = lambda x: (x, ended(plain(x['text'])), x['ref'])
        def heard(got):
            more = []
            for (x, _), (s, a, h) in zip(got, self.judge(code, got)):
                b = best.setdefault(x['key'], [-1, a, h, 0]); b[3] += 1
                if len(a) and s > b[0]: b[:3] = s, a, h
                k = b[3]; tries = 6 if len(letters(x['text'])) <= 2 else 4
                if b[0] >= GOOD or k >= tries or (k > 2 and b[0] >= .75 and (code == 'yue' or re.search(r'\d', b[2]))):
                    if b[0] >= 0: self.keep(x, b[0], b[1], b[2], k, total)
                    else: print('  没有录成:', x['text'], flush=True)
                    del best[x['key']]
                else: more.append(job(x))
            return more
        self.work([job(x) for x in todo], heard)

    def singles(self, code, todo, total):
        """Single characters: said in several ways, cut out, and the clip that is easiest to tell from the other words is kept."""
        lead = {'zh': '请跟我读：', 'yue': '請跟我讀：', 'ja': 'もう一度：', 'ko': '따라 하세요: '}.get(code, ''); sr = self.voice.sr
        ways = ['{0}。{0}。{0}。', lead + '{0}。{0}。', '{0}，{0}，{0}。', '(slow, clear pronunciation){0}。'] * 2; n = max(1, round(len(todo) / 40)); clips = []
        def heard(got):
            for i, a in got:
                p = pieces(a, sr) if len(a) > sr // 5 and np.abs(a).max() > .04 else []; c = tidy(p[-1], sr) if p else a[:0]
                if len(c) and fits(c, sr, plain(todo[i]['text'])): clips.append((i, c))
        self.work([(i, w.format(plain(x['text'])), x['ref']) for i, x in enumerate(todo) for w in ways], heard)
        for g in range(n):
            of = list(range(g, len(todo), n)); words = [plain(todo[i]['text']) for i in of]; mine = [c for c in clips if c[0] % n == g]
            if not mine: continue
            self.voice.torch.cuda.empty_cache()  # Whisper needs the memory now
            M = self.ear.choose([c for _, c in mine], sr, code, words); M = M - M.mean(0)  # Whisper likes some words better than others, whatever it hears
            how = [tuple(sounds(w, code)) or w for w in words]
            for i, k in enumerate(of):
                best = None
                for (m, c), row in zip(mine, M):
                    if m != k: continue
                    others = [v for v, h in zip(row, how) if h != how[i]]; lead_by = row[i] - max(others, default=row[i] - 1); rank = sum(v > row[i] for v in others)
                    if best is None or lead_by > best[0]: best = (lead_by, rank, c, row)
                if best is None: print('  没有录成:', words[i], flush=True); continue
                _, rank, c, row = best; self.keep(todo[k], 1 if rank == 0 else .7 if rank < 3 else .4, c, '选字: ' + ' '.join(words[z] for z in np.argsort(row)[::-1][:4]), len(ways), total)

    def keep(self, x, s, a, heard, takes, total):
        d = self.out / x['code']; mp3(a, self.voice.sr, d / f"{x['key']}.mp3")
        with open(d / 'takes.jsonl', 'a') as f: f.write(json.dumps({'key': x['key'], 'text': x['text'], 'score': round(s, 2), 'heard': heard, 'sec': round(len(a) / self.voice.sr, 2), 'takes': takes}, ensure_ascii=False) + '\n')
        self.made += 1
        if self.made % 20 == 0:
            each = (time.time() - self.t0) / self.made; left = total - self.made
            print(f"{x['code']}  本次已录 {self.made} 句，每句 {each:.1f} 秒，剩 {left} 句，约 {left * each / 3600:.1f} 小时", flush=True)
        if time.time() - self.packed > 240: self.pack(x['code'])

    def language(self, code, lines, total):
        (self.out / code).mkdir(exist_ok=True); have = self.done(code); todo = [x for x in lines if x['key'] not in have]
        if not todo: return
        print(f'== {code}: {len(todo)} 句', flush=True); refs = self.refs(code, lines, sorted({x['voice'] for x in todo}))
        for x in todo: x['ref'] = refs[x['voice']]
        short = [x for x in todo if one(plain(x['text']))]; self.lines(code, [x for x in todo if x not in short], total)
        if short: self.singles(code, short, total)
        self.pack(code); log = [json.loads(l) for l in (self.out / code / 'takes.jsonl').read_text().splitlines()]
        print(f"== {code} 录完，{sum(b['score'] < .6 for b in log)} 句听写得分偏低，{len(lines) - len(self.done(code))} 句没有录成", flush=True)

    def mend(self, code, lines):
        """Lines that scored badly get eight more takes. The old and new ones are compared by multiple choice against other lines of the language."""
        f = self.out / code / 'takes.jsonl'
        if not f.exists(): return
        log = {}; sr = self.voice.sr
        for l in f.read_text().splitlines(): r = json.loads(l); log[r['key']] = r
        text = {x['key']: plain(x['text']) for x in lines}; bad = [x for x in lines if x['key'] in log and log[x['key']]['score'] < .7 and '复核' not in log[x['key']]['heard']]
        if not bad: return
        refs = self.refs(code, lines, sorted({x['voice'] for x in bad}))
        def old(k): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(self.out / code / f'{k}.mp3'), '-f', 'f32le', '-ac', '1', '-ar', str(sr), '-'], capture_output=True, check=True).stdout, np.float32)
        better = 0
        for g in (bad[i:i + 40] for i in range(0, len(bad), 40)):
            size = np.mean([len(text[x['key']]) for x in g]); near = sorted((x for x in lines if x['key'] in log and x not in g and log[x['key']]['score'] >= GOOD), key=lambda x: abs(len(text[x['key']]) - size))[:40]
            clips = [(x['key'], old(x['key']), 0) for x in g + near]; jobs = []
            def heard(got):
                for (x, way), a in got:
                    t = text[x['key']]
                    if way: p = pieces(a, sr) if len(a) > sr // 5 and np.abs(a).max() > .04 else []; c = tidy(p[-1], sr) if p else a[:0]
                    else: c = tidy(a, sr)
                    if len(c) and fits(c, sr, t): clips.append((x['key'], c, 1))
            for x in g:
                t = text[x['key']]; jobs += [((x, one(t)), f'{t}。{t}。{t}。' if one(t) and k % 2 else '(slow, clear pronunciation)' * (k % 4 == 2) + ended(t), refs[x['voice']]) for k in range(8)]
            self.work(jobs, heard); self.voice.torch.cuda.empty_cache()
            keys = [x['key'] for x in g + near]; words = [text[k].rstrip('。？！.?!') for k in keys]; how = [tuple(sounds(w, code)) or letters(w) for w in words]
            M = self.ear.choose([c for _, c, _ in clips], sr, code, words); M = M - M[:len(keys)].mean(0)
            for i, x in enumerate(g):
                mine = []
                for (k, c, new), row in zip(clips, M):
                    if k == x['key']: others = [v for v, h in zip(row, how) if h != how[i]]; mine.append((row[i] - max(others), sum(v > row[i] for v in others), new, c))
                lead, rank, new, c = max(mine, key=lambda m: m[0]); better += rank == 0; r = 1 if rank == 0 else .7 if rank < 3 else .4
                if new: self.keep(x, r, c, f'复核: 第 {rank + 1}', 8, 10 ** 6)
                else:
                    with open(f, 'a') as o: o.write(json.dumps({**log[x['key']], 'score': r, 'heard': f'复核: 第 {rank + 1}'}, ensure_ascii=False) + '\n')
        self.pack(code); print(f'== {code} 复核完，{len(bad)} 句里 {better} 句听得清楚', flush=True)

def check_tools():
    """Fails early and loudly instead of recording for hours with a deaf judge."""
    for heard, text, code in (('输', '书', 'zh'), ('系', '係', 'yue'), ('五號', '五号', 'yue'), ('木', 'き', 'ja')):
        print('读音检查', code, text, sounds(text, code), '正常' if score(heard, text, code) > .7 else f'不正常：{score(heard, text, code):.2f}', flush=True)

def main():
    p = argparse.ArgumentParser(); p.add_argument('--out', default='/content/out'); p.add_argument('--save'); p.add_argument('--mend', action='store_true'); p.add_argument('--slow', action='store_true'); p.add_argument('--limit', type=int, default=0); p.add_argument('--rows', type=int, default=16); p.add_argument('codes', nargs='*')
    o = p.parse_args(); J = json.loads(gzip.decompress((HERE / 'list.json.gz').read_bytes())); codes = o.codes or ORDER
    by = {c: [x for x in J if x['code'] == c][:o.limit or None] for c in codes}
    print('正在下载并载入模型，第一次要几分钟……', flush=True)
    check_tools()
    try: voice = Voice(fast=not o.slow, rows=o.rows)
    except Exception:
        if o.slow: raise
        traceback.print_exc(); print('加速方式不可用，换普通方式', flush=True); os.execv(sys.executable, [sys.executable, '-u', *sys.argv, '--slow'])  # a fresh start, so no second model fills the GPU
    ear = Ear(); s = Studio(o.out, o.save, voice, ear); total = sum(sum(x['key'] not in s.done(c) for x in by[c]) for c in codes)
    print(f'还有 {total} 句要录', flush=True); s.t0 = time.time()
    if not o.mend:
        for c in codes: s.language(c, by[c], total)
    for c in codes: s.mend(c, by[c])
    print('全部录完了。', flush=True)
if __name__ == '__main__': main()
