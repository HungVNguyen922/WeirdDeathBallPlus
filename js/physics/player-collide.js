// PHYSICS - Player collide: moving the body through the arena for one tick (pegs, floor and slopes, ledges, net, stuck arrows, ceiling, side walls, the net guard), and the PARRY.
// Adds a method to Player (see mixin() in player.js); load after player.js.
//
// PARRY: tap WEIGHT just as you are about to hit something and the hit does not happen. A fresh press opens a PARRY_WINDOW-second window; if a collision lands inside it, you are thrown away from
// what you hit, as though you had not touched it (a platform: no landing, you rebound off it; the death ball, a decoy, an arrow: it is thrown back from you instead of killing you; a
// boomerang: it does not push you). A parry spends the window and has a short cooldown; a window that catches nothing costs a longer one, so mashing weight does not make you untouchable.
// Weight that was already held does nothing: it takes a new press. Not used by the AI (it taps weight all the time for grapple steps), nor in the AI's look-aheads.
const PARRY_WINDOW = 0.05;      // s after the press in which a hit is parried (6 ticks: three frames at 60 fps)
const PARRY_COOLDOWN = 0.4;     // s before the next press counts, after a window that parried nothing
const PARRY_HIT_COOLDOWN = 0.2; // ...and after a parry that worked
const PARRY_MIN_V = 150;        // u/s: the slowest platform impact that counts (weight tapped while resting or sliding along a surface parries nothing)
const PARRY_OUT_V = 300;        // u/s: the slowest you rebound at after a parry (bodies thrown back leave at least this fast)
const PARRY_GRACE = 0.12;       // s after a successful parry in which a deadly floor cannot kill you (the rebound needs a few ticks to leave the surface)
const PARRY_E = 1;              // how much of the speed you came in at you leave with (1 = a perfect rebound)
mixin(Player, {
    parryOn() { // humans only: the AI's keys are not presses, and its look-aheads must not parry
        return this.alive && !this.sim && !STG.noParry && !(typeof ai !== 'undefined' && ai[this.id] && ai[this.id].on);
    },
    parryTick() { // once per tick, before moving: a fresh weight press opens the window; a window that closes empty starts the long cooldown
        const k = this.keys, press = k.x && !this.parryPrev;
        this.parryPrev = k.x;
        if (this.parryGrace > 0)
            this.parryGrace -= DT;
        if (this.parryCd > 0)
            this.parryCd -= DT;
        if (this.parryWin > 0) {
            this.parryWin -= DT;
            if (this.parryWin <= 0)
                this.parryCd = PARRY_COOLDOWN;
        } else if (press && this.parryCd <= 0 && this.parryOn())
            this.parryWin = PARRY_WINDOW + (this.has('ascend') ? ASCEND_PARRY_TICKS * DT : 0);
    },
    // Something is about to hit me at (x, y), (nx, ny) pointing from it to me at speed v: if my window is open and it is hard enough, I parry it. Returns true if so.
    tryParry(x, y, nx, ny, v, minV = PARRY_MIN_V) {
        if (!(this.parryWin > 0) || v < minV)
            return false;
        this.parryWin = 0;
        this.parryCd = PARRY_HIT_COOLDOWN;
        this.parryGrace = PARRY_GRACE;
        events.onParry(this, x, y, nx, ny);
        return true;
    },
    // Integrate the position and resolve every collision. dir = -1 / 0 / 1 steering (the pivot bounce uses it).
    stepCollide(dir) {
        this.x += this.vx * DT;
        this.y += this.vy * DT;
        // The hook is just the rope's anchor point: nothing blocks you from reaching it, so you can swing straight through the pivot and out the other side.
        for (const q of pegs)
            pegBounce(this, q);
        // Floor + slopes are solved in the floor's own frame (it can be raised and moving), then everything moves back: the floor's
        // speed is handed to whoever rests on it, which is how a pop kicks things up.
        const tunnel = this.thornT > 0 && (this.x < 0 || this.x > W); // Thorns: over the veil and inside a goal, the flat floor is not there: the goal has its own floor (scoop lip, hatchet)
        const o = sawY(this.x), vo = sawV(this.x);
        this.y -= o;
        this.vy -= vo;
        this.hit = 0;
        const tg = collideTerrain(this, 0, vo);
        let floorParry = false;
        if (this.y + this.r > FLOOR_Y && !tunnel) {
            if (this.vy + vo > 0 && this.tryParry(this.x, FLOOR_Y, 0, -1, this.vy + vo)) { // parried: no landing, a rebound off the floor
                floorParry = true;
                this.y = FLOOR_Y - this.r;
                this.vy = -Math.max((this.vy + vo) * PARRY_E, PARRY_OUT_V) * this.parryMul - vo;
            } else {
                this.hit = Math.max(this.hit, this.vy + vo);
                sfxHit(this, 'floor', this.vy + vo); // (the flat floor: the hills and ramps are in collideTerrain)
                this.y = FLOOR_Y - this.r;
                if (this.vy > 0)
                    this.vy = 0;
            }
        }
        const gf = tg || (!tunnel && !floorParry && this.y + this.r >= FLOOR_Y - 1.5);
        this.y += o;
        this.vy += gf && this.xericT > 0 ? vo * xericAmp(XERIC_QUAKE) : vo; // Xeric: standing weighted on the floor soaks up most of the pop's kick
        sawHit(this.x, this.hit);
        this.ground = collideTerrain(this, 0, 0, LEDGES, LEDGE_T) || gf;
        if (tunnel) { // inside a goal: the lip, the hatchet (it bounces a body toward the score line as it does the ball), the ground under it and the goal's ceiling
            rescueSolids(this);
            collideTerrain(this, 0, 0, OUTSEGS, 0);
            thornsPadBounce(this); // the hatchet bounces you out toward the score line, as it does the ball
            collideTerrain(this, 0, 0, OUTCEIL, LEDGE_T);
        }
        if (collideTerrain(this, 0.2, 0, NETSEGS, NET_T))
            this.ground = true; // landing on top of the net's cut end counts as ground
        if (collideTerrain(this, 0, 0, stuckSegs, ARROW_HALF_W))
            this.ground = true; // standing on a stuck arrow counts as ground
        if (paintCollide(this))
            this.ground = true; // ... or on a painted wall (physics/paint.js)
        if (!this.sim && blocksVsPlayer(this))
            this.ground = true; // standing on a builder block counts as ground
        if (this.rope && !this.onBall && this.ropeGround && this.hit > PIVOT_MIN_HIT && Math.hypot(this.rope.x - this.x, this.rope.y - this.y) < PIVOT_ZONE) {
            // Hit the pivot: the speed the floor just absorbed goes sideways instead. Direction = the way you steer, else the way you were already
            // travelling, else out the side opposite to the one you came in on.
            const sgn = dir !== 0 ? dir : Math.abs(this.vx) > 10 ? Math.sign(this.vx) : this.pivotSide ? -this.pivotSide : 1;
            const add = this.hit * PIVOT_TRANSFER;
            const keep = Math.sign(this.vx) === sgn ? 1 : PIVOT_TURN_KEEP;
            this.vx = sgn * Math.hypot(this.vx * keep, add);
        }
        if (this.y - this.r < 0) {
            this.y = this.r;
            if (this.vy < 0 && this.tryParry(this.x, 0, 0, 1, -this.vy))
                this.vy = Math.max(-this.vy * PARRY_E, PARRY_OUT_V) * this.parryMul;
            else if (this.vy < 0) {
                sfxHit(this, 'ceiling', -this.vy);
                if (STG.bouncy) // Bouncy stage: the ceiling is a hatchet too
                    wallBounce(this, 0, 1, this.vy);
                else
                    this.vy *= -0.05;
            }
        } // demo: ceiling hits barely rebound
        const lo = this.r; // players may now cross the net through its gap, so only the outer walls limit them
        const hi = W - this.r;
        const wallE = STG.bouncy; // Bouncy stage: the side walls throw you back like a hatchet
        const veil = !(typeof campaignNoVeil === 'function' && campaignNoVeil(this)); // campaign 2, stage 4: the player is let past the goal line
        const thorny = this.thornT > 0 && (STG.wallless || this.y > GOAL_Y0); // Thorns (only through the goal mouth, below the jut: the wall above a goal stays solid): the veil stops nobody who has spikes (either goal); each goal ends at its score line
        if (this.x < lo && veil && !thorny) {
            this.x = lo;
            if (this.vx < 0 && this.tryParry(0, this.y, 1, 0, -this.vx))
                this.vx = Math.max(-this.vx * PARRY_E, PARRY_OUT_V) * this.parryMul;
            else if (this.vx < 0) {
                sfxHit(this, STG.deadWalls ? 'wall' : 'veil', -this.vx); // (the goal line: the veil)
                if (wallE)
                    wallBounce(this, 1, 0, this.vx);
                else
                    this.vx *= -0.2;
            }
        }
        if (this.x > hi && veil && !thorny) {
            this.x = hi;
            if (this.vx > 0 && this.tryParry(W, this.y, -1, 0, this.vx))
                this.vx = -Math.max(this.vx * PARRY_E, PARRY_OUT_V) * this.parryMul;
            else if (this.vx > 0) {
                sfxHit(this, STG.deadWalls ? 'wall' : 'veil', this.vx);
                if (wallE)
                    wallBounce(this, -1, 0, -this.vx);
                else
                    this.vx *= -0.2;
            }
        }
        if (this.thornT > 0 && !STG.wallless && (this.x < 0 || this.x > W) && this.y - this.r < GOAL_Y0) { // spiked and over the veil, but the body is up in the jut: back down into the mouth
            this.y = GOAL_Y0 + this.r;
            this.vy = Math.max(0, this.vy);
        }
        if (thorny) { // the back of the goal: in the enemy goal you score on reaching the score line; in your own you are stopped there
            if (this.x < -SCORE_LINE_D) {
                this.x = -SCORE_LINE_D;
                this.vx = Math.max(0, this.vx);
            }
            if (this.x > W + SCORE_LINE_D) {
                this.x = W + SCORE_LINE_D;
                this.vx = Math.min(0, this.vx);
            }
        }
        // Net guard: the net is a thin wall, so a very fast player could jump clean through it in one step. If we ended up on the other side of the net
        // while below its gap, put us back against the face we came from. (Crossing through the gap is fine: we are above the net's top then, or level with a hole in it.)
        const side = this.x < NETX ? 0 : 1;
        if (this.netSide !== undefined && side !== this.netSide && netGuardHit(this.y, this.r)) {
            this.x = NETX + (this.netSide ? this.r : -this.r);
            if (this.vx * (this.netSide ? 1 : -1) < 0)
                this.vx *= -0.2;
        } else
            this.netSide = side;
    },
});

// PARRY vs a ball-like body b (the death ball, a decoy) that is touching player p and would kill them: if p's window is open it is thrown back from p instead (p is not moved, nobody dies).
// Returns true if it was parried.
function parryBall(p, b) {
    if (!(p.parryWin > 0))
        return false;
    const dx = b.x - p.x, dy = b.y - p.y, m = Math.hypot(dx, dy) || 1, nx = dx / m, ny = dy / m;
    if (!p.tryParry(p.x + nx * p.r, p.y + ny * p.r, -nx, -ny, 0, 0))
        return false;
    const vn = (b.vx - p.vx) * nx + (b.vy - p.vy) * ny, out = Math.max(Math.abs(vn) * PARRY_E, PARRY_OUT_V) * p.parryMul;
    b.vx += (out - vn) * nx;
    b.vy += (out - vn) * ny;
    b.x = p.x + nx * (p.r + b.r + 1);
    b.y = p.y + ny * (p.r + b.r + 1);
    return true;
}
