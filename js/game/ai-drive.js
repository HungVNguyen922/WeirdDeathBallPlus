// AI - reflexes, the per-tick driver, wall guard. Split from ai.js; loaded after it, in the order listed in index.html.
// An ENEMY decoy is solid and kills on touch, and none of the plans above (jobs, held swings, specials) look at it: they would walk, hop or swing straight into one. This runs last and overrides
// the movement keys: steer out of its way, let go of whatever we hold if it is about to hit us, and dash clear when it is close.
function aiDecoyReflex(me, A, k) {
    A.dcCool = Math.max(0, (A.dcCool || 0) - DT);
    A.decoyEscapeCool = Math.max(0, (A.decoyEscapeCool || 0) - DT);
    A.decoyEscapeT = Math.max(0, (A.decoyEscapeT || 0) - DT);
    if (!AI_DECOY_DODGE || me.invT > 0 || me.stunT > 0 || me.awakeT > 0)
        return;
    // Do not let a failed grapple-hop rollout turn into a deadlock between
    // nearby decoys. A plain UP jump is independent of grapple targeting and
    // gives the normal shot planner a fresh approach once the player clears them.
    if (A.decoyEscapeT > 0) {
        k.z = false; k.x = false; k.up = true; k.dn = false;
        k.l = false; k.r = false;
        return;
    }
    let d = null, bd = 1e9;
    for (const q of decoys) {
        const dist = Math.hypot(q.x - me.x, q.y - me.y);
        if (q.team !== me.team && dist < bd) { bd = dist; d = q; }
    }
    if (!d || bd > 380)
        return;
    const closeDecoys = decoys.filter(q => q.team !== me.team &&
        Math.abs(q.y - me.y) < me.r + q.r + 34 &&
        Math.abs(q.x - me.x) < (me.r + q.r) * 2.35);
    const boxed = closeDecoys.length >= 2 || bd < me.r + d.r + 24;
    const incomingDeathBall = aiDodge(me, ball, me.r, W - me.r);
    if (me.ground && boxed && !incomingDeathBall && A.decoyEscapeCool <= 0 && !me.onBall) {
        // Cancel stale grapple/interception work: its nearest-body assumption is
        // exactly what can keep choosing an unsafe grapple toward the decoy.
        A.job = null; A.E = null; A.X = null; A.M = null; A.V = null;
        A.rescueHold = null; A.pendingInterceptKind = null; A.interceptKind = null;
        A.decoyEscapeT = 0.18; A.decoyEscapeCool = 0.95;
        A.grappleDecision = { tick: aiTickN, status: 'bypassed', reason: 'plain-jump-decoy-escape' };
        k.z = false; k.x = false; k.up = true; k.dn = false;
        k.l = false; k.r = false;
        return;
    }
    const lo = me.r, hi = W - me.r, intent = (k.r ? 1 : 0) - (k.l ? 1 : 0);
    if (aiPathMin(me, d, intent, !!k.up, lo, hi) >= AI_THREAT)
        return;                                // what we were going to do is fine
    let dg = null, bestD = -1;                 // otherwise the steering that keeps us furthest from it
    for (const dir of [0, -1, 1])
        for (const up of [false, true]) {
            const m = aiPathMin(me, d, dir, up, lo, hi) + (dir === intent ? 6 : 0);
            if (m > bestD) { bestD = m; dg = { dir, up }; }
        }
    if (me.onBall)
        k.z = false;                           // (the rope would keep us in its path)
    k.l = dg.dir < 0; k.r = dg.dir > 0; k.up = dg.up;
    if (bd < 240 && A.dcCool <= 0 && me.dashSlot() >= 0 && !me.casts.length && !me.onBall) {
        const dir = dg.dir || (me.x >= d.x ? 1 : -1);
        if (aiSpotOk(me.x + dir * 300, me.y, me.r)) {
            k[aiDashKey(me)] = true; k.r = dir > 0; k.l = dir < 0; k.up = false; k.dn = false;
            A.dcCool = 0.5;
        }
    }
}
// PARRY REFLEX. A parry needs a fresh weight press, but the AI's keys are not presses (it taps weight all the time for grapple steps), so it opens the window itself (parryOn() in player-collide.js
// is false for it): whenever a death ball / an enemy decoy / an enemy arrow will be inside touching distance within AI_PARRY_T seconds. The window spends itself on the hit (the thing is thrown back
// off us instead of killing us) or, if the prediction was wrong, costs the usual PARRY_COOLDOWN, so it only fires on a real contact course. Not while invulnerable, or while holding that ball by the rope.
function aiParryThreat(me, b, R) {
    const rx = b.x - me.x, ry = b.y - me.y, vx = b.vx - me.vx, vy = b.vy - me.vy, vv = vx * vx + vy * vy;
    const t = vv > 1e-6 ? Math.max(0, Math.min(AI_PARRY_T, -(rx * vx + ry * vy) / vv)) : 0; // time of closest approach inside the horizon
    return Math.hypot(rx + vx * t, ry + vy * t) < R;
}
function aiParry(me, A) {
    A.pMiss = Math.max(0, (A.pMiss || 0) - DT);
    if (!AI_PARRY || !me.alive || me.sim || me.parryWin > 0 || me.parryCd > 0 || me.invT > 0 || me.awakeT > 0 || me.stunT > 0 || STG.safe)
        return;
    let hit = false;
    for (const b of [ball, ...decoys])
        if (!hit && b.team !== me.team && !(me.onBall && me.tball === b) && aiParryThreat(me, b, me.r + b.r))
            hit = true;
    if (!hit)
        for (const a of projOf('arrow'))
            if (!hit && a.team !== me.team && !a.stuck && !a.spent && !(a.ghost > 0) && aiParryThreat(me, a, me.r + ARROW_R))
                hit = true;
    if (!hit || A.pMiss > 0)
        return;
    if (Math.random() < AI_PARRY_SKILL) {
        me.parryWin = PARRY_WINDOW;
        aiStats.pw = (aiStats.pw || 0) + 1;
    } else
        A.pMiss = AI_PARRY_MISS_T;
}
// Bounded planner + loose-ball deadlock escape. Look-ahead jobs normally finish in a
// handful of slices; if one remains active too long it must not monopolize the
// controller indefinitely. The fallback is deliberately limited to a nearby,
// genuinely loose death ball (never a teammate's possession or an enemy carrier).
function aiStallRecovery(me, A, k) {
    const held = players.some(q => q.alive && q.onBall && q.tball === ball);
    const teammateHolding = players.some(q => q !== me && q.alive && q.team === me.team && q.onBall && q.tball === ball);
    const dist = Math.hypot(ball.x - me.x, ball.y - me.y);
    const active = me.alive && !me.onBall && !held && !teammateHolding && dist < 920;
    const WDG = A.__stallWatch || (A.__stallWatch = { x: me.x, y: me.y, t: 0, lastDist: dist });
    const moved = Math.hypot(me.x - WDG.x, me.y - WDG.y);
    const closing = dist < WDG.lastDist - 2.5;
    if (!active || moved > 5 || closing) {
        WDG.x = me.x; WDG.y = me.y; WDG.t = 0; WDG.lastDist = dist;
        return false;
    }
    WDG.t += DT;
    WDG.lastDist = dist;
    if (WDG.t < 0.72) return false;

    // Reclaim control from a stale look-ahead and take a direct, executable step.
    if (A.job && A.job.kind !== 'held') {
        A.job = null; A.out = null; A.jcool = Math.max(A.jcool || 0, 0.12);
    }
    if (A.E || A.X || A.M || A.V) {
        A.E = A.X = A.M = A.V = null;
        A.rescueHold = null;
    }
    const dx = ball.x - me.x, dy = ball.y - me.y;
    k.l = dx < -14; k.r = dx > 14;
    // If the ball is across the net, jump through the open upper gap rather than
    // repeatedly running into the net. Short pulses avoid permanent jump-lock.
    const across = (ball.x - NETX) * aiSide(me) < -me.r;
    if (across && me.ground && Math.abs(me.x - NETX) < 150) {
        A.__stallJump = Math.max(A.__stallJump || 0, 0.16);
    }
    if ((A.__stallJump || 0) > 0) {
        k.up = true;
        A.__stallJump = Math.max(0, A.__stallJump - DT);
    } else if (me.ground && dy < -125 && Math.abs(dx) < 420) {
        k.up = true;
    }
    if (dist < RANGE - 12 && dist > me.r + ball.r + 8 && aiCanGrip(me) &&
        (A.cool || 0) <= 0 && (A.jcool || 0) <= 0)
        k.z = true;
    A.movementDecision = { targetX: ball.x, targetY: ball.y, gap: dx, mine: true,
        focusIsDecoy: false, intent: 'stall-recovery', reason: 'loose-ball-deadlock-escape', stallT: WDG.t };
    // Reset the watchdog only after a real attempt, so it can retry if the first
    // jump/grapple was blocked but cannot spam an input every frame.
    if (WDG.t > 1.15) WDG.t = 0.25;
    return true;
}

