// Regression tests for decoy-aware grapple planning and anti-stagnation recovery.
// Run: node js/test/ai-stagnation-recovery-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const decoyRollout = sim.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = 300; me.y = H - 80; me.vx = 0; me.vy = 0;
    ball.x = 520; ball.y = H - 80; ball.vx = 0; ball.vy = 0;
    const d = new Ball(); d.x = 390; d.y = H - 80; d.decoy = true; d.team = me.team; decoys.push(d);
    AIB = ball;
    const S = aiSimNew(me), candidates = S.me.candidates(S.b).filter(o => o.b).sort((a,b) => a.d - b.d);
    const F = aiSimFork(S);
    return { copied: S.decoys.length, nearestIsDecoy: candidates[0] && candidates[0].ball !== S.b,
        forkSharesCandidateBodies: F.me.simDecoys[0] === F.decoys[0], targetStillMainBall: F.b !== F.decoys[0] };
})()`);
check(decoyRollout.copied === 1, 'grapple look-ahead copies the nearby decoy body');
check(decoyRollout.nearestIsDecoy, 'simulated grapple candidate ordering exposes the decoy as the nearer hook');
check(decoyRollout.forkSharesCandidateBodies && decoyRollout.targetStillMainBall, 'forked rollouts preserve decoy identity separately from the selected main-ball target');

const falseGrab = sim.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = 100; me.y = FLOOR_Y - me.r; me.ground = true; me.gCharge = 4; me.gCool = 0;
    ball.x = NETX - 40; ball.y = FLOOR_Y - ball.r; ball.vx = 0; ball.vy = 0;
    const d = new Ball(); d.x = 250; d.y = FLOOR_Y - d.r; d.decoy = true; d.team = me.team; decoys.push(d);
    AIB = ball;
    const out = {}, job = aiJumpJob(me, aiNoKeys(), [AI_PRE], ['toward','none'], out, [0], false, false);
    let r, n = 0; do { r = job.next(); n++; } while (!r.done && n < 1000);
    return { done: r.done, accepted: !!out.ok };
})()`);
check(falseGrab.done && !falseGrab.accepted, 'grapple rollout rejects a decoy latch instead of reporting a successful death-ball grab');

const stall = sim.run(`(() => {
    const hs = {}, body = { x: 100, y: 200, vx: 0, vy: 0 };
    let released = false;
    for (let i = 0; i < 300; i++) released = aiHeldProgressStalled(hs, body);
    const stalledFor = hs.stallT;
    const movingHs = {}, moving = { x: 0, y: 0, vx: 0, vy: 0 };
    for (let i = 0; i < 300; i++) { moving.x += 5; aiHeldProgressStalled(movingHs, moving); }
    return { released, stalledFor, movingStall: movingHs.stallT };
})()`);
check(stall.released && stall.stalledFor > 2.2, 'a held ball with no meaningful movement trips the pre-overcharge release watchdog');
check(stall.movingStall < 0.5, 'continuous ball movement prevents false-positive grapple release');

const contest = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0];
    me.x = 250; me.y = FLOOR_Y - me.r; me.vx = 0; me.vy = 0; me.ground = true; me.gCharge = 4; me.gCool = 0;
    ball.x = NETX + 100; ball.y = H - 80; ball.vx = 0; ball.vy = 0; AIB = ball;
    for (let i = 0; i < 140; i++) aiFree(0, me, A, aiNoKeys());
    return { wait: A.neutralBallWait, decision: A.movementDecision };
})()`);
check(contest.wait > 1 && contest.decision.reason === 'neutral-ball-contest', 'a neutral ball stalled near the net eventually draws the defending AI out to contest');

const obstacleJump = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[0];
    me.x = 100; me.y = FLOOR_Y - me.r; me.vx = 0; me.vy = 0; me.ground = true; me.gCharge = 4; me.gCool = 0;
    ball.x = NETX - 40; ball.y = FLOOR_Y - ball.r; ball.vx = 0; ball.vy = 0; AIB = ball;
    const d = new Ball(); d.x = 250; d.y = FLOOR_Y - d.r; d.decoy = true; d.team = me.team; decoys.push(d);
    let jumped = false;
    for (let i = 0; i < 100; i++) { const k = aiNoKeys(); aiFree(0, me, A, k); if (k.up) jumped = true; }
    return { jumped, decision: A.movementDecision };
})()`);
check(obstacleJump.jumped, 'a grounded AI that makes no progress toward its ball target eventually tries a jump to clear the obstruction');

if (fails) process.exit(1);
console.log('\nAll AI stagnation recovery checks passed.');
