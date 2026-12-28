    // ROGUELIKE AUGMENTS - the special-specific skill-tree effects (the numbers live in ROGUE_PERKS, game/rogue.js; rogueRecalc() puts them in rogue.mods.fx). Nothing in the physics files is edited:
// everything here is done from rogueAugTick() (called once per live tick of a fight, from rogueTick) or by wrapping Player.prototype.explode when a run starts.
//   DASH        dashInv: you cannot be hurt while dashing (and a moment after).
//   EXPLODE     chain: your arrows, boomerangs, orbiters and decoys detonate with it.   echo: the blast fires again a moment later.   (rogueBlast = the Explode blast, centred anywhere)
//   ARROW       blastTips: an arrow that sticks into the world detonates.
//   DECOY       decoyScore: your decoys can score in the enemy goal.   booby: a decoy blows up when an enemy comes near it.
//   BARBWIRE    anchors / web / razor: casting plants anchor points. While you are roped, wires run from you to every anchor and kill what they touch; web: the wires between the
//               anchors kill too; razor: those anchor-to-anchor wires kill all the time.
//   MARIONETTE  yank / stun: the shove also hurls (and stuns) the enemy player.
//   BOOMERANG   orbit: that many boomerangs circle you for good, shoving whatever they touch.
//   PLINKO      pegSize / pegLife (999 = never fade) / pegStun / pegKill: bigger, longer-lived pegs that stun or kill the enemy that touches them.
//   WARP        warpBack (a return marker where you left), warpOut / warpBlast (blasts at both ends), warpStun.
//   BAT         batArc (wider swing), batPower (things hit go faster), batCut (a full charge shrinks a player 25% like the katana; 2 = kills one that is already smallest). Done by replacing
//               batStep / batAngleAt (both plain functions in physics/player-casts.js) with copies that read the bat's own multipliers, so what you see is what hits.
//   AWAKENED    awakeSize / awakeSpeed / awakeLong.      ARROW   arrowN / arrowSend (player fields, rogue.js) + homing (arrows curve towards the enemy) + blastTips.
//   DECOY       decoySize.   EXPLODE  over (a bigger second blast) / concuss (stun).   MARIONETTE  pullBoost.   BOOMERANG  boomBlast / orbStun / orbKill.   BARBWIRE  anchorT / anchorBlast.
//   DASH        dashBlast.
const ROGUE_FX = { blasts: [], wires: [], timers: [], hooked: false };
const rogueEnemies = me => players.filter(q => q.alive && q.team !== me.team);
// The Explode blast (physics/player-specials.js), centred on (x, y) and scaled by power: pushes enemy players, the death ball, decoys, arrows and blocks. skip = a body that is not pushed.
function rogueWarpNew(F, me) { // true on the first tick of a teleport. me.warpFx is a NEW object each tick while it fades (its t counts down), so compare t, not identity
    const w = me.warpFx;
    if (!w) {
        F.wfxT = 0;
        return false;
    }
    const fresh = w.t > (F.wfxT || 0) + 1e-9;
    F.wfxT = w.t;
    return fresh;
}
function rogueBlast(owner, x, y, power = 1, skip = null) {
    const R = EXPLODE_R * (0.6 + 0.4 * power), hits = [];
    const blast = q => {
        if (q === skip)
            return;
        const isArrow = q.stuck !== undefined, qr = q.r === undefined ? ARROW_R : q.r;
        if (isArrow && (q.immune > 0 || q.owner === owner))
            return;
        const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy), reach = R + qr;
        if (d > reach)
            return;
        const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, pw = Math.pow(1 - Math.min(1, d / reach), EXPLODE_FALLOFF);
        let kick = (EXPLODE_KICK_MIN + (EXPLODE_KICK_MAX - EXPLODE_KICK_MIN) * pw) * power;
        const into = Math.min(0, q.vx * nx + q.vy * ny), mx = q.vx - into * nx, my = q.vy - into * ny, ms = Math.hypot(mx, my);
        let ux = nx, uy = ny;
        if (ms > 1e-6) {
            const w = Math.min(1, ms / EXPLODE_AMP_SPEED) * EXPLODE_AMP_BLEND;
            ux = nx * (1 - w) + (mx / ms) * w;
            uy = ny * (1 - w) + (my / ms) * w;
            const m = Math.hypot(ux, uy) || 1;
            ux /= m;
            uy /= m;
            kick += ms * EXPLODE_AMP_GAIN * power;
        }
        hits.push(q);
        if (isArrow)
            arrowKnock(q, q.vx + ux * kick, q.vy + uy * kick);
        else {
            q.vx += ux * kick;
            q.vy += uy * kick;
            if (q === ball)
                ball.lastGrab = owner.id;
        }
        if (q.boost !== undefined) {
            const s = Math.hypot(q.vx, q.vy);
            if (s > BALL_VMAX)
                liftBallCap(q, s);
        }
    };
    for (const q of rogueEnemies(owner))
        blast(q);
    blast(ball);
    for (const d of decoys)
        if (!d.dead)
            blast(d);
    for (const a of projOf('arrow'))
        blast(a);
    for (const k of projOf('block'))
        blast(k);
    ROGUE_FX.blasts.push({ x, y, r: R, t: 0.4 });
    return hits.length;
}
// Everything of yours that can go off with an Explode: arrows (stuck ones too), boomerangs, orbiters, and your decoys.
const rogueChainSources = me => [...projectiles.filter(p => p.owner === me && (p.type === 'arrow' || p.type === 'boomerang' || p.type === 'orbiter')), ...decoys.filter(d => d.owner === me && !d.swarm && !d.dead)].slice(0, 8);
function rogueOnExplode(me, fx) { // Player.explode was just called for a player who has perks (seat 0 of the Ascent, or anyone with Ascend)
    fx = fx || (typeof rogueFxOf === 'function' ? rogueFxOf(me) : null); if (!fx) return;
    if (fx.over)
        rogueBlast(me, me.x, me.y, fx.over);
    if (fx.concuss)
        for (const q of rogueEnemies(me))
            if (Math.hypot(q.x - me.x, q.y - me.y) < EXPLODE_R + q.r)
                q.stunT = Math.max(q.stunT || 0, fx.concuss);
    if (fx.chain)
        for (const s of rogueChainSources(me))
            rogueBlast(me, s.x, s.y, fx.chain, s);
    if (fx.echo)
        ROGUE_FX.timers.push({ t: fx.echo, fn() {
            if (!me.alive)
                return;
            rogueBlast(me, me.x, me.y, 0.8);
            if (fx.chain)
                for (const s of rogueChainSources(me))
                    rogueBlast(me, s.x, s.y, fx.chain * 0.8, s);
        } });
}
function rogueInstallHooks() { // once: wrap Explode, register the orbiting boomerang as a projectile type
    if (ROGUE_FX.hooked || typeof Player === 'undefined')
        return;
    ROGUE_FX.hooked = true;
    const orig = Player.prototype.explode;
    Player.prototype.explode = function () {
        orig.call(this);
        const fx = rogueFxOf(this);
        if (fx && !this.sim)
            rogueOnExplode(this, fx);
    };
    batAngleAt = rogueBatAngleAt;                   // the wider swing: the physics and the renderer both ask these two
    batStep = rogueBatStep;
    PROJ_TYPES.orbiter = { // BOOMERANG skill tree: it rides a circle round its owner and shoves whatever it meets (the return leg of a boomerang: heavy)
        r: BOOMERANG_R, life: Infinity, swappable: false,
        steer(b) {
            const o = b.owner;
            if (!o || !o.alive || !rogueFxOf(o))
                return 'remove';
            b.rot += BOOMERANG_SPIN * DT;
            const a = ROGUE_FX.orbA + b.slot * Math.PI * 2 / b.n, R = o.r + 34;
            b.vx = (o.x + Math.cos(a) * R - b.x) / DT;
            b.vy = (o.y + Math.sin(a) * R - b.y) / DT;
            b.phase = 1;
            b.ang = a + Math.PI / 2;
        },
        sub(b) { boomBump(b); },
    };
}
// ---- the bat: copies of batAngleAt / batStep (physics/player-casts.js) that take the swing's arc multiplier (c.arcMul) and the batter's power / cut fields (p.rgBatPower, p.rgBatCut) ----
function rogueBatAngleAt(c, f) {
    f = Math.max(0, Math.min(1, f));
    const e = f * f * (3 - 2 * f), s = (Math.cos(c.ang) >= 0 ? 1 : -1) * (c.inv ? -1 : 1), half = BAT_ARC * (c.arcMul || 1) / 2, back = half + BAT_WIND * c.charge;
    return c.ang - s * back + s * (back + half) * e;
}
function rogueBatStep(p, c, ball) {
    const f = 1 - c.t / c.t0, th = batAngleAt(c, f), prev = batAngleAt(c, f - DT / c.t0), targets = [ball], arc = BAT_ARC * (c.arcMul || 1);
    if (!p.sim) {
        targets.push(...decoys);
        for (const q of players)
            if (q !== p && q.alive && (BAT_HITS_TEAMMATES || q.team !== p.team))
                targets.push(q);
        for (const k of projOf('block'))
            if (!k.broken)
                targets.push(k);
        for (const a of projOf('arrow'))
            if (BAT_HITS_STUCK_ARROWS || !a.stuck)
                targets.push(a);
    }
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const ax = Math.cos(c.ang), ay = Math.sin(c.ang);
    const s = (ax >= 0 ? 1 : -1) * (c.inv ? -1 : 1), stepAng = Math.abs(wrap(th - prev));
    for (let i = 0; i < targets.length; i++) {
        const b = targets[i], isArrow = b.stuck !== undefined, bit = isArrow ? 0 : 1 << i;
        if (isArrow ? b.immune > 0 : c.hits & bit)
            continue;
        const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
        if (d > BAT_REACH + b.r)
            continue;
        const slack = Math.asin(Math.min(1, b.r / Math.max(d, 1e-6)));
        const ang = Math.atan2(dy, dx);
        if (arc < Math.PI * 2 && Math.abs(wrap(ang - c.ang)) > arc / 2 + slack)
            continue;
        const along = s * wrap(ang - prev);
        if (along < -slack - BAT_HIT_MARGIN || along > stepAng + slack + BAT_HIT_MARGIN)
            continue;
        c.hits |= bit;
        const isPlayer = b instanceof Player, ox = d > 1 ? dx / d : ax, oy = d > 1 ? dy / d : ay;
        let ux = ax * BAT_AIM_W + ox * (1 - BAT_AIM_W), uy = ay * BAT_AIM_W + oy * (1 - BAT_AIM_W);
        const m = Math.hypot(ux, uy) || 1;
        ux /= m;
        uy /= m;
        const pow = (1 + BAT_CHARGE_BONUS * c.pow) * (1 + (p.rgBatPower || 0)), sp = Math.hypot(b.vx, b.vy);
        const out = isArrow ? Math.min(BAT_ARROW_VMAX + BAT_VMAX_CHARGE * c.pow, (BAT_ARROW_V + BAT_ARROW_KEEP * sp) * pow)
            : isPlayer ? Math.min(BAT_PLAYER_VMAX * pow, (BAT_PLAYER_V + BAT_PLAYER_KEEP * sp) * pow) : Math.min(Math.max(sp, (BAT_VMAX + BAT_VMAX_CHARGE * c.pow) * (1 + (p.rgBatPower || 0))), (BAT_V + BAT_KEEP * sp) * pow);
        const nvx = ux * out + p.vx * BAT_CARRY, nvy = uy * out + p.vy * BAT_CARRY;
        if (isPlayer && BAT_OVERCHARGE && c.pow >= BAT_OVERCHARGE_MIN)
            b.overcharge();
        if (isPlayer && p.rgBatCut && c.pow >= 0.95 && !p.sim && typeof katanaCut === 'function') // a full charge: the katana's cut
            p.rgBatCut >= 2 ? katanaCutOrKill(b, b) : katanaCut(b, b);
        if (isArrow)
            arrowKnock(b, nvx, nvy, ARROW_DEFLECT_TEAM ? p.team : null, ARROW_DEFLECT_TEAM ? p : null);
        else {
            const ovx = b.vx, ovy = b.vy;
            b.vx = nvx;
            b.vy = nvy;
            if (b === ball && !p.sim)
                ball.lastGrab = p.id;
            if (b.type === 'block') {
                const cd2 = Math.max(p.r, d - b.r);
                bkSpin(b, p.x + ox * cd2, p.y + oy * cd2, nvx - ovx, nvy - ovy);
            }
        }
        if (b.boost !== undefined) {
            const sp2 = Math.hypot(b.vx, b.vy);
            if (sp2 > BALL_VMAX)
                liftBallCap(b, sp2);
        }
        if (b === ball)
            b.pull = { t: BAT_FX, ux, uy, col: p.color };
        if (!p.sim) {
            const cd = Math.max(p.r, d - b.r);
            events.onBatHit(p, b, p.x + (d > 1 ? dx / d : ax) * cd, p.y + (d > 1 ? dy / d : ay) * cd, ux, uy, Math.min(1, Math.hypot(b.vx, b.vy) / BAT_VMAX));
        }
    }
}
function rogueSegHit(q, ax, ay, bx, by) { return distToSeg(q.x, q.y, ax, ay, bx, by) < q.r + BARBWIRE_HALF_W; }
function rogueAugReset(me = allPlayers[0]) { // a fight starts (rogueStartFight, after the match was reset), or an Ascend holder gets their first perk
    Object.assign(ROGUE_FX, { blasts: [], wires: [], timers: [], anchors: [], ghostT: 0, prevMar: me.cd.marionette, wfxT: me.warpFx ? me.warpFx.t : 0, orbA: 0, prevDash: 0, sized: false });
    rogueInstallHooks();
}
function rogueSetSize(p, s) { // Awakened's growth: Split's size field (s = share of full area), kept by `cut`
    const old = p.r;
    p.s = s;
    p.r = splitR(s);
    p.cut = s !== 1;
    if (p.ground)
        p.y += old - p.r;
}
const rogueNearestFoe = (me, x, y) => rogueEnemies(me).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
function rogueAugTick(me, M) {
    const fx = M.fx, F = ROGUE_FX, foes = rogueEnemies(me);
    if (!F.anchors)
        rogueAugReset(me);
    for (const b of F.blasts)
        b.t -= DT;
    F.blasts = F.blasts.filter(b => b.t > 0);
    for (const t of F.timers)
        t.t -= DT;
    for (const t of F.timers.filter(t => t.t <= 0))
        t.fn();
    F.timers = F.timers.filter(t => t.t > 0);
    F.orbA += 4.2 * DT;
    const stunned = (q, t) => { q.stunT = Math.max(q.stunT || 0, t); };
    const killable = q => !(q.invT > 0) && !(q.awakeT > 0) && !smogged(q);
    me.rgBatPower = fx.batPower || 0;                // (read by the bat's copy of batStep)
    me.rgBatCut = fx.batCut || 0;
    const bc = me.casting('bat');
    if (bc && bc.arcMul === undefined)
        bc.arcMul = fx.batArc || 1;
    // DASH: invulnerable while dashing (the casting windup counts) and for dashInv seconds after it goes off. (invT stays above the 0.3 the respawn rule looks at, and is cleared again after.)
    if (fx.dashInv) {
        if (me.casting('dash') || me.dashT > 0)
            F.ghostT = Math.max(F.ghostT, fx.dashInv);
        if (F.ghostT > 0) {
            F.ghostT -= DT;
            me.invT = Math.max(me.invT, 0.4);
            if (F.ghostT <= 0 && me.invT <= 0.4)
                me.invT = 0;
        }
    }
    if (fx.dashBlast && me.dashT > 0 && !(F.prevDash > 0))
        rogueBlast(me, me.x, me.y, fx.dashBlast);
    F.prevDash = me.dashT;
    // AWAKENED: bigger, faster, longer
    const awake = me.awakeT > 0 && me.alive;
    if (fx.awakeSpeed)
        me.speedMul = (1 + M.speed) * (awake ? 1 + fx.awakeSpeed : 1);
    if (fx.awakeLong && awake)
        me.awakeT += DT * fx.awakeLong;
    if (F.sized && me.s === 1)
        F.sized = false;
    if (me.alive && (fx.awakeSize || F.sized)) {
        const want = awake ? 1 + fx.awakeSize : 1;
        if (Math.abs(me.s - want) > 1e-6) {
            rogueSetSize(me, want);
            F.sized = want !== 1;
        }
    }
    // DECOY: size, scoring (only in the enemy half: in yours the goal veils still hold, so there are no own goals) and the booby trap
    for (const d of decoys) {
        if (d.owner !== me || d.swarm || !d.decoy)
            continue;
        if (fx.decoySize && !d.rgS) {
            d.rgS = true;
            d.r *= fx.decoySize;
            if (d.m)
                d.m *= fx.decoySize * fx.decoySize;
        }
        if (fx.decoyScore)
            d.second = sideSwap(me.team) === 0 ? d.x > NETX : d.x < NETX;
        if (fx.booby && !d.rgB && foes.some(q => Math.hypot(q.x - d.x, q.y - d.y) < 150 + d.r)) {
            d.rgB = true;
            rogueBlast(me, d.x, d.y, fx.booby, d);
        }
    }
    // ARROW: homing and blast tips
    if (fx.homing) {
        const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
        for (const a of projOf('arrow')) {
            const sp = Math.hypot(a.vx, a.vy), foe = a.owner === me && !a.stuck && sp > 200 ? rogueNearestFoe(me, a.x, a.y) : null;
            if (!foe)
                continue;
            const cur = Math.atan2(a.vy, a.vx), diff = wrap(Math.atan2(foe.y - a.y, foe.x - a.x) - cur), ang = cur + Math.max(-fx.homing * DT, Math.min(fx.homing * DT, diff));
            a.vx = Math.cos(ang) * sp;
            a.vy = Math.sin(ang) * sp;
            a.ang = ang;
        }
    }
    if (fx.blastTips)
        for (const a of projOf('arrow'))
            if (a.owner === me && a.stuck && !a.rgB) {
                a.rgB = true;
                rogueBlast(me, a.x, a.y, fx.blastTips);
            }
    // BARBWIRE: anchors and wires
    const wc = me.casting('barbwire');
    if (wc && !wc.rg) {
        wc.rg = true;
        if (fx.anchors) {
            F.anchors.push({ x: me.x, y: me.y, t: 20 * (fx.anchorT || 1) });
            while (F.anchors.length > fx.anchors)
                F.anchors.shift();
        }
    }
    for (const a of F.anchors) {
        a.t -= DT;
        if (fx.anchorBlast && !a.rgB && foes.some(q => Math.hypot(q.x - a.x, q.y - a.y) < 130)) {
            a.rgB = true;
            rogueBlast(me, a.x, a.y, fx.anchorBlast);
        }
    }
    F.anchors = F.anchors.filter(a => a.t > 0);
    F.wires = [];
    if (F.anchors.length && me.alive) {
        const roped = !!wc && !!(me.rope || (me.pending && me.keys.z));
        if (roped)
            for (const a of F.anchors)
                F.wires.push({ ax: me.x, ay: me.y, bx: a.x, by: a.y });
        if ((wc && fx.web) || fx.razor)
            for (let i = 0; i + 1 < F.anchors.length; i++)
                F.wires.push({ ax: F.anchors[i].x, ay: F.anchors[i].y, bx: F.anchors[i + 1].x, by: F.anchors[i + 1].y, soft: !wc && !fx.razor });
        for (const w of F.wires)
            for (const q of foes)
                if (q.alive && !(q.invT > 0) && !smogged(q) && rogueSegHit(q, w.ax, w.ay, w.bx, w.by))
                    campaignKill(q);
    }
    // MARIONETTE: the shove (ball.pull is set when it fires) also hurls the enemy, and can push the ball harder
    const cm = me.cd.marionette;
    if (F.prevMar !== undefined && cm > F.prevMar + 1 && ball.pull && ball.pull.t > 0) {
        if (fx.pullBoost) {
            ball.vx += ball.pull.ux * MARIONETTE_V * fx.pullBoost;
            ball.vy += ball.pull.uy * MARIONETTE_V * fx.pullBoost;
        }
        if (fx.yank || fx.stun)
            for (const q of foes) {
                q.vx += ball.pull.ux * MARIONETTE_V * (fx.yank || 0.5);
                q.vy += ball.pull.uy * MARIONETTE_V * (fx.yank || 0.5);
                if (fx.stun)
                    stunned(q, fx.stun);
                campaignPop('YANKED', q.x, q.y - 40);
            }
    }
    F.prevMar = cm;
    // BOOMERANG: turnaround blasts, and the orbiters (respawned whenever one is missing: the round reset clears every projectile)
    if (fx.boomBlast)
        for (const p of projOf('boomerang'))
            if (p.owner === me && p.phase === 1 && !p.rgT) {
                p.rgT = true;
                rogueBlast(me, p.x, p.y, fx.boomBlast);
            }
    if (fx.orbit && me.alive && !me.sim) {
        const mine = projectiles.filter(p => p.type === 'orbiter' && p.owner === me);
        if (mine.length < fx.orbit)
            for (let i = 0; i < fx.orbit; i++)
                if (!mine.some(p => p.slot === i)) {
                    const a = F.orbA + i * Math.PI * 2 / fx.orbit;
                    spawnProjectile('orbiter', me, me.x + Math.cos(a) * (me.r + 34), me.y + Math.sin(a) * (me.r + 34), 0, 0, { slot: i, n: fx.orbit, rot: 0, phase: 1, sp: BOOMERANG_V });
                }
        for (const p of mine) {
            p.n = fx.orbit;
            for (const q of foes)
                if (Math.hypot(q.x - p.x, q.y - p.y) < p.r + q.r + 2) {
                    if (fx.orbKill && killable(q))
                        campaignKill(q);
                    else if (fx.orbStun && !(q.rgOrb > 0)) {
                        stunned(q, fx.orbStun);
                        q.rgOrb = 1;
                    }
                }
        }
    }
    for (const q of foes)
        if (q.rgOrb > 0)
            q.rgOrb -= DT;
    // PLINKO: bigger, longer-lived pegs that stun or kill
    for (const q of pegs) {
        if (q.owner !== me)
            continue;
        if (!q.rgL) {
            q.rgL = true;
            if (fx.pegSize)
                q.r *= fx.pegSize;
            if (fx.pegLife)
                q.life *= fx.pegLife;
        }
        for (const e of foes)
            if (Math.hypot(e.x - q.x, e.y - q.y) < e.r + q.r + 2) {
                if (fx.pegKill && killable(e))
                    campaignKill(e);
                else if (fx.pegStun && !(e.rgPeg > 0)) {
                    stunned(e, fx.pegStun);
                    e.rgPeg = 1;
                }
            }
    }
    for (const e of foes)
        if (e.rgPeg > 0)
            e.rgPeg -= DT;
    // WARP: blasts at both ends, a stun, and the return marker
    if (rogueWarpNew(F, me)) {                 // (once per teleport: the game rebuilds me.warpFx every tick while its rings fade)
        const w = me.warpFx;
        if (fx.warpBlast)
            rogueBlast(me, w.bx, w.by, fx.warpBlast);
        if (fx.warpOut)
            rogueBlast(me, w.ax, w.ay, fx.warpOut);
        if (fx.warpStun)
            for (const q of foes)
                if (Math.hypot(q.x - w.bx, q.y - w.by) < EXPLODE_R * 1.2)
                    stunned(q, fx.warpStun);
        if (fx.warpBack)
            me.warp = { x: w.ax, y: w.ay };
    }
}
