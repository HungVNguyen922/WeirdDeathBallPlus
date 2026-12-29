// GAME - rules and the fixed-step update loop: rounds, scoring, kills, decoy collisions, and the optional special-ability pick screens.
// Drives the physics modules and never draws. The renderer subscribes through `events`.
const WIN = 9; // points to win the match
const SWAP_EVERY = 5; // points between side swaps (0 = never)
const SWAP_BANNER_T = 1.2; // seconds the "SIDE CHANGE" banner holds the game after the teams trade ends
const POINT_PAUSE = 1.6; // s the world holds still after a point (the goal celebration plays across it)
const WIN_PAUSE = 4;     // s after the point that wins the match (the victory celebration plays across it)
const FLEX_RESPAWN_T = 2; // sandbox: seconds before a dead player comes back
const dungeonOn = () => typeof dungeon !== 'undefined' && dungeon.on; // the Dungeon mode (game/dungeon.js)
const isSandbox = () => players.length > 0 && (!players.some(p => p.team === 0) || !players.some(p => p.team === 1)); // a team is empty: nothing to beat, nothing to score
let swapBanner = 0; // > 0: the banner is showing and the world is frozen (counts down; part of the saved state)
let swapAt = -1; // the score total the last swap happened at, so one total can only swap once (a double KO must not swap twice)
const campaignOn = () => typeof campaign !== 'undefined' && campaign.on; // the solo campaign (game/campaign.js) is running
let overtime = 0; // a drawn match (a Thorns sacrifice can score for both sides at once) goes to overtime: first to THORNS_OT_GOAL points
const goalOf = t => campaignOn() ? (t === 0 ? campaignGoal() : campaignLose()) : overtime || WIN; // points team t needs: to win the match, or in the campaign to clear the stage (you) / beat you (the boss)
let score = [0, 0], pause = 0, over = false, msg = '';
let teamSize = 1; // 1 = 1v1, 2 = 2v2
let swapOn = true; // the menu toggle: sides trade places every SWAP_EVERY points (set to false here to make it off by default)
let continuousOn = false; // the menu toggle: a point does not end the round. The ball respawns on the middle peak, whoever died comes back, and everything else (decoys, portals, arrows, mines...) carries on, like the campaign
const RESPAWN_INV_T = 1; // continuous play: seconds a respawned player cannot be killed (so a decoy that carried over cannot spawn-camp them)
let twoSpecials = false; // the menu toggle: every player has two specials (keys sp and sp2) instead of one
// Hooks the renderer fills in (see main.js). They default to no-ops so the simulation runs headless.
const events = {
    onPoint(team, why) {}, // a point was awarded
    onBodyStep(b) {}, // a body (player, death ball or decoy) just advanced one step
    onPauseTick() {}, // one step of the between-rounds pause
    onNewRound() {}, // the round was reset
    onImpact(p, x, y, ux, uy, speed) {}, // player p hit something at (x, y) hard enough to show it; (ux, uy) points away from what it hit, speed = how hard (u/s)
    onParry(p, x, y, ux, uy) {}, // p parried a hit at (x, y) (see player-collide.js); (ux, uy) points from what was hit towards p
    onHit(body, kind, speed) {}, // a player or the death ball struck the terrain: kind 'floor' | 'wall', speed = how fast it was going into it (sound only)
    onBatHit(p, target, x, y, ux, uy, power) {}, // p's bat hit a ball / decoy / player at (x, y), launching it along (ux, uy); power 0..1
};

