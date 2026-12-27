// Tests for js/game/dungeon-quest.js: sigils, compass, room types, ambushes, forge / well / oracle, link puzzles and ghosts.  Run:  node js/test/dungeon-quest-test.js
const { loadSim } = require('../server/sim-node.js');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), R = c => sim.run(c), tick = n => { for (let i = 0; i < n; i++) R('update()'); };
const start = (n = 2, seed = 5) => { R('dungeonStop(true)'); R(`dungeonStart(${n}, ${seed})`); tick(200); };
// walk straight into a room that passes `pick`, ready to play
const enter = pick => { R(`(() => { dungeon.fade = null; dungeon.rw = null; dungeon.entry = 'L'; dungeon.pos = dungeon.cells.find(c => !c.gap && (${pick})); dgLoadRoom(); dungeon.introT = 0; players.forEach(p => { p.invT = 1e9; }); })()`); };
const keysOff = () => R('players.forEach(p => Object.assign(p.keys, noKeys()))');
const clear = () => { R('dungeon.ambushT = 0; dgClearRoom("minions")'); };

console.log('MAPS');
let bad = [];
for (let seed = 1; seed <= 300; seed++) {
    R(`dungeon.rs = ${seed}; dungeon.n = 2; dgGenMap(2)`);
    const why = R(`(() => { const d = dungeon, s = d.cells.filter(c => c.sigil);
        if (s.length !== 3) return 'sigils ' + s.length;
        for (const q of s) {
            if (!dgPath(d.start, c => c === q, c => c.kind === 'boss')) return 'sigil behind the boss';
            if (dgPath(d.start, c => c === q, c => c.kind === 'boss' || c.type === 'challenge')) return 'a way round the challenges';
        }
        return ''; })()`);
    if (why) bad.push(seed + ': ' + why);
}
check(!bad.length, '300 maps: three reachable sigils, each behind a challenge room ' + bad.slice(0, 3));
R('dungeon.n = 1; dgGenMap(1)');
check(!R('dungeon.cells.some(c => c.type === "link")'), 'a solo run has no link rooms');

console.log('SIGILS AND THE BOSS DOOR');
start();
R('dungeon.cells.find(c => c.sigil).seen = false');
const sealedNext = () => R(`(() => { dungeon.pos = dungeon.cells.find(c => !c.gap && c.kind !== 'boss' && Object.keys(DG_DIRS).some(d => dgNeighbour(c, d) === dungeon.boss)); dgOpenDoors(); return dungeon.sealed.length; })()`);
check(sealedNext() === 1, 'the boss door is sealed with no sigils');
for (let i = 1; i <= 3; i++) {
    enter('c.sigil && !c.claimed');
    const perks = R('players.map(p => Object.keys(p.perks).length).join()').split(',').map(Number);
    const hp = R('Math.min(...dungeon.minions.map(m => m.hpMax))');
    if (i > 1) check(hp >= 2 + i - 1, 'minions are tougher with ' + (i - 1) + ' sigils (min hp ' + hp + ')');
    clear();
    check(R('dungeon.sigils') === i && R('dungeon.rw.title') === 'SIGIL ' + i + ' OF 3', 'sigil ' + i + ' claimed');
    if (i === 2) check(sealedNext() === 0, 'two sigils open the boss door');
    if (i === 3) {
        const after = R('players.map(p => Object.keys(p.perks).length).join()').split(',').map(Number);
        check(after.every((n, k) => n - perks[k] >= 3), 'the third gives every player 3 perks: ' + perks + ' -> ' + after);
    }
}

console.log('COMPASS');
start(2, 11);
clear(); R('dungeon.rw = null');
check(R('dungeon.pos.cleared && !dungeon.pos.clueRead'), 'a cleared room has an unread clue');
const hold = (spot, n) => { for (let i = 0; i < n; i++) { R(`(() => { const s = ${spot}, p = players[0]; p.x = s.x; p.y = s.y; p.vx = p.vy = 0; p.keys.z = true; })()`); tick(1); } keysOff(); };
hold('dgClueSpot(dungeon.pos)', 10);
check(!R('dungeon.pos.clueRead'), 'a short touch does nothing');
hold('dgClueSpot(dungeon.pos)', 60);
check(R('dungeon.pos.clueRead && dungeon.pos.clue.label === "SIGIL" && dungeon.clueText.includes("SIGIL")'), 'holding grapple reads it: ' + R('dungeon.clueText'));
R('dungeon.sigils = 2; dgReadClue(dungeon.pos)');
check(R('dungeon.pos.clue.label') === 'BOSS', 'with two sigils it points to the boss');

