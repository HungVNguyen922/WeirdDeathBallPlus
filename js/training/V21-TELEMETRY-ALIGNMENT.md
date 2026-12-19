# V21 — Gameplay weakness and live-training telemetry alignment

## What changed

- Worker snapshots now carry the actual generation and evaluation stage. Only candidate screening/full-evaluation batches stream live snapshots; production baselines and unrelated reference work no longer overwrite the live panel.
- A new evolution run clears the previous live snapshot so the dashboard cannot present an old worker frame as current activity. The dashboard also marks snapshots older than 15 seconds as idle/stale.
- Every weakness event now carries generation, candidate ID, evaluation stage, seed, side, episode index, and a recording timestamp.
- Screened and full-evaluation weakness events are combined for finalists. The persistence layer deduplicates events and keeps the existing 10,000-event cap.
- Existing V20 history without generation metadata is preserved and labelled `legacy-unattributed`; it is not falsely assigned to the current generation.
- The weakness API recomputes summaries from the event list and reports event count/latest generation. The dashboard shows detailed event rows and supports generation and weakness-type filters.
- Dashboard polling now shows worker stage and clearly marks stale snapshots.

## Important interpretation

The detectors remain heuristic evidence flags, not causal proof. In particular, aggregate grapple/ball influence correlation does not establish that a specific grapple action was wrong. The patch does not automatically mutate genes based on these flags. It first makes the evidence attributable and reviewable so a later targeted-evolution step can be validated rather than guessed.

The live panel remains state telemetry, not an animated rendered match.

## Installation

Extract the V21 patch into the project root and overwrite the four included training files. Keep existing progress reports, checkpoints, and `weakness-history.json`; the patch does not ship or replace runtime history. Restart the dashboard server after installing.

## Verification

Run:

```powershell
node js/test/ai-v21-weakness-telemetry-test.js
node js/test/ai-training-validation-test.js
node js/test/ai-v19-attribute-evolution-test.js
```
