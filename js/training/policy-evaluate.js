// Evaluate the hierarchical policy prototype against the existing level-10 AI.
// This is policy evaluation, not parameter learning/optimization.
const fs=require('fs'),path=require('path');const {DeathBallEnvironment}=require('./environment');
const arg=k=>process.argv.find(x=>x.startsWith('--'+k+'='))?.split('=').slice(1).join('=');
const episodes=Math.max(1,Math.min(100,Number(arg('episodes'))||4)),maxTicks=Math.max(1200,Math.min(240000,Number(arg('maxTicks'))||18000)),out=path.resolve(arg('out')||'training-progress.json');
const report={schema:2,kind:'hierarchical-policy-prototype',startedAt:new Date().toISOString(),episodes:[],note:'Hierarchical policy prototype evaluation against native level-10 AI. This is not yet a learned or optimized policy.'};
function publish(){fs.writeFileSync(out,JSON.stringify(report,null,2));}
for(let n=0;n<episodes;n++){
 const env=new DeathBallEnvironment({seed:900001+n*7919,opponentAI:true,special:'warp',special2:'dash',opponentSpecial:'portal',opponentSpecial2:'bat'});let reward=0,steps=0;
 try{env.reset(900001+n*7919);for(;steps<maxTicks&&!env.done;steps++){const r=env.stepPolicy();reward+=r.reward;}
  const score=env.score(),m=env.metrics,row={episode:n+1,seed:900001+n*7919,ticks:steps,score,capped:!env.done,reward:Number(reward.toFixed(2)),metrics:{possessionTicks:m.possessionTicks,grappleTicks:m.grappleTicks,stationaryTicks:m.stationaryTicks,kills:m.kills,goals:m.goals,intents:m.intents,techniques:m.techniques}};
  report.episodes.push(row);report.updatedAt=new Date().toISOString();publish();console.log(`episode ${n+1}/${episodes}: ${score.join('-')} ticks=${steps} reward=${row.reward}${row.capped?' (capped)':''}`);
 }finally{env.close();}
}
report.completedAt=new Date().toISOString();publish();console.log(`Policy evaluation report: ${out}`);
