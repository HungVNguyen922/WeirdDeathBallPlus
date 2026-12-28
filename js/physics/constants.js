// PHYSICS - constants: arena size and every tuning number for players, ball, ropes and abilities. Nothing in here knows about drawing.
//
// HOW THIS FILE IS ORGANISED (search for the number in the left column to jump to a section)
//    1  ARENA & UNITS          the size of the world, the slopes, the goals
//    2  MOVEMENT & GRAVITY     the physics step, gravity, jumping, running, ground friction
//    3  GRAPPLE: THE HOOK      reach, how fast the hook lands, the grapple meter
//    4  GRAPPLE JUMP           the pull that launches you off a platform (chain, reach, strength)
//    5  GRAPPLE FLOAT & ROPE   the rope's spring, and the float that holds you above the pivot
//    6  WEIGHT KICK            pressing WEIGHT while grappling: the bob
//    7  PIVOT SLAM             coming back down onto a floor pivot
//    8  DEATH BALL & TETHER    ball physics, and the rope when you grapple the ball
//    9  COLLISIONS             player vs ball, player vs player, impact sparks
//   10  SPECIAL ABILITIES      (now in special-constants.js) shared rules, then Dash, Plinko, Marionette, Decoy, Arrow, Bat, Barbwire, Warp, Awakened, Explode, Hopper, Boomerang, Portal, Swap, Smoke Screen, Swerve, Mines, Split, Fighter, Accelerator, Builder, Reel
//   11  MATCH                  which team is on which side
//   12  STAGE AUGMENTS         (now in stage-augments-constants.js) the stage-change gimmick: the cycle, what triggers it, and the numbers behind each augment
// Units: u = one world unit. PL = 32 u = one player length (a player's diameter). s = seconds. The sim runs 120 ticks per second.
// Order matters a little: a constant can only use constants defined ABOVE it (PL, H, G ... are all in section 1-2).

// =====================================================================================================================================================================
// 1  ARENA & UNITS
// =====================================================================================================================================================================
const PL = 32;                        // one "player length" (a player's diameter). Most distances below are written as multiples of it. Changing it rescales the slopes and goals, NOT the players (their radius is 16 in player.js)
const W = 30 * PL, H = 20 * PL, NETX = W / 2; // arena width and height (u); NETX = x of the net, in the middle. Everything else in the game is measured from these

// Slopes: the floor rises on both sides of the net.
const RUN = 2 * PL;                   // how long each slope is (horizontal). Longer = gentler ramps
const RISE = 3/4 * PL;               // how tall each slope is. Taller = steeper ramps
const PK = 5;                         // half the gap between the two middle peaks, either side of the net (u)
const NOTCH = 0;                      // how far the floor dips between the two middle peaks (u). 0 = a flat top: a ball dropped on it sits there (with a dip, it was always shoved off to one side)

// Goals: an opening in each side wall.
const GOAL_Y1 = H - RISE;             // bottom of the goal opening: just above the goal ramps
const GOAL_Y0 = GOAL_Y1 - 6 * PL;     // top of the goal opening: the opening is 6 player lengths tall, and the jut above it reaches down to here

// =====================================================================================================================================================================
// 2  MOVEMENT & GRAVITY
// =====================================================================================================================================================================
const DT = 1 / 120;                   // physics timestep (s). Fixed at 120 Hz. Changing it changes how every speed, force and timer FEELS, so retune if you touch it
const G = 410;                        // gravity (u/s^2) in free fall. Raise = heavier, faster falls; lower = floatier
const G_FLOAT = 90;                   // gravity while UP is held in the air (long, symmetric, floaty arcs). Also applies on a rope, so holding UP makes grapple jumps go much higher
const DOWN_G = 2.2;                   // gravity multiplier while DOWN is held (fast-fall / drop). Also cancels the UP float. A way to build momentum on purpose when grappling
const JUMP_V = 150;                   // launch speed (u/s) of a plain jump off the ground: ~88 u apex, ~2 s airtime with G_FLOAT
const RUN_ACC = 185;                  // running acceleration (u/s^2) on the ground (it is 0.55x of this in the air): about 0 -> 270 u/s in ~1.5 s
const GROUND_BRAKE = 2;               // ground friction (per second, share of speed lost) for a player on the floor who is not steering. Not applied while tethered. Lower = more slippery (the original was 5)

