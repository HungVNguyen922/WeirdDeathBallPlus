// Headless tests for the stage augments (game/stage.js, terrain.js setStageTerrain). Run:  node test/stage-test.js
// 1. every stage in the loop builds the geometry / switches it should, and Normal is byte-identical to the arena before the feature
// 2. the physics of each augment does what it says (bounce, ice, ball size, nets, island, trench, wallless, enclosed, second ball, safe ball)
// 3. the three triggers (hard hit, counters in a row, long joust), the cooldown, and the toggle being off
// 4. saveState / loadState bring the arena back, through JSON too; and REPLAY from a saved state stays bit-identical while the stage changes during it
const { loadSim } = require('../server/sim-node.js');

let fails = 0, passes = 0;
const check = (ok, msg) => { if (ok) passes++; else { fails++; console.log('  FAIL: ' + msg); } };
const fresh = (on = true, teamSize = 1) => {
    const sim = loadSim();
    sim.run('Math.random = (() => { let s = 12345; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();');
    sim.run(`setTeamSize(${teamSize})`);
    sim.run(`stageOn = ${on}`);
    sim.run('resetMatch()');
    return sim;
};
const goto = (sim, id) => { // jump straight to a stage in the loop (and start the round fresh on it)
    sim.run('newRound()'); // (every round starts on a random Normal; then go where the test wants)
    sim.run(`stage.i = STAGE_CYCLE.indexOf('${id}'); stage.cd = 0; stageApply(true); stageSyncBalls(true); players.forEach(p => p.reset()); ball.reset(); sawReset();`);
};
const ticks = (sim, n) => { for (let i = 0; i < n; i++) sim.tick(); };
const geom = sim => sim.run('JSON.stringify([SEGS, PEAK, LEDGES, OUTCEIL, NETSEGS, SOLIDS.length, FLOOR_Y, SAW_HALF, SAW_RAMP, NET_TOP])');

// ---------------------------------------------------------------- 0. Normal is the classic arena
{
    const base = loadSim(); // stage toggle off: never touched
    const pristine = geom(base);
    check(JSON.parse(pristine)[4][0].join() === '480,128,480,640', 'normal net is [NETX, NET_GAP, NETX, H]');
    check(JSON.parse(pristine)[2].length === 4 && JSON.parse(pristine)[6] === 640, 'normal has the four jut ledges and the floor at H');
    const sim = fresh(true);
    check(sim.run('stageId()') === 'normal' && sim.run('STAGE_CYCLE[stage.i]') === 'normal', 'a match starts on a Normal stage');
    check(geom(sim) === pristine, 'the arena at the start of a stage match is identical to the classic one');
    // walk the whole loop and come back
    const seen = [];
    for (let i = 0; i < 20; i++) {
        seen.push(sim.run('stageId()'));
        sim.run('stage.cd = 0'); sim.run("stageAdvance('hit')");
    }
    check(sim.run('stageId()') === 'normal' && geom(sim) === pristine, 'after one full loop we are back on the identical Normal arena');
    check(seen.join() === sim.run('STAGE_CYCLE').join() || seen.join() === [...sim.run('STAGE_CYCLE').slice(2), ...sim.run('STAGE_CYCLE').slice(0, 2)].join(), 'the loop visits the stages in table order: ' + seen.join(' > '));
    const off = fresh(false);
    off.run('stage.cd = 0'); off.run("stageAdvance('hit')");
    check(off.run('stageId()') === 'normal' && geom(off) === pristine, 'with the toggle off nothing ever changes');
}

