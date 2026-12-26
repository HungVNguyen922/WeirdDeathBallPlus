// The neural network's link to the frozen game (research/v1). Run from the project root:
//   node nn.js collect [matches]        record what the champion sees and presses
//   node nn.js practice <model.json> [matches]   the network plays; the champion says what it would have pressed
//   node nn.js exam <model.json>        play the network against the plain AI and the champion
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const GAME = path.resolve('research/v1/game'), DATA = 'research/nn/data';
const KEYS = ['l', 'r', 'up', 'dn', 'z', 'x', 'sp', 'sp2'], EVERY = 2, TICKS = 3600;
const LOADOUT = { special0: 'warp', special20: 'dash', special1: 'warp', special21: 'dash' };

// Runs inside the game. Everything is mirrored so the player's own goal is always on the left.
const LOOK = `var __look = id => {
  const me = players.find(p => p.id === id), op = players.find(p => p !== me), left = aiLeft(me.team), s = left ? 1 : -1;
  const X = x => (left ? x : W - x) / W, o = [];
  for (const p of [me, op]) o.push(X(p.x), p.y / H, s * p.vx / 700, p.vy / 700, +!!p.ground, +!!p.alive, Math.min(p.stunT || 0, 2),
    (p.gCharge || 0) / GRAPPLE_MAX, +!!p.rope, p.rope ? s * (p.rope.x - p.x) / 500 : 0, p.rope ? (p.rope.y - p.y) / 500 : 0, +!!p.onBall,
    (p.cd.dash || 0) / 4, (p.cd.dash2 || 0) / 4, (p.cd.warp || 0) / 4, +!!p.warp, p.warp ? s * (p.warp.x - p.x) / 500 : 0, p.warp ? (p.warp.y - p.y) / 500 : 0);
  o.push(X(ball.x), ball.y / H, s * ball.vx / 1000, ball.vy / 1000);
  for (const p of [me, op]) o.push(s * (ball.x - p.x) / 500, (ball.y - p.y) / 500);
  return JSON.stringify([o, pause > 0]);
};`;

function setup() {
  const { DeathBallEnvironment } = require(path.join(GAME, 'js/training/environment.js'));
  const box = {}; vm.createContext(box);
  vm.runInContext(fs.readFileSync(path.join(GAME, 'js/game/ai-evolved-profile.js'), 'utf8'), box);
  return { DeathBallEnvironment, champion: JSON.parse(JSON.stringify(box.AI_EVOLVED_POLICY_PROFILE.genome)) };
}
const look = (env, id) => JSON.parse(env.sim.run(`__look(${id})`));
const keysOf = (env, id) => JSON.parse(env.sim.run(`{const p = players.find(q => q.id === ${id}), flip = !aiLeft(p.team); JSON.stringify(${JSON.stringify(KEYS)}.map(k => +!!p.keys[flip && k === 'l' ? 'r' : flip && k === 'r' ? 'l' : k]))}`));

function collect({ matches }) {
  const { DeathBallEnvironment, champion } = setup();
  const rows = [];
  for (const i of matches) {
    const env = new DeathBallEnvironment();
    const mirrorMatch = i % 2 === 0, seat = (i >> 1) % 2; // half champion against itself, half against the plain AI
    env.resetDuel(1000003 + i * 7919, mirrorMatch || seat === 0 ? champion : null, mirrorMatch || seat === 1 ? champion : null, LOADOUT);
    env.sim.run(LOOK);
    const seats = mirrorMatch ? [0, 1] : [seat];
    for (let t = 0; t < TICKS && !env.done; t++) {
      const seen = t % EVERY === 0 ? seats.map(id => look(env, id)) : null;
      env.stepDuelPolicy();
      if (seen) seats.forEach((id, n) => { const [o, paused] = seen[n]; if (!paused) rows.push(...o, ...keysOf(env, id), i); });
    }
    parentPort.postMessage({ progress: 1 });
  }
  parentPort.postMessage({ done: Float32Array.from(rows) });
}

