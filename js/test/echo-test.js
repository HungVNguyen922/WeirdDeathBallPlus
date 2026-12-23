// Headless tests for ECHO (physics/echo.js). Run:  node js/test/echo-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), run = e => sim.run(e), tick = n => { for (let i = 0; i < n; i++) sim.tick(); };
const key = (i, o) => run('Object.assign(players[' + i + '].keys,' + JSON.stringify(o) + ')');
run('resetMatch()');
run('pause = 0; pick.on = false; ai.forEach(a => a.on = false)');
run("players[0].special = 'echo'; players[1].special = 'dash'; players[0].x = 300; players[1].x = 900; players[0].y = players[1].y = FLOOR_Y - players[0].r; players[0].vx = players[1].vx = 0; ball.x = 600; ball.y = 100; ball.vx = ball.vy = 0; players.forEach(p => { for (const k in p.cd) p.cd[k] = 0; p.dashReady = true })");
tick(5);
check(run("ABILITY.echo && PICK_LIST.includes('echo') && ECHO_NO.includes('echo')"), 'Echo is in the ability table and the pick list');
key(0, { sp: true }); tick(3); key(0, { sp: false }); tick(3);
check(run('players[0].special') === 'echo' && run('!players[0].echo'), 'with nothing used yet, Echo does nothing');
// the opponent dashes: that becomes the last special
key(1, { r: true, sp: true }); tick(3); key(1, { r: false, sp: false });
check(run('echoLast') === 'dash', "an opponent's dash is remembered");
tick(10);
// Echo copies it
key(0, { r: true, sp: true }); tick(2); key(0, { sp: false, r: false });
check(run('players[0].special') === 'dash' && run('!!players[0].echo'), 'pressing Echo turns the slot into Dash');
check(run('players[0].casts.some(c => c.type === "dash") || players[0].vx > 200 || players[0].cd.dash > 0'), 'and the dash really fired');
tick(30);
check(run('players[0].cd.dash') > 0, 'the copy has the dash cooldown (' + run('players[0].cd.dash').toFixed(2) + ' s)');
tick(Math.ceil(120 * (run('players[0].cd.dash') + 0.5)));
check(run('players[0].special') === 'echo' && run('!players[0].echo'), 'when the cooldown is over the slot is Echo again');
// a copy that cannot start hands the slot back at once
run("echoLast = 'dash'; players[0].cd.dash = 0; players[0].cd.echo = 0");
key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(Math.ceil(120 * 0.5));
check(run('players[0].special') === 'echo' && run('players[0].cd.dash') === 0, 'a dash with no direction held is not spent: the slot is Echo again');
// copying your own other special does not share its cooldown
run("players[0].special = 'swerve'; players[0].special2 = 'echo'; players[0].dual = true; players[0].cd.swerve = 0; players[0].cd.echo = 0; echoLast = null");
key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(3);
check(run('players[0].cd.swerve') >= 4, 'swerve used from its own slot: on cooldown (' + run('players[0].cd.swerve').toFixed(1) + ' s)');
check(run('echoLast') === 'swerve', 'and remembered');
const before = run('players[0].cd.swerve');
key(0, { sp2: true }); tick(2); key(0, { sp2: false }); tick(3);
check(run('players[0].special2') === 'swerve' && run('players[0].cd.swerve') > run('players[0].echo.stash') , 'Echo copies your OWN swerve even while the real one is on cooldown (' + run('players[0].special2') + ')');
tick(Math.ceil(120 * 25));
check(run('players[0].special2') === 'echo', 'the copy ends, the slot is Echo again');
check(run('players[0].cd.swerve') < before - 1 || run('players[0].cd.swerve') === 0, "and the real swerve's own cooldown kept running meanwhile");
// round start gives the slot back
run("echoLast = 'dash'; players[0].special2 = 'echo'; players[0].cd.echo = 0; players[0].cd.dash = 0");
key(0, { sp2: true, r: true }); tick(2); key(0, { sp2: false, r: false });
run('players[0].reset()');
check(run('players[0].special2') === 'echo' && run('!players[0].echo'), 'a new point puts a copied special back to Echo');
// two separate cooldowns: copying your own special neither resets the real one nor waits for it
run("players[0].reset(); players[0].special = 'explode'; players[0].special2 = 'echo'; players[0].dual = true; for (const k in players[0].cd) players[0].cd[k] = 0; echoLast = 'explode'; players[0].x = 300; players[0].y = 200; players[0].cd.explode = 6");
key(0, { sp2: true }); tick(2); key(0, { sp2: false }); tick(3);
check(run('players[0].echo.id') === 'explode' && run('players[0].cdOf(1, "explode")') > 9, 'the copy fired and has its own cooldown (' + run('players[0].cdOf(1, "explode")').toFixed(1) + ')');
const nat = run('players[0].cdOf(0, "explode")');
check(nat > 5.5 && nat < 6.01, 'the real Explode keeps its own cooldown, not reset (' + nat.toFixed(2) + ' of 6)');
tick(120 * 6.2);
check(run('players[0].cdOf(0, "explode")') <= 0 && run('players[0].cdOf(1, "explode")') > 2, 'the real one is ready while the copy is still cooling (' + run('players[0].cdOf(0, "explode")').toFixed(1) + ' / ' + run('players[0].cdOf(1, "explode")').toFixed(1) + ')');
const copyBefore = run('players[0].cdOf(1, "explode")');
key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(3);
check(run('players[0].cdOf(0, "explode")') > 9 && Math.abs(run('players[0].cdOf(1, "explode")') - copyBefore) < 0.2, 'using the real one does not touch the copy\'s cooldown (' + run('players[0].cdOf(0, "explode")').toFixed(1) + ' / ' + run('players[0].cdOf(1, "explode")').toFixed(1) + ')');
tick(120 * 11);
check(run('players[0].special2') === 'echo' && run('players[0].cd.explode') <= 0.3, 'afterwards the slot is Echo again and the real one is as it was');
// a dash can be echoed at once, even though the real dash is spent until you land
run("players[0].reset(); players[0].special = 'dash'; players[0].special2 = 'echo'; players[0].dual = true; for (const k in players[0].cd) players[0].cd[k] = 0; players[0].dashReady = true; players[0].x = 120; players[0].y = 200; players[0].vx = players[0].vy = 0; echoLast = null; ball.x = 800; ball.y = 100; ball.vx = ball.vy = 0");
key(0, { sp: true, r: true }); tick(2); key(0, { sp: false }); tick(20);
const vx1 = run('players[0].vx'), x1 = run('players[0].x');
check(run('players[0].dashReady') === false && vx1 > 300, 'the real dash went (vx ' + vx1.toFixed(0) + ') and is spent until landing');
key(0, { sp2: true, r: true }); tick(2); key(0, { sp2: false }); tick(20);
check(run('players[0].x') > x1 + 40 && run('players[0].cd.dash') > 2, 'Echo dashes again right away, in the air (x ' + x1.toFixed(0) + ' -> ' + run('players[0].x').toFixed(0) + ')');
check(run('players[0].cd.dash') > 2, 'and the copy has the dash cooldown (' + run('players[0].cd.dash').toFixed(1) + ' s)');
// pressed in the very same moment, Echo still copies the special that fired
run("players[0].reset(); players[0].special = 'echo'; players[0].special2 = 'explode'; players[0].dual = true; for (const k in players[0].cd) players[0].cd[k] = 0; echoLast = null; players[0].x = 300; players[0].y = 200");
key(0, { sp: true, sp2: true }); tick(2); key(0, { sp: false, sp2: false }); tick(3);
check(run('players[0].special') === 'explode' && run('players[0].cd.explode') > 5, 'Echo pressed in the same moment as Explode copies it (slot ' + run('players[0].special') + ')');
// a copy is a SECOND instance beside the real one, not a recast
const own = (t) => run("decoys.filter(d => d.owner === players[0] && !d.swarm).length");
run("players[0].reset(); decoys.length = 0; players[0].special = 'decoy'; players[0].special2 = 'echo'; players[0].dual = true; for (const k in players[0].cd) players[0].cd[k] = 0; players[0].x = 300; players[0].y = FLOOR_Y - players[0].r; echoLast = null");
key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(150);
check(own() === 1 && run('echoLast') === 'decoy', 'the real decoy is out (' + own() + ')');
key(0, { sp2: true }); tick(2); key(0, { sp2: false }); tick(150);
check(own() === 2, 'Echo of Decoy makes a SECOND decoy, the first stays (' + own() + ')');
const before2 = run('decoys.filter(d => d.owner === players[0] && !d.echo).length') + '/' + run('decoys.filter(d => d.owner === players[0] && d.echo).length');
check(before2 === '1/1', 'one is the real one and one is the echo (' + before2 + ')');
run("players[0].cd.decoy = 0; players[0].cd.echo = 0"); key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(150);
check(own() === 2 && run('decoys.filter(d => d.owner === players[0] && d.echo).length') === 1, 'recasting the real decoy replaces only the real one');
// plinko: pegs of the copy are counted apart
run("players[0].reset(); pegs.length = 0; players[0].special = 'plinko'; players[0].special2 = 'echo'; for (const k in players[0].cd) players[0].cd[k] = 0; echoLast = 'plinko'; players[0].x = 300; players[0].y = FLOOR_Y - players[0].r");
key(0, { sp: true }); tick(2); key(0, { sp: false }); tick(60);
key(0, { sp2: true }); tick(2); key(0, { sp2: false }); tick(60);
check(run("pegs.filter(q => q.owner === players[0]).length") >= 2, 'Echo of Plinko leaves a second peg too (' + run("pegs.filter(q => q.owner === players[0]).length") + ')');
check(run("JSON.stringify(saveState().echoLast)") !== undefined, 'echoLast is part of the saved state');
console.log(fails ? fails + ' FAILED' : 'all echo checks passed');
process.exit(fails ? 1 : 0);
