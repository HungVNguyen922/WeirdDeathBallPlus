// GAME - dungeon.js: the DUNGEON mode, a local co-op dungeon crawl (1-4 players on one team, offline only).
//   * The dungeon is a 7x7 grid of rooms with some gaps. You start in the middle; the boss sits on an edge cell or one layer inside it.
//   * A room is the normal arena closed in on all sides. A new death ball spawns in each room, enemies fill it, and ONE goal panel sits on one of five spots (the three thirds of the wall
//     opposite the door you came in by, and the third next to that wall on each of the two neighbouring sides). Clear the room by killing every enemy with the ball, or by scoring the goal.
//   * Clearing a room opens a door in the middle third of every side that leads somewhere. The first player through a door picks it for everyone; the next room loads when the last one is out.
//   * Clearing a room can reward each player with a perk, a life, a new special (swap one of two, perks on it come back as new perks) or nothing.
//   * Lives are one shared pool. A death costs one; you come back at the door. At 0 the run is over.
// It reuses the sandbox rules of rules.js (everybody on one team: nothing is scored, nothing ends) and hooks in at three places: dungeonHold() (screens freeze the world) and dungeonTick()
// (everything that happens in a room; sigils, clues, room types and ghosts are in game/dungeon-quest.js) in rules.js update(), and the 'room' terrain of physics/terrain.js. The enemies live in game/dungeon-enemies.js, the drawing in render/dungeon-fx.js.

const DG_N = 7;                        // the grid is DG_N x DG_N rooms
const DG_LIVES = 5, DG_MAX_LIVES = 9;  // the shared pool at the start of a run, and the most it can hold
const DG_RESPAWN_T = 2;                // seconds a dead player waits before coming back at the door
const DG_SPAWN_INV = 2;                // ... and how long they cannot be hurt after
const DG_DOOR_HOLD = 0.3;              // seconds touching a door before you go through it
const DG_INTRO_T = 1.5;                // the room banner at the start of every room
const DG_FADE_T = 1.0;                 // the black fade between rooms (the next room loads at the half)
const DG_GAPS = [5, 9];                // how many gap cells (min, max) the map has
const DG_REWARD = { perk: 0.35, life: 0.15, special: 0.2 }; // per player and cleared room (the rest = nothing)
const DG_GOAL_BAND = 8;                // how close to the wall the ball's edge has to be to count as "in" the goal
const DG_SPECIALS = ['dash', 'plinko', 'marionette', 'decoy', 'arrow', 'bat', 'barbwire', 'warp', 'awakened', 'explode', 'hopper', 'boomerang', 'portal', 'swap', 'smoke', 'swerve', 'mines', 'split', 'accelerator', 'builder', 'reel', 'katana', 'thorns', 'paint', 'echo', 'lightning']; // what the dungeon hands out (not Ascend: it needs team points; not Fighter: its own mode)
const DG_NO_SPECIAL = ['fighter', 'ascend'];
const DG_DIRS = { L: { dx: -1, dy: 0, opp: 'R' }, R: { dx: 1, dy: 0, opp: 'L' }, U: { dx: 0, dy: -1, opp: 'D' }, D: { dx: 0, dy: 1, opp: 'U' } };

