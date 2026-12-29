// PHYSICS - special-constants.js: every tuning number for the special abilities (Dash ... Thorns), plus the ABILITY table the cooldowns are read from.
// Split out of constants.js (it was section 10 there). Loaded right AFTER constants.js and before terrain.js: it uses PL, G, H, DT ... from constants.js, and nothing in constants.js uses these.
// Order matters a little: a constant can only use constants defined ABOVE it, and the ABILITY table has to stay at the bottom because it reads every cooldown.

// =====================================================================================================================================================================
// 10  SPECIAL ABILITIES
// =====================================================================================================================================================================
// --- Shared ------------------------------------------------------------------------------------------------------------------------------------------------------
// Ability timing: cast = seconds from pressing the key until the effect happens; cd = cooldown (s) that starts when the effect happens, on top of each
// ability's own reset rule (dash: once per trip off the floor). The ABILITY table itself is at the bottom of this section (it reads every cooldown).
const START_CD = 1;                   // share of each ability's full cooldown still running at the start of a round (0 = ready at once, 1 = full cooldown)

// --- Dash --------------------------------------------------------------------------------------------------------------------------------------------------------
const DASH_V = 500;                   // dash impulse (u/s) in the arrow direction(s) held
const DASH_FX = 0.6;                  // how long (s) the dash streak is drawn (display only)
const DASH_CAST = 0.1;                // s from pressing until the dash happens
const DASH_COOLDOWN = 5;              // s before the next dash (on top of: one dash per trip off the floor)

// --- Plinko ------------------------------------------------------------------------------------------------------------------------------------------------------
const PEG_R = PL / 2;                 // plinko peg radius (u): half a player's size (r 8 vs 16). Bounce strength = the hatchet's (PAD_*)
const PEG_GRAPPLE = true;         // plinko pegs can be grappled (a fixed point like a ledge: wall-style tether, no grapple jump). false = pegs are not grappleable
const PEG_MAX = 2;                    // pegs per player: placing a new one removes the oldest
const PEG_LIFE = 10;                  // seconds a peg lasts before it fizzles out
const PLINKO_CAST = DASH_CAST;        // s from pressing until the peg is placed (same as dash)
const PLINKO_COOLDOWN = 5;            // s before the next peg

// --- Marionette --------------------------------------------------------------------------------------------------------------------------------------------------
// Hold the special key to aim (the arrow(s) are read live while it is held), release to shove the death ball that way. Releasing with no direction cancels it and spends
// nothing; letting go of the arrows up to MARIONETTE_GRACE s before the key still counts (so releasing both together does not lose your aim). A tap with an arrow held fires at
// once. The shove cancels the ball's motion against it first, like dash does. The cooldown starts when it fires.
const MARIONETTE_GRACE = 0.1;         // s: letting go of the arrows this long before the key still counts as aiming
const MARIONETTE_COOLDOWN = 10;       // s before the next shove
const MARIONETTE_V = 500;             // shove speed (u/s) added to the ball
const MARIONETTE_FX = 0.6;            // length (s) of its streak effect (display only)

// --- Decoy -------------------------------------------------------------------------------------------------------------------------------------------------------
// A 1 s cast. At the end a lookalike ball appears where you stood when you pressed. It has the death ball's physics and can be grappled, thrown and scored with, but it
// never kills. Unlike the death ball it is also a solid body: it collides with players, the death ball and other decoys (DECOY_BOUNCE_*: 0 = dead stop, 1 = perfectly bouncy; the
// ball is light, BALL_M against a player's 1, so players knock it around). One per player: casting again (once DECOY_COOLDOWN has run out) removes the old one and puts a new
// one at the new spot. The cooldown starts when the decoy appears.
const DECOY_CAST = 1;                 // s from pressing until the decoy appears
const DECOY_COOLDOWN = 5;             // s before the next decoy
const DECOY_BOUNCE_PLAYER = 1;        // bounciness of a decoy against players (0 = dead stop, 1 = perfectly bouncy)
const DECOY_BOUNCE_BALL = 1;          // bounciness of a decoy against the death ball and other decoys
const DECOY_TELL = false;             // true = draw a dashed ring in the caster's color around the decoy (false = a perfect lookalike)
const DECOY_VEIL_E = 1;             // how much of its speed a decoy keeps when it bounces off a veil

