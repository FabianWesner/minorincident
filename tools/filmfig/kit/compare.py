"""Two builds of one figure under the same light and camera: python3 kit/compare.py DIR (pictures of shots.mts in DIR/today and DIR/shots) -> compare-body.jpg, compare-head.jpg if there is a `today`, and sheet.jpg"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
O = Path(sys.argv[2 if sys.argv[1] == '--before' else 1]); font = ImageFont.truetype('/System/Library/Fonts/Helvetica.ttc', 34)


def view(d, k): return Image.open(sorted((O / d).glob(f'*-studio-{k}.png'))[0]).convert('RGB')


def grid(rows, h, out):
    R = [[i.resize((round(i.width * h / i.height), h)) for i in r] for r in rows]; W = Image.new('RGB', (sum(i.width for i in R[0]), h * len(R)))
    for y, (r, n) in enumerate(zip(R, ('today', 'new'))):
        x = 0
        for i in r: W.paste(i, (x, y * h)); x += i.width
        ImageDraw.Draw(W).text((16, y * h + 12), n, fill='white', font=font)
    W.save(O / out, quality=90); print(O / out)


if sys.argv[1] == '--before':                    # one rebuild (kit/rebuild.sh): a row per figure, the game's camera, whole and near, each before and after
    rows = []
    for n in sys.argv[4:]:
        a = O / 'old' / n; stays = (O / 'new' / n / 'shots').exists(); b = (O / 'new' if stays else Path(sys.argv[3])) / n / 'shots'
        if not a.exists() or not b.exists(): continue
        r = [Image.open(d / f'{n}-{k}.png').convert('RGB') for k in ('day-gameclose', 'studio-front34', 'studio-portrait') for d in (a, b)]; r[:2] = [i.crop((75, 45, 445, 415)) for i in r[:2]]; r = [i if i.height == 520 else i.resize((round(i.width * 520 / i.height), 520), Image.LANCZOS) for i in r]; x = 0
        W = Image.new('RGB', (sum(i.width for i in r), 520))
        for i, w in zip(r, ('before', 'after') * 3): W.paste(i, (x, 0)); ImageDraw.Draw(W).text((x + 12, 8), f'{n} {w}' if x == 0 else 'NOT taken: a check failed' if stays and w == 'after' and i is r[1] else w, fill='white', font=font, stroke_width=2, stroke_fill='black'); x += i.width
        rows.append(W)
    if not rows: sys.exit('no figure was replaced')
    W = Image.new('RGB', (max(r.width for r in rows), 520 * len(rows))); [W.paste(r, (0, 520 * y)) for y, r in enumerate(rows)]; W.save(O / 'sheet.jpg', quality=88); print(O / 'sheet.jpg'); sys.exit()
if (O / 'today').exists():
    grid([[view(d, k) for k in ('front34', 'side', 'back')] for d in ('today', 'shots')], 1000, 'compare-body.jpg')
    grid([[view(d, 'portrait')] for d in ('today', 'shots')], 960, 'compare-head.jpg')
R = [view('shots', k) for k in ('front34', 'side', 'back', 'portrait')]; R = [i.resize((round(i.width * 900 / i.height), 900)) for i in R]; W = Image.new('RGB', (sum(i.width for i in R), 900)); x = 0
for i in R: W.paste(i, (x, 0)); x += i.width
m = O / 'moves.jpg'
if m.exists() and m.stat().st_mtime > (O / f'{O.name}.glb').stat().st_mtime:          # walk, blow and fall below it
    m = Image.open(m).convert('RGB'); m = m.resize((W.width, round(m.height * W.width / m.width)), Image.LANCZOS); V = Image.new('RGB', (W.width, W.height + m.height)); V.paste(W, (0, 0)); V.paste(m, (0, W.height)); W = V
m = O / 'light.jpg'
if m.exists() and m.stat().st_mtime > (O / f'{O.name}.glb').stat().st_mtime:          # and the light bodies, which nobody sees otherwise (kit/light_check.py row)
    m = Image.open(m).convert('RGB'); m = m.resize((W.width, round(m.height * W.width / m.width)), Image.LANCZOS); V = Image.new('RGB', (W.width, W.height + m.height)); V.paste(W, (0, 0)); V.paste(m, (0, W.height)); W = V
ImageDraw.Draw(W).text((16, 12), O.name, fill='white', font=font); W.save(O / 'sheet.jpg', quality=88); print(O / 'sheet.jpg')
