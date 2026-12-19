# Evolutionary AI training V7

V7 corrects the V6 evaluation problems rather than treating its fitness values as directly comparable.

## What changed

- `--episodes` now means independent random seeds. Every seed is played twice, with the evolved policy on both arena sides. Reported `nativeMatchesPerCandidate` is therefore `episodes * 2`.
- Every candidate in a generation receives the same seed panel, making within-generation comparisons less sensitive to random matchup luck. The panel rotates between generations.
- Native-match fitness and historical-league fitness are computed separately. League duels never enter the native episode list or native fitness average.
- League evaluation compares up to four finalists against each archived opponent, with both side orientations. The league horizon is configurable and no longer a tiny 720-tick fixed sample.
- Combined selection fitness is explicit: `(1 - leagueWeight) * nativeFitness + leagueWeight * leagueFitness`. `--leagueWeight` defaults to 20 (percent), and `--league=0` disables the league.
- Each generation's challenger is compared with the current champion on the same independent held-out seed panel. A challenger replaces the incumbent only when its held-out native fitness is higher. Only accepted champions are added to the V7 historical league archive.
- Reports include native/league fitness separately, holdout delta, acceptance status, independent seed count, match count, and population diversity. Low diversity increases immigrant/mutation pressure.
- `--resume=true` seeds a fresh population from the current champion; it is not an exact continuation of the prior population.

## Recommended run

From the project root:

```bash
node js/training/evolve.js --population=12 --generations=15 --episodes=6 --maxTicks=7200 --workers=4 --resume=true --league=4 --leagueTicks=3600 --holdoutSeeds=4
```

For a faster smoke/diagnostic run:

```bash
node js/training/evolve.js --population=4 --generations=1 --episodes=2 --maxTicks=1200 --workers=2 --league=0 --holdoutSeeds=2
```

The generation panel is common across candidates, but a different panel is used for each generation. The held-out panel is separate from selection matches. For stronger final confirmation, evaluate a champion with `evaluate-champion.js` or run additional held-out seeds before exporting it into the production AI.

## Actual game spectator

Start the dashboard with `node js/training/dashboard-server.js`, then open `http://localhost:8787/spectator`. This route loads the game's real `index.html` client, physics, canvas, assets, effects, HUD, and renderer. The showcase is a separate browser-side 1v1 production-AI match and does not consume a headless training worker. It is intentionally not a fake canvas replay and it does not yet claim to render the evolved genome's exact decisions; the headless evolutionary evaluation remains authoritative for champion selection.

## Compatibility and caution

V7 can read older genome shapes through `normalizeGenome`. Old V5/V6 fitness values use different evaluation mixes and should not be compared numerically with V7. Existing old archives may be loaded as historical opponents, but only V7-validated champions are appended to the new archive. Keep backups of `js/training/checkpoints/` before a long run.
