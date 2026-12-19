# Evolutionary Training V4

V4 adds a separate champion-validation stage without replacing the production AI or changing the saved champion during evaluation.

## Install

Extract the V4 patch into the project root, allowing the files under `js/` to merge with the existing project. Back up your current `js/training/environment.js` and `js/training/evaluate-worker.js` first.

## Tests

```bash
node js/test/ai-training-environment-test.js
node js/test/ai-evolutionary-training-test.js
node js/test/ai-training-validation-test.js
```

## Evaluate the best-ever champion

```bash
node js/training/evaluate-champion.js --champion=js/training/checkpoints/champion.json --checkpoints=js/training/checkpoints --seeds=12 --maxTicks=7200
```

The runner tests ten native-AI loadouts from both arena sides using held-out seeds. It then plays policy-vs-policy matches against up to five archived generation champions, with sides swapped between matches. Set `--archiveLimit=0` to skip historical self-play, `--seeds=24` for a larger sample, or `--out=js/training/evaluations/validation-02.json` to preserve multiple reports.

Results are written separately to `js/training/evaluations/latest.json` by default. Evaluation does not overwrite `champion.json`.

## Behavioral traces

Training traces now record each policy decision boundary with observation, intent, technique, action keys, reward, score, and alive-state outcomes. These are richer than the previous 30-tick snapshots and provide a better starting point for later imitation-learning work.

## Scope note

Historical champions currently form a policy-vs-policy validation league. They are not yet injected into evolutionary fitness selection. This is deliberate: first establish reliable held-out and league measurements, then use those measurements to design league-based selection without conflating validation with training.