// --- Arrow -------------------------------------------------------------------------------------------------------------------------------------------------------
// Hold the special key to charge (ARROW_CHARGE_T s to full), release to fire along the aim. LEFT / RIGHT turn it at ARROW_TURN rad/s; a double tap within ARROW_DBL_T s snaps it.
// The death ball / decoys gain ARROW_BALL_K x the arrow's velocity; an enemy is knocked back by ARROW_KNOCK x it (ARROW_KILLS = true kills instead).
const ARROW_CHARGE_T = 1;           // s to charge to full
const ARROW_V_MIN = 300;              // launch speed (u/s) of an uncharged arrow
const ARROW_V_MAX = 1200;             // launch speed (u/s) at full charge
const ARROW_G = G;                    // gravity on a flying arrow (u/s^2). Lower = flatter shots
const ARROW_TURN = 2.2;               // how fast LEFT / RIGHT turn the aim (rad/s)
const ARROW_DBL_T = 0.25;             // s: a double tap within this snaps the aim
const ARROW_COOLDOWN = 2;             // s before the next arrow
const ARROW_R = PL / 4;               // arrow radius for hitting things (u)
const ARROW_BALL_K = 0.6;             // the death ball / decoys gain this share of an arrow's velocity
const ARROW_KNOCK = 0.75;             // an enemy hit is knocked back by this share of the arrow's velocity
const ARROW_KILLS = false;            // true = an arrow kills an enemy outright instead of knocking it back
const ARROW_LIFE = 10;                // s a loose arrow lasts
const ARROW_STICK_T = 5;              // s an arrow stays stuck in a wall (standing on it counts as ground)
const ARROW_LEN = PL;                 // drawn length (u)
const ARROW_HALF_W = PL / 6;          // half the drawn width (u) = its collision thickness
const ARROW_SPENT_K = 0.15;           // share of its speed a spent arrow keeps
// Arrows as bodies: loose arrows can be pushed by an Explode blast, swatted by a bat and bumped by players (see arrowKnock / arrowBumpPlayers in physics/arrows.js).
const ARROW_DEFLECT_TEAM = true;      // a batted arrow becomes the batter's team's arrow (it can now hit the player who fired it)
const ARROW_REARM = true;             // a spent arrow that is knocked by a bat or a blast can hit an enemy again
const ARROW_IMMUNE_T = 0.3;           // s a knocked arrow cannot be hit by another bat / blast (stops a swing hitting it on several ticks)
const ARROW_GHOST_T = 0.05;           // s a dislodged arrow ignores terrain, so it can leave the wall it was stuck in
const ARROW_KNOCK_LIFE = 4;           // a knocked arrow lives at least this long (s)
const ARROW_VCAP = 1800;              // top speed of an arrow after any impulse (u/s)
const ARROW_BUMP_E = 0.6;             // player bump: restitution
const ARROW_BUMP_GRACE = 0.2;         // the shooter cannot bump their own arrow for this long after firing (s)
const BAT_ARROW_V = 500;              // bat vs arrow: flat speed added (u/s)
const BAT_ARROW_KEEP = 1;             // bat vs arrow: share of the arrow's own speed kept
const BAT_ARROW_VMAX = 1600;          // bat vs arrow: speed cap (+ BAT_VMAX_CHARGE at full charge)
const BAT_HITS_STUCK_ARROWS = true;   // the bat can dislodge arrows that are stuck in a wall
const PEG_ARROW_E = 1;                // restitution of an arrow on a peg: 1 = a perfect mirror bounce, <1 loses speed, >1 gains it
const PEG_CLAIMS_ARROWS = false;      // true = a deflected arrow becomes the peg owner's team's arrow (it can then hit the shooter, and a spent arrow is re-armed)

// --- Bat ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Hold the special key to charge (BAT_CHARGE_T s to full; a tap is a weak swing), release to swing. The swing is a SEMICIRCLE (BAT_ARC rad) centred on the direction held
// (read live while charging, the last one held counts; none ever held = toward the death ball), so it can be tilted anywhere round the player. The bat starts at one end of the
// arc, sweeps through the aim and finishes at the other end (BAT_T s in all). It is only drawn, it is not a body. Every target (death ball, decoys, other players, teammates too if
// BAT_HITS_TEAMMATES) whose centre lies inside the half-disc (out to BAT_REACH) is hit once, the moment the bat's sweep passes it.
// Ball / decoy hit: speed = (BAT_V + BAT_KEEP x the speed it had) x (1 + BAT_CHARGE_BONUS x charge), capped at BAT_VMAX (+ BAT_VMAX_CHARGE x charge), sent along the aim
// (BAT_AIM_W: 1 = exactly the direction held, 0 = straight away from the batter), plus BAT_CARRY x the batter's velocity. Big hits raise the ball's speed cap like a hatchet hit.
// Player hit: the same with BAT_PLAYER_V / BAT_PLAYER_KEEP / BAT_PLAYER_VMAX.
const BAT_T = 0.2;                    // s the swing takes
const BAT_COOLDOWN = 4;               // s before the next swing (starts when the swing ends)
const BAT_REACH = PL * 2;             // bat tip distance from the player's centre (u)
const BAT_ARC = Math.PI;              // total swept arc (rad; PI = semicircle)
const BAT_HIT_MARGIN = 0.08;          // extra angular forgiveness on each sweep step (rad)
const BAT_WIND = 0.35;                // extra pull-back at full charge (rad, drawn only: the hit arc stays BAT_ARC)
const BAT_CHARGE_T = 2;               // s to full charge
const BAT_CHARGE_BONUS = 1;           // power added at full charge (0.5 = +50%, 1 = double)
const BAT_V = 700;                    // ball: flat speed added (u/s)
const BAT_KEEP = 1.25;                // ball: share of its own speed kept (above 1 = the swing speeds a moving ball up)
const BAT_CARRY = 0.75;                // ball: share of the batter's own velocity added
const BAT_VMAX = 3600;                // ball: speed cap (u/s)
const BAT_VMAX_CHARGE = 250;          // ball: extra cap at full charge
const BAT_AIM_W = 1;                  // ball: aim vs away blend (1 = exactly the direction held, 0 = straight away from the batter)
const BAT_FX = 0.6;                   // streak length (s) drawn after a hit (display only)
const BAT_PLAYER_V = 700;             // player hit: flat speed added (u/s)
const BAT_PLAYER_KEEP = 1.25;          // player hit: share of the player's own speed kept
const BAT_PLAYER_VMAX = 3600;         // player hit: speed cap (u/s)
const BAT_HITS_TEAMMATES = true;      // the bat hits your teammate too
const BAT_OVERCHARGE = true;          // a fully charged swing that hits a player also overcharges them (false = off)
const BAT_OVERCHARGE_MIN = 1;         // how charged the swing must be (0..1; 1 = full charge only)

