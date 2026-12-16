// Bounded match telemetry for proposal -> selection -> execution -> outcome.
const { loadSim } = require('../server/sim-node.js');
const sim = loadSim();
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };

const lifecycle = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id];
    me.cd.dash = 0;
    const synergy = { id: 'test-dash-bat', lead: 'dash', follow: 'bat', scoreBonus: 16, confidence: 0.8,
        evidence: { projectedGap: 90, reach: 110 } };
    aiSynergyTelemetryProposal(A, [synergy]);
    aiSynergyTelemetryProposal(A, [synergy]); // same stable proposal should be coalesced
    const proposal = { id: 'dash', slot: 0, score: 76, synergy };
    aiSynergyTelemetrySelected(A, proposal, 60, 14);
    aiSynergyTelemetrySelected(A, proposal, 60, 14); // same active selection should not double count
    aiSequenceCommit(A, { ...proposal, sequence: { playbook: ['dash', 'bat'], timing: { delay: 0.1 }, followup: 'attack', commitment: 0.2, confidence: 0.8, reason: 'test' } });
    aiSequenceOnSpecialStart(me, A, { id: 'dash', slotIndex: 0, tactical: { intent: 'attack' } });
    me.cd.dash = DASH_COOLDOWN;
    A.sp = null;
    aiTickN += 1;
    aiSequenceAdvance(me, A);
    const afterEffect = JSON.parse(JSON.stringify(A.synergyTelemetry));
    me.cd.bat = 0;
    aiSequenceOnSpecialStart(me, A, { id: 'bat', slotIndex: 1, tactical: { intent: 'attack' } });
    me.cd.bat = BAT_COOLDOWN;
    aiTickN += 1;
    aiSequenceAdvance(me, A);
    aiTickN += 73;
    A.tactical = { candidates: [] };
    aiSequenceAdvance(me, A);
    return { afterEffect, final: A.synergyTelemetry, snapshot: aiSynergyTelemetrySnapshot() };
})()`);
check(lifecycle.afterEffect.counts.proposalSamples === 1, 'stable repeated synergy proposals are coalesced into one measured opportunity');
check(lifecycle.afterEffect.counts.selected === 1, 'a selected synergy is counted once rather than once per arbitration tick');
check(lifecycle.afterEffect.counts.started === 1, 'the real lead-special handler start is recorded');
check(lifecycle.afterEffect.counts.effectConfirmed === 1, 'effect confirmation requires an observed cooldown/effect transition');
check(lifecycle.final.counts.followupStarted === 1 && lifecycle.final.counts.followupEffectConfirmed === 1, 'the actual follow-up special start and effect are measured separately');
check(lifecycle.final.counts.completed === 1 && lifecycle.final.counts.aborted === 0, 'successful effect plus completed follow-through is recorded as completed');
check(lifecycle.final.byId['test-dash-bat'].sampledPriorityBonus === 16, 'telemetry retains the evaluator priority delta for later comparison');
check(lifecycle.snapshot.totals.completed === 1 && lifecycle.snapshot.agents.length > 0, 'a compact cross-agent snapshot is available for match analysis');
check(lifecycle.snapshot.totals.followupStarted === 1 && lifecycle.snapshot.totals.followupEffectConfirmed === 1, 'the cross-agent snapshot includes follow-up execution metrics');

const failed = sim.run(`(() => {
    resetMatch();
    const me = players[0], A = ai[me.id];
    const synergy = { id: 'test-hopper-bat', lead: 'hopper', follow: 'bat', scoreBonus: 14, confidence: 0.6 };
    aiSynergyTelemetrySelected(A, { id: 'hopper', score: 50, synergy }, 36, 14);
    aiSequenceCommit(A, { id: 'hopper', slot: 0, score: 50, synergy,
        sequence: { playbook: ['hop', 'bat'], timing: { delay: 0.1 }, followup: 'attack', commitment: 0.2, confidence: 0.6, reason: 'test' } });
    aiTickN += 31;
    aiSequenceAdvance(me, A);
    return A.synergyTelemetry;
})()`);
check(failed.counts.selected === 1 && failed.counts.aborted === 1, 'a selected setup that never starts is counted as an aborted attempt');


const arbitration = sim.run(`(() => {
    resetMatch(); const A = ai[0];
    const synergy = { id: 'test-decision-shift', lead: 'hopper', follow: 'bat', scoreBonus: 20 };
    const candidate = { id: 'hopper', slot: 0, ready: true, score: 65, synergy };
    const ordinary = { score: 50 };
    aiSynergyTelemetryArbitration(A, [candidate], ordinary, candidate, 10);
    return A.synergyTelemetry;
})()`);
check(arbitration.counts.arbitrations === 1 && arbitration.counts.changedDecision === 1, 'telemetry identifies when a synergy bonus changes the arbitration winner');
check(arbitration.byId['test-decision-shift'].wouldWinWithoutBonus === 0, 'telemetry distinguishes genuine synergy-driven selections from candidates that already won alone');

const roundPersistence = sim.run(`(() => {
    resetMatch(); const A = ai[0];
    const synergy = { id: 'round-persist', lead: 'hopper', follow: 'bat', scoreBonus: 10 };
    aiSynergyTelemetrySelected(A, { id: 'hopper', score: 40, synergy }, 30, 10);
    aiReset(0);
    const afterRound = A.synergyTelemetry;
    resetMatch();
    return { preserved: afterRound && afterRound.counts.selected === 1 && afterRound.counts.aborted === 1, cleared: !A.synergyTelemetry };
})()`);
check(roundPersistence.preserved, 'telemetry survives a round reset while unfinished attempts are marked aborted');
check(roundPersistence.cleared, 'starting a new match clears the previous match telemetry');


const controlScale = sim.run(`(() => {
    resetMatch(); const p = { score: 40 }, s = { scoreBonus: 18 };
    setAISynergyBonusScale(0); aiTacticalApplySynergyBonus(p, s);
    const control = { score: p.score, applied: s.appliedScoreBonus, scale: aiSynergyBonusScale };
    p.score = 40; setAISynergyBonusScale(0.5); aiTacticalApplySynergyBonus(p, s);
    const half = { score: p.score, applied: s.appliedScoreBonus };
    setAISynergyBonusScale(1);
    return { control, half, restored: aiSynergyBonusScale };
})()`);
check(controlScale.control.score === 40 && controlScale.control.applied === 0, 'control matches retain synergy recognition while disabling its arbitration bonus');
check(controlScale.half.score === 49 && controlScale.half.applied === 9 && controlScale.restored === 1, 'bonus scaling supports graded experiments and restores normal behavior');


const liveControl = sim.run(`(() => {
    resetMatch(); twoSpecials = true;
    const me = players[0], foe = players.find(q => q.team !== me.team);
    me.special = 'dash'; me.special2 = 'bat'; me.cd.dash = 0;
    me.x = 150; me.y = 300; me.vx = me.vy = 0; me.ground = false;
    foe.x = 380; foe.y = 300; foe.vx = foe.vy = 0;
    const dash = { id: 'dash', score: 40, ready: true, trigger: { eligible: true } };
    const bat = { id: 'bat', score: 35, ready: true, trigger: { eligible: true } };
    setAISynergyBonusScale(0);
    const synergies = aiTacticalEvaluateSynergies(me, ai[me.id], me.slots(), [dash, bat]);
    const result = { count: synergies.length, score: dash.score, applied: dash.synergy && dash.synergy.appliedScoreBonus };
    setAISynergyBonusScale(1); return result;
})()`);
check(liveControl.count === 1 && liveControl.score === 40 && liveControl.applied === 0, 'the live evaluator still detects the synergy in control mode but does not boost its candidate score');

const ring = sim.run(`(() => {
    resetMatch(); const A = ai[0];
    for (let i = 0; i < 220; i++) aiSynergyTelemetryEvent(A, 'sample', { i });
    return { size: A.synergyTelemetry.events.length, first: A.synergyTelemetry.events[0].i, last: A.synergyTelemetry.events.at(-1).i };
})()`);
check(ring.size === 160 && ring.last === 219, 'event history is bounded and retains the newest match evidence');

if (fails) process.exit(1);
console.log('\nAll synergy telemetry checks passed.');
