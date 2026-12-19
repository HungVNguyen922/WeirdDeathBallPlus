# V8 ball-control fitness and evaluation diagnostics

This patch responds to the Generation 31 held-out report. The champion performed very well on the scoreboard (21W-1L-2D against native AI; 16W-0L-0D against the archived Generation 24 policy), but every reported native and historical-duel row had zero actual ball-possession ticks and zero successful interceptions.

## Changes

- `evaluate-worker.js`: increases the evolutionary value of actual ball possession and successful interceptions. Policies that spend substantial time grappling without ever securing the Death Ball receive a capped no-control penalty. Scoring and goal differential remain the dominant objectives.
- `evaluate-worker.js`: includes intent and technique frame counts in native episode telemetry and labels the fitness profile `V8-ball-control`.
- `evaluate-champion.js`: includes intent/technique distributions and emits explicit behavior flags when the champion records no actual ball possession or interceptions.

## Apply

Copy the two JavaScript files into the matching `js/training/` directory, replacing the existing files. Keep all checkpoints and archives. Do not delete or overwrite `champion.json`.

## Important

The new fitness formula changes the scale and selection pressure. Do not compare V8 fitness numbers directly with V7 numbers. Run a fresh V8 evolution with the current V7 champion as the seed population, then evaluate the resulting champion with the updated evaluator. The patch does not alter the production AI or automatically enable the optional evolved profile.
