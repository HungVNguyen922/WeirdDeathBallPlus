// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Shared rollout and ball-value helpers used by ability planners.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

// AI SPECIALS — extracted without behavior changes from the original ai.js.
// Load after ai.js; depends on AI/physics globals initialized by earlier simulation scripts.

// ================= SPECIALS =================
const aiGoalSign = me => (aiLeft(me.team) ? 1 : -1); // the goal we attack: +1 = right
function aiBallAt(n, body = ball) { // where the free body will be n ticks from now (real-physics forecast)
    const f = aiForecast(body);
    if (!f.path.length)
        return { x: body.x + body.vx * n * DT, y: body.y + body.vy * n * DT };
    return f.path[Math.max(0, Math.min(f.path.length - 1, aiTickN - f.stamp + n - 1))];
}
// Value of a ball future: advance the ball `delay` ticks, add a kick (kx, ky), play on. +260 kills an enemy, +300 scores for us, -400 scores on us, -1000 kills us, 0 nothing happens.
function aiPushValue(me, b0, delay, kx, ky, cancel, keep = 0) { // keep = the share of the ball's motion against the shove that survives the cancel (a weak marionette charge takes less off; 0 = it stops dead)
    const fx = snapshotFx(), atk = aiGoalSign(me), b = aiBallCopy(b0), self = aiEnemySnap(me);
    const foes = players.filter(q => q.team !== me.team && q.alive).map(aiEnemySnap);
    let v = 0;
    for (let n = 0; n < 150 + delay; n++) {
        if (n === delay && (kx || ky)) {
            if (cancel) { const m = Math.hypot(kx, ky), ux = kx / m, uy = ky / m; if (ux && b.vx * ux < 0) b.vx *= keep; if (uy && b.vy * uy < 0) b.vy *= keep; } // (marionette cancels motion against the shove)
            b.vx += kx;
            b.vy += ky;
            const s = Math.hypot(b.vx, b.vy);
            if (s > BALL_VMAX) b.boost = Math.max(b.boost, Math.min(1, (s - BALL_VMAX) / (PAD_MAX - BALL_VMAX)));
        }
        const sc = b.step();
        aiEnemyStep(self);
        for (const e of foes) aiEnemyStep(e);
        if (Math.hypot(b.x - self.x, b.y - self.y) < self.r + b.r) { v = -1000; break; }
        if (foes.some(e => Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r)) { v = 260 - n * 0.4; break; }
        if (sc !== null || aiInGoal(b)) { v = (b.x < W / 2 ? -1 : 1) === atk ? 300 - n * 0.4 : -400; break; }
    }
    restoreFx(fx);
    return v;
}

function aiPegHelps(me, x, y) { // does a peg at (x, y) stop a shot that would score on us?
    const threat = -aiGoalSign(me), fx = snapshotFx();
    if (aiRollEnd(ball).end !== threat) return false;
    pegs.push({ x, y, vx: 0, vy: 0, r: PEG_R, team: me.team, owner: me, flash: 0, life: PEG_LIFE });
    const after = aiRollEnd(ball).end;
    pegs.pop();
    restoreFx(fx);
    return after !== threat;
}

// ---- MARIONETTE: shove the ball the way a rollout says is best (kill a holder, reverse a jumper's ball into their goal, deny a shot) ----
const AI_MARIO_DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
// The shove grows with how long the special key is HELD (marionetteV in player-casts.js: a tap is only MARIONETTE_V_MIN, a hold of MARIONETTE_CHARGE_T s is the full MARIONETTE_V). So the computer holds
// the key down for the charge it wants, then lets go. The rollouts below start the kick when the key comes up, i.e. `ticks` from now; a shove that arrives too late to matter simply scores badly.
// A full hold is always tried; a shorter, weaker one too when something is about to happen (the ball is at us / their holder is on it).
const AI_MARIO_HOLDS = [MARIONETTE_CHARGE_T, 0.55];
const aiMarioKick = (dx, dy, hold) => { const m = Math.hypot(dx, dy), V = marionetteV(hold); return { kx: dx / m * V, ky: dy / m * V, keep: MARIONETTE_CANCEL_SCALES ? 1 - V / MARIONETTE_V : 0, ticks: Math.ceil(hold / DT) + 2 }; };
const aiMarioValue = (me, dx, dy, hold) => { const q = aiMarioKick(dx, dy, hold); return aiPushValue(me, ball, q.ticks, q.kx, q.ky, true, q.keep); };
// The campaign swarm: with two or more of my extra death balls out, shove them all along the arrow that sends the most of them through the other player (and doesn't wreck the real ball).

// Shared arena placement validation used by teleport and repositioning planners.
// Is a body of radius r allowed to stand here: inside the arena, clear of the floor, the net, the goal ledges and the goal mouths (with a margin)? Used for teleports.
function aiSpotOk(x, y, r) {
    if (x < PL + r + 8 || x > W - PL - r - 8 || y < r + 8 || y + r + 8 > aiFloorY(x))
        return false;
    for (const [list, t] of [[SEGS, 8], [LEDGES, LEDGE_T + 8], [NETSEGS, NET_T + 8]])
        for (const sg of list) {
            const p = nearestOnSeg(sg, x, y);
            if (Math.hypot(x - p.x, y - p.y) < r + t)
                return false;
        }
    return true;
}
