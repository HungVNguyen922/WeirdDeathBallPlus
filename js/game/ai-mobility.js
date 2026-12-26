// AI - grapple movement and loose-ball races. Split from ai.js; loaded after it, in the order listed in index.html.
// ---- grapple mobility: use the real grapple physics as a movement tool ----
// These short macros are deliberately modest: the rollout must prove that the
// nearest-hook rule selected a surface (not the ball/decoy), and that the
// resulting movement beats ordinary steering before the live AI commits.
const AI_MOBILITY = true;
const AI_MOBILITY_HORIZON = 54; // 0.45 s at 120 Hz: score the weighted launch and counter-steer pulse
let AI_MOBILITY_MIN_GAIN = 10; // weighted movement is the default when it has even a modest, safe advantage over running/jumping
let AI_MOBILITY_COOLDOWN = 1.0;
function aiMobilityKeys(me, M, k) {
    M.t += DT;
    const t = M.t;
    if (M.kind === 'weighted-cross' && t >= 0.45) {
        // The weighted grapple is the launch, not the whole crossing. Once the
        // floor anchor has released, keep steering laterally through the upper
        // net opening instead of wasting the launch by returning to normal AI.
        k.z = false; k.x = false; k.up = true;
        k.l = M.dir < 0; k.r = M.dir > 0;
        return;
    }
    if (M.kind === 'wall-arrest') {
        k.z = t < 0.42;
        k.x = false;
        k.l = M.dir < 0;
        k.r = M.dir > 0;
        k.up = true;
        return;
    }
    // The hook's 0.05 s landing delay and 0.2 s drive window are both included.
    // Weight must still be down when the floor hook lands to get the weighted launch.
    k.z = t < 0.45;
    // A second, fresh weight press while the floor rope is still live creates
    // a follow-up kick. Reverse the lateral lean for that pulse to produce a
    // controlled counter-steer instead of repeating the same shove.
    const secondKick = t >= 0.30 && t < 0.40;
    k.x = t < 0.24 || secondKick;
    k.up = t < 0.42;
    const steer = secondKick && M.reverse ? -M.dir : M.dir;
    k.l = steer < 0;
    k.r = steer > 0;
}
function aiMobilityAnchor(me, kind) {
    if (!me.rope || me.onBall || me.tball) return false;
    if (kind === 'floor') return !!me.ropeGround;
    if (kind === 'wall') return !me.ropeGround && (me.rope.x <= 2 * PL || me.rope.x >= W - 2 * PL);
    return false;
}
function aiMobilityValue(S, targetStart, start, crossingRace = false) {
    const target = S.b;
    const dx = target.x - S.me.x, dy = target.y - S.me.y;
    const d = Math.hypot(dx, dy) || 1;
    const toward = (S.me.vx * dx + S.me.vy * dy) / d;
    const startD = Math.hypot(targetStart.x - start.x, targetStart.y - start.y);
    const endD = Math.hypot(dx, dy);
    // Reward useful approach velocity and position, while avoiding reckless
    // launches that leave the player far above/below the useful interception lane.
    const verticalFit = Math.max(-100, 100 - Math.max(0, Math.abs(dy) - 180) * 0.35);
    const heightGain = start.y - S.me.y;
    const upwardSpeed = Math.max(0, -S.me.vy);
    const approach = (startD - endD) * 0.8 + toward * 0.22 + verticalFit * 0.12 + heightGain * 0.22 + upwardSpeed * 0.10;
    if (!crossingRace) return approach;
    const startSide = Math.sign(start.x - NETX), endSide = Math.sign(S.me.x - NETX);
    const crossed = startSide && endSide && startSide !== endSide;
    const netProgress = Math.abs(start.x - NETX) - Math.abs(S.me.x - NETX);
    // A cross-arena scramble is won by getting over the net, not by making a
    // small diagonal improvement in Euclidean distance while remaining stuck.
    return approach + netProgress * 2.4 + (crossed ? 950 : 0);
}
function* aiMobilityJob(me0, frozen, target, out, crossingRace = false) {
    const base = aiSimNew(me0), start = { x: base.me.x, y: base.me.y }, targetStart = { x: base.b.x, y: base.b.y };
    const horizon = crossingRace ? 180 : AI_MOBILITY_HORIZON;
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {
        aiSimStep(base, frozen);
        if (aiDead(base)) return;
    }
    const candidates = [];
    // Baselines are important: a grapple is not automatically better than running.
    for (const dir of [-1, 0, 1]) for (const jump of [false, true]) {
        const V = aiSimFork(base);
        for (let i = 0; i < horizon; i++) {
            const k = aiNoKeys(); k.l = dir < 0; k.r = dir > 0; k.up = jump && i < 52;
            aiSimStep(V, k);
            if (aiDead(V)) break;
            if (++n % AI_SLICE === 0) yield;
        }
        if (!aiDead(V)) {
            const kind = jump ? 'baseline-jump' : 'baseline-run';
            const bias = typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me0, kind, crossingRace, aiUrgent(me0) ? 1 : 0) : 0;
            candidates.push({ kind, dir, value: aiMobilityValue(V, targetStart, start) + bias, plannerBias: bias });
        }
    }
    const baseline = candidates.length ? candidates.reduce((m, q) => Math.max(m, q.value), -1e9) : -100;
    let best = null;
    // Weighted launches off the floor: straight up and diagonally steered in either direction.
    for (const dir of (crossingRace ? [Math.sign(targetStart.x - start.x)] : [-1, 0, 1])) for (const reverse of [false, true]) {
        const V = aiSimFork(base), M = { kind: crossingRace ? 'weighted-cross' : 'weighted-floor', dir, reverse, t: 0 }, launch = { ok: false, invalid: false };
        for (let i = 0; i < horizon; i++) {
            const k = aiNoKeys();
            aiMobilityKeys(V.me, M, k);
            aiSimStep(V, k);
            if (V.me.onBall || V.me.tball) { launch.invalid = true; break; }
            if (V.me.ropeGround && V.me.rope) launch.ok = true;
            if (aiDead(V)) break;
            if (++n % AI_SLICE === 0) yield;
        }
        // The rollout is only the launch decision window. The live executor carries
        // momentum through the full crossing, so requiring a complete net crossing
        // inside this short simulation rejected every useful launch.
        if (launch.ok && !launch.invalid && !aiDead(V)) {
            const kind = crossingRace ? 'weighted-cross' : 'weighted-floor';
            const plannerBias = typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me0, kind, crossingRace, aiUrgent(me0) ? 1 : 0) : 0;
            const value = aiMobilityValue(V, targetStart, start, crossingRace) + plannerBias;
            if (!best || value > best.value) best = { kind, dir, reverse, value, plannerBias, anchor: 'floor' };
        }
    }
    // Wall tethering is only considered while airborne and close enough that a wall
    // can actually be the nearest hook. It is accepted only if the live physics
    // confirms a wall pivot and the player survives the fall/approach.
    if (!crossingRace && !base.me.ground) for (const dir of [-1, 1]) {
        const V = aiSimFork(base), M = { kind: 'wall-arrest', dir, t: 0 }, anchor = { ok: false };
        for (let i = 0; i < 30; i++) {
            const k = aiNoKeys(); aiMobilityKeys(V.me, M, k);
            aiSimStep(V, k);
            if (aiMobilityAnchor(V.me, 'wall')) anchor.ok = true;
            if (aiDead(V)) break;
            if (++n % AI_SLICE === 0) yield;
        }
        if (anchor.ok && !aiDead(V)) {
            for (let i = 30; i < AI_MOBILITY_HORIZON; i++) {
                const k = aiNoKeys(); k.l = dir < 0; k.r = dir > 0;
                aiSimStep(V, k);
                if (aiDead(V)) break;
                if (++n % AI_SLICE === 0) yield;
            }
            if (!aiDead(V)) {
                const plannerBias = typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me0, 'wall-arrest', crossingRace, aiUrgent(me0) ? 1 : 0) : 0;
                const value = aiMobilityValue(V, targetStart, start) + plannerBias;
                if (!best || value > best.value) best = { kind: 'wall-arrest', dir, value, plannerBias, anchor: 'wall' };
            }
        }
    }
    const requiredGain = typeof aiPlannerMobilityThreshold === 'function' ? aiPlannerMobilityThreshold(me0, crossingRace) : AI_MOBILITY_MIN_GAIN;
    if (best && (crossingRace || best.value >= baseline + requiredGain)) {
        out.ok = true;
        out.plan = best;
        out.gain = best.value - baseline;
        if (typeof aiPlannerRecord === 'function')
            aiPlannerRecord(me0, 'mobility-selection', { action: best.kind, plannerBias: best.plannerBias || 0, gain: out.gain, crossingRace });
    } else {
        out.reason = best ? 'insufficient-advantage' : 'no-valid-surface-anchor';
        out.gain = best ? best.value - baseline : null;
    }
}

// When a loose ball has cleared both players, the next play is a race for possession,
// not another invade. This symmetric test lets either AI break off combat and pursue it.
function aiLooseBallRace(me) {
    if (players.some(q => q.alive && q.onBall && q.tball === ball)) return false;
    const foes = players.filter(q => q.alive && q.team !== me.team);
    if (!foes.length) return false;
    const foe = foes.reduce((best, q) => !best || Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(best.x - ball.x, best.y - ball.y) ? q : best, null);
    const a = ball.x - me.x, b = ball.x - foe.x;
    const myGap = Math.hypot(a, ball.y - me.y), foeGap = Math.hypot(b, ball.y - foe.y);
    // An unattended ball is a race even when it lies between the players or
    // one AI is already on the ball's half. Requiring both players to be on the
    // same horizontal side of it incorrectly left the attacking-side AI in its
    // ordinary combat/stand-off plan. Keep a minimum separation so this does
    // not steal normal close-range grapple attempts.
    const maxRaceGap = Math.max(1800, W * 0.9);
    return myGap > 135 && foeGap > 135 && myGap < maxRaceGap && foeGap < maxRaceGap &&
        (Math.abs(a) > 75 || Math.abs(b) > 75);
}

