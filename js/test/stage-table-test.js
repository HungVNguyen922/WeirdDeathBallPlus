// STAGE AUGMENTS: the table order, random Normal start + direction, and the new rule augments. Stubbed globals. Run: node test/stage-table-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const out = path.join(__dirname, '..', 'out', 'js'), src = path.join(__dirname, '..', 'src', 'js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const ctx = { console, Math };
vm.createContext(ctx);
const R = c => vm.runInContext(c, ctx);
R(`var STG = { id: 'normal' }, campaign = { on: false }, pause = 0, over = false, BALL_R = 10, STAGE_COOLDOWN = 0, STAGE_BANNER_T = 2, STAGE_COUNTER_N = 3, STAGE_COUNTER_GAP = 1, STAGE_JOUST_T = 3, STAGE_FAST_V = 900, DT = 1 / 60,
 ball = { r: 1 }, decoys = [], players = [], campaignOn = () => false, setStageTerrain = id => { STG.id = id; }, removeDecoy = () => {}, Ball = class {}, NETX = 500, NET_GAP = 100, PL = 40, W = 1000, LEDGE_T = 3;`);
R(fs.readFileSync(path.join(out, 'game/stage.js'), 'utf8'));
const table = R('STAGE_TABLE');
check(table.length === 28 && [0, 7, 14, 21].every(i => table[i] === 'normal') && table.filter(x => x === 'normal').length === 4, '28 tiles in 4 rows of 7, a Normal at the start of each row');
check(table.every(id => R('STAGE_NAMES')[id] && R('STAGE_BLURBS')[id]), 'every tile has a name and a blurb');
const rows = [0, 1, 2, 3].map(r => table.slice(r * 7, r * 7 + 7).join());
check(rows[0] === 'normal,large,broken,bouncy,wallless,halfcd,abc' && rows[1] === 'normal,second,nonet,foggy,trench,sky,crash' && rows[2] === 'normal,small,full,ice,island,noparry,hyper' && rows[3] === 'normal,safe,horizontal,quake,enclosed,double,xeric', 'the rows are the table read across');
R('stageOn = true; stage.seed = 12345; stage.n = 0;');
const starts = new Set(), flips = new Set();
for (let n = 0; n < 80; n++) { R('stageNewRound()'); const st = R('stage'); starts.add(st.i); flips.add(st.flip); if (R('STG.id') !== 'normal' || st.dir !== 0) { check(false, 'a round starts on Normal with no direction yet'); break; } }
check(starts.size === 4 && [...starts].every(i => i % 7 === 0), 'every round starts on one of the 4 Normals: ' + [...starts]);
check(flips.has(1) && flips.has(-1), 'the 50/50 comes up both ways over many rounds');
R('stage.i = 7; stage.dir = 0; stage.flip = 1; stage.cd = 0; stageAdvance("hit")');
check(R('STG.id') === 'second' && R('stage.dir') === 1, 'the first change locks in the flip: forwards from row 2 goes to Second Ball');
R('stage.cd = 0; stageAdvance("hit")'); check(R('STG.id') === 'nonet', 'and keeps going the same way along the row');
R('stage.i = 7; stage.dir = 0; stage.flip = -1; stage.cd = 0; stageAdvance("hit")');
check(R('STG.id') === 'crash' && R('stage.dir') === -1, 'backwards from a Normal wraps to the end of ITS row (Stronger Crashes)');
R('stage.i = 6; stage.dir = 1; stage.cd = 0; stageAdvance("hit")'); check(R('STG.id') === 'normal' && R('stage.i') === 0, 'forwards off the end of row 1 wraps to its own Normal');
R('stage.i = 20; stage.dir = 1; stage.cd = 0; stageAdvance("hit")'); check(R('stage.i') === 14, 'row 3 wraps to row 3 (not into the next row)');
R('stage.i = 14; stage.dir = 0; stage.flip = 1; stageNewRound();'); check(R('stage.dir') === 0, 'a new round forgets the direction');
// physics edits
const T = fs.readFileSync(path.join(out, 'physics/terrain.js'), 'utf8');
const stgCtx = { console, Math, H: 500, W: 1000, PL: 40, LARGE_BALL: 2, SMALL_BALL: 0.5, LARGE_BALL_DENSE: 1, SMALL_BALL_DENSE: 1 };
check(/cdRate: has\('halfcd'\) \? 2 : 1/.test(T) && /abcMul: has\('abc'\) \? STAGE_MUL/.test(T) && /sky: has\('sky'\)/.test(T) && /noParry: has\('noparry'\)/.test(T) && /crashMul: has\('crash'\)/.test(T) && /hyperMul: has\('hyper'\)/.test(T) && /doublePts: has\('double'\)/.test(T) && /xericMul: has\('xeric'\)/.test(T), 'setStageTerrain sets every rule switch from its tile id');
const G = fs.readFileSync(path.join(out, 'physics/player-grapple.js'), 'utf8');
const hm = G.match(/const hyperMul = [^\n]*/)[0], xa = G.match(/const xericAmp = [^\n]*\n[^\n]*\n?/)[0];
const c2 = vm.createContext({ STG: { hyperMul: 1, xericMul: 1 } });
vm.runInContext(hm + '\n' + G.match(/const xericAmp = v => \([^\n]*\n[^\n]*/)[0].replace(/\/\/.*$/, ''), c2);
check(Math.abs(vm.runInContext('hyperMul(2, 1)', c2) - 2) < 1e-9, 'normal stage: a hyper is its usual 2x');
vm.runInContext('STG.hyperMul = 1.5', c2); check(Math.abs(vm.runInContext('hyperMul(2, 1)', c2) - 2.5) < 1e-9, 'Stronger Hypers: the bonus is 1.5x (2x becomes 2.5x)');
vm.runInContext('STG.xericMul = 1.5', c2);
check(Math.abs(vm.runInContext('xericAmp(1.4)', c2) - 1.6) < 1e-9 && Math.abs(vm.runInContext('xericAmp(0.4)', c2) - 0.1) < 1e-9 && vm.runInContext('xericAmp(0.1)', c2) === 0.1 * 0 + Math.max(0, 1 - 0.9 * 1.5) , 'Stronger Xerics: boosts grow 1.5x, what gets through shrinks 1.5x (never below 0)');
// counterRelease
const cr = G.match(/counterRelease\(tb\) \{[\s\S]*?\n    \},/)[0].replace(/^counterRelease/, 'function counterRelease').replace(/,\s*$/, '');
const c3 = vm.createContext({ Math, STG: { abcMul: 1 }, COUNTER_VMAX: 1800, COUNTER_MULT: 1.5, COUNTER_MIN_GAIN: 250, liftBallCap() {} });
vm.runInContext(cr, c3);
const speed = m => { vm.runInContext(`STG.abcMul = ${m}; var tb = { vx: 400, vy: 0 }; counterRelease(tb);`, c3); return vm.runInContext('Math.hypot(tb.vx, tb.vy)', c3); };
check(Math.abs(speed(1) - 650) < 1e-6 && Math.abs(speed(1.5) - 775) < 1e-6, 'ABC: +250 u/s normally, +375 u/s on Stronger ABC (400 -> 650 / 775)');
check(/!STG\.noParry/.test(fs.readFileSync(path.join(out, 'physics/player-collide.js'), 'utf8')), 'No Parries switches parryOn off');
check(/STG\.sky && !this\.sim && this\.alive && this\.onBall[^\n]*this\.y < FLOOR_Y \/ 2/.test(G) && /if \(sky\)\s+this\.counterRelease/.test(G) && /if \(this\.counterT > 0\)\s+this\.counterRelease/.test(G), 'Sky Boost: a release from the top half boosts, as a second boost after any ABC');
check(/DT \* STG\.cdRate/.test(fs.readFileSync(path.join(out, 'physics/player.js'), 'utf8')), '50% CDs: cooldowns run at twice the rate');
check(/STG\.crashMul/.test(fs.readFileSync(path.join(out, 'physics/player.js'), 'utf8')), 'Stronger Crashes: crashK carries 1.5x');
console.log(fails ? fails + ' FAILED' : 'all stage table checks passed');
process.exit(fails ? 1 : 0);
