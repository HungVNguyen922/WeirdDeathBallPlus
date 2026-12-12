// PHYSICS - Player teleport: the TELEPORT special, an aimed teleport. Never draws (see render/teleport.js).
// Adds methods to Player (see mixin() in player.js); load after player.js (and after constants.js for W, FLOOR_Y, DT, NETX, PORTAL_*), before game/rules.js.
//
// HOW IT PLAYS: HOLD the special. The player freezes in place (no gravity, no steering; the speed you had is remembered) and a cursor wearing their skin appears on top of them. The arrow keys fly the
// cursor around (TELEPORT_CURSOR_V, eased by TELEPORT_STEER so it glides rather than snaps). RELEASE the special and the player is teleported to the cursor and carries on with the speed they had
// when they pressed: position changes, velocity does not (like Warp, but aimed). The cooldown (TELEPORT_COOLDOWN) starts at the teleport. Holding for TELEPORT_AIM_T s teleports by itself. Letting
// go with the cursor less than TELEPORT_MIN_DIST from where you stand is a free cancel (nothing spent, your speed is simply handed back).
//
// The cursor is kept inside the arena. It can fly over the net, walls and ledges (you land where it is, and the normal collision rules sort out the rest). Grapple and weight keep working while
// you aim; the rope stays on its pivot (or ball) and the usual leash rules apply from the new spot, as with Warp.
//
// PORTALS: if the cursor's centre goes into a portal disc it comes out of the partner portal (same exit as portalPass gives a body), so you can aim THROUGH portals. A portal that moves you while
// you aim (portalPass calls telePortal), a swap, a warp or taking over a Split copy (they call teleBreak) cancels the aim and hands your speed back. A stun cancels it too.
//
// STATE (this.tele, plain data so saveState / rollback copy it): null, or
//   { ph: 'plan', key, ox, oy, cx, cy, cvx, cvy, vx, vy, t, lock }   anchor, cursor and its velocity, the speed to hand back, seconds held, the portal the cursor just left
// ('ph' is always 'plan': other files test it to know the arrows are in use.)
mixin(Player, {
    // The special key went down: start aiming if allowed. Returns true if it did something.
    telePress(key) {
        if (this.tele || this.sim || this.stunT > 0 || this.cd.teleport > 0 || aimingCastRunning(this))
            return false;
        this.tele = { ph: 'plan', key, ox: this.x, oy: this.y, cx: this.x, cy: this.y, cvx: 0, cvy: 0, vx: this.vx, vy: this.vy, t: 0, lock: this.pLock || 0 };
        this.vx = this.vy = 0;
        return true;
    },
    // Stop aiming without teleporting: hand the speed back. (A teleport that took us off the anchor: swap, warp, a portal, a Split copy.)
    teleBreak() {
        const d = this.tele;
        if (!d)
            return;
        this.tele = null;
        this.vx = d.vx;
        this.vy = d.vy;
    },
    telePortal() { this.teleBreak(); }, // portalPass is carrying us somewhere we did not aim for
    // Start of the tick's body physics: nothing moves while aiming.
    teleBegin() {
        if (this.tele)
            this.vx = this.vy = 0;
    },
    // After the velocity physics, before the body is moved: fly the cursor, and teleport when the key is let go (or time runs out).
    teleStep() {
        const d = this.tele;
        if (!d)
            return;
        const k = this.keys;
        if (this.stunT > 0) {
            this.teleBreak();
            return;
        }
        d.t += DT;
        let ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
        if (ax && ay) { ax *= Math.SQRT1_2; ay *= Math.SQRT1_2; }
        const r = this.r, lo = r, hiX = W - r, hiY = FLOOR_Y - r;
        const e = Math.min(1, TELEPORT_STEER * DT); // the cursor has weight: its velocity EASES toward what the arrows ask for
        d.cvx += (ax * TELEPORT_CURSOR_V - d.cvx) * e;
        d.cvy += (ay * TELEPORT_CURSOR_V - d.cvy) * e;
        d.cx += d.cvx * DT;
        d.cy += d.cvy * DT;
        if (d.cx < lo || d.cx > hiX) { d.cx = Math.max(lo, Math.min(hiX, d.cx)); d.cvx = 0; } // (the walls stop the cursor, they do not bounce it)
        if (d.cy < lo || d.cy > hiY) { d.cy = Math.max(lo, Math.min(hiY, d.cy)); d.cvy = 0; }
        if (d.lock) {
            const q = portals.find(o => o.id === d.lock);
            if (!q || Math.hypot(d.cx - q.x, d.cy - q.y) > PORTAL_R + 2)
                d.lock = 0;
        }
        if (portals.length >= 2)
            for (const A of portals) {
                if (d.lock === A.id || Math.hypot(d.cx - A.x, d.cy - A.y) >= PORTAL_R)
                    continue;
                const B = partnerOf(A);
                if (!B)
                    continue;
                const gap = PORTAL_R + r + PORTAL_EXIT_GAP; // the cursor goes through like a body would: out of the partner, just clear of its disc
                d.cx = Math.max(lo, Math.min(hiX, B.x + Math.cos(B.ang) * gap));
                d.cy = Math.max(lo, Math.min(hiY, B.y + Math.sin(B.ang) * gap));
                d.lock = B.id; // (it is ignored by that portal until it has left the disc, so nothing ping-pongs)
                break;
            }
        if (!k[d.key] || d.t >= TELEPORT_AIM_T)
            this.teleGo(d);
    },
    // Aiming is over: teleport to the cursor (position only: the speed from the press comes back unchanged), or cancel if the cursor is hardly anywhere.
    teleGo(d) {
        this.teleBreak(); // (clears the state and hands the speed back)
        if (Math.hypot(d.cx - d.ox, d.cy - d.oy) < TELEPORT_MIN_DIST)
            return;
        this.warpFx = { t: WARP_FX, ax: d.ox, ay: d.oy, bx: d.cx, by: d.cy }; // the same rings Warp leaves, at both ends
        this.x = d.cx;
        this.y = d.cy;
        this.netSide = this.x < NETX ? 0 : 1; // like Warp: the net guard in Player.step must know which side we are on now
        this.cd.teleport = TELEPORT_COOLDOWN;
    },
    // After the body has been moved and collided: still frozen on the anchor.
    teleSnap() {
        const d = this.tele;
        if (!d)
            return;
        this.x = d.ox; this.y = d.oy; this.vx = this.vy = 0;
        this.netSide = this.x < NETX ? 0 : 1;
    },
});
