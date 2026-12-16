// AI TACTICAL DECISION LAYER
// A shared, read-only assessment of the match. It ranks strategic intents before
// the existing movement and special planners execute. This is intentionally an
// adapter around the proven physics/look-ahead code, not a second physics model.
// Load after ai-specials.js (the AI calls this at runtime from aiDrive).

const AI_TACTICAL_INTENTS = Object.freeze([
    'defend', 'counter', 'attack', 'secure', 'support', 'reposition'
]);
const aiTacticalClamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

function aiTacticalLevel(me) {
    if (aiCampaign()) {
        const bossLevel = me && ai[me.id] && ai[me.id].lvl;
        return 1 + 9 * aiTacticalClamp(bossLevel === undefined ? 1 : bossLevel);
    }
    return aiLevel;
}

// Deterministic team-role assignment. The closer/better-equipped player contests;
// the other player is assigned a complementary support lane instead of duplicating
// the same chase. This is planning metadata consumed by arbitration and playbooks.
function aiTacticalTeamPlan(me, focus) {
    const allies = players.filter(q => q !== me && q.team === me.team && q.alive);
    if (!allies.length) return { role: 'solo', teammate: null, focus: focus || ball, supportTarget: null };
    // Team roles must be assigned around the scoring objective, not whichever
    // decoy/opponent the legacy focus heuristic happened to select. A decoy is
    // a tactical hazard or setup tool; it is never a substitute for contesting
    // the actual death ball when that ball is loose.
    const target = ball;
    const score = p => {
        const d = Math.hypot(target.x - p.x, target.y - p.y);
        const gripPenalty = aiCanGrip(p) ? 0 : 220;
        const holderBonus = p.onBall && p.tball === target ? -10000 : 0;
        return d + gripPenalty + holderBonus;
    };
    const mine = score(me);
    const ranked = [me, ...allies].sort((a,b) => score(a) - score(b) || a.id - b.id);
    const challenger = ranked[0];
    const teammate = allies.slice().sort((a,b) => score(a) - score(b) || a.id - b.id)[0];
    const myHolder = me.onBall && me.tball === target;
    const allyHolder = allies.find(q => q.onBall && q.tball === target);
    let role = 'challenger';
    if (myHolder) role = 'carrier';
    else if (allyHolder) role = 'support';
    else if (challenger !== me) role = 'support';
    // Support lane is offset from the ball and biased toward the attacking side.
    // It is a strategic waypoint for future movement integration, not a teleport.
    const atk = aiGoalSign(me), offset = role === 'support' ? 190 : 0;
    const laneY = target.y < H * 0.5 ? target.y + 135 : target.y - 135;
    const supportTarget = role === 'support' ? {
        x: Math.max(me.r + 35, Math.min(W - me.r - 35, target.x + atk * offset)),
        y: Math.max(me.r + 35, Math.min(H - me.r - 35, laneY))
    } : null;
    return { role, teammate: role === 'support' ? (allyHolder || challenger) : teammate,
        focus: target, supportTarget, contestScore: mine, challengerId: challenger.id };
}

// Predict an opponent's likely next possession play and choose a conservative
// goal-side lane. This is a waypoint, not a hard commitment: urgent saves and
// immediate ball contests retain control of the movement planner.
function aiTacticalAnticipation(me, state, level) {
    if (typeof aiSequenceOpponentModel !== 'function' || me.onBall) return null;
    const models = aiSequenceOpponentModel(me, state || {});
    const goalDir = aiLeft(me.team) ? -1 : 1;
    let best = null;
    for (const item of models) {
        const foe = item.foe, model = item.model || {};
        const forecast = aiSequenceOpponentForecast(foe, model, Math.min(0.8, 0.28 + level * 0.055));
        const carrying = foe.onBall && foe.tball ? 1 : (model.carrierRate || 0.5);
        const pursuit = forecast.intent ? forecast.intent.pursue : 0.5;
        const special = forecast.intent ? forecast.intent.special : 0.5;
        const committed = foe.onBall && foe.tball;
        // Ball possession is a strong immediate signal; learned pursuit and
        // special-use tendencies only influence the plan after enough samples.
        const confidence = committed ? 0.9 : forecast.confidence * (0.45 * pursuit + 0.25 * special + 0.3 * carrying);
        if (!committed && (confidence < 0.22 || Math.hypot(foe.x - ball.x, foe.y - ball.y) > 760)) continue;
        const rawX = forecast.x + goalDir * (committed ? 205 : 145);
        const lo = me.r + 70, hi = W - me.r - 70;
        let x = Math.max(lo, Math.min(hi, rawX));
        // Keep the waypoint on our side of the net, where it can cover a shot
        // without chasing the carrier deep into their half.
        x = goalDir > 0 ? Math.max(NETX + 55, x) : Math.min(NETX - 55, x);
        x = Math.max(lo, Math.min(hi, x));
        const score = confidence * (committed ? 1.0 : 0.72) - Math.abs(x - me.x) / 2600;
        if (!best || score > best.score)
            best = { x, y: forecast.y, foeId: foe.id, confidence, committed: !!committed,
                predictedX: forecast.x, predictedY: forecast.y, score,
                reason: committed ? 'goal-side-cover-against-ball-carrier' : 'anticipate-opponent-pursuit' };
    }
    return best && best.confidence >= 0.22 ? best : null;
}

// TEMPO CONTROL
// Off-ball players should always have a purposeful next position. This planner
// balances pressure, defensive stabilization, counter windows and support lanes.
// It emits a soft horizontal waypoint; urgent physics/interception handlers win.
function aiTacticalOffensiveLane(me, anchor, atk, foes, preferredY, preferFlank) {
    // Choose a real second dimension for the play: a clear high/low flank that
    // approaches the ball without stacking directly on top of a teammate.
    const flankY = anchor.y + (me.id % 2 ? -1 : 1) * 150;
    const ys = [anchor.y - 190, anchor.y + 190, flankY, H * 0.34, H * 0.66, preferredY];
    let best = null;
    for (const rawY of ys) {
        if (!Number.isFinite(rawY)) continue;
        const y = Math.max(me.r + 42, Math.min(H - me.r - 78, rawY));
        const nearest = foes.reduce((d, foe) => Math.min(d, Math.hypot(anchor.x - foe.x, y - foe.y)), 900);
        const teammateCrowd = players.filter(q => q !== me && q.team === me.team && q.alive)
            .reduce((d, mate) => Math.min(d, Math.hypot(mate.x - anchor.x, mate.y - y)), 900);
        const verticalCost = Math.abs(y - anchor.y);
        const currentCost = Math.abs(y - me.y);
        const flankBonus = preferFlank && verticalCost >= 85 && verticalCost <= 230 ? 78 : 0;
        const score = Math.min(420, nearest) * 0.58 + Math.min(260, teammateCrowd) * 0.20 + flankBonus -
            verticalCost * 0.30 - currentCost * 0.10;
        if (!best || score > best.score) best = { y, score, nearestEnemy: nearest };
    }
    return best || { y: Math.max(me.r + 42, Math.min(H - me.r - 78, preferredY || anchor.y)), score: 0 };
}

function aiTacticalTempoPlan(me, state, level, teamPlan, anticipation) {
    if (me.onBall) return { mode: 'carrier', target: null, targetY: null, score: 0, risk: 0, reward: 0 };
    const atk = aiGoalSign(me), ownGoalDir = -atk;
    const foes = aiFoes(me).filter(q => q.alive);
    const enemyCarrier = foes.find(q => q.onBall && q.tball === ball);
    const allyCarrier = players.find(q => q !== me && q.team === me.team && q.alive && q.onBall && q.tball === ball);
    const ballDist = Math.hypot(ball.x - me.x, ball.y - me.y);
    const ownGoalThreat = (ball.x - NETX) * ownGoalDir > -100 ||
        (enemyCarrier && (enemyCarrier.x - NETX) * ownGoalDir > -220);
    const foeRecovering = foes.some(q => (q.stunT || 0) > 0.18 || (q.knockT || 0) > 0.18);
    const goalSide = (x, offset) => x + ownGoalDir * offset;
    let mode = 'press', targetX = ball.x - atk * 125, targetY = ball.y, reward = 0.48, risk = 0.35, reason = 'contest-next-ball-lane';

    if (enemyCarrier) {
        // Equalize tempo: protect the dangerous lane first, then close the gap
        // without following the carrier deep into their attacking half.
        mode = 'equalize';
        targetX = goalSide(enemyCarrier.x, 185);
        targetY = enemyCarrier.y;
        reward = 0.68; risk = ownGoalThreat ? 0.28 : 0.52;
        reason = 'deny-opponent-carrier-forward-lane';
    } else if (allyCarrier) {
        // Press the advantage without crowding the carrier: occupy a forward
        // passing/rebound lane where a follow-up can be made immediately.
        mode = 'support';
        targetX = allyCarrier.x + atk * 210;
        targetY = allyCarrier.y;
        reward = 0.72; risk = 0.24;
        reason = 'forward-support-for-teammate-possession';
    } else if (foeRecovering && ballDist < 900) {
        // A temporary recovery window is a tempo-steal opportunity. Contest it
        // only when the ball is not already a direct own-goal emergency.
        mode = 'steal';
        targetX = ball.x - atk * 75;
        targetY = ball.y;
        reward = 0.78; risk = ownGoalThreat ? 0.72 : 0.34;
        reason = 'exploit-opponent-recovery-window';
    } else if ((ball.x - NETX) * atk > 120) {
        // Keep pressure on the opponent's half, but stage behind the ball rather
        // than sprinting blindly past it and surrendering the counter lane.
        mode = 'press';
        targetX = ball.x - atk * 115;
        targetY = ball.y;
        reward = 0.74; risk = 0.42;
        reason = 'maintain-attacking-half-pressure';
    } else if (teamPlan && teamPlan.role === 'support' && teamPlan.supportTarget) {
        mode = 'support';
        targetX = teamPlan.supportTarget.x;
        targetY = teamPlan.supportTarget.y;
        reward = 0.62; risk = 0.22;
        reason = 'occupy-complementary-team-lane';
    } else if (anticipation && anticipation.confidence >= 0.3) {
        mode = 'counter';
        targetX = anticipation.x;
        targetY = anticipation.y;
        reward = 0.61; risk = 0.26;
        reason = 'hold-counter-interception-lane';
    } else {
        // Neutral tempo: stay active near the next contest instead of waiting
        // passively at a fixed midline. This is intentionally a staging point.
        mode = 'probe';
        targetX = ball.x - atk * 115;
        targetY = ball.y;
        reward = 0.56; risk = 0.30;
        reason = 'probe-next-contest-lane';
    }

    // Risk budget: a setup or tempo steal may justify exposure, but not when a
    // likely goal threat is already developing. Scale commitment with skill.
    const skill = aiTacticalClamp((level - 1) / 9);
    const riskBudget = ownGoalThreat ? 0.34 + skill * 0.08 : 0.48 + skill * 0.20;
    // A live combo/setup plan can justify measured exposure. It never erases
    // imminent-goal risk; it only raises the value of a position when the planned
    // sequence has a real setup target or a selected synergy follow-through.
    const sequence = state && state.sequencePlan;
    const synergy = state && state.synergyPlan;
    const setupValue = (sequence && ['selected', 'executing', 'followup'].includes(sequence.phase) ? 0.12 : 0) +
        (sequence && sequence.setupTarget ? 0.08 : 0) +
        (synergy && synergy.expiresAtTick >= aiTickN ? 0.14 : 0);
    const exposureCost = risk * (1 - riskBudget);
    const emergencyCost = ownGoalThreat && (mode === 'steal' || mode === 'press') ? 0.24 : 0;
    const value = reward + setupValue - exposureCost - emergencyCost;
    const allowed = value > 0.24 && !(ownGoalThreat && mode === 'press' && setupValue < 0.18);
    const anchor = mode === 'support' && teamPlan && teamPlan.supportTarget ? teamPlan.supportTarget :
        mode === 'support' && allyCarrier ? allyCarrier : enemyCarrier || ball;
    const lane = aiTacticalOffensiveLane(me, anchor, atk, foes, targetY,
        ['press', 'support', 'probe'].includes(mode));
    const finalMode = allowed ? mode : 'stabilize';
    const crossNet = allowed && !ownGoalThreat && ['press', 'support', 'steal'].includes(mode) &&
        (ball.x - NETX) * atk > 90 && (me.x - NETX) * atk < -me.r;
    let finalX = allowed ? targetX : goalSide(ball.x, 205);
    if (crossNet && (finalX - NETX) * atk < 130) finalX = NETX + atk * 150;
    const crossY = typeof NET_GAP === 'number' ? Math.max(me.r + 18, NET_GAP - me.r - 18) : me.r + 48;
    const finalY = allowed ? (crossNet ? Math.min(lane.y, crossY) : lane.y) :
        Math.max(me.r + 45, Math.min(H - me.r - 80, ball.y));
    return { mode: finalMode, targetX: finalX, targetY: finalY, crossNet, laneScore: lane.score,
        nearestEnemyToLane: lane.nearestEnemy, score: value, reward, setupValue, exposureCost, risk, riskBudget, allowed,
        reason: crossNet ? 'cross-net-to-join-the-attack' : allowed ? reason : 'protect-goal-before-recommitting' };
}

