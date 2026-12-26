const assert=require('assert');
const fs=require('fs');
const path=require('path');
const {DeathBallEnvironment}=require('../training/environment');
const {blankProductionGenome}=require('../training/policy');
const {loadSim}=require('../server/sim-node');

function genome(bias=0){const g=blankProductionGenome();g.intentBias.secure=bias;g.intentBias.attack=bias;g.planner.objectiveBias.secure=bias;g.planner.objectiveBias.attack=bias;g.planner.mobilityBias['weighted-floor']=bias;return g;}

(async()=>{
 const env=new DeathBallEnvironment({seed:71237,policy:genome(0)});
 try{
  assert.strictEqual(env.sim.run('ai[0].on && ai[1].on'),true,'both sides must run the production AI');
  const influenceGenome=genome(0);influenceGenome.planner.objectiveBias.secure=-3;influenceGenome.planner.objectiveBias.reposition=3;influenceGenome.planner.mobilityBias['weighted-floor']=2.5;
  env.reset(71237,{policy:influenceGenome,incumbentProfile:genome(0)});
  assert.strictEqual(env.sim.run('AI_EVOLVED_POLICY_PROFILES[1].enabled && !AI_EVOLVED_POLICY_PROFILE.enabled'),true,'the incumbent must be assigned only to the opponent; the global fallback must stay disabled');
  env.reset(71237,{policy:null,incumbentProfile:genome(2),policySide:0});
  assert.strictEqual(env.sim.run('!AI_EVOLVED_POLICY_PROFILES[0] && AI_EVOLVED_POLICY_PROFILES[1].enabled && !AI_EVOLVED_POLICY_PROFILE.enabled'),true,'production-vs-incumbent must leave the candidate unmodified and assign the champion only to the opponent');
  env.reset(71237,{policy:influenceGenome,incumbentProfile:genome(0),policySide:0});
  const observation=env.observeFor(0);
  assert.ok(!Object.prototype.hasOwnProperty.call(observation.self,'health'),'observations must not invent a health stat');
  assert.ok(!Object.prototype.hasOwnProperty.call(observation.opponent,'health'),'opponent observations must not invent a health stat');
  let last;
  for(let i=0;i<720&&!env.done;i++)last=env.stepPolicy();
  assert.ok(env.metrics.intents.secure||env.metrics.intents.defend||env.metrics.intents.attack,'production tactical decisions should be exposed to telemetry');
  assert.ok(env.metrics.ballApproachGain!==undefined,'production movement telemetry should be collected');
  assert.ok(last&&last.info.decision,'the native production AI tactical decision should be observable');
  assert.ok(env.metrics.evolutionNudgeSamples>0,'evolved tactical candidate details must reach telemetry');
  assert.ok(env.metrics.evolutionPlannerNudgeAbs>0,'non-zero planner profiles must measurably alter production tactical scores');
  assert.ok(Number.isFinite(env.metrics.evolutionRankChangedTicks),'rank-change telemetry must be available');
  assert.ok(env.metrics.evolutionPlannerAdjustedTicks>0,'planner genes must measurably alter production objective scores');
  assert.ok(env.metrics.evolutionPlannerRankChangedTicks>0,'strong planner priorities must be able to change production tactical rankings');
  const detail=JSON.parse(env.sim.run(`JSON.stringify(ai[${env.policySide}].tactical.candidates.map(c=>({intent:c.intent,baseScore:c.baseScore,evolutionNudge:c.evolutionNudge,plannerNudge:c.plannerNudge})))`));
  assert.ok(detail.length>0&&detail.every(c=>Number.isFinite(c.baseScore)&&Number.isFinite(c.evolutionNudge)&&Number.isFinite(c.plannerNudge)),'tactical candidates must expose baseline scores and evolved nudges');
 }finally{env.close();}
 const sim=loadSim();
 try{
  sim.run('setTeamSize(1);setAILevel(10);');
  const neutral=sim.run('aiTacticalEvolutionNudge(players[0],"secure")');
  sim.ctx.__testGenome=genome(3);sim.ctx.__testGenome.planner.objectiveBias.secure=2;
  sim.run('AI_EVOLVED_POLICY_PROFILES={0:{schema:4,enabled:true,strength:1,genome:__testGenome}}');
  const evolved=sim.run('aiTacticalEvolutionNudge(players[0],"secure")');
  assert.strictEqual(neutral,0,'unprofiled production AI must remain unchanged');
  assert.ok(evolved>0,'the evolved genome must influence production tactical ranking');
 }finally{}
 const duel=new DeathBallEnvironment({seed:7});
 try{
  duel.resetDuel(7,genome(1),genome(-1));
  assert.strictEqual(duel.sim.run('ai[0].on && ai[1].on'),true,'league duels must use production AI on both sides');
  assert.strictEqual(duel.sim.run('AI_EVOLVED_POLICY_PROFILES[0].enabled && AI_EVOLVED_POLICY_PROFILES[1].enabled'),true,'both duel genomes must be active');
  duel.stepDuelPolicy();
 }finally{duel.close();}
 const spectator=fs.readFileSync(path.join(__dirname,'../training/evolved-spectator-client.js'),'utf8');
 assert(spectator.includes('ai[0].on=true;ai[1].on=true'),'evolved spectator must run the native production AI on both sides');
 assert(!spectator.includes('HierarchicalPolicy'),'evolved spectator must not execute the retired standalone movement controller');
 console.log('Production AI evolutionary integration tests passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
