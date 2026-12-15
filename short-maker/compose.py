"""Draws the 1080x1920 Short layout around each captured game frame."""
import json, math, os, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from multiprocessing import Pool

def find_font(name, extra):
    for d in [*extra, 'C:/Windows/Fonts', '/usr/share/fonts/truetype/google-fonts', '/usr/share/fonts/truetype/dejavu', '/Library/Fonts', '/System/Library/Fonts/Supplemental', os.path.expanduser('~/Library/Fonts')]:
        p = Path(d) / name
        if p.exists(): return str(p)
def pick_fonts(extra):
    for bold, med in [('Poppins-Bold.ttf', 'Poppins-Medium.ttf'), ('arialbd.ttf', 'arial.ttf'), ('Arial Bold.ttf', 'Arial.ttf'), ('DejaVuSans-Bold.ttf', 'DejaVuSans.ttf')]:
        fb, fm = find_font(bold, extra), find_font(med, extra)
        if fb and fm: return fb, fm
    raise SystemExit('No usable font found. Pass --font-dir <folder containing Poppins-Bold.ttf and Poppins-Medium.ttf>.')

BLUE, RED, GOLD = (66, 165, 245), (239, 83, 80), (255, 214, 79)
W, H = 1080, 1920
D = OUT = VS = meta = None; N = 0; FD = FM = ''; WINPTS = 5; CONT = False; changes = []; fin = [0, 0]; WIN = 0; over_f = 0; BG = None
F = lambda s, f=None: ImageFont.truetype(f or FD, s)
def bg():
    im = Image.new('RGB', (W, H)); px = ImageDraw.Draw(im)
    for y in range(0, H, 4):
        t = y / H; c = (int(14 + 30 * t), int(7 + 6 * t), int(30 + 40 * t)); px.rectangle([0, y, W, y + 4], fill=c)
    for x in range(0, W, 60): px.line([(x, 0), (x, H)], fill=(255, 255, 255, 8) if False else (28, 18, 52), width=1)
    for y in range(0, H, 60): px.line([(0, y), (W, y)], fill=(28, 18, 52), width=1)
    return im
def ease_back(t):
    t = max(0, min(1, t)); c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2
def ease_out(t): t = max(0, min(1, t)); return 1 - (1 - t) ** 3
def center(d, text, y, font, fill, stroke=0, sfill=(0, 0, 0), x=W // 2):
    w = d.textlength(text, font=font); d.text((x - w / 2, y), text, font=font, fill=fill, stroke_width=stroke, stroke_fill=sfill)
def chip(d, cx_, y, text, col, alpha=1.0):
    f = F(40); w = d.textlength(text, font=f) + 56
    d.rounded_rectangle([cx_ - w / 2, y, cx_ + w / 2, y + 72], radius=36, fill=tuple(int(c * 0.22 + 14) for c in col), outline=col, width=4)
    center(d, text, y + 8, f, (255, 255, 255), x=cx_)
def card(im, d, team, x0, y0, f, scale=1.0, dim=False, glow=False):
    col = BLUE if team == 0 else RED; w, h = 480, 250
    lay = Image.new('RGBA', (w + 80, h + 80), (0, 0, 0, 0)); ld = ImageDraw.Draw(lay)
    if glow:
        for k in range(5, 0, -1): ld.rounded_rectangle([40 - k * 5, 40 - k * 5, 40 + w + k * 5, 40 + h + k * 5], radius=34 + k * 4, outline=col + (40,), width=6)
    base = tuple(int(c * 0.20 + 12) for c in col)
    ld.rounded_rectangle([40, 40, 40 + w, 40 + h], radius=34, fill=base + (235,), outline=col + (255,), width=5)
    name = 'BLUE BOT' if team == 0 else 'RED BOT'
    tw = ld.textlength(name, font=F(46)); ld.text((40 + w / 2 - tw / 2, 58), name, font=F(46), fill=col + (255,))
    ids = VS[team]
    for k, sid in enumerate(ids):
        text = sid.upper(); fnt = F(40); cw = ld.textlength(text, font=fnt) + 56; yy = 128 + k * 82
        ld.rounded_rectangle([40 + w / 2 - cw / 2, 40 + yy - 40 + 0, 40 + w / 2 + cw / 2, 40 + yy - 40 + 72], radius=36, fill=tuple(int(c * 0.35 + 16) for c in col) + (255,), outline=(255, 255, 255, 120), width=3)
        ld.text((40 + w / 2 - ld.textlength(text, font=fnt) / 2, 40 + yy - 40 + 9), text, font=fnt, fill=(255, 255, 255, 255))
    if dim: lay.putalpha(lay.getchannel('A').point(lambda v: int(v * 0.45)))
    if scale != 1.0: lay = lay.resize((max(1, int(lay.width * scale)), max(1, int(lay.height * scale))), Image.LANCZOS)
    im.paste(lay, (int(x0 - lay.width / 2), int(y0 - lay.height / 2)), lay)
def pips(d, team, cx_, y, sc, pulse):
    col = BLUE if team == 0 else RED
    gap = min(40, 400 / max(1, WINPTS)); r = 14 if WINPTS <= 7 else 11
    for k in range(WINPTS):
        x = cx_ + (k - (WINPTS - 1) / 2) * gap
        if k < sc:
            rr = r + (6 * pulse if k == sc - 1 else 0)
            d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col, outline=(255, 255, 255), width=3)
        else: d.ellipse([x - r, y - r, x + r, y + r], outline=tuple(int(c * 0.5) for c in col), width=3)
