# Recommended training path (current)

Use `evolve-production.js` for current production-AI evolution. The current V19 implementation compares every candidate with unmodified production on the same seeds and mirrored sides, selects with explicit competitive/offense/defense/traversal/special-use attribute deltas, records mutation lineage, and gates trusted champions/specialists on independent incumbent holdout. It writes to separate `production-v19-*` artifacts and does not resume the older V18 fitness history. See `V19-ATTRIBUTE-DRIVEN-EVOLUTION.md` for the recommended commands, runtime defaults, and report interpretation. Historical V18/V17 documents remain available for reference.

---

# Death Ball AI training — evolutionary policy v2

The training environment uses the authoritative headless game simulation. V2 evolves a context-aware hierarchical policy: tactical intent selection, contextual intent weights, technique preferences, and decision commitment. It remains separate from the production `js/game/ai.js` runtime; the saved champion can later act as a teacher for demonstrations/distillation or be integrated as a policy module.

## Run tests

```powershell
node js/test/ai-training-environment-test.js
node js/test/ai-evolutionary-training-test.js
```

## Start a fresh V2 run

```powershell
node js/training/evolve.js --population=12 --generations=10 --episodes=4 --maxTicks=7200 --workers=4
```

## Continue from a champion

```powershell
node js/training/evolve.js --population=12 --generations=10 --episodes=4 --maxTicks=7200 --workers=4 --resume=true
```

`--resume=true` loads `js/training/checkpoints/champion.json`, preserves that genome as the first member, and fills the rest of the new population with mutations of it. It does not resume the exact interrupted population/generation counter; it starts a new run initialized from the champion. Use `--champion=path\to\champion.json` to select another parent. Use `--resume=false` for a fresh population.

Options:
- `--population`: candidates per generation (4–80; default 12)
- `--generations`: generations in this run (default 10)
- `--episodes`: matches per candidate at full evaluation (default 2)
- `--maxTicks`: match tick cap (default 7200)
- `--workers`: parallel worker threads (default available CPU threads minus one, capped at 6)
- `--screenEpisodes`: initial screening matches per candidate (default 1)
- `--finalists`: fraction advancing to full evaluation (default 0.5)
- `--elites`: unchanged candidates copied to the next generation (default 3)
- `--mutationRate`: per-gene mutation probability percentage (default 22)
- `--seed`: deterministic seed base (default 42000)
- `--out`: report path (default project-root `training-progress.json`)
- `--checkpoints`: checkpoint directory (default `js/training/checkpoints`)

V2 learns:
- Tactical intent selection across acquire-ball, control-ball, score, defend-goal, pressure, reposition, and escape-danger.
- Context weights for ball threat/proximity, possession, attack-goal proximity, opponent proximity/possession, health, stun, and ball direction.
- Technique preferences per intent, plus decision commitment duration.
- Evaluation across a rotating set of opponent special loadouts.

Fitness currently combines match result/score difference, kills, goals, possession, stationary time, ball-approach progress, interception time, and a preliminary wasted-special proxy. These are shaping signals, not proof of strong play; inspect actual match footage and holdout evaluations before treating a champion as an improvement.

## Monitor

```powershell
node js/training/dashboard-server.js
```

Open http://localhost:8787. The monitor reads project-root `training-progress.json`.

## Future champion-to-AI teaching path

`champion.json` stores a versioned, serializable policy genome. Because the champion can be loaded by `HierarchicalPolicy`, a future data-collection runner can record `(observation, chosen intent, chosen technique, action)` examples from champion rollouts. Those examples can train a compact student policy or inform integration into the existing AI. V2 does not yet perform that distillation or alter production AI behavior.

## Current limitations

- Opponent special loadouts rotate, but this is not yet a true historical-opponent league or policy-vs-policy self-play.
- The current fitness model is preliminary and should be calibrated with longer, mirrored, held-out matches.
- The policy is evolutionary optimization, not neural-network training or PPO.

## Held-out champion validation (V4)

After evolution, evaluate the preserved best-ever champion without changing its checkpoint:

```bash
node js/training/evaluate-champion.js --champion=js/training/checkpoints/champion.json --checkpoints=js/training/checkpoints --seeds=12 --maxTicks=7200
```

This runs fixed held-out seeds against ten native-AI loadouts from both arena sides, then compares against up to five archived generation champions using simultaneous policy-vs-policy matches. The JSON report is written to `js/training/evaluations/latest.json` by default. Adjust `--archiveLimit=0` to skip policy-league matches or `--out=...` to choose another report path.

Run the new environment validation test with:

```bash
node js/test/ai-training-validation-test.js
```


## V6 evolution, spectator, and production transfer

V6 adds paired mirrored-side candidate matches, historical champion opponents in finalist selection, and configurable random immigrants to preserve population diversity. The historical league is applied to up to the two leading finalists each generation; league matches are capped at 720 ticks to keep the added selection pressure bounded. The champion archive is loaded at startup and each newly selected generation champion joins the league for subsequent generations. Generation IDs continue from the highest archived ID, so later runs do not overwrite earlier champions or behavior traces.

Start training with the live generation-champion showcase:

```powershell
node js/training/dashboard-server.js
node js/training/evolve.js --population=12 --generations=15 --episodes=2 --maxTicks=7200 --workers=4 --spectate=true --league=4 --diversity=20
```

Open `http://localhost:8787/spectator` in a separate tab. The spectator runs an independent match using the newly selected generation champion against the native level-10 AI and publishes lightweight state snapshots. It does not consume an evaluation worker or pause candidate evaluation. The dashboard is at `http://localhost:8787/`.

New options:
- `--spectate=true`: start/update the live champion showcase after each generation (default false).
- `--league=4`: maximum historical champion opponents retained for subsequent finalist league checks (0–12).
- `--diversity=20`: percentage of next-generation non-elite slots filled with fresh random genomes (0–80).

The training observation now distinguishes `holdsBall` from a generic grapple attachment; policy possession, free-ball detection, and technique availability use actual attachment to the game ball.

### Transfer an evolved champion into the existing AI

Export a conservative tactical profile:

```powershell
node js/training/export-production-profile.js --champion=js/training/checkpoints/champion.json
```

This generates `js/game/ai-evolved-profile.js`, which `index.html` loads after `ai-tactical.js`. The production tactical evaluator maps evolved intents onto its existing `defend`, `counter`, `attack`, `secure`, `support`, and `reposition` decisions with a small bounded score nudge. Existing physics prediction, movement, grappling, special execution, safety arbitration, and team coordination remain authoritative. Delete the generated file or set `enabled:false` in it to disable the profile. The exporter does not rewrite `ai.js` or replace the production AI.

Compare the production AI with and without the profile using the existing AI-vs-AI tests and match batch runner before increasing the profile strength. The profile is an initial knowledge-transfer adapter, not proof that the champion is stronger in live matches.


## V7 corrective evaluation

See [V7-README.md](V7-README.md) for the corrected paired-seed evaluation, separated league fitness, held-out champion promotion, and real-game spectator route. Recommended starting command:

```bash
node js/training/evolve.js --population=12 --generations=15 --episodes=6 --maxTicks=7200 --workers=4 --resume=true --league=4 --leagueTicks=3600 --holdoutSeeds=4
```


For the updated exploration and diagnostics, see `V14-PRODUCTION-AI-EVOLUTION-README.md` (V14.1 section).