// =====================================================================================================================================================================
// 3  GRAPPLE: THE HOOK  (press and hold GRAPPLE: the nearest thing in range is picked, the hook lands, a rope is out)
// =====================================================================================================================================================================
const RANGE = 5 * PL;                 // how far from you a hook can latch (128 u). Also the hard cap on a grapple jump's reach from the pivot
const MIN_LEN = 16;                   // the shortest a surface rope can be (u). Standing on the floor you are 16 u (your radius) from the floor pivot, so this is also your starting distance
const GROUND_DELAY = 0.05;             // seconds between the press and a surface hook landing, when you are standing (the original game measured ~3 frames). Lower = snappier start, 0 = same tick
const HOOK_DELAY = 0.05;               // the same, when you are in the air. (Ball hooks land instantly, whatever these say)
const HOOK_R = 3;                     // radius (u) of the hook dot as DRAWN (display only; does not collide with anything)

// The grapple meter: holding a rope (or a hook in flight) drains it; letting go refills it.
const GRAPPLE_MAX = 4;                // seconds of grip in a full meter. Spend it all and you are overcharged: the rope is torn away
const GRAPPLE_COOLDOWN = 6;           // seconds of lockout (no grappling at all) after an overcharge. The meter then restarts from 0, not from full
const GRAPPLE_REGEN = 1;              // refill speed (charge-seconds per second) while NOT gripping. 1 = it refills as fast as it drains
const GRAPPLE_BURST_T = 0.7;          // how long (s) the purple ripple lasts when you are overcharged (display only)

// =====================================================================================================================================================================
// 4  GRAPPLE JUMP - every number that shapes it, in the order it happens.
//
// WHAT HAPPENS, STEP BY STEP
//   1. You press and hold grapple. The hook lands after GROUND_DELAY / HOOK_DELAY (section 3).
//   2. When the hook lands on a FLOOR or SLOPE pivot while you are standing or rising (vy <= 0), a grapple jump starts. (Ledges, walls, ceiling, net and the ball never do.)
//   3. The rope's length is set to the REACH: how far from the pivot you will be pulled to (GJ_REACH_GROUND, capped at RANGE).
//   4. For GJ_DRIVE_T seconds the rope accelerates you away from the pivot. The pull is strongest at the start and fades out over the last GJ_EASE u before the reach.
//   5. After the window you coast on the speed you built; the rope goes taut at its length and the grapple float (section 5) holds you there.
//   Letting go of grapple at any point stops the pull on the spot (you keep whatever speed you have).
//
// HOW HIGH YOU GO depends on (a) the chain (how hard the pull is), (b) how much of the window you get (the pull stops once you are at the reach), and (c) the speed you already
// had when the hook landed (a regrab while rising adds to it, up to this jump's top speed).
// =====================================================================================================================================================================

// --- Reach: how far the rope pulls you out ------------------------------------------------------------------------------------------------------------------------
const GJ_REACH_GROUND = PL * 1.25;    // 40 u: how much FURTHER from the pivot than you are right now the rope reaches. Standing on the floor: rope = 16 + 40 = 56 u.
                                      //   The float sags a few u under the rope's length, so you settle with your feet about 1 PL off the platform. Raise = every jump goes higher
const GJ_REACH_WEIGHTED = 0.5;        // share of the reach you get when WEIGHT is held as the hook lands (0.5 = half as far: weight is a short, heavy hop)
const GJ_EASE = PL / 2;               // 16 u: the pull fades out over the last GJ_EASE u before the reach, so you glide in instead of slamming into the rope.
                                      //   Bigger = softer, floatier arrival but you stall a little short of the reach / 0 = full pull right up to the rope (overshoot + bounce)

// --- Strength: how hard the pull is -------------------------------------------------------------------------------------------------------------------------------
const LIFT_V = 280;                   // u/s: the base speed of a grapple jump at full chain. The pull's top speed = LIFT_V x chain x (WEIGHT_M if weighted) x GJ_DRIVE_BOOST x air scale
const GJ_DRIVE_BOOST = 2.2;           // multiplier on that top speed (it exists so the pull can cover the reach inside the short window). First jump from the floor: 280 x 0.4 x 2.2 = ~246 u/s,
                                      //   a full chain: 616 u/s. The acceleration is top speed / GJ_DRIVE_T, so this scales the snap and the height together.
                                      //   THIS (and GJ_REACH_GROUND) is the "pop" you feel when a float is established: the pull overshoots the float point by ~16 u on a floor jump, then the rope reels you back
