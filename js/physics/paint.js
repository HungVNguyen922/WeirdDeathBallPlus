// PHYSICS - PAINT: the special that draws walls with a brush. Never draws (see render/paint.js). Tuning numbers: special-constants.js (PAINT_*).
// Load order: after statics.js, player-casts.js and thorns.js, before game/rules.js.
//
// HOW IT PLAYS
//   Hold the special key. A brush appears on you and follows the ARROW KEYS, swinging round in curves (its velocity eases toward where you point, so it never turns on the spot). Hold WEIGHT at any
//   moment for a faster brush. A line of ink is drawn from you to the brush; the tank (PAINT_INK, a length) drains only while the brush moves, and the bar over your head shows what is left.
//   You stand perfectly still while you paint (no running, jumping, gravity or grapple pull: see Player.step), and the other special's key is locked.
//   LET GO (or run dry, or hold for PAINT_MAX_T): the stroke is smoothed and SEALED. A slight blast goes off along it (paintBlast, pushing things off the spot), and PAINT_FORM_T later it hardens into a
//   wall that lasts PAINT_LIFE s. A wall is solid for players, the death ball and decoys (like a stuck arrow: see paintCollide, called wherever stuckSegs is). A body that hits it faster than
//   PAINT_BREAK_V breaks it, and it goes off with the same slight blast where it was hit.
//   PAUSE the brush (under PAINT_POOL_V) and the ink pools there: a blot that swells the longer you wait (looks only; it is stored as `pools` [[x, y, seconds], ...]).
//   A new stroke replaces your previous one. The cooldown starts at the release, and a short stroke recharges sooner. A tap (too short to make a wall) is free.
//
// A wall is a STATIC of type 'paint' (statics.js), so it is saved, rolled back and cleared at round end for free. Its data: pts (the smoothed centre line, [[x, y], ...]), form (s of wet ink left),
// age, brk ({x, y}: where it was hit), fade (s left of the splash once broken). The cast itself (while you paint) is a plain cast on the player: { type: 'paint', cx, cy, cvx, cvy, ink, len, held, pts }.

const PAINT_R_ROUND = v => Math.round(v * 10) / 10;

// ---- the cast: the brush ----
mixin(Player, {
    // The brush, every tick while the key is held (called from stepCast in player-casts.js).
    paintStep(c, k, held) {
        c.held += DT;
        if (!this.alive) { // dead: the ink is lost
            this.endCast(c);
            return;
        }
        const ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0), m = Math.hypot(ax, ay), sp = k.x ? PAINT_CURSOR_FAST : PAINT_CURSOR_V;
        const a = Math.min(1, PAINT_TURN * DT); // the velocity eases toward the arrows: a turn is a curve, never a corner
        c.cvx += ((m ? ax / m * sp : 0) - c.cvx) * a;
        c.cvy += ((m ? ay / m * sp : 0) - c.cvy) * a;
        let nx = c.cx + c.cvx * DT, ny = c.cy + c.cvy * DT;
        nx = Math.max(2, Math.min(W - 2, nx)); // (the brush stays in the arena: between the goal veils, above the floor)
        ny = Math.max(2, Math.min(FLOOR_Y - 2, ny));
        let d = Math.hypot(nx - c.cx, ny - c.cy);
        if (d > c.ink) { // not enough ink for the whole step: go as far as it reaches
            const f = d > 0 ? c.ink / d : 0;
            nx = c.cx + (nx - c.cx) * f;
            ny = c.cy + (ny - c.cy) * f;
            d = c.ink;
        }
        c.ink -= d;
        c.len += d;
        c.cx = nx;
        c.cy = ny;
        if (Math.hypot(c.cvx, c.cvy) < PAINT_POOL_V) { // paused: the ink pools under the brush, a bigger blot the longer it waits
            if (!c.pausing) {
                c.pausing = true;
                c.pools.push([PAINT_R_ROUND(c.cx), PAINT_R_ROUND(c.cy), 0]);
            }
            const q = c.pools[c.pools.length - 1];
            q[2] = Math.min(PAINT_POOL_MAX, q[2] + DT);
        } else
            c.pausing = false;
        const last = c.pts[c.pts.length - 1];
        if (Math.hypot(c.cx - last[0], c.cy - last[1]) >= PAINT_STEP)
            c.pts.push([PAINT_R_ROUND(c.cx), PAINT_R_ROUND(c.cy)]);
        if (!held || this.stunT > 0 || c.ink <= 0.01 || c.held >= PAINT_MAX_T) { // let go, hit, dry or held too long: seal it
            this.endCast(c);
            paintSeal(this, c);
        }
    },
});

