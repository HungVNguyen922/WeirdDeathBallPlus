// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Movement, traversal, and repositioning abilities.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

function aiInvKeys(me, en, V, k) {
    if (V.kind === 'barb') {
        aiBarbKeys(me, en, V, k, ball);
        return;
    }
    aiInvadeKeys(me, en, V, k);
}
// A 1v1 invade beyond "the enemy is holding the ball": the specials that want to be up close
function aiInvadeEager(me, tgt) {
    if (me.has('barbwire') && me.cd.barbwire <= 0)
        return Math.abs(tgt.x - me.x) < 420;
    if (me.has('bat')) {
        const c = me.casting('bat');
        return !!c && c.charging && c.charge >= 0.9 && Math.abs(tgt.x - me.x) < 450;
    }
    if (me.has('explode') && me.cd.explode <= 0)
        return Math.hypot(tgt.x - ball.x, tgt.y - ball.y) < 300;
    return false;
}



// ================= HOPPER / BOOMERANG / PORTAL / SWAP / SMOKE =================
// HOPPER is a transition tool: climb to the ceiling, traverse to the useful half,
// then hop down (or release onto a wall and descend). Never idle on the ceiling.
let AI_HOP_CLIMB_NEAR = 150;
let AI_HOP_TRANSIT_MARGIN = 120;
let AI_HOP_DROP_REACH = 760;
let AI_BOOM_RANGE = 650;
let AI_BOOM_MIN = 100;
let AI_BOOM_LOW = 110;
let AI_SMOKE_PROJ = 320;
let AI_SWAP_HOG = 1.5;
let AI_SWAP_AIM_T = 2.2;
let AI_PORTAL_WALK = 420;
const aiRound = () => score[0] + score[1];
function aiSpHopper(me, A, k) {
    if (me.hopT > 0 || me.casts.length) return;
    const s = aiSide(me), atk = aiGoalSign(me), foes = aiFoes(me);
    const forecast = aiForecast(ball), incoming = forecast.end === -atk && Math.hypot(ball.vx, ball.vy) > 300;
    const ballAttack = (ball.x - NETX) * atk > -100;
    const enemyHolder = foes.some(q => q.onBall && q.tball === ball);
    const away = (me.x - NETX) * s > 40;

    // A ceiling cling is always a transit opportunity. Pick the half that needs
    // the player, then crawl there; the run state releases near the target.
    if (me.clinging && me.surf === 'C' && !me.onBall && !A.sp) {
        const defend = incoming || (away && ((ball.x - NETX) * s < -80 || aiUrgent(me)));
        const targetX = defend ? NETX - s * AI_HOP_TRANSIT_MARGIN : NETX + s * AI_HOP_TRANSIT_MARGIN;
        A.sp = { id:'hop', mode:'transit', targetX, defend, t:0, stage:1 };
        return;
    }
    // A wall cling is also a route, not a parking state: crawl down immediately.
    if (me.clinging && (me.surf === 'L' || me.surf === 'R') && !me.onBall && !A.sp) {
        A.sp = { id:'hop', mode:'wall-drop', t:0, stage:2 };
        return;
    }
    // Opening climb with the ball remains a separate, rollout-validated play.
    const rnd = aiRound();
    if (me.onBall && me.tball === ball && A.hclRound !== rnd && Math.abs(me.x - NETX) < AI_HOP_CLIMB_NEAR && Math.abs(ball.x - NETX) < AI_HOP_CLIMB_NEAR && Math.hypot(ball.vx, ball.vy) < 250 && (me.x - NETX) * s < 40) {
        A.hclRound = rnd;
        const pl = aiHclPlan(me);
        if (pl) A.sp = { id:'hclimb', t:0, T1:pl.T1, push:pl.push, T2:AI_HCL_T2, hs:{ t:0, dashT:null, plan:pl.plan, noDash:true } };
        return;
    }
    if (me.cd.hopper > 0 || me.onBall || me.rope || me.pending || !me.ground || me.clinging) return;
    // Invade when the ball / opponent's possession is on their half; return when
    // a shot threatens home. Hopper is not spent on speculative enemy crashes.
    const needTransit = (ballAttack || enemyHolder) && (me.x - NETX) * s > -80 && !aiUrgent(me);
    const needSave = away && (incoming || (ball.x - NETX) * s < -80 || aiUrgent(me));
    if (needTransit || needSave) A.sp = { id:'hop', mode:'transit', targetX: needSave ? NETX - s * AI_HOP_TRANSIT_MARGIN : NETX + s * AI_HOP_TRANSIT_MARGIN, defend:needSave, t:0, stage:0 };
}
function aiHopRun(me, A, k, S) {
    S.t += DT;
    const s = aiSide(me);
    if (S.t > 5.5 || !me.has('hopper') || me.onBall) { A.sp = null; A.spCool = 0.5; return; }
    if (S.stage === 0) { // launch from floor to ceiling
        if (me.hopT > 0 || me.clinging) { S.stage = 1; S.t = 0; return; }
        if (me.cd.hopper > 0 || !me.ground) { A.sp = null; A.spCool = 0.5; return; }
        k.sp = S.t < 0.05;
        if (S.t > 0.3) { A.sp = null; A.spCool = 0.5; }
        return;
    }
    if (me.hopT > 0) return;
    if (S.mode === 'wall-drop' || (S.stage >= 2 && (me.surf === 'L' || me.surf === 'R'))) {
        if (!me.clinging || (me.surf !== 'L' && me.surf !== 'R')) { A.sp = null; A.spCool = 0.5; return; }
        const floor = aiFloorY(me.x) - me.r;
        if (me.y >= floor - 75 || S.t > 4.8) {
            k.up = false; k.dn = true; k.l = k.r = false;
            A.sp = null; A.spCool = 0.8; return;
        }
        k.up = false; k.dn = true; k.l = k.r = false;
        return;
    }
    if (!me.clinging || me.surf !== 'C') { A.sp = null; A.spCool = 0.8; return; }
    const tx = Math.max(me.r, Math.min(W - me.r, S.targetX));
    k.up = true; k.l = k.r = false;
    if (Math.abs(me.x - tx) <= 75) {
        // If the hop has recharged, use it to go straight to the floor on this
        // half. Otherwise release from the ceiling; never wait there for cooldown.
        if (me.cd.hopper <= 0) {
            k.up = false; k.sp = true;
            S.stage = 3;
            return;
        }
        k.up = false; k.dn = true;
        A.sp = null; A.spCool = 0.8;
        return;
    }
    if (S.t > 4.7) {
        k.up = false; k.dn = true; A.sp = null; A.spCool = 0.8; return;
    }
    k.r = tx > me.x; k.l = tx < me.x;
    if (S.stage === 3 && me.hopT <= 0 && !me.clinging) { A.sp = null; A.spCool = 0.8; }
}
// THE OPENING NET CLIMB. Walking up the net with the ball on the rope is only worth it if it does not get us killed (the ball whips round behind us faster than we can steer once we are
// up there), so the plan is rolled forward first: climb for T1 s, then swing the ball with one of the usual tethered plans for T2 s. Only a plan that stays clear of the ball the whole way
// (and does not give the goal away) is played, the best-looking one; if none does, we do not climb at all and the usual tethered play carries on.
const AI_HCL_T1 = [0.1, 0.35, 0.8];
const AI_HCL_PUSH = [1, 0];                // the net angle: 1 = push into the net while climbing, 0 = just climb (no push, the rope's pull decides)   // s of climbing before the swing
const AI_HCL_PLANS = ['sling', 'loopO', 'hold'];
const AI_HCL_T2 = 1.2;                     // s of swinging up there
function aiHclKeys(me, b, S, k) {
    const s = aiSide(me);
    if (S.t < S.T1) {
        k.z = true;                            // keep the rope on
        k.r = S.push && s > 0;
        k.l = S.push && s < 0;
        k.up = true;
    } else
        aiHeldKeys(me, b, S.hs, k);
}
const AI_HCL_MARGIN = 8;                  // u: the ball has to stay this much further off than touching all the way (the real ball never matches the rollout exactly: an enemy on the rope, a tick of lag)
const AI_HCL_JIT = [[0, 0], [30, 0], [-30, 0]]; // the ball starts a little off in each trial: a plan has to survive all of them (in testing the real ball drifts ~30 u off the rolled one within a second, e.g. an enemy on the rope; 18 was not enough)
function aiHclPlan(me) {
    const fx = snapshotFx(); // (a rolled ball nudges the pegs and the saw: put them back)
    try { return aiHclPlanRun(me); } finally { restoreFx(fx); }
}
function aiHclPlanRun(me) {
    let best = null;
    const s = aiSide(me), V0 = aiSimNew(me);
    for (const T1 of AI_HCL_T1)
      for (const push of AI_HCL_PUSH)
        for (const plan of AI_HCL_PLANS) {
            let ok = true, goal = 0, end = null;
            for (const [jx, jy] of AI_HCL_JIT) {
                const S = { T1, push, T2: AI_HCL_T2, t: 0, hs: { t: 0, dashT: null, plan, noDash: true } }, V = aiSimFork(V0);
                V.b.x += jx;
                V.b.y += jy;
                for (let i = 0, n = Math.round((T1 + AI_HCL_T2) / DT); i < n && ok; i++) {
                    const k = aiNoKeys();
                    aiHclKeys(V.me, V.b, S, k);
                    S.t += DT;
                    const sc = aiSimStep(V, k);
                    if (V.me.alive === false || aiGap(V) < V.me.r + V.b.r + AI_HCL_MARGIN)
                        ok = false;
                    else if (sc !== null) {
                        goal = sc === me.team ? 1 : -1;
                        if (goal < 0)
                            ok = false;
                        break;
                    }
                }
                if (!ok)
                    break;
                if (!end)
                    end = V;
            }
            if (!ok)
                continue;
            const v = goal * 400 - (end.b.x - NETX) * s + (end.b.y < end.me.y ? 30 : 0); // a goal for us; else the ball ending up on their side (and above us)
            if (!best || v > best.v)
                best = { v, T1, push, plan };
        }
    return best;
}
function aiHclimbRun(me, A, k, S) {
    S.t += DT;
    if (S.t > S.T1 + S.T2 || !me.onBall || me.tball !== ball) { A.sp = null; A.spCool = 0.3; return; }
    const dx = me.x - ball.x, dy = me.y - ball.y, g = Math.hypot(dx, dy) || 1, closing = ((ball.vx - me.vx) * dx + (ball.vy - me.vy) * dy) / g;
    if (g < me.r + ball.r + 70 && closing > 200) { // the real ball is not the rolled one: it is about to get us. Let go of the rope now (and carry on with the usual play)
        k.z = false;
        A.sp = null;
        A.spCool = 0.3;
        return;
    }
    aiHclKeys(me, ball, S, k);
}
function aiSpBoomerang(me, A, k) {
    if (me.cd.boomerang > 0 || me.onBall || me.casts.length || (typeof boomCount === 'function' && boomCount(me) > 0))
        return;
    let best = null;
    for (const q of aiFoes(me)) {
        const dx = q.x - me.x, dy = q.y - me.y, d = Math.abs(dx), fl = aiFloorY(q.x);
        if (d > AI_BOOM_RANGE || d < AI_BOOM_MIN || netBetween(me, q))
            continue;
        const low = q.y > fl - AI_BOOM_LOW && Math.abs(dy) < 130 && !q.onBall;
        const up = !low && (q.onBall || q.y < fl - 150) && d < AI_BOOM_RANGE * 0.8;
        if (!low && !up)
            continue;
        const pr = low ? 2 : 1;
        if (!best || pr > best.pr || (pr === best.pr && d < best.d))
            best = { pr, d, dir: Math.sign(dx), low };
    }
    if (!best)
        return;
    k.l = best.dir < 0;
    k.r = best.dir > 0;
    k.up = k.dn = false;
    k.x = best.low;                            // weight arcs the volley down into the floor (a sweep); without it they arc up
    k.sp = true;
    A.spCool = 0.6;
}
function aiSpSmoke(me, A, k) {
    if (me.cd.smoke > 0 || me.smokeT > 0)
        return;
    const s = aiSide(me), foes = aiFoes(me);
    let go = false;
    for (const pr of projectiles) { // an enemy arrow or boomerang flying at us
        if (pr.team === me.team || pr.stuck || (pr.type !== 'arrow' && pr.type !== 'boomerang'))
            continue;
        const dx = me.x - pr.x, dy = me.y - pr.y, d = Math.hypot(dx, dy), sp = Math.hypot(pr.vx, pr.vy);
        if (d < AI_SMOKE_PROJ && sp > 100 && (pr.vx * dx + pr.vy * dy) / (sp * Math.max(d, 1)) > 0.7) { go = true; break; }
    }
    if (!go && (me.x - NETX) * s > 0 && foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < 420 && Math.hypot(q.x - ball.x, q.y - ball.y) < 320))
        go = true;                             // invading, with the ball by them: they cannot see what they are about to walk into
    if (!go && me.onBall && A.hs && /^(shoot|sling|loop|whip)/.test(A.hs.plan || '') && A.hs.t > 0.2 && Math.hypot(ball.vx, ball.vy) > 200)
        go = true;                             // hide the angle and timing of our shot
    if (go) {
        k.sp = true;
        A.spCool = 0.5;
    }
}
function aiSpPortal(me, A, k) {
    if (me.casts.length || me.pcast || me.onBall || me.rope || me.pending)
        return;
    const s = aiSide(me), mine = portals.filter(q => q.owner === me), away = (me.x - NETX) * s > 80, home = (me.x - NETX) * s < -60;
    if (mine.length >= 2) { // a pair can serve either direction: use the entry on our side to reach a loose ball across the net
        const race = aiLooseBallRace(me), ballAcross = (ball.x - NETX) * s > me.r;
        const entry = race && ballAcross && !away
            ? mine.find(q => (q.x - NETX) * s < 0)
            : mine.find(q => (q.x - NETX) * s > 0);
        if (entry && me.ground && Math.abs(entry.x - me.x) < AI_PORTAL_WALK && ((race && ballAcross) || (away && A.retCool <= 0)))
            A.sp = { id: 'pwalk', t: 0, pid: entry.id };
        return;
    }
    if (me.cd.portal > 0 || !me.ground)
        return;
    // DEFENCE: the ball is going to score on us and passes right by where we stand: put a portal on ourselves (we are the one standing in its way) and step back out of it; the ball goes in and
    // comes out of the other end. Needs the other end to exist already (so it is the second one).
    if (mine.length === 1) {
        const f = aiForecast(ball);
        if (f.end === -aiGoalSign(me) && f.path.length > 20) {
            const hit = f.path.findIndex((q, i) => i * DT > 0.2 && i * DT < 1.2 && Math.hypot(q.x - me.x, q.y - me.y) < PORTAL_R + ball.r + 20);
            if (hit >= 0 && Math.hypot(ball.vx, ball.vy) > 300 && Math.hypot(ball.x - mine[0].x, ball.y - mine[0].y) > 120) {
                A.sp = { id: 'portal', t: 0, back: Math.sign(me.x - ball.x) || s };
                return;
            }
        }
    }
    const homeX = NETX - s * NETX * 0.5, calm = !aiFoes(me).some(q => Math.hypot(q.x - me.x, q.y - me.y) < 140) && !aiDodge(me, ball, me.r, W - me.r);
    if (!calm)
        return;
    if (mine.length === 0) {
        if ((home && Math.abs(me.x - homeX) < 200) || away)
            A.sp = { id: 'portal', t: 0 };     // the first one: at home, or (if we are already over there) on their side
    } else if ((mine[0].x - NETX) * s < 0 ? away : home) { // the second goes on the other side of the net from the first
        A.sp = { id: 'portal', t: 0 };
    } else if (home && Math.abs(me.x - mine[0].x) > 260 && Math.hypot(ball.vx, ball.vy) < 600) { // not over there (yet): a pair on our own half, one at each end of it, so a shot can be caught and sent out the other
        A.sp = { id: 'portal', t: 0 };
    }
}
function aiPortalRun(me, A, k, S) {
    S.t += DT;
    if (S.t < 0.05)
        k.sp = true;                           // hold: anchors it where we stand, pointing up
    else if (S.back && S.t < 0.35) {           // (a portal put on ourselves to catch a shot: step out of it)
        k.sp = false;
        k.r = S.back > 0;
        k.l = S.back < 0;
    } else {
        k.sp = false;
        A.sp = null;
        A.spCool = 1;
    }
    if (!S.back)
        k.l = k.r = false;
}
function aiPwalkRun(me, A, k, S) {
    S.t += DT;
    const q = portals.find(o => o.id === S.pid);
    if (!q || S.t > 3 || !me.ground) { A.sp = null; A.spCool = 1; return; }
    const dx = q.x - me.x;
    k.l = dx < -4;
    k.r = dx > 4;
    k.up = k.dn = false;
}
function aiSpSwap(me, A, k) {
    if (me.cd.swap > 0 || me.casts.length || me.scast || me.pcast || me.swapTo >= 0)
        return;
    const s = aiSide(me), foes = aiFoes(me), holder = foes.find(q => q.onBall && q.tball === ball);
    A.eHold = holder ? (A.eHold || 0) + 2 * DT : 0; // (this runs every other tick)
    // SAVE: the ball is about to score on us and would not if it were where we are
    const f = aiForecast(ball), ceilingSave = !!(me.clinging && me.surf === 'C' || me.y < 115);
    const threat = f.end === -aiGoalSign(me) && f.path.length * DT < (ceilingSave ? 2.0 : 1.55) && Math.hypot(ball.x - me.x, ball.y - me.y) > (ceilingSave ? 170 : 220);
    if (threat) {
        const v0 = aiPushValue(me, ball, 0, 0, 0, false), v1 = aiPushValue(me, { ...ball, x: me.x, y: me.y, vx: 0, vy: 0 }, 0, 0, 0, false);
        if ((v0 <= -250 && v1 > v0 + 220 && v1 > -240) || (ceilingSave && v0 <= -180 && v1 > v0 + 160 && v1 > -280)) {
            A.sp = { id: 'swap', tgt: 'ball', t: 0, dir: 0 };
            return;
        }
    }
    // CROSS-ARENA SCRAMBLE: if an opponent is already on the ball's side and
    // closer to the loose ball, swap with them to instantly reach that half while
    // displacing their positional advantage. The ball itself stays untouched.
    if (aiLooseBallRace(me) && (ball.x - NETX) * s > me.r) {
        const ballAngle = Math.atan2(ball.y - me.y, ball.x - me.x);
        if (swapPick(me, ballAngle, false) === ball) {
            A.sp = { id: 'swap', tgt: 'ball', t: 0, dir: 0 };
            return;
        }
        const runner = foes.filter(q => q.alive && !q.casts.length && !q.scast && !q.pcast &&
            (q.x - NETX) * (ball.x - NETX) > 0 &&
            Math.hypot(ball.x - q.x, ball.y - q.y) + 180 < Math.hypot(ball.x - me.x, ball.y - me.y))
            .sort((a, b) => Math.hypot(ball.x - a.x, ball.y - a.y) - Math.hypot(ball.x - b.x, ball.y - b.y))[0];
        if (runner) { A.sp = { id: 'swap', tgt: runner.id, t: 0, dir: 0 }; return; }
    }
    // STEAL: an enemy sitting on the ball on their half, not about to shoot it at us
    if (holder && A.eHold > AI_SWAP_HOG && (ball.x - NETX) * s > 80 && Math.hypot(ball.vx, ball.vy) < 350 && !threat && me.ground && aiCanGrip(me) && !holder.casts.length) {
        A.sp = { id: 'swap', tgt: holder.id, t: 0, dir: 0 };
        A.eHold = 0;
    }
}
function aiSwapRun(me, A, k, S) {
    S.t += DT;
    const tgt = S.tgt === 'ball' ? ball : allPlayers[S.tgt];
    if (!tgt || tgt.alive === false || S.t > AI_SWAP_AIM_T) { A.sp = null; A.spCool = 0.5; return; }
    k.sp = true;                               // hold: the cone opens
    const sc = me.scast;
    if (!sc)
        return;
    const want = Math.atan2(tgt.y - me.y, tgt.x - me.x), diff = wrapAng(want - sc.ang);
    if (Math.abs(diff) > 0.1) {
        if (!S.dir)
            S.dir = diff > 0 ? 1 : -1;         // pick the way round once (pressing the other arrow could count as a double tap, which snaps the aim)
        if (S.dir * diff < 0 && Math.abs(diff) < 0.5) { A.sp = null; A.spCool = 0.5; k.sp = false; return; } // overshot: let it go
        k.r = S.dir > 0;
        k.l = S.dir < 0;
        return;
    }
    k.l = k.r = false;
    if (swapPick(me, sc.ang, false) === tgt) {
        k.sp = false;                          // let go: swap
        A.sp = null;
        A.spCool = 1;
    }
}

