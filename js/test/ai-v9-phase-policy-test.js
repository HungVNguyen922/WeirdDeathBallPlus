const assert=require('assert');
const {selectIntent,HierarchicalPolicy}=require('../training/policy');
function observation(overrides={}){return {self:{team:0,x:300,y:400,vx:0,vy:0,alive:true,health:100,stun:0,holdsBall:false,grounded:true,special:'warp',special2:'dash',cd:{warp:0,dash:0}},opponent:{x:900,y:400,alive:true,health:100,stun:0,holdsBall:false},ball:{x:600,y:400,vx:0,vy:0},arena:{width:1200,height:800},freeBall:true,...overrides};}
const genome={intentBias:{acquire_ball:3,control_ball:-3,score:-3},contextWeights:{acquire_ball:{nearAttackGoal:3},score:{nearAttackGoal:-3}}};
let o=observation();o.self.holdsBall=true;o.ball.x=1100;
assert.equal(selectIntent(o,genome),'score','possession near attack goal must force score phase despite learned biases');
o=observation();o.self.holdsBall=true;o.ball.x=500;
assert.equal(selectIntent(o,genome),'control_ball','possession away from attack goal must force control phase');
o=observation();o.self.holdsBall=false;o.opponent.holdsBall=true;o.ball.x=100;o.ball.vx=-8;
assert.equal(selectIntent(o,genome),'defend_goal','dangerous opponent possession must force defensive phase');
o=observation();o.self.stun=10;
assert.equal(selectIntent(o,genome),'escape_danger','stun must override normal phase selection');
const policy=new HierarchicalPolicy({decisionFrames:1});o=observation();policy.decide(o);o.self.holdsBall=true;o.ball.x=1100;policy.decide(o);assert.equal(policy.transitions,1,'phase changes must be counted');
console.log('V9 phase-policy tests passed.');