function aiTacticalEvaluate(me, state) {
    const level = aiTacticalLevel(me);
    const horizon = 0.6 + (level - 1) * 0.48; // 0.6 s at level 1; ~4.9 s at level 10
    const ownGoal = aiLeft(me.team) ? -1 : 1;
    const bodies = [ball, ...decoys];
    const candidates = [];
    const teamPlan = aiTacticalTeamPlan(me, state && state.fb ? state.fb : ball);
    const anticipation = aiTacticalAnticipation(me, state, level);
    const tempo = aiTacticalTempoPlan(me, state, level, teamPlan, anticipation);
    const add = (intent, score, target, urgency, confidence, reason, data = {}) => {
        candidates.push({ intent, score, target: target || null, urgency, confidence, reason, ...data });
    };

    // 1. Survival: immediate collision risk is available at every level. Better
    // levels additionally forecast whether a free body will score on our goal.
    if (!me.onBall) {
        let closest = null;
        for (const body of bodies) {
            if (body.team === me.team && body !== ball)
                continue;
            const d = Math.hypot(body.x - me.x, body.y - me.y);
            if (d > 430)
                continue;
            const minGap = aiPathMin(me, body, 0, false, me.r, W - me.r);
            if (minGap < AI_THREAT + 8 && (!closest || minGap < closest.minGap))
                closest = { body, minGap };
        }
        if (closest) {
            const urgency = aiTacticalClamp((AI_THREAT + 8 - closest.minGap) / (AI_THREAT + 8));
            add('defend', 118 + urgency * 24, closest.body, urgency, 0.88,
                'A lethal body is predicted to pass dangerously close.', { minGap: closest.minGap });
        }
        if (level >= 4) {
            for (const body of bodies) {
                if (body.team === me.team && body !== ball)
                    continue;
                const forecast = aiForecast(body);
                if (forecast.end !== ownGoal || !forecast.path.length)
                    continue;
                const eta = forecast.path.length * DT;
                if (eta > horizon)
                    continue;
                const urgency = aiTacticalClamp(1 - eta / horizon);
                const score = 104 + urgency * 27;
                add('defend', score, body, urgency, level >= 8 ? 0.94 : 0.78,
                    'A free body is forecast to reach our goal.', { eta });
            }
        }
    }

    // 2. Counterplay: from level 5 onward, recognize an opponent's released shot
    // as an opportunity rather than merely another incoming ball.
    if (!me.onBall && level >= 5 && aiCounterable(me, ball)) {
        const arrival = aiCounterArrival(me);
        if (arrival && arrival.t <= horizon) {
            const urgency = aiTacticalClamp(1 - arrival.t / horizon);
            add('counter', 88 + urgency * 18, ball, urgency, level >= 8 ? 0.9 : 0.76,
                'An opponent shot can be intercepted for an Aerial Counter Boost.', { eta: arrival.t, arrival });
        }
    }

    // 3. Offense: value the held ball by its likely scoring or hit outcome.
    if (me.onBall && me.tball) {
        const scores = aiFlight(me.tball, me.team);
        const hit = aiBallHit(me.tball, me);
        const score = scores ? 98 : hit >= AI_HIT_MIN ? 90 + aiTacticalClamp((hit - AI_HIT_MIN) / 100) * 8 : 62;
        add('attack', score, me.tball, scores || hit >= AI_HIT_MIN ? 0.9 : 0.48,
            level >= 8 ? 0.92 : 0.78,
            scores ? 'The held ball has a scoring release available.' : hit >= AI_HIT_MIN ? 'The held ball has a credible opponent hit available.' : 'Improve the held-ball setup before releasing.', { scores, hit });
    }

    // 4. Ball acquisition: choose a free body on our side that is reachable.
    // Team-owned decoys are eligible, but an enemy-held body is not.
    if (!me.onBall) {
        let best = null;
        for (const body of bodies) {
            if (players.some(p => p !== me && p.onBall && p.tball === body))
                continue;
            const side = (body.x - NETX) * aiSide(me);
            if (side > 80)
                continue;
            const d = Math.hypot(body.x - me.x, body.y - me.y);
            const reach = Math.max(0, 1 - d / (level >= 8 ? 1000 : 720));
            const score = 48 + reach * 20 + (side < -120 ? 5 : 0);
            if (!best || score > best.score)
                best = { body, score, d };
        }
        if (best)
            add('secure', best.score, best.body, aiTacticalClamp(1 - best.d / 900), 0.66,
                'A free ball or decoy is available on our half.', { distance: best.d });
    }

    // 5. Team coordination: assign one player to contest and the other to a
    // complementary support lane. A carrier's teammate supports rather than
    // trying to grab the same ball; a better-placed teammate gets the contest.
    if (teamPlan.role === 'support') {
        const ally = teamPlan.teammate;
        const d = ally ? Math.hypot(ally.x - (state && state.fb ? state.fb.x : ball.x), ally.y - (state && state.fb ? state.fb.y : ball.y)) : 0;
        add('support', 58 + aiTacticalClamp(1 - d / 800) * 14, teamPlan.focus, 0.38, 0.84,
            ally && ally.onBall ? 'Teammate has possession; occupy a complementary support lane.' : 'Teammate has the better contest; cover a separate lane.',
            { teammate: ally && ally.id, supportTarget: teamPlan.supportTarget, teamRole: teamPlan.role });
    } else if (teamPlan.role === 'carrier') {
        add('support', 54, teamPlan.focus, 0.25, 0.8,
            'Maintain possession while the teammate provides the secondary lane.',
            { teammate: teamPlan.teammate && teamPlan.teammate.id, teamRole: teamPlan.role });
    }

    // 6. Always provide a safe fallback so callers never have to handle an empty
    // decision. Candidate order is deterministic for reproducible matches.
    add('reposition', 10, null, 0, 0.5, 'No higher-priority tactical opportunity is present.');
    candidates.sort((a, b) => b.score - a.score || AI_TACTICAL_INTENTS.indexOf(a.intent) - AI_TACTICAL_INTENTS.indexOf(b.intent));
    const best = candidates[0];
    return {
        level, horizon, intent: best.intent, target: best.target,
        score: best.score, urgency: best.urgency, confidence: best.confidence, eta: best.eta,
        reason: best.reason, candidates, teamPlan, anticipation, tempo
    };
}


// CROSS-ACTION ARBITRATION
// Equipped specials become proposals competing with the ordinary tactical plan.
// Existing ability handlers remain the execution authority; this layer chooses
// which handler gets a chance to act rather than duplicating its execution logic.
function aiTacticalBaseValue(decision) {
    if (!decision) return 35;
    const c = decision.candidates && decision.candidates.find(x => x.intent === decision.intent);
    const intent = decision.intent || (c && c.intent) || 'reposition';
    const values = { defend: 76, counter: 68, attack: 62, secure: 50, support: 44, reposition: 32 };
    let value = (values[intent] || 32) + (c && c.urgency || decision.urgency || 0) * 10;
    // A loose ball is the win condition. Give ordinary ball acquisition a
    // meaningful priority over optional opponent harassment/setup actions.
    const holder = players.some(q => q.alive && q.onBall && q.tball === ball);
    if (!holder && decision.tempo && ['press', 'steal', 'probe'].includes(decision.tempo.mode))
        value += 18;
    return value;
}

