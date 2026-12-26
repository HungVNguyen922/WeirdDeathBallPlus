// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Melee and close-range ability planners.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

const aiFoes = me => players.filter(q => q.team !== me.team && q.alive);
const aiQuant = a => Math.round(a / (Math.PI / 4)) * (Math.PI / 4); // the nearest of the 8 directions the arrow keys can hold

// Plays a ball forward with simple stand-ins for us (self, may be null) and the enemies. +260 an enemy is hit by it, +300 it scores for us (atk = the goal we attack), -400 it scores on us, -1000 it kills us.
function aiRollWorld(atk, self, b, foes) {
    const fx = snapshotFx();
    let v = 0;
    for (let n = 0; n < 150; n++) {
        const sc = b.step();
        if (self)
            aiEnemyStep(self);
        for (const e of foes)
            aiEnemyStep(e);
        if (self && Math.hypot(b.x - self.x, b.y - self.y) < self.r + b.r) { v = -1000; break; }
        if (foes.some(e => Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r)) { v = 260 - n * 0.4; break; }
        if (sc !== null || aiInGoal(b)) { v = (b.x < W / 2 ? -1 : 1) === atk ? 300 - n * 0.4 : -400; break; }
    }
    restoreFx(fx);
    return v;
}

// ---- SWEEP (the stage 6 boss, combo 'sweep'): she keeps the death balls on her half moving at the player: marionette shoves them all (aiSwarmShove), and when they pool within the bat's reach she
// charges the bat and swings it along the line that sends the most of them towards the player.
const aiSweepBodies = (me, pad) => [ball, ...decoys.filter(d => d.swarm && d.owner === me)].filter(b => !(me.onBall && me.tball === b) && Math.hypot(b.x - me.x, b.y - me.y) < BAT_REACH + b.r + pad);
function aiSweepAim(me, c, force) { // the best of the eight swings: { ang, hits, q } (q: how well it points at the player)
    const bodies = aiSweepBodies(me, 8), fo = aiFoes(me).reduce((m, q) => (!m || Math.hypot(q.x - me.x, q.y - me.y) < Math.hypot(m.x - me.x, m.y - me.y) ? q : m), null);
    if (!bodies.length || !fo)
        return null;
    const fx = snapshotFx(), bear = Math.atan2(fo.y - me.y, fo.x - me.x);
    let best = null;
    for (const [dx, dy] of AI_MARIO_DIRS) {
        const ang = Math.atan2(dy, dx), q = Math.cos(ang - bear);
        let hits = 0;
        for (const b of bodies)
            if (aiBatHitTick(me, c, ang, aiBallCopy(b), x => x.step()) >= 0)
                hits++;
        const sc = hits * 2 + q;
        if (hits && (force || (q > 0.3 && (hits >= 2 || q > 0.7))) && (!best || sc > best.sc))
            best = { ang, hits, q, sc };
    }
    restoreFx(fx);
    return best;
}
function aiSweepRun(me, A, k, S) {
    const c = me.casting('bat');
    if (!c) {
        A.sp = null;
        A.spCool = 0.2;
        return;
    }
    S.n++;
    if (!c.charging)
        return;                                // the swing is running
    k[S.key] = true;                           // keep charging
    if (S.n % 3 !== 0 && S.n < 200)
        return;
    const best = aiSweepAim(me, c, S.n >= 200);
    if (best || S.n >= 200) {
        const ang = best ? best.ang : 0, hx = Math.round(Math.cos(ang)), hy = Math.round(Math.sin(ang));
        k[S.key] = false;
        k.l = hx < 0; k.r = hx > 0; k.up = hy < 0; k.dn = hy > 0;
        A.sp = null;
        A.spCool = 0.4;
    }
}
function aiSpSweep(me, A, k) {
    if (me.casts.length)
        return;
    if (me.cd.bat <= 0 && !me.onBall && !me.rope && !me.pending) {
        const near = aiSweepBodies(me, 40);
        if (near.length >= 2 || (near.length === 1 && Math.hypot(near[0].vx, near[0].vy) < 150 && near[0] !== ball)) {
            const key = aiKeyOf(me, 'bat');
            k[key] = true;                     // start charging: the swing goes when it would send them at the player
            A.sp = { id: 'sweep', n: 0, key, keep: true };
            return;
        }
    }
    aiSpMarionette(me, A, k);
}

