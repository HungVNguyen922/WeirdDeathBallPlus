const assert=require('assert');
const {DeathBallEnvironment}=require('../training/environment');
const {blankProductionGenome}=require('../training/policy');
const env=new DeathBallEnvironment({seed:101});
try {
 const genome=blankProductionGenome();
 env.resetDuel(101,genome,genome,{special0:'warp',special20:'dash',special1:'warp',special21:'dash'});
 assert.deepStrictEqual(JSON.parse(env.sim.run('JSON.stringify(players.map(p=>p.id))')),[0,1]);
 for(let tick=0;tick<1000&&!env.done;tick++)env.stepDuelPolicy();
 const result=env.duelMetrics.map(m=>({frames:m.actionFrames,keys:m.executedKeyFrames,selected:m.selectedActions}));
 assert.strictEqual(result.length,2);
 for(const row of result){
  assert(row.frames>0,'each player must have action frames');
  assert(Object.keys(row.keys).length>0,'actual executed key telemetry must be populated');
  assert(row.keys.up>0,'both production AIs should issue movement input in this fixture');
 }
 const side1Win=env.score()[1]>env.score()[0];
 assert(side1Win,'known seed-101 identical-genome fixture should preserve the reproduced player-1 advantage');
 console.log('V28 holdout execution telemetry regression: PASS',JSON.stringify({score:env.score(),result}));
} finally {env.close();}