// ---------------------------------------------------------------- 1/2. each augment
{ // Bouncy: a ball hitting a jut face comes back faster (the hatchet's gain), a ceiling hit bounces instead of stopping
    const sim = fresh(); goto(sim, 'bouncy');
    sim.run('ball.x = 200; ball.y = 100; ball.vx = -400; ball.vy = 0'); // flying at the jut wall (x = PL, face at PL + 3)
    ticks(sim, 60);
    check(sim.run('ball.vx') > 600, 'bouncy: ball off the wall leaves at ~2x its speed (vx ' + sim.run('ball.vx').toFixed(0) + ')');
    sim.run('ball.x = 480; ball.y = 30; ball.vx = 0; ball.vy = -300');
    ticks(sim, 20);
    check(sim.run('ball.vy') > 100, 'bouncy: the ceiling throws the ball back down (vy ' + sim.run('ball.vy').toFixed(0) + ')');
    const n = fresh(); goto(n, 'normal');
    n.run('ball.x = 200; ball.y = 100; ball.vx = -400; ball.vy = 0');
    ticks(n, 60);
    check(Math.abs(n.run('ball.vx')) < 300, 'normal: the same shot does NOT gain speed (vx ' + n.run('ball.vx').toFixed(0) + ')');
    // a player: runs into the side wall
    const p = fresh(); goto(p, 'bouncy');
    p.run('players[0].x = 100; players[0].y = 300; players[0].vx = -300; players[0].vy = 0');
    ticks(p, 40);
    check(p.run('players[0].vx') > 300, 'bouncy: a player hitting the side wall is thrown back (vx ' + p.run('players[0].vx').toFixed(0) + ')');
}
{ // Ice
    const spin = id => { const s = fresh(); goto(s, id); s.run('players[0].keys = {}; players[0].vx = 200; players[0].x = 100'); ticks(s, 120); return s.run('players[0].vx'); };
    const a = spin('ice'), b = spin('normal');
    check(a > 120 && b < 40, `ice: a runner keeps sliding (vx after 1s: ice ${a.toFixed(0)} vs normal ${b.toFixed(0)})`);
    const run = id => { const s = fresh(); goto(s, id); s.run('players[0].x = 40; players[0].y = 590; players[0].vx = 0; players[0].keys = { r: true }'); let top = 0; for (let i = 0; i < 300; i++) { ticks(s, 1); s.run('players[0].keys = { r: true }'); top = Math.max(top, s.run('players[0].vx')); } return top; };
    const ia = run('ice'), na = run('normal');
    check(ia > 330 * 1.2 && na < 345, `ice: holding a direction builds momentum past the normal top speed (ice ${ia.toFixed(0)} vs normal ${na.toFixed(0)})`);
}
{ // Ball size
    for (const [id, r] of [['large', 32], ['small', 12], ['normal', 16]]) {
        const s = fresh(); s.run("spawnDecoy(players[0], 300, 300)"); goto(s, id);
        check(s.run('ball.r') === r && s.run('decoys.every(d => d.r === ' + r + ')'), `${id}: ball and decoys have radius ${r} (got ${s.run('ball.r')})`);
    }
    const s = fresh(); goto(s, 'large'); ticks(s, 240);
    check(s.run('ball.y + ball.r <= FLOOR_Y + 1') && s.run('Number.isFinite(ball.x)'), 'large: the big ball settles on the peak without falling through or going NaN');
}
{ // Nets
    const cross = (id, y) => { // a player runs at the net at height y (kept there with no gravity); did it get across?
        const s = fresh(); goto(s, id);
        s.run(`players[0].x = 430; players[0].y = ${y}; players[0].vx = 250; players[0].vy = 0; players[0].netSide = 0`);
        for (let i = 0; i < 80; i++) { s.run(`players[0].vy = 0; players[0].y = ${y}`); s.tick(); }
        return s.run('players[0].x') > 500;
    };
    check(!cross('normal', 400) && cross('normal', 60), 'normal net: blocked below the gap, open above it');
    check(cross('broken', 372) && !cross('broken', 500) && !cross('broken', 250), 'broken net: you can pass through the hole (y 372) but not above or below it');
    check(!cross('full', 60) && !cross('full', 400), 'full net: no gap at the top either');
    check(cross('nonet', 400) && cross('nonet', 200), 'no net: nothing in the way');
    const h = fresh(); goto(h, 'horizontal');
    check(h.run('NETSEGS.length') === 2 && h.run('NETSEGS.every(s => s[1] === HORIZ_NET_Y && s[3] === HORIZ_NET_Y)'), 'horizontal net: two pieces at half height');
    h.run('players[0].x = 200; players[0].y = 100; players[0].vx = 0; players[0].vy = 0');
    ticks(h, 200);
    check(Math.abs(h.run('players[0].y') - (320 - 16)) < 4 && h.run('players[0].grounded'), 'horizontal net: a player lands and stands on it (y ' + h.run('players[0].y').toFixed(1) + ')');
    const through = fresh(); goto(through, 'horizontal');
    through.run('players[0].x = 480; players[0].y = 100; players[0].vx = 0; players[0].vy = 0');
    ticks(through, 150);
    check(through.run('players[0].y') > 400, 'horizontal net: the doorway in the middle lets you drop through (y ' + through.run('players[0].y').toFixed(0) + ')');
    check(fresh().run('netBetween({x:100,y:500},{x:900,y:500})') === true && fresh().run('netBetween({x:100,y:50},{x:900,y:50})') === false, 'netBetween: crosses the net below the gap, not above it');
}
{ // Island
    const s = fresh(); goto(s, 'island');
    check(s.run('LEDGES.length') === 4 + 8, 'island: two slabs of four edges join the four jut ledges');
    s.run('players[0].x = 240; players[0].y = 300; players[0].vx = 0; players[0].vy = 0');
    ticks(s, 240);
    const y = s.run('players[0].y'), expect = s.run('ISLAND_Y') - 8 - 16; // slab top
    check(Math.abs(y - expect) < 4 && s.run('players[0].grounded'), `island: a player drops onto the slab and stands on it (y ${y.toFixed(1)}, slab top ${expect + 16})`);
    s.run('players[1].x = 720; players[1].y = 300; players[1].vx = 0; players[1].vy = 0');
    ticks(s, 240);
    check(Math.abs(s.run('players[1].y') - expect) < 4, 'island: the other half has one too, centred at 3/4 of the width');
}
{ // Island: above the goal line, and its top is ground for grapple jumps, hypers and xerics
    const s = fresh(); goto(s, 'island');
    check(s.run('ISLAND_Y') < s.run('GOAL_Y0'), 'island: rests above the top of the goal opening (centre y ' + s.run('ISLAND_Y') + ' vs ' + s.run('GOAL_Y0') + ')');
    s.run('players[0].x = 240; players[0].y = 330; players[0].vx = 0; players[0].vy = 0; players[0].keys = {}');
    ticks(s, 120);
    s.run('players[0].keys = { x: true, z: true }'); ticks(s, 3);
    check(s.run('players[0].hyperT > 0'), 'island: weight + grapple on the slab is a hyper, like on the floor');
    s.run('players[0].keys = { x: true }'); ticks(s, 3);
    check(s.run('players[0].xericT > 0'), 'island: weight alone on the slab is a xeric');
    s.run('players[0].keys = {}; players[0].x = 240; players[0].y = 330; players[0].vx = 0; players[0].vy = 0'); ticks(s, 120);
    const c = s.run('players[0].candidates(ball).filter(o => o.ground && o.p.y < 500).length');
    check(c > 0, 'island: the slab top is offered to the grapple as ground');
}
{ // continuous play: the side change keeps the field and the map cycle
    const s = fresh(true, 1);
    s.run('continuousOn = true; swapOn = true; resetMatch()');
    s.run('stage.i = STAGE_CYCLE.indexOf("ice"); stage.cd = 0; stageApply(true)');
    s.run('decoys.push(Object.assign(new Ball(), { x: 300, y: 300, decoy: true, team: 0 })); score = [2, 2]; players[0].cd.dash = 7.5');
    s.run('point(0, "scores!")');
    check(s.run('pause') > 0, 'side change: the swap point still has its pause');
    for (let i = 0; i < 1200 && s.run('pause') > 0 || s.run('swapBanner') > 0; i++) s.tick();
    check(s.run('sidesSwapped') === true, 'side change: the sides traded');
    check(s.run('STG.id') === 'ice', 'side change: the map cycle keeps its place (' + s.run('STG.id') + ')');
    check(s.run('decoys.length') === 1, 'side change: things placed on the field persist');
    check(Math.abs(s.run('players[0].x') - (960 - s.run('players[0].sx'))) < 1 && s.run('players[0].alive'), 'side change: players respawn mirrored');
    check(s.run('players[0].cd.dash') > 7 , 'side change: cooldowns are kept');
}
{ // Large / Small Ball: density
    const m = id => { const s = fresh(); goto(s, id); return [s.run('ball.m'), s.run('ball.tm'), s.run('ball.ti')]; };
    const [n, l, sm] = [m('normal'), m('large'), m('small')];
    check(n[0] === 0.25 && n[1] === 0.5, 'density: the normal ball weighs what it always did');
    const d = sim => sim.run('[LARGE_BALL_DENSE, SMALL_BALL_DENSE, LARGE_BALL, SMALL_BALL]'), [ld, sd, lk, sk] = d(fresh());
    check(Math.abs(l[0] / n[0] - ld * lk * lk) < 1e-9 && Math.abs(sm[0] / n[0] - sd * sk * sk) < 1e-9, `density: mass = density x size^2 (large ${(l[0] / n[0]).toFixed(2)}x, small ${(sm[0] / n[0]).toFixed(2)}x the normal mass)`);
    check(Math.abs(l[2] / n[2] - ld * lk ** 4) < 1e-9, 'density: spin inertia follows mass x size^2');
}
{ // Aerial Counter Boost: stays open for a shot that sails over, until it hits the catcher's wall
    const s = fresh(true, 1);
    s.run('players[0].x = 200; ball.relT = 3; ball.wallHit = 0');
    check(s.run('players[0].counterOpen(ball)') === true, 'counter: 3 s after the release the shot can still be countered');
    s.run('ball.wallHit = 2');
    check(s.run('players[0].counterOpen(ball)') === true, 'counter: the ball hit the OTHER side\'s wall: still open');
    s.run('ball.wallHit = 1');
    check(s.run('players[0].counterOpen(ball)') === false, 'counter: it hit my wall: closed');
    s.run('ball.wallHit = 0; ball.relT = 7');
    check(s.run('players[0].counterOpen(ball)') === false, 'counter: but not forever');
    s.run('ball.relT = 0.5; ball.wallHit = 1');
    check(s.run('players[0].counterOpen(ball)') === true, 'counter: the first second always counts');
    s.run('ball.reset()');
    check(s.run('ball.wallHit') === 0, 'counter: reset clears it');
}
{ // the pike: a ball dropped on the middle peak stays put
    for (const x of [480, 478, 483]) {
        const s = fresh(); s.run(`ball.x = ${x}; ball.y = 150; ball.vx = 0; ball.vy = 0; ball.w = 0`);
        for (let i = 0; i < 400; i++) { s.run('players.forEach(p => { p.x = 100; p.y = 590; p.vx = 0; p.vy = 0; p.keys = {} })'); s.tick(); }
        check(Math.abs(s.run('ball.x') - x) < 1 && Math.abs(s.run('ball.vx')) < 1, `pike: a ball dropped at x=${x} stays (x ${s.run('ball.x').toFixed(1)})`);
    }
}
{ // Wallless: the big net at each end can be hooked
    const s = fresh(); goto(s, 'wallless');
    s.run('players[0].x = 60; players[0].y = 200; players[0].vx = 0; players[0].vy = 0; players[0].keys = {}');
    const hit = s.run('players[0].candidates(ball).some(o => o.p.x === 0 && o.p.y === 200)');
    check(hit, 'wallless: the goal line at the end of the arena is grappleable above the goal bottom');
    const n = fresh(); goto(n, 'normal');
    n.run('players[0].x = 60; players[0].y = 200; players[0].vx = 0; players[0].vy = 0');
    check(n.run('players[0].candidates(ball).some(o => o.p.x === 0)'), 'normal: the wall still is');
}
{ // Random Normal at the start of each round
    const s = fresh();
    const seen = new Set();
    for (let i = 0; i < 40; i++) { s.run('newRound()'); const id = s.run('STG.id'); check(id === 'normal', 'round start: always a Normal stage'); seen.add(s.run('stage.i')); }
    check(seen.size >= 3, 'round start: the Normal is random (saw ' + [...seen].join() + ')');
    s.run("stage.cd = 0; stageAdvance('hit')"); s.run('newRound()');
    check(s.run('STG.id') === 'normal' && s.run('stage.cd') === 0, 'round start: a changed stage resets to Normal');
    const off = fresh(false); off.run('newRound()');
    check(off.run('STG.id') === 'normal' && off.run('stage.i') === 2, 'round start: toggle off stays on the plain Normal');
}
{ // Trench
    const s = fresh(); goto(s, 'trench');
    check(s.run('FLOOR_Y') === 672 && s.run('SEGS[0][3]') === 672 && s.run('SEGS[0][1]') === 616, 'trench: the floor is one PL deeper, the ramp top stays put (so it is steeper)');
    s.run('players[0].x = 300; players[0].y = 300; players[0].vx = 0; players[0].vy = 0');
    ticks(s, 300);
    check(Math.abs(s.run('players[0].y') - (672 - 16)) < 3, 'trench: players stand on the deeper floor (y ' + s.run('players[0].y').toFixed(1) + ')');
    check(s.run('SEGS[2][1]') === 672 && s.run('PEAK[0][1]') === 672 && s.run('PEAK[2][1]') === 616, 'trench: the middle peak keeps its top and gets steeper');
    goto(s, 'normal');
    check(s.run('FLOOR_Y') === 640 && s.run('players[0].y') <= 640 - 16 + 0.01, 'trench: leaving it pops the floor (and anyone on it) back up');
}
{ // Wallless / Enclosed
    const w = fresh(); goto(w, 'wallless');
    check(w.run('LEDGES.length') === 0 && w.run('OUTCEIL.length') === 0, 'wallless: no juts, no tunnel ceilings');
    w.run('players[0].keys = {}; ball.x = 60; ball.y = 100; ball.vx = -500; ball.vy = 0');
    let before = w.run('score.slice()'), scored = false;
    for (let i = 0; i < 400 && !scored; i++) { w.tick(); scored = w.run('score[0] + score[1]') > before[0] + before[1]; }
    check(scored, 'wallless: a ball sent out at y 100 (high above the old goal) scores');
    const e = fresh(); goto(e, 'enclosed');
    check(e.run('LEDGES.length') === 6, 'enclosed: a seal over each goal mouth');
    e.run('ball.x = 100; ball.y = 500; ball.vx = -500; ball.vy = 0');
    ticks(e, 300);
    check(e.run('ball.x') > 0 && e.run('score[0] + score[1]') === 0, 'enclosed: a ball fired into the goal bounces back and nothing scores (ball x ' + e.run('ball.x').toFixed(0) + ')');
    const n = fresh(); goto(n, 'normal');
    n.run('ball.x = 100; ball.y = 500; ball.vx = -500; ball.vy = 0'); // the same shot normally goes in
    let sc = false; for (let i = 0; i < 300 && !sc; i++) { n.tick(); sc = n.run('score[0] + score[1]') > 0; }
    check(sc, 'normal: the very same shot scores');
}
{ // Second ball
    const s = fresh(); goto(s, 'second');
    check(s.run('decoys.filter(d => d.second).length') === 1, 'second ball: exactly one extra ball');
    check(Math.abs(s.run('decoys[0].x') - 480) < 1 && s.run('decoys[0].y') < 128, 'second ball: it starts at the net line, in the gap');
    s.run('players[0].x = 200; players[0].y = 600'); // stand clear
    s.run('const d = decoys.find(d => d.second); d.x = 60; d.y = 500; d.vx = -500; d.vy = 0');
    let sc = false; for (let i = 0; i < 300 && !sc; i++) { s.tick(); sc = s.run('score[0] + score[1]') > 0; }
    check(sc, 'second ball: it can score');
    goto(s, 'normal');
    check(s.run('decoys.filter(d => d.second).length') === 0, 'second ball: gone when the stage moves on');
    const k = fresh(); goto(k, 'second');
    k.run('const d = decoys.find(d => d.second); d.x = players[0].x + 4; d.y = players[0].y; d.vx = d.vy = 0');
    ticks(k, 3);
    check(k.run('players[0].alive') === false, 'second ball: it kills on touch');
}
{ // Safe ball
    const s = fresh(); goto(s, 'safe');
    s.run('ball.x = players[0].x + 4; ball.y = players[0].y; ball.vx = ball.vy = 0');
    ticks(s, 5);
    check(s.run('players[0].alive') === true, 'safe ball: touching the death ball does not kill');
    const n = fresh(); goto(n, 'normal');
    n.run('ball.x = players[0].x + 4; ball.y = players[0].y; ball.vx = ball.vy = 0');
    ticks(n, 5);
    check(n.run('players[0].alive') === false, 'normal: it does');
}
{ // Full quake
    const s = fresh(); goto(s, 'quake');
    check(s.run('SAW_HALF') === 411 && s.run('sawW(300, 0) === 1 && sawW(60, 0) === 1 && sawW(411, 0) === 0 && sawW(480, 0) === 0'), 'full quake: the whole flat floor pops, tapering to nothing at the foot of the middle peak');
    const n = fresh();
    check(n.run('sawW(300, 0)') < 0.3, 'normal quake: only the half by the goal pops');
}
{ // Foggy has no geometry
    const s = fresh(); goto(s, 'foggy');
    check(s.run('STG.fog') === true && geom(s) === geom(fresh()), 'foggy: a display-only stage, the arena itself is unchanged');
}

