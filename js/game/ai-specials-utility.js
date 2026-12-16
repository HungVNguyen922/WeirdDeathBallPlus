// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Arena-shaping and utility abilities.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

const AI_SWERVE_GAIN = 150;                // a swerve must beat the plain shot by this much (rollout units)
const AI_SWERVE_MIN_V = 250;               // u/s: slower balls are not worth it
const AI_SWERVE_MIN_W = 1.5;               // rad/s of spin the ball needs (no spin: x5 of nothing)
const AI_MINE_GOAL_N = 4;                  // mines stacked on our goal
const AI_MINE_GOAL_X = 90;                 // u from our goal wall
const AI_MINE_NET_N = 2;                   // mines near the net on our side
const AI_MINE_GAIN = 200;                  // a blast must be worth this much to the ball's fate
const AI_ACC_PAIR = 380;                   // u: a node should be this close (sideways) to the one before it
const AI_ACC_HIGH = 230;                   // y above which a node counts as a high one
const AI_BLD_RANGE = 520;                  // u: an enemy this close gets a block
const aiOwnGoalX = me => (aiSide(me) > 0 ? 0 : W);
function aiSwerveBall(b0, rev) { // what a Swerve cast does to the ball (physics/player-casts.js 'swerve')
    const b = aiBallCopy(b0), wm = ballWMax({ wBoost: 1 });
    b.w = Math.max(-wm, Math.min(wm, b.w * (rev ? -SWERVE_SPIN_MULT : SWERVE_SPIN_MULT)));
    b.wBoost = 1;
    const turn = Math.sign(b.w) * SWERVE_TURN * Math.min(1, Math.abs(b.w) / BALL_W_MAX), c = Math.cos(turn), sn = Math.sin(turn), vx = b.vx, vy = b.vy;
    b.vx = vx * c - vy * sn;
    b.vy = vx * sn + vy * c;
    return b;
}
function aiSpSwerve(me, A, k) {
    if (me.cd.swerve > 0 || me.onBall || me.casts.length || Math.abs(ball.w) < AI_SWERVE_MIN_W || Math.hypot(ball.vx, ball.vy) < AI_SWERVE_MIN_V || players.some(q => q.onBall && q.tball === ball))
        return;
    const atk = aiGoalSign(me), foes = aiFoes(me);
    if (!foes.length || Math.sign(ball.vx) !== atk)
        return;                                // only a shot on its way to their end
    const sn = foes.map(aiEnemySnap), v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(ball), sn.map(e => ({ ...e })));
    let best = null;
    for (const rev of [false, true]) {
        const v = aiRollWorld(atk, aiEnemySnap(me), aiSwerveBall(ball, rev), sn.map(e => ({ ...e })));
        if (v - v0 >= AI_SWERVE_GAIN && v > 100 && (!best || v > best.v))
            best = { v, rev };
    }
    if (best) {
        k.sp = true;
        k.x = best.rev;
        A.spCool = 0.6;
    }
}
function aiMineKick(me, q) { // the push all of our mines would give body q (the same formula as detonateMines)
    let kx = 0, ky = 0;
    for (const m of mines)
        if (m.owner === me) {
            const my = mineY(m), dx = q.x - m.x, dy = q.y - my, d = Math.hypot(dx, dy), reach = MINE_R + (q.r || 0);
            if (d > reach)
                continue;
            const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, power = Math.pow(1 - Math.min(1, d / reach), MINE_FALLOFF), kk = Math.pow(MINE_STACK_FACTOR, m.n - 1) * (MINE_KICK_MIN + (MINE_KICK_MAX - MINE_KICK_MIN) * power);
            kx += nx * kk;
            ky += ny * kk;
        }
    const km = Math.hypot(kx, ky);
    return km > MINE_KICK_CAP ? { kx: kx * MINE_KICK_CAP / km, ky: ky * MINE_KICK_CAP / km, km: MINE_KICK_CAP } : { kx, ky, km };
}
// A mine blast also affects arrows (physics/mines.js). Use that interaction as
// an offensive follow-up: a friendly arrow already travelling toward the
// opponent can receive a useful forward impulse from a nearby mine. This is
// deliberately conservative; a sideways/backward kick is never treated as a
// boost, and the existing blast rollout remains responsible for ball value.
function aiMineArrowBoost(me) {
    const atk = aiGoalSign(me);
    for (const arrow of projOf('arrow')) {
        if (arrow.team !== me.team || arrow.stuck || arrow.spent || arrow.immune > 0 || arrow.vx * atk <= 120)
            continue;
        const kick = aiMineKick(me, arrow);
        if (kick.km < 120)
            continue;
        const speed = Math.hypot(arrow.vx, arrow.vy);
        const nextX = arrow.vx + kick.kx, nextY = arrow.vy + kick.ky;
        const rawNextSpeed = Math.hypot(nextX, nextY);
        const nextSpeed = Math.min(ARROW_VCAP, rawNextSpeed); // match arrowKnock's real speed cap
        const nextForward = nextX * atk * (rawNextSpeed > ARROW_VCAP ? ARROW_VCAP / rawNextSpeed : 1);
        // Require a meaningful increase in forward velocity and total speed.
        if (nextForward - arrow.vx * atk >= 90 && nextSpeed >= speed + 65)
            return { arrow, kick, gain: nextSpeed - speed };
    }
    return null;
}

