// Repeatable headless AI-vs-AI match runner.
// Usage: node js/test/ai-vs-ai-batch.js [--matches=2] [--maxTicks=36000] [--pairs=mine-arrow,dash-bat]
// Runs paired seeds with synergy bonuses enabled (1) and disabled (0), keeping
// physics, AI level, loadouts, and initial RNG seeds identical.
const fs = require('fs');
const path = require('path');
const { loadSim } = require('../server/sim-node.js');

const DEFAULT_PAIRS = {
    'mine-arrow': ['mines', 'arrow'],
    'hopper-bat': ['hopper', 'bat'],
    'warp-bat': ['warp', 'bat'],
    'portal-bat': ['portal', 'bat'],
    'dash-bat': ['dash', 'bat'],
    'plinko-arrow': ['plinko', 'arrow']
};
const args = Object.fromEntries(process.argv.slice(2).map(s => {
    const m = s.replace(/^--/, '').split('=');
    return [m[0], m.slice(1).join('=') || 'true'];
}));
const MATCHES = Math.max(1, Math.min(100, Number(args.matches) || 1));
const MAX_TICKS = Math.max(1200, Math.min(240000, Number(args.maxTicks) || 4800));
const pairNames = args.pairs ? args.pairs.split(',').filter(Boolean) : ['mine-arrow'];
const pairs = pairNames.map(name => {
    if (!DEFAULT_PAIRS[name]) throw new Error(`Unknown pair '${name}'. Available: ${Object.keys(DEFAULT_PAIRS).join(', ')}`);
    return { name, specials: DEFAULT_PAIRS[name] };
});
const SEED_BASE = Number(args.seed) || 73129;
const CONDITIONS = [{ label: 'synergy-on', scale: 1 }, { label: 'synergy-off', scale: 0 }];
const MIRRORS = args.mirrors === 'true' ? [false, true] : [false];