// ---- Special-ability pick screens (the "Specials: Pick screens" option in the menu) ----
// With pickFixed on, a special can only be changed on a pick screen. One opens before the first point of a match and after every PICK_EVERY-th point scored.
// The screen is part of the simulation (its state is `pick`, saved by saveState), so online play, prediction and rollback need nothing special: everybody steers it with
// their normal keys. On the screen: left / right / up / down move the cursor over a grid PICK_COLS wide, grapple or special locks the choice in, weight takes it back.
// The computer always takes Dash (it is the only special the AI knows how to use). When everybody is locked in, a short countdown runs and the point starts.
const PICK_EVERY = 5, PICK_COLS = 5, PICK_GO_T = 0.9; // points between screens, icons per row, seconds of "get ready" after the last lock-in
const PICK_LIST = ['dash', 'plinko', 'marionette', 'decoy', 'arrow', 'bat', 'barbwire', 'warp', 'awakened', 'explode', 'hopper', 'boomerang', 'portal', 'swap', 'smoke', 'swerve', 'mines', 'split', 'accelerator', 'builder', 'reel', 'katana', 'thorns', 'paint', 'echo', 'ascend', 'lightning', 'singularity', 'break', 'fighter' ]; // the grid, in reading order (same ids as SPECIALS in render/special-menu.js)
const PICK_DUAL = ['fighter']; // abilities that take both slots: they get their own row(s) at the bottom
const pickRows = (() => { // rows of PICK_LIST indices
    const norm = [], dual = [], rows = [];
    PICK_LIST.forEach((id, i) => (PICK_DUAL.includes(id) ? dual : norm).push(i));
    for (const list of [norm, dual])
        for (let i = 0; i < list.length; i += PICK_COLS)
            rows.push(list.slice(i, i + PICK_COLS));
    return rows;
})();
let pickFixed = false; // the toggle: true = specials are only chosen on pick screens, false = swap any time from the keycap
const pick = { on: false, t: 0, go: 0, at: -1, cur: [0, 0, 0, 0], ready: [false, false, false, false], prev: [0, 0, 0, 0], stage: [0, 0, 0, 0] };
const keyBits = k => (k.l ? 1 : 0) | (k.r ? 2 : 0) | (k.up ? 4 : 0) | (k.dn ? 8 : 0) | (k.z ? 16 : 0) | (k.x ? 32 : 0) | (k.sp ? 64 : 0) | (k.sp2 ? 128 : 0);
function openPick() {
    pick.on = true;
    pick.t = 0;
    pick.go = 0;
    pick.at = score[0] + score[1];
    for (const p of allPlayers) {
        pick.cur[p.id] = Math.max(0, PICK_LIST.indexOf(p.special)); // the cursor starts on what you already have
        pick.ready[p.id] = false;
        pick.prev[p.id] = keyBits(p.keys); // a key already held when the screen opens is not a press
        pick.stage[p.id] = 0;
    }
}
function closePick() {
    pick.on = false;
    pick.go = 0;
    for (const p of players) { // keys still held from the screen must not start a cast / kick on the first tick of the point
        p.prevSp = p.keys.sp;
        p.prevSp2 = p.keys.sp2;
        p.prevX = p.keys.x;
    }
}
function maybeOpenPick() { // call right after a round has been set up
    const total = score[0] + score[1];
    if (pickFixed && total % PICK_EVERY === 0 && pick.at !== total) // (the pick.at check stops a double KO from opening the same screen twice)
        openPick();
}
const swapDue = () => { const total = score[0] + score[1]; return swapOn && SWAP_EVERY > 0 && total > 0 && total % SWAP_EVERY === 0 && swapAt !== total; }; // is this the point the sides trade on?
function maybeSwapSides() { // call right before a round is set up
    const total = score[0] + score[1];
    if (swapDue()) {
        sidesSwapped = !sidesSwapped;
        swapAt = total;
        swapBanner = SWAP_BANNER_T;
    }
}
function pickStep() { // one physics step of an open pick screen
    pick.t += DT;
    if (pick.go > 0) { // everybody is locked in: count down, then play
        pick.go -= DT;
        if (pick.go <= 0)
            closePick();
        return;
    }
    const rows = pickRows.length, rowLen = r => pickRows[r].length;
    for (const p of players) {
        const id = p.id, bits = keyBits(p.keys), fresh = bits & ~pick.prev[id];
        pick.prev[id] = bits;
        if (ai[id].on) { // the computer picks one of the specials it knows (see AI_SPECIAL_POOL in ai.js)
            pick.cur[id] = Math.max(0, PICK_LIST.indexOf(p.special));
            if (!pick.ready[id] && pick.t > 0.7 + 0.2 * id) {
                p.special = aiPickSpecial(p);
                if (twoSpecials && p.special !== 'fighter') { // the second key as well (it used to keep whatever it had, which is Plinko for a fresh player)
                    const rest = AI_SPECIAL_POOL.filter(s => s !== p.special);
                    p.special2 = rest[Math.floor(Math.random() * rest.length)];
                }
                pick.cur[id] = Math.max(0, PICK_LIST.indexOf(p.special));
                pick.ready[id] = true;
            }
            continue;
        }
        if (pick.ready[id]) {
            if (fresh & 32)
                pick.ready[id] = false; // weight takes the choice back (with two specials you are back on your second one)
            continue;
        }
        if (twoSpecials && pick.stage[id] === 1 && (fresh & 32)) { // weight on the second choice: back to the first
            pick.stage[id] = 0;
            pick.cur[id] = Math.max(0, PICK_LIST.indexOf(p.special));
            continue;
        }
        let row = pickRows.findIndex(r => r.includes(pick.cur[id])), col = pickRows[row].indexOf(pick.cur[id]);
        if (fresh & 1)
            col = (col + rowLen(row) - 1) % rowLen(row);
        if (fresh & 2)
            col = (col + 1) % rowLen(row);
        if (fresh & 4)
            row = (row + rows - 1) % rows;
        if (fresh & 8)
            row = (row + 1) % rows;
        col = Math.min(col, rowLen(row) - 1); // the last row is shorter
        pick.cur[id] = pickRows[row][col];
        if (fresh & (16 | 64 | 128)) { // grapple or either special key locks it in
            const choice = PICK_LIST[pick.cur[id]];
            if (choice === 'fighter' && !twoSpecials) continue;           // not available
            if (!twoSpecials) {
                p.special = choice;
                pick.ready[id] = true;
            } else if (pick.stage[id] === 0) { // first choice made: now pick the second
                p.special = choice;
                if (choice === 'fighter') { p.special2 = 'fighter'; pick.ready[id] = true; continue; } // takes both slots
                pick.stage[id] = 1;
                if (p.special2 === choice || p.special2 === 'fighter') p.special2 = PICK_LIST.find(s => s !== choice && s !== 'fighter');
                pick.cur[id] = Math.max(0, PICK_LIST.indexOf(p.special2));
            } else if (choice !== p.special && choice !== 'fighter') { // (the second one cannot be the same as the first: the press does nothing)
                p.special2 = choice;
                pick.ready[id] = true;
            }
        }
    }
    if (players.every(p => pick.ready[p.id]))
        pick.go = PICK_GO_T;
}
function setPickMode(on) { // the menu toggle: restarts the match, so the first pick screen comes up straight away
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    if (dungeonOn()) dungeonStop(false);
    pickFixed = !!on;
    resetMatch();
}
// Equip a special in slot 0 (first) or 1 (second). No ability can be in both slots: picking the one the other slot has swaps them.
function equipSpecial(p, slot, id) {
    if (id === 'fighter') {
        if (!twoSpecials || ai[p.id].on) return; // two-special matches only, human only
        p.special = p.special2 = 'fighter';
        return;
    }
    const a = slot ? 'special2' : 'special', b = slot ? 'special' : 'special2';
    if (p[b] === 'fighter')
        p[b] = PICK_LIST.find(s => s !== 'fighter' && s !== id); // leaving Fighter frees the other slot
    else if (p[b] === id)
        p[b] = p[a];
    p[a] = id;
}

