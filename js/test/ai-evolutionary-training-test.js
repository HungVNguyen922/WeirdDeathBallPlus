const assert=require('assert');
const {INTENTS,TECHNIQUES,INTENT_FEATURES,HierarchicalPolicy,selectIntent,normalizeGenome}=require('../training/policy');
const policy=new HierarchicalPolicy({decisionFrames:4,techniqueBias:{acquire_ball:{direct_chase:3,weighted_grapple_hop:-2}}});
const observation={self:{team:0,x:100,y:500,vx:0,vy:0,alive:true,stun:0,onBall:false,grounded:true,special:'warp',special2:'dash',cd:{},warp:{x:200,y:500}},opponent:{x:900,y:500,alive:true},ball:{x:800,y:500,vx:0,vy:0},arena:{width:1000,height:700},freeBall:true};
const choice=policy.decide(observation);
assert(INTENTS.includes(choice.intent));assert(TECHNIQUES.includes(choice.technique));
assert.strictEqual(choice.technique,'direct_chase','genome bias should influence available technique selection');
assert.strictEqual(choice.frames,4);
const learned=selectIntent(observation,{intentBias:{defend_goal:0},contextWeights:{acquire_ball:{freeBall:4,ballNear:3}}});
assert.strictEqual(learned,'acquire_ball','context weights should influence tactical intent selection');
assert(INTENT_FEATURES.includes('ballThreat'));
console.log('AI evolutionary policy v2 test passed');

// V1 champion compatibility: legacy checkpoints lack intentBias/contextWeights.
const legacy=normalizeGenome({decisionFrames:8,techniqueBias:{acquire_ball:{direct_chase:1.25}}});
assert.strictEqual(legacy.decisionFrames,8);
assert.strictEqual(legacy.techniqueBias.acquire_ball.direct_chase,1.25);
assert.strictEqual(legacy.contextWeights.acquire_ball.freeBall,0);
assert.strictEqual(legacy.intentBias.acquire_ball,0);
assert(INTENTS.every(intent=>legacy.contextWeights[intent]));
console.log('Legacy champion migration test passed');
