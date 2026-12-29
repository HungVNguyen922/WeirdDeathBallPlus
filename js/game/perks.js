// GAME - perks.js: the ASCEND special. Pressing it (physics/player-casts.js -> perkAscend) costs one of your team's points and buys ONE random skill-tree node of the Ascent (game/rogue.js
// ROGUE_PERKS / rogue-capstones.js) for your OTHER special: from a random branch, the next node you do not own yet (so always "the highest you can take right now"). Nothing is shown: you
// have to notice what changed. Perks last until the match is reset; they only count while the special they belong to is equipped (so they come back if you re-pick it).
// How the effects run: the Ascent keeps its perks in the global `rogue.mods` and only for seat 0. Here every player has their own `p.perks` ({ 'dash:a1': true, ...}), turned into the same kind
// of modifier table by rogueMods(), and rogueFxOf(p) (used by the hooks in rogue-augments*.js) hands out the effects of whoever is asked about. The per-tick augment code keeps some state of
// its own (ROGUE_FX / ROGUE_FX2); each holder gets a private copy of that, swapped in for the duration of their tick (perkRun). Not available inside the Ascent itself.
const PERK_BAG = {};                                   // player id -> { sig, M, f1, f2, had }: derived data, rebuilt from p.perks whenever it is missing or stale
const PERK_SHARED1 = ['blasts', 'wires', 'timers', 'hooked'];   // the parts of ROGUE_FX that are drawn / shared by everyone
const PERK_KEEP2 = ['hooks', 'accMax0'];                         // ... and of ROGUE_FX2

const perkEquipped = p => [p.special, p.special2].filter(Boolean).concat(p.echo ? ['echo'] : []); // (while Echo is a copy its slot reads as the copied special: the Echo perks still count)
function perkMods(p) { // the modifier table of this player's perks (null = none that count)
    if (!p || !p.perks || typeof rogueMods !== 'function')
        return null;
    const eq = perkEquipped(p), keys = Object.keys(p.perks).filter(k => p.perks[k] && eq.includes(k.split(':')[0])).sort();
    if (!keys.length)
        return null;
    const sig = keys.join(','), bag = PERK_BAG[p.id];
    if (bag && bag.sig === sig)
        return bag.M;
    const tree = {};
    for (const k of keys)
        tree[k] = true;
    PERK_BAG[p.id] = { sig, M: rogueMods(tree, []), f1: bag ? bag.f1 : {}, f2: bag ? bag.f2 : {}, had: bag ? bag.had : false };
    return PERK_BAG[p.id].M;
}
function rogueFxOf(p) { // the special-specific perk effects of this player (the Ascent's seat 0, or anyone with Ascend perks), or null
    if (!p)
        return null;
    let fx;
    if (rogueOn())
        fx = p === allPlayers[0] && rogue.mods ? rogue.mods.fx : null;
    else {
        const M = perkMods(p);
        fx = M ? M.fx : null;
    }
    return echoBorrowFx(p, fx);
}
// ECHO "Borrowed Power" (echoTier 1..4): while the copy of a special runs, the player also has that special's skill-tree nodes up to this tier (tier 4 = the capstones too), whichever the branch.
// Only the special-specific effects (fx) are lent, not the plain player fields (run speed, dash count ...). Merged once per (fx table, copied special, tier).
const ECHO_BORROW = new WeakMap();
function echoBorrowFx(p, fx) {
    if (!fx || !fx.echoTier || !p.echo || typeof rogueTree !== 'function')
        return fx;
    const id = p.echo.id, tier = Math.min(4, Math.floor(fx.echoTier)), key = id + ':' + tier, hit = ECHO_BORROW.get(fx);
    if (hit && hit.key === key)
        return hit.fx;
    const out = Object.assign({}, fx), tree = rogueTree(id);
    for (const k of Object.keys(tree)) {
        const n = tree[k];
        if (n.tier > tier)
            continue;
        for (const f of Object.keys(n.m))
            if (!['regen', 'ready', 'refund', 'speed', 'dashCut', 'dashN', 'explodeCd', 'arrowN', 'arrowSend'].includes(f))
                out[f] = Math.max(out[f] || 0, n.m[f]);
    }
    ECHO_BORROW.set(fx, { key, fx: out });
    return out;
}
const perkHolders = () => (typeof players === 'undefined' || rogueOn() ? [] : players.filter(p => !p.sim && perkMods(p)));
const perkHolder = () => perkHolders()[0] || null;

