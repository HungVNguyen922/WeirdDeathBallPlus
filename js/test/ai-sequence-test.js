// Checks sequence-aware timing estimates, follow-up planning, and opponent-pattern sampling.
// Run: node js/test/ai-sequence-test.js
const { loadSim, SIM_FILES } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim();
check(SIM_FILES.includes('js/game/ai-sequence.js'), 'Node simulation loads the sequence planner');
check(sim.run('typeof aiSequenceEvaluateSpecial === "function" && typeof aiSequenceTiming === "function"'), 'sequence timing and evaluation functions are available');
check(sim.run('typeof AI_SPECIAL_EXECUTION_PROFILES === "object" && typeof aiSpecialExecutionPhase === "function"'), 'per-special execution adapters are available');
const adapterCoverage = sim.run(`(() => {
    const ids = Object.values(AI_SPECIAL_CATEGORIES).flat();
    return { ids, profiled: ids.filter(id => !!AI_SPECIAL_EXECUTION_PROFILES[id]), count: Object.keys(AI_SPECIAL_EXECUTION_PROFILES).length };
})()`);
check(adapterCoverage.profiled.length === adapterCoverage.ids.length, 'every registered player special has an execution adapter');
check(sim.run(`(() => {
    const me = players[0], A = ai[0];
    A.sp = { id: 'bat' };
    me.casts = [{ type: 'bat', charging: true }];
    const phase = aiSpecialExecutionPhase(me, A, { action: 'bat' });
    me.casts[0].charging = false;
    const released = aiSpecialExecutionPhase(me, A, { action: 'bat' });
    return phase.phase === 'charge' && released.phase === 'swing';
})()`), 'bat adapter distinguishes charging from the released swing');
check(sim.run(`(() => {
    const me = players[0], profile = AI_SPECIAL_EXECUTION_PROFILES.dash;
    me.cd.dash = 0; me.cd.dash2 = 3;
    const before = aiSpecialExecutionCooldownSnapshot(me, profile);
    me.cd.dash = DASH_COOLDOWN;
    return aiSpecialExecutionCooldownAdvanced(me, profile, before);
})()`), 'dash adapter detects the selected dash slot even when the other dash has a longer cooldown');
check(sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[0];
    A.sp = { id: 'bat' };
    aiSequenceOnSpecialStart(me, A, { id: 'bat', slotIndex: 0, tactical: { intent: 'attack' } });
    me.casts = [{ type: 'bat', charging: true }];
    aiSequenceAdvance(me, A);
    return A.sequenceExecution.adapter.input === 'hold-aim-release' && A.sequenceExecution.adapter.observedPhase === 'charge';
})()`), 'live sequence execution records the special-specific input contract and observed phase');
const metrics = sim.run(`(() => {
    const me = players[0], d = { level: 10, horizon: 4.9, intent: 'attack', urgency: 0.4 };
    const dash = aiSequenceTiming(me, 'dash', d, null);
    const arrow = aiSequenceTiming(me, 'arrow', d, players[1]);
    const bat = aiSequenceTiming(me, 'bat', d, players[1]);
    return { dash: dash.cast, arrowCharge: arrow.charge, batCharge: bat.charge, batCast: bat.cast,
        constants: [DASH_CAST, ARROW_CHARGE_T, BAT_CHARGE_T, BAT_T] };
})()`);
check(metrics.dash === metrics.constants[0], 'dash timing is read directly from DASH_CAST');
check(metrics.arrowCharge > 0 && metrics.arrowCharge <= metrics.constants[1], 'arrow charge estimate stays within ARROW_CHARGE_T');
check(metrics.batCharge > 0 && metrics.batCharge <= metrics.constants[2] && metrics.batCast === metrics.constants[3], 'bat charge and swing timing use BAT_CHARGE_T and BAT_T');
const plan = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0];
    players[1].x = me.x + 180; players[1].y = me.y + 20;
    players[1].vx = -120; players[1].vy = 0;
    const d = { level: 10, horizon: 4.9, intent: 'attack', urgency: 0.4 };
    const p = aiSequenceEvaluateSpecial(me, A, 'arrow', d);
    aiSequenceCommit(A, { id: 'arrow', sequence: p });
    const firstTick = A.sequencePlan.startedAtTick;
    aiTickN++;
    aiSequenceCommit(A, { id: 'arrow', sequence: p });
    return { p, saved: A.sequencePlan, firstTick };
})()`);
check(Number.isFinite(plan.p.scoreDelta) && Number.isFinite(plan.p.timing.delay), 'sequence scoring returns finite timing and value');
check(plan.p.followup === 'reposition', 'projectile attack includes a deliberate follow-up step');
check(plan.saved.startedAtTick === plan.firstTick, 'a continuing action preserves its original commitment timestamp');
const synergyFollow = sim.run(`(() => {
    resetMatch(); const me = players[0], A = ai[0];
    const sequence = aiSequenceEvaluateSpecial(me, A, 'hopper', { level: 10, horizon: 4.9, intent: 'reposition', urgency: 0.2 });
    aiSequenceCommit(A, { id: 'hopper', slot: 0, sequence, synergy: { id: 'hopper-bat-drop', lead: 'hopper', follow: 'bat' } });
    return { plan: A.sequencePlan.followup, execution: A.sequenceExecution.followup };
})()`);
check(synergyFollow.plan === 'attack' && synergyFollow.execution === 'attack', 'a validated Bat follow-up is carried into both the sequence plan and execution lifecycle');
check(typeof plan.saved.reason === 'string' && plan.saved.reason.length > 0, 'stored sequence plan explains its timing and follow-up');
const playTiming = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[0];
    const d = { level: 10, horizon: 4.9, intent: 'attack', urgency: 0.2, eta: 0.2 };
    const arrow = aiSequenceEvaluateSpecial(me, A, 'arrow', d, { plan: { kind: 'ball', charge: 0.35 } });
    const mines = aiSequenceEvaluateSpecial(me, A, 'mines', { ...d, eta: 0.01 });
    return { arrowCharge: arrow.timing.charge, expectedArrowCharge: ARROW_CHARGE_T * 0.35, arrowPlan: arrow.playbook, minesPlan: mines.playbook, canBeat: mines.timingWindow.canBeatThreat, latest: mines.timingWindow.latestStart };
})()`);
check(Math.abs(playTiming.arrowCharge - playTiming.expectedArrowCharge) < 1e-9, 'arrow timing uses the selected trajectory plan charge target');
check(playTiming.arrowPlan.includes('release-on-intercept'), 'arrow playbook sequences opponent read, aim, release, and follow-through');
check(playTiming.minesPlan.includes('wait-for-target-or-ball') && playTiming.minesPlan.includes('detonate-on-positive-value'), 'mine playbook plans planting ahead of a later detonation window');
check(playTiming.canBeat === false && playTiming.latest === 0, 'timing window identifies when a staged action cannot beat an imminent threat');

const lifecycle = sim.run(`(() => {
    resetMatch(); setAILevel(10);
    const me = players[0], A = ai[0];
    me.cd.arrow = 0;
    const seq = aiSequenceEvaluateSpecial(me, A, 'arrow', { level: 10, horizon: 4.9, intent: 'attack', urgency: 0.2 });
    aiSequenceCommit(A, { id: 'arrow', slot: 0, sequence: seq });
    const selected = A.sequenceExecution.phase;
    aiSequenceOnSpecialStart(me, A, { id: 'arrow', slotIndex: 0, tactical: { intent: 'attack' } });
    const executing = A.sequenceExecution.phase;
    me.cd.arrow = ARROW_COOLDOWN;
    aiSequenceAdvance(me, A);
    const afterEffect = A.sequenceExecution.phase;
    const followup = aiSequenceFollowupIntent(A);
    A.tactical = { candidates: [{ intent: 'defend', urgency: 0.95 }] };
    aiSequenceAdvance(me, A);
    return { selected, executing, afterEffect, followup, interrupted: A.sequenceExecution.phase, planPhase: A.sequencePlan.phase };
})()`);
check(lifecycle.selected === 'selected' && lifecycle.executing === 'executing', 'sequence lifecycle moves from selection into handler execution');
check(lifecycle.afterEffect === 'followup' && lifecycle.followup === 'reposition', 'confirmed ability effect advances into its planned follow-up');
check(lifecycle.interrupted === 'complete' && lifecycle.planPhase === 'complete', 'urgent defensive opportunity supersedes follow-through cleanly');
const followupPolicy = sim.run(`(() => {
    resetMatch(); const me = players[0], A = ai[0];
    A.sequenceExecution = { action: 'arrow', phase: 'followup', followup: 'counter', followupUntilTick: aiTickN + 60 };
    A.tactical = { intent: 'attack', candidates: [{ intent: 'attack', urgency: 0.2 }] };
    A.tacticalTick = aiTickN;
    aiTacticalSelectFocus(me, A, ball);
    const adapted = A.tactical.intent;
    A.tactical = { intent: 'defend', candidates: [{ intent: 'defend', urgency: 0.96 }, { intent: 'attack', urgency: 0.2 }] };
    A.tacticalTick = aiTickN;
    aiTacticalSelectFocus(me, A, ball);
    return { adapted, protectedIntent: A.tactical.intent };
})()`);
check(followupPolicy.adapted === 'counter', 'follow-up intent influences the next tactical arbitration');
check(followupPolicy.protectedIntent === 'defend', 'urgent defense remains authoritative over the follow-up intent');

if (fails) process.exit(1);
console.log('\nAll sequence planner checks passed.');
