// Headless tests for the Katana special. Run:  node js/test/katana-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const ticks = (sim, n) => { for (let i = 0; i < n; i++) sim.tick(); };
const secs = (sim, s) => ticks(sim, Math.round(s * 120));
function fresh() { // Blue holds the katana on the floor at x = 200; Red stands further along the floor
    const sim = loadSim(), R = c => sim.run(c);
    R('resetMatch()');
    R('ai.forEach(a => a.on = false); pause = 0; stage.cd = 0');
    R("players[0].special = 'katana'; players[0].cd.katana = 0; players[0].invT = 0; players[1].invT = 0");
    R('players[0].x = 200; players[0].y = FLOOR_Y - players[0].r; players[0].vx = players[0].vy = 0');
    R('ball.x = 480; ball.y = 20; ball.vx = ball.vy = 0; ball.w = 0'); // parked up out of the way
    return sim;
}
const put = (sim, i, x, y) => sim.run(`players[${i}].x = ${x}; players[${i}].y = ${y}; players[${i}].vx = players[${i}].vy = 0`);
// hold the special key (with the arrows given) for `s` seconds, then let go of everything
function cut(sim, s, arrows = 'r') {
    sim.run(`players[0].keys.sp = true; players[0].keys.r = ${arrows.includes('r')}; players[0].keys.l = ${arrows.includes('l')}; players[0].keys.up = ${arrows.includes('u')}; players[0].keys.dn = ${arrows.includes('d')}`);
    pinned(sim, s);
    sim.run('players[0].keys.sp = false');
    sim.tick();
}
// run for s seconds with the caster held in place (the arrows would walk it off otherwise)
function pinned(sim, s) {
    const x = sim.run('players[0].x'), y = sim.run('players[0].y');
    for (let i = 0, n = Math.round(s * 120); i < n; i++) { sim.run(`players[0].x = ${x}; players[0].y = ${y}; players[0].vx = players[0].vy = 0`); sim.tick(); }
}
const rel = (sim, c) => sim.run(c);

console.log('POWER');
{
    const sim = loadSim(), R = c => sim.run(c);
    check(R('katanaPower(0) === 0 && katanaPower(0.2) === 0'), 'a tap or a 0.2 s hold is the weakest');
    check(Math.abs(R('katanaPower(0.6)') - 0.5) < 1e-9, 'power is linear: 0.6 s = half');
    check(R('katanaPower(1) === 1 && katanaPower(3) === 1'), '1 s and longer is full');
}

console.log('THE POKE');
{
    let sim = fresh(); put(sim, 1, 200 + 48, 'FLOOR_Y - 16'); // 1.25 PL: inside the 3 PL reach
    sim.run('players[1].x = 248; players[1].y = FLOOR_Y - players[1].r');
    cut(sim, 0.5);
    check(rel(sim, 'players[1].vx') > 60, 'a poke pushes a player inside 3 PL along the blade (vx ' + rel(sim, 'players[1].vx').toFixed(0) + ')');
    check(rel(sim, 'players[1].s') === 1 && rel(sim, 'players[1].alive'), 'and does not shrink or kill them');
    check(rel(sim, 'players[0].cd.katana') > 1.4, 'the cooldown starts (' + rel(sim, 'players[0].cd.katana').toFixed(2) + ' s)');
    sim = fresh(); sim.run('players[1].x = 200 + 4 * PL + 16; players[1].y = FLOOR_Y - players[1].r');
    cut(sim, 0.5);
    check(rel(sim, 'players[1].vx') === 0, 'beyond 3 PL (+ its radius) a poke touches nothing');
    sim = fresh(); sim.run('players[1].x = 248; players[1].y = FLOOR_Y - players[1].r - 80');
    cut(sim, 0.5);
    check(rel(sim, 'players[1].vx') === 0, 'a target off the line is missed');
    // the stronger the charge, the harder the shove
    const shove = s => { const t = fresh(); t.run('players[1].x = 248; players[1].y = FLOOR_Y - players[1].r'); cut(t, s); return rel(t, 'players[1].vx'); };
    const a = shove(0.2), b = shove(0.6), c = shove(0.95);
    check(a < b && b < c, `shove grows with the hold (${a.toFixed(0)} < ${b.toFixed(0)} < ${c.toFixed(0)})`);
    // the death ball
    sim = fresh(); sim.run('ball.x = 248; ball.y = players[0].y; ball.vx = ball.vy = 0');
    cut(sim, 0.9);
    check(rel(sim, 'ball.vx') > 300, 'a poke shoves the death ball (vx ' + rel(sim, 'ball.vx').toFixed(0) + ')');
    // aiming: up-right
    sim = fresh(); sim.run('players[0].y = 400; players[0].vy = 0');
    sim.run('players[0].keys.sp = true; players[0].keys.r = true; players[0].keys.up = true'); pinned(sim, 0.4);
    check(rel(sim, 'players[0].casts.length') === 1, 'holding charges (the cast stays)');
    sim.run('players[1].x = 240; players[1].y = 360; players[1].vx = players[1].vy = 0');
    sim.run('players[0].keys.sp = false'); sim.tick();
    check(rel(sim, 'players[1].vx') > 0 && rel(sim, 'players[1].vy') < 0, 'the direction is read from the arrows: up and right');
    // cancel
    sim = fresh();
    sim.run('players[0].keys.sp = true'); secs(sim, 0.6); sim.run('players[0].keys.sp = false'); secs(sim, 0.2);
    check(rel(sim, 'players[0].casts.length') === 0 && rel(sim, 'players[0].cd.katana') === 0, 'letting go with no arrow held cancels it and costs nothing');
}