function network(file) {
  const model = JSON.parse(fs.readFileSync(file, 'utf8'));
  return input => {
    let x = input;
    model.layers.forEach(({ w, b }, n) => {
      const out = b.slice();
      for (let i = 0; i < x.length; i++) { const v = x[i]; if (v) { const row = w[i]; for (let j = 0; j < out.length; j++) out[j] += v * row[j]; } }
      x = n < model.layers.length - 1 ? out.map(v => Math.max(0, v)) : out.map(v => 1 / (1 + Math.exp(-v)));
    });
    return x;
  };
}

// Sets the network's keys, rolling dice from its probabilities (the same way in practice and in exams).
const act = (env, seat, press) => env.sim.run(`{const p = players.find(q => q.id === ${seat}), flip = !aiLeft(p.team); p.keys = noKeys(); ${JSON.stringify(press)}.forEach((on, n) => { const k = ${JSON.stringify(KEYS)}[n]; if (on) p.keys[flip && k === 'l' ? 'r' : flip && k === 'r' ? 'l' : k] = true; });}`);

function practice({ matches, model, round }) {
  const { DeathBallEnvironment, champion } = setup(), think = network(model), rows = [];
  for (const i of matches) {
    const env = new DeathBallEnvironment(), seat = i % 2, seed = 5000011 + round * 1000003 + i * 7919, vsChampion = (i >> 1) % 2 === 0;
    // The champion's genes sit in the network's seat so it can advise; its keys are replaced before anything moves.
    env.resetDuel(seed, seat === 0 || vsChampion ? champion : null, seat === 1 || vsChampion ? champion : null, LOADOUT);
    env.sim.run(LOOK + `ai[${seat}].on = false;`);
    let random = seed % 2147483646 + 1, press = KEYS.map(() => false);
    for (let t = 0; t < TICKS && !env.done; t++) {
      const seen = t % EVERY === 0 ? look(env, seat) : null;
      env.sim.run(`if (pause <= 0) aiDrive(${seat});`); // the champion thinks every frame, as it does in a real match
      if (seen) {
        if (!seen[1]) rows.push(...seen[0], ...keysOf(env, seat), round * 100000 + i);
        press = think(seen[0]).map(p => (random = random * 16807 % 2147483647) / 2147483647 < p);
      }
      act(env, seat, press);
      env.stepDuelPolicy();
    }
    parentPort.postMessage({ progress: 1 });
  }
  parentPort.postMessage({ done: Float32Array.from(rows) });
}

function exam({ matches, model }) {
  const { DeathBallEnvironment, champion } = setup(), think = network(model), results = [];
  for (const { i, against } of matches) {
    const env = new DeathBallEnvironment(), seat = i % 2, seed = 900000011 + (i >> 1) * 7919, rival = against === 'champion' ? champion : null;
    env.resetDuel(seed, seat === 1 ? rival : null, seat === 0 ? rival : null, LOADOUT);
    env.sim.run(LOOK + `ai[${seat}].on = false;`);
    let random = seed % 2147483646 + 1; // seeded, so every exam match can be replayed
    for (let t = 0; t < TICKS && !env.done; t++) {
      if (t % EVERY === 0) {
        const press = think(look(env, seat)[0]).map(p => (random = random * 16807 % 2147483647) / 2147483647 < p);
        act(env, seat, press);
      }
      env.stepDuelPolicy();
    }
    const score = env.score();
    results.push({ against, mine: score[seat], theirs: score[1 - seat] });
    parentPort.postMessage({ progress: 1 });
  }
  parentPort.postMessage({ done: results });
}

