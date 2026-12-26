// Regression tests for physics-backed grapple locomotion planning.
// Run: node js/test/ai-grapple-mobility-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();
function plan(setup) {
    return sim.run(`(() => { resetMatch(); ${setup} const out = {}; const g = aiMobilityJob(players[0], aiNoKeys(), ball, out); let r, n = 0; do { r = g.next(); n++; } while (!r.done && n < 500); return { ...out, slices: n }; })()`);
}
const up = plan(`const me=players[0]; me.x=180; me.y=FLOOR_Y-me.r; me.ground=true; me.gCharge=4; me.gCool=0; ball.x=250; ball.y=600; ball.vx=0; ball.vy=0; AIB=ball;`);
check(up.ok && up.plan.kind === 'weighted-floor' && up.plan.anchor === 'floor', 'weighted floor grapple is selected when its launch beats ordinary movement');
check(up.plan && up.plan.dir === 1, 'weighted launch steers toward a target on the right');
const pulses = sim.run(`(() => { const me={}; const M={kind:'weighted-floor',dir:1,reverse:true,t:0.30}; const k=aiNoKeys(); aiMobilityKeys(me,M,k); return { secondWeight:k.x, counterSteer:k.l && !k.r }; })()`);
check(pulses.secondWeight && pulses.counterSteer, 'the macro supports a second weighted pulse with reversed lateral counter-steering');
const left = plan(`const me=players[0]; me.x=180; me.y=FLOOR_Y-me.r; me.ground=true; me.gCharge=4; me.gCool=0; ball.x=100; ball.y=600; ball.vx=0; ball.vy=0; AIB=ball;`);
check(left.ok && left.plan.kind === 'weighted-floor' && left.plan.dir === -1, 'weighted launch reverses its lateral steering for a target on the left');
const wall = plan(`const me=players[0]; me.x=35; me.y=180; me.vx=-20; me.vy=250; me.ground=false; me.gCharge=4; me.gCool=0; ball.x=90; ball.y=300; ball.vx=0; ball.vy=0; AIB=ball;`);
check(wall.ok && wall.plan.kind === 'wall-arrest' && wall.plan.anchor === 'wall', 'falling player can select a verified wall tether when it improves the approach');
const decoy = sim.run(`(() => { resetMatch(); const me=players[0]; me.x=180; me.y=FLOOR_Y-me.r; me.ground=true; ball.x=520; ball.y=FLOOR_Y-220; const d=new Ball(); d.x=180; d.y=FLOOR_Y-me.r-2; d.decoy=true; d.team=me.team; decoys.push(d); const S=aiSimNew(me); const nearest=S.me.candidates(S.b).sort((a,b)=>a.d-b.d)[0]; return { nearestDecoy: !!(nearest && nearest.b && nearest.decoy), rejectsBallAnchor: !aiMobilityAnchor({ rope:{x:180,y:640}, ropeGround:true, onBall:true, tball:d }, 'floor') }; })()`);
check(decoy.nearestDecoy && decoy.rejectsBallAnchor, 'nearest decoy and ball anchors are rejected as environmental mobility pivots');
const close = plan(`const me=players[0]; me.x=180; me.y=FLOOR_Y-me.r; me.ground=true; me.gCharge=4; me.gCool=0; ball.x=190; ball.y=FLOOR_Y-ball.r; ball.vx=0; ball.vy=0; AIB=ball;`);
check(!close.ok, 'planner does not manufacture a mobility maneuver when the target is already too close');
const live = sim.run(`(() => { resetMatch(); const me=players[0], A=ai[0]; me.x=180; me.y=FLOOR_Y-me.r; me.ground=true; me.gCharge=4; me.gCool=0; ball.x=520; ball.y=FLOOR_Y-220; ball.vx=0; ball.vy=0; AIB=ball; aiFree(0,me,A,aiNoKeys()); return { job:A.job&&A.job.kind, status:A.grappleMobilityDecision?.status, reason:A.grappleMobilityDecision?.reason }; })()`);
check(live.status === 'staging' && live.reason === 'move-to-open-floor-before-weighted-cross', 'live free-play AI stages away from the net before searching for a weighted cross');
const abort = sim.run(`(() => { resetMatch(); const me=players[0], A=ai[0]; me.x=180; me.y=FLOOR_Y-me.r; me.ground=true; me.gCharge=4; me.gCool=0; ball.x=250; ball.y=FLOOR_Y-30; ball.vx=-600; ball.vy=0; AIB=ball; A.M={kind:'weighted-floor',dir:1,t:0}; aiFree(0,me,A,aiNoKeys()); return { active:!!A.M, status:A.grappleMobilityDecision.status, reason:A.grappleMobilityDecision.reason }; })()`);
check(!abort.active && abort.status === 'aborted' && abort.reason === 'ball-threat', 'an emerging ball threat immediately cancels a mobility macro for defensive movement');
if (fails) process.exit(1);
console.log('\nAll grapple mobility checks passed.');
