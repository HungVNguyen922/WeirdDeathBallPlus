# V16 Production AI Evaluation and Evolution

V16 keeps the existing production AI as the controller. Evolution still changes only the production tactical-intent and special-arbitration preferences; movement, interception, grapple execution, special handlers, and their safety checks remain native.

## What changed

- **Goal agency attribution:** scoring goals are classified as attributed or unattributed using a rolling 180-tick window of positive ball-trajectory influence plus evidence of ball-linked control/grapple, nearby interaction, or special activation. Direct possession is not required.
- **Defensive concession diagnostics:** while the ball is moving toward the AI's own goal, the evaluator tracks defensive threat time, voluntary inactivity, response activity, and time spent stunned/unable to act. A concession is classified as uncontested only after a sustained threat and a high inactivity ratio.
- **Fitness v16:** retains match score differential and wins, while adding credit for attributed goals and penalties for unattributed goals, uncontested concessions, and defensive inactivity. Special influence attribution is shorter and requires proximity to the ball; unrelated special activations do not earn ball-influence credit.
- **League initialization:** the current incumbent is included as a league opponent even if no new champion has ever been accepted. The report records the actual league opponent count and generations.
- **Promotion gate:** a challenger must beat the incumbent by more than 1 fitness point, win at least 60% of paired holdout seeds, and have a positive paired mean that is not negligible relative to its standard error.
- **Production reference benchmarks:** each generation runs the unmodified production AI against itself, the incumbent against unmodified production AI, and unmodified production AI against the incumbent on a fixed seed panel. Reports include fitness, average score, W/D/L, goals, goal attribution, and defensive inactivity metrics.
- **Versioned reports:** V16 writes `fitnessVersion: v16-goal-agency-defensive-attribution-1`. When it encounters a V15/older report at the usual progress path, it backs it up as `production-training-progress.pre-v16.json` and starts a clean V16 report rather than mixing incompatible fitness totals. Checkpoints and champion genomes are preserved and migrated in memory.

## Interpreting the fitness values

V16 fitness numbers are **not numerically comparable** with the 300–400 values from earlier training versions or the V15 30–60 range. The reward formula, attribution signals, and caps changed. Use the new `productionBaseline` and `incumbentVsProduction` blocks as the reference within V16. Compare candidates and incumbents only when they share the same `fitnessVersion`, environment settings, and seed panel.

The production self-play benchmark is expected to be roughly balanced because both sides use the same unmodified controller. `incumbentVsProduction` and `productionVsIncumbent` provide both perspectives of the head-to-head; compare their score differentials and W/D/L as well as fitness.

Goal attribution is a gameplay-evidence heuristic, not a perfect causal physics trace. `unattributedGoalsFor` means the evaluator did not observe enough positive interaction evidence; it does not prove the opponent alone caused the goal. Defensive inactivity is assessed only during detected own-goal threat windows, with stunned time separated from voluntary inactivity.

## Recommended run

From the project root in PowerShell:

```powershell
node js/training/evolve-production.js --population=12 --generations=8 --episodes=8 --maxTicks=7200 --workers=4 --screenEpisodes=2 --finalists=0.5 --league=4 --leagueWeight=20 --holdoutSeeds=8 --baselineSeeds=6 --resume=true
```

The V16 report remains at `js/training/production-training-progress.json`, so the existing dashboard/report path can continue to be used. Existing `production-checkpoints`, archive champions, evaluation data, and behavior traces are not deleted. New generation checkpoints use schema 11.

## Focused regression tests

```powershell
node js/test/ai-tactical-test.js
node js/test/ai-sequence-test.js
node js/test/ai-arbitration-test.js
node js/test/ai-evolutionary-training-test.js
node js/test/production-evolution-test.js
```
