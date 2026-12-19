# V18 Behavioral Planner

V18 extends the existing production AI rather than replacing its physics or action executors. The live planner is loaded after `ai-tactical.js` and is used by both the browser and the authoritative host worker.

## What evolution controls now

- **Objective ranking:** learned objective bias and contextual weights are added directly to the live tactical candidate scores. The planner records both the old evolution nudge and the new planner nudge.
- **Mobility action selection:** the existing physics-backed mobility rollout now scores `baseline-run`, `baseline-jump`, `weighted-floor`, `weighted-cross`, and `wall-arrest` candidates with evolved action preferences. The rollout and current executor still decide whether an action is physically valid.
- **Risk appetite:** the `risk` gene changes the minimum improvement required before a non-crossing grapple mobility macro is accepted.
- **Commitment:** the `commitment` gene changes the duration of a selected mobility macro within bounded limits.
- **Specials:** existing per-special arbitration evolution remains intact. Existing special handlers remain the legality and execution authority.

The new `planner` genome branch is independent of the existing 390 intent/special dimensions. It adds objective weights, objective context weights, mobility action weights, mobility context weights, risk, and commitment. Old genomes are normalized with neutral planner values, so archived V17 checkpoints remain readable.

## Important boundaries

This is a connected first stage of the redesigned planner, not a claim that every special or every possible multi-action sequence has become a learned action. Warp, Portal, Swap, and other specials continue to be proposed and executed through the existing specialist system; their existing per-special genes remain evolvable. The new mobility rollout directly evolves the grapple movement options it already simulates.

Emergency defensive behavior, ability legality, physics, grapple execution, and special execution remain authoritative. Learned scores cannot bypass those checks.

## Behavioral canary

Run before training:

```powershell
node js/test/ai-v18-planner-canary-test.js
node js/test/ai-production-evolution-test.js
```

The canary uses opposing genomes and asserts that they produce opposite objective scores and mobility preferences. It also checks risk and commitment effects. This is a code-level behavioral canary; a successful run does not itself prove match-performance improvement.

## First training smoke test

V18 uses separate output paths so it does not overwrite V17 reports or checkpoints:

```powershell
node js/training/evolve-production.js --population=8 --generations=1 --episodes=2 --maxTicks=1200 --workers=2 --screenEpisodes=1 --holdoutSeeds=2 --baselineSeeds=2 --league=0 --resume=false --out=js/training/v18-smoke-progress.json --checkpoints=js/training/v18-smoke-checkpoints --behaviorDir=js/training/v18-smoke-behavior
```

If the smoke test completes and the report contains planner gene counts and planner influence telemetry, start a normal run:

```powershell
node js/training/evolve-production.js --population=16 --generations=15 --episodes=8 --maxTicks=7200 --workers=6
```

The normal run writes to:

- `js/training/production-v18-progress.json`
- `js/training/production-v18-checkpoints/`
- `js/training/production-v18-behavior/`

To resume, rerun the same command. To start a separate experiment, supply different `--out`, `--checkpoints`, and `--behaviorDir` paths.

## Benchmark isolation fix

Training profiles are now assigned per player. The global fallback profile is disabled inside the training environment. This prevents an incumbent profile from accidentally applying to both sides when the candidate side has no evolved profile, which previously made production-versus-incumbent comparisons indistinguishable from incumbent-versus-incumbent.


## V18.1 specialist-composition correction

- Neutral (zero-gene) production is retained as the control and is no longer eligible to become an offense/defense/traversal/specialist archive leader or role elite.
- Each generation now builds and evaluates an additional complete-policy composite from the strongest non-neutral role specialists. It copies only each role's permitted intent, special, objective-planner, and mobility-planner dimensions; traversal supplies risk/commitment. The composite competes through the same full-seed, league, and incumbent holdout pipeline as other candidates.
- Reports include the composite's source specialists and genome statistics, plus specialty and role-fitness fields for each candidate.
- Specialist fitness no longer rewards raw grapple ticks or arbitrary special-rank changes; traversal is rewarded for approach gain/interceptions, and specialist value comes from useful activations minus unverified activations.
- Candidate planner-nudge reporting now uses mean per-decision telemetry rather than accumulated episode sums.

The composite is an experiment, not an assumed improvement. It must beat the incumbent on the existing paired holdout before it can be accepted.
