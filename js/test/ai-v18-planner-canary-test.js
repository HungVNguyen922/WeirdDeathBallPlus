require('./ai-source.js');
// V18 behavioral planner canary: verifies learned genes alter live decision scores.
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'../game/ai-planner.js'),'utf8');
const context={
 W:1800,H:900,DT:1/120,AI_GRIP_MIN:0.1,AI_MOBILITY_MIN_GAIN:42,
 ball:{x:1350,y:420,vx:0,vy:0},players:[],
 aiLeft:team=>team===0,ai:{},aiTickN:1,
 AI_EVOLVED_POLICY_PROFILE:null,AI_EVOLVED_POLICY_PROFILES:Object.create(null),
 Math
};
vm.createContext(context);vm.runInContext(src,context);
const me={id:0,team:0,x:300,y:500,r:24,ground:true,gCharge:1,onBall:false,tball:null,stunT:0};
context.players=[me];
const genome=()=>({planner:{objectiveBias:{attack:2,defend:0},objectiveContext:{},mobilityBias:{'weighted-floor':2,'baseline-run':-2},mobilityContext:{},commitment:0,risk:0}});
context.AI_EVOLVED_POLICY_PROFILES[0]={schema:4,enabled:true,strength:1,genome:genome()};
const attackA=context.aiPlannerObjectiveNudge(me,'attack',0);
const moveA=context.aiPlannerMobilityBias(me,'weighted-floor',false,0);
context.AI_EVOLVED_POLICY_PROFILES[0]={schema:4,enabled:true,strength:1,genome:{planner:{objectiveBias:{attack:-2},objectiveContext:{},mobilityBias:{'weighted-floor':-2,'baseline-run':2},mobilityContext:{},commitment:0,risk:0}}};
const attackB=context.aiPlannerObjectiveNudge(me,'attack',0);
const moveB=context.aiPlannerMobilityBias(me,'weighted-floor',false,0);
assert(attackA>0&&attackB<0,'opposing genomes must produce opposing objective scores');
assert(moveA>0&&moveB<0,'opposing genomes must produce opposing mobility scores');
assert.notStrictEqual(attackA,attackB);assert.notStrictEqual(moveA,moveB);
context.AI_EVOLVED_POLICY_PROFILES[0]={schema:4,enabled:true,strength:1,genome:{planner:{objectiveBias:{},objectiveContext:{},mobilityBias:{},mobilityContext:{},commitment:2,risk:2}}};
const riskyThreshold=context.aiPlannerMobilityThreshold(me,false),committedDuration=context.aiPlannerCommitDuration(me,'weighted-floor');
context.AI_EVOLVED_POLICY_PROFILES[0]={schema:4,enabled:true,strength:1,genome:{planner:{objectiveBias:{},objectiveContext:{},mobilityBias:{},mobilityContext:{},commitment:-2,risk:-2}}};
assert(context.aiPlannerMobilityThreshold(me,false)>riskyThreshold,'risk gene must change the required mobility advantage');
assert(context.aiPlannerCommitDuration(me,'weighted-floor')<committedDuration,'commitment gene must change mobility follow-through duration');
const tactical=fs.readFileSync(path.join(__dirname,'../game/ai-tactical.js'),'utf8');
const ai=fs.readFileSync(path.join(__dirname,'../game/ai.js'),'utf8');
assert(tactical.includes('aiPlannerObjectiveNudge')&&tactical.includes('plannerNudge'),'objective planner must be wired into live tactical ranking');
assert(ai.includes('aiPlannerMobilityBias')&&ai.includes('mobility-selection'),'mobility planner must be wired into live rollout selection');
console.log('V18 behavioral planner canary passed:',{attackA,attackB,moveA,moveB});
