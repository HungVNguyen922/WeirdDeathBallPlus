const assert=require('assert');
const fs=require('fs');
const path=require('path');
const env=fs.readFileSync(path.join(__dirname,'../training/environment.js'),'utf8');
const worker=fs.readFileSync(path.join(__dirname,'../training/evaluate-worker.js'),'utf8');
const trainer=fs.readFileSync(path.join(__dirname,'../training/evolve-production.js'),'utf8');
for(const key of ['grappleMoveTicks','grappleDistanceGain','grappleSpeedGain','grappleVerticalGain','grappleBallApproachGain','grappleMomentumTicks']){
 assert(env.includes(key),`environment must track ${key}`);
 assert(worker.includes(key),`worker must export ${key}`);
}
assert(!worker.includes("code:'grapple_without_ball_influence'"),'grapple must not be flagged solely for lacking immediate ball influence');
assert(worker.includes("code:'grapple_without_mobility_yield'"),'only sustained grapple with negligible mobility yield may be flagged');
assert(trainer.includes("sum('grappleDistanceGain')")&&trainer.includes("sum('grappleSpeedGain')")&&trainer.includes("sum('grappleVerticalGain')"),'traversal fitness must credit useful grapple movement');
assert(!trainer.includes("-sum('unverifiedSpecialActivations')"),'unverified immediate special value must not be treated as an automatic penalty');
assert(trainer.includes('grappleDiagnostics:{'),'candidate-level grapple diagnostics must be persisted');
assert(trainer.includes('d.competitive*.65'),'selection pressure must prioritize competitive performance');
assert(trainer.includes("positiveSeeds>=Math.ceil(pairedDeltas.length*0.6)"),'champion promotion must retain paired-seed holdout pressure');
console.log('V24 outcome-aware grapple, special-value, selection-pressure, and candidate-diagnostic checks passed');
