// Opponent movement model regression checks for the current modular AI source.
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
    const decision = aiTacticalEvaluate(me, A);
    return { model, forecast, decision };
})()`);
check(learned.model && learned.model.samples >= 20, 'repeated observations update the opponent movement model');
check(Number.isFinite(learned.model.meanVx) && Math.abs(learned.model.meanVx) > 100, 'the model learns a persistent horizontal movement tendency');
check(Number.isFinite(learned.forecast.x) && learned.forecast.confidence > 0.5, 'the opponent forecast includes a finite, confidence-weighted movement estimate');
check(learned.decision && learned.decision.intent, 'the tactical evaluator still produces a valid decision alongside opponent modeling');

if (fails) process.exit(1);
console.log('\nAll opponent adaptation checks passed.');