const WEIGHT_M = 1.2;                 // multiplier on the pull while WEIGHT is held as the hook lands (stronger, but see GJ_REACH_WEIGHTED: it reaches less far)
const GJ_DRIVE_T = 0.2;              // s: the window the pull runs for after the hook lands. Short on purpose: shorter = snappier and more all-or-nothing, longer = smoother and
                                      //   more forgiving (you can reach full speed from a later press). Pull strength = top speed / this, so lengthening it also softens each tick

// --- Latching while already high: weaker than a jump off the platform ---------------------------------------------------------------------------------------------
// When the hook lands far from its pivot (you are already up in the air, e.g. re-grabbing mid-bob), both the reach and the pull speed are scaled down:
// full strength when you are within GJ_NEAR u of the pivot, fading in a straight line to GJ_AIR_SCALE x strength by GJ_FAR u. A jump off the platform is always full strength.
const GJ_AIR_SCALE = 1;             // strength left when latching GJ_FAR u or more above the pivot (1 = no weakening, 0.5 = half the reach and half the pull, 0 = no jump at all up there)
const GJ_NEAR = PL;                   // 32 u: within this distance of the pivot you get the full jump. (Jumping with UP held lifts you a little before the hook lands: keep this above that)
const GJ_FAR = 3 * PL;                // 96 u: from this distance up you get the weakest jump (GJ_AIR_SCALE)

// --- Chain: spamming grapple jumps ramps the strength up ----------------------------------------------------------------------------------------------------------
// chain factor = min(GJ_MAX, GJ_START x GJ_GROWTH ^ n), n = grapple jumps already in the chain. Then it multiplies LIFT_V above.
const GJ_START = 1;                 // chain factor of the first jump (40% of full strength)
const GJ_GROWTH = 1.5;                // each further jump in the chain is 10% stronger than the one before (0.4, 0.44, 0.48, 0.53 ...)
const GJ_MAX = 1;                     // ceiling on the chain factor; with the numbers above it is reached on the 11th jump (0.4 x 1.1^10 = 1.04)
const GJ_CHAIN_T = 5;               // s: if this long passes since the last grapple jump landed, the chain resets to jump 1

// --- Direction ----------------------------------------------------------------------------------------------------------------------------------------------------
const HOP_AIM = 0.5;                  // sideways share of the pull's direction. The pull points away from the pivot; the horizontal part is scaled by this, then it is renormalised.
                                      //   Pivot straight below: no effect (straight up). Pivot below-and-behind (slopes, standing off to the side): 1 = full diagonal, 0 = always straight up

// =====================================================================================================================================================================
// 5  GRAPPLE FLOAT & ROPE
// A surface rope is a LEASH: a maximum length, nothing more. Stretched past it, it acts as a spring that pulls you back; shorter than it, it is slack. On top of that, a
// "float" holds you above a floor pivot at the rope's length: below that point a second spring pushes you back up. The two together make the bob.
// =====================================================================================================================================================================

// --- The rope spring (past the rope's length) ---------------------------------------------------------------------------------------------------------------------
const KS = 100;                       // stiffness (force per u of stretch). Higher = snaps back harder and stops you sooner, so kicks and jumps overshoot less / lower = long, stretchy swings
const DAMP = 0.75;                     // damping while the rope is being STRETCHED (the way back is undamped on purpose, so the pull-back keeps its energy). Higher = overshoot dies out faster
const STRETCH_X0 = 500;               // the rope stiffens as it stretches: its force is multiplied by (1 + stretch / this). Smaller = stiffens sooner = a harder wall past the rope's length
const HEAVY_KS = 0.25;                 // multiplier on the rope's AND the float's stiffness while WEIGHT is held (1 = weight changes nothing, 1.5 = a firmer rope while weighted)
const RETURN_DAMP = 1;                // brakes the pull-back while you are heading toward the pivot (surface ropes only). Higher = softer, slower rubberband
const WALL_KICK_SCALE = 0.5;          // weight kick strength on walls / ceiling / net / ledges (1 = same as floor ropes)
const WALL_KS_SCALE = 0.7;            // rope spring stiffness on those surfaces (1 = same as floor ropes)

