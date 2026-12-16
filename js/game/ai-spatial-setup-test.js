// Validates spatial waypoint planning for multi-node accelerator plays.
// Run: node js/test/ai-spatial-setup-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();
const first = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[me.id];
    me.x = NETX - aiSide(me) * 300; me.y = aiFloorY(me.x) - me.r; me.ground = true;
    ball.x = NETX + aiSide(me) * 500; ball.y = 100; ball.vx = 0; ball.vy = 0;
    for (const q of players) if (q !== me) { q.x = NETX + aiSide(me) * 500; q.y = 100; }
    const foes = aiFoes(me), d = aiTacticalEvaluate(me, A);
    return aiTacticalSpecialTrigger(me, A, 'accelerator', d, foes, foes[0] || null, foes.length ? Math.hypot(foes[0].x-me.x, foes[0].y-me.y) : Infinity);
})()`);
check(first.eligible && first.setupTarget && first.setupTarget.stage === 'first-node', 'a safe future first-node waypoint is proposed before the AI reaches it');
check(Number.isFinite(first.setupTarget && first.setupTarget.x), 'the first-node waypoint has a finite arena coordinate');
const second = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[me.id], side = aiSide(me);
    me.x = NETX - side * 300; me.y = aiFloorY(me.x) - me.r; me.ground = true;
    ball.x = NETX + side * 500; ball.y = 100; ball.vx = 0; ball.vy = 0;
    for (const q of players) if (q !== me) { q.x = NETX + side * 500; q.y = 100; }
    statics.push({ id: 9999, type: 'accelerator', owner: me, x: NETX - side * 220, y: aiFloorY(NETX - side * 220) - me.r });
    const foes = aiFoes(me), d = aiTacticalEvaluate(me, A);
    const p = aiTacticalSpecialTrigger(me, A, 'accelerator', d, foes, foes[0] || null, foes.length ? Math.hypot(foes[0].x-me.x, foes[0].y-me.y) : Infinity);
    return { ...p, nodeX: NETX - side * 130 };
})()`);
check(second.eligible && second.setupTarget && second.setupTarget.stage === 'second-node', 'an existing node produces a planned second-node waypoint');
check(second.setupTarget && Math.abs(second.setupTarget.x - (second.nodeX)) > 60 && Math.abs(second.setupTarget.x - (second.nodeX)) < 380, 'the second waypoint deliberately spaces the route nodes within the valid home-side area');
const committed = sim.run(`(() => {
    const A = ai[players[0].id];
    aiSequenceCommit(A, { id: 'accelerator', slot: 0, trigger: { setupTarget: { x: 420, y: 700, stage: 'second-node' } }, sequence: { playbook: ['place-first-node'], followup: 'reposition', timing: { delay: 0 }, commitment: 0.1, confidence: 0.9, reason: 'test' } });
    return A.sequencePlan.setupTarget;
})()`);
check(committed && committed.x === 420 && committed.stage === 'second-node', 'the sequence executor retains the spatial waypoint with the selected play');
const movement = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[me.id], keys = aiNoKeys();
    me.x = 200; me.y = aiFloorY(me.x) - me.r; me.ground = true;
    ball.x = 850; ball.y = 100; ball.vx = ball.vy = 0;
    A.tactical = { intent: 'reposition' };
    A.sequencePlan = { action: 'accelerator', phase: 'selected', setupTarget: { x: 350, y: aiFloorY(350) - me.r, stage: 'first-node' } };
    AIB = ball; aiFree(me.id, me, A, keys);
    return { right: keys.r, left: keys.l, waypoint: A.spatialPlan && A.spatialPlan.x };
})()`);
check(movement.right && !movement.left && movement.waypoint === 350, 'ordinary movement steers toward the selected spatial waypoint');
if (fails) process.exit(1);
console.log('\nAll spatial setup checks passed.');
