// GAME - dungeon-quest.js: what gives a DUNGEON run a destination. Hooks into game/dungeon.js, which calls these; drawn by render/dungeon-quest-fx.js.
//   * SIGILS     three rooms on different sides of the start hold one each. Two open the boss room; the third gives every player DG_SIGIL_PERKS perks.
//                Every sigil makes minions tougher and faster, turns more unexplored rooms into challenge rooms and lets ambushes happen (also in conquered rooms).
//   * COMPASS    a cleared room leaves a clue floating over the floor pike: hold grapple on it. It points to the nearest sigil until the boss is open, then to the boss.
//   * ROOM TYPES shown on the doors: challenge (two waves), elite, treasure, shrine, link, forge, well, oracle. Ambushes are never shown.
//   * RETURN     the forge (swap or upgrade a special), the life well and the oracle each recharge with every sigil collected.
//   * LINK ROOMS a puzzle for two while minions keep coming. A downed player's GHOST can still work the pieces.
// Everything here lives inside `dungeon` (so it is saved and sent online) and uses dgRand() (so a seed fixes the run).
const DG_SIGILS = 3, DG_SIGILS_NEEDED = 2, DG_SIGIL_PERKS = 3;
const DG_AMBUSH = 0.13;        // chance per sigil held that entering an unbeaten fight room is an ambush
const DG_AMBUSH_OLD = 0.06;    // ... and that walking back into a conquered room is one
const DG_AMBUSH_WARN = 1.2;    // s of warning before the ambushers appear
const DG_CHALLENGE_PER_SIGIL = 3;
const DG_LINK_TWIN_T = 4, DG_LINK_RUNE_T = 1; // s both plates must be held (in total) / s to light one rune
const DG_GHOST_V = 260;
const DG_TYPE_NAMES = { sigil: 'SIGIL', challenge: 'CHALLENGE', elite: 'ELITE', treasure: 'TREASURE', link: 'LINK', forge: 'FORGE', well: 'LIFE WELL', oracle: 'ORACLE', boss: 'BOSS', shrine: 'SHRINE' };
const dgType = c => (c.kind === 'boss' ? 'boss' : c.sigil ? 'sigil' : c.type || (c.shrine ? 'shrine' : null));
const dgSealed = c => c.kind === 'boss' && dungeon.sigils < DG_SIGILS_NEEDED;

// ---- map ----
// Shortest way from `from` to the first cell `goal` accepts, never entering a cell `block` rejects. Returns the list of cells (from first), or null.
function dgPath(from, goal, block = () => false) {
    const prev = new Map([[from, null]]), queue = [from];
    while (queue.length) {
        const c = queue.shift();
        if (goal(c)) {
            const path = [];
            for (let q = c; q; q = prev.get(q))
                path.unshift(q);
            return path;
        }
        for (const d in DG_DIRS) {
            const n = dgNeighbour(c, d);
            if (n && !prev.has(n) && !block(n)) {
                prev.set(n, c);
                queue.push(n);
            }
        }
    }
    return null;
}
function dgShuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
        const k = Math.floor(dgRand() * (i + 1));
        [a[i], a[k]] = [a[k], a[i]];
    }
    return a;
}
// Returns false when this map cannot hold three sigils (dgGenMap then draws another).
function dgPlaceQuest(n) {
    const d = dungeon, start = d.start;
    const open = d.cells.filter(c => !c.gap && c.kind === 'room' && dgPath(start, q => q === c, q => q.kind === 'boss')); // reachable without the boss room
    const ang = c => Math.atan2(c.y - start.y, c.x - start.x), apart = (a, b) => Math.abs(Math.atan2(Math.sin(ang(a) - ang(b)), Math.cos(ang(a) - ang(b))));
    const far = dgShuffle(open.filter(c => c.depth >= 3)), sigils = [];
    for (const c of far)
        if (sigils.length < DG_SIGILS && sigils.every(s => apart(s, c) >= 1.3))
            sigils.push(c);
    if (sigils.length < DG_SIGILS)
        return false;
    for (const c of sigils) {
        c.sigil = true;
        c.shrine = false;
    }
    const plain = c => !c.sigil && !c.shrine && !c.type;
    for (const s of sigils) { // every way to a sigil goes through at least one challenge room
        for (;;) {
            const path = dgPath(start, q => q === s, q => q.kind === 'boss' || q.type === 'challenge');
            if (!path)
                break;
            const mid = path.slice(1, -1).filter(c => !c.sigil);
            if (!mid.length)
                return false;
            const c = mid[mid.length - 1];
            c.type = 'challenge';
            c.shrine = false;
        }
    }
    const give = (type, count, min) => {
        const pool = dgShuffle(open.filter(c => plain(c) && c.depth >= min));
        for (let i = 0; i < count && i < pool.length; i++)
            pool[i].type = type;
    };
    give('forge', 1, 2);
    give('well', 1, 2);
    give('oracle', 1, 2);
    if (n > 1)
        give('link', 4, 2); // (nobody to link with on your own)
    give('elite', 4, 2);
    give('treasure', 3, 2);
    return true;
}