function seeded(seed) {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
function jsonInSim(sim, expression) {
    const raw = sim.run(`JSON.stringify(${expression})`);
    return raw ? JSON.parse(raw) : null;
}
function runMatch(pair, condition, seed, mirror) {
    const sim = loadSim();
    sim.run(`Math.random = (() => { let s = ${seed >>> 0}; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })()`);
    sim.run('setTeamSize(1)');
    sim.run('setTwoSpecials(true)');
    sim.run('setPickMode(false)');
    sim.run('setAILevel(10)');
    sim.run('setContinuousMode(false)');
    sim.run('ai[0].on = true; ai[1].on = true');
    sim.run(`setAISynergyBonusScale(${condition.scale})`);

    const [a, b] = pair.specials;
    const left = mirror ? [b, a] : [a, b];
    const right = mirror ? [a, b] : [b, a];
    // Assign fixed two-special loadouts. AI round-reset logic can randomly
    // repick specials when pick mode is free, so reassert the loadout each tick.
    const assign = `players[0].special='${left[0]}'; players[0].special2='${left[1]}'; players[1].special='${right[0]}'; players[1].special2='${right[1]}'`;
    sim.run(assign);
    sim.run(`
        const __batchMetrics = { players: Array.from({length:4}, (_, player) => ({ player, equipped:[], aliveTicks:0, onBallTicks:0, ropeTicks:0, pendingHookTicks:0, activeCastTicks:0, stationaryTicks:0, intentTicks:{}, selectedActionTicks:{}, synergyCandidateTicks:{}, selectedSynergyTicks:{}, specialUses:{} })), teams:[{possessionTicks:0},{possessionTicks:0}], freeBallTicks:0, ballSpeedSum:0, ballSpeedSamples:0, maxBallSpeed:0 };
        const __batchPrevCooldowns = {};
        function __batchStep() {
            ${assign};
            update();
            ${assign}; // round-reset AI randomization must not leak into the fixed experimental loadout
            for (const p of players) {
                const m = __batchMetrics.players[p.id], A = ai[p.id];
                if (!m) continue;
                m.equipped = p.slots().map(slot => slot[1]);
                if (p.alive) m.aliveTicks++;
                if (p.onBall) { m.onBallTicks++; __batchMetrics.teams[p.team].possessionTicks++; }
                if (p.rope) m.ropeTicks++;
                if (p.pending) m.pendingHookTicks++;
                if (p.casts && p.casts.length) m.activeCastTicks++;
                if (Math.hypot(p.vx || 0, p.vy || 0) < 8 && !p.rope && !p.pending) m.stationaryTicks++;
                const intent = A.tactical && A.tactical.intent || 'unknown';
                m.intentTicks[intent] = (m.intentTicks[intent] || 0) + 1;
                const action = A.tactical && A.tactical.selectedAction;
                if (action) { const key = (action.kind || 'unknown') + ':' + (action.id || 'none'); m.selectedActionTicks[key] = (m.selectedActionTicks[key] || 0) + 1; if (action.synergy && action.synergy.id) m.selectedSynergyTicks[action.synergy.id] = (m.selectedSynergyTicks[action.synergy.id] || 0) + 1; }
                for (const synergy of A.tactical && A.tactical.synergies || []) m.synergyCandidateTicks[synergy.id] = (m.synergyCandidateTicks[synergy.id] || 0) + 1;
                const prev = __batchPrevCooldowns[p.id] || (__batchPrevCooldowns[p.id] = {});
                for (const id of m.equipped) {
                    const profile = AI_SPECIAL_EXECUTION_PROFILES[id], keys = profile && profile.cooldown && profile.cooldown.length ? profile.cooldown : [id];
                    let advanced = false;
                    for (const key of keys) { const value = p.cd && p.cd[key]; if (Number.isFinite(value) && value > (prev[key] || 0) + 0.001) advanced = true; if (Number.isFinite(value)) prev[key] = value; }
                    if (advanced) m.specialUses[id] = (m.specialUses[id] || 0) + 1;
                }
            }
            if (!players.some(p => p.onBall)) __batchMetrics.freeBallTicks++;
            const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
            __batchMetrics.ballSpeedSum += speed; __batchMetrics.ballSpeedSamples++;
            if (speed > __batchMetrics.maxBallSpeed) __batchMetrics.maxBallSpeed = speed;
            return over;
        }
    `);

    let ticks = 0, winner = null;
    let pointsSeen = [0, 0];
    for (; ticks < MAX_TICKS; ticks++) {
        const finished = sim.run('__batchStep()');
        const s = sim.run('score');
        if (s[0] + s[1] > pointsSeen[0] + pointsSeen[1]) pointsSeen = [s[0], s[1]];
        if (finished) {
            winner = s[0] === s[1] ? null : (s[0] > s[1] ? 0 : 1);
            ticks++;
            break;
        }
    }
    const score = jsonInSim(sim, 'score');
    const telemetry = jsonInSim(sim, 'aiSynergyTelemetrySnapshot()');
    const aiStats = jsonInSim(sim, 'aiStats');
    const behavior = jsonInSim(sim, '__batchMetrics');
    behavior.meanBallSpeed = behavior.ballSpeedSamples ? Number((behavior.ballSpeedSum / behavior.ballSpeedSamples).toFixed(2)) : 0;
    behavior.maxBallSpeed = Number(behavior.maxBallSpeed.toFixed(2));
    const result = {
        pair: pair.name, specials: pair.specials, condition: condition.label, bonusScale: condition.scale,
        seed, mirror, ticks, capped: winner === null && ticks >= MAX_TICKS,
        winner, score, pointsSeen, telemetry, aiStats, behavior
    };
    return result;
}

const results = [];
let runIndex = 0;
for (const pair of pairs) {
    for (let m = 0; m < MATCHES; m++) {
        const seed = (SEED_BASE + (runIndex + 1) * 104729) >>> 0;
        // Each paired A/B comparison uses the same seed and side assignment.
        for (const mirror of MIRRORS) {
            for (const condition of CONDITIONS) {
                const r = runMatch(pair, condition, seed, mirror);
                results.push(r);
                const side = mirror ? 'mirrored' : 'original';
                console.log(`${pair.name.padEnd(13)} ${condition.label.padEnd(11)} ${side.padEnd(8)} seed=${seed} ticks=${r.ticks} score=${r.score.join('-')} winner=${r.winner === null ? (r.capped ? 'cap' : 'tie') : r.winner === 0 ? 'left' : 'right'} synergy-shifts=${r.telemetry?.totals?.changedDecision ?? 0} selected=${r.telemetry?.totals?.selected ?? 0} started=${r.telemetry?.totals?.started ?? 0} effects=${r.telemetry?.totals?.effectConfirmed ?? 0} followups=${r.telemetry?.totals?.followupStarted ?? 0} completed=${r.telemetry?.totals?.completed ?? 0}`);
            }
        }
        runIndex++;
    }
}

function summarize(rows) {
    const out = {};
    for (const r of rows) {
        const k = `${r.pair}/${r.condition}`;
        const s = out[k] || (out[k] = { matches: 0, capped: 0, leftWins: 0, rightWins: 0, ties: 0, pointsForLeft: 0, pointsForRight: 0, ticks: 0, changedDecision: 0, selected: 0, started: 0, effectConfirmed: 0, followupStarted: 0, followupEffectConfirmed: 0, completed: 0, aborted: 0, followupInterrupted: 0 });
        s.matches++; s.capped += r.capped ? 1 : 0;
        if (r.winner === 0) s.leftWins++; else if (r.winner === 1) s.rightWins++; else if (!r.capped) s.ties++;
        s.pointsForLeft += r.score[0]; s.pointsForRight += r.score[1]; s.ticks += r.ticks;
        for (const key of ['changedDecision', 'selected', 'started', 'effectConfirmed', 'followupStarted', 'followupEffectConfirmed', 'completed', 'aborted', 'followupInterrupted'])
            s[key] += r.telemetry?.totals?.[key] || 0;
    }
    for (const s of Object.values(out)) s.meanTicks = Math.round(s.ticks / s.matches);
    return out;
}
const report = {
    version: 1, generatedAt: new Date().toISOString(), matchesPerPair: MATCHES, maxTicks: MAX_TICKS,
    methodology: 'Paired deterministic seeds; 1v1 level-10 AI; same two-special loadout; full synergy bonuses versus zero synergy bonuses; authoritative headless game simulation. Mirrored side assignment is included only when --mirrors=true.',
    pairs: pairs.map(p => ({ name: p.name, specials: p.specials })),
    summary: summarize(results), results
};
const outPath = path.resolve(process.cwd(), args.out || `ai-vs-ai-results-${Date.now()}.json`);
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(`\nWrote ${results.length} match records to ${outPath}`);
console.log('\nSUMMARY');
for (const [k, s] of Object.entries(report.summary))
    console.log(`${k.padEnd(25)} W(L/R/T)=${s.leftWins}/${s.rightWins}/${s.ties} points=${s.pointsForLeft}-${s.pointsForRight} changed=${s.changedDecision} selected=${s.selected} completed=${s.completed} aborted=${s.aborted} capped=${s.capped}`);