// --- Barbwire ----------------------------------------------------------------------------------------------------------------------------------------------------
// Hold the special key to make your grapple rope (the hook in flight, then the tether) lethal: any other player whose body touches it dies (teammates too if
// BARBWIRE_HITS_TEAMMATES). It only does anything while a rope is out, but the clock runs the whole time the key is held. Letting go (or BARBWIRE_MAX_T s, whichever comes first)
// starts the cooldown, which is proportional to how long it was held: BARBWIRE_CD_RATIO x the hold time (a quick tap costs almost nothing, a full hold costs BARBWIRE_MAX_T x ratio).
const BARBWIRE_MAX_T = 4;             // longest hold (s)
const BARBWIRE_CD_RATIO = 2;          // cooldown seconds per second held
const BARBWIRE_HALF_W = 2;            // half the rope's lethal thickness (u)
const BARBWIRE_HITS_TEAMMATES = true; // the wire kills your teammate too

// --- Warp --------------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to drop a marker where you stand (placing is free and instant, and a marker stays until it is used or the round ends). A dashed line is drawn from you to
// it. Press again to teleport to the marker: position only, so velocity (all your momentum) is kept. Your grapple stays attached (the rope's normal leash rules apply from the new spot). The cooldown (WARP_COOLDOWN s) starts at the teleport; a second press while it runs does nothing, and the marker waits. WARP_FX = how long the arrival / departure rings last.
const WARP_COOLDOWN = 10;             // s before the next teleport
const WARP_FX = 0.75;                  // how long (s) the arrival / departure rings last (display only)

// --- Awakened ----------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to power up for AWAKENED_T s; when it wears off the cooldown (AWAKENED_COOLDOWN s) starts. While awake: the grapple meter does not drain, you cannot
// be overcharged (a lockout already running is cleared as you awaken), the Death Ball cannot kill you (it bounces you off instead) and your crashes hit AWAKENED_CRASH times as hard:
// the push you give a ball, a decoy or another player is multiplied (see crashPush in collision.js). Pressing again while awake does nothing.
const AWAKENED_CRASH = 3;             // multiplier on the push your crashes give while awake
const AWAKENED_T = 10;                // s the power-up lasts
const AWAKENED_COOLDOWN = 15;         // s before the next power-up (starts when it wears off)

// --- Explode -----------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to blast everything whose centre is within EXPLODE_R + its own radius of you: every other living player (teammates too), the Death Ball and every
// decoy. The kick is ADDITIVE (it is added to the body's velocity, nothing is cancelled) and it gets stronger the closer the body is to you:
//   kick = EXPLODE_KICK_MIN (right at the edge) .. EXPLODE_KICK_MAX (dead centre), shaped by EXPLODE_FALLOFF (1 = linear, >1 = the strength stays low until it is really close).
// Amplify: a body that is already moving is pushed along its OWN motion, not just straight away from you, so exploding while you swing the ball makes the shot faster.
//   EXPLODE_AMP_BLEND = how far the push direction follows the body's motion (0 = always radial, 1 = fully along its motion), reached at EXPLODE_AMP_SPEED u/s;
//   EXPLODE_AMP_GAIN  = extra speed added on top, as a share of the body's current speed (0.5 = a ball doing 800 u/s gets +400 u/s more).
//   Only the part of its motion that is NOT toward you counts (a body flying into you is pushed out sideways / away, never deeper in).
// If anyone dies within EXPLODE_WINDOW s of the blast, Explode's cooldown drops to zero at once. Every new round resets all cooldowns, so a refund earned by the death that ENDS the
// round (always the case in 1v1) would be lost: with EXPLODE_CARRY on, you start the next round with Explode ready.
// EXPLODE_FX = how long the blast is drawn (crisp zone circle, shock rings, motion lines).
const EXPLODE_R = 3 * PL;             // blast radius (u), measured from your centre to the other body's centre minus its own radius
const EXPLODE_COOLDOWN = 10;          // s before the next blast
const EXPLODE_WINDOW = 5;             // s after a blast in which a death refunds the cooldown
const EXPLODE_CARRY = true;           // a refund earned by the death that ends a round carries into the next round
const EXPLODE_FX = 0.75;               // how long (s) the blast is drawn (display only)
const EXPLODE_KICK_MIN = 400;         // kick (u/s) at the very edge of the blast
const EXPLODE_KICK_MAX = 1600;        // kick (u/s) dead centre
const EXPLODE_FALLOFF = 1.2;          // shape of the kick between edge and centre (1 = linear, higher = stays weak until really close)
const EXPLODE_AMP_BLEND = 0.5;        // how far the push follows the body's own motion (0 = always straight away from you, 1 = fully along its motion)
const EXPLODE_AMP_SPEED = 900;        // body speed (u/s) at which that blend is fully reached
const EXPLODE_AMP_GAIN = 0.5;         // extra speed added on top, as a share of the body's current speed

// --- Hopper ---
const HOPPER_MOVE = 1;                // share of normal run acceleration and top speed
const HOPPER_CRAWL = 1000;            // u/s you can crawl along a surface you are stuck to
const HOPPER_CRAWL_FINE = 400;        // u/s you can crawl along a surface you are stuck to while holding the weight key (for fine positioning)
const HOPPER_HOP_V = 2400;            // hop speed (u/s)
const HOPPER_HOP_T = 1;               // longest a hop can last (s), a safety timeout
const HOPPER_GRACE = 1;               // s you stay stuck after a hop lands without holding the key (so you can chain hops)
const HOPPER_COOLDOWN = 5;            // s, starts when the hop starts

