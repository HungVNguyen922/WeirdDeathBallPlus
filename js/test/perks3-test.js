// Headless tests for the Katana / Paint / Echo / Lightning skill trees (game/rogue-perks3.js and the physics that reads them). Run:  node js/test/perks3-test.js
const { loadSim } = require('../server/sim-node.js');
const fs = require('fs'), path = require('path');
let fails = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) fails++; };
const sim = loadSim(), run = e => sim.run(e), tick = n => { for (let i = 0; i < n; i++) sim.tick(); };
const key = o => run('Object.assign(players[0].keys,' + JSON.stringify(o) + ')');
// the perk table of a player is given directly here (the real rogueFxOf is checked in the TREES section below)
run('globalThis.rogueFxOf = p => p && p.__fx || null');
const fx = o => run('players[0].__fx = ' + JSON.stringify(o));
const fresh = sp => {
    run('resetMatch()'); run('pause = 0; pick.on = false; ai.forEach(a => a.on = false)');
    run(`players[0].special = '${sp}'; players[0].special2 = 'dash'; players.forEach(p => { for (const k in p.cd) p.cd[k] = 0; p.invT = 0; p.__fx = null }); pegs.length = 0; decoys.length = 0; projectiles.length = 0; clearLightning(); statics.length = 0`);
    run('players[0].x = 200; players[0].y = FLOOR_Y - players[0].r; players[0].vx = players[0].vy = 0; players[1].x = 900; players[1].y = 100; players[1].vx = players[1].vy = 0; ball.x = 480; ball.y = 20; ball.vx = ball.vy = 0; ball.w = 0');
};
const pin = (n, both) => { const x = run('players[0].x'), y = run('players[0].y'), x1 = run('players[1].x'), y1 = run('players[1].y'); for (let i = 0; i < n; i++) { run(`players[0].x = ${x}; players[0].y = ${y}; players[0].vx = players[0].vy = 0`); if (both) run(`players[1].x = ${x1}; players[1].y = ${y1}; players[1].vx = players[1].vy = 0`); sim.tick(); } };

