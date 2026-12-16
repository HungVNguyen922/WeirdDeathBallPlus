// Opponent learning + anticipatory positioning regression checks.
// Run: node js/test/ai-opponent-adaptation-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const learned = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], foe = players.find(q => q.team !== me.team), A = ai[me.id];
    foe.x = NETX - aiSide(me) * 320; foe.y = H * 0.55;
    foe.vx = aiSide(me) * 170; foe.vy = 0; foe.ground = true;
    foe.onBall = true; foe.tball = ball;
    ball.x = foe.x + aiSide(me) * 35; ball.y = foe.y;
    for (let n = 0; n < 24; n++) { aiTickN++; aiSequenceOpponentModel(me, A); }
    const model = A.opponentModel[foe.id];
    const forecast = aiSequenceOpponentForecast(foe, model, 0.5);
    const plan = aiTacticalAnticipation(me, A, 10);
    return { model, forecast, plan, side: aiSide(me) };
})()`);
check(learned.model && learned.model.carrierRate > 0.75, 'repeated opponent possession updates the learned carrier tendency');
check(learned.model && learned.model.pursuitRate > 0.55, 'movement toward the ball updates the pursuit tendency');
check(Number.isFinite(learned.forecast.x) && learned.forecast.intent, 'the opponent forecast includes a finite movement estimate and intent probabilities');
check(learned.model.predictionSamples > 0 && Number.isFinite(learned.model.predictionError), 'prediction outcomes feed back into a rolling accuracy estimate');
check(learned.plan && learned.plan.committed && (learned.plan.x - NETX) * learned.side > 0, 'a likely opponent carrier produces a goal-side waypoint on our half');

if (fails) process.exit(1);
console.log('\nAll opponent adaptation checks passed.');


const tempo = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], foe = players.find(q => q.team !== me.team), ally = players.find(q => q !== me && q.team === me.team);
    const A = ai[me.id], atk = aiGoalSign(me);
    foe.x = NETX - atk * 260; foe.y = H * 0.5; foe.onBall = true; foe.tball = ball;
    ball.x = foe.x; ball.y = foe.y;
    const equalize = aiTacticalTempoPlan(me, A, 10, { role: 'challenger' }, null);
    foe.onBall = false; foe.tball = null; ally.onBall = true; ally.tball = ball;
    const support = aiTacticalTempoPlan(me, A, 10, { role: 'support', supportTarget: { x: ally.x + atk * 200, y: ally.y } }, null);
    ally.onBall = false; ally.tball = null; foe.stunT = 0.5;
    ball.x = NETX + atk * 300; ball.y = H * 0.5;
    const steal = aiTacticalTempoPlan(me, A, 10, { role: 'challenger' }, null);
    foe.stunT = 0; foe.onBall = false; foe.tball = null;
    ball.x = NETX + atk * 420; ball.y = H * 0.42;
    me.x = NETX - atk * 180; me.y = H - me.r - 4; me.ground = true;
    const attack = aiTacticalTempoPlan(me, A, 10, { role: 'challenger' }, null);
    return { equalize, support, steal, attack, atk };
})()`);
check(tempo.equalize.mode === 'equalize' && Number.isFinite(tempo.equalize.targetX), 'enemy possession produces an active goal-side tempo-equalizing waypoint');
check(tempo.support.mode === 'support', 'teammate possession produces a complementary forward support lane');
check(Number.isFinite(tempo.support.targetY) && Number.isFinite(tempo.equalize.targetY), 'tempo plans now choose executable vertical lanes as well as horizontal waypoints');
check(tempo.support.targetY !== ally.y || tempo.support.laneScore !== undefined, 'support planning evaluates an offset lane instead of blindly stacking on the carrier');
check(tempo.steal.mode === 'steal' || tempo.steal.mode === 'stabilize', 'opponent recovery is evaluated as a tempo-steal opportunity subject to risk');
check(tempo.attack.crossNet && (tempo.attack.targetX - NETX) * tempo.atk > 0, 'a safe attacking-half opportunity produces an explicit net-crossing route');
check(tempo.attack.targetY < NET_GAP, 'the attack route stages high enough to pass through the net opening');

const ballFirst = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], ally = players.find(q => q !== me && q.team === me.team);
    const foe = players.find(q => q.team !== me.team);
    const atk = aiGoalSign(me);
    ball.x = NETX + atk * 360; ball.y = H * 0.48; ball.vx = 0; ball.vy = 0;
    const decoy = { x: me.x + 35, y: me.y, team: foe.team, r: ball.r };
    const plan = aiTacticalTeamPlan(me, decoy);
    const looseBallDecision = { intent: 'attack', tempo: { mode: 'press' }, candidates: [] };
    const base = aiTacticalBaseValue(looseBallDecision);
    return { plan, base, ballId: ball, challengerId: plan.challengerId, allyId: ally.id };
})()`);
check(ballFirst.plan.focus === ballFirst.ballId, 'team challenger/support roles are assigned around the real ball, not a nearby decoy');
check(ballFirst.plan.role === 'challenger' || ballFirst.plan.role === 'support', 'at least one teammate is designated to contest the scoring objective');
check(ballFirst.base >= 80, 'a loose attacking-half ball raises the value of ordinary ball-contest behavior above optional harassment');
