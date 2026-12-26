// PHYSICS - LIGHTNING: a storm cloud you charge and steer, then a strike down (or up) the whole arena. Never draws (render/lightning.js does). Tuning: special-constants.js (LIGHTNING_*). Load after echo.js.
//
// HOW IT PLAYS
//   Hold the key: a cast { type: 'lightning', held, cx, cv, up } starts. cx is the CLOUD's x (it starts above you, on the ceiling); the left / right arrows steer it (the velocity eases, so it curves).
//   While it is out you cannot run (the arrows are the cloud's), but jumping, grappling and everything else work. The charge is held / LIGHTNING_CHARGE_T, 0..1.
//   Let go (or hold LIGHTNING_HOLD_MAX s): the STRIKE. Its hitbox is a column LIGHTNING_W wide from the ceiling down to the floor under the cloud, plus a half-circle of radius LIGHTNING_CAP_R on the floor
//   (the cloud is on the ceiling, so the whole height is covered). With WEIGHT held (up) the hitbox is the same column but the half-circle is on the CEILING, and everything is thrown up.
//   It hits once, at that instant, and is then only drawn (lightning.strikes, for LIGHTNING_FX_T s: saved with the game state, simstate.js):
//     - enemy players inside are stunned (fighterStun: Awakened shrugs it off), LIGHTNING_STUN_MIN .. LIGHTNING_STUN_MAX s with the charge (0.5 .. 2), and thrown LIGHTNING_PLAYER_V the way the strike goes;
//     - every projectile (arrows, boomerangs, blocks, fireballs), decoy and the death ball inside has its vertical speed set to at least LIGHTNING_DROP_MIN .. LIGHTNING_DROP_MAX (down, or up) with the charge;
//     - at a FULL charge the enemies are OVERCHARGED (Player.overcharge: the grapple is torn away and locked out, like using all of it up) and projectiles and decoys are destroyed. The death ball (and a campaign swarm ball) is only slammed.
//   Teammates of the caster are never stunned. The cooldown starts at the release (LIGHTNING_CD_MIN .. LIGHTNING_COOLDOWN s with the charge); a cast that is stunned away is simply lost.

const lightning = { seq: 0, strikes: [] }; // strikes: [{ id, x, up, fy, charge, full, t, team, owner, hits }]
function clearLightning() { lightning.strikes.length = 0; }

// The height of the ground under x (the ramps and the middle peak are what is above the flat floor).
function lightFloorY(x) {
    let y = FLOOR_Y;
    for (const [x1, y1, x2, y2] of SEGS) {
        if (x2 === x1 || x < Math.min(x1, x2) || x > Math.max(x1, x2))
            continue;
        y = Math.min(y, y1 + (y2 - y1) * (x - x1) / (x2 - x1));
    }
    return y;
}
const lightCloudLimits = () => (STG.wallless ? [0, W] : [PL, W - PL]); // (the cloud sits between the goal juts)

// Is a circle (x, y, r) inside this strike? The column (LIGHTNING_W wide, ceiling to the ground under it) plus a disc of radius LIGHTNING_CAP_R round the strike's end point, cut off by the ground:
// the disc only exists in the air, so on a slope (the middle peak) it follows the slope and is flush with it, instead of being a flat-based half circle that cuts into it.
function lightIn(s, x, y, r = 0) {
    const gy = lightFloorY(x) + r;
    if (y > gy)
        return false;
    if (Math.abs(x - s.x) <= (s.w || LIGHTNING_W) / 2 + r && y >= -r)
        return true;
    return Math.hypot(x - s.x, y - (s.up ? 0 : s.fy)) <= (s.cr || LIGHTNING_CAP_R) + r && y >= -r;
}
// The strike's outline, for drawing: x samples from the left to the right, each with the top and bottom of the hit area at that x (the column and the disc as ONE shape, no hole where they overlap).
function lightRegion(s, step = 4) {
    const hw = (s.w || LIGHTNING_W) / 2, R = s.cr || LIGHTNING_CAP_R, xs = [];
    for (let x = s.x - R; x <= s.x + R + 0.01; x += step)
        xs.push(x);
    xs.push(s.x - hw - 0.01, s.x - hw, s.x + hw, s.x + hw + 0.01);
    xs.sort((a, b) => a - b);
    const out = [];
    for (const x of xs) {
        const dx = Math.abs(x - s.x), gy = lightFloorY(x), d = dx <= R ? Math.sqrt(R * R - dx * dx) : -1;
        let top, bot;
        if (dx <= hw) {
            top = 0; bot = gy;
        } else if (d >= 0) {
            top = s.up ? 0 : s.fy - d;
            bot = Math.min(gy, (s.up ? 0 : s.fy) + d);
        } else
            continue;
        if (top < bot)
            out.push({ x, top: Math.max(0, top), bot });
    }
    return out;
}
const lightLerp = (a, b, t) => a + (b - a) * t;