// ---- entering a room ----
const dgFightRoom = c => !c.type || c.type === 'challenge' || c.type === 'elite';
function dgQuestEnter(c) { // called when a room loads; returns true when it has set the fight up itself
    const d = dungeon;
    d.ambush = false;
    d.ambushT = 0;
    d.waves = 0;
    d.link = null;
    d.use = 0;
    d.clueHold = 0;
    if (c.kind === 'boss')
        return false;
    const s = d.sigils;
    if (c.cleared) {
        if (s && c.kind !== 'start' && dgRand() < DG_AMBUSH_OLD * s)
            dgAmbush();
        return true;
    }
    if (s && c.kind !== 'start' && !c.sigil && dgFightRoom(c) && dgRand() < DG_AMBUSH * s) {
        dgAmbush();
        return true;
    }
    if (c.type === 'link' && d.n > 1) {
        dgLinkStart();
        dgWave(c);
        return true;
    }
    if (c.type === 'challenge')
        d.waves = 1;
    d.goal = dgPick(dgGoalSpots(d.entry));
    dgWave(c);
    return true;
}
function dgWave(c, extra = 0) { // spawn a room's enemies, then apply what the room type and the sigils add
    const d = dungeon, s = d.sigils, t = c.type;
    const add = extra + (s >= 2 ? 1 : 0) + (t === 'challenge' ? 1 : t === 'elite' ? -1 : 0);
    dgSpawnEnemies(c, { add, max: t === 'treasure' ? 2 : 8, tierUp: t === 'challenge' ? 1 : 0 });
    for (const p of players)
        p.invT = Math.max(p.invT, 1); // a wave can appear mid-fight: a moment's grace in case it lands on somebody
    for (const m of d.minions) {
        if (m.sp0)
            continue;
        m.sp0 = true;
        if (t === 'elite') {
            m.elite = true;
            m.hp *= 2;
            m.r = Math.round(m.r * 1.3);
        }
        m.hp += s;
        m.hpMax = m.hp;
        m.haste = 0.15 * s;
    }
}
function dgAmbush() {
    const d = dungeon;
    d.ambush = true;
    d.ambushT = DG_AMBUSH_WARN;
    d.cleared = false;
    d.doorsOpen = false;
    d.goal = null;
}
function dgQuestStep() { // each tick of a room; returns true while the room must not be cleared by "no enemies left"
    const d = dungeon, c = d.pos;
    dgGhosts();
    if (d.noteT > 0)
        d.noteT -= DT;
    if (d.ambushT > 0) {
        d.ambushT -= DT;
        if (d.ambushT <= 0) {
            d.goal = dgPick(dgGoalSpots(d.entry));
            dgWave(c, 1);
        }
        return true;
    }
    if (d.link && !d.cleared) {
        dgLinkStep();
        return true;
    }
    if (d.cleared && c.kind !== 'boss') {
        dgClueStep();
        dgFixtureStep();
    }
    return false;
}

// ---- clearing a room ----
function dgQuestClear() { // the last enemy fell (or the goal was scored). Returns true when the room is NOT finished yet or was finished here
    const d = dungeon, c = d.pos;
    if (d.waves > 0) { // challenge: the next wave
        d.waves--;
        for (const m of d.minions)
            dgBurst(m.x, m.y, m.col, m.r);
        d.minions = [];
        d.shots = [];
        d.blasts = [];
        d.goal = dgPick(dgGoalSpots(d.entry));
        ball.x = NETX;
        ball.y = H / 2;
        ball.vx = ball.vy = 0;
        ball.dgIdle = true;
        dgNote('SECOND WAVE');
        dgWave(c);
        return true;
    }
    if (d.ambush && c.cleared) { // fought off an ambush in a conquered room
        d.ambush = false;
        d.cleared = true;
        d.doorsOpen = true;
        d.goal = null;
        d.shots = [];
        d.blasts = [];
        for (const m of d.minions)
            dgBurst(m.x, m.y, m.col, m.r);
        d.minions = [];
        dgNote('AMBUSH BEATEN');
        return true;
    }
    return false;
}
function dgNote(text, t = 3.5) {
    dungeon.note = text;
    dungeon.noteT = t;
}
function dgClaimSigil(c) { // returns the reward-screen lines it adds, per player id
    const d = dungeon, extra = {};
    if (!c.sigil || c.claimed)
        return null;
    c.claimed = true;
    d.sigils++;
    if (d.sigils === DG_SIGILS) // the full set: a big bonus for everyone, downed players too
        for (const p of players) {
            const got = [];
            for (let i = 0; i < DG_SIGIL_PERKS; i++) {
                const g = dgPerk(p);
                if (g) got.push(g.name);
            }
            extra[p.id] = got;
        }
    // the dungeon answers: more challenge rooms where nobody has been yet, and every clue can be read again
    const pool = dgShuffle(d.cells.filter(q => !q.gap && q.kind === 'room' && !q.seen && !q.sigil && !q.shrine && !q.type));
    for (let i = 0; i < DG_CHALLENGE_PER_SIGIL && i < pool.length; i++)
        pool[i].type = 'challenge';
    for (const q of d.cells)
        q.clueRead = false;
    dgNote(d.sigils === DG_SIGILS_NEEDED ? 'THE BOSS ROOM IS OPEN' : 'THE DUNGEON GROWS STRONGER');
    dgOpenDoors();
    return extra;
}

