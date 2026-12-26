// AI - ball forecasting, tactics, crossing. Split from ai.js; loaded after it, in the order listed in index.html.
// ---- the free ball's future, by the REAL ball physics ----
// The hand-written predictors above (aiArrival, aiFlight ...) are quick but they leave things out: how a spinning ball grips the floor, the jut, the slopes, pegs. For the question "is this shot
// coming at my goal, and when does it get here" the AI therefore steps a copy of the real ball forward (nobody touching it) and reads the answer off that. Shared by all AIs, and redone only
// every few ticks (or when the ball is hit / bounces off its predicted path).
// Inside a goal mouth (past the line, between the posts): it will score, so the forecast calls it a goal as soon as that happens (the real score only comes when it has rolled to the back of the alcove).
const aiInGoal = b => (b.x < -8 || b.x > W + 8) && b.y > GOAL_Y0 && b.y < GOAL_Y1;
const AI_FC_STEPS = 300, AI_FC_EVERY = 20; // (re-forecast a body every 20 ticks at most, and at most one body per tick; a body that leaves its predicted path is re-done at once)
let aiFcDoneTick = -1;
let aiTickN = 0, aiLastI = 99;
const aiFcMap = new Map();

function aiResetSharedState() {
    aiFcDoneTick = -1;
    aiTickN = 0;
    aiLastI = 99;
    aiFcMap.clear();
}
const AI_NO_FC = { stamp: 0, path: [], end: 0 };
function aiForecast(body = AIB) {
    for (const p of players)
        if (p.onBall && p.tball === body && p.alive)
            return AI_NO_FC;                   // somebody has it on a rope: its path is not free, so there is nothing to forecast (it would also be redone every tick)
    let f = aiFcMap.get(body);
    if (f && f.stamp === aiTickN)
        return f;
    if (f) {
        const q = f.path[Math.min(aiTickN - f.stamp - 1, f.path.length - 1)];
        if (q && Math.hypot(q.vx - body.vx, q.vy - body.vy) < 25 && Math.hypot(q.x - body.x, q.y - body.y) < 12
            && (aiTickN - f.stamp < AI_FC_EVERY || aiFcDoneTick === aiTickN))
            return f;                          // still on the predicted path (and not yet due for a refresh, or another body already used this tick's refresh)
    }
    aiFcDoneTick = aiTickN;
    const b = aiBallCopy(body), path = [];
    let end = 0;                               // -1 = into the left goal, +1 = into the right goal, 0 = neither within the look-ahead
    for (let i = 0; i < AI_FC_STEPS; i++) {
        const sc = b.step();
        path.push({ x: b.x, y: b.y, vx: b.vx, vy: b.vy });
        if (sc !== null || aiInGoal(b)) {
            end = b.x < W / 2 ? -1 : 1;
            break;
        }
    }
    f = { stamp: aiTickN, path, end };
    if (aiFcMap.size > 8)
        for (const k of aiFcMap.keys())
            if (k !== ball && !decoys.includes(k))
                aiFcMap.delete(k);             // forget bodies that are gone
    aiFcMap.set(body, f);
    return f;
}
function aiArrival(me) {
    const s = aiSide(me);
    if (AIB.vx * s > -90 || (AIB.x - me.x) * s < 0)
        return null;                           // the classic goal-side incoming shot
    const path = aiForecast().path;
    for (let n = 0; n < path.length; n++)
        if ((path[n].x - me.x) * s < 50)
            return { t: (n + 1) * DT, y: path[n].y, kind: 'goal-side' };
    return null;
}
// An opportunistic receive: the ball is not necessarily travelling toward our goal, but
// its predicted path passes close enough that a grapple-jump can contest it. The old
// aiArrival() only recognized a ball crossing our defensive x-plane from the goal side;
// lateral passes and balls travelling away from our goal could therefore go unchallenged.
function aiInterceptArrival(me) {
    const path = aiForecast().path;
    const maxX = Math.min(RANGE * 0.72, 230), maxY = 255;
    let best = null, bestD = Infinity;
    for (let n = 0; n < path.length; n++) {
        const t = (n + 1) * DT;
        if (t < 0.18 || t > 1.9)
            continue;
        const p = path[n], dx = Math.abs(p.x - me.x), dy = Math.abs(p.y - me.y);
        if (dx > maxX || dy > maxY)
            continue;
        // Prefer a close, near-term pass; do not start a costly rollout for a ball
        // that is merely somewhere in the same half of the arena.
        const d = dx * dx + dy * dy + t * t * 900;
        if (d < bestD) {
            bestD = d;
            best = { t, y: p.y, x: p.x, kind: 'opportunistic' };
        }
    }
    return best;
}