// The skill-tree numbers of a caster (Ascent / Ascend): the bolt's width and the end disc's radius, the push, the stun and the overcharge lockout, and the charge that already counts as FULL.
function lightDims(p) {
    const fx = perkFx(p);
    return { w: LIGHTNING_W * (1 + (fx.lightW || 0)), cr: LIGHTNING_CAP_R * (1 + (fx.lightR || 0)), push: 1 + (fx.lightPush || 0), stun: fx.lightStun || 0, lock: 1 + (fx.lightLock || 0), fullAt: fx.lightFullAt || 1 };
}
function lightStrike(p, c, up) {
    const D = lightDims(p), charge = Math.max(0, Math.min(1, c.held / LIGHTNING_CHARGE_T)), full = charge >= D.fullAt - 1e-9;
    const s = { id: ++lightning.seq, x: c.cx, up, fy: lightFloorY(c.cx), charge, full, t: LIGHTNING_FX_T, team: p.team, owner: p.id, w: D.w, cr: D.cr };
    lightning.strikes.push(s);
    const dir = up ? -1 : 1, drop = lightLerp(LIGHTNING_DROP_MIN, LIGHTNING_DROP_MAX, charge) * D.push;
    const slam = q => { // the vertical speed is set to at least `drop` the strike's way (the sideways speed is kept: a shot keeps heading for the goal, only steeper)
        const vy = up ? Math.min(q.vy, -drop) : Math.max(q.vy, drop);
        if (q.type === 'arrow')
            arrowKnock(q, q.vx, vy);
        else
            q.vy = vy;
        if (q.boost !== undefined) { // a ball already flying fast: lift its speed cap for a moment (like a crash shot or a hatchet hit) so the push is not clipped
            const sp = Math.hypot(q.vx, q.vy);
            if (sp > BALL_VMAX)
                liftBallCap(q, sp);
        }
    };
    for (const q of players) // enemies: stunned, and thrown the strike's way
        if (q.alive && q.team !== p.team && lightIn(s, q.x, q.y, q.r)) {
            fighterStun(q, { t: lightLerp(LIGHTNING_STUN_MIN, LIGHTNING_STUN_MAX, charge) + D.stun });
            if (q.awakeT <= 0) {
                if (full) {
                    q.overcharge(); // a full charge also OVERCHARGES them: their grapple is torn away and locked out, as if they had used all of it up
                    q.gCool *= D.lock; // (skill tree: a longer lockout)
                }
                const pv = LIGHTNING_PLAYER_V * D.push;
                q.vy = up ? Math.min(q.vy, -pv) : Math.max(q.vy, pv);
                q.shockT = LIGHTNING_FX_T + (full ? 0.8 : 0.3);
                q.shockO = full;
            }
        }
    if (lightIn(s, ball.x, ball.y, ball.r)) {
        slam(ball);
        ball.lastGrab = p.id; // (a strike counts as a touch: campaign grazes and passes)
    }
    const gone = [];
    for (const d of decoys)
        if (!d.dead && lightIn(s, d.x, d.y, d.r)) {
            if (full && !d.swarm)
                gone.push(d);
            else
                slam(d);
        }
    for (const a of projectiles) {
        const tail = a.type === 'arrow' ? [a.x - Math.cos(a.ang) * ARROW_LEN, a.y - Math.sin(a.ang) * ARROW_LEN] : null;
        if (!(lightIn(s, a.x, a.y, a.r) || (tail && lightIn(s, tail[0], tail[1], a.r))))
            continue;
        if (full)
            gone.push(a);
        else if (!a.stuck)
            slam(a);
    }
    for (const o of gone) { // destroyed
        if (o.type === 'block')
            removeBlock(o);
        else if (o.type) {
            const i = projectiles.indexOf(o);
            if (i >= 0)
                projectiles.splice(i, 1);
        } else
            removeDecoy(o);
    }
    if (gone.length)
        rebuildStuck();
    if (!p.sim && typeof events !== 'undefined')
        events.onImpact(p, s.x, up ? 0 : s.fy, 0, dir * -1, 600 + 600 * charge); // the renderer's spark burst where the end cap lands
    return s;
}

mixin(Player, {
    // The cloud, every tick while the key is held (called from stepCast in player-casts.js).
    lightningStep(c, k, held) {
        c.held += DT;
        if (!this.alive || this.stunT > 0) { // dead or stunned: the storm is lost
            this.endCast(c);
            return;
        }
        const ax = (k.r ? 1 : 0) - (k.l ? 1 : 0), [lo, hi] = lightCloudLimits();
        c.cv += (ax * LIGHTNING_CLOUD_V - c.cv) * Math.min(1, LIGHTNING_CLOUD_TURN * DT);
        c.cx = Math.max(lo, Math.min(hi, c.cx + c.cv * DT));
        if (c.cx <= lo || c.cx >= hi)
            c.cv = 0;
        if (k.x)
            c.xAt = c.held; // (weight let go a moment before the key still counts: the two fingers never lift in the same tick)
        c.up = !!k.x || (c.xAt !== undefined && c.held - c.xAt <= LIGHTNING_WEIGHT_GRACE);
        if (!held || c.held >= LIGHTNING_HOLD_MAX) {
            this.endCast(c);
            const s = lightStrike(this, c, c.up);
            if (!this.sim)
                echoNote('lightning'); // (the strike is when it is USED: Echo copies whichever special last did something, and a held one does it on the release)
            this.cd.lightning = lightLerp(LIGHTNING_CD_MIN, LIGHTNING_COOLDOWN, s.charge);
        }
    },
});

// Once per tick (game/rules.js update): the strikes fade out, and the shock on a hit player wears off.
function lightningStep() {
    for (let i = lightning.strikes.length - 1; i >= 0; i--)
        if ((lightning.strikes[i].t -= DT) <= 0)
            lightning.strikes.splice(i, 1);
    for (const p of players)
        if (p.shockT > 0 && (p.shockT -= DT) <= 0) {
            p.shockT = 0;
            p.shockO = false;
        }
}
