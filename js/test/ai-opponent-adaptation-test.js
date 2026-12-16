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