// --- Boomerang ---    
const BOOMERANG_MAX = 10;              // most one player can have out at once (2 volleys)
const BOOMERANG_VOLLEY = 3;            // thrown per press
const BOOMERANG_FAN = 0.75;             // rad, total spread of launch angles across the volley
const BOOMERANG_RANGE_SPREAD = 1;    // outer boomerangs go this much farther / inner ones shorter (0.5 = +/-25%)
const BOOMERANG_COOLDOWN = 4;        // s between throws
const BOOMERANG_HOLD = true;
const BOOMERANG_V = 1000;
const BOOMERANG_RANGE = 1000;
const BOOMERANG_TURN = 2;
const BOOMERANG_BACK_V = 600;         // slower return = harder shove
const BOOMERANG_BACK_ACC = 600;
const BOOMERANG_BACK_TURN = 5;
const BOOMERANG_BACK_GROW = 5;
const BOOMERANG_BACK_COMMIT = 1;     // rad: past this the return loops round instead of U-turning
const BOOMERANG_CATCH = 2;
const BOOMERANG_LIFE = 15;
const BOOMERANG_R = PL / 3;
const BOOMERANG_M_OUT = 0;         // outbound: practically no push
const BOOMERANG_E_OUT = 0;
const BOOMERANG_M_BACK = 0.5;         // return: each one is a real shove (ball takes ~half the closing speed per hit)
const BOOMERANG_E_BACK = 0.05;
const BOOMERANG_SOLID_TEAMMATES = true;
const BOOMERANG_SPIN = 20;

// --- Portal ------------------------------------------------------------------------------------------------------------------------------------------------------
// Hold the special key to anchor a portal where you stand, LEFT / RIGHT turn it (it starts pointing up; a double tap on an arrow key snaps it), release to open it. Two portals of yours
// are linked: anything whose centre is inside one (players, the death ball, decoys, arrows, boomerangs) comes out of the other, just outside it, heading the way it points, at the
// speed it had. There is no front or back: things enter from any angle. A third portal closes your oldest. Everyone can use everyone's. A player who ends up outside the side walls
// (behind a goal alcove) dies. See physics/portals.js.
const PORTAL_R = PL;                  // radius (u) of a portal: 1 player length
const PORTAL_MAX = 2;                 // portals per player: opening another closes the oldest
const PORTAL_TURN = 3;                // how fast LEFT / RIGHT turn the aim (rad/s)
const PORTAL_DBL_T = 0.25;            // s: a double tap within this snaps the aim
const PORTAL_COOLDOWN = 1;          // s before you can start the next one (it starts when one opens)
const PORTAL_MIN_V = 120;             // u/s: slowest a body leaves a portal (something that drifted in is still pushed out along the arrow)
const PORTAL_EXIT_GAP = 3;            // u: a body comes out this far beyond the exit disc's edge (edge to the body's rim)
const PORTAL_FX = 0.5;                // s the flash on a portal lasts when something goes through (display only)

// --- Swap --------------------------------------------------------------------------------------------------------------------------------------------------------
// Hold the special key to open a cone of vision in front of you, LEFT / RIGHT turn it (a double tap on an arrow key snaps it), release to swap places with the NEAREST thing in the cone,
// or the FURTHEST if weight is held when you let go. Players, the death ball, decoys, arrows in flight and boomerangs all count. Position only: everyone keeps their own velocity. See physics/swap.js.
const SWAP_RANGE = 40 * PL;           // how far the cone reaches (u): about half the arena
const SWAP_HALF = 0.3;                // half the cone's angle (rad): 0.5 = a cone about 57 degrees wide
const SWAP_TURN = 2;                  // how fast LEFT / RIGHT turn the aim (rad/s)
const SWAP_DBL_T = 0.25;              // s: a double tap within this snaps the aim
const SWAP_COOLDOWN = 10;              // s after a swap that happened
const SWAP_MISS_CD = 0.5;             // s after letting go with nothing in the cone (stops key-mashing, costs almost nothing)
const SWAP_FX = 0.5;                 // s the swap flash lasts (display only)

// --- Smoke Screen ------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to wrap yourself in a cloud of smog that follows you for SMOKE_T s; when it clears the cooldown (SMOKE_COOLDOWN s) starts. To the OTHER team's screen the cloud
// hides everything inside it (players, the ball, decoys, arrows, boomerangs, pegs, ropes, effects) and your key hints on the wall show no key pressed. Your own team sees through it.
// The smog changes nothing in the physics: it is pure information (only player.smokeT is kept, so it travels in snapshots). Pressing again while it is out does nothing.
const SMOKE_R = 8 * PL;               // radius of the cloud (u), centred on the player
const SMOKE_T = 5;                    // s the cloud lasts
const SMOKE_COOLDOWN = 10;            // s before the next one (starts when the cloud clears)
const SMOKE_FADE = 0.4;               // s the cloud takes to billow out and to thin away (display only)

