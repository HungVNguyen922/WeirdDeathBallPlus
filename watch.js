// Make a page that plays back what saved networks do, side by side on identical tests. Run from the project root:
//   node watch.js move research/nn/rl/move1/iter00000.json research/nn/rl/move1/iter00160.json
//   node watch.js air research/nn/rl/air1/best.json
// then open the file it names in your browser.
const fs = require('fs'), path = require('path');
const { DeathBallEnvironment, SHOT, BALL, LOOK, MOVE, STEP, KEYS, EVERY, TICKS, LOADOUT } = require(path.resolve('rl-env.js'));
const [task, ...files] = process.argv.slice(2);
if (!['move', 'air', 'grab', 'hold', 'swing', 'under', 'over', 'match'].includes(task) || !files.length) { console.log('usage: node watch.js move|air|under|over|grab|hold|swing|match <model.json> [more models]'); process.exit(1); }
const seed = Number(process.env.SEED || 12345);

function network(file) {
  if (!fs.existsSync(file)) {
    const spare = path.join(path.dirname(file), 'latest.json');
    if (!fs.existsSync(spare)) { console.log(file + ' does not exist: has that training run been started?'); process.exit(1); }
    console.log('no ' + path.basename(file) + ' yet, showing latest.json instead'); file = spare;
  }
  const model = JSON.parse(fs.readFileSync(file, 'utf8'));
  return input => model.layers.reduce((x, { w, b }, n) => {
    const out = b.slice();
    for (let i = 0; i < x.length; i++) for (let j = 0; j < out.length; j++) out[j] += x[i] * w[i][j];
    return out.map(v => n < model.layers.length - 1 ? Math.max(0, v) : 1 / (1 + Math.exp(-v)));
  }, input);
}
let arena;
const runs = files.map(file => {
  const think = network(file), env = new DeathBallEnvironment(), moving = task === 'move' || task === 'air', shots = task === 'under' || task === 'over', balls = shots || task === 'grab' || task === 'hold' || task === 'swing';
  const level = JSON.parse(fs.readFileSync(file, 'utf8')).level; // the step it was training on
  const radius = task === 'swing' ? level || 32 : 32, need = task === 'hold' ? level || 48 : 0;
  const setup = n => shots ? `__shot(0, ${seed + n * 7919}, ${task === 'over'}, ${level || 25});` : `__setup(0, ${seed + n * 7919}, ${task === 'swing'}, ${radius}, ${need});`;
  const CODE = shots ? SHOT : BALL;
  let attempt = 0;
  env.resetDuel(seed, null, null, LOADOUT);
  env.sim.run(LOOK + (balls ? CODE + 'for (const p of players) ai[p.id].on = false; ' + setup(0) : moving ? MOVE + `for (const p of players) ai[p.id].on = false; __stage = ${task === 'air' ? 2 : 1}; __course(0, ${seed});`
                             : STEP + 'ai[0].on = false; ai[1].on = true; setAILevel(10);'));
  arena = arena || JSON.parse(env.sim.run('JSON.stringify({ W, H, lines: [...SEGS, ...LEDGES, ...NETSEGS] })'));
  const frames = [];
  let random = seed % 2147483646 + 1, reached = 0;
  for (let t = 0; t < (moving || balls ? TICKS / 2 : TICKS) && (balls || !env.sim.run('over')); t += EVERY) {
    const seen = moving ? env.sim.run('__see(0)') : JSON.parse(env.sim.run('__look(0)'))[0];
    const bits = think(seen).map(p => +((random = random * 16807 % 2147483647) / 2147483647 < p));
    const [, won, , end] = env.sim.run(`${shots ? '__play' : balls ? '__ball' : moving ? '__walk' : '__step'}(0, [${bits}])`);
    reached += won;
    frames.push(JSON.parse(env.sim.run(`JSON.stringify({ p: players.map(p => [Math.round(p.x), Math.round(p.y), p.r, p.team, p.rope ? [Math.round(p.rope.x), Math.round(p.rope.y)] : 0, +p.alive]),
      b: [Math.round(ball.x), Math.round(ball.y), ball.r], g: ${moving ? '[Math.round(__goal.x), Math.round(__goal.y)]' : '0'}, s: score.slice(), n: ${reached}, k: ${attempt + 1} })`)));
    if (balls && end) { // next attempt, in a fresh game
      attempt++; env.resetDuel(seed + attempt, null, null, LOADOUT);
      env.sim.run(LOOK + CODE + 'for (const p of players) ai[p.id].on = false; ' + setup(attempt));
    }
  }
  console.log(`${path.basename(file)}: ${balls ? reached + ' successes in ' + (attempt + 1) + ' attempts' : moving ? reached + ' spots reached' : 'score ' + env.sim.run('score.join("-")')}`);
  return { name: path.basename(path.dirname(file)) + ' / ' + path.basename(file, '.json'), ring: radius > 32 ? radius : 0, frames };
});

