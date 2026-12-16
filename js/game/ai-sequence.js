// SEQUENCE-AWARE AI PLANNER
// Reads the real ability timings from physics/constants.js. This layer estimates
// when an action can matter, how long it commits the player, and what follow-up
// it creates. It never changes physics or bypasses the normal ability handlers.
// Load after ai-tactical.js.

const AI_SEQUENCE_PROFILES = Object.freeze({
    dash:        () => ({ cast: DASH_CAST, commit: DASH_CAST, recovery: 0, cooldown: DASH_COOLDOWN, kind: 'mobility' }),
    plinko:      () => ({ cast: PLINKO_CAST, commit: PLINKO_CAST, recovery: 0, cooldown: PLINKO_COOLDOWN, kind: 'setup' }),
    marionette:  () => ({ cast: 0, charge: MARIONETTE_CHARGE_T, commit: MARIONETTE_CHARGE_T, recovery: 0, cooldown: MARIONETTE_COOLDOWN, kind: 'aimed-projectile' }),
    decoy:       () => ({ cast: DECOY_CAST, commit: DECOY_CAST, recovery: 0, cooldown: DECOY_COOLDOWN, kind: 'setup' }),
    arrow:       () => ({ cast: 0, charge: ARROW_CHARGE_T, commit: ARROW_CHARGE_T, recovery: 0, cooldown: ARROW_COOLDOWN, turn: ARROW_TURN, kind: 'aimed-projectile' }),
    bat:         () => ({ cast: BAT_T, charge: BAT_CHARGE_T, commit: BAT_T + BAT_CHARGE_T, recovery: 0, cooldown: BAT_COOLDOWN, kind: 'melee' }),
    barbwire:    () => ({ cast: 0, commit: 0, maxHold: BARBWIRE_MAX_T, cooldownRatio: BARBWIRE_CD_RATIO, kind: 'held-control' }),
    warp:        () => ({ cast: 0, commit: 0, recovery: 0, cooldown: WARP_COOLDOWN, kind: 'mobility', staged: true }),
    awakened:    () => ({ cast: 0, commit: 0, effectDuration: AWAKENED_T, cooldown: AWAKENED_COOLDOWN, kind: 'buff' }),
    explode:     () => ({ cast: 0, commit: 0, recovery: 0, cooldown: EXPLODE_COOLDOWN, kind: 'burst' }),
    hopper:      () => ({ cast: 0, commit: 0, maxDuration: HOPPER_HOP_T, effectDuration: HOPPER_GRACE, cooldown: HOPPER_COOLDOWN, kind: 'mobility' }),
    boomerang:   () => ({ cast: 0, commit: 0, recovery: 0, cooldown: BOOMERANG_COOLDOWN, kind: 'projectile' }),
    portal:      () => ({ cast: 0, commit: 0, recovery: 0, cooldown: PORTAL_COOLDOWN, turn: PORTAL_TURN, kind: 'setup', staged: true }),
    swap:        () => ({ cast: 0, commit: 0, recovery: 0, cooldown: SWAP_COOLDOWN, turn: SWAP_TURN, kind: 'mobility', staged: true }),
    smoke:       () => ({ cast: 0, commit: 0, effectDuration: SMOKE_T, cooldown: SMOKE_COOLDOWN, kind: 'information' }),
    swerve:      () => ({ cast: 0, commit: 0, recovery: 0, cooldown: SWERVE_COOLDOWN, kind: 'ball-control' }),
    mines:       () => ({ cast: MINE_CAST, commit: MINE_CAST, recovery: 0, cooldown: MINE_COOLDOWN, kind: 'trap' }),
    split:       () => ({ cast: 0, commit: 0, effectDuration: SPLIT_LOCK, switchLock: SPLIT_SWITCH_LOCK, cooldown: SPLIT_COOLDOWN, kind: 'mobility' }),
    accelerator: () => ({ cast: ACCELERATOR_CAST, commit: ACCELERATOR_CAST, recovery: 0, cooldown: ACCELERATOR_COOLDOWN, kind: 'setup' }),
    builder:     () => ({ cast: 0, commit: 0, recovery: 0, cooldown: BUILDER_COOLDOWN, kind: 'setup' })
});

// Per-special execution adapters. These describe the real input protocol and the
// state transitions exposed by the existing physics/AI handlers. They do not
// synthesize inputs or duplicate cast timing; they observe the authoritative
// Player cast state and cooldown/effect state.
// Playbooks describe the intended order of setup, execution and capitalization.
// They are strategic guidance only: existing handlers still perform movement,
// casts, aiming, placement and release using the live game state.
const AI_SEQUENCE_PLAYBOOKS = Object.freeze({
    arrow:       ['read-opponent', 'aim-and-charge', 'release-on-intercept', 'reposition-or-counter'],
    bat:         ['hold-charge', 'release-on-confirmed-hit-window', 'capitalize-or-recover'],
    barbwire:    ['approach-intercept-line', 'hook', 'control-tether', 'release-and-reposition'],
    marionette:  ['read-ball-and-opponents', 'choose-shove-vector-and-charge', 'release-shove', 'capitalize'],
    mines:       ['move-to-safe-planting-lane', 'plant-or-stack', 'wait-for-target-or-ball', 'detonate-on-positive-value'],
    portal:      ['place-first-anchor', 'complete-useful-pair', 'traverse-on-advantage', 'reposition'],
    accelerator:['place-first-node', 'complete-route-pair', 'use-route-for-mobility', 'reposition'],
    builder:     ['identify-intercept-lane', 'place-block', 'protect-goal-or-attack-lane'],
    swap:        ['track-target-and-open-line', 'release-on-valid-lock', 'counter-or-escape'],
    plinko:      ['identify-shot-lane', 'place-peg', 'force-or-exploit-ricochet'],
    decoy:       ['create-distraction', 'draw-opponent-commitment', 'exploit-open-lane'],
    boomerang:   ['select-low-or-high-lane', 'throw-through-target-lane', 'capitalize-on-disruption'],
    dash:        ['choose-safe-vector', 'dash-through-threat-or-gap', 'recover-and-counter'],
    warp:        ['place-or-select-marker', 'warp-at-safe-window', 'capitalize-on-position'],
    hopper:      ['select-climb-or-drop-route', 'execute-hop', 'secure-ball-or-reposition'],
    split:       ['preserve-safe-copy', 'switch-or-split-at-threat-window', 'continue-from-best-body'],
    smoke:       ['wait-for-projectile-or-invasion', 'activate-cover', 'reposition-under-cover'],
    swerve:      ['read-shot-spin-and-lane', 'redirect-shot', 'cover-result'],
    explode:    ['confirm-favorable-blast-rollout', 'detonate', 'recover-or-secure-ball'],
    awakened:   ['confirm-contestable-window', 'activate-buff', 'pressure-or-secure'],
    transmit:   ['position-for-blast', 'warp-or-detonate', 'recover']
});