// ---- BAT ----
const aiBatProxy = me => Object.assign(Object.create(Player.prototype), { x: me.x, y: me.y, vx: me.vx, vy: me.vy, r: me.r, team: me.team, sim: true });
const aiBatCast = (c0, ang) => ({ type: 'bat', t: BAT_T, t0: BAT_T, charging: false, charge: c0.charge, pow: c0.charge, hx: 0, hy: 0, inv: !!c0.inv, ang, hits: 0 });
// After how many ticks does a swing aimed at ang (released now) catch `body`? -1 = it never does. Uses the real sweep maths (batStep) on a copy of the body.
function aiBatHitTick(me, c0, ang, body, stepBody) {
    const p = aiBatProxy(me), c = aiBatCast(c0, ang);
    for (let n = 0; n < Math.round(BAT_T / DT) + 2; n++) {
        batStep(p, c, body);
        if (c.hits)
            return n;
        c.t -= DT;
        stepBody(body);
        p.x += p.vx * DT;
        p.y += p.vy * DT;
    }
    return -1;
}
// What a swing aimed at ang does to the death ball: { hit: does the swing reach it, v: the value of the ball's future after it (aiRollWorld) }
function aiBatBallValue(me, c0, ang) {
    const fx = snapshotFx(), b = aiBallCopy(ball), p = aiBatProxy(me), c = aiBatCast(c0, ang), self = aiEnemySnap(me), foes = aiFoes(me).map(aiEnemySnap);
    let hit = false;
    for (let n = 0; n < Math.round(BAT_T / DT) + 2 && !hit; n++) {
        batStep(p, c, b);
        hit = c.hits !== 0;
        c.t -= DT;
        b.step();
        aiEnemyStep(self);
        for (const e of foes)
            aiEnemyStep(e);
        p.x += p.vx * DT;
        p.y += p.vy * DT;
    }
    restoreFx(fx);
    return { hit, v: hit ? aiRollWorld(aiGoalSign(me), aiEnemySnap(me), b, foes) : 0 };
}
// Would this swing hit a teammate, or send the ball somewhere bad?
function aiBatSafe(me, c, ang) {
    for (const m of players)
        if (m !== me && m.team === me.team && m.alive && Math.hypot(m.x - me.x, m.y - me.y) < BAT_REACH + m.r + 60 && aiBatHitTick(me, c, ang, aiEnemySnap(m), aiEnemyStep) >= 0)
            return false;
    if (!(me.onBall && me.tball === ball) && Math.hypot(ball.x - me.x, ball.y - me.y) < BAT_REACH + ball.r + 80) {
        const r = aiBatBallValue(me, c, ang);
        if (r.hit && r.v < -100)
            return false;
    }
    return true;
}
function aiBatRelease(A, k, ang) { // let go of the key with the arrows pointing the way: the swing aims along them
    const hx = Math.round(Math.cos(ang)), hy = Math.round(Math.sin(ang));
    k.sp = false;
    k.l = hx < 0;
    k.r = hx > 0;
    k.up = hy < 0;
    k.dn = hy > 0;
    A.sp = null;
    A.spCool = 0.3;
}
// One tick of a charging bat: should it go now?
function aiBatDecide(me, A, S, k, c) {
    // 1) melee: a FULL charge that catches an enemy also overcharges them (their grapple is torn away and locked out)
    if (c.charge >= BAT_OVERCHARGE_MIN - 0.01) {
        let best = null;
        for (const e of aiFoes(me)) {
            if (Math.hypot(e.x - me.x, e.y - me.y) > BAT_REACH + e.r + AI_BAT_MELEE)
                continue;
            const ang = aiQuant(Math.atan2(e.y + e.vy * 0.06 - me.y, e.x + e.vx * 0.06 - me.x)), n = aiBatHitTick(me, c, ang, aiEnemySnap(e), aiEnemyStep);
            if (n >= 0 && (!best || n < best.n))
                best = { ang, n };
        }
        if (best && aiBatSafe(me, c, best.ang)) {
            aiBatRelease(A, k, best.ang);
            return true;
        }
    }
    // 2) Clear hostile decoys out of the player's immediate operating space.
    // They are lethal on contact, so a charged Bat is a proactive cleanup tool,
    // not merely an emergency dodge after the decoy has boxed us in.
    if (S.n % 3 === 0 && !me.onBall && !aiDodge(me, ball, me.r, W - me.r)) {
        const nearby = decoys.filter(d => d.team !== me.team &&
            Math.hypot(d.x - me.x, d.y - me.y) < BAT_REACH + d.r + 105)
            .sort((a, b) => Math.hypot(a.x-me.x,a.y-me.y) - Math.hypot(b.x-me.x,b.y-me.y));
        for (const d of nearby) {
            let clear = null;
            for (const [dx, dy] of AI_MARIO_DIRS) {
                const ang = Math.atan2(dy, dx);
                const hit = aiBatHitTick(me, c, ang, aiBallCopy(d), q => q.step());
                if (hit < 0 || !aiBatSafe(me, c, ang)) continue;
                // Prefer a swing that carries the decoy away from our own goal
                // and away from the player's current position.
                const awayGoal = (dx * aiGoalSign(me));
                const awayPlayer = dx * (d.x - me.x) + dy * (d.y - me.y);
                const score = awayGoal * 1.8 + awayPlayer / Math.max(1, Math.hypot(d.x-me.x,d.y-me.y)) - hit * 0.08;
                if (!clear || score > clear.score) clear = { ang, score };
            }
            if (clear) {
                aiBatRelease(A, k, clear.ang);
                return true;
            }
        }
    }
    // 3) the ball: deflect a shot that would score on us (or kill us), or hit one into their goal / an enemy
    if (S.n % 3 === 0 && !(me.onBall && me.tball === ball) && Math.hypot(ball.x - me.x, ball.y - me.y) < AI_BAT_SEE) {
        const v0 = aiPushValue(me, ball, 0, 0, 0, false);
        let best = null;
        for (const [dx, dy] of AI_MARIO_DIRS) {
            const ang = Math.atan2(dy, dx), r = aiBatBallValue(me, c, ang);
            if (r.hit && (!best || r.v > best.v))
                best = { v: r.v, ang };
        }
        if (best && ((best.v >= 200 && best.v - v0 >= 200) || (v0 <= -300 && best.v - v0 >= 300)) && aiBatSafe(me, c, best.ang)) {
            aiBatRelease(A, k, best.ang);
            return true;
        }
    }
    return false;
}
function aiBatRun(me, A, k, S) {
    const c = me.casting('bat');
    if (!c) {
        A.sp = null;
        A.spCool = 0.2;
        return;
    }
    S.n++;
    if (!c.charging)
        return;                                // the swing is running: nothing to hold
    k.sp = true;                               // keep charging
    aiBatDecide(me, A, S, k, c);
}
function aiSpBat(me, A, k) {
    if (me.cd.bat > 0 || me.casts.length)
        return;
    k.sp = true;                               // start charging (and keep going: the swing is only let go for a reason)
    A.sp = { id: 'bat', n: 0, keep: true };
}