const page = `<!doctype html><meta charset="utf-8"><title>Network playback: ${task}</title>
<style>body{background:#111;color:#eee;font:15px sans-serif;margin:12px}canvas{width:100%;background:#0b0e12;border:1px solid #333}
.grid{display:grid;gap:12px;grid-template-columns:repeat(${Math.min(2, runs.length)},1fr)}button,select{font:inherit;padding:6px 14px;margin-right:8px}</style>
<button id="play">Pause</button><button id="again">Restart</button>speed <select id="speed"><option>0.25</option><option>0.5</option><option selected>1</option><option>2</option><option>4</option></select>
<div class="grid" id="grid"></div>
<script>
const arena = ${JSON.stringify(arena)}, runs = ${JSON.stringify(runs)}, task = ${JSON.stringify(task)};
const views = runs.map(r => { const d = document.createElement('div'); d.innerHTML = '<h3></h3>'; const c = document.createElement('canvas'); c.width = arena.W; c.height = arena.H; d.appendChild(c); grid.appendChild(d); return { r, c: c.getContext('2d'), h: d.firstChild }; });
const length = Math.max(...runs.map(r => r.frames.length));
let at = 0, going = true, last = performance.now();
play.onclick = () => { going = !going; play.textContent = going ? 'Pause' : 'Play'; };
again.onclick = () => { at = 0; };
const dot = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
function draw(now) {
  // (the first frame's time can be slightly earlier than when the page started, so never step backwards)
  if (going) at += Math.max(0, now - last) / 1000 * ${120 / EVERY} * Number(speed.value);
  if (at >= length + ${120 / EVERY}) at = 0; // hold the last picture for a second, then start over
  last = now;
  for (const { r, c, h } of views) {
    const f = r.frames[Math.min(r.frames.length - 1, Math.floor(at))];
    c.clearRect(0, 0, arena.W, arena.H);
    c.strokeStyle = '#8a93a6'; c.lineWidth = 4; c.lineCap = 'round';
    for (const [x1, y1, x2, y2] of arena.lines) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
    if (f.g) { c.strokeStyle = '#ffd54a'; c.lineWidth = 3; c.beginPath(); c.arc(f.g[0], f.g[1], 40, 0, 7); c.stroke(); }
    else dot(c, f.b[0], f.b[1], f.b[2], '#e8e8e8');
    if (r.ring) { c.strokeStyle = '#ffd54a'; c.lineWidth = 2; c.beginPath(); c.arc(f.p[1][0], f.p[1][1], r.ring, 0, 7); c.stroke(); }
    f.p.forEach(([x, y, rad, team, rope, alive], i) => {
      if (f.g && i > 0) return;
      if (rope) { c.strokeStyle = '#ccc'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(rope[0], rope[1]); c.stroke(); }
      if (alive) dot(c, x, y, rad, team === 0 ? '#42a5f5' : '#ef5350');
    });
    h.textContent = r.name + '  —  ' + (f.g ? f.n + ' spots' : task === 'match' ? f.s.join(' - ') : f.n + ' successes, attempt ' + f.k);
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
</script>`;
fs.mkdirSync('research/videos', { recursive: true });
const out = path.join('research', 'videos', `${task}-${Date.now()}.html`);
fs.writeFileSync(out, page);
console.log('Open this file in your browser: ' + out);
