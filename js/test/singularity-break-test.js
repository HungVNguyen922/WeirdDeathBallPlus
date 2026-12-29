// Headless tests for Singularity and Break. Run:  node js/test/singularity-break-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
function fresh(special) {
    const sim = loadSim();
    sim.run('resetMatch()');
    sim.run(`pause = 0; players[0].special = '${special}'; for (const k in players[0].cd) players[0].cd[k] = 0; players[0].x = 250; players[0].y = 300; players[1].x = 800`);
    return sim;
}
const press = (sim, x = false) => { sim.run(`players[0].keys.x = ${x}; players[0].keys.sp = true`); sim.tick(); sim.run('players[0].keys.sp = false; players[0].keys.x = false'); sim.tick(); };
const count = sim => sim.run("staticsOf('singularity').length");

let sim = fresh('singularity');
press(sim);
check(count(sim) === 1 && !sim.run("staticsOf('singularity')[0].white"), 'press places a black hole');
sim.run('players[0].cd.singularity = 0; players[0].x = 600');
press(sim, true);
check(count(sim) === 1 && sim.run("staticsOf('singularity')[0].white && staticsOf('singularity')[0].x > 500"), 'recast moves it, and weight makes it white');

// physics on a lone ball: fire past a hole at (480, 250), 60 u above it, without gravity so only the hole acts
const run = (v, white) => {
    const s = fresh('dash');
    s.run(`players[0].x = 60; placeSingularity(players[0], ${white}, false).x = 480; statics[0].y = 250; ball.x = 300; ball.y = 190; ball.vx = ${v}; ball.vy = 0`);
    for (let i = 0; i < Math.round(360 / v * 120); i++) s.run('ball.x += ball.vx * DT; ball.y += ball.vy * DT; singularityPull(statics[0], ball)');
    return s.run('({ a: Math.atan2(ball.vy, ball.vx) * 180 / Math.PI, v: Math.hypot(ball.vx, ball.vy) })');
};
for (const v of [300, 900, 2400]) {
    const b = run(v, false), w = run(v, true);
    check(b.a > 20 && w.a < -15 && Math.abs(b.v - v) < 1e-6 && Math.abs(w.v - v) < 1e-6, `${v} u/s: black swerves ${b.a.toFixed(0)} deg, white ${w.a.toFixed(0)} deg, speed unchanged`);
}

sim = fresh('break');
sim.run("players[1].x = 300; players[1].y = 300; players[1].rope = { x: 300, y: 0 }; players[1].len = 300; players[1].keys.z = true");
sim.run("placeStatic('accelerator', players[1], 270, 300); placeStatic('accelerator', players[1], 800, 100); placeSingularity(players[1], false, false); statics[2].x = 250; statics[2].y = 320");
sim.run("pegs.push({ x: 260, y: 290, r: 12, vx: 0, vy: 0, team: 1, owner: players[1], flash: 0, life: 10 }); players[1].warp = { x: 240, y: 300 }");
sim.run('breakBlast(players[0])');
check(sim.run('!players[1].rope && players[1].gJam === BREAK_JAM'), 'cuts the enemy rope and jams them');
check(sim.run('statics.length === 1 && pegs.length === 0 && players[1].warp === null'), 'destroys structures in the circle and leaves the far one');
for (let i = 0; i < 60; i++) sim.tick();
check(sim.run('!players[1].rope && !players[1].pending'), 'still cannot grapple half a second later');
for (let i = 0; i < 90; i++) sim.tick();
check(sim.run('!!(players[1].rope || players[1].pending)'), 'can grapple again after 1 s');
const snap = JSON.parse(JSON.stringify(sim.save())); sim.load(snap);
check(sim.run('statics.length') === 1, 'save / load works');
console.log(fails ? `\n${fails} FAILURE(S)` : '\nall good');
process.exit(fails ? 1 : 0);
