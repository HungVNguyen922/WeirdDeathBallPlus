// PHYSICS - Player dancer: the DANCER special (draw a path with a cursor, then ride it). Never draws (see render/dancer.js).
// Adds methods to Player (see mixin() in player.js); load after player.js (and after constants.js for W, FLOOR_Y, DT, NETX, PORTAL_*), before game/rules.js.
//
// HOW IT PLAYS: HOLD the special. The player freezes in place (no gravity, no steering) and a cursor wearing their skin appears on top of them. The arrow keys fly the cursor around
// (DANCE_CURSOR_V), and the route it takes is recorded. RELEASE the special and the player rides that route from the start, at DANCE_V u/s. Pressing the special again mid-dance cancels
// the rest of it. The cooldown (DANCER_COOLDOWN) starts when the dance ends, however it ends. A release with (almost) nothing drawn is a free cancel.
//
// THE PATH IS ABSOLUTE: the body is put on the route every tick (danceSnap), so nothing can knock you off it, and the walls / floor / net / ledges do not stop you. The cursor itself is kept
// inside the arena, so the path is too. Everything else still works as normal: grapple and weight run their usual physics, and the DEATH BALL still kills you.
//
// MOMENTUM: before the grapple / weight / kick physics run each tick the body's velocity is set to "dance speed x the path's direction" (danceBegin). Afterwards the part of the velocity
// that points along the path becomes the new dance speed (danceStep, clamped to DANCE_VMIN..DANCE_VMAX), and the part across the path is thrown away. So a rope that pulls you along the
// route, a weighted kick, a dash from the other slot... speed the dance up, and one that pulls you backwards slows it. The boost relaxes back to DANCE_V (DANCE_RELAX). When the route ends
// you leave it with that speed along its last direction.
//
// PORTALS: if the cursor's centre goes into a portal disc it comes out of the partner portal, exactly where a body would (same exit gap), and the route records the jump. When you ride the
// route, stepPortals() carries you through that same portal (portalPass calls dancePortal): if it is the portal the route jumps through, you stay on the route; any OTHER portal pass breaks
// the dance. A swap or a warp also breaks it (doSwap / warpPress call danceBreak). A broken dance just ends and you keep your speed. A stun cancels a dance you are still drawing; it
// does not stop one you are riding.
//
// STATE (this.dance, plain data so saveState / rollback copy it): null, or
//   { ph: 'plan', key, ox, oy, cx, cy, p, j, len, t, lock, full }   drawing: anchor, cursor, the route so far, portal jumps, its length, seconds spent, portal the cursor just left
//   { ph: 'run', p, j, cum, i, s, v, tx, ty, px, py, await }         riding: route, cumulative length per node, segment, distance along it, speed, direction, where we put the body, waiting at a portal
// p is flat: x0, y0, f0, x1, y1, f1... (f = 1: this node is where a portal jump ARRIVES; the segment into it has no length). j is flat: node index of each arrival, entry portal id, exit portal id.
mixin(Player, {
    // The special key went down. Riding: cancel. Otherwise start drawing if allowed. Returns true if it did something.
    dancePress(key) {
        if (this.dance && this.dance.ph === 'run') {
            this.danceEnd('cancel');
            return true;
        }
        if (this.dance || this.sim || this.stunT > 0 || this.cd.dancer > 0 || aimingCastRunning(this))
            return false;
        this.dance = { ph: 'plan', key, ox: this.x, oy: this.y, cx: this.x, cy: this.y, p: [this.x, this.y, 0], j: [], len: 0, t: 0, lock: this.pLock || 0, full: false };
        this.vx = this.vy = 0;
        return true;
    },
    // The dance is over (why: 'done', 'cancel' or 'break'; a dance that never left the ground, ph 'plan', costs nothing). The velocity is whatever it is: the route's speed and direction.
    danceEnd() {
        const d = this.dance;
        this.dance = null;
        if (d && d.ph === 'run')
            this.cd.dancer = DANCER_COOLDOWN;
    },
    danceBreak() { // a swap, a warp or a wrong portal moved us off the route
        if (this.dance)
            this.danceEnd();
    },
    // Direction of the route at segment d.i (the last real segment if we are waiting at a portal or at the end).
    danceDir(d) {
        const n = d.p.length / 3;
        for (let i = d.i; i < n - 1; i++) { // forward: the next segment that is not a jump
            if (d.p[3 * (i + 1) + 2])
                break;
            const dx = d.p[3 * (i + 1)] - d.p[3 * i], dy = d.p[3 * (i + 1) + 1] - d.p[3 * i + 1], m = Math.hypot(dx, dy);
            if (m > 1e-6) { d.tx = dx / m; d.ty = dy / m; return; }
        }
        for (let i = d.i; i > 0; i--) { // backward: the last real one behind us
            if (d.p[3 * i + 2])
                break;
            const dx = d.p[3 * i] - d.p[3 * (i - 1)], dy = d.p[3 * i + 1] - d.p[3 * (i - 1) + 1], m = Math.hypot(dx, dy);
            if (m > 1e-6) { d.tx = dx / m; d.ty = dy / m; return; }
        }
    },
    // Start of the tick's body physics: hand the grapple / weight code the dance's velocity (or nothing while drawing).
    danceBegin() {
        const d = this.dance;
        if (!d)
            return;
        if (d.ph === 'plan')
            this.vx = this.vy = 0;
        else {
            this.vx = d.v * d.tx;
            this.vy = d.v * d.ty;
        }
    },
    // After the velocity physics, before the body is moved: draw (plan) or advance along the route (run). Leaves the velocity that lands the body on the route's next point.
    danceStep() {
        const d = this.dance;
        if (!d)
            return;
        if (d.ph === 'plan')
            return this.danceDraw(d);
        if (d.await) { // we reached the point where the route jumps through a portal and the portal did not take us
            this.danceEnd();
            return;
        }
        d.v = Math.max(DANCE_VMIN, Math.min(DANCE_VMAX, this.vx * d.tx + this.vy * d.ty)); // the momentum along the route (what the rope / kicks added)
        d.v += (DANCE_V - d.v) * Math.min(1, DANCE_RELAX * DT);
        d.s += d.v * DT;
        const n = d.p.length / 3, last = d.cum[n - 1];
        while (d.i + 1 < n && d.cum[d.i + 1] <= d.s) {
            if (d.p[3 * (d.i + 1) + 2]) { // the next node is a portal arrival: stand at the entry and wait for stepPortals to carry us
                d.s = d.cum[d.i];
                d.await = true;
                break;
            }
            d.i++;
        }
        this.danceDir(d);
        let tx, ty;
        if (d.await || d.i >= n - 1 || d.s >= last) { // at a portal entry, or the end of the route
            tx = d.p[3 * d.i];
            ty = d.p[3 * d.i + 1];
            if (!d.await) { // finished: leave with the dance's speed along the last direction
                this.x = tx;
                this.y = ty;
                this.vx = d.v * d.tx;
                this.vy = d.v * d.ty;
                this.danceEnd();
                return;
            }
        } else {
            const a = d.cum[d.i], b = d.cum[d.i + 1], u = b > a ? (d.s - a) / (b - a) : 1;
            tx = d.p[3 * d.i] + (d.p[3 * (d.i + 1)] - d.p[3 * d.i]) * u;
            ty = d.p[3 * d.i + 1] + (d.p[3 * (d.i + 1) + 1] - d.p[3 * d.i + 1]) * u;
        }
        d.px = tx;
        d.py = ty;
        this.vx = (tx - this.x) / DT; // lands exactly on the route when stepCollide integrates
        this.vy = (ty - this.y) / DT;
    },
    // Drawing: fly the cursor, lay route points, jump through portals, and go when the key is let go (or time / length runs out).
    danceDraw(d) {
        const k = this.keys;
        if (this.stunT > 0) {
            this.dance = null;
            return;
        }
        d.t += DT;
        let ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
        if (ax && ay) { ax *= Math.SQRT1_2; ay *= Math.SQRT1_2; }
        const r = this.r, lo = r, hiX = W - r, hiY = FLOOR_Y - r;
        if (!d.full) {
            d.cx = Math.max(lo, Math.min(hiX, d.cx + ax * DANCE_CURSOR_V * DT));
            d.cy = Math.max(lo, Math.min(hiY, d.cy + ay * DANCE_CURSOR_V * DT));
            if (d.lock) {
                const q = portals.find(o => o.id === d.lock);
                if (!q || Math.hypot(d.cx - q.x, d.cy - q.y) > PORTAL_R + 2)
                    d.lock = 0;
            }
            let jumped = false;
            if (portals.length >= 2)
                for (const A of portals) {
                    if (d.lock === A.id || Math.hypot(d.cx - A.x, d.cy - A.y) >= PORTAL_R)
                        continue;
                    const B = partnerOf(A);
                    if (!B)
                        continue;
                    this.danceNode(d, d.cx, d.cy, 0); // the point where the cursor went in
                    const gap = PORTAL_R + r + PORTAL_EXIT_GAP;
                    const ex = Math.max(lo, Math.min(hiX, B.x + Math.cos(B.ang) * gap)), ey = Math.max(lo, Math.min(hiY, B.y + Math.sin(B.ang) * gap)); // (the same exit as portalPass, kept inside the arena)
                    d.p.push(ex, ey, 1);
                    d.j.push(d.p.length / 3 - 1, A.id, B.id);
                    d.cx = ex;
                    d.cy = ey;
                    d.lock = B.id;
                    jumped = true;
                    break;
                }
            if (!jumped) {
                const n = d.p.length / 3, dist = Math.hypot(d.cx - d.p[3 * n - 3], d.cy - d.p[3 * n - 2]);
                if (dist >= DANCE_SAMPLE)
                    this.danceNode(d, d.cx, d.cy, 0);
            }
            if (d.len >= DANCE_MAX_LEN || d.p.length / 3 >= DANCE_MAX_NODES)
                d.full = true;
        }
        if (!k[d.key] || d.t >= DANCE_PLAN_T || d.full)
            this.danceLaunch(d);
    },
    danceNode(d, x, y, f) { // add a route point, counting the length
        const n = d.p.length / 3;
        if (!f)
            d.len += Math.hypot(x - d.p[3 * n - 3], y - d.p[3 * n - 2]);
        d.p.push(x, y, f);
    },
    // Drawing is over: finish the route at the cursor and start riding it (or cancel if there is nothing to ride).
    danceLaunch(d) {
        const n = d.p.length / 3;
        if (Math.hypot(d.cx - d.p[3 * n - 3], d.cy - d.p[3 * n - 2]) > 1)
            this.danceNode(d, d.cx, d.cy, 0);
        if (d.len < DANCE_MIN_LEN && !d.j.length) {
            this.dance = null;
            return;
        }
        const m = d.p.length / 3, cum = [0];
        for (let i = 1; i < m; i++)
            cum.push(cum[i - 1] + (d.p[3 * i + 2] ? 0 : Math.hypot(d.p[3 * i] - d.p[3 * i - 3], d.p[3 * i + 1] - d.p[3 * i - 2])));
        this.dance = { ph: 'run', p: d.p, j: d.j, cum, i: 0, s: 0, v: DANCE_V, tx: 0, ty: -1, px: this.x, py: this.y, await: false };
        this.danceDir(this.dance);
    },
    // portalPass is carrying us from portal A to portal B: fine if the route jumps there next, otherwise the dance breaks.
    dancePortal(A, B) {
        const d = this.dance;
        if (!d)
            return;
        if (d.ph === 'run')
            for (let q = 0; q < d.j.length; q += 3)
                if (d.j[q] > d.i) {
                    if (d.j[q + 1] === A.id && d.j[q + 2] === B.id) {
                        d.i = d.j[q];
                        d.s = d.cum[d.i];
                        d.await = false;
                        this.danceDir(d);
                        return;
                    }
                    break; // the next jump is a different portal
                }
        this.danceEnd();
    },
    // After the body has been moved and collided: put it back on the route (the walls, ledges, net, bumps and kicks cannot move it off) and keep the dance's velocity.
    danceSnap() {
        const d = this.dance;
        if (!d)
            return;
        if (d.ph === 'plan') {
            this.x = d.ox; this.y = d.oy; this.vx = this.vy = 0;
        } else {
            this.x = d.px; this.y = d.py; this.vx = d.v * d.tx; this.vy = d.v * d.ty;
        }
        this.netSide = this.x < NETX ? 0 : 1; // crossing the net is allowed: tell the net guard which side we are on
    },
});
