const assert=require('assert');
const {analyzeSequenceTrace,applySequencePreferences}=require('../training/sequence-learning');
const trace=[];
for(let i=0;i<48;i++){
 const tick=i*10,score= [Math.floor(i/4),0];
 trace.push({tick,intent:i%2?'attack':'secure',selectedAction:i%2?'shot':'chase',score,observation:{self:{x:100,y:100,holdsBall:false},ball:{x:180,y:100}}});
}
const result=analyzeSequenceTrace(trace,{minSupport:4});
assert(result.observations===48,'all decision observations should be counted');
assert(result.horizons.join(',')==='30,120,360','all delayed horizons should be reported');
const genome={contextWeights:{attack:{sequenceValue:0},secure:{sequenceValue:0}}};
applySequencePreferences(genome,result);
assert(Object.values(genome.contextWeights).every(x=>Number.isFinite(x.sequenceValue)),'learned preferences must remain finite');
assert(result.patterns.every(x=>x.support>=4),'low-support patterns must be excluded');
console.log('V25 sequence learning tests passed');
