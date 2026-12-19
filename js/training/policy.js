// Hierarchical action interface for learned policies.
// A policy selects intent -> available technique -> short execution window.
// Technique executors translate that choice into the game's real input keys.
const INTENTS = ['acquire_ball','control_ball','score','defend_goal','pressure_opponent','reposition','escape_danger'];
const TECHNIQUES = ['weighted_grapple_hop','grapple_intercept','dash_intercept','warp_intercept','portal_cross','swap_intercept','direct_chase','grapple_control','controlled_shot','special_attack','evade','recover'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function availableTechniques(o){
 const p=o.self, b=o.ball, d=distance(p,b), list=[];
 const has=(name)=>p.special===name||p.special2===name;
 const ready=(name)=>has(name)&&Math.max(p.cd?.[name]||0,0)<=0;
 if(!p.holdsBall){
  list.push('direct_chase','grapple_intercept');
  if(p.grounded||p.y>o.arena.height*.55) list.push('weighted_grapple_hop');
  if(ready('dash')) list.push('dash_intercept');
  if(ready('warp')&&p.warp) list.push('warp_intercept');
  if(ready('portal')) list.push('portal_cross');
  if(ready('swap')) list.push('swap_intercept');
 } else list.push('grapple_control','controlled_shot');
 if(ready('bat')||ready('arrow')||ready('mines')||ready('awakened')||ready('explode')||ready('boomerang')||ready('barbwire')) list.push('special_attack');
 list.push('evade','recover');
 return [...new Set(list)];
}

// Production-AI evolution schema: learn the six intents that the live tactical
// evaluator actually ranks, plus per-special arbitration preferences. The older
// hierarchical-policy exports remain intact for the standalone research track.
const PRODUCTION_INTENTS = ['defend','counter','attack','secure','support','reposition'];
const PRODUCTION_FEATURES = ['ballThreat','ballNear','hasBall','nearAttackGoal','nearOpponent','stunned','freeBall','ballMovingTowardOwnGoal','opponentHasBall','urgency','specialReady','synergyAvailable','specialFit','sequenceValue'];
const PRODUCTION_SPECIALS = ['dash','plinko','marionette','decoy','arrow','bat','barbwire','warp','awakened','explode','hopper','boomerang','portal','swap','smoke','swerve','mines','split','accelerator','builder'];
function blankProductionGenome(){
 const g={schema:4,intentBias:{},contextWeights:{},specialBias:{},specialContextWeights:{},
  planner:{objectiveBias:{},objectiveContext:{},mobilityBias:{},mobilityContext:{},commitment:0,risk:0}};

 for(const i of PRODUCTION_INTENTS){g.intentBias[i]=0;g.contextWeights[i]={};for(const f of PRODUCTION_FEATURES)g.contextWeights[i][f]=0;}
 for(const id of PRODUCTION_SPECIALS){g.specialBias[id]=0;g.specialContextWeights[id]={};for(const f of PRODUCTION_FEATURES)g.specialContextWeights[id][f]=0;}
 for(const i of PRODUCTION_INTENTS){g.planner.objectiveBias[i]=0;g.planner.objectiveContext[i]={};for(const f of PRODUCTION_FEATURES)g.planner.objectiveContext[i][f]=0;}
 const actions=['baseline-run','baseline-jump','weighted-floor','weighted-cross','wall-arrest'];
 for(const a of actions){g.planner.mobilityBias[a]=0;g.planner.mobilityContext[a]={};for(const f of ['ballThreat','ballNear','freeBall','urgency','grounded','crossingRace','verticalNeed','resourceReady'])g.planner.mobilityContext[a][f]=0;}
 return g;
}
function normalizeProductionGenome(source={}){
 const g=blankProductionGenome();
 // Migrate V14.2 tactical genomes without treating their unrelated legacy
 // technique dimensions as trainable production-AI genes.
 const legacy={defend:['defend_goal','escape_danger'],counter:['pressure_opponent'],attack:['score','control_ball'],secure:['acquire_ball'],support:['reposition'],reposition:['reposition']};
 for(const i of PRODUCTION_INTENTS){
  const keys=source.schema>=3?[i]:(legacy[i]||[i]);
  const values=keys.map(k=>Number(source.intentBias?.[k])||0);
  g.intentBias[i]=values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
  for(const f of PRODUCTION_FEATURES){const vals=keys.map(k=>Number(source.contextWeights?.[k]?.[f])||0);g.contextWeights[i][f]=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0;}
 }
 for(const id of PRODUCTION_SPECIALS){g.specialBias[id]=Number(source.specialBias?.[id])||0;for(const f of PRODUCTION_FEATURES)g.specialContextWeights[id][f]=Number(source.specialContextWeights?.[id]?.[f])||0;}
 for(const i of PRODUCTION_INTENTS){g.planner.objectiveBias[i]=Number(source.planner?.objectiveBias?.[i])||0;for(const f of PRODUCTION_FEATURES)g.planner.objectiveContext[i][f]=Number(source.planner?.objectiveContext?.[i]?.[f])||0;}
 for(const a of Object.keys(g.planner.mobilityBias)){g.planner.mobilityBias[a]=Number(source.planner?.mobilityBias?.[a])||0;for(const f of Object.keys(g.planner.mobilityContext[a]))g.planner.mobilityContext[a][f]=Number(source.planner?.mobilityContext?.[a]?.[f])||0;}
 g.planner.commitment=Number(source.planner?.commitment)||0;g.planner.risk=Number(source.planner?.risk)||0;
 return g;
}
const INTENT_FEATURES=['ballThreat','ballNear','hasBall','nearAttackGoal','nearOpponent','stunned','freeBall','ballMovingTowardOwnGoal','opponentHasBall'];
function intentFeatures(o){
 const p=o.self,e=o.opponent,b=o.ball,a=o.arena;
 const ownGoal=p.team===0?0:a.width, attackGoal=p.team===0?a.width:0;
 const dist=distance(p,b), oppDist=distance(p,e);
 const threat=Math.abs(b.x-ownGoal)<a.width*.28 && ((ownGoal===0&&b.vx<0)||(ownGoal===a.width&&b.vx>0));
 const towardOwn=(ownGoal===0?b.vx<0:b.vx>0);
 return {ballThreat:threat?1:0,ballNear:1-clamp(dist/(a.width*.8),0,1),hasBall:p.holdsBall?1:0,
  nearAttackGoal:1-clamp(Math.abs(b.x-attackGoal)/(a.width*.55),0,1),nearOpponent:1-clamp(oppDist/500,0,1),
  stunned:(p.stun||0)>0?1:0,freeBall:o.freeBall?1:0,
  ballMovingTowardOwnGoal:towardOwn?1:0,opponentHasBall:e.holdsBall?1:0};
}
function selectIntent(o,params={}){
 const p=o.self, f=intentFeatures(o);
 const base={acquire_ball:0.1,control_ball:0.05,score:0,defend_goal:0,pressure_opponent:0,reposition:0,escape_danger:0};
 if(!p.alive)base.escape_danger+=5;
 base.escape_danger+=f.stunned*3;
 base.defend_goal+=f.ballThreat*4+f.ballMovingTowardOwnGoal*.25;
 base.acquire_ball+=f.freeBall*2+f.ballNear*.5;
 base.control_ball+=f.hasBall*3;
 base.score+=f.hasBall*1.5+f.nearAttackGoal*1.4;
 base.pressure_opponent+=f.nearOpponent*.4+(f.opponentHasBall*.8);
 base.reposition+=.2;
 const bias=params.intentBias||{}, weights=params.contextWeights||{};
 let best='reposition',bestScore=-Infinity;
 for(const intent of INTENTS){let score=base[intent]+(Number(bias[intent])||0);for(const feature of INTENT_FEATURES)score+=f[feature]*(Number(weights[intent]?.[feature])||0);if(score>bestScore){bestScore=score;best=intent;}}
 return best;
}
function chooseTechnique(o,intent,available,params={}){
 const p=o.self,b=o.ball, ownGoal=p.team===0?0:o.arena.width;
 const urgent=Math.abs(b.x-ownGoal)<o.arena.width*.25;
 const prefer= intent==='defend_goal' ? ['swap_intercept','warp_intercept','dash_intercept','grapple_intercept','weighted_grapple_hop','direct_chase'] :
  intent==='acquire_ball' ? ['weighted_grapple_hop','warp_intercept','portal_cross','dash_intercept','swap_intercept','grapple_intercept','direct_chase'] :
  intent==='score' ? ['controlled_shot','special_attack','grapple_control'] :
  intent==='control_ball' ? ['grapple_control','controlled_shot','special_attack'] :
  intent==='pressure_opponent' ? ['special_attack','dash_intercept','evade'] : ['recover','evade','direct_chase'];
 if(urgent&&available.includes('swap_intercept')) prefer.unshift('swap_intercept');
 // Learned/evolved biases alter technique selection without removing the safe baseline ordering.
 const bias=params.techniqueBias?.[intent]||{};
 let best=null,bestScore=-Infinity;
 for(let i=0;i<prefer.length;i++){const t=prefer[i];if(!available.includes(t))continue;const score=(prefer.length-i)*0.15+(Number(bias[t])||0);if(score>bestScore){bestScore=score;best=t;}}
 return best||available[0]||'direct_chase';
}
function executeTechnique(o,intent,technique){
 const p=o.self,b=o.ball, dx=b.x-p.x, dy=b.y-p.y, dir=dx>=0?'r':'l';
 const keys={l:false,r:false,up:false,dn:false,z:false,x:false,sp:false,sp2:false};
 const pressSpecial=(id)=>{if(p.special===id)keys.sp=true;else if(p.special2===id)keys.sp2=true;};
 if(technique==='weighted_grapple_hop'){keys[dir]=true;keys.up=true;keys.z=true;keys.x=true;}
 else if(technique==='grapple_intercept'){keys[dir]=true;keys.up=Math.abs(dy)>55;keys.z=true;}
 else if(technique==='dash_intercept'){keys[dir]=true;keys.up=dy< -70;pressSpecial('dash');keys.z=true;}
 else if(technique==='warp_intercept'){pressSpecial('warp');keys[dir]=true;keys.z=true;}
 else if(technique==='portal_cross'){pressSpecial('portal');keys[dir]=true;keys.z=true;}
 else if(technique==='swap_intercept'){pressSpecial('swap');keys[dir]=true;keys.z=true;}
 else if(technique==='grapple_control'){keys.z=true;keys.x=true;keys[dir]=true;keys.up=true;}
 else if(technique==='controlled_shot'){keys.z=false;keys[dir]=true;keys.up=b.y>o.arena.height*.5; if(p.special==='arrow'||p.special2==='arrow')pressSpecial('arrow');}
 else if(technique==='special_attack'){for(const id of ['bat','awakened','explode','mines','boomerang','barbwire','arrow'])if(p.special===id||p.special2===id){pressSpecial(id);break;}keys[dir]=true;}
 else if(technique==='evade'){keys[dx>0?'l':'r']=true;keys.up=true;}
 else if(technique==='recover'){keys[dir]=true;keys.up=p.grounded;keys.z=true;}
 else {keys[dir]=true;keys.z=true;keys.up=Math.abs(dy)>70;}
 return keys;
}

// Upgrade older saved genomes into the current V2 shape. V1 checkpoints only
// contained decisionFrames and techniqueBias; missing V2 maps must be seeded
// with neutral values before mutation/crossover.
function normalizeGenome(source={}){
 const genome={decisionFrames:clamp(Number(source.decisionFrames)||6,1,12),techniqueBias:{},intentBias:{},contextWeights:{}};
 for(const intent of INTENTS){
  genome.techniqueBias[intent]={};genome.intentBias[intent]=Number(source.intentBias?.[intent])||0;genome.contextWeights[intent]={};
  for(const technique of TECHNIQUES)genome.techniqueBias[intent][technique]=Number(source.techniqueBias?.[intent]?.[technique])||0;
  for(const feature of INTENT_FEATURES)genome.contextWeights[intent][feature]=Number(source.contextWeights?.[intent]?.[feature])||0;
 }
 return genome;
}

class HierarchicalPolicy {
 constructor(params={}){this.params={decisionFrames:params.decisionFrames||6,maxCommitFrames:params.maxCommitFrames||12,techniqueBias:params.techniqueBias||{},intentBias:params.intentBias||{},contextWeights:params.contextWeights||{}};this.current=null;this.remaining=0;}
 decide(observation){
  const intent=selectIntent(observation,this.params), available=availableTechniques(observation);
  const technique=chooseTechnique(observation,intent,available,this.params);
  const keys=executeTechnique(observation,intent,technique);
  this.current={intent,technique,keys,available,frames:clamp(this.params.decisionFrames,1,this.params.maxCommitFrames)};
  this.remaining=this.current.frames;
  return {...this.current};
 }
 interrupt(observation){
  if(!this.current)return true;
  const newIntent=selectIntent(observation,this.params);
  return newIntent!==this.current.intent || (this.current.intent==='acquire_ball'&&Math.hypot(observation.ball.x-observation.self.x,observation.ball.y-observation.self.y)>500);
 }
}
module.exports={INTENTS,TECHNIQUES,INTENT_FEATURES,intentFeatures,availableTechniques,selectIntent,chooseTechnique,executeTechnique,normalizeGenome,HierarchicalPolicy,PRODUCTION_INTENTS,PRODUCTION_FEATURES,PRODUCTION_SPECIALS,blankProductionGenome,normalizeProductionGenome};