// Where the wall starts: skip the part of the line inside (or touching) the painter's own body, so the ink begins at their edge.
function paintTrim(pts, p) {
    const gap = p.r + PAINT_HALF_W + PAINT_START_GAP;
    let i = 0;
    while (i < pts.length - 1 && Math.hypot(pts[i][0] - p.x, pts[i][1] - p.y) < gap)
        i++;
    return pts.slice(i);
}
const paintLength = pts => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };
function paintSmooth(pts) { // Chaikin's corner cutting, twice: the stroke is already curved, this takes the last of the kinks out (and the ends stay put)
    let P = pts;
    for (let pass = 0; pass < 2; pass++) {
        if (P.length < 3)
            break;
        const Q = [P[0]];
        for (let i = 0; i < P.length - 1; i++) {
            const a = P[i], b = P[i + 1];
            Q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
        }
        Q.push(P[P.length - 1]);
        P = Q;
    }
    return P.map(q => [PAINT_R_ROUND(q[0]), PAINT_R_ROUND(q[1])]);
}
function paintBlastPoints(pts) { // the points along a stroke where the release blast goes off (and where the renderer draws its rings): the start, every PAINT_BLAST_GAP, the end
    const out = [pts[0]];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
        acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (acc >= PAINT_BLAST_GAP) {
            out.push(pts[i]);
            acc = 0;
        }
    }
    if (acc > PAINT_BLAST_GAP * 0.35 || out.length < 2)
        out.push(pts[pts.length - 1]);
    return out;
}

// The slight explosion: a radial nudge on every living player, the death ball and decoys near (x, y). power scales the kick.
function paintBlast(owner, x, y, power = 1, size = 1) { // size: the blast's reach as a multiple of PAINT_BLAST_R (skill tree: paintReach)
    const hit = q => {
        const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy), reach = PAINT_BLAST_R * size + (q.r || 0);
        if (d >= reach)
            return;
        const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, f = 1 - d / reach;
        const kick = (PAINT_KICK_MIN + (PAINT_KICK_MAX - PAINT_KICK_MIN) * f) * power;
        q.vx += nx * kick;
        q.vy += ny * kick;
    };
    hit(ball);
    for (const q of players)
        if (q.alive)
            hit(q);
    for (const d of decoys)
        if (!d.dead)
            hit(d);
}

// The skill-tree numbers of a painter (Ascent / Ascend): the ink in the tank, how hard a hit must be to break the wall, how long it lasts, and the blast's kick and reach.
function paintDims(p) {
    const fx = perkFx(p);
    return { ink: PAINT_INK * (1 + (fx.paintInk || 0)), brkV: PAINT_BREAK_V * (1 + (fx.paintBreak || 0)), life: PAINT_LIFE + (fx.paintLife || 0), kick: 1 + (fx.paintKick || 0), reach: 1 + (fx.paintReach || 0) };
}
// Release: turn the brush's line into a wall (a static) and set it off.
function paintSeal(p, c) {
    if (p.sim)
        return; // (the AI's planning copies must not leave walls in the real game)
    if (Math.hypot(c.cx - c.pts[c.pts.length - 1][0], c.cy - c.pts[c.pts.length - 1][1]) > 0.5)
        c.pts.push([PAINT_R_ROUND(c.cx), PAINT_R_ROUND(c.cy)]);
    const raw = paintTrim(c.pts, p);
    if (raw.length < 2 || paintLength(raw) < PAINT_MIN_LEN)
        return; // a tap: nothing painted, nothing spent
    const gap = p.r + PAINT_HALF_W + PAINT_START_GAP;
    const pts = paintSmooth(raw), D = paintDims(p), used = 1 - c.ink / (c.ink0 || PAINT_INK), pools = c.pools.filter(q => q[2] >= 0.12 && Math.hypot(q[0] - p.x, q[1] - p.y) > gap); // (the ink pooled under your own body is lost)
    placeStatic('paint', p, pts[0][0], pts[0][1], { pts, pools, form: PAINT_FORM_T, age: 0, echo: !!(p.echo && p.echo.id === 'paint'), life: D.life + PAINT_FORM_T, brkV: D.brkV, kick: D.kick, reach: D.reach });
    for (const q of paintBlastPoints(pts))
        paintBlast(p, q[0], q[1], D.kick, D.reach);
    p.cd.paint = PAINT_COOLDOWN * Math.max(0.4, Math.min(1, used));
}

