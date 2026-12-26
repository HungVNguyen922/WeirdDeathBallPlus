const assert = require('assert');
const { Worker } = require('worker_threads');
const { blankProductionGenome } = require('../training/policy');
const worker = new Worker(require.resolve('../training/evaluate-worker'), { workerData: { maxTicks: 120 } });
worker.once('message', result => {
  try {
    if (result.error) throw new Error(result.error);
    assert.strictEqual(result.episodes.length, 2, 'native evaluation should include both sides');
    assert.strictEqual(result.leagueEpisodes.length, 4, 'one league opponent x two league seeds x two mirrored sides');
    assert.strictEqual(new Set(result.leagueEpisodes.map(x => x.seed)).size, 2, 'league seeds must be independent');
    assert.deepStrictEqual(result.leagueEpisodes.map(x => x.policySide).sort(), [0,0,1,1]);
    assert(Number.isFinite(result.leagueFitness));
    process.stdout.write('V17 league worker multi-seed mirrored evaluation test passed.\n');
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { worker.terminate(); }
});
worker.once('error', error => { console.error(error); process.exitCode = 1; });
worker.postMessage({
  id: 'league-smoke', genome: blankProductionGenome(), incumbentGenome: null,
  seeds: [12345], league: [{ generation: 0, genome: blankProductionGenome(), source: 'test' }],
  leagueMaxTicks: 120, leagueSeedBase: 700001, leagueSeeds: 2, captureTrace: false
});
