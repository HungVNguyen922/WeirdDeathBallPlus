// Game side of reinforcement learning. train.py starts several of these; you do not run it yourself.
const fs = require('fs'), path = require('path');
const { DeathBallEnvironment } = require(path.resolve('research/v1/game/js/training/environment.js'));
const nn = fs.readFileSync(path.join(__dirname, 'nn.js'), 'utf8');
const LOOK = nn.match(/const LOOK = `([\s\S]*?)`;/)[1]; // the network sees exactly what it sees in exams
const KEYS = ['l', 'r', 'up', 'dn', 'z', 'x', 'sp', 'sp2'], EVERY = 2, TICKS = 3600, WIDTH = 44 + 4;
const LOADOUT = { special0: 'warp', special20: 'dash', special1: 'warp', special21: 'dash' };

// One decision: press the keys, play two frames, report what happened. Runs inside the game.
const STEP = `var __phi = null;
var __potential = (me, op) => 0.25 * ((me.onBall && me.tball === ball) - (op.onBall && op.tball === ball))
  + 0.2 * (Math.hypot(ball.x - op.x, ball.y - op.y) - Math.hypot(ball.x - me.x, ball.y - me.y)) / W;
var __step = (id, bits) => {
  const me = players.find(p => p.id === id), op = players.find(p => p !== me), flip = !aiLeft(me.team), names = ${JSON.stringify(KEYS)};
  const mine = score[me.team], theirs = score[op.team];
  me.keys = noKeys();
  names.forEach((k, n) => { if (bits[n]) me.keys[flip && k === 'l' ? 'r' : flip && k === 'r' ? 'l' : k] = true; });
  for (let i = 0; i < ${EVERY} && !over; i++) update();
  const won = score[me.team] - mine, lost = score[op.team] - theirs;
  // Points are what count. The small extra reward is for holding the ball and keeping it nearer the opponent than yourself.
  let reward = won - lost, phi = __potential(me, op);
  if (!won && !lost && __phi !== null && !pause) reward += 0.998 * phi - __phi;
  __phi = won || lost || pause ? null : phi;
  return [reward, won, lost];
};`;

// MOVEMENT COURSE: reach a marked spot. Nothing can die, the death ball is pinned out of the way, and the network
// is shown the spot where it normally sees the ball.
const MOVE = `var __goal = null, __dist = 0, __rand = 1, __stage = 1, __age = 0;
var __next = me => {
  const r = () => (__rand = __rand * 16807 % 2147483647) / 2147483647;
  // Stage 1 of the course: flat ground on the player's own side of the middle hill, so running is enough.
  // Stage 1: spots on the floor. Stage 2 (air): spots up to about half the arena high, which needs the grapple.
  // Both stay on the player's own side of the net.
  const from = me.x < W / 2 ? 100 : W - 380;
  do __goal = { x: from + r() * 280, y: __stage > 1 ? 622 - r() * 300 : 622 }; while (Math.abs(__goal.x - me.x) < 90);
  __age = 0;
  __dist = Math.hypot(__goal.x - me.x, __goal.y - me.y);
};
var __park = () => { const id = players.find(p => !p.__mine); id.x = 60; id.y = 60; id.vx = id.vy = 0; ball.x = W / 2; ball.y = 25; ball.vx = ball.vy = 0; for (const p of players) p.invT = 9; };
var __course = (id, seed) => { for (const p of players) p.__mine = p.id === id; __rand = seed % 2147483646 + 1; __park(); __next(players.find(p => p.id === id)); };
var __see = id => {
  const o = JSON.parse(__look(id))[0], me = players.find(p => p.id === id), left = aiLeft(me.team), s = left ? 1 : -1;
  for (let i = 18; i < 36; i++) o[i] = 0;
  o[36] = (left ? __goal.x : W - __goal.x) / W; o[37] = __goal.y / H; o[38] = o[39] = o[42] = o[43] = 0;
  o[40] = s * (__goal.x - me.x) / 500; o[41] = (__goal.y - me.y) / 500;
  return o;
};
var __walk = (id, bits) => {
  const me = players.find(p => p.id === id), flip = !aiLeft(me.team), names = ${JSON.stringify(KEYS)};
  me.keys = noKeys();
  names.forEach((k, n) => { if (bits[n] && k !== 'sp' && k !== 'sp2') me.keys[flip && k === 'l' ? 'r' : flip && k === 'r' ? 'l' : k] = true; });
  for (let i = 0; i < ${EVERY}; i++) { __park(); update(); }
  const d = Math.hypot(__goal.x - me.x, __goal.y - me.y);
  let reward = (__dist - d) / 100, reached = 0;
  __dist = d;
  if (d < 40) { reward += 1; reached = 1; __next(me); }
  else if (__stage > 1 && ++__age > 180) __next(me); // three seconds: try a different spot
  return [reward, reached, 0];
};`;

const count = Number(process.argv[2]), firstSeed = Number(process.argv[3]), task = process.argv[4] || 'match', moving = task !== 'match';
// watch.js borrows the course from this file; training runs the loop below.
module.exports = { DeathBallEnvironment, LOOK, MOVE, STEP, KEYS, EVERY, TICKS, LOADOUT };
if (require.main === module) {
let seed = firstSeed, level = 0;
const slots = Array.from({ length: count }, (_, i) => ({ env: new DeathBallEnvironment(), seat: i % 2, ticks: 0 }));
function start(s) {
  seed += 7919;
  s.seat = 1 - s.seat; s.ticks = 0;
  s.env.resetDuel(seed, null, null, LOADOUT);
  if (moving) { s.env.sim.run(LOOK + MOVE + `for (const p of players) ai[p.id].on = false; __stage = ${task === 'air' ? 2 : 1}; __course(${s.seat}, ${seed});`); return; }
  // Level 0: the opponent stands still. Levels 1 to 10 are the plain AI's own difficulty settings.
  s.env.sim.run(LOOK + STEP + `ai[${s.seat}].on = false; ai[${1 - s.seat}].on = ${level > 0}; setAILevel(${level || 1});`);
}
const look = s => moving ? s.env.sim.run(`__see(${s.seat})`) : JSON.parse(s.env.sim.run(`__look(${s.seat})`))[0];
function reply(results) {
  const out = new Float32Array(count * WIDTH);
  slots.forEach((s, i) => { const [reward, done, won, lost] = results[i]; out.set([...look(s), reward, done, won, lost], i * WIDTH); });
  process.stdout.write(Buffer.from(out.buffer));
}
let pending = Buffer.alloc(0), started = false;
const size = 1 + count * KEYS.length;
process.stdin.on('data', chunk => {
  pending = Buffer.concat([pending, chunk]);
  while (pending.length >= size) {
    const msg = pending.subarray(0, size); pending = pending.subarray(size);
    level = msg[0];
    if (!started) { started = true; slots.forEach(start); reply(slots.map(() => [0, 0, 0, 0])); continue; }
    reply(slots.map((s, i) => {
      const bits = Array.from(msg.subarray(1 + i * KEYS.length, 1 + (i + 1) * KEYS.length));
      const [reward, won, lost] = s.env.sim.run(`${moving ? '__walk' : '__step'}(${s.seat}, [${bits}])`);
      s.ticks += EVERY;
      const done = s.ticks >= (moving ? TICKS / 2 : TICKS) || s.env.sim.run('over') ? 1 : 0;
      if (done) start(s);
      return [reward, done, won, lost];
    }));
  }
});
process.stdin.on('end', () => process.exit(0));
}
