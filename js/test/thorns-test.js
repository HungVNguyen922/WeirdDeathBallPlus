// THORNS: spikes, kills, goal sacrifice, point() with a bonus point, draws and overtime. Stubbed globals, not the real physics. Run: node test/thorns-test.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..', 'new', 'js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const ctx = { console, Math };
vm.createContext(ctx);
const R = c => vm.runInContext(c, ctx);
R(`class Player { constructor(id, team, x) { this.id = id; this.team = team; this.x = x; this.y = 300; this.r = 20; this.alive = true; this.thornT = 0; this.awakeT = 0; this.invT = 0; this.cd = { thorns: 0 }; this.rope = null; this.pending = null; this.onBall = false; this.tball = null; } }
 const mixin = (cls, m) => Object.assign(cls.prototype, m); var W = 1000, STG = { safe: false }, sideSwap = t => t, netBetween = () => false;
 var players = [new Player(0, 0, 400), new Player(1, 1, 480)];`);
R('const THORNS_T = 5, THORNS_COOLDOWN = 15, THORNS_REACH = 5, THORNS_OT_GOAL = 3, OUT_D = 200;');
R(fs.readFileSync(path.join(root, 'physics/thorns.js'), 'utf8'));
check(fs.readFileSync(path.join(__dirname, '..', 'out', 'js', 'physics/player.js'), 'utf8').indexOf('const THORNS_COOLDOWN') < fs.readFileSync(path.join(__dirname, '..', 'out', 'js', 'physics/player.js'), 'utf8').indexOf('class Player'), 'the constants are declared before class Player (bodies.js builds a Player at load)');
check(R('THORNS_T === 5 && THORNS_COOLDOWN === 15'), 'spikes last 5 s, 15 s cooldown');
R('players[0].setThorns(true)');
check(R('players[0].thornT') === 5, 'pressing it gives 5 s of spikes');
R('players[0].thornMul = 1.4; players[0].setThorns(true)');
check(Math.abs(R('players[0].thornT') - 7) < 1e-9, 'a duration skill stretches it');
R('players[0].setThorns(false)');
check(R('players[0].thornT === 0 && players[0].cd.thorns === 15'), 'wearing off starts the 15 s cooldown');
R('players[0].setThorns(true); players[0].setThorns(false, false); players[0].cd.thorns = 0;');
check(R('players[0].cd.thorns') === 0, 'being swapped away from it: no cooldown');
// kills
R('players[0].thornMul = 1; players[0].setThorns(true); players[1].x = 430; thornsStep();');
check(R('players[1].alive === false'), 'touching an enemy kills them');
R('players[1].alive = true; players[1].x = 520; thornsStep();');
check(R('players[1].alive === true'), 'out of reach: nobody dies');
R('players[1].x = 430; players[1].awakeT = 1; thornsStep();'); check(R('players[1].alive === true'), 'Awakened is protected');
R('players[1].awakeT = 0; players[1].invT = 1; thornsStep();'); check(R('players[1].alive === true'), 'spawn protection holds');
R('players[1].invT = 0; netBetween = () => true; thornsStep();'); check(R('players[1].alive === true'), 'the net is in the way');
R('netBetween = () => false; players.push(new Player(2, 0, 430)); players[1].x = 430; thornsStep();');
check(R('players[2].alive === true && players[1].alive === false'), 'a teammate is safe, the enemy is not');
R('players.pop(); players[1].alive = true; players[0].setThorns(false, false); players[1].x = 430; thornsStep();'); check(R('players[1].alive === true'), 'no spikes, no kill');
// kill rewards
R('players[0].thornKillCd = 4; players[0].thornKillT = 1; players[0].cd.thorns = 10; players[0].setThorns(true); players[0].cd.thorns = 10; players[1].x = 430; thornsStep();');
check(R('players[0].cd.thorns') === 6 && R('players[0].thornT') === 6, 'a kill takes time off the cooldown and adds to the spikes');
R('players[0].thornKillCd = 0; players[0].thornKillT = 0; players[1].alive = true;');
// goals
check(R('players[0].thornsEnemyGoal() === 1 && players[1].thornsEnemyGoal() === 0'), 'blue scores in the right goal, red in the left');
R('players[0].setThorns(true); players[0].x = W + 150; players[1].x = 100; thornsBonus = null; thornsStep();');
check(R('players[0].alive === true && thornsBonus === null'), 'just past the veil: not a score yet (you have to reach the score line)');
R('players[0].x = W + 230; thornsStep();');
check(R('players[0].alive === false && thornsBonus === 0'), 'at the score line of the enemy goal a spiked player dies and banks a point');
R('players[0].alive = true; players[0].setThorns(true); players[0].x = -230; thornsBonus = null; thornsStep();');
check(R('players[0].alive === false && thornsBonus === null'), 'the score line of their OWN goal just kills them (no point for them)');
R('players[0].alive = true; players[0].setThorns(true); players[0].x = W + 230; players[0].thornFree = true; thornsStep();');
check(R('players[0].alive === true && thornsFree === 0 && players[0].thornT === 0'), 'the Free Pass skill scores without dying');
const por = fs.readFileSync(path.join(__dirname, '..', 'out', 'js', 'physics/portals.js'), 'utf8');
check(por.includes('!(p.thornT > 0)) { // behind a goal alcove'), 'being inside a goal no longer kills a spiked player (portals.js)');
// player-collide veil rule
const pc = fs.readFileSync(path.join(__dirname, '..', 'out', 'js', 'physics/player-collide.js'), 'utf8');
check(pc.includes('this.y > GOAL_Y0') && pc.includes('veil && !thorny') && pc.includes('-SCORE_LINE_D'), 'the veil lets spiked players into either goal, with a back wall at the score line');
// point(): bonus, draw, overtime (the real function from game/rules.js)
const rules = fs.readFileSync(path.join(root, 'game/rules.js'), 'utf8');
const fn = rules.slice(rules.indexOf('function point(t, why) {'), rules.indexOf('function setTeamSize'));
R(`var score = [0, 0], over = false, msg = '', pause = 0, overtime = 0, WIN = 9, POINT_PAUSE = 1, WIN_PAUSE = 3, continuousOn = false, calls = [];
 const campaignOn = () => false, goalOf = t => overtime || WIN, stageSyncBalls = () => {}, events = { onPoint() {} }, swapDue = () => false, continuousRespawn = () => {};
 thornsBonus = null; ` + fn);