// --- The float (below the rope's length: holds you above the pivot) -----------------------------------------------------------------------------------------------
const TAUT_K = 110;                   // float stiffness: how hard it pushes you back up when you sink below the float point. Higher = a stiffer, higher-frequency bob
const TAUT_DAMP = 18;                 // braking on the way DOWN through the float zone. THE UNDERSHOOT KNOB: 12 = sink ~1 PL and bob a few times, 18 = sink ~0.7 PL and bob about once,
                                      //   30+ = barely sink. Remember the float point of a floor jump is only ~1 PL off the floor, so a big undershoot reaches the floor
const TAUT_MIN_NY = 0.9;    // float starts at ~26° off vertical (was 0.5 = 60°)
const TAUT_FADE = 0.08;     // fully on by ny = 0.98 (~11° off vertical)

const TAUT_CENTER = 6;                // while floating in the air, how hard you are pulled back over the pivot sideways. Higher = you hang straight above it
const TAUT_DRAG = 3;                  // while floating in the air, sideways speed lost per second. Higher = sideways speed dies faster

// --- The bob zone: a little sag is allowed just under the float point --------------------------------------------------------------------------------------------
const BOB_DEPTH = PL/ 4;              // u below the float point where the float spring is only BOB_SOFT x as stiff (a gentle landing for the sag)
const BOB_KICK_BONUS = 6;             // extra u of bob zone right after a weight kick (fades over DRIB_T s), so a kick can sink you a little before the float catches you
const BOB_SOFT = 0.25;                // spring strength inside the bob zone (0.25 = a quarter as stiff). Lower = a softer, deeper sag

// --- The post-kick window (what a weight kick does to the float) --------------------------------------------------------------------------------------------------
const DRIB_T = 0.45;                  // s: how long the post-kick window lasts (the bob zone is wider, and DRIB_FLOAT_FADE applies)
const DRIB_FLOAT_FADE = 1;            // a below-float press now fully switches the float off, so you fall to the pivot
const DRIB_BELOW_TOL = PL;            // u under the float point where a press still kicks you upward

const FLOAT_RELEASE_DEPTH = PL/3;       // u under the float point where the float lets go (dribble)
const FLOAT_OFF_RATE = 25;            // how fast (per second) the float fades OUT when DRIB_FLOAT_FADE asks for it (only matters if you raise DRIB_FLOAT_FADE)
const FLOAT_ON_RATE = 3;              // how fast (per second) the float fades back IN afterwards. Lower = a longer, floppier recovery

// =====================================================================================================================================================================
// 6  WEIGHT KICK (press WEIGHT while grappling): the bob
// Every press tries to throw you away from the pivot, about WEIGHT_KICK_REACH u past the float point. The rope then pulls you back like a rubber band: the further past the
// float point, the harder. You swing back, can sink a little under the float point on the momentum, and keep bobbing (damped by TAUT_DAMP) until you settle there.
// A press tops you up to the kick's speed rather than adding on top of what you have, and it fades out the further you already are, so spamming cannot snowball:
//   outward speed after a press = WEIGHT_KICK x (1 - how far past the float point you are / WEIGHT_KICK_REACH), if you were slower than that.
// =====================================================================================================================================================================
const WEIGHT_KICK = 500;              // u/s of outward speed a press tries to reach, from the float point. THE main knob for how hard a kick throws you:
                                      //   300 = ~1 PL out | 600 = ~1.6 PL | 800 = ~2 PL (default) | 1000+ = hard enough to slam you right down to the pivot on the way back
