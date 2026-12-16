// Moveset synergy evaluator: verified Mine -> Arrow impulse sequencing.
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const lane = sim.run(`(() => {
    resetMatch();
    const me = players[0], foe = players.find(q => q.team !== me.team), atk = aiGoalSign(me);
    me.x = NETX - atk * 520; me.y = H * 0.48; me.ground = false;
    ball.x = NETX + atk * 240; ball.y = H * 0.46; ball.vx = 0; ball.vy = 0;
    const plan = { kind: 'ball', charge: 0.8 };
    const ang = aiArrowAng(me, plan, plan.charge), speed = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * plan.charge;
    const t = 0.28, x = me.x + Math.cos(ang) * (me.r + ARROW_R + 2 + speed * t);
    const y = me.y + Math.sin(ang) * (me.r + ARROW_R + 2 + speed * t) + 0.5 * ARROW_G * t * t;
    mines.length = 0;
    mines.push({ id: 9910, x, y, lift: '', n: 2, owner: me, team: me.team });
    const arrow = { id: 'arrow', score: 50, ready: true, trigger: { eligible: true, plan } };
    const mine = { id: 'mines', score: 42, ready: true, trigger: { eligible: true } };
    const A = ai[me.id];
    const synergies = aiTacticalEvaluateSynergies(me, A, [['sp', 'arrow'], ['sp2', 'mines']], [arrow, mine]);
    aiSequenceCommit(A, { id: 'arrow', slot: 0, synergy: arrow.synergy, sequence: { playbook: ['aim', 'fire'], timing: { delay: 0.2 }, followup: 'attack', commitment: 0.3, confidence: 0.8, reason: 'test' } });
    return { synergies, arrow, mine, plan, ang, x, y, stored: A.sequencePlan.synergy };
})()`);
check(lane.synergies.length === 1 && lane.synergies[0].id === 'mine-arrow-impulse', 'equipped Arrow + Mines recognize a predicted Arrow/Mine blast intersection');
check(lane.synergies[0].lead === 'arrow' && lane.synergies[0].follow === 'mines' && lane.arrow.score > 50, 'the evaluator prioritizes firing first and evaluating the Mine impulse afterward');
check(lane.stored && lane.stored.id === 'mine-arrow-impulse', 'the selected play carries its synergy metadata into the sequence plan');

const live = sim.run(`(() => {
    resetMatch(); aiTickN += 1000;
    const me = players[0], foe = players.find(q => q.team !== me.team), atk = aiGoalSign(me);
    me.x = 200; me.y = 600; foe.x = 780; foe.y = 360; foe.vx = foe.vy = 0;
    mines.length = 0; projectiles.length = 0;
    ball.x = 722; ball.y = H * 0.55; ball.vx = -300; ball.vy = 0;
    mines.push({ id: 9911, x: NETX - atk * 30, y: H * 0.55, lift: '', n: 2, owner: me, team: me.team });
    spawnProjectile('arrow', me, NETX - atk * 12, H * 0.55, atk * 520, 0);
    const boost = aiMineArrowBoost(me), value = aiTacticalMineArrowValue(me, boost.arrow);
    const arrow = { id: 'arrow', score: 50, ready: true, trigger: { eligible: true, plan: null } };
    const mine = { id: 'mines', score: 40, ready: true, trigger: { eligible: true, arrowBoost: { gain: boost.gain, arrow: boost.arrow } } };
    const A = ai[me.id];
    const synergies = aiTacticalEvaluateSynergies(me, A, [['sp', 'arrow'], ['sp2', 'mines']], [arrow, mine]);
    return { synergies, mine, value };
})()`);
check(live.value && live.value.expectedGain > 100, 'live Mine/Arrow comparison finds a faster ball interception that the unboosted Arrow misses');
check(live.value && live.value.blastDelay === 3, 'Mine/Arrow rollout accounts for the real delayed weight-key detonation window');
check(live.synergies.length === 1 && live.synergies[0].phase === 'detonate', 'a live friendly Arrow is selected for detonation only when its boosted ball-impact rollout wins');
check(live.mine.score > 48, 'outcome-validated Mine impulse receives a proportional tactical priority bonus');

