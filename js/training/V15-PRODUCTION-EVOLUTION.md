# V15 — production-AI evolution and ball-influence fitness

The production evolution track now learns the six live tactical intents directly (`defend`, `counter`, `attack`, `secure`, `support`, `reposition`) and independent context-sensitive preferences for each special ability. Special preferences affect only the existing special-arbitration score; native special handlers, sequence lifecycle, legality checks, and execution plans remain authoritative. Existing V14.2 checkpoints are migrated into the new schema when loaded. Their old fitness totals are not compared against V15 fitness totals; the first V15 promotion must beat the migrated incumbent on the new held-out fitness model.

Fitness now includes match outcomes plus measured ball-trajectory influence near the AI, special-associated trajectory influence, attacking ball progress, and defensive saves. Possession remains useful but is not required for a ball interaction to earn credit. Special activations with no immediate visible result are reported as unverified rather than automatically penalized as wasted. These are shaping metrics, not perfect causal attribution: inspect held-out results and spectator matches before promoting a champion.

Every finalist is evaluated against the same historical-opponent league panel before league fitness is blended. League loadouts rotate and remain attached to the same genome across the mirrored side swap. The current genome has 390 trainable values (six tactical intents plus twenty standalone specials; campaign-only composite plans are excluded); the default mutation rate is reduced to 10% to avoid destabilizing the larger search space. Generation reports include candidate-level fitness, genome diagnostics, episode metrics, and special-arbitration influence.

## Recommended next run

Start with a moderate evaluation depth before scaling up:

```powershell
node js/training/evolve-production.js --population=12 --generations=8 --episodes=6 --maxTicks=7200 --workers=4 --screenEpisodes=2 --finalists=0.5 --league=4 --leagueWeight=20 --holdoutSeeds=4 --resume=true
```

## Focused regression checks

```powershell
node js/test/ai-tactical-test.js
node js/test/ai-sequence-test.js
node js/test/ai-evolutionary-training-test.js
node js/test/production-evolution-test.js
```
