// Echo's copies of Smoke and Portal are second instances of their own. Run:  node js/test/echo-pairs-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), run = e => sim.run(e), tick = n => { for (let i = 0; i < n; i++) sim.tick(); };
const key = o => run('Object.assign(players[0].keys,' + JSON.stringify(o) + ')');
const tap = k => { key({ [k]: true }); tick(3); key({ [k]: false }); tick(3); };
const setup = id => run(`resetMatch(); twoSpecials = true; pause = 0; pick.on = false; ai.forEach(a => a.on = false); players[0].reset(); players[0].special = '${id}'; players[0].special2 = 'echo'; players[0].dual = true;
    for (const k in players[0].cd) players[0].cd[k] = 0; echoLast = null; players[0].x = 200; players[0].y = 500; players[1].x = 900; players[1].y = 500; ball.x = 700; ball.y = 100; ball.vx = ball.vy = 0`);

setup('smoke');
tap('sp');
run('players[0].x = 400');
tap('sp2');
check(run('smokeClouds(players[0]).length') === 2, 'Smoke then Echo: two clouds at once');
check(run('players[0].smokeX < players[0].smokeEX'), 'each where it was cast');
tick(120 * 6);
check(run('smokeClouds(players[0]).length') === 0 && run('players[0].cdOf(0, "smoke")') > 0, 'both clear, and the real Smoke is on its own cooldown');

setup('portal');
const open = (k, x) => { run(`players[0].x = ${x}; players[0].y = 300; players[0].vx = players[0].vy = 0`); tap(k); };
open('sp', 150);                                  // real #1
run('players[0].cd.portal = 0'); open('sp2', 300); // Echo #1
check(run('portals.length === 2 && !partnerOf(portals[0]) && !partnerOf(portals[1])'), 'a real portal and an Echo portal do not link to each other');
open('sp', 500);                                  // real #2, while the copy may still be cooling
for (let i = 0; i < 120 * 30 && run('!!players[0].echo'); i++) tick(1);
run('players[0].cd.portal = 0; players[0].cd.echo = 0'); open('sp2', 700); // Echo #2
check(run('portals.length') === 4, 'two pairs are open');
check(run('portals.every(q => partnerOf(q) && !!partnerOf(q).echo === !!q.echo)'), 'each portal links to the other one of its own set');
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
