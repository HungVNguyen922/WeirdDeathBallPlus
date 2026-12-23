// Headless tests for ASCEND (game/perks.js) and the per-branch capstones. Run:  node js/test/ascend-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), run = e => sim.run(e), tick = n => { for (let i = 0; i < n; i++) sim.tick(); };
const key = (i, o) => run('Object.assign(players[' + i + '].keys,' + JSON.stringify(o) + ')');
run('resetMatch()');
run('pause = 0; pick.on = false; ai.forEach(a => a.on = false)');
run("players[0].special = 'ascend'; players[0].special2 = 'dash'; players[1].special = 'arrow'; players.forEach(p => { p.x = p === players[0] ? 300 : 900; p.y = FLOOR_Y - p.r; p.vx = 0; for (const k in p.cd) p.cd[k] = 0 }); ball.x = 600; ball.y = 100; ball.vx = ball.vy = 0");
tick(5);
const press = () => { key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(3); };
const perks = () => run('Object.keys(players[0].perks)');
check(run("ABILITY.ascend.cd === 10 && ASCEND_COOLDOWN === 10 && PICK_LIST.includes('ascend')"), 'Ascend: 10 s cooldown, in the pick list');
// the rows still fit on the pick screen: 7 rows
check(run('pickRows.length') === 7, 'the pick grid has 7 rows (' + run('pickRows.length') + ')');
// capstones: each branch has its own
check(run("ROGUE_BRANCHES.every(b => { const t = rogueTree('dash'); return t[b + '4'] && t[b + '4'].tier === 4 && t.x === undefined }) && rogueTree('dash').a4.name !== rogueTree('dash').b4.name"), 'every branch has its own capstone (no shared x)');
check(run("rogueNeeds('dash', 'a4') !== '' && (rogue.tree['dash:a1'] = rogue.tree['dash:a2'] = rogue.tree['dash:a3'] = true, rogueNeeds('dash', 'a4') === '' && rogueNeeds('dash', 'b4') !== '')"), 'a capstone needs the tier 3 of its own branch only');
run("rogue.tree = {}");
// no points: nothing happens
run('score = [0, 0]');
press();
check(perks().length === 0 && run('players[0].cd.ascend') === 0, 'with 0 points a press does nothing and is free');
// with a point: a perk of the other special, the point is spent, the cooldown starts
run('score = [3, 0]');
press();
check(perks().length === 1 && perks()[0].startsWith('dash:') && run('score[0]') === 2, 'a press buys one perk for the OTHER special (' + perks() + ') and costs 1 point');
check(run('players[0].cd.ascend') > 8, 'and starts a ~10 s cooldown (' + run('players[0].cd.ascend').toFixed(1) + ')');
press();
check(perks().length === 1, 'while it cools down a press does nothing');
// until everything is bought
let n = 1;
for (let i = 0; i < 20; i++) { run('score = [5, 0]; players[0].cd.ascend = 0'); press(); n = perks().length; }
check(n === 12, 'a special has 12 nodes in all, and they stop there (' + n + ')');
check(run('score[0]') === 5, 'and a press with nothing left costs no point');
// each branch is bought in order
check(run("['a','b','c'].every(b => [1,2,3,4].every(t => players[0].perks['dash:' + b + t]))"), 'all nodes of every branch were bought');
// perks do something: Slipstream (regen) recovers the cooldown faster
run("players[0].perks = { 'dash:c2': true }; players[0].cd.dash = 5; players[0].cd.explode = 0");
const a0 = run('players[0].cd.dash'); tick(60);
const d1 = a0 - run('players[0].cd.dash');
run("players[0].perks = {}; players[0].cd.dash = 5"); tick(60);
const d0 = 5 - run('players[0].cd.dash');
check(d1 > d0 * 1.3, 'a recovery perk speeds the cooldown up (' + d1.toFixed(2) + ' vs ' + d0.toFixed(2) + ' s in 0.5 s)');
// perks only count while the special is equipped
run("players[0].perks = { 'arrow:a1': true }");
check(run('rogueFxOf(players[0])') === null && run('players[0].arrowN') === 1, 'perks of a special you do not carry do nothing');
run("players[0].special2 = 'arrow'; players[0].perks = { 'arrow:a1': true }"); tick(3);
check(run('players[0].arrowN') === 3, 'but they come back with it (split shot: ' + run('players[0].arrowN') + ' arrows)');
// the other player is not affected
check(!(run('players[1].arrowN') > 1) && run('rogueFxOf(players[1])') === null, 'the opponent gets nothing');
// special-specific effects run for a non-seat-0 holder too
run("players[1].special2 = 'explode'; players[1].perks = { 'explode:a1': true, 'explode:a2': true, 'explode:a3': true, 'explode:a4': true, 'explode:b1': true, 'explode:b2': true, 'explode:b3': true, 'explode:c1': true, 'explode:c2': true, 'explode:c3': true }");
check(run('!!rogueFxOf(players[1])'), "an Explode holder on seat 2 has effects (" + run('Object.keys(rogueFxOf(players[1])).join(",")') + ')');
// smoke: every special with every node owned, ticking, using its key: nothing throws
let bad = '';
const ids = run("PICK_LIST.filter(s => s !== 'fighter')");
for (const id of ids) {
    try {
        run("resetMatch(); pause = 0; pick.on = false; ai.forEach(a => a.on = false); players[0].special = '" + id + "'; players[0].special2 = 'dash'; players[0].x = 300; players[1].x = 800; ball.x = 600; ball.y = 100; ball.vx = ball.vy = 0");
        run("for (const b of ROGUE_BRANCHES) for (let t = 1; t <= 4; t++) players[0].perks['" + id + ":' + b + t] = true");
        for (let i = 0; i < 240; i++) { if (i % 30 === 5) key(0, { sp: true, r: i % 60 < 30, x: i % 90 < 45 }); if (i % 30 === 8) key(0, { sp: false }); sim.tick(); }
    } catch (e) { bad += id + ': ' + e.message + ' | '; }
}
check(!bad, 'every special with all 12 nodes runs 240 ticks without errors ' + bad);
// a new match clears them
run("players[0].perks = { 'dash:a1': true }; resetMatch()");
check(perks().length === 0 && run('players[0].dashN') === 1, 'a new match clears every perk');
// a match that is won ends the perks (rules.js: the pause after a decisive point starts a new match)
run("players[0].perks = { 'dash:a1': true }; over = true; pause = 0.01");
tick(5);
check(run('over') === false && perks().length === 0, 'when the match is won and the next one starts, the perks are gone');
// perks of one player are not the team's: a teammate has none
check(run('players.filter(p => p !== players[0] && Object.keys(p.perks).length).length') === 0, 'only the player who pressed Ascend has the perks');
// the state round-trips
run("players[0].perks = { 'dash:a2': true }");
const st = run('JSON.stringify(saveState())');
run("players[0].perks = {}; loadState(JSON.parse(" + JSON.stringify(st) + "))");
check(perks().join() === 'dash:a2', 'perks are part of the saved state');
console.log(fails ? fails + ' FAILED' : 'all ascend checks passed');
process.exit(fails ? 1 : 0);
