// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Arena-shaping and utility abilities.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

let AI_SWERVE_GAIN = 150;                // a swerve must beat the plain shot by this much (rollout units)
let AI_SWERVE_MIN_V = 250;               // u/s: slower balls are not worth it
let AI_SWERVE_MIN_W = 1.5;               // rad/s of spin the ball needs (no spin: x5 of nothing)
const AI_MINE_GOAL_N = 4;                  // mines stacked on our goal
let AI_MINE_GOAL_X = 90;                 // u from our goal wall
const AI_MINE_NET_N = 2;                   // mines near the net on our side
let AI_MINE_GAIN = 200;                  // a blast must be worth this much to the ball's fate
let AI_ACC_PAIR = 380;                   // u: a node should be this close (sideways) to the one before it
let AI_ACC_HIGH = 230;                   // y above which a node counts as a high one
let AI_BLD_RANGE = 520;                  // u: an enemy this close gets a block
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
function aiSplitBodyGap(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}
function aiSplitOwnGoalX(me) {
    return aiLeft(me.team) ? 0 : W;
}
function aiSplitBodyValue(me, body, defensive) {
    const ballGap = aiSplitBodyGap(body, ball);
    const rangeShare = Math.pow(Math.max(0.05, body.s || 1), SPLIT_RANGE_POW);
    const rangeValue = RANGE * rangeShare;
    if (!defensive) {
        // The body nearest the loose ball is the one that can actively pressure it.
        // Favor an attacking-side body slightly, but do not cross the map just for that.
        const atk = aiGoalSign(me), attackingSide = (body.x - NETX) * atk > 0;
        return -ballGap + (attackingSide ? 115 : 0) - Math.max(0, Math.abs(body.x - ball.x) - 700) * 0.12 + rangeValue * 0.035;
    }
    // On an incoming shot, favor the body that can get between the ball and our goal.
    const goalX = aiSplitOwnGoalX(me), goalGap = Math.hypot(body.x - goalX, body.y - ball.y);
    const ballToGoal = Math.abs(ball.x - goalX);
    const goalSide = Math.abs(body.x - goalX) < Math.abs(ball.x - goalX);
    return -goalGap - ballGap * 0.18 + (goalSide ? 220 : 0) + Math.max(0, 650 - ballToGoal) * 0.25 + rangeValue * 0.22;
}
function aiSpSplit(me, A, k) {
    if (me.casts.length || !me.clones)
        return;
    const f = aiForecast(ball), s = aiSide(me), atk = aiGoalSign(me);
    const bv = Math.hypot(ball.vx, ball.vy), dx = me.x - ball.x, dy = me.y - ball.y, d = Math.hypot(dx, dy);
    const incoming = f.end === -atk && bv > 300;
    const ballOnDefense = (ball.x - NETX) * atk < -80 || incoming;
    // When defending, preserve the largest possible grapple envelope: walk the
    // active body back into its copy so the two shares merge into one full body.
    if (me.onBall && me.clones.length) return; // never abandon the body currently tethered to the ball
    if (me.clones.length && ballOnDefense && me.splitLock <= 0) {
        const c = me.clones[0], gap = c ? aiSplitBodyGap(me, c) : Infinity;
        if (c && gap > me.r + c.r + 8) {
            k.r = c.x > me.x + 8; k.l = c.x < me.x - 8;
            k.up = c.y < me.y - 35; k.dn = c.y > me.y + 35;
            return;
        }
    }
    // Splitting while already holding the ball is a deliberate offensive
    // trade: possession is secured, so a second body can create pressure.
    const foes = aiFoes(me), nearestFoe = foes.reduce((best, q) => !best || aiSplitBodyGap(me, q) < aiSplitBodyGap(me, best) ? q : best, null);
    const safeSplitLane = !incoming && (ball.x - NETX) * atk > 90 && (me.x - NETX) * atk < -35 &&
        Math.abs(me.x - NETX) < 520 && !!nearestFoe && aiSplitBodyGap(me, nearestFoe) > 300 &&
        Math.abs(nearestFoe.x - me.x) < AI_INVADE_REACH && Math.hypot(ball.vx, ball.vy) < 900;
    // With possession, split creates an attacker while the rear division guards
    // home. Without possession, use the same launch only when the ball is already
    // on the enemy half and the home-side division can safely hold the fort.
    if (!me.clones.length && me.ground && me.cd.split <= 0 && me.s >= 1 - 1e-6 &&
        ((me.onBall && me.tball === ball && !incoming && (ball.x - NETX) * atk > -40 &&
          (!nearestFoe || aiSplitBodyGap(me, nearestFoe) > 240)) || (!me.onBall && safeSplitLane))) {
        k.r = atk > 0; k.l = atk < 0; k.up = false; k.dn = false; k.sp = true;
        A.spCool = 0.6;
        A.splitLaunchT = 3.0;
        return;
    }
    // Emergency dodge remains the highest-priority use of Split.
    if (me.clones.length && me.splitLock <= 0 && d < me.r + ball.r + 170 && bv > 500 &&
        (ball.vx * dx + ball.vy * dy) / (bv * Math.max(d, 1)) > 0.8) {
        k.sp = true; k.x = true; A.spCool = 0.5;
        return;
    }
    if (me.clones.length && me.splitLock <= 0) {
        A.splitWait = Math.max(0, (A.splitWait || 0) - DT);
        if (A.splitWait <= 0) {
            const defensive = incoming;
            const c = me.clones[0]; // splitSwitch() takes the next copy in this exact order
            const gap = c ? aiSplitBodyGap(me, c) : 0;
            const separated = c && (c.lock || 0) <= 0 && gap >= me.r + c.r + 105;
            const activeValue = aiSplitBodyValue(me, me, defensive);
            const copyValue = separated ? aiSplitBodyValue(me, c, defensive) : -Infinity;
            if (copyValue > activeValue + (defensive ? 95 : 145)) {
                k.sp = true; k.x = true;
                A.splitWait = defensive ? 0.85 : 1.15;
                A.spCool = 0.6;
                return;
            }
        }
    }
    // Do not split merely to chase a loose ball: both divisions would have a
    // smaller grapple envelope exactly when either may need to receive it.
    // The safe-holder split above is the deliberate offensive exception.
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
    const blocks = typeof projOf === 'function' ? projOf('block').filter(b => b.owner === me) : [];
    let tgt = null, best = -Infinity;
    for (const q of foes) {
        const dx = q.x - me.x, dy = q.y - me.y;
        if (Math.abs(dx) > AI_BLD_RANGE || Math.abs(dx) < 60 || netBetween(me, q) || Math.abs(dy) > 260)
            continue;
        // Existing blocks near the opponent are useful only if another block can
        // join the same collision lane; each break can shove nearby blocks into the
        // next one, producing the intended chain of small impulses.
        const cluster = blocks.reduce((n, b) => n + (Math.hypot(b.x - q.x, b.y - q.y) < 245 ? 1 : 0), 0);
        const ballNear = Math.hypot(ball.x - q.x, ball.y - q.y) < 330;
        const score = 300 - Math.abs(dx) - Math.abs(dy) * 0.35 + cluster * 115 + (ballNear ? 95 : 0) + (q.onBall ? 70 : 0);
        if (score > best) { best = score; tgt = q; }
    }
    if (!tgt) return;
    const dx = tgt.x - me.x, ground = tgt.y > aiFloorY(tgt.x) - 60;
    const cluster = blocks.filter(b => Math.hypot(b.x - tgt.x, b.y - tgt.y) < 245).length;
    // Prefer a shape that can collide into the existing cluster or the ball's lane.
    // Momentum is inherited by the block, so preserve useful movement instead of
    // stopping to place a static wall.
    k.r = dx > 0;
    k.l = dx < 0;
    k.up = !ground || (cluster >= 2 && ball.y < tgt.y - 90);
    k.dn = false;
    k.x = ground && (Math.abs(dx) < 300 || cluster >= 1); // weighted triangle/ramp can feed a low chain reaction
    k.sp = true;
    A.spCool = 1.2;
}

