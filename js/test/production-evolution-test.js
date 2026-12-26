// Regression coverage for production-AI evolution schema, special arbitration,
// ball-influence fitness telemetry, and legacy checkpoint migration.
const assert = require('assert');
const {
    PRODUCTION_INTENTS, PRODUCTION_FEATURES, PRODUCTION_SPECIALS,
    blankProductionGenome, normalizeProductionGenome
} = require('../training/policy');
const { DeathBallEnvironment } = require('../training/environment');

const blank = blankProductionGenome();
assert.strictEqual(blank.schema, 3);
assert.deepStrictEqual(Object.keys(blank.intentBias).sort(), [...PRODUCTION_INTENTS].sort());
assert.deepStrictEqual(Object.keys(blank.specialBias).sort(), [...PRODUCTION_SPECIALS].sort());
assert(PRODUCTION_FEATURES.includes('specialFit') && PRODUCTION_FEATURES.includes('sequenceValue'));
assert(PRODUCTION_INTENTS.length === 6 && PRODUCTION_SPECIALS.length === 20);
assert(!['transmit','sweep','decoyArrow'].some(id => PRODUCTION_SPECIALS.includes(id)), 'campaign composite plans are excluded from standalone-special genes');

const legacy = normalizeProductionGenome({
    intentBias: { score: 2, control_ball: 1, acquire_ball: 3, defend_goal: 1, escape_danger: -1 },
    contextWeights: { score: { ballNear: 0.8 }, control_ball: { ballNear: 0.4 }, acquire_ball: { freeBall: 1 } }
});
assert.strictEqual(legacy.intentBias.attack, 1.5, 'legacy score/control genes migrate into the live attack intent');
assert.strictEqual(legacy.intentBias.secure, 3, 'legacy acquire-ball genes migrate into secure');
assert.strictEqual(legacy.intentBias.defend, 0, 'legacy defend/escape weights average into a neutral live defend gene');
assert(Math.abs(legacy.contextWeights.attack.ballNear - 0.6) < 1e-9);

const learned = blankProductionGenome();
learned.intentBias.attack = 1;
learned.specialBias.bat = 1.2;
learned.specialBias.arrow = -0.5;
learned.specialContextWeights.arrow.ballThreat = -0.5;
const normalized = normalizeProductionGenome(learned);
assert.strictEqual(normalized.specialBias.bat, 1.2);
assert.strictEqual(normalized.specialBias.arrow, -0.5, 'special genes remain independently addressable');
assert.strictEqual(normalized.specialContextWeights.arrow.ballThreat, -0.5);