const dungeon = { on: false, phase: 'none', saved: null };
const dgCell = (x, y) => (x >= 0 && y >= 0 && x < DG_N && y < DG_N ? dungeon.cells[y * DG_N + x] : null);
const dgNeighbour = (c, d) => { const q = DG_DIRS[d], n = dgCell(c.x + q.dx, c.y + q.dy); return n && !n.gap ? n : null; };
const dgSeats = () => players.filter(p => !p.dgOut);
function dgRand() { // seeded (mulberry32): the whole run follows from dungeon.rs
    let t = (dungeon.rs = (dungeon.rs + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const dgPick = a => a[Math.floor(dgRand() * a.length) % a.length];
const dgRing = c => Math.min(c.x, c.y, DG_N - 1 - c.x, DG_N - 1 - c.y); // 0 = the outer edge

// ---- the map ----
function dgGenMap(n = dungeon.n || 1) {
    const N = DG_N;
    for (let attempt = 0; attempt < 200; attempt++) {
        const cells = [];
        for (let y = 0; y < N; y++)
            for (let x = 0; x < N; x++)
                cells.push({ x, y, gap: false, kind: 'room', seen: false, known: false, cleared: false, depth: -1 });
        dungeon.cells = cells;
        const start = dgCell(3, 3);
        const bossAt = cells.filter(c => dgRing(c) <= 1);
        const boss = dgPick(bossAt);
        const nGaps = DG_GAPS[0] + Math.floor(dgRand() * (DG_GAPS[1] - DG_GAPS[0] + 1));
        const free = cells.filter(c => c !== start && c !== boss);
        for (let i = 0; i < nGaps; i++) {
            const k = Math.floor(dgRand() * free.length);
            free[k].gap = true;
            free.splice(k, 1);
        }
        const queue = [start];
        start.depth = 0;
        while (queue.length) { // walk out from the start: how far every room is
            const c = queue.shift();
            for (const d in DG_DIRS) {
                const n = dgNeighbour(c, d);
                if (n && n.depth < 0) {
                    n.depth = c.depth + 1;
                    queue.push(n);
                }
            }
        }
        if (boss.depth < 3)
            continue; // too close: draw the gaps again
        for (const c of cells)
            if (!c.gap && c.depth < 0)
                c.gap = true; // a room nobody can reach is just a gap
        const far = cells.filter(c => !c.gap && c !== boss && c.depth >= 2);
        for (let i = 0; i < 3 && far.length; i++) // revival shrines
            far.splice(Math.floor(dgRand() * far.length), 1)[0].shrine = true;
        start.kind = 'start';
        boss.kind = 'boss';
        dungeon.start = start;
        dungeon.boss = boss;
        if (!dgPlaceQuest(n))
            continue;
        return;
    }
    throw new Error('dungeon map failed');
}

// ---- the goal: five spots ----
function dgGoalSpots(entry) { // entry = the side of the room you came in by: the goal is opposite it
    const o = DG_DIRS[entry].opp, third = (len, i) => [len * i / 3, len * (i + 1) / 3], out = [];
    if (o === 'L' || o === 'R') {
        for (let i = 0; i < 3; i++)
            out.push({ side: o, a: third(H, i)[0], b: third(H, i)[1] });
        const t = o === 'L' ? third(W, 0) : third(W, 2); // the third of the ceiling and of the floor next to that wall
        out.push({ side: 'U', a: t[0], b: t[1] }, { side: 'D', a: t[0], b: t[1] });
    } else {
        for (let i = 0; i < 3; i++)
            out.push({ side: o, a: third(W, i)[0], b: third(W, i)[1] });
        const t = o === 'U' ? third(H, 0) : third(H, 2);
        out.push({ side: 'L', a: t[0], b: t[1] }, { side: 'R', a: t[0], b: t[1] });
    }
    return out;
}
function dgInGoal(g, b) { // the ball is touching that panel of the room
    const e = DG_GOAL_BAND;
    if (g.side === 'L') return b.x <= b.r + e && b.y >= g.a && b.y <= g.b;
    if (g.side === 'R') return b.x >= W - b.r - e && b.y >= g.a && b.y <= g.b;
    if (g.side === 'U') return b.y <= b.r + e + 36 && b.x >= g.a && b.x <= g.b;
    return b.y >= FLOOR_Y - b.r - 28 && b.x >= g.a && b.x <= g.b; // the floor: the ramps at the corners sit a little higher
}
// the door of a side: the middle third. Returns true when the player's body is in it.
function dgInDoor(p, d) {
    if (d === 'L') return p.x - p.r <= 6 && p.y >= H / 3 - p.r && p.y <= 2 * H / 3 + p.r;
    if (d === 'R') return p.x + p.r >= W - 6 && p.y >= H / 3 - p.r && p.y <= 2 * H / 3 + p.r;
    if (d === 'U') return p.y - p.r <= 44 && p.x >= W / 3 - p.r && p.x <= 2 * W / 3 + p.r;
    return p.y + p.r >= FLOOR_Y - 30 && p.x >= W / 3 - p.r && p.x <= 2 * W / 3 + p.r;
}

// ---- starting and stopping ----
const dgSetAI = (i, on) => { if (typeof setAI === 'function') setAI(i, on); else ai[i].on = on; }; // (input.js is not loaded in the headless sim)
function dungeonStart(n = 1, seed = null, seats = null) { // seats: the online room's player ids // seed: fixes the whole run (tests); normally random
    if (dungeon.on)
        return;
    if (campaignOn())
        campaignAbort();
    n = Math.max(1, Math.min(4, n | 0));
    dungeon.saved = { swapOn, pickFixed, twoSpecials, continuousOn, stageOn, teamSize, ai: ai.map(a => a.on), sp: allPlayers.map(p => [p.special, p.special2]), ids: players.map(p => p.id), teams: players.map(p => p.team) };
    swapOn = false;
    pickFixed = false;
    twoSpecials = true;
    continuousOn = false;
    stageOn = false;
    const ids = seats || [0, 1, 2, 3].slice(0, n);
    allPlayers.forEach((p, i) => dgSetAI(i, false));
    layoutRoster(ids, ids.map(() => 0)); // everyone on the Blue team: the sandbox rules
    teamSize = n > 1 ? 2 : 1;
    perkReset();
    Object.assign(dungeon, { sigils: 0, reads: 0, clueText: '', noteT: 0, ambush: false, ambushT: 0, waves: 0, link: null,
         on: true, phase: 'play', n, rs: seed !== null ? seed >>> 0 : (Date.now() ^ (Math.random() * 4294967296)) >>> 0, lives: DG_LIVES, rooms: 0, deaths: 0, kills: 0, t: 0, map: false, rw: null, fade: null, introT: 0,
        minions: [], shots: [], blasts: [], fx: [], prev: {}, goal: null, doors: [], exitDir: null, doorsOpen: false, entry: 'L', pos: null, cell: null, boss: null, note: '' });
    dgGenMap(n);
    const pool = DG_SPECIALS.slice();
    for (const p of players) { // everybody starts with one special
        p.special = dgPick(pool.filter(id => !players.some(q => q !== p && q.special === id && q.dgStarted)));
        p.special2 = null;
        p.dgStarted = true;
        p.perks = {};
    }
    for (const p of allPlayers)
        p.dgStarted = p.dgDown = false;
    over = false;
    msg = '';
    pause = 0;
    score = [0, 0];
    dungeonEnter(dungeon.start, dgPick(['L', 'R', 'U', 'D']), false);
}
function dungeonStop(restore = true) { // leave the mode and put the borrowed settings, teams and AI flags back (restore = false: the caller restarts the match itself)
    if (!dungeon.on)
        return;
    dungeon.on = false;
    dungeon.phase = 'none';
    stageApply(true); // the normal arena again
    const s = dungeon.saved;
    dungeon.saved = null;
    for (const p of allPlayers) {
        p.dgOut = false;
        p.dgDown = false;
        p.dgCounted = false;
        p.dgSafeT = 0;
    }
    allPlayers.forEach((p, i) => {
        const was = s && s.sp[i];
        p.special = was && was[0] ? was[0] : 'dash';
        p.special2 = was && was[1] ? was[1] : p.special === 'plinko' ? 'dash' : 'plinko';
    });
    if (s) {
        swapOn = s.swapOn;
        pickFixed = s.pickFixed;
        twoSpecials = s.twoSpecials;
        continuousOn = s.continuousOn;
        stageOn = s.stageOn;
        layoutRoster(s.ids, s.teams); // always: a setting changed mid-run used to leave everybody on the Blue team in the base game
        teamSize = s.teamSize;
        s.ai.forEach((on, i) => { if (on !== ai[i].on) dgSetAI(i, on); });
    }
    if (restore)
        resetMatch();
}

// ---- rooms ----
const entry0 = e => (e === 'L' ? { x: 40, y: H / 2 } : e === 'R' ? { x: W - 148, y: H / 2 } : e === 'U' ? { x: W / 2 - 54, y: 60 } : { x: W / 2 - 54, y: FLOOR_Y - 90 });
function dgPlace(p, k, n, entry) { // put a player at the door they came in by
    p.reset();
    const r = p.r, mid = W / 2 + (k - (n - 1) / 2) * 52;
    if (entry === 'L') { p.x = 40 + k * 36; p.y = FLOOR_Y - r; }
    else if (entry === 'R') { p.x = W - 40 - k * 36; p.y = FLOOR_Y - r; }
    else if (entry === 'U') { p.x = mid; p.y = 56; }
    else { p.x = mid; p.y = FLOOR_Y - 70; }
    p.vx = p.vy = 0;
    p.face = p.x < NETX ? 1 : -1;
    p.invT = DG_SPAWN_INV;
    p.dgSafeT = 0;
    p.dgCounted = false;
    p.dgOut = false;
    p.dgDoorT = 0;
    p.dgArmed = {};
}
function dungeonEnter(cell, entry, fade = true) { // walk into a cell: the fade first, the room itself loads at the half
    const d = dungeon;
    d.pos = cell;
    d.entry = entry;
    d.exitDir = null;
    if (!fade)
        return dgLoadRoom();
    d.fade = { t: 0, loaded: false };
}
function dgLoadRoom() {
    const d = dungeon, c = d.pos;
    pegs.length = 0;
    decoys.length = 0;
    clearPortals();
    clearSwaps();
    clearMines();
    clearStatics();
    clearProjectiles();
    clearLightning();
    stageApply(true); // the room terrain
    c.seen = true;
    d.rooms = dungeon.cells.filter(q => q.seen).length;
    d.minions = [];
    d.shots = [];
    d.blasts = [];
    d.beams = [];
    d.fx = [];
    d.exitDir = null;
    d.cleared = c.cleared;
    d.doorsOpen = c.cleared;
    d.goal = null;
    const seats = players, n = seats.length;
    seats.forEach((p, k) => {
        dgPlace(p, k, n, d.entry);
        if (p.dgDown) { // still down: stays out of the room
            p.alive = false;
            p.dgCounted = true;
            p.x = p.y = -5000;
            dgGhostAt(p, entry0(d.entry).x + k * 36, entry0(d.entry).y);
        }
    });
    ball.reset();
    ball.x = NETX;
    ball.y = H / 2;
    ball.vx = ball.vy = 0;
    ball.r = BALL_R;
    ball.dgIdle = true; // hangs still until a player touches or grapples it
    sawReset();
    ai.forEach((a, i) => aiReset(i));
    events.onNewRound();
    if (!dgQuestEnter(c)) { // (the boss room)
        if (!c.cleared) {
            d.goal = dgPick(dgGoalSpots(d.entry));
            dgSpawnEnemies(c);
        }
    }
    dgOpenDoors();
    d.introT = DG_INTRO_T;
}
function dgOpenDoors() { // which sides have a door (only when the room is open)
    const d = dungeon, c = d.pos;
    d.doors = [];
    d.sealed = []; // doors to the boss room before enough sigils
    for (const dir in DG_DIRS) {
        const n = dgNeighbour(c, dir);
        if (n)
            (dgSealed(n) ? d.sealed : d.doors).push(dir);
    }
}
function dgClearRoom(why) {
    const d = dungeon, c = d.pos;
    if (dgQuestClear())
        return;
    if (c.cleared)
        return;
    c.cleared = true;
    d.cleared = true;
    d.doorsOpen = true;
    d.shots = [];
    d.blasts = [];
    d.beams = [];
    for (const dir of d.doors) {
        const n = dgNeighbour(c, dir);
        if (n)
            n.known = true; // the map shows where the doors lead
    }
    for (const m of d.minions)
        dgBurst(m.x, m.y, m.col || '#fff', m.r);
    d.minions = [];
    d.shots = [];
    d.blasts = [];
    if (c.kind === 'boss') {
        d.phase = 'won';
        d.t = 0;
        return;
    }
    const got = dgClaimSigil(c);
    dgRollRewards(why);
    if (got) {
        d.rw.title = 'SIGIL ' + d.sigils + ' OF ' + DG_SIGILS;
        if (d.sigils === DG_SIGILS)
            for (const it of d.rw.items) // (a special still waiting to be chosen stays on the card)
                Object.assign(it, { kind: 'perk', text: DG_SIGIL_PERKS + ' PERKS' + (it.choice ? ' + ' + it.text : ''), sub: it.choice ? it.sub : (got[it.p.id] || []).join(', ') });
    }
}
// the dead scan, respawns, lives
function dgDeaths() {
    const d = dungeon;
    for (const p of players) {
        if (p.dgOut)
            continue;
        if (p.alive) {
            p.dgSafeT = Math.max(0, (p.dgSafeT || 0) - DT);
            p.invT = Math.max(0, p.invT - DT);
            continue;
        }
        if (!p.dgCounted) {
            p.dgCounted = true;
            p.dgT = 0;
            d.deaths++;
            if (d.lives > 0)
                d.lives--;
            else {
                p.dgDown = true; // no life left to bring them back: down (a ghost) until a shrine
                dgGhostAt(p, p.x, p.y);
            }
            dgBurst(p.x, p.y, '#ff6b6b', 20);
        } else if (!p.dgDown && (p.dgT += DT) >= DG_RESPAWN_T)
            dgPlace(p, players.indexOf(p), players.length, d.entry);
    }
    if (players.every(p => p.dgDown)) { // the run ends only when nobody is left standing
        d.phase = 'lost';
        d.t = 0;
    }
}
function dgShrine() { // out of lives: a living player touching an unused shrine brings every downed teammate back, once
    const d = dungeon, c = d.pos, sx = NETX, sy = FLOOR_Y - 70;
    const down = players.filter(p => p.dgDown);
    if (!c.shrine || c.shrineUsed || !d.cleared || d.lives > 0 || !down.length || !players.some(p => p.alive && Math.hypot(p.x - sx, p.y - sy) < p.r + 26))
        return;
    c.shrineUsed = true;
    down.forEach((p, k) => {
        p.dgDown = false;
        dgPlace(p, k, down.length, d.entry);
        p.x = sx + (k - (down.length - 1) / 2) * 40;
        p.y = sy;
        dgBurst(p.x, p.y, '#7dffa0', 30);
    });
}
function dgDoors() { // walking into doors, and the last one out
    const d = dungeon;
    if (!d.doorsOpen)
        return;
    for (const p of players) {
        if (p.dgOut || !p.alive)
            continue;
        let inside = null;
        if (!p.dgArmed) p.dgArmed = {};
        for (const dir of d.doors) {
            const here = dgInDoor(p, dir);
            if (!here) p.dgArmed[dir] = true; // a door only works once you have been away from it (you arrive standing in the one you came by)
            if (here && p.dgArmed[dir] && (d.exitDir === null || d.exitDir === dir) && (dir !== 'D' || p.keys.dn)) inside = inside || dir; // the floor hatch needs DOWN held
        }
        if (!inside) {
            p.dgDoorT = Math.max(0, (p.dgDoorT || 0) - DT * 2);
            continue;
        }
        p.dgDoorT = (p.dgDoorT || 0) + DT;
        p.dgDoorDir = inside;
        if (p.dgDoorT >= DG_DOOR_HOLD) { // through
            d.exitDir = inside;
            dgBurst(Math.max(0, Math.min(W, p.x)), Math.max(0, Math.min(H, p.y)), '#7ae7ff', 16);
            p.dgOut = true;
            p.alive = false;
            p.rope = null;
            p.onBall = false;
            p.x = p.y = -5000;
            p.vx = p.vy = 0;
        }
    }
    if (players.every(p => p.dgOut || p.dgDown) && d.exitDir) {
        const n = dgNeighbour(d.pos, d.exitDir);
        dungeonEnter(n, DG_DIRS[d.exitDir].opp);
    }
}
function dgBurst(x, y, col, r = 14) { dungeon.fx.push({ x, y, col, r, t: 0, life: 0.5 }); }

// ---- the room's tick (rules.js update, in place of the sandbox branch) ----
function dungeonTick() {
    const d = dungeon;
    d.t += DT;
    dgDeaths();
    dgIdleBall();
    if (d.phase !== 'play')
        return;
    const busy = dgQuestStep(); // ambush warning, link puzzle, compass, forge / well / oracle, ghosts
    if (!d.cleared || d.pos.kind === 'boss')
        dgEnemiesStep();
    if (d.phase !== 'play')
        return;
    if (d.goal && !d.cleared && dgInGoal(d.goal, ball))
        dgGoalScored();
    if (!busy && !d.cleared && d.pos.kind !== 'boss' && !d.minions.length)
        dgClearRoom('minions');
    dgShrine();
    dgDoors();
    for (const f of d.fx)
        f.t += DT;
    d.fx = d.fx.filter(f => f.t < f.life);
}
function dgIdleBall() {
    if (!ball.dgIdle)
        return;
    const touched = players.some(p => p.alive && (p.tball === ball || Math.hypot(p.x - ball.x, p.y - ball.y) <= p.r + ball.r + 3));
    if (touched || Math.hypot(ball.vx, ball.vy) > 200 || Math.hypot(ball.x - NETX, ball.y - H / 2) > 40) // (speed or distance: a bat, a blast or a swap)
        ball.dgIdle = false;
    else {
        ball.x = NETX;
        ball.y = H / 2;
        ball.vx = ball.vy = 0;
    }
}
function dgGoalScored() { // the ball is in the goal: the enemies die (a boss loses 2)
    const d = dungeon;
    if (d.pos.kind === 'boss') {
        dgBossGoal();
        return;
    }
    dgClearRoom('goal');
}

// ---- screens that freeze the world ----
function dgKeys() { // fresh presses this tick: [bits of all players ORed, per-player list]
    let any = 0;
    const per = {};
    for (const p of players) {
        const bits = keyBits(p.keys), fresh = bits & ~(dungeon.prev[p.id] || 0);
        dungeon.prev[p.id] = bits;
        per[p.id] = fresh;
        any |= fresh;
    }
    return { any, per };
}
function dungeonHold() { // true = the world holds still this tick
    const d = dungeon;
    if (!players.length)
        return false;
    if (d.phase === 'lost' || d.phase === 'won') {
        const k = dgKeys();
        d.t += DT;
        if (d.t > 1 && (k.any & 16))
            dungeonStop(true);
        return true;
    }
    if (d.map) {
        const k = dgKeys();
        if (k.any & (16 | 64))
            d.map = false;
        return true;
    }
    if (d.fade) {
        const f = d.fade;
        f.t += DT;
        if (!f.loaded && f.t >= DG_FADE_T / 2) {
            f.loaded = true;
            dgLoadRoom();
        }
        if (f.t >= DG_FADE_T)
            d.fade = null;
        return true;
    }
    if (d.rw) {
        dgRewardStep();
        return true;
    }
    if (d.introT > 0) {
        d.introT -= DT;
        dgKeys();
        return true;
    }
    return false;
}
function dungeonToggleMap() {
    if (!dungeon.on || dungeon.phase !== 'play' || dungeon.fade)
        return;
    dungeon.map = !dungeon.map;
    for (const p of players)
        dungeon.prev[p.id] = keyBits(p.keys); // (a key held while it opens is not a press)
}

// ---- rewards ----
const dgSpName = id => String(id).toUpperCase();
function dgPerk(p, only = null) { // one more skill-tree node on one of your specials (the next one of a random branch, like Ascend); null when everything is owned
    const eq = perkEquipped(p).filter(s => !DG_NO_SPECIAL.includes(s) && (!only || only.includes(s))), open = [];
    for (const sp of eq)
        for (const br of ROGUE_BRANCHES)
            for (let t = 1; t <= 4; t++)
                if (!p.perks[sp + ':' + br + t]) { open.push([sp, br + t]); break; }
    if (!open.length)
        return null;
    const [sp, k] = dgPick(open), node = rogueTree(sp)[k];
    p.perks[sp + ':' + k] = true;
    p.ascFx = 0.9;
    if (node && node.m && node.m.ready)
        p.cd[sp] = 0;
    delete PERK_BAG[p.id];
    return { sp, k, name: node && node.name ? node.name : k, desc: node && node.desc ? node.desc : '' };
}
function dgSpecialOffer(p) { // a special the player does not have
    const have = [p.special, p.special2];
    const pool = DG_SPECIALS.filter(id => !have.includes(id));
    return pool.length ? dgPick(pool) : null;
}
function dgSwapSpecial(p, slot, id) { // put a special in a slot (0 = key 1, 1 = key 2); perks on the one it replaces come back as new perks
    const key = slot ? 'special2' : 'special', old = p[key];
    p[key] = id;
    p.cd[id] = 0;
    if (old === 'awakened') p.awakeT = 0;
    if (old === 'thorns') p.thornT = 0;
    let refund = 0;
    if (old)
        for (const k of Object.keys(p.perks))
            if (k.split(':')[0] === old && p.perks[k]) { delete p.perks[k]; refund++; }
    delete PERK_BAG[p.id];
    const got = [];
    const keepers = [p.special, p.special2].filter(Boolean);
    for (let i = 0; i < refund; i++) {
        const r = dgPerk(p, keepers);
        if (r) got.push(r);
    }
    return got;
}
function dgRollRewards() {
    const d = dungeon, items = [];
    for (const p of players) {
        if (p.dgDown)
            continue;
        const c0 = d.pos, total = DG_REWARD.perk + DG_REWARD.life + DG_REWARD.special;
        let r = dgRand();
        if (c0.sigil || c0.type === 'challenge' || c0.type === 'link')
            r *= total; // never nothing
        else if (c0.type === 'elite')
            r *= DG_REWARD.perk; // always a perk
        else if (c0.type === 'treasure')
            r = DG_REWARD.perk + r * (total - DG_REWARD.perk); // a life or a special
        const it = { p, kind: 'none', text: 'NOTHING THIS TIME', sub: '', choice: null };
        if (r < DG_REWARD.perk) {
            const g = dgPerk(p);
            if (g) Object.assign(it, { kind: 'perk', text: 'PERK: ' + g.name.toUpperCase(), sub: dgSpName(g.sp) + ' \u00B7 ' + g.desc });
        } else if (r < DG_REWARD.perk + DG_REWARD.life) {
            if (d.lives < DG_MAX_LIVES) {
                d.lives++;
                Object.assign(it, { kind: 'life', text: '+1 LIFE', sub: 'The team has ' + d.lives });
            } else
                Object.assign(it, { text: 'LIVES ARE FULL', sub: '' });
        } else if (r < DG_REWARD.perk + DG_REWARD.life + DG_REWARD.special) {
            const id = dgSpecialOffer(p);
            if (id && !p.special2) {
                dgSwapSpecial(p, 1, id);
                Object.assign(it, { kind: 'special', text: 'NEW SPECIAL: ' + dgSpName(id), sub: 'It is on your second key' });
            } else if (id) {
                Object.assign(it, { kind: 'special', text: 'NEW SPECIAL: ' + dgSpName(id), sub: 'Pick which one to swap out (perks on it come back)', choice: { id, cur: 0, opts: ['KEEP MINE', 'REPLACE ' + dgSpName(p.special), 'REPLACE ' + dgSpName(p.special2)] } });
            }
        }
        items.push(it);
    }
    d.rw = { t: 0, items };
    for (const p of players)
        d.prev[p.id] = keyBits(p.keys);
}
function dgRewardStep() {
    const d = dungeon, rw = d.rw, k = dgKeys();
    rw.t += DT;
    if (rw.t < 0.4)
        return;
    let pending = false;
    for (const it of rw.items) {
        const c = it.choice;
        if (!c || c.done)
            continue;
        pending = true;
        const f = k.per[it.p.id];
        if (f & 1) c.cur = (c.cur + c.opts.length - 1) % c.opts.length;
        if (f & 2) c.cur = (c.cur + 1) % c.opts.length;
        if (f & 16) {
            c.done = true;
            if (c.forge)
                dgForgeChoose(it);
            else if (c.cur > 0) {
                const got = dgSwapSpecial(it.p, c.cur - 1, c.id);
                it.sub = 'Perks back: ' + (got.length ? got.map(g => g.name).join(', ') : 'none') ;
                it.text = 'NOW: ' + dgSpName(c.id);
            } else {
                it.text = 'KEPT YOUR SPECIALS';
                it.sub = '';
            }
        }
    }
    const done = !rw.items.some(it => it.choice && !it.choice.done);
    if (done && (rw.t > 2.6 || (rw.t > 1 && (k.any & 16))))
        d.rw = null;
    else if (!pending && rw.t > 6)
        d.rw = null;
}
