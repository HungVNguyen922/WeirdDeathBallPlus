// Headless environment over the authoritative game simulation.
const {loadSim}=require('../server/sim-node.js');
const {HierarchicalPolicy,availableTechniques}=require('./policy.js');
const ACTION_KEYS=['l','r','up','dn','z','x','sp','sp2'];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
// Signed ball value combines field position and current horizontal momentum.
// Positive means the ball is closer to / moving toward this player's scoring goal.
function ballTrajectoryPotential(observation){
 const width=observation.arena.width||1, sign=observation.self.team===0?1:-1;
 const position=(((observation.ball.x/width)*2)-1)*sign;
 const velocity=clamp((observation.ball.vx||0)/600,-1,1)*sign;
 return position*10+velocity*7;
}
function ballThreateningOwnGoal(observation){
 const sign=observation.self.team===0?1:-1;
 const ownGoal=sign>0?0:observation.arena.width;
 return Math.abs(observation.ball.x-ownGoal)<observation.arena.width*.42 && (observation.ball.vx||0)*sign < -80;
}
class DeathBallEnvironment{
 constructor(options={}){this.options=options;this.sim=loadSim();this.episode=0;this.policy=new HierarchicalPolicy(options.policy);this.policySide=0;this.opponentPolicy=null;this.reset(options.seed||1);}
 reset(seed=1,options={}){
  this.options={...this.options,...options};
  // Reuse this worker's isolated VM. setTeamSize() calls resetMatch()/newRound(),
  // which clears physics entities and aiReset() clears the native AI's planning state.
  const o=this.options;
  this.sim.run(`Math.random=(()=>{let s=${seed>>>0};return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}})()`);
  this.sim.run('setTeamSize(1);setTwoSpecials(true);setPickMode(false);setAILevel(10);setContinuousMode(false)');
  this.policySide=o.policySide===1?1:0;this.sim.run(`ai[0].on=true;ai[1].on=true;setAISynergyBonusScale(${Number.isFinite(o.synergyScale)?o.synergyScale:1})`);
  this.sim.run(`players[${this.policySide}].special='${o.special||'warp'}';players[${this.policySide}].special2='${o.special2||'dash'}';players[${1-this.policySide}].special='${o.opponentSpecial||'portal'}';players[${1-this.policySide}].special2='${o.opponentSpecial2||'bat'}';players[0].keys=noKeys();players[1].keys=noKeys()`);this.setProfiles({[this.policySide]:o.policy||null,[1-this.policySide]:o.incumbentProfile||null},null);
  this.episode++;this.seed=seed;this.ticks=0;this.done=false;const rawScore=this.score();this.lastScore=this.policySide===0?rawScore:[rawScore[1],rawScore[0]];this.lastSelfAlive=true;this.lastOpponentAlive=true;this.lastPossession=false;this.metrics={possessionTicks:0,grappleTicks:0,grappleMoveTicks:0,grappleDistanceGain:0,grappleSpeedGain:0,grappleVerticalGain:0,grappleBallApproachGain:0,grappleMomentumTicks:0,stationaryTicks:0,specialActivations:0,specialUsefulActivations:0,unverifiedSpecialActivations:0,successfulInterceptions:0,intents:{},techniques:{},goals:0,kills:0,deaths:0,ballApproachGain:0,ballInfluenceGain:0,specialBallInfluenceGain:0,ballInfluenceTicks:0,defensiveSaves:0,attackingBallProgressTicks:0,interceptTicks:0,wastedSpecialTicks:0,wastedSpecialActivations:0,evolutionNudgeSum:0,evolutionNudgeAbs:0,evolutionNudgeSamples:0,evolutionAdjustedTicks:0,evolutionRankChangedTicks:0,evolutionPlannerNudgeAbs:0,evolutionPlannerNudgeSamples:0,evolutionPlannerAdjustedTicks:0,evolutionPlannerRankChangedTicks:0,evolutionSpecialNudgeAbs:0,evolutionSpecialAdjustedTicks:0,evolutionSpecialRankChangedTicks:0,attributedGoalsFor:0,unattributedGoalsFor:0,uncontestedGoalsAgainst:0,defensiveThreatTicks:0,defensiveInactiveTicks:0,defensiveResponseTicks:0,defensiveUnableTicks:0};this.specialInfluenceRemaining=0;this.goalAgencyWindow=[];this.currentThreatTicks=0;this.currentThreatInactiveTicks=0;this.currentThreatResponseTicks=0;this.currentThreatUnableTicks=0;this.policy=new HierarchicalPolicy(o.policy||undefined);this.opponentPolicy=null;return this.observeFor(this.policySide);
 }
 score(){return JSON.parse(this.sim.run('JSON.stringify(score)'));}
 observe(){return JSON.parse(this.sim.run(`JSON.stringify((()=>{const p=players[0],e=players[1],b=ball;const player=q=>({id:q.id,team:q.team,x:q.x,y:q.y,vx:q.vx,vy:q.vy,alive:!!q.alive,stun:q.stunT,onBall:!!q.onBall,holdsBall:!!q.onBall&&q.tball===b,grounded:!!q.grounded,grappleCharge:q.gCharge,grappleCooldown:q.gCool,rope:!!q.rope,pending:!!q.pending,special:q.special,special2:q.special2,cd:{...q.cd},warp:q.warp?{x:q.warp.x,y:q.warp.y}:null,hopper:!!q.hopT,clinging:!!q.clinging});return {tick:${this.ticks},score:[...score],ball:{x:b.x,y:b.y,vx:b.vx,vy:b.vy,spin:b.w,owner:b.relId},self:player(p),opponent:player(e),arena:{width:W,height:H,netX:NETX,floorY:FLOOR_Y},freeBall:!players.some(q=>q.onBall&&q.tball===b)};})())`));}
 observeFor(side=0){const o=this.observe();if(side!==1)return o;return {...o,score:[o.score[1],o.score[0]],self:o.opponent,opponent:o.self};}
 step(action={},frames=1,playerIndex=this.policySide){if(this.done)return{observation:this.observeFor(playerIndex),reward:0,done:true,info:{reason:'episode-ended'}};let reward=0,executed=0,lastInfo={};
  for(let n=0;n<Math.max(1,Math.min(120,frames|0));n++){
   const before=this.observeFor(playerIndex),beforeDistance=Math.hypot(before.ball.x-before.self.x,before.ball.y-before.self.y);
   const a={};for(const k of ACTION_KEYS)a[k]=!!action[k];this.sim.ctx.__trainAction=a;
   this.sim.run(`players[${playerIndex}].keys=Object.assign(noKeys(),__trainAction);update()`);this.ticks++;executed++;
   const actualScore=this.score(),score=playerIndex===0?actualScore:[actualScore[1],actualScore[0]],scored=score[0]>this.lastScore[0],conceded=score[1]>this.lastScore[1];if(scored){reward+=100;this.metrics.goals++;}if(conceded)reward-=100;this.lastScore=score;
   const ob=this.observeFor(playerIndex),afterDistance=Math.hypot(ob.ball.x-ob.self.x,ob.ball.y-ob.self.y);
   const heldBefore=!!before.self.holdsBall,heldAfter=!!ob.self.holdsBall;
   const approachGain=Math.max(-20,Math.min(20,beforeDistance-afterDistance));
   if(before.self.alive&&ob.self.alive&&!heldBefore)this.metrics.ballApproachGain+=approachGain;
   if(heldAfter&&!heldBefore)this.metrics.successfulInterceptions++;
   if(heldAfter&&!this.lastPossession)reward+=.35;this.lastPossession=heldAfter;
   if(heldAfter)this.metrics.possessionTicks++;
   const grappleActive=!!(before.self.rope||ob.self.rope||before.self.pending||ob.self.pending);
   if(grappleActive){this.metrics.grappleTicks++;const travel=Math.hypot(ob.self.x-before.self.x,ob.self.y-before.self.y),speedBefore=Math.hypot(before.self.vx,before.self.vy),speedAfter=Math.hypot(ob.self.vx,ob.self.vy),speedGain=speedAfter-speedBefore,verticalGain=Math.abs(before.self.y-ob.self.y);if(travel>1.5){this.metrics.grappleMoveTicks++;this.metrics.grappleDistanceGain+=travel;}if(speedGain>0.5)this.metrics.grappleSpeedGain+=speedGain;if(speedAfter>speedBefore+0.5)this.metrics.grappleMomentumTicks++;this.metrics.grappleVerticalGain+=verticalGain;if(before.self.alive&&ob.self.alive&&!heldBefore)this.metrics.grappleBallApproachGain+=approachGain;}
   if(Math.hypot(ob.self.vx,ob.self.vy)<8)this.metrics.stationaryTicks++;
   const activated=[];
   for(const id of [before.self.special,before.self.special2])if(id&&Number(before.self.cd?.[id]||0)<=0&&Number(ob.self.cd?.[id]||0)>0)activated.push(id);
   this._recordBallInfluence(before,ob,activated,{scored,conceded,opponentStunned:ob.opponent.stun>before.opponent.stun});
   if(this.lastOpponentAlive&&!ob.opponent.alive){reward+=2;this.metrics.kills++;}if(this.lastSelfAlive&&!ob.self.alive)reward-=2;this.lastSelfAlive=ob.self.alive;this.lastOpponentAlive=ob.opponent.alive;
   this.done=!!this.sim.run('over');lastInfo={score,tick:this.ticks};if(this.done)break;
  }
  return{observation:this.observeFor(playerIndex),reward,done:this.done,info:{...lastInfo,frames:executed,metrics:{...this.metrics}}};
 }
 _recordBallInfluence(before,after,activated=[],events={}){
  const beforeThreat=ballThreateningOwnGoal(before),afterThreat=ballThreateningOwnGoal(after);
  const saved=beforeThreat&&(!afterThreat||Math.abs(after.ball.vx||0)<Math.abs(before.ball.vx||0)*0.65)&&!events.conceded;
  if(saved)this.metrics.defensiveSaves++;
  const delta=ballTrajectoryPotential(after)-ballTrajectoryPotential(before);
  const d0=Math.hypot(before.ball.x-before.self.x,before.ball.y-before.self.y);
  const d1=Math.hypot(after.ball.x-after.self.x,after.ball.y-after.self.y);
  const proximity=clamp(1-Math.min(d0,d1)/260,0,1);
  const grappleToBall=(before.self.rope||after.self.rope||before.self.pending||after.self.pending)&&Math.min(d0,d1)<160;
  const controlled=before.self.holdsBall||after.self.holdsBall||grappleToBall;
  if(activated.length){this.metrics.specialActivations+=activated.length;this.specialInfluenceRemaining=Math.max(this.specialInfluenceRemaining,90);}
  const influenceWeight=controlled?1:Math.max(proximity*.75,this.specialInfluenceRemaining > 0&&proximity>0.35 ? 0.22 : 0);
  let gain=0;
  if(influenceWeight>0.05){gain=delta*influenceWeight;this.metrics.ballInfluenceGain+=gain;this.metrics.ballInfluenceTicks++;if(gain>0.015)this.metrics.attackingBallProgressTicks++;if(this.specialInfluenceRemaining>0)this.metrics.specialBallInfluenceGain+=gain;}
  if(activated.length){const immediate=delta*influenceWeight;const useful=immediate>0.18||events.opponentStunned||saved;if(useful)this.metrics.specialUsefulActivations+=activated.length;else this.metrics.unverifiedSpecialActivations+=activated.length;}

  // Goal attribution is evidence-based, not possession-based. Keep a short rolling
  // window of meaningful proximity/control/special influence before a score.
  const meaningfulInteraction=controlled||(activated.length>0&&proximity>=0.45)||(proximity>=0.72&&Math.abs(gain)>0.12);
  this.goalAgencyWindow.push({gain:meaningfulInteraction?Math.max(0,gain):0,meaningful:meaningfulInteraction&&gain>0.035});
  if(this.goalAgencyWindow.length>180)this.goalAgencyWindow.shift();

  // A defender is only assessed while the ball is genuinely threatening its own goal.
  // Being stunned is recorded separately, not mislabeled as voluntary inactivity.
  if(beforeThreat){
   this.metrics.defensiveThreatTicks++;this.currentThreatTicks++;
   const moved=Math.hypot(after.self.x-before.self.x,after.self.y-before.self.y)>1.25;
   const grapple=before.self.rope||after.self.rope||before.self.pending||after.self.pending;
   const engaged=moved||grapple||activated.length>0||before.self.holdsBall||after.self.holdsBall;
   if(Number(before.self.stun||0)>0||Number(after.self.stun||0)>0){this.metrics.defensiveUnableTicks++;this.currentThreatUnableTicks++;}
   else if(engaged){this.metrics.defensiveResponseTicks++;this.currentThreatResponseTicks++;}
   else{this.metrics.defensiveInactiveTicks++;this.currentThreatInactiveTicks++;}
  }
  if(events.scored){
   const agencyGain=this.goalAgencyWindow.reduce((sum,x)=>sum+x.gain,0);
   const agencyTicks=this.goalAgencyWindow.filter(x=>x.meaningful).length;
   if(agencyGain>=1.1&&agencyTicks>=2)this.metrics.attributedGoalsFor++;
   else this.metrics.unattributedGoalsFor++;
   this.goalAgencyWindow=[];this.currentThreatTicks=0;this.currentThreatInactiveTicks=0;this.currentThreatResponseTicks=0;this.currentThreatUnableTicks=0;
  }else if(events.conceded){
   const assessable=Math.max(0,this.currentThreatTicks-this.currentThreatUnableTicks);
   const inactivityRatio=assessable?this.currentThreatInactiveTicks/assessable:0;
   if(this.currentThreatTicks>=12&&inactivityRatio>=0.65&&this.currentThreatResponseTicks<=Math.max(2,this.currentThreatTicks*0.18))this.metrics.uncontestedGoalsAgainst++;
   this.goalAgencyWindow=[];this.currentThreatTicks=0;this.currentThreatInactiveTicks=0;this.currentThreatResponseTicks=0;this.currentThreatUnableTicks=0;
  }else if(!beforeThreat&&!afterThreat){
   // Threat episodes end only after score attribution has had a chance to run.
   this.currentThreatTicks=0;this.currentThreatInactiveTicks=0;this.currentThreatResponseTicks=0;this.currentThreatUnableTicks=0;
  }
  this.specialInfluenceRemaining=Math.max(0,this.specialInfluenceRemaining-1);
 }
 setProfiles(profiles={},incumbentGenome=null){
  const mapped={};
  for(const [id,genome] of Object.entries(profiles))if(genome)mapped[id]={schema:4,enabled:true,strength:1,genome};
  // The legacy global fallback applied the incumbent to BOTH players whenever
  // the candidate profile was absent. That silently turned production-vs-incumbent
  // into incumbent-vs-incumbent. Assign each side explicitly and disable fallback.
  if(incumbentGenome)mapped[1-this.policySide]={schema:4,enabled:true,strength:1,genome:incumbentGenome};
  this.sim.ctx.__evolvedProfiles=mapped;this.sim.ctx.__incumbentProfile=null;
  this.sim.run('AI_EVOLVED_POLICY_PROFILES=__evolvedProfiles;AI_EVOLVED_POLICY_PROFILE={schema:4,enabled:false,strength:0,genome:null};');
 }
 _nativeStep(playerIndex=this.policySide){
  if(this.done)return{observation:this.observeFor(playerIndex),reward:0,done:true,info:{reason:'episode-ended'}};
  const before=this.observeFor(playerIndex),beforeScore=before.score,beforeDistance=Math.hypot(before.ball.x-before.self.x,before.ball.y-before.self.y);
  const beforeSpecials=[before.self.special,before.self.special2];
  this.sim.run('update()');this.ticks++;
  const after=this.observeFor(playerIndex),afterScore=after.score,afterDistance=Math.hypot(after.ball.x-after.self.x,after.ball.y-after.self.y);
  let reward=0;const scored=afterScore[0]>beforeScore[0],conceded=afterScore[1]>beforeScore[1];
  if(scored){reward+=100;this.metrics.goals++;}if(conceded)reward-=100;
  const approachGain=Math.max(-20,Math.min(20,beforeDistance-afterDistance));
  if(before.self.alive&&after.self.alive&&!before.self.holdsBall)this.metrics.ballApproachGain+=approachGain;
  if(after.self.holdsBall&&!before.self.holdsBall){this.metrics.successfulInterceptions++;reward+=1.5;}
  if(after.self.holdsBall)this.metrics.possessionTicks++;
  const grappleActive=!!(before.self.rope||after.self.rope||before.self.pending||after.self.pending);if(grappleActive){this.metrics.grappleTicks++;const travel=Math.hypot(after.self.x-before.self.x,after.self.y-before.self.y),speedBefore=Math.hypot(before.self.vx,before.self.vy),speedAfter=Math.hypot(after.self.vx,after.self.vy),speedGain=speedAfter-speedBefore;if(travel>1.5){this.metrics.grappleMoveTicks++;this.metrics.grappleDistanceGain+=travel;}if(speedGain>0.5)this.metrics.grappleSpeedGain+=speedGain;if(speedAfter>speedBefore+0.5)this.metrics.grappleMomentumTicks++;this.metrics.grappleVerticalGain+=Math.abs(before.self.y-after.self.y);if(before.self.alive&&after.self.alive&&!before.self.holdsBall)this.metrics.grappleBallApproachGain+=approachGain;}
  if(Math.hypot(after.self.vx,after.self.vy)<8)this.metrics.stationaryTicks++;
  const activated=[];for(const id of beforeSpecials)if(id&&Number(before.self.cd?.[id]||0)<=0&&Number(after.self.cd?.[id]||0)>0)activated.push(id);
  this._recordBallInfluence(before,after,activated,{scored,conceded,opponentStunned:after.opponent.stun>before.opponent.stun});
  if(before.opponent.alive&&!after.opponent.alive){reward+=2;this.metrics.kills++;}
  if(before.self.alive&&!after.self.alive){reward-=2;this.metrics.deaths++;}
  this.done=!!this.sim.run('over');
  const tactical=JSON.parse(this.sim.run(`JSON.stringify((()=>{const t=ai[${playerIndex}]?.tactical;return t?{intent:t.intent,reason:t.reason,score:t.score,urgency:t.urgency,evolutionSpecialRankChanged:!!t.evolutionSpecialRankChanged,evolutionSpecialNudgeAbs:t.evolutionSpecialNudgeAbs||0,selectedAction:t.selectedAction?{kind:t.selectedAction.kind,id:t.selectedAction.id,score:t.selectedAction.score,evolutionNudge:t.selectedAction.evolutionNudge||0}:null,candidates:(t.candidates||[]).map(c=>({intent:c.intent,score:c.score,baseScore:c.baseScore,evolutionNudge:c.evolutionNudge,plannerNudge:c.plannerNudge}))}:null})())`));
  if(tactical?.intent){this.metrics.intents[tactical.intent]=(this.metrics.intents[tactical.intent]||0)+1;const cs=tactical.candidates||[],maxAbs=cs.reduce((v,c)=>Math.max(v,Math.abs(Number(c.evolutionNudge)||0)),0);this.metrics.evolutionNudgeSum+=Number(cs.find(c=>c.intent===tactical.intent)?.evolutionNudge)||0;this.metrics.evolutionNudgeAbs+=maxAbs;this.metrics.evolutionNudgeSamples++;if(maxAbs>1e-8)this.metrics.evolutionAdjustedTicks++;
   const plannerAbs=cs.reduce((v,c)=>Math.max(v,Math.abs(Number(c.plannerNudge)||0)),0);this.metrics.evolutionPlannerNudgeAbs+=plannerAbs;this.metrics.evolutionPlannerNudgeSamples++;if(plannerAbs>1e-8)this.metrics.evolutionPlannerAdjustedTicks++;
   const order=['defend','counter','attack','secure','support','reposition'],baseWinner=[...cs].sort((a,b)=>((b.baseScore??b.score)-(a.baseScore??a.score))||(order.indexOf(a.intent)-order.indexOf(b.intent)))[0],evolvedWinner=cs[0];if(baseWinner&&evolvedWinner&&baseWinner.intent!==evolvedWinner.intent)this.metrics.evolutionRankChangedTicks++;if(baseWinner&&evolvedWinner&&baseWinner.intent!==evolvedWinner.intent&&plannerAbs>1e-8)this.metrics.evolutionPlannerRankChangedTicks++;const specialAbs=Number(tactical.evolutionSpecialNudgeAbs)||0;this.metrics.evolutionSpecialNudgeAbs+=specialAbs;if(specialAbs>1e-8)this.metrics.evolutionSpecialAdjustedTicks++;if(tactical.evolutionSpecialRankChanged)this.metrics.evolutionSpecialRankChangedTicks++;}
  return{observation:after,reward,done:this.done,info:{score:afterScore,tick:this.ticks,frames:1,decision:tactical,decisionMade:true,metrics:{...this.metrics}}};
 }
 stepPolicy(){return this._nativeStep(this.policySide);}
 resetDuel(seed,genome0,genome1,options={}){
  this.reset(seed,{...options,opponentAI:true,policySide:0,policy:genome0});
  this.sim.run(`ai[0].on=true;ai[1].on=true;players[0].special='${options.special0||'warp'}';players[0].special2='${options.special20||'dash'}';players[1].special='${options.special1||'portal'}';players[1].special2='${options.special21||'bat'}'`);
  this.setProfiles({0:genome0,1:genome1});
  this.duelMetrics=[0,1].map(()=>({decisionCount:0,actionFrames:0,executedKeyFrames:{},selectedActions:{},possessionTicks:0,grappleTicks:0,successfulInterceptions:0,ballInfluenceGain:0,specialBallInfluenceGain:0,defensiveSaves:0,attackingBallProgressTicks:0,goalsFor:0,attributedGoalsFor:0,unattributedGoalsFor:0,uncontestedGoalsAgainst:0,defensiveThreatTicks:0,defensiveInactiveTicks:0,defensiveResponseTicks:0,defensiveUnableTicks:0,kills:0,deaths:0,agencyWindow:[],currentThreatTicks:0,currentThreatInactiveTicks:0,currentThreatResponseTicks:0,currentThreatUnableTicks:0,intents:{},techniques:{}}));this.duelSpecialInfluenceRemaining=[0,0];
  return [this.observeFor(0),this.observeFor(1)];
 }
 stepDuelPolicy(){
  if(this.done)return{done:true,score:this.score(),duelMetrics:this.duelMetrics};
  const before=[this.observeFor(0),this.observeFor(1)];this.sim.run('update()');this.ticks++;
  const observations=[this.observeFor(0),this.observeFor(1)],decisions=[];
  for(let i=0;i<2;i++){
   const snapshot=JSON.parse(this.sim.run(`JSON.stringify((()=>{const x=ai[${i}]?.tactical,k=players[${i}]?.keys||{};return {decision:x?{intent:x.intent,reason:x.reason,score:x.score,selectedAction:x.selectedAction?{kind:x.selectedAction.kind,id:x.selectedAction.id,score:x.selectedAction.score}:null}:null,keys:Object.fromEntries(Object.entries(k).filter(([key,value])=>!!value).map(([key])=>[key,true]))}})())`));const t=snapshot.decision;
   decisions.push({...t,executedKeys:snapshot.keys});const m=this.duelMetrics[i],b0=before[i],b1=observations[i];m.actionFrames++;for(const key of Object.keys(snapshot.keys))m.executedKeyFrames[key]=(m.executedKeyFrames[key]||0)+1;if(t?.selectedAction?.id){m.selectedActions[t.selectedAction.id]=(m.selectedActions[t.selectedAction.id]||0)+1;}if(t?.intent){m.intents[t.intent]=(m.intents[t.intent]||0)+1;m.decisionCount++;}
   if(b1.self.holdsBall)m.possessionTicks++;if(b1.self.rope||b1.self.pending)m.grappleTicks++;if(b1.self.holdsBall&&!b0.self.holdsBall)m.successfulInterceptions++;if(b0.opponent.alive&&!b1.opponent.alive)m.kills++;if(b0.self.alive&&!b1.self.alive)m.deaths++;
   const scored=b1.score[0]>b0.score[0],conceded=b1.score[1]>b0.score[1];if(scored)m.goalsFor++;
   const activated=[b0.self.special,b0.self.special2].filter(id=>id&&Number(b0.self.cd?.[id]||0)<=0&&Number(b1.self.cd?.[id]||0)>0);
   if(activated.length)this.duelSpecialInfluenceRemaining[i]=90;
   const delta=ballTrajectoryPotential(b1)-ballTrajectoryPotential(b0),d0=Math.hypot(b0.ball.x-b0.self.x,b0.ball.y-b0.self.y),d1=Math.hypot(b1.ball.x-b1.self.x,b1.ball.y-b1.self.y),d=Math.min(d0,d1);const proximity=clamp(1-d/260,0,1),grappleToBall=(b0.self.rope||b1.self.rope||b0.self.pending||b1.self.pending)&&d<160,controlled=b0.self.holdsBall||b1.self.holdsBall||grappleToBall,w=controlled?1:Math.max(proximity*.75,this.duelSpecialInfluenceRemaining[i]>0&&proximity>.35?.22:0),gain=w>.05?delta*w:0;if(w>.05){m.ballInfluenceGain+=gain;if(gain>.015)m.attackingBallProgressTicks++;if(this.duelSpecialInfluenceRemaining[i]>0)m.specialBallInfluenceGain+=gain;}
   const meaningful=controlled||(activated.length>0&&proximity>=.45)||(proximity>=.72&&Math.abs(gain)>.12);m.agencyWindow.push({gain:meaningful?Math.max(0,gain):0,meaningful:meaningful&&gain>.035});if(m.agencyWindow.length>180)m.agencyWindow.shift();
   const beforeThreat=ballThreateningOwnGoal(b0),afterThreat=ballThreateningOwnGoal(b1);if(beforeThreat){m.defensiveThreatTicks++;m.currentThreatTicks++;const moved=Math.hypot(b1.self.x-b0.self.x,b1.self.y-b0.self.y)>1.25,grapple=b0.self.rope||b1.self.rope||b0.self.pending||b1.self.pending,engaged=moved||grapple||activated.length>0||b0.self.holdsBall||b1.self.holdsBall;if(Number(b0.self.stun||0)>0||Number(b1.self.stun||0)>0){m.defensiveUnableTicks++;m.currentThreatUnableTicks++;}else if(engaged){m.defensiveResponseTicks++;m.currentThreatResponseTicks++;}else{m.defensiveInactiveTicks++;m.currentThreatInactiveTicks++;}}
   if(beforeThreat&&(!afterThreat||Math.abs(b1.ball.vx||0)<Math.abs(b0.ball.vx||0)*.65)&&!conceded)m.defensiveSaves++;
   if(scored){const agency=m.agencyWindow.reduce((a,x)=>a+x.gain,0),ticks=m.agencyWindow.filter(x=>x.meaningful).length;if(agency>=1.1&&ticks>=2)m.attributedGoalsFor++;else m.unattributedGoalsFor++;m.agencyWindow=[];m.currentThreatTicks=0;m.currentThreatInactiveTicks=0;m.currentThreatResponseTicks=0;m.currentThreatUnableTicks=0;}
   else if(conceded){const assessable=Math.max(0,m.currentThreatTicks-m.currentThreatUnableTicks),ratio=assessable?m.currentThreatInactiveTicks/assessable:0;if(m.currentThreatTicks>=12&&ratio>=.65&&m.currentThreatResponseTicks<=Math.max(2,m.currentThreatTicks*.18))m.uncontestedGoalsAgainst++;m.agencyWindow=[];m.currentThreatTicks=0;m.currentThreatInactiveTicks=0;m.currentThreatResponseTicks=0;m.currentThreatUnableTicks=0;}
   else if(!beforeThreat&&!afterThreat){m.currentThreatTicks=0;m.currentThreatInactiveTicks=0;m.currentThreatResponseTicks=0;m.currentThreatUnableTicks=0;}
   this.duelSpecialInfluenceRemaining[i]=Math.max(0,this.duelSpecialInfluenceRemaining[i]-1);
  }
  this.done=!!this.sim.run('over');return{done:this.done,score:this.score(),observations,decisions,duelMetrics:this.duelMetrics.map(m=>({...m,intents:{...m.intents},techniques:{...m.techniques},executedKeyFrames:{...m.executedKeyFrames},selectedActions:{...m.selectedActions}}))};
 }
 close(){this.sim=null;}
}
module.exports={DeathBallEnvironment,ACTION_KEYS};
