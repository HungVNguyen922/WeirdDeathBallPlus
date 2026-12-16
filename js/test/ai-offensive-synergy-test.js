// Offensive Mine/Arrow synergy: a blast may accelerate a friendly arrow only
// when the net impulse improves its forward travel. Run with Node.
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();

const boost = sim.run(`(() => {
    resetMatch();
    const me = players[0], atk = aiGoalSign(me);
    mines.length = 0; projectiles.length = 0;
    const x = NETX - atk * 12, y = H * 0.55;
    mines.push({ id: 9901, x: x - atk * 18, y, lift: '', n: 2, owner: me, team: me.team });
    const arrow = spawnProjectile('arrow', me, x, y, atk * 520, 0);
    const plan = aiMineArrowBoost(me);
    return { plan, arrow, kick: aiMineKick(me, arrow), atk };
})()`);
check(!!boost.plan && boost.plan.gain > 65 && boost.kick.kx * boost.atk > 0, 'nearby stacked mine is recognized as a forward boost for a friendly arrow');

const reject = sim.run(`(() => {
    resetMatch();
    const me = players[0], foe = players.find(q => q.team !== me.team), atk = aiGoalSign(me);
    mines.length = 0; projectiles.length = 0;
    mines.push({ id: 9902, x: NETX - atk * 12, y: H * 0.55, lift: '', n: 2, owner: me, team: me.team });
    spawnProjectile('arrow', foe, NETX - atk * 12, H * 0.55, atk * 520, 0);
    return aiMineArrowBoost(me);
})()`);
check(!reject, 'enemy arrows are never treated as friendly offensive boost opportunities');

const tactical = sim.run(`(() => {
    resetMatch();
    const me = players[0], foe = players.find(q => q.team !== me.team), atk = aiGoalSign(me);
    mines.length = 0; projectiles.length = 0;
    mines.push({ id: 9903, x: NETX - atk * 30, y: H * 0.55, lift: '', n: 2, owner: me, team: me.team });
    spawnProjectile('arrow', me, NETX - atk * 12, H * 0.55, atk * 520, 0);
    const d = { level: 10, intent: 'attack', urgency: 0 };
    return aiTacticalSpecialTrigger(me, ai[me.id], 'mines', d, [foe], foe, 500);
})()`);
check(tactical.eligible && tactical.arrowBoost && tactical.fit >= 52, 'Mines trigger policy prioritizes a confirmed friendly-arrow boost window');

if (fails) process.exit(1);
console.log('\nAll offensive synergy checks passed.');
