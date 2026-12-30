import type { State } from './progress.ts';

/** Hue (0-360) of a hex colour in OKLCH. A language only decides the hue; lightness and strength come from the theme. */
export function hueOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return Math.round(((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360);
}

const HOME = 300; let hue = HOME;
/** Tints the whole page with a language's hue, going round the colour wheel the short way. */
export function setPageHue(color?: string) {
  const to = color ? hueOf(color) : HOME;
  hue += ((((to - hue) % 360) + 540) % 360) - 180;
  document.documentElement.style.setProperty('--page-h', String(hue)); paintBar();
}

const night = () => matchMedia('(prefers-color-scheme: dark)');
export const isDark = (t: State['theme']) => t === 'dark' || (t === 'auto' && night().matches);
/** Browser chrome follows the page ground (same values as --ground in base.css). */
function paintBar() {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? `oklch(0.25 0.048 ${hue})` : `oklch(0.955 0.02 ${hue})`);
}
export function applyTheme(t: State['theme']) { document.documentElement.dataset.theme = isDark(t) ? 'dark' : 'light'; paintBar(); }
export function followSystem(run: () => void) { const q = night(); q.addEventListener('change', run); return () => q.removeEventListener('change', run); }
