#!/usr/bin/env python3
"""
Prepares the kitchen's art for the package (assets/), from the pictures as
they were generated (an image model, see NOTICE):

  fondo/base.png, noche.png, cerrado.png   the kitchen at lunch, at dinner and
                                           closed at night (3061×1312)
  gente/a.png … d.png                      16 cooks × 7 poses (4 rows a sheet)
  gente/staff.png                          the head chef (you) and the waiter,
                                           7 poses each

What it writes:
  assets/kitchen-day.png, -evening.png, -closed.png   1920×462 (the band
                                     y 302–1038), Lanczos, 256 colours
  assets/window.png                  where the street window's sky shows
  assets/cook-00.png … cook-15.png   each cook's seven poses, at the size they
                                     have on a 1920-wide bar (one file each:
                                     only the cooks on duty are decoded)
  assets/chef.png, assets/waiter.png
  assets/art.json                    where each of those is, and each head

  python3 -I scripts/prepare-art.py <art folder>

Needs Pillow and NumPy. Run it again only when the art changes.
"""
import json, os, statistics, sys
from PIL import Image
import numpy as np

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
os.makedirs(OUT, exist_ok=True)
W, H = 1920, 462
BAND = (0, 302, 3061, 1038)
# A cook standing, feet to the top of the hair, on the 1920-wide picture.
STAND = 176
meta = {'width': W, 'height': H, 'kitchens': {}, 'cooks': [], 'chef': None, 'waiter': None}


def band(path, mode='RGB'):
    return Image.open(path).convert(mode).crop(BAND).resize((W, H), Image.LANCZOS)


def palette(im, colors=256):
    try:
        return im.quantize(colors, method=Image.Quantize.LIBIMAGEQUANT, dither=Image.Dither.FLOYDSTEINBERG)
    except Exception:
        return im.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)


for name, out in (('base', 'day'), ('noche', 'evening'), ('cerrado', 'closed')):
    im = band(os.path.join(SRC, 'fondo', f'{name}.png'))
    palette(im).save(os.path.join(OUT, f'kitchen-{out}.png'), optimize=True)
    a = np.asarray(im)
    meta['kitchens'][out] = {'band': ['#%02x%02x%02x' % tuple(int(v) for v in a[:4].reshape(-1, 3).mean(0)), '#%02x%02x%02x' % tuple(int(v) for v in a[-4:].reshape(-1, 3).mean(0))]}

# The street window of the dining room: its sky (light and blue) in the day picture.
day = np.asarray(band(os.path.join(SRC, 'fondo', 'base.png'))).astype(int)
r, g, b = day[..., 0], day[..., 1], day[..., 2]
sky = (b > r + 12) & (b + g + r > 420)
win = np.zeros_like(sky)
win[95:340, 1745:1920] = sky[95:340, 1745:1920]
ys, xs = np.nonzero(win)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
m = Image.fromarray((win[y0:y1, x0:x1] * 255).astype('uint8'))
Image.merge('LA', (Image.new('L', m.size, 255), m)).save(os.path.join(OUT, 'window.png'), optimize=True)
meta['window'] = {'x': int(x0), 'y': int(y0), 'w': int(x1 - x0), 'h': int(y1 - y0)}


def runs(occupied, gap):
    """Spans of True separated by at least `gap` False."""
    spans, start, last = [], None, None
    for i, v in enumerate(occupied):
        if v:
            if start is None:
                start = i
            elif i - last > gap:
                spans.append((start, last + 1))
                start = i
            last = i
    if start is not None:
        spans.append((start, last + 1))
    return spans


