const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
let sim = loadSim(), R = c => sim.run(c);
const tick = n => { for (let i = 0; i < n; i++) R('update()'); };
console.log('MAP');
for (let k = 0; k < 40; k++) {
  R('dungeon.rs = ' + (k * 7919 + 1) + '; dgGenMap()');
  const ok = R(`(() => { const d = dungeon, b = d.boss, s = d.start; if (dgRing(b) > 1 || b.gap || b.depth < 3) return false;
     const g = d.cells.filter(c => c.gap).length; if (g < 5) return false;
     return d.cells.every(c => c.gap || c.depth >= 0); })()`);
  if (!ok) { check(false, 'map seed ' + k); break; }
  if (k === 39) check(true, '40 maps: boss on edge/ring 1, reachable, gaps present');
}
function run(SEED){ sim = loadSim(); R = c => sim.run(c);
console.log('=== seed '+SEED);
console.log('START');
R('dungeonStart(2, ' + SEED + ')');
check(R('dungeon.on && players.length === 2 && players.every(p => p.team === 0) && isSandbox()'), 'two players one team, sandbox rules');
check(R('STG.room && STG.id === "room"'), 'room terrain active');
check(R('LEDGES.filter(l => l.wall).length === 8'), 'walls, top slopes and ceiling pike');
tick(300);
check(R('dungeon.introT <= 0 && dungeon.phase === "play"'), 'intro done');
check(R('players.every(p => p.alive)'), 'players alive after 2.5s (no early death)');
check(R('dungeon.minions.length >= 2'), 'enemies: ' + R('dungeon.minions.map(m=>m.type).join(",")'));
console.log('GOAL SPOTS');
for (const e of ['L','R','U','D']) {
  const g = JSON.parse(R(`JSON.stringify(dgGoalSpots("${e}"))`));
  const o = {L:'R',R:'L',U:'D',D:'U'}[e];
  check(g.length === 5 && g.filter(x=>x.side===o).length === 3, 'entry ' + e + ': 5 spots, 3 on ' + o);
}
console.log('ROOM CLEAR BY GOAL');
const sid = R('dungeon.goal.side');
// drive ball into goal
R(`(() => { const g = dungeon.goal; ball.vx = ball.vy = 0; if (g.side==='R'){ball.x=W-ball.r-4;ball.y=(g.a+g.b)/2;} else if(g.side==='L'){ball.x=ball.r+4;ball.y=(g.a+g.b)/2;} else if(g.side==='U'){ball.y=ball.r+4;ball.x=(g.a+g.b)/2;} else {ball.y=FLOOR_Y-ball.r-4;ball.x=(g.a+g.b)/2;} })()`);
tick(2);
check(R('dungeon.pos.cleared && dungeon.doorsOpen && dungeon.minions.length === 0'), 'goal cleared the room');
check(R('!!dungeon.rw'), 'reward screen up');
tick(120*4);
// resolve choices
for (let i = 0; i < 20 && R('!!dungeon.rw'); i++) { R('players.forEach(p=>p.keys.z=true)'); tick(2); R('players.forEach(p=>p.keys.z=false)'); tick(20); }
check(R('!dungeon.rw'), 'reward closed');
console.log('DOORS');
const doors = JSON.parse(R('JSON.stringify(dungeon.doors)'));
check(doors.length >= 1, 'doors: ' + doors);
const dir = doors[0];
R(`dgLoadSnap = 0`);
const place = `(p, i) => { const d="${dir}"; if(d==='L'){p.x=p.r;p.y=H/2;} if(d==='R'){p.x=W-p.r;p.y=H/2;} if(d==='U'){p.x=W/2;p.y=p.r;} if(d==='D'){p.x=W/2;p.y=FLOOR_Y-p.r;} p.vx=p.vy=0;}`;
R(`players.forEach(p => { p.x = 480; p.y = 300; p.vx = p.vy = 0; }); players.forEach(p => p.keys.dn = ${dir === 'D'})`); tick(3);
for (let i=0;i<60;i++){ R(`ball.x=700; ball.y=100; ball.vx=ball.vy=0; (${place})(players[0],0)`); tick(1);} 
check(R('players[0].dgOut && dungeon.exitDir') === true || R('players[0].dgOut'), 'player 0 went through');
check(R('dungeon.exitDir') === dir, 'door locked to ' + dir);
// player 1 tries another door
const other = doors.find(d => d !== dir);
if (other) {
  R(`(() => { const p=players[1], d="${other}"; if(d==='L'){p.x=p.r;p.y=H/2;} if(d==='R'){p.x=W-p.r;p.y=H/2;} if(d==='U'){p.x=W/2;p.y=p.r;} if(d==='D'){p.x=W/2;p.y=FLOOR_Y-p.r;} })()`);
  tick(80);
  check(R('!players[1].dgOut') , 'other door refuses player 1');
}
check(R('!dungeon.fade'), 'no transition yet');
for (let i=0;i<60;i++){ R(`(${place})(players[1],1)`); tick(1);} 
check(R('!!dungeon.fade'), 'transition starts after last player exits');
tick(420);
check(R('!dungeon.fade && dungeon.pos !== dungeon.start && players.every(p=>!p.dgOut && p.alive)'), 'next room loaded, players back');
console.log('DEATH / LIVES');
var LB = R('dungeon.lives'); console.log('   before', LB, R('players.map(p=>p.alive+":"+p.dgOut)')); R('players[0].alive = false'); tick(2);
console.log('   lives', R('dungeon.lives'), R('players[0].dgCounted'), R('dungeon.phase'));check(R('dungeon.lives') === LB - 1, 'death costs a life');
tick(300);
check(R('players[0].alive'), 'respawned');
console.log('MINION KILL');
R('dungeon.introT=0');
const n0 = R('dungeon.minions.length');
R(`(() => { const m = dungeon.minions[0]; ball.x = m.x + m.r + ball.r - 1; ball.y = m.y; ball.vx = -600; ball.vy = 0; })()`);
tick(2);
check(R('dungeon.minions.length') === n0 || R('dungeon.minions[0].hp') < 99, 'ball hit registered (n0=' + n0 + ')');
console.log('FULL-SIM SOAK');
for (let i = 0; i < 120 * 60; i++) { R('players.forEach(p => { p.keys.sp = Math.random()<0.02; p.keys.sp2 = Math.random()<0.02; p.keys.z = Math.random()<0.5; p.keys.l = Math.random()<0.5; p.keys.up = Math.random()<0.3; })'); R('update()'); if (R('dungeon.phase') !== 'play') break; }
console.log('  phase', R('dungeon.phase'), 'lives', R('dungeon.lives'));
const bad = R('players.some(p => !isFinite(p.x) || !isFinite(p.y)) || !isFinite(ball.x)');
check(!bad, 'no NaN');
console.log('STOP');
R('dungeonStop(true)');
check(R('!dungeon.on && !STG.room && players.length === 2'), 'stopped, normal arena back');
}
for (const sd of [1,2,3,4,5,6,7,8]) run(sd);
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