const unsupported = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id];
    const arrow = { id: 'arrow', score: 50, ready: true, trigger: { eligible: true, plan: { kind: 'ball', charge: 0.8 } } };
    const bat = { id: 'bat', score: 50, ready: true, trigger: { eligible: true } };
    return aiTacticalEvaluateSynergies(me, A, [['sp', 'arrow'], ['sp2', 'bat']], [arrow, bat]);
})()`);
check(unsupported.length === 0, 'unverified special pairs receive no invented synergy bonus');


const utility = sim.run(`(() => {
    const a = aiTacticalSynergyAdvantage(620, 500, 0.9, 20, 10);
    const b = aiTacticalSynergyAdvantage(480, 500, 0.9, 20, 10);
    return { a, b };
})()`);
check(utility.a.expectedGain === 78 && utility.a.rawGain === 120, 'the shared evaluator discounts measured combined gains for confidence, risk, and action cost');
check(utility.b.expectedGain < 0, 'a combination that underperforms its independent alternative is rejected');

const pegGuard = sim.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = 240; me.y = 340; me.ground = false;
    ball.x = 760; ball.y = 340; ball.vx = 0; ball.vy = 0;
    pegs.length = 0;
    const plan = { kind: 'ball', charge: 0.8 };
    const noPeg = aiTacticalPlinkoArrowValue(me, plan, ai[me.id]);
    plan.ricochetAngle = 0.37;
    return { noPeg, angle: aiArrowAng(me, plan, plan.charge) };
})()`);
check(pegGuard.noPeg === null, 'Plinko/Arrow does not receive synergy credit without an owned deployed peg');
check(Math.abs(pegGuard.angle - 0.37) < 1e-9, 'an evaluated ricochet aim is carried through the existing Arrow aiming handler');


const simRicochet = loadSim();
const ricochet = simRicochet.run(`(() => {
    resetMatch();
    const me = players[0];
    me.x = 220; me.y = 360; me.ground = false;
    ball.x = 700; ball.y = 130; ball.vx = 0; ball.vy = 0;
    pegs.length = 0;
    pegs.push({ x: 460, y: 415, vx: 0, vy: 0, r: PEG_R, team: me.team, owner: me, flash: 0, life: PEG_LIFE });
    spawnProjectile('block', me, 450, 240, 0, 0, { th: 0, pts: [[-30,-30],[30,-30],[30,30],[-30,30]], broken: false, k2: 1 });
    const plan = { kind: 'ball', charge: 0.8 };
    const direct = aiTacticalArrowImpact(me, { ...plan }, false);
    const bounced = aiTacticalArrowImpact(me, plan, true, 0.1);
    const evaluated = aiTacticalPlinkoArrowValue(me, plan, ai[me.id]);
    return { direct, bounced, evaluated };
})()`);
check(ricochet.direct === null && ricochet.bounced && ricochet.bounced.friendlyPegHit, 'the Plinko trajectory model recognizes a reflected Arrow path around a direct-shot obstruction');
check(ricochet.evaluated === null, 'a physically possible ricochet is still rejected when its ball rollout does not beat the independent baseline');


