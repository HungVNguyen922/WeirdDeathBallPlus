// PHYSICS - Player casts: starting an ability when its key goes down (startAbility), running the timed / held casts (stepCast: dash, plinko, marionette, decoy, bat, barbwire, arrow)
// and the per-tick key handling that drives them (stepCasts). Never draws.
// Adds methods to Player (see mixin() in player.js); load after player.js.
// MARIONETTE CHARGE: the shove grows with how long the key is held. A hold of MARIONETTE_CHARGE_MIN s (or less: a tap) gives the weakest shove, MARIONETTE_V_MIN u/s; it grows EXPONENTIALLY with
// the hold up to the full MARIONETTE_V at MARIONETTE_CHARGE_T s, and stays there. The cancelling of the ball's motion against the shove scales with it (a weak shove only takes that share of
// the opposing speed off, a full one still stops it dead), so a tap can nudge but no longer catch a shot. Set MARIONETTE_CANCEL_SCALES to false to keep the full cancel at every charge.
const MARIONETTE_CHARGE_MIN = 0.2, MARIONETTE_CHARGE_T = 1, MARIONETTE_V_MIN = 100, MARIONETTE_CANCEL_SCALES = true;
const marionetteCharge = held => Math.max(0, Math.min(1, (held - MARIONETTE_CHARGE_MIN) / (MARIONETTE_CHARGE_T - MARIONETTE_CHARGE_MIN))); // 0 .. 1 along the charge
const marionetteV = held => MARIONETTE_V_MIN * Math.pow(MARIONETTE_V / MARIONETTE_V_MIN, marionetteCharge(held)); // the shove speed for that hold
// The AI still presses Warp and Mines the old way (a bare press places / jumps, special held + weight blows mines up): for an AI player the weight-first rules below do not apply.
const aiLegacyKeys = p => typeof ai !== 'undefined' && !!(ai[p.id] && ai[p.id].on);
mixin(Player, {
    // Something just appeared at (x, y) with radius rr: if we overlap it we are moved out along the arrow(s) held when the cast began (c.hx / c.hy); with none held: up if
    // we are on the floor, otherwise back against our motion. We keep the speed that was carrying us away from it and lose the part that carried us into it.
    pushOutOf(x, y, rr, c) {
        if (Math.hypot(this.x - x, this.y - y) >= this.r + rr)
            return;
        const sp = Math.hypot(this.vx, this.vy);
        let ux = 0, uy = -1;
        if (!this.ground && sp > 30) { ux = -this.vx / sp; uy = -this.vy / sp; }
        if (c.hx || c.hy) { const m = Math.hypot(c.hx, c.hy); ux = c.hx / m; uy = c.hy / m; }
        this.x = x + ux * (this.r + rr + 1);
        this.y = y + uy * (this.r + rr + 1);
        const vn = this.vx * -ux + this.vy * -uy;
        if (vn > 0) { this.vx -= -ux * vn; this.vy -= -uy * vn; }
        this.vx += ux * 60;
        this.vy += uy * 60;
    },
    // A special key went down (or a queued arrow came off cooldown): start that ability. Returns true if it started or fired.
    startAbility(id, key, ball) {
        if (this.stunT > 0) return false;
        const k = this.keys, hx = (k.r ? 1 : 0) - (k.l ? 1 : 0), hy = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
        if (AIMING.includes(id) && this.casts.some(c => AIMING.includes(c.type)))
            return false; // two aiming casts would fight over the same arrow keys
        let c = null;
        const viaEcho = this.echo && this.echo.id === id && key === (this.echo.field === 'special' ? 'sp' : 'sp2'); // this press is the Echo key's copy
        if (id === 'dash' && (viaEcho ? this.cd.dash <= 0 : this.dashSlot() >= 0) && (hx || hy) && !(this.ground && !hx && hy > 0)) // pushing straight down into the floor does not use it up. (An Echo dash is a dash of its own: it does not need the real one, which may be spent until you land)
            c = { type: 'dash', t: DASH_CAST, t0: DASH_CAST, hx, hy, ech: !!viaEcho };
        else if (id === 'plinko' && this.cd.plinko <= 0)
            c = { type: 'plinko', t: PLINKO_CAST, t0: PLINKO_CAST, hx, hy, x: this.x, y: this.y };
        else if (id === 'marionette' && this.cd.marionette <= 0) // starts aiming: no timer, it lasts as long as the key is held
            c = { type: 'marionette', aim: true, t: 1, t0: 1, hx, hy, held: 0, grace: hx || hy ? MARIONETTE_GRACE : 0 };
        else if (id === 'decoy' && this.cd.decoy <= 0)
            c = { type: 'decoy', t: DECOY_CAST, t0: DECOY_CAST, hx, hy, x: this.x, y: this.y };
        else if (id === 'bat' && this.cd.bat <= 0) // charges while the key is held (aim read live), swings on release
            c = { type: 'bat', t: BAT_T, t0: BAT_T, charging: true, charge: 0, pow: 0, hx, hy, inv: !!k.x, ang: hx || hy ? Math.atan2(hy, hx) : Math.atan2(ball.y - this.y, ball.x - this.x), hits: 0 };
        else if (id === 'katana' && this.cd.katana <= 0 && !this.sim) // charges while the key is held (aim read live), cuts on release (physics/katana.js)
            c = { type: 'katana', t: 1, t0: 1, held: 0, hx, hy };
        else if (id === 'barbwire' && this.cd.barbwire <= 0)
            c = { type: 'barbwire', t: 1, t0: 1, held: 0, roped: 0, hx, hy };
        else if (id === 'arrow' && this.cd.arrow <= 0)
            c = { type: 'arrow', t: 1, t0: 1, charge: 0, ang: this.arrowAng, noTilt: false, tap: { l: 0, r: 0, u: 0, d: 0 }, prev: { l: k.l, r: k.r, u: k.up, d: k.dn } };
        else if (id === 'paint') { // hold: a brush follows the arrows and draws ink from you; release seals it into a wall (physics/paint.js)
            if (this.cd.paint <= 0 && !this.sim && this.alive)
                c = { type: 'paint', t: 1, t0: 1, held: 0, cx: this.x, cy: this.y, cvx: 0, cvy: 0, ink: paintDims(this).ink, ink0: paintDims(this).ink, len: 0, pools: [], pausing: false, pts: [[PAINT_R_ROUND(this.x), PAINT_R_ROUND(this.y)]] };
        } else if (id === 'thorns') { // instant, no cast: spikes out if ready and not already out (physics/thorns.js)
            if (this.cd.thorns <= 0 && this.thornT <= 0 && !this.sim) {
                this.setThorns(true);
                return true;
            }
        } else if (id === 'awakened') { // instant, no cast: power up if ready and not already awake
            if (this.cd.awakened <= 0 && this.awakeT <= 0) {
                this.setAwake(true);
                return true;
            }
        } else if (id === 'smoke') { // instant, no cast: wrap yourself in smog if ready and not already smoking
            if (this.cd.smoke <= 0 && !((viaEcho ? this.smokeET : this.smokeT) > 0)) { // an Echo copy lays a second cloud of its own
                if (viaEcho) {
                    this.smokeET = SMOKE_T;
                    this.smokeEX = this.x;
                    this.smokeEY = this.y;
                } else {
                    this.smokeT = SMOKE_T;
                    this.smokeX = this.x;
                    this.smokeY = this.y;
                }
                return true;
            }
        } else if (id === 'mines' && k.x && !aiLegacyKeys(this)) { // weight held when the key goes down: blow your mines up (any time, whatever the cooldown). An arrow that points at none of them blows nothing up
            const sel = mineSelection(this);
            if (this.alive && !this.sim && !(sel && !sel.length) && detonateMines(this, sel)) {
                for (const m of this.casts.filter(m => m.type === 'mine'))
                    this.endCast(m); // a plant that was in progress is dropped
                this.cd.mines = MINE_COOLDOWN;
                return true;
            }
            return false;
        } else if (id === 'mines') { // 1 s cast: plant a mine on the nearest surface. Nothing happens if none is in reach or you already have MINE_MAX out
            if (this.cd.mines <= 0 && !this.sim && mineCount(this, echoIs(this, 'mines')) < MINE_MAX) {
                const s = nearestSurface(this.x, this.y);
                if (s && s.d <= MINE_REACH)
                    c = { type: 'mine', t: MINE_CAST, t0: MINE_CAST, x: s.x, y: s.y, lift: s.lift, nx: s.nx, ny: s.ny };
            }
        } else if (id === 'swerve') { // instant, no cast: the death ball's spin is multiplied by SWERVE_SPIN_MULT (see ball.js); holding weight reverses it as well, so the Magnus curve bends the other way
            if (this.cd.swerve <= 0) {
                ball.w = Math.max(-ballWMax({ wBoost: 1 }), Math.min(ballWMax({ wBoost: 1 }), ball.w * (k.x ? -SWERVE_SPIN_MULT : SWERVE_SPIN_MULT)));
                ball.wBoost = 1; // (lifts the spin cap so the x3 is not clipped straight back down, and makes the Magnus pull stronger for a while: see ball.js)
                const turn = Math.sign(ball.w) * SWERVE_TURN * Math.min(1, Math.abs(ball.w) / BALL_W_MAX); // the flight bends NOW, toward the side the new spin pulls to
                const c = Math.cos(turn), s = Math.sin(turn), vx = ball.vx, vy = ball.vy;
                ball.vx = vx * c - vy * s;
                ball.vy = vx * s + vy * c;
                this.cd.swerve = SWERVE_COOLDOWN;
                return true;
            }
        } else if (id === 'lightning') { // hold: a storm cloud forms on the ceiling and charges, the arrows steer it; let go to strike (physics/lightning.js)
            if (this.cd.lightning <= 0 && !this.sim && this.alive) {
                const [lo, hi] = lightCloudLimits();
                c = { type: 'lightning', t: 1, t0: 1, held: 0, cx: Math.max(lo, Math.min(hi, this.x)), cv: 0, up: false };
            }
        } else if (id === 'ascend') { // instant: costs a point, gives a random perk for your other special (game/perks.js); a press that cannot pay does nothing
            if (this.cd.ascend <= 0 && !this.sim && typeof perkAscend === 'function' && (k.x && !aiLegacyKeys(this) ? perkGift(this) : perkAscend(this))) {
                this.cd.ascend = ASCEND_COOLDOWN;
                return true;
            }
        } else if (id === 'singularity') { // instant: place (or move) your hole; weight = white hole
            if (this.cd.singularity <= 0 && !this.sim) {
                placeSingularity(this, !!k.x, !!viaEcho);
                this.cd.singularity = SINGULARITY_COOLDOWN;
                return true;
            }
        } else if (id === 'break') { // instant: cut enemy ropes and destroy structures around you
            if (this.cd.break <= 0 && !this.sim) {
                breakBlast(this);
                this.cd.break = BREAK_COOLDOWN;
                return true;
            }
        } else if (id === 'explode') { // instant, no cast
            if (this.cd.explode <= 0) {
                this.explode();
                return true;
            }
        } else if (id === 'accelerator' && this.cd.accelerator <= 0 && !this.sim) {
            c = { type: 'accelerator', t: ACCELERATOR_CAST, t0: ACCELERATOR_CAST, x: this.x, y: this.y, hx, hy };
        } else if (id === 'builder') { // instant: build a block in the arrows' direction; weight = the sloped / domed version
            if (this.cd.builder <= 0 && !this.sim) {
                buildBlock(this, hx, hy, !!k.x);
                return true;
            }
        } else if (id === 'reel') {
            c = this.reelStart(!!k.x);
        } else if (id === 'warp') { // instant: no cast, no timer. Weight + key: place the marker; key alone: jump to it (see warpPress)
            return this.warpPress(!!k.x && !aiLegacyKeys(this), !!viaEcho);
        } else if (id === 'split') { // instant: halve yourself (or, with weight held, switch bodies)
            return this.splitPress();
        } else if (id === 'fighter') { 
            return this.fighterPress(key);
        } else if (id === 'boomerang') { // instant: no cast
            if (this.cd.boomerang <= 0 && (this.sim || boomCount(this, echoIs(this, 'boomerang')) < BOOMERANG_MAX)) {
                if (!this.sim)
                    throwBoomerang(this, hx, hy);
                this.cd.boomerang = BOOMERANG_COOLDOWN;
                return true;
            }
            return false;
        }else if (id === 'hopper') {
            return this.hop();
        }
        if (!c)
            return false;
        c.key = key; // the key that started it is the key that ends it
        this.casts.push(c);
        return true;
    },
    stepCast(c, k, ball) {
        const held = k[c.key || 'sp']; // the key that started this cast
        if (c.type === 'arrow') {
            arrowAimStep(c, k);
            this.arrowAng = c.ang;
            if (!held)
                c.t = 0; // released: fire (below)
        } else if (c.type === 'katana') {
            this.katanaAim(c, k, held);
        } else if (c.type === 'katanaS') {
            this.katanaWait(c);
        } else if (c.aim) { // marionette: follow the arrows while the key is held; letting go fires (or cancels if there is no direction)
            if (held)
                c.held += DT; // the charge
            const ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
            if (ax || ay) {
                c.hx = ax;
                c.hy = ay;
                c.grace = MARIONETTE_GRACE;
            } else
                c.grace = Math.max(0, c.grace - DT);
            if (!held) {
                if ((c.hx || c.hy) && c.grace > 0)
                    c.t = 0; // released with a direction: fire (below)
                else
                    this.endCast(c); // released with none: cancelled, nothing spent
            }
        } else if (c.type === 'barbwire') {
            c.held += DT;
            if (this.rope || (this.pending && k.z))
                c.roped += DT; // time the wire was really out (hook in flight or tethered): only this costs cooldown
            if (!held || c.roped >= BARBWIRE_MAX_T)
                c.t = 0;
        } else if (c.type === 'bat') {
            if (c.charging) { // holding the key: charge up and follow the arrows; the timer does not run yet
                const ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), ay = (k.dn ? 1 : 0) - (k.up ? 1 : 0);
                if (ax || ay) {
                    c.hx = ax;
                    c.hy = ay;
                }
                c.ang = c.hx || c.hy ? Math.atan2(c.hy, c.hx) : Math.atan2(ball.y - this.y, ball.x - this.x); // last direction held, or the death ball if none ever was
                c.charge = Math.min(1, c.charge + DT / BAT_CHARGE_T);
                if (!held) { // released: swing
                    c.charging = false;
                    c.pow = c.charge;
                }
            } else {
                batStep(this, c, ball);
                c.t -= DT;
            }
        } else if (c.type === 'mine') { // timed, but cancelled if you drift away from the spot
            c.t -= DT;
            if (Math.hypot(this.x - c.x, this.y - (c.y + mineLift(c))) > MINE_LEASH)
                this.endCast(c);
        } else if (c.type === 'lightning') { // the cloud: arrows steer it, letting go strikes (physics/lightning.js)
            this.lightningStep(c, k, held);
        } else if (c.type === 'paint') { // the brush: arrows steer it, weight speeds it up, letting go seals the ink (physics/paint.js)
            this.paintStep(c, k, held);
        } else if (c.type === 'reel') {
            this.reelStep(c, k);
        } else
            c.t -= DT;
        if (this.casts.includes(c) && c.t <= 0) {
            this.endCast(c);
            if (c.type === 'dash' && (c.ech || this.dashSlot() >= 0)) {
                const ds = c.ech ? 2 : this.dashSlot(); // which of the (up to two) dashes goes (2 = the Echo copy, which uses neither)
                const m = Math.hypot(c.hx, c.hy), ux = c.hx / m, uy = c.hy / m;
                if (ux && this.vx * ux < 0)
                    this.vx = 0; // cancel what we were doing against the dash
                if (uy && this.vy * uy < 0)
                    this.vy = 0;
                this.vx += ux * DASH_V;
                this.vy += uy * DASH_V;
                if (ds === 2) {
                    this.cd.dash = Math.max(this.dashMin, DASH_COOLDOWN - this.dashCut[0]); // (the real dash keeps its own state)
                } else if (ds) {
                    this.dash2Ready = false;
                    this.cd.dash2 = Math.max(this.dashMin, DASH_COOLDOWN - this.dashCut[1]);
                } else {
                    this.dashReady = false;
                    this.cd.dash = Math.max(this.dashMin, DASH_COOLDOWN - this.dashCut[0]);
                }
                this.dashT = DASH_FX;
                this.dashDir = [ux, uy];
            } else if (c.type === 'plinko') {
                // The peg appears at the spot where the cast began. If we are still overlapping it we get pushed out in the direction of the arrow(s)
                // held at the press; with none held: up if we are on the floor, otherwise back against our motion.
                const peg = { x: c.x, y: c.y, vx: 0, vy: 0, r: PEG_R, team: this.team, owner: this, flash: 1, life: PEG_LIFE, echo: echoIs(this, 'plinko') };
                if (!this.sim) { // (the AI's planning copies must not leave pegs in the real game)
                    pegs.push(peg);
                    if (pegs.filter(q => q.owner === this && !!q.echo === !!peg.echo).length > PEG_MAX) // (an Echo copy has its own set of pegs)
                        pegs.splice(pegs.findIndex(q => q.owner === this && !!q.echo === !!peg.echo), 1);
                }
                this.pushOutOf(peg.x, peg.y, PEG_R, c);
                this.cd.plinko = PLINKO_COOLDOWN;
            } else if (c.type === 'marionette') {
                // An impulse on the death ball along the arrow(s) held when the key was released, as strong as the charge (see MARIONETTE_CHARGE_*). The ball's motion against the shove is cancelled first
                // (by the same share), so a full charge always goes the way you pointed.
                const m = Math.hypot(c.hx, c.hy), ux = c.hx / m, uy = c.hy / m, V = marionetteV(c.held), keep = MARIONETTE_CANCEL_SCALES ? 1 - V / MARIONETTE_V : 0;
                if (ux && ball.vx * ux < 0)
                    ball.vx *= keep;
                if (uy && ball.vy * uy < 0)
                    ball.vy *= keep;
                ball.vx += ux * V;
                ball.vy += uy * V;
                ball.pull = { t: MARIONETTE_FX, ux, uy, col: this.color };
                for (const d of decoys) // the campaign swarm: every death ball this player owns gets the same shove
                    if (d.swarm && d.owner === this) {
                        if (ux && d.vx * ux < 0)
                            d.vx *= keep;
                        if (uy && d.vy * uy < 0)
                            d.vy *= keep;
                        d.vx += ux * V;
                        d.vy += uy * V;
                        d.pull = { t: MARIONETTE_FX, ux, uy, col: this.color };
                    }
                this.cd.marionette = MARIONETTE_COOLDOWN;
            } else if (c.type === 'decoy') {
                // The lookalike appears where the cast began (replacing this team's previous one). If we are still standing in it we are pushed out the way the
                // arrow(s) pointed at the press, exactly like plinko.
                if (!this.sim)
                    spawnDecoy(this, c.x, c.y);
                this.pushOutOf(c.x, c.y, BALL_R * STG.ballScale, c);
                this.cd.decoy = DECOY_COOLDOWN;
            } else if (c.type === 'arrow') {
                if (!this.sim)
                    fireArrow(this, c);
                this.cd.arrow = ARROW_COOLDOWN;
            } else if (c.type === 'barbwire') {
                this.cd.barbwire = Math.min(c.roped, BARBWIRE_MAX_T) * BARBWIRE_CD_RATIO; // proportional to how long the wire was out
            } else if (c.type === 'bat') {
                this.cd.bat = BAT_COOLDOWN; // the cooldown starts when the swing ends
            } else if (c.type === 'mine') {
                if (placeMine(this, c))
                    this.cd.mines = MINE_COOLDOWN;
            } else if (c.type === 'accelerator') {
                const node = placeStatic('accelerator', this, c.x, c.y, { echo: !!(this.echo && this.echo.id === 'accelerator') });
                this.pushOutOf(node.x, node.y, ACCELERATOR_NODE_R, c);
                this.cd.accelerator = ACCELERATOR_COOLDOWN;
            }
        }
    },
    // Each tick: queue / start abilities from the key presses, then advance every running cast.
    stepCasts(ball) {
        const k = this.keys;
        // Start a cast. Each active special has its own key; a press of either starts that ability, unless a cast is already running (then it is ignored, like today).
        // To let the instant abilities (warp, awakened, explode) fire mid-cast, test them here before the `!this.cast` check.
        this.echoStep(); // Echo: a copied special runs out / hands the slot back (physics/echo.js)
        const slots = this.slots().sort((a, b) => (a[1] === 'echo') - (b[1] === 'echo')), prev = { sp: this.prevSp, sp2: this.prevSp2 }; // (Echo's slot last: pressed in the same moment as the special it copies, it copies it)
        for (const [key, id] of slots)
            if (id === 'arrow' && k[key] && this.cd.arrow > 0)
                this.arrowQueued = key; // held during cooldown: queue the next cast (arrowQueued holds the key it was queued on)
        if (this.arrowQueued && !k[this.arrowQueued])
            this.arrowQueued = false;
        for (let [key, id] of slots) {
            if (this.casts.some(c => c.key === key))
                continue; // that key already has a cast running
            if (this.casting('paint') && id !== 'paint')
                continue; // painting: the other special's key is locked (the arrows and weight are the brush's)
            if (this.thornT > 0 && id !== 'thorns')
                continue; // Thorns: the other special's key is locked while the spikes are out (what needs no key keeps working)
            let echoed = false;
            if (id === 'echo') { // Echo: become the last special used, and press that
                if (!(k[key] && !prev[key]))
                    continue;
                id = this.echoBegin(key);
                if (!id)
                    continue;
                echoed = true;
            }
            const pressed = k[key] && !prev[key], queued = id === 'arrow' && this.arrowQueued === key && this.cd.arrow <= 0, repeat = BOOMERANG_HOLD && id === 'boomerang' && k[key];
            if (!pressed && !queued && !repeat)
                continue;
            const viaEchoKey = !!(this.echo && this.echo.id === id && key === this.echoKey()), nCasts = this.casts.length;
            const started = this.echo && this.echo.id === id && !viaEchoKey ? this.echoSwap(id, () => this.startAbility(id, key, ball)) : this.startAbility(id, key, ball); // (the real special beside its own Echo copy uses its own cooldown)
            for (let ci = nCasts; ci < this.casts.length; ci++)
                this.casts[ci].ech = viaEchoKey; // which of the two it belongs to, for when it finishes
            if (started && queued)
                this.arrowQueued = false; // (if the aiming rule refused it, the queue stays and tries again)
            if (started && !this.sim)
                echoNote(id); // (Echo copies the last special that really started)
            else if (echoed && !ECHO_HELD.includes(id))
                this.echoEnd(); // the copy could not start: nothing spent, the slot is Echo again
        }
        for (const c of this.casts.slice()) { // (a copy: a cast removes itself from the list when it ends)
            const cid = c.type === 'mine' ? 'mines' : c.type;
            if (this.echo && this.echo.id === cid && !c.ech)
                this.echoSwap(cid, () => this.stepCast(c, k, ball)); // a cast of the real special, running beside the copy: its cooldown, not the copy's
            else
                this.stepCast(c, k, ball);
        }
        this.prevSp = k.sp;
        this.prevSp2 = k.sp2;
    },
});

