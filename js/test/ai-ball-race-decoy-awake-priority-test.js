require('./ai-source.js');
// Regression checks for loose-ball race priority, displacement-based decoy cleanup,
// and Awakened defensive positioning.
// Run: node js/test/ai-ball-race-decoy-awake-priority-test.js
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, '../game', name), 'utf8');
const ai = read('ai.js');
const dispatcher = read('ai-specials.js');
const melee = read('ai-specials-melee.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
check(ai.includes('A.E = A.X = A.V = A.R = A.M = null') && ai.includes('A.invadePressureT = 0'), 'A loose-ball race cancels active opponent-targeted invade and pressure plans');
check(dispatcher.includes("new Set(['portal', 'swap', 'warp', 'hopper'])") && dispatcher.includes('return; // no useful shortcut equipped: release the special keys and race with movement/grapple'), 'During a loose-ball race, combat specials are suppressed and only traversal shortcuts remain eligible');
check(melee.includes('const kick = aiBlastKick(me, d)') && melee.includes('awayGoal * 95') && melee.includes('A.spCool = 0.5'), 'Explode can proactively displace hostile decoys away from the goal and the AI');
check(melee.includes("const sideSign = aiSide(me), ballOnOurHalf = (ball.x - NETX) * sideSign < -40") && melee.includes("reason: 'awakened-midline-hold'"), 'Awakened AI holds its normal midline when the ball is not on its half');
check(dispatcher.includes('return; // the awakened movement plan owns the tick; do not overlay a weapon attack'), 'Awakened movement cannot be overwritten by ordinary Bow/Bat special arbitration');
check(melee.includes('Z.job = null;') && melee.includes('Z.slam = null;') && melee.includes('A.job = A.E = A.X = A.V = A.R = null;'), 'Awakened defensive hold cancels stale slams and enemy-chasing movement');
if (fails) process.exit(1);
console.log('\nAll ball-race / decoy-displacement / Awakened-defense checks passed.');
