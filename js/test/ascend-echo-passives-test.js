// Headless tests for Ascend's and Echo's passives and Weighted Ascend. Run:  node js/test/ascend-echo-passives-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
function fresh(special, teamSize = 1) {
    const sim = loadSim();
    sim.run(`setTeamSize(${teamSize}); pause = 0; pick.on = false; ai.forEach(a => a.on = false); players[0].special = '${special}'; players[0].special2 = 'dash'; ball.x = 600; ball.y = 100`);
    return sim;
}
// run speed
const speed = sp => { const s = fresh(sp); s.run('players[0].x = 100; players[0].y = FLOOR_Y - players[0].r; players[0].keys.r = true'); for (let i = 0; i < 90; i++) s.tick(); return s.run('players[0].vx'); };
const base = speed('dash'), fast = speed('echo');
check(fast > base * 1.4, `Echo runs faster (${base.toFixed(0)} -> ${fast.toFixed(0)} u/s after 0.75 s)`);
// parry
const parry = sp => { const s = fresh(sp); s.run('players[0].keys.x = true; players[0].parryTick()'); const win = s.run('players[0].parryWin / DT'); s.run('globalThis.b = { x: players[0].x + 20, y: players[0].y, vx: -400, vy: 0, r: 16 }; players[0].vx = players[0].vy = 0; parryBall(players[0], b)'); return [Math.round(win), s.run('b.vx')]; };
const [w0, v0] = parry('dash'), [w1, v1] = parry('ascend');
check(w1 === w0 + 1, `Ascend's parry window is one tick longer (${w0} -> ${w1})`);
check(Math.abs(v1 - v0 * 1.5) < 1e-6, `and 1.5x stronger (${v0.toFixed(0)} -> ${v1.toFixed(0)} u/s)`);
// weight
const fall = sp => { const s = fresh(sp); s.run('players[0].x = 300; players[0].y = 100; players[0].vy = 0; players[0].keys.x = true'); for (let i = 0; i < 30; i++) s.tick(); return s.run('players[0].vy'); };
check(fall('ascend') > fall('dash') * 1.15, `Ascend falls harder with weight (${fall('dash').toFixed(0)} -> ${fall('ascend').toFixed(0)} u/s)`);
// weighted Ascend
const press = s => { s.run('players[0].keys.x = true; players[0].keys.sp = true'); s.tick(); s.tick(); s.run('players[0].keys.sp = false; players[0].keys.x = false'); s.tick(); };
let s = fresh('ascend', 2);
s.run("score = [3, 0]; players[0].cd.ascend = 0; players[2].special = 'arrow'; players[2].special2 = 'bat'");
press(s);
const got = s.run('Object.keys(players[2].perks)');
check(got.length === 1 && /^(arrow|bat):/.test(got[0]) && s.run('Object.keys(players[0].perks).length') === 0 && s.run('score[0]') === 2, `weighted press gives the teammate a perk (${got}) for 1 point`);
s = fresh('ascend');
s.run('score = [3, 0]; players[0].cd.ascend = 0');
press(s);
check(s.run('score[0]') === 3 && s.run('Object.keys(players[0].perks).length') === 0, 'with no teammate, a weighted press spends nothing');
console.log(fails ? `\n${fails} FAILURE(S)` : '\nall good');
process.exit(fails ? 1 : 0);