// The steering that keeps us furthest from the free ball over the next 0.6 s, or null if it is not going to reach us (the DODGE tactic, shared with the held-plan look-ahead below so that a plan that
// lets go of the ball is judged with the dodge the AI will really do afterwards, not as if it stood frozen).
function aiDodge(me, b, lo, hi) {
    if (Math.hypot(b.x - me.x, b.y - me.y) > 420 || aiPathMin(me, b, 0, false, lo, hi) >= AI_THREAT)
        return null;
    let best = null, bestD = -1;
    for (const dir of [0, -1, 1])
        for (const up of [false, true]) {
            const d = aiPathMin(me, b, dir, up, lo, hi) + (dir === 0 ? 4 : 0) + (up || !AI_LOW ? 0 : 14);
            if (d > bestD) {
                bestD = d;
                best = { dir, up };
            }
        }
    return best;
}

// Would grabbing the ball RIGHT NOW (from the air) and then holding it be survivable? One rollout, like a trial in the jump search: latch next tick, then the 'hold' plan.
function aiAirGrabSafe(me) {
    const V = aiSimNew(me), hs = { t: 0, dashT: null, plan: 'hold' };
    let latched = false;
    for (let i = 0; i < AI_SAFE_STEPS; i++) {
        const k = aiNoKeys();
        if (V.me.onBall) {
            latched = true;
            aiHeldKeys(V.me, V.b, hs, k);
        } else
            k.z = true;
        if (aiSimStep(V, k) !== null || aiDead(V))
            return false;
        if (i === 3 && !latched)
            return false;                      // the press did not take the ball (something else was nearer)
    }
    return latched;
}

