// Team-role coordination and observed-opponent adaptation checks.
// Run: node js/test/ai-coordination-adaptation-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const roles = sim.run(`(() => {
    setTeamSize(2); setAILevel(10);
    const me = players[0], ally = players.find(q => q !== me && q.team === me.team);
    if (!ally) return { supported: false };
    ball.x = 900; ball.y = 500;
    me.x = 250; me.y = 500; ally.x = 820; ally.y = 500;
    me.onBall = false; ally.onBall = false;
    const allyCloser = aiTacticalTeamPlan(me, ball);
    ally.x = 100; ally.y = 500;
    const meCloser = aiTacticalTeamPlan(me, ball);
    ally.onBall = true; ally.tball = ball;
    const allyCarrier = aiTacticalTeamPlan(me, ball);
    return { supported: true, allyCloser, meCloser, allyCarrier };
})()`);
check(roles.supported && roles.allyCloser.role === 'support' && roles.allyCloser.challengerId !== roles.meId,
    'better-positioned teammate is assigned the contest while this AI becomes support');
check(roles.supported && roles.meCloser.role === 'challenger',
    'role assignment changes when this AI becomes better positioned');
check(roles.supported && roles.allyCarrier.role === 'support' && !!roles.allyCarrier.supportTarget,
    'a teammate carrying the ball produces a distinct support lane target');

const model = sim.run(`(() => {
    resetMatch(); const me = players[0], foe = players[1], A = ai[0];
    foe.vx = 180; foe.vy = 0; foe.ground = false;
    for (let i = 0; i < 16; i++) { aiTickN++; aiSequenceOpponentModel(me, A); }
    const learned = A.opponentModel[foe.id];
    const forecast = aiSequenceOpponentForecast(foe, learned, 0.4);
    return { learned, forecast };
})()`);
check(model.learned && Number.isFinite(model.learned.meanVx) && model.learned.jumpRate > 0.5,
    'opponent profile learns smoothed movement velocity and airborne tendency');
check(model.forecast && Number.isFinite(model.forecast.x) && model.forecast.confidence > 0,
    'learned opponent profile contributes a confidence-weighted future position');

if (fails) process.exit(1);
console.log('\nAll coordination and adaptation checks passed.');
