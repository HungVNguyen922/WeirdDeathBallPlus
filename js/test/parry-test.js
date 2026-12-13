// PARRY (physics/player-collide.js): tap weight as you are about to hit something and you are thrown off it instead. Run: node js/test/parry-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
function fresh() {
    const sim = loadSim(), R = c => sim.run(c);
    R('swapOn = false; resetMatch()');
    R('ai[0].on = false; ai[1].on = false; players[0].invT = 0; players[1].x = 900; players[1].y = FLOOR_Y - 16');
    R('ball.x = 480; ball.y = 100; ball.vx = ball.vy = 0; ball.w = 0');
    R('globalThis.__parries = []; events.onParry = (p, x, y, ux, uy) => __parries.push([p.id, x, y, ux, uy])');
    return { sim, R };
}
const put = (R, x, y, vx, vy) => R(`(() => { const p = players[0]; p.x = ${x}; p.y = ${y}; p.vx = ${vx}; p.vy = ${vy}; p.rope = null; p.pending = null; p.keys.x = false; p.parryWin = 0; p.parryCd = 0; p.parryPrev = false; })()`);
const press = (R, on) => R(`players[0].keys.x = ${on}`);
const tick = (R, n = 1) => { for (let i = 0; i < n; i++) R('update()'); };

console.log('FLOOR');
{
    let { R } = fresh();
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 400); tick(R);
    check(R('players[0].vy') === 0 && R('players[0].ground'), 'no press: you land (vy 0, grounded)');
    ({ R } = fresh());
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 400); press(R, true); tick(R);
    check(R('players[0].vy') <= -260 && !R('players[0].ground') && R('__parries.length') === 1, 'press as you land: rebound upward at >= 260 u/s, not grounded, one parry event');
    check(R('__parries[0][3]') === 0 && R('__parries[0][4]') === -1, 'the event points away from the floor');
}
console.log('TIMING');
{
    let { R } = fresh();
    put(R, 300, 'FLOOR_Y - 16 - 40', 0, 400); press(R, true); tick(R, 3); press(R, false);
    tick(R, 30);
    check(R('__parries.length') === 0 && R('players[0].ground'), 'pressed too early (window gone before the landing): no parry');
    ({ R } = fresh());
    put(R, 300, 'FLOOR_Y - 16 - 40', 0, 400); press(R, true); tick(R, 30);
    check(R('__parries.length') === 0, 'weight already held when you land does nothing (it takes a fresh press)');
    ({ R } = fresh());
    put(R, 300, 'FLOOR_Y - 16 - 40', 0, 400); press(R, true); tick(R, 2); press(R, false); tick(R, 12);
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 400); R('players[0].parryPrev = false; players[0].parryCd = 0.3'); press(R, true); tick(R);
    check(R('__parries.length') === 0, 'a window that caught nothing leaves a cooldown: mashing weight again straight away parries nothing');
    ({ R } = fresh());
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 300); press(R, true); tick(R); press(R, false); tick(R, 2);
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 400); R('players[0].parryCd = 0.3'); press(R, true); tick(R);
    check(R('__parries.length') === 1, 'after a parry only a short cooldown applies');
    ({ R } = fresh());
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 60); press(R, true); tick(R);
    check(R('__parries.length') === 0, 'a gentle touch (under 140 u/s) is not a hit');
}
console.log('CEILING AND WALLS');
{
    let { R } = fresh();
    put(R, 300, 16.5, 0, -400); press(R, true); tick(R);
    check(R('players[0].vy') >= 260 && R('__parries.length') === 1, 'ceiling: thrown back down');
    ({ R } = fresh());
    put(R, 16.5, 300, -400, 0); R('players[0].vy = 0'); press(R, true); tick(R);
    check(R('players[0].vx') >= 260, 'left wall: thrown back right');
    ({ R } = fresh());
    put(R, 'W - 16.5', 300, 400, 0); press(R, true); tick(R);
    check(R('players[0].vx') <= -260, 'right wall: thrown back left');
}
console.log('SLOPES AND PLATFORMS');
{
    let { R } = fresh();
    // the middle peak's left face: drop onto a ramp from above, one tick before contact
    const seg = R('JSON.stringify(SEGS.find(sg => sg[1] !== sg[3] && Math.abs(sg[0] - NETX) < 200 && sg[1] > H / 2))');
    put(R, 445, 'FLOOR_Y - 200', 0, 0);
    R('players[0].vy = 500'); // fall onto the slope, find the tick just before it lands
    let pressed = false, parried = 0;
    for (let i = 0; i < 400 && !parried; i++) {
        const near = R('(() => { let m = 1e9; for (const sg of SEGS) { const q = nearestOnSeg(sg, players[0].x, players[0].y); m = Math.min(m, Math.hypot(players[0].x - q.x, players[0].y - q.y)); } return m - players[0].r; })()');
        if (!pressed && near < 6 && near > 0) { press(R, true); pressed = true; }
        tick(R);
        parried = R('__parries.length');
    }
    check(parried === 1, 'a ramp or the peak can be parried too ' + (seg ? '' : '(none found)'));
}
console.log('THE DEATH BALL');
{
    let { R } = fresh();
    put(R, 300, 'FLOOR_Y - 16', 0, 0);
    R('ball.x = 300 + 16 + 14 + 3; ball.y = FLOOR_Y - 16; ball.vx = -500; ball.vy = 0');
    tick(R);
    check(!R('players[0].alive'), 'control: the ball kills');
    ({ R } = fresh());
    put(R, 300, 'FLOOR_Y - 16', 0, 0);
    R('ball.x = 300 + 16 + 14 + 3; ball.y = FLOOR_Y - 16; ball.vx = -500; ball.vy = 0'); press(R, true);
    tick(R);
    check(R('players[0].alive') && R('ball.vx') > 0 && R('__parries.length') === 1, 'with a parry the ball is thrown back away from you and nobody dies');
    check(R('Math.hypot(ball.x - players[0].x, ball.y - players[0].y) > players[0].r + ball.r'), 'and it is pushed clear, so it cannot kill you the next tick');
    tick(R, 5);
    check(R('players[0].alive'), 'still alive a moment later');
}
console.log('ARROWS');
{
    let { R } = fresh();
    R('players[0].team = 0; players[0].x = 300; players[0].y = FLOOR_Y - 16');
    R('globalThis.__a = { x: 300 + 18, y: FLOOR_Y - 16, vx: -900, vy: 0, team: 1, owner: players[1], ang: Math.PI, stuck: false, spent: false }');
    press(R, true); R('players[0].parryTick()');
    const used = R('arrowStrike(__a)');
    check(used === false && R('players[0].alive') && R('__a.vx') > 0, 'a parried arrow is not used up and flies away from you');
    ({ R } = fresh());
    R('players[0].x = 300; players[0].y = FLOOR_Y - 16');
    R('globalThis.__a = { x: 300 + 18, y: FLOOR_Y - 16, vx: -900, vy: 0, team: 1, owner: players[1], ang: Math.PI, stuck: false, spent: false }');
    R('arrowStrike(__a)');
    check(!R('players[0].alive') === R('ARROW_KILLS') || !R('ARROW_KILLS'), 'control: without a parry the arrow hurts as before');
}
console.log('WHO PARRIES');
{
    const { R } = fresh();
    R('ai[0].on = true');
    put(R, 300, 'FLOOR_Y - 16 - 0.5', 0, 400); press(R, true); tick(R);
    check(R('__parries.length') === 0, 'an AI-controlled seat does not parry');
    const t = R('(() => { const c = new Player(0); c.sim = true; return c.parryOn(); })()');
    check(t === false, "the AI's throwaway look-ahead copies never parry");
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall parry checks passed');
process.exit(fails ? 1 : 0);
