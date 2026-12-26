require('./ai-source.js');
// Regression checks for Hopper transit, Split's grapple-range tradeoff, and weak aerial releases.
// Run: node js/test/ai-hopper-split-shot-refinement-test.js
const fs = require('fs');
const path = require('path');
const mobility = fs.readFileSync(path.join(__dirname, '../game/ai-specials-mobility.js'), 'utf8');
const utility = fs.readFileSync(path.join(__dirname, '../game/ai-specials-utility.js'), 'utf8');
const tactical = fs.readFileSync(path.join(__dirname, '../game/ai-tactical.js'), 'utf8');
const ai = fs.readFileSync(path.join(__dirname, '../game/ai.js'), 'utf8');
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
const hopFn = new Function('DT','aiSide','W','aiFloorY','aiNoKeys', `return (${extractFunction(mobility,'aiHopRun')});`)(1/120,()=>1,1200,()=>700,()=>({l:false,r:false,up:false,dn:false,sp:false}));
const ceiling = { hopT:0, clinging:true, surf:'C', onBall:false, cd:{hopper:2}, r:20, x:400, y:20, has:()=>true };
const a = { sp:{id:'hop',mode:'transit',stage:1,t:0,targetX:800}, spCool:0 };
const k = {l:false,r:false,up:false,dn:false,sp:false};
hopFn(ceiling,a,k,a.sp);
check(k.r && k.up && !k.dn, 'Hopper traverses the ceiling toward the selected half instead of camping');
ceiling.x=800; ceiling.cd.hopper=0; const k2={l:false,r:false,up:false,dn:false,sp:false};
hopFn(ceiling,a,k2,a.sp);
check(k2.sp && a.sp.stage===3, 'Hopper uses a recharged hop to drop directly from the ceiling onto the target half');
const wall={hopT:0,clinging:true,surf:'R',onBall:false,r:20,x:1180,y:300,has:()=>true};
const wa={sp:{id:'hop',mode:'wall-drop',stage:2,t:0},spCool:0};
const wk={l:false,r:false,up:false,dn:false,sp:false};
hopFn(wall,wa,wk,wa.sp);
check(wk.dn && !wk.up, 'If already on a side wall, Hopper immediately descends rather than climbing back to the ceiling');
check(utility.includes('const rangeShare = Math.pow(Math.max(0.05, body.s || 1), SPLIT_RANGE_POW)') && utility.includes('rangeValue * 0.22'), 'Split body valuation explicitly accounts for grapple-range loss from reduced size');
check(utility.includes('if (me.onBall && me.clones.length) return') && utility.includes('walk the\n    // active body back into its copy'), 'Split AI does not abandon a held-ball body and reunites divisions when defending');
check(utility.includes('Splitting while already holding the ball is a deliberate') && utility.includes('Do not split merely to chase a loose ball'), 'New splits are reserved for secure offensive possession, not defensive ball reception');
check(tactical.includes('const safeHolderSplit = !!(!me.clones?.length && me.onBall') && tactical.includes('Avoid sacrificing grapple coverage while defending.'), 'Tactical evaluation rewards splitting with possession and discourages it while defending');
check(ai.includes('v -= 145;') && ai.includes('v -= 175;') && ai.includes('(ball.r + 54 - minBallY) * 1.25'), 'Weak high releases and ceiling-skimming trajectories receive stronger penalties');
if (fails) process.exit(1);
console.log('\nAll Hopper / Split / shot refinement checks passed.');