// ---- tactics ----
let AI_GRIP_MIN = 1.6, AI_FLOAT_T = 0.5, AI_JUMP_HOLD = 0.6, AI_STAND = 90, AI_STANDS = [90, 130, 70, 160, 110], AI_HOLD_MAX = 1.6;
const AI_SLICE = 96, AI_PRE = 8;          // jump jobs: physics steps per tick, and the ticks of latency they plan around
const AI_SLICE_H = 48, AI_PRE_H = 24;      // held-plan jobs: bigger, because they must finish within their latency window (AI_PRE_H ticks) to be about the moment they land
let AI_JUMP_STEPS = 180, AI_SAFE_STEPS = 84, AI_HELD_STEPS = 96, AI_AFTER_STEPS = 72, AI_LOOP_STEPS = 180, AI_LOOP_MAX = 2.4, AI_STALL_MAX = 2.2; // look-ahead lengths (steps): a jump, the safe time after latching, a held plan, the time after a release
let AI_WAIT_FRAC = 0.5; // where the AI waits when the ball is not its business: 0 = against the net, 0.5 = the midline of its half (the book's Midline Defense), 1 = at its goal. (The old spot was 90 u from the net, about 0.19.)
const AI_RICOCHET = true;                  // a plinko user drops pegs where a shot is going to pass, to aim it (false = pegs only for dodging and at the usual spots)
const AI_WHIP_PAD = 40;                    // u: a whip look-ahead counts the ball coming within this much more than touching as a death (the boss's keys are delayed a few ticks, so a tight whip kills her for real)
const AI_CHUCK_MULT = 2.2;                 // campaign 2, stage 5 (ai[i].chuck): a throw that hits the other player is worth this many times as much (her goal is sealed: hits are all there is to aim for)
let AI_WHIP_BONUS = 60;                  // how much a whip that works in the look-ahead is preferred to the other shots
const AI_WHIP = true;                      // SPEED OF LIGHT held-ball combo: dash UP with the ball hooked (it is dragged up with us), then dash straight back DOWN so the rope whips it up and round us
// Each whip plan: wx = sideways lean of both dashes (+1 = towards the goal we attack, 0 = straight up and down), d = seconds between the up-dash and the down-dash (the ball needs time to rise)
const AI_WHIPS = { whipU: { wx: 0, d: 0.16 }, whipUS: { wx: 0, d: 0.26 }, whipUF: { wx: 1, d: 0.16 }, whipUFS: { wx: 1, d: 0.26 }, whipUB: { wx: -1, d: 0.2 } };
const AI_SPEED_OF_LIGHT = true;            // a dash with no cooldown (dashMin 0) is used as locomotion
let AI_HELD_FRAC = 0.8;                  // how far back towards our goal we wait while the enemy holds the ball over our half (1 = at the goal line)
const aiMid = me => NETX - aiSide(me) * AI_WAIT_FRAC * NETX;
// Grapple-jump launches: tap the grapple on the floor with weight held (weight multiplies the kick, and each tap within 1.5 s of the last makes the next one stronger and adds to our
// upward speed), then fly up with jump held. n taps reach higher, faster, than a plain jump; the look-ahead decides which n works.
let AI_TAP_T = 0.17, AI_TAP_ON = 0.13; // one tap every 0.17 s, the grapple down for 0.13 s (the hook needs 0.1 s to land)
const aiSide = me => (aiLeft(me.team) ? 1 : -1); // +1: we defend the left goal and attack to the right
const aiNoKeys = () => ({ l: false, r: false, up: false, dn: false, z: false, x: false, sp: false, sp2: false });
const aiNearest = (me, b) => me.candidates(me.sim ? b : ball).reduce((m, o) => (!m || o.d < m.d ? o : m), null); // (a planning copy only knows the body it plans with; the real game also offers the death ball and every decoy)
const aiDashKey = me => (me.slots().find(s => s[1] === 'dash') || ['sp'])[0]; // the key the dash is on (a campaign boss may have it on the second key)
const aiPlinkoKey = me => (me.slots().find(s => s[1] === 'plinko') || ['sp'])[0]; // the key the plinko is on
const aiCanDash = (me, hs) => me.has('dash') && me.dashSlot() >= 0 && !(hs && hs.noDash); // hs.noDash: this latch shoots with the rope only
const aiCanGrip = me => me.gCool <= 0 && me.gCharge > AI_GRIP_MIN; // the grapple meter: enough left to latch on and do something with it
// Track whether a held body is actually changing its state. Returns true only
// after a sustained no-progress interval; ordinary setup motion and fast shots
// keep the grip alive.
function aiHeldProgressStalled(hs, body) {
    const sample = { x: body.x, y: body.y, vx: body.vx, vy: body.vy };
    if (!hs.progressSample) {
        hs.progressSample = sample;
        hs.stallT = 0;
        return false;
    }
    const prev = hs.progressSample;
    const moved = Math.hypot(body.x - prev.x, body.y - prev.y);
    const changedSpeed = Math.hypot(body.vx - prev.vx, body.vy - prev.vy);
    const usefulMotion = moved > 22 || changedSpeed > 48 || Math.hypot(body.vx, body.vy) > 260;
    hs.stallT = usefulMotion ? 0 : (hs.stallT || 0) + DT;
    if (usefulMotion || hs.stallT >= 0.5)
        hs.progressSample = sample;
    return hs.stallT > AI_STALL_MAX;
}

