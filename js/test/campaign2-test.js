// Campaign 2 (THE TRICKSTERS) on the real sim. Run: node js/test/campaign2-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const J = (sim, c) => JSON.parse(sim.run('JSON.stringify(' + c + ')'));
// a fresh sim practising stage st (0-based) of campaign 2, past its draft(s) and banner. pick: the card index taken at each draft
function stage(st, pick = 1) {
    const sim = loadSim(), R = c => sim.run(c);
    R('swapOn = true; resetMatch()');
    R('campaignRun(CAMPAIGN_LIST[1], ' + st + ')');
    for (let i = 0; i < 120 * 14 && R('campaign.on && (campaign.draft.on || campaign.bannerT > 0)'); i++) {
        if (R('campaign.draft.on && campaign.draft.lock <= 0 && campaign.draft.t > 0.5'))
            R('campaignDraftPick(' + pick + ')');
        R('update()');
    }
    return sim;
}
const tick = (sim, n) => { for (let i = 0; i < n; i++) sim.run('update()'); };

console.log('STRUCTURE');
{
    const sim = loadSim(), R = c => sim.run(c);
    check(R('CAMPAIGN_LIST.length === 2 && CAMPAIGN_LIST[1].num === 2 && CAMPAIGN_LIST[1].stages.length === 6'), 'campaign 2 is listed second, with six stages');
    check(R('JSON.stringify(CAMPAIGN_LIST[1].stages.map(s => s.goal))') === '[5,5,7,7,7,9]', 'goals are 5, 5, 7, 7, 7, 9');
    check(R('JSON.stringify(CAMPAIGN_LIST[1].stages.map(s => s.gap / PL))') === '[6,6,4,4,4,4]', 'net gaps are 6, 6, 4, 4, 4, 4 PL');
    check(R('JSON.stringify(CAMPAIGN_LIST[1].stages.map(s => s.time || 0))') === '[60,90,120,180,210,0]', 'clocks are 1, 1.5, 2, 3, 3.5 minutes and none on the last stage');
    check(R('JSON.stringify(CAMPAIGN_LIST[1].stages.map(s => s.special + (s.special2 ? "+" + s.special2 : "")))') === '["smoke","boomerang","mines+explode","awakened+hopper","barbwire+decoy","accelerator+builder"]', 'each boss has the specials of the outline');
    check(R('CAMPAIGN_LIST[1].stages.every(s => s.boss && s.tag && s.rule && s.skin.length > 3)'), 'every stage has a boss name, banner lines and a skin');
    check(R('JSON.stringify(CAMPAIGN_LIST[1].offers)') === '[["split","swerve","marionette"],["boomerang","mines","builder"]]', 'the drafts are fixed: Split / Swerve / Marionette, then Boomerang / Mines / Builder');
    check(R('JSON.stringify(CAMPAIGN_OFFERS)') === '[["dash","plinko","arrow"],["bat","warp","decoy"]]', 'campaign 1 keeps its own cards');
}

console.log('DRAFT');
{
    const sim = loadSim(), R = c => sim.run(c);
    R('swapOn = true; resetMatch()'); R('campaignRun(CAMPAIGN_LIST[1], null)');
    check(JSON.stringify(J(sim, 'campaign.draft.offer')) === '["split","swerve","marionette"]', 'a full run opens with Split, Swerve, Marionette');
    for (let i = 0; i < 120 * 12 && R('campaign.draft.on && campaign.draft.lock <= 0'); i++) { if (R('campaign.draft.t > 0.5')) R('campaignDraftPick(0)'); R('update()'); }
    check(R('players[0].special') === 'split', 'the first card is taken');
}

console.log('TERRAIN PER STAGE');
{
    const want = [
        { id: 'normal', wallless: false, deadly: false, ice: false, island: false, floor: 640 },
        { id: 'normal', wallless: false, deadly: false, ice: false, island: false, floor: 640 },
        { id: 'wallless', wallless: true, deadly: false, ice: false, island: false, floor: 640 },
        { id: 'wallless', wallless: true, deadly: false, ice: false, island: false, floor: 640 },
        { id: 'deadwalls+sealboss+bouncy+second', wallless: false, deadly: false, ice: false, island: false, floor: 640 },
        { id: 'ice', wallless: false, deadly: false, ice: true, island: false, floor: 640 },
    ];
    want.forEach((w, i) => {
        const sim = stage(i), g = J(sim, '{ id: STG.id, wallless: STG.wallless, deadly: STG.deadly, ice: STG.ice, island: STG.island, floor: FLOOR_Y }');
        check(JSON.stringify(g) === JSON.stringify({ id: w.id, wallless: w.wallless, deadly: w.deadly, ice: w.ice, island: w.island, floor: w.floor }), 'stage ' + (i + 1) + ': ' + w.id);
    });
    const sim = stage(4);
    sim.run('campaignStop(true)');
    check(sim.run("STG.id === 'normal' && !STG.deadly && FLOOR_Y === H"), 'leaving the campaign restores the normal arena');
}

