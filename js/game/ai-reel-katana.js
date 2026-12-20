// AI for REEL, KATANA and the WALLLESS GOAL GUARD (the game has both specials, but AI_SPECIAL_HANDLERS in ai-specials.js has no entry for them). Load after ai-specials.js. Nothing in the AI files is edited: the two
// functions that dispatch a special (aiSpecialAttempt: start one, aiSpecialRun: keep a multi-tick plan going) are wrapped once, and a plan {id:'rreel'} / {id:'rkat'} owns the keys while it runs.
//
// REEL  (physics/reel.js). With a rope out:
//   ball on the rope   threat (ball flying at her own goal) -> REEL IN to bring it back.   Else with the cooldown ready and the ball close -> WHIP: pay out, then reel in (a whippy shot).   Else a quick reel in.
//   a hooked player    the ball is on HER side of the pair (the swing would carry them toward it) -> pay out: fling them away.   The ball is out beyond them -> reel them in, back from it.
// KATANA (physics/katana.js). Eight aim directions (the arrow keys), so eight lines are scored, as a poke (range 3 PL, shoves the ball / players) and as a full charge (global line that cuts
//   25% of every player on it, and shoves): a line through the death ball scores for the way it would send it (toward the goal she attacks: big; ball already heading there: bigger; toward her own: bad),
//   a line through an enemy scores (a full charge cuts), a line through both scores extra, and an enemy holding the ball is worth more. Hold the key with the arrows on that line, let go.
const ROGUE_AI = {};
const AI_KAT_DIRS = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]];

// ---------------- REEL ----------------
ROGUE_AI.reel = function (me, A, k) {
    if (me.sim || !me.rope || me.casts.length || (A.reelT || 0) > 0)
        return;
    const atk = aiGoalSign(me), foes = aiFoes(me);
    let S = null;
    if (me.tp >= 0 && allPlayers[me.tp]) {
        const f = allPlayers[me.tp], ax = f.x - me.x, ay = f.y - me.y, bx = ball.x - f.x, by = ball.y - f.y, away = ax * bx + ay * by < 0, nearBall = Math.hypot(bx, by) < 420;
        if (away && nearBall && me.cd.reel <= 0)
            S = { id: 'rreel', t: 0, pay: 0.45, pull: 0 };            // throw them off the ball
        else if (!away && nearBall)
            S = { id: 'rreel', t: 0, pay: 0, pull: 0.8 };             // haul them back from it
        else if (me.cd.reel <= 0 && Math.random() < 0.3)
            S = { id: 'rreel', t: 0, pay: 0.45, pull: 0 };            // (just throwing them around)
    } else if (me.onBall && me.tball === ball) {
        const d = Math.hypot(ball.x - me.x, ball.y - me.y), threat = aiForecast(ball).end === -atk && Math.hypot(ball.vx, ball.vy) > 300;
        if (threat)
            S = { id: 'rreel', t: 0, pay: 0, pull: 0.6 };
        else if (me.cd.reel <= 0 && d < 320)
            S = { id: 'rreel', t: 0, pay: 0.4, pull: 0.7 };           // the whip: out, then in
        else if (d > 130)
            S = { id: 'rreel', t: 0, pay: 0, pull: 0.5 };             // a quick pull for a quick shot
    }
    if (!S)
        return;
    A.sp = S;
    k.sp = true;
    k.x = S.pay <= 0;
};
function aiReelRun(me, A, k, S) {
    S.t += DT;
    if (!me.rope || !me.alive || S.t > S.pay + S.pull) {
        A.sp = null;
        A.spCool = 0.5;
        A.reelT = 0.8;
        return;
    }
    k.sp = true;
    k.x = S.pull > 0 && S.t >= S.pay;
}