// ---- the wall ----
STATIC_TYPES.paint = {
    max: 1, // one wall per painter (and one more from an Echo copy): a new stroke replaces the old one
    life: PAINT_LIFE + PAINT_FORM_T,
    fx: PAINT_FORM_T,
    step(s) {
        s.age = (s.age || 0) + DT;
        if (s.form > 0)
            s.form = Math.max(0, s.form - DT);
        if (s.brk && !s.fade) { // somebody hit it too hard: it goes off where it was hit, and splashes away
            s.fade = PAINT_FADE;
            paintBlast(s.owner, s.brk.x, s.brk.y, s.kick || 1, s.reach || 1);
        }
        if (s.fade) {
            s.fade -= DT;
            if (s.fade <= 0)
                s.life = 0;
        }
    },
};
const paintSolidOf = s => s.type === 'paint' && !(s.form > 0) && !s.brk; // hardened and not broken
const paintSegCache = new Map(), paintAll = { refs: [], list: [] };
function paintSegsOf(s) { // the wall's collision segments [x1, y1, x2, y2]; kept per wall until its points change (a rollback gives it a new array)
    let e = paintSegCache.get(s.id);
    if (!e || e.pts !== s.pts) {
        const segs = [];
        for (let i = 0; i < s.pts.length - 1; i++)
            segs.push([s.pts[i][0], s.pts[i][1], s.pts[i + 1][0], s.pts[i + 1][1]]);
        e = { pts: s.pts, segs };
        if (paintSegCache.size > 96)
            paintSegCache.clear();
        paintSegCache.set(s.id, e);
    }
    return e.segs;
}
function paintSolids() { // every hardened wall's segments in one list (rebuilt only when the set of walls changes)
    const refs = [];
    for (const s of statics)
        if (paintSolidOf(s))
            refs.push(paintSegsOf(s));
    let same = paintAll.refs.length === refs.length;
    for (let i = 0; same && i < refs.length; i++)
        same = paintAll.refs[i] === refs[i];
    if (!same) {
        paintAll.refs = refs;
        paintAll.list = [].concat(...refs);
    }
    return paintAll.list;
}
// A circle (player, death ball, decoy) against the walls: marks a wall broken if it arrives too fast, then the normal circle-vs-segments push-out (thickness PAINT_HALF_W). Returns true when the
// circle rests on an up-facing wall, like collideTerrain.
function paintCollide(c) {
    if (!statics.length)
        return false;
    const list = paintSolids();
    if (!list.length)
        return false;
    if (!c.sim)
        for (const s of statics) {
            if (!paintSolidOf(s) || s.age < PAINT_GRACE)
                continue;
            for (const sg of paintSegsOf(s)) {
                const q = nearestOnSeg(sg, c.x, c.y), dx = c.x - q.x, dy = c.y - q.y, d = Math.hypot(dx, dy);
                if (d >= c.r + PAINT_HALF_W || d === 0)
                    continue;
                if (-(c.vx * dx + c.vy * dy) / d > (s.brkV || PAINT_BREAK_V)) { // the closing speed, before the push-out takes it away
                    s.brk = { x: PAINT_R_ROUND(q.x), y: PAINT_R_ROUND(q.y) };
                    break;
                }
            }
        }
    return collideTerrain(c, 0, 0, list, PAINT_HALF_W);
}
