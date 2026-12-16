// Regression tests for opportunistic grapple interception and decision diagnostics.
// Run: node js/test/ai-grapple-intercept-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const lateral = sim.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = 300; me.y = H - 160; me.vx = 0; me.vy = 0;
    ball.x = 150; ball.y = H - 160; ball.vx = 500; ball.vy = 0;
    aiFcMap.clear();
    return { classic: aiArrival(me), opportunistic: aiInterceptArrival(me) };
})()`);
check(lateral.classic === null, 'legacy incoming-shot detector does not classify a lateral pass as a defensive arrival');
check(!!lateral.opportunistic && lateral.opportunistic.kind === 'opportunistic', 'new path scan recognizes a lateral ball pass within grapple reach');
check(lateral.opportunistic.t >= 0.18 && lateral.opportunistic.t <= 1.9, 'opportunistic interception is scheduled inside the useful reaction window');

const distant = sim.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = 300; me.y = H - 40;
    ball.x = 150; ball.y = 80; ball.vx = 500; ball.vy = 0;
    aiFcMap.clear();
    return aiInterceptArrival(me);
})()`);
check(distant === null, 'path scan does not create a grapple opportunity for a ball outside vertical reach');

const live = loadSim();
live.run(`resetMatch(); setAILevel(10); ai[0].on = true; ai[1].on = false;
    players[0].x = 300; players[0].y = FLOOR_Y - players[0].r; players[0].vx = 0; players[0].vy = 0;
    ball.x = 150; ball.y = H - 150; ball.vx = 500; ball.vy = 0; aiFcMap.clear();`);
for (let i = 0; i < 100; i++) live.run('update()');
const liveResult = live.run(`({ checks: aiStats.opportunityChecks || 0, decision: ai[0].grappleDecision, onBall: players[0].onBall, opportunistic: !!(ai[0].hs && ai[0].hs.opportunistic) })`);
check(liveResult.checks > 0, 'live AI loop starts an opportunistic grapple evaluation for a lateral pass');
check(liveResult.onBall && liveResult.opportunistic, 'live interception progresses into a grapple latch tagged for opportunistic follow-through');

const tap = sim.run(`(() => {
    const me = players[0], hs = { t: 0.30, plan: 'tap', dashT: null, n: 0 }, k = aiNoKeys();
    aiHeldKeys(me, ball, hs, k); const held = k.z;
    hs.t = 0.36; const k2 = aiNoKeys(); aiHeldKeys(me, ball, hs, k2);
    return { held, released: !k2.z };
})()`);
check(tap.held && tap.released, 'short tap plan releases after its controlled momentum-transfer window');

const diagnostics = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[0];
    me.gCharge = 0.2; me.gCool = 0; me.ground = true;
    ai[0].on = true;
    aiFree(0, me, A, aiNoKeys());
    return A.grappleDecision;
})()`);
check(diagnostics && diagnostics.status === 'not-seeking' && diagnostics.reason === 'grip-meter-low', 'AI records why it is not attempting a grapple when grip meter is insufficient');

if (fails) process.exit(1);
console.log('\nAll grapple interception checks passed.');
