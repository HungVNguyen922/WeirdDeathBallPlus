// PHYSICS - Ball: the death ball (and decoys, which are Ball instances with .decoy = true).
// step() returns the team that scored if the ball crossed a score line, otherwise null.
// SWERVE (the special): an instant spin booster for the death ball. Cast: the ball's spin is multiplied by SWERVE_SPIN_MULT (and reversed if the caster holds weight), its velocity is turned
// at once by up to SWERVE_TURN radians in the new spin's Magnus direction (so the curve is felt immediately), and for SWERVE_SPIN_BOOST_T seconds (fading out) the spin cap is lifted by
// the same x3 and the Magnus pull itself is SWERVE_MAGNUS_BOOST times stronger. ballWMax(b) is the cap to use for any clamp on b.w; b.wBoost (1 -> 0) is the fading boost.
// The ball's turn rate in flight is BALL_MAGNUS x spin (speed does not matter), so every one of these makes the arc bend harder.
const SWERVE_SPIN_MULT = 5, SWERVE_SPIN_BOOST_T = 5, SWERVE_MAGNUS_BOOST = 25, SWERVE_TURN = 0.75;
const ballWMax = b => BALL_W_MAX * (1 + (SWERVE_SPIN_MULT - 1) * Math.max(0, Math.min(1, b.wBoost || 0)));
// The ball's speed cap: BALL_VMAX normally, lifted for a moment after a big hit (boost, 0 -> 1, decays over PAD_BOOST_T). Going over it does not zero anything: step() scales the velocity down to it, same direction.
// A second, absolute lift (capTo, fading with capT over PAD_BOOST_T) is used by the hatchet and the Aerial Counter Boost: liftBallCap(b, speed) raises the cap to `speed` for a moment. It does not
// depend on PAD_MAX - BALL_VMAX, so it still works when those two are equal (the old formula divided by that and went to NaN, which switched the cap off).
const capFrac = v => (v > 0 ? Math.min(1, v) : 0); // (also turns NaN into 0)
const ballCap = b => BALL_HARD_MAX; // the death ball has no gameplay speed cap (the lifts below no longer change anything)
function liftBallCap(b, speed) {
    if (b.capT === undefined || speed <= ballCap(b))
        return;
    b.capTo = speed;
    b.capT = 1;
}
// PORTAL LOOPS (see portalPass in portals.js for the other half): a ball that has gone through portals PORTAL_LOOP_MIN times in a row (no gap longer than PORTAL_LOOP_GAP s) is "in a loop".
// Whatever hits it out of the loop (arrow, boomerang, marionette, bat, explode, mine, a player, a rope...) changes its DIRECTION but not its speed: it keeps the speed it had on its last step
// (it is never slower than that, and a hit that adds speed still adds it). Detected without touching any of those abilities: any change to the velocity between two steps that the ball
// did not make itself (a portal pass is excluded, it resets the record) is an outside hit. The loop is then over; for PORTAL_KEEP_T s afterwards the same floor applies, so a hit that
// lands over a few ticks is covered too. After that the ball is plain physics again (gravity, drag, terrain all slow it as they always did).
class Ball {
    // How heavy this ball is on the Large / Small Ball stages: the normal numbers x density x size squared (Normal: 1, so nothing changes). m = collision mass, tm = mass as the rope sees it, ti = spin inertia.
    get massK() { const k = this.r / BALL_R; return (STG.ballDense || 1) * k * k; }
    get m() { return BALL_M * this.massK; }
    get tm() { return BALL_TM * this.massK; }
    get ti() { return BALL_I * this.massK * (this.r / BALL_R) * (this.r / BALL_R); }
    constructor() {
        this.x = NETX;
        this.y = H - RISE - 13;
        this.vx = 0;
        this.vy = 0;
        this.r = BALL_R * STG.ballScale; // Large / Small Ball stages scale it
        this.th = 0;
        this.w = 0;
        this.boost = 0;
        this.capTo = BALL_VMAX; // the absolute cap a lift raised it to (liftBallCap), and how much of that lift is left (capT, 1 -> 0)
        this.capT = 0;
        this.relId = -1; // the player who last let go of this ball's rope, and s since (the Aerial Counter Boost reads these)
        this.relT = 99;
        this.wallHit = 0; // which goal walls (1 = left, 2 = right) the ball has struck since an opponent last let go of it: the Aerial Counter Boost stays open until it hits yours
        this.zapFx = 0; // display only: the lightning flash after an Aerial Counter Boost release (1 -> 0)
        this.wBoost = 0; // 1 right after a Swerve cast, easing to 0: how much of the raised spin cap is still on
        this.loopN = 0;  // portal passes in the current loop (0 = not looping)
        this.loopT = 0;  // s since the last portal pass
        this.loopTop = false; // the loop has reached the speed cap (portals then keep it there)
        this.keepS = 0;  // speed an outside hit must not take the ball below...
        this.keepT = 0;  // ...for this many more seconds
        this.lvx = 0;    // velocity at the end of the last step: what an outside hit is measured against
        this.lvy = 0;
        this.lvOk = false;
    }
    reset() { this.x = NETX; this.y = H - RISE - 13 - (this.r - BALL_R); this.vx = 0; this.vy = 0; this.th = 0; this.w = 0; this.boost = 0; this.capTo = BALL_VMAX; this.capT = 0; this.relId = -1; this.relT = 99; this.wallHit = 0; this.zapFx = 0; this.wBoost = 0; this.loopN = 0; this.loopT = 0; this.loopTop = false; this.keepS = 0; this.keepT = 0; this.lvOk = false; this.lastGrab = -1; } // rests in the notch of the middle peak
    // Returns the team that scored if the ball entered a goal. No bounce; the net does not affect the ball.
    step() {
        if (this.loopN > 0 && (this.loopT += DT) > PORTAL_LOOP_GAP) { // no portal pass for a while: the loop is over
            this.loopN = 0;
            this.loopTop = false;
        }
        if (this.keepT > 0)
            this.keepT -= DT;
        if (this.lvOk && (this.loopN >= PORTAL_LOOP_MIN || this.keepT > 0) && Math.hypot(this.vx - this.lvx, this.vy - this.lvy) > PORTAL_KICK_MIN) {
            if (this.loopN >= PORTAL_LOOP_MIN) { // hit out of a loop: remember the speed it had, and the loop is over
                this.keepS = Math.hypot(this.lvx, this.lvy);
                this.keepT = PORTAL_KEEP_T;
                this.loopN = 0;
                this.loopTop = false;
            }
            const s1 = Math.hypot(this.vx, this.vy);
            if (s1 < this.keepS && s1 > 1e-6) { // the hit turned it, it does not get to slow it
                this.vx *= this.keepS / s1;
                this.vy *= this.keepS / s1;
            }
        }
        this.vy += BALL_G * DT; // low gravity + light drag = long hang time
        this.vx *= 1 - 0.05 * DT;
        this.vy *= 1 - 0.05 * DT;
        const mg = BALL_MAGNUS * (1 + (SWERVE_MAGNUS_BOOST - 1) * Math.max(0, Math.min(1, this.wBoost || 0))); // (a Swerve cast makes the pull stronger for a while)
        const mx = -mg * this.w * this.vy, my = mg * this.w * this.vx; // sideways pull, perpendicular to the flight
        this.vx += mx * DT;
        this.vy += my * DT;
        const s = Math.hypot(this.vx, this.vy), cap = ballCap(this); // a hatchet hit lifts the cap for a moment
        if (this.loopN > 0 && s >= cap * PORTAL_TOP_FRAC)
            this.loopTop = true; // looping at the cap: from now on every portal pass puts it back at the cap (portalPass)
        this.boost = this.boost > 0 ? Math.max(0, Math.min(1, this.boost) - DT / PAD_BOOST_T) : 0; // (kept inside 0..1: a NaN / infinite boost from a zero divide elsewhere cannot switch the cap off)
        this.capT = Math.max(0, capFrac(this.capT) - DT / PAD_BOOST_T);
        this.relT = Math.min(99, this.relT + DT);
        if (this.zapFx > 0)
            this.zapFx = Math.max(0, this.zapFx - DT / COUNTER_ZAP_T);
        if (s > cap) {
            this.vx *= cap / s;
            this.vy *= cap / s;
        }
        this.wBoost = Math.max(0, (this.wBoost || 0) - DT / SWERVE_SPIN_BOOST_T);
        const wMax = ballWMax(this);
        this.w = Math.max(-wMax, Math.min(wMax, this.w * (1 - BALL_SPIN_DRAG * DT)));
        this.th += this.w * DT; // spin carries in the air
        const n = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vy) * DT / BALL_STEP_U)), h = DT / n; // fast balls move in n small steps
        this.hit = 0;
        for (let k = 0; k < n; k++) {
            this.x += this.vx * h;
            this.y += this.vy * h;
            // this is the ceiling check
            if (this.y - this.r < 0) {
                this.y = this.r;
                if (this.vy < 0) {
                    sfxHit(this, 'ceiling', -this.vy);
                    if (STG.bouncy) // Bouncy stage: the ceiling is a hatchet too
                        wallBounce(this, 0, 1, this.vy);
                    else
                        this.vy = 0;
                }
            }
            for (const q of pegs)
                if (pegBounce(this, q)) { // glancing hits also give the ball some spin
                    const nx = (this.x - q.x) / (Math.hypot(this.x - q.x, this.y - q.y) || 1), ny = (this.y - q.y) / (Math.hypot(this.x - q.x, this.y - q.y) || 1);
                    this.w += (this.vx * -ny + this.vy * nx) * 0.04;
                }
            const o = sawY(this.x), vo = sawV(this.x); // floor frame, as for players
            this.y -= o;
            this.vy -= vo;
            // this checks for the flat floor
            if (this.x > 0 && this.x < W && this.y + this.r > FLOOR_Y) {
                this.hit = Math.max(this.hit, this.vy + vo);
                this.y = FLOOR_Y - this.r;
                this.vx *= 1 - BALL_ROLL_DRAG * (STG.ice ? ICE_BALL_ROLL : 1) * h;
                if (this.vy > 0)
                    this.vy = 0;
                roll(this, 0, -1);
            }
            // the pike and scoop (the scoops and the ground under the hatchets are solid: a ball that ended up inside one is lifted back out first)
            rescueSolids(this);
            collideTerrain(this, 0, vo, SEGS, 0);
            // the wall/ jut
            collideTerrain(this, 0, 0, LEDGES, LEDGE_T);
            padBounce(this);
            this.y += o;
            this.vy += vo;
            collideTerrain(this, 0, 0, LEDGES, LEDGE_T);
            collideTerrain(this, 0, 0, OUTSEGS, 0); // the goal lip's face: closes the scoop's wall, so a ball coming back out of the tunnel cannot slip in under the ramp
            collideTerrain(this, 0, 0, OUTCEIL, LEDGE_T);
            collideTerrain(this, 0, 0, stuckSegs, ARROW_HALF_W);
            paintCollide(this); // painted walls (physics/paint.js)
        }
        sawHit(this.x, this.m * this.hit);
        if (this.y > H + PIT + 40) { // failsafe
            if (this.decoy)
                this.dead = true; // a decoy that falls out of the world is just removed
            else
                this.reset();
        }
        if (!this.decoy) {
            this.lvx = this.vx;
            this.lvy = this.vy;
            this.lvOk = true;
        }
        if (this.decoy && !this.second) { // the veils: a decoy can never enter a goal, so it can never score (the death ball is the only thing that does; so is the Second Ball stage's extra ball)
            if (this.x < this.r) {
                this.x = this.r;
                if (this.vx < 0) { sfxHit(this, 'veil', -this.vx); this.vx *= -DECOY_VEIL_E; }
            }
            if (this.x > W - this.r) {
                this.x = W - this.r;
                if (this.vx > 0) { sfxHit(this, 'veil', this.vx); this.vx *= -DECOY_VEIL_E; }
            }
            this.lvx = this.vx;
            this.lvy = this.vy;
            this.lvOk = true;
            return null;
        }
        if (this.x < -OUT_D)
            return 1; // ball crossed the left goal's score line: right team scores
        if (this.x > W + OUT_D) // (OUT_D = SCORE_LINE_D: the score line is that far behind the veil)
            return 0;
        return null;
    }
}
