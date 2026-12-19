// ROGUELIKE: SPICED-UP FIGHTS. Loaded after rogue-bosses.js.
//   1. DEADLY: an enemy flagged `deadly` kills the player on contact (rogueDeadlyTick). Some random fights / bosses roll the DEADLY affix (rogue.js, ROGUE_AFFIXES).
//   2. SQUADS: a stage def may carry `squad: [{special, special2, ...}]` (1 or 2 extra enemies, ids 2 and 3, all on team 1). Every enemy has two specials.
//      rogueSquadApply(def) lays out the roster (layoutRoster, like Flex mode) and configures the extra players; it is a plain function of a stage def, so the campaign could call it too.
//   3. PAIRS: the six boss combos (ROGUE_PAIRS), each a normal stage def (duo: both specials played on their own keys).
//   4. A small AI for Reel (the game has the special but ai-specials.js has no handler for it): wraps aiSpecialAttempt / aiSpecialRun.
const ROGUE_SQUAD = { grace: 0, deadly: [], reelOn: false };

// ---- the six pairs. Each: a campaign-style stage def. Skins are borrowed from the campaign bosses. ----
function rogueDuo(boss, a, b, skin, extra) {
    return Object.assign({ boss, goal: 6, gap: 4 * PL, special: a, special2: b, duo: true, lvl: 0.7, skin }, extra || {});
}
const ROGUE_PAIRS = {
    crossfire: rogueDuo('Crossfire', 'arrow', 'swerve', CAMPAIGN_SKINS[4], { arrows: 3, drive: 100 }),
    demolition: rogueDuo('Demolition', 'explode', 'builder', CAMPAIGN_SKINS[3], { explodeCd: 4 }),
    mirrorgate: rogueDuo('Mirrorgate', 'portal', 'decoy', CAMPAIGN_SKINS_2[0]),
    trapper: rogueDuo('Trapper', 'barbwire', 'reel', CAMPAIGN_SKINS_2[4]),
    stagehand: rogueDuo('Stagehand', 'marionette', 'builder', CAMPAIGN_SKINS[5]),
    switchback: rogueDuo('Switchback', 'boomerang', 'swap', CAMPAIGN_SKINS_2[1], { boomSpam: true }),
};
const ROGUE_PAIR_LIST = Object.values(ROGUE_PAIRS);
const ROGUE_SQUAD_POOL = ROGUE_PAIR_LIST.concat([CAMPAIGN_STAGES_2[2]]); // (+ Fuse: mines + explode, already a two-special duo)
const ROGUE_STRIP = ['special', 'special2', 'duo', 'combo', 'arrows', 'arrowSend', 'drive', 'explodeCd', 'boomSpam', 'mineNet', 'dashes', 'plunge', 'plinkoBoost', 'map', 'sweep', 'swarm', 'gimmick', 'speedAt', 'stomp', 'perch', 'step', 'chuck', 'noCd', 'freeMines', 'noVeil', 'floorSafe', 'abcAt', 'kill', 'dashCut'];

// A fight rolled as a squad: the base def becomes a pair def and 1-2 more pairs stand beside it. n = number of opponents (2 or 3).
function rogueSquadRoll(s, n) {
    const pool = rogueShuffle(ROGUE_SQUAD_POOL.slice()), lead = pool[0];
    for (const k of ROGUE_STRIP)
        delete s[k];
    for (const k of ['special', 'special2', 'duo', 'arrows', 'drive', 'explodeCd', 'boomSpam', 'mineNet', 'map', 'freeMines', 'floorSafe', 'noCd'])
        if (lead[k] !== undefined)
            s[k] = lead[k];
    s.gap = s.gap || lead.gap;
    s.skin = lead.skin;
    s.squad = pool.slice(1, n).map(p => ({ special: p.special, special2: p.special2, arrows: p.arrows || 1, explodeCd: p.explodeCd || 0, boomSpam: !!p.boomSpam, drive: p.drive || 0, name: p.boss }));
    s.lvl = Math.max(0.3, s.lvl - 0.1 * s.squad.length);      // (a bigger team is already harder: each one plays a little worse)
    s.boss = (n === 3 ? 'Trio: ' : 'Duo: ') + lead.boss;
    return s;
}

