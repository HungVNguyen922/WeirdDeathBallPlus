// AI SPECIALS MODULE — extracted from the original ai-specials.js.
// Shared special execution lifecycle and dispatcher.
// Load after js/game/ai.js and in the order listed by index.html / sim-node.js / host-worker.js.

// Gameplay taxonomy is deliberately independent of source-file boundaries and boss combos.
// `sweep` is a campaign combo, not a player special; `decoyArrow` and `transmit`
// are also composite plans rather than standalone abilities.
const AI_SPECIAL_CATEGORIES = Object.freeze({
    projectiles: Object.freeze(['arrow', 'decoy', 'boomerang', 'builder']),
    melee: Object.freeze(['bat', 'barbwire', 'plinko', 'awakened', 'explode', 'katana']),
    mobility: Object.freeze(['dash', 'warp', 'transmit', 'hopper', 'swap']),
    utility: Object.freeze(['swerve', 'mines', 'split', 'accelerator', 'smoke', 'portal', 'marionette', 'reel'])
});
const AI_SPECIAL_COMBOS = Object.freeze(['sweep', 'decoyArrow', 'transmit']);

// Every ability is invoked through the same context/result contract. The existing
// ability planners still own their tactical thresholds and multi-tick plans; this
// adapter deliberately does not change their ordering or make new score decisions.
const AI_SPECIAL_HANDLERS = Object.freeze({
    dash: aiSpDash,
    plinko: aiSpPlinko,
    marionette: aiSpMarionette,
    decoy: aiSpDecoy,
    arrow: aiSpArrow,
    bat: aiSpBat,
    barbwire: aiSpBarbwire,
    warp: aiSpWarp,
    awakened: aiSpAwakened,
    explode: aiSpExplode,
    decoyArrow: aiSpDecoyArrow,
    transmit: aiSpTransmit,
    sweep: aiSpSweep,
    hopper: aiSpHopper,
    boomerang: aiSpBoomerang,
    portal: aiSpPortal,
    swap: aiSpSwap,
    smoke: aiSpSmoke,
    swerve: aiSpSwerve,
    mines: aiSpMines,
    split: aiSpSplit,
    accelerator: aiSpAccelerator,
    builder: aiSpBuilder,
    reel: aiSpReel,
    katana: aiSpKatana
});

function aiSpecialContext(me, state, keys, id, slotId, slotIndex) {
    return { me, state, keys, id, slotId, slotIndex, tactical: state.tactical || null };
}

function aiSpecialAttempt(context) {
    const handler = AI_SPECIAL_HANDLERS[context.id];
    if (!handler)
        return { available: false, started: false, planChanged: false, keepLookahead: false };
    const before = context.state.sp;
    handler(context.me, context.state, context.keys);
    const planChanged = context.state.sp !== before;
    const started = planChanged || context.keys.sp;
    if (started && typeof aiSequenceOnSpecialStart === 'function')
        aiSequenceOnSpecialStart(context.me, context.state, context);
    return {
        available: true,
        started,
        planChanged,
        keepLookahead: !!(context.state.sp && context.state.sp.keep)
    };
}

