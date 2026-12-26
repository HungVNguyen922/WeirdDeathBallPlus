require('./ai-source.js');
// Focused checks for the extracted AI special modules and their shared invocation contract.
// Run: node js/test/ai-specials-interface-test.js
const fs = require('fs');
const path = require('path');
const { loadSim, SIM_FILES } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();
const expected = [
    'dash', 'plinko', 'marionette', 'decoy', 'arrow', 'bat', 'barbwire', 'warp',
    'awakened', 'explode', 'decoyArrow', 'transmit', 'sweep', 'hopper', 'boomerang',
    'portal', 'swap', 'smoke', 'swerve', 'mines', 'split', 'accelerator', 'builder', 'reel', 'katana'
];
const loaded = SIM_FILES.filter(f => f.includes('ai-specials-') || f.endsWith('/ai-specials.js'));
check(loaded.length === 6, 'Node simulation loads the six remaining AI special scripts (five ability modules plus dispatcher)');
check(SIM_FILES.includes('js/game/ai-tactical.js'), 'Node simulation also loads the unified tactical layer');
const expectedLoadOrder = ['ai.js', 'ai-specials-evaluation.js', 'ai-specials-projectiles.js', 'ai-specials-melee.js', 'ai-specials-mobility.js', 'ai-specials-utility.js', 'ai-specials.js', 'ai-tactical.js', 'campaign.js'];
const browserOrder = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8').match(/<script src=\"js\/game\/[^\"]+\"><\/script>/g).map(x => x.match(/js\/game\/([^\"]+)/)[1]).filter(x => x === 'ai.js' || x.startsWith('ai-specials') || x === 'ai-tactical.js' || x === 'campaign.js');
const workerSource = fs.readFileSync(path.join(__dirname, '../host/host-worker.js'), 'utf8');
const workerBlock = workerSource.match(/const SIM_FILES = \[([\s\S]*?)\];/)[1];
const workerOrder = [...workerBlock.matchAll(/'game\/([^']+)'/g)].map(x => x[1]).filter(x => x === 'ai.js' || x.startsWith('ai-specials') || x === 'ai-tactical.js' || x === 'campaign.js');
const nodeOrder = SIM_FILES.filter(x => x.startsWith('js/game/')).map(x => x.slice('js/game/'.length)).filter(x => x === 'ai.js' || x.startsWith('ai-specials') || x === 'ai-tactical.js' || x === 'campaign.js');
check(JSON.stringify(browserOrder) === JSON.stringify(expectedLoadOrder), 'browser script tags use the required AI module order');
check(JSON.stringify(nodeOrder) === JSON.stringify(expectedLoadOrder), 'Node simulation loader uses the required AI module order');
check(JSON.stringify(workerOrder) === JSON.stringify(expectedLoadOrder), 'P2P worker imports use the required AI module order');
check(sim.run('typeof aiSpecialContext') === 'function' && sim.run('typeof aiSpecialAttempt') === 'function', 'shared context and attempt adapter are available');
check(JSON.stringify(sim.run('Object.keys(AI_SPECIAL_HANDLERS)')) === JSON.stringify(expected), 'registry exposes all 25 supported special IDs in stable order');
check(sim.run('Object.values(AI_SPECIAL_HANDLERS).every(f => typeof f === "function")'), 'every registered special resolves to a handler');
const taxonomy = sim.run(`(() => {
    const groups = AI_SPECIAL_CATEGORIES;
    const ids = Object.values(groups).flat();
    return { groups: Object.keys(groups), unique: new Set(ids).size === ids.length,
        complete: ids.length === 23 && ids.every(id => AI_SPECIAL_HANDLERS[id]),
        combos: JSON.stringify(AI_SPECIAL_COMBOS) === JSON.stringify(['sweep','decoyArrow','transmit']) };
})()`);
check(JSON.stringify(taxonomy.groups) === JSON.stringify(['projectiles','melee','mobility','utility']) && taxonomy.unique && taxonomy.complete && taxonomy.combos, 'four gameplay categories cover all 23 standalone specials; boss/composite plans stay separate');
check(sim.run('typeof aiEvaluateExplode === "function" && typeof aiExecuteExplode === "function"'), 'Explode has separate evaluation and execution functions');
const evalSafety = sim.run(`(() => {
    const me = players[0];
    me.cd.explode = 1;
    const before = JSON.stringify({ x: me.x, y: me.y, cd: me.cd.explode, keys: me.keys });
    const result = aiEvaluateExplode(me);
    return result === null && JSON.stringify({ x: me.x, y: me.y, cd: me.cd.explode, keys: me.keys }) === before;
})()`);
check(evalSafety, 'Explode evaluator exits without mutating player position, cooldown, or keys when unavailable');
sim.run('resetMatch()');
const contract = sim.run(`(() => {
    const me = players[0], state = ai[0], keys = aiNoKeys();
    const ctx = aiSpecialContext(me, state, keys, 'not-a-special', 'sp', 0);
    const result = aiSpecialAttempt(ctx);
    return { context: ctx.me === me && ctx.state === state && ctx.keys === keys && ctx.slotId === 'sp' && ctx.slotIndex === 0,
             result: result.available === false && result.started === false && result.planChanged === false };
})()`);
check(contract.context, 'context carries player, AI state, key view, slot ID, and slot index');
check(contract.result, 'unknown ability returns a safe non-started result');
// A one-second hold is required for a full marionette charge. Forty ticks (0.333 s)
// intentionally produces only ~130.6 u/s under the game's exponential charge curve.
const shove = sim.run(`(() => {
    const me = allPlayers[1];
    campaignStart(); campaign.stage = 5; campaignApply(); resetMatch();
    campaign.draft.on = false; campaign.bannerT = 0; pause = 0; ai[1].on = false;
    me.cd.marionette = 0; me.x = NETX + 380; me.y = H - 40;
    spawnSwarmBall(me, NETX + 150); spawnSwarmBall(me, NETX + 300);
    decoys.forEach(d => { d.vx = 0; d.vy = 0; d.y = 200; });
    ball.vx = 0; ball.vy = 0; me.keys.sp = true; me.keys.l = true;
    for (let i = 0; i < 120; i++) update();
    me.keys.sp = false;
    for (let i = 0; i < 3; i++) update();
    return { decoys: decoys.map(d => d.vx), ball: ball.vx };
})()`);
check(shove.decoys.length === 2 && shove.decoys.every(v => v < -300), 'full-charge marionette sends both campaign swarm balls left');
check(shove.ball < -300, 'full-charge marionette sends the real ball left');
if (fails) process.exit(1);
console.log('\nAll AI special interface checks passed.');