const AI_SPECIAL_EXECUTION_PROFILES = Object.freeze({
    dash:        { cooldown: ['dash', 'dash2'], casts: ['dash'], input: 'directional-press', phases: ['prepare-direction', 'cast', 'impulse', 'recover'] },
    plinko:      { cooldown: ['plinko'], casts: ['plinko'], input: 'directional-press', phases: ['prepare-direction', 'cast', 'peg-created', 'recover'] },
    marionette:  { cooldown: ['marionette'], casts: ['marionette'], input: 'hold-aim-release', phases: ['aim', 'charge', 'release', 'shove', 'recover'] },
    decoy:       { cooldown: ['decoy'], casts: ['decoy'], input: 'directional-press', phases: ['cast', 'decoy-created', 'recover'] },
    arrow:       { cooldown: ['arrow'], casts: ['arrow'], input: 'hold-aim-release', phases: ['aim', 'charge', 'release', 'projectile-fired', 'recover'] },
    bat:         { cooldown: ['bat'], casts: ['bat'], input: 'hold-aim-release', phases: ['charge', 'release', 'swing', 'recover'] },
    barbwire:    { cooldown: ['barbwire'], casts: ['barbwire'], input: 'hold-until-hook-or-cap', phases: ['cast', 'hook-flight', 'tether', 'release', 'recover'] },
    warp:        { cooldown: ['warp'], casts: [], input: 'instant-press', phases: ['marker-or-teleport', 'recover'] },
    transmit:    { cooldown: ['warp', 'explode'], casts: [], input: 'composite-conditional', phases: ['position-for-blast', 'warp-or-detonate', 'recover'] },
    awakened:    { cooldown: ['awakened'], casts: [], input: 'instant-press', phases: ['activate', 'powered-duration', 'recover'] },
    explode:     { cooldown: ['explode'], casts: [], input: 'instant-press', phases: ['detonate', 'recover'] },
    hopper:      { cooldown: ['hopper'], casts: [], input: 'instant-press', phases: ['hop-start', 'airborne-or-cling', 'land-or-cancel', 'recover'] },
    boomerang:   { cooldown: ['boomerang'], casts: [], input: 'directional-press', phases: ['throw', 'projectile-active', 'recover'] },
    portal:      { cooldown: ['portal'], casts: [], input: 'hold-place-release', phases: ['place-orient', 'portal-active', 'recover'] },
    swap:        { cooldown: ['swap'], casts: [], input: 'hold-aim-release', phases: ['open-cone', 'track-target', 'release-or-miss', 'recover'] },
    smoke:       { cooldown: ['smoke'], casts: [], input: 'instant-press', phases: ['activate', 'cloud-active', 'recover'] },
    swerve:      { cooldown: ['swerve'], casts: [], input: 'instant-press', phases: ['redirect-ball', 'recover'] },
    mines:       { cooldown: ['mines'], casts: ['mine'], input: 'press-and-cast', phases: ['plant-cast', 'mine-created', 'armed', 'detonate', 'recover'] },
    split:       { cooldown: ['split'], casts: [], input: 'press-or-switch', phases: ['split-or-switch', 'clone-active', 'recover'] },
    accelerator:{ cooldown: ['accelerator'], casts: ['accelerator'], input: 'press-and-cast', phases: ['placement-cast', 'node-created', 'recover'] },
    builder:     { cooldown: ['builder'], casts: [], input: 'directional-press', phases: ['build', 'block-created', 'recover'] }
});

function aiSpecialExecutionCooldown(me, profile) {
    let value = 0;
    for (const key of profile.cooldown || [])
        value = Math.max(value, me.cd && Number.isFinite(me.cd[key]) ? me.cd[key] : 0);
    return value;
}

function aiSpecialExecutionCooldownSnapshot(me, profile) {
    const snapshot = {};
    for (const key of profile.cooldown || [])
        snapshot[key] = me.cd && Number.isFinite(me.cd[key]) ? me.cd[key] : 0;
    return snapshot;
}

function aiSpecialExecutionCooldownAdvanced(me, profile, baseline) {
    const before = baseline || {};
    return (profile.cooldown || []).some(key => {
        const now = me.cd && Number.isFinite(me.cd[key]) ? me.cd[key] : 0;
        return now > (before[key] || 0) + 0.001;
    });
}

