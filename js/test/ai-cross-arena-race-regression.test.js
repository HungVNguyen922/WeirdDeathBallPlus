require('./ai-source.js');
'use strict';
// Source-level regression checks for the cross-arena ball-race controller.
// These guard the arbitration/execution contract; they are not a physics simulation.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const ai = read('ai.js');
const specials = read('ai-specials.js');
const mobility = read('ai-specials-mobility.js');
const projectiles = read('ai-specials-projectiles.js');
const checks = [
  ['race cleanup preserves an active crossing mobility job', /A\.job\.kind !== 'held' && !\(A\.job\.kind === 'mobility' && A\.job\.crossingRace\)/.test(ai)],
  ['race cleanup drops stale non-crossing mobility macros', /if \(A\.M && A\.M\.kind !== 'weighted-cross'\) A\.M = null/.test(ai)],
  ['teammate yield cannot suppress a loose-ball race', /mate = !raceBall && AI_TEAMWORK \? aiYield/.test(ai)],
  ['distant cross-net ball does not get an ordinary local jump rollout', /!raceBall \|\| !ballAcrossNet && Math\.hypot/.test(ai)],
  ['crossing rollout has enough time to clear the net', /const horizon = crossingRace \? 180/.test(ai)],
  ['crossing rollout accepts a valid launch before the full crossing completes', /if \(launch\.ok && !launch\.invalid && !aiDead\(V\)\)/.test(ai)],
  ['weighted-cross executor persists until the player crosses or times out', /crossedForRace[\s\S]*?A\.M\.t > 3\.0/.test(ai)],
  ['race pursuit targets the ball rather than a combat stand-off point', /else if \(raceBall\)[\s\S]*?tx = Math\.max\(lo, Math\.min\(hi, leadX\)\)/.test(ai)],
  ['loose-ball race overrides generic urgent counter-positioning', /else if \(raceBall\)[\s\S]*?else if \(grip && !arr && aiCounterable/.test(ai)],
  ['race recognition covers balls deep into the opposite half', /const maxRaceGap = Math\.max\(1800, W \* 0\.9\)/.test(ai)],
  ['same-side loose-ball races also use mobility assistance', /raceBall \? targetGap > 220 && targetGap < 1900/.test(ai)],
  ['dash is admitted as a race traversal special', /'hopper', 'dash'/.test(specials)],
  ['dash only assists a cross-net race once above the net obstruction', /looseRace && across[\s\S]*?me\.y < aiFloorY\(NETX\)/.test(projectiles)],
  ['warp can use a far-side marker as a race shortcut', /race && w && me\.cd\.warp <= 0[\s\S]*?A\.sp = \{ id: 'warpout', t: 0, race: true \}/.test(mobility)],
  ['swap checks whether the ball itself is the selectable target', /swapPick\(me, ballAngle, false\) === ball/.test(mobility)]
];
let failed = 0;
for (const [name, ok] of checks) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
  if (!ok) failed++;
}
process.stdout.write(`${checks.length - failed}/${checks.length} source regression checks passed\n`);
if (failed) process.exitCode = 1;
