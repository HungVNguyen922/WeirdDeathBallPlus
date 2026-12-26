// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Ball control, projectiles, and first-response abilities.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

function aiSwarmShove(me, A, k, foes) {
    const sw = decoys.filter(d => d.swarm && d.owner === me);
    if (sw.length < 2 || !foes.length)
        return false;
    const v0 = aiPushValue(me, ball, 0, 0, 0, false);
    let best = null;
    for (const [dx, dy] of AI_MARIO_DIRS) {
        if (me.ground && dy < 0)
            continue;
        const m = Math.hypot(dx, dy), ux = dx / m, uy = dy / m;
        let hits = 0;
        for (const d of sw) {
            const vx = (ux && d.vx * ux < 0 ? 0 : d.vx) + ux * MARIONETTE_V, vy = (uy && d.vy * uy < 0 ? 0 : d.vy) + uy * MARIONETTE_V; // (a full charge: she holds the key for it)
            let hit = false;
            for (let t = 0.1; t <= 1.6 && !hit; t += 0.1) {
                const x = d.x + vx * t, y = d.y + vy * t + 0.5 * BALL_G * t * t;
                hit = foes.some(f => Math.hypot(f.x - x, f.y - y) < f.r + d.r + 60);
            }
            if (hit)
                hits++;
        }
        if (hits && aiMarioValue(me, dx, dy, MARIONETTE_CHARGE_T) >= v0 - 300 && (!best || hits > best.hits))
            best = { hits, dx, dy };
    }
    if (!best || best.hits < Math.max(2, Math.ceil(sw.length / 2)))
        return false;
    k.sp = true;
    k.l = best.dx < 0; k.r = best.dx > 0; k.up = best.dy < 0; k.dn = best.dy > 0;
    A.sp = { id: 'mario', dx: best.dx, dy: best.dy, hold: MARIONETTE_CHARGE_T, t: 0 };
    return true;
}
function aiSpMarionette(me, A, k) {
    if (me.cd.marionette > 0 || me.onBall || me.rope || me.pending)
        return;
    if (players.some(q => q !== me && q.team === me.team && q.alive && q.onBall && q.tball === ball))
        return; // a teammate has it
    const foes = players.filter(q => q.team !== me.team && q.alive);
    if (aiSwarmShove(me, A, k, foes))
        return;
    const holder = foes.some(q => q.onBall && q.tball === ball), near = foes.some(q => Math.hypot(q.x - ball.x, q.y - ball.y) < 380), threat = aiForecast(ball).end === -aiGoalSign(me);
    const shot = (A.shotT || 0) > 0; // we have just let go of the ball: a shove may carry it into their goal
    if (!holder && !near && !threat && !shot)
        return; // (the rollouts are not free: only look when something is going on)
    const v0 = aiPushValue(me, ball, 0, 0, 0, false);
    let best = null;
    const urgent = holder || threat || foes.some(q => Math.hypot(q.x - ball.x, q.y - ball.y) < 200);
    for (const hold of urgent ? AI_MARIO_HOLDS : [MARIONETTE_CHARGE_T])
        for (const [dx, dy] of AI_MARIO_DIRS) {
            if (me.ground && dy < 0) continue; // an up arrow on the floor would also jump
            const v = aiMarioValue(me, dx, dy, hold);
            if (!best || v > best.v + (hold < best.hold ? 60 : 0)) best = { v, dx, dy, hold }; // (a full charge wins a near tie)
        }
    if (best && ((best.v >= 200 && best.v - v0 >= 400 && best.v > 100) || (shot && best.v >= 240 && v0 < 100))) { // (the second case: it was going nowhere, and the shove puts it in their goal or on an enemy)
        k.sp = true;
        k.l = best.dx < 0; k.r = best.dx > 0; k.up = best.dy < 0; k.dn = best.dy > 0;
        A.sp = { id: 'mario', dx: best.dx, dy: best.dy, hold: best.hold, t: 0 }; // keep the key down for the charge (aiSpecialRun), then let go with the arrows still held = fire
    }
}