function aiSpecialExecutionCast(me, profile) {
    return (me.casts || []).find(c => (profile.casts || []).includes(c.type)) || null;
}

function aiSpecialExecutionPhase(me, A, E) {
    const profile = AI_SPECIAL_EXECUTION_PROFILES[E.action];
    if (!profile) return { phase: 'unprofiled', active: false, cast: null };
    const cast = aiSpecialExecutionCast(me, profile);
    const plan = A.sp;
    let phase = 'waiting-for-effect';
    if (cast) {
        if (cast.type === 'arrow') phase = 'aim-charge';
        else if (cast.type === 'bat') phase = cast.charging ? 'charge' : 'swing';
        else if (cast.type === 'marionette') phase = cast.aim ? 'aim-charge' : 'release';
        else if (cast.type === 'barbwire') phase = me.rope ? 'tether' : me.pending ? 'hook-flight' : 'cast';
        else if (cast.type === 'mine') phase = 'plant-cast';
        else phase = 'cast';
    } else if (plan) {
        const aliases = {
            arrow: ['arrow', 'dca', 'ric'], bat: ['bat', 'sweep'], barbwire: ['barb'],
            marionette: ['mario', 'sweep'], portal: ['portal', 'pwalk'], swap: ['swap'],
            warp: ['warpout'], mines: ['mwalk', 'mboom'], hopper: ['hop', 'hclimb']
        };
        if ((aliases[E.action] || []).includes(plan.id)) phase = `handler:${plan.id}`;
    }
    return { phase, active: !!cast || !!plan, cast: cast ? cast.type : null, input: profile.input };
}