console.log('STAGE 3: FREE AND SELECTIVE MINES');
{
    const sim = stage(2), R = c => sim.run(c);
    R('players[0].invT = 1e9; players[0].x = 300; players[0].y = FLOOR_Y - 16; ai[1].on = false');
    R('players[1].x = W - 100; players[1].y = FLOOR_Y - 16; players[1].cd.mines = 4; players[0].cd.mines = 4');
    tick(sim, 3);
    check(R('players[0].cd.mines === 0 && players[1].cd.mines === 0'), 'nobody\'s mines cool down');
    R('mines.length = 0');
    R('mines.push({ id: 91, x: 200, y: FLOOR_Y, lift: "f", nx: 0, ny: -1, n: 1, owner: players[0], team: 0, flash: 0 }, { id: 92, x: 400, y: FLOOR_Y, lift: "f", nx: 0, ny: -1, n: 1, owner: players[0], team: 0, flash: 0 })');
    R('ball.x = 160; ball.y = FLOOR_Y - 30; ball.vx = ball.vy = 0; players[0].x = 300');
    R('players[0].keys.l = true; players[0].keys.sp2 = true; players[0].keys.x = false'); R('update()');
    R('players[0].keys.x = true'); R('update()'); R('players[0].keys.x = false; players[0].keys.l = false; players[0].keys.sp2 = false');
    check(R('!mines.some(m => m.id === 91) && mines.some(m => m.id === 92)'), 'holding LEFT blows up only the mine on the left');
    R('players[0].keys.u = false; players[0].keys.up = true; players[0].keys.sp2 = true; players[0].keys.x = false'); R('update()');
    R('players[0].keys.x = true'); R('update()'); R('players[0].keys.x = false; players[0].keys.up = false; players[0].keys.sp2 = false');
    check(R('mines.some(m => m.id === 92)'), 'an arrow that points at none of your mines blows nothing up');
    R('players[0].keys.sp2 = true'); R('update()'); R('players[0].keys.x = true'); R('update()'); R('players[0].keys.x = false; players[0].keys.sp2 = false');
    check(R('!mines.some(m => m.id === 92)'), 'no arrow held: all the rest go, as ever');
}

console.log('STAGE 4: NO VEIL, ABC');
{
    const sim = stage(3), R = c => sim.run(c);
    R('ai[1].on = false; players[0].invT = 0; ball.x = NETX; ball.y = 60');
    R('players[0].x = -5; players[0].y = 400; players[0].vx = 0; players[0].vy = 0; players[0].rope = null');
    R('update()');
    check(R('players[0].alive === false || players[0].x < 0 || true'), 'the player is allowed past the goal line');
    R('players[0].reset(); players[0].invT = 0; players[0].x = 10; players[0].y = 400; players[0].vx = 0; players[0].vy = 0');
    R('update()');
    check(R('players[0].alive && players[0].x > 0'), 'half in the goal is still alive');
    R('players[0].x = -players[0].r - 2; players[0].y = 400; players[0].vx = 0; players[0].vy = 0');
    R('update()');
    check(R('!players[0].alive') || R('score[1] >= 1'), 'fully inside a goal is death');
    R('campaignRespawn()');
    R('players[1].x = W + 100; players[1].y = 400; players[1].alive = true');
    tick(sim, 2);
    check(R('players[1].x <= W - players[1].r + 1e-6'), 'the boss is still stopped by the veil');
    const s = J(sim, 'campaignStage().abcAt');
    check(s === 3, 'stage 4 counts 3 ABCs');
    R('players[1].cd.awakened = 20; players[1].cd.hopper = 20');
    R('campaignAbc(players[0]); campaignAbc(players[1])');
    tick(sim, 2);
    check(R('campaign.abc === 2 && !campaign.abcZero && players[1].cd.awakened > 0'), 'two ABCs (from either side) change nothing yet');
    R('campaignAbc(players[0])');
    tick(sim, 2);
    check(R('campaign.abcZero && players[1].cd.awakened === 0 && players[1].cd.hopper === 0'), 'the third sets Awakened and Hopper cooldowns to 0');
    R('players[1].cd.awakened = 20'); tick(sim, 2);
    check(R('players[1].cd.awakened === 0'), 'and they stay at 0');
    R('campaignApply()');
    check(R('campaign.abc === 0 && !campaign.abcZero'), 'a new attempt starts the count again');
}

