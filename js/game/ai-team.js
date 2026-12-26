// AI - target choice, invading, teamwork, shot race. Split from ai.js; loaded after it, in the order listed in index.html.
// ---- which body are we thinking about? ----
// There can be several balls on the field: the death ball and any decoys. A decoy scores like the death ball but never kills. Every prediction and look-ahead below works on ONE body, AIB:
// the one we are tethered to, else the one that will reach our goal soonest, else (if the death ball is not on our half) the nearest decoy on our half, else the death ball. The death ball is the only
// thing that can kill us, so the dodge always watches it, whatever AIB is.
const AI_PARRY = true;                      // the computer players PARRY (physics/player-collide.js): when a death ball, an enemy decoy or an enemy arrow is about to touch them, they open their parry window first
const AI_PARRY_SKILL = 0.9;                // chance that a threat is caught (the rest slip through: it is a reflex, not a guarantee). 1 = never misses
const AI_PARRY_T = 0.03;                   // s: how far ahead a contact has to be predicted before the window opens (the window lasts PARRY_WINDOW = 0.05 s, so it is open when the hit lands)
const AI_PARRY_MISS_T = 0.35;              // s after a missed roll before the next one (so one threat is rolled once, not once per tick)
const AI_DECOY_DODGE = true;               // an enemy decoy kills on touch: dodge it like the death ball
const AI_DECOYS = true;                    // false = decoys are ignored, like before
const AI_TEAMWORK = true;                  // 2v2: only the teammate best placed for a ball goes for it; the other stays clear (false = both pile in, like before)
let AI_SUPPORT_GAP = 140;                // u: the player giving way to a teammate holds position this far behind them (towards our goal) instead of freezing
let AI_YIELD_MARGIN = 20;                // u: a teammate has to be this much closer to the ball before we give way (ties go to the lower player id)
let AI_CEIL_MARGIN = 70, AI_CEIL_PEN = 5; // held plans: penalty per u that we get closer than this to the ceiling (a fast ball on the rope can drag us up there and kill us)
const AI_INVADE = true;                    // 2v2: the player giving way to a teammate may jump over the net and crash into an enemy to throw off their shot / positioning (false = never)
const AI_INVADE_TAPS = [2, 3, 4];          // grapple-jump tap counts the invade search tries
const AI_INVADE_RUNS = [0.4, 0.3, 0.5, 0.2, 0.6, 0.8, 0, 1.0, 1.2]; // seconds of running at the target before the jump (the search tries each)
let AI_INVADE_MIN_V = 180;               // u/s: the closing speed a crash needs to be worth the trip
let AI_INVADE_CD = 5;                    // s between invades
let AI_INVADE_WAIT = 0.8;                // s of backing up a teammate before the first invade
let AI_INVADE_REACH = 560;               // u: only enemies this close (horizontally) are worth a try
const AI_RACE = true;                      // the Shot Race: while holding a ball, weigh our shot against another ball about to score on us (false = ignore the other ball, like before)
let AI_RACE_MARGIN = 4;                  // ticks: our shot has to land at least this long before their ball does to count as winning the race
let AI_DEFEND_LEAD = 40;                 // ticks (~0.33 s) it takes us, once free, to react and jump to a ball coming at our goal
let AIB = ball;
// Is the player putting the death ball on our goal? They hold it on (or near) our half, or it is loose on our half and moving. The stage 5 boss stops playing with her decoy then and defends: grapple the ball
// and swing round it, or shoot it with an arrow.
function aiDcaPressure(me) {
    const s = aiSide(me), x = (ball.x - NETX) * s;
    if (players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === ball))
        return x < 360;
    return x < 60 && Math.hypot(ball.vx, ball.vy) > 140;
}
const aiStats = { invades: 0 };            // (for testing)
function aiPickFocus(me, A) {
    if (me.onBall && me.tball)
        return me.tball;
    if ((A.job || A.E || A.X) && A.fb && (A.fb === ball || decoys.includes(A.fb)))
        return A.fb;                       // a look-ahead / jump in progress was planned for this body: keep it
    let best = ball;
    if (A.combo === 'decoyArrow') { // the stage 5 boss plays her decoy as a second ball: grapple it (or the death ball, whichever is nearer, the decoy slightly preferred) and swing it at them
        const goal = aiLeft(me.team) ? -1 : 1, mine = decoys.find(d => d.owner === me && !d.swarm);
        let bt = Infinity, threat = null;
        for (const b of mine ? [ball, mine] : [ball]) {
            const f = aiForecast(b);
            if (f.end === goal && f.path.length < bt) { bt = f.path.length; threat = b; }
        }
        if (threat)
            return threat;
        if (aiDcaPressure(me))
            return ball;                   // they are shooting on us (or about to): the death ball is the business, not the decoy
        if (mine && Math.hypot(mine.x - me.x, mine.y - me.y) < Math.hypot(ball.x - me.x, ball.y - me.y) + 250)
            return mine;
        return ball;
    }
    if (AI_DECOYS && decoys.length) {
        const goal = aiLeft(me.team) ? -1 : 1, s = aiSide(me);
        let bt = Infinity, threat = null;
        for (const b of [ball, ...decoys]) {
            const f = aiForecast(b);
            if (f.end === goal && f.path.length < bt) {
                bt = f.path.length;
                threat = b;
            }
        }
        if (threat)
            best = threat;                 // whatever will score on us first is the business at hand
        else if (A.combo === 'sweep') {    // stage 6: she volleys: the nearest death ball on her half (the real one or one of her swarm), whichever it is
            let bd = Infinity;
            for (const d of [ball, ...decoys.filter(d => d.swarm && d.owner === me)])
                if ((d.x - NETX) * s < 40 && Math.hypot(d.x - me.x, d.y - me.y) < bd) {
                    bd = Math.hypot(d.x - me.x, d.y - me.y);
                    best = d;
                }
        } else if ((ball.x - NETX) * s >= 40) { // the death ball is not on our half: a decoy that is, is a chance
            let bd = Infinity;
            for (const d of decoys)
                if ((d.x - NETX) * s < 40 && Math.hypot(d.x - me.x, d.y - me.y) < bd) {
                    bd = Math.hypot(d.x - me.x, d.y - me.y);
                    best = d;
                }
        }
    }
    return best;
}

