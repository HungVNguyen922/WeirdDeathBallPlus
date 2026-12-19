// Held-out champion validation: fixed seeds, diverse native loadouts, both arena sides,
// and optional policy-vs-policy matches against archived champions.
const fs=require('fs');
const path=require('path');
const {DeathBallEnvironment}=require('./environment');
const arg=k=>process.argv.find(x=>x.startsWith('--'+k+'='))?.split('=').slice(1).join('=');
const num=(k,d,min,max)=>{const raw=arg(k),value=raw===undefined||raw===''?d:Number(raw);return Math.max(min,Math.min(max,Number.isFinite(value)?value:d));};
const championPath=path.resolve(arg('champion')||'js/training/checkpoints/champion.json');
const checkpointDir=path.resolve(arg('checkpoints')||'js/training/checkpoints');
const seedsCount=num('seeds',12,2,200),maxTicks=num('maxTicks',7200,1200,240000);
const seedBase=num('seed',910000,1,0x7fffffff);
const archiveLimit=num('archiveLimit',5,0,100);
const out=path.resolve(arg('out')||'js/training/evaluations/latest.json');
const manifestPath=path.resolve(arg('manifest')||'js/training/latest-artifacts.json');
if(!fs.existsSync(championPath))throw new Error(`Champion not found: ${championPath}`);
const champion=JSON.parse(fs.readFileSync(championPath,'utf8'));
const genome=champion.genome||champion.champion?.genome;
if(!genome)throw new Error(`No genome found in ${championPath}`);
const loadouts=[['portal','bat'],['warp','arrow'],['dash','explode'],['swap','mines'],['hopper','boomerang'],['invaders','awakened'],['barbwire','boomerang'],['mines','arrow'],['bat','explode'],['warp','portal']];
const env=new DeathBallEnvironment({opponentAI:true});
function summarize(rows){const n=rows.length,win=rows.filter(r=>r.diff>0).length,draw=rows.filter(r=>r.diff===0).length;return{matches:n,wins:win,draws:draw,losses:n-win-draw,winRate:n?win/n:0,averageGoalDifferential:n?rows.reduce((s,r)=>s+r.diff,0)/n:0,goalsFor:rows.reduce((s,r)=>s+r.for,0),goalsAgainst:rows.reduce((s,r)=>s+r.against,0),averageFitness:n?rows.reduce((s,r)=>s+r.fitness,0)/n:0};}
function playNative(seed,side,loadout){
 env.reset(seed,{policy:genome,policySide:side,opponentAI:true,special:'warp',special2:'dash',opponentSpecial:loadout[0],opponentSpecial2:loadout[1]});
 let steps=0;for(;steps<maxTicks&&!env.done;steps++)env.stepPolicy();
 const s=env.observeFor(side).score,m=env.metrics,diff=s[0]-s[1];
 return{seed,side,opponentLoadout:loadout.join('+'),ticks:steps,for:s[0],against:s[1],diff,won:diff>0,draw:diff===0,fitness:diff*100+(diff>0?40:diff===0?0:-40)+m.kills*5+m.goals*2+Math.min(35,m.possessionTicks/Math.max(1,steps)*35)+Math.min(24,m.successfulInterceptions*3)+Math.min(10,m.controlToScoreTransitions*2)+Math.min(8,m.peakPossessionStreak/30)-Math.min(10,m.stationaryTicks/Math.max(1,steps)*10)+Math.min(12,m.ballApproachGain*.04)-Math.min(10,m.wastedSpecialActivations*2)-Math.min(12,m.acquireAfterPossession*2)-(m.possessionTicks===0&&m.grappleTicks/Math.max(1,steps)>.2?18:0),metrics:{kills:m.kills,goals:m.goals,possessionTicks:m.possessionTicks,grappleTicks:m.grappleTicks,stationaryTicks:m.stationaryTicks,successfulInterceptions:m.successfulInterceptions,specialActivations:m.specialActivations,wastedSpecialActivations:m.wastedSpecialActivations,ballApproachGain:Number(m.ballApproachGain.toFixed(2)),timeToFirstPossession:m.timeToFirstPossession,peakPossessionStreak:m.peakPossessionStreak,scorePhaseDecisions:m.scorePhaseDecisions,controlToScoreTransitions:m.controlToScoreTransitions,acquireAfterPossession:m.acquireAfterPossession,intentTransitions:m.intentTransitions,intents:m.intents,techniques:m.techniques}};
}
function loadArchives(){const dir=path.join(checkpointDir,'archive');if(!fs.existsSync(dir)||archiveLimit===0)return[];return fs.readdirSync(dir).filter(x=>/^champion-g\d+\.json$/.test(x)).sort().map(file=>{const data=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));return{name:file,generation:data.generation,fitness:data.fitness,genome:data.genome};}).filter(x=>x.genome&&JSON.stringify(x.genome)!==JSON.stringify(genome)).slice(-archiveLimit);}
function playDuel(seed,opponent){
 const rows=[];
 for(let side=0;side<2;side++){
  const candidateOnZero=side===0,g0=candidateOnZero?genome:opponent.genome,g1=candidateOnZero?opponent.genome:genome;
  const special0=candidateOnZero?'warp':'portal',special20=candidateOnZero?'dash':'bat';
  const special1=candidateOnZero?'portal':'warp',special21=candidateOnZero?'bat':'dash';
  env.resetDuel(seed,g0,g1,{special0,special20,special1,special21});
  let steps=0;for(;steps<maxTicks&&!env.done;steps++)env.stepDuelPolicy();
  const score=env.score(),forScore=candidateOnZero?score[0]:score[1],against=candidateOnZero?score[1]:score[0],diff=forScore-against;
  const candidateMetrics=env.duelMetrics[side],opponentMetrics=env.duelMetrics[1-side];
  rows.push({seed,championSide:side,ticks:steps,for:forScore,against,diff,won:diff>0,draw:diff===0,valid:candidateMetrics.decisionCount>0&&opponentMetrics.decisionCount>0,activity:{candidate:{decisionCount:candidateMetrics.decisionCount,actionFrames:candidateMetrics.actionFrames,possessionTicks:candidateMetrics.possessionTicks,grappleTicks:candidateMetrics.grappleTicks,successfulInterceptions:candidateMetrics.successfulInterceptions,controlToScoreTransitions:candidateMetrics.controlToScoreTransitions,acquireAfterPossession:candidateMetrics.acquireAfterPossession,scorePhaseDecisions:candidateMetrics.scorePhaseDecisions,intentTransitions:candidateMetrics.intentTransitions,intents:candidateMetrics.intents,techniques:candidateMetrics.techniques},opponent:{decisionCount:opponentMetrics.decisionCount,actionFrames:opponentMetrics.actionFrames,possessionTicks:opponentMetrics.possessionTicks,grappleTicks:opponentMetrics.grappleTicks,successfulInterceptions:opponentMetrics.successfulInterceptions,controlToScoreTransitions:opponentMetrics.controlToScoreTransitions,acquireAfterPossession:opponentMetrics.acquireAfterPossession,scorePhaseDecisions:opponentMetrics.scorePhaseDecisions,intentTransitions:opponentMetrics.intentTransitions,intents:opponentMetrics.intents,techniques:opponentMetrics.techniques}}});
 }
 return rows;
}

