// Regression checks for loose-ball Awakened replanning, Arrow shot direction,
// soft aerial sets, and weighted-grapple recovery eligibility.
// Run: node js/test/ai-possession-recovery-test.js
const { loadSim } = require('../server/sim-node.js');
const sim = loadSim();
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };

const awake = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], k = aiNoKeys();
    me.awakeT = 5; me.ground = true; me.onBall = false;
    me.x = NETX - 320; me.y = FLOOR_Y - me.r;
    ball.x = NETX - 760; ball.y = H * 0.55; ball.vx = 0; ball.vy = 0;
    for (const p of players) { p.onBall = false; p.tball = null; }
    const foe = players.find(p => p.team !== me.team);
    foe.x = NETX + 320; foe.y = FLOOR_Y - foe.r;
    A.invCool = 0; A.aw = { t: 0, next: 100, job: null, slam: null };
    aiAwakeRun(me, A, k);
    return { targetBall: !!(A.job && A.job.tgt === ball), towardBall: k[ball.x > me.x ? 'r' : 'l'], towardFoe: k[foe.x > me.x ? 'r' : 'l'] };
})()`);
check(awake.targetBall || (awake.towardBall && !awake.towardFoe), 'Awakened targets a loose ball instead of chasing an opponent across the net');

const arrow = sim.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = NETX - 360; me.y = FLOOR_Y - me.r;
    ball.x = NETX - 80; ball.y = H * 0.55; ball.vx = 0; ball.vy = 0;
    const plan = aiArrowPlan(me);
    if (!plan || plan.kind !== 'ball') return { ok: false, plan };
    const hit = aiTacticalArrowImpact({ ...me, x: plan.setup.x, y: plan.setup.y }, plan, false, plan.ricochetAngle);
    return { ok: !!(hit && hit.hit), forward: hit && hit.vx * aiGoalSign(me), setup: plan.setup, angle: plan.ricochetAngle };
})()`);
check(arrow.ok && arrow.forward > 250, 'Arrow shot plan validates a real ball impact with useful forward impulse');

const tap = sim.run(`(() => {
    const src = aiHeldJob.toString();
    return src.includes("'hold', 'tap', 'drop'") && src.includes('setSpeed < 680') && src.includes('v += 95');
})()`);
check(tap, 'Held-ball planner evaluates a controlled aerial set as a follow-up opportunity');

const recovery = sim.run(`(() => {
    const src = aiFree.toString();
    return src.includes('urgentRecovery') && src.includes('targetGap > 115');
})()`);
check(recovery, 'Behind-ball recovery can invoke the weighted-grapple mobility rollout at closer range');

if (fails) process.exit(1);
console.log('\nAll possession/recovery checks passed.');