// ---- the roster ----
function rogueSquadClear() { // nobody extra
    for (const i of [2, 3]) {
        const a = ai[i], p = allPlayers[i];
        if (a) {
            a.on = false;
            a.combo = null; a.duo = false; a.boomSpam = false; a.drive = 0; a.lvl = 1;
        }
        if (p) {
            p.arrowN = 1; p.explodeCd = 0; p.speedMul = 1; p.invT = 0;
        }
    }
    ROGUE_SQUAD.deadly = [];
}
function rogueSquadApply(def) { // before resetMatch(): the roster takes effect on the next newRound()
    rogueInstallAI();
    rogueSquadClear();
    const ex = (def && def.squad) || [], ids = [0, 1], teams = [0, 1];
    ex.forEach((e, i) => { ids.push(2 + i); teams.push(1); });
    layoutRoster(ids, teams);
    teamSize = ex.length ? 2 : 1;
    ex.forEach((e, i) => {
        const p = allPlayers[2 + i], a = ai[2 + i];
        p.special = e.special; p.special2 = e.special2 || null; p.dual = !!e.special2;
        p.arrowN = e.arrows || 1; p.explodeCd = e.explodeCd || 0; p.speedMul = (def.bossSpeed || 1) * 0.95; p.invT = 0;
        a.on = true; a.lvl = def.lvl; a.duo = true; a.combo = null; a.boomSpam = !!e.boomSpam; a.drive = e.drive || 0;
    });
    if (ex.length)
        ai[1].duo = true;           // (the lead is a duo too, whatever the template said)
    ROGUE_SQUAD.deadly = def && def.deadlyTouch ? [1] : [];
    ROGUE_SQUAD.grace = 1.2;
}

// ---- DEADLY: the enemy kills on touch ----
function rogueDeadlyTick() {
    const me = allPlayers[0];
    if (!ROGUE_SQUAD.deadly.length)
        return;
    if (!me.alive || me.invT > 0 || me.awakeT > 0) {
        ROGUE_SQUAD.grace = 0.8;     // (fresh respawns and protection get a moment to get away)
        return;
    }
    ROGUE_SQUAD.grace = Math.max(0, ROGUE_SQUAD.grace - DT);
    if (ROGUE_SQUAD.grace > 0)
        return;
    for (const id of ROGUE_SQUAD.deadly) {
        const e = allPlayers[id];
        if (!e || !e.alive)
            continue;
        if (Math.hypot(e.x - me.x, e.y - me.y) < (e.r + me.r) * 0.98) {
            campaignKill(me);
            campaignPop('TOUCHED', me.x, me.y - 40, true);
            return;
        }
    }
}

// ---- a small AI for REEL (the game has the special, but ai-specials.js has no handler for it) ----
// Press the special with a rope out: pay out (flings the hooked thing), then hold weight to reel in. A hooked player is flung then hauled in; a tethered ball is reeled in when it is
// heading for her goal, otherwise paid out. Multi-tick: the plan {id:'rreel'} holds the key for a moment.
function rogueAiReel(me, A, k) {
    if (!me.rope || me.sim)
        return;
    let S = null;
    if (me.tp >= 0)
        S = { id: 'rreel', t: 0, payT: me.cd.reel <= 0 ? 0.3 : 0, max: 1.8 };
    else if (me.onBall && me.tball === ball) {
        const threat = typeof aiForecast === 'function' && typeof aiGoalSign === 'function' && aiForecast(ball).end === -aiGoalSign(me);
        S = threat ? { id: 'rreel', t: 0, payT: -1, max: 0.7 } : (me.cd.reel <= 0 ? { id: 'rreel', t: 0, payT: 99, max: 0.45 } : null);
    }
    if (!S)
        return;
    A.sp = S;
    k.sp = true;
    k.x = S.payT <= 0;
}
function rogueAiReelRun(me, A, k, S) {
    S.t += DT;
    if (!me.rope || S.t > S.max) {
        A.sp = null;
        A.spCool = 0.8;
        return;
    }
    k.sp = true;
    k.x = S.t >= S.payT;
}
function rogueInstallAI() {
    if (ROGUE_SQUAD.reelOn || typeof aiSpecialAttempt !== 'function' || typeof aiSpecialRun !== 'function')
        return;
    ROGUE_SQUAD.reelOn = true;
    const attempt = aiSpecialAttempt, run = aiSpecialRun;
    aiSpecialAttempt = function (context) {
        if (context.id !== 'reel')
            return attempt(context);
        const before = context.state.sp;
        rogueAiReel(context.me, context.state, context.keys);
        const planChanged = context.state.sp !== before;
        return { available: true, started: planChanged || !!context.keys.sp, planChanged, keepLookahead: false };
    };
    aiSpecialRun = function (me, A, k) {
        if (A.sp && A.sp.id === 'rreel')
            return rogueAiReelRun(me, A, k, A.sp);
        return run(me, A, k);
    };
}
