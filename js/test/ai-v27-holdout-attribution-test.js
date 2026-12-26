'use strict';
const assert=require('assert');
const path=require('path');
const {Worker}=require('worker_threads');
const {blankProductionGenome}=require('../training/policy');

async function run(){
 const incumbent=blankProductionGenome();
 const challenger=blankProductionGenome();
 challenger.intentBias.attack=2.4;
 challenger.intentBias.defend=-1.8;
 challenger.planner.commitment=1.5;
 assert.notDeepStrictEqual(challenger,incumbent,'test policies must be deliberately different');
 const worker=new Worker(path.join(__dirname,'../training/evaluate-worker.js'),{workerData:{maxTicks:900}});
 try{
  const result=await new Promise((resolve,reject)=>{
   worker.once('error',reject);
   worker.on('message',m=>{if(m.type==='live-training')return;if(m.error)reject(new Error(m.error));else resolve(m);});
   worker.postMessage({id:'v27-regression',genome:challenger,incumbentGenome:incumbent,holdoutPair:true,seeds:[73191,73192,73193],liveTraining:false});
  });
  assert.strictEqual(result.holdoutPair,true);
  assert.strictEqual(result.genomesDistinct,true);
  assert.strictEqual(result.seedResults.length,3);
  for(const seedResult of result.seedResults){
   const mirrors=seedResult.mirrors;
   assert.strictEqual(mirrors.length,2,'both mirrored player slots must be evaluated');
   assert.deepStrictEqual(mirrors.map(x=>x.candidateSide),[0,1]);
   for(const m of mirrors){
   assert(Array.isArray(m.rawScore)&&m.rawScore.length===2,'raw player scores must be captured');
   assert(Array.isArray(m.score)&&m.score.length===2,'candidate-oriented scores must be captured');
   assert.strictEqual(m.score[0],m.rawScore[m.candidateSide],'candidate score attribution is incorrect');
   assert.strictEqual(m.score[1],m.rawScore[1-m.candidateSide],'opponent score attribution is incorrect');
   assert(Number.isFinite(m.fitness),'each mirrored candidate fitness must be finite');
   assert(m.metrics.profilePresentTicks>0,'candidate profile was not installed/read during the duel');
   assert(m.metrics.profileReadTicks>0,'candidate AI never reached a policy-backed decision');
   assert(m.metrics.tacticalAdjustedTicks>0,'deliberately biased challenger genome never changed a tactical score');
   assert(m.metrics.maxTacticalNudgeAbs>0,'candidate tactical influence was not measured');
   }
  }
  assert(Number.isFinite(result.nativeFitness));
  console.log('V27 holdout attribution + policy-influence regression passed');
 }finally{await worker.terminate();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