// Match-scoped, bounded telemetry. This records what the evaluator proposed,
// what arbitration selected, whether the real handler started, and whether its
// effect/follow-through completed. It is diagnostic evidence, not a claim of
// causal scoring improvement; no gameplay decisions depend on these counters.
const AI_SYNERGY_TELEMETRY_LIMIT = 160;
function aiSynergyTelemetry(A) {
    if (!A.synergyTelemetry) A.synergyTelemetry = {
        nextId: 1, counts: { proposalSamples: 0, arbitrations: 0, wouldWinWithoutBonus: 0, changedDecision: 0, selected: 0, started: 0, effectConfirmed: 0, followupStarted: 0, followupEffectConfirmed: 0, completed: 0, aborted: 0, followupInterrupted: 0 },
        byId: {}, events: [], active: null
    };
    return A.synergyTelemetry;
}
function aiSynergyTelemetryEvent(A, type, data = {}) {
    const T = aiSynergyTelemetry(A);
    const event = { tick: aiTickN, type, ...data };
    T.events.push(event);
    if (T.events.length > AI_SYNERGY_TELEMETRY_LIMIT) T.events.splice(0, T.events.length - AI_SYNERGY_TELEMETRY_LIMIT);
    return event;
}
function aiSynergyTelemetryProposal(A, synergies) {
    const T = aiSynergyTelemetry(A);
    const list = synergies || [];
    const signature = list.map(s => `${s.id}:${s.lead}:${s.follow}`).sort().join('|');
    if (signature === T.lastProposalSignature && aiTickN - (T.lastProposalTick ?? -99999) < 24) return;
    T.lastProposalSignature = signature; T.lastProposalTick = aiTickN;
    for (const s of list) {
        const row = T.byId[s.id] || (T.byId[s.id] = { proposalSamples: 0, arbitrations: 0, wouldWinWithoutBonus: 0, changedDecision: 0, selected: 0, started: 0, effectConfirmed: 0, followupStarted: 0, followupEffectConfirmed: 0, completed: 0, aborted: 0, followupInterrupted: 0, sampledPriorityBonus: 0 });
        row.proposalSamples++; T.counts.proposalSamples++; row.sampledPriorityBonus += Number(s.appliedScoreBonus ?? s.scoreBonus) || 0;
        aiSynergyTelemetryEvent(A, 'proposed', { synergyId: s.id, lead: s.lead, follow: s.follow, scoreBonus: Number(s.scoreBonus) || 0, appliedScoreBonus: Number(s.appliedScoreBonus ?? s.scoreBonus) || 0, confidence: s.confidence, evidence: s.evidence || null });
    }
}
function aiSynergyTelemetryArbitration(A, proposals, base, winner, margin) {
    const T = aiSynergyTelemetry(A);
    if (aiTickN - (T.lastArbitrationTick ?? -99999) < 12) return;
    T.lastArbitrationTick = aiTickN;
    const without = (proposals || []).filter(p => p.ready).map(p => ({ p, score: p.score - (p.synergy ? (p.synergy.appliedScoreBonus ?? p.synergy.scoreBonus ?? 0) : 0) }))
        .filter(x => x.score >= base.score + margin).sort((a, b) => b.score - a.score || a.p.slot - b.p.slot)[0];
    for (const p of (proposals || [])) {
        if (!p.synergy) continue;
        const row = T.byId[p.synergy.id] || (T.byId[p.synergy.id] = { proposalSamples: 0, arbitrations: 0, wouldWinWithoutBonus: 0, changedDecision: 0, selected: 0, started: 0, effectConfirmed: 0, followupStarted: 0, followupEffectConfirmed: 0, completed: 0, aborted: 0, followupInterrupted: 0, sampledPriorityBonus: 0 });
        const appliedBonus = p.synergy.appliedScoreBonus ?? p.synergy.scoreBonus ?? 0;
        const withoutBonusScore = p.score - appliedBonus;
        const wouldWinWithoutBonus = p.ready && withoutBonusScore >= base.score + margin;
        const changedDecision = !!(winner && winner.id === p.id && (!without || without.p.id !== p.id));
        row.arbitrations++; T.counts.arbitrations++;
        if (wouldWinWithoutBonus) { row.wouldWinWithoutBonus++; T.counts.wouldWinWithoutBonus++; }
        if (changedDecision) { row.changedDecision++; T.counts.changedDecision++; }
        aiSynergyTelemetryEvent(A, 'arbitrated', { synergyId: p.synergy.id, action: p.id, ready: !!p.ready, baseScore: withoutBonusScore, adjustedScore: p.score, ordinaryScore: base.score, margin, wouldWinWithoutBonus, changedDecision, selected: !!(winner && winner.id === p.id), appliedBonus, bonusScale: typeof aiSynergyBonusScale !== 'undefined' ? aiSynergyBonusScale : 1, winnerWithoutBonus: without ? without.p.id : null });
    }
}
function aiSynergyTelemetrySelected(A, proposal, baseScore, margin) {
    const s = proposal && proposal.synergy;
    if (!s) return;
    const T = aiSynergyTelemetry(A);
    if (T.active && !T.active.terminal && T.active.synergyId === s.id) return;
    if (T.active && !T.active.terminal) aiSynergyTelemetryFinish(A, 'aborted', { reason: 'superseded-by-different-synergy' });
    const row = T.byId[s.id] || (T.byId[s.id] = { proposalSamples: 0, arbitrations: 0, wouldWinWithoutBonus: 0, changedDecision: 0, selected: 0, started: 0, effectConfirmed: 0, followupStarted: 0, followupEffectConfirmed: 0, completed: 0, aborted: 0, followupInterrupted: 0, sampledPriorityBonus: 0 });
    row.selected++; T.counts.selected++;
    const record = { id: T.nextId++, synergyId: s.id, lead: s.lead, follow: s.follow, selectedAtTick: aiTickN, baseScore, selectedScore: proposal.score, margin, scoreBonus: s.scoreBonus || 0, appliedScoreBonus: s.appliedScoreBonus ?? s.scoreBonus ?? 0, started: false, effectConfirmed: false, terminal: null };
    T.active = record;
    aiSynergyTelemetryEvent(A, 'selected', { ...record });
}
function aiSynergyTelemetryStart(A, action) {
    const T = aiSynergyTelemetry(A), R = T.active;
    if (!R) return;
    const row = T.byId[R.synergyId];
    if (!R.started && action === R.lead) {
        R.started = true; R.startedAtTick = aiTickN;
        row.started++; T.counts.started++;
        aiSynergyTelemetryEvent(A, 'started', { id: R.id, synergyId: R.synergyId, action });
    } else if (R.started && R.effectConfirmed && !R.followupStarted && action === R.follow) {
        R.followupStarted = true; R.followupStartedAtTick = aiTickN;
        row.followupStarted++; T.counts.followupStarted++;
        aiSynergyTelemetryEvent(A, 'followup-started', { id: R.id, synergyId: R.synergyId, action, delayTicks: aiTickN - (R.effectAtTick || R.startedAtTick) });
    }
}
function aiSynergyTelemetryEffect(A, action) {
    const T = aiSynergyTelemetry(A), R = T.active;
    if (!R) return;
    const row = T.byId[R.synergyId];
    if (action === R.follow && R.followupStarted && !R.followupEffectConfirmed) {
        R.followupEffectConfirmed = true; R.followupEffectAtTick = aiTickN;
        row.followupEffectConfirmed++; T.counts.followupEffectConfirmed++;
        aiSynergyTelemetryEvent(A, 'followup-effect-confirmed', { id: R.id, synergyId: R.synergyId, action });
        return;
    }
    if (R.effectConfirmed || action !== R.lead) return;
    R.effectConfirmed = true; R.effectAtTick = aiTickN;
    row.effectConfirmed++; T.counts.effectConfirmed++;
    aiSynergyTelemetryEvent(A, 'effect-confirmed', { id: R.id, synergyId: R.synergyId, elapsedTicks: aiTickN - (R.startedAtTick ?? R.selectedAtTick) });
}
function aiSynergyTelemetryFinish(A, outcome, extra = {}) {
    const T = aiSynergyTelemetry(A), R = T.active;
    if (!R || R.terminal) return;
    R.terminal = outcome; R.finishedAtTick = aiTickN;
    const row = T.byId[R.synergyId];
    if (outcome === 'completed') { row.completed++; T.counts.completed++; }
    else if (outcome === 'aborted') { row.aborted++; T.counts.aborted++; }
    else if (outcome === 'followup-interrupted') { row.followupInterrupted++; T.counts.followupInterrupted++; }
    aiSynergyTelemetryEvent(A, outcome, { id: R.id, synergyId: R.synergyId, durationTicks: aiTickN - R.selectedAtTick, ...extra });
    T.active = null;
}
function aiSynergyTelemetrySnapshot() {
    const agents = [];
    for (let i = 0; i < (typeof ai !== 'undefined' ? ai.length : 0); i++) {
        const T = ai[i] && ai[i].synergyTelemetry;
        if (T) agents.push({ player: i, counts: { ...T.counts }, byId: JSON.parse(JSON.stringify(T.byId)), events: T.events.map(e => ({ ...e })) });
    }
    const totals = { proposalSamples: 0, arbitrations: 0, wouldWinWithoutBonus: 0, changedDecision: 0, selected: 0, started: 0, effectConfirmed: 0, followupStarted: 0, followupEffectConfirmed: 0, completed: 0, aborted: 0, followupInterrupted: 0 };
    for (const a of agents) for (const k of Object.keys(totals)) totals[k] += a.counts[k] || 0;
    const rates = c => ({
        selectedPerProposalSample: c.proposalSamples ? c.selected / c.proposalSamples : 0,
        startedPerSelection: c.selected ? c.started / c.selected : 0,
        effectPerStart: c.started ? c.effectConfirmed / c.started : 0,
        followupStartPerEffect: c.effectConfirmed ? c.followupStarted / c.effectConfirmed : 0,
        followupEffectPerStart: c.followupStarted ? c.followupEffectConfirmed / c.followupStarted : 0,
        decisionShiftPerArbitration: c.arbitrations ? c.changedDecision / c.arbitrations : 0
    });
    for (const a of agents) {
        a.rates = rates(a.counts);
        for (const row of Object.values(a.byId)) row.rates = rates(row);
    }
    return { version: 1, tick: aiTickN, bonusScale: typeof aiSynergyBonusScale !== 'undefined' ? aiSynergyBonusScale : 1, totals, rates: rates(totals), agents };
}

const aiSequenceClamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const aiSequenceAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

function aiSequenceOpponentModel(me, A) {
    if (A.opponentModelTick === aiTickN && A.opponentModelFoes) return A.opponentModelFoes;
    const foes = aiFoes(me).filter(q => q.alive);
    if (!A.opponentModel) A.opponentModel = {};
    for (const foe of foes) {
        const old = A.opponentModel[foe.id] || (A.opponentModel[foe.id] = {
            consistency: 0.5, samples: 0, lastX: foe.x, lastY: foe.y,
            lastVx: foe.vx || 0, lastVy: foe.vy || 0, meanVx: foe.vx || 0,
            meanVy: foe.vy || 0, jumpRate: 0.5, leftRate: 0.5,
            rightRate: 0.5, highLaneRate: 0.5, pursuitRate: 0.5,
            retreatRate: 0.5, carrierRate: 0.5, aerialApproachRate: 0.5,
            specialRate: 0.5, recoveryRate: 0.5
        });
        const vx = foe.vx || 0, vy = foe.vy || 0;
        if (old.predictionTick === aiTickN && Number.isFinite(old.predictedX) && Number.isFinite(old.predictedY)) {
            const error = Math.hypot(foe.x - old.predictedX, foe.y - old.predictedY);
            old.predictionError = (old.predictionError || 0) * 0.88 + error * 0.12;
            old.predictionSamples = Math.min(120, (old.predictionSamples || 0) + 1);
        }
        const ov = Math.hypot(old.lastVx, old.lastVy), nv = Math.hypot(vx, vy);
        if (ov > 45 && nv > 45) {
            const dot = (old.lastVx * vx + old.lastVy * vy) / (ov * nv);
            const same = aiSequenceClamp((dot + 1) * 0.5);
            old.consistency = old.consistency * 0.82 + same * 0.18;
            old.samples = Math.min(120, old.samples + 1);
        }
        const alpha = old.samples < 8 ? 0.18 : 0.08;
        old.meanVx = old.meanVx * (1 - alpha) + vx * alpha;
        old.meanVy = old.meanVy * (1 - alpha) + vy * alpha;
        const left = vx < -65 ? 1 : 0, right = vx > 65 ? 1 : 0;
        const airborne = foe.ground ? 0 : 1;
        const highLane = foe.y < H * 0.38 ? 1 : 0;
        old.leftRate = old.leftRate * 0.94 + left * 0.06;
        old.rightRate = old.rightRate * 0.94 + right * 0.06;
        old.jumpRate = old.jumpRate * 0.94 + airborne * 0.06;
        old.highLaneRate = old.highLaneRate * 0.94 + highLane * 0.06;
        // Learn contextual decisions, not just raw movement. These are soft
        // frequencies so one unusual play never becomes a hard-coded rule.
        const bx = ball.x - foe.x, by = ball.y - foe.y;
        const bd = Math.max(1, Math.hypot(bx, by));
        const speed = Math.max(1, Math.hypot(vx, vy));
        const towardBall = (vx * bx + vy * by) / (speed * bd);
        const pursuing = bd < 1050 && speed > 65 && towardBall > 0.32 ? 1 : 0;
        const ownGoalDir = aiLeft(foe.team) ? -1 : 1;
        const ballOnTheirHalf = (ball.x - NETX) * ownGoalDir > 80;
        const retreating = ballOnTheirHalf && vx * ownGoalDir > 65 ? 1 : 0;
        const carrying = foe.onBall && foe.tball ? 1 : 0;
        const aerialApproach = !foe.ground && towardBall > 0.25 ? 1 : 0;
        const specialActive = (foe.casts && foe.casts.length) || foe.pcast || foe.pending ? 1 : 0;
        const recovering = (foe.stunT || 0) > 0 || (foe.knockT || 0) > 0 || (foe.invT || 0) > 0 ? 1 : 0;
        const learn = (key, value) => { old[key] = (old[key] ?? 0.5) * 0.94 + value * 0.06; };
        learn('pursuitRate', pursuing);
        learn('retreatRate', retreating);
        learn('carrierRate', carrying);
        learn('aerialApproachRate', aerialApproach);
        learn('specialRate', specialActive ? 1 : 0);
        learn('recoveryRate', recovering);
        old.lastBallDistance = bd;
        old.predictedX = foe.x + vx * DT;
        old.predictedY = foe.y + vy * DT + (foe.ground ? 0 : 0.5 * G * DT * DT);
        old.predictionTick = aiTickN + 1;
        old.lastX = foe.x; old.lastY = foe.y;
        old.lastVx = vx; old.lastVy = vy;
    }
    A.opponentModelTick = aiTickN;
    return A.opponentModelFoes = foes.map(foe => ({ foe, model: A.opponentModel[foe.id] }));
}

