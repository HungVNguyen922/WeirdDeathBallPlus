# V19 — Attribute-driven production AI evolution

V19 replaces V18's aggregate-only generation ranking with same-seed, incumbent-relative attribute selection. It continues to use the production AI controller and its existing movement, grapple, special, shot, physics, and safety executors.

## What changed

- **Paired production reference:** Every generation evaluates unmodified production against the current incumbent on the exact same candidate seeds, mirrored sides, and deterministic loadouts. Candidate performance is compared against this reference rather than interpreted as an isolated raw fitness value.
- **Attribute deltas:** Candidate reports expose competitive, offense, defense, traversal, and special-use deltas. Role islands are selected using their corresponding measured attribute delta plus relative native performance.
- **Accountable mutations:** Offspring record their parent ID, trust status, and the numeric genes changed from the parent. This makes it possible to connect a performance delta to the actual mutation lineage.
- **Validation-gated archives:** Unvalidated specialists are not written to trusted specialist archives and are not loaded into the historical league. A specialist is persisted only when it is the candidate that passes independent incumbent holdout.
- **Provisional exploration:** When a generation produces no accepted champion, the population can still explore through provisional one-generation lineages. Those lineages are explicitly marked and cannot become trusted archives or league opponents.
- **Reduced redundant work:** The fixed production self-play benchmark is cached for the process. Incumbent-vs-production benchmarks are rerun only when the accepted incumbent changes. The historical league is restricted to the three strongest relative candidates, with smaller default league panels.
- **Separate artifacts:** V19 uses `production-v19-*` reports/checkpoints/evaluations and does not overwrite V18 data.

## Recommended initial run

Start with a short diagnostic run before committing to a long evolution:

```powershell
node js/training/evolve-production.js --population=8 --generations=2 --episodes=4 --maxTicks=3600 --workers=6 --screenEpisodes=1 --finalists=0.5 --league=2 --leagueSeeds=2 --leagueTicks=1200 --holdoutSeeds=4 --baselineSeeds=4 --resume=false
```

If the report shows non-zero attribute deltas and candidates whose behavior influence is measurable, continue with:

```powershell
node js/training/evolve-production.js --population=16 --generations=15 --episodes=8 --maxTicks=7200 --workers=6 --screenEpisodes=1 --finalists=0.375 --league=4 --leagueSeeds=2 --leagueTicks=1800 --holdoutSeeds=8 --baselineSeeds=4
```

The default output paths are:

- `js/training/production-v19-progress.json`
- `js/training/production-v19-checkpoints/`
- `js/training/production-v19-behavior/`
- `js/training/production-v19-evaluations/latest.json`

To start a separate experiment, provide distinct `--out`, `--checkpoints`, and `--behaviorDir` paths. V19 will not resume the V18 report or champion automatically; this is intentional because the fitness definition changed.

## How to interpret results

- `relativeFitness` is candidate native fitness minus the same-seed production reference, plus the weighted attribute delta.
- `attributeDeltas` reports competitive/offense/defense/traversal/special improvements relative to production on identical seeds.
- `mutationChanges` records changed numeric genes and their before/after values for each offspring.
- `lineageTrust: provisional-exploration` means the candidate may be explored but is not a trusted champion or specialist.
- `championAccepted: true` means the candidate passed the independent paired incumbent holdout gate. Training fitness alone never promotes a champion.

A high planner-nudge count is not itself improvement. Promotion requires a positive independent holdout result against the incumbent.

## Validation tests

```powershell
node js/test/ai-v19-attribute-evolution-test.js
node js/test/ai-training-validation-test.js
node js/test/ai-v18-planner-canary-test.js
node js/test/ai-v18-specialist-composition-test.js
node js/test/ai-production-evolution-test.js
```
