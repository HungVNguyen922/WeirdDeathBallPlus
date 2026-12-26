// AI - planned jumps and retreats. Split from ai.js; loaded after it, in the order listed in index.html.
// ---- look-ahead jobs ----
function aiSimNew(me0) {
    const b = aiBallCopy(AIB), me = aiClone(me0), foes = [];
    // The live grapple chooses the nearest eligible body, including every decoy.
    // Copy those bodies into the rollout so a planned ball grab cannot silently
    // become a decoy grab when the real input is applied.
    const simDecoys = decoys.filter(d => d !== AIB && !d.dead).map(aiBallCopy);
    me.simDecoys = simDecoys;
    if (me.tball)
        me.tball = me.tball === AIB ? b : aiBallCopy(me.tball);
    for (const q of players)                   // an enemy tethered to the ball too (tug of war): their rope matters, keys frozen
        if (q !== me0 && q.team !== me0.team && q.alive && q.onBall && q.tball === AIB) {
            const f = aiClone(q);
            f.tball = b;
            foes.push(f);
        }
    return { me, b, foes, decoys: simDecoys };
}
function aiSimFork(S) {
    const b = aiBallCopy(S.b), me = aiClone(S.me), simDecoys = (S.decoys || []).map(aiBallCopy);
    me.simDecoys = simDecoys;
    if (S.me.tball)
        me.tball = S.me.tball === S.b ? b : simDecoys.find((d, i) => d === S.me.tball) || aiBallCopy(S.me.tball);
    return { me, b, foes: S.foes.map(f => { const c = aiClone(f); c.tball = b; return c; }), decoys: simDecoys };
}
function aiSimStep(S, k) { // one physics step; returns the scoring team if the ball scored
    Object.assign(S.me.keys, k);
    for (const f of S.foes)
        f.step(S.b);
    S.me.step(S.b);
    const sc = S.b.step(); // the SIDE that scored (0 = the left team's end), not the team: after a side swap they differ
    // Match rules.js ordering: decoys advance after the main ball. Their positions
    // are therefore current for the next grapple press, not this one.
    for (const d of S.decoys || []) d.step();
    // The live rules resolve decoy/player contacts after the decoys advance.
    // Preserve friendly-decoy body blocking in movement rollouts; enemy decoy
    // contact is treated as a failed/dead rollout unless the player is invulnerable.
    for (const d of S.decoys || []) {
        const gap = Math.hypot(S.me.x - d.x, S.me.y - d.y);
        if (gap >= S.me.r + d.r)
            continue;
        if (d.team !== S.me.team && !(S.me.invT > 0) && !STG.safe) {
            S.me.alive = false;
            break;
        }
        if (d.team === S.me.team)
            collide(S.me, d, 1, d.m || BALL_M, DECOY_BOUNCE_PLAYER);
    }
    return !S.me.alive ? -1 : sc === null ? null : sideSwap(sc);
}
const aiGap = S => Math.hypot(S.me.x - S.b.x, S.me.y - S.b.y);
const AI_DEAD_PAD = 6;                     // u: a look-ahead calls it a death when the gap is this much more than touching. (Dying costs a boss her cooldowns, so she would rather concede a goal than shave a ball: the real game never matches the look-ahead to the last u)
const aiDead = S => !S.me.alive || aiGap(S) < S.me.r + S.b.r + AI_DEAD_PAD;

