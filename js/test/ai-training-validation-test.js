const assert=require('assert');
const {DeathBallEnvironment}=require('../training/environment');
const {availableTechniques}=require('../training/policy');
const env=new DeathBallEnvironment({opponentAI:true});
try{
 const sideOne=env.reset(20261216,{policySide:1,opponentAI:true});
 assert.strictEqual(sideOne.self.team,1,'mirrored evaluation should expose player 1 as the candidate');
 assert.strictEqual(sideOne.opponent.team,0,'mirrored evaluation should expose player 0 as the opponent');
 assert.strictEqual(env.sim.run('ai[0].on'),true,'native AI should control the opponent when candidate is on side 1');
 assert.strictEqual(env.sim.run('ai[1].on'),true,'the candidate remains the production AI controller; evolution changes its profile rather than replacing its controller');
 const {blankProductionGenome}=require('../training/policy');
 const evolved=blankProductionGenome();evolved.planner.objectiveBias.secure=1.5;
 env.reset(20261216,{policySide:1,opponentAI:true,policy:evolved});
 assert.strictEqual(env.sim.run('AI_EVOLVED_POLICY_PROFILES[1]?.enabled'),true,'candidate profile must be assigned to the candidate player');
 assert.strictEqual(env.sim.run('AI_EVOLVED_POLICY_PROFILES[0]'),undefined,'opponent must not inherit the candidate profile');
 assert.strictEqual(env.sim.run('ai[1].on'),true);
 const mirrored=env.stepPolicy();
 assert(mirrored.observation.self&&Number.isFinite(mirrored.reward));
 // The telemetry must distinguish a grapple to the ball from a rope attached elsewhere.
 env.sim.run('players[1].onBall=true;players[1].tball=ball');
 assert.strictEqual(env.observeFor(1).self.holdsBall,true,'candidate ball possession must require both onBall and tball===ball');
 assert.strictEqual(env.observeFor(1).opponent.holdsBall,false);
 // A grapple attached to a wall/player is not possession of the game ball.
 env.sim.run('players[1].onBall=true;players[1].tball=players[1]');
 const falseHold=env.observeFor(1);
 assert.strictEqual(falseHold.self.holdsBall,false);
 assert.strictEqual(falseHold.freeBall,true,'the ball remains free when the grapple is attached to another body');
 assert(!availableTechniques(falseHold).includes('grapple_control'),'non-ball grapples must not enter ball-control techniques');
 env.sim.run('players[1].onBall=false;players[1].tball=null');
 const blank={decisionFrames:6,techniqueBias:{},intentBias:{},contextWeights:{}};
 env.resetDuel(20261217,blank,blank);
 const frame=env.stepDuelPolicy();
 assert(frame.decisions&&frame.decisions.length===2);
 assert(Number.isFinite(frame.score[0]));
 assert(env.duelMetrics.every(m=>m.decisionCount===1&&m.actionFrames===1),'both policies must independently make a decision and submit an action');
 for(let i=0;i<180;i++)env.stepDuelPolicy();
 assert(env.duelMetrics.every(m=>m.decisionCount>1&&m.actionFrames===181),'both sides must continue receiving decisions throughout the duel');
 assert(env.duelMetrics.every(m=>Object.keys(m.intents).length>0),'both production AI sides must accumulate tactical-intent telemetry');
 console.log('AI champion validation, possession telemetry, and mirrored self-play activity tests passed');
}finally{env.close();}