// Per-special trigger assessment. This is intentionally a proposal layer: it
// estimates whether the current situation is one in which an ability is useful.
// The existing aiSp* handler remains the final legality/safety authority.
function aiTacticalSpecialTrigger(me, A, id, decision, foes, nearestFoe, nearest) {
    const side = aiSide(me), atk = aiGoalSign(me), dBall = Math.hypot(ball.x - me.x, ball.y - me.y);
    const forecast = () => aiForecast(ball);
    const enemyHolder = foes.find(q => q.onBall && q.tball === ball);
    const urgent = decision.urgency || 0;
    const result = (eligible, fit, reason, confidence = 0.72) => ({ eligible, fit, reason, confidence });
    const safeBall = () => dBall > 160 && aiPathMin(me, ball, 0, false, me.r, W - me.r) >= AI_THREAT * 2;
    switch (id) {
        case 'explode': {
            const c = typeof aiEvaluateExplode === 'function' ? aiEvaluateExplode(me) : null;
            return c ? result(true, Math.min(48, 24 + c.score / 35), c.reason, c.confidence) : result(false, -30, 'No favorable blast rollout is available.', 0.9);
        }
        case 'bat': {
            const close = nearest < 320;
            const ballNear = dBall < BAT_REACH + ball.r + 90;
            const dashSetup = (me.special === 'dash' || me.special2 === 'dash') && foes.some(q => aiTacticalDashBatWindow(me,q));
            return result((close || ballNear || dashSetup) && !me.onBall && !me.rope && !me.pending,
                dashSetup && !close && !ballNear ? 34 : close ? 30 + Math.max(0, 18 - nearest / 18) : ballNear ? 22 : -18,
                dashSetup && !close && !ballNear ? 'A dash can close an opponent into a Bat engagement window.' : close ? 'Opponent is within practical swing approach range.' : ballNear ? 'Ball is entering swing range.' : 'No close-range swing opportunity.');
        }
        case 'barbwire': {
            const target = foes.find(q => Math.hypot(q.x - me.x, q.y - me.y) < AI_BARB_NEAR && aiBarbLine(me, q, ball));
            return result(!!target && !me.onBall && !me.rope && !me.pending,
                target ? 44 : -28, target ? 'Hook line intersects an opponent.' : 'No opponent intersects the hook line.', 0.86);
        }
        case 'arrow': {
            if (!safeBall() || me.onBall || me.rope || me.pending || me.casts.length) return result(false, -28, 'Aiming would leave the player exposed or is currently blocked.');
            let plan = typeof aiArrowPlan === 'function' ? aiArrowPlan(me) : null;
            // A direct shot can be unattractive precisely because the peg is
            // needed to bend it. Keep a ball-directed candidate available when
            // a friendly mirror is already deployed; the synergy evaluator must
            // still prove that the reflected rollout beats the direct baseline.
            if (!plan && pegs.some(q => q.owner === me) && dBall < 1000)
                plan = { kind: 'ball', charge: 0.8 };
            const p = result(!!plan, plan ? 36 : -24, plan ? `A viable ${plan.kind} arrow plan is available.` : 'No worthwhile arrow trajectory or target is available.', 0.84);
            p.plan = plan;
            return p;
        }
        case 'marionette': {
            const holder = !!enemyHolder, near = foes.some(q => Math.hypot(q.x - ball.x, q.y - ball.y) < 380);
            const threat = forecast().end === -atk, recentShot = (A.shotT || 0) > 0;
            const ok = !me.onBall && !me.rope && !me.pending && (holder || near || threat || recentShot || decoys.filter(q => q.swarm && q.owner === me).length >= 2);
            return result(ok, holder || threat ? 40 : recentShot ? 32 : near ? 25 : 8,
                holder ? 'Opponent controls the ball: a shove may disrupt their setup.' : threat ? 'Ball trajectory threatens our goal.' : recentShot ? 'A recently released shot may benefit from a corrective shove.' : near ? 'Opponent is contesting the ball.' : 'No meaningful shove opportunity.');
        }
        case 'plinko': {
            const f = forecast(), off = Math.max(0, aiTickN - f.stamp);
            let closePass = false;
            for (let n = off; n < Math.min(f.path.length, off + 100); n++) if (Math.hypot(f.path[n].x - me.x, f.path[n].y - me.y) < 70 && n - off > 15) { closePass = true; break; }
            const setup = me.ground && Math.abs(me.x - aiPlinkoSpot(me)) < 16 && aiPlinkoWant(me);
            const ricochetPlan = !!AI_RICOCHET && !A.E && !A.X && !A.V && typeof aiRicochetFind === 'function' ? aiRicochetFind(me) : null;
            const ricochet = !!ricochetPlan;
            const ok = !me.onBall && !me.casts.length && (closePass || setup || ricochet);
            const p = result(ok, closePass ? 42 : setup ? 20 : ricochet ? 18 : -20,
                closePass ? 'A predicted ball path crosses the peg placement point.' : setup ? 'A defensive or tactical peg position is available.' : ricochet ? 'A ricochet setup has a viable placement.' : 'No useful peg placement or ricochet opportunity.');
            p.ricochetPlan = ricochetPlan;
            return p;
        }
        case 'decoy': {
            const threat = forecast().end === -atk || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2;
            const foe = nearestFoe && (nearest < 420 || (nearestFoe.onBall && nearest < 800));
            const existing = decoys.find(q => q.owner === me);
            const alreadyPressuring = existing && nearestFoe && Math.hypot(existing.x - nearestFoe.x, existing.y - nearestFoe.y) < 300;
            const ok = !threat && safeBall() && foe && !alreadyPressuring && me.ground && !me.onBall;
            return result(!!ok, ok ? 28 : -24, ok ? 'An opponent is close enough to pressure with a decoy.' : 'Defence takes priority or an existing decoy already pressures the target.');
        }
        case 'boomerang': {
            const target = foes.find(q => {
                const dx = Math.abs(q.x - me.x), dy = Math.abs(q.y - me.y), low = q.y > aiFloorY(q.x) - AI_BOOM_LOW && Math.abs(dy) < 130 && !q.onBall;
                const high = !low && (q.onBall || q.y < aiFloorY(q.x) - 150) && dx < AI_BOOM_RANGE * 0.8;
                return dx <= AI_BOOM_RANGE && dx >= AI_BOOM_MIN && !netBetween(me, q) && (low || high);
            });
            return result(!!target && !me.onBall && !me.casts.length, target ? 40 : -26,
                target ? 'Opponent position supports a low sweep or high disruption volley.' : 'No opponent is in a useful boomerang lane.');
        }
        case 'builder': {
            const f = forecast(), save = f.end === -atk && dBall < 330 && Math.hypot(ball.vx, ball.vy) > 350 && Math.abs(ball.x - (side > 0 ? 0 : W)) < NETX;
            const block = foes.some(q => Math.abs(q.x - me.x) <= AI_BLD_RANGE && Math.abs(q.x - me.x) >= 60 && !netBetween(me, q) && Math.abs(q.y - me.y) <= 240);
            const ok = !me.onBall && !me.rope && !me.pending && (save || block);
            return result(ok, save ? 44 : block ? 26 : -24, save ? 'A fast ball threatening our goal can be blocked.' : block ? 'An opponent is in block-placement range.' : 'No useful defensive or zoning block location.');
        }
        case 'dash': {
            const evade = dBall < 650 && dBall > 100 && !me.onBall && !me.casts.length &&
                (aiPathMin(me, AIB, 0, false, me.r, W - me.r) < AI_THREAT * 1.4 || aiPathMin(me, AIB, 0, true, me.r, W - me.r) < AI_THREAT * 1.4);
            const recover = (ball.x - NETX) * side < -40 && dBall > 300 && (forecast().end === -atk || intentIs(decision, 'secure'));
            const batSetup = (me.special === 'bat' || me.special2 === 'bat') && foes.some(q => aiTacticalDashBatWindow(me,q));
            const ok = evade || recover || batSetup || (decision.intent === 'defend' && urgent > 0.45);
            return result(ok, evade ? 48 : recover ? 25 : batSetup ? 36 : ok ? 42 : -20, evade ? 'Predicted collision makes an evasive dash valuable.' : recover ? 'Dash can recover defensive position.' : batSetup ? 'Dash can close an opponent into a Bat engagement window.' : ok ? 'High urgency defensive state justifies preserving a dash option.' : 'No urgent dash opportunity.');
        }
        case 'warp': {
            const marker = me.warp, danger = typeof aiWarpDanger === 'function' && aiWarpDanger(me);
            const homeX = aiWarpHomeX(me), setup = me.ground && !me.rope && !me.pending && Math.abs(me.x - homeX) < 70 && (!marker || (me.cd.warp > 0 && Math.abs(marker.x - homeX) > 160));
            const batWindow = me.has('bat') && marker && me.cd.warp <= 0 ? foes.map(q => aiTacticalWarpBatWindow(me, q)).find(Boolean) : null;
            const ok = (marker && me.cd.warp <= 0 && danger && Math.hypot(ball.x - marker.x, ball.y - marker.y) > 140) || setup || !!batWindow;
            return result(ok, danger ? 42 : batWindow ? 38 : setup ? 18 : -22, danger ? 'Warp marker provides a defensive return from an exposed position.' : batWindow ? 'The existing Warp marker creates a Bat engagement window.' : setup ? 'A safe home-side warp marker can be established.' : 'Warp has no useful placement or return opportunity.');
        }
        case 'hopper': {
            const away = (me.x - NETX) * side > 40, held = !!enemyHolder, homeBall = (ball.x - NETX) * side < 40;
            const prey = foes.some(q => !netBetween(me, q) && Math.abs(q.x - me.x) < AI_HOP_DROP_REACH && Math.abs(q.x - me.x) > 60 && q.y > aiFloorY(q.x) - 70 && !q.onBall);
            const opening = me.onBall && me.tball === ball && Math.abs(me.x - NETX) < AI_HOP_CLIMB_NEAR && Math.hypot(ball.vx, ball.vy) < 250;
            const recover = away && (held || (homeBall && (forecast().end === -atk || Math.hypot(ball.vx, ball.vy) > 200)));
            const batWindow = me.has('bat') && !me.onBall && me.ground && !me.clinging
                ? aiTacticalGetHopperBatWindow(me, A, foes) : null;
            const ok = opening || (!me.onBall && me.ground && !me.clinging && (prey && away || recover || !!batWindow));
            return result(ok, opening ? 30 : recover ? 38 : batWindow ? 36 : prey ? 26 : -24, opening ? 'Opening net-climb opportunity.' : recover ? 'Return route is strategically urgent.' : batWindow ? 'The actual Hopper drop creates a Bat reach window.' : prey ? 'A grounded opponent can be approached from above.' : 'No useful hop route or drop target.');
        }
        case 'swap': {
            const f = forecast(), threat = f.end === -atk && f.path.length * DT < 1.3 && dBall > 220;
            const holder = enemyHolder && (ball.x - NETX) * side > 80 && Math.hypot(ball.vx, ball.vy) < 350 && me.ground && !enemyHolder.casts.length;
            const ok = !!(threat || holder);
            return result(ok, threat ? 46 : holder ? 32 : -28, threat ? 'Swap can relocate a shot forecast to score on us.' : holder ? 'A stationary opponent is holding the ball on their half.' : 'No safe save or ball-steal swap opportunity.');
        }
        case 'smoke': {
            const incoming = projectiles.some(pr => {
                if (pr.team === me.team || pr.stuck || (pr.type !== 'arrow' && pr.type !== 'boomerang')) return false;
                const dx = me.x - pr.x, dy = me.y - pr.y, dist = Math.hypot(dx, dy), speed = Math.hypot(pr.vx, pr.vy);
                return dist < AI_SMOKE_PROJ && speed > 100 && (pr.vx * dx + pr.vy * dy) / (speed * Math.max(dist, 1)) > 0.7;
            });
            const invade = (me.x - NETX) * side > 0 && foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < 420 && Math.hypot(q.x - ball.x, q.y - ball.y) < 320);
            const feint = me.onBall && A.hs && /^(shoot|sling|loop|whip)/.test(A.hs.plan || '') && A.hs.t > 0.2 && Math.hypot(ball.vx, ball.vy) > 200;
            const ok = incoming || invade || feint;
            return result(ok, incoming ? 50 : feint ? 28 : invade ? 20 : -30, incoming ? 'An enemy projectile is closing on the player.' : feint ? 'Smoke can conceal an active shot setup.' : invade ? 'Smoke can obscure an invasion near the ball.' : 'No concealment or projectile-defense trigger.');
        }
        case 'swerve': {
            const ok = !me.onBall && !me.casts.length && Math.abs(ball.w) >= AI_SWERVE_MIN_W && Math.hypot(ball.vx, ball.vy) >= AI_SWERVE_MIN_V && Math.sign(ball.vx) === atk && foes.length > 0;
            return result(ok, ok ? 36 : -30, ok ? 'A fast, spinning shot is travelling toward the opponent.' : 'Ball lacks the speed, spin, or direction for a useful swerve.');
        }
        case 'mines': {
            const count = mineCount(me), stored = count > 0;
            const canPlant = count < MINE_MAX && me.ground && !me.onBall && !me.rope && !me.pending && !aiUrgent(me) && dBall > 450 && Math.hypot(ball.vx, ball.vy) < 700;
            const ownX = side > 0 ? 0 : W, goalMines = mines.filter(m => m.owner === me && Math.abs(m.x - ownX) < 190).reduce((n,m) => n + m.n, 0);
            const netMines = mines.filter(m => m.owner === me && Math.abs(m.x - NETX) < 160).reduce((n,m) => n + m.n, 0);
            const offensiveWindow = (ball.x - NETX) * side > 0 && (ball.x - NETX) * side < 760 && foes.length > 0;
            const setup = canPlant && me.cd.mines <= 0 && (goalMines < AI_MINE_GOAL_N || (offensiveWindow && netMines < AI_MINE_NET_N));
            const arrowBoost = typeof aiMineArrowBoost === 'function' ? aiMineArrowBoost(me) : null;
            const out = result(stored || setup, arrowBoost ? 52 : stored ? 30 : setup ? 22 : -22, arrowBoost ? 'A friendly arrow is inside a mine blast and can receive a forward impulse.' : stored ? 'Existing mines may be detonated if their rollout or projectile boost is favorable.' : setup ? (offensiveWindow && netMines < AI_MINE_NET_N ? 'Safe window to establish a near-net offensive mine for projectile and ball boosts.' : 'Safe window to build the defensive mine stack.') : 'No safe mine placement or stored mine opportunity.');
            if (arrowBoost) out.arrowBoost = { gain: arrowBoost.gain };
            return out;
        }
        case 'split': {
            const bv = Math.hypot(ball.vx, ball.vy), dx = me.x - ball.x, dy = me.y - ball.y, dist = Math.hypot(dx, dy);
            const dodge = me.clones && me.clones.length && me.splitLock <= 0 && dist < me.r + ball.r + 170 && bv > 500 && (ball.vx * dx + ball.vy * dy) / (bv * Math.max(dist, 1)) > 0.8;
            const takeover = me.clones && me.clones.length && me.splitLock <= 0 && forecast().end === -atk && dist > 350 && me.clones.some(c => Math.hypot(c.x - ball.x, c.y - ball.y) < dist - 250 && c.lock <= 0);
            const setup = !me.clones?.length && me.ground && me.s >= 1 - 1e-6 && !aiUrgent(me) && !foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < 320) && (me.x - NETX) * side > -40 && (me.x - NETX) * side < 260;
            const ok = !!(dodge || takeover || setup);
            return result(ok, dodge ? 50 : takeover ? 44 : setup ? 20 : -26, dodge ? 'Clone switch can evade an imminent collision.' : takeover ? 'A clone has a substantially better defensive interception position.' : setup ? 'A safe near-net split can establish a home-side fallback.' : 'No useful clone switch or safe split opportunity.');
        }
        case 'accelerator': {
            const nodes = statics.filter(q => q.type === 'accelerator' && q.owner === me).sort((a,b) => b.id-a.id), last = nodes[0];
            const low = me.y > aiFloorY(me.x) - 70 && me.ground, high = me.y < AI_ACC_HIGH;
            const safe = !me.onBall && !me.rope && !me.pending && !aiUrgent(me) && dBall > 360 && !foes.some(q => Math.hypot(q.x-me.x,q.y-me.y) < 190);
            // Build a route deliberately: first node on our half; second node spaced
            // along the same half. The existing handler still places the actual node.
            let setupTarget = null;
            if (safe && !last) {
                const x = NETX - side * 130;
                setupTarget = { x: Math.max(me.r + 90, Math.min(W - me.r - 90, x)), y: aiFloorY(x) - me.r, stage: 'first-node' };
            } else if (safe && last) {
                const step = Math.min(300, AI_ACC_PAIR - 35);
                const preferred = last.x - side * step;
                const homeLo = side > 0 ? me.r + 90 : NETX + 80;
                const homeHi = side > 0 ? NETX - 80 : W - me.r - 90;
                const x = Math.max(homeLo, Math.min(homeHi, preferred));
                const separation = Math.abs(x - last.x);
                if ((last.x - NETX) * side < -80 && separation > 60 && separation < AI_ACC_PAIR)
                    setupTarget = { x, y: aiFloorY(x) - me.r, stage: 'second-node' };
            }
            const atTarget = setupTarget && Math.abs(me.x - setupTarget.x) < 34 && low;
            const setup = !!setupTarget && (atTarget || Math.abs(me.x - setupTarget.x) < 620);
            const out = result(setup, setup ? (atTarget ? 30 : 22) : -22,
                setup ? (atTarget ? 'At a safe accelerator-node placement point.' : 'Move to a planned accelerator-node placement point.') : 'No safe accelerator route extension is available.');
            if (setup) out.setupTarget = setupTarget;
            return out;
        }
        case 'portal': {
            const mine = portals.filter(q => q.owner === me), away = (me.x - NETX) * side > 80, home = (me.x - NETX) * side < -60;
            const rescue = mine.length === 1 && me.cd.portal <= 0 && forecast().end === -atk && forecast().path.length > 20 && forecast().path.some((q,i) => i * DT > 0.2 && i * DT < 1.2 && Math.hypot(q.x-me.x,q.y-me.y) < PORTAL_R + ball.r + 20);
            const pair = mine.length < 2 && me.cd.portal <= 0 && !foes.some(q => Math.hypot(q.x-me.x,q.y-me.y) < 140) && !aiDodge(me,ball,me.r,W-me.r) && (mine.length === 0 ? (home || away) : ((mine[0].x-NETX)*side < 0 ? away : home));
            const walk = mine.length >= 2 && away && mine.some(q => (q.x-NETX)*side > 0 && me.ground && Math.abs(q.x-me.x) < AI_PORTAL_WALK && A.retCool <= 0);
            const ok = rescue || pair || walk;
            return result(ok, rescue ? 46 : walk ? 32 : pair ? 20 : -24, rescue ? 'Portal can intercept a shot near the player and redirect it.' : walk ? 'A completed portal pair provides a fast return route.' : pair ? 'A calm position is available to complete a useful portal pair.' : 'No safe portal placement or traversal opportunity.');
        }
        case 'transmit':
            return result(false, -30, 'Composite Transmission is reserved for its authored campaign behavior.', 0.9);
        case 'awakened': {
            const near = foes.some(q => Math.hypot(q.x-me.x,q.y-me.y) < AI_AWAKE_SEE), loose = dBall < 320 && !players.some(q => q.onBall && q.tball === ball);
            const ok = !me.awakeT && (near || loose);
            return result(ok, near ? 30 : loose ? 24 : -22, near ? 'An opponent is close enough to justify the empowered collision window.' : loose ? 'A nearby loose ball can be contested during the empowered window.' : 'No nearby opponent or loose ball to exploit.');
        }
        default:
            return result(true, 0, 'No dedicated trigger policy; defer to the existing handler.', 0.5);
    }
}
function intentIs(decision, intent) { return decision && decision.intent === intent; }

