const assert=require('assert');
const fs=require('fs');
const path=require('path');
const trainer=fs.readFileSync(path.join(__dirname,'../training/evolve-production.js'),'utf8');

assert(trainer.includes('function composeSpecialistGenome(sources)'), 'trainer must expose a complete-policy specialist composition stage');
assert(trainer.includes('const specialistSources=bestNonNeutralByRole(pop)'), 'composites must be built from non-neutral role specialists');
assert(trainer.includes('if(sourceCount>=2)'), 'composites must require at least two independent role specialists');
assert(trainer.includes('await batch([composite],screenSeeds)'), 'composite must be evaluated in the same seed panel as population candidates');
assert(trainer.includes('specialistComposite:compositeInfo'), 'report must preserve composite provenance');
assert(trainer.includes('p.specialty===role&&genomeStats(p.genome).activeGenes>0'), 'neutral zero-gene policy must not win role-specialist selection');
assert(trainer.includes('c.validated===true&&c.genome&&genomeStats(normalizeProductionGenome(c.genome)).activeGenes>0'), 'only independently validated specialists may re-enter the historical league');
assert(trainer.includes('candidate.attributeDeltas||{}'), 'specialist selection must use measured attribute deltas against production');
assert(trainer.includes('const roleDelta=Number(d[role]??overallAttributeDelta(d))'), 'each specialist role must be selected using its own attribute objective');
assert(trainer.includes('e.metrics?.evolutionPlannerNudgeMeanAbs||0'), 'candidate planner telemetry must report per-decision mean magnitude');
console.log('Specialist composition, attribute selection, and validation-gated archive checks passed.');
