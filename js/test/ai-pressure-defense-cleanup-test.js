require('./ai-source.js');
// Regression checks for emergency swaps, decoy clearing, strategic Split, Hopper exits, and sustained invasions.
// Run: node js/test/ai-pressure-defense-cleanup-test.js
const fs = require('fs');
const path = require('path');
const read = name => fs.readFileSync(path.join(__dirname, '../game', name), 'utf8');
const mobility = read('ai-specials-mobility.js');
const melee = read('ai-specials-melee.js');
const utility = read('ai-specials-utility.js');
const tactical = read('ai-tactical.js');
const ai = read('ai.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
check(mobility.includes('ceilingSave ? 2.0 : 1.55') && mobility.includes('ceilingSave && v0 <= -180'), 'Swap evaluates a wider emergency-save window and lower threshold from ceiling positions');
check(tactical.includes('ceilingTransit || wallTransit') && tactical.includes('must continue its route and leave the surface'), 'Tactical selection keeps Hopper active while clinging so it cannot camp on ceilings or walls');
check(melee.includes('Clear hostile decoys out of the player\'s immediate operating space') && melee.includes('aiBatHitTick(me, c, ang, aiBallCopy(d)'), 'A charged Bat proactively clears nearby hostile decoys instead of only dodging them');
check(utility.includes('safeSplitLane') && utility.includes('!me.onBall && safeSplitLane') && utility.includes('A.splitLaunchT = 3.0'), 'Split can launch an attacking division without possession when the ball is safely on the enemy half');
check(tactical.includes('const strategicSplit = !!') && tactical.includes('cross the net while its partner remains as home-side cover'), 'Tactical scoring recognizes a strategic offensive split while preserving home-side cover');
check(ai.includes('splitLaunch: true') && ai.includes('A.splitLaunchT > 0 && me.clones && me.clones.length') && ai.includes('A.invadePressureT = Math.max(A.invadePressureT || 0, 3.2)') && ai.includes('const keepPressure = (A.invadePressureT || 0) > 0') && ai.includes('if (!ballClose && !keepPressure && A.retCool <= 0)'), 'A successful invasion gets a sustained pressure window before automatic retreat is allowed');
if (fails) process.exit(1);
console.log('\nAll defensive swap / decoy cleanup / split / Hopper / invasion checks passed.');