(async()=>{
 try{
  const native=[];for(let i=0;i<seedsCount;i++){const seed=seedBase+i*7919,loadout=loadouts[i%loadouts.length];for(const side of [0,1])native.push(playNative(seed,side,loadout));}
  const archives=loadArchives(),league=[];for(const opponent of archives){const matches=[];for(let i=0;i<Math.min(seedsCount,8);i++)matches.push(...playDuel(seedBase+500000+i*7919,opponent));league.push({opponent:opponent.name,generation:opponent.generation,trainingFitness:opponent.fitness,...summarize(matches),rows:matches});}
  const report={schema:3,kind:'champion-held-out-evaluation-v9',createdAt:new Date().toISOString(),champion:{path:championPath,generation:champion.generation,trainingFitness:champion.fitness,bestEver:!!champion.bestEver,checkpointSavedAt:champion.savedAt??null},config:{seedsCount,maxTicks,seedBase,nativeLoadouts:loadouts.length,sides:[0,1],archiveOpponents:archives.length},native:{...summarize(native),bySide:[0,1].map(side=>({side,...summarize(native.filter(r=>r.side===side))})),byLoadout:loadouts.map(l=>({loadout:l.join('+'),...summarize(native.filter(r=>r.opponentLoadout===l.join('+')))})),rows:native},historicalLeague:league,diagnostics:{allLeagueMatchesValid:league.every(x=>x.rows.every(r=>r.valid)),sideSwapUsesPairedSeeds:true,candidateLoadoutHeldConstantAcrossSides:true,telemetryVersion:3,fitnessProfile:'V9-phase-control'}};
  fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2));
  let manifest={schema:1};try{if(fs.existsSync(manifestPath))manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));}catch{}
  manifest.updatedAt=new Date().toISOString();manifest.latestEvaluation={path:out,generation:champion.generation??null,championPath,createdAt:report.createdAt,nativeMatches:report.native.matches};fs.mkdirSync(path.dirname(manifestPath),{recursive:true});fs.writeFileSync(manifestPath+'.tmp',JSON.stringify(manifest,null,2));fs.renameSync(manifestPath+'.tmp',manifestPath);
  console.log(`Champion generation: ${champion.generation??'unknown'} | training fitness: ${champion.fitness??'unknown'}`);
  console.log(`Native AI: ${report.native.wins}W-${report.native.losses}L-${report.native.draws}D | win rate ${(report.native.winRate*100).toFixed(1)}% | avg goal diff ${report.native.averageGoalDifferential.toFixed(2)}`);
  for(const x of league){const invalid=x.rows.filter(r=>!r.valid).length;console.log(`vs ${x.opponent}: ${x.wins}W-${x.losses}L-${x.draws}D | avg goal diff ${x.averageGoalDifferential.toFixed(2)} | inactive matches ${invalid}`);}
  console.log(`Evaluation report: ${out}`);
 }catch(e){console.error(e.stack||e);process.exitCode=1;}finally{env.close();}
})();