function perkApply(p, M) { // the plain player fields the generic perks set (the same ones the Ascent sets on seat 0)
    const bag = PERK_BAG[p.id];
    if (M) {
        p.speedMul = 1 + M.speed;
        p.dashCut = [M.dashCut, 0];
        p.dashN = M.dashN;
        p.explodeCd = M.explodeCd;
        p.arrowN = M.arrowN;
        p.arrowSend = M.arrowSend;
        bag.had = true;
    } else if (bag && bag.had) {
        p.speedMul = 1; p.dashCut = [0, 0]; p.dashN = 1; p.explodeCd = 0; p.arrowN = 1; p.arrowSend = 0;
        bag.had = false;
    }
}
function perkRun(p, M, bag) { // one tick of the special-specific effects, with this holder's own augment state swapped in
    const s1 = {}, s2 = {}, fresh = !bag.f2.seen;
    for (const k of Object.keys(ROGUE_FX))
        if (!PERK_SHARED1.includes(k)) { s1[k] = ROGUE_FX[k]; delete ROGUE_FX[k]; }
    Object.assign(ROGUE_FX, bag.f1);
    for (const k of Object.keys(ROGUE_FX2))
        if (!PERK_KEEP2.includes(k)) { s2[k] = ROGUE_FX2[k]; delete ROGUE_FX2[k]; }
    Object.assign(ROGUE_FX2, bag.f2);
    try {
        if (fresh)
            rogueAug2Reset(p);
        rogueAugTick(p, M);
        rogueAug2Tick(p, M);
    } finally {
        bag.f1 = {}; bag.f2 = {};
        for (const k of Object.keys(ROGUE_FX))
            if (!PERK_SHARED1.includes(k)) { bag.f1[k] = ROGUE_FX[k]; delete ROGUE_FX[k]; }
        for (const k of Object.keys(ROGUE_FX2))
            if (!PERK_KEEP2.includes(k)) { bag.f2[k] = ROGUE_FX2[k]; delete ROGUE_FX2[k]; }
        Object.assign(ROGUE_FX, s1);
        Object.assign(ROGUE_FX2, s2);
    }
}
function perkTick() { // every live tick (rules.js update)
    if (rogueOn() || typeof ROGUE_FX === 'undefined')
        return;
    for (const p of players) {
        if (p.sim)
            continue;
        if (p.ascFx > 0)
            p.ascFx = Math.max(0, p.ascFx - DT);
        const M = perkMods(p);
        perkApply(p, M);
        if (!M)
            continue;
        perkRun(p, M, PERK_BAG[p.id]);
        for (const id in p.cd) { // the recovery perks
            const mult = 1 + (M.regen[id === 'dash2' ? 'dash' : id] || 0);
            if (mult > 1 && p.cd[id] > 0)
                p.cd[id] = Math.max(0, p.cd[id] - DT * (mult - 1));
        }
    }
}
function perkOnPoint(t) { // "a point you score makes it ready"
    if (rogueOn())
        return;
    for (const p of players) {
        const M = p.team === t ? perkMods(p) : null;
        if (M)
            for (const id in M.refund) {
                p.cd[id] = 0;
                if (id === 'dash')
                    p.cd.dash2 = 0;
            }
    }
}
function perkReset() { // a new match: all perks gone
    for (const p of typeof allPlayers !== 'undefined' ? allPlayers : []) {
        p.perks = {};
        p.ascFx = 0;
        perkApply(p, null);
    }
    for (const id in PERK_BAG)
        delete PERK_BAG[id];
}
// A number in [0, 1) from the state of the game, so a rollback / replay picks the same node (no Math.random in the simulation).
function perkRoll(p) {
    let h = 0.5;
    for (const q of players)
        h += Math.sin(q.x * 12.9898 + q.y * 78.233 + (q.vx || 0) * 3.1 + (q.vy || 0) * 1.7 + q.id);
    h += Math.sin((typeof ball !== 'undefined' ? ball.x * 4.13 + ball.y * 7.77 : 0) + Object.keys(p.perks).length * 5.5 + score[0] * 1.3 + score[1] * 2.9);
    const v = Math.sin(h * 43758.5453) * 43758.5453;
    return v - Math.floor(v);
}
// WEIGHTED Ascend: the same price, but the perk goes to a random special of a random TEAMMATE (true = one was bought). With no teammate who can take one, nothing is spent.
function perkGift(p) {
    if (rogueOn() || typeof rogueTree !== 'function' || score[p.team] < ASCEND_COST)
        return false;
    const open = []; // one entry per teammate + special that still has a node to buy
    for (const q of players) {
        if (q === p || q.team !== p.team)
            continue;
        for (const sp of new Set(q.slots().map(([, id]) => (q.echo && id === q.echo.id ? 'echo' : id)))) {
            if (sp === 'ascend' || sp === 'fighter')
                continue;
            const next = [];
            for (const br of ROGUE_BRANCHES)
                for (let t = 1; t <= 4; t++)
                    if (!(q.perks && q.perks[sp + ':' + br + t])) { next.push(br + t); break; }
            if (next.length)
                open.push({ q, sp, next });
        }
    }
    if (!open.length)
        return false;
    const roll = perkRoll(p), c = open[Math.floor(roll * open.length) % open.length], k = c.next[Math.floor(roll * 997) % c.next.length], q = c.q;
    if (!q.perks)
        q.perks = {};
    q.perks[c.sp + ':' + k] = true;
    score[p.team] -= ASCEND_COST;
    p.ascFx = q.ascFx = 0.9; // the burst shows on both of you
    const node = rogueTree(c.sp)[k];
    if (node && node.m && node.m.ready)
        q.cd[c.sp] = 0;
    delete PERK_BAG[q.id];
    return true;
}
function perkAscend(p) { // Ascend was pressed: true = a perk was bought (the cooldown starts)
    if (rogueOn() || typeof rogueTree !== 'function' || score[p.team] < ASCEND_COST)
        return false;
    const sp = p.special === 'ascend' ? p.special2 : p.special;
    if (!sp)
        return false;
    if (!p.perks)
        p.perks = {};
    const open = [];
    for (const br of ROGUE_BRANCHES)
        for (let t = 1; t <= 4; t++)
            if (!p.perks[sp + ':' + br + t]) { open.push(br + t); break; } // the next node of that branch
    if (!open.length)
        return false;
    const k = open[Math.floor(perkRoll(p) * open.length) % open.length];
    p.perks[sp + ':' + k] = true;
    score[p.team] -= ASCEND_COST;
    p.ascFx = 0.9;
    const node = rogueTree(sp)[k];
    if (node && node.m && node.m.ready)
        p.cd[sp] = 0;
    if (typeof PERK_BAG !== 'undefined')
        delete PERK_BAG[p.id]; // (rebuilt on the next look)
    return true;
}