// ---- Invade: the back rank jumps over the net and crashes into an enemy ----
// Knocking an enemy around throws off their shot if they have the ball, and drags their positioning about if they do not (while our teammate goes for the ball). The invader needs no ball: a two-tap
// grapple jump off the floor already carries it over the net near the ceiling, and steering in the air does the rest. The search (see aiInvadeJob) rolls candidate jumps forward against a simple
// prediction of where the enemy will be, and only goes if one of them lands a crash that is hard enough.
function aiInvadeKeys(me, en, V, k) {
    V.t += DT;
    const taps = V.taps, jt = V.t - (V.run || 0);  // jt: time since the jump started (negative while still running up)
    const dx = en.x - me.x;
    if (jt < 0) {                              // the run-up
        if (Math.abs(dx) > 10)
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    k.up = jt < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.35);
    if (taps) {
        const i = Math.floor(jt / AI_TAP_T);
        k.z = i < taps && jt - i * AI_TAP_T < AI_TAP_ON;
        k.x = jt < taps * AI_TAP_T;
    }
    const dy = en.y - me.y;
    if (me.ground || jt < taps * AI_TAP_T + 0.15 || dy < 20) {
        if (Math.abs(dx) > 10)                 // taking off (or already level with them): head for them
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    // Up in the air above them: dive when a dive from here would land on them (the dive falls at DOWN_G x G), and steer so that it does.
    const g = G * DOWN_G, tf = (-me.vy + Math.sqrt(me.vy * me.vy + 2 * g * dy)) / g, miss = dx - me.vx * tf; // (time to fall dy from where we are, with the speed we have)
    if (Math.abs(miss) < 30) {
        k.up = false;
        k.dn = true;
        if (Math.abs(miss) > 8)
            k[miss > 0 ? 'r' : 'l'] = true;
    } else {
        k.up = true;                           // float and line it up
        k[miss > 0 ? 'r' : 'l'] = true;
    }
}
// A plain-object stand-in for an enemy player: moves under gravity, stops on the floor, and keeps its current velocity otherwise.
const aiEnemySnap = e => ({ x: e.x, y: e.y, vx: e.vx, vy: e.vy, r: e.r, up: !!(e.keys && e.keys.up) });
function aiEnemyStep(en) {
    const fl = aiFloorY(en.x) - en.r;
    if (en.y < fl - 1)
        en.vy += (en.up ? G_FLOAT : G) * DT;
    en.x = Math.max(en.r, Math.min(W - en.r, en.x + en.vx * DT));
    en.y += en.vy * DT;
    const f2 = aiFloorY(en.x) - en.r;
    if (en.y >= f2) {
        en.y = f2;
        en.vy = 0;
        en.vx *= 1 - GROUND_BRAKE * DT;
    }
}
function* aiInvadeJob(me0, frozen, tgt, out) {
    const S = aiSimNew(me0), en0 = aiEnemySnap(tgt);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {         // the real AI carries on with `frozen` while this runs
        aiSimStep(S, frozen);
        aiEnemyStep(en0);
        if (aiDead(S))
            return;
    }
    let bestV = 0;
    for (const run of AI_INVADE_RUNS) for (const taps of AI_INVADE_TAPS) {
        const V = aiSimFork(S), en = Object.assign({}, en0), I = { t: 0, taps, run };
        for (let i = 0; i < 420; i++) {
            const k = aiNoKeys();
            aiInvadeKeys(V.me, en, I, k);
            const sc = aiSimStep(V, k);
            aiEnemyStep(en);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;                         // the death ball got us, or it scored on us meanwhile
            if (Math.hypot(V.me.x - en.x, V.me.y - en.y) < V.me.r + en.r + 2) {
                const rv = Math.hypot(V.me.vx - en.vx, V.me.vy - en.vy);
                if (rv >= (out.minV || AI_INVADE_MIN_V)) {       // good enough: take it (the AI stands still while this runs, so a quick answer matters more than the best one)
                    out.ok = true;
                    out.taps = taps;
                    out.run = run;
                    out.v = rv;
                    return;
                }
                break;
            }
            if (V.me.ground && I.t > run + 0.3)
                break;                         // landed without a crash
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}
// Who is worth crashing into: a holder first (spoil the shot), else whoever is nearest the ball.
function aiInvadeTarget(me, b) {
    let best = null, bs = -Infinity;
    for (const e of players) {
        if (e.team === me.team || !e.alive || Math.abs(e.x - me.x) > AI_INVADE_REACH)
            continue;
        const sc = (e.onBall ? 1000 : 0) - Math.hypot(e.x - b.x, e.y - b.y) * 0.5 - Math.abs(e.x - me.x) * 0.2;
        if (sc > bs) {
            bs = sc;
            best = e;
        }
    }
    return best;
}
// Safe to leave our half: nothing is going to score on us, and the death ball is not on top of us.
function aiInvadeSafe(me) {
    const goal = aiLeft(me.team) ? -1 : 1;
    // A stationary decoy near the net must not freeze the back-rank AI forever.
    // Only suppress an invade for a genuinely imminent, goal-bound body; slow
    // decoys are positional obstacles, not an automatic reason to abandon pressure.
    for (const b of [ball, ...decoys]) {
        const speed = Math.hypot(b.vx, b.vy), f = aiForecast(b);
        if (f.end === goal && speed > 105 && f.path.length < 180)
            return false;
    }
    return Math.hypot(ball.x - me.x, ball.y - me.y) > 320 || Math.hypot(ball.vx, ball.vy) < 120; // (a ball lying around near us is no danger; one moving about near us is)
}

// ---- teamwork (2v2) ----
// A teammate pinned between hostile decoys is not actually in a position to
// contest the ball. Let the other AI take over rather than preserving a useless
// one-challenger assignment.
function aiDecoyBoxed(p) {
    const near = decoys.filter(q => q.team !== p.team &&
        Math.abs(q.y - p.y) < p.r + q.r + 34 &&
        Math.abs(q.x - p.x) < (p.r + q.r) * 2.35);
    return near.length >= 2 || near.some(q => Math.hypot(q.x - p.x, q.y - p.y) < p.r + q.r + 24);
}
// Should we leave this ball to a teammate? Yes if they are holding it, or are clearly better placed for it (and able to grapple). Two defenders going for the same ball get in each other's way.
function aiYield(me, b) {
    const dm = Math.hypot(b.x - me.x, b.y - me.y);
    for (const t of players) {
        if (t === me || t.team !== me.team || !t.alive)
            continue;
        if (t.onBall && t.tball === b)
            return t;                          // they have it
        if (aiDecoyBoxed(t))
            continue;                          // trapped teammate: take over the contest
        if (!aiCanGrip(t))
            continue;                          // they cannot grapple right now: no use leaving it to them
        const dt = Math.hypot(b.x - t.x, b.y - t.y);
        if (dt + AI_YIELD_MARGIN < dm || (dt <= dm + AI_YIELD_MARGIN && t.id < me.id))
            return t;
    }
    return null;
}

// ---- the Shot Race ----
// The earliest OTHER body (not the one we hold) that will score on us if nobody touches it: { T: ticks from now, at(t): where it is t ticks from now }, or null.
function aiOtherThreat(me) {
    const goal = aiLeft(me.team) ? -1 : 1, sd = aiSide(me);
    let best = null;
    for (const b of [ball, ...decoys]) {
        if (b === me.tball)
            continue;
        const f = aiForecast(b), off = aiTickN - f.stamp, T = f.path.length - off;
        if (f.end !== goal || T <= 0 || (best && T >= best.T))
            continue;
        let D = 0;                             // ticks until it gets past us (within 50 u of our x): after that it is out of our reach, so that is our real deadline, not the goal
        while (D < f.path.length && (f.path[D].x - me.x) * sd >= 50)
            D++;
        D = Math.max(0, D - off);
        if (D === 0)
            D = T;                             // already past us (between us and our goal): we can only chase it, and the deadline is when it scores
        best = { T, D, at: t => f.path[Math.max(0, Math.min(f.path.length - 1, t + off - 1))] };
    }
    return best;
}
// Free from tick `relT` on, standing at x, can we still get to the threat before it scores? (we need AI_DEFEND_LEAD ticks to react and jump, and can run ~250 u/s on the way)
function aiCanReceive(R, x, relT) {
    const spare = R.D - AI_DEFEND_LEAD - relT;
    if (spare <= 0)
        return false;
    const p = R.at(R.D - AI_DEFEND_LEAD);
    return Math.abs(p.x - x) < 250 * spare * DT + RANGE * 0.8;
}
// Uncached: if this body is left alone, does it score, and in how many ticks? { end: -1 / 0 / +1, steps }
function aiRollEnd(body) {
    const b = aiBallCopy(body);
    for (let i = 0; i < AI_FC_STEPS; i++) {
        const sc = b.step();
        if (sc !== null || aiInGoal(b))
            return { end: b.x < W / 2 ? -1 : 1, steps: i + 1 };
    }
    return { end: 0, steps: Infinity };
}

