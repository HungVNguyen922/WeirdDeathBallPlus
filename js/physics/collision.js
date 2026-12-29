const SFX_HIT_MIN = 110;             // u/s: a body hitting the terrain slower than this makes no sound (audio only: see events.onHit)
function sfxHit(c, kind, speed) { // tell the sound system a player / the death ball / a decoy struck a surface: kind 'floor' | 'ceiling' | 'wall' | 'veil'. (The AI's planning copies are not the real thing.)
    if (speed > SFX_HIT_MIN && !c.sim && (c === ball || c.decoy || c instanceof Player))
        events.onHit(c, kind, speed);
}
// PHYSICS - collision: circle-vs-segment terrain contact, circle-vs-circle bodies, rolling friction,
// and the two bouncy things (hatchet pads and plinko pegs).
function nearestOnSeg(sg, x, y) {
    const ex = sg[2] - sg[0], ey = sg[3] - sg[1];
    const t = Math.max(0, Math.min(1, ((x - sg[0]) * ex + (y - sg[1]) * ey) / (ex * ex + ey * ey)));
    return { x: sg[0] + ex * t, y: sg[1] + ey * t };
}
// Rolling contact: friction couples spin and velocity (topspin/backspin). Unit mass, disc inertia.
function roll(c, nx, ny) {
    const tx = ny, ty = -nx, slip = c.vx * tx + c.vy * ty + c.w * c.r;
    const jt = -slip / 3 * 0.25;
    c.vx += jt * tx;
    c.vy += jt * ty;
    c.w += 2 * jt / c.r;
}
// Push a circle out of the slopes (no bounce unless e > 0). Returns true if resting on an up-facing surface.
// vo = speed of the floor frame the circle is in (0 for fixed geometry); c.hit records the real-world speed it struck an up-facing surface at.
function collideTerrain(c, e, vo = 0, list = SEGS, t = 0) {
    let onGround = false;
    // When two or more surfaces overlap the circle at once (a ball dropped into the notch between the two middle peaks), the DEEPEST one is solved first, so the result does not depend on
    // the order the list happens to be in (it used to always shove the ball towards the right-hand peak).
    let order = list;
    if (list.length > 1) {
        const hit = [];
        for (const sg of list) {
            const q = nearestOnSeg(sg, c.x, c.y), d0 = Math.hypot(c.x - q.x, c.y - q.y);
            if (d0 < c.r + t)
                hit.push([d0, sg]);
        }
        if (hit.length > 1)
            hit.sort((a, b) => a[0] - b[0]);
        order = hit.map(h => h[1]);
    }
    for (const sg of order) {
        const p = nearestOnSeg(sg, c.x, c.y), dx = c.x - p.x, dy = c.y - p.y, d = Math.hypot(dx, dy), R = c.r + t;
        if (d >= R || d === 0)
            continue;
        const nx = dx / d, ny = dy / d;
        c.x = p.x + nx * R;
        c.y = p.y + ny * R;
        const vn = c.vx * nx + c.vy * ny;
        if (vn < 0 && c.tryParry && c.tryParry(p.x, p.y, nx, ny, -(vn + vo * ny))) { // PARRY (player-collide.js): thrown off the surface as though it was never touched: no landing, no ground
            const out = Math.max(-vn * PARRY_E, PARRY_OUT_V) * (c.parryMul || 1);
            c.vx += (out - vn) * nx;
            c.vy += (out - vn) * ny;
            continue;
        }
        if (vn < 0) {
            sfxHit(c, ny < -0.5 ? 'floor' : ny > 0.5 ? 'ceiling' : 'wall', -vn);
            if (ny < -0.5)
                c.hit = Math.max(c.hit || 0, -(vn + vo * ny));
            if (sg.wall && c.wallHit !== undefined)
                c.wallHit |= c.x < NETX ? 1 : 2; // (a ball struck a goal wall: see counterCatch)
            if (sg.wall && STG.bouncy) // BOUNCY stage: the walls throw things back like the hatchet does
                wallBounce(c, nx, ny, vn);
            else {
                c.vx -= (1 + e) * vn * nx;
                c.vy -= (1 + e) * vn * ny;
            }
        }
        if (c.w !== undefined)
            roll(c, nx, ny);
        if (ny < -0.5)
            onGround = true;
    }
    return onGround;
}
// BOUNCY stage: a wall or the ceiling returns what hits it with the hatchet's gain (PAD_E x the speed it came in at, at most BOUNCY_MAX), along the surface normal (nx, ny); vn < 0 is the speed into it.
// Balls also get the hatchet's temporary speed-cap boost (like pegBounce) so the throw is not clipped. Players use it for the ceiling and the side walls (player-collide.js).
function wallBounce(c, nx, ny, vn) {
    const out = Math.min(c.capT === undefined ? BOUNCY_MAX : Math.max(BOUNCY_MAX, -vn), -vn * PAD_E); // (a fast ball is not slowed)
    c.vx += (out - vn) * nx;
    c.vy += (out - vn) * ny;
    if (c.boost !== undefined)
        c.boost = 1;
}
const groundBrake = () => (STG.ice ? ICE_BRAKE : GROUND_BRAKE); // ground friction: Ice makes every platform slippery
// Is (x, y) inside the convex polygon? (either winding)
function inConvex(poly, x, y) {
    let pos = false, neg = false;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], cr = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
        if (cr > 0) pos = true;
        else if (cr < 0) neg = true;
        if (pos && neg) return false;
    }
    return true;
}
// A circle whose centre is inside a solid (see SOLIDS in terrain.js) is lifted out along the surface normal to just inside touching distance, so the normal terrain / hatchet
// collisions that run right after treat it as a hit (bounce, roll) rather than finding it on the wrong side. Positions only: velocity is left to those.
function rescueSolids(c) {
    for (const s of SOLIDS)
        if (inConvex(s.poly, c.x, c.y)) {
            const sd = (c.x - s.e[0]) * s.nx + (c.y - s.e[1]) * s.ny, k = c.r - 0.5 - sd; // sd < 0: how far behind the surface it is
            c.x += s.nx * k;
            c.y += s.ny * k;
        }
}
// Hatchet: a ball that touches it leaves along the pad's normal (up and out) with PAD_E x its speed (at least PAD_KICK, at most PAD_MAX).
function padBounce(c) {
    for (let i = 0; i < PADS.length; i++) {
        const sg = PADS[i], q = nearestOnSeg(sg, c.x, c.y), dx = c.x - q.x, dy = c.y - q.y, d = Math.hypot(dx, dy);
        if (d >= c.r || d === 0)
            continue;
        const nx = dx / d, ny = dy / d;
        c.x = q.x + nx * c.r;
        c.y = q.y + ny * c.r;
        const vn = c.vx * nx + c.vy * ny;
        if (vn >= 0)
            continue;
                const tx = c.vx - vn * nx, ty = c.vy - vn * ny; // the part of the velocity along the plate is kept, so the ball leaves on the mirror image of its path
        const nOut = Math.max(HATCHET_EXIT_N, -vn * HATCHET_NORMAL_E);
        let vx = tx + nOut * nx, vy = ty + nOut * ny;
        const gain = 1 + (HATCHET_BOOST - 1) * Math.min(1, -vn / HATCHET_BOOST_V); // power: the WHOLE velocity is scaled, so the direction is unchanged
        vx *= gain;
        vy *= gain;
        // Smooth arc: the ball may not leave rising faster than the room under the goal ceiling allows (it would peak at vy^2 / 2 BALL_G). What that takes off the upward speed is handed to the
        // sideways speed, so the hit keeps all its power but bends along the plate and out, instead of climbing into the roof and being sent straight back.
        const room = c.y - c.r - GOAL_Y0 - HATCHET_CEIL_GAP;
        if (vy < 0 && room > 0) {
            const vyMax = Math.sqrt(2 * BALL_G * room);
            if (-vy > vyMax) {
                const sp0 = Math.hypot(vx, vy), sx = vx < 0 ? -1 : vx > 0 ? 1 : (nx < 0 ? -1 : 1);
                vy = -vyMax;
                vx = sx * Math.sqrt(Math.max(0, sp0 * sp0 - vy * vy));
            }
        }
        const sp = Math.hypot(vx, vy);
        const lim = Math.max(HATCHET_MAX, Math.hypot(c.vx, c.vy)); // a hatchet never slows a ball that arrived faster
        if (sp > lim) {
            vx *= lim / sp;
            vy *= lim / sp;
        }
        const dv = (vx - c.vx) * nx + (vy - c.vy) * ny; // change along the normal: what the tether tug below is based on
        c.vx = vx;
        c.vy = vy;
        for (const p of players) // the tether passes part of that change of direction on to a player leashed to this ball
            if (p.alive && p.onBall && p.tball === c && p.rope && Math.hypot(p.rope.x - p.x, p.rope.y - p.y) >= p.len - PAD_TETHER_SLACK) {
                const tug = Math.min(dv * PAD_TETHER_K, PAD_TETHER_MAX); // a hard hit can never jerk the player more than this
                p.vx += tug * nx;
                p.vy += tug * ny;
            }
        for (const p of players) // a leashed player who holds outward (and up) as the ball hits is carried diagonally out, harder hits carry further
            if (p.alive && p.onBall && p.tball === c && p.keys) {
                const sx = nx < 0 ? -1 : 1;                       // hatchet's outward direction: left pad faces -x, right pad +x
                if (sx > 0 ? p.keys.r : p.keys.l) {
                    const fx = Math.min(dv * HATCHET_FLY_KX, HATCHET_FLY_MAX);
                    p.vx = sx * Math.max(sx * p.vx, 0) + sx * fx;
                    if (p.keys.up) p.vy = Math.min(p.vy, 0) - Math.min(dv * HATCHET_FLY_KY, HATCHET_FLY_MAX);
                }
            }
        padFlash[i] = 1;
        liftBallCap(c, HATCHET_MAX); // the ball may now go up to HATCHET_MAX for a moment (see ballCap in ball.js)
    }
}
// Circle-circle collision with mass and restitution. Returns impact speed (0 if none).
function collide(a, b, ma, mb, e) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
    if (d >= min || d === 0)
        return 0;
    const nx = dx / d, ny = dy / d, pen = min - d, tm = ma + mb;
    a.x -= nx * pen * mb / tm;
    a.y -= ny * pen * mb / tm;
    b.x += nx * pen * ma / tm;
    b.y += ny * pen * ma / tm;
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn >= 0)
        return 0;
    const j = -(1 + e) * vn / (1 / ma + 1 / mb);
    a.vx -= j * nx / ma;
    a.vy -= j * ny / ma;
    b.vx += j * nx / mb;
    b.vy += j * ny / mb;
    return -vn;
}
// Crash shot: player p runs into ball b. They collide elastically (see collide()), so the ball leaves along the line between their centers and the speed it picks up
// depends on how hard and how squarely p hit, like a cue ball hitting an object ball. Hits that push the ball past its speed cap raise the cap briefly (like a hatchet
// hit) so big shots are not clipped. Returns the impact speed (0 if they were not closing).
function crashShot(p, b) {
    const vx0 = b.vx, vy0 = b.vy, hit = collide(p, b, PLAYER_M, b.m || BALL_M, CRASH_E);
    crashPush(p.crashK, b, vx0, vy0);
    const s = Math.hypot(b.vx, b.vy);
    if (s > BALL_VMAX)
        liftBallCap(b, s);
    return hit;
}
// Awakened crash: scale the speed body b just gained from a collision (it was moving at vx0, vy0 before) by the crasher's k, so the push it gets from them is k times as hard.
// k is 1 for everyone who is not awake (nothing changes). Balls and decoys also get the temporary speed-cap boost, so a big hit is not clipped.
function crashPush(k, b, vx0, vy0) {
    if (k === 1)
        return;
    b.vx = vx0 + (b.vx - vx0) * k;
    b.vy = vy0 + (b.vy - vy0) * k;
    if (b.boost !== undefined) {
        const s = Math.hypot(b.vx, b.vy);
        if (s > BALL_VMAX)
            liftBallCap(b, s);
    }
}
// Plinko peg: same bounce as the hatchet. Every contact launches the thing off the peg along the contact normal with PAD_E x its
// speed (at least PAD_KICK, at most PAD_MAX); the ball also gets the hatchet's temporary speed-cap boost. There is no soft-hit case.
function pegBounce(c, q) {
    const dx = c.x - q.x, dy = c.y - q.y, d = Math.hypot(dx, dy);
    if (d >= c.r + q.r || d === 0)
        return false;
    const nx = dx / d, ny = dy / d;
    c.x = q.x + nx * (c.r + q.r);
    c.y = q.y + ny * (c.r + q.r);
    const vn = c.vx * nx + c.vy * ny;
    if (vn >= 0)
        return false;
    const out = Math.min(c.capT === undefined ? PAD_MAX : Math.max(PAD_MAX, -vn), Math.max(PAD_KICK, -vn * PAD_E)); // every contact bounces: no soft-hit threshold, glancing or slow touches launch too
    c.vx += (out - vn) * nx;
    c.vy += (out - vn) * ny;
    q.flash = 1;
    q.nx = nx; q.ny = ny; q.hits = (q.hits | 0) + 1; // for the renderer: which way the hit came from (peg -> thing that hit it), and a counter so each hit's sparks look different
    if (c.boost !== undefined)
        c.boost = 1;
    return true;
}
