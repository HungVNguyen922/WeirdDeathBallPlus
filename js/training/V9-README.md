# V9 phase-gated policy and artifact tracking

V9 builds on the V7/V8 paired-seed, mirrored-side, historical-league and held-out-incumbent workflow.

## Policy changes

- Possession is a tactical phase boundary: the policy cannot select `acquire_ball` while it is actually attached to the Death Ball.
- A carrier away from the attacking goal enters `control_ball`; a carrier in the attacking third enters `score`.
- A dangerous ball moving toward the AI's own goal can force `defend_goal`; stun forces `escape_danger`.
- These phase gates are safety/logic constraints, while the genome continues to evolve technique preferences and non-possession intent choices.

## New measurements and fitness

Native episode rows now include time to first possession, peak possession streak, score-phase decisions, control-to-score transitions, intent transition counts, intent/technique distributions, and transitions back into acquisition after possession. Fitness adds bounded rewards for sustained possession and successful control-to-score progression, and a bounded penalty for regressing to acquisition after scoring phase. Existing goal differential remains the dominant signal.

## Latest-file behavior

`training-progress.json` is the live evolution report. `js/training/evaluations/latest.json` is the latest explicit held-out champion evaluation; it is **not** regenerated automatically at the end of every generation. V9 writes `js/training/latest-artifacts.json` as a small index that records the latest evolution report, current accepted champion, and latest explicit evaluation, including generation numbers and paths. Run `node js/training/evaluate-champion.js` to refresh the evaluation report after training.

## Recommended first run

Keep the current accepted champion intact. Run a short smoke test first, then a small evolution batch with paired seeds and holdout validation. Because V9 changes the fitness profile, do not compare its raw fitness numbers directly with V8.

```bash
node js/test/ai-v9-phase-policy-test.js
node js/test/ai-training-environment-test.js
node js/training/evaluate-champion.js --seeds=2 --maxTicks=1200 --archiveLimit=0 --out=js/training/evaluations/v9-smoke.json
node js/training/evolve.js --population=8 --generations=2 --episodes=2 --maxTicks=2400 --workers=2 --screenEpisodes=1 --holdoutSeeds=2
```

The smoke evaluator writes a separate report path and updates the artifact index. The evolution runner preserves the incumbent unless a challenger wins the held-out native comparison.
