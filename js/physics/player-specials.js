// PHYSICS - Player instant specials: Awakened (setAwake), Explode (explode / explodeRefund) and Warp (warpPress). Never draws.
// Adds methods to Player (see mixin() in player.js); load after player.js.
mixin(Player, {
    // Awakened on / off. Powering up lifts a grapple lockout that is running (the meter restarts from 0, as when a lockout ends). Wearing off starts the cooldown;
    // being swapped away from (cooling = false) does not.
    setAwake(on, cooling = true) {
        if (on) {
            this.awakeT = AWAKENED_T;
            if (this.gCool > 0) {
                this.gCool = 0;
                this.gCharge = 0;
            }
        } else {
            this.awakeT = 0;
            if (cooling)
                this.cd.awakened = AWAKENED_COOLDOWN;
        }
    },
    // Awakened, and in a goal (or any way out of the arena): the player cannot die there. They are put back at their spawn point instead, with the point NOT conceded and everything else carried on
    // (Awakened itself, cooldowns, the Echo copy, Thorns...). The rope is let go and they stop dead.
    awakeRespawn() {
        this.x = sidesSwapped ? W - this.sx : this.sx;
        this.y = FLOOR_Y - this.r;
        if (STG.deadly && STG.island) { // the floor kills: each side starts on top of its island (as in reset())
            this.x = this.x < NETX ? NETX / 2 : NETX + NETX / 2;
            this.y = ISLAND_Y - (ISLAND_H / 2 - LEDGE_T) - LEDGE_T - this.r - 1;
        }
        this.vx = this.vy = 0;
        this.face = this.x < NETX ? 1 : -1;
        this.rope = null;
        this.pending = null;
        this.onBall = false;
        this.tball = null;
        this.clinging = false;
        this.surf = null;
    },
    // Explode key press (instant): every other living player, and the death ball and every decoy, whose edge is within EXPLODE_R of our centre gets an ADDITIVE kick. The kick is stronger
    // the closer the body is (EXPLODE_KICK_MIN at the edge .. EXPLODE_KICK_MAX in the middle), and it follows the body's own motion where it has some (so it amplifies a swing / a shot) and
    // goes straight away from us where it has none. Starts the cooldown and the EXPLODE_WINDOW in which a death refunds it (checked in update(), rules.js). The AI's planning copies only
    // do their own bookkeeping, they never touch the real game.
    explode() {
        const hits = []; // every body the blast pushes: where it was, which way it was sent and how hard (0..1), so the drawing can flash and streak exactly those
        this.explodeFx = { t: EXPLODE_FX, x: this.x, y: this.y, hits };
        this.cd.explode = this.explodeCd || EXPLODE_COOLDOWN; // (a campaign boss can have a shorter one)
        this.exploT = EXPLODE_WINDOW;
        this.exploDead = players.filter(q => !q.alive).length;
        if (this.sim)
            return;
        const blast = q => { // push one body (player, ball, decoy or arrow) if it is touching the blast radius
            const isArrow = q.stuck !== undefined, qr = q.r === undefined ? ARROW_R : q.r;
            if (isArrow && q.immune > 0)
                return;
            const dx = q.x - this.x, dy = q.y - this.y, d = Math.hypot(dx, dy), reach = EXPLODE_R + qr;
            if (d > reach)
                return;
            const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1; // (exactly on top of us: straight up)
            const power = Math.pow(1 - Math.min(1, d / reach), EXPLODE_FALLOFF); // 1 on top of us, 0 at the edge
            let kick = EXPLODE_KICK_MIN + (EXPLODE_KICK_MAX - EXPLODE_KICK_MIN) * power;
            // Amplify: the part of its motion that is not heading into us (a body flying at us keeps only its sideways motion)
            const into = Math.min(0, q.vx * nx + q.vy * ny), mx = q.vx - into * nx, my = q.vy - into * ny, ms = Math.hypot(mx, my);
            let ux = nx, uy = ny;
            if (ms > 1e-6) {
                const w = Math.min(1, ms / EXPLODE_AMP_SPEED) * EXPLODE_AMP_BLEND; // a body that is barely moving is pushed radially; a fast one along its motion
                ux = nx * (1 - w) + (mx / ms) * w;
                uy = ny * (1 - w) + (my / ms) * w;
                const m = Math.hypot(ux, uy) || 1;
                ux /= m;
                uy /= m;
                kick += ms * EXPLODE_AMP_GAIN; // extra speed on top of what it already has
            }
            hits.push({ x: q.x, y: q.y, r: qr, ux, uy, k: Math.min(1, kick / EXPLODE_KICK_MAX) });
            if (isArrow)
                arrowKnock(q, q.vx + ux * kick, q.vy + uy * kick);
            else {
                q.vx += ux * kick;
                q.vy += uy * kick;
                if (q === ball)
                    ball.lastGrab = this.id; // (a blast counts as a touch: campaign grazes and passes)
            }
            if (q.boost !== undefined) { // a ball already flying fast: lift its speed cap for a moment (like a crash shot or a hatchet hit) so the push is not clipped
                const s = Math.hypot(q.vx, q.vy);
                if (s > BALL_VMAX)
                    liftBallCap(q, s);
            }
        };
        for (const q of players)
            if (q !== this && q.alive)
                blast(q);
        blast(ball);
        for (const d of decoys)
            if (!d.dead)
                blast(d);
        for (const a of projOf('arrow'))
            blast(a);
        for (const k of projOf('block'))
            blast(k); // the Builder's blocks are shoved like the death ball
    },
    // A death happened within the window: the cooldown is refunded (and, if EXPLODE_CARRY, kept through the round reset that a kill ending the round is followed by).
    explodeRefund() {
        this.cd.explode = 0;
        this.exploT = 0;
        if (EXPLODE_CARRY)
            this.exploCarry = true;
    },
    // Warp key press. WEIGHT held: put the marker where you stand (free, any time, whatever the cooldown; again to move it). Weight not held: jump to a marker, if you have one and the cooldown is over.
    // Position only: vx / vy are untouched, so all momentum carries over. The grapple is kept: the rope stays on its pivot (or ball) and the normal tether rules take over from the new spot.
    // netSide is refreshed so the net guard in step() does not drag us back across the net. Returns true if it did something (an Echo copy that could not is handed back at once).
    // viaEcho: this press is the Echo key's copy of Warp. It is a second, separate Warp: it places (and jumps to) its OWN marker (warpE) on its own cooldown, and with none of its own it
    // jumps to the real one (and the other way round), so "weight + warp, then Echo" is a second jump that does not wait for the first.
    warpPress(weight = !!this.keys.x, viaEcho = false) {
        const own = viaEcho ? 'warpE' : 'warp', other = viaEcho ? 'warp' : 'warpE';
        if (weight || (aiLegacyKeys(this) && (!this[own] || this.cd.warp > 0))) { // (the AI's bare press still places: see aiLegacyKeys)
            this[own] = { x: this.x, y: this.y };
            return true;
        }
        const from = this[own] ? own : this[other] ? other : null;
        if (!from || this.cd.warp > 0)
            return false;
        const m = this[from];
        this.warpFx = { t: WARP_FX, ax: this.x, ay: this.y, bx: m.x, by: m.y };
        this.x = m.x;
        this.y = m.y;
        this[from] = null;
        this.cd.warp = WARP_COOLDOWN;
        this.netSide = this.x < NETX ? 0 : 1;
        return true;
    },
});