// ---- ARROW ----
function aiArrowAng(me, S, charge) {
    if (S && Number.isFinite(S.ricochetAngle)) return S.ricochetAngle;
    const V = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * charge, T = S.kind === 'ball' ? ball : S.foe;
    let t = Math.hypot(T.x - me.x, T.y - me.y) / V, px = T.x, py = T.y;
    for (let i = 0; i < 2; i++) {
        if (S.kind === 'ball') { const p = aiBallAt(Math.round(t * 120)); px = p.x; py = p.y; }
        else {
        const A = ai[me.id], entry = A && A.opponentModel && A.opponentModel[T.id];
        const learned = typeof aiSequenceOpponentForecast === 'function' ? aiSequenceOpponentForecast(T, entry, t) : null;
        px = learned ? learned.x : T.x + T.vx * t;
        py = learned ? learned.y : T.y + T.vy * t + (T.ground ? 0 : 0.5 * G * t * t);
        // A repeatable lateral movement bias slightly leads the aim point toward
        // the opponent's observed travel direction; cap to avoid overfitting.
        if (learned && learned.confidence > 0.25)
            px -= Math.sign(learned.movementBias) * Math.min(42, Math.abs(learned.movementBias) * 42) * learned.confidence;
    }
        t = Math.hypot(px - me.x, py - me.y) / V;
    }
    return Math.atan2(py - 0.5 * ARROW_G * t * t - me.y, px - me.x); // aim high by the drop
}
function aiArrowPlan(me) {
    const dist = Math.hypot(ball.x - me.x, ball.y - me.y);
    if (dist < 1000) { // score the actual projectile path and impact, not just the vector to the ball
        const ch = 0.8, S = { kind: 'ball' }, v0 = aiPushValue(me, ball, 0, 0, 0, false);
        let best = null;
        const goal = aiGoalSign(me), candidates = [
            { x: me.x, y: me.y },
            { x: ball.x - goal * 220, y: aiFloorY(ball.x - goal * 220) - me.r - 12 },
            { x: ball.x - goal * 320, y: aiFloorY(ball.x - goal * 320) - me.r - 12 }
        ];
        for (const spot of candidates) {
            if (!aiSpotOk(spot.x, spot.y, me.r)) continue;
            const shooter = spot.x === me.x && spot.y === me.y ? me : { ...me, x: spot.x, y: spot.y };
            const base = aiArrowAng(shooter, S, ch);
            // A small angular search matters: the best arrow may clip the ball
            // from below/behind rather than hit its centre on the direct line.
            for (const off of [0, -0.10, 0.10, -0.20, 0.20]) {
                const ang = wrapAng(base + off);
                let hit = null;
                if (typeof aiTacticalArrowImpact === 'function')
                    hit = aiTacticalArrowImpact(shooter, { kind: 'ball', charge: ch }, false, ang);
                else {
                    const V = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * ch;
                    const n = Math.round(Math.hypot(ball.x - shooter.x, ball.y - shooter.y) / V * 120);
                    hit = { hit: true, value: aiPushValue(me, ball, n, Math.cos(ang) * V * ARROW_BALL_K, Math.sin(ang) * V * ARROW_BALL_K, false) };
                }
                if (hit && hit.hit) {
                    const forward = hit.vx * goal;
                    // A useful pass does not have to score inside the short
                    // rollout horizon. Reward real forward impulse, but reject
                    // sideways/backward arrows and extreme ceiling launches.
                    const value = hit.value + forward * 0.28 - Math.max(0, -hit.vy - 650) * 0.18;
                    if (forward > 250 && (!best || value > best.value))
                        best = { value, angle: ang, setup: { x: spot.x, y: spot.y } };
                }
            }
        }
        if (best && best.value >= v0 + 90 && best.value > -100)
            return { kind: 'ball', charge: ch, ricochetAngle: best.angle, setup: best.setup };
    }
    let best = null, bd = 900; // cover fire: an enemy in the air, or one holding the ball (setting up a shot)
    for (const e of players)
        if (e.team !== me.team && e.alive && (!e.ground || e.onBall)) {
            const d = Math.hypot(e.x - me.x, e.y - me.y);
            if (d < bd) { bd = d; best = e; }
        }
    return best ? { kind: 'foe', foe: best, charge: 0.6 } : null;
}
function aiSpArrow(me, A, k) {
    if (me.cd.arrow > 0 || me.onBall || me.rope || me.pending || me.casts.length)
        return;
    if (Math.hypot(ball.x - me.x, ball.y - me.y) < 160 || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2)
        return; // aiming roots us to the spot: never with the death ball about to arrive
    const selected = A.tactical && A.tactical.selectedAction;
    const cached = selected && selected.id === 'arrow' && selected.trigger && selected.trigger.plan;
    const plan = cached || aiArrowPlan(me);
    if (plan && plan.kind === 'ball' && plan.setup) {
        const dx = plan.setup.x - me.x, dy = plan.setup.y - me.y;
        if (Math.hypot(dx, dy) > 26) {
            // Reposition behind the ball before firing so the Arrow's impulse
            // has a useful forward component. Keep moving rather than charging
            // from a bad side of the ball.
            k.l = dx < -12; k.r = dx > 12;
            k.up = dy < -95 && me.ground;
            k.x = dy > 115 && !me.ground;
            A.arrowSetup = { ...plan.setup };
            return;
        }
        A.arrowSetup = null;
    }
    if (plan) { k.sp = true; A.sp = { id: 'arrow', t: 0, ...plan }; }
}
function aiArrowRun(me, A, k, S) {
    S.t += DT;
    const c = me.casting('arrow');
    if (!c || (S.kind === 'foe' && !S.foe.alive) || S.t > 2.2) { A.sp = null; A.spCool = 0.5; return; }
    const diff = wrapAng(aiArrowAng(me, S, S.charge) - c.ang), danger = !!aiDodge(me, ball, me.r, W - me.r);
    k.l = diff < -0.06; k.r = diff > 0.06; k.up = false; k.dn = false; // (RIGHT turns clockwise; a deadband avoids double taps, which would snap the aim)
    k.sp = true;
    if (danger || (c.charge >= S.charge && Math.abs(diff) < 0.08)) { // fire
        k.sp = false;
        A.sp = null;
        A.spCool = 0.3;
    }
}

