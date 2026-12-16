// Cross-action arbitration tests: equipped specials compete with ordinary tactical intent.
// Run: node js/test/ai-arbitration-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const offensive = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0];
    me.special = 'bat'; me.special2 = 'arrow'; twoSpecials = true; me.cd.bat = 0; me.cd.arrow = 0;
    players[1].x = me.x + 110; players[1].y = me.y;
    A.tactical = { level: 10, intent: 'attack', urgency: 0, candidates: [{ intent: 'attack', urgency: 0 }] };
    const r = aiTacticalArbitrateSpecials(me, A, me.slots());
    return { winner: r.winner && r.winner.id, selected: A.tactical.selectedAction.id, count: r.proposals.length, scores: r.proposals.map(p => p.score), sequences: r.proposals.map(p => p.sequence) };
})()`);
check(offensive.winner === 'bat' && offensive.selected === 'bat', 'close-range melee special outranks ordinary attack when tactically appropriate');
check(offensive.count === 2 && offensive.scores.every(Number.isFinite), 'both equipped abilities receive finite, comparable proposal scores');
check(offensive.sequences.every(p => p && Number.isFinite(p.timing.delay) && typeof p.followup === 'string'), 'each special proposal is ranked with a timed follow-up sequence');

const defensive = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0];
    me.special = 'dash'; me.special2 = 'arrow'; twoSpecials = true;
    me.cd.dash = 0; me.dashReady = true;
    A.tactical = { level: 10, intent: 'defend', urgency: 0.8, candidates: [{ intent: 'defend', urgency: 0.8 }] };
    const r = aiTacticalArbitrateSpecials(me, A, me.slots());
    return r.winner && r.winner.id;
})()`);
check(defensive === 'dash', 'defensive mobility proposal wins when the tactical state is urgent');

const unavailable = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0];
    me.special = 'bat'; me.special2 = 'arrow'; twoSpecials = true;
    me.cd.bat = 10; me.cd.arrow = 10;
    A.tactical = { level: 10, intent: 'attack', urgency: 0, candidates: [{ intent: 'attack', urgency: 0 }] };
    const r = aiTacticalArbitrateSpecials(me, A, me.slots());
    return { winner: r.winner, selected: A.tactical.selectedAction.kind, proposals: r.proposals };
})()`);
check(unavailable.winner === null && unavailable.selected === 'ordinary', 'when no special clears the tactical threshold, ordinary play remains selected');
check(unavailable.proposals.every(p => !p.ready), 'cooldown-unavailable abilities cannot win arbitration');

sim.run(`resetMatch(); setAILevel(10); twoSpecials = true; players[1].x = players[0].x + 120; players[1].y = players[0].y; players[0].special = 'bat'; players[0].special2 = 'arrow'; ai[0].on = true; for (let i = 0; i < 20; i++) update();`);
const live = sim.run(`({ tactical: !!ai[0].tactical, actions: !!(ai[0].tactical && ai[0].tactical.actions), selected: ai[0].tactical && ai[0].tactical.selectedAction && ai[0].tactical.selectedAction.kind })`);
check(live.tactical && live.actions && ['ordinary', 'special'].includes(live.selected), 'live AI loop records arbitration between ordinary play and special actions');

if (fails) process.exit(1);
console.log('\nAll cross-action arbitration checks passed.');