// ---------------------------------------------------------------- 3. triggers
{
    const hit = (teamA, teamB, v) => {
        const s = fresh(true, 1);
        s.run(`players[0].x = 200; players[0].y = 300; players[0].vx = ${v}; players[0].vy = 0; players[1].x = 240; players[1].y = 300; players[1].vx = 0; players[1].vy = 0; players[0].team = ${teamA}; players[1].team = ${teamB}`);
        s.run('players[0].keys = {}; players[1].keys = {}');
        const i0 = s.run('stage.i'); ticks(s, 3);
        return s.run('stage.i') !== i0;
    };
    check(hit(0, 1, 800), 'trigger hit: an opposing collision at 800 u/s changes the stage');
    check(!hit(0, 1, 200), 'trigger hit: a gentle bump does not');
    check(!hit(0, 0, 800), 'trigger hit: teammates colliding do not');
    const s = fresh(true, 1);
    s.run("stageAdvance('hit')");
    const i1 = s.run('stage.i');
    s.run("stageAdvance('hit')");
    check(s.run('stage.i') === i1, 'cooldown: a second trigger straight after is ignored');
    ticks(s, 500); // > STAGE_COOLDOWN (4 s)
    s.run("stageAdvance('hit')");
    check(s.run('stage.i') === (i1 + 1) % 20, 'cooldown: it works again after STAGE_COOLDOWN');
}
{ // fast shot: a kill by something moving >= STAGE_FAST_V
    const kill = v => {
        const s = fresh(true, 1);
        s.run(`players[0].team = 0; players[1].team = 1; players[1].x = 700; players[1].y = 200; players[1].vx = 0; players[1].vy = 0; players[0].x = 100; players[0].y = 300; ball.x = 700; ball.y = 200; ball.vx = ${v}; ball.vy = 0; stage.cd = 0`);
        const i0 = s.run('stage.i'); s.run('stageFastKill(' + v + ')');
        return s.run('stage.i') !== i0;
    };
    check(kill(1500) && !kill(800), 'trigger fast shot: a kill at 1500 u/s changes the stage, one at 800 does not');
    const s = fresh(true, 1);
    s.run('players[1].x = 700; players[1].y = 200; players[1].vx = 0; players[1].vy = 0; ball.x = 660; ball.y = 200; ball.vx = 1500; ball.vy = 0; ball.vspin = 0; stage.cd = 0');
    const i0 = s.run('stage.i'); ticks(s, 8);
    check(s.run('players[1].alive') === false && s.run('stage.i') !== i0 && s.run('stage.why') === 'fast', 'trigger fast shot: a real kill by a fast death ball changes the stage');
}
{
    const s = fresh(); const i0 = s.run('stage.i');
    s.run('stageCounter()'); s.run('stageCounter()');
    check(s.run('stage.i') === i0 && s.run('stage.chain') === 2, 'trigger counters: two in a row do nothing yet');
    s.run('stageCounter()');
    check(s.run('stage.i') === i0 + 1 && s.run('stage.chain') === 0, 'trigger counters: the third changes the stage and resets the streak');
    const t = fresh();
    t.run('stageCounter(); stageCounter()');
    ticks(t, 8 * 120 + 10); // the streak times out
    t.run('stageCounter()');
    check(t.run('stage.i') === t.run('STAGE_START') && t.run('stage.chain') === 1, 'trigger counters: a streak that waits more than STAGE_COUNTER_GAP s is forgotten');
    // the real thing: a player catches an aerial counter (physics/player-grapple.js counterCatch)
    const r = fresh(true, 1);
    check(r.run("typeof Player.prototype.counterCatch === 'function'"), 'counterCatch exists (the hook lives in it)');
}
{
    const s = fresh(true, 1); const i0 = s.run('stage.i');
    s.run('players[0].keys = {}; players[1].keys = {}');
    const hold = () => s.run('for (const p of players) { p.onBall = true; p.tball = ball; p.alive = true; p.gCharge = 0; }');
    for (let i = 0; i < 240; i++) { hold(); s.run('stageTick()'); }
    check(s.run('stage.i') === i0, 'trigger joust: 2 s is not long enough');
    for (let i = 0; i < 90; i++) { hold(); s.run('stageTick()'); }
    check(s.run('stage.i') === i0 + 1, 'trigger joust: 2.5 s of both teams on one ball changes the stage');
    const j = s.run('stage.i');
    for (let i = 0; i < 1200; i++) { hold(); s.run('stageTick()'); }
    check(s.run('stage.i') === j, 'trigger joust: it does not fire again until the joust has broken');
    s.run('for (const p of players) { p.onBall = false; p.tball = null; }'); for (let i = 0; i < 5; i++) s.run('stageTick()');
    check(s.run('stage.joustFired') === false && s.run('stage.joustT') === 0, 'trigger joust: breaking it re-arms it');
    // one player alone on the ball is not a joust
    const a = fresh(true, 1); const ia = a.run('stage.i');
    for (let i = 0; i < 600; i++) { a.run('players[0].onBall = true; players[0].tball = ball; stageTick()'); }
    check(a.run('stage.i') === ia, 'trigger joust: one player on the ball is not a joust');
}