// MOVESet SYNERGY EVALUATION
// Pair-level planning is deliberately separate from individual trigger policies.
// Only physically verified interactions receive a bonus; unknown pairs do not
// get speculative compatibility points. The handlers remain execution authority.
const AI_SPECIAL_SYNERGY_RULES = Object.freeze([
    Object.freeze({ id: 'mine-arrow-impulse', specials: ['mines', 'arrow'], lead: 'arrow', follow: 'mines' }),
    Object.freeze({ id: 'plinko-arrow-ricochet', specials: ['plinko', 'arrow'], lead: 'plinko', follow: 'arrow' })
]);

// Synergy values are measured as a delta against the best independent action,
// not as a reward for merely owning two compatible abilities. Domain models
// provide outcome estimates; this common gate applies execution risk and cost.
function aiTacticalSynergyAdvantage(combined, independent, confidence = 1, risk = 0, cost = 0) {
    if (!Number.isFinite(combined) || !Number.isFinite(independent)) return null;
    const rawGain = combined - independent;
    const expectedGain = rawGain * Math.max(0, Math.min(1, confidence)) - Math.max(0, risk) - Math.max(0, cost);
    return { combined, independent, rawGain, expectedGain };
}

function aiTacticalArrowMineLane(me, plan) {
    if (!plan || typeof aiArrowAng !== 'function') return null;
    const owned = mines.filter(m => m.owner === me);
    if (!owned.length) return null;
    const charge = Number.isFinite(plan.charge) ? plan.charge : 0.6;
    const angle = aiArrowAng(me, plan, charge);
    const speed = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * charge;
    const ux = Math.cos(angle), uy = Math.sin(angle), offset = me.r + ARROW_R + 2;
    let x = me.x + ux * offset, y = me.y + uy * offset;
    let vx = ux * speed, vy = uy * speed;
    let best = null;
    // Mirror the actual projectile's fixed horizontal velocity and gravity. The
    // check is only for an upcoming Mine blast window, not a substitute for the
    // authoritative arrow/mine collision code.
    for (let n = 0; n < Math.min(180, Math.ceil(ARROW_LIFE / DT)); n++) {
        x += vx * DT;
        y += vy * DT;
        vy += ARROW_G * DT;
        for (const mine of owned) {
            const d = Math.hypot(x - mine.x, y - mineY(mine));
            if (d <= MINE_R + ARROW_R + 8) {
                const candidate = { mineId: mine.id, distance: d, eta: (n + 1) * DT, angle, charge };
                if (!best || candidate.eta < best.eta) best = candidate;
            }
        }
        if (x < -OUT_D || x > W + OUT_D || y > H + PIT) break;
    }
    return best;
}

