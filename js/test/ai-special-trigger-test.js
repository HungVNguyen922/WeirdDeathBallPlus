// Per-special trigger policy tests. Run: node js/test/ai-special-trigger-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const coverage = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0], foes = aiFoes(me), d = { level: 10, intent: 'reposition', urgency: 0, candidates: [] };
    const ids = Object.values(AI_SPECIAL_CATEGORIES).flat();
    return { ids, policies: ids.map(id => aiTacticalSpecialTrigger(me, A, id, d, foes, foes[0] || null, Infinity)) };
})()`);
check(coverage.ids.length === 21, 'trigger policies cover all 21 registered entries, including composite Transmission');
check(coverage.policies.every(p => typeof p.eligible === 'boolean' && Number.isFinite(p.fit) && typeof p.reason === 'string'), 'every trigger policy returns eligibility, finite fit, and an explanation');

const bat = sim.run(`(() => {
    resetMatch(); const me = players[0], A = ai[0], foe = players[1];
    foe.x = me.x + 900; foe.y = me.y;
    const d = { level: 10, intent: 'attack', urgency: 0 };
    const far = aiTacticalSpecialTrigger(me, A, 'bat', d, [foe], foe, 900);
    foe.x = me.x + 120;
    const close = aiTacticalSpecialTrigger(me, A, 'bat', d, [foe], foe, 120);
    return { far, close };
})()`);
check(!bat.far.eligible && bat.close.eligible && bat.close.fit > bat.far.fit, 'Bat trigger responds to actual close-range opportunity, not generic attack intent');

const smoke = sim.run(`(() => {
    resetMatch(); const me = players[0], A = ai[0], foe = players[1];
    projectiles.length = 0;
    const d = { level: 10, intent: 'defend', urgency: 0.2 };
    const quiet = aiTacticalSpecialTrigger(me, A, 'smoke', d, [foe], foe, 500);
    projectiles.push({ team: foe.team, stuck: false, type: 'arrow', x: me.x - 100, y: me.y, vx: 220, vy: 0 });
    const incoming = aiTacticalSpecialTrigger(me, A, 'smoke', d, [foe], foe, 500);
    return { quiet, incoming };
})()`);
check(!smoke.quiet.eligible && smoke.incoming.eligible && smoke.incoming.fit > smoke.quiet.fit, 'Smoke is prioritized by an actual incoming projectile rather than generic defense intent');

const swap = sim.run(`(() => {
    resetMatch(); const me = players[0], A = ai[0], foes = aiFoes(me), d = { level: 10, intent: 'defend', urgency: 0.4 };
    const p = aiTacticalSpecialTrigger(me, A, 'swap', d, foes, foes[0], 500);
    return typeof p.eligible === 'boolean';
})()`);
check(swap, 'optional threat/holder conditions always resolve to a boolean eligibility decision');

if (fails) process.exit(1);
console.log('\nAll per-special trigger checks passed.');