const hopperBat = sim.run(`(() => {
    resetMatch(); twoSpecials = true; aiTickN += 1000;
    const me = players[0], foe = players.find(q => q.team !== me.team);
    me.special = 'hopper'; me.special2 = 'bat';
    me.x = 600; me.y = aiFloorY(me.x) - me.r; me.vx = me.vy = 0;
    me.ground = true; me.onBall = false; me.rope = null; me.pending = null; me.clinging = false;
    me.cd.hopper = me.cd.bat = 0;
    foe.x = 750; foe.y = aiFloorY(foe.x) - foe.r; foe.vx = foe.vy = 0; foe.onBall = false;
    ball.x = 150; ball.y = 300; ball.vx = ball.vy = 0;
    const window = aiTacticalHopperBatWindow(me, foe);
    const hopper = { id: 'hopper', score: 30, ready: true, trigger: { eligible: true } };
    const bat = { id: 'bat', score: 30, ready: true, trigger: { eligible: true } };
    const A = ai[me.id], k = aiNoKeys();
    const synergies = aiTacticalEvaluateSynergies(me, A, [['sp','hopper'],['sp2','bat']], [hopper, bat]);
    aiSpHopper(me, A, k);
    return { window, synergies, hopper, action: A.sp };
})()`);
check(hopperBat.window && hopperBat.window.gap < hopperBat.window.reach, 'Hopper uses the real hop, ceiling cling, grace period, and drop before claiming Bat reach');
check(hopperBat.synergies.some(q => q.id === 'hopper-bat-drop') && hopperBat.hopper.score > 30, 'a validated Hopper drop creates a modest Bat follow-up priority');
check(hopperBat.action && hopperBat.action.id === 'hop' && hopperBat.action.mode === 'drop', 'the existing Hopper handler can execute the predicted ceiling-drop route');

const hopperRejected = sim.run(`(() => {
    resetMatch(); twoSpecials = true; aiTickN += 1000;
    const me = players[0], foe = players.find(q => q.team !== me.team);
    me.special = 'hopper'; me.special2 = 'bat'; me.x = 600; me.y = aiFloorY(me.x)-me.r;
    me.vx = me.vy = 0; me.ground = true; me.onBall = false; me.rope = null; me.pending = null; me.clinging = false;
    me.cd.hopper = me.cd.bat = 0; foe.x = 400; foe.y = aiFloorY(foe.x)-foe.r; foe.onBall = false;
    return aiTacticalHopperBatWindow(me, foe);
})()`);
check(hopperRejected === null, 'Hopper does not receive a Bat setup bonus through a net-separated opponent');

const warpBat = sim.run(`(() => {
    resetMatch(); twoSpecials = true; aiTickN += 1000;
    const me = players[0], foe = players.find(q => q.team !== me.team);
    me.special = 'warp'; me.special2 = 'bat'; me.x = 250; me.y = aiFloorY(me.x)-me.r;
    me.vx = me.vy = 0; me.ground = true; me.warp = { x: 350, y: aiFloorY(350)-me.r };
    me.cd.warp = me.cd.bat = 0; me.onBall = false; me.rope = null; me.pending = null; me.casts.length = 0;
    foe.x = 430; foe.y = aiFloorY(foe.x)-foe.r; foe.vx = foe.vy = 0; foe.onBall = false;
    ball.x = 800; ball.y = 300; ball.vx = ball.vy = 0;
    const window = aiTacticalWarpBatWindow(me, foe);
    const warp = { id: 'warp', score: 20, ready: true, trigger: { eligible: true } };
    const bat = { id: 'bat', score: 30, ready: true, trigger: { eligible: true } };
    const synergies = aiTacticalEvaluateSynergies(me, ai[me.id], [['sp','warp'],['sp2','bat']], [warp, bat]);
    const A = ai[me.id], k = aiNoKeys(); aiSpWarp(me, A, k);
    return { window, synergies, warp, action: A.sp, keys: k };
})()`);
check(warpBat.window && warpBat.window.gap < warpBat.window.reach, 'Warp/Bat validates a safe existing marker against the opponent projected at swing time');
check(warpBat.synergies.some(q => q.id === 'warp-bat-marker-engagement') && warpBat.warp.score > 20, 'a validated marker-to-Bat engagement affects arbitration');
check(warpBat.action && warpBat.action.id === 'warpout' && warpBat.keys.z === false, 'offensive Warp execution releases the grapple before teleporting');

