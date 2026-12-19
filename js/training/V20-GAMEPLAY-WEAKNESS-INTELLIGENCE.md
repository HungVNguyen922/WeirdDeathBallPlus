# V20 Gameplay Weakness Intelligence and live worker telemetry

This patch adds a first-pass, evidence-based weakness recorder to V19 evaluation workers.

## Automatic detectors

- `movement.excessive_stationarity`: excessive stationary ticks relative to episode length.
- `defense.low_threat_response`: sustained defensive threat with a high inactive-tick ratio.
- `specials.low_value_special_use`: more unverified than useful special activations, above a minimum count.
- `grapple.grapple_without_ball_influence`: high grapple time paired with negative aggregate ball influence.

Each event records candidate ID, seed, side, ticks, severity, confidence, count, and a short evidence explanation. These are heuristic flags, not proof of causality. In particular, an unverified special can still have delayed value and aggregate grapple influence cannot establish that an individual grapple was wasted.

Events are appended to `js/training/weakness-history.json` (bounded to the latest 10,000 events). The dashboard summarizes event counts and retains the full evidence in that file. The first implementation intentionally does not mutate genes directly from weakness labels: causal gene attribution has not yet been established. Use the evidence to prioritize targeted experiments, then validate those experiments against production on paired seeds.

## Live training visibility

During candidate screening, each evaluation worker publishes a state snapshot every 30 simulation ticks. The coordinator writes the latest snapshot to `js/training/live-training.json`; the dashboard polls `/api/live-training` and shows candidate, generation, seed, tick, score, and a compact observation (self, opponent, ball, arena).

This is live state telemetry, not a rendered frame-by-frame game spectator. It observes the actual training worker rather than launching an unrelated showcase match. The existing spectator routes remain available for rendered gameplay, but are not synchronized to the active worker in this patch.

## Files changed

- `js/training/evaluate-worker.js`
- `js/training/evolve-production.js`
- `js/training/dashboard-server.js`
- `js/training/dashboard.html`

## Run

Use the existing V19 command. Keep the dashboard server running separately:

```powershell
node js/training/dashboard-server.js
```

The live panel updates while candidate screening is running. Weakness summaries appear as episodes finish and meet detector thresholds.