// Keys for a tethered AI. hs = { t: seconds since the latch, plan, dashT: when we dashed (or null), n: tick counter }.
function aiHeldKeys(me, b, hs, k) {
    const s = aiSide(me), tb = me.tball || b, plan = hs.plan || 'hold', dashPlan = plan === 'shootF' || plan === 'shootU', shoot = dashPlan || plan === 'sling' || plan === 'slingU', loop = plan === 'loopO' || plan === 'loopU', whip = AI_WHIPS[plan] || null;
    hs.t += DT;
    hs.n = (hs.n || 0) + 1;
    k.z = plan !== 'drop' && (plan !== 'tap' || hs.t < 0.35); // 'tap' = a short controlled receive/release; 'drop' = let go right now
    const room = (NETX - tb.x) * s, homeDist = aiLeft(me.team) ? tb.x : W - tb.x; // room: how far the ball is onto our side of the net; homeDist: its distance from our goal line
    const pulling = plan === 'pull' && room < AI_PULL_ROOM && hs.t < AI_PULL_MAX && homeDist > NETX * AI_GOAL_BUFFER + 40; // a pull only exists to get the ball off the middle: once there is room for a shot, running home any longer just whips the ball round us and into our own goal
    const dir = plan === 'pull' ? (pulling ? -s : 0) : plan === 'hold' ? 0 : s;
    k.r = dir > 0;
    k.l = dir < 0;
    k.up = shoot ? (plan === 'sling' ? hs.t < 0.5 : plan === 'slingU' ? hs.t < 0.9 : hs.t < 0.15 && hs.dashT === null && plan === 'shootF') : hs.t < AI_FLOAT_T; // otherwise float (jump held) just after the latch, so we stay up over the ball while the rope drags it about; then come down (the dash only recharges on the ground)
    if (loop) { // orbit the ball: keep moving along the circle we are on (osL = over the top, usL = underneath), floating whenever the circle is going up
        const rx = me.x - tb.x, ry = me.y - tb.y, d = Math.hypot(rx, ry) || 1, sp = plan === 'loopO' ? s : -s;
        const tx = sp * -ry / d, ty = sp * rx / d; // unit tangent: which way we have to move to keep going round
        k.r = tx > 0.3;
        k.l = tx < -0.3;
        k.up = ty < 0.3;
    }
    if (whip) { // up-dash, then (after whip.d s) a down-dash, then let the swing run and release when it scores. Both dashes lean the same way sideways
        const lean = whip.wx * s, n = hs.nd || 0;
        k.r = lean > 0;
        k.l = lean < 0;
        k.up = n === 0 || (n === 1 && hs.t - hs.dashT < whip.d);
        if (n === 0 && hs.t >= 0.04 && aiCanDash(me, hs)) {
            k[aiDashKey(me)] = true; k.up = true; k.dn = false;
            hs.dashT = hs.t; hs.nd = 1;
        } else if (n === 1 && hs.t - hs.dashT >= whip.d && aiCanDash(me, hs)) {
            k[aiDashKey(me)] = true; k.up = false; k.dn = true;
            hs.dashT = hs.t; hs.nd = 2;
        } else if (n >= 2) {
            k.up = false; k.dn = false; k.r = false; k.l = false; // (the whip is done: the ball swings round us on its own)
        }
    }
    const sol = me.dashMin === 0 && (hs.nd || 0) < 6 && (hs.dashT === null || hs.t - hs.dashT > 0.22); // SPEED OF LIGHT: no cooldown, so a swing can be dashed again and again (and the plan is not 'spent' after the first)
    if (dashPlan && (hs.dashT === null || sol) && hs.t >= 0.04 && aiCanDash(me, hs)) { // the dash direction is whatever arrows are held when the key goes down
        k[aiDashKey(me)] = true;
        k.up = plan === 'shootU';
        k.r = s > 0;
        k.l = s < 0;
        hs.dashT = hs.t;
        hs.nd = (hs.nd || 0) + 1;
    }
    else if (AI_LOOP_DASH && loop && (hs.dashT === null || sol) && hs.t >= (sol ? 0.12 : 0.3) && aiCanDash(me, hs)) { // dash along the orbit's tangent to keep the loop fast
        const rx = me.x - tb.x, ry = me.y - tb.y, d = Math.hypot(rx, ry) || 1, sp = plan === 'loopO' ? s : -s, tx = sp * -ry / d, ty = sp * rx / d;
        k[aiDashKey(me)] = true; k.r = tx > 0.3; k.l = tx < -0.3; k.up = ty < -0.3; k.dn = ty > 0.3;
        hs.dashT = hs.t;
        hs.nd = (hs.nd || 0) + 1;
    }
    // A deliberate overhand is not just a quick release: keep shaping the ball while
    // it is still being pulled through the forward arc. The extra window lets the AI
    // move the contact point farther upfield and react to a defender's commitment.
    const overhandShape = plan === 'loopO' && hs.t < 0.78 && !aiRisky(tb, me) &&
        (tb.y > me.y - 35 || Math.hypot(tb.vx, tb.vy) < 1050);
    if (overhandShape) k.x = true;              // weighted pull helps draw the ball down/nearer during the shaping window
    if ((shoot || loop || whip) && hs.n % 2 === 0 && (hs.dashT !== null ? hs.t - hs.dashT > 0.14 : hs.t > (loop ? (plan === 'loopO' ? 0.72 : 0.35) : 0.4)) && (!whip || (hs.nd || 0) >= 2) && (aiFlight(tb, me.team) || aiBallHit(tb, me) >= AI_HIT_MIN))
        k.z = false;                           // release only after the overhand has had time to shape, unless it becomes unsafe
    else if (hs.t > (loop || whip ? AI_LOOP_MAX : AI_HOLD_MAX) && (plan !== 'pull' || !pulling) && plan !== 'push' && !aiRisky(tb, me))
        k.z = false;                           // could not line it up: give it up (but never into a bad spot: only a meter about to run out lets go of a ball that would end up in or near our goal)
    else if (hs.t > AI_STALL_MAX && plan === 'push' && !aiRisky(tb, me))
        k.z = false;                           // carried it as far as it goes: toss it
    else if (me.gCharge < 0.15)
        k.z = false;                           // the meter is about to tear it away anyway: let go on our own terms
    if (hs.rescue !== undefined && hs.t > hs.rescue && !aiRisky(tb, me))
        k.z = false;                           // a rescue grab: it only had to bleed off the ball's speed. (Only let go if the ball is then somewhere safe: a slow ball left rolling towards our goal is just a goal a moment later; the normal plans take over instead.)
    if (hs.plink && !hs.plinked && hs.t >= 0.05 && me.cd.plinko <= 0 && !me.casts.length) { // plinko whip: drop the peg right here, pushing out the way chosen
        k[aiPlinkoKey(me)] = true;
        k.l = hs.plink === 'l'; k.r = hs.plink === 'r'; k.up = hs.plink === 'up'; k.dn = false;
        hs.plinked = true;
        if (!me.sim)
            aiStats.whip = (aiStats.whip || 0) + 1;
    }
    if (hs.warp && !hs.warped && hs.t >= 0.05 && me.warp && me.cd.warp <= 0) { // warp to the marker mid-hold: the rope is stretched past its length and whips the ball
        k.sp = true;
        hs.warped = true;
    }
}
// Keys during an engage jump (before the grapple latches). E = { t, mode: 'toward' | 'none' | 'away' }.
function aiEngageKeys(me, b, E, k) {
    E.t += DT;
    const taps = E.taps || 0;
    k.up = E.t < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.35);
    if (taps) {
        const i = Math.floor(E.t / AI_TAP_T);
        k.z = i < taps && E.t - i * AI_TAP_T < AI_TAP_ON;
        k.x = E.t < taps * AI_TAP_T;         // weighted kicks
    }
    const dx = b.x - me.x;
    if (E.mode === 'toward' && Math.abs(dx) > 50)
        k[dx > 0 ? 'r' : 'l'] = true;
    else if (E.mode === 'away' && Math.abs(dx) < 130)
        k[dx > 0 ? 'l' : 'r'] = true;      // too close to latch from here: open the gap while we rise
    if (me.dashMin === 0 && E.mode === 'toward' && E.t > 0.12 && E.t - (E.dashT === undefined ? -1 : E.dashT) > 0.3 && Math.abs(dx) > 340 && me.dashSlot() >= 0 && !me.casts.length) { // SPEED OF LIGHT: dash across the gap in mid-flight (never near enough to run into it)
        k[aiDashKey(me)] = true; k.r = dx > 0; k.l = dx < 0; k.dn = false;
        E.dashT = E.t;
    }
    if (!me.ground && Math.hypot(dx, b.y - me.y) < RANGE + 30) { // (candidates() is the expensive part, so only ask when the ball could be in reach)
        const near = aiNearest(me, b);
        if (near && near.b && near.ball === b) // the body we are after is the nearest thing in reach: latch on.
            k.z = !((me.rope || me.pending) && !me.onBall); // (A held grapple never re-targets: if the tap jump left us hooked to the floor, let go for a tick so the next press takes the ball. Before this, a ball that arrived while we hung on a floor rope flew past un-grabbed.)
    }
}