if (!isMainThread) ({ collect, practice, exam })[workerData.job](workerData);
else {
  const [command, arg] = process.argv.slice(2);
  if (!fs.existsSync(GAME)) { console.log('No frozen game found. Run "node research.js freeze" first.'); process.exit(1); }
  const workers = Math.max(1, Math.min(10, os.cpus().length - 2));
  const spread = (job, items, extra) => {
    let done = 0;
    return Promise.all(Array.from({ length: Math.min(workers, items.length) }, (_, w) => new Promise((resolve, reject) => {
      const worker = new Worker(__filename, { workerData: { job, matches: items.filter((_, i) => i % Math.min(workers, items.length) === w), ...extra } });
      worker.on('error', reject);
      worker.on('message', m => {
        if (m.done) return resolve(m.done);
        if (++done % 20 === 0 || done === items.length) console.log(`${done}/${items.length} matches`);
      });
    })));
  };
  (async () => {
    if (command === 'collect') {
      const count = Number(arg) || 400;
      const parts = await spread('collect', Array.from({ length: count }, (_, i) => i));
      fs.mkdirSync(DATA, { recursive: true });
      fs.writeFileSync(path.join(DATA, 'champion.bin'), Buffer.concat(parts.map(p => Buffer.from(p.buffer))));
      const width = 44 + KEYS.length + 1, moments = parts.reduce((n, p) => n + p.length, 0) / width;
      fs.writeFileSync(path.join(DATA, 'info.json'), JSON.stringify({ width, inputs: width - 9, keys: KEYS, matches: count, moments, when: new Date().toISOString() }));
      console.log(`Recorded ${moments} moments from ${count} matches into ${DATA}`);
    } else if (command === 'practice' && arg && fs.existsSync(arg)) {
      const count = Number(process.argv[4]) || 200;
      let round = 1;
      while (fs.existsSync(path.join(DATA, `practice-${round}.bin`))) round++;
      const parts = await spread('practice', Array.from({ length: count }, (_, i) => i), { model: path.resolve(arg), round });
      fs.writeFileSync(path.join(DATA, `practice-${round}.bin`), Buffer.concat(parts.map(p => Buffer.from(p.buffer))));
      const moments = parts.reduce((n, p) => n + p.length, 0) / (44 + KEYS.length + 1);
      fs.appendFileSync('research/journal.md', `- ${new Date().toISOString()}  Practice round ${round}: ${path.basename(arg)} played ${count} matches, ${moments} corrected moments.\n`);
      console.log(`Practice round ${round}: ${moments} corrected moments. Now run: python imitate.py round${round}`);
    } else if (command === 'exam' && arg && fs.existsSync(arg)) {
      const items = ['plain', 'champion'].flatMap(against => Array.from({ length: 100 }, (_, i) => ({ i, against })));
      const all = (await spread('exam', items, { model: path.resolve(arg) })).flat(), summary = { model: path.basename(arg), when: new Date().toISOString() };
      for (const against of ['plain', 'champion']) {
        const r = all.filter(x => x.against === against);
        summary[against] = { won: r.filter(x => x.mine > x.theirs).length, lost: r.filter(x => x.mine < x.theirs).length, drawn: r.filter(x => x.mine === x.theirs).length,
          pointsFor: r.reduce((n, x) => n + x.mine, 0), pointsAgainst: r.reduce((n, x) => n + x.theirs, 0) };
      }
      fs.mkdirSync('research/v1/results', { recursive: true });
      fs.writeFileSync(`research/v1/results/nn-${summary.model.replace('.json', '')}-${Date.now()}.json`, JSON.stringify(summary, null, 1));
      const line = a => `${a} ${summary[a].won}-${summary[a].lost}-${summary[a].drawn} (points ${summary[a].pointsFor}-${summary[a].pointsAgainst})`;
      fs.appendFileSync('research/journal.md', `- ${summary.when}  Network ${summary.model}: vs ${line('plain')}, vs ${line('champion')}.\n`);
      console.log(summary);
    } else console.log('usage: node nn.js collect [matches] | practice <model.json> [matches] | exam <model.json>');
  })();
}
