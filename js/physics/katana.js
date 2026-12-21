// PHYSICS - katana: the KATANA special. Never draws (see render/katana.js). Adds methods to Player (see mixin() in player.js); load after reel.js.
// Hold the key to charge, steer with the arrows, let go to cut along the last direction you pointed (you do not have to keep it held).
//   - Hold KATANA_MIN_T s or less: the weakest poke. Hold KATANA_FULL_T s: the strongest. In between the power grows linearly (katanaPower).
//   - A poke reaches KATANA_RANGE (3 PL) out from your centre and shoves what it touches (the death ball, decoys, other players) along the blade, as hard as the power, fading with distance (katanaFall).
//   - A FULL charge (held KATANA_FULL_T s or longer) has GLOBAL reach: the line from you, in the aimed direction, to the end of the arena, through everything. It lands KATANA_DELAY s after you let
//     go, on a line KATANA_FULL_W either side of its middle (1.25 PL thick), fixed as it was when you let go (so it can be dodged), and every player on the line, teammate or opponent, loses KATANA_SHRINK of their ORIGINAL size (and one already at the smallest size is killed: KATANA_KILL) (Split's size, p.s: 1 -> 0.75 -> 0.5
//     -> 0.25, never below SPLIT_MIN_S), on top of the shove. The size comes back when that player dies / the round restarts (Player.reset).
// The cast is plain data { type: 'katana' (charging) | 'katanaS' (a full charge waiting to land), key, held, hx, hy, ox, oy, ux, uy, delay }, so it saves / loads / rolls back like every other cast.
const katanaPower = held => Math.max(0, Math.min(1, (held - KATANA_MIN_T) / (KATANA_FULL_T - KATANA_MIN_T)));
const katanaLerp = (a, b, t) => a + (b - a) * t;
// The shove fades with distance from the player at the moment of the cut: full strength right at the blade's base, KATANA_PUSH_FAR of it (a nudge) KATANA_PUSH_D away and beyond. A poke reaches KATANA_RANGE, so
// its tip pushes about 57% as hard; a full charge's global line pushes close targets properly and far ones barely at all (the CUT is not affected). Close-up, aggressive use is what controls the ball and the opponent.
const KATANA_PUSH_D = 2 * KATANA_RANGE, KATANA_PUSH_FAR = 0.15;
const katanaFall = d => 1 - (1 - KATANA_PUSH_FAR) * Math.max(0, Math.min(1, d / KATANA_PUSH_D));

// A full-charge cut on one body of p (p itself, or one of its Split copies c): it dies if it is already as small as it gets (KATANA_KILL), else it shrinks.
function katanaCutOrKill(q, body) {
    const kill = KATANA_KILL === 'always' || (KATANA_KILL === 'min' && body.s <= SPLIT_MIN_S + 1e-9);
    if (!kill)
        return katanaCut(q, body);
    if (body === q) { // the active body dies like any other death (a Split copy carries on: see splitSurvive in rules.js)
        q.alive = false;
        q.rope = null;
        q.pending = null;
        q.onBall = false;
    } else
        q.clones.splice(q.clones.indexOf(body), 1);
    return true;
}
// Shrink one body of p (p itself or one of its Split copies c) by KATANA_SHRINK of full size. Returns true if it got smaller.
function katanaCut(p, body) {
    const s = Math.max(SPLIT_MIN_S, body.s - KATANA_SHRINK);
    if (s >= body.s - 1e-9)
        return false;
    const old = body.r;
    body.s = s;
    body.r = splitR(s);
    if (body === p) {
        p.cut = true; // (stepSplit keeps this size even without Split equipped)
        if (p.ground)
            p.y += old - p.r; // keep your feet where they were
    }
    return true;
}

