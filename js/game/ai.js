// ---- AI opponent: toggle either player with the buttons under the game, or keys 1 (Blue) / 2 (Red) ----
// The AI plays a few simple tactics and leans on the real physics to check them:
//   ENGAGE   walk to a stand-off from the ball, then ask "if I jump right now, do I latch onto the ball and stay clear of it?" by playing that jump forward on a copy of the
//            game; jump the first moment the answer is yes. (The grapple only latches onto the nearest thing, so we have to be airborne and over the ball.)
//            The same check is the DEFENSE: a ball rolling or flying at us gets the same jump-and-grab, which also stops it going into our goal.
//   HOLD     once tethered, play a few plans forward and keep the best one:
//              shootU / shootF  dash toward their goal (up-and-over / flat) so the rope whips the ball along, and let go the moment the ball would end up in their goal
//              pull             run back toward our own side, dragging the ball out of the middle to somewhere with room for a shot
//              push             carry it upfield when it is stuck far back in our own half
//              loopO / loopU    swing the ball around us (over the top / underneath) and let go when a release would score or hit an enemy (the book's osL / usL)
//              hold             hang on
//   CROSS    the ball is slow and between us and our own goal: hop over it (a look-ahead picks a jump that clears it and lands behind it), so the shot can start from behind the ball.
//            ENGAGE then takes over: from behind, a grapple-jump over the ball, latch, and (usually) the HOLD plan 'loopO' swings it up and over for the overhand shot.
//   DODGE    otherwise, if the ball is going to reach us: try each way of steering (left / right / still, jump / not) on a rough model and take the one that keeps us furthest from it.
//   WAIT     far away or ball on their side: wait on the midline of our half (the book's Midline Defense: nothing blocks the grapple circle, and the ball can come from anywhere).
//   RESCUE   (new) a shot that would end up in our goal gets a grab even when the grab is not 'clean': if no jump latches AND stays well clear of the ball, the AI tries ones that only
//            just clear it (a graze), grabs for a short moment to bleed the ball's speed, and lets go. See aiJumpJob's `rescue` search and the RESCUE tunables below.
// The grapple has a meter (4 s of grip, then a 6 s lockout; letting go refills it), so the AI only goes for a grab with enough left, and never holds on for ever.
// Playing things forward costs ~17 us per physics step, so those look-aheads are written as generators and run a few steps per tick (AI_SLICE), never all at once.
// A job first plays forward the ticks it is itself going to take (AI_PRE, keys frozen), so its answer is about the moment it arrives, not the moment it started.
// SIDES: a team does not always defend the left goal: every SIDE_SWAP points the teams trade ends (sidesSwapped, constants.js). Everything below that needs to know where our goal is asks aiLeft(team)
// (never `team === 0`), and the ball reports which SIDE scored (0 = the left team's end), so aiSimStep turns that into a team with sideSwap().
const aiLeft = team => sideSwap(team) === 0;
// ---- tunables for the newer behaviours ----
const AI_LAG = 1;                        // ticks added to a planned jump's start: the real jump starts a tick or two earlier than the plan assumed, and at 800 u/s a tick is ~7 u (tuned: 0 and 2 were worse overall, 3-4 much worse)
const AI_RESCUE = true;                  // false = old behaviour (only 'clean' grabs, otherwise dodge)
const AI_RESCUE_HOLDS = [0.15, 0.35, 0.7]; // how long (s) a rescue grab holds on before letting go: short = just shave the ball's speed, longer = really drag it
const AI_RESCUE_STYLES = [2, 4, 0];      // grapple-jump tap counts the rescue search tries
let AI_RESCUE_AFTER = 120;             // steps played after the release to see whether the ball still gets in
let AI_RESCUE_MARGIN = 7;              // a rescue grab only has to keep this many u clear of touching the ball (the normal search wants a 36 u gap); it must never touch
let AI_DASH_USE = 0.35;                 // chance that a latch is allowed to use the dash shot at all (0 = never dashes, 1 = old behaviour). The rest of the time it shoots with the rope alone.
let AI_SLOW_BALL = 150;                  // u/s: only a creeping / resting ball is something to dodge INSTEAD of jumping for (a fast one is a shot to receive: the jump that grabs it must go ahead)
const AI_ENGAGE_MAX_T = 99;                // s: the longest an engage / crossing jump is carried out in the air before the AI gives up on it (99 = no limit: a limit of 2.5 s cost her real grabs of incoming shots; the dodge check below is what stops her falling onto a resting ball)
let AI_THREAT = 50; // dodge when the ball would get this close (u; touching is 30)
const AI_SPECIALS = true;                  // false = the AI only ever uses Dash, like before
const AI_SPECIAL_POOL = ['dash', 'plinko', 'marionette', 'decoy', 'arrow', 'bat', 'barbwire', 'warp', 'awakened', 'explode', 'hopper', 'boomerang', 'portal', 'swap', 'smoke', 'swerve', 'mines', 'split', 'accelerator', 'builder'];
let AI_BAT_SEE = 300;                    // u: only look at the death ball for a swing when it is this close (the rollouts are not free)
let AI_BAT_MELEE = 50;                   // u: an enemy this far beyond the bat's reach is still looked at for a melee swing (they may walk into it)
let AI_BARB_HOLD = 1.1;                  // s: how long a barbwire that is out is held (its cooldown is 2x the time it was out)
const AI_BARB_TAPS = [0, 2, 3, 4];         // grapple-jump tap counts a barbwire jump tries (the wire wants a low, controlled float over the enemy)
let AI_BARB_NEAR = 300;                  // u: an enemy this close is checked for a lucky wire shot
let AI_WARP_HOME = 0.4;                  // fraction of NETX from our own goal line where the warp marker is dropped (the back half of our side)
let AI_WARP_FAR = 380;                   // u from that spot: further than this counts as "out invading"
let AI_AWAKE_SEE = 520;                  // u: an enemy this close makes an Awakened AI power up
let AI_SLAM_MIN = 250;                   // a ball slam must be worth this much in the rollout (it scores or hits an enemy)
let AI_EXPLODE_MIN = 200;                // a blast must leave the world worth this much (kills an enemy / scores / ...)
let AI_EXPLODE_GAIN = 200;               // ... and at least this much better than not blasting
const AI_LOW = true;                       // low-to-ground style
let AI_ALT_SOFT = H * 0.45, AI_ALT_PEN = 0.06; // held plans lose points for flying above this height
const AI_CONTEST = true;                   // move to meet a shot instead of waiting at the midline
const AI_AWAY = true;                      // 1v1: crash an enemy while across the net, otherwise get home
const AI_LOOP_DASH = true;                 // dash mid-loop to keep the orbit fast
let AI_PULL_ROOM = 110;                  // 'pull' stops running home once the ball is this far (u) onto our side of the net: enough room behind it for a shot (same number the plan scoring in aiHeldJob uses)
let AI_PULL_MAX = 0.9;                   // s: the longest a pull keeps running home after the latch
let AI_GOAL_BUFFER = 0.4;                // fraction of NETX: a plan that drags or swings the ball nearer our own goal line than this (on the rope, or after a release) is marked down
let AI_GOAL_PEN = 1.5;                   // points lost per u inside that buffer
let AI_COMMIT_V = 120;                   // a rope-only (no dash) latch whose best plan is worth at least this (it scores or hits someone in the look-ahead) sticks with it instead of re-planning every 0.15 s
const AI_OVERHAND_TAPS = [2, 3, 4, 0];     // the overhand setup: stand behind the ball and hop over it with a weighted grapple-jump (these tap counts, in this order); a plain jump only as the last resort
let AI_OVERHAND_BONUS = 40;              // a loopO whose release scores or hits beats an equally good dash shot: it is the more reliable shot and needs no dash
let AI_STICK = 24;                       // bonus for staying with the current plan when there is no dash to commit us (the dash holder keeps the old +6: spending the dash is its commitment)
let AI_COUNTER_ON = true;
const AI_COUNTER = true;                   // lean into the Aerial Counter Boost: go and meet a shot an opponent has just let go of, grab it in the air, and shoot it with the boost
let AI_COUNTER_BONUS = 80;               // a boosted release that scores or hits beats the other plans by this much
let AI_COUNTER_HOLD_PEN = 40;            // a plan that only holds / drops / drags the ball while the boost is charged loses this much (the boost is for shooting)
let AI_COUNTER_REACH = 150;              // u: how close to the ball's path we try to be to meet it
// ---- DIFFICULTY: levels 1 (slow, sloppy) to 10 (full strength: how it always played). One setting for every computer player (the menu's AI level slider), not used in the campaign (each boss has its own lvl) ----
// reaction lag: the AI acts on what it decided this many ticks ago, which spoils the timing of its planned jumps and releases (aiLag). specials: the chance it gets round to using one when it
// could. counters: from this level on it goes looking for Aerial Counter Boosts.
let aiLevel = 10;
const AI_LEVEL_LAG = [60, 44, 32, 24, 17, 12, 8, 5, 2, 0];
const AI_LEVEL_SPECIAL = [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.8, 0.9, 0.96, 1];
const AI_LEVEL_COUNTER = 5;
const aiLevelIdx = () => Math.max(0, Math.min(9, Math.round(aiLevel) - 1));
const aiCampaign = () => typeof campaign !== 'undefined' && campaign.on;
function setAILevel(n) { aiLevel = Math.max(1, Math.min(10, Math.round(n) || 10)); }
function aiCounterable(me, b) { // is this ball a shot an opponent just let go of that I could still grab out of the air as a counter?
    if (!AI_COUNTER || !AI_COUNTER_ON || b !== ball || (!aiCampaign() && aiLevel < AI_LEVEL_COUNTER))
        return false;
    const from = b.relId >= 0 ? allPlayers[b.relId] : null;
    return !!from && from.team !== me.team && b.relId === b.lastGrab && Math.hypot(b.vx, b.vy) >= COUNTER_MIN_V + 40 && me.counterOpen(b);
}
function aiCounterArrival(me) { // when does a counterable shot come within a jump's reach of where we stand? { t, y, x } or null
    const f = aiForecast(ball), s = aiSide(me);
    for (let n = 0; n < f.path.length; n++) {
        const q = f.path[n];
        if ((q.x - NETX) * s > 60)
            continue;                          // still on their side
        if (Math.abs(q.x - me.x) < AI_COUNTER_REACH && q.y > aiFloorY(q.x) - 230 && q.y < aiFloorY(q.x) - 30)
            return { t: (n + 1) * DT, y: q.y, x: q.x };
    }
    return null;
}
const ai = [0, 1, 2, 3].map(() => ({ on: false, plan: null, t: 0, age: 0, noGrab: 0, held: false, rescueHold: null }));
function aiReset(i) {
    if (ai[i].synergyTelemetry && ai[i].synergyTelemetry.active && typeof aiSynergyTelemetryFinish === 'function') aiSynergyTelemetryFinish(ai[i], 'aborted', { reason: 'round-reset' });
    Object.assign(ai[i], { plan: null, t: 0, age: 0, noGrab: 0, held: false, hs: null, E: null, job: null, cool: 0, jcool: 0, fails: 0, idle: 0, stand: undefined, threat: false, X: null, crossFail: 0, rescueHold: null, airT: 0, airOk: false, V: null, invCool: 0, invIdle: 0, sp: null, spCool: 0, spT: 0, R: null, retCool: 0, retFail: 0, moveStallT: 0, moveStallJump: 0, lastMoveX: null, lastMoveGap: null, neutralBallWait: 0, movementDecision: null, M: null, mobilityCool: 0, grappleMobilityDecision: null });
    // Clear sequence-learning and tactical state between rounds/episodes.
    Object.assign(ai[i], {
        opponentModel: null,
        opponentModelFoes: null,
        opponentModelTick: undefined,

        sequencePlan: null,
        sequenceExecution: null,

        specialTriggerCache: null,
        hopperBatCache: null,
        mineArrowValueCache: null,
        plinkoArrowCache: null,
        portalTetherCache: null,

        synergyPlan: null,
        specialSynergies: null,

        tactical: null,
        tacticalTick: undefined
    });
    if (AI_SPECIALS && ai[i].on && !pickFixed) {
        allPlayers[i].special = aiPickSpecial(allPlayers[i]);
        if (twoSpecials && !(typeof campaign !== 'undefined' && campaign.on)) { // the second key: a different one from the pool
            const rest = AI_SPECIAL_POOL.filter(id => id !== allPlayers[i].special);
            allPlayers[i].special2 = rest[Math.floor(Math.random() * rest.length)];
        }
    }
}
function aiPickSpecial(p) {
    if (typeof campaign !== 'undefined' && campaign.on && p.id === 1) return campaignStage().special;
    if (!AI_SPECIALS) return 'dash';
    const first = AI_SPECIAL_POOL[Math.floor(Math.random() * AI_SPECIAL_POOL.length)];
    if (twoSpecials && !(typeof campaign !== 'undefined' && campaign.on)) {
        const rest = AI_SPECIAL_POOL.filter(id => id !== first);
        p.special2 = rest[Math.floor(Math.random() * rest.length)];
    }
    return first;
}
function snapshotFx() { return { sv: saw.v, st: saw.t, qf: { ...quakeFx }, hp: [...padFlash], pf: pegs.map(q => [q.flash, q.hits, q.nx, q.ny]) }; }
function restoreFx(s) {
    saw.v = s.sv;
    saw.t = s.st;
    Object.assign(quakeFx, s.qf);
    padFlash[0] = s.hp[0];
    padFlash[1] = s.hp[1];
    pegs.forEach((q, n) => { if (s.pf[n]) [q.flash, q.hits, q.nx, q.ny] = s.pf[n]; });
}
// A fresh Ball with another body's state. Ball's mass (m / tm / ti) are getters, but a grappled block carries its own tm / ti as plain fields: copying those would throw.
function aiBallCopy(src) {
    const b = new Ball();
    for (const key of Object.keys(src))
        if (!(key in Ball.prototype && Object.getOwnPropertyDescriptor(Ball.prototype, key).get))
            b[key] = src[key];
    b.sim = true; // a planning copy (it must make no sounds: see sfxHit)
    return b;
}
function aiClone(p) {
    const c = Object.assign(Object.create(Player.prototype), p);
    c.keys = { ...p.keys };
    c.rope = p.rope ? { ...p.rope } : null;
    c.ropeBase = p.ropeBase ? { ...p.ropeBase } : null;
    c.pending = p.pending ? { ...p.pending, p: { ...p.pending.p } } : null;
    c.casts = (p.casts || []).filter(x => x.type !== 'bat').map(x => ({ ...x })); // (a charging bat is not carried into a look-ahead: the copy has no reason to swing it, and it would whack the held ball) // (own copies: a shared list would let a look-ahead leave casts on the real player)
    c.cd = { ...p.cd };
    c.dashDir = [...p.dashDir];
    c.sim = true; // a planning copy: it must never add pegs / decoys to the real game
    return c;
}