// Return a modest movement forecast only after enough observations. The current
// velocity remains dominant; learned tendencies are a bias, never clairvoyance.
function aiSequenceOpponentForecast(foe, model, t) {
    const m = model || {};
    const sampleConfidence = aiSequenceClamp(((m.samples || 0) - 3) / 18);
    const calibration = (m.predictionSamples || 0) >= 4
        ? aiSequenceClamp(1 - (m.predictionError || 0) / 240, 0.35, 1) : 0.7;
    const confidence = sampleConfidence * calibration;
    const meanX = Number.isFinite(m.meanVx) ? m.meanVx : foe.vx || 0;
    const meanY = Number.isFinite(m.meanVy) ? m.meanVy : foe.vy || 0;
    const vx = (foe.vx || 0) * (1 - 0.28 * confidence) + meanX * (0.28 * confidence);
    const vy = (foe.vy || 0) * (1 - 0.22 * confidence) + meanY * (0.22 * confidence);
    return { x: foe.x + vx * t, y: foe.y + vy * t + (foe.ground ? 0 : 0.5 * G * t * t), vx, vy, confidence,
        movementBias: aiSequenceClamp((m.leftRate || 0.5) - (m.rightRate || 0.5), -1, 1),
        jumpRate: m.jumpRate || 0.5, highLaneRate: m.highLaneRate || 0.5,
        intent: { pursue: m.pursuitRate || 0.5, retreat: m.retreatRate || 0.5,
            carry: m.carrierRate || 0.5, aerial: m.aerialApproachRate || 0.5,
            special: m.specialRate || 0.5, recover: m.recoveryRate || 0.5 } };
}

function aiSequenceTiming(me, id, decision, nearestFoe, trigger = null) {
    const horizon = decision.horizon || (0.6 + ((decision.level || 1) - 1) * 0.48);
    const factory = AI_SEQUENCE_PROFILES[id];
    const p = factory ? factory() : { cast: 0, commit: 0, recovery: 0, kind: 'unknown' };
    let charge = 0, aim = 0;
    // Charge only as much as the current situation warrants. A close-range
    // interruption or urgent defense should not wait for maximum power.
    if (id === 'arrow') {
        // The arrow handler owns the actual release. Its selected rollout already
        // contains the charge target, so estimate that real target rather than a
        // generic intent-based guess.
        charge = trigger && trigger.plan && Number.isFinite(trigger.plan.charge)
            ? ARROW_CHARGE_T * aiSequenceClamp(trigger.plan.charge)
            : ARROW_CHARGE_T * (decision.intent === 'defend' ? 0.25 : decision.intent === 'counter' ? 0.55 : 0.78);
    } else if (id === 'bat') {
        // Bat is held until its live hit evaluator finds a safe release. Estimate
        // the earliest meaningful overcharge window, not a fixed arbitrary hold.
        charge = BAT_CHARGE_T * (nearestFoe && Math.hypot(nearestFoe.x - me.x, nearestFoe.y - me.y) < 180
            ? Math.min(0.5, BAT_OVERCHARGE_MIN) : BAT_OVERCHARGE_MIN);
    }
    else if (id === 'marionette') charge = MARIONETTE_CHARGE_T * (decision.intent === 'defend' ? 0.35 : 0.7);
    else if (id === 'barbwire') charge = Math.min(BARBWIRE_MAX_T, decision.intent === 'defend' ? 0.35 : 0.75);
    if (p.turn && nearestFoe) {
        let targetAngle = Math.atan2(nearestFoe.y - me.y, nearestFoe.x - me.x);
        if (id === 'arrow' && trigger && trigger.plan && typeof aiArrowAng === 'function')
            targetAngle = aiArrowAng(me, trigger.plan, trigger.plan.charge || 0.6);
        let currentAngle = id === 'arrow' ? (me.arrowAng === undefined ? -Math.PI / 2 : me.arrowAng) : id === 'swap' ? (me.swapAng === undefined ? -Math.PI / 2 : me.swapAng) : -Math.PI / 2;
        aim = Math.abs(aiSequenceAngle(targetAngle - currentAngle)) / Math.max(0.1, p.turn);
        // The planner assumes ordinary turning, not a perfect double-tap snap.
        aim = Math.min(aim, horizon);
    }
    const delay = (p.cast || 0) + charge + aim;
    const cooldown = p.cooldownRatio ? p.cooldownRatio * charge : (p.cooldown || 0);
    return { ...p, charge, aim, delay, cooldown, totalCommit: Math.max(p.commit || 0, charge + aim + (p.cast || 0)) };
}

function aiSequenceFollowup(id, intent) {
    if (intent === 'defend') return id === 'dash' || id === 'warp' || id === 'swap' || id === 'hopper' ? 'counter' : 'reposition';
    if (intent === 'counter') return 'attack';
    if (intent === 'attack') return id === 'arrow' || id === 'boomerang' || id === 'builder' || id === 'mines' ? 'reposition' : 'attack';
    if (intent === 'secure') return 'attack';
    if (intent === 'support') return 'secure';
    return 'reposition';
}

