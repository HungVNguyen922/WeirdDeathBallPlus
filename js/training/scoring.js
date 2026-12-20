'use strict';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// One policy-relative score for one mirrored episode. `score` must already be
// oriented as [policy, opponent], which DeathBallEnvironment.observeFor provides.
function nativeRowValue(row) {
  const m = row.metrics || {};
  if (!Array.isArray(row.score) || row.score.length < 2 || !row.score.every(Number.isFinite)) {
    throw new Error(`Invalid policy-relative score for seed ${row.seed}, side ${row.policySide}`);
  }
  const diff = row.score[0] - row.score[1];
  const threat = Math.max(1, Number(m.defensiveThreatTicks) || 0);
  const inactiveRatio = (Number(m.defensiveInactiveTicks) || 0) / threat;
  return diff * 120 + (diff > 0 ? 55 : diff === 0 ? 0 : -55)
    + (Number(m.kills) || 0) * 7 - (Number(m.deaths) || 0) * 7
    + Math.min(8, (Number(m.possessionTicks) || 0) / Math.max(1, Number(row.ticks) || 0) * 8)
    + Math.min(8, (Number(m.successfulInterceptions) || 0) * 1.6)
    + clamp(Number(m.ballInfluenceGain) || 0, -18, 30) * 1.65
    + clamp(Number(m.specialBallInfluenceGain) || 0, -8, 12) * .65
    + Math.min(9, (Number(m.defensiveSaves) || 0) * 2.25)
    + Math.min(5, (Number(m.attackingBallProgressTicks) || 0) / 180)
    + Math.min(3, (Number(m.specialUsefulActivations) || 0) * .45)
    + Math.min(2, (Number(m.ballApproachGain) || 0) / 500)
    + Math.min(8, (Number(m.attributedGoalsFor) || 0) * 4)
    - Math.min(12, (Number(m.unattributedGoalsFor) || 0) * 6)
    - Math.min(18, (Number(m.uncontestedGoalsAgainst) || 0) * 9)
    - Math.min(8, inactiveRatio * 8);
}

// Rebuild paired seed scores from the two raw mirrored episodes. Never trust a
// pre-aggregated field when validating the holdout: it can hide missing sides.
function aggregatePairedEpisodes(episodes, expectedSeeds) {
  if (!Array.isArray(episodes) || !episodes.length) throw new Error('Scoring received no episodes');
  const bySeed = new Map();
  for (const row of episodes) {
    if (!Number.isFinite(Number(row.seed)) || ![0, 1].includes(row.policySide)) {
      throw new Error('Episode is missing a valid seed or policySide');
    }
    const key = String(row.seed);
    if (!bySeed.has(key)) bySeed.set(key, { seed: Number(row.seed), sides: {} });
    const group = bySeed.get(key);
    if (group.sides[row.policySide]) throw new Error(`Duplicate episode for seed ${key}, side ${row.policySide}`);
    const value = Number.isFinite(row.nativeValue) ? row.nativeValue : nativeRowValue(row);
    if (!Number.isFinite(value)) throw new Error(`Non-finite score for seed ${key}, side ${row.policySide}`);
    group.sides[row.policySide] = { value, score: row.score, ticks: row.ticks };
  }
  const results = [...bySeed.values()].sort((a, b) => a.seed - b.seed).map(group => {
    if (!group.sides[0] || !group.sides[1]) throw new Error(`Missing mirrored side for seed ${group.seed}`);
    return {
      seed: group.seed,
      side0: Number(group.sides[0].value.toFixed(6)),
      side1: Number(group.sides[1].value.toFixed(6)),
      side0Score: group.sides[0].score,
      side1Score: group.sides[1].score,
      pairedFitness: (group.sides[0].value + group.sides[1].value) / 2,
      ticks: [group.sides[0].ticks, group.sides[1].ticks]
    };
  });
  if (Number.isInteger(expectedSeeds) && results.length !== expectedSeeds) {
    throw new Error(`Expected ${expectedSeeds} paired seeds, received ${results.length}`);
  }
  const mean = results.reduce((sum, row) => sum + row.pairedFitness, 0) / results.length;
  return { nativeFitness: mean, pairedSeeds: results.length, seedResults: results };
}

function comparePairedResults(challenger, incumbent, tolerance = 1e-6) {
  const a = new Map(challenger.seedResults.map(x => [x.seed, x.pairedFitness]));
  const b = new Map(incumbent.seedResults.map(x => [x.seed, x.pairedFitness]));
  if (a.size !== b.size || [...a.keys()].some(seed => !b.has(seed))) {
    throw new Error('Challenger and incumbent holdout seed panels do not match');
  }
  const rows = [...a.keys()].sort((x, y) => x - y).map(seed => ({
    seed,
    challenger: Number(a.get(seed).toFixed(6)),
    incumbent: Number(b.get(seed).toFixed(6)),
    delta: Number((a.get(seed) - b.get(seed)).toFixed(6))
  }));
  const meanDelta = rows.reduce((sum, row) => sum + row.delta, 0) / rows.length;
  const deltaFromTotals = challenger.nativeFitness - incumbent.nativeFitness;
  if (Math.abs(meanDelta - deltaFromTotals) > tolerance) {
    throw new Error(`Holdout aggregate mismatch: paired=${meanDelta}, totals=${deltaFromTotals}`);
  }
  const variance = rows.reduce((sum, row) => sum + (row.delta - meanDelta) ** 2, 0) / Math.max(1, rows.length - 1);
  const standardError = Math.sqrt(variance / rows.length);
  return {
    delta: deltaFromTotals,
    pairedMeanDelta: meanDelta,
    pairedStandardError: standardError,
    positiveSeeds: rows.filter(row => row.delta > 1e-9).length,
    negativeSeeds: rows.filter(row => row.delta < -1e-9).length,
    tiedSeeds: rows.filter(row => Math.abs(row.delta) <= 1e-9).length,
    pairedSeeds: rows.length,
    seedResults: rows
  };
}

module.exports = { nativeRowValue, aggregatePairedEpisodes, comparePairedResults };