function setTwoSpecials(on) { // the menu toggle: restarts the match
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    if (dungeonOn()) dungeonStop(false);
    twoSpecials = !!on;
    for (const p of allPlayers) {
        if (!twoSpecials && (p.special === 'fighter' || p.special2 === 'fighter')) {
            p.special = 'dash'; // Fighter only exists with two specials: it turns back into plain specials
            p.special2 = 'plinko';
        }
        if (p.special2 === p.special)
            p.special2 = PICK_LIST.find(s => s !== p.special && s !== 'fighter');
    }
    resetMatch();
}

function setContinuousMode(on) { // the menu toggle: restarts the match
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    if (dungeonOn()) dungeonStop(false);
    continuousOn = !!on;
    resetMatch();
}
function setSwapMode(on) { // the menu toggle: restarts the match so the sides start the right way round
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    if (dungeonOn()) dungeonStop(false);
    swapOn = !!on;
    resetMatch();
}
function newRound() { 
    pegs.length = 0; 
    decoys.length = 0; 
    clearPortals();
    clearSwaps();
    clearMines();
    clearStatics();
    clearProjectiles();
    clearLightning();
    stageNewRound(); // every round starts on a random Normal stage (the Second Ball stage drops its extra ball here too); before the players and ball reset, since the floor and ball size depend on the stage
    ai.forEach((a, i) => aiReset(i)); // forget any look-ahead / plan from the last round
    players.forEach(p => p.reset()); 
    ball.reset(); 
    if (campaignOn())
        campaignSpawnBall(); // the ball starts at the top of the net and falls
    sawReset(); 
    events.onNewRound(); 
}
// Continuous play: the point is scored (and celebrated) but the round does not end. Whoever was killed comes back at their spawn with a second of protection, the ball goes back to the
// notch on the middle peak (Ball.reset), and every decoy, portal, arrow, peg, mine and other placed thing carries on. The point the sides swap on gets a pause and a banner, but it is
// not a clean board: swap = true respawns EVERYONE on their new sides (cooldowns kept), and everything placed on the field, the stage and the map cycle carry on.
function continuousRespawn(swap = false) {
    for (const p of players) {
        if (p.tball === ball) { // let go of the old ball (someone holding a decoy keeps holding it)
            p.onBall = false;
            p.tball = null;
            p.rope = null;
            p.pending = null;
        }
        if (swap && p.alive) { // the sides just traded: everyone goes back to their (mirrored) spawn, but keeps their cooldowns
            const cd = { ...p.cd };
            p.reset();
            p.cd = cd;
            p.invT = RESPAWN_INV_T;
        } else if (!p.alive) {
            p.reset();
            p.invT = RESPAWN_INV_T;
        }
    }
    ball.reset(); // back on the middle peak, at rest
    stageSyncBalls(true); // the Second Ball stage: a fresh extra ball
    ai.forEach((a, i) => aiReset(i)); // forget plans made for the old ball
    maybeOpenPick(); // a pick screen still opens after every PICK_EVERY-th point
    events.onNewRound();
}
function respawnInvTick() { // continuous play: spawn protection counts down (it holds a little longer while an enemy decoy sits on the spawn, as in the campaign)
    for (const p of players)
        if (p.invT > 0) {
            p.invT = Math.max(0, p.invT - DT);
            if (p.invT < 0.3 && (p.invHold || 0) < 4 && decoys.some(d => d.team !== p.team && Math.hypot(d.x - p.x, d.y - p.y) < 170)) {
                p.invT = 0.3;
                p.invHold = (p.invHold || 0) + DT;
            }
        } else
            p.invHold = 0;
}
function point(t, why) {
    stageSyncBalls(true); // the Second Ball stage: whichever ball scored is out in a tunnel; a fresh one drops with the next round
    score[t] += STG.doublePts && why === 'scores!' ? 2 : 1; // (Double Points stage: every shot is worth two)
    if (thornsBonus !== null) { // a Thorns sacrifice: the death gave team t its point and the goal gives the sacrificer's team one at the same moment
        const b = thornsBonus;
        thornsBonus = null;
        if (b !== t) {
            score[b]++;
            if (campaignOn())
                campaignOnPoint(b, 'scores!');
        }
    }
    if (typeof perkOnPoint === 'function')
        perkOnPoint(t); // Ascend perks that ready a special when your team scores
    events.onPoint(t, why);
    const w0 = score[0] >= goalOf(0), w1 = score[1] >= goalOf(1);
    let winner = t, draw = false;
    if (w0 && w1) { // both reached the target together
        if (campaignOn())
            winner = 0; // (the stage is cleared)
        else if (score[0] === score[1])
            draw = true;
        else
            winner = score[0] > score[1] ? 0 : 1;
    } else if (w0 || w1)
        winner = w0 ? 0 : 1;
    over = (w0 || w1) && !draw;
    if (draw) { // overtime: a fresh count, first to THORNS_OT_GOAL (and if that is drawn too, the same again)
        overtime = THORNS_OT_GOAL;
        score = [0, 0];
        msg = 'DRAW - OVERTIME: first to ' + THORNS_OT_GOAL;
        pause = POINT_PAUSE;
        return;
    }
    if (campaignOn()) {
        campaignOnPoint(t, why);
        if (!over)
            return campaignRespawn(); // the stage goes on: no pause, no new round
    } else if (continuousOn && !over && !swapDue())
        return continuousRespawn(); // the match goes on: no pause, no new round
    msg = `${t === 0 ? 'Blue' : 'Red'} ${why}` + (over ? (campaignOn() ? campaignOverText(winner) : ` - ${winner === t ? '' : (winner === 0 ? 'Blue' : 'Red') + ' '}wins the match!`.replace('-  ', '- ')) : '');
    pause = over ? WIN_PAUSE : POINT_PAUSE;
}
function setTeamSize(size) { // 1 = 1v1, 2 = 2v2: restarts the match
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    if (dungeonOn()) dungeonStop(false);
    teamSize = size;
    layoutTeams(size);
    resetMatch();
}
function setRoster(ids, teams = ids.map(id => id % 2)) { // the online server and Flex: exactly these players, teams[k] = the team of ids[k]. Restarts the match
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    if (dungeonOn()) dungeonStop(false);
    layoutRoster(ids, teams);
    teamSize = [0, 1].some(t => players.filter(p => p.team === t).length > 1) ? 2 : 1;
    resetMatch();
}
function resetMatch() { // R key
    stepFlip = false;
    echoLast = null;
    clearLightning();
    if (typeof perkReset === 'function')
        perkReset(); // Ascend: every perk bought is gone
    overtime = 0;
    thornsBonus = null;
    thornsFree = null;
    // Keep telemetry across rounds, but start a clean dataset for each new match.
    ai.forEach(a => { a.synergyTelemetry = null; });
    score = [0, 0];
    over = false;
    msg = '';
    pause = 0;
    sidesSwapped = false;
    swapAt = -1;
    swapBanner = 0;
    allPlayers.forEach(p => { p.exploCarry = false; }); // a refund carries into the next ROUND, never into a new match
    stageReset(); // a new match starts on the first Normal stage
    newRound();
    pick.on = false;
    pick.go = 0;
    pick.at = -1;
    maybeOpenPick(); // a new match starts with a pick screen when they are on
}
// Barbwire: while its owner holds the special key, their grapple rope kills any other player it touches. The rope is the segment from the owner to the hook; while the hook is
// still in flight it is the part of the line that has reached out so far (the same line the renderer draws). A player counts as touching it when the segment passes within
// their radius (plus BARBWIRE_HALF_W for the rope's own thickness).
function ropeEnd(p) { // where the owner's rope currently ends: the pivot, or the hook's tip in flight; null = no rope out
    if (p.rope)
        return p.rope;
    if (p.pending && p.keys.z) {
        const f = Math.min(1, 1 - p.pending.t / p.pending.t0);
        return { x: p.x + (p.pending.p.x - p.x) * f, y: p.y + (p.pending.p.y - p.y) * f };
    }
    return null;
}
function distToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
function barbedRopeKills() {
    for (const p of players) {
        if (!p.alive || !p.casting('barbwire'))
            continue;
        const e = ropeEnd(p);
        if (!e)
            continue;
        for (const q of players)
            if (q !== p && q.alive && !(q.invT > 0) && (BARBWIRE_HITS_TEAMMATES || q.team !== p.team) && distToSeg(q.x, q.y, p.x, p.y, e.x, e.y) < q.r + BARBWIRE_HALF_W) {
                q.alive = false; // caught on the wire
                q.rope = null;
                q.pending = null;
                q.onBall = false;
                q.tball = null;
            }
    }
}
// True when the net stands between two players: they are on opposite sides of it, and the line joining their centres crosses it below the
// gap at the top (NET_GAP). Above the gap there is nothing in the way, so touching there still counts.
function netBetween(a, b) { // (any piece of the net: Broken Net has a hole, Horizontal Net lies across the arena, No Net has nothing)
    const ccw = (ax, ay, bx, by, cx2, cy2) => (cy2 - ay) * (bx - ax) > (by - ay) * (cx2 - ax);
    for (const s of NETSEGS)
        if (ccw(a.x, a.y, s[0], s[1], s[2], s[3]) !== ccw(b.x, b.y, s[0], s[1], s[2], s[3]) && ccw(a.x, a.y, b.x, b.y, s[0], s[1]) !== ccw(a.x, a.y, b.x, b.y, s[2], s[3]))
            return true; // the line between the two players crosses this piece
    return false;
}
let stepFlip = false; // alternates which end of the player list moves first, so neither side has an edge
function update() {
    if (typeof aiSaveThink === 'function') aiSaveThink(); // the trained AI looks ahead before the tick (ai-planner.js)
    sawStep();
    for (const q of pegs) {
        q.flash = Math.max(0, q.flash - DT / 0.3);
        q.life -= DT;
    }
    for (let i = pegs.length - 1; i >= 0; i--)
        if (pegs[i].life <= 0)
            pegs.splice(i, 1); // fizzled out
    if (!players.length)
        return;
    if (typeof campaignHome !== 'undefined' && campaignHome.on) { // the campaign home screen is up: the world holds still
        campaignHomeStep();
        return;
    }
    const sandbox = isSandbox();
    if (swapBanner > 0) { // the sides just changed: hold the world still while the banner plays
        swapBanner = Math.max(0, swapBanner - DT);
        return;
    }
    if (campaignOn() && campaignHold()) // the campaign's loadout draft or stage banner: the world holds still
        return;
    if (dungeonOn() && dungeonHold()) // the dungeon's screens, fades and room banner: the world holds still
        return;
    if (pick.on) { // a pick screen is open: the world holds still until everybody has chosen
        pickStep();
        return;
    }
    if (pause > 0) {
        pause -= DT;
        events.onPauseTick();
        if (pause <= 0) {
            if (over) {
                echoLast = null;
                if (typeof perkReset === 'function')
                    perkReset(); // the match is won (first to the target, or the tiebreaker): Ascend perks are gone
                score = [0, 0];
                over = false;
                pick.at = -1;
                sidesSwapped = false; // a new match starts on the normal sides
                swapAt = -1;
                allPlayers.forEach(p => { p.exploCarry = false; }); // the Explode refund carries between points, never into a new match (resetMatch does the same)
                if (campaignOn())
                    campaignAfterOver(); // next stage / retry / back to normal after the last
            }
            msg = '';
            const keepField = continuousOn && !over && !campaignOn() && swapDue(); // a side change in continuous play: respawn, but do not clear the board or restart the map cycle
            maybeSwapSides(); // before newRound, so the players spawn on their new sides
            if (keepField)
                continuousRespawn(true);
            else
                newRound();
            if (!keepField)
                maybeOpenPick(); // before the first point and after every PICK_EVERY-th point
        }
        return;
    }
    for (const p of players)
        if (ai[p.id].on && p.alive)
            aiDrive(p.id);
    for (const p of players)
        p.auraStep(); // hyper / xeric bookkeeping for everyone first, so no player's step depends on who happens to be stepped first
    stepFlip = !stepFlip;
    for (const p of (stepFlip ? [...players].reverse() : players))
        if (p.alive) {
            p.step(ball);
            events.onBodyStep(p);
        }
    stageTick(); // STAGE: cooldowns and the joust trigger
    barbedRopeKills(); // before the body collisions below, so a barbed rope wins over the "touching an enemy overcharges your grapple" rule
    for (let i = 0; i < players.length; i++) // players are solid: everyone bumps everyone (teammates too)
        for (let j = i + 1; j < players.length; j++)
            if (players[i].alive && players[j].alive) {
                const a = players[i], b = players[j];
                if (a.team !== b.team && !netBetween(a, b) && Math.hypot(a.x - b.x, a.y - b.y) <= a.r + b.r + 0.5) { // touching an enemy with the grapple out (rope, or hook in flight) overcharges you: no body-blocking on a rope
                    if (a.rope || a.pending)
                        a.overcharge();
                    if (b.rope || b.pending)
                        b.overcharge();
                }
                const avx = a.vx, avy = a.vy, bvx = b.vx, bvy = b.vy, hit = collide(a, b, PLAYER_M, PLAYER_M, PLAYER_BOUNCE);
                crashPush(a.crashK, b, bvx, bvy); // Awakened: the push you give the other player is multiplied (both ways if both are awake)
                crashPush(b.crashK, a, avx, avy);
                if (a.team !== b.team && hit >= STAGE_HIT_V)
                    stageAdvance('hit'); // STAGE: a hard collision with an opponent
                if (hit > IMPACT_V0) { // each player's sparks fly off on their own side of the contact
                    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
                    events.onImpact(a, a.x + nx * a.r, a.y + ny * a.r, -nx, -ny, hit);
                    events.onImpact(b, b.x - nx * b.r, b.y - ny * b.r, nx, ny, hit);
                }
            }
    stepProjectiles();
    const scorer = ball.step();
    events.onBodyStep(ball);
    if (ball.pull)
        ball.pull.t = Math.max(0, ball.pull.t - DT);
    if (scorer !== null) {
        if (!sandbox)
            return point(sideSwap(scorer), 'scores!');
        ball.reset(); // sandbox: nothing is scored, the ball just goes back to the middle
        events.onNewRound();
    }
    for (const d of [...decoys]) { // decoys: the same physics as the death ball, but they can never score (see the veils in ball.js). The Second Ball stage's extra ball is the exception: it scores
        const dScorer = d.step();
        if (d.second && dScorer !== null && !sandbox)
            return point(sideSwap(dScorer), 'scores!');
        events.onBodyStep(d);
        if (d.pull)
            d.pull.t = Math.max(0, d.pull.t - DT);
        if (d.dead)
            removeDecoy(d);
    }
    lightningStep(); // Lightning: the charge spreads, enemies next to it are stunned
    if (typeof perkTick === 'function')
        perkTick(); // Ascend perks: cooldown recovery and the special-specific effects of whoever has bought some
    if (campaignOn()) {
        campaignSwarmTick();
        campaignInvTick();
        campaignClockTick();
    } else if (continuousOn)
        respawnInvTick();
    for (let i = 0; i < decoys.length; i++) { // decoys are solid: they bump into players, the death ball and each other (the death ball itself still just kills)
        const d = decoys[i];
        for (const p of players)
            if (p.alive && !smogged(p)) { // (a smoker inside their cloud: decoys pass straight through, no kill and no bump)
                if (p.team !== d.team && Math.hypot(p.x - d.x, p.y - d.y) < p.r + d.r) { // an opponent touching it: a crash shot, then dead (checked BEFORE collide(), which pushes them apart)
                    if (parryBall(p, d))
                        continue; // PARRY
                    const fastV = Math.hypot(d.vx, d.vy), hit = crashShot(p, d);
                    if (hit > IMPACT_V0) {
                        const dx = d.x - p.x, dy = d.y - p.y, m = Math.hypot(dx, dy) || 1;
                        events.onImpact(p, p.x + dx / m * p.r, p.y + dy / m * p.r, dx / m, dy / m, hit);
                    }
                    if (p.awakeT > 0 || p.invT > 0 || STG.safe)
                        continue; // Awakened (or just respawned in the campaign, or the Safe Ball stage): unkillable, the crash bounces you off instead
                    stageFastKill(fastV);
                    p.alive = false;
                    p.rope = null;
                    p.pending = null;
                    p.onBall = false;
                    p.tball = null;
                    continue;
                }
                const dvx = d.vx, dvy = d.vy, hit = collide(p, d, 1, d.m || BALL_M, DECOY_BOUNCE_PLAYER); // the owner and teammates just bump it, as before
                crashPush(p.crashK, d, dvx, dvy);
                if (hit > IMPACT_V0) {
                    const dx = d.x - p.x, dy = d.y - p.y, m = Math.hypot(dx, dy) || 1;
                    events.onImpact(p, p.x + dx / m * p.r, p.y + dy / m * p.r, dx / m, dy / m, hit);
                }
            }
        collide(ball, d, ball.m, d.m, DECOY_BOUNCE_BALL);
        for (let j = i + 1; j < decoys.length; j++)
            collide(d, decoys[j], d.m, decoys[j].m, DECOY_BOUNCE_BALL);
    }
    stepStatics(); // STATICS: placed things (ACCELERATOR lines slow whatever crosses them), after everything has moved
    stepSwaps(); // SWAP: casts and swaps (before the portals, so a swapped body that lands in a portal goes through it this same tick)
    stepPortals(); // PORTAL: carries players, the ball and decoys through, and opens / closes portals
    stepMines(); // MINES: blasts (hold special + press weight)
    stepSplit();
    for (const p of players) if (!p.alive && p.clones.length) splitSurvive(p); // one place catches every kind of death
    for (const p of players) { // the Death Ball kills on any touch, but the player's momentum goes into it first (crash shot)
        if (p.alive && Math.hypot(p.x - ball.x, p.y - ball.y) < p.r + ball.r) {
            if (parryBall(p, ball))
                continue; // PARRY: thrown back, no kill
            const fastV = Math.hypot(ball.vx, ball.vy), hit = crashShot(p, ball);
            if (hit > IMPACT_V0) {
                const dx = ball.x - p.x, dy = ball.y - p.y, m = Math.hypot(dx, dy) || 1;
                events.onImpact(p, p.x + dx / m * p.r, p.y + dy / m * p.r, dx / m, dy / m, hit);
            }
            if (p.awakeT > 0 || p.invT > 0 || STG.safe)
                continue; // Awakened (or just respawned in the campaign, or the Safe Ball stage): unkillable, the crash bounces you off instead
            stageFastKill(fastV);
            p.alive = false;
            p.rope = null;
            p.onBall = false;
        }
    }
    thornsStep(); // THORNS: spikes kill on contact, and a spiked player in the enemy goal scores (physics/thorns.js)
    if (thornsFree !== null && !sandbox) {
        const ft = thornsFree;
        thornsFree = null;
        return point(ft, 'scores!');
    }
    thornsFree = null;
    if (sandbox)
        thornsBonus = null;
    for (const p of players) if (!p.alive && p.clones.length) splitSurvive(p); // one place catches every kind of death
    const dead = players.filter(q => !q.alive).length; // Explode: any death (a kill, or your own) within EXPLODE_WINDOW s of a blast refunds that blast's cooldown
    for (const p of players)
        if (p.exploT > 0 && dead > p.exploDead)
            p.explodeRefund();
    if (dungeonOn()) { // the dungeon: everything that happens in a room (game/dungeon.js)
        dungeonTick();
        return;
    }
    if (sandbox) { // nobody to beat: a dead player comes back at their spawn a moment later
        for (const p of players)
            if (!p.alive && (p.deadT += DT) >= FLEX_RESPAWN_T) {
                p.reset();
                for (const k in p.cd)
                    p.cd[k] = 0; // practice: abilities are ready again
            }
        return;
    }
    if (campaignOn() && typeof rogueWard === 'function')
        rogueWard(); // roguelike relic Guardian Angel: the first death of a fight is undone (game/rogue.js)
    const teamAlive = t => players.some(p => p.team === t && p.alive); // a team is out when all its players are dead
    if (thornsBonus !== null && teamAlive(0) && teamAlive(1)) { // a Thorns sacrifice in a team game: their team has someone left, so only the goal scores
        const tb = thornsBonus;
        thornsBonus = null;
        return point(tb, 'scores!');
    }
    if (!teamAlive(0) && !teamAlive(1) && thornsBonus !== null)
        return point(thornsBonus, 'scores!'); // (and if the sacrifice took the last player of both sides, it still counts)
    if (!teamAlive(0) && !teamAlive(1)) {
        if (campaignOn())
            campaignRespawn();
        else if (continuousOn)
            continuousRespawn(); // nobody scores: everyone is back and the ball is on the peak again
        else {
            msg = 'Double KO';
            pause = 1.6;
        }
    }
    else if (!teamAlive(0))
        point(1, 'wipes out the other team!');
    else if (!teamAlive(1))
        point(0, 'wipes out the other team!');
}