function aiSpecialRun(me, A, k) {
    const S = A.sp;
    if (S.id === 'mario') { // hold the key (arrows held on the shove's line) for the charge, then let go with the arrows still held: the shove fires
        k.l = S.dx < 0; k.r = S.dx > 0; k.up = S.dy < 0; k.dn = S.dy > 0;
        S.t += DT;
        if (S.t < S.hold + DT && me.cd.marionette <= 0 && !me.onBall && !me.rope && !me.pending)
            k.sp = true; // still charging
        else {
            k.sp = false;
            A.sp = null;
            A.spCool = 0.4;
        }
    } else if (S.id === 'hop')
        aiHopRun(me, A, k, S);
    else if (S.id === 'hclimb')
        aiHclimbRun(me, A, k, S);
    else if (S.id === 'portal')
        aiPortalRun(me, A, k, S);
    else if (S.id === 'pwalk')
        aiPwalkRun(me, A, k, S);
    else if (S.id === 'swap')
        aiSwapRun(me, A, k, S);
    else if (S.id === 'mwalk')
        aiMwalkRun(me, A, k, S);
    else if (S.id === 'mboom')
        aiMboomRun(me, A, k, S);
    else if (S.id === 'dca')
        aiDcaRun(me, A, k, S);
    else if (S.id === 'arrow')
        aiArrowRun(me, A, k, S);
    else if (S.id === 'ric')
        aiRicochetRun(me, A, k, S);
    else if (S.id === 'sweep')
        aiSweepRun(me, A, k, S);
    else if (S.id === 'bat')
        aiBatRun(me, A, k, S);
    else if (S.id === 'barb')
        aiBarbRun(me, A, k, S);
    else if (S.id === 'warpout')
        aiWarpOutRun(me, A, k, S);
    else if (S.id === 'reel')
        aiReelRun(me, A, k, S);
    else if (S.id === 'katana')
        aiKatanaRun(me, A, k, S);
    else
        A.sp = null;
    if (typeof aiSequenceAdvance === 'function')
        aiSequenceAdvance(me, A);
}
// A player with two specials (the two-specials toggle) has two keys: sp and sp2. The first slot is played as it always was; the second slot gets the same chance through a view of the keys
// where 'sp' means 'sp2' (so every special's code, which presses sp, works from either key). A multi-tick plan remembers which slot started it (A.spSlot). Not in the campaign (bosses have their own plans).
function aiSpecial(me, A, k) {
    if (A.reelT > 0)
        A.reelT -= DT;                                                                   // Reel / Katana pauses between plans
    if (A.katT > 0)
        A.katT -= DT;
    A.spCool = Math.max(0, (A.spCool || 0) - DT);
    if (me.stunT > 0) { A.sp = null; return; }
    if (me.awakeT > 0 && me.has('awakened')) {
        aiAwakeRun(me, A, k);
        return; // the awakened movement plan owns the tick; do not overlay a weapon attack
    } else if (A.aw)
        A.aw = null;
    const sl = me.slots(), k2 = sl.length > 1 && !aiCampaign() && !A.combo && sl[1][0] === 'sp2' ? new Proxy(k, { get: (t, q) => q === 'sp' ? t.sp2 : t[q], set: (t, q, v) => { t[q === 'sp' ? 'sp2' : q] = v; return true; } }) : null;
    const looseRace = !aiCampaign() && typeof aiLooseBallRace === 'function' && aiLooseBallRace(me);
    if (looseRace) {
        // During a cross-arena loose-ball race, stop charging/firing combat
        // specials at the opponent. Only retain genuine traversal shortcuts.
        const travel = new Set(['portal', 'swap', 'warp', 'hopper', 'dash']);
        if (A.sp && !travel.has(A.sp.id)) A.sp = null;
        if (A.sp) { aiSpecialRun(me, A, A.spSlot === 1 && k2 ? k2 : k); return; }
        for (let slot = 0; slot < sl.length; slot++) {
            if (!travel.has(sl[slot][1])) continue;
            const keys = slot === 1 && k2 ? k2 : k;
            aiSpecialOne(me, A, keys, sl[slot][1], slot);
            if (A.sp || k.sp || k.sp2) return;
        }
        return; // no useful shortcut equipped: release the special keys and race with movement/grapple
    }
    if (A.sp) { aiSpecialRun(me, A, A.spSlot === 1 && k2 ? k2 : k); return; }
    // Campaign bosses have authored, stage-specific combos and behavior switches.
    // Preserve that legacy policy while the general-purpose AI uses shared arbitration.
    if (aiCampaign()) {
        aiSpecialOne(me, A, k, sl[0][1], 0);
        if (k2 && !A.sp && !k.sp && !k.sp2 && sl[1][1] !== sl[0][1])
            aiSpecialOne(me, A, k2, sl[1][1], 1);
        return;
    }
    // One shared arbitration pass chooses between equipped abilities and the
    // ordinary tactical plan. The selected handler retains final authority over
    // whether its own action is safe and executable.
    if (typeof aiTacticalArbitrateSpecials === 'function') {
        const arbitration = aiTacticalArbitrateSpecials(me, A, sl);
        const chosen = arbitration.winner;
        if (!chosen) return;
        const entry = sl[chosen.slot];
        const chosenKeys = chosen.slot === 1 && k2 ? k2 : k;
        aiSpecialOne(me, A, chosenKeys, entry[1], chosen.slot);
        return;
    }
    aiSpecialOne(me, A, k, sl[0][1], 0);
    if (k2 && !A.sp && !k.sp && !k.sp2 && sl[1][1] !== sl[0][1])
        aiSpecialOne(me, A, k2, sl[1][1], 1);
}
function aiSpecialOne(me, A, k, slotId, slot) {
    const id0 = slotId;
    const id = A.combo === 'decoyArrow' && me.has('decoy') && me.has('arrow') ? 'decoyArrow' : A.combo === 'transmit' && me.has('explode') && me.has('warp') ? 'transmit' : A.combo === 'sweep' && me.has('marionette') && me.has('bat') ? 'sweep' : id0; // (a campaign boss with both plays them as one plan)
    const busy = (A.E || A.X || A.V) && id !== 'explode' && id !== 'transmit' && id !== 'sweep' && id !== 'bat' && id !== 'plinko'; // a committed jump is in flight; a look-ahead is not. (A blast or a swing may go off mid-jump: that is what the jump is for)
    if (id === 'dash' && !A.sp && (A.spCool <= 0 || A.evHot) && aiDashEvade(me, A, k)) { // a dash that gets us out of the ball's way beats any plan we were in the middle of
        A.job = null;
        return;
    }
    if (!A.sp && !aiCampaign() && aiLevel < 10) { // apply the difficulty gate to the selected action, regardless of which slot won arbitration
        A.lvT = Math.max(0, (A.lvT || 0) - DT);
        if (A.lvT > 0)
            return;
        if (Math.random() > AI_LEVEL_SPECIAL[aiLevelIdx()]) {
            A.lvT = 0.3 + 2 * (1 - AI_LEVEL_SPECIAL[aiLevelIdx()]);
            return;
        }
    }
    const tk = slot ? 'spT2' : 'spT';
    if (A.spCool > 0 || busy || (A[tk] = (A[tk] || 0) - 1) > 0)
        return;

    A[tk] = 2;

    const context = aiSpecialContext(me, A, k, id, slotId, slot);
    const result = aiSpecialAttempt(context);
    if (result.started) {
        if (result.planChanged)
            A.spSlot = slot;
        if (!result.keepLookahead)
            A.job = null; // a special was started: drop the look-ahead (not for one that just charges up in the background)
    }
}

