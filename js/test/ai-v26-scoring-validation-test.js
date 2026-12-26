'use strict';
const assert = require('assert');
const path = require('path');
const { Worker } = require('worker_threads');
const { nativeRowValue, aggregatePairedEpisodes, comparePairedResults } = require('../training/scoring');
const { blankProductionGenome } = require('../training/policy');

function row(seed, policySide, score, nativeValue) {
  return { seed, policySide, score, ticks: 100, nativeValue, metrics: {} };
}

async function evaluate(id, genome, seeds, maxTicks = 360) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, '../training/evaluate-worker.js'), { workerData: { maxTicks } });
    const finish = () => worker.terminate().catch(() => {});
    worker.once('error', error => { finish(); reject(error); });
    worker.once('message', message => {
      finish();
      if (message.error) reject(new Error(message.error));
      else resolve(message);
    });
    worker.postMessage({ id, genome, incumbentGenome: blankProductionGenome(), seeds, league: [], liveTraining: false });
  });
}

(async () => {
  const wins = nativeRowValue(row(1, 0, [1, 0]));
  const losses = nativeRowValue(row(1, 0, [0, 1]));
  assert(wins > losses, 'policy-relative score must reward a win over a loss');

  const paired = aggregatePairedEpisodes([row(10, 0, [1, 0], 12), row(10, 1, [0, 1], -4)], 1);
  assert.strictEqual(paired.pairedSeeds, 1);
  assert.strictEqual(paired.nativeFitness, 4);
  assert.throws(() => aggregatePairedEpisodes([row(10, 0, [1, 0], 12)], 1), /Missing mirrored side/);
  assert.throws(() => aggregatePairedEpisodes([row(10, 0, [1, 0], 12), row(10, 0, [1, 0], 12)], 1), /Duplicate episode/);

  const same = comparePairedResults(paired, paired);
  assert.strictEqual(same.delta, 0, 'identical paired evaluations must tie');

  const seeds = [17001, 17002];
  const neutral = blankProductionGenome();
  const a = await evaluate('identical-a', neutral, seeds);
  const b = await evaluate('identical-b', neutral, seeds);
  const actualA = aggregatePairedEpisodes(a.episodes, seeds.length);
  const actualB = aggregatePairedEpisodes(b.episodes, seeds.length);
  assert(Math.abs(actualA.nativeFitness - actualB.nativeFitness) < 1e-9, 'identical genomes must reproduce identical paired fitness');
  assert.strictEqual(actualA.pairedSeeds, seeds.length);

  const active = blankProductionGenome();
  active.intentBias.secure = 2.5;
  active.intentBias.defend = -2.5;
  active.specialBias.warp = 2.5;
  const influenced = await evaluate('active-policy', active, seeds);
  const influenceTicks = influenced.episodes.reduce((sum, episode) => sum + (Number(episode.metrics?.evolutionAdjustedTicks) || 0), 0);
  assert(influenceTicks > 0, 'non-neutral genome must demonstrably reach the tactical scorer');
  assert(influenced.episodes.every(episode => Number.isFinite(episode.nativeValue)), 'every episode must expose its raw score');
  assert(influenced.seedResults.length === seeds.length, 'worker must expose one paired diagnostic row per seed');

  console.log('V26 scoring validation passed: orientation, pair completeness, deterministic ties, and policy influence.');
})().catch(error => { console.error(error); process.exitCode = 1; });
