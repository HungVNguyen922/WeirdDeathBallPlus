# Evolutionary Training V3

V3 builds on the V2 hierarchical policy and adds:

- A broader opponent special-loadout league (the opponent remains the native level-10 AI in this milestone).
- Per-generation champion archives under `js/training/checkpoints/archive/`.
- Best-ever champion preservation: `champion.json` is replaced only when a candidate exceeds its recorded fitness.
- Sampled behavioral traces for each generation's best candidate under `js/training/behavior/`. JSONL records contain the observation, selected intent, selected technique, seed, tick, and score at sampled decision points.
- Reports identify the best-ever fitness and behavior trace path.

## Recommended training run

First preserve your existing V2 checkpoint directory by copying it somewhere safe. Then run:

```powershell
node js/test/ai-training-environment-test.js
node js/test/ai-evolutionary-training-test.js
node js/training/evolve.js --population=16 --generations=15 --episodes=6 --maxTicks=7200 --workers=4 --resume=true --screenEpisodes=2 --finalists=0.6
```

Run the dashboard in another terminal:

```powershell
node js/training/dashboard-server.js
```

`--resume=true` seeds a new population from the best-ever champion. It does not restore an interrupted population or continue its generation counter. `champion.json` is protected from regression; generation-specific candidates are archived separately.

## Current limitations / next milestone

V3 does not yet implement policy-vs-policy self-play, mirrored-side candidate evaluation, or student training / knowledge distillation. The opponent league currently varies native AI special loadouts. Behavioral traces are sampled every 30 simulation ticks, so they are useful for strategic demonstrations and analysis, not yet a complete frame-by-frame action replay dataset. Those are explicit next steps, not capabilities to assume from this patch.

## V4: held-out validation, mirrored-side play, and policy league

V4 adds `evaluate-champion.js`, which evaluates the best-ever checkpoint separately from evolutionary fitness:

```bash
node js/training/evaluate-champion.js --champion=js/training/checkpoints/champion.json --checkpoints=js/training/checkpoints --seeds=12 --maxTicks=7200
```

The runner:
- Uses a held-out seed range (default base `910000`) rather than the evolutionary training seeds.
- Tests ten opponent special loadouts and evaluates the candidate from both arena sides.
- Reports win/draw/loss totals, win rate, goal differential, side-specific performance, and loadout-specific performance.
- Loads up to five archived generation champions and runs actual policy-vs-policy matches, swapping sides for each seed.
- Writes a separate JSON report to `js/training/evaluations/latest.json` by default. It does not alter `champion.json` or training fitness.

The environment now supports candidate-side mirroring and simultaneous two-policy stepping. Behavioral traces now record decision-boundary observations, chosen intent/technique, action keys, reward, score, and alive-state outcomes (up to 5,000 decisions per episode).

Additional validation test:

```bash
node js/test/ai-training-validation-test.js
```

The historical policy matches are currently a validation league, not yet opponents injected into the evolutionary fitness loop. This separation keeps the first validation results interpretable; league-based evolutionary selection can be added after we inspect these reports.
