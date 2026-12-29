// Headless tests for the Triple Loop Boost. Run:  node js/test/tlb-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();
sim.run('resetMatch()');
// swing the ball around a held player by hand: turns = full loops (negative = the other way)
const setup = () => sim.run('globalThis.p = players[0]; p.x = 300; p.y = 300; p.onBall = true; p.tball = ball; p.tlbAng = null; p.tlbSum = p.tlbLoops = 0; globalThis.q = 0');
const swing = turns => sim.run(`for (let i = 0, n = Math.ceil(Math.abs(${turns}) * 40); i < n; i++) { q += ${turns} * 2 * Math.PI / n; ball.x = p.x + 100 * Math.cos(q); ball.y = p.y + 100 * Math.sin(q); p.loopStep(); }`);
const shot = () => sim.run('ball.vx = 800; ball.vy = 0; if (p.tlbLoops >= TLB_LOOPS) p.loopRelease(ball); ball.vx');
setup(); swing(2.9);
check(sim.run('p.tlbLoops') === 2 && shot() === 800, '2.9 loops: no boost');
setup(); swing(3.1);
check(sim.run('p.tlbLoops') === 3 && shot() === 1200, '3 loops: an ABC-sized boost (800 -> 1200)');
setup(); swing(5.1);
check(shot() === 1200 + 2 * 200, '5 loops: two extra loops add 400');
setup(); swing(3.1); swing(-1);
check(sim.run('p.tlbLoops') === 3, 'turning back keeps loops already earned');
setup(); swing(2.5); swing(-2.5); swing(2.5);
check(sim.run('p.tlbLoops') === 2, 'swinging back and forth does not add up');
sim.run('p.onBall = false; p.loopStep()');
check(sim.run('p.tlbLoops') === 0, 'letting go clears the count');
console.log(fails ? `\n${fails} FAILURE(S)` : '\nall good');
process.exit(fails ? 1 : 0);