// ---- PLINKO: a peg in the way of a shot (and step out of it), or a wall of pegs in front of our goal ----
const aiPlinkoWant = me => pegs.filter(q => q.owner === me).length < PEG_MAX && ((ball.x - NETX) * aiSide(me) >= 40 || players.some(q => q.team !== me.team && q.alive && q.onBall));
const aiPlinkoSpot = me => {
    const n = pegs.filter(q => q.owner === me).length;
    if (ai[me.id].plinkoBoost && n === 1)  // the boosting peg (stage 2): up by the net on our half: a shot that clips it comes off faster (pegs bounce like the hatchet), and the held-ball plans look for exactly that
        return NETX - aiSide(me) * PL * 4.5;
    const off = RUN + PL * (n ? 3.2 : 1.4);
    return aiLeft(me.team) ? off : W - off;
};
const aiWaitX = me => (AI_SPECIALS && me.has('plinko') && me.cd.plinko <= 0 && aiPlinkoWant(me) ? aiPlinkoSpot(me) : aiMid(me));
// ---- PLINKO RICOCHET: a peg bounces whatever hits it along the contact normal at twice its speed (PAD_E, at least 500 u/s), so a peg dropped where a shot is going to pass is a mirror that can aim it.
// She looks at where the free ball is going, tries a peg at each spot on the floor near her (with her pushed out left, right or up, like the real cast), plays the ball on through the peg and keeps the spot
// when that is clearly better than doing nothing: the ball ends up hitting the player, going into their goal, or at least not into hers. Never when it would also hit her.
let AI_RIC_REACH = 190, AI_RIC_STEP = 24, AI_RIC_MIN_GAIN = 150;
function aiRicochetFind(me) {
    if (ball.vx * ball.vx + ball.vy * ball.vy < 150 * 150 || me.casts.length)
        return null;
    const foes = aiFoes(me);
    if (!foes.length)
        return null;
    const atk = aiGoalSign(me), fo = foes.reduce((m, q) => (!m || Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(m.x - ball.x, m.y - ball.y) ? q : m), null);
    const path = [], b = aiBallCopy(ball), fx = snapshotFx();
    for (let n = 0; n < 150; n++) {            // where the ball goes if nothing changes
        path.push({ x: b.x, y: b.y });
        if (b.step() !== null || aiInGoal(b))
            break;
    }
    restoreFx(fx);
    const v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(ball), foes.map(aiEnemySnap));
    let best = null;
    const spots = [];                          // where a peg could go: right where we are (in the air too: the peg appears where the cast began), or on the floor within a short walk
    spots.push({ x: me.x, y: me.y, dx: 0 });
    if (me.ground)
        for (let dx = -AI_RIC_REACH; dx <= AI_RIC_REACH; dx += AI_RIC_STEP)
            if (Math.abs(dx) > 8)
                spots.push({ x: me.x + dx, y: aiFloorY(me.x + dx) - me.r, dx });
    for (const sp of spots) {
        const px = sp.x, py = sp.y;
        if ((px - NETX) * aiSide(me) > -PL * 1.5 || px < PL * 2 || px > W - PL * 2 || !aiSpotOk(px, Math.min(py, aiFloorY(px) - me.r - 9), me.r))
            continue;                          // (our half only, and not against the net or a wall)
        let when = -1;                         // the ball has to pass close enough to touch a peg there (and late enough for us to get there, cast and be out of the way)
        for (let n = 0; n < path.length; n++)
            if (Math.hypot(path[n].x - px, path[n].y - py) < ball.r + PEG_R + 4) { when = n; break; }
        if (when < 0 || when * DT < 2 * Math.sqrt(Math.abs(sp.dx) / 185) + PLINKO_CAST + 0.15) // (she accelerates slowly: about 2 s for 170 u)
            continue;
        for (const [pk, ux, uy] of [['l', -1, 0], ['r', 1, 0], ['up', 0, -1], ['dn', 0, 1]]) {
            const sx = px + ux * (me.r + PEG_R + 1), sy = py + uy * (me.r + PEG_R + 1);
            if (!aiSpotOk(sx, Math.min(sy, aiFloorY(sx) - me.r - 9), me.r))
                continue;
            const peg = { x: px, y: py, vx: 0, vy: 0, r: PEG_R, team: me.team, owner: me, flash: 0, life: PEG_LIFE };
            pegs.push(peg);
            let v;
            try { v = aiRollWorld(atk, { x: sx, y: sy, vx: 0, vy: 0, r: me.r, up: false }, aiBallCopy(ball), foes.map(aiEnemySnap)); }
            finally { pegs.pop(); }
            if (v - v0 >= AI_RIC_MIN_GAIN && v <= 0 && v0 <= -400)
                v = aiRicReturn(peg, fo, sx, sy, me); // not a goal or a hit, but a shot that was going to hurt us now comes back at them: worth something (0 to 120)
            if (v - v0 >= AI_RIC_MIN_GAIN && v > 0 && (!best || v > best.v))
                best = { v, x: px, y: py, key: pk, when, air: !sp.dx && !me.ground };
        }
    }
    return best;
}
// the ball comes off the peg fast and heading at the player (within about 30 degrees of the line to them): 60 to 120 (0 if it also hits us, or the peg does nothing)
function aiRicReturn(peg, fo, sx, sy, me) {
    const b = aiBallCopy(ball), fx = snapshotFx();
    pegs.push(peg);
    let out = 0, pv = Math.hypot(b.vx, b.vy);
    try {
        for (let n = 0; n < 110; n++) {
            if (b.step() !== null)
                break;
            if (Math.hypot(b.x - sx, b.y - sy) < me.r + b.r + 4)
                { out = 0; break; }
            const v = Math.hypot(b.vx, b.vy);
            if (v - pv > 120) {                // that was the peg
                const ex = fo.x - b.x, ey = fo.y - b.y, el = Math.hypot(ex, ey) || 1, dot = (b.vx * ex + b.vy * ey) / (v * el);
                out = dot > 0.85 ? 60 + Math.min(60, (v - 450) / 8) : 0;
                break;
            }
            pv = v;
        }
    } finally { pegs.pop(); restoreFx(fx); }
    return out;
}
function aiRicochetRun(me, A, k, S) { // walk to the spot, press plinko with the push direction held, then stay out of the way for a moment
    S.t += DT;
    if (me.cd.plinko > 0 || S.t > 1.6 || (!S.pressed && (me.onBall || Math.hypot(ball.vx, ball.vy) < 100))) {
        A.sp = null;
        A.spCool = 0.4;
        return;
    }
    const dx = S.x - me.x;
    if (S.pressed) {
        if (S.t - S.pressed > 0.3) { A.sp = null; A.spCool = 0.3; }
        return;
    }
    if ((me.ground || S.air) && Math.abs(dx) < 7) {
        k.l = S.key === 'l'; k.r = S.key === 'r'; k.up = S.key === 'up'; k.dn = S.key === 'dn';
        k[aiPlinkoKey(me)] = true;
        S.pressed = S.t;
        aiStats.ric = (aiStats.ric || 0) + 1;
    } else {
        k.r = dx > 7; k.l = dx < -7; k.up = false; k.dn = false;
    }
}
function aiSpPlinko(me, A, k) {
    if (me.cd.plinko > 0 || me.onBall || me.casts.length)
        return;
    if (AI_RICOCHET && ((A.ricT = (A.ricT || 0) - 1) <= 0)) {
        A.ricT = 8;                            // (about fifteen looks a second)
        const selected = A.tactical && A.tactical.selectedAction;
        const cached = selected && selected.id === 'plinko' && selected.trigger && selected.trigger.ricochetPlan;
        const r = cached || aiRicochetFind(me);
        if (r) {
            A.sp = { id: 'ric', t: 0, x: r.x, key: r.key, pressed: 0, air: r.air };
            A.job = null;
            return;
        }
    }
    if (A.E || A.X || A.V)
        return;                                // (the dodge peg and the standing spot are for when we are not in the middle of a jump)
    const f = aiForecast(ball), off = Math.max(0, aiTickN - f.stamp);
    if (f.path.length && (f.end === -aiGoalSign(me) || aiDodge(me, ball, me.r, W - me.r))) {
        let close = 1e9, at = null, when = 0;
        for (let n = off; n < Math.min(f.path.length, off + 100); n++) {
            const d = Math.hypot(f.path[n].x - me.x, f.path[n].y - me.y);
            if (d < close) { close = d; at = f.path[n]; when = n - off; }
        }
        if (at && close < 70 && when > 15) { // it passes right by us: peg goes where we stand, we get pushed out along the arrows (away from the ball)
            const ux = me.x - at.x, uy = me.y - at.y, m = Math.hypot(ux, uy) || 1;
            k.l = ux / m < -0.38; k.r = ux / m > 0.38; k.up = uy / m < -0.38; k.dn = uy / m > 0.38 && !me.ground;
            if (!k.l && !k.r && !k.up && !k.dn) k.up = true;
            k.sp = true;
            A.spCool = 0.4;
            return;
        }
    }
    if (me.ground && Math.abs(me.x - aiPlinkoSpot(me)) < 16 && aiPlinkoWant(me)) {
        k.sp = true;
        A.spCool = 0.5;
    }
}

