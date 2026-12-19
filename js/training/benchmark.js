// Repeatable native-AI baseline with per-match behavior telemetry.
const fs=require('fs'),path=require('path');const {loadSim}=require('../server/sim-node.js');
const arg=k=>process.argv.find(x=>x.startsWith('--'+k+'='))?.split('=').slice(1).join('=');
const out=path.resolve(arg('out')||'training-progress.json'),episodes=Math.max(1,Math.min(100,Number(arg('episodes'))||4)),maxTicks=Math.max(1200,Math.min(240000,Number(arg('maxTicks'))||7200));
const report={schema:2,kind:'native-ai-baseline',startedAt:new Date().toISOString(),episodes:[],note:'Native AI baseline only. This run evaluates the existing hand-authored AI; it does not train a learned policy.'};
function publish(){fs.writeFileSync(out,JSON.stringify(report,null,2));}
for(let n=0;n<episodes;n++){
 const seed=(73129+(n+1)*104729)>>>0,sim=loadSim();sim.run(`Math.random=(()=>{let s=${seed};return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}})()`);
 sim.run("setTeamSize(1);setTwoSpecials(true);setPickMode(false);setAILevel(10);setContinuousMode(false);ai[0].on=true;ai[1].on=true;setAISynergyBonusScale(1)");
 sim.run("players[0].special='warp';players[0].special2='dash';players[1].special='portal';players[1].special2='bat'");
 const m={possessionTicks:[0,0],grappleTicks:[0,0],stationaryTicks:[0,0],aliveTicks:[0,0],specialActivations:[0,0]};let ticks=0;
 for(;ticks<maxTicks;ticks++){
  sim.run('update()');
  const sample=JSON.parse(sim.run(`JSON.stringify(players.slice(0,2).map(p=>({onBall:!!p.onBall,grapple:!!(p.rope||p.pending),stationary:Math.hypot(p.vx,p.vy)<8,alive:!!p.alive,sp:!!(p.keys.sp||p.keys.sp2)})))`));
  sample.forEach((p,i)=>{if(p.onBall)m.possessionTicks[i]++;if(p.grapple)m.grappleTicks[i]++;if(p.stationary)m.stationaryTicks[i]++;if(p.alive)m.aliveTicks[i]++;if(p.sp)m.specialActivations[i]++;});
  if(sim.run('over')){ticks++;break;}
 }
 const score=JSON.parse(sim.run('JSON.stringify(score)')),row={episode:n+1,seed,ticks,score,capped:!sim.run('over'),metrics:m};report.episodes.push(row);report.updatedAt=new Date().toISOString();publish();console.log(`episode ${row.episode}/${episodes}: ${score.join('-')} ticks=${ticks}${row.capped?' (capped)':''}`);
}
report.completedAt=new Date().toISOString();publish();console.log(`Progress report: ${out}`);
