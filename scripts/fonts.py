"""Cut the site's fonts down to the characters it uses and write src/styles/fonts.css.

Run by hand after adding content (tests/logic.test.ts fails when a character is missing):
    pip install fonttools brotli
    python scripts/fonts.py <folder whose node_modules holds the full fonts>
The full fonts, all under the SIL Open Font License: @fontsource-variable/google-sans-flex, @fontsource-variable/sn-pro,
@expo-google-fonts/{chiron-goround-tc,zen-maru-gothic,m-plus-rounded-1c}, @fontpkg/chill-round-f, @kfonts/nanum-square-round.
"""
import glob, os, shutil, sys
from fontTools import subset
from fontTools.ttLib import TTFont

SRC = os.path.join(sys.argv[1], 'node_modules')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src/assets/fonts')
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)

def read(*globs):
    return {ord(c) for g in globs for p in glob.glob(os.path.join(ROOT, g), recursive=True) for c in open(p, encoding='utf8').read()}
han = lambda s: {c for c in s if 0x3400 <= c <= 0x9FFF}
between = lambda a, b: set(range(a, b + 1))
site = read('src/**/*.ts*', 'content/**/*.t*')
ja = read('content/langs/ja.txt')
PUNCT = {ord(c) for c in '，。、？！；：（）《》「」『』【】｜～'}

LIGHT, HEAVY = '1 549', '550 1000'
css = ['/* Written by scripts/fonts.py. Do not edit. */']
def ranges(s):
    s = sorted(s); out = []; i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and s[j + 1] == s[j] + 1: j += 1
        out.append(f'U+{s[i]:X}' + (f'-{s[j]:X}' if j > i else '')); i = j + 1
    return ','.join(out)
def face(family, src, name, chars, weight):
    font = TTFont(os.path.join(SRC, src)); chars = chars & set(font.getBestCmap())
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'mark', 'mkmk', 'ccmp', 'liga', 'locl', 'calt']; o.hinting = False; o.notdef_outline = True
    s = subset.Subsetter(o); s.populate(unicodes=chars); s.subset(font)
    path = os.path.join(OUT, name + '.woff2'); subset.save_font(font, path, o)
    # browsers choose by weight range before they look at characters, so all faces of a family use the same two ranges
    for rng in ([weight] if weight in (LIGHT, HEAVY) else [LIGHT, HEAVY]):
        css.append(f"@font-face {{ font-family: '{family}'; font-weight: {rng}; font-display: swap; src: url(../assets/fonts/{name}.woff2) format('woff2'); unicode-range: {ranges(chars)}; }}")
    print(f'{name:22}{len(chars):6} characters {os.path.getsize(path) // 1024:6} KB')

R = 'Kaikou Round'
LATIN = between(0x20, 0x24F) | between(0x300, 0x33F) | between(0x1E00, 0x1EFF) | between(0x2000, 0x206F) | {0x20AC, 0x2122, 0x2212, 0x2BC}
flex = '@fontsource-variable/google-sans-flex/files/google-sans-flex-{}-rond-normal.woff2'; sn = '@fontsource-variable/sn-pro/files/sn-pro-{}-wght-normal.woff2'
base = set(TTFont(os.path.join(SRC, flex.format('latin'))).getBestCmap())
face(R, flex.format('vietnamese'), 'latin-vi', LATIN - base, None)
face(R, flex.format('latin-ext'), 'latin-ext', LATIN - base, None)
face(R, flex.format('latin'), 'latin', LATIN, None)
face(R, sn.format('cyrillic'), 'cyrillic', between(0x400, 0x45F) | {0x301, 0x490, 0x491}, None)
face(R, sn.format('cyrillic-ext'), 'cyrillic-ext', between(0x460, 0x52F), None)
MP = '@expo-google-fonts/m-plus-rounded-1c/{0}/MPLUSRounded1c_{0}.ttf'; CH = '@expo-google-fonts/chiron-goround-tc/{0}/ChironGoRoundTC_{0}.ttf'
for w, tag, rng in ((400, '400Regular', LIGHT), (700, '700Bold', HEAVY)):
    face(R, MP.format('500Medium' if w == 400 else '800ExtraBold'), f'greek-hebrew-{w}', between(0x370, 0x3FF) | between(0x590, 0x5FF), rng)
    face(R, CH.format(tag), f'zh-{w}', han(site), rng)
face(R, '@fontpkg/chill-round-f/ChillRoundF.ttf', 'zh-punct', PUNCT, None)
for w, tag, rng in ((500, '500Medium', LIGHT), (700, '700Bold', HEAVY)):
    face('Kaikou JA', f'@expo-google-fonts/zen-maru-gothic/{tag}/ZenMaruGothic_{tag}.ttf', f'ja-{w}', han(ja) | between(0x3000, 0x30FF) | {ord(c) for c in '？！'}, rng)
for w, tag, rng in ((400, 'R', LIGHT), (700, 'B', HEAVY)):
    face('Kaikou KO', f'@kfonts/nanum-square-round/NanumSquareRound{tag}.woff2', f'ko-{w}', between(0x20, 0x7E) | between(0x3131, 0x3163) | between(0xAC00, 0xD7A3), rng)
face('Kaikou Read', MP.format('500Medium'), 'read', between(0x20, 0x36F) | between(0x1E00, 0x1EFF) | between(0x2000, 0x206F), None)
open(os.path.join(ROOT, 'src/styles/fonts.css'), 'w').write('\n'.join(css) + '\n')