// Predict a ball-directed Arrow with and without the currently deployed peg
// field. Projectile substeps, gravity, peg contact normal, restitution and speed
// cap mirror arrows.js. We deliberately score only a ball impact: speculative
// opponent hits or terrain-block interactions are not awarded value here.
function aiTacticalArrowImpact(me, plan, usePegs, angleOverride = null) {
    if (!plan || plan.kind !== 'ball' || typeof aiArrowAng !== 'function' || typeof aiBallAt !== 'function') return null;
    if (portals.length >= 2) return null; // portalPass would alter the projectile path; do not approximate it.
    const charge = Number.isFinite(plan.charge) ? plan.charge : 0.8;
    const angle = Number.isFinite(angleOverride) ? angleOverride : aiArrowAng(me, plan, charge);
    const speed = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * charge;
    const ux = Math.cos(angle), uy = Math.sin(angle), offset = me.r + ARROW_R + 2;
    const a = { x: me.x + ux * offset, y: me.y + uy * offset, vx: ux * speed, vy: uy * speed, r: ARROW_R };
    let friendlyPegHit = false;
    for (let tick = 0; tick < Math.min(150, Math.ceil(ARROW_LIFE / DT)); tick++) {
        a.vy += ARROW_G * DT;
        const steps = Math.max(1, Math.ceil(Math.hypot(a.vx, a.vy) * DT / a.r));
        for (let sub = 0; sub < steps; sub++) {
            a.x += a.vx * DT / steps;
            a.y += a.vy * DT / steps;
            if (usePegs) {
                for (const peg of pegs) {
                    const dx = a.x - peg.x, dy = a.y - peg.y, d = Math.hypot(dx, dy), min = a.r + peg.r;
                    if (d >= min || d === 0) continue;
                    const nx = dx / d, ny = dy / d;
                    a.x = peg.x + nx * min;
                    a.y = peg.y + ny * min;
                    const vn = a.vx * nx + a.vy * ny;
                    if (vn < 0) {
                        a.vx -= (1 + PEG_ARROW_E) * vn * nx;
                        a.vy -= (1 + PEG_ARROW_E) * vn * ny;
                        const v = Math.hypot(a.vx, a.vy);
                        if (v > ARROW_VCAP) { a.vx *= ARROW_VCAP / v; a.vy *= ARROW_VCAP / v; }
                        if (peg.owner === me) friendlyPegHit = true;
                    }
                    break; // arrowPegBounce handles at most one peg per substep
                }
            }
            // These are conservative blockers. The live projectile checks
            // players and blocks before its strike; do not score a shot through
            // either without reproducing their full response here.
            if (players.some(q => q.alive && !smogged(q) && Math.hypot(a.x - q.x, a.y - q.y) < q.r + ARROW_R)) return null;
            if (projOf('block').some(k => !k.broken && bkCircle(k, a.x, a.y, a.r))) return null;
            const bp = aiBallAt(tick + 1);
            if (bp && Math.hypot(a.x - bp.x, a.y - bp.y) < ball.r + ARROW_R) {
                if (usePegs && !friendlyPegHit) return null; // the arrow would be consumed before our peg helps it
                const value = aiPushValue(me, ball, tick + 1, a.vx * ARROW_BALL_K, a.vy * ARROW_BALL_K, false);
                return { hit: true, friendlyPegHit, ticks: tick + 1, vx: a.vx, vy: a.vy, value };
            }
            if (typeof arrowHitsTerrain === 'function' && arrowHitsTerrain(a)) return null;
            if (a.x < -OUT_D || a.x > W + OUT_D || a.y > H + PIT || a.y < -OUT_D) return null;
        }
    }
    return null;
}

// Compare a live friendly Arrow's actual post-Mine trajectory against its
// unboosted trajectory. The Mine impulse is computed by the same helper used
// by detonateMines/aiMineArrowBoost; projectile gravity, substeps, peg bounce,
// blockers, terrain and Arrow->ball impulse follow arrows.js. Only a real ball
// impact is credited. This is intentionally conservative around other bodies.
function aiTacticalMineArrowValue(me, liveArrow, A = null) {
    const cacheKey = liveArrow ? `${liveArrow.id}:${Number(liveArrow.x).toFixed(1)}:${Number(liveArrow.y).toFixed(1)}:${Number(liveArrow.vx).toFixed(1)}:${Number(liveArrow.vy).toFixed(1)}` : 'none';
    if (A && A.mineArrowValueCache && A.mineArrowValueCache.tick === aiTickN && A.mineArrowValueCache.key === cacheKey) return A.mineArrowValueCache.value;
    const finish = value => { if (A) A.mineArrowValueCache = { tick: aiTickN, key: cacheKey, value }; return value; };
    if (portals.length >= 2 || !liveArrow || liveArrow.team !== me.team || liveArrow.stuck || liveArrow.spent || liveArrow.immune > 0 || !Number.isFinite(liveArrow.vx)) return finish(null);
    const blastDelay = 3; // aiMboomRun reaches its weight-key detonation window after ~3 simulation ticks.
    const ballAtBlast = aiBallAt(blastDelay), mineBall = aiBallCopy(ball);
    if (ballAtBlast) {
        mineBall.x = ballAtBlast.x; mineBall.y = ballAtBlast.y;
        mineBall.vx = ballAtBlast.vx; mineBall.vy = ballAtBlast.vy;
    }
    // Mine detonation impulses the ball and every nearby Arrow at the same time.
    const ballKick = aiMineKick(me, ballAtBlast ? { ...ballAtBlast, r: ball.r } : ball), predictedBallKick = ballKick;
    if (predictedBallKick.km > 0) {
        mineBall.vx += predictedBallKick.kx; mineBall.vy += predictedBallKick.ky;
        const bs = Math.hypot(mineBall.vx, mineBall.vy);
        if (bs > BALL_VMAX && typeof liftBallCap === 'function') liftBallCap(mineBall, bs);
    }
    const start = { x: liveArrow.x, y: liveArrow.y, vx: liveArrow.vx, vy: liveArrow.vy, r: liveArrow.r || ARROW_R };
    let delayedKick = null;
    const stepArrow = (a, tick) => {
        a.vy += ARROW_G * DT;
        const steps = Math.max(1, Math.ceil(Math.hypot(a.vx, a.vy) * DT / ARROW_R));
        for (let sub = 0; sub < steps; sub++) {
            a.x += a.vx * DT / steps; a.y += a.vy * DT / steps;
            // arrowPegBounce() handles at most one peg per substep.
            for (const peg of pegs) {
                const dx = a.x - peg.x, dy = a.y - peg.y, d = Math.hypot(dx, dy), min = ARROW_R + peg.r;
                if (d >= min || d === 0) continue;
                const nx = dx / d, ny = dy / d; a.x = peg.x + nx * min; a.y = peg.y + ny * min;
                const vn = a.vx * nx + a.vy * ny;
                if (vn < 0) { a.vx -= (1 + PEG_ARROW_E) * vn * nx; a.vy -= (1 + PEG_ARROW_E) * vn * ny; const v = Math.hypot(a.vx,a.vy); if (v > ARROW_VCAP) { a.vx *= ARROW_VCAP/v; a.vy *= ARROW_VCAP/v; } }
                break;
            }
            // arrowVsBlocks precedes arrowStrike; enemy players consume the Arrow before the ball.
            if (players.some(q => q.alive && q.team !== liveArrow.team && !(q.invT > 0) && !smogged(q) && Math.hypot(a.x-q.x,a.y-q.y) < q.r+ARROW_R)) return 'blocked';
            if (projOf('block').some(k => !k.broken && bkCircle(k,a.x,a.y,ARROW_R))) return 'blocked';
            const bp = aiBallAt(tick + 1);
            if (bp && Math.hypot(a.x-bp.x,a.y-bp.y) < ball.r+ARROW_R) return 'ball';
            if (arrowHitsTerrain(a) || a.x < -OUT_D || a.x > W+OUT_D || a.y > H+PIT || a.y < -OUT_D) return 'terrain';
        }
        return null;
    };
    // Roll the short interval between choosing detonation and the real weight-key
    // event. If the Arrow has already hit something or left the blast radius,
    // the proposed impulse is not credited.
    const atBlast = { ...start };
    for (let tick = 0; tick < blastDelay; tick++)
        if (stepArrow(atBlast, tick) !== null) return finish(null);
    delayedKick = aiMineKick(me, atBlast);
    if (!delayedKick || delayedKick.km < 120) return finish(null);
    const boostedSpeed = Math.hypot(atBlast.vx + delayedKick.kx, atBlast.vy + delayedKick.ky);
    if (boostedSpeed < 1) return finish(null);
    const scale = Math.min(1, ARROW_VCAP / boostedSpeed);
    const run = boosted => {
        const a = { ...atBlast };
        if (boosted) { a.vx = (a.vx + delayedKick.kx) * scale; a.vy = (a.vy + delayedKick.ky) * scale; }
        for (let tick = 0; tick < Math.min(150, Math.ceil(ARROW_LIFE / DT)); tick++) {
            a.vy += ARROW_G * DT;
            const steps = Math.max(1, Math.ceil(Math.hypot(a.vx, a.vy) * DT / ARROW_R));
            for (let sub = 0; sub < steps; sub++) {
                a.x += a.vx * DT / steps; a.y += a.vy * DT / steps;
                for (const peg of pegs) {
                    const dx = a.x - peg.x, dy = a.y - peg.y, d = Math.hypot(dx, dy), min = ARROW_R + peg.r;
                    if (d >= min || d === 0) continue;
                    const nx = dx / d, ny = dy / d; a.x = peg.x + nx * min; a.y = peg.y + ny * min;
                    const vn = a.vx * nx + a.vy * ny;
                    if (vn < 0) { a.vx -= (1 + PEG_ARROW_E) * vn * nx; a.vy -= (1 + PEG_ARROW_E) * vn * ny; const v = Math.hypot(a.vx,a.vy); if (v > ARROW_VCAP) { a.vx *= ARROW_VCAP/v; a.vy *= ARROW_VCAP/v; } }
                    break;
                }
                if (players.some(q => q.alive && q.team !== liveArrow.team && !(q.invT > 0) && !smogged(q) && Math.hypot(a.x-q.x,a.y-q.y) < q.r+ARROW_R)) return null;
                if (projOf('block').some(k => !k.broken && bkCircle(k,a.x,a.y,ARROW_R))) return null;
                const bp = aiBallAt(blastDelay + tick + 1);
                if (bp && Math.hypot(a.x-bp.x,a.y-bp.y) < ball.r+ARROW_R) {
                    const value = aiPushValue(me, mineBall, tick + 1, a.vx * ARROW_BALL_K, a.vy * ARROW_BALL_K, false);
                    return { value, ticks: blastDelay + tick + 1, vx: a.vx, vy: a.vy };
                }
                if (arrowHitsTerrain(a) || a.x < -OUT_D || a.x > W+OUT_D || a.y > H+PIT || a.y < -OUT_D) return null;
            }
        }
        return null;
    };
    const baseline = run(false), combined = run(true);
    if (!combined) return finish(null);
    const independent = baseline && Number.isFinite(baseline.value) ? baseline.value : aiPushValue(me, mineBall, 0, 0, 0, false);
    const advantage = aiTacticalSynergyAdvantage(combined.value, independent, 0.84, 24, 12);
    const value = advantage && advantage.expectedGain >= 28 ? { ...advantage, baseline, combined, kick: delayedKick, blastDelay } : null;
    return finish(value);
}