function aiSequenceEvaluateSpecial(me, A, id, decision, trigger = null) {
    const models = aiSequenceOpponentModel(me, A);
    let nearestFoe = null, nearest = Infinity, predictability = 0.5;
    for (const item of models) {
        const d = Math.hypot(item.foe.x - me.x, item.foe.y - me.y);
        if (d < nearest) { nearest = d; nearestFoe = item.foe; predictability = item.model.samples >= 3 ? item.model.consistency : 0.5; }
    }
    const timing = aiSequenceTiming(me, id, decision, nearestFoe, trigger);
    const horizon = decision.horizon || 1;
    const threatEta = decision.eta === undefined ? Infinity : decision.eta;
    const urgency = decision.urgency || 0;
    const disruption = decision.intent === 'defend' && timing.delay + 2 * DT >= threatEta ? 1 : 0;
    const canBeatThreat = timing.delay + 2 * DT < threatEta;
    const late = aiSequenceClamp(timing.delay / Math.max(0.15, horizon));
    const commitment = aiSequenceClamp(timing.totalCommit / Math.max(0.2, horizon));
    const resourceCost = aiSequenceClamp((timing.cooldown || 0) / 15);
    const efficiency = 1 - aiSequenceClamp((timing.delay * 0.55 + timing.totalCommit * 0.25) / Math.max(0.5, horizon)) - resourceCost * 0.12;
    const followup = aiSequenceFollowup(id, decision.intent);
    // Deception is valuable only when an opponent has shown a repeatable response
    // and the ability can plausibly alter their read; it is never random noise.
    const deceptive = ['decoy', 'portal', 'swap', 'smoke', 'boomerang', 'builder', 'mines'].includes(id);
    const deception = deceptive ? aiSequenceClamp((predictability - 0.45) * 1.8) * (1 - urgency * 0.45) : 0;
    const urgencyPenalty = disruption ? 28 : timing.delay > horizon ? 12 : late * 8;
    const playbook = AI_SEQUENCE_PLAYBOOKS[id] || ['execute-handler-plan', 'confirm-effect', 'follow-through'];
    const scoreDelta = Math.round(efficiency * 10 + deception * 7 - commitment * 5 - urgencyPenalty);
    return {
        id, intent: decision.intent, followup, timing, playbook: playbook.slice(),
        timingWindow: { startNow: true, canBeatThreat, threatEta, latestStart: Number.isFinite(threatEta) ? Math.max(0, threatEta - timing.delay - 2 * DT) : Infinity },
        efficiency: Number(efficiency.toFixed(3)), commitment: Number(commitment.toFixed(3)),
        deception: Number(deception.toFixed(3)), predictability: Number(predictability.toFixed(3)),
        scoreDelta, confidence: aiSequenceClamp(0.58 + (decision.level || 1) * 0.035 - late * 0.12),
        reason: `${id}: ${timing.delay.toFixed(2)}s to effect, then ${followup}; ${deception > 0.15 ? 'opponent pattern can be exploited' : 'direct timing line'}.`
    };
}

// SEQUENCE EXECUTION LIFECYCLE
// The planner proposes a sequence; existing special handlers remain the sole
// authority for the actual input choreography and physics transitions.
function aiSequenceCommit(A, proposal) {
    if (!proposal || !proposal.sequence) return;
    const previous = A.sequencePlan;
    const synergyFollowup = proposal.synergy && proposal.synergy.follow === 'bat' ? 'attack' : proposal.sequence.followup;
    const same = previous && previous.action === proposal.id && previous.slot === proposal.slot &&
        previous.phase !== 'complete' && previous.phase !== 'aborted';
    const plan = {
        action: proposal.id,
        playbook: proposal.sequence.playbook ? proposal.sequence.playbook.slice() : (AI_SEQUENCE_PLAYBOOKS[proposal.id] || []).slice(),
        playStage: same ? previous.playStage : 0,
        slot: proposal.slot,
        followup: synergyFollowup,
        startedAtTick: same ? previous.startedAtTick : aiTickN,
        expectedEffectIn: proposal.sequence.timing.delay,
        commitment: proposal.sequence.commitment,
        confidence: proposal.sequence.confidence,
        reason: proposal.sequence.reason,
        setupTarget: proposal.trigger && proposal.trigger.setupTarget ? { ...proposal.trigger.setupTarget } : (same ? previous.setupTarget : null),
        synergy: proposal.synergy ? { ...proposal.synergy } : (same ? previous.synergy : null),
        phase: same ? previous.phase : 'selected'
    };
    A.sequencePlan = plan;
    if (!same) {
        A.sequenceExecution = {
            action: proposal.id, slot: proposal.slot, phase: 'selected',
            selectedAtTick: aiTickN, startedAtTick: null,
            cooldownAtStart: null, effectConfirmed: false,
            followup: synergyFollowup,
            expectedEffectTicks: Math.max(1, Math.ceil(proposal.sequence.timing.delay / DT))
        };
    }
}