// --- Swerve (id 'swerve', formerly Pong) ---------------------------------------------------------------------------------------------------------------------------------------------------------
// NOTE: Swerve is now the spin booster whose numbers live in physics/ball.js (SWERVE_SPIN_MULT, SWERVE_TURN...). Only SWERVE_COOLDOWN below is still used; SWERVE_T / E / MIN_V / MU / FLICK_* are left over from the old table-tennis version, which was:
// Press the special key: for SWERVE_T s the floor, slopes, ceiling and goal walls (not the net, the hatchet or the tunnels) are table-tennis rubber for the death ball and decoys.
const SWERVE_T = 8;               // s the rubber lasts
const SWERVE_COOLDOWN = 5;       // s before the next one (starts when it wears off)
const SWERVE_E = 0.85;            // bounce: share of the speed into a surface that comes back out
const SWERVE_MIN_V = 25;          // u/s: slower impacts just land and roll (no tiny bounces as the ball settles)
const SWERVE_MU = 2.0;            // grip: the most sideways speed one bounce can change is SWERVE_MU * (1 + SWERVE_E) * impact speed. Higher = spin steers the ball harder
const SWERVE_FLICK_MULT = 2;      // BALL_FLICK is multiplied by this while Swerve is on
const SWERVE_FLICK_MAX_MULT = 2;  // BALL_FLICK_MAX is multiplied by this while Swerve is on

// --- Mines ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to plant a mine on the nearest surface (MINE_CAST s). Hold weight and press the special key to blow up all your mines: everything within MINE_R of a mine
// is pushed away from it, harder for a stacked mine, and the pushes of nearby mines add. See physics/mines.js.
const MINE_CAST = 0;            // s to plant one
const MINE_DRAW_R = PL;         // dome radius (u) of a single mine. Raise it for bigger mines
const MINE_DRAW_STACK = 1.5;    // extra radius per additional mine in a stack
const MINE_MAX = 10;           // most mines one player can have out (a stack of 3 counts as 3)
const MINE_REACH = 2 * PL;      // a surface must be this close to your centre to start planting
const MINE_LEASH = 5 * PL;      // drift further than this from the spot while planting and the plant is cancelled
const MINE_STACK_R = 2 * PL;    // a new mine this close to one of your own joins it
const MINE_STACK_FACTOR = 1.7;  // EXPONENTIAL stacking: a stack of n kicks MINE_STACK_FACTOR^(n-1) times one mine (1, 1.7, 2.9, 4.9, 8.3, 14 ...). A single mine is far weaker than Explode, 3 about match it, and from 4-5 up it beats it
const MINE_R = 2 * PL;          // blast radius: from the mine to the edge of the body
const MINE_KICK_MIN = 150;      // u/s per mine at the very edge of the blast
const MINE_KICK_MAX = 500;      // u/s per mine dead centre
const MINE_FALLOFF = 1.2;       // shape between edge and centre (1 = linear, higher = stays weak until really close)
const MINE_KICK_CAP = 6000;     // most one blast can give one body, however many mines are near it
const MINE_COOLDOWN = 4;        // s after planting or blasting before the key can plant again
const MINE_FX = 0.5;            // s the blast ring is drawn (display only)

// SPLIT
const SPLIT_BASE_R = 16, SPLIT_FACTOR = 0.5, SPLIT_MIN_S = 0.25, SPLIT_MAX = 4; // a full-size radius; each split halves; smallest body; most bodies
const SPLIT_KICK = 140, SPLIT_HOP = 120;                    // u/s the two halves fly apart / the copy hops up
const SPLIT_LOCK = 0.6, SPLIT_SWITCH_LOCK = 0.25, SPLIT_MERGE_GAP = 2; // s with no merging after a split / a switch; extra reach for a merge
const SPLIT_RANGE_POW = 1; // grapple range = RANGE * s^POW. 0.5 = proportional to radius; 1 = proportional to area (much harsher); 0 = no change
const SPLIT_COOLDOWN = 10;

// --- Fighter ---
const FIGHTER_NET_DEAD = 6; // u either side of the net line where facing holds, so hovering on the line does not make it flicker
const FIGHTER_BUFFER_T = 0.5;         // s of direction history kept
const FIGHTER_BTN_BUFFER_T = 0.03;     // s a button pressed during a move is remembered and fires when the move ends
const FIGHTER_STUN_GRAV = 0.5;   // gravity multiplier on a stunned player (floatier = easier juggles)
const FIGHTER_STUN_DRAG = 3;     // per second: a stunned player's velocity bleeds off (negates their momentum)
const FIGHTER_CANCEL_NEEDS_HIT = true; // a normal can only be cancelled into a special after it has connected (false = also on a whiff)
const FIGHTER_MOTION_T = 0.5;        // s a motion may take, from leaving its first direction
const FIGHTER_LEAD_T = 0.25;          // s between finishing a motion and pressing the button
const FIGHTER_CARRY = 0.5;            // share of the fighter's own velocity added to what it hits
const FIGHTER_HITS_TEAMMATES = true;
const FIGHTER_FIREBALL_MAX = 1;       // fireballs one player can have out (a new one replaces the oldest)
const FIGHTER_COOLDOWN = 0;

// --- Accelerator ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to drop a node where you stand. Every node is joined by a line to each OLDER node of yours, so n nodes make n(n-1)/2 lines. A body whose centre crosses a
// line gains ACCELERATOR_BOOST of its velocity if it is its owner (or the death ball / a decoy the owner grappled last). At ACCELERATOR_MAX nodes the next press replaces your oldest. See physics/statics.js (the registry) and physics/ACCELERATOR.js.
const ACCELERATOR_MAX = 5;                    // nodes per player: the next one replaces the oldest
const ACCELERATOR_BOOST = 0.05;               // share of its velocity a body GAINS each time it crosses a line (0.05 = +5%); stacks per crossing, the ball's own speed cap still applies
const ACCELERATOR_CAST = 1;                   // seconds required to place a node
const ACCELERATOR_COOLDOWN = 4;             // s between nodes (starts when a node is dropped)
const ACCELERATOR_LIFE = 0;                   // s a node lasts (0 = until the round ends or it is replaced)
const ACCELERATOR_BOOST_TEAMMATES = false;    // true = the owner's teammates are sped up by the lines too (the owner always is; the death ball and decoys only when the owner grappled them last)
const ACCELERATOR_NODE_R = 6;                 // node radius as DRAWN (u; display only)

