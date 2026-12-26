const assert=require('assert');
const {DeathBallEnvironment}=require('../training/environment');
const env=new DeathBallEnvironment({opponentAI:true,policy:{intentBias:{secure:1}}});
try{
 const simIdentity=env.sim;const o=env.reset(12345,{policy:{intentBias:{secure:1}}});const initialX=o.self.x;
 assert(o.self&&o.opponent&&o.ball&&o.arena);assert(o.self.special&&o.self.special2);
 assert.strictEqual(env.sim.run('ai[0].on && ai[1].on'),true,'both contestants must use the production AI');
 assert.strictEqual(Object.prototype.hasOwnProperty.call(o.self,'health'),false,'player size must not be mislabeled as health');
 const step=env.stepPolicy();assert(step.observation&&Number.isFinite(step.reward));assert(step.info.decision,'production tactical decision telemetry should be returned');
 assert(['defend','counter','attack','secure','support','reposition'].includes(step.info.decision.intent));
 env.reset(12345,{policy:{intentBias:{secure:1}}});const again=env.observe();assert.strictEqual(env.sim,simIdentity,'environment reset should reuse its isolated simulation VM');assert.strictEqual(initialX,again.self.x,'reset should reproduce initial state for the same seed');
 console.log('Production AI training environment test passed');
}finally{env.close();}
