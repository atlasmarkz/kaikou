"""Records every line of list.json.gz with VoxCPM2 on a GPU, listens to each take with Whisper and keeps the best one.

Made for Google Colab (see kaikou_voices.ipynb). It can stop at any moment: finished clips are packed into one zip per
language in the --save folder, and the next run carries on from there.
"""
import argparse, difflib, gzip, json, os, queue, re, subprocess, sys, threading, time, traceback, unicodedata, zipfile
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
    if len(a) < sr // 5 or np.abs(a).max() < .04: return a[:0]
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
    return [a[max(0, s - 3) * w:(t + 3) * w] for s, t in out if t - s >= 8]

def mp3(a, sr, path):
    tmp = str(path) + '.part'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '48k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', tmp],
                   input=a.astype(np.float32).tobytes(), check=True)
    os.replace(tmp, path)

def expect(t):
    """Seconds a line should take."""
    h = len(HAN.findall(t)); return .45 + h * .21 + len(re.sub(r'[\W_]', '', HAN.sub('', t))) * .075
def fits(a, sr, t): d = len(a) / sr - .17; e = expect(t); return .12 < d < (.8 if one(t) else e * 2.1 + .5)

# ---------------------------------------------------------------- listening
SIMPLE = str.maketrans(json.loads((HERE / 'hans.json').read_text()))
def letters(s):
    s = unicodedata.normalize('NFD', s.lower().translate(SIMPLE))
    s = ''.join(c for c in s if not unicodedata.combining(c) or 0x0e00 <= ord(c) < 0x0e7f or 0x0900 <= ord(c) < 0x0980 or c in '\u3099\u309a')
    return re.sub(r'[^\w\u0e00-\u0e7f\u0900-\u097f]', '', unicodedata.normalize('NFC', s))
def alike(a, b): return difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() if len(a) and len(b) else 0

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
        try: self.m = WhisperModel(size, device='cuda', compute_type='int8_float16')
        except Exception as e: print('Whisper runs on the processor:', repr(e), flush=True); self.m = WhisperModel('small', device='cpu', compute_type='int8')
    def __call__(self, a, sr, code):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-f', 'f32le', '-ar', '16000', '-af', 'apad=pad_dur=0.4', '-'], input=a.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
        lang = {'nb': 'no', 'yue': 'yue' if 'yue' in self.m.supported_languages else 'zh'}.get(code, code)
        seg, _ = self.m.transcribe(np.frombuffer(raw, np.float32), language=lang, beam_size=3, condition_on_previous_text=False, without_timestamps=True, max_new_tokens=80, temperature=0)
        return ''.join(s.text for s in seg).strip()