const WEIGHT_KICK_REACH = 10 * PL;     // u past the float point where a press stops adding anything (the cap on how far a second kick can throw you). Raise = allows bigger stacked bobs
// --- Floor weight mechanics: HYPER, and XERIC(see auraStep() in physics/player-grapple.js) ---
// HYPER = standing on the floor holding WEIGHT + GRAPPLE (also counts in passing, as a weighted floor grapple jump leaves the floor).  XERIC = standing on the floor holding WEIGHT
// without the grapple.  Both are auras that act on every OTHER player.
// (QUAKE is only the seesaw floor's pop, see terrain.js; Xeric soaks most of it up.)
const HYPER_LINGER = 0.3;             // s a hyper stays active after the owner lets go or leaves the floor (the window a weighted grapple jump launches inside)
const HYPER_LITE = 0.4;           // how strong a hyper from holding the grapple on the floor WITHOUT weight is, as a fraction of a weighted one (1 = same, 0 = none). It scales each bonus (HYPER_REACH / HYPER_DRIVE / HYPER_KICK): bonus = 1 + (HYPER_x - 1) x strength. Strengths from different players ADD.
const HYPER_DRIVE = 1.6;              // multiplier on the grapple-jump pull (its acceleration AND top speed) of any other player while a hyper is active
const HYPER_REACH = 1.6;              // multiplier on how far a grapple jump's rope reaches (GJ_REACH_GROUND) when its hook lands during another player's hyper: the faster pull needs room to carry them higher
const HYPER_KICK = 1.3;               // multiplier on the weight-kick strength of any other player while a hyper is active

const XERIC_LINGER = 0.15;            // s a xeric stays active after the owner lets go of weight / leaves the floor
const XERIC_KICK = 0.15;              // share of a weight kick other players keep while a xeric is active (0.15 = practically a misfire)
const XERIC_JUMP = 0.3;               // share of a WEIGHTED grapple jump's pull other players keep while a xeric is active
const XERIC_QUAKE = 0.2;              // share of the seesaw pop's speed a player standing on the floor keeps while THEY hold xeric (0 = fully absorbed, 1 = no defense)

const FLOOR_FX_TEAMMATES = true;         // false =  hyper / xeric auras spare the owner's teammates ("all other players" = true)
const BOOST_FX = 0.4;                 // s the burst lasts on a player whose jump / kick was just boosted by another player's hyper (display only)
const FIZZLE_FX = 0.45;               // s the burst lasts on a player whose weighted jump / kick was just cut by another player's xeric (display only)
const PRIME_T = 0.1;                  // s a WEIGHT press stays "primed" after you let go: a grapple that lands inside this window gets its kick at once (WEIGHT held = always primed)
// Things elsewhere that shape the bob: KS (rubber band above), TAUT_DAMP / TAUT_K / BOB_* (below the float point), G and HEAVY_KS (gravity is x1.35 while WEIGHT is held), DOWN (fast-fall).

const KICK_STEEP = 1;   // up / down held: the vertical share of the kick is multiplied by this (higher = steeper)
const KICK_FLAT = 0.35;   // left / right held: the vertical share is multiplied by this (lower = flatter)
const KICK_STEER = 1;   // left / right held: extra sideways push toward the held direction
// =====================================================================================================================================================================
// 7  PIVOT SLAM
// When you come back down onto the floor right at a floor/slope pivot (within PIVOT_ZONE of it), the speed the floor would absorb is turned into sideways speed along the
// surface instead (a rotation, so your speed is kept) and sends you out the other side. This is what a hard fall onto the pivot does.
// =====================================================================================================================================================================
const PIVOT_ZONE = 2 * PL;            // how close to the pivot (u) you must land for the slam to turn into sideways speed. Bigger = it works from further away
const PIVOT_MIN_HIT = 30;             // the slowest impact (u/s into the floor) that counts as a slam. Raise = gentle landings never trigger it
const PIVOT_TRANSFER = 0.85;          // share of the absorbed speed turned into sideways speed (1 = all of it, 0 = a normal landing)
const PIVOT_TURN_KEEP = 1;            // share of your existing sideways speed kept when you change direction across the pivot (1 = all, 0 = the old behavior)
// =====================================================================================================================================================================
// 8  DEATH BALL & TETHER
// =====================================================================================================================================================================
// --- The ball itself ------------------------------------------------------------------------------------------------------------------------------------------------
const BALL_G = 150;                   // ball gravity (u/s^2). Lower = a floatier ball
const BALL_VMAX = 1200;                // ball speed cap (u/s) in normal play (hard hits can raise it for a while)
const BALL_HARD_MAX = 6000; // the death ball's only speed limit: a safety ceiling, far above normal shots (BALL_VMAX is now just the reference speed for effects)
const BALL_STEP_U = 10.5; // a ball moving further than this in one tick is moved in several small steps, so it cannot pass through thin walls
const BALL_R = PL/2;                    // ball radius (u)
const BALL_M = 0.25;                  // ball mass against a player's 1: players knock it around easily. Also how the decoys and crash shots weigh it
const BALL_I = 0.25 * BALL_M * BALL_R * BALL_R; // spin inertia (was 6x that: lower = spins up easier)
const BALL_W_MAX = 200;                // top spin speed (rad/s; it was a hard-coded 45)
const BALL_SPIN_DRAG = 0;              // spin lost per second in the air (share). Was a hard-coded 0.3. 0 = spin never fades in flight
const BALL_ROLL_DRAG = 0.15;           // how fast the ball slows rolling on the floor (per second, share of speed lost). The original was 0.4; lower = rolls further
const BALL_MAGNUS = 0.001;             // curve from spin (1/rad). Acceleration = BALL_MAGNUS * spin * speed, always sideways to the flight, so it bends the path without adding speed. 0 = off
const BALL_FLICK = 0.5;        // release flick: spin added (rad/s) per rad/s of the ball's sideways whip (sideways speed / ball radius). Higher = bigger spin from a release
const BALL_FLICK_MIN = 300;  // sideways speed (u/s) under which a release adds nothing, so gentle drops stay clean
const BALL_FLICK_MAX = 150;  // most spin (rad/s) one release can add

