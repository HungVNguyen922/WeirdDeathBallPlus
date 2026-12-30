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

const count = Number(process.argv[2]), firstSeed = Number(process.argv[3]), task = process.argv[4] || 'match', moving = task === 'move' || task === 'air', shots = task === 'under' || task === 'over', balls = shots || task === 'grab' || task === 'hold' || task === 'swing';
// BALL STAGES. grab: get the death ball on your grapple without being touched by it. swing: then kill a player who stands still.
// One attempt each time. The network sees exactly what it sees in a real match.
const BALL = `var __rand = 1, __age = 0, __hold = 0, __got = false, __phi = null, __spot = null, __swing = false, __radius = 32, __need = 0;
var __roll = () => (__rand = __rand * 16807 % 2147483647) / 2147483647;
var __pin = id => { const op = players.find(p => p.id !== id); op.x = __spot.x; op.y = __spot.y; op.vx = op.vy = 0; if (!__swing || __radius > 32) op.invT = 9; };
var __setup = (id, seed, swing, radius, need) => {
  __swing = swing; __radius = radius || 32; __need = (need || 0) * 10;  // hold stage: frames to keep hold (120 a second) __rand = seed % 2147483646 + 1; for (let i = 0; i < 5; i++) __roll();
  __age = __hold = 0; __got = false; __phi = null; pause = 0;
  const me = players.find(p => p.id === id), left = aiLeft(me.team), side = x => left ? x : W - x;
  me.x = side(100 + __roll() * 280); me.y = FLOOR_Y - me.r; me.vx = me.vy = 0;
  do { ball.x = side(100 + __roll() * 300); ball.y = 330 + __roll() * 230; } while (Math.hypot(ball.x - me.x, ball.y - me.y) < 170);
  ball.vx = ball.vy = 0;
  __spot = swing ? { x: side(__roll() < 0.5 ? 140 + __roll() * 220 : W - 140 - __roll() * 220), y: FLOOR_Y - me.r } : { x: side(W - 60), y: 60 };
  __pin(id);
};
var __ball = (id, bits) => {
  const me = players.find(p => p.id === id), op = players.find(p => p !== me), flip = !aiLeft(me.team), names = ${JSON.stringify(KEYS)};
  const mine = score[me.team], theirs = score[op.team];
  me.keys = noKeys();
  names.forEach((k, n) => { if (bits[n] && k !== 'sp' && k !== 'sp2') me.keys[flip && k === 'l' ? 'r' : flip && k === 'r' ? 'l' : k] = true; });
  let died = false, killed = false;
  for (let i = 0; i < ${EVERY} && !died && !killed; i++) {
    __pin(id);
    const hover = !__got, hx = ball.x, hy = ball.y;                      // the ball waits in the air until first grabbed
    update(); __age++;
    if (hover && !(me.onBall && me.tball === ball)) { ball.x = hx; ball.y = hy; ball.vx = ball.vy = 0; }
    died = !me.alive || score[op.team] > theirs;
    if (me.onBall && me.tball === ball) __got = __got || 'now';          // 'now' until this decision's reward is counted
    // Easier targets (a radius above 32) count the ball arriving nearby; the last one needs a real hit. Either way it must have been grabbed.
    killed = __swing && !died && !!__got && (__radius > 32 ? Math.hypot(ball.x - op.x, ball.y - op.y) < __radius : !op.alive || score[me.team] > mine);
  }
  const holding = me.onBall && me.tball === ball, gap = Math.hypot(ball.x - me.x, ball.y - me.y);
  let reward = 0;
  if (__got && __got !== true) { __got = true; reward += 1; __phi = null; }   // (the nudge below changes meaning here, so it starts afresh)
  __hold = holding ? __hold + ${EVERY} : 0;
  // A nudge in the right direction: first get within grappling distance (but not touching), then bring the ball to the target.
  const phi = !__got ? -Math.abs(gap - 120) / 400 : __swing ? -Math.hypot(ball.x - op.x, ball.y - op.y) / 500 : 0;
  if (__phi !== null && !died && !killed) reward += phi - __phi;
  __phi = phi;
  const won = __swing ? killed : (!died && __hold >= (__need || 30)); // grab: a quarter of a second; hold stage: longer
  if (__need && holding) reward += 0.01;                              // every moment of hanging on alive counts
  if (died) reward -= __need ? 1 : 0.3; else if (won) reward += 2;
  const end = died || won || __age >= (__swing ? 1200 : 600 + __need) || over;
  return [reward, +won, 0, +end];
};`;