function aiTacticalPlinkoArrowValue(me, plan, A) {
    const owned = pegs.filter(q => q.owner === me);
    if (!owned.length) return null;
    const cacheKey = `${plan.kind}:${plan.charge || 0}`;
    if (A && A.plinkoArrowCache && A.plinkoArrowCache.key === cacheKey && aiTickN - A.plinkoArrowCache.tick < 8) {
        const cached = A.plinkoArrowCache.value;
        if (cached && cached.ricochet) {
            plan.ricochetAngle = cached.ricochet.angle;
            plan.ricochetExpectedGain = cached.expectedGain;
        }
        return cached;
    }
    const directPlan = { ...plan };
    delete directPlan.ricochetAngle;
    const direct = aiTacticalArrowImpact(me, directPlan, false);
    const independent = direct && Number.isFinite(direct.value) ? direct.value : aiPushValue(me, ball, 0, 0, 0, false);
    const angles = [];
    const offset = me.r + ARROW_R + 2;
    for (const peg of owned) {
        const d = Math.hypot(peg.x - me.x, peg.y - me.y);
        if (d < 1) continue;
        const centre = Math.atan2(peg.y - me.y, peg.x - me.x);
        const half = Math.asin(Math.min(0.98, (peg.r + ARROW_R + offset) / d));
        for (const f of [-0.9, -0.65, -0.35, 0, 0.35, 0.65, 0.9]) {
            const a = centre + half * f;
            if (!angles.some(v => Math.abs(Math.atan2(Math.sin(v-a), Math.cos(v-a))) < 0.012)) angles.push(a);
        }
    }
    let best = null;
    for (const angle of angles) {
        const candidate = aiTacticalArrowImpact(me, plan, true, angle);
        if (!candidate || !candidate.friendlyPegHit || !Number.isFinite(candidate.value)) continue;
        if (!best || candidate.value > best.value) best = { ...candidate, angle };
    }
    let value = null;
    if (best) {
        const advantage = aiTacticalSynergyAdvantage(best.value, independent, 0.9, 18, 12);
        if (advantage && advantage.expectedGain >= 85) {
            plan.ricochetAngle = best.angle;
            plan.ricochetExpectedGain = advantage.expectedGain;
            value = { ...advantage, ricochet: best, direct };
        }
    }
    if (A) A.plinkoArrowCache = { key: cacheKey, tick: aiTickN, value };
    return value;
}

// Predict a pre-established Portal pair acting on a ball already tethered to
// this player. Portal placement itself is intentionally not attempted while
// grappling: the existing Portal handler forbids that. This model only scores
// a portal pass that can occur with a pair already in the world.
function aiTacticalPortalTetherRollout(me, usePortal) {
    if (!me || !me.onBall || me.tball !== ball || !me.rope || !(me.len > 0)) return null;
    const pairs = [];
    for (let i = 0; i < portals.length; i++) for (let j = i + 1; j < portals.length; j++) {
        const a = portals[i], b = portals[j];
        if (a.owner === b.owner) pairs.push([a, b]);
    }
    if (usePortal && !pairs.length) return null;
    const atk = aiGoalSign(me), dt = DT;
    let x = ball.x, y = ball.y, vx = ball.vx, vy = ball.vy;
    let px = me.x, py = me.y, pvx = me.vx, pvy = me.vy;
    let snapT = me.stretchT || 0, teleported = false, entry = null;
    let bestProgress = -Infinity, maxGoalwardSpeed = 0;
    const horizon = 1.6;
    for (let n = 0; n < Math.ceil(horizon / dt); n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt; vy *= 1 - 0.05 * dt;
        x += vx * dt; y += vy * dt;
        pvx *= 1 - 0.08 * dt; pvy += G * dt; px += pvx * dt; py += pvy * dt;
        if (usePortal && !teleported) {
            let hit = null;
            for (const [a, b] of pairs) {
                if (Math.hypot(x-a.x, y-a.y) < PORTAL_R) { hit = [a,b]; break; }
                if (Math.hypot(x-b.x, y-b.y) < PORTAL_R) { hit = [b,a]; break; }
            }
            if (hit) {
                const [from, to] = hit, ex = Math.cos(to.ang), ey = Math.sin(to.ang);
                const speed = Math.max(Math.hypot(vx,vy), PORTAL_MIN_V), gap = PORTAL_R + ball.r + PORTAL_EXIT_GAP;
                x = to.x + ex * gap; y = to.y + ey * gap; vx = ex * speed; vy = ey * speed;
                teleported = true; entry = { portalId: from.id, exitId: to.id, tick: n+1 };
                const dist = Math.hypot(x-px, y-py), stretch = dist - ball.r - me.len;
                if (stretch > Math.max(BALL_SNAP_ABS, me.len * BALL_SNAP_REL)) snapT = BALL_SNAP_T;
            }
        }
        const dx = x-px, dy = y-py, d = Math.hypot(dx,dy) || 1;
        const stretch = d - ball.r - me.len;
        const nx = dx/d, ny = dy/d, closing = (pvx-vx)*nx + (pvy-vy)*ny;
        const btm = ball.tm || BALL_TM;
        if (snapT > 0 && stretch > 0) {
            const sf = Math.min(1, snapT / BALL_SNAP_FADE);
            const ballIn = -(vx*nx + vy*ny);
            const fh = (BALL_SNAP_K * stretch + BALL_SNAP_DAMP * Math.max(0,-closing)) * btm;
            const fs = Math.min(fh, Math.max(0,BALL_SNAP_VMAX-ballIn)*btm/dt) * sf;
            pvx += nx * fs * dt * BALL_PULL; pvy += ny * fs * dt * BALL_PULL;
            vx -= nx * fs * dt / btm; vy -= ny * fs * dt / btm;
            snapT = Math.max(0, snapT-dt);
        } else {
            if (stretch <= 0) snapT = 0;
            if (stretch > 0) {
                // Ordinary tether baseline: the same rigid outward-speed
                // cancellation and progressive spring used by stepGrapple.
                if (closing < 0) {
                    const J = -closing * BALL_RIGID;
                    pvx += nx * J * BALL_PULL; pvy += ny * J * BALL_PULL;
                    vx -= nx * J / btm; vy -= ny * J / btm;
                }
                const f = Math.max(0, KB * stretch * (1 + stretch/STRETCH_X0) - DB * Math.min(0,closing));
                pvx += nx * f * dt * BALL_PULL; pvy += ny * f * dt * BALL_PULL;
                vx -= nx * f * dt / btm; vy -= ny * f * dt / btm;
            }
        }
        const speed = Math.hypot(vx,vy), cap = typeof ballCap === 'function' ? ballCap(ball) : BALL_VMAX;
        if (speed > cap) { vx *= cap/speed; vy *= cap/speed; }
        maxGoalwardSpeed = Math.max(maxGoalwardSpeed, vx*atk);
        const progress = (x-ball.x)*atk + Math.max(-500,Math.min(500,vx*atk))*0.18;
        bestProgress = Math.max(bestProgress, progress);
        if (x < -OUT_D || x > W+OUT_D || y > H+PIT || y < -OUT_D) break;
    }
    return { teleported, entry, x, y, vx, vy, bestProgress, maxGoalwardSpeed };
}

function aiTacticalPortalTetherValue(me) {
    if (!me.has || !me.has('portal') || !me.onBall || me.tball !== ball || !me.rope) return null;
    const baseline = aiTacticalPortalTetherRollout(me, false);
    const combined = aiTacticalPortalTetherRollout(me, true);
    if (!baseline || !combined || !combined.teleported) return null;
    const advantage = aiTacticalSynergyAdvantage(combined.bestProgress, baseline.bestProgress, 0.62, 32, 18);
    if (!advantage || advantage.expectedGain < 70) return null;
    return { ...advantage, baseline, combined };
}

// Dash + Bat: estimate the actual dash impulse after its cast delay, then
// compare predicted opponent separation against the real swing reach. This is
// an engagement-window model, not a guarantee that a swing will connect.
function aiTacticalDashBatWindow(me, foe) {
    if (!foe || !me.dashSlot || me.dashSlot() < 0 || me.onBall || me.casts.length) return null;
    const dx = foe.x-me.x, dy = foe.y-me.y, lead = 0.42;
    const tx = foe.x + foe.vx*lead, ty = foe.y + foe.vy*lead;
    const ang = Math.atan2(ty-me.y, tx-me.x), ux = Math.cos(ang), uy = Math.sin(ang);
    let vx = me.vx, vy = me.vy;
    if (ux && vx*ux < 0) vx = 0;
    if (uy && vy*uy < 0) vy = 0;
    vx += ux*DASH_V; vy += uy*DASH_V;
    const px = me.x + (me.vx*DASH_CAST) + vx*Math.max(0,lead-DASH_CAST);
    const py = me.y + (me.vy*DASH_CAST) + vy*Math.max(0,lead-DASH_CAST) + 0.5*G*lead*lead;
    const gap = Math.hypot(tx-px,ty-py);
    const current = Math.hypot(dx,dy);
    const reach = BAT_REACH + me.r + foe.r;
    if (gap >= reach || gap >= current-24) return null;
    return { currentGap: current, projectedGap: gap, reach, eta: lead, angle: ang };
}

// Warp/Bat is a marker-to-engagement interaction, not a tether slingshot.
// Warp releases the grapple in its existing execution path; only a safe marker
// that places the player inside the opponent's projected Bat reach is credited.
function aiTacticalWarpBatWindow(me, foe) {
    const w = me && me.warp;
    const floorSafe = w && w.x > PL + me.r + 8 && w.x < W - PL - me.r - 8 && w.y >= me.r + 8 && Math.abs(w.y - (aiFloorY(w.x) - me.r)) <= 2;
    const occupied = w && (projOf('block').some(k => !k.broken && bkCircle(k, w.x, w.y, me.r)) || players.some(q => q !== me && q.alive && Math.hypot(q.x - w.x, q.y - w.y) < q.r + me.r + 4));
    if (!w || !foe || occupied || !me.has || !me.has('warp') || !me.has('bat') || me.cd.warp > 0 || me.cd.bat > 0 || me.onBall || me.rope || me.pending || me.casts.length || foe.onBall || !(aiSpotOk(w.x, w.y, me.r) || floorSafe)) return null;
    const lead = 0.28, en = aiEnemySnap(foe);
    for (let i = 0; i < Math.ceil(lead / DT); i++) aiEnemyStep(en);
    const gap = Math.hypot(w.x - en.x, w.y - en.y), reach = BAT_REACH + me.r + en.r;
    if (netBetween({ x: w.x, y: w.y }, en) || gap <= me.r + en.r + 8 || gap >= reach - 10) return null;
    if (Math.hypot(ball.x - w.x, ball.y - w.y) < 130) return null;
    return { gap, reach, eta: lead, marker: { x: w.x, y: w.y }, foeId: foe.id };
}

