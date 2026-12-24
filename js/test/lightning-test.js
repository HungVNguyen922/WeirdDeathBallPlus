// Headless tests for LIGHTNING (physics/lightning.js) and the weight-first Mines key. Run:  node js/test/lightning-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), run = e => sim.run(e), tick = n => { for (let i = 0; i < n; i++) sim.tick(); };
const key = o => run('Object.assign(players[0].keys,' + JSON.stringify(o) + ')');
const fresh = () => {
    run('resetMatch()'); run('pause = 0; pick.on = false; ai.forEach(a => a.on = false)');
    run("players[0].special = 'lightning'; players[0].special2 = 'dash'; players.forEach(p => { for (const k in p.cd) p.cd[k] = 0 }); pegs.length = 0; decoys.length = 0; projectiles.length = 0; clearLightning(); players[0].x = 150; players[0].y = 250; players[0].vx = players[0].vy = 0; players[1].x = 900; players[1].y = 250; players[1].vx = players[1].vy = 0; ball.x = 700; ball.y = 100; ball.vx = ball.vy = 0");
    run("players.forEach(p => { p.g = 0 })");
};
// hold the key for `n` ticks (optionally with weight / an arrow), then let go
const hold = (n, o = {}) => { key(Object.assign({ sp: true }, o)); tick(n); };
const release = () => { key({ sp: false, x: false, l: false, r: false }); tick(1); };
fresh();
check(run("ABILITY.lightning.cd === LIGHTNING_COOLDOWN && PICK_LIST.includes('lightning') && LIGHTNING_W === 2 * PL && LIGHTNING_CAP_R === 2 * PL"), 'ability table, pick list, 2 PL wide strike, 2 PL cap');
// 1. holding forms a cloud; it is steered with the arrows and you stand still
fresh();
hold(5);
check(run("!!players[0].casting('lightning')"), 'holding the key starts a cloud');
const cx0 = run("players[0].casting('lightning').cx");
hold(30, { r: true });
const cx1 = run("players[0].casting('lightning').cx");
check(cx1 > cx0 + 80, 'the right arrow steers the cloud right (' + cx0.toFixed(0) + ' -> ' + cx1.toFixed(0) + ')');
check(Math.abs(run('players[0].x') - 150) < 5, 'the player does not run while steering the cloud');
hold(60, { r: false, l: true });
check(run("players[0].casting('lightning').cx") < cx1 - 60, 'the left arrow steers it back');
release();
check(!run("players[0].casting('lightning')") && run('lightning.strikes.length') === 1, 'letting go strikes once');
// 2. the hitbox: a 2 PL column plus a 2 PL half-circle on the floor
fresh();
const S = (up) => run(`({ x: 400, up: ${up}, fy: FLOOR_Y })`);
run('globalThis.__s = { x: 250, up: false, fy: FLOOR_Y }');
const inn = (x, y, r = 0) => run(`lightIn(__s, ${x}, ${y}, ${r})`);
check(inn(250, 5) && inn(250 + 15, 200), 'inside the column, ceiling to floor');
check(!inn(250 + 40, 200), 'outside the column is outside');
const fy = run('FLOOR_Y'), R = run('LIGHTNING_CAP_R');
check(inn(250 + R - 5, fy - 3) && !inn(250 + R + 40, fy - 3), 'the half-circle on the floor reaches 2 PL from the strike');
check(!inn(250 + R * 0.9, fy - R * 0.9 - 30 + 0), 'a point up-and-out of the cap, past the column, is not hit');
run('globalThis.__s = { x: 250, up: true, fy: FLOOR_Y }');
check(inn(250 + R - 5, 3) && !inn(250 + R - 5, fy - 3), 'weight: the half-circle is on the ceiling instead');
// 2b. on a slope the disc is flush with the ground: it follows the middle peak instead of cutting into it
{
    fresh();
    const pk = run('lightFloorY(NETX)'), nx = run('NETX');
    run('globalThis.__s = { x: NETX, up: false, fy: lightFloorY(NETX) }');
    const gy = run('lightFloorY(NETX - 40)');
    check(pk < run('FLOOR_Y') && gy > pk && gy < run('FLOOR_Y'), 'the middle peak is higher than the floor beside it (peak ' + pk + ', 40 u off ' + gy.toFixed(1) + ')');
    check(inn(nx - 40, gy - 6), 'the disc reaches the air right above the slope');
    check(!inn(nx - 40, gy + 8), 'but never below the slope surface');
    check(inn(nx - 55, run('lightFloorY(NETX - 55)') - 3), 'and keeps following the slope further down it');
    const pts = JSON.parse(run('JSON.stringify(lightRegion(__s))'));
    check(pts.length > 20 && pts.every(q => q.bot > q.top && q.bot <= run('FLOOR_Y') + 0.01), 'the outline is one shape, flush with the ground');
    check(pts.some(q => q.top === 0) && pts.some(q => q.top > 100), 'column from the ceiling plus the disc above the ground');
}
// 3. a tap: enemy stunned and thrown down, the ball and an arrow slammed down (sideways speed kept), a teammate-free caster untouched
const place = () => { // (re-run just before the release, so a long hold does not let things drift out of the column)
    run("pause = 0; over = false; players[1].x = 500; players[1].y = 330; players[1].vx = players[1].vy = 0");
    run("ball.x = 505; ball.y = 90; ball.vx = 300; ball.vy = -200");
    if (run('typeof __a !== "undefined" && projectiles.includes(__a)'))
        run("__a.x = 480; __a.y = 200; __a.vx = 200; __a.vy = -100");
};
const setup = () => {
    fresh(); run("players[0].x = 150; players[0].y = 250");
    run("globalThis.__a = spawnProjectile('arrow', players[1], 470, 150, 200, -100, { stuck: false })");
    place();
};
const strikeAt = (x, o = {}, n = 8, pre = place) => { // aim the cloud at x, hold n ticks, let go
    key({ sp: true }); tick(2);
    key(Object.assign({ sp: true }, o)); tick(n);
    run(`players[0].casting('lightning').cx = ${x}; players[0].casting('lightning').cv = 0`);
    pre();
    key({ sp: false, x: false, l: false, r: false }); tick(1);
};
setup(); strikeAt(500);
check(run('players[1].stunT') > 0.45 && run('players[1].stunT') < 0.6, 'a tap stuns the enemy in the column (' + run('players[1].stunT').toFixed(2) + ' s)');
check(run('players[1].vy') >= run('LIGHTNING_PLAYER_V') - 30, 'and throws them downward (vy ' + run('players[1].vy').toFixed(0) + ')');
check(run('ball.vy') >= run('LIGHTNING_DROP_MIN') - 1 && Math.abs(run('ball.vx') - 300) < 60, 'the death ball is slammed down (vy ' + run('ball.vy').toFixed(0) + ') and keeps its sideways speed');
check(run('__a.vy') >= run('LIGHTNING_DROP_MIN') - 1 && run('projectiles.includes(__a)'), 'an arrow is slammed down and survives a tap');
check(run('players[0].stunT') === 0, 'the caster is not stunned');
check(run('players[0].cd.lightning') > 4.9 && run('players[0].cd.lightning') <= 12, 'a tap has the short cooldown (' + run('players[0].cd.lightning').toFixed(1) + ' s)');
// a strike elsewhere hits nothing
setup(); strikeAt(250);
check(run('players[1].stunT') === 0 && run('ball.vy') < 0 && run('__a.vy') < 0, 'a strike beside them touches nothing');
// 4. a full charge: overcharge the enemy, destroy projectiles, only slam the death ball
setup(); strikeAt(500, {}, 490);
check(run('players[1].stunT') > 1.9 && run('players[1].stunT') <= 2, 'a full charge stuns for 2 s (' + run('players[1].stunT').toFixed(2) + ' s)');
check(run('players[1].gCool') > 5, 'and OVERCHARGES the enemy: their grapple is locked out (' + run('players[1].gCool').toFixed(1) + ' s)');
check(!run('projectiles.includes(__a)'), 'a full charge destroys the arrow');
check(run('ball.vy') >= run('LIGHTNING_DROP_MAX') - 1 && run('!!ball'), 'but only slams the death ball (vy ' + run('ball.vy').toFixed(0) + ')');
check(run('players[0].cd.lightning') > 11, 'a full charge has the full cooldown');
setup(); strikeAt(500, {}, 240);
check(run('players[1].stunT') > 1.0 && run('players[1].stunT') < 1.4 && run('players[1].gCool') === 0, 'half of the 4 s charge: about 1.2 s of stun, no overcharge (' + run('players[1].stunT').toFixed(2) + ' s)');
setup(); strikeAt(500);
check(run('players[1].gCool') === 0, 'a tap does not overcharge');
// decoys: slammed by a tap, destroyed by a full charge
setup(); run("spawnDecoy(players[1], 500, 200)"); strikeAt(500, {}, 8, () => { place(); run("decoys[0].x = 500; decoys[0].y = 200; decoys[0].vx = decoys[0].vy = 0"); });
check(run('decoys.length') === 1 && run('decoys[0].vy') >= run('LIGHTNING_DROP_MIN') - 1, 'a decoy is slammed by a tap');
setup(); run("spawnDecoy(players[1], 500, 200)"); strikeAt(500, {}, 490, () => { place(); run("decoys[0].x = 500; decoys[0].y = 200"); });
check(run('decoys.filter(d => !d.dead).length') === 0, 'a decoy is destroyed by a full charge');
// 5. weight reverses it
setup();
strikeAt(500, { x: true }, 8, () => { place(); run("players[1].y = 330; ball.y = 400; ball.vy = 100; __a.y = 380; __a.vy = 100"); });
check(run('lightning.strikes[0] && lightning.strikes[0].up'), 'weight held at the release: the strike goes up');
check(run('players[1].vy') <= -run('LIGHTNING_PLAYER_V') + 30 && run('ball.vy') <= -run('LIGHTNING_DROP_MIN') + 1 && run('__a.vy') <= -run('LIGHTNING_DROP_MIN') + 1, 'enemy, ball and arrow are thrown upward');
// 6. teammates are never stunned
fresh(); run('players[1].team = 0'); run("players[1].x = 500; players[1].y = 300"); strikeAt(500);
check(run('players[1].stunT') === 0, 'a teammate in the column is not stunned');
// 7. stun cancels the cloud, no strike
fresh(); hold(10); run('players[0].stunT = 1'); tick(2);
check(!run("players[0].casting('lightning')") && run('lightning.strikes.length') === 0, 'a stunned caster loses the storm (no strike)');
// 8. it fades, and is saved / loaded with the game state
fresh(); hold(5); release();
const snap = run('JSON.stringify(saveState())');
tick(60);
check(run('lightning.strikes.length') === 0, 'the strike is drawn for a moment, then gone');
run('loadState(JSON.parse(' + JSON.stringify(snap) + '))');
check(run('lightning.strikes.length') === 1, 'save -> load brings the strike back');
// 9. MINES: weight + key blows them up (any time, whatever the cooldown); the key alone plants
fresh();
run("players[0].special = 'mines'; clearMines()");
run("mines.push({ id: 99, x: 700, y: FLOOR_Y, lift: 0, nx: 0, ny: -1, n: 1, owner: players[0], team: 0, flash: 0 })");
run("players[1].x = 700; players[1].y = FLOOR_Y - 20; players[1].vx = players[1].vy = 0");
run("players[0].cd.mines = 3");
key({ x: true, sp: true }); tick(2); key({ x: false, sp: false }); tick(2);
check(run('mines.length') === 0, 'weight + mines blows the mine up even while the plant is on cooldown');
check(Math.abs(run('players[1].vx')) + Math.abs(run('players[1].vy')) > 100, 'and it kicks the enemy');
fresh(); run("players[0].special = 'mines'; clearMines(); players[0].x = 300; players[0].y = FLOOR_Y - 30");
key({ sp: true }); tick(2); check(run("players[0].casting('mine') || mines.length > 0 ? true : false"), 'the key alone plants'); key({ sp: false });
// 10. AWAKENED cannot die in a goal: it is put back at its spawn, no point conceded; without it the goal still kills
fresh(); run("players[0].special = 'awakened'; score[0] = score[1] = 0");
run("players[0].setAwake(true); players[0].x = -40; players[0].y = 300; players[0].cd.dash = 3; stepPortals()");
check(run('players[0].alive') && Math.abs(run('players[0].x') - run('players[0].sx')) < 5 && run('players[0].awakeT') > 0, 'Awakened in a goal: alive, back at spawn, still awake');
check(run('score[0]') === 0 && run('score[1]') === 0 && run('players[0].cd.dash') > 2, 'no point conceded, cooldowns carried on');
fresh(); run("players[0].x = -40; players[0].y = 300; stepPortals()");
check(!run('players[0].alive'), 'without Awakened the goal still kills');
// 10b. Awakened + Thorns: run into the enemy goal for +1 (not 1 for 1); their own score line just sends them home
if (run("typeof thornsStep === 'function'")) {
    fresh(); run("players[0].setAwake(true); players[0].setThorns(true); players[0].y = 300; players[0].x = W + OUT_D + 2; thornsFree = null; thornsBonus = null; thornsStep()");
    check(run('thornsFree') === 0 && run('thornsBonus') !== 0 && run('players[0].alive'), 'Awakened Thorns at the enemy score line: a point for their team only (thornsFree ' + run('thornsFree') + ')');
    fresh(); run("players[0].setAwake(true); players[0].setThorns(true); players[0].y = 300; players[0].x = -OUT_D - 2; thornsFree = null; thornsStep()");
    check(run('players[0].alive') && Math.abs(run('players[0].x') - run('players[0].sx')) < 5 && run('players[0].thornT') > 0, 'Awakened Thorns at their OWN score line: sent home, still spiked, nothing conceded');
}
// 11. Echo only remembers REAL specials: the AI's look-ahead copies must not set it
fresh(); run("echoLast = 'lightning'; const c = aiClone(players[1]); c.special = 'plinko'; c.cd.plinko = 0; c.keys.sp = true; c.keys.sp2 = false; c.stepCasts(ball)");
check(run('echoLast') === 'lightning', "an AI planning copy starting Plinko does not overwrite what Echo copies");
// 12. THORNS in a goal: the grapple hooks the goal's own floor / hatchet, not the arena's flat floor that is not there
fresh(); run("players[0].setThorns(true); players[0].x = -90; players[0].y = 560; players[0].vx = players[0].vy = 0");
const cands = JSON.parse(run("JSON.stringify(players[0].candidates(ball).map(c => ({ x: c.p.x, y: c.p.y, g: c.ground })))"));
check(!cands.some(c => c.g && Math.abs(c.x - -90) < 1 && Math.abs(c.y - run('FLOOR_Y')) < 1), 'no hook on the invisible flat floor inside a goal');
check(cands.some(c => c.g && c.x < 0), 'but the goal\'s own floor / hatchet can be hooked');
fresh(); run("players[0].setThorns(false); players[0].x = 300; players[0].y = 560");
check(JSON.parse(run("JSON.stringify(players[0].candidates(ball).map(c => ({ x: c.p.x, y: c.p.y, g: c.ground })))")).some(c => c.g && Math.abs(c.y - run('FLOOR_Y')) < 1), 'outside a goal the floor is hookable as before');
// 13. HOPPER can be Echoed: the hop itself (the second slot's copy gets its own cooldown)
fresh(); run("players[0].special = 'swerve'; players[0].special2 = 'echo'; players[0].dual = true; echoLast = 'hopper'; players[0].x = 300; players[0].y = FLOOR_Y - players[0].r; players[0].vx = players[0].vy = 0"); tick(2);
key({ sp2: true }); tick(1); key({ sp2: false });
check(run("players[0].special2") === 'hopper' && (run('players[0].hopT') > 0 || run('players[0].cd.hopper') > 0), 'Echo becomes Hopper and the hop fires (hopT ' + run('players[0].hopT').toFixed(2) + ')');
check(run('THORNS_COOLDOWN') === 10, 'Thorns cooldown is 10 s');
console.log(fails ? '\n' + fails + ' FAILED' : '\nall good');
process.exit(fails ? 1 : 0);