// ---- BARBWIRE ----
// Would hooking the nearest thing right now put the rope through `en` (in 0.04 s)? That is what the hook takes: the nearest thing in reach, no choice in it.
function aiBarbLine(me, en, b) {
    const near = aiNearest(me, b);
    if (!near)
        return false;
    return distToSeg(en.x + en.vx * 0.04, en.y + en.vy * 0.04, me.x, me.y, near.p.x, near.p.y) < en.r + BARBWIRE_HALF_W - 4;
}
const aiBarbKill = (me, en) => { const e = ropeEnd(me); return !!e && distToSeg(en.x, en.y, me.x, me.y, e.x, e.y) < en.r + BARBWIRE_HALF_W; };
// Keys of a barbwire jump (an invade jump that stops short of the crash): run up, grapple-jump to height, float over the enemy, and the moment a hook would put the rope through them, fire it and hold.
function aiBarbKeys(me, en, B, k, b) {
    B.t += DT;
    if (B.fireT !== undefined) {               // the wire is out: hold it where it is
        B.hold += DT;
        k.sp = true;
        k.z = true;
        k.up = !me.ground;
        if (B.hold > AI_BARB_HOLD || (!me.rope && !me.pending && B.hold > 0.2))
            B.done = true;
        return;
    }
    const taps = B.taps, jt = B.t - (B.run || 0), dx = en.x - me.x;
    if (jt < 0) {
        if (Math.abs(dx) > 10)
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    k.up = jt < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.2) || !me.ground && me.vy > 0 && me.y > en.y - 70; // (float while above them, so they stay below the rope)
    if (taps && jt < taps * AI_TAP_T) {
        const i = Math.floor(jt / AI_TAP_T);
        k.z = i < taps && jt - i * AI_TAP_T < AI_TAP_ON;
        k.x = true;
        k[dx > 0 ? 'r' : 'l'] = Math.abs(dx) > 10;
        return;
    }
    if (me.ground) {                           // taking off
        k[dx > 0 ? 'r' : 'l'] = Math.abs(dx) > 10;
        return;
    }
    const lead = dx + en.vx * 0.15 - me.vx * 0.1;  // line up over them
    if (Math.abs(lead) > 6)
        k[lead > 0 ? 'r' : 'l'] = true;
    if (me.y < en.y - 12 && !me.rope && !me.pending && aiCanGrip(me) && aiBarbLine(me, en, b)) {
        B.fireT = B.t;
        B.hold = 0;
        k.sp = true;
        k.z = true;
    }
}
function* aiBarbJob(me0, frozen, tgt, out) {
    const S = aiSimNew(me0), en0 = aiEnemySnap(tgt);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {
        aiSimStep(S, frozen);
        aiEnemyStep(en0);
        if (aiDead(S))
            return;
    }
    for (const run of AI_INVADE_RUNS) for (const taps of AI_BARB_TAPS) {
        const V = aiSimFork(S), en = Object.assign({}, en0), B = { t: 0, taps, run };
        for (let i = 0; i < 420; i++) {
            const k = aiNoKeys();
            aiBarbKeys(V.me, en, B, k, V.b);
            const sc = aiSimStep(V, k);
            aiEnemyStep(en);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;
            if (B.fireT !== undefined && aiBarbKill(V.me, en)) {
                out.ok = true;
                out.kind = 'barb';
                out.taps = taps;
                out.run = run;
                return;
            }
            if (B.done || Math.hypot(V.me.x - en.x, V.me.y - en.y) < V.me.r + en.r + 2 || (V.me.ground && B.t > run + 0.3))
                break;                         // the wire missed, or we crashed into them (a rope out then overcharges US), or we landed
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}
// Wire out by chance: an enemy close by happens to be right behind what the hook would take.
function aiSpBarbwire(me, A, k) {
    if (me.cd.barbwire > 0 || me.casts.length || me.onBall || me.rope || me.pending || !aiCanGrip(me))
        return;
    for (const e of aiFoes(me))
        if (Math.hypot(e.x - me.x, e.y - me.y) < AI_BARB_NEAR && aiBarbLine(me, e, ball)) {
            k.sp = true;
            k.z = true;
            A.sp = { id: 'barb', t: 0, keep: true };
            return;
        }
}
function aiBarbRun(me, A, k, S) {
    S.t += DT;
    k.sp = true;
    k.z = true;
    k.l = k.r = k.dn = false;                  // hold still: the line is what kills
    if (S.t > AI_BARB_HOLD || (S.t > 0.2 && !me.rope && !me.pending) || !aiFoes(me).length) {
        k.sp = false;
        A.sp = null;
        A.spCool = 0.6;
    }
}

// ---- WARP ----

// ---- EXPLODE / AWAKENED (Melee) ----
// ---- EXPLODE ----
// The kick explode() gives body q: [vx, vy] to add, or null when it is out of reach (the same maths).
function aiBlastKick(me, q) {
    const dx = q.x - me.x, dy = q.y - me.y, d = Math.hypot(dx, dy), reach = EXPLODE_R + q.r;
    if (d > reach)
        return null;
    const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, power = Math.pow(1 - Math.min(1, d / reach), EXPLODE_FALLOFF);
    let kick = EXPLODE_KICK_MIN + (EXPLODE_KICK_MAX - EXPLODE_KICK_MIN) * power;
    const into = Math.min(0, q.vx * nx + q.vy * ny), mx = q.vx - into * nx, my = q.vy - into * ny, ms = Math.hypot(mx, my);
    let ux = nx, uy = ny;
    if (ms > 1e-6) {
        const w = Math.min(1, ms / EXPLODE_AMP_SPEED) * EXPLODE_AMP_BLEND;
        ux = nx * (1 - w) + (mx / ms) * w;
        uy = ny * (1 - w) + (my / ms) * w;
        const m = Math.hypot(ux, uy) || 1;
        ux /= m;
        uy /= m;
        kick += ms * EXPLODE_AMP_GAIN;
    }
    return [ux * kick, uy * kick];
}
// Value of blasting now against not blasting: { v0, v1 }. b0 = the ball, foes = snapshots of the enemies.
function aiExplodeValueFor(me, b0, foes) {
    const atk = aiGoalSign(me), v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(b0), foes.map(e => ({ ...e })));
    const b = aiBallCopy(b0), sn = foes.map(e => ({ ...e }));
    const kb = aiBlastKick(me, b);
    if (kb) {
        b.vx += kb[0];
        b.vy += kb[1];
        const s = Math.hypot(b.vx, b.vy);
        if (s > BALL_VMAX && b.boost !== undefined)
            b.boost = Math.max(b.boost, Math.min(1, (s - BALL_VMAX) / (PAD_MAX - BALL_VMAX)));
    }
    for (const e of sn) {
        const ke = aiBlastKick(me, e);
        if (ke) {
            e.vx += ke[0];
            e.vy += ke[1];
        }
    }
    return { v0, v1: aiRollWorld(atk, aiEnemySnap(me), b, sn) };
}
// Pure tactical evaluation: callers can compare this with other special candidates
// without pressing keys, changing cooldowns, or mutating the live AI plan.
function aiEvaluateExplode(me) {
    if (me.cd.explode > 0 || me.casts.length)
        return null;
    const foes = aiFoes(me), R = EXPLODE_R + 30;
    if (!foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < R + q.r) && Math.hypot(ball.x - me.x, ball.y - me.y) > R + ball.r)
        return null;
    const result = aiExplodeValueFor(me, ball, foes.map(aiEnemySnap));
    const gain = result.v1 - result.v0;
    if (result.v1 < AI_EXPLODE_MIN || gain < AI_EXPLODE_GAIN)
        return null;
    return Object.freeze({
        id: 'explode', score: gain, urgency: 1, confidence: 0.85,
        reason: `blast rollout improves outcome by ${Math.round(gain)}`,
        plan: Object.freeze({ releaseHeldBall: !!me.onBall, valueBefore: result.v0, valueAfter: result.v1 })
    });
}
function aiExecuteExplode(me, A, k, candidate) {
    if (!candidate) return false;
    k.sp = true;
    if (candidate.plan.releaseHeldBall)
        k.z = false;                       // a held ball is let go in the same tick: the rope would eat the kick
    A.spCool = 0.5;
    return true;
}
function aiSpExplode(me, A, k) {
    // Explode is a useful decoy-clearing displacement even when the ball
    // rollout itself is neutral. Prefer kicking a hostile decoy away from our
    // goal and out of our immediate operating space before considering combat.
    if (me.cd.explode <= 0 && !me.casts.length && !me.onBall && !aiDodge(me, ball, me.r, W - me.r)) {
        let best = null;
        for (const d of decoys) {
            if (d.team === me.team) continue;
            const kick = aiBlastKick(me, d);
            if (!kick) continue;
            const gap = Math.hypot(d.x - me.x, d.y - me.y);
            const nx = kick[0] / Math.max(1, Math.hypot(kick[0], kick[1]));
            const ny = kick[1] / Math.max(1, Math.hypot(kick[0], kick[1]));
            const awayGoal = nx * aiGoalSign(me);
            const awaySelf = ((d.x - me.x) * nx + (d.y - me.y) * ny) / Math.max(1, gap);
            const threat = Math.max(0, 520 - gap) / 520;
            const score = threat * 180 + awayGoal * 95 + awaySelf * 45 + Math.hypot(...kick) * 0.025;
            if (score > 95 && (!best || score > best.score)) best = { score };
        }
        if (best) {
            k.sp = true;
            A.spCool = 0.5;
            return;
        }
    }
    return aiExecuteExplode(me, A, k, aiEvaluateExplode(me));
}
// An invade jump that ends up close to the enemy and the ball with a blast that pays off.
function* aiBlastJob(me0, frozen, tgt, out) {
    const S = aiSimNew(me0), en0 = aiEnemySnap(tgt);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {
        aiSimStep(S, frozen);
        aiEnemyStep(en0);
        if (aiDead(S))
            return;
    }
    for (const run of AI_INVADE_RUNS) for (const taps of AI_INVADE_TAPS) {
        const V = aiSimFork(S), en = Object.assign({}, en0), I = { t: 0, taps, run };
        for (let i = 0; i < 420; i++) {
            const k = aiNoKeys();
            aiInvadeKeys(V.me, en, I, k);
            const sc = aiSimStep(V, k);
            aiEnemyStep(en);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;
            if (i % 4 === 0 && (Math.hypot(V.me.x - en.x, V.me.y - en.y) < EXPLODE_R + en.r - 10 || Math.hypot(V.me.x - V.b.x, V.me.y - V.b.y) < EXPLODE_R + V.b.r - 10)) {
                const r = aiExplodeValueFor(V.me, V.b, [en]);
                n += 12;
                if (r.v1 >= AI_EXPLODE_MIN && r.v1 - r.v0 >= AI_EXPLODE_GAIN) {
                    out.ok = true;
                    out.kind = 'blast';
                    out.taps = taps;
                    out.run = run;
                    return;
                }
            }
            if (Math.hypot(V.me.x - en.x, V.me.y - en.y) < V.me.r + en.r + 2 || (V.me.ground && I.t > run + 0.3))
                break;
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}

// ---- AWAKENED ----
// Slam keys: run (and hop) at the ball so that the crash sends it on. I = { t, taps, jump }.
function aiSlamKeys(me, b, I, k) {
    I.t += DT;
    const dx = b.x - me.x;
    if (!I.jump) {
        if (Math.abs(dx) > 4)
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    k.up = I.t < Math.max(0.35, I.taps * AI_TAP_T + 0.25);
    if (I.taps) {
        const i = Math.floor(I.t / AI_TAP_T);
        k.z = i < I.taps && I.t - i * AI_TAP_T < AI_TAP_ON;
        k.x = I.t < I.taps * AI_TAP_T;
    }
    if (Math.abs(dx) > 4)
        k[dx > 0 ? 'r' : 'l'] = true;
}
const AI_SLAM_STYLES = [{ jump: false, taps: 0 }, { jump: true, taps: 0 }, { jump: true, taps: 2 }, { jump: true, taps: 3 }];
// Does a run at the ball (awake: its crash is x3 and it cannot kill us) send it into their goal or into an enemy?
function* aiSlamJob(me0, frozen, out) {
    const S = aiSimNew(me0), atk = aiGoalSign(me0);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++)
        aiSimStep(S, frozen);
    const foes0 = aiFoes(me0).map(aiEnemySnap);
    for (const st of AI_SLAM_STYLES) {
        const V = aiSimFork(S), I = { t: 0, taps: st.taps, jump: st.jump }, fl = foes0.map(e => ({ ...e }));
        for (let i = 0; i < 300; i++) {
            const k = aiNoKeys();
            aiSlamKeys(V.me, V.b, I, k);
            const sc = aiSimStep(V, k);
            for (const e of fl)
                aiEnemyStep(e);
            if (sc !== null)
                break;
            if (Math.hypot(V.me.x - V.b.x, V.me.y - V.b.y) < V.me.r + V.b.r) {
                crashShot(V.me, V.b);          // the real crash maths: awake, so we live and it is hit x3
                const v = aiRollWorld(atk, null, aiBallCopy(V.b), fl);
                if (v >= AI_SLAM_MIN) {
                    out.ok = true;
                    out.taps = st.taps;
                    out.jump = st.jump;
                    out.v = v;
                    return;
                }
                break;
            }
            if (V.me.ground && I.t > 0.4 && st.jump)
                break;
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}
function aiSpAwakened(me, A, k) {
    if (me.cd.awakened > 0 || me.awakeT > 0 || me.casts.length)
        return;
    const foes = aiFoes(me), holder = players.some(q => q.onBall && q.tball === ball);
    const ballGap = Math.hypot(ball.x - me.x, ball.y - me.y);
    const atk = aiGoalSign(me), ballInAttackLane = (ball.x - NETX) * atk > 80;
    // Awakened is also a ball-control special: the crash cannot kill us and
    // its knockback is tripled. Do not require an enemy to be nearby.
    const looseBallOpportunity = !holder && !me.onBall && ballGap < 760 &&
        (ballInAttackLane || ballGap < 430 || Math.hypot(ball.vx, ball.vy) < 520);
    const combatOpportunity = foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < AI_AWAKE_SEE);
    if (looseBallOpportunity || combatOpportunity) {
        k.sp = true;
        A.spCool = 0.5;
    }
}
// Every tick while awake. Slam the ball when a look-ahead says it works, otherwise ram an enemy: one with a rope out first (whoever has their grapple out when two players touch is the one overcharged, and we cannot be).
function aiAwakeRun(me, A, k) {
    const Z = A.aw || (A.aw = { t: 0, next: 0, job: null, slam: null });
    Z.t += DT;
    const sideSign = aiSide(me), ballOnOurHalf = (ball.x - NETX) * sideSign < -40;
    const free = !players.some(q => q.onBall && q.tball === ball) && !me.onBall;
    const ballGap = Math.hypot(ball.x - me.x, ball.y - me.y);
    // Keep the normal defensive midline when the loose ball is genuinely far
    // away (or someone already controls it). But a nearby loose ball remains
    // contestable on either half: never abandon a reachable scoring chance
    // solely because it crossed the net.
    if (!ballOnOurHalf && (!free || ballGap > 820)) {
        Z.job = null;
        Z.slam = null;
        Z.next = Z.t + 0.35;
        A.job = A.E = A.X = A.V = A.R = null;
        const tx = aiMid(me), gap = tx - me.x;
        if (Math.abs(gap) > 18) k[gap > 0 ? 'r' : 'l'] = true;
        A.movementDecision = { targetX: tx, gap, mine: false, intent: 'defend', reason: 'awakened-midline-hold' };
        return;
    }
    if (Z.slam) {                              // a slam in progress
        const gap = Math.hypot(ball.x - me.x, ball.y - me.y);
        Z.slam.t += DT;
        if (Z.slam.t > 2.5 || !free || (gap < me.r + ball.r + 6 && Z.slam.t > 0.3)) {
            Z.slam = null;
            Z.next = Z.t + 0.3;
        } else {
            Object.assign(k, aiNoKeys());
            aiSlamKeys(me, ball, Z.slam.I, k);
            A.job = A.E = A.X = A.V = A.R = null;
            return;
        }
    }
    // A moving ball invalidates the old look-ahead. Rebuild it from the
    // current state rather than committing a jump planned for its old spot.
    if (Z.job && (!free || Math.hypot(ball.x - Z.job.bx, ball.y - Z.job.by) > 115)) {
        Z.job = null;
        Z.next = Z.t;
    }
    if (Z.job) {                               // a slam look-ahead is running
        const fx = snapshotFx(), r = Z.job.gen.next();
        restoreFx(fx);
        if (r.done) {
            const o = Z.job.out;
            Z.job = null;
            Z.next = Z.t + 0.5;
            if (o.ok && free) {
                Z.slam = { t: 0, I: { t: 0, taps: o.taps, jump: o.jump } };
                A.job = A.E = A.X = A.V = A.R = null;
                aiSlamKeys(me, ball, Z.slam.I, Object.assign(k, aiNoKeys()));
                return;
            }
        }
    } else if (free && Z.t >= Z.next && Math.abs(ball.x - me.x) < 900 && Math.hypot(ball.vx, ball.vy) < 900) {
        const out = {};
        Z.job = { gen: aiSlamJob(me, aiNoKeys(), out), out, bx: ball.x, by: ball.y };
    }
    // A loose death ball is the primary objective. Awakened's crash is a
    // powerful way to move it, but chasing a distant opponent while the ball
    // is available simply wastes the transformation. Only chase a carrier
    // when the ball is actually held; otherwise re-target the live ball.
    let tgt = null, ballTarget = false, bd = Infinity;
    if (free) {
        tgt = ball;
        ballTarget = true;
    } else {
        for (const e of aiFoes(me)) {
            const d = Math.hypot(e.x - me.x, e.y - me.y) - (e.rope || e.pending || e.onBall ? 250 : 0);
            if (d < bd) { bd = d; tgt = e; }
        }
    }
    if (!tgt)
        return;
    A.invCool = Math.min(A.invCool || 0, 0.3);
    const dx = tgt.x - me.x, dy = tgt.y - me.y, d = Math.hypot(dx, dy), s = aiSide(me), cross = (tgt.x - NETX) * (me.x - NETX) < 0;
    // Cancel stale enemy-targeted movement/look-ahead when the ball becomes
    // loose. The old invade target must not keep the AI committed across-net.
    if (ballTarget) {
        if (A.V && A.V.tgt !== ball) A.V = null;
        if (A.job && A.job.kind === 'invade' && A.job.tgt !== ball) A.job = null;
    }
    if (A.V || (A.job && A.job.kind === 'invade'))
        return;
    if (me.ground && !me.onBall && aiCanGrip(me) && (cross || d > 170) && A.invCool <= 0 && !A.job && !A.R) {
        A.out = {};
        A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false, ballTarget };
        Object.assign(k, aiNoKeys());
        return;
    }
    if (A.job && A.job.kind !== 'invade')
        A.job = null;
    A.R = A.E = A.X = null;
    Object.assign(k, aiNoKeys());
    if (Math.abs(dx) > 8)
        k[dx > 0 ? 'r' : 'l'] = true;
    k.up = dy < -50 || (!me.ground && dy < 10);
}

// ---- which look-ahead an invade runs, and its keys ----
function* aiInvadeGen(me0, frozen, tgt, out) {
    if (me0.has('barbwire') && me0.cd.barbwire <= 0)
        yield* aiBarbJob(me0, frozen, tgt, out);
    else if (me0.has('explode') && me0.cd.explode <= 0)
        yield* aiBlastJob(me0, frozen, tgt, out);
    else {
        if (me0.has('awakened') && me0.awakeT > 0)
            out.minV = 40;                     // awake: any hard contact will do (they are thrown x3)
        yield* aiInvadeJob(me0, frozen, tgt, out);
    }
}

// ---- Katana (physics/katana.js). Eight aim directions (the arrow keys), so eight lines are scored, as a poke (range 3 PL, shoves the ball / players) and as a full charge (a global line that cuts
// 25% of every player on it, and shoves): a line through the death ball scores for the way it would send it (toward the goal she attacks: big; ball already heading there: bigger; toward her own: bad),
// a line through an enemy scores (a full charge cuts), a line through both scores extra, an enemy holding the ball is worth more. Hold the key with the arrows on that line, let go.
// A multi-tick plan { id: 'katana' } (aiKatanaRun, dispatched from aiSpecialRun in ai-specials.js).
// --- Katana AI ---
const AI_KAT_DIRS = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];
function aiKatanaLines(me) { // the best line to cut along right now: { score, dx, dy, full } or null
    const atk = aiGoalSign(me), foes = aiFoes(me), mates = players.filter(q => q !== me && q.alive && q.team === me.team), heading = aiForecast(ball).end;
    let best = null;
    for (const [dx, dy] of AI_KAT_DIRS) {
        const m = Math.hypot(dx, dy), ux = dx / m, uy = dy / m;
        for (const full of [false, true]) {
            if (!full && me.cd.katana > 0)
                continue;
            const len = full ? KATANA_GLOBAL : KATANA_RANGE, hw = full ? KATANA_FULL_W : KATANA_W, T = full ? KATANA_DELAY + 0.1 : 0.08;
            const ex = me.x + ux * len, ey = me.y + uy * len, touches = (x, y, r) => distToSeg(x, y, me.x, me.y, ex, ey) < r + hw;
            const ballOn = touches(ball.x + ball.vx * T, ball.y + ball.vy * T, ball.r);
            let score = 0, foeOn = 0;
            if (ballOn) {
                const g = ux * atk;
                if (g > 0.35)
                    score += 2.5 * g + (heading === atk ? 2.5 : 0) + (full ? 0.5 : 0);     // toward the goal she attacks: bigger if it is already going there
                else if (g < -0.35)
                    score -= 4 * -g;                                                       // toward her own goal
                else
                    score += 0.3;
                if (heading === -atk && g > 0)
                    score += 2;                                                            // a save: it turns a shot against her around
            }
            for (const q of foes)
                if (touches(q.x + q.vx * T, q.y + q.vy * T, q.r) && !(q.awakeT > 0) && !(q.invT > 0)) {
                    foeOn++;
                    score += (full ? 4 : 1) + (q.onBall ? (full ? 2 : 1.5) : 0);
                }
            for (const q of mates)
                if (touches(q.x, q.y, q.r))
                    score -= full ? 5 : 1.5;
            if (ballOn && foeOn)
                score += 2;                                                                // one line, both: pressure the goal and cut them down
            if (!best || score > best.score)
                best = { score, dx, dy, full };
        }
    }
    return best;
}
function aiSpKatana(me, A, k) {
    if (me.sim || me.cd.katana > 0 || me.casts.length || me.onBall || me.rope || me.pending || (A.katT || 0) > 0)
        return;
    const b = aiKatanaLines(me);
    if (!b || b.score < (b.full ? 5 : 3))
        return;
    const hold = b.full ? KATANA_FULL_T + 0.06 : KATANA_MIN_T + 0.8 * (KATANA_FULL_T - KATANA_MIN_T);
    A.sp = { id: 'katana', t: 0, hold, dx: b.dx, dy: b.dy };
    k.sp = true;
    k.l = b.dx < 0; k.r = b.dx > 0; k.up = b.dy < 0; k.dn = b.dy > 0;
}
function aiKatanaRun(me, A, k, S) {
    S.t += DT;
    if (!me.alive || me.stunT > 0) {
        A.sp = null;
        return;
    }
    k.l = S.dx < 0; k.r = S.dx > 0; k.up = S.dy < 0; k.dn = S.dy > 0; // (the arrows only point: let go and it cuts along the last direction pointed)
    if (S.t < S.hold + DT)
        k.sp = true;
    else {
        k.sp = false;
        A.sp = null;
        A.spCool = 0.5;
        A.katT = 1.2;
    }
}
// --- end Katana AI ---
