// Checks the shared tactical assessment and verifies that it is wired into the
// same simulation code used by the browser, Node tests, and the P2P worker.
// Run: node js/test/ai-tactical-test.js
const fs = require('fs');
const path = require('path');
const { loadSim, SIM_FILES } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();
const loaded = SIM_FILES.includes('js/game/ai-tactical.js');
check(loaded, 'Node simulation loads the tactical decision layer');
check(SIM_FILES.includes('js/game/ai-sequence.js'), 'Node simulation loads the sequence planner before the tactical layer');
check(SIM_FILES.includes('js/game/ai-planner.js'), 'Node simulation loads the V18 behavioral planner');
check(SIM_FILES.includes('js/game/ai-evolved-profile.js'), 'Node simulation loads the optional evolved tactical profile');
const browser = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
const worker = fs.readFileSync(path.join(__dirname, '../host/host-worker.js'), 'utf8');
check(browser.indexOf('js/game/ai-sequence.js') < browser.indexOf('js/game/ai-tactical.js') && browser.indexOf('js/game/ai-tactical.js') < browser.indexOf('js/game/ai-planner.js') && browser.indexOf('js/game/ai-planner.js') < browser.indexOf('js/game/ai-specials.js') && browser.indexOf('js/game/ai-specials.js') < browser.indexOf('js/game/campaign.js'), 'browser loads sequence, tactical, planner, and special layers before campaign');
check(worker.indexOf("'game/ai-sequence.js'") < worker.indexOf("'game/ai-tactical.js'") && worker.indexOf("'game/ai-tactical.js'") < worker.indexOf("'game/ai-planner.js'") && worker.indexOf("'game/ai-planner.js'") < worker.indexOf("'game/ai-specials.js'") && worker.indexOf("'game/ai-specials.js'") < worker.indexOf("'game/campaign.js'"), 'P2P worker loads the behavioral planner in the same order');
check(sim.run('typeof aiTacticalEvaluate === "function" && typeof aiTacticalSelectFocus === "function"'), 'shared tactical evaluator and focus selector are available');
check(sim.run('typeof aiShotStyleValue === "function"'), 'held-ball planner exposes tactical shot-style evaluation');
const shotStyles = sim.run(`(() => {
    const mid = (GOAL_Y0 + GOAL_Y1) / 2;
    const keeperLow = { y: GOAL_Y1 - 20, goalDistance: 0 };
    const keeperHigh = { y: GOAL_Y0 + 20, goalDistance: 0 };
    const sweep = aiShotStyleValue(GOAL_Y1 - 20, 700, 0, keeperHigh);
    const plunge = aiShotStyleValue(GOAL_Y1 - 20, 300, 500, keeperHigh);
    const driving = aiShotStyleValue(GOAL_Y0 + 20, 700, 0, keeperLow);
    const rising = aiShotStyleValue(mid - 30, 250, -300, keeperLow);
    const openHigh = aiShotStyleValue(GOAL_Y0 + 20, 700, 0, keeperLow);
    const coveredHigh = aiShotStyleValue(GOAL_Y0 + 20, 700, 0, keeperHigh);
    return { sweep, plunge, driving, rising, openHigh, coveredHigh };
})()`);
check(shotStyles.sweep.style === 'sweep' && shotStyles.plunge.style === 'plunge', 'low-lane shots distinguish a floor-skimming sweep from a steep plunge');
check(shotStyles.driving.style === 'driving' && shotStyles.rising.style === 'rising', 'high-lane shots distinguish a flat drive from an upward rising shot');
check(shotStyles.openHigh.value > shotStyles.coveredHigh.value, 'shot selection favors the goal lane opposite the goalkeeper');
const lowHigh = sim.run(`(() => {
    const me = players[0], state = { fb: ball };
    setAILevel(1); const low = aiTacticalEvaluate(me, state);
    setAILevel(10); const high = aiTacticalEvaluate(me, state);
    return { low, high };
})()`);
check(lowHigh.low.level === 1 && lowHigh.high.level === 10, 'tactical evaluator reads the configured competency level');
check(lowHigh.high.horizon > lowHigh.low.horizon, 'higher competency evaluates a deeper future horizon');
check(lowHigh.high.candidates.length >= 1 && lowHigh.high.candidates[0].score >= lowHigh.high.candidates[lowHigh.high.candidates.length - 1].score, 'candidate intents are ranked from highest to lowest score');
check(['defend','counter','attack','secure','support','reposition'].includes(lowHigh.high.intent), 'top-level decision is a recognized tactical intent');
check(lowHigh.high.candidates.every(c => typeof c.reason === 'string' && Number.isFinite(c.score)), 'each candidate includes an explanation and finite score');
const emergency = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0];
    ball.x = me.x + 40; ball.y = me.y; ball.vx = -100; ball.vy = 0;
    aiFcMap.clear();
    const d = aiTacticalEvaluate(me, { fb: ball });
    return { intent: d.intent, target: d.target === ball, first: d.candidates[0].intent, defend: d.candidates.find(c => c.intent === 'defend') };
})()`);
check(emergency.intent === 'defend' && emergency.target && emergency.first === 'defend', 'an immediate lethal-body collision outranks ordinary ball acquisition');
const context = sim.run(`(() => {
    const me = players[0], state = { fb: ball }, keys = aiNoKeys();
    state.tactical = aiTacticalEvaluate(me, state);
    const c = aiSpecialContext(me, state, keys, 'dash', 'sp', 0);
    return c.tactical === state.tactical;
})()`);
check(context, 'special handlers receive the same tactical assessment through their shared context');
sim.run('resetMatch(); setAILevel(10); ai[1].on = true; for (let i = 0; i < 8; i++) update();');
check(sim.run('!!ai[1].tactical && ai[1].tactical.candidates.length > 0'), 'live AI loop computes and stores a ranked tactical decision');
if (fails) process.exit(1);
console.log('\nAll AI tactical checks passed.');
