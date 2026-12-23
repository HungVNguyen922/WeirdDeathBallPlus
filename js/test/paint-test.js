// Headless tests for PAINT (physics/paint.js). Run:  node js/test/paint-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), run = e => sim.run(e), tick = n => { for (let i = 0; i < n; i++) sim.tick(); };
const key = o => run('Object.assign(players[0].keys,' + JSON.stringify(o) + ')');
run('resetMatch()');
run('pause = 0; pick.on = false; ai.forEach(a => a.on = false)');
run("players[0].special = 'paint'; players[0].cd.paint = 0; players[0].x = 300; players[0].y = FLOOR_Y - players[0].r; players[0].vx = players[0].vy = 0; players[1].x = 900; players[1].y = 100; ball.x = 600; ball.y = 120; ball.vx = ball.vy = 0");
tick(5);
check(run("ABILITY.paint.cd === PAINT_COOLDOWN && PICK_LIST.includes('paint')"), 'Paint is in the ability table and the pick list');
key({ sp: true, up: true, r: true });
tick(60);
check(run('!!players[0].casting("paint")'), 'holding the key starts a stroke');
check(run('Math.abs(players[0].x - 300) < 1 && players[0].vy === 0 && players[0].vx === 0'), 'the painter stands perfectly still (the arrows are the brush, not a jump)');
const ink1 = run('players[0].casting("paint").ink');
check(ink1 < run('PAINT_INK') && ink1 > 0, 'ink drains while the brush moves (' + ink1.toFixed(0) + ' of ' + run('PAINT_INK').toFixed(0) + ' left)');
key({ z: true }); tick(30);
check(run('!players[0].rope && !players[0].pending && !players[0].onBall'), 'holding grapple while painting does nothing: no rope, no hook in flight');
key({ z: false });
const cx0 = run('players[0].casting("paint").cx'), cvx = run('players[0].casting("paint").cvx');
key({ up: false, r: false, x: true }); key({ r: true });
tick(30);
check(run('players[0].casting("paint").cvx') > run('PAINT_CURSOR_V') * 1.5 && run('players[0].casting("paint").cx') > cx0, 'holding weight makes the brush faster than the normal brush speed');
key({ r: false, up: true, x: false });
tick(30);
check(run('players[0].casting("paint").cvy') < 0 && run('players[0].casting("paint").cvx') > 0, 'turning swings round in a curve (still heading right while it starts to rise)');
key({ r: false, up: false, x: false });
tick(120); // pause: the ink pools
check(run('players[0].casting("paint").pools.some(q => q[2] > 0.3)'), 'pausing the brush pools the ink (a pool with seconds on it)');
key({ r: true }); tick(20); key({ r: false });
key({ sp: false });
tick(2);
check(run('statics[0] && statics[0].pools && statics[0].pools.length') >= 1, 'the pools are kept on the sealed wall');
check(run('statics.length') === 1 && run('players[0].cd.paint') > 0, 'letting go seals the ink into one wall and starts the cooldown');
check(run('statics[0].form') > 0 && run('paintSolids().length') === 0, 'the ink is wet at first: no collision yet');
tick(60);
check(run('paintSolids().length') > 20, 'then it hardens into a solid wall');
const mid = 'statics[0].pts[Math.floor(statics[0].pts.length / 2)]';
run('(() => { const m = ' + mid + '; ball.x = m[0]; ball.y = m[1] - 60; ball.vx = 0; ball.vy = 150; })()');
tick(120);
check(run('!statics[0].brk') && run('ball.y') < run(mid + '[1]'), 'a slow ball rests on the wall and does not break it');
run('(() => { const m = ' + mid + '; ball.x = m[0]; ball.y = m[1] - 80; ball.vx = 0; ball.vy = 900; })()');
tick(30);
check(run('!!statics[0].brk'), 'a ball hitting it fast breaks it');
check(run('ball.vy') < 0, 'and the break gives the slight blast (the ball is thrown back up)');
tick(80);
check(run('statics.length') === 0, 'the broken wall splashes away');
// a tap makes nothing and costs nothing
run('players[0].cd.paint = 0');
key({ sp: true }); tick(3); key({ sp: false }); tick(2);
check(run('statics.length') === 0 && run('players[0].cd.paint') === 0, 'a tap makes no wall and costs no cooldown');
// running dry seals it by itself
key({ sp: true, x: true, r: true });
tick(200);
check(run('!players[0].casting("paint")') && run('statics.length') === 1, 'an empty tank seals the stroke by itself');
key({ sp: false, x: false, r: false });
// a wall expires
tick(Math.round(120 * (run('PAINT_LIFE') + 1)));
check(run('statics.length') === 0, 'a wall lasts PAINT_LIFE seconds, then is gone');
// save / restore keeps the wall
run('players[0].cd.paint = 0');
key({ sp: true, r: true }); tick(60); key({ sp: false, r: false }); tick(80);
check(run('statics.length') === 1, 'a second stroke after the cooldown works');
const st = run('JSON.stringify(saveState().statics.map(s => ({ t: s.type, n: s.pts.length })))');
check(JSON.parse(st)[0].t === 'paint' && JSON.parse(st)[0].n > 10, 'the wall is part of the saved state (' + st + ')');
console.log(fails ? fails + ' FAILED' : 'all paint checks passed');
process.exit(fails ? 1 : 0);