# ---------------------------------------------------------------- speaking
class Voice:
    """VoxCPM2 through its own package."""
    def __init__(self, fast=True):
        import torch
        from voxcpm import VoxCPM
        self.torch = torch
        self.m = VoxCPM.from_pretrained('openbmb/VoxCPM2', load_denoiser=False, optimize=fast)
        self.sr = self.m.tts_model.sample_rate; self.cache = {}
    def __call__(self, text, seed, steps, most, ref=None, style=None):
        t = self.m.tts_model; cache = None
        if ref:
            if ref not in self.cache: self.cache[ref] = t.build_prompt_cache(prompt_text=None, prompt_wav_path=None, reference_wav_path=ref)
            cache = self.cache[ref]
        with self.torch.inference_mode():
            wav, _, _ = t.generate_with_prompt_cache(target_text=f'({style}){text}' if style else text, prompt_cache=cache, min_len=2, max_len=most, inference_timesteps=steps, cfg_value=2.0, seed=seed)
        return wav.squeeze().float().cpu().numpy()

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

    def ref(self, code, v, lines):
        """Each voice of a language gets one recording that all its lines are modelled on."""
        given = HERE / 'ref' / f'{code}_{v}.flac'
        if given.exists(): return str(given)
        p = self.out / code / f'ref_{v}.flac'; ok = p.with_suffix('.ok')
        if ok.exists(): return str(p)
        mine = sorted((x for x in lines if x['voice'] == v and len(x['text']) > 8), key=lambda x: -len(x['text']))[1:4] or sorted(lines, key=lambda x: -len(x['text']))[1:4]
        text = ' '.join(ended(plain(x['text'])) for x in mine); best = (-1, None)
        for seed in range(1, 7):
            a = tidy(self.voice(text, seed * 7 + ord(v), 10, limit(text), style=STYLE[v]), self.voice.sr)
            if not len(a): continue
            s = score(self.ear(a, self.voice.sr, code), text, code)
            if s > best[0]: best = (s, a)
            if s > .93: break
        sf.write(p, best[1], self.voice.sr); ok.write_text(f'{best[0]:.2f} {text}'); print(f'  voice {code}_{v}: {best[0]:.2f}', flush=True)
        return str(p)

    def take(self, x, k):
        """Take number k of a line, and what it should be heard as. A single character is said three times and cut out."""
        t = plain(x['text']); steps = 8 if k < 2 else 10; seed = k * 101 + 3
        if one(t) and k % 3 != 2:
            sep = '，' if x['code'] in ('zh', 'yue') else '、' if x['code'] == 'ja' else ', '; say = sep.join([t] * 3)
            return self.voice(ended(say), seed, steps, limit(say) + 8, ref=x['ref']), t * 3
        return self.voice(ended(t), seed, steps, limit(t), ref=x['ref']), t
    def judge(self, x, a, said):
        sr = self.voice.sr; t = plain(x['text']); whole = tidy(a, sr)
        if not len(whole): return 0, whole, ''
        heard = self.ear(whole, sr, x['code']); s = score(heard, said, x['code']); clip = whole
        if said != t:
            p = pieces(a, sr)
            if len(p) != 3: return 0, whole[:0], heard
            clip = tidy(p[-1], sr)
        return (s if fits(clip, sr, t) else s * .5) if len(clip) else 0, clip, heard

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
        print(f'== {code}: {len(todo)} 句', flush=True)
        refs = {v: self.ref(code, v, lines) for v in sorted({x['voice'] for x in todo})}
        for x in todo: x['ref'] = refs[x['voice']]
        q = queue.Queue(4); again = []
        def listen():  # checks one clip while the next is being made
            while (j := q.get()) is not None:
                x, a, said = j
                try:
                    s, clip, heard = self.judge(x, a, said)
                    if s >= GOOD: self.keep(x, s, clip, heard, 1, total)
                    else: again.append((x, s, clip, heard))
                except Exception: traceback.print_exc(); again.append((x, 0, a[:0], ''))
        th = threading.Thread(target=listen); th.start()
        try:
            for x in todo: q.put((x, *self.take(x, 0)))
        finally: q.put(None); th.join()
        failed = 0
        for x, s, clip, heard in again:
            best = (s, clip, heard); tries = 7 if len(letters(x['text'])) <= 2 else 4; k = 0
            for k in range(1, tries):
                r = self.judge(x, *self.take(x, k))
                if len(r[1]) and (r[0] > best[0] or not len(best[1])): best = r
                if best[0] >= GOOD or (k > 1 and best[0] >= .75 and re.search(r'\d', best[2])): break
            if len(best[1]): self.keep(x, *best, k + 1, total)
            else: failed += 1; print('  没有录成:', x['text'], flush=True)
        self.pack(code); bad = [json.loads(l) for l in (self.out / code / 'takes.jsonl').read_text().splitlines()]
        print(f"== {code} 录完，{sum(b['score'] < .6 for b in bad)} 句听写得分偏低，{failed} 句没有录成", flush=True)

def check_tools():
    """Fails early and loudly instead of recording for hours with a deaf judge."""
    for heard, text, code in (('输', '书', 'zh'), ('系', '係', 'yue'), ('五號', '五号', 'yue'), ('木', 'き', 'ja')):
        print('读音检查', code, text, sounds(text, code), '正常' if score(heard, text, code) > .7 else f'不正常：{score(heard, text, code):.2f}', flush=True)

def main():
    p = argparse.ArgumentParser(); p.add_argument('--out', default='/content/out'); p.add_argument('--save'); p.add_argument('--slow', action='store_true'); p.add_argument('--limit', type=int, default=0); p.add_argument('codes', nargs='*')
    o = p.parse_args(); J = json.loads(gzip.decompress((HERE / 'list.json.gz').read_bytes())); codes = o.codes or ORDER
    by = {c: [x for x in J if x['code'] == c][:o.limit or None] for c in codes}
    print('正在下载并载入模型，第一次要几分钟……', flush=True)
    check_tools(); ear = Ear()
    try: voice = Voice(fast=not o.slow)
    except Exception: traceback.print_exc(); print('加速方式不可用，换普通方式', flush=True); voice = Voice(fast=False)
    s = Studio(o.out, o.save, voice, ear); total = sum(sum(x['key'] not in s.done(c) for x in by[c]) for c in codes)
    print(f'还有 {total} 句要录', flush=True); s.t0 = time.time()
    for c in codes: s.language(c, by[c], total)
    print('全部录完了。', flush=True)
if __name__ == '__main__': main()