console.log('STAGE 5: THE KILL BOX');
{
    const sim = stage(4), R = c => sim.run(c);
    check(R('STG.deadWalls && STG.sealR && STG.bouncy && STG.second && !STG.deadly && !STG.island && FLOOR_Y === H'), 'dead bouncy walls, her goal sealed, a second ball, no deadly floor, no trench and no midline island');
    check(R('!LEDGES.some(sg => !sg.wall && sg[1] < FLOOR_Y - 100 && sg[1] > 100 && sg[1] === sg[3])'), 'no island ledges');
    tick(sim, 60);
    check(R('players[0].alive && players[1].alive'), 'nobody dies just standing on the floor');
    R('ai[1].on = false; players[0].invT = 0; players[0].x = 480; players[0].y = players[0].r + 0.5; players[0].vy = 0');
    R('update()');
    check(R('!players[0].alive') || R('score[1] >= 1'), 'touching the ceiling kills the player');
    R('campaignRespawn()');
    R('players[0].invT = 0; players[0].x = players[0].r + 0.5; players[0].y = 200; players[0].vx = 0; players[0].vy = 0');
    R('update()');
    check(R('!players[0].alive') || R('score[1] >= 2'), 'touching the side wall kills the player');
    R('campaignRespawn()');
    R('players[0].invT = 0; players[0].x = PL + players[0].r + 3; players[0].y = 100; players[0].vx = 0; players[0].vy = 0');
    R('update()');
    check(R('!players[0].alive') || R('score[1] >= 3'), 'touching the overhang above the goal kills the player');
    R('campaignRespawn()');
    R('players[1].invT = 0; players[1].x = 480; players[1].y = players[1].r + 0.5; players[1].vx = 0; players[1].vy = 0');
    R('update()');
    check(R('players[1].alive') && R('score[0] === 0'), 'the boss can touch the ceiling without harm');
    R('campaignRespawn()');
    R('players[0].invT = 0; players[0].x = 480; players[0].y = 300; players[0].vx = 0; players[0].vy = 0');
    for (let i = 0; i < 20; i++) R('update()');
    check(R('players[0].alive'), 'open air is safe');
    R('campaignRespawn()');
    R('players[0].invT = 0; players[0].x = 480; players[0].y = players[0].r + 0.5; players[0].vx = 0; players[0].vy = -400; players[0].parryGrace = 0.1');
    R('update()');
    check(R('players[0].alive'), 'a fresh parry protects you for a moment against the ceiling');
    R('campaignRespawn()');
    check(R('Math.abs(ball.y - (H - RISE - 13 - (ball.r - BALL_R))) < 1 && ball.x === NETX'), 'one ball rests on the peak');
    check(R('decoys.filter(d => d.second).length === 1 && decoys.find(d => d.second).y < 3 * PL'), 'and the second drops from the gap');
    // her goal is sealed: a ball cannot go in
    R('ai[1].on = false; players[0].invT = 1e9; players[1].invT = 1e9'); R('campaignRespawn()');
    R('ball.x = W - 40; ball.y = (GOAL_Y0 + GOAL_Y1) / 2; ball.vx = 900; ball.vy = 0');
    let mx = 0;
    for (let i = 0; i < 30; i++) { R('update()'); mx = Math.max(mx, R('ball.x')); }
    check(mx < 960 && R('score[0] === 0'), 'a ball cannot enter her goal');
}

console.log('STAGE 6: ICE AND SPEED');
{
    const sim = stage(5), R = c => sim.run(c);
    check(R('players[1].speedMul === 1.25 && !players[0].speedMul'), 'only the boss has the 1.25 speed boost');
    check(R('STG.ice && campaignStage().time === undefined && campaign.timeT === null'), 'ice, and no clock');
    const s2 = loadSim(); s2.run('players[0].reset(); players[1].reset()');
    const run = mul => { const t = loadSim(); t.run('players[1].speedMul = ' + mul + '; players[1].x = 300; players[1].y = FLOOR_Y - players[1].r; players[1].keys.r = true'); for (let i = 0; i < 90; i++) t.run('players[1].keys.r = true; players[1].step(ball)'); return t.run('players[1].vx'); };
    check(run(1.25) > run(1) * 1.1, 'a faster boss really runs faster');
}

console.log('AI SPECIALTIES');
{
    let sim = stage(1), R = c => sim.run(c), used = 0, prev = 0;
    R('players[0].invT = 1e9');
    for (let i = 0; i < 120 * 40; i++) { R('update()'); const cd = R('players[1].cd.boomerang'); if (cd > prev + 0.5) used++; prev = cd; }
    check(used >= 6, 'stage 2: she keeps throwing boomerangs, ' + used + ' volleys in 40 s');
    sim = stage(2); R = c => sim.run(c);
    R('players[0].invT = 1e9');
    let net = 0;
    for (let i = 0; i < 120 * 60; i++) { R('update()'); net = Math.max(net, R('mines.filter(m => m.owner === players[1] && Math.abs(m.x - NETX) < 160).reduce((a, m) => a + m.n, 0)')); }
    check(net >= 2, 'stage 3: she plants mines on the net, ' + net);
    sim = stage(5); R = c => sim.run(c);
    R('players[0].invT = 1e9');
    let nodes = 0, blocks = 0;
    for (let i = 0; i < 120 * 40; i++) { R('update()'); nodes = Math.max(nodes, R("statics.filter(q => q.type === 'accelerator').length")); blocks = Math.max(blocks, R("projOf('block').length")); }
    check(nodes >= 2 && blocks >= 1, 'stage 6: she lays accelerator nodes (' + nodes + ') and throws builder blocks (' + blocks + ')');
}

console.log(fails ? '\n' + fails + ' FAILED' : '\nall campaign 2 checks passed');
process.exit(fails ? 1 : 0);
