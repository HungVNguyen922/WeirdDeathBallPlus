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
  assert.strictEqual(result.loadoutCrossover,true,'worker must declare the balanced loadout crossover');
  assert.strictEqual(result.genomesDistinct,true);
  assert.strictEqual(result.profileAttributionValid,true,'both distinct genomes must be installed on the intended player slots in both mirrors');
  assert.strictEqual(result.seedResults.length,2);
  for(const seed of result.seedResults){
   assert.strictEqual(seed.mirrors.length,2,'both player-slot mirrors must be evaluated');
   assert.strictEqual(seed.profileAttributionValid,true);
   for(const m of seed.mirrors){
    assert.strictEqual(m.assignmentValid,true);
    assert.strictEqual(m.assignedGenomeDistinct,true);
    assert(Array.isArray(m.candidateLoadout)&&m.candidateLoadout.length===2);
    assert(Array.isArray(m.opponentLoadout)&&m.opponentLoadout.length===2);
    assert(Array.isArray(m.rawScore)&&m.rawScore.length===2);
    assert(Array.isArray(m.score)&&m.score.length===2);
    assert(Number.isFinite(m.fitness));
    assert(Number.isFinite(m.opponentFitness));
    assert.strictEqual(m.score[0],m.rawScore[m.candidateSide]);
    assert.strictEqual(m.score[1],m.rawScore[1-m.candidateSide]);
    assert(m.metrics.decisionCount>0&&m.opponentMetrics.decisionCount>0,'both players must execute policy decisions');
   }
   assert.deepStrictEqual(seed.mirrors[0].candidateLoadout,seed.mirrors[1].opponentLoadout);
   assert.deepStrictEqual(seed.mirrors[0].opponentLoadout,seed.mirrors[1].candidateLoadout);
   const candidate=(seed.mirrors[0].fitness+seed.mirrors[1].fitness)/2;
   const opponent=(seed.mirrors[0].opponentFitness+seed.mirrors[1].opponentFitness)/2;
   assert(Math.abs(seed.pairedFitness-candidate)<1e-9);
   assert(Math.abs(seed.incumbentPairedFitness-opponent)<1e-9);
   assert(Math.abs(seed.pairedDelta-(candidate-opponent))<1e-9,'paired delta must compare both policies in the same mirrored matches');
  }
  assert(Number.isFinite(result.nativeFitness));
  assert(Number.isFinite(result.incumbentNativeFitness));
  assert(Number.isFinite(result.pairedMeanDelta));
  // Identical genomes must remain invalid for champion acceptance, while producing
  // a neutral paired delta after both player slots and loadouts are balanced.
  const identicalWorker=new Worker(path.join(__dirname,'../training/evaluate-worker.js'),{workerData:{maxTicks:900}});
  try{
   const identical=await new Promise((resolve,reject)=>{
    identicalWorker.once('error',reject);
    identicalWorker.on('message',m=>{if(m.type==='live-training')return;if(m.error)reject(new Error(m.error));else resolve(m);});
    identicalWorker.postMessage({id:'v30-identical-genome-regression',genome:incumbent,incumbentGenome:incumbent,holdoutPair:true,seeds:[73191,73192],liveTraining:false});
   });
   assert.strictEqual(identical.loadoutCrossover,true);
   assert.strictEqual(identical.genomesDistinct,false);
   assert.strictEqual(identical.profileAttributionValid,false);
   console.log('IDENTICAL RESULT:', JSON.stringify(identical, null, 2));
   assert(Math.abs(identical.pairedMeanDelta)<1e-9,
     'identical policies must have neutral paired delta after mirrored positions and loadouts are balanced');
  }finally{await identicalWorker.terminate();}
  console.log('V30 loadout-crossover and V29 mirrored holdout attribution regression: PASS',JSON.stringify({seeds:result.seedResults.length,profileAttributionValid:result.profileAttributionValid,loadoutCrossover:result.loadoutCrossover,challengerNative:result.nativeFitness,incumbentNative:result.incumbentNativeFitness,pairedMeanDelta:result.pairedMeanDelta}));
 }finally{await worker.terminate();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