// Composite campaign plan: Transmission (Warp + Explode), not a standalone handler module.
// INSTANT TRANSMISSION (the stage 4 boss, combo 'transmit'): her Warp does not drop a marker: it lets her appear anywhere within 1 PL of the ball (the Warp cooldown still applies), and she plays
// Explode as eagerly as it can be played: any blast that is a little better than none goes off, and the teleport is used to get the blast in range (teleport, then blast in the same tick).
function aiSpTransmit(me, A, k) {
    if (me.casts.length || me.cd.explode > 0)
        return;
    const foes = aiFoes(me), snaps = foes.map(aiEnemySnap), R = EXPLODE_R + 30;
    const inReach = foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < R + q.r) || Math.hypot(ball.x - me.x, ball.y - me.y) < R + ball.r;
    const ok = r => r.v1 >= AI_EXPLODE_MIN * 0.5 && r.v1 - r.v0 >= AI_EXPLODE_GAIN * 0.4;
    if (inReach) {
        const r = aiExplodeValueFor(me, ball, snaps);
        if (ok(r)) {
            k.sp = true;
            if (me.onBall)
                k.z = false;
            A.spCool = 0.3;
            return;
        }
    }
    if (me.cd.warp > 0 || me.onBall || me.rope || me.pending)
        return;
    const best = { v: -Infinity, x: 0, y: 0 };
    for (const rad of [ball.r + me.r + 24, ball.r + me.r + 48])   // two rings round the ball, outside its body (touching it kills us) but well inside the blast
        for (let a = 0; a < 8; a++) {
            const ang = a * Math.PI / 4, x = ball.x + Math.cos(ang) * rad, y = ball.y + Math.sin(ang) * rad;
            if (!aiSpotOk(x, y, me.r))
                continue;                      // (inside a wall, the net, a ledge or the floor, or in a goal mouth: never)
            let hit = false;                   // the ball must not be able to reach that spot in the next third of a second (it is still moving when we arrive)
            for (let t = 0; t <= 0.35 && !hit; t += 0.05)
                if (Math.hypot(ball.x + ball.vx * t - x, ball.y + ball.vy * t - y) < ball.r + me.r + 16)
                    hit = true;
            if (hit || foes.some(q => Math.hypot(q.x - x, q.y - y) < q.r + me.r + 30))
                continue;                      // (and not into somebody's face: their body is a hazard if they carry the death ball)
            const pr = Object.create(me);
            pr.x = x;
            pr.y = y;
            const r = aiExplodeValueFor(pr, ball, snaps);
            if (ok(r) && r.v1 > best.v) {
                best.v = r.v1;
                best.x = x;
                best.y = y;
            }
        }
    if (best.v === -Infinity)
        return;
    me.warpFx = { t: WARP_FX, ax: me.x, ay: me.y, bx: best.x, by: best.y };
    me.x = best.x;
    me.y = best.y;
    me.warp = null;
    me.cd.warp = WARP_COOLDOWN;
    me.netSide = me.x < NETX ? 0 : 1;
    k.sp = true;                               // ... and the blast, in the same tick
    A.spCool = 0.3;
}



