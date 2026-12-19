// Export a conservative production-AI tactical profile from a champion checkpoint.
const fs=require('fs'),path=require('path');
const arg=k=>process.argv.find(x=>x.startsWith('--'+k+'='))?.split('=').slice(1).join('=');
const input=path.resolve(arg('champion')||'js/training/checkpoints/champion.json');
const output=path.resolve(arg('out')||'js/game/ai-evolved-profile.js');
const checkpoint=JSON.parse(fs.readFileSync(input,'utf8'));
const {normalizeProductionGenome}=require('./policy');
if(!checkpoint.genome)throw new Error('Champion checkpoint has no genome.');
const profile={schema:3,sourceGeneration:checkpoint.generation,sourceFitness:checkpoint.fitness,enabled:true,strength:1,genome:normalizeProductionGenome(checkpoint.genome)};
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,'// Generated from '+path.basename(input)+'; set enabled:false to disable.\nvar AI_EVOLVED_POLICY_PROFILE = '+JSON.stringify(profile,null,2)+';\nvar AI_EVOLVED_POLICY_PROFILES = Object.create(null);\n');
console.log(`Exported generation ${checkpoint.generation} policy profile to ${output}`);
