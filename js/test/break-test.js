// Headless tests for Break. Run:  node js/test/break-test.js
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

let sim = fresh('break');
sim.run("players[1].x = 300; players[1].y = 300; players[1].rope = { x: 300, y: 0 }; players[1].len = 300; players[1].keys.z = true");
sim.run("placeStatic('accelerator', players[1], 270, 300); placeStatic('accelerator', players[1], 800, 100); placeStatic('accelerator', players[1], 250, 320); statics[2].x = 250; statics[2].y = 320");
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
