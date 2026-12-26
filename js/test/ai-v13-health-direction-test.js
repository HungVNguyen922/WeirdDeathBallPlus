const assert=require('assert');
const P=require('../training/policy.js');
function obs(team=0){return {tick:0,self:{team,x:300,y:500,vx:0,vy:0,alive:true,health:100,stun:0,holdsBall:false,grounded:true,grappleCharge:100,grappleCooldown:0,rope:false,pending:false,special:'warp',special2:'dash',cd:{warp:0,dash:0}},opponent:{team:1-team,x:900,y:500,alive:true,health:100,holdsBall:false,cd:{}},ball:{x:700,y:350,vx:0,vy:0},arena:{width:1200,height:700},freeBall:true};}
let o=obs();o.self.health=15;
assert.equal(P.selectIntent(o,{}),'escape_danger','critical health must override loose-ball chase');
o=obs();o.self.health=15;o.ball.x=80;o.ball.vx=-8;
assert.equal(P.selectIntent(o,{}),'defend_goal','an immediate own-goal threat must still be defended');
o=obs();o.self.health=32;
assert.equal(P.selectIntent(o,{}),'escape_danger','low health should trigger disengagement over optional pursuit');
o=obs(0);o.self.holdsBall=true;o.freeBall=false;
let keys=P.executeTechnique(o,'score','controlled_shot');assert.equal(keys.r,true);assert.equal(keys.l,false);
o=obs(1);o.self.holdsBall=true;o.freeBall=false;
keys=P.executeTechnique(o,'score','controlled_shot');assert.equal(keys.l,true);assert.equal(keys.r,false);
o=obs();o.ball.x=450;
assert(!P.availableTechniques(o).includes('weighted_grapple_hop'),'weighted hop should not be offered for modest distance');
o=obs();o.self.grappleCharge=20;
assert(!P.availableTechniques(o).includes('weighted_grapple_hop'),'weighted hop must preserve grapple reserve');
o=obs();const policy=new P.HierarchicalPolicy({techniqueBias:{acquire_ball:{weighted_grapple_hop:100}}});
let d=policy.decide(o);if(d.technique==='weighted_grapple_hop'){o.tick=6;policy.remaining=0;d=policy.decide(o);assert.notEqual(d.technique,'weighted_grapple_hop','weighted hops need a lockout');}
o=obs();o.opponent.x=1000;o.self.x=300;keys=P.executeTechnique(o,'escape_danger','evade');assert.equal(keys.l,true);assert.equal(keys.r,false,'evade should move away from the opponent');
console.log('V13 health, direction, and grapple discipline tests passed');