// --- Builder ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special key to build an object based on your directional key inputs
const BUILDER_SIZE = 32;          // square side = player diameter (set to 2 * player r). UD is 2*SIZE wide x SIZE tall.
const BUILDER_COOLDOWN = 2.5;     // s after a successful build
const BUILDER_MISS_CD = 0.4;      // s after a build that was blocked by terrain / no room
const BUILDER_MAX = 5;            // blocks per player; the oldest vanishes on the next build
const BUILDER_LIFE = 1e9;         // seconds before a block disappears by itself. MUST be > 0: projectiles die when life <= 0 (0 would remove it instantly). Use e.g. 30 for a timeout.
const BUILDER_M = BALL_M;         // collision mass: same as the death ball (BALL_M, in the units PLAYER_M / BALL_M use)
const BUILDER_G = BALL_G;         // gravity: same as the death ball
const BUILDER_DRAG = 0.05;        // air drag per second: the death ball's (0.05)
const BUILDER_E = 0.25;           // bounce off terrain
const BUILDER_E_BODY = 0.4;       // bounce off the death ball / decoys / other blocks
const BUILDER_E_PLAYER = 0.15;    // bounce off players (low: players land on them)
const BUILDER_MU = 0.5;           // friction between a block and terrain / the ball (players never rub on blocks). Makes blocks tip, roll and spin.
const BUILDER_INHERIT = 1;        // how much of your velocity the block is built with (0 = starts still, 1 = your full momentum)
const BUILDER_BREAK_V = 350;      // closing speed that breaks a block
const BUILDER_DUR_BIG = 2;        // 2:1 blocks (slab, tall slab, oval) take this many times BUILDER_BREAK_V to break. 1:1 blocks (square, triangle, circle) break at BUILDER_BREAK_V: lower that to make them frailer.
const BUILDER_PUSH_MIN_V = 40;    // u/s: a block and a player both moving at least this fast the same way push each other instead of breaking the block
const BUILDER_TERRAIN_K = 0.7;    // terrain hits count this much toward breaking
const BUILDER_GRACE = 0.3;        // s after being built during which it cannot break
const BUILDER_BREAK_R = 200;       // radius of the break shove
const BUILDER_BREAK_KICK = 400;   // the "slight impulse" on break (u/s)

// --- Reel ---------------------------------------------------------------------------------------------------------------------------------------------------------
// Press the special to extend your grapple. Hold weight and then press hold special to pull the grappled object near you
const REEL_COOLDOWN = 5
const REEL_OUT_LEN = 120, REEL_LEN_CAP = 1.6;   // pay-out length; cap relative to grapple reach
const REEL_OUT_RATE = 500, REEL_OUT_MIN = 120, REEL_OUT_EASE = 5; // peak pay-out speed (u/s), minimum speed at the end, how fast it eases off (1/s)
const REEL_OUT_ACC = 6000;                      // how hard the ball / you are shoved up to that speed (u/s^2)
const REEL_SWIRL = 20, REEL_SWIRL_T = 0.3, REEL_SWIRL_MIN_V = 20; // the outward -> sideways conversion: rate (1/s), tail after the pay-out (s), skip it when barely circling
const REEL_PUSH_K = 0.65;                       // on a platform: your outward speed as a share of the ball's
const REEL_IN_RATE = 500
const REEL_BALL_ACC = 2500
const REEL_BALL_V = 600
const REEL_PLAYER_ACC = 3000
const REEL_PLAYER_V = 650

// --- Katana -------------------------------------------------------------------------------------------------------------------------------------------------------
// Hold to charge, let go along the arrows to cut (see physics/katana.js). Power grows linearly from KATANA_MIN_T to KATANA_FULL_T s of holding. A poke reaches KATANA_RANGE; a full charge reaches
// everything on the line (KATANA_GLOBAL, KATANA_FULL_W either side of it) KATANA_DELAY s after release and cuts every player on it down by KATANA_SHRINK of their original size (never below SPLIT_MIN_S).
const KATANA_MIN_T = 0.2, KATANA_FULL_T = 1;     // s held: weakest at or below the first, strongest (and global) at the second
const KATANA_RANGE = 3 * PL, KATANA_GLOBAL = 2400;  // poke reach from your centre; the end of the "global" line (further than the arena is wide)
const KATANA_W = 4, KATANA_FULL_W = 1.25 * PL;    // half the blade's thickness for hits (u): a poke is thin; the full charge's line is 1.25 PL thick (what is drawn is what hits)
const KATANA_KILL = 'min';                       // who a FULL-charge cut kills: 'min' = a player already at the smallest size (SPLIT_MIN_S), 'always' = every player it hits, 'never' = nobody (it only shrinks). Pokes never kill
const KATANA_DELAY = 0.5;                         // s between letting go of a full charge and the cut
const KATANA_SHRINK = 0.25;                      // a full-charge hit takes this much of a player's original size (area share, like Split)
const KATANA_BALL_V_MIN = 150, KATANA_BALL_V_MAX = 600;     // u/s shove on the death ball / decoys, weakest .. strongest
const KATANA_PLAYER_V_MIN = 100, KATANA_PLAYER_V_MAX = 420; // u/s shove on a player
const KATANA_COOLDOWN_MIN = 1.5, KATANA_COOLDOWN_MAX = 10;   // s: after the weakest poke .. after the strongest or a full charge
const KATANA_FX = 0.3, KATANA_FULL_FX = 0.9;     // s the slash animation lasts (display only)