// ---- crossing: hop over a slow ball that is behind us, so the shot can start from behind it ----
// Our overhand shot starts BEHIND the ball (the side nearer our own goal): jump over it, grapple it as we go, swing it up and over and let go toward their goal. When the ball is between us and
// our own goal we first have to get round it. The only way past a ball that kills on touch is over it, so: jump, drift toward our own goal, land behind it. aiCrossJob plays that forward on a
// copy of the game with a few jump lengths and only commits to one that never touches the ball and lands clear of it.
const AI_PRE_X = 2, AI_SLICE_X = 192;      // the plain hop is a standing jump: it needs almost no 'ticks of latency' to plan around (AI_PRE = 8 made it stand and think), and its rollouts are short, so they can be run in bigger slices
let AI_CROSS_MIN_GAP = 46;               // u: a hop over the ball must stay at least this far from it (contact is ~32: the old 34 left 2 u, and the real jump never starts exactly where the plan assumed)
let AI_CROSS_HOLDS = [0.7, 1.1, 1.6], AI_CROSS_CLEAR = 40, AI_CROSS_ROOM = 150; // how long the jump key is held (s), and how far behind the ball we must land (u)
function aiCrossKeys(me, X, k) {
    X.t += DT;
    k.up = X.t < X.hold;
    k[aiSide(me) > 0 ? 'l' : 'r'] = true;   // toward our own goal
}
function* aiCrossJob(me0, frozen, out, pre = AI_PRE) {
    const S = aiSimNew(me0), s = aiSide(me0);
    let n = 0;
    for (let i = 0; i < pre; i++) {         // the real AI carries on with `frozen` while this runs
        aiSimStep(S, frozen);
        if (aiDead(S))
            return;
    }
    const trial = function* (hold, jx, jv) {   // one hop from a start nudged by jx (position) / jv (speed): does it clear the ball by a real margin and land behind it?
        const V = aiSimFork(S), X = { t: 0, hold };
        V.me.x += jx;
        V.me.vx += jv;
        let minD = 1e9;
        for (let i = 0; i < 300; i++) {
            const k = aiNoKeys();
            aiCrossKeys(V.me, X, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                return false;                  // it got us, or it went in our goal anyway
            minD = Math.min(minD, aiGap(V));
            if (V.me.ground && X.t > 0.3)
                return minD > AI_CROSS_MIN_GAP && (V.me.x - V.b.x) * s < -AI_CROSS_CLEAR; // landed: clear, and behind it?
            if (++n % AI_SLICE_X === 0)
                yield;
        }
        return false;
    };
    const calm = Math.hypot(S.b.vx, S.b.vy) < 40; // a ball lying still: one rollout and the clearance margin are enough; a moving one is only trusted if the hop also works from a slightly different start
    for (const hold of AI_CROSS_HOLDS)
        if ((yield* trial(hold, 0, 0)) && (calm || ((yield* trial(hold, 6, 35)) && (yield* trial(hold, -6, -35))))) {
            out.ok = true;
            out.hold = hold;
            return;
        }
}