// ---- DECOY: constant pressure on whoever is near ----
function aiSpDecoy(me, A, k) {
    if (me.cd.decoy > 0 || me.onBall || me.casts.length || !me.ground)
        return;
    if (aiForecast(ball).end === -aiGoalSign(me) || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2)
        return; // defend first
    let foe = null, fd = 1e9;
    for (const q of players)
        if (q.team !== me.team && q.alive) { const d = Math.hypot(q.x - me.x, q.y - me.y); if (d < fd) { fd = d; foe = q; } }
    if (!foe || !(fd < 420 || (foe.onBall && fd < 800)))
        return;
    const mine = decoys.find(d => d.owner === me);
    if (mine && Math.hypot(mine.x - foe.x, mine.y - foe.y) < 300)
        return; // the one we have is already on them
    k.sp = true;
    A.spCool = 1;
}

// ---- DECOY + ARROW (the stage 5 boss): her arrows send ANY ball at the other player (arrowSend), so the plan is only: always have a decoy out, and put an arrow into a ball (the decoy first, else the
// death ball) as soon as one can connect. A shot's cost = the time to charge / turn to it + the arrow's flight; she fires when a shot costs under 2.2 s. ----
const aiKeyOf = (me, id) => (me.slots().find(s => s[1] === id) || ['sp'])[0];
const AI_DCA_ANGS = Array.from({ length: 24 }, (_, i) => -Math.PI + i * Math.PI / 12);
function aiDcaSend(me, T, x, y) { // an arrow hits body T at (x, y): is the ball, sent at the nearest enemy at me.arrowSend, going to reach them (walls and the net included)?
    let f0 = null, fd = 1e9;
    for (const q of players)
        if (q.team !== me.team && q.alive) { const d = Math.hypot(q.x - x, q.y - y); if (d < fd) { fd = d; f0 = q; } }
    if (!f0)
        return false;
    const S = me.arrowSend || 700, fx = snapshotFx(), b = aiBallCopy(T), e = aiEnemySnap(f0);
    b.x = x; b.y = y; b.vx = (f0.x - x) / (fd || 1) * S; b.vy = (f0.y - y) / (fd || 1) * S;
    let ok = false;
    for (let n = 0; n < 80 && !ok; n++) {
        b.step();
        aiEnemyStep(e);
        ok = Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r;
    }
    restoreFx(fx);
    return ok;
}
function aiDcaShot(me, T) { // { cost, ang, ch }: the quickest arrow that reaches body T (straight line + gravity against T's ballistic path), or null
    let best = null;
    for (const ch of [0.3, 0.6, 1]) {
        const V = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * ch;
        for (const ang of AI_DCA_ANGS) {
            const ux = Math.cos(ang), uy = Math.sin(ang), d0 = me.r + ARROW_R + 2;
            let ax = me.x + ux * d0, ay = me.y + uy * d0, avx = ux * V, avy = uy * V, hit = -1;
            if (Math.hypot(ax - T.x, ay - T.y) < T.r + ARROW_R)
                hit = 0;
            for (let n = 0; n < 150 && hit < 0; n++) {
                avy += ARROW_G * DT;
                ax += avx * DT;
                ay += avy * DT;
                const t = (n + 1) * DT, bx = T.x + T.vx * t, by = T.y + T.vy * t + 0.5 * BALL_G * t * t;
                if (Math.hypot(ax - bx, ay - by) < T.r + ARROW_R) { hit = n; break; }
                if (arrowHitsTerrain({ x: ax, y: ay })) break; // it would stick in a wall first
            }
            if (hit < 0) continue;
            const th = (hit + 1) * DT;
            if (!aiDcaSend(me, T, T.x + T.vx * th, T.y + T.vy * th + 0.5 * BALL_G * th * th)) continue; // a truly good angle: the ball it sends must reach them from where the arrow meets it
            const cost = Math.max(ch * ARROW_CHARGE_T, Math.abs(wrapAng(ang - me.arrowAng)) / ARROW_TURN) + hit * DT;
            if (!best || cost < best.cost) best = { cost, ang, ch };
        }
    }
    return best;
}
function aiSpDecoyArrow(me, A, k) {
    if (me.onBall || me.rope || me.pending || me.casts.length)
        return;
    const close = Math.hypot(ball.x - me.x, ball.y - me.y) < 160 || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2; // (aiming roots us to the spot: not with the ball about to arrive)
    const threat = aiForecast(ball).end === -aiGoalSign(me), mine = decoys.find(d => d.owner === me && !d.swarm), press = aiDcaPressure(me);
    A.dcaT = (A.dcaT || 0) - 1;
    if (me.cd.arrow <= 0 && A.dcaT <= 0 && !close) {
        A.dcaT = 8; // (a plan is a few dozen steps: fifteen times a second is plenty)
        let shot = mine ? aiDcaShot(me, mine) : null, at = 'decoy';
        if (!shot || shot.cost > 2.2 || threat || press) { // the death ball itself: it is sent at them too (and it saves us when it is coming our way)
            const s2 = aiDcaShot(me, ball);
            if (s2 && (!shot || press || s2.cost < shot.cost - 0.3 || shot.cost > 2.2)) { shot = s2; at = 'ball'; }
        }
        if (shot && shot.cost < (threat || press ? 1.6 : 1.8)) {
            const key = aiKeyOf(me, 'arrow');
            k[key] = true;
            A.sp = { id: 'dca', t: 0, rp: 0.25, at, ang: shot.ang, ch: shot.ch, key };
            return;
        }
    }
    if (me.cd.decoy <= 0 && me.ground && !close && !threat && !press) { // a decoy every time one is ready (a new one replaces the old)
        k[aiKeyOf(me, 'decoy')] = true;
        A.spCool = 1;
    }
}
function aiDcaRun(me, A, k, S) {
    S.t += DT;
    const c = me.casting('arrow'), T = S.at === 'ball' ? ball : decoys.find(d => d.owner === me && !d.swarm);
    if (!c && S.t < 0.05 && T) { k[S.key] = true; return; } // (the cast starts a tick or two after the press: keep holding, or the arrow is let go at once, uncharged)
    if (!c || !T || S.t > 2.8) { A.sp = null; A.spCool = 0.3; return; }
    if ((S.rp -= DT) <= 0) { // the target moves: look again
        S.rp = 0.25;
        const p = aiDcaShot(me, T);
        if (p && p.cost < 2.4) { S.ang = p.ang; S.ch = p.ch; }
    }
    const diff = wrapAng(S.ang - c.ang), danger = Math.hypot(ball.x - me.x, ball.y - me.y) < 110;
    k.l = diff < -0.06; k.r = diff > 0.06; k.up = false; k.dn = false;
    k[S.key] = true;
    if (danger || (c.charge >= S.ch && Math.abs(diff) < 0.1)) {
        k[S.key] = false;
        A.sp = null;
        A.spCool = 0.3;
    }
}

