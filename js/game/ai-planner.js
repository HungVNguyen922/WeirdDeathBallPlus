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

// ================= EVOLVABLE TUNING GENES =================
// Each gene scales one AI tuning number for the player being driven: 0 = unchanged, +3 = double, -3 = half.
// Add a gene by adding a row (the number must be declared with let). Training picks up new rows by itself.
var AI_GENES = [
    ['AI_DASH_USE', 'offense', () => AI_DASH_USE, v => { AI_DASH_USE = v; }],
    ['AI_COUNTER_BONUS', 'offense', () => AI_COUNTER_BONUS, v => { AI_COUNTER_BONUS = v; }],
    ['AI_COUNTER_HOLD_PEN', 'offense', () => AI_COUNTER_HOLD_PEN, v => { AI_COUNTER_HOLD_PEN = v; }],
    ['AI_COUNTER_REACH', 'offense', () => AI_COUNTER_REACH, v => { AI_COUNTER_REACH = v; }],
    ['AI_OVERHAND_BONUS', 'offense', () => AI_OVERHAND_BONUS, v => { AI_OVERHAND_BONUS = v; }],
    ['AI_WHIP_BONUS', 'offense', () => AI_WHIP_BONUS, v => { AI_WHIP_BONUS = v; }],
    ['AI_STICK', 'offense', () => AI_STICK, v => { AI_STICK = v; }],
    ['AI_COMMIT_V', 'offense', () => AI_COMMIT_V, v => { AI_COMMIT_V = v; }],
    ['AI_HIT_MIN', 'offense', () => AI_HIT_MIN, v => { AI_HIT_MIN = v; }],
    ['AI_RACE_MARGIN', 'offense', () => AI_RACE_MARGIN, v => { AI_RACE_MARGIN = v; }],
    ['AI_INVADE_MIN_V', 'offense', () => AI_INVADE_MIN_V, v => { AI_INVADE_MIN_V = v; }],
    ['AI_INVADE_CD', 'offense', () => AI_INVADE_CD, v => { AI_INVADE_CD = v; }],
    ['AI_INVADE_WAIT', 'offense', () => AI_INVADE_WAIT, v => { AI_INVADE_WAIT = v; }],
    ['AI_INVADE_REACH', 'offense', () => AI_INVADE_REACH, v => { AI_INVADE_REACH = v; }],
    ['AI_GOAL_PEN', 'offense', () => AI_GOAL_PEN, v => { AI_GOAL_PEN = v; }],
    ['AI_GOAL_BUFFER', 'offense', () => AI_GOAL_BUFFER, v => { AI_GOAL_BUFFER = v; }],
    ['AI_THREAT', 'defense', () => AI_THREAT, v => { AI_THREAT = v; }],
    ['AI_DEFEND_LEAD', 'defense', () => AI_DEFEND_LEAD, v => { AI_DEFEND_LEAD = v; }],
    ['AI_HELD_FRAC', 'defense', () => AI_HELD_FRAC, v => { AI_HELD_FRAC = v; }],
    ['AI_WAIT_FRAC', 'defense', () => AI_WAIT_FRAC, v => { AI_WAIT_FRAC = v; }],
    ['AI_SLOW_BALL', 'defense', () => AI_SLOW_BALL, v => { AI_SLOW_BALL = v; }],
    ['AI_SUPPORT_GAP', 'defense', () => AI_SUPPORT_GAP, v => { AI_SUPPORT_GAP = v; }],
    ['AI_YIELD_MARGIN', 'defense', () => AI_YIELD_MARGIN, v => { AI_YIELD_MARGIN = v; }],
    ['AI_CEIL_MARGIN', 'defense', () => AI_CEIL_MARGIN, v => { AI_CEIL_MARGIN = v; }],
    ['AI_CEIL_PEN', 'defense', () => AI_CEIL_PEN, v => { AI_CEIL_PEN = v; }],
    ['AI_RESCUE_AFTER', 'defense', () => AI_RESCUE_AFTER, v => { AI_RESCUE_AFTER = v; }],
    ['AI_RESCUE_MARGIN', 'defense', () => AI_RESCUE_MARGIN, v => { AI_RESCUE_MARGIN = v; }],
    ['AI_GRIP_MIN', 'traversal', () => AI_GRIP_MIN, v => { AI_GRIP_MIN = v; }],
    ['AI_FLOAT_T', 'traversal', () => AI_FLOAT_T, v => { AI_FLOAT_T = v; }],
    ['AI_JUMP_HOLD', 'traversal', () => AI_JUMP_HOLD, v => { AI_JUMP_HOLD = v; }],
    ['AI_STAND', 'traversal', () => AI_STAND, v => { AI_STAND = v; }],
    ['AI_HOLD_MAX', 'traversal', () => AI_HOLD_MAX, v => { AI_HOLD_MAX = v; }],
    ['AI_TAP_T', 'traversal', () => AI_TAP_T, v => { AI_TAP_T = v; }],
    ['AI_TAP_ON', 'traversal', () => AI_TAP_ON, v => { AI_TAP_ON = v; }],
    ['AI_LOOP_MAX', 'traversal', () => AI_LOOP_MAX, v => { AI_LOOP_MAX = v; }],
    ['AI_STALL_MAX', 'traversal', () => AI_STALL_MAX, v => { AI_STALL_MAX = v; }],
    ['AI_PULL_ROOM', 'traversal', () => AI_PULL_ROOM, v => { AI_PULL_ROOM = v; }],
    ['AI_PULL_MAX', 'traversal', () => AI_PULL_MAX, v => { AI_PULL_MAX = v; }],
    ['AI_CROSS_MIN_GAP', 'traversal', () => AI_CROSS_MIN_GAP, v => { AI_CROSS_MIN_GAP = v; }],
    ['AI_CROSS_CLEAR', 'traversal', () => AI_CROSS_CLEAR, v => { AI_CROSS_CLEAR = v; }],
    ['AI_CROSS_ROOM', 'traversal', () => AI_CROSS_ROOM, v => { AI_CROSS_ROOM = v; }],
    ['AI_ALT_SOFT', 'traversal', () => AI_ALT_SOFT, v => { AI_ALT_SOFT = v; }],
    ['AI_ALT_PEN', 'traversal', () => AI_ALT_PEN, v => { AI_ALT_PEN = v; }],
    ['AI_MOBILITY_MIN_GAIN', 'traversal', () => AI_MOBILITY_MIN_GAIN, v => { AI_MOBILITY_MIN_GAIN = v; }],
    ['AI_MOBILITY_COOLDOWN', 'traversal', () => AI_MOBILITY_COOLDOWN, v => { AI_MOBILITY_COOLDOWN = v; }],
    ['AI_BAT_SEE', 'specials', () => AI_BAT_SEE, v => { AI_BAT_SEE = v; }],
    ['AI_BAT_MELEE', 'specials', () => AI_BAT_MELEE, v => { AI_BAT_MELEE = v; }],
    ['AI_BARB_HOLD', 'specials', () => AI_BARB_HOLD, v => { AI_BARB_HOLD = v; }],
    ['AI_BARB_NEAR', 'specials', () => AI_BARB_NEAR, v => { AI_BARB_NEAR = v; }],
    ['AI_WARP_HOME', 'specials', () => AI_WARP_HOME, v => { AI_WARP_HOME = v; }],
    ['AI_WARP_FAR', 'specials', () => AI_WARP_FAR, v => { AI_WARP_FAR = v; }],
    ['AI_AWAKE_SEE', 'specials', () => AI_AWAKE_SEE, v => { AI_AWAKE_SEE = v; }],
    ['AI_SLAM_MIN', 'specials', () => AI_SLAM_MIN, v => { AI_SLAM_MIN = v; }],
    ['AI_EXPLODE_MIN', 'specials', () => AI_EXPLODE_MIN, v => { AI_EXPLODE_MIN = v; }],
    ['AI_EXPLODE_GAIN', 'specials', () => AI_EXPLODE_GAIN, v => { AI_EXPLODE_GAIN = v; }],
    ['AI_HOP_CLIMB_NEAR', 'specials', () => AI_HOP_CLIMB_NEAR, v => { AI_HOP_CLIMB_NEAR = v; }],
    ['AI_HOP_TRANSIT_MARGIN', 'specials', () => AI_HOP_TRANSIT_MARGIN, v => { AI_HOP_TRANSIT_MARGIN = v; }],
    ['AI_HOP_DROP_REACH', 'specials', () => AI_HOP_DROP_REACH, v => { AI_HOP_DROP_REACH = v; }],
    ['AI_BOOM_RANGE', 'specials', () => AI_BOOM_RANGE, v => { AI_BOOM_RANGE = v; }],
    ['AI_BOOM_MIN', 'specials', () => AI_BOOM_MIN, v => { AI_BOOM_MIN = v; }],
    ['AI_BOOM_LOW', 'specials', () => AI_BOOM_LOW, v => { AI_BOOM_LOW = v; }],
    ['AI_SMOKE_PROJ', 'specials', () => AI_SMOKE_PROJ, v => { AI_SMOKE_PROJ = v; }],
    ['AI_SWAP_HOG', 'specials', () => AI_SWAP_HOG, v => { AI_SWAP_HOG = v; }],
    ['AI_SWAP_AIM_T', 'specials', () => AI_SWAP_AIM_T, v => { AI_SWAP_AIM_T = v; }],
    ['AI_PORTAL_WALK', 'specials', () => AI_PORTAL_WALK, v => { AI_PORTAL_WALK = v; }],
    ['AI_RIC_REACH', 'specials', () => AI_RIC_REACH, v => { AI_RIC_REACH = v; }],
    ['AI_RIC_MIN_GAIN', 'specials', () => AI_RIC_MIN_GAIN, v => { AI_RIC_MIN_GAIN = v; }],
    ['AI_SWERVE_GAIN', 'specials', () => AI_SWERVE_GAIN, v => { AI_SWERVE_GAIN = v; }],
    ['AI_SWERVE_MIN_V', 'specials', () => AI_SWERVE_MIN_V, v => { AI_SWERVE_MIN_V = v; }],
    ['AI_SWERVE_MIN_W', 'specials', () => AI_SWERVE_MIN_W, v => { AI_SWERVE_MIN_W = v; }],
    ['AI_MINE_GOAL_X', 'specials', () => AI_MINE_GOAL_X, v => { AI_MINE_GOAL_X = v; }],
    ['AI_MINE_GAIN', 'specials', () => AI_MINE_GAIN, v => { AI_MINE_GAIN = v; }],
    ['AI_ACC_PAIR', 'specials', () => AI_ACC_PAIR, v => { AI_ACC_PAIR = v; }],
    ['AI_ACC_HIGH', 'specials', () => AI_ACC_HIGH, v => { AI_ACC_HIGH = v; }],
    ['AI_BLD_RANGE', 'specials', () => AI_BLD_RANGE, v => { AI_BLD_RANGE = v; }]
];
const aiGeneBase = Object.create(null);
function aiGeneApply(me) { // returns the function that puts the numbers back, or null when this player has no tuning genes
    const profile = me && aiPlannerProfile(me), tune = profile && profile.genome.tune;
    if (!tune) return null;
    const changed = [];
    for (const [name, category, get, set] of AI_GENES) {
        const g = Math.max(-3, Math.min(3, Number(tune[name]) || 0));
        if (!g) continue;
        if (!(name in aiGeneBase)) aiGeneBase[name] = get();
        let value = aiGeneBase[name] * Math.pow(2, g / 3);
        if (name === 'AI_DASH_USE' || name.endsWith('_FRAC')) value = Math.min(1, value);
        set(value);
        changed.push([name, set]);
    }
    return changed.length ? () => { for (const [name, set] of changed) set(aiGeneBase[name]); } : null;
}
if (typeof aiDrive === 'function') {
    const aiDriveUntuned = aiDrive;
    aiDrive = function (i) {
        const restore = aiGeneApply(allPlayers[i]);
        try { return aiDriveUntuned.apply(this, arguments); }
        finally { if (restore) restore(); }
    };
}
