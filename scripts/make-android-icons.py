"""Generates the Android launcher icons from the same drawing as the web icons (make-icons.py),
with no dependencies. Run from the repo root after `npx cap add android`:

    python3 scripts/make-android-icons.py

- legacy icons (ic_launcher, ic_launcher_round): the full icon at 48 dp per density;
- adaptive icon foreground: 108 dp with the art shrunk into the 66 dp safe zone, so no launcher
  mask (circle, squircle, teardrop) crops the ring.
"""
import os

SRC = os.path.join(os.path.dirname(__file__), 'make-icons.py')
code = open(SRC).read()
# reuse render(); drop the web-icon writing loop at the end
code = code[: code.index('for name, size in')]
code = code.replace('sc = S / 512', 'sc = S / 512 * ART').replace('for k in (0.34, 0.45):', 'for k in (0.34 * ART, 0.45 * ART):')
assert 'S / 512 * ART' in code and '0.34 * ART' in code, 'make-icons.py changed: update this script'

RES = 'android/app/src/main/res'
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def render(size, art):
    env = {'ART': art}
    exec(code, env)
    return env['render'](size)


for d, k in DENSITIES.items():
    out = os.path.join(RES, f'mipmap-{d}')
    os.makedirs(out, exist_ok=True)
    legacy = render(round(48 * k), 1.0)
    for name in ('ic_launcher.png', 'ic_launcher_round.png'):
        open(os.path.join(out, name), 'wb').write(legacy)
    open(os.path.join(out, 'ic_launcher_foreground.png'), 'wb').write(render(round(108 * k), 0.62))
    print('wrote', out)

# the adaptive icon's background layer: the icon's own dark void colour
open(os.path.join(RES, 'values', 'ic_launcher_background.xml'), 'w').write(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#05070D</color>\n</resources>\n'
)
print('wrote values/ic_launcher_background.xml')
