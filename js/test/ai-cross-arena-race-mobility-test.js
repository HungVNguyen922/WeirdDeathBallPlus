require('./ai-source.js');
// Regression checks for urgent cross-arena loose-ball recovery.
// Run: node js/test/ai-cross-arena-race-mobility-test.js
const fs = require('fs');
const path = require('path');
const ai = fs.readFileSync(path.join(__dirname, '../game/ai.js'), 'utf8');
const mobility = fs.readFileSync(path.join(__dirname, '../game/ai-specials-mobility.js'), 'utf8');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`Missing ${name}`);
  const open = source.indexOf('{', start); let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed ${name}`);
}
const runKeys = new Function('DT', `return (${extractFunction(ai, 'aiMobilityKeys')});`)(1/120);
const M = { kind: 'weighted-cross', dir: 1, t: 0.45 };
const k = { l:false, r:false, up:false, dn:false, z:true, x:true };
runKeys({}, M, k);
check(k.r && k.up && !k.l && !k.z && !k.x, 'After the weighted grapple launch, the AI keeps steering across the net instead of returning to ordinary jump movement');
check(ai.includes('const horizon = crossingRace ? 108 : AI_MOBILITY_HORIZON') && ai.includes('return approach + netProgress * 2.4 + (crossed ? 950 : 0)'), 'Cross-arena rollouts evaluate a longer launch and strongly reward actually crossing the net');
check(ai.includes('crossingRace ? targetGap < 1750') && ai.includes('kind: \'mobility\', crossingRace'), 'A loose-ball race on the opposite half triggers dedicated weighted-grapple crossing even at long range');
check(mobility.includes('if (aiLooseBallRace(me) && (ball.x - NETX) * s > me.r)') && mobility.includes('tgt: runner.id'), 'Swap can instantly move the AI to the ball side by exchanging positions with a better-positioned opponent');
check(mobility.includes('const race = aiLooseBallRace(me), ballAcross') && mobility.includes('((race && ballAcross) || (away && A.retCool <= 0))'), 'An existing portal pair can be entered from the home side to reach a loose ball across the net');
check(!mobility.includes("(me.x - NETX) * aiSide(me) < 0 || !me.ground"), 'Portal traversal is no longer restricted to returning from the opponent half');
if (fails) process.exit(1);
console.log('\nAll cross-arena race mobility checks passed.');