function* aiJumpJob(me0, frozen, delays, modes, out, styles = [0], robust = false, rescue = false) { // do we latch onto the ball, without touching it, if we jump after one of these delays (in ticks, most likely first)?
    const W = aiSimNew(me0), snaps = {}, asc = [...delays].sort((p, q) => p - q); // the waiting copy: walks on with `frozen` keys for AI_PRE ticks, then stands still
    let n = 0, t = 0;
    for (const d of asc) {                     // one pass to get the state at each delay
        while (t < d) {
            aiSimStep(W, t < AI_PRE ? frozen : aiNoKeys());
            t++;
            if (aiDead(W))
                break;                         // the ball gets us while we wait: later delays are hopeless
            if (++n % AI_SLICE === 0)
                yield;
        }
        if (aiDead(W))
            break;
        snaps[d] = aiSimFork(W);
    }
    // One rollout: if we jump from `snap` with this steering and tap count, do we latch onto the ball and stay clear of it? jx / jv nudge the start (position / speed): the real jump never starts
    // exactly where the plan assumed (a tick or two of lag), and a latch is often a knife edge (the grapple takes whatever is nearest, and the ball only just beats the floor), so a jump
    // is trusted (when `robust`) only if it also works from a slightly different start.
    const trial = function* (snap, mode, taps, jx, jv) {
        const V = aiSimFork(snap), E = { t: 0, mode, taps }, hs = { t: 0, dashT: null, plan: 'hold' };
        V.me.x += jx;
        V.me.vx += jv;
        let latchedAt = -1, minD = 1e9, prevGap = 1e9;
        for (let i = 0; i < AI_JUMP_STEPS; i++) {
            const k = aiNoKeys();
            if (V.me.onBall) {
                if (V.me.tball !== V.b)
                    return false;              // the nearest live candidate was a decoy, not the selected target
                if (latchedAt < 0)
                    latchedAt = i;
                aiHeldKeys(V.me, V.b, hs, k);
            } else
                aiEngageKeys(V.me, V.b, E, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                return false;                  // it got us, or it went in our goal anyway
            const gap = aiGap(V);
            minD = Math.min(minD, gap);
            if (latchedAt < 0 && !V.me.ground && gap > RANGE + 30 && gap > prevGap)
                return false;                  // out of reach and still drifting apart (a tap jump that has shot past the ball): it cannot latch any more, so stop here and let the search move on.
                                               // Without this every failed candidate ran the whole look-ahead, the job finished after the moment it was planning for, and the AI fell back to a dodge hop.
            prevGap = gap;
            if (latchedAt >= 0 && i - latchedAt >= AI_SAFE_STEPS)
                return minD > 36 && !aiFlight(V.b, 1 - V.me.team);
            if (latchedAt < 0 && V.me.ground && E.t > 0.3)
                return false;                  // landed without latching
            if (++n % AI_SLICE === 0)
                yield;
        }
        return false;
    };
    // ---- RESCUE rollouts (tried per delay, right after the clean ones fail: nothing 'clean' latches, but the ball is on course for our goal. Accept a grab that only just clears the ball (a graze), holds a moment to bleed its speed, then lets go.
    // Score of a rollout: 1000 = we live and the ball does NOT end up in our goal; otherwise minus the ball's speed toward our goal when it gets there (a slowed ball is still better: it gives the
    // hatchet, the ramp or a teammate time to deal with it); -Infinity = we never latched, or the ball killed us.
    const s = aiSide(me0), rtrial = function* (snap, mode, taps, hold) {
        const V = aiSimFork(snap), E = { t: 0, mode, taps }, hs = { t: 0, dashT: null, plan: 'hold', rescue: hold };
        let latched = false, since = 0, prevGap = 1e9;
        const soft = () => -Math.max(0, -V.b.vx * s);
        for (let i = 0; i < AI_JUMP_STEPS + AI_RESCUE_AFTER + 60; i++) {
            const k = aiNoKeys();
            if (V.me.onBall) {
                if (V.me.tball !== V.b)
                    return -Infinity;
                latched = true;
                aiHeldKeys(V.me, V.b, hs, k);
            } else if (!latched)
                aiEngageKeys(V.me, V.b, E, k);
            const sc = aiSimStep(V, k);
            const gap = aiGap(V);
            if (gap < V.me.r + V.b.r + AI_RESCUE_MARGIN)
                return -Infinity;              // it still must not touch us
            if (sc !== null)
                return sc === V.me.team ? 1000 : latched ? soft() : -Infinity;
            if (!latched && !V.me.ground && gap > RANGE + 30 && gap > prevGap)
                return -Infinity;              // out of reach and drifting apart
            prevGap = gap;
            if (!latched && V.me.ground && E.t > 0.3)
                return -Infinity;              // landed without latching
            if (latched && V.me.onBall && hs.t > hold && aiRisky(V.b, V.me))
                return soft() - 100;           // slowed it but it would still end up in / near our goal if we let go: worth grabbing, and the normal plans carry on from there
            if (latched && !V.me.onBall && ++since >= AI_RESCUE_AFTER)
                return aiRisky(V.b, V.me) ? soft() - 100 : 1000;
            if (++n % AI_SLICE === 0)
                yield;
        }
        return -Infinity;
    };
    let best = null;
    for (const d of delays) {                  // then try the most likely one first, and stop at the first that works
        if (!snaps[d] || d < (out.now || 0) + 2)
            continue;
        for (const taps of styles) for (const mode of modes) {
            if (!(yield* trial(snaps[d], mode, taps, 0, 0)))
                continue;
            if (robust && (!(yield* trial(snaps[d], mode, taps, 5, 30)) || !(yield* trial(snaps[d], mode, taps, -5, -30))))
                continue;                      // a knife edge: not good enough (only asked of a calm approach: against an incoming shot a marginal jump beats none)
            out.ok = true;
            out.mode = mode;
            out.taps = taps;
            out.delay = d;
            return;
        }
        if (!rescue)
            continue;
        // No clean jump at this delay. Try the rescue grabs for the SAME delay before moving to a later one: the clean search is slow, and by the time it has run through every delay the early,
        // useful ones are in the past (the ball is already on us).
        for (const taps of AI_RESCUE_STYLES) for (const mode of modes) for (const hold of AI_RESCUE_HOLDS) {
            if (d < (out.now || 0) + 2)
                break;
            const sc = yield* rtrial(snaps[d], mode, taps, hold);
            if (sc >= 1000) {
                Object.assign(out, { ok: true, mode, taps, delay: d, rescue: hold });
                return;
            }
            if (sc > -Infinity && (!best || sc > best.sc))
                best = { sc, mode, taps, delay: d, rescue: hold };
        }
    }
    if (best && best.delay >= (out.now || 0) + 2)  // nothing saves it outright, but a grab that slows it beats a dodge
        Object.assign(out, { ok: true, mode: best.mode, taps: best.taps, delay: best.delay, rescue: best.rescue });
}
function* aiHeldJob(me0, hs0, out) { // the best held plan from here (after the ticks this job takes)
    const S = aiSimNew(me0), hs = { ...hs0 }, plans = aiCanDash(me0, hs0) ? ['shootU', 'shootF', 'sling', 'loopO', 'loopU', 'pull', 'push', 'hold', 'tap', 'drop', ...(AI_WHIP && me0.dashMin === 0 && me0.dashSlot() >= 0 && !(hs0.nd > 0) ? Object.keys(AI_WHIPS) : [])] : ['sling', 'slingU', 'loopO', 'loopU', 'pull', 'push', 'hold', 'tap', 'drop'], s = aiSide(me0), x0 = S.b.x;
    let n = 0;
    const R = out.race || null, atk = aiLeft(me0.team) ? 1 : -1; // R: another body about to score on us (see aiOtherThreat); atk: the goal we attack
    for (let i = 0; i < AI_PRE_H; i++) {       // we carry on with the current plan meanwhile
        const k = aiNoKeys();
        aiHeldKeys(S.me, S.b, hs, k);
        aiSimStep(S, k);
        if (aiDead(S)) {                       // the current plan gets us before a new one could take over: let go of it now, and hope
            out.plan = 'drop';
            return;
        }
        if (!S.me.onBall)
            return;
        if (++n % AI_SLICE_H === 0)
            yield;
    }
    let bestV = -Infinity;
    const vals = {};                           // each plan's value before the stay-with-it bonus
    const warpOk = me0.has('warp') && me0.warp && me0.cd.warp <= 0 && Math.hypot(me0.warp.x - me0.x, me0.warp.y - me0.y) > 200 && !hs0.warped; // a marker far from here: a shot may be worth warping into
    const variants = [];
    // PLINKO WHIP: the peg appears where the cast began and pushes us out of it (the way the arrow keys are held); the rope is stretched past its length and the ball whips round us. With the ball looping close to us
    // this adds a lot of speed to a shot. Tried at the start of a loop or sling, pushing left, right or up; the look-ahead says whether it is worth it.
    const plinkOk = AI_RICOCHET && me0.has('plinko') && me0.cd.plinko <= 0 && !hs0.plinked && Math.hypot(S.b.x - S.me.x, S.b.y - S.me.y) < 150 && Math.hypot(S.b.vx, S.b.vy) > 150;
    for (const plan of plans) {
        variants.push([plan, false, null]);
        if (warpOk && /^(sling|loop)/.test(plan))
            variants.push([plan, true, null]); // the same plan, with a warp at the start
        if (plinkOk && /^(sling|loop)/.test(plan))
            for (const pd of ['l', 'r', 'up'])
                variants.push([plan, false, pd]);
    }
    for (const [plan, wv, pd] of variants) {
        const V = aiSimFork(S), h = { ...hs, plan, warp: wv, plink: pd };
        let minD = 1e9, minY = 1e9, minBallY = 1e9, minHome = 1e9, v = null, relT = Infinity, scoreT = Infinity, relX = 0, dead = false, releaseX = 0, peakForward = 0, pikeHit = false, releaseHit = 0; // track both player and ball ceiling clearance
        const steps = plan === 'loopO' || plan === 'loopU' || AI_WHIPS[plan] ? AI_LOOP_STEPS : AI_HELD_STEPS; // a loop needs time to come round
        for (let i = 0; i < steps && v === null; i++) {
            const k = aiNoKeys();
            if (!V.me.onBall) {                // let go: where does it go, and does it then hit us?
                relT = AI_PRE_H + i;
                relX = V.me.x;
                releaseX = V.b.x;
                peakForward = 0;
                pikeHit = false;
                releaseHit = aiBallHit(V.b, V.me);
                const rest = aiRestFromOwn(V.b, V.me.team);   // a toss that ends up upfield is a fine thing to do with a ball we cannot score with; dropping it near our own goal is not
                const restV = rest > NETX + 40 ? 30 : rest > NETX * 0.6 ? 0 : -60 * (1 - rest / (NETX * 0.6));
                v = Math.max(aiFlight(V.b, V.me.team) ? 200 - i * 0.05 : -40 + restV, releaseHit * (ai[V.me.id].chuck ? AI_CHUCK_MULT : 1) - 40) - (aiFlight(V.b, 1 - V.me.team) ? 300 : 0);
                let dk = null;
                for (let j = 0; j < AI_AFTER_STEPS; j++) {
                    if (j % 8 === 0) {                 // after letting go the AI dodges (see aiFree): judge the release with that, not with the AI standing frozen
                        dk = Math.hypot(V.b.x - V.me.x, V.b.y - V.me.y) < 170 ? aiDodge(V.me, V.b, V.me.r, W - V.me.r) : null;
                        n += 6;                        // (that look-ahead is not free: count it against the slice)
                    }
                    const kk = aiNoKeys();
                    if (dk) {
                        kk.l = dk.dir < 0;
                        kk.r = dk.dir > 0;
                        kk.up = dk.up;
                    }
                    const pv = V.b.vy > 0 ? Math.atan2(V.b.vy, Math.abs(V.b.vx)) : 0; // how steeply the ball is falling (for the plunge preference below)
                    const by0 = V.b.y, bvx0 = V.b.vx, bvy0 = V.b.vy; // (the ball as it is about to cross the line: where in the goal, and how flat)
                    const sc = aiSimStep(V, kk);
                    peakForward = Math.max(peakForward, (V.b.x - releaseX) * s);
                    const nearPike = s > 0 ? V.b.x > W - PL - BALL_R - 5 : V.b.x < PL + BALL_R + 5;
                    if (nearPike && V.b.y < GOAL_Y0 + LEDGE_T + BALL_R) pikeHit = true;
                    minD = Math.min(minD, aiGap(V));
                    minY = Math.min(minY, V.me.y);
                    minHome = Math.min(minHome, aiLeft(V.me.team) ? V.b.x : W - V.b.x);
                    if (aiDead(V)) {
                        v -= 1000;
                        dead = true;
                        break;
                    }
                    if (sc !== null) {
                        if (sc === V.me.team) {
                            scoreT = relT + j + 1;
                            const goalX = atk > 0 ? W : 0;
                            const guard = V.foes.reduce((best, foe) => {
                                const goalDistance = Math.abs(goalX - foe.x);
                                return !best || goalDistance < best.goalDistance ? { y: foe.y, goalDistance } : best;
                            }, null);
                            const shotStyle = aiShotStyleValue(by0, bvx0, bvy0, guard);
                            v += shotStyle.value;
                            v += (ai[V.me.id].plunge || 0) * Math.min(1, pv / (Math.PI / 3)); // campaign plunge preference
                            const mid = (GOAL_Y0 + GOAL_Y1) / 2, flat = Math.abs(bvy0) < 0.35 * Math.abs(bvx0);
                            if (flat && by0 < mid)                  // DRIVING (ai[i].drive): a flat, fast shot into the top half of the goal
                                v += (ai[V.me.id].drive || 0) * Math.min(1, Math.abs(bvx0) / 700);
                            if (by0 > mid + (GOAL_Y1 - mid) * 0.3 && Math.abs(bvy0) < 0.5 * Math.abs(bvx0)) // SWEEP (ai[i].sweep): a shot that skims the floor into the bottom of the goal
                                v += (ai[V.me.id].sweep || 0) * Math.min(1, (by0 - mid) / ((GOAL_Y1 - mid) * 0.8));
                        } else
                            v -= 500;                  // the release ended in OUR goal (the swing / the toss went in): as bad as it gets
                        break;
                    }
                    if (++n % AI_SLICE_H === 0)
                        yield;
                }
                if (relT < Infinity)
                    v += aiShotLaneValue(plan, peakForward, pikeHit);
                // A short tap can be a deliberate aerial set: release a modest,
                // recoverable ball, then re-grapple-hop into a stronger follow-up
                // instead of forcing a weak ceiling-bound shot immediately.
                if (plan === 'tap' && relT < Infinity) {
                    const setSpeed = Math.hypot(V.b.vx, V.b.vy);
                    const setRoom = (NETX - V.b.x) * s;
                    const setGap = Math.hypot(V.b.x - V.me.x, V.b.y - V.me.y);
                    const recoverableSet = V.b.y < aiFloorY(V.b.x) - 115 && V.b.y > V.b.r + 85 &&
                        setSpeed > 70 && setSpeed < 420 && setRoom > 110 &&
                        setGap < 430 && !aiRisky(V.b, V.me);
                    if (recoverableSet) v += 24;
                    else if (releaseHit < AI_HIT_MIN && !pikeHit && scoreT === Infinity)
                        v -= 145; // a loose aerial toss is not a scoring attempt merely because it crossed the net
                }
                // A release that simply gifts a slow/high ball to the opponent is worse than
                // keeping the tether and shaping a real attack. Score/hit rollouts already
                // carry their own reward and are exempt from this possession penalty.
                if (relT < Infinity && v < 180 && releaseHit < AI_HIT_MIN && !pikeHit && scoreT === Infinity &&
                    (V.b.x - NETX) * s > 35 && Math.hypot(V.b.vx, V.b.vy) < 560 &&
                    V.b.y < aiFloorY(V.b.x) - 180)
                    v -= 175;
                if (R && !dead && scoreT === Infinity) { // did not score inside the look-ahead: does it still, later? (only worth knowing in a race)
                    const e = aiRollEnd(V.b);
                    if (e.end === atk)
                        scoreT = relT + AI_AFTER_STEPS + e.steps;
                }
                break;
            }
            aiHeldKeys(V.me, V.b, h, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (AI_WHIPS[plan] && aiGap(V) < V.me.r + V.b.r + AI_WHIP_PAD)) { // (a whip needs a wide berth: the real boss reacts a few ticks late)
                v = -1000 + i;
                break;
            }
            if (sc !== null) {
                v = sc === V.me.team ? 250 : -500;
                if (sc === V.me.team)
                    scoreT = AI_PRE_H + i + 1;
                break;
            }
            minD = Math.min(minD, aiGap(V));
            minY = Math.min(minY, V.me.y);
            minBallY = Math.min(minBallY, V.b.y);
            minHome = Math.min(minHome, aiLeft(V.me.team) ? V.b.x : W - V.b.x);
            if (++n % AI_SLICE_H === 0)
                yield;
        }
        if (v === null) {                      // never let go within the look-ahead
            v = 0;
            const room = (NETX - V.b.x) * s;   // how much room there is between the ball and the net, on our side
            if (plan === 'pull')
                v += room < 110 ? Math.max(0, room) * 0.3 : -40; // worth it only until there is room behind the ball for a shot
            else if (plan === 'push')
                v += room > 150 ? Math.min(45, (V.b.x - x0) * s * 0.12) : -30; // carry it upfield when it is stuck far back
            else if (plan !== 'hold')
                v -= 30;                       // never got to shoot (shootF / shootU / loops)
            if (V.b.vx * s < -60 && (V.b.x - (s > 0 ? 0 : W)) * s < 260)
                v -= 120;                      // heading for our own goal
        }
        if (R) {                               // THE SHOT RACE: another body is about to score on us
            if (relT < Infinity) {             // this plan lets go at relT
                const rec = aiCanReceive(R, relX, relT);
                if (scoreT + AI_RACE_MARGIN < R.T)
                    v += 100 + (rec ? 60 : 0); // our shot lands first: go for it (best of all if we can still pick up the receive)
                else
                    v = rec ? Math.min(v, -10) - relT * 0.05 : v - 400; // our shot is too slow: it is worth nothing now; what counts is being free in time to deal with theirs
            } else if (AI_PRE_H + steps >= R.D - AI_DEFEND_LEAD)
                v -= 400;                      // still holding on when their ball arrives: it scores while we are tied up
            out.race = true;
        }
        if (minD < 44)
            v -= (44 - minD) * 8;
        if (minHome < NETX * AI_GOAL_BUFFER)
            v -= (NETX * AI_GOAL_BUFFER - minHome) * AI_GOAL_PEN; // dragged or swung the ball right up to our own goal line: even if it did not go in during the look-ahead, that is a coin flip we do not need
        if (minY < AI_CEIL_MARGIN)
            v -= (AI_CEIL_MARGIN - minY) * AI_CEIL_PEN;
        // A release that simply sends the ball into the ceiling usually gives
        // away possession and creates no useful follow-up. Penalize the ball's
        // ceiling skim independently of the player's own altitude.
        if (minBallY < ball.r + 54)
            v -= (ball.r + 54 - minBallY) * 1.25;
        if (AI_LOW && !AI_WHIPS[plan] && minY < AI_ALT_SOFT) v -= (AI_ALT_SOFT - minY) * AI_ALT_PEN; // stay low: coming down from a high float is where shots get through
        if (me0.counterT > 0) { // the Aerial Counter Boost is charged: the release is boosted (it is in the look-ahead already), so shoot it rather than sit on it
            if (v >= 90 && /^(shoot|sling|loop|whip)/.test(plan))
                v += AI_COUNTER_BONUS;
            else if (/^(hold|drop|pull|push)/.test(plan))
                v -= AI_COUNTER_HOLD_PEN;
        }
        if (AI_WHIPS[plan] && v >= 90)
            v += AI_WHIP_BONUS;                // the up-dash / down-dash whip scores in the look-ahead: a Speed of Light boss prefers its signature combo
        if (plan === 'loopO' && v >= 90)
            v += AI_OVERHAND_BONUS;            // the overhand shot works in the look-ahead (its release scores or hits): prefer it to the other shots
        vals[plan + (wv ? '+w' : '') + (pd ? '+p' + pd : '')] = v;
        v += plan === hs0.plan ? (aiCanDash(me0, hs0) ? 6 : AI_STICK) : 0; // keep the current plan unless another is clearly better (without a dash to spend, nothing else would ever commit it, and it flip-flopped between plans every 0.15 s)
        if (v > bestV) {
            bestV = v;
            out.plan = plan;
            out.val = v;
            out.warp = wv;
            out.plink = pd;
        }
    }
    // Nothing scores or hits anyone (usual without a dash) and 'hold' (0) beats every plan that merely tries: the AI stood still, timed out and dropped the ball at its own feet. Do the designed
    // opening instead: pull the ball back for room, then swing it over the top (loopO) and let the usual release rules take the shot. Never when the ball is already near our goal, and never if the rollout of that plan is bad.
    if (!R && !aiCanDash(me0, hs0) && Math.max(...Object.values(vals)) < 50 && (aiLeft(me0.team) ? x0 : W - x0) > NETX * 0.5) {
        const room0 = (NETX - x0) * s, looping = hs0.plan === 'loopO' || hs0.plan === 'loopU';
        const dflt = looping ? hs0.plan : (room0 < AI_PULL_ROOM && hs0.t < AI_PULL_MAX ? 'pull' : 'loopO'); // (once looping, stay looping: switching back to a pull is the back-and-forth)
        if (vals[dflt] !== undefined && vals[dflt] > -300) {
            out.plan = dflt;
            out.val = vals[dflt];
        }
    }
}
function aiAdvance(A) { // run one slice of the current job
    const fx = snapshotFx();                   // the copies nudge shared effect values: undo that
    A.job.out.now = A.job.age;                 // (the job skips jump delays that are already in the past by the time it gets to them)
    const r = A.job.gen.next();
    restoreFx(fx);
    A.job.age++;
    if (r.done)
        A.job.done = true;
}

// ---- RETREAT: get back over the net (a grapple jump up through the gap), planned by look-ahead like the other jumps ----
function aiRetreatKeys(me, R, k) {
    const s = aiSide(me), ours = s > 0 ? 'l' : 'r', theirs = s > 0 ? 'r' : 'l';
    if (!me.ground && R.j === 0) { k.up = true; k[ours] = true; R.t += DT; return; } // already in the air: float home
    if (R.j === 0 && Math.abs(me.x - NETX) < R.run) { k[theirs] = true; R.t += DT; return; } // room for the jump (the net would be the nearest thing to grapple)
    R.j += DT;
    const jt = R.j, taps = R.taps;
    k.up = jt < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.55);
    if (taps) {
        const i = Math.floor(jt / AI_TAP_T);
        k.z = i < taps && jt - i * AI_TAP_T < AI_TAP_ON;
        k.x = jt < taps * AI_TAP_T;
    }
    k[ours] = true;
}
function* aiRetreatJob(me0, frozen, out) {
    const S = aiSimNew(me0), s = aiSide(me0);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) { aiSimStep(S, frozen); if (aiDead(S)) return; }
    for (const run of [0, 70, 140]) for (const taps of [3, 2, 4, 6]) {
        const V = aiSimFork(S), R = { t: 0, j: 0, taps, run };
        for (let i = 0; i < 360; i++) {
            const k = aiNoKeys();
            aiRetreatKeys(V.me, R, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;
            if (R.j > 0.4 && V.me.ground) {
                if ((V.me.x - NETX) * s < -20) { out.ok = true; out.taps = taps; out.run = run; return; }
                break;
            }
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}