const mineNoValue = sim.run(`(() => {
    resetMatch(); aiTickN += 1000;
    const me = players[0], atk = aiGoalSign(me);
    me.cd.mines = 10; mines.length = 0; projectiles.length = 0;
    ball.x = NETX + atk * 160; ball.y = H * 0.55; ball.vx = ball.vy = 0;
    mines.push({ id: 9920, x: NETX-atk*30, y: H*.55, lift:'', n:2, owner:me, team:me.team });
    spawnProjectile('arrow', me, NETX-atk*12, H*.55, atk*520, 0);
    const A = ai[me.id], k = aiNoKeys(); aiSpMines(me, A, k);
    return { action: A.sp, boost: aiMineArrowBoost(me) };
})()`);
check(mineNoValue.boost && !mineNoValue.action, 'Mines do not detonate for a raw speed boost when the boosted Arrow impact has no better outcome');

if (fails) process.exit(1);
console.log('\nAll moveset synergy checks passed.');

const tether = sim.run(`(() => {
    resetMatch(); twoSpecials = true;
    const me = players[0]; me.special = 'portal'; me.special2 = 'bat';
    me.x = 760; me.y = 300; me.vx = me.vy = 0;
    me.onBall = true; me.tball = ball; me.rope = true; me.len = 120; me.stretchT = 0;
    ball.x = 300; ball.y = 300; ball.vx = 300; ball.vy = 0;
    portals.length = 0;
    portals.push(
        { id: 9912, x: 350, y: 300, ang: 0, owner: me, team: me.team, flash: 0 },
        { id: 9913, x: 450, y: 300, ang: 0, owner: me, team: me.team, flash: 0 }
    );
    const value = aiTacticalPortalTetherValue(me);
    const A = ai[me.id];
    const synergies = aiTacticalEvaluateSynergies(me, A, [['sp','portal'],['sp2','bat']], []);
    return { value, synergies };
})()`);
check(tether.value && tether.value.combined.teleported && tether.value.combined.entry, 'Portal/tether rollout detects an actual portal pass and subsequent overextension-spring response');
check(tether.value && tether.value.expectedGain > 70 && tether.synergies.some(q => q.id === 'portal-tether-snap'), 'Portal/tether synergy is credited only when its predicted attacking trajectory beats the ordinary tether baseline');

const tetherRejected = sim.run(`(() => {
    resetMatch(); twoSpecials = true;
    const me = players[0]; me.special = 'portal'; me.special2 = 'bat';
    me.x = 180; me.y = H*.5; me.vx = me.vy = 0;
    me.onBall = true; me.tball = ball; me.rope = true; me.len = 180; me.stretchT = 0;
    ball.x = 380; ball.y = H*.5; ball.vx = 500; ball.vy = 0;
    portals.length = 0;
    portals.push(
        { id: 9914, x: 420, y: H*.5, ang: 0, owner: me, team: me.team, flash: 0 },
        { id: 9915, x: 730, y: H*.5, ang: 0, owner: me, team: me.team, flash: 0 }
    );
    return aiTacticalPortalTetherValue(me);
})()`);
check(tetherRejected === null, 'a portal pass that does not improve the baseline tether trajectory receives no synergy credit');

const dashBat = sim.run(`(() => {
    resetMatch(); twoSpecials = true;
    const me = players[0], foe = players.find(q => q.team !== me.team);
    me.special = 'dash'; me.special2 = 'bat'; me.cd.dash = 0;
    me.x = 150; me.y = 300; me.vx = me.vy = 0; me.ground = false;
    foe.x = 380; foe.y = 300; foe.vx = foe.vy = 0;
    const dash = { id: 'dash', score: 40, ready: true, trigger: { eligible: true } };
    const bat = { id: 'bat', score: 35, ready: true, trigger: { eligible: true } };
    const synergies = aiTacticalEvaluateSynergies(me, ai[me.id], me.slots(), [dash, bat]);
    return { synergies, dash, bat, window: aiTacticalDashBatWindow(me, foe) };
})()`);
check(dashBat.window && dashBat.window.projectedGap < dashBat.window.reach, 'Dash/Bat predicts the real dash impulse closing an opponent into Bat reach');
check(dashBat.synergies.some(q => q.id === 'dash-bat-engagement') && dashBat.dash.score > 40, 'a validated Dash/Bat engagement window affects arbitration rather than awarding a generic movement bonus');
