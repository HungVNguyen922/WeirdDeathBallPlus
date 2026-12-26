// ROGUELIKE BOSSES - phases and signature mechanics for the three act bosses (ROGUE_ACTS[i].boss, game/rogue.js), plus the STORM hazard that elites can roll as an affix.
// A boss def carries `phaseSet`: a key of ROGUE_PHASES. Each phase has `at` (the share of the stage goal YOU have scored when it kicks in), a `name` shown on screen and fn(boss, stage) that changes the fight.
// Phases are checked after every point (rogueBossOnPoint, from rogueOnPoint). Mechanics that run every tick (storm columns, puppet strings) live in rogueBossTick.
//   BLINK (act 1)         40%: her Explode comes back in 2 s and everything is ready.   75%: she is 15% faster, plays at full level, and a death ball joins her side.
//   THE PUPPETEER (act 2) 40%: far more death balls.   75%: faster, and every few seconds a string yanks YOU across the arena (telegraphed by a line, 0.8 s).
//   THE ARCHITECT (act 3) 30%: she condemns one half of the field: a countdown, and when it hits zero anyone still standing in that half is killed (one instant, not a lingering hazard; a dash's
//                         invulnerability, Awakened or a fresh respawn beat it). It picks the half you are standing in most of the time. 60%: faster, shorter countdowns. 85%: a death ball too.
const ROGUE_PHASES = {
    blink: [
        { at: 0.4, name: 'BLINK ENRAGED', fn(b) { b.explodeCd = 2; b.cd.explode = 0; b.cd.warp = 0; } },
        { at: 0.75, name: 'NO LIMITS', fn(b, s) { b.speedMul = (b.speedMul || 1) * 1.15; ai[1].lvl = 1; b.cd.explode = 0; b.cd.warp = 0; rogueSwarm(s, { first: 3, every: 11, max: 2, life: 16 }); } },
    ],
    puppeteer: [
        { at: 0.4, name: 'MORE STRINGS', fn(b, s) { rogueSwarm(s, { first: 2, every: 6, max: 6, life: 30 }); } },
        { at: 0.75, name: 'PULL THE STRINGS', fn(b) { b.speedMul = (b.speedMul || 1) * 1.12; rogue.strings = { every: 7, t: 3, warn: 0.8, arm: 0 }; } },
    ],
    architect: [
        { at: 0.3, name: 'CONDEMNED', fn() { rogue.storm = { every: 9, warn: 3, t: 3, zone: null }; } },
        { at: 0.6, name: 'OVERCLOCKED', fn(b) { b.speedMul = (b.speedMul || 1) * 1.1; rogue.storm.every = 7; rogue.storm.warn = 2.6; } },
        { at: 0.85, name: 'FINAL BLUEPRINT', fn(b, s) { rogue.storm.every = 5.5; rogue.storm.warn = 2.2; rogueSwarm(s, { first: 3, every: 12, max: 3, life: 20 }); } },
    ],
};
function rogueSwarm(s, sw) { // (re)start the death-ball swarm of the stage (campaignSwarmTick reads campaignStage().swarm)
    s.swarm = sw;
    campaign.swarmT = sw.first;
}
function rogueBossReset(s) { // a fight starts
    rogue.phaseDone = new Set();
    rogue.strings = null;
    rogue.storm = s.storm ? { every: s.storm.every, warn: s.storm.warn, t: s.storm.every * 0.6, zone: null } : null;
    if (s.phaseSet)
        for (const ph of ROGUE_PHASES[s.phaseSet])
            ph.done = false;
}
function rogueBossOnPoint() { // after every point
    const s = campaignStage(), set = ROGUE_PHASES[s.phaseSet];
    if (!set)
        return;
    set.forEach((ph, i) => {
        if (rogue.phaseDone.has(i) || score[0] < Math.ceil(s.goal * ph.at))
            return;
        rogue.phaseDone.add(i);
        campaignPop(ph.name, W / 2, 150, true);
        ph.fn(allPlayers[1], s);
    });
}
function rogueBossTick() {
    const me = allPlayers[0], boss = allPlayers[1], st = rogue.storm, sg = rogue.strings;
    if (st) { // CONDEMNED: one half of the field is marked, a countdown runs, and whoever is still in it at zero dies
        const z = st.zone;
        if (!z) {
            if ((st.t -= DT) <= 0) {
                const half = me.x < NETX ? 0 : 1;
                st.zone = { side: Math.random() < 0.65 ? half : 1 - half, t: st.warn, warn: st.warn, hit: 0 };
                campaignPop('LEAVE THIS SIDE', me.x, me.y - 50, true);
            }
        } else if (z.hit > 0) {
            if ((z.hit -= DT) <= 0) {
                st.zone = null;
                st.t = st.every;
            }
        } else if ((z.t -= DT) <= 0) {
            z.hit = 0.35;                              // the strike: one instant (this tick)
            const inside = z.side === 0 ? me.x < NETX : me.x >= NETX;
            if (me.alive && inside && !(me.invT > 0) && !(me.awakeT > 0))
                campaignKill(me);
        }
    }
    if (sg) { // PULL THE STRINGS: a line from her to you, then a hard yank towards her side
        if (sg.arm > 0) {
            sg.arm -= DT;
            if (sg.arm <= 0 && me.alive && boss.alive && !(me.invT > 0)) {
                me.vx += Math.sign(boss.x - me.x || 1) * 650;
                me.vy -= 220;
                campaignPop('YANKED', me.x, me.y - 40, true);
            }
        } else if ((sg.t -= DT) <= 0) {
            sg.t = sg.every;
            sg.arm = sg.warn;
        }
    }
}
