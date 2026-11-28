"""Writes the Ghost icon SVGs (assets/expo.icon + scripts/icon/out) from the mark geometry.
Then run `node scripts/icon/render.mjs` to rasterize the PNGs."""
import json, subprocess, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'scripts/icon/out'
OUT.mkdir(exist_ok=True)
plates = json.loads(subprocess.check_output(['python3', str(ROOT / 'scripts/icon/ghost-mark.py')]))

# Light from the top-left: the plates facing it are brightest.
SHADES = ['#f4f6f9', '#c9d1dc', '#a9b3c2', '#bcc5d1', '#dde2e9', '#ffffff']
BG_INNER, BG_OUTER = '#1d2638', '#0a0d14'
EYE = '#7fd4ff'

def path(p):
    return 'M' + ' L'.join(f'{x} {y}' for x, y in p) + ' Z'

def mark(mono=None):
    fill = lambda i: mono or SHADES[i]
    plates_svg = ''.join(f'<path d="{path(p)}" fill="{fill(i)}"/>' for i, p in enumerate(plates))
    if mono:
        eye = (f'<circle cx="512" cy="512" r="132" fill="none" stroke="{mono}" stroke-width="30"/>'
               f'<path d="M512 452 L560 512 L512 572 L464 512 Z" fill="{mono}"/>')
    else:
        eye = ('<circle cx="512" cy="512" r="170" fill="url(#glow)"/>'
               '<circle cx="512" cy="512" r="132" fill="none" stroke="#eef2f7" stroke-width="30"/>'
               f'<path d="M512 452 L560 512 L512 572 L464 512 Z" fill="{EYE}"/>'
               '<path d="M512 488 L530 512 L512 536 L494 512 Z" fill="#ffffff"/>')
    return plates_svg + eye

DEFS = ('<defs>'
        f'<radialGradient id="bg" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="{BG_INNER}"/><stop offset="1" stop-color="{BG_OUTER}"/></radialGradient>'
        f'<radialGradient id="glow"><stop offset="0" stop-color="{EYE}" stop-opacity="0.55"/><stop offset="1" stop-color="{EYE}" stop-opacity="0"/></radialGradient>'
        '</defs>')

def svg(body, scale=1.0, bg=True):
    t = f'translate({512 - 512 * scale} {512 - 512 * scale}) scale({scale})'
    back = '<rect width="1024" height="1024" fill="url(#bg)"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">{DEFS}{back}<g transform="{t}">{body}</g></svg>'

files = {
    'icon.svg': svg(mark(), 0.86),                      # full square icon (iOS/web/favicon/splash)
    'glyph.svg': svg(mark(), 0.86, bg=False),            # mark alone, transparent
    'android-foreground.svg': svg(mark(), 0.6, bg=False),  # inside the adaptive-icon safe zone
    'android-monochrome.svg': svg(mark('#ffffff'), 0.6, bg=False),
    'android-background.svg': svg('', 1.0),
}
for name, s in files.items():
    (OUT / name).write_text(s)
(ROOT / 'assets/expo.icon/Assets/ghost.svg').write_text(files['glyph.svg'])
print(json.dumps(plates))
