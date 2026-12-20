// V25 delayed sequence attribution. Uses observed score-differential change at multiple
// horizons, context matching, and competing sequences before changing existing sequenceValue genes.
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const HORIZONS=[30,120,360];
function scoreDiff(e){const s=e?.score||e?.observation?.score;return Array.isArray(s)&&s.length>1?Number(s[0])-Number(s[1]):null;}
function contextKey(e){
 const o=e?.observation||{},p=o.self||{},b=o.ball||{};
 const d=Math.hypot((Number(p.x)||0)-(Number(b.x)||0),(Number(p.y)||0)-(Number(b.y)||0));
 return `${p.holdsBall?1:0}:${Math.min(4,Math.floor(d/180))}:${Math.abs(Number(b.x)||0)<300?1:0}`;
}
function analyzeSequenceTrace(trace,opts={}){
 const minSupport=Math.max(2,Number(opts.minSupport)||4),events=(trace||[]).filter(e=>Number.isFinite(e.tick)&&e.intent&&scoreDiff(e)!==null).sort((a,b)=>a.tick-b.tick);
 const aggregates=new Map();
 for(let i=0;i<events.length;i++){
  const start=events[i],base=scoreDiff(start),ctx=contextKey(start);
  for(const length of [2,3,4]){
   const endIndex=i+length-1;if(endIndex>=events.length)continue;
   const part=events.slice(i,endIndex+1);
   if(part.some((e,j)=>j&&e.tick-part[j-1].tick>45))continue;
   const pattern=part.map(e=>`${e.intent}:${e.selectedAction||'none'}`).join('>');
   const last=part.at(-1),entry=aggregates.get(pattern)||{pattern,intent:last.intent,context:ctx,n:0,h:Object.fromEntries(HORIZONS.map(h=>[h,[]]))};
   if(entry.context!==ctx)continue;
   for(const h of HORIZONS){
    const future=events.find(e=>e.tick>=last.tick+h);
    if(future){const delta=scoreDiff(future)-base;if(Number.isFinite(delta))entry.h[h].push(delta);}
   }
   entry.n=Math.max(entry.n,entry.h[30].length);aggregates.set(pattern,entry);
  }
 }
 const rows=[...aggregates.values()].filter(x=>x.n>=minSupport).map(x=>{
  const means={},variance={};for(const h of HORIZONS){const a=x.h[h],mean=a.reduce((s,v)=>s+v,0)/Math.max(1,a.length);means[h]=Number(mean.toFixed(3));variance[h]=Number((a.reduce((s,v)=>s+(v-mean)**2,0)/Math.max(1,a.length)).toFixed(3));}
  return{pattern:x.pattern,intent:x.intent,support:x.n,means,variance,confidence:Number(Math.min(0.95,x.n/(x.n+5)/(1+variance[120]/100)).toFixed(3))};
 }).sort((a,b)=>(b.means[120]*b.confidence)-(a.means[120]*a.confidence));
 const byIntent={};for(const intent of ['defend','counter','attack','secure','support','reposition']){
  const group=rows.filter(r=>r.intent===intent);if(!group.length)continue;
  const weighted=group.reduce((s,r)=>s+r.means[120]*r.confidence*Math.min(1,r.support/8),0);
  const weight=group.reduce((s,r)=>s+r.confidence*Math.min(1,r.support/8),0);
  if(weight)byIntent[intent]=Number(clamp(weighted/weight/18,-0.22,0.22).toFixed(4));
 }
 return{schema:1,patterns:rows.slice(0,24),supportedPatterns:rows.length,observations:events.length,preferenceDelta:byIntent,horizons:HORIZONS,method:'score-differential change at +30/+120/+360 ticks; context-bucketed; minimum-support filtered'};
}
function applySequencePreferences(genome,analysis){
 if(!genome?.contextWeights)return genome;
 for(const [intent,delta] of Object.entries(analysis?.preferenceDelta||{})){
  const old=Number(genome.contextWeights[intent]?.sequenceValue)||0;
  genome.contextWeights[intent].sequenceValue=Number(clamp(old+delta,-2.5,2.5).toFixed(4));
 }
 return genome;
}
module.exports={analyzeSequenceTrace,applySequencePreferences};