// Smoke Screen, the buff: while a smoker stands inside their own cloud, projectiles pass straight through them (arrows, boomerangs, fireballs, blocks, decoys...).
// smokeReach is the cloud's current radius (it billows out in SMOKE_FADE s and shrinks away in the last SMOKE_FADE s); render/smoke.js draws exactly this, so what you see is what protects you.
// The death ball itself is NOT a projectile: smoke does not save you from it.
function smokeReach(p, t = p.smokeT) { // t = the time left on the cloud being measured
    const fin = Math.max(0, Math.min(1, (SMOKE_T - t) / SMOKE_FADE)), fout = Math.min(1, t / SMOKE_FADE);
    return SMOKE_R * (1 - (1 - fin) * (1 - fin)) * (0.55 + 0.45 * fout);
}
function smokeClouds(p) { // every cloud p has out: their own, and an Echo copy's
    const out = [];
    if (p.smokeT > 0)
        out.push({ t: p.smokeT, x: p.smokeX, y: p.smokeY });
    if (p.smokeET > 0)
        out.push({ t: p.smokeET, x: p.smokeEX, y: p.smokeEY });
    return out;
}
function smogged(p) { // true while p is a smoker standing inside their cloud (the rim is skipped, like the part of the cloud that hides things)
    return p.alive && smokeClouds(p).some(c => Math.hypot(p.x - c.x, p.y - c.y) <= Math.max(p.r, smokeReach(p, c.t) * 0.9));
}