// ---- the compass ----
const dgClueSpot = c => ({ x: NETX, y: FLOOR_Y - (c.shrine && !c.shrineUsed ? 150 : 110), r: 34 });
function dgClueTarget(from) { // what the compass points at: [cell, label, path length]
    const d = dungeon;
    if (d.sigils >= DG_SIGILS_NEEDED)
        return [d.boss, 'BOSS', dgPath(from, q => q === d.boss).length - 1];
    const path = dgPath(from, q => q.sigil && !q.claimed, q => q.kind === 'boss');
    return path ? [path[path.length - 1], 'SIGIL', path.length - 1] : [d.boss, 'BOSS', 0];
}
function dgBearing(a, b) {
    const ns = b.y < a.y ? 'NORTH' : b.y > a.y ? 'SOUTH' : '', ew = b.x < a.x ? 'WEST' : b.x > a.x ? 'EAST' : '';
    return ns && ew ? ns + '-' + ew : ns || ew || 'HERE';
}
function dgReadClue(c) {
    const d = dungeon, [to, label, dist] = dgClueTarget(c);
    d.reads = (d.reads || 0) + 1;
    const far = d.reads % 2 === 0; // readings take turns: a direction, then a distance
    c.clueRead = true;
    c.clue = far ? { label, dist } : { label, dx: Math.sign(to.x - c.x), dy: Math.sign(to.y - c.y), dir: dgBearing(c, to) };
    d.clueText = far ? 'THE ' + label + ' IS ' + dist + (dist === 1 ? ' ROOM' : ' ROOMS') + ' FROM ' + (c.x + 1) + ',' + (c.y + 1) : 'THE ' + label + ' IS ' + c.clue.dir + ' OF ' + (c.x + 1) + ',' + (c.y + 1);
    dgNote(d.clueText, 4);
}
// a living player holding grapple inside a circle for as long as a door takes; returns that player
function dgHold(spot, key) {
    const d = dungeon, p = players.find(q => q.alive && !q.dgOut && q.keys.z && Math.hypot(q.x - spot.x, q.y - spot.y) < q.r + spot.r);
    d[key] = p ? (d[key] || 0) + DT : Math.max(0, (d[key] || 0) - DT * 2);
    if (!p || d[key] < DG_DOOR_HOLD)
        return null;
    d[key] = 0;
    return p;
}
function dgClueStep() {
    const c = dungeon.pos;
    if (!c.clueRead && dgHold(dgClueSpot(c), 'clueHold')) {
        dgBurst(dgClueSpot(c).x, dgClueSpot(c).y, '#7ae7ff', 30);
        dgReadClue(c);
    }
}

