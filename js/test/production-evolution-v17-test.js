// V17 regression coverage: production genome shape, live tactical/special influence,
// and preservation of four independent behavioral specialties in training metadata.
const assert = require('assert');
const {
  PRODUCTION_INTENTS, PRODUCTION_FEATURES, PRODUCTION_SPECIALS,
  blankProductionGenome, normalizeProductionGenome
} = require('../training/policy');
const { DeathBallEnvironment } = require('../training/environment');

const blank = blankProductionGenome();
assert.strictEqual(blank.schema, 4);
assert.strictEqual(PRODUCTION_INTENTS.length, 6);
assert.strictEqual(PRODUCTION_FEATURES.length, 14);
assert.strictEqual(PRODUCTION_SPECIALS.length, 20);
const geneCount = PRODUCTION_INTENTS.length * (1 + PRODUCTION_FEATURES.length)
  + PRODUCTION_SPECIALS.length * (1 + PRODUCTION_FEATURES.length);
assert.strictEqual(geneCount, 390, 'Legacy production-intent and special dimensions remain 390 genes; V18 adds planner genes separately');

const canary = blankProductionGenome();
canary.intentBias.attack = 2.4;
canary.intentBias.defend = -2.4;
canary.specialBias.bat = 2.4;
canary.specialContextWeights.bat.specialFit = 1.8;
const normalized = normalizeProductionGenome(canary);
assert.strictEqual(normalized.intentBias.attack, 2.4);
assert.strictEqual(normalized.specialBias.bat, 2.4);

const env = new DeathBallEnvironment({ seed: 61717, special: 'bat', special2: 'arrow', opponentSpecial: 'warp', opponentSpecial2: 'dash' });
try {
  env.reset(61717, { special: 'bat', special2: 'arrow', opponentSpecial: 'warp', opponentSpecial2: 'dash' });
  env.setProfiles({ 0: canary }, null);
  assert.strictEqual(Number(env.sim.run('AI_EVOLVED_POLICY_PROFILES[0].schema')), 4);
  const evolvedAttack = Number(env.sim.run("aiTacticalEvolutionNudge(players[0], 'attack', 0.5)"));
  const evolvedDefense = Number(env.sim.run("aiTacticalEvolutionNudge(players[0], 'defend', 0.5)"));
  const evolvedBat = Number(env.sim.run("aiTacticalEvolutionSpecialNudge(players[0], {id:'bat',ready:true,trigger:{fit:20},sequence:{scoreDelta:5}}, {urgency:0.2})"));
  assert(evolvedAttack > 0, 'offensive canary must influence the live production tactical ranking');
  assert(evolvedDefense < 0, 'defensive canary must independently influence the live production tactical ranking');
  assert(evolvedBat > 0, 'specialist canary must influence live special arbitration');

  env.setProfiles({}, null);
  const neutralAttack = Number(env.sim.run("aiTacticalEvolutionNudge(players[0], 'attack', 0.5)"));
  const neutralBat = Number(env.sim.run("aiTacticalEvolutionSpecialNudge(players[0], {id:'bat',ready:true,trigger:{fit:20},sequence:{scoreDelta:5}}, {urgency:0.2})"));
  assert.strictEqual(neutralAttack, 0, 'neutral production baseline must have no learned tactical nudge');
  assert.strictEqual(neutralBat, 0, 'neutral production baseline must have no learned special nudge');

  env.setProfiles({ 0: canary }, null);
  for (let i = 0; i < 60 && !env.done; i++) env.stepPolicy();
  assert(Number.isFinite(env.metrics.evolutionAdjustedTicks));
  assert(Number.isFinite(env.metrics.evolutionSpecialAdjustedTicks));
} finally {
  env.close();
}

console.log('V17 production genome, live tactical/special canary, and neutral-baseline tests passed.');