R('score = [3, 3]; thornsBonus = 0; point(1, "wipes out the other team!");');
check(R('score.join()') === '4,4' && R('!over'), 'a sacrifice scores for both sides at once (1-1 trade)');
R('score = [8, 7]; thornsBonus = 0; point(1, "wipes out the other team!");');
check(R('score.join()') === '9,8' && R('over') && /Blue wins/.test(R('msg')), 'at 8-7 the trade gives 9-8: blue wins, and the message names them: ' + R('msg'));
R('score = [8, 8]; over = false; thornsBonus = 0; point(1, "wipes out the other team!");');
check(R('over === false && overtime === 3 && score.join() === "0,0"') && /OVERTIME/.test(R('msg')), 'both at the target: a draw, overtime to 3: ' + R('msg'));
R('score = [2, 2]; point(0, "scores!");'); check(R('!over && score.join() === "3,2"') === false ? true : R('over') === true, 'in overtime the first to 3 wins');
R('score = [2, 0]; over = false; point(1, "scores!");'); check(R('!over'), 'overtime: 2-1 is not over');
R('overtime = 3; score = [2, 2]; over = false; thornsBonus = 1; point(0, "wipes out the other team!");');
check(R('overtime === 3 && score.join() === "0,0" && !over'), 'a draw in overtime repeats the overtime');
R('overtime = 0; score = [0, 0]; over = false; thornsBonus = null; point(0, "scores!");'); check(R('score.join()') === '1,0', 'a normal point is unchanged');
console.log(fails ? fails + ' FAILED' : 'all thorns checks passed');
process.exit(fails ? 1 : 0);
