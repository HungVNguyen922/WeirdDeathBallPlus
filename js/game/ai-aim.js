// AI - flight prediction and aiming zones. Split from ai.js; loaded after it, in the order listed in index.html.
// ---- flight prediction (no physics objects, ~100 cheap iterations): if the ball is let go now, does it end up in the goal that `team` attacks? ----
// Mirrored for team 1 so the goal is always at x = W. Ignores the players; a ball that lands on the floor only counts if it is still moving fast (it rolls up the ramp).
const AI_FLIGHT_STEPS = 200;
function aiFloorY(x) { // the arena floor under x (the hills at the net and the goal ramps)
    return H - RISE * (Math.max(0, 1 - Math.abs(x - NETX) / RUN) + Math.max(0, 1 - (W - x) / RUN) + Math.max(0, 1 - x / RUN));
}
// Where a ball let go now ends up on the floor, as a distance from OUR goal line (0 = in our goal, W = in theirs). Used to tell a safe toss upfield from dropping it at our feet.
function aiRestFromOwn(b, team) {
    const m = aiLeft(team) ? 1 : -1, dt = 1 / 60, r = BALL_R;
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy, w = b.w || 0;
    for (let n = 0; n < 240; n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt;
        vy *= 1 - 0.05 * dt;
        { const mgx = -BALL_MAGNUS * w * vy * dt; vy += BALL_MAGNUS * w * vx * dt; vx += mgx; } // spin curves the flight (ball.js): the predictions used to ignore it, so a spinny shot looked like it was going somewhere else
        x += vx * dt;
        y += vy * dt;
        if (y < r) { y = r; if (vy < 0) vy = 0; }
        if (x < 0 || x > W)
            break;
        if (y + r > aiFloorY(x)) {
            y = aiFloorY(x) - r;
            vy = 0;
            vx *= 1 - BALL_ROLL_DRAG * dt;
            if (Math.abs(vx) < 25) break;
        }
    }
    const d = aiLeft(team) ? x : W - x;
    return d;
}
// Letting go of this ball now would end in our goal or leave it rolling close to it.
const aiRisky = (b, me) => aiFlight(b, 1 - me.team) || aiRestFromOwn(b, me.team) < NETX * 0.45;
// The free ball is on course for our goal (or to die right in front of it) if nobody touches it: the cue to grab it even at a graze.
const aiUrgent = me => AI_RESCUE && (aiForecast().end === (aiLeft(me.team) ? -1 : 1) || aiFlight(AIB, 1 - me.team) || aiRestFromOwn(AIB, me.team) < NETX * 0.3);
function aiFlight(b, team) {
    const m = aiLeft(team) ? 1 : -1, dt = 1 / 60, r = BALL_R, roof = GOAL_Y0 + LEDGE_T + r;
    let x = aiLeft(team) ? b.x : W - b.x, y = b.y, vx = b.vx * m, vy = b.vy, w = (b.w || 0) * m; // (mirrored frame: spin flips)
    for (let n = 0; n < AI_FLIGHT_STEPS; n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt;
        vy *= 1 - 0.05 * dt;
        { const mgx = -BALL_MAGNUS * w * vy * dt; vy += BALL_MAGNUS * w * vx * dt; vx += mgx; } // spin curves the flight (ball.js): the predictions used to ignore it, so a spinny shot looked like it was going somewhere else
        x += vx * dt;
        y += vy * dt;
        if (y < r) { y = r; if (vy < 0) vy = 0; }
        if (x > W + OUT_D)
            return true;                       // through the threshold line
        if (x > W - PL - r && y < roof)
            return false;                      // hit the jut above the goal
        if (x < 0 || (vx < 30 && n > 20))
            return false;                      // going the wrong way / stalled
        if (x > W)
            continue;                          // in the tunnel: the hatchet bounces anything out
        if (y + r > aiFloorY(x))
            return vx > 230 && x > NETX * 0.6; // floor: only a hard-rolling ball makes it up the ramp
    }
    return false;
}
// ---- aiming zones (from the notes): if the ball is let go now, does it run into an enemy, and how likely is that hit to land? ----
// The Death Ball kills whatever it touches. Enemies are predicted ballistically and never react, so every value is a discount, not a promise.
//   Aerial Point Range  an enemy already in the air can barely steer out of the way: the best hit.
//   Plunge Path Range   a steep ball catches a defender who hops to receive it.
//   Sweep Path Range    a hard ball along the floor traps a grounded defender against it.
// Returns 0 for no hit, else roughly 90..220 (a goal is worth 200 in aiHeldJob). A late hit is worth a little less: they have longer to react.
let AI_HIT_STEPS = 90, AI_HIT_MIN = 110;
function aiBallHit(b, me) {
    const foes = [];
    for (const q of players)
        if (q.team !== me.team && q.alive)
            foes.push({ x: q.x, y: q.y, vx: q.vx, vy: q.vy, r: q.r, air: !q.ground && !q.onBall, g: q.keys && q.keys.up ? G_FLOAT : G });
    if (!foes.length)
        return 0;
    const dt = 1 / 60, r = BALL_R, w = b.w || 0;
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    for (let n = 0; n < AI_HIT_STEPS; n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt;
        vy *= 1 - 0.05 * dt;
        { const mgx = -BALL_MAGNUS * w * vy * dt; vy += BALL_MAGNUS * w * vx * dt; vx += mgx; } // spin curves the flight (ball.js): the predictions used to ignore it, so a spinny shot looked like it was going somewhere else
        x += vx * dt;
        y += vy * dt;
        if (y < r) { y = r; if (vy < 0) vy = 0; }
        if (x < 0 || x > W)
            return 0;
        const fl = aiFloorY(x) - r;
        let rolling = false;
        if (y >= fl) { y = fl; vy = 0; vx *= 1 - BALL_ROLL_DRAG * dt; rolling = true; if (Math.abs(vx) < 40) return 0; }
        for (const e of foes) {
            if (e.air) {
                e.vy += e.g * dt;
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                const ef = aiFloorY(e.x) - e.r;
                if (e.y >= ef) { e.y = ef; e.vy = 0; e.vx = 0; e.air = false; }
            }
            if (Math.hypot(x - e.x, y - e.y) < r + e.r) {
                let v = e.air ? 150 : 90;
                if (vy > 0.8 * Math.abs(vx))
                    v += 30;                   // steep
                else if (rolling && !e.air && Math.abs(vx) > 300)
                    v += 40;                   // hard and low against a grounded enemy
                return v - n * 0.4;
            }
        }
    }
    return 0;
}