function aiSpMines(me, A, k) {
    if (me.casts.length)
        return;
    const n = mineCount(me), foes = aiFoes(me), s = aiSide(me), atk = aiGoalSign(me);
    A.mineHit = Math.max(0, (A.mineHit || 0) - 2 * DT);
    if (n) { // BLAST?
        const kb = aiMineKick(me, ball);
        const arrowBoost = aiMineArrowBoost(me);
        // A forward speed increase alone is not enough: only detonate for an
        // Arrow when its boosted ball-impact rollout beats leaving it alone.
        const arrowValue = arrowBoost && typeof aiTacticalMineArrowValue === 'function'
            ? aiTacticalMineArrowValue(me, arrowBoost.arrow, A) : null;
        let fire = !!arrowValue;
        if (kb.km > 300 && !(me.onBall && me.tball === ball)) {
            const sn = foes.map(aiEnemySnap), b1 = aiBallCopy(ball);
            b1.vx += kb.kx;
            b1.vy += kb.ky;
            const v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(ball), sn.map(e => ({ ...e }))), v1 = aiRollWorld(atk, aiEnemySnap(me), b1, sn.map(e => ({ ...e })));
            fire = fire || (v1 - v0 >= AI_MINE_GAIN && v1 > -150);
        }
        if (!fire && aiMineKick(me, me).km < 120)  // an enemy thrown out of their spot (we are not caught in it ourselves)
            fire = foes.some(q => { const ke = aiMineKick(me, q); return ke.km > 900 && !q.onBall; }) && (A.mineHit || 0) <= 0;
        if (fire) {
            A.sp = { id: 'mboom', t: 0 };
            return;
        }
    }
    if (me.cd.mines > 0 || n >= MINE_MAX || !me.ground || me.onBall || me.rope || me.pending || aiUrgent(me))
        return;
    const own = aiOwnGoalX(me), ballFar = Math.hypot(ball.x - me.x, ball.y - me.y) > 450 && Math.hypot(ball.vx, ball.vy) < 700;
    if (!ballFar)
        return;
    const atGoal = mines.filter(m => m.owner === me && Math.abs(m.x - own) < 190).reduce((a, m) => a + m.n, 0), atNet = mines.filter(m => m.owner === me && Math.abs(m.x - NETX) < 160).reduce((a, m) => a + m.n, 0);
    let tx = null;
    // When play is developing on the opponent's half, prioritize the near-net
    // mine lane: its blast can influence the ball and friendly arrows as they
    // pass the net. Otherwise maintain the traditional defensive goal stack.
    if (atNet < AI_MINE_NET_N && (ball.x - NETX) * s > 0)
        tx = NETX - s * 70;
    else if (atGoal < AI_MINE_GOAL_N)
        tx = own + (own === 0 ? 1 : -1) * AI_MINE_GOAL_X;
    if (tx === null)
        return;
    const sf = nearestSurface(me.x, me.y);
    if (Math.abs(me.x - tx) < 55 && sf && sf.d <= MINE_REACH) {
        k.sp = true;
        A.spCool = 0.3;
    } else if (Math.abs(me.x - tx) < 650 && (ball.x - NETX) * s > -40)
        A.sp = { id: 'mwalk', t: 0, tx };      // walk over to the spot (only while the ball is not on our side)
}
function aiMwalkRun(me, A, k, S) {
    S.t += DT;
    if (S.t > 3 || me.onBall || Math.abs(me.x - S.tx) < 40 || !me.ground || (ball.x - NETX) * aiSide(me) < -80 || aiUrgent(me)) { A.sp = null; A.spCool = 0.2; return; }
    k.r = S.tx > me.x;
    k.l = S.tx < me.x;
}
function aiMboomRun(me, A, k, S) { // hold the special key, then press weight on top of it: every mine goes off
    S.t += DT;
    k.sp = true;
    k.x = S.t > 0.02 && S.t < 0.04;
    if (S.t >= 0.05) { A.sp = null; A.spCool = 1; A.mineHit = 3; }
}
function aiSpSplit(me, A, k) {
    if (me.casts.length || me.onBall || !me.clones)
        return;
    const f = aiForecast(ball), s = aiSide(me), atk = aiGoalSign(me);
    // DODGE: the ball is about to get us and there is a copy to carry on as (the old body is left to be destroyed)
    const bv = Math.hypot(ball.vx, ball.vy), dx = me.x - ball.x, dy = me.y - ball.y, d = Math.hypot(dx, dy);
    if (me.clones.length && me.splitLock <= 0 && d < me.r + ball.r + 170 && bv > 500 && (ball.vx * dx + ball.vy * dy) / (bv * Math.max(d, 1)) > 0.8) {
        k.sp = true; k.x = true; A.spCool = 0.5;
        return;
    }
    // TAKE OVER: a copy that is far better placed to deal with a ball coming at our goal
    if (me.clones.length && me.splitLock <= 0 && f.end === -atk && d > 350) {
        const c = me.clones.reduce((a, q) => (Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(a.x - ball.x, a.y - ball.y) ? q : a));
        if (Math.hypot(c.x - ball.x, c.y - ball.y) < d - 250 && c.lock <= 0) {
            k.sp = true; k.x = true; A.spCool = 0.8;
            return;
        }
    }
    // SPLIT: one split only (the halves stay as big as they can: the grapple reach shrinks with the size). The copy is left behind on our half; we go on over the net.
    if (me.cd.split > 0 || me.clones.length || !me.ground || me.s < 1 - 1e-6 || aiUrgent(me) || aiFoes(me).some(q => Math.hypot(q.x - me.x, q.y - me.y) < 320))
        return;
    if ((me.x - NETX) * s > -40 && (me.x - NETX) * s < 260) { // near the net, on our side: set the copy up at home
        k.r = s > 0;
        k.l = s < 0;
        k.up = true;                           // (the way we hold is the way the active half goes)
        k.sp = true;
        A.spCool = 0.5;
    }
}
function aiSpAccelerator(me, A, k) {
    if (me.cd.accelerator > 0 || me.casts.length || me.onBall || me.rope || me.pending || aiUrgent(me) || !me.alive)
        return;
    const mine = statics.filter(q => q.type === 'accelerator' && q.owner === me).sort((a, b) => b.id - a.id), last = mine[0];
    const fl = aiFloorY(me.x), low = me.y > fl - 70 && me.ground, high = me.y < AI_ACC_HIGH;
    if (!last) { // the first node: low, on our side of the net
        if (low && (me.x - NETX) * aiSide(me) < -80) { k.sp = true; A.spCool = 0.4; }
        return;
    }
    const wantHigh = last.y > AI_ACC_HIGH, sameSide = (last.x - NETX) * (me.x - NETX) > 0;
    if (sameSide && Math.abs(me.x - last.x) < AI_ACC_PAIR && Math.abs(me.x - last.x) > 60 && ((wantHigh && high) || (!wantHigh && low))) {
        k.sp = true;
        A.spCool = 0.4;
    } else if (mine.length >= ACCELERATOR_MAX && (!sameSide || Math.abs(me.x - last.x) > 3 * AI_ACC_PAIR) && low) { // a screen on this side is done: start the next one here
        k.sp = true;
        A.spCool = 0.4;
    }
}
function aiSpBuilder(me, A, k) {
    if (me.cd.builder > 0 || me.casts.length || me.onBall || me.rope || me.pending)
        return;
    const s = aiSide(me), foes = aiFoes(me), atk = aiGoalSign(me);
    // a ball coming at our goal, close: put something in its way
    const f = aiForecast(ball);
    if (f.end === -atk && Math.hypot(ball.x - me.x, ball.y - me.y) < 330 && Math.hypot(ball.vx, ball.vy) > 350 && Math.abs(ball.x - aiOwnGoalX(me)) < NETX) {
        const dx = ball.x - me.x, dy = ball.y - me.y;
        k.r = dx > 30; k.l = dx < -30; k.up = dy < -60 && Math.abs(dx) < 80; k.dn = false; k.x = false;
        k.sp = true;
        A.spCool = 0.8;
        return;
    }
    let tgt = null;
    for (const q of foes) {
        const dx = q.x - me.x, dy = q.y - me.y;
        if (Math.abs(dx) > AI_BLD_RANGE || Math.abs(dx) < 60 || netBetween(me, q) || Math.abs(dy) > 240)
            continue;
        if (!tgt || Math.abs(dx) < Math.abs(tgt.x - me.x))
            tgt = q;
    }
    if (!tgt)
        return;
    const dx = tgt.x - me.x, ground = tgt.y > aiFloorY(tgt.x) - 60;
    k.r = dx > 0;
    k.l = dx < 0;
    k.up = !ground;                            // up: a flat slab aimed at someone in the air; level: a square
    k.dn = false;
    k.x = ground && Math.abs(dx) < 300;        // weight + sideways: a ramp (a wedge) to shove them into the air... square otherwise
    k.sp = true;
    A.spCool = 1.2;
}
