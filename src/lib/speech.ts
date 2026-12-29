import { useEffect, useState } from 'react';
import { get } from './store.ts';
import { plain } from './text.ts';
import { lang } from './course.ts';

const ALT: Record<string, string[]> = { nb: ['nb', 'no'], tl: ['fil', 'tl'], he: ['he', 'iw'], id: ['id', 'in'], yue: ['yue', 'zh-hk'], zh: ['zh-cn', 'cmn', 'zh-tw', 'zh'] };
// macOS novelty and low-quality voices
const ODD = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;
const tagOf = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');

export function pickVoice(code: string, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const want = lang(code)?.tag.toLowerCase() ?? code;
  const prefixes = ALT[code] ?? [code];
  const fits = voices.filter((v) => { const t = tagOf(v); if (code === 'zh' && /hk|yue/.test(t)) return false; return prefixes.some((p) => t === p || t.startsWith(p + '-')); });
  const score = (v: SpeechSynthesisVoice) => (tagOf(v) === want ? 4 : 0) + (ODD.test(v.name) ? -8 : 0) + (/premium|enhanced|natural|google|siri/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0);
  return fits.sort((a, b) => score(b) - score(a))[0] ?? null;
}
const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;

/** true or false once voices are known, undefined while the browser is still loading them */
export function useVoice(code: string): boolean | undefined {
  const read = () => { const vs = synth?.getVoices() ?? []; return synth && !vs.length ? undefined : !!pickVoice(code, vs); };
  const [has, setHas] = useState<boolean | undefined>(read);
  useEffect(() => {
    setHas(read());
    const on = () => setHas(read());
    synth?.addEventListener?.('voiceschanged', on);
    const late = setTimeout(() => setHas(!!pickVoice(code, synth?.getVoices() ?? [])), 1500);
    return () => { synth?.removeEventListener?.('voiceschanged', on); clearTimeout(late); };
  }, [code]);
  return has;
}

export function speak(text: string, code: string, slow = false, onEnd?: () => void): boolean {
  if (!synth) return false;
  const voice = pickVoice(code, synth.getVoices());
  if (!voice) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(plain(text, code));
  u.voice = voice; u.lang = voice.lang; u.rate = get().rate * (slow ? 0.6 : 1);
  if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
  synth.speak(u);
  return true;
}
export const hush = () => synth?.cancel();

interface Rec { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
const RecCtor = typeof window !== 'undefined' ? ((window as never as Record<string, new () => Rec>).SpeechRecognition ?? (window as never as Record<string, new () => Rec>).webkitSpeechRecognition) : undefined;
export const canListen = !!RecCtor;
export function listen(code: string): { result: Promise<string[]>; stop: () => void } {
  const r = new RecCtor!();
  r.lang = lang(code)?.tag ?? code; r.interimResults = false; r.maxAlternatives = 5;
  const result = new Promise<string[]>((ok, no) => {
    let got: string[] | null = null;
    r.onresult = (e) => { got = Array.from(e.results[0]).map((a) => a.transcript); };
    r.onerror = (e) => no(new Error(e.error));
    r.onend = () => (got ? ok(got) : no(new Error('no-speech')));
  });
  hush(); r.start();
  return { result, stop: () => r.abort() };
}

let ctx: AudioContext | undefined;
export function chime(kind: 'right' | 'wrong' | 'done') {
  if (!get().sfx || typeof AudioContext === 'undefined') return;
  try {
    ctx ??= new AudioContext();
    const seq = { right: [660, 880], wrong: [220, 185], done: [523, 659, 784, 1047] }[kind];
    seq.forEach((f, i) => {
      const o = ctx!.createOscillator(); const g = ctx!.createGain(); const at = ctx!.currentTime + i * 0.09;
      o.frequency.value = f; o.type = kind === 'wrong' ? 'triangle' : 'sine';
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.09, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.connect(g).connect(ctx!.destination); o.start(at); o.stop(at + 0.25);
    });
  } catch { /* no audio device */ }
}
