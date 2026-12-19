# Evolutionary Training V5 — Telemetry and Duel Audit

V5 is an incremental patch for the V4 training/validation system. It does not modify `js/game/ai.js` or replace the production AI.

## Fixes

- Ball possession now requires both `player.onBall` and `player.tball === ball`; grappling a wall, floor, or another object is not counted as ball possession.
- `successfulInterceptions` counts transitions from not holding the game ball to holding it. `possessionTicks` counts actual ball-control ticks.
- Special-use telemetry counts cooldown transitions as activations and records an activation as wasted only when it produces no measurable approach, possession, opponent-health/stun, or scoring benefit. The old `wastedSpecialTicks` field remains as a compatibility alias.
- Champion-vs-champion matches now use paired seeds when sides are swapped and keep the candidate's special loadout constant across both sides.
- Duel rows record decision counts, action frames, possession, grapple activity, and intent/technique distributions for both policies. Matches where either policy never makes a decision are flagged `valid: false`.
- The V3 evolution loop is restored with schema migration, generation archives, decision-level behavior traces, and best-ever champion preservation. A weaker generation can no longer overwrite the saved best-ever champion.

## Tests

```powershell
node js/test/ai-training-environment-test.js
node js/test/ai-evolutionary-training-test.js
node js/test/ai-training-validation-test.js
```

## Recommended next 15-generation run

Run from the project root:

```powershell
node js/training/evolve.js --population=12 --generations=15 --episodes=6 --maxTicks=7200 --workers=4 --screenEpisodes=2 --resume=true
```

`--resume=true` seeds a new population from the saved best-ever champion; it is not an exact continuation of a previously interrupted population. The champion is only replaced if a new candidate exceeds its historical fitness. Generation archives and behavior traces are retained under `js/training/checkpoints/archive/` and `js/training/behavior/`.

For a quick post-run check:

```powershell
node js/training/evaluate-champion.js --champion=js/training/checkpoints/champion.json --checkpoints=js/training/checkpoints --seeds=12 --maxTicks=7200
```

The evaluator writes `js/training/evaluations/latest.json` without changing the champion. Inspect `diagnostics.allLeagueMatchesValid` and each historical match's `activity` fields; both policies should have non-zero decision counts and action frames.