def cells(sheet, rows, cols):
    """The figures of a sheet, row by row: split where nothing is painted."""
    a = np.asarray(sheet)[..., 3] > 24
    bands = runs(a.any(axis=1), 12)
    bands = sorted(sorted(bands, key=lambda s: s[1] - s[0], reverse=True)[:rows])
    assert len(bands) == rows, (len(bands), rows)
    out = []
    for y0, y1 in bands:
        segs = runs(a[y0:y1].any(axis=0), 10)
        while len(segs) > cols:
            # Merge the narrowest piece (a crumb in the air) into its nearest neighbour.
            i = min(range(len(segs)), key=lambda k: segs[k][1] - segs[k][0])
            j = i - 1 if i == len(segs) - 1 or (i > 0 and segs[i][0] - segs[i - 1][1] < segs[i + 1][0] - segs[i][1]) else i + 1
            lo, hi = min(i, j), max(i, j)
            segs[lo:hi + 1] = [(segs[lo][0], segs[hi][1])]
        assert len(segs) == cols, (len(segs), cols)
        row = []
        for x0, x1 in segs:
            c = sheet.crop((x0, y0, x1, y1))
            row.append(c.crop(c.getbbox()))
        out.append(row)
    return out


def head(sprite):
    """Where the top of the head is (x of its middle, from the left) and how wide it is a little lower."""
    a = np.asarray(sprite)[..., 3] > 96
    ys = np.flatnonzero(a.any(axis=1))
    top = ys[0]
    xs = np.flatnonzero(a[top:top + 4].any(axis=0))
    probe = min(a.shape[0] - 1, top + max(3, int(sprite.height * 0.07)))
    wx = np.flatnonzero(a[probe])
    # The widest run around the head's middle at that height.
    mid = int(xs.mean())
    left = mid
    while left > 0 and a[probe, left - 1]:
        left -= 1
    right = mid
    while right < a.shape[1] - 1 and a[probe, right + 1]:
        right += 1
    if not a[probe, mid] and len(wx):
        left, right = wx.min(), wx.max()
    return {'x': int((left + right) / 2), 'w': int(right - left + 1)}


def pack(sprites, name):
    """One row of poses in a file of its own, hard-edged alpha, 255 colours; where each is."""
    cw = sum(s.width + 2 for s in sprites)
    ch = max(s.height for s in sprites) + 2
    atlas = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
    rects, x = [], 1
    for s in sprites:
        atlas.alpha_composite(s, (x, 1))
        h = head(s)
        rects.append({'x': x, 'y': 1, 'w': s.width, 'h': s.height, 'hx': h['x'], 'hw': h['w']})
        x += s.width + 2
    arr = np.asarray(atlas).copy()
    arr[..., 3] = np.where(arr[..., 3] >= 96, 255, 0)
    arr[arr[..., 3] == 0] = 0
    Image.fromarray(arr, 'RGBA').quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(os.path.join(OUT, name), optimize=True)
    return rects


def scaled(row, target, standing):
    """A person's poses at one scale: their standing poses' median height is `target`."""
    k = target / statistics.median(row[i].height for i in standing)
    return [c.resize((max(1, round(c.width * k)), max(1, round(c.height * k))), Image.LANCZOS) for c in row]


people = []
for k in 'abcd':
    people += cells(Image.open(os.path.join(SRC, 'gente', f'{k}.png')).convert('RGBA'), 4, 7)
for i, row in enumerate(people):
    meta['cooks'].append(pack(scaled(row, STAND, range(6)), f'cook-{i:02d}.png'))
chef, waiter = cells(Image.open(os.path.join(SRC, 'gente', 'staff.png')).convert('RGBA'), 2, 7)
# The chef's toque is part of the picture: taller by it.
meta['chef'] = pack(scaled(chef, STAND * 1.2, range(7)), 'chef.png')
meta['waiter'] = pack(scaled(waiter, STAND, range(7)), 'waiter.png')
with open(os.path.join(OUT, 'art.json'), 'w') as f:
    json.dump(meta, f, indent=1)
    f.write('\n')
total = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT))
print(f'assets: {len(os.listdir(OUT))} files, {total / 1e6:.2f} MB')