function aiDrive(i) {
    if (i <= aiLastI)
        aiTickN++;                             // a new tick (aiDrive runs once per AI per tick, in order)
    aiLastI = i;
    const me = allPlayers[i], A = ai[i], k = aiNoKeys();
    // Planner watchdog: a generator that monopolizes the decision loop is not a
    // valid plan. Keep held-ball shaping intact; bound only free-movement jobs.
    if (A.job && A.job.kind !== 'held') {
        const limits = { jump: 150, cross: 150, mobility: 210, invade: 240, retreat: 210 };
        const limit = limits[A.job.kind] || 210;
        if (A.job.age > limit) {
            A.job = null; A.out = null;
            A.jcool = Math.max(A.jcool || 0, 0.12);
            A.invCool = Math.max(A.invCool || 0, 0.12);
        }
    }
    if (typeof aiSequenceAdvance === 'function')
        aiSequenceAdvance(me, A);
    AIB = A.fb = aiPickFocus(me, A);           // initial focus from the established focus rules
    if (typeof aiTacticalSelectFocus === 'function')
        AIB = A.fb = aiTacticalSelectFocus(me, A, AIB); // ranked intent can promote defense, counterplay, or ball acquisition
    A.t -= DT;
    A.cool = Math.max(0, (A.cool || 0) - DT);
    A.invCool = Math.max(0, (A.invCool || 0) - DT);
    A.shotT = Math.max(0, (A.shotT || 0) - DT); // time left in the window after letting go of the ball, when a follow-up shove / arrow may finish the shot
    A.noGrab = Math.max(0, A.noGrab - DT);
    if (me.onBall) {
        A.M = null;
        if (!A.held) {                         // just latched on
            A.held = true;
            A.hs = { t: 0, dashT: null, n: 0, plan: 'hold', next: 0.05, noDash: Math.random() >= AI_DASH_USE, opportunistic: A.pendingInterceptKind === 'opportunistic' };
            A.pendingInterceptKind = null;
            if (A.rescueHold != null) {       // this grab is a rescue: hold the 'hold' plan for the planned moment, then let go (no replanning)
                A.hs.rescue = A.rescueHold;
                A.hs.next = A.rescueHold; // (the normal plans take over once the rescue hold is over)
                A.rescueHold = null;
            }
            A.E = null;
            A.job = null;
        }
        const hs = A.hs;
        A.heldBody = AIB;                      // (remembered for the cooldown after we let go)
        if (me.tball === AIB && !A.job && hs.t >= hs.next && hs.dashT === null && !hs.commit) { // (re)plan; not once the dash is spent, that plan is committed
            A.out = { race: AI_RACE ? aiOtherThreat(me) : null };
            A.job = { kind: 'held', gen: aiHeldJob(me, hs, A.out), out: A.out, age: 0, done: false };
        }
        if (A.job && A.job.kind === 'held') {
            aiAdvance(A);
            if (A.job.done && A.job.age >= AI_PRE_H) {
                if (A.job.out.plan) {
                    hs.plan = A.job.out.plan;
                    if (AI_WHIPS[hs.plan]) aiStats.sw = (aiStats.sw || 0) + 1;
                    hs.warp = !!A.job.out.warp;
                    hs.plink = A.job.out.plink || null;
                }
                if (!A.job.out.race && A.job.out.val >= AI_COMMIT_V && !aiCanDash(me, hs) && /^(shoot|sling|loop|whip)/.test(hs.plan))
                    hs.commit = true;           // a shot that works in the look-ahead, and no dash to commit us: stop second-guessing it
                A.raceMode = !!A.job.out.race;  // (if we let go during a race, it is to go and deal with the other ball: no sulking cooldown)
                hs.next = hs.t + 0.15;
                A.job = null;
            }
        }
        aiHeldKeys(me, AIB, hs, k);
        // A held grapple is useful only while it is changing the ball's position
        // or velocity. If the ball and rope setup have stopped making progress,
        // release before the four-second grip meter tears the player away.
        const heldBall = me.tball || AIB;
        if (aiHeldProgressStalled(hs, heldBall) && !aiFlight(heldBall, me.team) && aiBallHit(heldBall, me) < AI_HIT_MIN) {
            k.z = false;
            A.grappleDecision = { tick: aiTickN, status: 'released', reason: 'held-ball-no-progress', stall: hs.stallT };
        }
        if (me.tball !== ball && aiPathMin(me, ball, 0, false, me.r, W - me.r) < me.r + ball.r + 12)
            k.z = false;                       // holding a decoy while the DEATH ball is about to reach us: let go and dodge
        else if (me.tball !== ball && A.combo === 'decoyArrow' && hs.t > 0.35 && aiDcaPressure(me) && !(aiFlight(me.tball, me.team) || aiBallHit(me.tball, me) >= AI_HIT_MIN))
            k.z = false;                       // stage 5: they are shooting on us and our decoy swing is not about to land: drop it and go and defend
        if (me.tball === AIB && players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === AIB)) { // tug of war: an enemy has it too
            hs.tug = (hs.tug || 0) + DT;
            if (hs.patience === undefined)
                hs.patience = 0.8 + Math.random() * 1.8; // random, so the two do not give up in lockstep
            if (hs.tug > hs.patience)
                k.z = false;                   // let go; the other one is left holding it and will shoot
        }
    } else {
        if (A.held) {                          // just let go (a throw): do not snatch it straight back
            A.held = false;
            A.hs = null;
            A.job = null;
            A.cool = A.raceMode ? 0.05 : 1;
            A.shotT = 1.5;
            A.raceMode = false;
            A.t = 0;
        }
        aiFree(i, me, A, k);
    }
    // If ordinary strategy has produced no physical progress toward a nearby
    // loose death ball, bypass the stand-off fallback and make a direct attempt.
    aiStallRecovery(me, A, k);
    if (AI_SPECIALS) aiSpecial(me, A, k);
    aiWallGuard(me, A, k);                 // Wallless stage: the keeper's weighted grapple hops overrule the plans above
    aiDecoyReflex(me, A, k);
    aiParry(me, A);
    Object.assign(me.keys, aiLag(A, k));
}
// ---- Wallless goal guard (see aiWallGuard below).
// On the Wallless stage the goal mouths reach the ceiling, so a high shot is a goal unless the keeper is up there to meet it. The AI nearest her own goal reacts to a shot (the ball flying at
// her goal at speed) that will arrive above her, or is already above her: WEIGHT held and the grapple tapped (a weighted grapple jump off the floor chains higher each time; in the air the tap
// re-hooks the nearest surface), and the moment the ball is within reach the grapple is held to grab it. Runs after the normal special logic each tick, so it owns the movement keys while it applies.
function aiWallGuard(me, A, k) {
    if (me.sim || !me.alive || !(me.stunT <= 0 || me.stunT === undefined) || typeof STG === 'undefined' || !STG.wallless || me.onBall) {
        A.wgT = 0;
        return;
    }
    const atk = aiGoalSign(me), gx = atk > 0 ? 0 : W, toward = -atk * ball.vx;      // her own goal line, and how fast the ball is flying at it
    if (toward < 250 || Math.abs(ball.x - gx) > W * 0.8 || Math.abs(me.x - gx) > W * 0.45) {
        A.wgT = 0;
        return;
    }
    const t = Math.min(1.5, Math.abs(ball.x - gx) / toward), arrives = ball.y + ball.vy * t;
    if (!(arrives < me.y - 45 || ball.y < me.y - 60)) {                               // it will not come in above her: the ordinary defence is enough
        A.wgT = 0;
        return;
    }
    A.wgT = (A.wgT || 0) + DT;
    k.x = true;
    if (Math.hypot(ball.x - me.x, ball.y - me.y) < playerReach(me)) {
        k.z = true;                                                                      // in reach: grab it
        return;
    }
    k.z = A.wgT % 0.26 < 0.16;                                                           // hop, hop, hop
    k.dn = false;
}
// Reaction delay: A.lvl (0..1, default 1 = none) is how sharp this computer player is. Below 1 it acts on what it decided a few ticks ago (up to AI_LAG_MAX ticks at lvl 0), which
// spoils the timing of its planned jumps and releases: the campaign uses it to make the early bosses beatable. The queue is dropped whenever the level changes.
const AI_LAG_MAX = 14;
function aiLag(A, k) {
    const lag = aiCampaign() ? Math.round((1 - Math.max(0, Math.min(1, A.lvl === undefined ? 1 : A.lvl))) * AI_LAG_MAX) : AI_LEVEL_LAG[aiLevelIdx()]; // (the campaign's bosses have their own level; everything else uses the menu's AI level)
    if (!lag) {
        A.kq = null;
        return k;
    }
    const q = A.kq && A.kq.lag === lag ? A.kq : (A.kq = { lag, a: [] });
    q.a.push({ ...k });
    return q.a.length > lag ? q.a.shift() : q.a[0];
}
