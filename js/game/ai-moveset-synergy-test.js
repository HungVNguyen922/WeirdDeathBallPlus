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
    resetMatch();
    const me = players[0], atk = aiGoalSign(me);
    mines.length = 0; projectiles.length = 0;
    mines.push({ id: 9911, x: NETX - atk * 30, y: H * 0.55, lift: '', n: 2, owner: me, team: me.team });
    spawnProjectile('arrow', me, NETX - atk * 12, H * 0.55, atk * 520, 0);
    const boost = aiMineArrowBoost(me);
    const arrow = { id: 'arrow', score: 50, ready: true, trigger: { eligible: true, plan: null } };
    const mine = { id: 'mines', score: 40, ready: true, trigger: { eligible: true, arrowBoost: { gain: boost.gain } } };
    const A = ai[me.id];
    const synergies = aiTacticalEvaluateSynergies(me, A, [['sp', 'arrow'], ['sp2', 'mines']], [arrow, mine]);
    return { synergies, mine };
})()`);
check(live.synergies.length === 1 && live.synergies[0].phase === 'detonate', 'a live friendly Arrow inside the blast window switches the play to Mine detonation');
check(live.mine.score >= 66, 'confirmed physical impulse receives a strong tactical priority bonus');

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