// ---------------------------------------------------------------- 4. state
{
    const s = fresh(); goto(s, 'broken'); s.run('stage.cd = 0; stageAdvance("hit")'); // -> ice? (broken is followed by ice)
    const id = s.run('stageId()'), snap = s.save(), g1 = geom(s);
    s.run('stage.cd = 0; stageAdvance("hit")'); // ice -> wallless: different geometry
    check(geom(s) !== g1, 'state: the arena moved on after more changes');
    s.load(JSON.parse(JSON.stringify(snap)));
    check(s.run('stageId()') === id && geom(s) === g1, 'state: loadState rebuilds the arena of the saved stage (' + id + ')');
    check(JSON.stringify(s.save()) === JSON.stringify(snap), 'state: save(load(s)) == s');
    // from a different client: a fresh sim loads a host snapshot and ends up with the same arena
    const c = loadSim(); c.load(JSON.parse(JSON.stringify(snap)));
    check(geom(c) === g1 && c.run('stageOn') === true, 'state: a fresh client loading the snapshot has the same arena and toggle');
    const lg = fresh(); goto(lg, 'large'); const sn = lg.save(); goto(lg, 'normal'); lg.load(sn);
    check(lg.run('ball.r') === 32, 'state: ball size comes back with the snapshot');
}
{ // replay determinism with stage changes during the replayed stretch
    const KEYS = ['l', 'r', 'up', 'dn', 'z', 'x', 'sp'];
    const rng = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
    for (const seed of [3, 7, 11]) {
        const r = rng(seed * 7919), cur = [0, 1].map(() => Object.fromEntries(KEYS.map(k => [k, false]))), inputs = [];
        for (let t = 0; t < 1800; t++) { for (const c of cur) for (const k of KEYS) if (r() < (k === 'sp' ? 0.012 : k === 'z' ? 0.03 : 0.02)) c[k] = !c[k]; inputs.push(cur.map(c => ({ ...c }))); }
        const sim = fresh(); sim.run("players.forEach(p => p.special = 'dash')");
        const step = t => {
            for (let i = 0; i < 2; i++) { sim.ctx.__k = inputs[t][i]; sim.run(`Object.assign(players[${i}].keys, __k)`); }
            if (t % 130 === 129) sim.run("stage.cd = 0; stageAdvance('hit')"); // a change every ~1 s, deterministic from the tick
            sim.tick();
        };
        let saved, hashes = [];
        for (let t = 0; t < 1800; t++) { if (t === 500) saved = sim.save(); step(t); if (t >= 500 && t % 40 === 0) hashes.push(sim.hash()); }
        const final = sim.hash();
        sim.load(JSON.parse(JSON.stringify(saved)));
        const re = [];
        for (let t = 500; t < 1800; t++) { step(t); if (t % 40 === 0) re.push(sim.hash()); }
        const ok = re.length === hashes.length && re.every((h, i) => h === hashes[i]) && sim.hash() === final;
        check(ok, `replay seed ${seed}: bit-identical across stage changes (${hashes.length} checkpoints)`);
        check(sim.run('Number.isFinite(ball.x) && players.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))'), `replay seed ${seed}: nothing went NaN`);
    }
}
console.log(`${passes} passed, ${fails} failed`);
console.log(fails ? `\n${fails} FAILURE(S)` : '\nall good');
process.exit(fails ? 1 : 0);
