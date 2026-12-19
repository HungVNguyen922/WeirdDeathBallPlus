# Production AI Tactical Evolution

This training track evolves tactical priorities on top of the existing production AI. The production AI remains responsible for movement, ball interception, trajectory prediction, grapple execution, defensive dodging, special handling, and shot planning. The genome only nudges the production tactical ranking (`defend`, `counter`, `attack`, `secure`, `support`, and `reposition`).

The previous standalone hierarchical movement-policy track is retained for historical analysis but is no longer used by this runner. The old V10/V11 champion and training files are not overwritten. A new isolated set of files is used:

- `js/training/production-training-progress.json`
- `js/training/production-checkpoints/champion.json`
- `js/training/production-checkpoints/archive/`
- `js/training/production-checkpoints/generation-XXXX.json`
- `js/training/production-evaluations/latest.json`
- `js/training/production-behavior/`

An accepted production champion is exported automatically to `js/game/ai-evolved-profile.js`, so the normal game uses the accepted profile after the next page reload. The evolved spectator compares the newest completed generation against the accepted production champion while both continue to use the production AI.

## Start or continue training

From the project root:

```bash
node js/training/evolve-production.js --population=12 --generations=10 --episodes=6 --maxTicks=7200 --resume=true
```

`--resume=true` is the default. Each invocation continues from the accepted production champion, advances generation numbering, rotates the seed panel, appends to the production progress report, and preserves all checkpoints. To start a fresh population while still protecting the current champion, use `--resume=false`.

The loop uses paired side-swapped matches, a common seed panel per generation, historical champion league opponents, and independent held-out incumbent validation. Only a challenger that beats the accepted champion on the held-out panel is promoted. Fitness is based primarily on goals, score differential, kills, deaths, possession/interceptions, and wasted specials; there is no health feature.

## Dashboard and matches

```bash
node js/training/dashboard-server.js
```

- Dashboard: `http://localhost:8787/`
- Evolved production-AI match: `http://localhost:8787/evolved-spectator`
- Production AI match: `http://localhost:8787/spectator`

The dashboard and API use only the new production report and champion files. Existing standalone-policy reports/checkpoints remain intact.

## Validation

```bash
node js/test/ai-production-evolution-test.js
```

This verifies that both sides run the native production AI, health is not fabricated from player size, evolved profiles influence tactical ranking, and mirrored league duels activate both genomes.


## V14.1 evolution-pipeline diagnostics and exploration update

The production evolution loop now keeps one incumbent/control genome in the initial population and initializes the remaining candidates with distinct, non-zero tactical profiles (when a champion exists, candidates are stronger mutations around that champion). Mutation steps and low-diversity immigrant pressure are increased so a neutral generation-zero baseline cannot silently dominate an otherwise identical population. Generation rows and `production-evaluations/latest.json` now report active gene count, mean/max absolute gene magnitude, non-zero candidate count, and unique genome count. Episode telemetry also records the mean absolute production tactical-priority nudge and how often tactical decisions contain a non-zero evolved adjustment. The evolved tactical nudge has a slightly stronger bounded range; it still only adjusts production tactical priorities and does not replace movement or ability execution.

After the next run, check `bestGenomeStats.activeGenes`, `populationGenomeStats.uniqueGenomes`, and episode `evolutionNudgeMeanAbs`. A zero-gene best candidate can still be legitimate if the neutral incumbent performs best, but the population should show non-zero candidates and distinct genomes; non-zero genes with zero nudge telemetry indicates a profile-application/integration problem that should be fixed before continuing.