// The closest we and the free ball get over the next 0.6 s if we hold this steering (dir -1/0/1, up = jump / float). Both move ballistically (cheap and rough): this is what
// lets the AI see that it is about to fall onto a ball lying on the floor, or that a rolling ball will reach it, and pick the way out.
function aiPathMin(me, b, dir, up, lo, hi) {
    let x = me.x, y = me.y, vx = me.vx, vy = me.vy, grounded = me.ground, bx = b.x, by = b.y, bvx = b.vx, bvy = b.vy, bw = b.w || 0, min = 1e9;
    const dt = 1 / 60;
    if (up && grounded) {
        vy = -JUMP_V;
        grounded = false;
    }
    for (let n = 0; n < 36; n++) {
        if (dir) {
            if (dir * vx < 330)
                vx += dir * RUN_ACC * (grounded ? 1 : 0.55) * (dir * vx < 0 ? 1.4 : 1) * dt;
        } else if (grounded)
            vx *= 1 - GROUND_BRAKE * dt;
        if (!grounded)
            vy += (up ? G_FLOAT : G) * dt;
        x = Math.max(lo, Math.min(hi, x + vx * dt));
        y += vy * dt;
        const f = aiFloorY(x) - me.r;
        grounded = y >= f;
        if (grounded) {
            y = f;
            vy = Math.min(vy, 0);
        }
        bvy += BALL_G * dt;
        { const mgx = -BALL_MAGNUS * bw * bvy * dt; bvy += BALL_MAGNUS * bw * bvx * dt; bvx += mgx; } // spin
        bx += bvx * dt;
        by += bvy * dt;
        const fb = aiFloorY(bx) - BALL_R;
        if (by > fb) {
            by = fb;
            bvy = 0;
            bvx *= 1 - BALL_ROLL_DRAG * dt;
        }
        min = Math.min(min, Math.hypot(x - bx, y - by));
    }
    return min;
}
// When will the free ball reach us (come within 50 u of our x, on its way to our goal)? { t, y } or null. Cheap and rough, like aiThreat.
// A held-shot rollout should reward a forward lane and mildly favor an upward release
// when it clears the upper goal obstruction. Flat shots into the pike and releases
// that drift back toward our own half are explicitly worse than a clean rising arc.
function aiShotLaneValue(plan, peakForward, pikeHit) {
    if (pikeHit) return -120;
    if (peakForward < -40) return -80;
    const progress = Math.max(0, peakForward);
    return Math.min(26, progress * 0.035) + (plan === 'shootU' && progress > 70 ? 12 : 0);
}

// Choose a scoring lane that attacks the space the goalkeeper is NOT covering.
// The rollout still decides whether a shot actually scores; this only breaks ties
// between viable releases and gives the AI four recognizable shot profiles.
function aiShotStyleValue(y, vx, vy, keeper) {
    const mid = (GOAL_Y0 + GOAL_Y1) / 2;
    const flat = Math.abs(vy) <= Math.max(35, Math.abs(vx) * 0.35);
    let style;
    if (y > mid + (GOAL_Y1 - mid) * 0.3 && flat)
        style = 'sweep';
    else if (y > mid && vy > Math.abs(vx) * 0.45)
        style = 'plunge';
    else if (y < mid && flat)
        style = 'driving';
    else if (vy < -Math.max(45, Math.abs(vx) * 0.35))
        style = 'rising';
    else
        style = 'neutral';

    if (style === 'neutral') return { style, value: 0 };
    if (!keeper || !Number.isFinite(keeper.y)) return { style, value: 5 };
    const keeperIsLow = keeper.y > mid;
    const shotIsHigh = y < mid;
    const attacksOpenLane = keeperIsLow === shotIsHigh;
    // A goalkeeper close to the goal line matters more than one caught upfield.
    const proximity = Math.max(0, Math.min(1, 1 - keeper.goalDistance / (W * 0.28)));
    const value = 5 + (attacksOpenLane ? 16 : -5) * proximity;
    return { style, value };
}