// ---- forge, well, oracle ----
const dgFixture = () => ({ x: NETX - 230, y: FLOOR_Y - 40, r: 30 });
const dgCharges = c => (['forge', 'well', 'oracle'].includes(c.type) ? dungeon.sigils - (c.used || 0) : 0);
function dgFixtureStep() {
    const d = dungeon, c = d.pos;
    if (dgCharges(c) <= 0)
        return;
    const p = dgHold(dgFixture(), 'use');
    if (!p)
        return;
    if (c.type === 'well') {
        if (d.lives >= DG_MAX_LIVES)
            return dgNote('LIVES ARE FULL');
        d.lives++;
        dgNote('+1 LIFE FROM THE WELL');
    } else if (c.type === 'oracle') {
        const [to] = dgClueTarget(c);
        to.known = true;
        for (const dir in DG_DIRS) {
            const n = dgNeighbour(to, dir);
            if (n) n.known = true;
        }
        dgNote('THE ORACLE MARKS YOUR MAP (M)');
    } else
        dgForge(p);
    c.used = (c.used || 0) + 1;
    dgBurst(dgFixture().x, dgFixture().y, '#ffd54a', 40);
}
function dgForge(p) {
    const d = dungeon, id = dgSpecialOffer(p);
    const opts = ['UPGRADE (PERK)'];
    if (id && p.special2)
        opts.push('REPLACE ' + dgSpName(p.special), 'REPLACE ' + dgSpName(p.special2));
    else if (id)
        opts.push('ADD ' + dgSpName(id));
    d.rw = { t: 0, title: 'THE FORGE', items: [{ p, kind: 'special', text: id ? 'FORGE: ' + dgSpName(id) + '?' : 'FORGE', sub: 'Upgrade a special you have, or take the new one', choice: { id, forge: true, cur: 0, opts } }] };
    for (const q of players)
        d.prev[q.id] = keyBits(q.keys);
}
function dgForgeChoose(it) {
    const c = it.choice, p = it.p;
    if (c.cur === 0) {
        const g = dgPerk(p);
        it.text = g ? 'PERK: ' + g.name.toUpperCase() : 'NOTHING LEFT TO LEARN';
        it.sub = g ? dgSpName(g.sp) + ' \u00B7 ' + g.desc : '';
    } else {
        const got = dgSwapSpecial(p, p.special2 ? c.cur - 1 : 1, c.id);
        it.text = 'NOW: ' + dgSpName(c.id);
        it.sub = got.length ? 'Perks back: ' + got.map(g => g.name).join(', ') : '';
    }
}

// ---- link rooms ----
const dgPlate = x => ({ x, y: FLOOR_Y - 8, r: 46 });
function dgLinkStart() {
    const d = dungeon, flip = dgRand() < 0.5, fx = x => (flip ? W - x : x);
    d.link = dgRand() < 0.5
        ? { kind: 'twin', plates: [dgPlate(150), dgPlate(W - 150)], t: 0, on: [false, false], spawnT: 0 }
        : { kind: 'rune', plates: [dgPlate(fx(150))], runes: [[W - 230, FLOOR_Y - 140], [W - 140, FLOOR_Y - 270], [NETX + 60, FLOOR_Y - 230]].map(([x, y]) => ({ x: fx(x), y, r: 46 })), i: 0, t: 0, on: [false], spawnT: 0 };
}
const dgWorkers = () => players.filter(p => (p.alive && !p.dgOut) || p.dgDown).map(p => (p.dgDown ? { x: p.gx, y: p.gy, r: p.r } : { x: p.x, y: p.y, r: p.r }));
const dgOn = (list, s) => list.filter(w => Math.hypot(w.x - s.x, w.y - s.y) < w.r + s.r).length;
function dgLinkStep() {
    const d = dungeon, L = d.link, who = dgWorkers();
    const count = L.plates.map(s => dgOn(who, s));
    L.on = count.map(n => n > 0);
    if (L.kind === 'twin') {
        if (L.on[0] && L.on[1]) // a third or fourth player on a plate makes it go faster
            L.t += DT * (1 + 0.35 * (count[0] + count[1] - 2));
        else
            L.t = Math.max(0, L.t - DT * 0.5);
        if (L.t >= DG_LINK_TWIN_T)
            dgLinkSolved();
    } else {
        const n = L.on[0] ? dgOn(who, L.runes[L.i]) : 0;
        L.t = n ? L.t + DT * (1 + 0.5 * (n - 1)) : Math.max(0, L.t - DT * 0.5);
        if (L.t >= DG_LINK_RUNE_T) {
            dgBurst(L.runes[L.i].x, L.runes[L.i].y, '#7dffa0', 30);
            L.t = 0;
            if (++L.i >= L.runes.length)
                dgLinkSolved();
        }
    }
    if (d.link && (L.spawnT += DT) >= 9 && d.minions.length < 3) { // they keep coming until it is solved
        L.spawnT = 0;
        dgWave(d.pos, -1);
    }
}
function dgLinkSolved() {
    dungeon.link = null;
    dgNote('PUZZLE SOLVED');
    dgClearRoom('link');
}

// ---- ghosts: downed players float about and can weigh down plates and light runes, nothing else ----
function dgGhosts() {
    for (const p of players) {
        if (!p.dgDown)
            continue;
        const k = p.keys;
        p.gx = Math.max(p.r, Math.min(W - p.r, p.gx + ((k.r ? 1 : 0) - (k.l ? 1 : 0)) * DG_GHOST_V * DT));
        p.gy = Math.max(p.r, Math.min(FLOOR_Y - p.r, p.gy + ((k.dn ? 1 : 0) - (k.up ? 1 : 0)) * DG_GHOST_V * DT));
    }
}
function dgGhostAt(p, x, y) {
    p.gx = Math.max(p.r, Math.min(W - p.r, x));
    p.gy = Math.max(p.r, Math.min(FLOOR_Y - p.r, y));
}
