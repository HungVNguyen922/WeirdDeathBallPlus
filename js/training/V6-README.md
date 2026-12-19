# Evolution V6

- Candidate genomes are evaluated from both arena sides on paired seeds.
- Up to two leading finalists per generation receive additional head-to-head evaluation against retained historical champions; league match horizon is capped at 720 ticks.
- Generation numbering continues across runs, preserving prior champion archives and behavior traces instead of overwriting generation 1–N.
- Fresh immigrant genomes (default 20% of non-elite offspring slots) help preserve diversity. Elites remain unchanged.
- `--spectate=true` launches an independent champion-vs-native-AI simulation and streams snapshots to `/spectator` on the training dashboard server.
- `holdsBall` now means attached to the actual game ball. Free-ball and policy technique selection use this signal instead of generic grapple state.
- `export-production-profile.js` converts a champion checkpoint into a bounded tactical preference profile consumed by `ai-tactical.js`; the existing movement and special executors remain in control.

See `README.md` for commands and integration details.
