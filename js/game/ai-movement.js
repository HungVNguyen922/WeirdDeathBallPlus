// AI - movement and grapple keys when not tethered. Split from ai.js; loaded after it, in the order listed in index.html.
function aiFree(i, me, A, k) { // keys for an AI that is not tethered
    A.mvGap = 0;
    A.retreat = false;
    A.tempoJumpCool = Math.max(0, (A.tempoJumpCool || 0) - DT);
    A.tempoJumpPulse = Math.max(0, (A.tempoJumpPulse || 0) - DT);
    A.tempoWeightCool = Math.max(0, (A.tempoWeightCool || 0) - DT);
    const s = aiSide(me), raceBall = aiLooseBallRace(me), b = raceBall ? ball : AIB, dx = b.x - me.x, away = (me.x - NETX) * s > 0; // away: we are over the net, on their half (a dash shot carries us there)
    const left = aiLeft(me.team), lo = left || away || raceBall ? me.r : NETX + me.r, hi = left && !away && !raceBall ? NETX - me.r : W - me.r; // the room to dodge in: our half, or the whole arena when racing across the net
    const mine = raceBall || (b.x - NETX) * s < 40 || (away && Math.abs(b.x - me.x) < 450); // a clear loose-ball scramble overrides combat and home-half waiting
    if (raceBall) {
        AIB = A.fb = ball; // forecasts and grapple-arrival checks must follow the real ball, not a nearby decoy
        // A loose-ball race invalidates every opponent-targeted invade. In
        // particular, Bow/Bat matchups must never keep two AIs fighting while
        // the ball is unattended on the other side of the arena.
        A.E = A.X = A.V = A.R = A.M = null;
        if (A.job && A.job.kind !== 'held' && !(A.job.kind === 'mobility' && A.job.crossingRace)) { A.job = null; A.out = null; }
        // Preserve both the evaluator and its committed executor. Cancelling either
        // every race tick makes a crossing impossible to complete.
        if (A.M && A.M.kind !== 'weighted-cross') A.M = null;
        A.invadePressureT = 0;
        A.invCool = Math.max(0, A.invCool || 0);
    }
    const heldNear = players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === ball) && (mine || Math.abs(ball.x - NETX) < 300); // an enemy has the ball near the net: it can be swung down at our goal
    const neutralBall = Math.hypot(ball.vx, ball.vy) < 38 && Math.abs(ball.x - NETX) < 220;
    A.neutralBallWait = neutralBall ? (A.neutralBallWait || 0) + DT : 0;
    if (A.E && !me.ground && !me.onBall && (A.E.t > AI_ENGAGE_MAX_T || (A.E.t > 0.25 && Math.hypot(ball.vx, ball.vy) < AI_SLOW_BALL && aiDodge(me, ball, lo, hi)))) { // an engage jump that never latched (the ball is not the nearest thing to grab, e.g. it rests on the net peak under us) must not carry us down onto it: give up and let the normal logic dodge or grab it
        A.E = null;
        A.rescueHold = null;
        A.cool = 0.3;
    }
    if (A.X && !me.ground && !me.onBall && (A.X.t > AI_ENGAGE_MAX_T || (A.X.t > 0.25 && Math.hypot(ball.vx, ball.vy) < AI_SLOW_BALL && aiDodge(me, ball, lo, hi)))) { // (same for a hop over the ball)
        A.X = null;
        A.cool = 0.3;
    }
    if (A.E) {                                 // in an engage jump: carry it out
        aiEngageKeys(me, b, A.E, k);
        if (me.ground && A.E.t > 0.3) {
            A.E = null;
            A.rescueHold = null;
            A.cool = 0.5;                      // landed without latching: breathe
        }
        return;
    }
    if (A.X) {                                 // hopping over the ball: carry it out
        aiCrossKeys(me, A.X, k);
        if (me.ground && A.X.t > 0.3) {
            A.X = null;
            A.cool = 0.3;
        }
        return;
    }
    if (A.V) {                                 // in an invade jump: carry it out
        if (!A.V.tgt.alive || (!me.ground && aiDodge(me, ball, lo, hi))) {
            A.V = null;                        // the target is gone, or the death ball is coming for us: stop, and let the normal logic dodge
            A.invCool = 2;
        } else {
            aiInvKeys(me, A.V.tgt, A.V, k);
            if ((me.ground && A.V.t > (A.V.run || 0) + 0.3) || A.V.done) {
                A.V = null;
                A.invCool = AI_INVADE_CD;
                A.invadePressureT = Math.max(A.invadePressureT || 0, 2.4);
                A.cool = 0.3;
            }
            return;
        }
    }
    if (A.M) { // carry out a mobility macro only for its short, simulated window
        const threat = (raceBall && A.M.kind === 'weighted-cross') ? null : aiDodge(me, ball, lo, hi);
        if (threat) {
            A.M = null; A.mobilityCool = 0.35;
            k.l = threat.dir < 0; k.r = threat.dir > 0; k.up = threat.up;
            A.grappleMobilityDecision = { tick: aiTickN, status: 'aborted', reason: 'ball-threat' };
            return;
        }
        const crossedForRace = A.M.kind === 'weighted-cross' && raceBall && A.M.startSide && Math.sign(me.x - NETX) !== A.M.startSide;
        if (crossedForRace || (A.M.kind === 'weighted-cross' && A.M.t > (A.M.commitDuration || 3.0)) ||
            (A.M.kind === 'wall-arrest' && (me.ground || !me.rope || me.onBall)) ||
            (A.M.kind === 'weighted-floor' && A.M.t > 0.14 && !me.rope && !me.pending)) {
            A.M = null; A.mobilityCool = AI_MOBILITY_COOLDOWN;
        } else {
            aiMobilityKeys(me, A.M, k);
            if ((A.M.kind === 'weighted-cross' && A.M.t > (A.M.commitDuration || 3.0)) || (A.M.kind !== 'weighted-cross' && A.M.t > (A.M.commitDuration || 0.48)) || (A.M.kind === 'wall-arrest' && A.M.t > 0.42 && !me.rope)) {
                A.M = null; A.mobilityCool = AI_MOBILITY_COOLDOWN;
            }
            return;
        }
    }
    if (A.job && A.job.kind === 'mobility') {
        const J = A.job, threat = J.crossingRace ? null : aiDodge(me, ball, lo, hi);
        if (threat) {
            A.job = null; A.mobilityCool = 0.35;
            k.l = threat.dir < 0; k.r = threat.dir > 0; k.up = threat.up;
            A.grappleMobilityDecision = { tick: aiTickN, status: 'rejected', reason: 'threat-emerged' };
            return;
        }
        Object.assign(k, J.age < AI_PRE ? J.frozen : {});
        if (!J.done) aiAdvance(A); else J.age++;
        if (J.done && J.age >= AI_PRE) {
            A.job = null;
            if (J.out.ok) {
                A.M = { ...J.out.plan, t: 0, commitDuration: typeof aiPlannerCommitDuration === 'function' ? aiPlannerCommitDuration(me, J.out.plan.kind) : undefined, startSide: Math.sign(me.x - NETX) };
                A.grappleMobilityDecision = { tick: aiTickN, status: 'committed', ...J.out.plan, gain: J.out.gain };
                aiMobilityKeys(me, A.M, k);
            } else {
                A.mobilityCool = 0.35;
                A.grappleMobilityDecision = { tick: aiTickN, status: 'rejected', reason: J.out.reason || 'no-advantage', gain: J.out.gain };
            }
        }
        return;
    }
    if (A.job && A.job.kind === 'invade') {    // an invade look-ahead is running
        const J = A.job;
        Object.assign(k, J.age < AI_PRE ? J.frozen : {});
        if (!J.done)
            aiAdvance(A);
        else
            J.age++;
        if (J.done && J.age >= AI_PRE) {
            A.job = null;
            if (J.out.ok && J.tgt.alive) {
                A.V = { t: 0, taps: J.out.taps, run: J.out.run, tgt: J.tgt, kind: J.out.kind };
                A.invadePressureT = Math.max(A.invadePressureT || 0, 3.2);
                aiStats.invades++;
                aiInvKeys(me, A.V.tgt, A.V, k);
            } else
                A.invCool = 1;                 // nothing lands: look again in a second
        }
        return;
    }
    if (A.job && A.job.kind === 'cross') {     // a cross look-ahead is running
        const J = A.job;
        Object.assign(k, J.age < J.pre ? J.frozen : {});
        if (!J.done)
            aiAdvance(A);
        else
            J.age++;
        if (J.done && J.age >= J.pre) {
            A.job = null;
            if (J.out.ok) {
                A.crossFail = 0;
                A.X = { t: 0, hold: J.out.hold };
                aiCrossKeys(me, A.X, k);
            } else {
                A.jcool = 0.15;
                A.crossFail++;
            }
        }
        return;
    }
    if (A.R) { // walking / jumping home
        if (aiDodge(me, ball, lo, hi)) { A.R = null; A.retCool = 0.4; } // the death ball is on us: normal dodge logic
        else {
            aiRetreatKeys(me, A.R, k);
            if (((me.x - NETX) * s < -20 && me.ground) || A.R.t + A.R.j > 4) { A.R = null; A.retCool = 1; A.retFail = 0; }
            return;
        }
    }
    if (A.job && A.job.kind === 'retreat') {
        const J = A.job;
        Object.assign(k, J.age < AI_PRE ? J.frozen : {});
        if (!J.done) aiAdvance(A); else J.age++;
        if (J.done && J.age >= AI_PRE) {
            A.job = null;
            if (J.out.ok) A.R = { t: 0, j: 0, taps: J.out.taps, run: J.out.run };
            else { A.retFail = (A.retFail || 0) + 1; A.retCool = 0.3; A.R = A.retFail >= 2 ? { t: 0, j: 0, taps: 3, run: 70 } : null; }
            if (A.R) aiRetreatKeys(me, A.R, k);
        }
        return;
    }
    if (A.job && A.job.kind === 'jump') {      // a jump look-ahead is running (and maybe a scheduled jump after it)
        const J = A.job;
        Object.assign(k, J.age < AI_PRE ? J.frozen : {}); // what the look-ahead assumed: keep walking for AI_PRE ticks, then stand
        if (!J.done)
            aiAdvance(A);
        else
            J.age++;
        if (J.done && J.age >= AI_PRE) {
            if (!J.out.ok || J.age > J.out.delay + 3) { // nothing works (or we are far too late for it): back to normal
                A.grappleDecision = { tick: aiTickN, status: 'rejected', reason: J.out.reason || 'no-safe-grapple-rollout', kind: A.interceptKind || 'approach' };
                A.interceptKind = null;
                A.pendingInterceptKind = null;
                A.job = null;
                A.jcool = 0.1;
                if (++A.fails % 6 === 0)
                    A.stand = AI_STANDS[(AI_STANDS.indexOf(A.stand) + 1) % AI_STANDS.length]; // standing still and failing: try another distance
            } else if (J.age >= J.out.delay + AI_LAG) {
                A.job = null;
                A.jcool = 0.1;
                A.fails = 0;
                A.grappleDecision = { tick: aiTickN, status: 'committed', reason: 'safe-grapple-rollout', kind: A.interceptKind || 'approach', delay: J.out.delay, taps: J.out.taps };
                A.pendingInterceptKind = A.interceptKind;
                A.interceptKind = null;
                if (me.ground) {
                    A.rescueHold = J.out.rescue !== undefined ? J.out.rescue : null; // a rescue grab lets go early (see aiHeldKeys)
                    A.E = { t: 0, mode: J.out.mode, taps: J.out.taps || 0 };
                    aiEngageKeys(me, b, A.E, k);
                }
            }
        }
        return;
    }
    const grip0 = aiCanGrip(me), mate = !raceBall && AI_TEAMWORK ? aiYield(me, b) : null;
    if (mate) {                                // a teammate has this ball (or is better placed): back them up (cover behind them) and stay clear of the death ball
        const anchor = s > 0 ? Math.min(b.x, mate.x) : Math.max(b.x, mate.x);
        const tx = Math.max(lo + 24, Math.min(hi, anchor - s * AI_SUPPORT_GAP));
        const gap = tx - me.x, toward = me.vx * Math.sign(gap);
        if (Math.abs(gap) > 16) {
            const brake = toward > 0 && Math.abs(gap) < toward * 0.5;
            k.r = gap > 0 !== brake;
            k.l = gap < 0 !== brake;
        }
        const dd = aiDodge(me, ball, lo, hi);
        if (dd) {
            k.l = dd.dir < 0;
            k.r = dd.dir > 0;
            k.up = dd.up;
        }
        A.invIdle = (A.invIdle || 0) + DT;
        if (AI_INVADE && !dd && grip0 && me.ground && !A.job && A.invCool <= 0 && A.invIdle > AI_INVADE_WAIT && aiInvadeSafe(me)) {
            const tgt = aiInvadeTarget(me, b);
            if (tgt) {                         // look for a jump that crashes into them (the keys we are pressing now are what the look-ahead assumes we keep pressing)
                A.out = {};
                A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
                Object.assign(k, aiNoKeys());  // stand still while it runs: the look-ahead plans from exactly here, so the real jump must start from exactly here
                A.invIdle = 0;
            }
        }
        return;
    }
    A.retCool = Math.max(0, (A.retCool || 0) - DT);
    A.invadePressureT = Math.max(0, (A.invadePressureT || 0) - DT);
    A.splitLaunchT = Math.max(0, (A.splitLaunchT || 0) - DT);
    // A strategic split is not just a stationary decoy: commit the active,
    // forward division to an invade while its rear copy remains home as cover.
    if (!raceBall && A.splitLaunchT > 0 && me.clones && me.clones.length && me.ground && grip0 && !A.job && A.invCool <= 0 && aiInvadeSafe(me)) {
        const launchTarget = aiInvadeTarget(me, ball);
        if (launchTarget) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), launchTarget, A.out), out: A.out, tgt: launchTarget, frozen: aiNoKeys(), age: 0, done: false, splitLaunch: true };
            A.splitLaunchT = 0;
            Object.assign(k, aiNoKeys());
            return;
        }
    }
    if (!raceBall && AI_AWAY && away) { // across the net: crash somebody only when no loose-ball race is active
        const tgt = aiInvadeTarget(me, b);
        if (me.ground && grip0 && tgt && A.invCool <= 0 && aiInvadeSafe(me)) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
            Object.assign(k, aiNoKeys());
            return;
        }
        const ballClose = grip0 && Math.hypot(b.x - me.x, b.y - me.y) < 560;
        const keepPressure = (A.invadePressureT || 0) > 0;
        if (keepPressure && !ballClose && me.ground) {
            const pressureTarget = aiInvadeTarget(me, b);
            if (pressureTarget) { const px = pressureTarget.x - me.x; k.l = px < -12; k.r = px > 12; k.up = pressureTarget.y < me.y - 65; }
            return;
        }
        if (!ballClose && !keepPressure && A.retCool <= 0) {
            if (!me.ground) { A.R = { t: 0, j: 0, taps: 3, run: 0 }; aiRetreatKeys(me, A.R, k); return; }
            A.out = {};
            A.job = { kind: 'retreat', gen: aiRetreatJob(me, aiNoKeys(), A.out), out: A.out, frozen: aiNoKeys(), age: 0, done: false };
            return;
        }
    } else if (!raceBall && AI_AWAY && !heldNear && !players.some(q => q !== me && q.team === me.team) && grip0 && me.ground && A.invCool <= 0 && aiInvadeSafe(me)) { // 1v1: an enemy holding the ball is busy: go and crash them
        const tgt = aiInvadeTarget(me, b);
        if (tgt && (tgt.onBall || aiInvadeEager(me, tgt))) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
            Object.assign(k, aiNoKeys());
            return;
        }
    }
    // a shot coming at us: schedule a jump so that we are up over its path when it arrives
    const grip = aiCanGrip(me), ready = grip && me.ground && (A.cool <= 0 || b !== A.heldBody) && (A.jcool || 0) <= 0, cnt = ready && aiCounterable(me, b), arr = ready ? (aiArrival(me) || (cnt ? aiCounterArrival(me) : null) || aiInterceptArrival(me)) : null; // (the sulking cooldown after a throw only applies to the body we just threw) // (no grip, no grab: with the grapple spent or locked out we only keep clear)
    A.grappleDecision = { tick: aiTickN, status: arr ? 'evaluating' : 'not-seeking', reason: arr ? (arr.kind || 'incoming-shot') : !me.ground ? 'not-grounded' : me.gCool > 0 ? 'grapple-cooldown' : me.gCharge <= AI_GRIP_MIN ? 'grip-meter-low' : A.cool > 0 && b === A.heldBody ? 'post-release-cooldown' : A.jcool > 0 ? 'jump-recovery' : 'no-predicted-window' };
    const urgent = arr ? aiUrgent(me) : false; // goal-bound shots may use the graze-rescue rollout; ordinary passes must pass the clean-grab safety test
    const ballAcrossNet = (me.x - NETX) * (ball.x - NETX) < 0;
    if (arr && (!raceBall || !ballAcrossNet && Math.hypot(ball.x - me.x, ball.y - me.y) < 420) && arr.t > (urgent ? 0.1 : 0.3) && arr.t < 1.9) {
        // launch as early as the reaction time allows, then later: the look-ahead takes the first (earliest) one that latches the ball and holds it. 2 or 4 grapple-jump taps are the usual winners;
        // fast, high shots need the taps, slow ones a plain jump.
        const last = Math.round(arr.t * 120) + 6, delays = [...new Set([0, 6, 14, 24, 36, 50, 66].map(d => Math.max(AI_PRE, AI_PRE + d)).filter(d => d <= last))];
        if (!delays.length) delays.push(AI_PRE);
        A.out = {};
        A.interceptKind = arr.kind || (urgent ? 'rescue' : 'goal-side');
        A.grappleDecision = { tick: aiTickN, status: 'evaluating', reason: A.interceptKind, arrival: arr.t, predictedX: arr.x ?? null, predictedY: arr.y };
        A.job = { kind: 'jump', gen: aiJumpJob(me, aiNoKeys(), delays, ['toward', 'none'], A.out, AI_LOW ? [2, 3, 4, 0, 6] : [2, 4, 3, 0, 6], false, urgent), out: A.out, frozen: aiNoKeys(), age: 0, done: false };
        if (!me.sim && arr.kind === 'opportunistic')
            aiStats.opportunityChecks = (aiStats.opportunityChecks || 0) + 1;
        return;
    }
    // the ball is behind us (between us and our own goal), slow and low: get round it first (see aiCrossJob). If crossing keeps failing, the normal approach below takes over.
    const behind = mine && (me.x - b.x) * s > 25 && Math.hypot(b.vx, b.vy) < 220 && b.y > aiFloorY(b.x) - 70 && (s > 0 ? b.x : W - b.x) > AI_CROSS_ROOM; // (and enough room between the ball and our goal to land and shoot from there)
    if (!behind)
        A.crossFail = 0;
    if (behind && me.ground && A.crossFail < 3 && (A.jcool || 0) <= 0 && Math.abs(dx) < 190 && Math.abs(dx) > 40) { // (a plain hop needs no grapple meter, and the sulking cooldown after a throw is about not re-grabbing: it does not apply to hopping round it)
        const pre = Math.hypot(b.vx, b.vy) < 30 ? AI_PRE_X : AI_PRE; // a ball lying still does not change while we think
        A.out = {};
        A.job = { kind: 'cross', gen: aiCrossJob(me, aiNoKeys(), A.out, pre), out: A.out, frozen: aiNoKeys(), age: 0, done: false, pre };
        return;
    }
    // the approach: run at the ball on t[2, 4, 0]he side we are already on, stopping a stand-off short of it (the jump check below picks the moment to go)
    let tx = null, cnt0 = null;
    // An enemy holding the ball over our half can swing it down steeply: it lands, loses its bounce and rolls to our goal faster than we can start running (we accelerate slowly). So while they hold
    // it we do not wait under it: we drop back towards our goal, where a ball rolling along the floor at us can be hopped and grabbed.
    const held = grip && heldNear && !me.onBall;
    A.retreat = held;
    if (held) {
        tx = Math.max(lo, Math.min(hi, NETX - s * NETX * AI_HELD_FRAC));
        if (!me.ground && me.y < aiFloorY(me.x) - 70 && !aiDodge(me, ball, lo, hi))
            k.x = true;                        // up in the air near the net (a contest that did not land): weight it, drop to the floor fast and get running (the weight key makes us fall quicker)
    }
    else if (raceBall) {
        // The loose-ball race outranks generic counter-positioning: the AI must
        // move to acquire this ball, not stand under a forecast lane or wait for
        // the opponent to make the first move.
        const leadX = b.x + Math.max(-100, Math.min(100, b.vx * 0.16));
        tx = Math.max(lo, Math.min(hi, leadX));
    } else if (grip && !arr && aiCounterable(me, b) && (cnt0 = aiCounterArrival(me))) { // an opponent's shot is on its way over: stand under where it will pass, ready to jump and grab it out of the air
        tx = Math.max(lo, Math.min(hi, cnt0.x));
    } else if (AI_CONTEST && grip && mine && !arr && aiUrgent(me)) { // the ball is going in and no jump is planned: go and stand where it will be, do not wait on the midline
        const f = aiForecast(), p = f.path.length ? f.path[Math.min(f.path.length - 1, Math.max(0, aiTickN - f.stamp) + 45)] : b;
        tx = Math.max(lo, Math.min(hi, p.x + (me.x >= p.x ? 1 : -1) * (A.stand || AI_STAND)));
    } else if (grip && mine && Math.abs(dx) < 500) {
        const side = me.x >= b.x ? 1 : -1, closing = -side * b.vx;
        const slow = Math.hypot(b.vx, b.vy) < 150 && me.ground; // a ball creeping along our floor (maybe towards our own goal): go right up to it and hop over it, do not hover at a safe stand-off while it trickles in
        tx = Math.max(lo, Math.min(hi, b.x + side * (slow ? 45 : (A.stand || AI_STAND))));
        if (closing > 90 && Math.abs(dx) < 220)
            tx = me.x;                         // it is rolling at us: hold, it will be grabbed or dodged
    } else if (grip && !mine && A.neutralBallWait > 1.0 && neutralBall && !heldNear) {
        // A ball sitting on/near the centre line is not a credible incoming shot.
        // After a short deadlock grace period, contest it from our side instead
        // of allowing both AIs to wait forever for the other to move first.
        tx = Math.max(lo, Math.min(hi, ball.x - s * (A.stand || AI_STAND)));
    } else
        tx = aiMid(me);                        // otherwise wait on the midline of our half (Midline Defense), not up against the net (Quell Rank Range)
    // Tempo waypoint: off-ball movement should remain purposeful even when no
    // immediate ball interception is available. It stages pressure, support, or
    // defensive counterplay without overriding urgent saves or active rollouts.
    const tempo = A.tactical && A.tactical.tempo;
    const supportCommit = tempo && tempo.mode === 'support';
    if (!raceBall && tempo && tempo.allowed && !arr && !aiUrgent(me) && !held &&
        (!mine || supportCommit || tempo.mode === 'equalize' || tempo.mode === 'counter' || tempo.mode === 'stabilize')) {
        const crossing = !!tempo.crossNet && (me.x - NETX) * aiGoalSign(me) < -me.r;
        const tempoLo = crossing ? me.r + 35 : lo + 35;
        const tempoHi = crossing ? W - me.r - 35 : hi - 35;
        tx = Math.max(tempoLo, Math.min(tempoHi, tempo.targetX));
        A.tempoPlan = { ...tempo, updatedAt: aiTickN, crossing };
    } else {
        A.tempoPlan = null;
    }
    // Spatial setup waypoint: only when ordinary movement is free to plan, the
    // current playbook explicitly requests a location, and no higher-priority
    // tactical intent (defense, counter, or ball acquisition) needs control.
    const spatial = A.sequencePlan && A.sequencePlan.action === 'accelerator' &&
        A.sequencePlan.phase === 'selected' && A.sequencePlan.setupTarget;
    const tacticalIntent = A.tactical && A.tactical.intent;
    if (!raceBall && spatial && (!tacticalIntent || tacticalIntent === 'reposition' || tacticalIntent === 'support') &&
        !aiUrgent(me) && Math.hypot(ball.x - me.x, ball.y - me.y) > 360 && !A.sp) {
        const sx = Math.max(lo + 90, Math.min(hi - 90, spatial.x));
        tx = sx;
        A.spatialPlan = { action: 'accelerator', stage: spatial.stage, x: sx, y: spatial.y, updatedAt: aiTickN };
    } else if (A.spatialPlan && A.spatialPlan.action === 'accelerator') {
        A.spatialPlan = null;
    }
    // Anticipate a likely opponent possession play. This is deliberately a
    // soft waypoint: immediate saves, planned interceptions, and held-ball
    // execution above retain priority over strategic lane positioning.
    const anticipation = A.tactical && A.tactical.anticipation;
    if (!raceBall && anticipation && !me.onBall && !arr && !aiUrgent(me) &&
        anticipation.confidence >= 0.22 &&
        (!A.tempoPlan || !A.tempoPlan.allowed || A.tempoPlan.mode === 'counter') &&
        (held || !mine || tacticalIntent === 'reposition' || tacticalIntent === 'support')) {
        tx = Math.max(lo + 35, Math.min(hi - 35, anticipation.x));
        A.anticipationPlan = { ...anticipation, updatedAt: aiTickN };
    } else {
        A.anticipationPlan = null;
    }
    // EVOLVED GENE: shift the waypoint toward (+) or away from (-) the goal we attack. Zero without a genome; never during an urgent save.
    const shift = typeof aiPlannerMobilityBias === 'function' && !aiUrgent(me) ? aiPlannerMobilityBias(me, 'baseline-run') / 65 * 90 * aiGoalSign(me) : 0;
    if (shift)
        tx = Math.max(Math.min(lo, tx), Math.min(Math.max(hi, tx), tx + shift));
    const gap = tx - me.x, toward = me.vx * Math.sign(gap);
    A.mvGap = gap;                             // (where we are heading: a dash with no cooldown uses it)
    if (Math.abs(gap) > 12) {
        const brake = toward > 0 && Math.abs(gap) < toward * 0.5; // too fast to stop in time: back off the throttle
        k.r = gap > 0 !== brake;
        k.l = gap < 0 !== brake;
    }
    // Detect a genuine lack of movement toward the chosen waypoint. A single
    // blocked run-up gets a jump attempt; we do not continually jump or disturb
    // an intentional defensive wait near the midline.
    const activeMove = Math.abs(gap) > 150 && (mine || heldNear || A.tactical?.intent === 'secure');
    const oldGap = A.lastMoveGap;
    if (activeMove && me.ground && oldGap !== null && oldGap !== undefined && Math.abs(gap) >= oldGap - 1.5)
        A.moveStallT = (A.moveStallT || 0) + DT;
    else if (!activeMove || Math.abs(gap) < 90)
        A.moveStallT = 0;
    A.lastMoveGap = Math.abs(gap);
    if ((A.moveStallT || 0) > 0.55 && me.ground && (A.moveStallJump || 0) <= 0) {
        A.moveStallJump = 0.45;
        A.moveStallT = 0;
    }
    if ((A.moveStallJump || 0) > 0) {
        k.up = true;
        A.moveStallJump = Math.max(0, A.moveStallJump - DT);
    }
    A.movementDecision = { targetX: tx, targetY: A.tempoPlan && A.tempoPlan.targetY, gap, mine, focusIsDecoy: AIB !== ball, intent: A.tactical && A.tactical.intent || 'legacy', stallT: A.moveStallT || 0,
        reason: raceBall ? 'cross-arena-loose-ball-race' : A.tempoPlan ? A.tempoPlan.reason : A.anticipationPlan ? A.anticipationPlan.reason : held ? 'enemy-ball-holder-retreat' : mine ? 'approach-focus' : neutralBall && A.neutralBallWait > 1.0 ? 'neutral-ball-contest' : 'midline-defense', tempoMode: A.tempoPlan && A.tempoPlan.mode };
    A.jcool = Math.max(0, (A.jcool || 0) - DT);
    A.idle = mine && Math.hypot(b.vx, b.vy) < 30 ? (A.idle || 0) + DT : 0; // a resting ball on our half that we are not getting anywhere with:
    if (A.idle > 4) {
        A.idle = 0;
        A.stand = AI_STANDS[(AI_STANDS.indexOf(A.stand) + 1) % AI_STANDS.length]; // come at it from a different distance
    }
    if (grip && mine && me.ground && A.cool <= 0 && A.jcool <= 0 && Math.hypot(dx, b.y - me.y) < 260 + (typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me, 'baseline-jump') / 65 * 80 : 0) /* EVOLVED GENE: jump range */ && !(b === ball && Math.hypot(ball.vx, ball.vy) < AI_SLOW_BALL && aiDodge(me, ball, lo, hi))) { // worth asking whether a jump latches (not while the death ball is about to touch us as things stand: the look-ahead freezes our keys for several ticks, and a pivot slam on landing can slide us into it, so dodge first) (no longer waits for the dash to be ready: openings do not depend on it)
        if (Math.abs(dx) < 66) { k.l = k.r = false; }           // too close to keep running while we think
        A.out = {};
        A.job = { kind: 'jump', gen: aiJumpJob(me, { ...k }, [AI_PRE], ['toward', 'none', 'away'], A.out, dx * s > 20 ? AI_OVERHAND_TAPS : AI_LOW ? [2, 4, 0] : [2, 4, 0], true), out: A.out, frozen: { ...k }, age: 0, done: false };
        return;
    }
    let dodge = aiDodge(me, ball, lo, hi);    // the DEATH ball is going to reach us: pick the steering that keeps us furthest from it (our OWN decoys are harmless, but the enemy's kill on touch: see below)
    const dodgeBall = dodge;
    if (!dodge && AI_DECOY_DODGE) {            // an enemy decoy is solid and kills like the ball: steer clear of the one that will reach us first
        let best = null, bd = 1e9;
        for (const d of decoys)
            if (d.team !== me.team && Math.hypot(d.x - me.x, d.y - me.y) < bd) { bd = Math.hypot(d.x - me.x, d.y - me.y); best = d; }
        if (best && !(me.invT > 0))
            dodge = aiDodge(me, best, lo, hi);
    }
    // In the air with the ball about to be where we come down (a slow ball creeping under us, or one rolling at our landing spot): we cannot steer out of it for ever, and the grapple only
    // grabs the nearest thing, so if the ball is that, grab it NOW and let the held plans (which look ahead for a safe release) decide what to do with it.
    if (!me.ground && grip && (A.cool <= 0 || b !== A.heldBody) && (mine || (b.x - NETX) * s < 160) && (b === ball ? (dodgeBall || aiCounterable(me, b)) : aiUrgent(me))) { // (an opponent's shot in reach while we are already up: take it as an Aerial Counter, the boost makes the grab worth it)
        const gd = Math.hypot(dx, b.y - me.y);
        if (gd < RANGE - 15 && gd > me.r + b.r + 6) {
            const near = aiNearest(me, b);
            if (near && near.b && near.ball === b) {
                if (!(A.airT > 0)) {           // (a rollout is not free: redo it every few ticks, not every tick)
                    A.airOk = aiAirGrabSafe(me);
                    A.airT = 4;
                }
                A.airT--;
                if (A.airOk) {
                    k.z = true;
                    return;
                }
            }
        }
    }
    if (dodge) {
        k.l = dodge.dir < 0;
        k.r = dodge.dir > 0;
        k.up = dodge.up;
    } else if (AI_MOBILITY && !aiCampaign() && grip && !me.onBall && !me.casts.length && !A.job && !A.E && !A.X && !A.V && A.cool <= 0) {
        A.mobilityCool = Math.max(0, (A.mobilityCool || 0) - DT);
        const targetGap = Math.hypot(b.x - me.x, b.y - me.y);
        const crossingRace = raceBall && (me.x - NETX) * (b.x - NETX) < 0;
        const nearSurface = me.ground || (!me.ground && (me.x < 170 || me.x > W - 170));
        // Do not try to grapple-hop from the net's foot. Move into open floor
        // first so the nearest-hook rule can select a floor anchor, then launch
        // diagonally across the arena. This staging step is persistent and
        // deliberately suppresses the ordinary UP-to-climb behavior.
        if (crossingRace && me.ground && Math.abs(me.x - NETX) < 360) {
            const awayFromNet = me.x < NETX ? -1 : 1;
            k.l = awayFromNet < 0; k.r = awayFromNet > 0;
            k.up = false; k.x = false; k.z = false;
            A.grappleMobilityDecision = { tick: aiTickN, status: 'staging', reason: 'move-to-open-floor-before-weighted-cross', targetGap };
            return;
        }
        const ballBehind = b === ball && (me.x - b.x) * s > 35;
        const urgentRecovery = ballBehind && targetGap > 115 && targetGap < 1150;
        // A ball that has already passed us is a recovery sprint, not a normal
        // approach. Include that case even at shorter range; the weighted-floor
        // rollout must beat running/jumping before it is committed.
        if (A.mobilityCool <= 0 && nearSurface && (crossingRace ? targetGap < 1900 : (raceBall ? targetGap > 220 && targetGap < 1900 : ((targetGap > 210 && targetGap < 1100) || urgentRecovery)))) {
            A.out = {};
            A.job = { kind: 'mobility', crossingRace, gen: aiMobilityJob(me, { ...k }, b, A.out, crossingRace), out: A.out, frozen: { ...k }, age: 0, done: false };
            A.grappleMobilityDecision = { tick: aiTickN, status: 'evaluating', targetGap, crossingRace };
            return;
        }
    }
    // 2D tempo execution: a lane is only useful if the AI actually climbs or
    // drops toward it. Use short, cooldown-gated jump/weight pulses so this does
    // not become a permanent jump loop or override an imminent ball dodge.
    const laneY = A.tempoPlan && A.tempoPlan.targetY;
    if (!dodge && Number.isFinite(laneY) && !me.onBall && !me.rope && !me.pending) {
        if (me.ground && laneY < me.y - 105 && A.tempoJumpCool <= 0 && !k.up) {
            A.tempoJumpPulse = 0.11;
            A.tempoJumpCool = 0.62;
        }
        if (A.tempoJumpPulse > 0) k.up = true;
        if (!me.ground && laneY > me.y + 125 && A.tempoWeightCool <= 0 && !k.x) {
            k.x = true;
            A.tempoWeightCool = 0.24;
        }
    }
}
