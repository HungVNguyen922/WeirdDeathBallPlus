'use strict';
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const {Worker}=require('worker_threads');
const {blankProductionGenome}=require('../training/policy');

(async()=>{
 const worker=new Worker(path.join(__dirname,'../training/evaluate-worker.js'),{workerData:{maxTicks:7200}});
 const result=await new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{worker.terminate();reject(new Error('worker telemetry test timed out'));},120000);
  worker.once('error',e=>{clearTimeout(timeout);reject(e);});
  worker.on('message',m=>{if(m.type==='live-training')return;clearTimeout(timeout);resolve(m);});
  worker.postMessage({id:'v21-telemetry-test',genome:blankProductionGenome(),incumbentGenome:null,seeds:[1717664],liveTraining:false,generation:21,stage:'unit-test'});
 });
 await worker.terminate();
 assert(!result.error,result.error||'worker failed');
 assert(Array.isArray(result.weaknesses),'worker must return weakness events');
 assert(result.weaknesses.length>0,'known regression seed should trigger at least one detector');
 for(const event of result.weaknesses){
  assert.strictEqual(event.generation,21,'event generation must match worker task');
  assert.strictEqual(event.candidateId,'v21-telemetry-test');
  assert.strictEqual(event.stage,'unit-test');
  assert(Number.isFinite(event.seed));
  assert(Number.isFinite(event.policySide));
 }
 const server=fs.readFileSync(path.join(__dirname,'../training/dashboard-server.js'),'utf8');
 const dashboard=fs.readFileSync(path.join(__dirname,'../training/dashboard.html'),'utf8');
 assert(server.includes("pathname==='/api/weaknesses'"));
 assert(server.includes("pathname==='/api/live-training'"));
 assert(dashboard.includes('weaknessGeneration'));
 assert(dashboard.includes('weaknessCode'));
 console.log('V21 weakness generation attribution, candidate identity, and dashboard telemetry wiring tests passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
