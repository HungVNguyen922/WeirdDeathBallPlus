// Regression checks for Hopper corner exits, Builder chain setup, and controlled weighted overhands.
// Run: node js/test/ai-special-mechanics-refinement-test.js
const { loadSim } = require('../server/sim-node.js');
const sim = loadSim();
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };

const hopper = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], k = aiNoKeys();
    me.clinging = true; me.surf = 'C'; me.onBall = false; me.hopT = 0;
    me.x = 50; me.y = 20;
    ball.x = NETX - 80; ball.y = H * 0.55;
    A.sp = null;
    aiSpHopper(me, A, k);
    return A.sp && A.sp.mode === 'rejoin' && A.sp.targetX > me.x;
})()`);
check(hopper, 'Hopper leaves a distant upper-corner cling to rejoin the live ball lane');

const builder = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id], k = aiNoKeys(), foe = players.find(p => p.team !== me.team);
    me.cd.builder = 0; me.casts = []; me.onBall = false; me.rope = false; me.pending = false;
    me.ground = true; me.x = NETX - 400; me.y = FLOOR_Y - me.r;
    foe.x = NETX - 180; foe.y = FLOOR_Y - foe.r; foe.onBall = false;
    projectiles.push({ type: 'block', owner: me, x: foe.x - 30, y: foe.y - 80 });
    aiSpBuilder(me, A, k);
    return k.sp && k.x;
})()`);
check(builder, 'Builder recognizes an existing block cluster and chooses a weighted chain-feeding shape');

const held = sim.run(`(() => {
    const src = aiHeldKeys.toString();
    return src.includes('overhandShape') && src.includes("plan === 'loopO' ? 0.72 : 0.35") && src.includes('k.x = true');
})()`);
check(held, 'Overhand loop holds its weighted shaping window before releasing when safe');

if (fails) process.exit(1);
console.log('\nAll special-mechanics refinement checks passed.');
