// Regression checks for Awakened ball offense and Split body selection.
// Run: node js/test/ai-awakened-split-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const awakened = sim.run(`(() => {
    resetMatch();
    const me = players[0], atk = aiGoalSign(me), k = aiNoKeys();
    me.cd.awakened = 0; me.awakeT = 0; me.casts = []; me.onBall = false;
    for (const p of players) { p.onBall = false; p.tball = null; }
    ball.x = me.x + atk * 360; ball.y = me.y; ball.vx = 0; ball.vy = 0;
    aiSpAwakened(me, ai[me.id], k);
    return { pressed: !!k.sp, gap: Math.hypot(ball.x - me.x, ball.y - me.y) };
})()`);
check(awakened.pressed, 'Awakened can activate for a nearby loose ball without requiring a nearby opponent');

const arbitration = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], atk = aiGoalSign(me), side = aiSide(me);
    for (const p of players) { p.onBall = false; p.tball = null; }
    me.x = NETX - atk * 300; me.y = H * 0.55; me.cd.awakened = 0; me.awakeT = 0;
    ball.x = NETX + atk * 250; ball.y = H * 0.55; ball.vx = 0; ball.vy = 0;
    A.tactical = aiTacticalEvaluate(me, A);
    const awakenedArbitration = aiTacticalArbitrateSpecials(me, A, [['sp', 'awakened']]);
    me.cd.split = 0; me.clones = []; me.s = 1; me.r = SPLIT_BASE_R; me.ground = true;
    me.x = NETX - side * 20; me.y = FLOOR_Y - me.r;
    for (const p of players) if (p !== me) p.x = me.x < NETX ? W - 80 : 80;
    A.tactical = aiTacticalEvaluate(me, A);
    const splitArbitration = aiTacticalArbitrateSpecials(me, A, [['sp', 'split']]);
    return { awakenedWinner: awakenedArbitration.winner && awakenedArbitration.winner.id, splitWinner: splitArbitration.winner && splitArbitration.winner.id };
})()`);
check(arbitration.awakenedWinner === 'awakened' && arbitration.splitWinner === 'split', 'special arbitration selects loose-ball Awakened and offensive Split setup opportunities');

const focusIndependent = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], k = aiNoKeys();
    me.awakeT = 5; me.onBall = false;
    for (const p of players) { p.onBall = false; p.tball = null; }
    ball.x = me.x + aiGoalSign(me) * 260; ball.y = me.y; ball.vx = 0; ball.vy = 0;
    AIB = players.find(q => q.team !== me.team);
    aiAwakeRun(me, A, k);
    return { job: !!(A.aw && A.aw.job), slam: !!(A.aw && A.aw.slam), focusIsBall: AIB === ball };
})()`);
check(!focusIndependent.focusIsBall && focusIndependent.job, 'Awakened starts a ball-slam evaluation even when tactical focus is not the ball');

const split = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], atk = aiGoalSign(me), k = aiNoKeys();
    me.casts = []; me.onBall = false; me.splitLock = 0; me.ground = true;
    me.x = NETX + atk * 300; me.y = FLOOR_Y - me.r;
    me.clones = [{ x: NETX - atk * 260, y: me.y, vx: 0, vy: 0, s: 0.5, r: splitR(0.5), lock: 0, own: me.id }];
    me.s = 0.5; me.r = splitR(0.5);
    ball.x = NETX - atk * 260; ball.y = me.y; ball.vx = 0; ball.vy = 0;
    for (const p of players) { p.onBall = false; p.tball = null; }
    aiSpSplit(me, A, k);
    return { switch: !!(k.sp && k.x), gap: Math.hypot(me.x - me.clones[0].x, me.y - me.clones[0].y) };
})()`);
check(split.switch, 'Split switches control to the body better positioned to pressure the loose ball');

const splitCreate = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], atk = aiGoalSign(me), s = aiSide(me), k = aiNoKeys();
    me.casts = []; me.onBall = false; me.cd.split = 0; me.clones = []; me.s = 1; me.r = SPLIT_BASE_R;
    me.ground = true; me.x = NETX - s * 20; me.y = FLOOR_Y - me.r;
    ball.x = NETX + atk * 220; ball.y = H * 0.55; ball.vx = 0; ball.vy = 0;
    for (const p of players) { p.onBall = false; p.tball = null; if (p !== me) p.x = me.x < NETX ? W - 80 : 80; }
    aiSpSplit(me, A, k);
    return { split: !!k.sp, upward: !!k.up, towardNet: s > 0 ? !!k.r : !!k.l };
})()`);
check(splitCreate.split && !splitCreate.upward && splitCreate.towardNet, 'Split establishes horizontal two-sided coverage by sending the active half through the net');


const splitCarrier = sim.run(`(() => {
    resetMatch(); setAILevel(0);
    const me = players[0], foe = players.find(q => q.team !== me.team), A = ai[me.id], atk = aiGoalSign(me), side = aiSide(me);
    me.clones = []; me.s = 1; me.r = SPLIT_BASE_R; me.cd.split = 0; me.ground = true; me.onBall = false;
    me.x = NETX - side * 20; me.y = FLOOR_Y - me.r;
    foe.x = NETX + atk * 180; foe.y = FLOOR_Y - foe.r; foe.onBall = true; foe.tball = ball;
    ball.x = foe.x; ball.y = foe.y; ball.vx = 0; ball.vy = 0;
    A.tactical = { intent: 'attack', level: 0, urgency: 0, candidates: [], teamPlan: { role: 'solo' } };
    const proposal = aiTacticalSpecialProposal(me, A, 'split', 0);
    const k = aiNoKeys(); aiSpSplit(me, A, k);
    return { ready: proposal.ready, score: proposal.score, pressed: !!k.sp };
})()`);
check(splitCarrier.ready && splitCarrier.pressed, 'Split can establish coverage while an enemy carries the ball on the attacking side');

const swapPriority = sim.run(`(() => {
    resetMatch(); setAILevel(0);
    const me = players[0], foe = players.find(q => q.team !== me.team), A = ai[me.id], atk = aiGoalSign(me), side = aiSide(me);
    me.ground = true; me.onBall = false; me.casts = []; me.cd.swap = 0;
    foe.x = NETX + atk * 180; foe.y = FLOOR_Y - foe.r; foe.onBall = true; foe.tball = ball; foe.casts = [];
    ball.x = foe.x; ball.y = foe.y; ball.vx = 0; ball.vy = 0;
    A.tactical = { intent: 'attack', level: 0, urgency: 0, candidates: [], teamPlan: { role: 'solo' } };
    const proposal = aiTacticalSpecialProposal(me, A, 'swap', 0);
    const k = aiNoKeys(); aiSpSwap(me, A, k);
    return { ready: proposal.ready, score: proposal.score, hold: A.eHold || 0, plan: A.sp && A.sp.id };
})()`);
check(swapPriority.ready && swapPriority.score > 76 && swapPriority.hold > 0, 'Swap arbitration gives the steal handler enough opportunities to accumulate its hold timer');

const shotLane = sim.run(`({
    upward: aiShotLaneValue('shootU', 300, false),
    flat: aiShotLaneValue('shootF', 300, false),
    pike: aiShotLaneValue('shootU', 300, true),
    backward: aiShotLaneValue('shootU', -100, false)
})`);
check(shotLane.upward > shotLane.flat && shotLane.pike < 0 && shotLane.backward < 0, 'grapple shot evaluation prefers a forward upward lane and penalizes pike-bound or backward releases');

if (fails) process.exit(1);
console.log('\nAll Awakened / Split checks passed.');