// --- Thorns (the player becomes the death ball for a moment: physics/thorns.js; its cooldown starts when the spikes wear off) ---------------------------------------------
const THORNS_T = 5;                   // s the spikes stay out. While they do, other specials are locked, you can be grappled, touching a foe kills them, and you may enter either goal
const THORNS_COOLDOWN = 10;           // s from the spikes going away until Thorns can be used again
const THORNS_REACH = 5;               // how far (in the spiked player's own size) the spikes reach: the kill test and the drawing (physics/thorns.js)
const THORNS_OT_GOAL = 3;             // overtime (after a draw): first to this many points wins

// --- Paint (hold the special: a brush follows the arrows and draws ink from you; let go and the ink blasts, then hardens into a wall: physics/paint.js, render/paint.js) ------------------------------
const PAINT_INK = 12 * PL;            // how much ink one stroke holds, as a drawn LENGTH (u). The bar over your head is what is left. Standing still costs nothing: only the brush moving does
const PAINT_CURSOR_V = 250;           // brush speed (u/s) with the arrows held
const PAINT_CURSOR_FAST = 560;        // ... with WEIGHT held (the speed-up: you can press it any time during the stroke)
const PAINT_TURN = 6;                 // how quickly the brush's velocity follows the arrows (1/s). Lower = wider, lazier curves; higher = sharper turns. The brush never turns on the spot: it swings round
const PAINT_STEP = 10;                // a point is laid down every this many u of brush travel
const PAINT_MAX_T = 8;                // s a stroke may be held before it is sealed for you (standing still while painting is dangerous)
const PAINT_MIN_LEN = 1.5 * PL;       // a stroke shorter than this (after the gap by your own body) makes nothing and costs no cooldown: a tap cancels
const PAINT_COOLDOWN = 10;            // s, from the release, after a FULL tank of ink; a shorter stroke recharges proportionally sooner (never under 40%)
const PAINT_HALF_W = 7;               // half the wall's thickness (u): what players, the death ball and decoys collide with. The drawn brush is a little wider and tapers
const PAINT_FORM_T = 0.35;            // s between the blast and the wall: the ink is wet (no collision) while the blast clears the space it hardens in
const PAINT_LIFE = 9;                 // s a wall lasts once it has hardened (it fades out over its last second)
const PAINT_FADE = 0.4;               // s a broken wall takes to splash away
const PAINT_GRACE = 0.4;              // s after hardening in which nothing can break it (the blast's own push must not)
const PAINT_BREAK_V = 520;            // u/s: a body that hits the wall faster than this (closing speed) breaks it. Resting on it, running into it and landing from a normal jump never do
const PAINT_BLAST_R = 1.8 * PL;       // the "slight explosion": reach (u, from the point, past the other body's edge) ...
const PAINT_KICK_MIN = 90, PAINT_KICK_MAX = 320; // ... and kick (u/s) at the edge / dead centre. Explode is 400..1600: this is a nudge. The same blast fires wherever a wall breaks
const PAINT_BLAST_GAP = 3 * PL;       // the release blast goes off every this far along the stroke (at least once)
const PAINT_POOL_V = 40;             // u/s: the brush slower than this is PAUSED, and the ink pools under it (it only changes the look: a blot that swells the longer you wait)
const PAINT_POOL_MAX = 1.5;           // s of pausing at one spot that count (the blot stops growing)
const PAINT_START_GAP = 6;            // u of clearance kept between your body and where the wall begins (the ink starts at your edge, not inside you)

