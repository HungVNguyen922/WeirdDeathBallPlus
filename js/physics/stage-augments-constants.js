// PHYSICS - stage-augments-constants.js: the numbers behind the "Stage changes" toggle (triggers and every augment). Split out of constants.js (it was section 12 there).
// Loaded after constants.js and special-constants.js. The augment TABLE (which stage sits where, the cycling) is STAGE_TABLE in game/stage.js; the geometry is physics/terrain.js setStageTerrain().

// =====================================================================================================================================================================
// 12  STAGE AUGMENTS  (the "Stage changes" menu toggle; the logic is game/stage.js, the geometry is physics/terrain.js setStageTerrain())
// The stage steps along its row of STAGE_TABLE (game/stage.js), one step per trigger; every id there must have an entry in STAGE_NAMES (game/stage.js). A stage change never happens in the campaign, and the toggle restarts the match like Continuous play does.
// =====================================================================================================================================================================
// --- Triggers: anything that fires stageAdvance() (game/stage.js). To add one, call stageAdvance('why') from where it happens. ---
const STAGE_COOLDOWN = 4;             // s after a change in which nothing can change the stage again (one big crash must not skip three stages)
const STAGE_HIT_V = 500;              // hard collision: how fast (u/s, closing speed) two OPPOSING players must hit each other
const STAGE_COUNTER_N = 3;            // aerial counter boosts in a row that change the stage
const STAGE_COUNTER_GAP = 8;          // s a counter streak waits for the next counter before it is forgotten
const STAGE_FAST_V = 1000;           // fast shot: a player killed by the death ball (or an arrow) moving at least this fast (u/s) changes the stage. Normal play tops out at BALL_VMAX 1200, so this takes a charged bat, boomerang or arrow hit, a hatchet or a counter boost
const STAGE_JOUST_T = 2.5;            // s an opposing pair must both be tethered to the same ball (a joust) to change the stage. One change per joust: it has to break before it can count again
const STAGE_BANNER_T = 1.6;           // s the stage name banner is shown after a change (display only, but kept in the saved state)
// --- Augments ---
const STAGE_MUL = 1.5;                // the 'Stronger ...' augments (Stronger ABC / Crashes / Hypers / Xerics): this much more effective
const BOUNCY_MAX = 1200;              // Bouncy: fastest a wall / ceiling can throw something back (u/s). The bounce itself is the hatchet's gain (PAD_E in terrain.js)
const ICE_BRAKE = 0.06;               // Ice: ground friction (GROUND_BRAKE is 2). Lower = slides further
const ICE_ACC = 1.4;                  // Ice: run acceleration on a platform as a multiple of normal (above 1 = you build up speed faster; the lack of grip is in ICE_BRAKE, which keeps what you build)
const ICE_RUN_V = 2.2;               // Ice: the top run speed you can build up on a platform, as a multiple of the normal 330 u/s (keep running and you keep gaining)
const ICE_BALL_ROLL = 0.2;            // Ice: share of the ball's normal rolling drag (BALL_ROLL_DRAG)
const LARGE_BALL = 2, SMALL_BALL = 0.75; // ball radius multipliers
const LARGE_BALL_DENSE = 0.5, SMALL_BALL_DENSE = 2; // Large / Small Ball: density against the normal ball (1). Mass = BALL_M x density x (size)^2, so the big ball is far heavier than the small one: players, the rope, boomerangs and decoys shove it around much less, and it spins up much slower
const BROKEN_HOLE = 4 * PL;           // Broken Net: height of the hole in the middle of the net
const HORIZ_NET_Y = H / 2;            // Horizontal Net: height of the net
const TRENCH_DEPTH = PL;              // Trench: how much deeper the flat floor is. The ramps and the middle peak keep their tops, so they get this much steeper
const ISLAND_Y = GOAL_Y0 - PL;       // Midline Island: height of its centre, a bit above the top of the goal opening
const ISLAND_LEN = 3 * PL, ISLAND_H = PL / 2; // its size: 3 PL long, half a PL tall
const QUAKE_FULL_EDGE = 60;           // Full Quake: how short the taper is where the popping floor meets the middle peak (u). The whole flat floor pops
const FOG_R = 7 * PL;                 // Foggy: how far (u) you can see from your own players. The death ball and everything else past that is hidden from your screen
