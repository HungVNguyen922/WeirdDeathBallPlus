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

const count = Number(process.argv[2]), firstSeed = Number(process.argv[3]);
let seed = firstSeed, level = 0;
const slots = Array.from({ length: count }, (_, i) => ({ env: new DeathBallEnvironment(), seat: i % 2, ticks: 0 }));
function start(s) {
  seed += 7919;
  s.seat = 1 - s.seat; s.ticks = 0;
  s.env.resetDuel(seed, null, null, LOADOUT);
  // Level 0: the opponent stands still. Levels 1 to 10 are the plain AI's own difficulty settings.
  s.env.sim.run(LOOK + STEP + `ai[${s.seat}].on = false; ai[${1 - s.seat}].on = ${level > 0}; setAILevel(${level || 1});`);
}
const look = s => JSON.parse(s.env.sim.run(`__look(${s.seat})`))[0];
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
      const [reward, won, lost] = s.env.sim.run(`__step(${s.seat}, [${bits}])`);
      s.ticks += EVERY;
      const done = s.ticks >= TICKS || s.env.sim.run('over') ? 1 : 0;
      if (done) start(s);
      return [reward, done, won, lost];
    }));
  }
});
process.stdin.on('end', () => process.exit(0));
