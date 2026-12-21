// PHYSICS - reel: the REEL special. Never draws (the cast ring is in render/casts.js). Adds methods to Player (see mixin() in player.js); load after player-hopper.js.
// Tuning numbers live in constants.js (REEL_*).
//
// HOW IT PLAYS: REEL turns the grapple into a grappling hook. It only works while a rope is out (rope, not a hook still in flight).
//   Press the special key (no weight):   PAY OUT. The rope gets up to REEL_OUT_LEN longer over a fraction of a second and the grappled ball / decoy / block is shoved outward along it,
//                                        so your grapple range grows. On a platform / wall the thing you are hooked to cannot move, so YOU are pushed away from it instead.
//                                        This is what costs the cooldown (REEL_COOLDOWN), and it starts at once.
//   Hold WEIGHT while the special key is held:  REEL IN. The rope shortens and the grappled thing is pulled toward you (on a platform you are pulled toward it).
//                                        It has NO cooldown and can be started or stopped whenever the key is down, even while the pay-out is still going or its cooldown is running:
//                                        pay out, then without letting go press weight and pull. Pressing weight mid-pay-out cuts the rest of the pay-out short and starts the pull.
//   Letting go of the special key, or the grapple ending, ends the cast. Pressing with no rope out does nothing.
//
// SMOOTH PAY-OUT (the old version added all the length and a big radial kick in ONE tick, then the leash slammed the ball to a stop at the new length, which threw away the
// ball's swing). Now the rope pays out at a speed (REEL_OUT_RATE, easing off at the end) and the ball is topped up to move outward at that same speed, so the leash only ever has to
// cancel a tiny sliver per tick. Whatever outward speed the ball still has when the rope stops is then ROTATED into sideways speed around you (REEL_SWIRL for REEL_SWIRL_T s), keeping the
// ball's speed, so a looping ball leaves the pay-out spinning wider but not slower.
//
// The cast (type 'reel') is plain data { rem: length still to pay out, tail: seconds of swirl left, mode: what to draw }, so it saves / loads / rolls back like every other cast.
// ---- PASSIVE: HOOK AN ENEMY ----
// With Reel equipped the grapple can also latch onto an enemy player (instead of the floor or the ball) when they are the nearest thing in reach, with a preference for players (REEL_FOE_BIAS).
// The rope is then a rigid leash between the two of you: it never lets you drift further apart than its length, but it keeps whatever sideways speed you have, so the enemy PENDULUMS
// around you instead of just being dragged. All the usual Reel moves work on them: pay-out flings them outward and swirls them into a wider loop, weight + special reels them in.
// THE VICTIM STEERS: their arrow keys add a push along the arc (the part of the arrow that points along the circle round you), so they can pump the swing, brake it or reverse it,
// and weight makes them heavy, which hauls YOU toward them instead of them toward you. Nothing about it is fatal: the point is to carry them into the death ball, a decoy or an arrow.
// A hook on a player breaks when: you let go, the grapple meter runs out, they die, they go Awakened, or the rope is stretched absurdly far (a portal / warp / swap).
const REEL_FOE_TEAMMATES = true;    // can the hook take teammates too?
const REEL_FOE_BIAS = 0.6;          // x: a player's distance counts this much when the grapple picks its nearest target (< 1 = players win over the floor / ball if they are in reach)
const REEL_FOE_SHARE = 0.8;         // how much of the rope's correction the VICTIM takes (the rest moves you): high = you are the anchor and they swing around you
const REEL_FOE_SHARE_HEAVY = 0.5;   // the same while the victim holds WEIGHT: now you are dragged as much as they are
const REEL_FOE_FIX = 18;            // 1/s: how fast any stretch past the rope's length is closed by moving the bodies (the speed part is cancelled at once)
const REEL_FOE_STEER = 1.3;         // x RUN_ACC: how hard the victim's arrows push them along the arc
const REEL_FOE_VT_MAX = 700;        // u/s: steering will not pump the swing faster than this (it can always brake it)
const REEL_FOE_V = REEL_BALL_V * 0.8;  // reeling in: the speed toward you a hooked player is pulled up to
const REEL_FOE_ACC = REEL_BALL_ACC;    // reeling in: how fast they get there
mixin(Player, {
    // One tick of the rope while hooked on a player (called from stepGrapple instead of the floor / ball tether). Returns nothing; drops the hook when it should break.
    reelFoeStep() {
        const v = allPlayers[this.tp], a = this.rope;
        if (!v || v === this || !v.alive || v.awakeT > 0 || !a || !(this.has('reel') || v.thornT > 0)) { // (without Reel the hook only holds a Thorns player: it lets go when the spikes go)
            this.rope = null;
            this.tp = -1;
            return;
        }
        if (netBetween(this, v)) { // the net came between you (one of you swung across below its gap): the rope cannot pass through it, so it lets go
            this.rope = null;
            this.tp = -1;
            return;
        }
        let dx = v.x - this.x, dy = v.y - this.y, D = Math.hypot(dx, dy) || 1, nx = dx / D, ny = dy / D;
        const Lc = this.len + v.r; // the leash is measured from the hook on their edge, so between the two centres it is that much longer
        if (D > Lc * 3 + 200) { // failsafe: something teleported one of you (portal, warp, swap): the rope snaps
            this.rope = null;
            this.tp = -1;
            return;
        }
        // The victim's say: the part of their arrow keys that points along the circle round you pushes them that way.
        const k = v.keys, ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
        if ((ax || ay) && !v.moveLocked()) {
            const m = Math.hypot(ax, ay), tx = -ny, ty = nx, st = (ax * tx + ay * ty) / m, vt = v.vx * tx + v.vy * ty;
            if (!(st * vt > 0 && Math.abs(vt) > REEL_FOE_VT_MAX)) { // (no cap on braking: pushing against the swing is always allowed)
                const add = st * RUN_ACC * REEL_FOE_STEER * DT;
                v.vx += tx * add;
                v.vy += ty * add;
            }
        }
        // The rigid leash: past its length, cancel the speed that would stretch it (shared between the two of you) and close the stretch itself.
        if (D > Lc) {
            const share = k.x ? REEL_FOE_SHARE_HEAVY : REEL_FOE_SHARE;
            const vr = (v.vx - this.vx) * nx + (v.vy - this.vy) * ny; // > 0: moving apart
            if (vr > 0) {
                v.vx -= nx * vr * share;
                v.vy -= ny * vr * share;
                this.vx += nx * vr * (1 - share);
                this.vy += ny * vr * (1 - share);
            }
            const fix = (D - Lc) * Math.min(1, REEL_FOE_FIX * DT);
            v.x -= nx * fix * share;
            v.y -= ny * fix * share;
            this.x += nx * fix * (1 - share);
            this.y += ny * fix * (1 - share);
            dx = v.x - this.x; dy = v.y - this.y; D = Math.hypot(dx, dy) || 1; nx = dx / D; ny = dy / D;
        }
        a.x = v.x - nx * v.r; // the hook rides on their edge, on the side facing you
        a.y = v.y - ny * v.r;
    },
    // The line the pay-out works along. Ball tethered: the ball moves, relative to you, along you -> ball. Anything else: you move, relative to the hook, along hook -> you.
    reelAxis() {
        const a = this.rope, tb = this.onBall ? this.tball : null, foe = this.tp >= 0 ? allPlayers[this.tp] : null;
        if (foe) { // a hooked player moves like the ball does: relative to you, along you -> them
            const dx = foe.x - this.x, dy = foe.y - this.y, m = Math.hypot(dx, dy) || 1;
            return { body: foe, ux: dx / m, uy: dy / m, rvx: this.vx, rvy: this.vy, ball: true };
        }
        if (tb) {
            const dx = tb.x - this.x, dy = tb.y - this.y, m = Math.hypot(dx, dy) || 1;
            return { body: tb, ux: dx / m, uy: dy / m, rvx: this.vx, rvy: this.vy, ball: true };
        }
        const dx = this.x - a.x, dy = this.y - a.y, m = Math.hypot(dx, dy) || 1;
        return { body: this, ux: dx / m, uy: dy / m, rvx: 0, rvy: 0, ball: false };
    },
    // A press of the special key with a rope out: the cast, or null if there is nothing to do. weightHeld: pressing with weight is a pull-only press (no pay-out, no cooldown).
    reelStart(weightHeld) {
        if (this.sim || !this.rope)
            return null; // (the AI's planning copies do not model it: they must not push the real ball)
        const c = { type: 'reel', t: 1, t0: 1, rem: 0, tail: 0, mode: 0 }; // mode (display only, see render/reel.js): 0 = idle, 1 = paying out, 2 = reeling in
        if (!weightHeld && this.cd.reel <= 0) {
            const a = this.rope, d = Math.hypot(a.x - this.x, a.y - this.y), cap = playerReach(this) * REEL_LEN_CAP;
            this.len = Math.max(this.len, Math.min(d, cap)); // take up any stretch first, so the pay-out starts from the real length
            const rem = Math.max(0, Math.min(REEL_OUT_LEN, cap - this.len));
            if (rem > 1) { // (already at the cap: nothing to pay out, so it costs nothing)
                c.rem = rem;
                c.tail = REEL_SWIRL_T;
                this.cd.reel = REEL_COOLDOWN;
                if (!this.onBall)
                    this.taut = false; // the floor-tether float must not treat the longer rope as "sunk below the float point"
                const ax = this.reelAxis();
                if (ax.body === ball)
                    ball.pull = { t: MARIONETTE_FX, ux: ax.ux, uy: ax.uy, col: this.color };
            }
        }
        return c;
    },
    // One tick of a running reel cast (called from stepCast): ends it when the key or the rope is gone, otherwise pulls (weight held) or pays out.
    reelStep(c, k) {
        if (!k[c.key] || !this.rope) {
            c.t = 0;
            return;
        }
        if (k.x) { // weight: reel in. It takes over from the pay-out.
            c.rem = 0;
            c.tail = 0;
            this.reelPull();
        } else if (c.rem > 0 || c.tail > 0)
            this.reelPay(c);
        c.mode = k.x ? 2 : c.rem > 0 ? 1 : 0;
    },
    // Pay-out, one tick.
    reelPay(c) {
        let rate = 0; // how fast the rope is paying out right now (u/s)
        if (c.rem > 0) {
            rate = Math.min(REEL_OUT_RATE, REEL_OUT_MIN + c.rem * REEL_OUT_EASE); // full speed, easing off as the last of it runs out
            const ext = Math.min(c.rem, rate * DT);
            this.len += ext;
            c.rem = c.rem - ext < 0.5 ? 0 : c.rem - ext;
        } else
            c.tail -= DT;
        const ax = this.reelAxis(), b = ax.body, ux = ax.ux, uy = ax.uy, tx = -uy, ty = ux;
        const want = ax.ball ? rate : rate * REEL_PUSH_K; // target outward speed of the thing that moves
        const rvx = b.vx - ax.rvx, rvy = b.vy - ax.rvy, vr = rvx * ux + rvy * uy, vt = rvx * tx + rvy * ty;
        if (vr < want) { // top it up toward the pay-out speed (never slows something already moving out faster)
            const add = Math.min(REEL_OUT_ACC * DT, want - vr);
            b.vx += ux * add;
            b.vy += uy * add;
            const s = Math.hypot(b.vx, b.vy);
            if (s > BALL_VMAX && b.boost !== undefined) // a big shot lifts the ball's speed cap for a moment, like a hatchet hit
                liftBallCap(b, s);
        } else if (vr > want && Math.abs(vt) > REEL_SWIRL_MIN_V) { // moving out faster than the rope pays out: turn the excess into sideways speed instead of letting the leash eat it
            const excess = vr - want, dr = excess * Math.min(1, REEL_SWIRL * DT), vr2 = vr - dr;
            const vt2 = Math.sign(vt) * Math.sqrt(vt * vt + vr * vr - vr2 * vr2); // same speed, rotated toward the tangent (the way it was already circling)
            b.vx += ux * (vr2 - vr) + tx * (vt2 - vt);
            b.vy += uy * (vr2 - vr) + ty * (vt2 - vt);
        }
    },
    // Reel in: one tick of it.
    reelPull() {
        const a = this.rope;
        if (!a)
            return;
        const dx = a.x - this.x, dy = a.y - this.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
        const foe = this.tp >= 0 ? allPlayers[this.tp] : null, tb = this.onBall ? this.tball : foe; // (a hooked player is pulled in just like the ball)
        this.len = Math.max(tb ? 41 : MIN_LEN, Math.min(this.len, d) - REEL_IN_RATE * DT); // starts from the real distance, so slack rope is taken up at once (41 = the ball rope's minimum, see candidates())
        if (tb) { // the ball (or the hooked player) comes toward me
            const toward = tb.vx * -nx + tb.vy * -ny, add = Math.min((foe ? REEL_FOE_ACC : REEL_BALL_ACC) * DT, Math.max(0, (foe ? REEL_FOE_V : REEL_BALL_V) - toward));
            tb.vx -= nx * add;
            tb.vy -= ny * add;
        } else { // I go toward the platform
            const toward = this.vx * nx + this.vy * ny, add = Math.min(REEL_PLAYER_ACC * DT, Math.max(0, REEL_PLAYER_V - toward));
            this.vx += nx * add;
            this.vy += ny * add;
        }
    },
});