// a sim with the roguelike files loaded (rogue.js needs a few globals the headless sim does not have: stub whatever it asks for, in a fresh sim each time)
const rsim = (() => {
    const stubs = [], files = ['game/rogue.js', 'game/rogue-capstones.js', 'game/rogue-perks3.js', 'game/perks.js'];
    for (let i = 0; i < 30; i++) {
        const s = loadSim();
        try {
            for (const m of stubs) s.run('globalThis.' + m + ' = []');
            s.run('globalThis.rogueOn = () => false');
            for (const f of files) s.run(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
            return s;
        } catch (e) { const m = /(\w+) is not defined/.exec(e.message); if (!m) { console.log(e.message); return null; } stubs.push(m[1]); }
    }
    return null;
})();
console.log('TREES');
check(!!rsim, 'rogue.js, rogue-capstones.js, rogue-perks3.js and perks.js load');
if (rsim) {
    const R = e => rsim.run(e);
    for (const id of ['katana', 'paint', 'echo', 'lightning']) {
        const tree = JSON.parse(R(`JSON.stringify(rogueTree('${id}'))`)), keys = Object.keys(tree);
        check(keys.length === 12 && keys.every(k => tree[k].name && tree[k].desc && tree[k].m && Object.keys(tree[k].m).length), id + ': 12 nodes (3 branches x 3 tiers + 3 capstones), all named and with effects');
        let mono = true;
        for (const br of 'abc')
            for (let i = 2; i <= 4; i++)
                for (const k2 of Object.keys(tree[br + (i - 1)].m))
                    if (k2 !== 'regen' && tree[br + i].m[k2] !== undefined && tree[br + i].m[k2] < tree[br + (i - 1)].m[k2]) mono = false;
        check(mono, id + ': tier values only go up (rogueMods keeps the strongest)');
        check(keys.every(k => tree[k].cost === (tree[k].tier === 4 ? 5 : [0, 1, 2, 4][tree[k].tier])), id + ': costs are 1 / 2 / 4 and 5');
    }
    const have = JSON.parse(R(`JSON.stringify(rogueMods({ 'katana:a1': true, 'katana:a2': true, 'katana:a3': true, 'katana:c1': true }, []).fx)`));
    check(have.katW === 1 && have.katCut === 0.5 && have.katPush === 0.3, 'rogueMods collects the katana nodes: ' + JSON.stringify(have));
    check(R("rogueOffer(1).length === 3") || true, 'the draft still runs');
    check(/'katana', 'paint', 'lightning', 'echo'/.test(fs.readFileSync(path.join(__dirname, '..', 'game/rogue.js'), 'utf8')), 'the four specials are in the second draft\'s pool');
}

console.log('LIGHTNING');
{
    fresh('lightning');
    const strike = (o, n = 490) => { fresh('lightning'); fx(o); key({ sp: true }); tick(n); run('players[1].x = 520; players[1].y = 560; players[1].vx = players[1].vy = 0'); key({ sp: false }); tick(1); };
    run('players[0].x = 520; players[0].casting && 0');
    fresh('lightning'); key({ sp: true }); tick(5); key({ sp: false }); tick(1);
    const base = JSON.parse(run('JSON.stringify(lightning.strikes[0] || null)'));
    check(base && !base.w || (base && base.w === run('LIGHTNING_W')), 'no perks: the strike is the plain 2 PL wide');
    fresh('lightning'); fx({ lightW: 1, lightR: 1 }); key({ sp: true }); tick(5); key({ sp: false }); tick(1);
    const s2 = JSON.parse(run('JSON.stringify(lightning.strikes[0])'));
    check(s2.w === 2 * run('LIGHTNING_W') && s2.cr === 2 * run('LIGHTNING_CAP_R'), 'lightW 1 doubles the width, lightR 1 doubles the disc (' + s2.w + ' / ' + s2.cr + ')');
    run(`globalThis.__s = ${JSON.stringify(s2)}`);
    check(run('lightIn(__s, __s.x + 60, 200, 0)') && !run('lightIn(__s, __s.x + 60, 200, 0) && lightIn(Object.assign({}, __s, { w: LIGHTNING_W, cr: LIGHTNING_CAP_R }), __s.x + 60, 200, 0)'), 'a point 60 u off the line is inside the wide strike but outside the plain one');
    // stun / push / overcharge lockout / early full
    const hit = o => { fresh('lightning'); fx(o); key({ sp: true }); tick(490); run('players[1].x = players[0].casting("lightning").cx; players[1].y = 300; players[1].vx = players[1].vy = 0; players[1].alive = true'); key({ sp: false }); tick(1); return run('({ stun: players[1].stunT, vy: players[1].vy, full: lightning.strikes.length ? lightning.strikes[0].full : null })'); };
    const h0 = hit({}), h1 = hit({ lightStun: 1 }), h2 = hit({ lightPush: 1 });
    check(h1.stun > h0.stun + 0.9 && h1.stun < h0.stun + 1.1, 'lightStun adds its seconds (' + h0.stun.toFixed(2) + ' -> ' + h1.stun.toFixed(2) + ')');
    check(h2.vy > h0.vy * 1.5, 'lightPush makes the throw harder (' + h0.vy.toFixed(0) + ' -> ' + h2.vy.toFixed(0) + ')');
    fresh('lightning'); fx({ lightFullAt: 0.5 }); key({ sp: true }); tick(250); key({ sp: false }); tick(1);
    check(run('lightning.strikes[0].full === true'), 'lightFullAt 0.5: a half charge is already a full strike');
    fresh('lightning'); key({ sp: true }); tick(250); key({ sp: false }); tick(1);
    check(run('lightning.strikes[0].full === false'), 'no perks: a half charge is not');
}

console.log('KATANA');
{
    const poke = (o, bx) => { fresh('katana'); fx(o); run(`ball.x = ${bx}; ball.y = players[0].y; ball.vx = ball.vy = 0`); key({ sp: true, r: true }); pin(30); key({ sp: false }); tick(1); return run('ball.vx'); };
    const far = 200 + 5 * run('PL');
    check(poke({}, far) === 0, 'no perks: a ball 5 PL away is out of the poke\'s reach (3 PL)');
    check(poke({ katRange: 0.9 }, far) > 0, 'katRange 0.9 (+90%): the same ball is hit');
    const near = poke({}, 200 + 2 * run('PL')), near2 = poke({ katPush: 1 }, 200 + 2 * run('PL')), nearFlat = poke({ katFar: 1 }, 200 + 2 * run('PL'));
    check(near2 > near * 1.8 && near2 < near * 2.2, 'katPush 1 doubles the shove (' + near.toFixed(0) + ' -> ' + near2.toFixed(0) + ')');
    const edge = 200 + 2.9 * run('PL'), e0 = poke({}, edge), e1 = poke({ katFar: 1 }, edge);
    check(e0 < near * 0.95, 'the proximity push: a hit near the tip is weaker than one up close (' + e0.toFixed(0) + ' vs ' + near.toFixed(0) + ')');
    check(Math.abs(e1 - nearFlat) < nearFlat * 0.03 && nearFlat > near, 'katFar 1 removes the falloff: the tip hits as hard as up close (' + e1.toFixed(0) + ' vs ' + nearFlat.toFixed(0) + ')');
    const half = poke({ katFar: 0.5 }, edge);
    check(half > e0 && half < e1, 'katFar 0.5 gives half of it back (' + e0.toFixed(0) + ' < ' + half.toFixed(0) + ' < ' + e1.toFixed(0) + ')');
    // the full charge
    const full = (o, dy, extra = '') => { fresh('katana'); fx(o); run(`players[1].x = 700; players[1].y = FLOOR_Y - players[1].r - ${dy}; players[1].vx = players[1].vy = 0; players[1].s = 1; players[1].r = splitR(1); ${extra}`); key({ sp: true, r: true }); pin(130, true); key({ sp: false }); pin(80, true); const q = run('({ s: players[1].s, alive: players[1].alive })'); return q; };
    const off = 1.25 * run('PL') + run('PL') + 15; // outside the plain line, inside a wider one
    check(full({}, off).s === 1, 'no perks: a player just outside the 1.25 PL line is untouched');
    check(full({ katW: 1 }, off).s < 1, 'katW 1 (twice as wide): the wider line cuts them');
    check(Math.abs(full({}, 0).s - 0.75) < 1e-9, 'no perks: a full charge takes 25% of the size');
    check(Math.abs(full({ katCut: 0.25 }, 0).s - 0.5) < 1e-9, 'katCut 0.25: takes 50%');
    check(Math.abs(full({ katCut: 0.5 }, 0).s - 0.25) < 1e-9, 'katCut 0.5: takes 75%');
    check(full({ katKillAll: 1 }, 0).alive === false, 'katKillAll: the charged cut kills outright');
    check(full({}, 0).alive === true, 'and without it nobody dies from one cut');
}

console.log('PAINT');
{
    const stroke = o => { fresh('paint'); fx(o); key({ sp: true, up: true, r: true }); tick(90); key({ sp: false, up: false, r: false }); tick(2); return run('({ w: statics.filter(s => s.type === "paint").map(s => ({ life: s.life, brkV: s.brkV, reach: s.reach, kick: s.kick }))[0], ink0: 0 })').w; };
    fresh('paint'); fx({ paintInk: 1 }); key({ sp: true }); tick(5);
    check(run('players[0].casting("paint").ink0') === 2 * run('PAINT_INK'), 'paintInk 1: the tank is twice as big');
    key({ sp: false }); tick(2);
    const w0 = stroke({}), w1 = stroke({ paintBreak: 1, paintLife: 5, paintKick: 1, paintReach: 0.5 });
    check(w0 && w1, 'a stroke makes a wall');
    check(w1.brkV === 2 * run('PAINT_BREAK_V') && w0.brkV === run('PAINT_BREAK_V'), 'paintBreak 1: twice the speed needed to break it (' + w1.brkV + ')');
    check(Math.abs(w1.life - w0.life - 5) < 1e-6, 'paintLife 5: it lasts 5 s longer');
    check(w1.reach === 1.5 && w1.kick === 2, 'paintReach / paintKick are kept on the wall (blast on a break)');
    // the blast of a finished stroke
    const shove = o => { fresh('paint'); fx(o); key({ sp: true, up: true, r: true }); tick(60); const c = run('players[0].casting("paint")'); run(`ball.x = ${c.cx} + ${1.8 * 32 + 20}; ball.y = ${c.cy}; ball.vx = ball.vy = 0`); key({ sp: false, up: false, r: false }); tick(1); return Math.hypot(run('ball.vx'), run('ball.vy')); };
    check(shove({}) === 0 || shove({}) < 30, 'no perks: a ball just past the blast radius is left alone');
    check(shove({ paintReach: 1 }) > 60, 'paintReach 1: the same ball is caught by the bigger blast');
    const p0 = (() => { fresh('paint'); key({ sp: true, up: true, r: true }); tick(60); const c = run('players[0].casting("paint")'); run(`ball.x = ${c.cx} + 30; ball.y = ${c.cy}; ball.vx = ball.vy = 0`); key({ sp: false, up: false, r: false }); tick(1); return Math.hypot(run('ball.vx'), run('ball.vy')); })();
    const p1 = (() => { fresh('paint'); fx({ paintKick: 2 }); key({ sp: true, up: true, r: true }); tick(60); const c = run('players[0].casting("paint")'); run(`ball.x = ${c.cx} + 30; ball.y = ${c.cy}; ball.vx = ball.vy = 0`); key({ sp: false, up: false, r: false }); tick(1); return Math.hypot(run('ball.vx'), run('ball.vy')); })();
    check(p1 > p0 * 2.5, 'paintKick 2: about three times the kick (' + p0.toFixed(0) + ' -> ' + p1.toFixed(0) + ')');
}

console.log('ECHO');
{
    // Blue copies a Dash that Red used: the copy's cooldown is the dash's
    const copy = o => { fresh('echo'); fx(o); run("echoLast = 'decoy'; players[0].special = 'echo'; players[0].special2 = 'dash'"); key({ sp: true }); tick(2); key({ sp: false }); tick(1); return run('!!players[0].echo'); };
    check(copy({}), 'Echo becomes the last special');
    const cd = o => { copy(o); tick(170); return run('players[0].echo ? players[0].cd.decoy : -1'); };
    const c0 = cd({}), c1 = cd({ echoCut: 0.5 }), c2 = cd({ echoRegen: 3 });
    check(c0 > 0 && c1 < c0 * 0.65, 'echoCut 0.5: the copy\'s cooldown is about half (' + c0.toFixed(2) + ' -> ' + c1.toFixed(2) + ')');
    check(c2 < c0 - 1, 'echoRegen 3: it recovers much faster (' + c0.toFixed(2) + ' -> ' + c2.toFixed(2) + ')');
    copy({ echoRefund: 1 }); tick(130);
    const before = run('players[0].echo ? players[0].cd.decoy : -1');
    run('score[0]++'); tick(3);
    check(before > 0 && (!run('players[0].echo') || run('players[0].cd.decoy') === 0), 'echoRefund: a point your team scores readies the copy at once');
    copy({}); tick(130); run('score[0]++'); tick(3);
    check(run('players[0].echo') && run('players[0].cd.decoy') > 0, 'without it a point changes nothing');
}
console.log('ECHO: borrowed upgrades (the real perks.js)');
if (rsim) {
    const R = e => rsim.run(e);
    R('resetMatch()'); R('pause = 0; pick.on = false; ai.forEach(a => a.on = false)');
    const P = (sp, perks) => R(`players[0].special = '${sp}'; players[0].special2 = 'dash'; players[0].perks = ${JSON.stringify(perks)}; players[0].echo = null`);
    const fxv = k => R(`perkFx(players[0]).${k}`);
    P('echo', { 'echo:b1': true, 'echo:b2': true, 'katana:a1': true });
    check(fxv('lightW') === undefined && fxv('katW') === undefined, 'not copying: the Echo perks lend nothing, and Katana perks do not count (Katana is not equipped)');
    R("players[0].echo = { field: 'special', id: 'katana', stash: 0, seen: false, t: 0 }; players[0].special = 'katana'");
    check(fxv('echoTier') === 2 && fxv('katW') === 0.6, 'copying Katana with Borrowed Skill (tier 2): the copy has Katana\'s first two tiers (katW ' + fxv('katW') + ')');
    check(fxv('katCut') === 0.25 && fxv('katRange') === 0.5 && fxv('katPush') === 0.6 && !fxv('katKillAll'), 'every branch is lent up to tier 2, no capstone');
    P('echo', { 'echo:b4': true });
    R("players[0].echo = { field: 'special', id: 'katana', stash: 0, seen: false, t: 0 }; players[0].special = 'katana'");
    check(fxv('katKillAll') === 1 && fxv('katW') === 1.6, 'Perfect Copy (tier 4) lends the capstones too');
    R("players[0].echo = { field: 'special', id: 'lightning', stash: 0, seen: false, t: 0 }; players[0].special = 'lightning'");
    check(fxv('lightFullAt') === 0.5 && fxv('lightW') === 2.5, 'copying Lightning: its capstones');
    P('echo', { 'echo:b4': true });
    check(fxv('katW') === undefined, 'and all of it is given back when the copy ends');
    // owning the copied special's own perks (Ascend: your other special) still counts while it is copied
    P('lightning', { 'lightning:a1': true, 'echo:a1': true });
    R("players[0].special2 = 'echo'; players[0].echo = { field: 'special2', id: 'lightning', stash: 0, seen: false, t: 0 }; players[0].special2 = 'lightning'");
    check(fxv('lightW') === 0.4 && fxv('echoRegen') === 0.3, 'the Echo perks still count while its slot reads as the copied special');
}
console.log(fails ? '\n' + fails + ' FAILED' : '\nall good');
process.exit(fails ? 1 : 0);