const env = new DeathBallEnvironment({ seed: 12345, special: 'bat', special2: 'arrow', opponentSpecial: 'warp', opponentSpecial2: 'dash' });
try {
    env.reset(12345, { special: 'bat', special2: 'arrow', opponentSpecial: 'warp', opponentSpecial2: 'dash' });
    env.setProfiles({ 0: learned });
    assert.strictEqual(Number(env.sim.run('AI_EVOLVED_POLICY_PROFILE.schema')), 3, 'incumbent profile uses the same production genome schema');
    assert.strictEqual(Number(env.sim.run('AI_EVOLVED_POLICY_PROFILES[0].schema')), 3, 'candidate profile uses the production genome schema');
    assert.strictEqual(Number(env.sim.run('AI_EVOLVED_POLICY_PROFILE.enabled')), 0, 'a null incumbent disables evolution for the neutral production baseline');
    const intentNudge = Number(env.sim.run("aiTacticalEvolutionNudge(players[0], 'attack', 0.5)"));
    const batNudge = Number(env.sim.run("aiTacticalEvolutionSpecialNudge(players[0], {id:'bat',ready:true,trigger:{fit:20},sequence:{scoreDelta:5}}, ai[0].tactical || {urgency:0.2})"));
    const arrowNudge = Number(env.sim.run("aiTacticalEvolutionSpecialNudge(players[0], {id:'arrow',ready:true,trigger:{fit:20},sequence:{scoreDelta:5}}, ai[0].tactical || {urgency:0.2})"));
    assert(intentNudge > 0, 'schema-3 intent preferences reach the production tactical ranking');
    assert(batNudge > 0, 'special preferences reach the production special arbitration layer');
    assert(arrowNudge < 0, 'a different special can learn a separate contextual preference');
    const arbitration = env.sim.run(`(() => {
        resetMatch(); setAILevel(10); twoSpecials = true;
        const me = players[0], A = ai[0]; me.special = 'bat'; me.special2 = 'arrow'; me.cd.bat = 0; me.cd.arrow = 0;
        players[1].x = me.x + 110; players[1].y = me.y;
        A.tactical = { level: 10, intent: 'attack', urgency: 0, candidates: [{ intent: 'attack', urgency: 0 }] };
        const result = aiTacticalArbitrateSpecials(me, A, me.slots());
        return { batReady: !!result.proposals.find(p => p.id === 'bat')?.ready,
            batNudge: result.proposals.find(p => p.id === 'bat')?.evolutionNudge || 0,
            totalNudge: A.tactical.evolutionSpecialNudgeAbs || 0 };
    })()`);
    assert(arbitration.batReady && arbitration.batNudge > 0 && arbitration.totalNudge > 0, 'learned special preference is applied inside live special arbitration');
    for (let i = 0; i < 90 && !env.done; i++) env.stepPolicy();
    assert(Number.isFinite(env.metrics.ballInfluenceGain), 'native production simulation records purposeful ball-trajectory influence');
    assert(Number.isFinite(env.metrics.specialBallInfluenceGain), 'special influence is measured independently of direct possession');
    assert(Number.isFinite(env.metrics.defensiveSaves), 'defensive save events are tracked');
    for (const key of ['attributedGoalsFor','unattributedGoalsFor','uncontestedGoalsAgainst','defensiveThreatTicks','defensiveInactiveTicks','defensiveResponseTicks','defensiveUnableTicks']) assert(Number.isFinite(env.metrics[key]), `V16 ${key} telemetry is initialized`);
    // Attribution must credit purposeful ball movement without requiring possession.
    env.reset(12346, { special: 'bat', special2: 'arrow', opponentSpecial: 'warp', opponentSpecial2: 'dash' });
    const agencyObs = (x) => ({ arena: { width: 1000 }, self: { team: 0, x: x, y: 400, alive: true, stun: 0, holdsBall: false, rope: true, pending: false }, opponent: { stun: 0 }, ball: { x, y: 400, vx: 0, vy: 0 } });
    env._recordBallInfluence(agencyObs(500), agencyObs(530), [], {});
    env._recordBallInfluence(agencyObs(530), agencyObs(560), [], {});
    env._recordBallInfluence(agencyObs(560), agencyObs(560), [], { scored: true });
    assert.strictEqual(env.metrics.attributedGoalsFor, 1, 'a grapple-driven goal is attributed even without direct possession');

    // A defender who remains still and able to act throughout a goal-threat window
    // should be diagnosed as conceding uncontestedly.
    env.reset(12347, { special: 'bat', special2: 'arrow', opponentSpecial: 'warp', opponentSpecial2: 'dash' });
    const threatObs = { arena: { width: 1000 }, self: { team: 0, x: 500, y: 500, alive: true, stun: 0, holdsBall: false, rope: false, pending: false }, opponent: { stun: 0 }, ball: { x: 100, y: 200, vx: -200, vy: 0 } };
    for (let i = 0; i < 20; i++) env._recordBallInfluence(threatObs, threatObs, [], {});
    env._recordBallInfluence(threatObs, threatObs, [], { conceded: true });
    assert.strictEqual(env.metrics.uncontestedGoalsAgainst, 1, 'prolonged, voluntary defensive inactivity during a goal threat is attributed as an uncontested concession');

    // Historical league duels use the same agency/concession diagnostics.
    env.resetDuel(12348, learned, blank, { special0: 'bat', special20: 'arrow', special1: 'warp', special21: 'dash' });
    env.stepDuelPolicy();
    for (const key of ['attributedGoalsFor','unattributedGoalsFor','uncontestedGoalsAgainst','defensiveThreatTicks','defensiveInactiveTicks']) assert(Number.isFinite(env.duelMetrics[0][key]), `league duel records V16 ${key}`);
} finally {
    env.close();
}

console.log('Production AI evolution schema, arbitration, migration, and telemetry tests passed.');