console.log('CHALLENGE AND AMBUSH');
start(2, 3);
enter('c.type === "challenge"');
clear();
check(R('!dungeon.pos.cleared && dungeon.minions.length > 0'), 'a challenge room has a second wave');
clear();
check(R('dungeon.pos.cleared'), 'and clears after it');
R('dungeon.rw = null; dungeon.sigils = 2; dgAmbush()');
check(R('!dungeon.doorsOpen && dungeon.minions.length === 0'), 'an ambush in a conquered room seals the doors, with a warning first');
tick(Math.ceil(1.3 * 120));
check(R('dungeon.minions.length > 0 && !dungeon.doorsOpen'), 'then the ambushers arrive');
R('players.forEach(p => { p.invT = 1e9; })'); R('dgClearRoom("minions")');
check(R('dungeon.doorsOpen && dungeon.cleared && !dungeon.rw'), 'beating them reopens the doors, with no second reward');
R('dungeon.sigils = 0');
let hits = 0; for (let i = 0; i < 100; i++) { enter('c.cleared'); hits += R('dungeon.ambush') ? 1 : 0; }
check(hits === 0, 'no ambushes before the first sigil');
R('dungeon.sigils = 3'); R('dungeon.pos.kind = "room"');
for (let i = 0; i < 200; i++) { enter('c.cleared && c.kind === "room"'); hits += R('dungeon.ambush') ? 1 : 0; }
check(hits > 5 && hits < 90, 'some conquered rooms are ambushes with 3 sigils (' + hits + ' of 200)');

console.log('FORGE, WELL, ORACLE');
start(2, 8);
const use = type => { R('dungeon.sigils = 0'); enter(`c.type === "${type}"`); clear(); R('dungeon.rw = null'); };
use('well'); const l0 = R('dungeon.lives');
hold('dgFixture()', 60); check(R('dungeon.lives') === l0, 'the well is dry without a sigil');
R('dungeon.sigils = 1'); hold('dgFixture()', 60); hold('dgFixture()', 60);
check(R('dungeon.lives') === l0 + 1, 'one life per sigil');
use('forge'); R('dungeon.sigils = 1'); hold('dgFixture()', 60);
check(R('!!dungeon.rw && dungeon.rw.items[0].choice.forge'), 'the forge offers a choice');
const pk = R('Object.keys(players[0].perks).length');
tick(100); R('players[0].keys.z = true'); tick(2); keysOff(); tick(400);
check(R('!dungeon.rw') && R('Object.keys(players[0].perks).length') > pk, 'upgrade adds a perk and the screen closes');
use('oracle'); R('dungeon.sigils = 1'); hold('dgFixture()', 60);
check(R('dungeon.cells.some(c => c.sigil && c.known)'), 'the oracle marks a sigil room on the map');

console.log('LINK ROOMS AND GHOSTS');
const link = kind => { for (let s = 1; s < 60; s++) { start(2, s); enter('c.type === "link"'); if (R('dungeon.link && dungeon.link.kind') === kind) return true; } return false; };
const park = (i, s) => R(`(() => { const s = ${s}, p = players[${i}]; if (p.dgDown) { p.gx = s.x; p.gy = s.y; } else { p.x = s.x; p.y = s.y; p.vx = p.vy = 0; } })()`);
const solve = (a, b, n) => { for (let i = 0; i < n && R('!!dungeon.link'); i++) { park(0, a()); park(1, b()); R('players.forEach(p => p.invT = 1e9)'); tick(1); } };
check(link('twin'), 'a twin-plate room exists');
solve(() => 'dungeon.link.plates[0]', () => 'dungeon.link.plates[0]', 700);
check(R('!!dungeon.link && !dungeon.pos.cleared'), 'one plate is not enough');
solve(() => 'dungeon.link.plates[0]', () => 'dungeon.link.plates[1]', 700);
check(R('!dungeon.link && dungeon.pos.cleared'), 'both plates solve it');
check(link('rune'), 'a rune room exists');
R('players[1].dgDown = true; players[1].alive = false; players[1].dgCounted = true; dungeon.lives = 0; players[1].x = players[1].y = -5000; dgGhostAt(players[1], 300, 300)');
const gx = R('players[1].gx'); R('players[1].keys.r = true'); tick(30); keysOff();
check(R('players[1].gx') > gx + 30, 'a ghost can move');
solve(() => 'dungeon.link.runes[dungeon.link.i]', () => 'dungeon.link.plates[0]', 1500);
check(R('!dungeon.link && dungeon.pos.cleared'), 'a ghost holds the plate while the living player lights the runes');

console.log('SNAPSHOT');
start(2, 4); R('dungeon.sigils = 1; dgReadClue(dungeon.pos)');
const h1 = R('stateHash()'); R('__s = JSON.parse(JSON.stringify(saveState())); loadState(__s)');
check(R('dungeon.sigils === 1 && dungeon.pos === dgCell(dungeon.pos.x, dungeon.pos.y) && !!dungeon.pos.clue'), 'survives being sent online');
tick(120);
check(R('dungeon.on'), 'and keeps running');
R('dungeonStop(true)');
console.log(fails ? fails + ' FAILED' : 'ALL OK');
process.exit(fails ? 1 : 0);