// Roll the actual Hopper hop/cling/drop state machine, then check whether the
// resulting drop creates a real Bat reach window. The opponent is advanced by
// the same lightweight enemy forecast used by the other AI engagement planners.
// We do not award value for merely reaching the ceiling or passing overhead.
function aiTacticalHopperBatWindow(me, foe) {
    if (!foe || !me.has || !me.has('hopper') || !me.has('bat') || (me.x - NETX) * aiSide(me) <= 40 || Math.abs(foe.x - me.x) >= AI_HOP_DROP_REACH || Math.abs(foe.x - me.x) <= 60 || foe.y <= aiFloorY(foe.x) - 70 || me.casts.length || aiDodge(me, ball, me.r, W - me.r) || me.onBall || me.rope || me.pending || !me.ground || me.clinging || me.cd.hopper > 0 || me.cd.bat > 0 || foe.onBall || netBetween(me, foe) || aiUrgent(me)) return null;
    const S = aiSimNew(me), en = aiEnemySnap(foe);
    let released = false, releaseT = 0, targetX = foe.x, best = null;
    for (let i = 0; i < 360; i++) {
        const k = aiNoKeys();
        if (i === 0) k.sp = true; // real Player.stepCasts -> Player.hop()
        else if (!released && S.me.hopT <= 0 && S.me.clinging && S.me.surf === 'C') {
            targetX = en.x + en.vx * 0.22;
            if (Math.abs(S.me.x - targetX) <= 22) {
                released = true; releaseT = i * DT; k.dn = true; // same one-tick release used by aiHopRun
            } else {
                k.up = true;
                k.r = targetX > S.me.x;
                k.l = targetX < S.me.x;
            }
        } else if (released) {
            // Let the real Hopper grace expire and fall; no artificial downward impulse.
            releaseT += DT;
        }
        const sc = aiSimStep(S, k);
        aiEnemyStep(en);
        if (S.me.alive === false || (sc !== null && sc !== S.me.team)) return null;
        if (released && S.me.hopT <= 0 && !S.me.clinging) {
            const gap = Math.hypot(S.me.x - en.x, S.me.y - en.y);
            const reach = BAT_REACH + S.me.r + en.r;
            if (gap < reach - 8 && gap > S.me.r + en.r + 4) {
                best = { gap, reach, eta: (i + 1) * DT, dropX: targetX, foeId: foe.id };
                break;
            }
            // Once the drop has reached the floor, there is no later aerial window.
            if (S.me.ground) break;
        }
        if (released && releaseT > 3.5) break;
        if (i > 12 && S.me.hopT <= 0 && !S.me.clinging && !released) return null;
    }
    return best;
}

function aiTacticalGetHopperBatWindow(me, A, foes) {
    const eligible = (foes || []).filter(q => q.alive && !q.onBall && !netBetween(me, q));
    const key = `${Math.round(me.x/24)}:${Math.round(me.y/24)}:${eligible.map(q => `${q.id}:${Math.round(q.x/24)}:${Math.round(q.y/24)}:${Math.round(q.vx/40)}`).join(',')}`;
    if (A.hopperBatCache && A.hopperBatCache.key === key && aiTickN - A.hopperBatCache.tick < 8) return A.hopperBatCache.value;
    let best = null;
    for (const foe of eligible) {
        const window = aiTacticalHopperBatWindow(me, foe);
        if (window && (!best || window.eta < best.eta)) best = window;
    }
    A.hopperBatCache = { tick: aiTickN, key, value: best };
    return best;
}

// Runtime A/B control for match testing. 1 = normal synergy priorities; 0 =
// evaluate and log synergies but remove their arbitration bonuses (control run).
let aiSynergyBonusScale = 1;
function setAISynergyBonusScale(value) {
    aiSynergyBonusScale = Number.isFinite(Number(value)) ? Math.max(0, Math.min(1, Number(value))) : 1;
    return aiSynergyBonusScale;
}
function aiTacticalApplySynergyBonus(proposal, synergy) {
    const applied = (Number(synergy.scoreBonus) || 0) * aiSynergyBonusScale;
    synergy.appliedScoreBonus = applied;
    proposal.score += applied;
    proposal.synergy = synergy;
    return applied;
}

function aiTacticalEvaluateSynergies(me, A, slots, proposals) {
    const equipped = new Set((slots || []).map(entry => entry && entry[1]).filter(Boolean));
    const byId = Object.fromEntries((proposals || []).map(p => [p.id, p]));
    const found = [];
    // Portal + tether is an implicit base-mechanic interaction: the player
    // establishes portals first, then grapples the ball through the pair.
    if (equipped.has('portal')) {
        let tether = A.portalTetherCache && aiTickN - A.portalTetherCache.tick < 8
            ? A.portalTetherCache.value : aiTacticalPortalTetherValue(me);
        if (!A.portalTetherCache || aiTickN - A.portalTetherCache.tick >= 8)
            A.portalTetherCache = { tick: aiTickN, value: tether };
        if (tether) {
            const synergy = { id: 'portal-tether-snap', phase: 'tethered-portal-pass', lead: 'portal', follow: 'grapple',
                scoreBonus: Math.max(8, Math.min(30, tether.expectedGain * 0.08)), confidence: 0.62,
                reason: 'A pre-established portal pair redirects the tethered ball and the existing overextension spring improves its predicted attacking trajectory.',
                evidence: { expectedGain: tether.expectedGain, entry: tether.combined.entry, baseline: tether.baseline, combined: tether.combined } };
            found.push(synergy);
        }
    }
    // Mobility is evaluated as an engagement setup, not as a generic movement bonus.
    if (equipped.has('dash') && equipped.has('bat')) {
        const bat = byId.bat, dash = byId.dash;
        const foes = aiFoes(me).filter(q => q.alive && !netBetween(me,q));
        let best = null;
        for (const foe of foes) {
            const window = aiTacticalDashBatWindow(me, foe);
            if (window && (!best || window.projectedGap < best.window.projectedGap)) best = { foe, window };
        }
        if (best && bat && dash && dash.ready && bat.ready) {
            const synergy = { id: 'dash-bat-engagement', phase: 'dash-into-swing-window', lead: 'dash', follow: 'bat',
                scoreBonus: 16, confidence: 0.68,
                reason: 'A dash is predicted to close an otherwise out-of-range opponent into the real Bat reach window.',
                evidence: { foeId: best.foe.id, ...best.window } };
            aiTacticalApplySynergyBonus(dash, synergy); found.push(synergy);
        }
    }
    if (equipped.has('warp') && equipped.has('bat')) {
        const warp = byId.warp, bat = byId.bat;
        if (warp && bat && warp.ready && bat.ready) {
            let best = null;
            for (const foe of aiFoes(me).filter(q => q.alive && !q.onBall)) {
                const window = aiTacticalWarpBatWindow(me, foe);
                if (window && (!best || window.gap < best.gap)) best = window;
            }
            if (best) {
                const synergy = { id: 'warp-bat-marker-engagement', phase: 'warp-to-bat-range', lead: 'warp', follow: 'bat',
                    scoreBonus: 18, confidence: 0.72,
                    reason: 'The existing Warp marker is safe and places the player inside the opponent\'s projected Bat reach; the Warp handler releases any grapple before teleporting.',
                    evidence: best };
                aiTacticalApplySynergyBonus(warp, synergy); found.push(synergy);
            }
        }
    }
    if (equipped.has('hopper') && equipped.has('bat')) {
        const hopper = byId.hopper, bat = byId.bat;
        if (hopper && bat && hopper.ready && bat.ready) {
            const best = aiTacticalGetHopperBatWindow(me, A, aiFoes(me));
            if (best) {
                const synergy = { id: 'hopper-bat-drop', phase: 'ceiling-drop-into-swing', lead: 'hopper', follow: 'bat',
                    scoreBonus: 14, confidence: 0.58,
                    reason: 'The actual Hopper cling/drop rollout places the player inside Bat reach after the drop; the Bat handler still decides whether and when to swing.',
                    evidence: best };
                aiTacticalApplySynergyBonus(hopper, synergy); found.push(synergy);
            }
        }
    }
    for (const rule of AI_SPECIAL_SYNERGY_RULES) {
        if (!rule.specials.every(id => equipped.has(id))) continue;
        const arrow = byId.arrow;
        if (!arrow) continue;
        if (rule.id === 'mine-arrow-impulse') {
            const minesProposal = byId.mines;
            if (!minesProposal) continue;
            const liveBoost = minesProposal.trigger && minesProposal.trigger.arrowBoost;
            const liveArrowValue = liveBoost ? aiTacticalMineArrowValue(me, liveBoost.arrow, A) : null;
            const lane = !liveBoost && arrow.trigger && arrow.trigger.plan
                ? aiTacticalArrowMineLane(me, arrow.trigger.plan) : null;
            if (liveArrowValue) {
                const synergy = {
                    id: rule.id, phase: 'detonate', lead: 'mines', follow: 'arrow',
                    scoreBonus: Math.max(8, Math.min(30, liveArrowValue.expectedGain * 0.1)), confidence: 0.84,
                    reason: "The Mine impulse is predicted to improve this live Arrow's actual ball-impact rollout over leaving it unboosted.",
                    evidence: { expectedGain: liveArrowValue.expectedGain, baseline: liveArrowValue.baseline, combined: liveArrowValue.combined, kick: liveArrowValue.kick }
                };
                aiTacticalApplySynergyBonus(minesProposal, synergy);
                found.push(synergy);
            } else if (lane && minesProposal.trigger && minesProposal.trigger.eligible) {
                const synergy = {
                    id: rule.id, phase: 'launch-then-boost', lead: 'arrow', follow: 'mines',
                    scoreBonus: 18, confidence: 0.82,
                    reason: 'The planned Arrow trajectory crosses an owned Mine blast window; fire first, then evaluate the timed impulse.',
                    evidence: { mineId: lane.mineId, eta: lane.eta, distance: lane.distance }
                };
                aiTacticalApplySynergyBonus(arrow, synergy);
                found.push(synergy);
            }
        } else if (rule.id === 'plinko-arrow-ricochet' && arrow.trigger && arrow.trigger.plan) {
            const evaluated = aiTacticalPlinkoArrowValue(me, arrow.trigger.plan, A);
            if (evaluated) {
                const scoreBonus = Math.max(8, Math.min(28, evaluated.expectedGain * 0.12));
                const synergy = {
                    id: rule.id, phase: 'peg-established', lead: 'plinko', follow: 'arrow',
                    scoreBonus, confidence: 0.9,
                    reason: 'A deployed friendly peg reflects the planned Arrow into a ball hit with a better rollout value than the direct shot.',
                    evidence: {
                        combinedValue: evaluated.combined, independentValue: evaluated.independent,
                        expectedGain: evaluated.expectedGain, impactTicks: evaluated.ricochet.ticks,
                        arrowVelocity: [evaluated.ricochet.vx, evaluated.ricochet.vy]
                    }
                };
                arrow.score += scoreBonus;
                arrow.synergy = synergy;
                found.push(synergy);
            }
        }
    }
    A.specialSynergies = found;
    if (typeof aiSynergyTelemetryProposal === 'function') aiSynergyTelemetryProposal(A, found);
    const active = found[0] || null;
    if (active) {
        const prior = A.synergyPlan;
        const same = prior && prior.id === active.id && aiTickN < prior.expiresAtTick;
        A.synergyPlan = {
            ...active,
            startedAtTick: same ? prior.startedAtTick : aiTickN,
            expiresAtTick: aiTickN + Math.ceil(4.5 / DT),
            phase: active.phase
        };
    } else if (A.synergyPlan && aiTickN >= A.synergyPlan.expiresAtTick) {
        A.synergyPlan = null;
    }
    return found;
}

