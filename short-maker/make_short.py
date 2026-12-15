#!/usr/bin/env python3
"""Make a vertical (1080x1920) AI-vs-AI "who wins?" Short from the game.

Examples
  python make_short.py --game C:\\Users\\you\\Documents\\WeirdDeathBallPlus --music main.mid
  python make_short.py --game ... --left dash,swap --right random --win 7 --continuous --seed 42
  python make_short.py --game ... --left arrow --right bat --out arrow_vs_bat.mp4
  python make_short.py --game ... --count 5          # five different matches (seeds seed..seed+4)

Specials: a comma list of 1 or 2 ids per side; the word 'random' means "pick one for me" (e.g. --left random,random,
--left dash,random). Random picks come from the game's own AI pool and never repeat a special already chosen.
Needs: python 3.9+, pillow, numpy, playwright (+ `playwright install chromium`), ffmpeg on PATH.
"""
import argparse, random, shutil, subprocess, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import capture, compose, audio

def side(s):
    v = [x.strip().lower() for x in s.split(',') if x.strip()]
    if not 1 <= len(v) <= 2: raise argparse.ArgumentTypeError('give 1 or 2 specials, e.g. dash,swap or random,random')
    return v

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--game', required=True, help='the game folder (the one with index.html)')
    ap.add_argument('--left', type=side, default=['random', 'random'], help='BLUE bot specials (default random,random)')
    ap.add_argument('--right', type=side, default=['random', 'random'], help='RED bot specials (default random,random)')
    ap.add_argument('--win', type=int, default=5, help='points needed to win (default 5)')
    ap.add_argument('--continuous', action='store_true', help='continuous play: a point does not clear the board')
    ap.add_argument('--seed', type=int, default=None, help='same seed + same settings = same match (default: random)')
    ap.add_argument('--count', type=int, default=1, help='make this many videos (seed, seed+1, ...)')
    ap.add_argument('--music', default=None, help='a .mid file for the background music (default: none, just dings)')
    ap.add_argument('--max-seconds', type=int, default=75, help='give up on a match that runs longer than this (video seconds)')
    ap.add_argument('--out', default=None, help='output .mp4 (default: short_<seed>.mp4 in ./output)')
    ap.add_argument('--font-dir', action='append', default=[], help='extra folder to look for Poppins-Bold.ttf / Poppins-Medium.ttf')
    ap.add_argument('--keep-frames', action='store_true')
    a = ap.parse_args()
    game = Path(a.game).expanduser()
    if not (game / 'index.html').exists(): sys.exit(f'{game} has no index.html')
    if a.win < 1 or a.win > 15: sys.exit('--win must be 1..15')
    if not shutil.which('ffmpeg'): sys.exit('ffmpeg is not on PATH')
    seed0 = a.seed if a.seed is not None else random.randrange(1, 10**6)
    out_dir = HERE / 'output'; out_dir.mkdir(exist_ok=True)
    for n in range(a.count):
        seed = seed0 + n; work = HERE / 'work' / f's{seed}'; work.mkdir(parents=True, exist_ok=True)
        t0 = time.time(); print(f'[seed {seed}] preparing game copy (first to {a.win})')
        g = capture.prepare_game(game, work, a.win)
        print(f'[seed {seed}] playing the match...')
        VS, meta, ok = capture.capture(g, work / 'frames', seed, a.left, a.right, a.continuous, a.max_seconds)
        fin = meta[-1]['score']
        print(f'[seed {seed}] {" vs ".join("+".join(v) for v in VS)}   final {fin[0]}-{fin[1]}   {len(meta) / 30:.1f}s of video' + ('' if ok else '   (hit --max-seconds: match not finished, skipping)'))
        if not ok: continue
        sub = f'2 AIs  ·  {("%d SPECIAL%s EACH" % (len(VS[0]), "S" if len(VS[0]) > 1 else "")) if len(VS[0]) == len(VS[1]) else "CUSTOM SPECIALS"}  ·  FIRST TO {a.win}' + ('  ·  CONTINUOUS' if a.continuous else '')
        compose.compose({'frames': str(work / 'frames'), 'out': str(work / 'comp'), 'win': a.win, 'continuous': a.continuous, 'subtitle': sub, 'font_dirs': a.font_dir})
        audio.render(a.music, meta, work / 'audio.wav')
        out = Path(a.out) if a.out and a.count == 1 else out_dir / f'short_{seed}.mp4'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', str(work / 'comp' / 'c%05d.jpg'), '-i', str(work / 'audio.wav'),
                        '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', str(out)], check=True)
        if not a.keep_frames: shutil.rmtree(work, ignore_errors=True)
        print(f'[seed {seed}] wrote {out}  ({time.time() - t0:.0f}s)')

if __name__ == '__main__':
    main()
