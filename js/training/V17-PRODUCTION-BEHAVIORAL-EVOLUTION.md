# V17 Behavioral Evolution

V17 evolves the existing production AI rather than replacing its movement, grapple, interception, shot, or special execution systems.

The 390-gene production profile is divided into four evolutionary specialties:

- **Offense:** attacking intent, ball influence, useful offensive special preferences, and scoring opportunities.
- **Defense:** own-goal threat response, opponent possession pressure, saves, and defensive special preferences.
- **Traversal:** ball approach, interception, grapple movement, and mobility-special preferences.
- **Specialist:** contextual arbitration and sequencing preferences across the standalone special set.

Each candidate remains a complete production-AI profile. Specialty affects initialization, which genes are mutated, which candidates are guaranteed full evaluation, and which behavioral objectives select parents. It does not disable the other production-AI systems.

The strongest specialist from each island is retained separately from the champion. A specialist may become a league opponent without being promoted into the production game. Only a candidate that beats the incumbent on paired holdout evaluation can replace the champion.

The league uses common deterministic seed panels and evaluates both sides for every seed. Reports include per-role leaders, the number of league matches, production baselines, incumbent comparisons, and holdout genome identity diagnostics.

V17 native score components retain the V16 goal-agency and defensive-concession evaluation. Combined scores change because league evaluation now uses a broader panel, so V17 combined fitness should be compared only with other V17 runs.