// ---- Reel (physics/reel.js). With a rope out:
//   ball on the rope   threat (ball flying at her own goal) -> REEL IN to bring it back.   Else with the cooldown ready and the ball close -> WHIP: pay out, then reel in (a whippy shot).   Else a quick reel in.
//   a hooked player    the ball is on HER side of the pair (the swing would carry them toward it) -> pay out: fling them away.   The ball is out beyond them -> reel them in, back from it.
// A multi-tick plan { id: 'reel' } owns the keys while it runs (aiReelRun, dispatched from aiSpecialRun in ai-specials.js).
// --- Reel AI ---
function aiSpReel(me, A, k) {
    if (me.sim || !me.rope || me.casts.length || (A.reelT || 0) > 0)
        return;
    const atk = aiGoalSign(me), foes = aiFoes(me);
    let S = null;
    if (me.tp >= 0 && allPlayers[me.tp]) {
        const f = allPlayers[me.tp], ax = f.x - me.x, ay = f.y - me.y, bx = ball.x - f.x, by = ball.y - f.y, away = ax * bx + ay * by < 0, nearBall = Math.hypot(bx, by) < 420;
        if (away && nearBall && me.cd.reel <= 0)
            S = { id: 'reel', t: 0, pay: 0.45, pull: 0 };            // throw them off the ball
        else if (!away && nearBall)
            S = { id: 'reel', t: 0, pay: 0, pull: 0.8 };             // haul them back from it
        else if (me.cd.reel <= 0 && Math.random() < 0.3)
            S = { id: 'reel', t: 0, pay: 0.45, pull: 0 };            // (just throwing them around)
    } else if (me.onBall && me.tball === ball) {
        const d = Math.hypot(ball.x - me.x, ball.y - me.y), threat = aiForecast(ball).end === -atk && Math.hypot(ball.vx, ball.vy) > 300;
        if (threat)
            S = { id: 'reel', t: 0, pay: 0, pull: 0.6 };
        else if (me.cd.reel <= 0 && d < 320)
            S = { id: 'reel', t: 0, pay: 0.4, pull: 0.7 };           // the whip: out, then in
        else if (d > 130)
            S = { id: 'reel', t: 0, pay: 0, pull: 0.5 };             // a quick pull for a quick shot
    }
    if (!S)
        return;
    A.sp = S;
    k.sp = true;
    k.x = S.pay <= 0;
}
function aiReelRun(me, A, k, S) {
    S.t += DT;
    if (!me.rope || !me.alive || S.t > S.pay + S.pull) {
        A.sp = null;
        A.spCool = 0.5;
        A.reelT = 0.8;
        return;
    }
    k.sp = true;
    k.x = S.pull > 0 && S.t >= S.pay;
}
// --- end Reel AI ---