function aiSequenceOnSpecialStart(me, A, context) {
    let E = A.sequenceExecution;
    if (!E || E.action !== context.id || E.slot !== context.slotIndex || E.phase === 'complete' || E.phase === 'aborted') {
        E = A.sequenceExecution = {
            action: context.id, slot: context.slotIndex, phase: 'selected',
            selectedAtTick: aiTickN, startedAtTick: null,
            cooldownAtStart: null, effectConfirmed: false,
            followup: aiSequenceFollowup(context.id, context.tactical && context.tactical.intent || 'reposition'),
            expectedEffectTicks: 36
        };
    }
    if (E.phase !== 'executing') {
        const adapter = AI_SPECIAL_EXECUTION_PROFILES[context.id] || null;
        E.adapter = adapter ? { input: adapter.input, phases: adapter.phases.slice(), observedPhase: 'starting' } : null;
        E.cooldownAtStart = adapter ? aiSpecialExecutionCooldownSnapshot(me, adapter) : { [context.id]: me.cd && Number.isFinite(me.cd[context.id]) ? me.cd[context.id] : 0 };
        E.castTypesAtStart = (me.casts || []).map(c => c.type);
        E.baseline = {
            awakeT: me.awakeT || 0, smokeT: me.smokeT || 0, hopT: me.hopT || 0,
            dashT: me.dashT || 0, clones: (me.clones || []).length,
            boomerangs: typeof booms !== 'undefined' ? booms.filter(b => b.owner === me).length : null,
            statics: typeof statics !== 'undefined' ? statics.filter(o => o.owner === me).length : null
        };
        E.phase = 'executing';
        E.startedAtTick = aiTickN;
        E.startedWithHandlerPlan = !!A.sp;
        aiSynergyTelemetryStart(A, context.id);
        E.effectConfirmed = false;
        if (A.sequencePlan) A.sequencePlan.phase = 'executing';
    }
}

function aiSequenceAdvance(me, A) {
    const E = A.sequenceExecution;
    if (!E) return;
    const age = aiTickN - (E.startedAtTick === null ? E.selectedAtTick : E.startedAtTick);
    if (E.phase === 'selected') {
        // A selected proposal that repeatedly fails its handler checks should not
        // pin the AI to it. Arbitration can select it again when conditions change.
        if (age > 30) {
            E.phase = 'aborted';
            if (A.sequencePlan) A.sequencePlan.phase = 'aborted';
            aiSynergyTelemetryFinish(A, 'aborted', { action: E.action, effectConfirmed: E.effectConfirmed, reason: 'handler-did-not-confirm-effect' });
        }
        return;
    }
    if (E.phase === 'executing') {
        const adapter = AI_SPECIAL_EXECUTION_PROFILES[E.action] || null;
        const cooldownAdvanced = adapter ? aiSpecialExecutionCooldownAdvanced(me, adapter, E.cooldownAtStart) : (me.cd && Number.isFinite(me.cd[E.action]) ? me.cd[E.action] : 0) > ((E.cooldownAtStart && E.cooldownAtStart[E.action]) || 0) + 0.001;
        const elapsed = aiTickN - E.startedAtTick;
        const observed = adapter ? aiSpecialExecutionPhase(me, A, E) : { phase: 'unprofiled', active: !!A.sp };
        if (E.adapter) E.adapter.observedPhase = observed.phase;
        if (A.sequencePlan && A.sequencePlan.action === E.action) {
            A.sequencePlan.observedPhase = observed.phase;
            A.sequencePlan.elapsed = elapsed;
            // Keep the play's stage synchronized with real handler/effect progress.
            const stages = A.sequencePlan.playbook || [];
            if (observed.active && stages.length > 1) A.sequencePlan.playStage = Math.max(A.sequencePlan.playStage || 0, 1);
        }
        if (cooldownAdvanced)
            E.effectConfirmed = true;
        // Instant effects have authoritative state changes that are more useful
        // than waiting for a cooldown tick. These are observations, not predictions.
        const base = E.baseline || {};
        if (E.action === 'awakened' && (me.awakeT || 0) > (base.awakeT || 0)) E.effectConfirmed = true;
        if (E.action === 'smoke' && (me.smokeT || 0) > (base.smokeT || 0)) E.effectConfirmed = true;
        if (E.action === 'hopper' && ((me.hopT || 0) > (base.hopT || 0) || me.clinging)) E.effectConfirmed = true;
        if (E.action === 'split' && (me.clones || []).length !== (base.clones || 0)) E.effectConfirmed = true;
        if (E.action === 'dash' && (me.dashT || 0) > (base.dashT || 0)) E.effectConfirmed = true;
        if (E.effectConfirmed) aiSynergyTelemetryEffect(A, E.action);
        const timeout = Math.max(E.expectedEffectTicks + 180, 720); // tolerate staged casts and multi-step handler plans (6 s minimum)
        if (E.effectConfirmed && !A.sp) {
            E.phase = 'followup';
            if (A.sequencePlan) A.sequencePlan.playStage = Math.max(0, (A.sequencePlan.playbook || []).length - 1);
            E.followupStartedTick = aiTickN;
            E.followupUntilTick = aiTickN + 72; // 0.6 s of intentional follow-through
            if (A.sequencePlan) A.sequencePlan.phase = 'followup';
        } else if (!A.sp && elapsed > E.expectedEffectTicks + 24 || elapsed > timeout) {
            // A handler plan disappearing is not proof that the game action
            // actually happened. Require the real cooldown transition before
            // scheduling a follow-up; otherwise treat it as a failed attempt.
            E.phase = 'aborted';
            if (A.sequencePlan) A.sequencePlan.phase = 'aborted';
        }
        return;
    }
    if (E.phase === 'followup') {
        // Immediate danger always supersedes a planned follow-through.
        const decision = A.tactical;
        const urgentDefense = decision && decision.candidates && decision.candidates.some(c =>
            c.intent === 'defend' && (c.urgency || 0) >= 0.82);
        if (urgentDefense || aiTickN >= E.followupUntilTick) {
            E.phase = 'complete';
            if (A.sequencePlan) A.sequencePlan.phase = 'complete';
            aiSynergyTelemetryFinish(A, urgentDefense ? 'followup-interrupted' : 'completed', { action: E.action, followup: E.followup, urgentDefense: !!urgentDefense });
        }
    }
}

function aiSequenceFollowupIntent(A) {
    const E = A.sequenceExecution;
    return E && E.phase === 'followup' ? E.followup : null;
}
