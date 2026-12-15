"""Plays one AI-vs-AI match in headless Chromium and saves a JPEG per video frame (30 fps) plus meta.json."""
import json, sys, shutil, re
from pathlib import Path
from base64 import b64decode
from playwright.sync_api import sync_playwright

def prepare_game(game, work, win):
    """Copy the game and set the points-to-win constant in the copy (the original is never touched)."""
    dst = work / 'game'
    if dst.exists(): shutil.rmtree(dst)
    shutil.copytree(game, dst, ignore=shutil.ignore_patterns('.git', 'node_modules', '*.mp4', '*.zip'))
    rules = dst / 'js' / 'game' / 'rules.js'
    s = rules.read_text(encoding='utf8')
    s2, n = re.subn(r'const WIN = \d+;', f'const WIN = {win};', s, count=1)
    if n != 1: raise SystemExit('could not find "const WIN = N;" in js/game/rules.js')
    rules.write_text(s2, encoding='utf8')
    return dst

SETUP = """([seed, left, right, continuous]) => {
  let s = seed >>> 0; Math.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pool = AI_SPECIAL_POOL.slice();
  const take = id => { const i = pool.indexOf(id); if (i >= 0) pool.splice(i, 1); return id; };
  [...left, ...right].forEach(x => { if (x !== 'random') take(x); });   // chosen specials are not handed out again by 'random'
  const pick = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  const fill = a => a.map(x => (x === 'random' ? pick() : x));
  const VS = [fill(left), fill(right)];
  window.VS = VS;
  ai[0].on = ai[1].on = true; twoSpecials = VS.some(v => v.length > 1); pickFixed = false;
  continuousOn = !!continuous;
  const _r = aiReset;
  window.aiReset = function (i) { _r(i); if (VS[i]) { allPlayers[i].special = VS[i][0]; allPlayers[i].special2 = VS[i][1] || VS[i][0]; } };
  window.drawRand = (() => { let d = 12345; return () => ((d = (d * 1103515245 + 12345) >>> 0) / 4294967296); })(); window.simRand = Math.random;
  window.drawSafe = () => { Math.random = window.drawRand; try { draw(); } finally { Math.random = window.simRand; } };
  resetMatch();
  pick.on = false;
  window.__act = () => { const sp = Math.hypot(ball.vx, ball.vy); if (sp > 450) return true; for (const p of players) if (p.alive && Math.hypot(p.x - ball.x, p.y - ball.y) < 130) return true; return false; };
  return VS;
}"""
STEP = """() => {
  const step = over ? 4 : pause > 0 ? 12 : __act() ? 4 : 16;   // quiet stretches are fast-forwarded, action is real-time-ish
  for (let i = 0; i < step; i++) update();
  drawSafe();
  return { step, score: score.slice(), over, pause, url: cv.toDataURL('image/jpeg', 0.9) };
}"""

def capture(game_dir, out_dir, seed, left, right, continuous, max_seconds):
    out_dir = Path(out_dir); shutil.rmtree(out_dir, ignore_errors=True); out_dir.mkdir(parents=True)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1312, 'height': 800})
        pg.on('pageerror', lambda e: print('PAGE ERROR', e))
        pg.add_init_script('window.requestAnimationFrame = () => 0;')
        pg.goto((Path(game_dir) / 'index.html').resolve().as_uri()); pg.wait_for_timeout(600)
        VS = pg.evaluate(SETUP, [seed, left, right, continuous])
        meta = []; f = 0; over_frames = 0; ok = False
        while f < 30 * max_seconds:
            r = pg.evaluate(STEP)
            (out_dir / f'f{f:05d}.jpg').write_bytes(b64decode(r['url'].split(',')[1]))
            meta.append({'f': f, 'step': r['step'], 'score': r['score'], 'over': r['over'], 'pause': r['pause']})
            f += 1
            if r['over']:
                over_frames += 1
                if over_frames > 30 * 3.2: ok = True; break
        b.close()
    (out_dir / 'meta.json').write_text(json.dumps({'seed': seed, 'VS': VS, 'meta': meta}))
    return VS, meta, ok