// The cut itself: everything within the blade's width of the segment (ox, oy) -> + (ux, uy) * len. Nothing happens in the AI's planning copies.
function katanaFire(p, ox, oy, ux, uy, full, pow) {
    if (p.sim)
        return;
    const len = full ? KATANA_GLOBAL : KATANA_RANGE, ex = ox + ux * len, ey = oy + uy * len;
    const hw = full ? KATANA_FULL_W : KATANA_W, touches = (x, y, r) => distToSeg(x, y, ox, oy, ex, ey) < r + hw;
    const hits = [];
    const push = (b, v, cancel) => { // a shove along the blade: the part of the speed going against it is cancelled first (by `cancel`). Both fade with the distance from where you cut (katanaFall)
        const f = katanaFall(Math.hypot(b.x - ox, b.y - oy)), vn = b.vx * ux + b.vy * uy;
        if (vn < 0) { b.vx -= vn * ux * cancel * f; b.vy -= vn * uy * cancel * f; }
        b.vx += ux * v * f;
        b.vy += uy * v * f;
    };
    const bv = katanaLerp(KATANA_BALL_V_MIN, KATANA_BALL_V_MAX, pow), pv = katanaLerp(KATANA_PLAYER_V_MIN, KATANA_PLAYER_V_MAX, pow);
    if (touches(ball.x, ball.y, ball.r)) {
        push(ball, bv, pow);
        liftBallCap(ball, Math.hypot(ball.vx, ball.vy));
        ball.pull = { t: MARIONETTE_FX, ux, uy, col: p.color };
        hits.push({ x: ball.x, y: ball.y, r: ball.r });
    }
    for (const d of decoys)
        if (d.team !== p.team && touches(d.x, d.y, d.r)) {
            push(d, bv, pow);
            hits.push({ x: d.x, y: d.y, r: d.r });
        }
    for (const q of players) {
        if (q === p || !q.alive)
            continue;
        const safe = q.awakeT > 0 || q.invT > 0; // (Awakened and a fresh respawn: nothing touches you)
        if (touches(q.x, q.y, q.r) && !safe) {
            push(q, pv, 0);
            if (full)
                katanaCutOrKill(q, q);
            hits.push({ x: q.x, y: q.y, r: q.r });
        }
        if (q.clones && !safe)
            for (const c of q.clones.slice())
                if (touches(c.x, c.y, c.r)) {
                    push(c, pv, 0);
                    if (full)
                        katanaCutOrKill(q, c);
                    hits.push({ x: c.x, y: c.y, r: c.r });
                }
    }
    p.katFx = { t: full ? KATANA_FULL_FX : KATANA_FX, t0: full ? KATANA_FULL_FX : KATANA_FX, ox, oy, ux, uy, len, full, pow, hits, hw }; // (a poke's blade is drawn on the player as they move; the full charge stays where it was cut)
}

mixin(Player, {
    // The key is held: charge, and follow the arrows. The LAST direction pointed is kept: you do not have to keep holding it, only point once and let go of the key later. Letting go cuts that way (or, from a full charge,
    // starts the wait); if no direction was ever pointed: cancelled.
    katanaAim(c, k, held) {
        if (!this.alive) {
            this.endCast(c);
            return;
        }
        if (held)
            c.held += DT;
        const ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
        if (ax || ay) {
            c.hx = ax;
            c.hy = ay;
        }
        if (held)
            return;
        if (!(c.hx || c.hy)) { // let go with no direction ever pointed: nothing spent
            this.endCast(c);
            return;
        }
        const m = Math.hypot(c.hx, c.hy), ux = c.hx / m, uy = c.hy / m, pow = katanaPower(c.held);
        if (c.held >= KATANA_FULL_T) { // full charge: the line is fixed now and lands after the delay
            Object.assign(c, { type: 'katanaS', ox: this.x, oy: this.y, ux, uy, delay: KATANA_DELAY, pow: 1 });
            return;
        }
        katanaFire(this, this.x, this.y, ux, uy, false, pow);
        this.cd.katana = katanaLerp(KATANA_COOLDOWN_MIN, KATANA_COOLDOWN_MAX, pow);
        this.endCast(c);
    },
    katanaWait(c) { // a full charge on its way: lands when the delay is up (nothing if its owner died meanwhile)
        if (!this.alive) {
            this.endCast(c);
            return;
        }
        if ((c.delay -= DT) > 0)
            return;
        katanaFire(this, c.ox, c.oy, c.ux, c.uy, true, 1);
        this.cd.katana = KATANA_COOLDOWN_MAX;
        this.endCast(c);
    },
});