// --- The tether: grappling the ball (or a decoy) ------------------------------------------------------------------------------------------------------------------
// Same elastic rope as on platforms (progressive spring, firmer with weight) but much stiffer, so the stretch stays small and the maximum length is enforced. Inside
// that length the rope is slack and does nothing: the ball and the player can move toward each other freely.
const KB = 200;                       // tether stiffness (the ball's version of KS). Higher = the leash is harder
const DB = 0.25;                       // tether damping while it is being stretched (the ball's version of DAMP)
const BALL_RIGID = 0.5;               // share of the outward speed the rope cancels outright; the spring takes the rest. 1 = a hard rod, 0 = pure spring
const BALL_PULL = 0.5;                   // share of the tether's pull the PLAYER feels, against the ball's 1/BALL_TM. 1 = equal and opposite (momentum conserved): you and the ball orbit each other like two bodies under gravity. 0.25 was the old "ball circles a fixed post" feel; 0 = a weightless ball you cannot be dragged by
const BALL_TM = 0.5;                  // ball mass as the tether sees it (higher = the rope moves the ball less and you more)

// =====================================================================================================================================================================
// 9  COLLISIONS
// =====================================================================================================================================================================
// Crash shot: a player who touches the death ball dies, but first collides with it like two pool balls: an elastic collision along the line between their centers,
// momentum conserved with the player's mass PLAYER_M against the ball's BALL_M. CRASH_E is the restitution (1 = perfectly elastic, no energy lost).
const PLAYER_M = 1;                   // a player's mass in collisions with the ball and decoys
const CRASH_E = 0.25;                 // restitution of a crash into the ball: higher = the ball is hit harder
const PLAYER_BOUNCE = 0.9;            // restitution when two players collide: 1 = attacker stops dead and the victim takes all the speed, 0 = they stick together and share it (was 0.4)
const IMPACT_V0 = 260;                // the slowest impact (u/s) that throws sparks when a player hits something
const IMPACT_V1 = 1000;               // the impact speed (u/s) that gives the biggest spark burst (display only; sparks scale between V0 and V1)

// =====================================================================================================================================================================
// 11  MATCH
// =====================================================================================================================================================================
// Sides: normally team 0 (Blue) defends the left goal and team 1 (Red) the right. Every SWAP_EVERY points they trade places (see maybeSwapSides in game/rules.js).
// sideSwap(n) turns a team into the side it is on (0 left, 1 right) and a side into the team on it: swapping is its own inverse, so one function does both.
let sidesSwapped = false;             // true while the teams have traded sides (changes during a match; not a tuning number)
const sideSwap = n => (sidesSwapped ? 1 - n : n);

// ---- Echo helper (kept here because the specials' own files call it and some tests load only constants.js) ----
// Is this player's copy of `id` the one running right now? Whatever it creates is tagged `echo`, so it is a second instance beside the real one (the per-player limits, one decoy / PEG_MAX / MINE_MAX..., count the two sets apart).
const echoIs = (p, id) => !!(p && p.echo && p.echo.id === id);