// ---- DASH (the loop dash is in aiHeldKeys): get back to a slow, far-away ball quickly ----
const aiDashSafe = (me, dir, dodge) => { // a dash goes ~300 u and keeps its speed a while: never to somewhere nearer the death ball than we are now, or within its reach a moment from now (it kills)
    const bd = Math.hypot(ball.x - me.x, ball.y - me.y), dest = me.x + dir * 300, bx = ball.x + ball.vx * 0.3, by = ball.y + ball.vy * 0.3, dd = Math.hypot(ball.x - dest, ball.y - me.y);
    return !(dd < Math.max(200, bd) && !(dodge && dd > bd)) && Math.hypot(bx - dest, by - me.y) >= 130 && !(dir * (ball.x - me.x) > 0 && Math.abs(ball.x - me.x) < 340 && Math.abs(ball.y - me.y) < 110 && !dodge);
};
// DASH EVADE: the free ball is going to hit us even if we run or jump as well as we can, so try the dashes (left / right, flat or up) in a rollout and take the one that clears it. She does not always do it:
// each threat she rolls whether she sees it in time (SPEED OF LIGHT 80 %, a boss with a cooldown 60 %), so a shot that is well placed, or two in a row, can still get through. Returns true when it pressed the dash.
const AI_EVADE_STEPS = 84, AI_EVADE_SEE = { sol: 0.8, other: 0.6 };
function aiDashEvade(me, A, k) {
    if (me.dashSlot() < 0 || me.onBall || me.casts.length || me.stunT > 0 || !me.alive)
        return false;
    const b = AIB, bd = Math.hypot(b.x - me.x, b.y - me.y);
    A.evT = Math.max(0, (A.evT || 0) - DT * (A.spT > 0 ? 3 : 1));
    if (bd > 650 || bd < 100 || (me.tball === b) || players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === b))
        return false;
    if (aiPathMin(me, b, 0, false, me.r, W - me.r) >= AI_THREAT * 1.4 && aiPathMin(me, b, 0, true, me.r, W - me.r) >= AI_THREAT * 1.4 && !A.evHot)
        return false;
    const sol = me.dashMin === 0 && AI_SPEED_OF_LIGHT;
    if (A.evT <= 0) { // a new threat: does she see it?
        A.evT = 1.2;
        A.evSees = Math.random() < (sol ? AI_EVADE_SEE.sol : AI_EVADE_SEE.other);
    }
    A.evHot = false;
    if (!A.evSees)
        return false;
    const lo = me.r, hi = W - me.r, dd = aiDodge(me, b, lo, hi), need = me.r + b.r + 14;
    const run = (dash, dir, up, steps) => { // the closest the ball gets over the next steps, with this dash then the plain dodge (or nothing)
        const S = aiSimNew(me);
        let min = 1e9, sc = null;
        for (let i = 0; i < steps; i++) {
            const kk = aiNoKeys();
            if (dash && i === 0) { kk[aiDashKey(me)] = true; kk.r = dir > 0; kk.l = dir < 0; kk.up = up; }
            else if (dd) { kk.r = dd.dir > 0; kk.l = dd.dir < 0; kk.up = dd.up; }
            sc = aiSimStep(S, kk);
            min = Math.min(min, aiGap(S));
            if (aiDead(S) || sc !== null)
                break;
        }
        return min;
    };
    const base = run(false, 0, false, AI_EVADE_STEPS);
    if (base > need)
        return false;                              // the plain dodge already clears it: save the dash
    let best = null, bestM = base;
    for (const dir of [-1, 1])
        for (const up of [false, true]) {
            if (!aiSpotOk(me.x + dir * 300, me.y + (up ? -120 : 0), me.r))
                continue;
            const m = run(true, dir, up, AI_EVADE_STEPS);
            if (m > bestM + 6) { bestM = m; best = { dir, up }; }
        }
    if (!best || bestM <= me.r + b.r + 2)
        return false;
    k[aiDashKey(me)] = true; k.r = best.dir > 0; k.l = best.dir < 0; k.up = best.up; k.dn = false;
    A.spCool = sol ? 0.15 : 0.4;
    A.evHot = true; // she is dodging this one: look again next tick
    return true;
}
function aiSpDash(me, A, k) {
    // During a cross-arena loose-ball race, dash is a traversal assist, not a
    // combat action. Use it only after the player is already above the net's
    // floor-level obstruction; dashing horizontally into the net is wasted.
    const looseRace = !aiCampaign() && typeof aiLooseBallRace === 'function' && aiLooseBallRace(me);
    const across = (me.x - NETX) * (ball.x - NETX) < 0;
    if (looseRace && across && me.dashSlot() >= 0 && !me.onBall && !me.casts.length &&
        me.y < aiFloorY(NETX) - me.r - 45) {
        const dir = Math.sign(ball.x - me.x);
        if (dir && aiDashSafe(me, dir, null)) {
            k[aiDashKey(me)] = true; k.r = dir > 0; k.l = dir < 0; k.up = false; k.dn = false;
            A.spCool = 0.18;
            return;
        }
    }
    if (me.dashSlot() >= 0 && !me.onBall && !me.casts.length && ball.vy > 250 && ball.vy > 1.5 * Math.abs(ball.vx) && (ball.x - NETX) * aiSide(me) < 60) { // a steep shot is coming down on our half: it will land and roll to our goal, so dash back past where it lands and meet it there
        const g = -aiSide(me), f = aiForecast();
        let land = null;
        for (let q = 0; q < f.path.length && q < 150 && !land; q++)
            if (f.path[q].y > aiFloorY(f.path[q].x) - 30)
                land = f.path[q];
        const ahead = land ? (land.x - me.x) * g : -1;
        if (land && ahead > -140 && ahead < 250 && (me.x + g * 300 - land.x) * g >= 60 && aiSpotOk(me.x + g * 300, me.y, me.r)) {
            k[aiDashKey(me)] = true; k.r = g > 0; k.l = g < 0; k.up = false; k.dn = false;
            A.spCool = 0.5;
            return;
        }
    }
    const sol = me.dashMin === 0 && AI_SPEED_OF_LIGHT; // SPEED OF LIGHT (campaign stage 3): no cooldown at all, so a dash is how she walks, on the ground and in the air
    if (sol && me.dashSlot() >= 0 && !me.onBall && !me.casts.length) {
        const dg = A.mvGap || 0, bd = Math.hypot(ball.x - me.x, ball.y - me.y), dodge = bd < 300 ? aiDodge(me, ball, me.r, W - me.r) : null;
        let dir = 0;
        if (dodge)
            dir = dodge.dir;                                   // the death ball is coming: a dash is the quickest way out of its path
        else if (Math.abs(dg) > 90 && bd > 220 && !A.job && !A.E && !A.X && !A.V && me.ground)                               // (more dashes in the air come from the dodge, the engage jumps and the swing itself)
            dir = Math.sign(dg);                               // (in the air too, when it is a long way)                               // wherever she is heading, dash there
        if (dir && aiDashSafe(me, dir, dodge)) {
            k[aiDashKey(me)] = true; k.r = dir > 0; k.l = dir < 0; k.up = false; k.dn = false;
            A.spCool = 0.2;
            return;
        }
    }
    if (me.dashSlot() < 0 || me.onBall || me.casts.length || !me.ground || !aiCanGrip(me))
        return;
    const b = AIB, dx = b.x - me.x, two = me.dashN > 1; // a boss with two dashes spends them freely: they are there for uptime (back into play quickly, high tempo), not for the shots
    if (two && aiFlight(b, 1 - me.team) && Math.abs(dx) > 220 && (!sol || aiDashSafe(me, Math.sign(dx), null))) { // recover: their shot is on its way to our goal and we are not there yet
        k[aiDashKey(me)] = true; k.r = dx > 0; k.l = dx < 0; k.up = false; k.dn = false;
        A.spCool = 0.35;
        return;
    }
    if ((b.x - NETX) * aiSide(me) >= 40 || Math.abs(dx) < (two ? 300 : 650) || Math.hypot(b.vx, b.vy) > (two ? 380 : 200) || sol && !aiDashSafe(me, Math.sign(dx), null))
        return;
    k[aiDashKey(me)] = true; k.r = dx > 0; k.l = dx < 0; k.up = false; k.dn = false;
    A.spCool = two ? 0.4 : 1;
}

// ================= THE NEXT FIVE SPECIALS: BAT, BARBWIRE, WARP, AWAKENED, EXPLODE =================
// What each one is for (how the AI plays it):
//   BAT       charge it and keep holding it while we grapple around; swing when a full charge catches an enemy (it overcharges them), or when a rollout says a swing deflects a shot at our goal / scores.
//   BARBWIRE  an invader's tool: get above an enemy, hook what is beneath them, and the rope kills. A look-ahead (aiBarbJob) finds a jump that ends with the wire through them; it also fires when it happens by chance.
//   WARP      the marker lives in the back half of our side. When we are out invading and the enemy is about to shoot, we drop the rope and warp home. Held-ball plans may also warp mid-swing to whip the rope.
//   AWAKENED  power up when an enemy (or a loose ball) is close, then chase the enemy who has their grapple out (touching an enemy with YOUR grapple out overcharges YOU, and we cannot be overcharged, so we ram them and they pay) and slam the ball (x3 crashes).
//   EXPLODE   blast when a rollout says it kills an enemy, scores, or saves a shot; invade to get up close (aiBlastJob); and add a blast to the release of a loop / swing for a faster shot.