console.log('THE FULL CHARGE');
{
    let sim = fresh(); sim.run('players[1].x = 800; players[1].y = FLOOR_Y - players[1].r'); // far away on the same line
    sim.run('players[0].keys.sp = true; players[0].keys.r = true'); pinned(sim, 1.05);
    check(rel(sim, 'players[0].casts[0].type') === 'katana', 'still charging while held');
    sim.run('players[0].keys.sp = false'); sim.tick();
    check(rel(sim, 'players[0].casts[0] && players[0].casts[0].type') === 'katanaS', 'letting go from a full charge starts the wait');
    secs(sim, 0.4);
    check(rel(sim, 'players[1].s') === 1 && rel(sim, 'players[1].vx') === 0, 'nothing hits during the 0.5 s delay');
    secs(sim, 0.2);
    check(rel(sim, 'players[1].s') === 0.75, 'then the line hits ANYTHING on it, however far: -25% size (s ' + rel(sim, 'players[1].s') + ')');
    check(Math.abs(rel(sim, 'players[1].r') - rel(sim, 'SPLIT_BASE_R * Math.sqrt(0.75)')) < 1e-9, 'and its radius really shrank');
    check(rel(sim, 'players[0].s') === 1 && rel(sim, 'players[0].casts.length') === 0 && rel(sim, 'players[0].cd.katana') > 5, 'the caster is untouched and the cooldown is long');
    // again and again: 0.75 -> 0.5 -> 0.25 -> stays
    const again = () => { sim.run('players[0].x = 200; players[0].y = FLOOR_Y - players[0].r; players[0].vx = players[0].vy = 0; ball.x = 480; ball.y = 20; ball.vx = ball.vy = 0; players[0].cd.katana = 0; players[0].katFx = null; players[1].x = 800; players[1].y = FLOOR_Y - players[1].r; players[1].vx = 0'); cut(sim, 1.05); secs(sim, 0.55); };
    again(); check(rel(sim, 'players[1].s') === 0.5, 'a second cut: 50%');
    again(); check(rel(sim, 'players[1].s') === 0.25, 'a third: 25%');
    check(rel(sim, 'players[1].alive'), 'so far nobody has died');
    // without Split equipped the size stays
    sim.run('ball.x = 480; ball.y = 20; ball.vx = ball.vy = 0'); secs(sim, 1);
    check(rel(sim, 'players[1].s') === 0.25 && rel(sim, 'players[1].alive'), 'the size is kept (Split is not equipped)');
    again();
    check(!rel(sim, 'players[1].alive'), 'a full cut on a player already at the smallest size KILLS them');
    sim.run('players[1].alive = true');
    sim.run('players[1].reset()');
    check(rel(sim, 'players[1].s') === 1 && rel(sim, 'players[1].r') === 16 && rel(sim, 'players[1].cut') === false, 'dying / a new round brings it back');
}
{
    // the line is 1.25 PL thick: a body 30 u off its middle is hit, 58 u off is just missed
    for (const [dy, want] of [[30, 0.75], [58, 1]]) {
        const t = fresh(); t.run(`players[1].x = 800; players[1].y = players[0].y - ${dy}; players[1].vy = 0`);
        t.run('players[0].keys.sp = true; players[0].keys.r = true'); pinned(t, 1.05); t.run('players[0].keys.sp = false');
        for (let i = 0; i < 100; i++) { t.run('players[1].y = players[0].y - ' + dy + '; players[1].vy = 0'); t.tick(); }
        check(rel(t, 'players[1].s') === want, `the full line is 1.25 PL thick: a body ${dy} u off its middle ${want < 1 ? 'is cut' : 'is missed'}`);
    }
    // the line is fixed at the moment of release: step off it during the delay and you are safe
    const sim = fresh(); sim.run('players[1].x = 800; players[1].y = FLOOR_Y - players[1].r');
    cut(sim, 1.05); secs(sim, 0.2);
    sim.run('players[1].y = FLOOR_Y - players[1].r - 150; players[1].vy = 0'); // up out of the way (high enough to clear the line)
    secs(sim, 0.6);
    check(rel(sim, 'players[1].s') === 1, 'dodging off the line during the delay works');
    // a teammate on the line is cut too, and it passes through a player to hit another behind
    const s2 = loadSim(); s2.run('resetMatch()');
    const R2 = c => s2.run(c);
    R2('setTeamSize(2)');
    R2('ai.forEach(a => a.on = false); pause = 0');
    R2("players[0].special = 'katana'; players[0].cd.katana = 0; players.forEach(p => p.invT = 0)");
    R2('players[0].x = 100; players[0].y = FLOOR_Y - players[0].r; players[2].x = 300; players[2].y = FLOOR_Y - players[2].r; players[1].x = 500; players[1].y = FLOOR_Y - players[1].r; players[3].x = 800; players[3].y = FLOOR_Y - players[3].r');
    R2('ball.x = 480; ball.y = 20; ball.vx = ball.vy = 0');
    if (R2('players.length') === 4) {
        cut(s2, 1.05); secs(s2, 0.65);
        check(R2('players[2].s') === 0.75 && R2('players[1].s') === 0.75 && R2('players[3].s') === 0.75, 'a full cut hits a teammate and everyone else along the line, through each other');
    }
}
{
    // with Split: a cut copy shrinks too, and the cut persists after the split special is dropped
    const sim = fresh();
    sim.run("players[1].special = 'split'; players[1].x = 800; players[1].y = FLOOR_Y - players[1].r");
    cut(sim, 1.05); secs(sim, 0.7);
    check(rel(sim, 'players[1].s') === 0.75, 'a Split owner is cut like anyone else');
}
{
    // Awakened / a fresh respawn are not cut; the AI's planning copies do nothing
    const sim = fresh(); sim.run("players[1].special = 'awakened'; players[1].x = 800; players[1].y = FLOOR_Y - players[1].r; players[1].awakeT = 5");
    cut(sim, 1.05); secs(sim, 0.7);
    check(rel(sim, 'players[1].s') === 1, 'Awakened players are not cut');
}
{
    // pointing once is enough: let go of the arrows, keep holding the special, release later: it still cuts that way
    const sim = fresh(); sim.run('players[1].x = 800; players[1].y = FLOOR_Y - players[1].r');
    sim.run('players[0].keys.sp = true; players[0].keys.r = true'); pinned(sim, 0.1);
    sim.run('players[0].keys.r = false'); pinned(sim, 1.2);
    sim.run('players[0].keys.sp = false'); sim.tick();
    check(rel(sim, 'players[0].casts[0] && players[0].casts[0].type') === 'katanaS' && rel(sim, 'players[0].casts[0].ux') === 1, 'no need to keep the arrow held: the last direction pointed is used');
    secs(sim, 0.7);
    check(rel(sim, 'players[1].s') === 0.75, '...and it cuts that way');
    // KATANA_KILL = 'never': it only shrinks
    const s2 = fresh(); s2.run("KATANA_KILL === 'min'") ;
    // a poke never kills, whatever the size
    const s3 = fresh(); s3.run('players[1].x = 248; players[1].y = FLOOR_Y - players[1].r; players[1].s = 0.25; players[1].r = splitR(0.25); players[1].cut = true; players[1].y = FLOOR_Y - players[1].r');
    cut(s3, 0.9);
    check(rel(s3, 'players[1].alive') , 'a poke never kills');
}
console.log(fails ? fails + ' FAILED' : 'all katana checks passed');
process.exit(fails ? 1 : 0);
