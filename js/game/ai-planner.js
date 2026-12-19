// V18 EVOLVABLE BEHAVIORAL PLANNER
// Loaded after ai-tactical.js and before the AI starts driving. This layer changes
// live objective ranking and simulation-selected mobility actions; it does not
// duplicate physics or bypass the existing executor/safety checks.
const AI_PLANNER_OBJECTIVES = Object.freeze(['defend','counter','attack','secure','support','reposition']);
const AI_PLANNER_MOBILITY = Object.freeze(['baseline-run','baseline-jump','weighted-floor','weighted-cross','wall-arrest']);
function aiPlannerProfile(me) {
    const profiles = typeof AI_EVOLVED_POLICY_PROFILES !== 'undefined' ? AI_EVOLVED_POLICY_PROFILES : null;
    const profile = (profiles && profiles[me.id]) || (typeof AI_EVOLVED_POLICY_PROFILE !== 'undefined' ? AI_EVOLVED_POLICY_PROFILE : null);
    if (!profile || profile.enabled === false || !profile.genome) return null;
    return profile;
}
function aiPlannerFeatures(me, urgency = 0, crossingRace = false) {
    const ownX = aiLeft(me.team) ? 0 : W;
    const d = Math.hypot(ball.x - me.x, ball.y - me.y);
    const threat = Math.abs(ball.x - ownX) < W * .28 && (ownX === 0 ? ball.vx < 0 : ball.vx > 0);
    return {
        ballThreat: threat ? 1 : 0,
        ballNear: Math.max(0, 1 - d / (W * .9)),
        hasBall: me.onBall && me.tball === ball ? 1 : 0,
        freeBall: players.some(p => p.onBall && p.tball === ball) ? 0 : 1,
        urgency: Math.max(0, Math.min(1, Number(urgency) || 0)),
        grounded: me.ground ? 1 : 0,
        crossingRace: crossingRace ? 1 : 0,
        verticalNeed: Math.max(0, Math.min(1, (Math.abs(ball.y - me.y) - 120) / 500)),
        resourceReady: me.gCharge >= AI_GRIP_MIN ? 1 : 0,
        nearAttackGoal: Math.max(0, 1 - Math.abs(ball.x - (aiLeft(me.team) ? W : 0)) / (W * .6)),
        opponentHasBall: players.some(p => p.team !== me.team && p.onBall && p.tball === ball) ? 1 : 0,
        stunned: me.stunT > 0 ? 1 : 0
    };
}
function aiPlannerObjectiveNudge(me, intent, urgency = 0) {
    const profile = aiPlannerProfile(me), planner = profile && profile.genome.planner;
    if (!planner) return 0;
    const features = aiPlannerFeatures(me, urgency, false);
    let value = Number(planner.objectiveBias?.[intent]) || 0;
    for (const [key, feature] of Object.entries(features))
        value += feature * (Number(planner.objectiveContext?.[intent]?.[key]) || 0);
    const strength = Number.isFinite(Number(profile.strength)) ? Number(profile.strength) : 1;
    return Math.max(-135, Math.min(135, value * strength * 34));
}
function aiPlannerMobilityBias(me, action, crossingRace = false, urgency = 0) {
    const profile = aiPlannerProfile(me), planner = profile && profile.genome.planner;
    if (!planner) return 0;
    const features = aiPlannerFeatures(me, urgency, crossingRace);
    let value = Number(planner.mobilityBias?.[action]) || 0;
    for (const [key, feature] of Object.entries(features))
        value += feature * (Number(planner.mobilityContext?.[action]?.[key]) || 0);
    const strength = Number.isFinite(Number(profile.strength)) ? Number(profile.strength) : 1;
    return Math.max(-65, Math.min(65, value * strength * 22));
}
function aiPlannerRecord(me, kind, details = {}) {
    const A = typeof ai !== 'undefined' && ai[me.id];
    if (!A) return;
    A.plannerTrace = { tick: typeof aiTickN === 'number' ? aiTickN : 0, kind, ...details };
}

function aiPlannerMobilityThreshold(me, crossingRace = false) {
    const profile = aiPlannerProfile(me), planner = profile && profile.genome.planner;
    if (!planner || crossingRace) return AI_MOBILITY_MIN_GAIN;
    const strength = Number.isFinite(Number(profile.strength)) ? Number(profile.strength) : 1;
    const risk = Number(planner.risk) || 0;
    return Math.max(18, Math.min(150, AI_MOBILITY_MIN_GAIN - risk * strength * 13));
}
function aiPlannerCommitDuration(me, action) {
    const profile = aiPlannerProfile(me), planner = profile && profile.genome.planner;
    if (!planner) return action === 'weighted-cross' ? 3 : 0.48;
    const commitment = Number(planner.commitment) || 0;
    const strength = Number.isFinite(Number(profile.strength)) ? Number(profile.strength) : 1;
    const base = action === 'weighted-cross' ? 3 : 0.48;
    return Math.max(action === 'weighted-cross' ? 1.8 : 0.3, Math.min(action === 'weighted-cross' ? 3.8 : 0.72, base + commitment * strength * (action === 'weighted-cross' ? 0.35 : 0.09)));
}
