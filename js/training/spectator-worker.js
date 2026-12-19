// Independent showcase simulation. It never shares or pauses an evaluation worker.
const {parentPort,workerData}=require('worker_threads');
const {DeathBallEnvironment}=require('./environment');
const env=new DeathBallEnvironment({seed:1,opponentAI:true,special:workerData.special,special2:workerData.special2,opponentSpecial:workerData.opponentSpecial,opponentSpecial2:workerData.opponentSpecial2});
let seed=900000+workerData.generation*97,frame=0;
function publish(episode){
 const o=env.observeFor(0);
 parentPort.postMessage({schema:1,generation:workerData.generation,fitness:workerData.fitness,episode,frame:frame++,tick:env.ticks,score:o.score,arena:o.arena,self:o.self,opponent:o.opponent,ball:o.ball,updatedAt:Date.now()});
}
(async()=>{
 let episode=1;
 try{for(;;){env.reset(seed++,{policy:workerData.genome,policySide:0,opponentAI:true,special:workerData.special,special2:workerData.special2,opponentSpecial:workerData.opponentSpecial,opponentSpecial2:workerData.opponentSpecial2});
  for(let t=0;t<workerData.maxTicks&&!env.done;t++){env.stepPolicy();if(t%4===0)publish(episode);}
  publish(episode);episode++;
 }}catch(e){parentPort.postMessage({error:e.stack||String(e)});}
})();
