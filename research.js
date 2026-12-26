// The research log for the neural network project. Run from the project root:
//   node research.js freeze          copy the game as it is now into research/v1 (done once)
//   node research.js exam            run the exams on the frozen copy and save results and replays
//   node research.js exam shots      run only the shot exam
//   node research.js note "text"     add a dated entry to the journal
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const ROOT = 'research', V1 = path.join(ROOT, 'v1'), GAME = path.join(V1, 'game'), JOURNAL = path.join(ROOT, 'journal.md');
const note = text => { fs.mkdirSync(ROOT, { recursive: true }); fs.appendFileSync(JOURNAL, `- ${new Date().toISOString()}  ${text}\n`); };
const [command, ...rest] = process.argv.slice(2);

if (command === 'note') { note(rest.join(' ')); console.log('added to ' + JOURNAL); }
else if (command === 'freeze') {
  if (fs.existsSync(GAME)) { console.log(GAME + ' already exists, and is never overwritten.'); process.exit(1); }
  const skip = /(^|[\\/])(v2-|production-v|js-backup|node_modules)|\.zip$/;
  fs.cpSync('js', path.join(GAME, 'js'), { recursive: true, filter: f => !skip.test(f) });
  fs.copyFileSync('index.html', path.join(GAME, 'index.html'));
  const files = {};
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else files[path.relative(GAME, f)] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16);
    }
  })(GAME);
  fs.writeFileSync(path.join(V1, 'manifest.json'), JSON.stringify({ frozen: new Date().toISOString(), files }, null, 1));
  note(`Froze research version v1 (${Object.keys(files).length} files).`);
  console.log(`Frozen ${Object.keys(files).length} files into ${GAME}`);
}
else if (command === 'exam') {
  const training = path.resolve(GAME, 'js/training');
  const { DeathBallEnvironment } = require(path.join(training, 'environment.js'));
  const { loadDrills, savedCount } = require(path.join(training, 'drills.js'));
  const box = {}; vm.createContext(box);
  vm.runInContext(fs.readFileSync(path.join(GAME, 'js/game/ai-evolved-profile.js'), 'utf8'), box);
  const champion = box.AI_EVOLVED_POLICY_PROFILE.genome;
  const loadout = { special0: 'warp', special20: 'dash', special1: 'warp', special21: 'dash' };
  // A match is fixed by its seed, sides and loadout in a fresh game, so that is all a replay needs to store.
  const play = m => {
    const env = new DeathBallEnvironment(), trace = crypto.createHash('sha256');
    env.resetDuel(m.seed, m.championSide === 0 ? champion : null, m.championSide === 1 ? champion : null, m.loadout);
    for (let t = 0; t < 3600 && !env.done; t++) {
      env.stepDuelPolicy();
      trace.update(env.sim.run('JSON.stringify([ball.x, ball.y, players.map(p => [p.x, p.y])])'));
    }
    return { score: env.score(), trace: trace.digest('hex').slice(0, 16) };
  };
  const out = path.join(V1, 'results', new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(out, { recursive: true });

  const match = { won: 0, lost: 0, drawn: 0, pointsFor: 0, pointsAgainst: 0 }, saved = {};
  const shotsOnly = rest[0] === 'shots';
  for (let i = 0; i < (shotsOnly ? 0 : 100); i++) {
    const side = i % 2, seed = 424201 + Math.floor(i / 2) * 7919;
    const m = { seed, championSide: side, loadout }, played = play(m);
    const a = played.score[side], b = played.score[1 - side];
    const result = a > b ? 'won' : b > a ? 'lost' : 'drawn';
    match[result]++; match.pointsFor += a; match.pointsAgainst += b;
    if (!saved[result]) { // keep the first of each kind, for the film
      saved[result] = true;
      const again = play(m);
      fs.writeFileSync(path.join(out, `replay-${result}.json`), JSON.stringify({ ...m, ...played, verified: again.trace === played.trace }));
      if (again.trace !== played.trace) console.log(`warning: the ${result} match did not replay exactly`);
    }
    if ((i + 1) % 20 === 0) console.log(`champion vs plain: ${i + 1} matches, won ${match.won}, lost ${match.lost}, drawn ${match.drawn}`);
  }
  // Save the match result straight away, so a problem in the shot exam cannot lose it.
  if (!shotsOnly) {
    fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ when: new Date().toISOString(), championVsPlain: match }, null, 1));
    note(`Exam: champion vs plain ${match.won}-${match.lost}-${match.drawn}.`);
  }
  const drills = loadDrills().all;
  // Shots recorded before lightning was redesigned saved its bolts differently. The recordings themselves are not changed.
  for (const d of drills) { const l = d.state.lightning; if (l && !l.strikes) d.state.lightning = { seq: l.seq, strikes: [] }; }
  const defense = { shots: drills.length, champion: savedCount(champion, drills), plain: savedCount(null, drills) };
  const summary = { when: new Date().toISOString(), ...(shotsOnly ? {} : { championVsPlain: match }), shotDefense: defense };
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1));
  note(`Shot exam: champion ${defense.champion}/${defense.shots}, plain ${defense.plain}/${defense.shots}.`);
  console.log(summary, '\nSaved in ' + out);
}
else console.log('usage: node research.js freeze | exam [shots] | note "text"');
