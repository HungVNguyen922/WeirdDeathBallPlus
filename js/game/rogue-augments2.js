// ROGUELIKE AUGMENTS, part 2 (Swerve, Builder, Marionette, Portal, Mines, Split, Warp). Same rules as rogue-augments.js: nothing in the physics files is edited. The effects are done
// from rogueAug2Tick() (called from rogueTick) and by wrapping three plain functions once per page (breakBlock, detonateMines; see rogueInstallHooks2).
//   SWERVE      swerveSpin (the cast spins the ball harder again)  swerveMag (extra curve for as long as the spin boost lasts)  swerveHold (the boost lasts longer)
//               swerveInject (a cast puts spin INTO the ball: at least this share of the spin cap)  swerveDecoy (your decoys curve too)
//   BUILDER     blockSize (bigger blocks)  blockBlast (a breaking block goes off like Explode)  blockHeavy (enemies touching a block are weighed down)  blockDur (sturdier)
//   MARIONETTE  puppetAll (the shove also pushes your arrows, boomerangs, blocks and decoys)  puppetFoe (hold weight: the shove hurls the nearest enemy hard)
//   PORTAL      portalSize (a bigger catch radius, any body)
//   MINES       mineMax (+N mines: the extras are held by a stand-in owner, so the special's own limit never sees them)  mineRadius / mineStack (an extra push when they go off)
//   SPLIT       splitParry (a longer parry window)  splitPull (switching bodies drags things toward you)  splitInv (invulnerable at the smallest size)
//   WARP        warpBlock (a circle block where you jumped from)
//   ACCELERATOR accelMax (more nodes)  accelBoost (a stronger boost per crossing)  accelAll (one crossing = every line's boost).   HOPPER  hopInv (hurt-proof on walls / mid-hop)  hopCrash (a crash cuts 25% like the katana)
//   SMOKE       smokeSize / smokeLong / smokeSpeed.   SWAP  swapGrow (what you swapped with grows)  swapHole (it becomes a black hole: pulls everything within 2 PL; swapHoleKill: enemies reaching the middle die)
//   REEL        reelChain (things near what you reel come along)  reelAbc (a reeled-in ball is released with the Aerial Counter Boost)  reelBlast (a payout that reaches full length explodes)
const ROGUE_FX2 = { hooks: false, seen: new Set(), prevSw: undefined, swHold: 0, xT: 0, prevMar: undefined, lock: new Map(), shadow: null, prevPw: 0, prevPos: null, prevLock: 0, lastWarp: null, tick: 0, hopHit: 0, holes: [], chain: [], prevRem: 0, smokeExtra: 0, prevSmoke: undefined, smokeOn: false, lastSwap: null, ballR0: 0, ballGrowT: 0, accMax0: undefined };
function rogueAug2Reset() {
    const F = ROGUE_FX2, me = allPlayers[0];
    F.seen = new Set(); F.prevSw = undefined; F.swHold = 0; F.xT = 0; F.prevMar = undefined; F.lock = new Map(); F.shadow = null; F.prevPw = 0; F.prevPos = null; F.prevLock = 0; F.wfxT = me && me.warpFx ? me.warpFx.t : 0;
    F.tick = 0; F.holes = []; F.chain = []; F.prevRem = 0; F.smokeExtra = 0; F.prevSmoke = undefined; F.smokeOn = false; F.lastSwap = me ? me.swapFx : null; F.ballR0 = typeof ball !== 'undefined' ? ball.r : 0; F.ballGrowT = 0;
    rogueInstallHooks2();
    rogueAccelMax();
}
function rogueAccelMax(off) { // the accelerator's node limit lives on its static type: raised for a run, put back when it ends
    if (typeof STATIC_TYPES === 'undefined' || !STATIC_TYPES.accelerator)
        return;
    if (ROGUE_FX2.accMax0 === undefined)
        ROGUE_FX2.accMax0 = STATIC_TYPES.accelerator.max;
    const fx = rogueFx2();
    STATIC_TYPES.accelerator.max = ROGUE_FX2.accMax0 + (off || !fx ? 0 : Math.floor(fx.accelMax || 0));
}
const rogueFx2 = () => (typeof rogue !== 'undefined' && rogue.on && rogue.mods ? rogue.mods.fx : null);
function rogueInstallHooks2() {
    if (ROGUE_FX2.hooks)
        return;
    ROGUE_FX2.hooks = true;
    if (typeof breakBlock === 'function') {
        const orig = breakBlock;
        breakBlock = function (b) {
            const was = b.broken, fx = rogueFx2();
            orig(b);
            if (!was && fx && fx.blockBlast && b.owner === allPlayers[0])
                rogueBlast(b.owner, b.x, b.y, fx.blockBlast);
        };
    }
    if (typeof smokeReach === 'function') {         // a bigger cloud: the same function draws it and protects with it
        const orig = smokeReach;
        smokeReach = function (p) {
            const r = orig(p), fx = rogueFx2();
            return fx && fx.smokeSize && p === allPlayers[0] ? r * (1 + fx.smokeSize) : r;
        };
    }
    if (typeof STATIC_TYPES !== 'undefined' && STATIC_TYPES.accelerator && typeof segCross === 'function') {
        const T = STATIC_TYPES.accelerator, origStep = T.step;
        T.step = function (s, bodies) {
            const fx = rogueFx2();
            if (!fx || !(fx.accelBoost || fx.accelAll) || s.owner !== allPlayers[0])
                return origStep.call(this, s, bodies);
            const mine = bodies.filter(b => acceleratorBoosts(b, s));
            if (!mine.length)
                return;
            const nodes = statics.filter(o => o.type === 'accelerator' && o.owner === s.owner), lines = nodes.length * (nodes.length - 1) / 2, k = 1 + ACCELERATOR_BOOST * (1 + (fx.accelBoost || 0));
            const by = (b, f) => { b.vx *= f; b.vy *= f; if (b.sp > 0) b.sp *= f; };
            for (const o of nodes) {
                if (o.id >= s.id)
                    continue;
                for (const b of mine)
                    if (segCross(b.x - b.vx * DT, b.y - b.vy * DT, b.x, b.y, o.x, o.y, s.x, s.y)) {
                        if (fx.accelAll) {                  // one crossing = every line's boost at once (once per body per tick)
                            if (b.rgAcc !== ROGUE_FX2.tick)
                                by(b, Math.min(3.5, Math.pow(k, Math.max(1, lines))));
                            b.rgAcc = ROGUE_FX2.tick;
                        } else
                            by(b, k);
                        s.flash = o.flash = 1;
                    }
            }
        };
    }
    if (typeof detonateMines === 'function') {
        const orig = detonateMines;
        detonateMines = function (p, sel = null) {
            const fx = rogueFx2();
            if (!fx || p !== allPlayers[0])
                return orig(p, sel);
            const sh = ROGUE_FX2.shadow;
            if (sh)
                for (const m of mines)
                    if (m.owner === sh)
                        m.owner = p;                 // (the stand-in's mines go off with the rest)
            const snap = mines.filter(m => m.owner === p && (!sel || sel.includes(m))).map(m => ({ x: m.x, y: mineY(m), n: m.n }));
            const ok = orig(p, sel);
            if (ok && (fx.mineRadius || fx.mineStack))
                rogueMinePass(snap, fx);
            return ok;
        };
    }
}
// Mines: the extra push (outside the normal radius, and on top of a stack's own kick)
function rogueMinePass(snap, fx) {
    const bodies = [...players.filter(q => q.alive), ball, ...decoys.filter(d => !d.dead)];
    for (const q of bodies) {
        const qr = q.r === undefined ? 0 : q.r;
        let kx = 0, ky = 0;
        for (const m of snap) {
            const dx = q.x - m.x, dy = q.y - m.y, d = Math.hypot(dx, dy), r0 = MINE_R + qr, r1 = MINE_R * (1 + (fx.mineRadius || 0)) + qr;
            if (d > r1)
                continue;
            const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, stack = Math.pow(MINE_STACK_FACTOR, m.n - 1);
            let k = 0;
            if (d <= r0) {
                if (m.n > 1 && fx.mineStack)
                    k = stack * (MINE_KICK_MIN + (MINE_KICK_MAX - MINE_KICK_MIN) * Math.pow(1 - d / r0, MINE_FALLOFF)) * fx.mineStack * (m.n - 1);
            } else
                k = stack * (MINE_KICK_MIN + (MINE_KICK_MAX - MINE_KICK_MIN) * Math.pow(1 - Math.min(1, d / r1), MINE_FALLOFF)) * 0.8;
            kx += nx * k;
            ky += ny * k;
        }
        q.vx += kx;
        q.vy += ky;
    }
}
function rogueBlockAt(owner, x, y) { // a circle block (Builder's own shape and fields), thrown nowhere
    const sh = bkMass(bkShape('N', false, 1)), pts = sh.pts.map(([px, py]) => [Math.round(px * 100) / 100, Math.round(py * 100) / 100]);
    let bound = 0;
    for (const [px, py] of pts)
        bound = Math.max(bound, Math.hypot(px, py));
    const mine = projOf('block').filter(b => b.owner === owner);
    while (mine.length >= BUILDER_MAX)
        removeBlock(mine.shift());
    spawnProjectile('block', owner, x, y, 0, 0, { pts, r: bound, th: 0, w: 0, k2: sh.k2, tm: BALL_TM, ti: BALL_TM * sh.k2, age: 0, hitV: 0, stress: 0, rest: 0, broken: 0, lastGrab: -1, shape: 'N', dur: 1 });
}
function rogueAug2Tick(me, M) {
    const fx = M.fx, F = ROGUE_FX2, foes = rogueEnemies(me), k = me.keys || {};
    const stunned = (q, t) => { q.stunT = Math.max(q.stunT || 0, t); };
    me.thornMul = 1 + (fx.thornLong || 0); // THORNS: duration, what a kill gives back, and the free goal (physics/thorns.js reads these)
    me.thornKillCd = fx.thornKillCd || 0;
    me.thornKillT = fx.thornKillT || 0;
    me.thornFree = !!fx.thornFree;
    if (k.x)
        F.xT = 0.35;
    else
        F.xT = Math.max(0, F.xT - DT);
    // ---- SWERVE ----
    const cs = me.cd.swerve || 0;
    if (F.prevSw !== undefined && cs > F.prevSw + 0.5 && (fx.swerveSpin || fx.swerveInject || fx.swerveHold || fx.swerveDecoy)) {
        const rev = F.xT > 0 ? -1 : 1, side = me.x < NETX ? 1 : -1, cap = ballWMax({ wBoost: 1 });
        if (fx.swerveSpin)
            ball.w = Math.max(-cap, Math.min(cap, ball.w * (1 + fx.swerveSpin)));
        if (fx.swerveInject) {
            const want = fx.swerveInject * BALL_W_MAX;
            if (Math.abs(ball.w) < want)
                ball.w = (Math.sign(ball.w) || rev * side) * want;
        }
        if (fx.swerveHold)
            F.swHold = fx.swerveHold;
        if (fx.swerveDecoy)
            for (const d of decoys)
                if (d.owner === me && !d.dead) {
                    const a = 0.8 * rev * side, c = Math.cos(a), s = Math.sin(a), vx = d.vx, vy = d.vy;
                    d.vx = (vx * c - vy * s) * 1.25;
                    d.vy = (vx * s + vy * c) * 1.25;
                }
    }
    F.prevSw = cs;
    if (F.swHold > 0) {                              // the boost does not fade for a while
        F.swHold -= DT;
        ball.wBoost = 1;
    }
    if (fx.swerveMag && (ball.wBoost || 0) > 0 && ball.w) { // an extra Magnus turn on top of the ball's own
        const a = Math.max(-1, Math.min(1, ball.w / ballWMax({ wBoost: 1 }))) * fx.swerveMag * 1.1 * DT * ball.wBoost, c = Math.cos(a), s = Math.sin(a), vx = ball.vx, vy = ball.vy;
        ball.vx = vx * c - vy * s;
        ball.vy = vx * s + vy * c;
    }
    // ---- BUILDER ----
    const myBlocks = projOf('block').filter(b => b.owner === me);
    for (const b of myBlocks) {
        if (F.seen.has(b))
            continue;
        F.seen.add(b);
        if (fx.blockSize) {
            const sc = 1 + fx.blockSize;
            b.pts = b.pts.map(([x, y]) => [x * sc, y * sc]);
            b.r *= sc;
            b.k2 *= sc * sc;
            b.tm *= sc * sc;
            b.ti = b.tm * b.k2;
        }
        if (fx.blockDur)
            b.dur = (b.dur || 1) * (1 + fx.blockDur);
    }
    if (fx.blockHeavy)
        for (const e of foes)
            for (const b of myBlocks)
                if (Math.hypot(e.x - b.x, e.y - b.y) < b.r + e.r + 6) {
                    e.vx *= 1 - 0.01 * fx.blockHeavy;
                    e.vy += 380 * fx.blockHeavy * DT;
                    break;
                }
    // ---- MARIONETTE ----
    const cm = me.cd.marionette || 0;
    if (F.prevMar !== undefined && cm > F.prevMar + 1 && ball.pull && ball.pull.t > 0) {
        const ux = ball.pull.ux, uy = ball.pull.uy;
        if (fx.puppetAll) {
            const mine = [...projOf('arrow'), ...projOf('boomerang'), ...projOf('block')].filter(p => p.owner === me).concat(decoys.filter(d => d.owner === me && !d.dead));
            for (const p of mine) {
                p.vx += ux * MARIONETTE_V * fx.puppetAll * 0.6;
                p.vy += uy * MARIONETTE_V * fx.puppetAll * 0.6;
            }
        }
        if (fx.puppetFoe && F.xT > 0 && foes.length) {
            let best = foes[0];
            for (const q of foes)
                if (Math.hypot(q.x - me.x, q.y - me.y) < Math.hypot(best.x - me.x, best.y - me.y))
                    best = q;
            best.vx += ux * MARIONETTE_V * fx.puppetFoe;
            best.vy += uy * MARIONETTE_V * fx.puppetFoe;
            campaignPop('PUPPETED', best.x, best.y - 40);
        }
    }
    F.prevMar = cm;
    // ---- PORTAL: a bigger catch radius (anything, any owner's portal pair that is mine) ----
    if (fx.portalSize && typeof partnerOf === 'function') {
        const big = PORTAL_R * (1 + fx.portalSize), bodies = [...players.filter(q => q.alive), ball, ...decoys.filter(d => !d.dead)];
        for (const A of portals) {
            if (A.owner !== me)
                continue;
            const B = partnerOf(A);
            if (!B)
                continue;
            for (const q of bodies) {
                const r = q.r || 0, d = Math.hypot(q.x - A.x, q.y - A.y), lk = F.lock.get(q);
                if (lk === A.id && d < big + r + 8)
                    continue;
                if (lk === A.id)
                    F.lock.delete(q);
                if (d < PORTAL_R + r + 2 || d >= big + r || q.pLock === A.id)
                    continue;                          // (inside the normal disc the game's own portal code takes it)
                const ex = Math.cos(B.ang), ey = Math.sin(B.ang), gap = PORTAL_R + r + PORTAL_EXIT_GAP, sp = Math.max(Math.hypot(q.vx, q.vy), PORTAL_MIN_V);
                q.x = B.x + ex * gap;
                q.y = B.y + ey * gap;
                q.vx = ex * sp;
                q.vy = ey * sp;
                q.pLock = B.id;
                F.lock.set(q, B.id);
                if (q.netSide !== undefined)
                    q.netSide = q.x < NETX ? 0 : 1;
            }
        }
    }
    // ---- MINES: the extras live with a stand-in owner, so the special's own cap (counted per owner) never sees them ----
    if (fx.mineMax && typeof mineCount === 'function') {
        const cap = Math.floor(fx.mineMax), shadow = F.shadow || (F.shadow = Object.create(me));
        const used = mines.filter(m => m.owner === shadow).reduce((n, m) => n + m.n, 0);
        if (mineCount(me) >= MINE_MAX) {
            const cand = mines.find(m => m.owner === me && m.n <= cap - used);
            if (cand)
                cand.owner = shadow;
        }
    }
    // ---- SPLIT ----
    const pw = me.parryWin || 0;
    if (fx.splitParry && pw > F.prevPw + 0.01 && pw >= PARRY_WINDOW - 1e-6)
        me.parryWin = pw + fx.splitParry;
    F.prevPw = me.parryWin || 0;
    if (fx.splitInv && me.s !== undefined && me.alive && me.s * SPLIT_FACTOR < SPLIT_MIN_S - 1e-9)
        me.invT = Math.max(me.invT || 0, 0.2);
    const lock = me.splitLock || 0;
    if (fx.splitPull && F.prevPos && lock > F.prevLock + 1e-6 && Math.hypot(me.x - F.prevPos.x, me.y - F.prevPos.y) > me.r * 2 + 20) {
        const ox = F.prevPos.x, oy = F.prevPos.y;
        for (const q of [ball, ...decoys.filter(d => !d.dead), ...foes]) {
            const d = Math.hypot(q.x - ox, q.y - oy);
            if (d > 320)
                continue;
            const dx = me.x - q.x, dy = me.y - q.y, m = Math.hypot(dx, dy) || 1;
            q.vx += dx / m * 650 * fx.splitPull * (1 - d / 400);
            q.vy += dy / m * 650 * fx.splitPull * (1 - d / 400);
        }
        campaignPop('PULL', me.x, me.y - 40);
    }
    F.prevLock = lock;
    F.prevPos = { x: me.x, y: me.y };
    F.tick++;
    // ---- ACCELERATOR: the node limit follows what you own ----
    rogueAccelMax();
    // ---- HOPPER: armour on the wall, and a crash that cuts ----
    if (fx.hopInv && me.alive && (me.clinging || (fx.hopInv >= 2 && me.hopT > 0)))
        me.invT = Math.max(me.invT || 0, 0.12);
    for (const e of foes)
        if (e.rgHop > 0)
            e.rgHop -= DT;
    if (fx.hopCrash && me.hopT > 0 && me.alive)
        for (const e of foes)
            if (!(e.rgHop > 0) && !(e.invT > 0) && !(e.awakeT > 0) && !smogged(e) && Math.hypot(e.x - me.x, e.y - me.y) < me.r + e.r + 6) {
                e.rgHop = 1;
                if (typeof katanaCut === 'function')
                    fx.hopCrash >= 2 ? katanaCutOrKill(e, e) : katanaCut(e, e);
                if (fx.hopCrash >= 1.5 && me.hopDir) {
                    e.vx += me.hopDir[0] * 700;
                    e.vy += me.hopDir[1] * 700;
                }
                campaignPop('CRASH', e.x, e.y - 40, true);
            }
    // ---- SMOKE: lasts longer, and you run faster inside it ----
    const st = me.smokeT || 0;
    if (F.prevSmoke !== undefined && st > F.prevSmoke + 0.5 && fx.smokeLong)
        F.smokeExtra = SMOKE_T * fx.smokeLong;
    F.prevSmoke = st;
    if (F.smokeExtra > 0 && st > 0 && st <= SMOKE_FADE + 0.05) {   // held just before the cloud starts to shrink
        F.smokeExtra -= DT;
        me.smokeT = SMOKE_FADE + 0.05;
    }
    if (st <= 0)
        F.smokeExtra = 0;
    if (fx.smokeSpeed) {
        const inside = me.alive && smogged(me);
        if (inside && !F.smokeOn) {
            me.speedMul = (me.speedMul || 1) * (1 + fx.smokeSpeed);
            F.smokeOn = true;
        } else if (!inside && F.smokeOn) {
            me.speedMul = (me.speedMul || 1) / (1 + fx.smokeSpeed);
            F.smokeOn = false;
        }
    }
    // ---- SWAP: the thing you swapped with grows, and can become a black hole ----
    if (me.swapFx && me.swapFx !== F.lastSwap) {
        F.lastSwap = me.swapFx;
        const sx = me.swapFx.ax, sy = me.swapFx.ay;
        let tgt = null, bd = 12;
        for (const b of [...players.filter(q => q !== me && q.alive), ball, ...decoys.filter(d => !d.dead), ...projOf('block')]) {
            const d = Math.hypot(b.x - sx, b.y - sy);
            if (d < bd) {
                bd = d;
                tgt = b;
            }
        }
        if (tgt) {
            if (fx.swapGrow) {
                const g = 1 + fx.swapGrow;
                if (tgt instanceof Player) {
                    const old = tgt.r;
                    tgt.s = Math.min(2.2, tgt.s * g);
                    tgt.r = splitR(tgt.s);
                    tgt.cut = true;
                    if (tgt.ground)
                        tgt.y -= tgt.r - old;
                } else if (tgt === ball) {
                    ball.r = F.ballR0 * Math.min(2, g);
                    F.ballGrowT = 8;
                } else if (tgt.r)
                    tgt.r *= g;
                campaignPop('GROWN', tgt.x, tgt.y - 40);
            }
            if (fx.swapHole)
                F.holes.push({ b: tgt, t: fx.swapHole, kill: !!fx.swapHoleKill });
        }
    }
    if (F.ballGrowT > 0 && (F.ballGrowT -= DT) <= 0 && F.ballR0)
        ball.r = F.ballR0;
    for (const h of F.holes) {
        h.t -= DT;
        const R = 2 * PL;
        for (const q of [ball, ...decoys.filter(d => !d.dead), ...foes]) {
            if (q === h.b)
                continue;
            const dx = h.b.x - q.x, dy = h.b.y - q.y, d = Math.hypot(dx, dy);
            if (d > R + (q.r || 0))
                continue;
            const ux = dx / (d || 1), uy = dy / (d || 1);
            q.vx = q.vx * 0.9 + ux * 6500 * DT;
            q.vy = q.vy * 0.9 + uy * 6500 * DT;
            if (d < (h.b.r || 0) + (q.r || 0) + 4) {
                q.vx *= 0.5;
                q.vy *= 0.5;
                if (h.kill && q instanceof Player && !(q.invT > 0) && !(q.awakeT > 0) && !smogged(q))
                    campaignKill(q);
            }
        }
    }
    F.holes = F.holes.filter(h => h.t > 0);
    // ---- REEL: a chain of things pulled together, a counter-boosted release, a bomb at the end of the rope ----
    const rc = me.casting('reel');
    if (rc) {
        const hooked = me.tp >= 0 ? allPlayers[me.tp] : me.onBall ? me.tball : null;
        F.chain = [];
        if (fx.reelChain && hooked) {
            const pool = [ball, ...decoys.filter(d => !d.dead), ...foes].filter(q => q !== hooked), links = [hooked];
            F.chain = [{ x: me.x, y: me.y }, { x: hooked.x, y: hooked.y }];
            for (let i = 0; i < Math.floor(fx.reelChain); i++) {
                const last = links[links.length - 1];
                let best = null, bd = 300;
                for (const q of pool) {
                    const d = Math.hypot(q.x - last.x, q.y - last.y);
                    if (d < bd && !links.includes(q)) {
                        bd = d;
                        best = q;
                    }
                }
                if (!best)
                    break;
                links.push(best);
                F.chain.push({ x: best.x, y: best.y });
                if (rc.mode === 2 || rc.mode === 1) {                 // reeling in: all of them come toward you; paying out: they are thrown outward
                    const dx = me.x - best.x, dy = me.y - best.y, m = Math.hypot(dx, dy) || 1, dir = rc.mode === 2 ? 1 : -1, toward = (best.vx * dx + best.vy * dy) / m * dir;
                    const add = Math.min(REEL_BALL_ACC * DT, Math.max(0, REEL_BALL_V * 0.8 - toward));
                    best.vx += dx / m * add * dir;
                    best.vy += dy / m * add * dir;
                }
            }
        }
        if (fx.reelAbc && rc.mode === 2 && me.onBall && me.tball === ball) {   // pulled in: the next release is a counter-boosted shot
            me.counterT = Math.max(me.counterT || 0, COUNTER_T);
            me.counterFx = COUNTER_FX;
        }
        if (fx.reelBlast && F.prevRem > 0 && rc.rem === 0 && rc.mode === 0 && hooked)
            rogueBlast(me, hooked.x, hooked.y, fx.reelBlast, me);
        F.prevRem = rc.rem;
    } else {
        F.chain = [];
        F.prevRem = 0;
    }
    // ---- WARP ----
    if (rogueWarpNew(F, me)) {
        if (fx.warpBlock) {
            try { rogueBlockAt(me, me.warpFx.ax, me.warpFx.ay); } catch (e) { /* (no free space / builder code missing: skip) */ }
        }
    }
}