// ---------------- KATANA ----------------
function aiKatanaLines(me) { // the best line to cut along right now: { score, dx, dy, full } or null
    const atk = aiGoalSign(me), foes = aiFoes(me), mates = players.filter(q => q !== me && q.alive && q.team === me.team), heading = aiForecast(ball).end;
    let best = null;
    for (const [dx, dy] of AI_KAT_DIRS) {
        const m = Math.hypot(dx, dy), ux = dx / m, uy = dy / m;
        for (const full of [false, true]) {
            if (!full && me.cd.katana > 0)
                continue;
            const len = full ? KATANA_GLOBAL : KATANA_RANGE, hw = full ? KATANA_FULL_W : KATANA_W, T = full ? KATANA_DELAY + 0.1 : 0.08;
            const ex = me.x + ux * len, ey = me.y + uy * len, touches = (x, y, r) => distToSeg(x, y, me.x, me.y, ex, ey) < r + hw;
            const ballOn = touches(ball.x + ball.vx * T, ball.y + ball.vy * T, ball.r);
            let score = 0, foeOn = 0;
            if (ballOn) {
                const g = ux * atk;
                if (g > 0.35)
                    score += 2.5 * g + (heading === atk ? 2.5 : 0) + (full ? 0.5 : 0);     // toward the goal she attacks: bigger if it is already going there
                else if (g < -0.35)
                    score -= 4 * -g;                                                       // toward her own goal
                else
                    score += 0.3;
                if (heading === -atk && g > 0)
                    score += 2;                                                            // a save: it turns a shot against her around
            }
            for (const q of foes)
                if (touches(q.x + q.vx * T, q.y + q.vy * T, q.r) && !(q.awakeT > 0) && !(q.invT > 0)) {
                    foeOn++;
                    score += (full ? 4 : 1) + (q.onBall ? (full ? 2 : 1.5) : 0);
                }
            for (const q of mates)
                if (touches(q.x, q.y, q.r))
                    score -= full ? 5 : 1.5;
            if (ballOn && foeOn)
                score += 2;                                                                // one line, both: pressure the goal and cut them down
            if (!best || score > best.score)
                best = { score, dx, dy, full };
        }
    }
    return best;
}
ROGUE_AI.katana = function (me, A, k) {
    if (me.sim || me.cd.katana > 0 || me.casts.length || me.onBall || me.rope || me.pending || (A.katT || 0) > 0)
        return;
    const b = aiKatanaLines(me);
    if (!b || b.score < (b.full ? 5 : 3))
        return;
    const hold = b.full ? KATANA_FULL_T + 0.06 : KATANA_MIN_T + 0.8 * (KATANA_FULL_T - KATANA_MIN_T);
    A.sp = { id: 'rkat', t: 0, hold, dx: b.dx, dy: b.dy };
    k.sp = true;
    k.l = b.dx < 0; k.r = b.dx > 0; k.up = b.dy < 0; k.dn = b.dy > 0;
};
function aiKatanaRun(me, A, k, S) {
    S.t += DT;
    if (!me.alive || me.stunT > 0) {
        A.sp = null;
        return;
    }
    k.l = S.dx < 0; k.r = S.dx > 0; k.up = S.dy < 0; k.dn = S.dy > 0; // (the arrows only point: let go and it cuts along the last direction pointed)
    if (S.t < S.hold + DT)
        k.sp = true;
    else {
        k.sp = false;
        A.sp = null;
        A.spCool = 0.5;
        A.katT = 1.2;
    }
}

// ---------------- the wrappers ----------------
let AI_EXTRA_ON = false;
function aiExtraInstall() {
    if (AI_EXTRA_ON || typeof aiSpecialAttempt !== 'function' || typeof aiSpecialRun !== 'function')
        return;
    AI_EXTRA_ON = true;
    const attempt = aiSpecialAttempt, run = aiSpecialRun;
    aiSpecialAttempt = function (context) {
        const h = ROGUE_AI[context.id];
        if (!h)
            return attempt(context);
        const before = context.state.sp;
        h(context.me, context.state, context.keys);
        const planChanged = context.state.sp !== before;
        return { available: true, started: planChanged || !!context.keys.sp, planChanged, keepLookahead: false };
    };
    aiSpecialRun = function (me, A, k) {
        const S = A.sp;
        if (S && S.id === 'rreel') {
            aiReelRun(me, A, k, S);
            return;
        }
        if (S && S.id === 'rkat') {
            aiKatanaRun(me, A, k, S);
            return;
        }
        return run(me, A, k);
    };
}
// ---------------- WALLLESS GOAL GUARD ----------------
// On the Wallless stage the goal mouths reach the ceiling, so a high shot is a goal unless the keeper is up there to meet it. The AI nearest her own goal reacts to a shot (the ball flying at
// her goal at speed) that will arrive above her, or is already above her: WEIGHT held and the grapple tapped (a weighted grapple jump off the floor chains higher each time; in the air the tap
// re-hooks the nearest surface), and the moment the ball is within reach the grapple is held to grab it. Runs after the normal special logic each tick, so it owns the movement keys while it applies.
function aiWallGuard(me, A, k) {
    if (me.sim || !me.alive || !(me.stunT <= 0 || me.stunT === undefined) || typeof STG === 'undefined' || !STG.wallless || me.onBall) {
        A.wgT = 0;
        return;
    }
    const atk = aiGoalSign(me), gx = atk > 0 ? 0 : W, toward = -atk * ball.vx;      // her own goal line, and how fast the ball is flying at it
    if (toward < 250 || Math.abs(ball.x - gx) > W * 0.8 || Math.abs(me.x - gx) > W * 0.45) {
        A.wgT = 0;
        return;
    }
    const t = Math.min(1.5, Math.abs(ball.x - gx) / toward), arrives = ball.y + ball.vy * t;
    if (!(arrives < me.y - 45 || ball.y < me.y - 60)) {                               // it will not come in above her: the ordinary defence is enough
        A.wgT = 0;
        return;
    }
    A.wgT = (A.wgT || 0) + DT;
    k.x = true;
    if (Math.hypot(ball.x - me.x, ball.y - me.y) < playerReach(me)) {
        k.z = true;                                                                      // in reach: grab it
        return;
    }
    k.z = A.wgT % 0.26 < 0.16;                                                           // hop, hop, hop
    k.dn = false;
}
// cooldowns of the two plans tick down here (the AI's own A.spCool is reused for the short pause)
if (typeof aiSpecial === 'function') {
    const spec = aiSpecial;
    aiSpecial = function (me, A, k) {
        if (A.reelT > 0)
            A.reelT -= DT;
        if (A.katT > 0)
            A.katT -= DT;
        const r = spec(me, A, k);
        aiWallGuard(me, A, k);
        return r;
    };
}
aiExtraInstall();