function aiTacticalSpecialProposal(me, A, id, slot) {
    const decision = A.tactical || aiTacticalEvaluate(me, A);
    const level = decision.level || aiTacticalLevel(me);
    const foes = aiFoes(me).filter(q => q.alive);
    let nearest = Infinity, nearestFoe = null;
    for (const foe of foes) {
        const d = Math.hypot(foe.x - me.x, foe.y - me.y);
        if (d < nearest) { nearest = d; nearestFoe = foe; }
    }
    if (!A.specialTriggerCache) A.specialTriggerCache = {};
    const cadence = (id === 'plinko' || id === 'arrow') ? 8 : 2;
    let cachedProfile = A.specialTriggerCache[id];
    if (!cachedProfile || aiTickN - cachedProfile.tick >= cadence) {
        cachedProfile = { tick: aiTickN, value: aiTacticalSpecialTrigger(me, A, id, decision, foes, nearestFoe, nearest) };
        A.specialTriggerCache[id] = cachedProfile;
    }
    const profile = cachedProfile.value;
    const cooldownReady = id === 'dash' && typeof me.dashSlot === 'function' ? me.dashSlot() >= 0 : me.cd && me.cd[id] !== undefined ? me.cd[id] <= 0 : true;
    // Mines may detonate an existing stack even while the planting cooldown is active.
    const portalCount = id === 'portal' ? portals.filter(q => q.owner === me).length : 0;
    const cooldownBypass = (id === 'mines' && mineCount(me) > 0) || id === 'warp' ||
        (id === 'split' && me.clones && me.clones.length && me.splitLock <= 0) ||
        (id === 'hopper' && me.onBall && me.tball === ball && Math.abs(me.x - NETX) < AI_HOP_CLIMB_NEAR) ||
        (id === 'portal' && portalCount >= 2);
    const ready = cooldownBypass ? true : cooldownReady;
    const proposal = { kind: 'special', id, slot, score: 0, confidence: profile.confidence, reason: profile.reason, ready: ready && profile.eligible, trigger: profile };
    if (!proposal.ready || me.stunT > 0 || (me.awakeT > 0 && id !== 'awakened')) return proposal;

    const intent = decision.intent;
    const intentFit = {
        defend: ['dash','swap','smoke','builder','plinko','hopper','warp','portal','split','mines','explode','awakened'].includes(id) ? 12 : 0,
        counter: ['arrow','boomerang','marionette','barbwire','bat','swap','swerve'].includes(id) ? 12 : 0,
        attack: ['arrow','boomerang','bat','barbwire','explode','marionette','awakened','decoy'].includes(id) ? 12 : 0,
        secure: ['dash','hopper','warp','plinko','accelerator'].includes(id) ? 8 : 0,
        support: ['portal','accelerator','mines','builder','decoy'].includes(id) ? 8 : 0,
        reposition: ['warp','portal','hopper','dash','split','accelerator'].includes(id) ? 8 : 0
    }[intent] || 0;
    const teamRole = decision.teamPlan && decision.teamPlan.role || 'solo';
    const setupSpecials = ['mines','builder','portal','accelerator','decoy','plinko'];
    const contestSpecials = ['arrow','bat','barbwire','boomerang','marionette','swap'];
    let coordination = teamRole === 'support' ? (setupSpecials.includes(id) ? 13 : contestSpecials.includes(id) ? -9 : 0)
        : teamRole === 'challenger' ? (contestSpecials.includes(id) ? 5 : 0) : 0;
    // Avoid both teammates committing the same long-lived setup simultaneously.
    const ally = players.find(q => q !== me && q.team === me.team && q.alive);
    const allyAI = ally && ai[ally.id];
    const allyPlan = allyAI && (allyAI.sequencePlan || (allyAI.tactical && allyAI.tactical.selectedAction));
    if (allyPlan && (allyPlan.action === id || allyPlan.id === id) && ['mines','portal','accelerator','builder'].includes(id))
        coordination -= 18;
    proposal.coordination = coordination;
    if (typeof aiSequenceEvaluateSpecial === 'function') proposal.sequence = aiSequenceEvaluateSpecial(me, A, id, decision, profile);

    const sequenceDelta = proposal.sequence ? proposal.sequence.scoreDelta : 0;
    const levelScale = 0.82 + level * 0.018;
    proposal.score = Math.max(0, Math.min(100, (36 + profile.fit + intentFit + sequenceDelta + coordination) * levelScale));
    // Do not let a speculative Bat/harassment play outrank an available scoring
    // objective. When the real ball is loose and far away, contest it first;
    // opponent pressure is valuable only when it creates a direct ball advantage.
    const ballHeld = players.some(q => q.alive && q.onBall && q.tball === ball);
    const ballDistance = Math.hypot(ball.x - me.x, ball.y - me.y);
    const ballOnAttackSide = (ball.x - NETX) * aiGoalSign(me) > 80;
    const ballContestable = !ballHeld && ballDistance < 1150 && ballOnAttackSide &&
        !decision.candidates?.some(c => c.intent === 'defend' && (c.urgency || 0) >= 0.82);
    if (ballContestable && ['bat', 'barbwire', 'explode', 'marionette'].includes(id)) {
        const actualBallPlay = id === 'bat' && ballDistance < BAT_REACH + ball.r + 95;
        if (!actualBallPlay) proposal.score = Math.max(0, proposal.score - 30);
        proposal.ballFirstAdjustment = actualBallPlay ? 'ball-in-swing-range' : 'defer-opponent-harassment-for-ball-contest';
    }
    proposal.confidence = Math.min(0.98, profile.confidence + level * 0.012);
    proposal.reason = `${profile.reason} ${intentFit ? `It also supports ${intent}.` : ''} ${coordination ? `Team-role adjustment: ${coordination > 0 ? '+' : ''}${coordination}.` : ''}`.trim();
    return proposal;
}

function aiTacticalArbitrateSpecials(me, A, slots) {
    const decision = A.tactical || aiTacticalEvaluate(me, A);
    const base = { kind: 'ordinary', id: decision.intent, score: aiTacticalBaseValue(decision), reason: `Continue ${decision.intent}.` };
    const proposals = (slots || []).map((entry, index) => aiTacticalSpecialProposal(me, A, entry[1], index));
    const synergies = aiTacticalEvaluateSynergies(me, A, slots, proposals);
    proposals.sort((a, b) => b.score - a.score || a.slot - b.slot);
    const margin = 14 - decision.level;
    const winner = proposals.find(p => p.ready && p.score >= base.score + margin) || null;
    if (typeof aiSynergyTelemetryArbitration === 'function') aiSynergyTelemetryArbitration(A, proposals, base, winner, margin);
    if (winner && winner.synergy && typeof aiSynergyTelemetrySelected === 'function')
        aiSynergyTelemetrySelected(A, winner, winner.score - (winner.synergy.appliedScoreBonus ?? winner.synergy.scoreBonus ?? 0), margin);
    A.tactical.synergies = synergies;
    A.tactical.actions = [base, ...proposals].sort((a, b) => b.score - a.score);
    A.tactical.selectedAction = winner || base;
    if (winner && typeof aiSequenceCommit === 'function')
        aiSequenceCommit(A, winner);
    else if (A.sequencePlan && A.sequencePlan.startedAtTick < aiTickN - 240)
        A.sequencePlan = null;
    return { base, proposals, winner, margin };
}

// Apply only the strategic target selection here. Existing movement planners
// still decide how to reach, grapple, dodge, and release; special handlers receive
// the same `state.tactical` assessment through their shared state object.
function aiTacticalSelectFocus(me, state, currentFocus) {
    // Re-evaluate at 60 Hz of game time? A 2-tick cadence is 60 assessments/s
    // in a 120 Hz simulation, still far faster than human reaction while avoiding
    // repeated trajectory scans on every single physics tick.
    if (!state.tactical || state.tacticalTick === undefined || aiTickN - state.tacticalTick >= 2) {
        state.tactical = aiTacticalEvaluate(me, state);
        state.tacticalTick = aiTickN;
    }
    const decision = state.tactical;
    const followup = typeof aiSequenceFollowupIntent === 'function' ? aiSequenceFollowupIntent(state) : null;
    const urgentDefense = decision.candidates && decision.candidates.some(c => c.intent === 'defend' && (c.urgency || 0) >= 0.82);
    if (followup && !urgentDefense) {
        decision.intent = followup;
        decision.sequenceFollowup = true;
        decision.reason = `Following through after ${state.sequenceExecution.action}: ${followup}.`;
    } else {
        decision.sequenceFollowup = false;
    }
    if (me.onBall)
        return currentFocus;
    if (decision.target && (decision.intent === 'defend' || decision.intent === 'counter' || decision.intent === 'secure'))
        return decision.target;
    // Legacy focus ranking can prefer a nearby decoy or opponent. If the actual
    // ball is loose on the attacking side, that preference must not strand both
    // teammates in optional Bat/dodge behavior while nobody contests the score.
    const ballHeld = players.some(q => q.alive && q.onBall && q.tball === ball);
    const ballDist = Math.hypot(ball.x - me.x, ball.y - me.y);
    const attackSide = (ball.x - NETX) * aiGoalSign(me) > 70;
    const urgentDefend = decision.candidates && decision.candidates.some(c => c.intent === 'defend' && (c.urgency || 0) >= 0.82);
    if (!ballHeld && attackSide && ballDist < 1250 && !urgentDefend)
        return ball;
    return currentFocus;
}