// --- Echo (copies the last special anyone used: physics/echo.js) ------------------------------------------------------------------------------------------------------------------------
const ASCEND_COOLDOWN = 10;      // s between two ascends
const ASCEND_COST = 1;           // points of your own it costs (it does nothing at 0)
// Ascend's passives (while it is equipped)
const ASCEND_PARRY_MUL = 1.5;    // a parry throws things (and you) this much harder
const ASCEND_PARRY_TICKS = 1;    // extra physics ticks (1/120 s each) in the parry window
const ASCEND_WEIGHT_G = 1.7;     // gravity multiplier while WEIGHT is held (everyone else: 1.35)
const ASCEND_WEIGHT_KS = 0.6;    // ...and the rope / float is this much softer again while weighted, so you hang heavier
// Echo's passive
const ECHO_SPEED = 1.5;          // run acceleration and top speed while Echo is equipped (copying too)
// Lightning: hold the key and a storm cloud forms on the ceiling above you; the left / right arrows steer the cloud (you stay on your feet, but do not run). The longer you hold, the more it charges
// (LIGHTNING_CHARGE_T s for a full charge). LET GO: a strike drops from the cloud straight down the whole arena, LIGHTNING_W wide, ending in a half-circle of radius LIGHTNING_CAP_R on the floor. Enemies in it
// are stunned (Fighter's stun; longer with charge) and every projectile, the death ball included, is slammed downward (faster with charge). A FULL charge overcharges the enemies it hits (their grapple is torn away and locked out for GRAPPLE_COOLDOWN)
// and destroys every projectile in it (not the death ball). WEIGHT held when you let go turns the strike round: it rises from the floor to the ceiling, the half-circle is at the ceiling, and everything is thrown up.
// The cooldown starts at the release: LIGHTNING_CD_MIN s for a quick tap, LIGHTNING_COOLDOWN s for a full charge. See physics/lightning.js.
const LIGHTNING_W = 2 * PL, LIGHTNING_CAP_R = 2 * PL; // the strike's width, and the radius of the half-circle at its end
const LIGHTNING_CHARGE_T = 4, LIGHTNING_HOLD_MAX = 6;  // s to a full charge; s after which an unreleased charge goes off on its own
const LIGHTNING_CLOUD_V = 560, LIGHTNING_CLOUD_TURN = 9; // the cloud's top speed (u/s) and how quickly it eases to the arrows (it never turns on the spot)
const LIGHTNING_STUN_MIN = 0.5, LIGHTNING_STUN_MAX = 2; // stun (s) from a tap, and from a full charge
const LIGHTNING_DROP_MIN = 500, LIGHTNING_DROP_MAX = 1400, LIGHTNING_PLAYER_V = 420; // the speed (u/s) projectiles are slammed to (tap .. full), and what a hit enemy is thrown at
const LIGHTNING_COOLDOWN = 12, LIGHTNING_CD_MIN = 5;   // s: full charge / a tap
const LIGHTNING_FX_T = 0.5, LIGHTNING_WEIGHT_GRACE = 0.08; // how long a strike is drawn; weight let go this recently before the key still counts as held
// The skill-tree effects (the Ascent's, or Ascend's) of a player, as an object of numbers ({} when there are none). Physics reads its perk numbers through this: perkFx(p).katRange || 0.
const PERK_NONE = Object.freeze({});
const perkFx = p => (p && typeof rogueFxOf === 'function' && rogueFxOf(p)) || PERK_NONE;
const ECHO_NO = ['ascend', 'echo', 'reel', 'fighter']; // never remembered or copied: Echo itself, Reel (a pure passive) and the mode that takes both slots (Hopper IS copied: its hop is an active press, and the copy wears the wall-climb too while it lasts)
const ECHO_HELD = ['portal', 'swap'];   // specials run by their own held-key step, not startAbility: a copy of one is not handed back for "failing to start" (it starts the tick after)
const ECHO_GRACE = 0.3;               // s a copy gets to actually start (a press that does nothing hands the slot straight back)
const ECHO_MAX_T = 30;                // s: a copy never outlasts this (a safety net: the slot is Echo again whatever happened)

// --- The ability table: reads every cooldown above, so it has to stay below them ------------------------------------------------------------------------------------

const ABILITY = { dash: { cast: DASH_CAST, cd: DASH_COOLDOWN }, plinko: { cast: PLINKO_CAST, cd: PLINKO_COOLDOWN }, marionette: { cd: MARIONETTE_COOLDOWN }, decoy: { cast: DECOY_CAST, cd: DECOY_COOLDOWN }, arrow: { cd: ARROW_COOLDOWN }, bat: { cd: BAT_COOLDOWN }, barbwire: { cd: BARBWIRE_MAX_T * BARBWIRE_CD_RATIO }, warp: { cd: WARP_COOLDOWN }, awakened: { cd: AWAKENED_COOLDOWN }, explode: { cd: EXPLODE_COOLDOWN }, hopper: { cd: HOPPER_COOLDOWN }, boomerang: { cd: BOOMERANG_COOLDOWN }, portal: { cd: PORTAL_COOLDOWN }, swap: { cd: SWAP_COOLDOWN }, smoke: { cd: SMOKE_COOLDOWN }, swerve: { cd: SWERVE_COOLDOWN }, mines: { cd: MINE_COOLDOWN }, split: { cd: SPLIT_COOLDOWN}, accelerator: { cd: ACCELERATOR_COOLDOWN }, builder: { cd: BUILDER_COOLDOWN }, fighter: { cd: FIGHTER_COOLDOWN}, reel: { cd: REEL_COOLDOWN }, katana: { cd: KATANA_COOLDOWN_MAX }, thorns: { cd: THORNS_COOLDOWN }, paint: { cd: PAINT_COOLDOWN }, echo: { cd: 0 }, ascend: { cd: ASCEND_COOLDOWN }, lightning: { cd: LIGHTNING_COOLDOWN } }; // (cd here is the largest possible cooldown: the HUD tint is shown as a share of it)

// --- Singularity (physics/singularity.js) and Break (physics/break.js) ---
const SINGULARITY_R = 3 * PL;        // reach of the pull / push
const SINGULARITY_CORE = PL;         // inside this the pull fades to nothing
const SINGULARITY_BEND = 0.012;      // how hard a shot is swerved: radians of turn per u travelled, at full strength (0.012 = an arc about 83 u in radius)
const SINGULARITY_PLAYER_PULL = 500; // u/s^2 on players (their gravity is 410). 0 = holes only affect shots
const SINGULARITY_LIFE = 0;         // s it lasts (0 = until the round ends)
const SINGULARITY_COOLDOWN = 6;
const BREAK_R = 3 * PL;
const BREAK_JAM = 1;                 // s a cut player cannot grapple
const BREAK_COOLDOWN = 8;
const BREAK_FX = 0.3;                // s the circle shows
const BREAK_OWN = true;              // false = your own team's structures survive
ABILITY.singularity = { cd: SINGULARITY_COOLDOWN };
ABILITY.break = { cd: BREAK_COOLDOWN };
