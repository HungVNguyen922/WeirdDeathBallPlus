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
   worker.postMessage({id:'v29-regression',genome:challenger,incumbentGenome:incumbent,holdoutPair:true,seeds:[73191,73192],liveTraining:false});
  });
  assert.strictEqual(result.holdoutPair,true);
  assert.strictEqual(result.genomesDistinct,true);
  assert.strictEqual(result.profileAttributionValid,true,'both distinct genomes must be installed on the intended player slots in both mirrors');
  assert.strictEqual(result.seedResults.length,2);
  for(const seed of result.seedResults){
   assert.strictEqual(seed.mirrors.length,2,'both player-slot mirrors must be evaluated');
   assert.strictEqual(seed.profileAttributionValid,true);
   for(const m of seed.mirrors){
    assert.strictEqual(m.assignmentValid,true);
    assert.strictEqual(m.assignedGenomeDistinct,true);
    assert(Array.isArray(m.rawScore)&&m.rawScore.length===2);
    assert(Array.isArray(m.score)&&m.score.length===2);
    assert(Number.isFinite(m.fitness));
    assert(Number.isFinite(m.opponentFitness));
    assert.strictEqual(m.score[0],m.rawScore[m.candidateSide]);
    assert.strictEqual(m.score[1],m.rawScore[1-m.candidateSide]);
    assert(m.metrics.decisionCount>0&&m.opponentMetrics.decisionCount>0,'both players must execute policy decisions');
   }
   const candidate=(seed.mirrors[0].fitness+seed.mirrors[1].fitness)/2;
   const opponent=(seed.mirrors[0].opponentFitness+seed.mirrors[1].opponentFitness)/2;
   assert(Math.abs(seed.pairedFitness-candidate)<1e-9);
   assert(Math.abs(seed.incumbentPairedFitness-opponent)<1e-9);
   assert(Math.abs(seed.pairedDelta-(candidate-opponent))<1e-9,'paired delta must compare both policies in the same mirrored matches');
  }
  assert(Number.isFinite(result.nativeFitness));
  assert(Number.isFinite(result.incumbentNativeFitness));
  assert(Number.isFinite(result.pairedMeanDelta));
  console.log('V29 same-match mirrored holdout attribution regression: PASS',JSON.stringify({seeds:result.seedResults.length,profileAttributionValid:result.profileAttributionValid,challengerNative:result.nativeFitness,incumbentNative:result.incumbentNativeFitness,pairedMeanDelta:result.pairedMeanDelta}));
 }finally{await worker.terminate();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