// SHOT STAGES. The player starts already moving, as you would set up an underhand or overhand shot, and has to time the grab and
// the release. Faster toward the opponent is better; being touched by the ball is bad.
const SHOT = `var __rand = 1, __age = 0, __got = false, __rel = -1, __speed = 0;
var __roll = () => (__rand = __rand * 16807 % 2147483647) / 2147483647;
var __shot = (id, seed, over, spread) => {
  __rand = seed % 2147483646 + 1; for (let i = 0; i < 5; i++) __roll();
  __age = 0; __got = false; __rel = -1; __speed = 0; __heldFor = 0; __hook = 0; __rest = 0; pause = 0;
  const me = players.find(p => p.id === id), left = aiLeft(me.team), s = left ? 1 : -1, X = x => left ? x : W - x;
  // [a start that works well, how much it varies]; spread is a percentage: small = close to the good start
  const v = (mid, range) => mid + (__roll() - 0.5) * range * spread / 100;
  const q = over ? { px: v(153, 170), py: v(280, 180), pvx: v(300, 180), pvy: v(-367, 400), dx: v(70, 160), dy: v(75, 140), bvy: 0 }
                 : { px: v(182, 170), py: v(470, 160), pvx: v(257, 180), pvy: v(-600, 400), dx: v(160, 160), dy: v(-100, 160), bvy: v(350, 350) };
  me.x = X(Math.max(60, Math.min(420, q.px))); me.y = Math.min(FLOOR_Y - me.r, q.py); me.vx = s * q.pvx; me.vy = q.pvy;
  ball.x = me.x + s * q.dx; ball.y = Math.max(40, Math.min(FLOOR_Y - ball.r, me.y + q.dy)); ball.vx = 0; ball.vy = q.bvy;
};
// THE HANDS. From a player's description of the shot. On the BALL the grapple is worked by this rule: grab once it is close,
// let go once it is flying forward fast. Hooks onto the floor or a wall are only ever short hops, when the network asks for one:
// holding one until the rope pulls tight throws away the speed the shot needs.
var __heldFor = 0, __hook = 0, __rest = 0;
var __hands = (me, wants) => {
  if (__rel >= 0) return false;
  const s = aiLeft(me.team) ? 1 : -1;
  if (me.onBall && me.tball === ball) return s * ball.vx < 550 && ++__heldFor < 120;
  const near = !__got && Math.hypot(ball.x - me.x, ball.y - me.y) < 160;
  if (me.rope) {                                      // hooked onto a surface: never long enough for the rope to drag the speed away
    if (++__hook <= 5) return near || wants;
    __hook = 0; __rest = 2; return false;
  }
  __hook = 0;
  if (__rest > 0) { __rest--; return false; }         // let go fully before hooking again
  return near || wants;
};
var __play = (id, bits) => {
  const me = players.find(p => p.id === id), op = players.find(p => p !== me), flip = !aiLeft(me.team), s = flip ? -1 : 1, names = ${JSON.stringify(KEYS)};
  me.keys = noKeys();
  names.forEach((k, n) => { if (bits[n] && k !== 'z' && k !== 'sp' && k !== 'sp2') me.keys[flip && k === 'l' ? 'r' : flip && k === 'r' ? 'l' : k] = true; });
    let died = false, reward = 0, won = 0, end = 0;
  for (let i = 0; i < ${EVERY} && !end; i++) {
    me.keys.z = __hands(me, !!bits[4]);
    op.x = flip ? 60 : W - 60; op.y = 60; op.vx = op.vy = 0; op.invT = 9;
    const theirs = score[op.team];
    update(); __age++;
    died = !me.alive || score[op.team] > theirs;
    const holding = me.onBall && me.tball === ball;
    // Each step of the shot earns something, so there is a trail to follow: grab, stay clear, let go, then speed.
    if (holding && !__got) { __got = true; reward += 0.5; }
    if (holding && __age < 120) reward += 0.004;
    if (__got && !holding && __rel < 0 && !died) { __rel = __age; reward += 0.5; }
    if (__rel >= 0 && __age === __rel + 6) {                       // the shot, measured just after letting go
      __speed = s * ball.vx;
      reward += Math.max(-0.3, Math.min(2.4, __speed / 500));
    }
    if (died) { reward -= 0.5; end = 1; }
    else if (__rel >= 0 && __age >= __rel + 30) { end = 1; won = +(__speed >= 500); }
    else if (__age >= 300 && __rel < 0) { reward -= 0.5; end = 1; } // never grabbed, or never let go
  }
  return [reward, won, 0, end];
};`;

// watch.js borrows the course from this file; training runs the loop below.
module.exports = { DeathBallEnvironment, SHOT, BALL, LOOK, MOVE, STEP, KEYS, EVERY, TICKS, LOADOUT };
if (require.main === module) {
let seed = firstSeed, level = 0;
const slots = Array.from({ length: count }, (_, i) => ({ env: new DeathBallEnvironment(), seat: i % 2, ticks: 0 }));
function start(s) {
  seed += 7919;
  s.seat = 1 - s.seat; s.ticks = 0;
  s.env.resetDuel(seed, null, null, LOADOUT);
  if (shots) { s.env.sim.run(LOOK + SHOT + `for (const p of players) ai[p.id].on = false; __shot(${s.seat}, ${seed}, ${task === 'over'}, ${level});`); return; }
  if (balls) { s.env.sim.run(LOOK + BALL + `for (const p of players) ai[p.id].on = false; __setup(${s.seat}, ${seed}, ${task === 'swing'}, ${task === 'swing' ? level : 32}, ${task === 'hold' ? level : 0});`); return; }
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
      const [reward, won, lost, end] = s.env.sim.run(`${shots ? '__play' : balls ? '__ball' : moving ? '__walk' : '__step'}(${s.seat}, [${bits}])`);
      s.ticks += EVERY;
      const done = balls ? end : s.ticks >= (moving ? TICKS / 2 : TICKS) || s.env.sim.run('over') ? 1 : 0;
      if (done) start(s);
      return [reward, done, won, lost];
    }));
  }
});
process.stdin.on('end', () => process.exit(0));
}