def make(i):
    out = f'{OUT}/c{i:05d}.jpg'
    m = meta[i]; sc = m['score']; im = BG.copy(); d = ImageDraw.Draw(im)
    t = i / 30.0; over = m['over']
    # game frame
    g = Image.open(f'{D}/f{i:05d}.jpg').convert('RGB'); gw = 1080; gh = round(g.height * gw / g.width); g = g.resize((gw, gh), Image.LANCZOS)
    GY = 800
    sh = Image.new('RGBA', (gw + 60, gh + 60), (0, 0, 0, 0)); ImageDraw.Draw(sh).rectangle([30, 30, 30 + gw, 30 + gh], fill=(0, 0, 0, 160)); sh = sh.filter(ImageFilter.GaussianBlur(18)); im.paste(sh, (-30, GY - 30), sh)
    im.paste(g, (0, GY))
    # title
    if not over:
        s = 1 + 0.06 * math.sin(t * 3.2); tt = 'WHO WINS?'
        f = F(int(128 * ease_back(t / 0.5) * s) or 8); center(d, tt, 70 + (128 - f.size) // 2 * 0.5, f, (255, 255, 255), stroke=7, sfill=(60, 20, 120))
        center(d, SUBTITLE, 222, F(31, FM), (190, 170, 235))
    else:
        w = WIN; col = BLUE if w == 0 else RED; k = ease_back((i - over_f) / 14.0)
        f = F(max(8, int(118 * k))); center(d, ('BLUE' if w == 0 else 'RED') + ' WINS!', 62, f, col, stroke=7, sfill=(255, 255, 255) if False else (15, 8, 35))
        center(d, f'FINAL  {fin[0]} - {fin[1]}', 212, F(44), (255, 255, 255))
    # cards
    a = ease_back((t - 0.15) / 0.55); b = ease_back((t - 0.35) / 0.55)
    for team, ph in ((0, a), (1, b)):
        cxx = 290 if team == 0 else 790
        card(im, d, team, cxx, 440 + (1 - ease_out(min(1, ph))) * 0, 0, scale=max(0.01, min(1.08, ph)), dim=over and team != WIN, glow=over and team == WIN)
        pips(d, team, cxx, 650, sc[team], 0)
    # big score
    since = min([i - c for c in changes if c <= i] or [999]); pulse = max(0, 1 - since / 14.0)
    fs = int(140 + 40 * pulse); f = F(fs)
    xs = [W // 2 - 100, W // 2 + 100]
    for team in (0, 1):
        col = BLUE if team == 0 else RED
        tw = d.textlength(str(sc[team]), font=f); d.text((xs[team] - tw / 2, 520 - fs * 0.42 + 70 + 12), str(sc[team]), font=f, fill=col, stroke_width=6, stroke_fill=(15, 8, 35))
    center(d, '-', 540, F(110), (255, 255, 255))
    # fast forward badge
    if m['step'] >= 12 and not over:
        bx, by = 22, GY + 18; d.rounded_rectangle([bx, by, bx + 250, by + 50], radius=25, fill=(0, 0, 0), outline=(255, 214, 79), width=3)
        pr = (i // 6) % 3
        d.text((bx + 20, by + 5), '>' * 1 + ('>' if pr > 0 else ' ') + ('>' if pr > 1 else ' ') + '  FAST', font=F(30), fill=(255, 214, 79))
    # bottom
    yb = GY + gh + 34
    if not over:
        rnd = sum(sc) + 1
        d.rounded_rectangle([W // 2 - 150, yb, W // 2 + 150, yb + 72], radius=36, fill=(40, 20, 80), outline=(154, 99, 240), width=3)
        center(d, f'POINT {rnd}', yb + 9, F(40), (255, 255, 255))
        center(d, 'WHO ARE YOU BACKING?', yb + 120, F(54), GOLD, stroke=4, sfill=(20, 8, 40))
        center(d, 'BLUE  or  RED  -  tell me in the comments', yb + 196, F(32, FM), (200, 185, 240))
    else:
        k = ease_back((i - over_f - 8) / 14.0)
        center(d, 'NEXT BATTLE: YOU PICK THE SPECIALS', yb + 20, F(max(8, int(46 * k))), GOLD, stroke=4, sfill=(20, 8, 40))
        center(d, 'COMMENT 2 SPECIALS  -  FOLLOW FOR PART 2', yb + 100, F(max(8, int(34 * k)), FM), (230, 220, 255))
    im.save(out, quality=94)
    return i
def _init(cfg):
    global D, OUT, VS, meta, N, FD, FM, WINPTS, CONT, changes, fin, WIN, over_f, BG, SUBTITLE
    D = cfg['frames']; OUT = cfg['out']; os.makedirs(OUT, exist_ok=True)
    M = json.load(open(f'{D}/meta.json')); VS = M['VS']; meta = M['meta']; N = len(meta)
    FD, FM = pick_fonts(cfg.get('font_dirs', []))
    WINPTS = cfg['win']; CONT = cfg['continuous']; SUBTITLE = cfg['subtitle']
    changes = [i for i in range(1, N) if meta[i]['score'] != meta[i - 1]['score']]
    fin = meta[-1]['score']; WIN = 0 if fin[0] > fin[1] else 1
    over_f = next((i for i, m in enumerate(meta) if m['over']), N)
    BG = bg()
def compose(cfg, procs=4):
    _init(cfg)
    with Pool(procs, initializer=_init, initargs=(cfg,)) as p:
        for _ in p.imap_unordered(make, range(N), chunksize=8): pass
    return N