// ================= SWERVE / MINES / SPLIT / ACCELERATOR / BUILDER =================
// SWERVE : press once the ball is in flight and spinning: x5 spin and an instant bend. The AI rolls the shot forward as it is, swerved, and swerved with weight (the other way round), and
//          presses (with weight when that is the better curve) if the swerve wins by enough. A weighted swerve drops an overhand onto the enemy, a plain one an underhand.
// MINES  : plant (a) a stack on our own goal (an emergency save, and exponential: 4+ beat Explode), (b) a few on our own side of the net. Blow them (special + weight) when they push the ball
//          somewhere better, or throw an enemy off their spot.
// SPLIT  : one split, the big half staying home (so its grapple reach stays usable); switch to the copy when it is better placed for the ball, or to dodge a ball that would kill us.
// ACCELERATOR: nodes alternate between low (floor) and high (near the ceiling) close together, so a shot crossing the gap crosses a line ("screen").
// BUILDER: blocks thrown at an enemy who is close (zoning / body-blocking) and into the path of a ball that is coming at our goal.

// ---- WARP (Mobility) ----
const aiWarpHomeX = me => (aiLeft(me.team) ? NETX * AI_WARP_HOME : W - NETX * AI_WARP_HOME); // the back half of our side
function aiWarpDanger(me) { // out invading, and the enemy is about to shoot (or a shot is on its way) and we are not about to deal with it
    const s = aiSide(me), hx = aiWarpHomeX(me);
    if (!((me.x - NETX) * s > 40 || Math.abs(me.x - hx) > AI_WARP_FAR))
        return false;
    if (aiCanGrip(me) && Math.hypot(ball.x - me.x, ball.y - me.y) < 260)
        return false;
    const holder = aiFoes(me).some(q => q.onBall && q.tball === ball);
    return holder || aiForecast(ball).end === -aiGoalSign(me);
}
function aiSpWarp(me, A, k) {
    const w = me.warp, hx = aiWarpHomeX(me);
    // A pre-positioned warp marker is a legitimate race shortcut when it is
    // on the ball's half and materially closer to the live ball than we are.
    const race = !aiCampaign() && aiLooseBallRace(me);
    if (race && w && me.cd.warp <= 0 && !me.onBall && !me.rope && !me.pending &&
        (w.x - NETX) * (ball.x - NETX) > 0 &&
        Math.hypot(ball.x - w.x, ball.y - w.y) + 220 < Math.hypot(ball.x - me.x, ball.y - me.y)) {
        k.z = false;
        A.sp = { id: 'warpout', t: 0, race: true };
        return;
    }
    const offensive = !!(w && me.has('bat') && typeof aiTacticalWarpBatWindow === 'function' && aiFoes(me).some(q => aiTacticalWarpBatWindow(me, q)));
    if (w && me.cd.warp <= 0 && ((aiWarpDanger(me) && Math.hypot(ball.x - w.x, ball.y - w.y) > 140) || offensive)) {
        k.z = false;                           // the rope goes first: a rope left on its pivot would snap us back from the far end
        A.sp = { id: 'warpout', t: 0, offensive };
        return;
    }
    if (me.ground && !me.rope && !me.pending && Math.abs(me.x - hx) < 70 && (!w || (me.cd.warp > 0 && Math.abs(w.x - hx) > 160))) {
        k.sp = true;                           // drop (or, during the cooldown, move) the marker here
        A.spCool = 1;
    }
}
function aiWarpOutRun(me, A, k, S) {
    S.t += DT;
    k.z = false;
    if (S.t >= 2 * DT) {
        if (me.warp && me.cd.warp <= 0)
            k.sp = true;
        A.sp = null;
        A.spCool = 1;
    }
}
