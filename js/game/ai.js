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
function aiPickSpecial(p) { if (typeof campaign !== 'undefined' && campaign.on && p.id === 1) return campaignStage().special; /* the campaign boss has the ability of its stage */ return AI_SPECIALS ? AI_SPECIAL_POOL[Math.floor(Math.random() * AI_SPECIAL_POOL.length)] : 'dash'; }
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

// ---- flight prediction (no physics objects, ~100 cheap iterations): if the ball is let go now, does it end up in the goal that `team` attacks? ----
// Mirrored for team 1 so the goal is always at x = W. Ignores the players; a ball that lands on the floor only counts if it is still moving fast (it rolls up the ramp).
const AI_FLIGHT_STEPS = 200;
function aiFloorY(x) { // the arena floor under x (the hills at the net and the goal ramps)
    return H - RISE * (Math.max(0, 1 - Math.abs(x - NETX) / RUN) + Math.max(0, 1 - (W - x) / RUN) + Math.max(0, 1 - x / RUN));
}
// Where a ball let go now ends up on the floor, as a distance from OUR goal line (0 = in our goal, W = in theirs). Used to tell a safe toss upfield from dropping it at our feet.
function aiRestFromOwn(b, team) {
    const m = aiLeft(team) ? 1 : -1, dt = 1 / 60, r = BALL_R;
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy, w = b.w || 0;
    for (let n = 0; n < 240; n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt;
        vy *= 1 - 0.05 * dt;
        { const mgx = -BALL_MAGNUS * w * vy * dt; vy += BALL_MAGNUS * w * vx * dt; vx += mgx; } // spin curves the flight (ball.js): the predictions used to ignore it, so a spinny shot looked like it was going somewhere else
        x += vx * dt;
        y += vy * dt;
        if (y < r) { y = r; if (vy < 0) vy = 0; }
        if (x < 0 || x > W)
            break;
        if (y + r > aiFloorY(x)) {
            y = aiFloorY(x) - r;
            vy = 0;
            vx *= 1 - BALL_ROLL_DRAG * dt;
            if (Math.abs(vx) < 25) break;
        }
    }
    const d = aiLeft(team) ? x : W - x;
    return d;
}
// Letting go of this ball now would end in our goal or leave it rolling close to it.
const aiRisky = (b, me) => aiFlight(b, 1 - me.team) || aiRestFromOwn(b, me.team) < NETX * 0.45;
// The free ball is on course for our goal (or to die right in front of it) if nobody touches it: the cue to grab it even at a graze.
const aiUrgent = me => AI_RESCUE && (aiForecast().end === (aiLeft(me.team) ? -1 : 1) || aiFlight(AIB, 1 - me.team) || aiRestFromOwn(AIB, me.team) < NETX * 0.3);
function aiFlight(b, team) {
    const m = aiLeft(team) ? 1 : -1, dt = 1 / 60, r = BALL_R, roof = GOAL_Y0 + LEDGE_T + r;
    let x = aiLeft(team) ? b.x : W - b.x, y = b.y, vx = b.vx * m, vy = b.vy, w = (b.w || 0) * m; // (mirrored frame: spin flips)
    for (let n = 0; n < AI_FLIGHT_STEPS; n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt;
        vy *= 1 - 0.05 * dt;
        { const mgx = -BALL_MAGNUS * w * vy * dt; vy += BALL_MAGNUS * w * vx * dt; vx += mgx; } // spin curves the flight (ball.js): the predictions used to ignore it, so a spinny shot looked like it was going somewhere else
        x += vx * dt;
        y += vy * dt;
        if (y < r) { y = r; if (vy < 0) vy = 0; }
        if (x > W + OUT_D)
            return true;                       // through the threshold line
        if (x > W - PL - r && y < roof)
            return false;                      // hit the jut above the goal
        if (x < 0 || (vx < 30 && n > 20))
            return false;                      // going the wrong way / stalled
        if (x > W)
            continue;                          // in the tunnel: the hatchet bounces anything out
        if (y + r > aiFloorY(x))
            return vx > 230 && x > NETX * 0.6; // floor: only a hard-rolling ball makes it up the ramp
    }
    return false;
}
// ---- aiming zones (from the notes): if the ball is let go now, does it run into an enemy, and how likely is that hit to land? ----
// The Death Ball kills whatever it touches. Enemies are predicted ballistically and never react, so every value is a discount, not a promise.
//   Aerial Point Range  an enemy already in the air can barely steer out of the way: the best hit.
//   Plunge Path Range   a steep ball catches a defender who hops to receive it.
//   Sweep Path Range    a hard ball along the floor traps a grounded defender against it.
// Returns 0 for no hit, else roughly 90..220 (a goal is worth 200 in aiHeldJob). A late hit is worth a little less: they have longer to react.
let AI_HIT_STEPS = 90, AI_HIT_MIN = 110;
function aiBallHit(b, me) {
    const foes = [];
    for (const q of players)
        if (q.team !== me.team && q.alive)
            foes.push({ x: q.x, y: q.y, vx: q.vx, vy: q.vy, r: q.r, air: !q.ground && !q.onBall, g: q.keys && q.keys.up ? G_FLOAT : G });
    if (!foes.length)
        return 0;
    const dt = 1 / 60, r = BALL_R, w = b.w || 0;
    let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
    for (let n = 0; n < AI_HIT_STEPS; n++) {
        vy += BALL_G * dt;
        vx *= 1 - 0.05 * dt;
        vy *= 1 - 0.05 * dt;
        { const mgx = -BALL_MAGNUS * w * vy * dt; vy += BALL_MAGNUS * w * vx * dt; vx += mgx; } // spin curves the flight (ball.js): the predictions used to ignore it, so a spinny shot looked like it was going somewhere else
        x += vx * dt;
        y += vy * dt;
        if (y < r) { y = r; if (vy < 0) vy = 0; }
        if (x < 0 || x > W)
            return 0;
        const fl = aiFloorY(x) - r;
        let rolling = false;
        if (y >= fl) { y = fl; vy = 0; vx *= 1 - BALL_ROLL_DRAG * dt; rolling = true; if (Math.abs(vx) < 40) return 0; }
        for (const e of foes) {
            if (e.air) {
                e.vy += e.g * dt;
                e.x += e.vx * dt;
                e.y += e.vy * dt;
                const ef = aiFloorY(e.x) - e.r;
                if (e.y >= ef) { e.y = ef; e.vy = 0; e.vx = 0; e.air = false; }
            }
            if (Math.hypot(x - e.x, y - e.y) < r + e.r) {
                let v = e.air ? 150 : 90;
                if (vy > 0.8 * Math.abs(vx))
                    v += 30;                   // steep
                else if (rolling && !e.air && Math.abs(vx) > 300)
                    v += 40;                   // hard and low against a grounded enemy
                return v - n * 0.4;
            }
        }
    }
    return 0;
}

// The closest we and the free ball get over the next 0.6 s if we hold this steering (dir -1/0/1, up = jump / float). Both move ballistically (cheap and rough): this is what
// lets the AI see that it is about to fall onto a ball lying on the floor, or that a rolling ball will reach it, and pick the way out.
function aiPathMin(me, b, dir, up, lo, hi) {
    let x = me.x, y = me.y, vx = me.vx, vy = me.vy, grounded = me.ground, bx = b.x, by = b.y, bvx = b.vx, bvy = b.vy, bw = b.w || 0, min = 1e9;
    const dt = 1 / 60;
    if (up && grounded) {
        vy = -JUMP_V;
        grounded = false;
    }
    for (let n = 0; n < 36; n++) {
        if (dir) {
            if (dir * vx < 330)
                vx += dir * RUN_ACC * (grounded ? 1 : 0.55) * (dir * vx < 0 ? 1.4 : 1) * dt;
        } else if (grounded)
            vx *= 1 - GROUND_BRAKE * dt;
        if (!grounded)
            vy += (up ? G_FLOAT : G) * dt;
        x = Math.max(lo, Math.min(hi, x + vx * dt));
        y += vy * dt;
        const f = aiFloorY(x) - me.r;
        grounded = y >= f;
        if (grounded) {
            y = f;
            vy = Math.min(vy, 0);
        }
        bvy += BALL_G * dt;
        { const mgx = -BALL_MAGNUS * bw * bvy * dt; bvy += BALL_MAGNUS * bw * bvx * dt; bvx += mgx; } // spin
        bx += bvx * dt;
        by += bvy * dt;
        const fb = aiFloorY(bx) - BALL_R;
        if (by > fb) {
            by = fb;
            bvy = 0;
            bvx *= 1 - BALL_ROLL_DRAG * dt;
        }
        min = Math.min(min, Math.hypot(x - bx, y - by));
    }
    return min;
}
// When will the free ball reach us (come within 50 u of our x, on its way to our goal)? { t, y } or null. Cheap and rough, like aiThreat.
// A held-shot rollout should reward a forward lane and mildly favor an upward release
// when it clears the upper goal obstruction. Flat shots into the pike and releases
// that drift back toward our own half are explicitly worse than a clean rising arc.
function aiShotLaneValue(plan, peakForward, pikeHit) {
    if (pikeHit) return -120;
    if (peakForward < -40) return -80;
    const progress = Math.max(0, peakForward);
    return Math.min(26, progress * 0.035) + (plan === 'shootU' && progress > 70 ? 12 : 0);
}

// Choose a scoring lane that attacks the space the goalkeeper is NOT covering.
// The rollout still decides whether a shot actually scores; this only breaks ties
// between viable releases and gives the AI four recognizable shot profiles.
function aiShotStyleValue(y, vx, vy, keeper) {
    const mid = (GOAL_Y0 + GOAL_Y1) / 2;
    const flat = Math.abs(vy) <= Math.max(35, Math.abs(vx) * 0.35);
    let style;
    if (y > mid + (GOAL_Y1 - mid) * 0.3 && flat)
        style = 'sweep';
    else if (y > mid && vy > Math.abs(vx) * 0.45)
        style = 'plunge';
    else if (y < mid && flat)
        style = 'driving';
    else if (vy < -Math.max(45, Math.abs(vx) * 0.35))
        style = 'rising';
    else
        style = 'neutral';

    if (style === 'neutral') return { style, value: 0 };
    if (!keeper || !Number.isFinite(keeper.y)) return { style, value: 5 };
    const keeperIsLow = keeper.y > mid;
    const shotIsHigh = y < mid;
    const attacksOpenLane = keeperIsLow === shotIsHigh;
    // A goalkeeper close to the goal line matters more than one caught upfield.
    const proximity = Math.max(0, Math.min(1, 1 - keeper.goalDistance / (W * 0.28)));
    const value = 5 + (attacksOpenLane ? 16 : -5) * proximity;
    return { style, value };
}

// ---- which body are we thinking about? ----
// There can be several balls on the field: the death ball and any decoys. A decoy scores like the death ball but never kills. Every prediction and look-ahead below works on ONE body, AIB:
// the one we are tethered to, else the one that will reach our goal soonest, else (if the death ball is not on our half) the nearest decoy on our half, else the death ball. The death ball is the only
// thing that can kill us, so the dodge always watches it, whatever AIB is.
const AI_PARRY = true;                      // the computer players PARRY (physics/player-collide.js): when a death ball, an enemy decoy or an enemy arrow is about to touch them, they open their parry window first
const AI_PARRY_SKILL = 0.9;                // chance that a threat is caught (the rest slip through: it is a reflex, not a guarantee). 1 = never misses
const AI_PARRY_T = 0.03;                   // s: how far ahead a contact has to be predicted before the window opens (the window lasts PARRY_WINDOW = 0.05 s, so it is open when the hit lands)
const AI_PARRY_MISS_T = 0.35;              // s after a missed roll before the next one (so one threat is rolled once, not once per tick)
const AI_DECOY_DODGE = true;               // an enemy decoy kills on touch: dodge it like the death ball
const AI_DECOYS = true;                    // false = decoys are ignored, like before
const AI_TEAMWORK = true;                  // 2v2: only the teammate best placed for a ball goes for it; the other stays clear (false = both pile in, like before)
let AI_SUPPORT_GAP = 140;                // u: the player giving way to a teammate holds position this far behind them (towards our goal) instead of freezing
let AI_YIELD_MARGIN = 20;                // u: a teammate has to be this much closer to the ball before we give way (ties go to the lower player id)
let AI_CEIL_MARGIN = 70, AI_CEIL_PEN = 5; // held plans: penalty per u that we get closer than this to the ceiling (a fast ball on the rope can drag us up there and kill us)
const AI_INVADE = true;                    // 2v2: the player giving way to a teammate may jump over the net and crash into an enemy to throw off their shot / positioning (false = never)
const AI_INVADE_TAPS = [2, 3, 4];          // grapple-jump tap counts the invade search tries
const AI_INVADE_RUNS = [0.4, 0.3, 0.5, 0.2, 0.6, 0.8, 0, 1.0, 1.2]; // seconds of running at the target before the jump (the search tries each)
let AI_INVADE_MIN_V = 180;               // u/s: the closing speed a crash needs to be worth the trip
let AI_INVADE_CD = 5;                    // s between invades
let AI_INVADE_WAIT = 0.8;                // s of backing up a teammate before the first invade
let AI_INVADE_REACH = 560;               // u: only enemies this close (horizontally) are worth a try
const AI_RACE = true;                      // the Shot Race: while holding a ball, weigh our shot against another ball about to score on us (false = ignore the other ball, like before)
let AI_RACE_MARGIN = 4;                  // ticks: our shot has to land at least this long before their ball does to count as winning the race
let AI_DEFEND_LEAD = 40;                 // ticks (~0.33 s) it takes us, once free, to react and jump to a ball coming at our goal
let AIB = ball;
// Is the player putting the death ball on our goal? They hold it on (or near) our half, or it is loose on our half and moving. The stage 5 boss stops playing with her decoy then and defends: grapple the ball
// and swing round it, or shoot it with an arrow.
function aiDcaPressure(me) {
    const s = aiSide(me), x = (ball.x - NETX) * s;
    if (players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === ball))
        return x < 360;
    return x < 60 && Math.hypot(ball.vx, ball.vy) > 140;
}
const aiStats = { invades: 0 };            // (for testing)
function aiPickFocus(me, A) {
    if (me.onBall && me.tball)
        return me.tball;
    if ((A.job || A.E || A.X) && A.fb && (A.fb === ball || decoys.includes(A.fb)))
        return A.fb;                       // a look-ahead / jump in progress was planned for this body: keep it
    let best = ball;
    if (A.combo === 'decoyArrow') { // the stage 5 boss plays her decoy as a second ball: grapple it (or the death ball, whichever is nearer, the decoy slightly preferred) and swing it at them
        const goal = aiLeft(me.team) ? -1 : 1, mine = decoys.find(d => d.owner === me && !d.swarm);
        let bt = Infinity, threat = null;
        for (const b of mine ? [ball, mine] : [ball]) {
            const f = aiForecast(b);
            if (f.end === goal && f.path.length < bt) { bt = f.path.length; threat = b; }
        }
        if (threat)
            return threat;
        if (aiDcaPressure(me))
            return ball;                   // they are shooting on us (or about to): the death ball is the business, not the decoy
        if (mine && Math.hypot(mine.x - me.x, mine.y - me.y) < Math.hypot(ball.x - me.x, ball.y - me.y) + 250)
            return mine;
        return ball;
    }
    if (AI_DECOYS && decoys.length) {
        const goal = aiLeft(me.team) ? -1 : 1, s = aiSide(me);
        let bt = Infinity, threat = null;
        for (const b of [ball, ...decoys]) {
            const f = aiForecast(b);
            if (f.end === goal && f.path.length < bt) {
                bt = f.path.length;
                threat = b;
            }
        }
        if (threat)
            best = threat;                 // whatever will score on us first is the business at hand
        else if (A.combo === 'sweep') {    // stage 6: she volleys: the nearest death ball on her half (the real one or one of her swarm), whichever it is
            let bd = Infinity;
            for (const d of [ball, ...decoys.filter(d => d.swarm && d.owner === me)])
                if ((d.x - NETX) * s < 40 && Math.hypot(d.x - me.x, d.y - me.y) < bd) {
                    bd = Math.hypot(d.x - me.x, d.y - me.y);
                    best = d;
                }
        } else if ((ball.x - NETX) * s >= 40) { // the death ball is not on our half: a decoy that is, is a chance
            let bd = Infinity;
            for (const d of decoys)
                if ((d.x - NETX) * s < 40 && Math.hypot(d.x - me.x, d.y - me.y) < bd) {
                    bd = Math.hypot(d.x - me.x, d.y - me.y);
                    best = d;
                }
        }
    }
    return best;
}

// ---- Invade: the back rank jumps over the net and crashes into an enemy ----
// Knocking an enemy around throws off their shot if they have the ball, and drags their positioning about if they do not (while our teammate goes for the ball). The invader needs no ball: a two-tap
// grapple jump off the floor already carries it over the net near the ceiling, and steering in the air does the rest. The search (see aiInvadeJob) rolls candidate jumps forward against a simple
// prediction of where the enemy will be, and only goes if one of them lands a crash that is hard enough.
function aiInvadeKeys(me, en, V, k) {
    V.t += DT;
    const taps = V.taps, jt = V.t - (V.run || 0);  // jt: time since the jump started (negative while still running up)
    const dx = en.x - me.x;
    if (jt < 0) {                              // the run-up
        if (Math.abs(dx) > 10)
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    k.up = jt < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.35);
    if (taps) {
        const i = Math.floor(jt / AI_TAP_T);
        k.z = i < taps && jt - i * AI_TAP_T < AI_TAP_ON;
        k.x = jt < taps * AI_TAP_T;
    }
    const dy = en.y - me.y;
    if (me.ground || jt < taps * AI_TAP_T + 0.15 || dy < 20) {
        if (Math.abs(dx) > 10)                 // taking off (or already level with them): head for them
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    // Up in the air above them: dive when a dive from here would land on them (the dive falls at DOWN_G x G), and steer so that it does.
    const g = G * DOWN_G, tf = (-me.vy + Math.sqrt(me.vy * me.vy + 2 * g * dy)) / g, miss = dx - me.vx * tf; // (time to fall dy from where we are, with the speed we have)
    if (Math.abs(miss) < 30) {
        k.up = false;
        k.dn = true;
        if (Math.abs(miss) > 8)
            k[miss > 0 ? 'r' : 'l'] = true;
    } else {
        k.up = true;                           // float and line it up
        k[miss > 0 ? 'r' : 'l'] = true;
    }
}
// A plain-object stand-in for an enemy player: moves under gravity, stops on the floor, and keeps its current velocity otherwise.
const aiEnemySnap = e => ({ x: e.x, y: e.y, vx: e.vx, vy: e.vy, r: e.r, up: !!(e.keys && e.keys.up) });
function aiEnemyStep(en) {
    const fl = aiFloorY(en.x) - en.r;
    if (en.y < fl - 1)
        en.vy += (en.up ? G_FLOAT : G) * DT;
    en.x = Math.max(en.r, Math.min(W - en.r, en.x + en.vx * DT));
    en.y += en.vy * DT;
    const f2 = aiFloorY(en.x) - en.r;
    if (en.y >= f2) {
        en.y = f2;
        en.vy = 0;
        en.vx *= 1 - GROUND_BRAKE * DT;
    }
}
function* aiInvadeJob(me0, frozen, tgt, out) {
    const S = aiSimNew(me0), en0 = aiEnemySnap(tgt);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {         // the real AI carries on with `frozen` while this runs
        aiSimStep(S, frozen);
        aiEnemyStep(en0);
        if (aiDead(S))
            return;
    }
    let bestV = 0;
    for (const run of AI_INVADE_RUNS) for (const taps of AI_INVADE_TAPS) {
        const V = aiSimFork(S), en = Object.assign({}, en0), I = { t: 0, taps, run };
        for (let i = 0; i < 420; i++) {
            const k = aiNoKeys();
            aiInvadeKeys(V.me, en, I, k);
            const sc = aiSimStep(V, k);
            aiEnemyStep(en);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;                         // the death ball got us, or it scored on us meanwhile
            if (Math.hypot(V.me.x - en.x, V.me.y - en.y) < V.me.r + en.r + 2) {
                const rv = Math.hypot(V.me.vx - en.vx, V.me.vy - en.vy);
                if (rv >= (out.minV || AI_INVADE_MIN_V)) {       // good enough: take it (the AI stands still while this runs, so a quick answer matters more than the best one)
                    out.ok = true;
                    out.taps = taps;
                    out.run = run;
                    out.v = rv;
                    return;
                }
                break;
            }
            if (V.me.ground && I.t > run + 0.3)
                break;                         // landed without a crash
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}
// Who is worth crashing into: a holder first (spoil the shot), else whoever is nearest the ball.
function aiInvadeTarget(me, b) {
    let best = null, bs = -Infinity;
    for (const e of players) {
        if (e.team === me.team || !e.alive || Math.abs(e.x - me.x) > AI_INVADE_REACH)
            continue;
        const sc = (e.onBall ? 1000 : 0) - Math.hypot(e.x - b.x, e.y - b.y) * 0.5 - Math.abs(e.x - me.x) * 0.2;
        if (sc > bs) {
            bs = sc;
            best = e;
        }
    }
    return best;
}
// Safe to leave our half: nothing is going to score on us, and the death ball is not on top of us.
function aiInvadeSafe(me) {
    const goal = aiLeft(me.team) ? -1 : 1;
    // A stationary decoy near the net must not freeze the back-rank AI forever.
    // Only suppress an invade for a genuinely imminent, goal-bound body; slow
    // decoys are positional obstacles, not an automatic reason to abandon pressure.
    for (const b of [ball, ...decoys]) {
        const speed = Math.hypot(b.vx, b.vy), f = aiForecast(b);
        if (f.end === goal && speed > 105 && f.path.length < 180)
            return false;
    }
    return Math.hypot(ball.x - me.x, ball.y - me.y) > 320 || Math.hypot(ball.vx, ball.vy) < 120; // (a ball lying around near us is no danger; one moving about near us is)
}

// ---- teamwork (2v2) ----
// A teammate pinned between hostile decoys is not actually in a position to
// contest the ball. Let the other AI take over rather than preserving a useless
// one-challenger assignment.
function aiDecoyBoxed(p) {
    const near = decoys.filter(q => q.team !== p.team &&
        Math.abs(q.y - p.y) < p.r + q.r + 34 &&
        Math.abs(q.x - p.x) < (p.r + q.r) * 2.35);
    return near.length >= 2 || near.some(q => Math.hypot(q.x - p.x, q.y - p.y) < p.r + q.r + 24);
}
// Should we leave this ball to a teammate? Yes if they are holding it, or are clearly better placed for it (and able to grapple). Two defenders going for the same ball get in each other's way.
function aiYield(me, b) {
    const dm = Math.hypot(b.x - me.x, b.y - me.y);
    for (const t of players) {
        if (t === me || t.team !== me.team || !t.alive)
            continue;
        if (t.onBall && t.tball === b)
            return t;                          // they have it
        if (aiDecoyBoxed(t))
            continue;                          // trapped teammate: take over the contest
        if (!aiCanGrip(t))
            continue;                          // they cannot grapple right now: no use leaving it to them
        const dt = Math.hypot(b.x - t.x, b.y - t.y);
        if (dt + AI_YIELD_MARGIN < dm || (dt <= dm + AI_YIELD_MARGIN && t.id < me.id))
            return t;
    }
    return null;
}

// ---- the Shot Race ----
// The earliest OTHER body (not the one we hold) that will score on us if nobody touches it: { T: ticks from now, at(t): where it is t ticks from now }, or null.
function aiOtherThreat(me) {
    const goal = aiLeft(me.team) ? -1 : 1, sd = aiSide(me);
    let best = null;
    for (const b of [ball, ...decoys]) {
        if (b === me.tball)
            continue;
        const f = aiForecast(b), off = aiTickN - f.stamp, T = f.path.length - off;
        if (f.end !== goal || T <= 0 || (best && T >= best.T))
            continue;
        let D = 0;                             // ticks until it gets past us (within 50 u of our x): after that it is out of our reach, so that is our real deadline, not the goal
        while (D < f.path.length && (f.path[D].x - me.x) * sd >= 50)
            D++;
        D = Math.max(0, D - off);
        if (D === 0)
            D = T;                             // already past us (between us and our goal): we can only chase it, and the deadline is when it scores
        best = { T, D, at: t => f.path[Math.max(0, Math.min(f.path.length - 1, t + off - 1))] };
    }
    return best;
}
// Free from tick `relT` on, standing at x, can we still get to the threat before it scores? (we need AI_DEFEND_LEAD ticks to react and jump, and can run ~250 u/s on the way)
function aiCanReceive(R, x, relT) {
    const spare = R.D - AI_DEFEND_LEAD - relT;
    if (spare <= 0)
        return false;
    const p = R.at(R.D - AI_DEFEND_LEAD);
    return Math.abs(p.x - x) < 250 * spare * DT + RANGE * 0.8;
}
// Uncached: if this body is left alone, does it score, and in how many ticks? { end: -1 / 0 / +1, steps }
function aiRollEnd(body) {
    const b = aiBallCopy(body);
    for (let i = 0; i < AI_FC_STEPS; i++) {
        const sc = b.step();
        if (sc !== null || aiInGoal(b))
            return { end: b.x < W / 2 ? -1 : 1, steps: i + 1 };
    }
    return { end: 0, steps: Infinity };
}

// ---- the free ball's future, by the REAL ball physics ----
// The hand-written predictors above (aiArrival, aiFlight ...) are quick but they leave things out: how a spinning ball grips the floor, the jut, the slopes, pegs. For the question "is this shot
// coming at my goal, and when does it get here" the AI therefore steps a copy of the real ball forward (nobody touching it) and reads the answer off that. Shared by all AIs, and redone only
// every few ticks (or when the ball is hit / bounces off its predicted path).
// Inside a goal mouth (past the line, between the posts): it will score, so the forecast calls it a goal as soon as that happens (the real score only comes when it has rolled to the back of the alcove).
const aiInGoal = b => (b.x < -8 || b.x > W + 8) && b.y > GOAL_Y0 && b.y < GOAL_Y1;
const AI_FC_STEPS = 300, AI_FC_EVERY = 20; // (re-forecast a body every 20 ticks at most, and at most one body per tick; a body that leaves its predicted path is re-done at once)
let aiFcDoneTick = -1;
let aiTickN = 0, aiLastI = 99;
const aiFcMap = new Map();

function aiResetSharedState() {
    aiFcDoneTick = -1;
    aiTickN = 0;
    aiLastI = 99;
    aiFcMap.clear();
}
const AI_NO_FC = { stamp: 0, path: [], end: 0 };
function aiForecast(body = AIB) {
    for (const p of players)
        if (p.onBall && p.tball === body && p.alive)
            return AI_NO_FC;                   // somebody has it on a rope: its path is not free, so there is nothing to forecast (it would also be redone every tick)
    let f = aiFcMap.get(body);
    if (f && f.stamp === aiTickN)
        return f;
    if (f) {
        const q = f.path[Math.min(aiTickN - f.stamp - 1, f.path.length - 1)];
        if (q && Math.hypot(q.vx - body.vx, q.vy - body.vy) < 25 && Math.hypot(q.x - body.x, q.y - body.y) < 12
            && (aiTickN - f.stamp < AI_FC_EVERY || aiFcDoneTick === aiTickN))
            return f;                          // still on the predicted path (and not yet due for a refresh, or another body already used this tick's refresh)
    }
    aiFcDoneTick = aiTickN;
    const b = aiBallCopy(body), path = [];
    let end = 0;                               // -1 = into the left goal, +1 = into the right goal, 0 = neither within the look-ahead
    for (let i = 0; i < AI_FC_STEPS; i++) {
        const sc = b.step();
        path.push({ x: b.x, y: b.y, vx: b.vx, vy: b.vy });
        if (sc !== null || aiInGoal(b)) {
            end = b.x < W / 2 ? -1 : 1;
            break;
        }
    }
    f = { stamp: aiTickN, path, end };
    if (aiFcMap.size > 8)
        for (const k of aiFcMap.keys())
            if (k !== ball && !decoys.includes(k))
                aiFcMap.delete(k);             // forget bodies that are gone
    aiFcMap.set(body, f);
    return f;
}
function aiArrival(me) {
    const s = aiSide(me);
    if (AIB.vx * s > -90 || (AIB.x - me.x) * s < 0)
        return null;                           // the classic goal-side incoming shot
    const path = aiForecast().path;
    for (let n = 0; n < path.length; n++)
        if ((path[n].x - me.x) * s < 50)
            return { t: (n + 1) * DT, y: path[n].y, kind: 'goal-side' };
    return null;
}
// An opportunistic receive: the ball is not necessarily travelling toward our goal, but
// its predicted path passes close enough that a grapple-jump can contest it. The old
// aiArrival() only recognized a ball crossing our defensive x-plane from the goal side;
// lateral passes and balls travelling away from our goal could therefore go unchallenged.
function aiInterceptArrival(me) {
    const path = aiForecast().path;
    const maxX = Math.min(RANGE * 0.72, 230), maxY = 255;
    let best = null, bestD = Infinity;
    for (let n = 0; n < path.length; n++) {
        const t = (n + 1) * DT;
        if (t < 0.18 || t > 1.9)
            continue;
        const p = path[n], dx = Math.abs(p.x - me.x), dy = Math.abs(p.y - me.y);
        if (dx > maxX || dy > maxY)
            continue;
        // Prefer a close, near-term pass; do not start a costly rollout for a ball
        // that is merely somewhere in the same half of the arena.
        const d = dx * dx + dy * dy + t * t * 900;
        if (d < bestD) {
            bestD = d;
            best = { t, y: p.y, x: p.x, kind: 'opportunistic' };
        }
    }
    return best;
}

// The steering that keeps us furthest from the free ball over the next 0.6 s, or null if it is not going to reach us (the DODGE tactic, shared with the held-plan look-ahead below so that a plan that
// lets go of the ball is judged with the dodge the AI will really do afterwards, not as if it stood frozen).
function aiDodge(me, b, lo, hi) {
    if (Math.hypot(b.x - me.x, b.y - me.y) > 420 || aiPathMin(me, b, 0, false, lo, hi) >= AI_THREAT)
        return null;
    let best = null, bestD = -1;
    for (const dir of [0, -1, 1])
        for (const up of [false, true]) {
            const d = aiPathMin(me, b, dir, up, lo, hi) + (dir === 0 ? 4 : 0) + (up || !AI_LOW ? 0 : 14);
            if (d > bestD) {
                bestD = d;
                best = { dir, up };
            }
        }
    return best;
}

// Would grabbing the ball RIGHT NOW (from the air) and then holding it be survivable? One rollout, like a trial in the jump search: latch next tick, then the 'hold' plan.
function aiAirGrabSafe(me) {
    const V = aiSimNew(me), hs = { t: 0, dashT: null, plan: 'hold' };
    let latched = false;
    for (let i = 0; i < AI_SAFE_STEPS; i++) {
        const k = aiNoKeys();
        if (V.me.onBall) {
            latched = true;
            aiHeldKeys(V.me, V.b, hs, k);
        } else
            k.z = true;
        if (aiSimStep(V, k) !== null || aiDead(V))
            return false;
        if (i === 3 && !latched)
            return false;                      // the press did not take the ball (something else was nearer)
    }
    return latched;
}

// ---- tactics ----
let AI_GRIP_MIN = 1.6, AI_FLOAT_T = 0.5, AI_JUMP_HOLD = 0.6, AI_STAND = 90, AI_STANDS = [90, 130, 70, 160, 110], AI_HOLD_MAX = 1.6;
const AI_SLICE = 96, AI_PRE = 8;          // jump jobs: physics steps per tick, and the ticks of latency they plan around
const AI_SLICE_H = 48, AI_PRE_H = 24;      // held-plan jobs: bigger, because they must finish within their latency window (AI_PRE_H ticks) to be about the moment they land
let AI_JUMP_STEPS = 180, AI_SAFE_STEPS = 84, AI_HELD_STEPS = 96, AI_AFTER_STEPS = 72, AI_LOOP_STEPS = 180, AI_LOOP_MAX = 2.4, AI_STALL_MAX = 2.2; // look-ahead lengths (steps): a jump, the safe time after latching, a held plan, the time after a release
let AI_WAIT_FRAC = 0.5; // where the AI waits when the ball is not its business: 0 = against the net, 0.5 = the midline of its half (the book's Midline Defense), 1 = at its goal. (The old spot was 90 u from the net, about 0.19.)
const AI_RICOCHET = true;                  // a plinko user drops pegs where a shot is going to pass, to aim it (false = pegs only for dodging and at the usual spots)
const AI_WHIP_PAD = 40;                    // u: a whip look-ahead counts the ball coming within this much more than touching as a death (the boss's keys are delayed a few ticks, so a tight whip kills her for real)
const AI_CHUCK_MULT = 2.2;                 // campaign 2, stage 5 (ai[i].chuck): a throw that hits the other player is worth this many times as much (her goal is sealed: hits are all there is to aim for)
let AI_WHIP_BONUS = 60;                  // how much a whip that works in the look-ahead is preferred to the other shots
const AI_WHIP = true;                      // SPEED OF LIGHT held-ball combo: dash UP with the ball hooked (it is dragged up with us), then dash straight back DOWN so the rope whips it up and round us
// Each whip plan: wx = sideways lean of both dashes (+1 = towards the goal we attack, 0 = straight up and down), d = seconds between the up-dash and the down-dash (the ball needs time to rise)
const AI_WHIPS = { whipU: { wx: 0, d: 0.16 }, whipUS: { wx: 0, d: 0.26 }, whipUF: { wx: 1, d: 0.16 }, whipUFS: { wx: 1, d: 0.26 }, whipUB: { wx: -1, d: 0.2 } };
const AI_SPEED_OF_LIGHT = true;            // a dash with no cooldown (dashMin 0) is used as locomotion
let AI_HELD_FRAC = 0.8;                  // how far back towards our goal we wait while the enemy holds the ball over our half (1 = at the goal line)
const aiMid = me => NETX - aiSide(me) * AI_WAIT_FRAC * NETX;
// Grapple-jump launches: tap the grapple on the floor with weight held (weight multiplies the kick, and each tap within 1.5 s of the last makes the next one stronger and adds to our
// upward speed), then fly up with jump held. n taps reach higher, faster, than a plain jump; the look-ahead decides which n works.
let AI_TAP_T = 0.17, AI_TAP_ON = 0.13; // one tap every 0.17 s, the grapple down for 0.13 s (the hook needs 0.1 s to land)
const aiSide = me => (aiLeft(me.team) ? 1 : -1); // +1: we defend the left goal and attack to the right
const aiNoKeys = () => ({ l: false, r: false, up: false, dn: false, z: false, x: false, sp: false, sp2: false });
const aiNearest = (me, b) => me.candidates(me.sim ? b : ball).reduce((m, o) => (!m || o.d < m.d ? o : m), null); // (a planning copy only knows the body it plans with; the real game also offers the death ball and every decoy)
const aiDashKey = me => (me.slots().find(s => s[1] === 'dash') || ['sp'])[0]; // the key the dash is on (a campaign boss may have it on the second key)
const aiPlinkoKey = me => (me.slots().find(s => s[1] === 'plinko') || ['sp'])[0]; // the key the plinko is on
const aiCanDash = (me, hs) => me.has('dash') && me.dashSlot() >= 0 && !(hs && hs.noDash); // hs.noDash: this latch shoots with the rope only
const aiCanGrip = me => me.gCool <= 0 && me.gCharge > AI_GRIP_MIN; // the grapple meter: enough left to latch on and do something with it
// Track whether a held body is actually changing its state. Returns true only
// after a sustained no-progress interval; ordinary setup motion and fast shots
// keep the grip alive.
function aiHeldProgressStalled(hs, body) {
    const sample = { x: body.x, y: body.y, vx: body.vx, vy: body.vy };
    if (!hs.progressSample) {
        hs.progressSample = sample;
        hs.stallT = 0;
        return false;
    }
    const prev = hs.progressSample;
    const moved = Math.hypot(body.x - prev.x, body.y - prev.y);
    const changedSpeed = Math.hypot(body.vx - prev.vx, body.vy - prev.vy);
    const usefulMotion = moved > 22 || changedSpeed > 48 || Math.hypot(body.vx, body.vy) > 260;
    hs.stallT = usefulMotion ? 0 : (hs.stallT || 0) + DT;
    if (usefulMotion || hs.stallT >= 0.5)
        hs.progressSample = sample;
    return hs.stallT > AI_STALL_MAX;
}

// Keys for a tethered AI. hs = { t: seconds since the latch, plan, dashT: when we dashed (or null), n: tick counter }.
function aiHeldKeys(me, b, hs, k) {
    const s = aiSide(me), tb = me.tball || b, plan = hs.plan || 'hold', dashPlan = plan === 'shootF' || plan === 'shootU', shoot = dashPlan || plan === 'sling' || plan === 'slingU', loop = plan === 'loopO' || plan === 'loopU', whip = AI_WHIPS[plan] || null;
    hs.t += DT;
    hs.n = (hs.n || 0) + 1;
    k.z = plan !== 'drop' && (plan !== 'tap' || hs.t < 0.35); // 'tap' = a short controlled receive/release; 'drop' = let go right now
    const room = (NETX - tb.x) * s, homeDist = aiLeft(me.team) ? tb.x : W - tb.x; // room: how far the ball is onto our side of the net; homeDist: its distance from our goal line
    const pulling = plan === 'pull' && room < AI_PULL_ROOM && hs.t < AI_PULL_MAX && homeDist > NETX * AI_GOAL_BUFFER + 40; // a pull only exists to get the ball off the middle: once there is room for a shot, running home any longer just whips the ball round us and into our own goal
    const dir = plan === 'pull' ? (pulling ? -s : 0) : plan === 'hold' ? 0 : s;
    k.r = dir > 0;
    k.l = dir < 0;
    k.up = shoot ? (plan === 'sling' ? hs.t < 0.5 : plan === 'slingU' ? hs.t < 0.9 : hs.t < 0.15 && hs.dashT === null && plan === 'shootF') : hs.t < AI_FLOAT_T; // otherwise float (jump held) just after the latch, so we stay up over the ball while the rope drags it about; then come down (the dash only recharges on the ground)
    if (loop) { // orbit the ball: keep moving along the circle we are on (osL = over the top, usL = underneath), floating whenever the circle is going up
        const rx = me.x - tb.x, ry = me.y - tb.y, d = Math.hypot(rx, ry) || 1, sp = plan === 'loopO' ? s : -s;
        const tx = sp * -ry / d, ty = sp * rx / d; // unit tangent: which way we have to move to keep going round
        k.r = tx > 0.3;
        k.l = tx < -0.3;
        k.up = ty < 0.3;
    }
    if (whip) { // up-dash, then (after whip.d s) a down-dash, then let the swing run and release when it scores. Both dashes lean the same way sideways
        const lean = whip.wx * s, n = hs.nd || 0;
        k.r = lean > 0;
        k.l = lean < 0;
        k.up = n === 0 || (n === 1 && hs.t - hs.dashT < whip.d);
        if (n === 0 && hs.t >= 0.04 && aiCanDash(me, hs)) {
            k[aiDashKey(me)] = true; k.up = true; k.dn = false;
            hs.dashT = hs.t; hs.nd = 1;
        } else if (n === 1 && hs.t - hs.dashT >= whip.d && aiCanDash(me, hs)) {
            k[aiDashKey(me)] = true; k.up = false; k.dn = true;
            hs.dashT = hs.t; hs.nd = 2;
        } else if (n >= 2) {
            k.up = false; k.dn = false; k.r = false; k.l = false; // (the whip is done: the ball swings round us on its own)
        }
    }
    const sol = me.dashMin === 0 && (hs.nd || 0) < 6 && (hs.dashT === null || hs.t - hs.dashT > 0.22); // SPEED OF LIGHT: no cooldown, so a swing can be dashed again and again (and the plan is not 'spent' after the first)
    if (dashPlan && (hs.dashT === null || sol) && hs.t >= 0.04 && aiCanDash(me, hs)) { // the dash direction is whatever arrows are held when the key goes down
        k[aiDashKey(me)] = true;
        k.up = plan === 'shootU';
        k.r = s > 0;
        k.l = s < 0;
        hs.dashT = hs.t;
        hs.nd = (hs.nd || 0) + 1;
    }
    else if (AI_LOOP_DASH && loop && (hs.dashT === null || sol) && hs.t >= (sol ? 0.12 : 0.3) && aiCanDash(me, hs)) { // dash along the orbit's tangent to keep the loop fast
        const rx = me.x - tb.x, ry = me.y - tb.y, d = Math.hypot(rx, ry) || 1, sp = plan === 'loopO' ? s : -s, tx = sp * -ry / d, ty = sp * rx / d;
        k[aiDashKey(me)] = true; k.r = tx > 0.3; k.l = tx < -0.3; k.up = ty < -0.3; k.dn = ty > 0.3;
        hs.dashT = hs.t;
        hs.nd = (hs.nd || 0) + 1;
    }
    // A deliberate overhand is not just a quick release: keep shaping the ball while
    // it is still being pulled through the forward arc. The extra window lets the AI
    // move the contact point farther upfield and react to a defender's commitment.
    const overhandShape = plan === 'loopO' && hs.t < 0.78 && !aiRisky(tb, me) &&
        (tb.y > me.y - 35 || Math.hypot(tb.vx, tb.vy) < 1050);
    if (overhandShape) k.x = true;              // weighted pull helps draw the ball down/nearer during the shaping window
    if ((shoot || loop || whip) && hs.n % 2 === 0 && (hs.dashT !== null ? hs.t - hs.dashT > 0.14 : hs.t > (loop ? (plan === 'loopO' ? 0.72 : 0.35) : 0.4)) && (!whip || (hs.nd || 0) >= 2) && (aiFlight(tb, me.team) || aiBallHit(tb, me) >= AI_HIT_MIN))
        k.z = false;                           // release only after the overhand has had time to shape, unless it becomes unsafe
    else if (hs.t > (loop || whip ? AI_LOOP_MAX : AI_HOLD_MAX) && (plan !== 'pull' || !pulling) && plan !== 'push' && !aiRisky(tb, me))
        k.z = false;                           // could not line it up: give it up (but never into a bad spot: only a meter about to run out lets go of a ball that would end up in or near our goal)
    else if (hs.t > AI_STALL_MAX && plan === 'push' && !aiRisky(tb, me))
        k.z = false;                           // carried it as far as it goes: toss it
    else if (me.gCharge < 0.15)
        k.z = false;                           // the meter is about to tear it away anyway: let go on our own terms
    if (hs.rescue !== undefined && hs.t > hs.rescue && !aiRisky(tb, me))
        k.z = false;                           // a rescue grab: it only had to bleed off the ball's speed. (Only let go if the ball is then somewhere safe: a slow ball left rolling towards our goal is just a goal a moment later; the normal plans take over instead.)
    if (hs.plink && !hs.plinked && hs.t >= 0.05 && me.cd.plinko <= 0 && !me.casts.length) { // plinko whip: drop the peg right here, pushing out the way chosen
        k[aiPlinkoKey(me)] = true;
        k.l = hs.plink === 'l'; k.r = hs.plink === 'r'; k.up = hs.plink === 'up'; k.dn = false;
        hs.plinked = true;
        if (!me.sim)
            aiStats.whip = (aiStats.whip || 0) + 1;
    }
    if (hs.warp && !hs.warped && hs.t >= 0.05 && me.warp && me.cd.warp <= 0) { // warp to the marker mid-hold: the rope is stretched past its length and whips the ball
        k.sp = true;
        hs.warped = true;
    }
}
// Keys during an engage jump (before the grapple latches). E = { t, mode: 'toward' | 'none' | 'away' }.
function aiEngageKeys(me, b, E, k) {
    E.t += DT;
    const taps = E.taps || 0;
    k.up = E.t < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.35);
    if (taps) {
        const i = Math.floor(E.t / AI_TAP_T);
        k.z = i < taps && E.t - i * AI_TAP_T < AI_TAP_ON;
        k.x = E.t < taps * AI_TAP_T;         // weighted kicks
    }
    const dx = b.x - me.x;
    if (E.mode === 'toward' && Math.abs(dx) > 50)
        k[dx > 0 ? 'r' : 'l'] = true;
    else if (E.mode === 'away' && Math.abs(dx) < 130)
        k[dx > 0 ? 'l' : 'r'] = true;      // too close to latch from here: open the gap while we rise
    if (me.dashMin === 0 && E.mode === 'toward' && E.t > 0.12 && E.t - (E.dashT === undefined ? -1 : E.dashT) > 0.3 && Math.abs(dx) > 340 && me.dashSlot() >= 0 && !me.casts.length) { // SPEED OF LIGHT: dash across the gap in mid-flight (never near enough to run into it)
        k[aiDashKey(me)] = true; k.r = dx > 0; k.l = dx < 0; k.dn = false;
        E.dashT = E.t;
    }
    if (!me.ground && Math.hypot(dx, b.y - me.y) < RANGE + 30) { // (candidates() is the expensive part, so only ask when the ball could be in reach)
        const near = aiNearest(me, b);
        if (near && near.b && near.ball === b) // the body we are after is the nearest thing in reach: latch on.
            k.z = !((me.rope || me.pending) && !me.onBall); // (A held grapple never re-targets: if the tap jump left us hooked to the floor, let go for a tick so the next press takes the ball. Before this, a ball that arrived while we hung on a floor rope flew past un-grabbed.)
    }
}

// ---- crossing: hop over a slow ball that is behind us, so the shot can start from behind it ----
// Our overhand shot starts BEHIND the ball (the side nearer our own goal): jump over it, grapple it as we go, swing it up and over and let go toward their goal. When the ball is between us and
// our own goal we first have to get round it. The only way past a ball that kills on touch is over it, so: jump, drift toward our own goal, land behind it. aiCrossJob plays that forward on a
// copy of the game with a few jump lengths and only commits to one that never touches the ball and lands clear of it.
const AI_PRE_X = 2, AI_SLICE_X = 192;      // the plain hop is a standing jump: it needs almost no 'ticks of latency' to plan around (AI_PRE = 8 made it stand and think), and its rollouts are short, so they can be run in bigger slices
let AI_CROSS_MIN_GAP = 46;               // u: a hop over the ball must stay at least this far from it (contact is ~32: the old 34 left 2 u, and the real jump never starts exactly where the plan assumed)
let AI_CROSS_HOLDS = [0.7, 1.1, 1.6], AI_CROSS_CLEAR = 40, AI_CROSS_ROOM = 150; // how long the jump key is held (s), and how far behind the ball we must land (u)
function aiCrossKeys(me, X, k) {
    X.t += DT;
    k.up = X.t < X.hold;
    k[aiSide(me) > 0 ? 'l' : 'r'] = true;   // toward our own goal
}
function* aiCrossJob(me0, frozen, out, pre = AI_PRE) {
    const S = aiSimNew(me0), s = aiSide(me0);
    let n = 0;
    for (let i = 0; i < pre; i++) {         // the real AI carries on with `frozen` while this runs
        aiSimStep(S, frozen);
        if (aiDead(S))
            return;
    }
    const trial = function* (hold, jx, jv) {   // one hop from a start nudged by jx (position) / jv (speed): does it clear the ball by a real margin and land behind it?
        const V = aiSimFork(S), X = { t: 0, hold };
        V.me.x += jx;
        V.me.vx += jv;
        let minD = 1e9;
        for (let i = 0; i < 300; i++) {
            const k = aiNoKeys();
            aiCrossKeys(V.me, X, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                return false;                  // it got us, or it went in our goal anyway
            minD = Math.min(minD, aiGap(V));
            if (V.me.ground && X.t > 0.3)
                return minD > AI_CROSS_MIN_GAP && (V.me.x - V.b.x) * s < -AI_CROSS_CLEAR; // landed: clear, and behind it?
            if (++n % AI_SLICE_X === 0)
                yield;
        }
        return false;
    };
    const calm = Math.hypot(S.b.vx, S.b.vy) < 40; // a ball lying still: one rollout and the clearance margin are enough; a moving one is only trusted if the hop also works from a slightly different start
    for (const hold of AI_CROSS_HOLDS)
        if ((yield* trial(hold, 0, 0)) && (calm || ((yield* trial(hold, 6, 35)) && (yield* trial(hold, -6, -35))))) {
            out.ok = true;
            out.hold = hold;
            return;
        }
}

// ---- look-ahead jobs ----
function aiSimNew(me0) {
    const b = aiBallCopy(AIB), me = aiClone(me0), foes = [];
    // The live grapple chooses the nearest eligible body, including every decoy.
    // Copy those bodies into the rollout so a planned ball grab cannot silently
    // become a decoy grab when the real input is applied.
    const simDecoys = decoys.filter(d => d !== AIB && !d.dead).map(aiBallCopy);
    me.simDecoys = simDecoys;
    if (me.tball)
        me.tball = me.tball === AIB ? b : aiBallCopy(me.tball);
    for (const q of players)                   // an enemy tethered to the ball too (tug of war): their rope matters, keys frozen
        if (q !== me0 && q.team !== me0.team && q.alive && q.onBall && q.tball === AIB) {
            const f = aiClone(q);
            f.tball = b;
            foes.push(f);
        }
    return { me, b, foes, decoys: simDecoys };
}
function aiSimFork(S) {
    const b = aiBallCopy(S.b), me = aiClone(S.me), simDecoys = (S.decoys || []).map(aiBallCopy);
    me.simDecoys = simDecoys;
    if (S.me.tball)
        me.tball = S.me.tball === S.b ? b : simDecoys.find((d, i) => d === S.me.tball) || aiBallCopy(S.me.tball);
    return { me, b, foes: S.foes.map(f => { const c = aiClone(f); c.tball = b; return c; }), decoys: simDecoys };
}
function aiSimStep(S, k) { // one physics step; returns the scoring team if the ball scored
    Object.assign(S.me.keys, k);
    for (const f of S.foes)
        f.step(S.b);
    S.me.step(S.b);
    const sc = S.b.step(); // the SIDE that scored (0 = the left team's end), not the team: after a side swap they differ
    // Match rules.js ordering: decoys advance after the main ball. Their positions
    // are therefore current for the next grapple press, not this one.
    for (const d of S.decoys || []) d.step();
    // The live rules resolve decoy/player contacts after the decoys advance.
    // Preserve friendly-decoy body blocking in movement rollouts; enemy decoy
    // contact is treated as a failed/dead rollout unless the player is invulnerable.
    for (const d of S.decoys || []) {
        const gap = Math.hypot(S.me.x - d.x, S.me.y - d.y);
        if (gap >= S.me.r + d.r)
            continue;
        if (d.team !== S.me.team && !(S.me.invT > 0) && !STG.safe) {
            S.me.alive = false;
            break;
        }
        if (d.team === S.me.team)
            collide(S.me, d, 1, d.m || BALL_M, DECOY_BOUNCE_PLAYER);
    }
    return !S.me.alive ? -1 : sc === null ? null : sideSwap(sc);
}
const aiGap = S => Math.hypot(S.me.x - S.b.x, S.me.y - S.b.y);
const AI_DEAD_PAD = 6;                     // u: a look-ahead calls it a death when the gap is this much more than touching. (Dying costs a boss her cooldowns, so she would rather concede a goal than shave a ball: the real game never matches the look-ahead to the last u)
const aiDead = S => !S.me.alive || aiGap(S) < S.me.r + S.b.r + AI_DEAD_PAD;

function* aiJumpJob(me0, frozen, delays, modes, out, styles = [0], robust = false, rescue = false) { // do we latch onto the ball, without touching it, if we jump after one of these delays (in ticks, most likely first)?
    const W = aiSimNew(me0), snaps = {}, asc = [...delays].sort((p, q) => p - q); // the waiting copy: walks on with `frozen` keys for AI_PRE ticks, then stands still
    let n = 0, t = 0;
    for (const d of asc) {                     // one pass to get the state at each delay
        while (t < d) {
            aiSimStep(W, t < AI_PRE ? frozen : aiNoKeys());
            t++;
            if (aiDead(W))
                break;                         // the ball gets us while we wait: later delays are hopeless
            if (++n % AI_SLICE === 0)
                yield;
        }
        if (aiDead(W))
            break;
        snaps[d] = aiSimFork(W);
    }
    // One rollout: if we jump from `snap` with this steering and tap count, do we latch onto the ball and stay clear of it? jx / jv nudge the start (position / speed): the real jump never starts
    // exactly where the plan assumed (a tick or two of lag), and a latch is often a knife edge (the grapple takes whatever is nearest, and the ball only just beats the floor), so a jump
    // is trusted (when `robust`) only if it also works from a slightly different start.
    const trial = function* (snap, mode, taps, jx, jv) {
        const V = aiSimFork(snap), E = { t: 0, mode, taps }, hs = { t: 0, dashT: null, plan: 'hold' };
        V.me.x += jx;
        V.me.vx += jv;
        let latchedAt = -1, minD = 1e9, prevGap = 1e9;
        for (let i = 0; i < AI_JUMP_STEPS; i++) {
            const k = aiNoKeys();
            if (V.me.onBall) {
                if (V.me.tball !== V.b)
                    return false;              // the nearest live candidate was a decoy, not the selected target
                if (latchedAt < 0)
                    latchedAt = i;
                aiHeldKeys(V.me, V.b, hs, k);
            } else
                aiEngageKeys(V.me, V.b, E, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                return false;                  // it got us, or it went in our goal anyway
            const gap = aiGap(V);
            minD = Math.min(minD, gap);
            if (latchedAt < 0 && !V.me.ground && gap > RANGE + 30 && gap > prevGap)
                return false;                  // out of reach and still drifting apart (a tap jump that has shot past the ball): it cannot latch any more, so stop here and let the search move on.
                                               // Without this every failed candidate ran the whole look-ahead, the job finished after the moment it was planning for, and the AI fell back to a dodge hop.
            prevGap = gap;
            if (latchedAt >= 0 && i - latchedAt >= AI_SAFE_STEPS)
                return minD > 36 && !aiFlight(V.b, 1 - V.me.team);
            if (latchedAt < 0 && V.me.ground && E.t > 0.3)
                return false;                  // landed without latching
            if (++n % AI_SLICE === 0)
                yield;
        }
        return false;
    };
    // ---- RESCUE rollouts (tried per delay, right after the clean ones fail: nothing 'clean' latches, but the ball is on course for our goal. Accept a grab that only just clears the ball (a graze), holds a moment to bleed its speed, then lets go.
    // Score of a rollout: 1000 = we live and the ball does NOT end up in our goal; otherwise minus the ball's speed toward our goal when it gets there (a slowed ball is still better: it gives the
    // hatchet, the ramp or a teammate time to deal with it); -Infinity = we never latched, or the ball killed us.
    const s = aiSide(me0), rtrial = function* (snap, mode, taps, hold) {
        const V = aiSimFork(snap), E = { t: 0, mode, taps }, hs = { t: 0, dashT: null, plan: 'hold', rescue: hold };
        let latched = false, since = 0, prevGap = 1e9;
        const soft = () => -Math.max(0, -V.b.vx * s);
        for (let i = 0; i < AI_JUMP_STEPS + AI_RESCUE_AFTER + 60; i++) {
            const k = aiNoKeys();
            if (V.me.onBall) {
                if (V.me.tball !== V.b)
                    return -Infinity;
                latched = true;
                aiHeldKeys(V.me, V.b, hs, k);
            } else if (!latched)
                aiEngageKeys(V.me, V.b, E, k);
            const sc = aiSimStep(V, k);
            const gap = aiGap(V);
            if (gap < V.me.r + V.b.r + AI_RESCUE_MARGIN)
                return -Infinity;              // it still must not touch us
            if (sc !== null)
                return sc === V.me.team ? 1000 : latched ? soft() : -Infinity;
            if (!latched && !V.me.ground && gap > RANGE + 30 && gap > prevGap)
                return -Infinity;              // out of reach and drifting apart
            prevGap = gap;
            if (!latched && V.me.ground && E.t > 0.3)
                return -Infinity;              // landed without latching
            if (latched && V.me.onBall && hs.t > hold && aiRisky(V.b, V.me))
                return soft() - 100;           // slowed it but it would still end up in / near our goal if we let go: worth grabbing, and the normal plans carry on from there
            if (latched && !V.me.onBall && ++since >= AI_RESCUE_AFTER)
                return aiRisky(V.b, V.me) ? soft() - 100 : 1000;
            if (++n % AI_SLICE === 0)
                yield;
        }
        return -Infinity;
    };
    let best = null;
    for (const d of delays) {                  // then try the most likely one first, and stop at the first that works
        if (!snaps[d] || d < (out.now || 0) + 2)
            continue;
        for (const taps of styles) for (const mode of modes) {
            if (!(yield* trial(snaps[d], mode, taps, 0, 0)))
                continue;
            if (robust && (!(yield* trial(snaps[d], mode, taps, 5, 30)) || !(yield* trial(snaps[d], mode, taps, -5, -30))))
                continue;                      // a knife edge: not good enough (only asked of a calm approach: against an incoming shot a marginal jump beats none)
            out.ok = true;
            out.mode = mode;
            out.taps = taps;
            out.delay = d;
            return;
        }
        if (!rescue)
            continue;
        // No clean jump at this delay. Try the rescue grabs for the SAME delay before moving to a later one: the clean search is slow, and by the time it has run through every delay the early,
        // useful ones are in the past (the ball is already on us).
        for (const taps of AI_RESCUE_STYLES) for (const mode of modes) for (const hold of AI_RESCUE_HOLDS) {
            if (d < (out.now || 0) + 2)
                break;
            const sc = yield* rtrial(snaps[d], mode, taps, hold);
            if (sc >= 1000) {
                Object.assign(out, { ok: true, mode, taps, delay: d, rescue: hold });
                return;
            }
            if (sc > -Infinity && (!best || sc > best.sc))
                best = { sc, mode, taps, delay: d, rescue: hold };
        }
    }
    if (best && best.delay >= (out.now || 0) + 2)  // nothing saves it outright, but a grab that slows it beats a dodge
        Object.assign(out, { ok: true, mode: best.mode, taps: best.taps, delay: best.delay, rescue: best.rescue });
}
function* aiHeldJob(me0, hs0, out) { // the best held plan from here (after the ticks this job takes)
    const S = aiSimNew(me0), hs = { ...hs0 }, plans = aiCanDash(me0, hs0) ? ['shootU', 'shootF', 'sling', 'loopO', 'loopU', 'pull', 'push', 'hold', 'tap', 'drop', ...(AI_WHIP && me0.dashMin === 0 && me0.dashSlot() >= 0 && !(hs0.nd > 0) ? Object.keys(AI_WHIPS) : [])] : ['sling', 'slingU', 'loopO', 'loopU', 'pull', 'push', 'hold', 'tap', 'drop'], s = aiSide(me0), x0 = S.b.x;
    let n = 0;
    const R = out.race || null, atk = aiLeft(me0.team) ? 1 : -1; // R: another body about to score on us (see aiOtherThreat); atk: the goal we attack
    for (let i = 0; i < AI_PRE_H; i++) {       // we carry on with the current plan meanwhile
        const k = aiNoKeys();
        aiHeldKeys(S.me, S.b, hs, k);
        aiSimStep(S, k);
        if (aiDead(S)) {                       // the current plan gets us before a new one could take over: let go of it now, and hope
            out.plan = 'drop';
            return;
        }
        if (!S.me.onBall)
            return;
        if (++n % AI_SLICE_H === 0)
            yield;
    }
    let bestV = -Infinity;
    const vals = {};                           // each plan's value before the stay-with-it bonus
    const warpOk = me0.has('warp') && me0.warp && me0.cd.warp <= 0 && Math.hypot(me0.warp.x - me0.x, me0.warp.y - me0.y) > 200 && !hs0.warped; // a marker far from here: a shot may be worth warping into
    const variants = [];
    // PLINKO WHIP: the peg appears where the cast began and pushes us out of it (the way the arrow keys are held); the rope is stretched past its length and the ball whips round us. With the ball looping close to us
    // this adds a lot of speed to a shot. Tried at the start of a loop or sling, pushing left, right or up; the look-ahead says whether it is worth it.
    const plinkOk = AI_RICOCHET && me0.has('plinko') && me0.cd.plinko <= 0 && !hs0.plinked && Math.hypot(S.b.x - S.me.x, S.b.y - S.me.y) < 150 && Math.hypot(S.b.vx, S.b.vy) > 150;
    for (const plan of plans) {
        variants.push([plan, false, null]);
        if (warpOk && /^(sling|loop)/.test(plan))
            variants.push([plan, true, null]); // the same plan, with a warp at the start
        if (plinkOk && /^(sling|loop)/.test(plan))
            for (const pd of ['l', 'r', 'up'])
                variants.push([plan, false, pd]);
    }
    for (const [plan, wv, pd] of variants) {
        const V = aiSimFork(S), h = { ...hs, plan, warp: wv, plink: pd };
        let minD = 1e9, minY = 1e9, minBallY = 1e9, minHome = 1e9, v = null, relT = Infinity, scoreT = Infinity, relX = 0, dead = false, releaseX = 0, peakForward = 0, pikeHit = false, releaseHit = 0; // track both player and ball ceiling clearance
        const steps = plan === 'loopO' || plan === 'loopU' || AI_WHIPS[plan] ? AI_LOOP_STEPS : AI_HELD_STEPS; // a loop needs time to come round
        for (let i = 0; i < steps && v === null; i++) {
            const k = aiNoKeys();
            if (!V.me.onBall) {                // let go: where does it go, and does it then hit us?
                relT = AI_PRE_H + i;
                relX = V.me.x;
                releaseX = V.b.x;
                peakForward = 0;
                pikeHit = false;
                releaseHit = aiBallHit(V.b, V.me);
                const rest = aiRestFromOwn(V.b, V.me.team);   // a toss that ends up upfield is a fine thing to do with a ball we cannot score with; dropping it near our own goal is not
                const restV = rest > NETX + 40 ? 30 : rest > NETX * 0.6 ? 0 : -60 * (1 - rest / (NETX * 0.6));
                v = Math.max(aiFlight(V.b, V.me.team) ? 200 - i * 0.05 : -40 + restV, releaseHit * (ai[V.me.id].chuck ? AI_CHUCK_MULT : 1) - 40) - (aiFlight(V.b, 1 - V.me.team) ? 300 : 0);
                let dk = null;
                for (let j = 0; j < AI_AFTER_STEPS; j++) {
                    if (j % 8 === 0) {                 // after letting go the AI dodges (see aiFree): judge the release with that, not with the AI standing frozen
                        dk = Math.hypot(V.b.x - V.me.x, V.b.y - V.me.y) < 170 ? aiDodge(V.me, V.b, V.me.r, W - V.me.r) : null;
                        n += 6;                        // (that look-ahead is not free: count it against the slice)
                    }
                    const kk = aiNoKeys();
                    if (dk) {
                        kk.l = dk.dir < 0;
                        kk.r = dk.dir > 0;
                        kk.up = dk.up;
                    }
                    const pv = V.b.vy > 0 ? Math.atan2(V.b.vy, Math.abs(V.b.vx)) : 0; // how steeply the ball is falling (for the plunge preference below)
                    const by0 = V.b.y, bvx0 = V.b.vx, bvy0 = V.b.vy; // (the ball as it is about to cross the line: where in the goal, and how flat)
                    const sc = aiSimStep(V, kk);
                    peakForward = Math.max(peakForward, (V.b.x - releaseX) * s);
                    const nearPike = s > 0 ? V.b.x > W - PL - BALL_R - 5 : V.b.x < PL + BALL_R + 5;
                    if (nearPike && V.b.y < GOAL_Y0 + LEDGE_T + BALL_R) pikeHit = true;
                    minD = Math.min(minD, aiGap(V));
                    minY = Math.min(minY, V.me.y);
                    minHome = Math.min(minHome, aiLeft(V.me.team) ? V.b.x : W - V.b.x);
                    if (aiDead(V)) {
                        v -= 1000;
                        dead = true;
                        break;
                    }
                    if (sc !== null) {
                        if (sc === V.me.team) {
                            scoreT = relT + j + 1;
                            const goalX = atk > 0 ? W : 0;
                            const guard = V.foes.reduce((best, foe) => {
                                const goalDistance = Math.abs(goalX - foe.x);
                                return !best || goalDistance < best.goalDistance ? { y: foe.y, goalDistance } : best;
                            }, null);
                            const shotStyle = aiShotStyleValue(by0, bvx0, bvy0, guard);
                            v += shotStyle.value;
                            v += (ai[V.me.id].plunge || 0) * Math.min(1, pv / (Math.PI / 3)); // campaign plunge preference
                            const mid = (GOAL_Y0 + GOAL_Y1) / 2, flat = Math.abs(bvy0) < 0.35 * Math.abs(bvx0);
                            if (flat && by0 < mid)                  // DRIVING (ai[i].drive): a flat, fast shot into the top half of the goal
                                v += (ai[V.me.id].drive || 0) * Math.min(1, Math.abs(bvx0) / 700);
                            if (by0 > mid + (GOAL_Y1 - mid) * 0.3 && Math.abs(bvy0) < 0.5 * Math.abs(bvx0)) // SWEEP (ai[i].sweep): a shot that skims the floor into the bottom of the goal
                                v += (ai[V.me.id].sweep || 0) * Math.min(1, (by0 - mid) / ((GOAL_Y1 - mid) * 0.8));
                        } else
                            v -= 500;                  // the release ended in OUR goal (the swing / the toss went in): as bad as it gets
                        break;
                    }
                    if (++n % AI_SLICE_H === 0)
                        yield;
                }
                if (relT < Infinity)
                    v += aiShotLaneValue(plan, peakForward, pikeHit);
                // A short tap can be a deliberate aerial set: release a modest,
                // recoverable ball, then re-grapple-hop into a stronger follow-up
                // instead of forcing a weak ceiling-bound shot immediately.
                if (plan === 'tap' && relT < Infinity) {
                    const setSpeed = Math.hypot(V.b.vx, V.b.vy);
                    const setRoom = (NETX - V.b.x) * s;
                    const setGap = Math.hypot(V.b.x - V.me.x, V.b.y - V.me.y);
                    const recoverableSet = V.b.y < aiFloorY(V.b.x) - 115 && V.b.y > V.b.r + 85 &&
                        setSpeed > 70 && setSpeed < 420 && setRoom > 110 &&
                        setGap < 430 && !aiRisky(V.b, V.me);
                    if (recoverableSet) v += 24;
                    else if (releaseHit < AI_HIT_MIN && !pikeHit && scoreT === Infinity)
                        v -= 145; // a loose aerial toss is not a scoring attempt merely because it crossed the net
                }
                // A release that simply gifts a slow/high ball to the opponent is worse than
                // keeping the tether and shaping a real attack. Score/hit rollouts already
                // carry their own reward and are exempt from this possession penalty.
                if (relT < Infinity && v < 180 && releaseHit < AI_HIT_MIN && !pikeHit && scoreT === Infinity &&
                    (V.b.x - NETX) * s > 35 && Math.hypot(V.b.vx, V.b.vy) < 560 &&
                    V.b.y < aiFloorY(V.b.x) - 180)
                    v -= 175;
                if (R && !dead && scoreT === Infinity) { // did not score inside the look-ahead: does it still, later? (only worth knowing in a race)
                    const e = aiRollEnd(V.b);
                    if (e.end === atk)
                        scoreT = relT + AI_AFTER_STEPS + e.steps;
                }
                break;
            }
            aiHeldKeys(V.me, V.b, h, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (AI_WHIPS[plan] && aiGap(V) < V.me.r + V.b.r + AI_WHIP_PAD)) { // (a whip needs a wide berth: the real boss reacts a few ticks late)
                v = -1000 + i;
                break;
            }
            if (sc !== null) {
                v = sc === V.me.team ? 250 : -500;
                if (sc === V.me.team)
                    scoreT = AI_PRE_H + i + 1;
                break;
            }
            minD = Math.min(minD, aiGap(V));
            minY = Math.min(minY, V.me.y);
            minBallY = Math.min(minBallY, V.b.y);
            minHome = Math.min(minHome, aiLeft(V.me.team) ? V.b.x : W - V.b.x);
            if (++n % AI_SLICE_H === 0)
                yield;
        }
        if (v === null) {                      // never let go within the look-ahead
            v = 0;
            const room = (NETX - V.b.x) * s;   // how much room there is between the ball and the net, on our side
            if (plan === 'pull')
                v += room < 110 ? Math.max(0, room) * 0.3 : -40; // worth it only until there is room behind the ball for a shot
            else if (plan === 'push')
                v += room > 150 ? Math.min(45, (V.b.x - x0) * s * 0.12) : -30; // carry it upfield when it is stuck far back
            else if (plan !== 'hold')
                v -= 30;                       // never got to shoot (shootF / shootU / loops)
            if (V.b.vx * s < -60 && (V.b.x - (s > 0 ? 0 : W)) * s < 260)
                v -= 120;                      // heading for our own goal
        }
        if (R) {                               // THE SHOT RACE: another body is about to score on us
            if (relT < Infinity) {             // this plan lets go at relT
                const rec = aiCanReceive(R, relX, relT);
                if (scoreT + AI_RACE_MARGIN < R.T)
                    v += 100 + (rec ? 60 : 0); // our shot lands first: go for it (best of all if we can still pick up the receive)
                else
                    v = rec ? Math.min(v, -10) - relT * 0.05 : v - 400; // our shot is too slow: it is worth nothing now; what counts is being free in time to deal with theirs
            } else if (AI_PRE_H + steps >= R.D - AI_DEFEND_LEAD)
                v -= 400;                      // still holding on when their ball arrives: it scores while we are tied up
            out.race = true;
        }
        if (minD < 44)
            v -= (44 - minD) * 8;
        if (minHome < NETX * AI_GOAL_BUFFER)
            v -= (NETX * AI_GOAL_BUFFER - minHome) * AI_GOAL_PEN; // dragged or swung the ball right up to our own goal line: even if it did not go in during the look-ahead, that is a coin flip we do not need
        if (minY < AI_CEIL_MARGIN)
            v -= (AI_CEIL_MARGIN - minY) * AI_CEIL_PEN;
        // A release that simply sends the ball into the ceiling usually gives
        // away possession and creates no useful follow-up. Penalize the ball's
        // ceiling skim independently of the player's own altitude.
        if (minBallY < ball.r + 54)
            v -= (ball.r + 54 - minBallY) * 1.25;
        if (AI_LOW && !AI_WHIPS[plan] && minY < AI_ALT_SOFT) v -= (AI_ALT_SOFT - minY) * AI_ALT_PEN; // stay low: coming down from a high float is where shots get through
        if (me0.counterT > 0) { // the Aerial Counter Boost is charged: the release is boosted (it is in the look-ahead already), so shoot it rather than sit on it
            if (v >= 90 && /^(shoot|sling|loop|whip)/.test(plan))
                v += AI_COUNTER_BONUS;
            else if (/^(hold|drop|pull|push)/.test(plan))
                v -= AI_COUNTER_HOLD_PEN;
        }
        if (AI_WHIPS[plan] && v >= 90)
            v += AI_WHIP_BONUS;                // the up-dash / down-dash whip scores in the look-ahead: a Speed of Light boss prefers its signature combo
        if (plan === 'loopO' && v >= 90)
            v += AI_OVERHAND_BONUS;            // the overhand shot works in the look-ahead (its release scores or hits): prefer it to the other shots
        vals[plan + (wv ? '+w' : '') + (pd ? '+p' + pd : '')] = v;
        v += plan === hs0.plan ? (aiCanDash(me0, hs0) ? 6 : AI_STICK) : 0; // keep the current plan unless another is clearly better (without a dash to spend, nothing else would ever commit it, and it flip-flopped between plans every 0.15 s)
        if (v > bestV) {
            bestV = v;
            out.plan = plan;
            out.val = v;
            out.warp = wv;
            out.plink = pd;
        }
    }
    // Nothing scores or hits anyone (usual without a dash) and 'hold' (0) beats every plan that merely tries: the AI stood still, timed out and dropped the ball at its own feet. Do the designed
    // opening instead: pull the ball back for room, then swing it over the top (loopO) and let the usual release rules take the shot. Never when the ball is already near our goal, and never if the rollout of that plan is bad.
    if (!R && !aiCanDash(me0, hs0) && Math.max(...Object.values(vals)) < 50 && (aiLeft(me0.team) ? x0 : W - x0) > NETX * 0.5) {
        const room0 = (NETX - x0) * s, looping = hs0.plan === 'loopO' || hs0.plan === 'loopU';
        const dflt = looping ? hs0.plan : (room0 < AI_PULL_ROOM && hs0.t < AI_PULL_MAX ? 'pull' : 'loopO'); // (once looping, stay looping: switching back to a pull is the back-and-forth)
        if (vals[dflt] !== undefined && vals[dflt] > -300) {
            out.plan = dflt;
            out.val = vals[dflt];
        }
    }
}
function aiAdvance(A) { // run one slice of the current job
    const fx = snapshotFx();                   // the copies nudge shared effect values: undo that
    A.job.out.now = A.job.age;                 // (the job skips jump delays that are already in the past by the time it gets to them)
    const r = A.job.gen.next();
    restoreFx(fx);
    A.job.age++;
    if (r.done)
        A.job.done = true;
}

// ---- RETREAT: get back over the net (a grapple jump up through the gap), planned by look-ahead like the other jumps ----
function aiRetreatKeys(me, R, k) {
    const s = aiSide(me), ours = s > 0 ? 'l' : 'r', theirs = s > 0 ? 'r' : 'l';
    if (!me.ground && R.j === 0) { k.up = true; k[ours] = true; R.t += DT; return; } // already in the air: float home
    if (R.j === 0 && Math.abs(me.x - NETX) < R.run) { k[theirs] = true; R.t += DT; return; } // room for the jump (the net would be the nearest thing to grapple)
    R.j += DT;
    const jt = R.j, taps = R.taps;
    k.up = jt < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.55);
    if (taps) {
        const i = Math.floor(jt / AI_TAP_T);
        k.z = i < taps && jt - i * AI_TAP_T < AI_TAP_ON;
        k.x = jt < taps * AI_TAP_T;
    }
    k[ours] = true;
}
function* aiRetreatJob(me0, frozen, out) {
    const S = aiSimNew(me0), s = aiSide(me0);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) { aiSimStep(S, frozen); if (aiDead(S)) return; }
    for (const run of [0, 70, 140]) for (const taps of [3, 2, 4, 6]) {
        const V = aiSimFork(S), R = { t: 0, j: 0, taps, run };
        for (let i = 0; i < 360; i++) {
            const k = aiNoKeys();
            aiRetreatKeys(V.me, R, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;
            if (R.j > 0.4 && V.me.ground) {
                if ((V.me.x - NETX) * s < -20) { out.ok = true; out.taps = taps; out.run = run; return; }
                break;
            }
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}

// ---- grapple mobility: use the real grapple physics as a movement tool ----
// These short macros are deliberately modest: the rollout must prove that the
// nearest-hook rule selected a surface (not the ball/decoy), and that the
// resulting movement beats ordinary steering before the live AI commits.
const AI_MOBILITY = true;
const AI_MOBILITY_HORIZON = 54; // 0.45 s at 120 Hz: score the weighted launch and counter-steer pulse
let AI_MOBILITY_MIN_GAIN = 10; // weighted movement is the default when it has even a modest, safe advantage over running/jumping
let AI_MOBILITY_COOLDOWN = 1.0;
function aiMobilityKeys(me, M, k) {
    M.t += DT;
    const t = M.t;
    if (M.kind === 'weighted-cross' && t >= 0.45) {
        // The weighted grapple is the launch, not the whole crossing. Once the
        // floor anchor has released, keep steering laterally through the upper
        // net opening instead of wasting the launch by returning to normal AI.
        k.z = false; k.x = false; k.up = true;
        k.l = M.dir < 0; k.r = M.dir > 0;
        return;
    }
    if (M.kind === 'wall-arrest') {
        k.z = t < 0.42;
        k.x = false;
        k.l = M.dir < 0;
        k.r = M.dir > 0;
        k.up = true;
        return;
    }
    // The hook's 0.05 s landing delay and 0.2 s drive window are both included.
    // Weight must still be down when the floor hook lands to get the weighted launch.
    k.z = t < 0.45;
    // A second, fresh weight press while the floor rope is still live creates
    // a follow-up kick. Reverse the lateral lean for that pulse to produce a
    // controlled counter-steer instead of repeating the same shove.
    const secondKick = t >= 0.30 && t < 0.40;
    k.x = t < 0.24 || secondKick;
    k.up = t < 0.42;
    const steer = secondKick && M.reverse ? -M.dir : M.dir;
    k.l = steer < 0;
    k.r = steer > 0;
}
function aiMobilityAnchor(me, kind) {
    if (!me.rope || me.onBall || me.tball) return false;
    if (kind === 'floor') return !!me.ropeGround;
    if (kind === 'wall') return !me.ropeGround && (me.rope.x <= 2 * PL || me.rope.x >= W - 2 * PL);
    return false;
}
function aiMobilityValue(S, targetStart, start, crossingRace = false) {
    const target = S.b;
    const dx = target.x - S.me.x, dy = target.y - S.me.y;
    const d = Math.hypot(dx, dy) || 1;
    const toward = (S.me.vx * dx + S.me.vy * dy) / d;
    const startD = Math.hypot(targetStart.x - start.x, targetStart.y - start.y);
    const endD = Math.hypot(dx, dy);
    // Reward useful approach velocity and position, while avoiding reckless
    // launches that leave the player far above/below the useful interception lane.
    const verticalFit = Math.max(-100, 100 - Math.max(0, Math.abs(dy) - 180) * 0.35);
    const heightGain = start.y - S.me.y;
    const upwardSpeed = Math.max(0, -S.me.vy);
    const approach = (startD - endD) * 0.8 + toward * 0.22 + verticalFit * 0.12 + heightGain * 0.22 + upwardSpeed * 0.10;
    if (!crossingRace) return approach;
    const startSide = Math.sign(start.x - NETX), endSide = Math.sign(S.me.x - NETX);
    const crossed = startSide && endSide && startSide !== endSide;
    const netProgress = Math.abs(start.x - NETX) - Math.abs(S.me.x - NETX);
    // A cross-arena scramble is won by getting over the net, not by making a
    // small diagonal improvement in Euclidean distance while remaining stuck.
    return approach + netProgress * 2.4 + (crossed ? 950 : 0);
}
function* aiMobilityJob(me0, frozen, target, out, crossingRace = false) {
    const base = aiSimNew(me0), start = { x: base.me.x, y: base.me.y }, targetStart = { x: base.b.x, y: base.b.y };
    const horizon = crossingRace ? 180 : AI_MOBILITY_HORIZON;
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {
        aiSimStep(base, frozen);
        if (aiDead(base)) return;
    }
    const candidates = [];
    // Baselines are important: a grapple is not automatically better than running.
    for (const dir of [-1, 0, 1]) for (const jump of [false, true]) {
        const V = aiSimFork(base);
        for (let i = 0; i < horizon; i++) {
            const k = aiNoKeys(); k.l = dir < 0; k.r = dir > 0; k.up = jump && i < 52;
            aiSimStep(V, k);
            if (aiDead(V)) break;
            if (++n % AI_SLICE === 0) yield;
        }
        if (!aiDead(V)) {
            const kind = jump ? 'baseline-jump' : 'baseline-run';
            const bias = typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me0, kind, crossingRace, aiUrgent(me0) ? 1 : 0) : 0;
            candidates.push({ kind, dir, value: aiMobilityValue(V, targetStart, start) + bias, plannerBias: bias });
        }
    }
    const baseline = candidates.length ? candidates.reduce((m, q) => Math.max(m, q.value), -1e9) : -100;
    let best = null;
    // Weighted launches off the floor: straight up and diagonally steered in either direction.
    for (const dir of (crossingRace ? [Math.sign(targetStart.x - start.x)] : [-1, 0, 1])) for (const reverse of [false, true]) {
        const V = aiSimFork(base), M = { kind: crossingRace ? 'weighted-cross' : 'weighted-floor', dir, reverse, t: 0 }, launch = { ok: false, invalid: false };
        for (let i = 0; i < horizon; i++) {
            const k = aiNoKeys();
            aiMobilityKeys(V.me, M, k);
            aiSimStep(V, k);
            if (V.me.onBall || V.me.tball) { launch.invalid = true; break; }
            if (V.me.ropeGround && V.me.rope) launch.ok = true;
            if (aiDead(V)) break;
            if (++n % AI_SLICE === 0) yield;
        }
        // The rollout is only the launch decision window. The live executor carries
        // momentum through the full crossing, so requiring a complete net crossing
        // inside this short simulation rejected every useful launch.
        if (launch.ok && !launch.invalid && !aiDead(V)) {
            const kind = crossingRace ? 'weighted-cross' : 'weighted-floor';
            const plannerBias = typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me0, kind, crossingRace, aiUrgent(me0) ? 1 : 0) : 0;
            const value = aiMobilityValue(V, targetStart, start, crossingRace) + plannerBias;
            if (!best || value > best.value) best = { kind, dir, reverse, value, plannerBias, anchor: 'floor' };
        }
    }
    // Wall tethering is only considered while airborne and close enough that a wall
    // can actually be the nearest hook. It is accepted only if the live physics
    // confirms a wall pivot and the player survives the fall/approach.
    if (!crossingRace && !base.me.ground) for (const dir of [-1, 1]) {
        const V = aiSimFork(base), M = { kind: 'wall-arrest', dir, t: 0 }, anchor = { ok: false };
        for (let i = 0; i < 30; i++) {
            const k = aiNoKeys(); aiMobilityKeys(V.me, M, k);
            aiSimStep(V, k);
            if (aiMobilityAnchor(V.me, 'wall')) anchor.ok = true;
            if (aiDead(V)) break;
            if (++n % AI_SLICE === 0) yield;
        }
        if (anchor.ok && !aiDead(V)) {
            for (let i = 30; i < AI_MOBILITY_HORIZON; i++) {
                const k = aiNoKeys(); k.l = dir < 0; k.r = dir > 0;
                aiSimStep(V, k);
                if (aiDead(V)) break;
                if (++n % AI_SLICE === 0) yield;
            }
            if (!aiDead(V)) {
                const plannerBias = typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me0, 'wall-arrest', crossingRace, aiUrgent(me0) ? 1 : 0) : 0;
                const value = aiMobilityValue(V, targetStart, start) + plannerBias;
                if (!best || value > best.value) best = { kind: 'wall-arrest', dir, value, plannerBias, anchor: 'wall' };
            }
        }
    }
    const requiredGain = typeof aiPlannerMobilityThreshold === 'function' ? aiPlannerMobilityThreshold(me0, crossingRace) : AI_MOBILITY_MIN_GAIN;
    if (best && (crossingRace || best.value >= baseline + requiredGain)) {
        out.ok = true;
        out.plan = best;
        out.gain = best.value - baseline;
        if (typeof aiPlannerRecord === 'function')
            aiPlannerRecord(me0, 'mobility-selection', { action: best.kind, plannerBias: best.plannerBias || 0, gain: out.gain, crossingRace });
    } else {
        out.reason = best ? 'insufficient-advantage' : 'no-valid-surface-anchor';
        out.gain = best ? best.value - baseline : null;
    }
}

// When a loose ball has cleared both players, the next play is a race for possession,
// not another invade. This symmetric test lets either AI break off combat and pursue it.
function aiLooseBallRace(me) {
    if (players.some(q => q.alive && q.onBall && q.tball === ball)) return false;
    const foes = players.filter(q => q.alive && q.team !== me.team);
    if (!foes.length) return false;
    const foe = foes.reduce((best, q) => !best || Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(best.x - ball.x, best.y - ball.y) ? q : best, null);
    const a = ball.x - me.x, b = ball.x - foe.x;
    const myGap = Math.hypot(a, ball.y - me.y), foeGap = Math.hypot(b, ball.y - foe.y);
    // An unattended ball is a race even when it lies between the players or
    // one AI is already on the ball's half. Requiring both players to be on the
    // same horizontal side of it incorrectly left the attacking-side AI in its
    // ordinary combat/stand-off plan. Keep a minimum separation so this does
    // not steal normal close-range grapple attempts.
    const maxRaceGap = Math.max(1800, W * 0.9);
    return myGap > 135 && foeGap > 135 && myGap < maxRaceGap && foeGap < maxRaceGap &&
        (Math.abs(a) > 75 || Math.abs(b) > 75);
}

function aiFree(i, me, A, k) { // keys for an AI that is not tethered
    A.mvGap = 0;
    A.retreat = false;
    A.tempoJumpCool = Math.max(0, (A.tempoJumpCool || 0) - DT);
    A.tempoJumpPulse = Math.max(0, (A.tempoJumpPulse || 0) - DT);
    A.tempoWeightCool = Math.max(0, (A.tempoWeightCool || 0) - DT);
    const s = aiSide(me), raceBall = aiLooseBallRace(me), b = raceBall ? ball : AIB, dx = b.x - me.x, away = (me.x - NETX) * s > 0; // away: we are over the net, on their half (a dash shot carries us there)
    const left = aiLeft(me.team), lo = left || away || raceBall ? me.r : NETX + me.r, hi = left && !away && !raceBall ? NETX - me.r : W - me.r; // the room to dodge in: our half, or the whole arena when racing across the net
    const mine = raceBall || (b.x - NETX) * s < 40 || (away && Math.abs(b.x - me.x) < 450); // a clear loose-ball scramble overrides combat and home-half waiting
    if (raceBall) {
        AIB = A.fb = ball; // forecasts and grapple-arrival checks must follow the real ball, not a nearby decoy
        // A loose-ball race invalidates every opponent-targeted invade. In
        // particular, Bow/Bat matchups must never keep two AIs fighting while
        // the ball is unattended on the other side of the arena.
        A.E = A.X = A.V = A.R = A.M = null;
        if (A.job && A.job.kind !== 'held' && !(A.job.kind === 'mobility' && A.job.crossingRace)) { A.job = null; A.out = null; }
        // Preserve both the evaluator and its committed executor. Cancelling either
        // every race tick makes a crossing impossible to complete.
        if (A.M && A.M.kind !== 'weighted-cross') A.M = null;
        A.invadePressureT = 0;
        A.invCool = Math.max(0, A.invCool || 0);
    }
    const heldNear = players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === ball) && (mine || Math.abs(ball.x - NETX) < 300); // an enemy has the ball near the net: it can be swung down at our goal
    const neutralBall = Math.hypot(ball.vx, ball.vy) < 38 && Math.abs(ball.x - NETX) < 220;
    A.neutralBallWait = neutralBall ? (A.neutralBallWait || 0) + DT : 0;
    if (A.E && !me.ground && !me.onBall && (A.E.t > AI_ENGAGE_MAX_T || (A.E.t > 0.25 && Math.hypot(ball.vx, ball.vy) < AI_SLOW_BALL && aiDodge(me, ball, lo, hi)))) { // an engage jump that never latched (the ball is not the nearest thing to grab, e.g. it rests on the net peak under us) must not carry us down onto it: give up and let the normal logic dodge or grab it
        A.E = null;
        A.rescueHold = null;
        A.cool = 0.3;
    }
    if (A.X && !me.ground && !me.onBall && (A.X.t > AI_ENGAGE_MAX_T || (A.X.t > 0.25 && Math.hypot(ball.vx, ball.vy) < AI_SLOW_BALL && aiDodge(me, ball, lo, hi)))) { // (same for a hop over the ball)
        A.X = null;
        A.cool = 0.3;
    }
    if (A.E) {                                 // in an engage jump: carry it out
        aiEngageKeys(me, b, A.E, k);
        if (me.ground && A.E.t > 0.3) {
            A.E = null;
            A.rescueHold = null;
            A.cool = 0.5;                      // landed without latching: breathe
        }
        return;
    }
    if (A.X) {                                 // hopping over the ball: carry it out
        aiCrossKeys(me, A.X, k);
        if (me.ground && A.X.t > 0.3) {
            A.X = null;
            A.cool = 0.3;
        }
        return;
    }
    if (A.V) {                                 // in an invade jump: carry it out
        if (!A.V.tgt.alive || (!me.ground && aiDodge(me, ball, lo, hi))) {
            A.V = null;                        // the target is gone, or the death ball is coming for us: stop, and let the normal logic dodge
            A.invCool = 2;
        } else {
            aiInvKeys(me, A.V.tgt, A.V, k);
            if ((me.ground && A.V.t > (A.V.run || 0) + 0.3) || A.V.done) {
                A.V = null;
                A.invCool = AI_INVADE_CD;
                A.invadePressureT = Math.max(A.invadePressureT || 0, 2.4);
                A.cool = 0.3;
            }
            return;
        }
    }
    if (A.M) { // carry out a mobility macro only for its short, simulated window
        const threat = (raceBall && A.M.kind === 'weighted-cross') ? null : aiDodge(me, ball, lo, hi);
        if (threat) {
            A.M = null; A.mobilityCool = 0.35;
            k.l = threat.dir < 0; k.r = threat.dir > 0; k.up = threat.up;
            A.grappleMobilityDecision = { tick: aiTickN, status: 'aborted', reason: 'ball-threat' };
            return;
        }
        const crossedForRace = A.M.kind === 'weighted-cross' && raceBall && A.M.startSide && Math.sign(me.x - NETX) !== A.M.startSide;
        if (crossedForRace || (A.M.kind === 'weighted-cross' && A.M.t > (A.M.commitDuration || 3.0)) ||
            (A.M.kind === 'wall-arrest' && (me.ground || !me.rope || me.onBall)) ||
            (A.M.kind === 'weighted-floor' && A.M.t > 0.14 && !me.rope && !me.pending)) {
            A.M = null; A.mobilityCool = AI_MOBILITY_COOLDOWN;
        } else {
            aiMobilityKeys(me, A.M, k);
            if ((A.M.kind === 'weighted-cross' && A.M.t > (A.M.commitDuration || 3.0)) || (A.M.kind !== 'weighted-cross' && A.M.t > (A.M.commitDuration || 0.48)) || (A.M.kind === 'wall-arrest' && A.M.t > 0.42 && !me.rope)) {
                A.M = null; A.mobilityCool = AI_MOBILITY_COOLDOWN;
            }
            return;
        }
    }
    if (A.job && A.job.kind === 'mobility') {
        const J = A.job, threat = J.crossingRace ? null : aiDodge(me, ball, lo, hi);
        if (threat) {
            A.job = null; A.mobilityCool = 0.35;
            k.l = threat.dir < 0; k.r = threat.dir > 0; k.up = threat.up;
            A.grappleMobilityDecision = { tick: aiTickN, status: 'rejected', reason: 'threat-emerged' };
            return;
        }
        Object.assign(k, J.age < AI_PRE ? J.frozen : {});
        if (!J.done) aiAdvance(A); else J.age++;
        if (J.done && J.age >= AI_PRE) {
            A.job = null;
            if (J.out.ok) {
                A.M = { ...J.out.plan, t: 0, commitDuration: typeof aiPlannerCommitDuration === 'function' ? aiPlannerCommitDuration(me, J.out.plan.kind) : undefined, startSide: Math.sign(me.x - NETX) };
                A.grappleMobilityDecision = { tick: aiTickN, status: 'committed', ...J.out.plan, gain: J.out.gain };
                aiMobilityKeys(me, A.M, k);
            } else {
                A.mobilityCool = 0.35;
                A.grappleMobilityDecision = { tick: aiTickN, status: 'rejected', reason: J.out.reason || 'no-advantage', gain: J.out.gain };
            }
        }
        return;
    }
    if (A.job && A.job.kind === 'invade') {    // an invade look-ahead is running
        const J = A.job;
        Object.assign(k, J.age < AI_PRE ? J.frozen : {});
        if (!J.done)
            aiAdvance(A);
        else
            J.age++;
        if (J.done && J.age >= AI_PRE) {
            A.job = null;
            if (J.out.ok && J.tgt.alive) {
                A.V = { t: 0, taps: J.out.taps, run: J.out.run, tgt: J.tgt, kind: J.out.kind };
                A.invadePressureT = Math.max(A.invadePressureT || 0, 3.2);
                aiStats.invades++;
                aiInvKeys(me, A.V.tgt, A.V, k);
            } else
                A.invCool = 1;                 // nothing lands: look again in a second
        }
        return;
    }
    if (A.job && A.job.kind === 'cross') {     // a cross look-ahead is running
        const J = A.job;
        Object.assign(k, J.age < J.pre ? J.frozen : {});
        if (!J.done)
            aiAdvance(A);
        else
            J.age++;
        if (J.done && J.age >= J.pre) {
            A.job = null;
            if (J.out.ok) {
                A.crossFail = 0;
                A.X = { t: 0, hold: J.out.hold };
                aiCrossKeys(me, A.X, k);
            } else {
                A.jcool = 0.15;
                A.crossFail++;
            }
        }
        return;
    }
    if (A.R) { // walking / jumping home
        if (aiDodge(me, ball, lo, hi)) { A.R = null; A.retCool = 0.4; } // the death ball is on us: normal dodge logic
        else {
            aiRetreatKeys(me, A.R, k);
            if (((me.x - NETX) * s < -20 && me.ground) || A.R.t + A.R.j > 4) { A.R = null; A.retCool = 1; A.retFail = 0; }
            return;
        }
    }
    if (A.job && A.job.kind === 'retreat') {
        const J = A.job;
        Object.assign(k, J.age < AI_PRE ? J.frozen : {});
        if (!J.done) aiAdvance(A); else J.age++;
        if (J.done && J.age >= AI_PRE) {
            A.job = null;
            if (J.out.ok) A.R = { t: 0, j: 0, taps: J.out.taps, run: J.out.run };
            else { A.retFail = (A.retFail || 0) + 1; A.retCool = 0.3; A.R = A.retFail >= 2 ? { t: 0, j: 0, taps: 3, run: 70 } : null; }
            if (A.R) aiRetreatKeys(me, A.R, k);
        }
        return;
    }
    if (A.job && A.job.kind === 'jump') {      // a jump look-ahead is running (and maybe a scheduled jump after it)
        const J = A.job;
        Object.assign(k, J.age < AI_PRE ? J.frozen : {}); // what the look-ahead assumed: keep walking for AI_PRE ticks, then stand
        if (!J.done)
            aiAdvance(A);
        else
            J.age++;
        if (J.done && J.age >= AI_PRE) {
            if (!J.out.ok || J.age > J.out.delay + 3) { // nothing works (or we are far too late for it): back to normal
                A.grappleDecision = { tick: aiTickN, status: 'rejected', reason: J.out.reason || 'no-safe-grapple-rollout', kind: A.interceptKind || 'approach' };
                A.interceptKind = null;
                A.pendingInterceptKind = null;
                A.job = null;
                A.jcool = 0.1;
                if (++A.fails % 6 === 0)
                    A.stand = AI_STANDS[(AI_STANDS.indexOf(A.stand) + 1) % AI_STANDS.length]; // standing still and failing: try another distance
            } else if (J.age >= J.out.delay + AI_LAG) {
                A.job = null;
                A.jcool = 0.1;
                A.fails = 0;
                A.grappleDecision = { tick: aiTickN, status: 'committed', reason: 'safe-grapple-rollout', kind: A.interceptKind || 'approach', delay: J.out.delay, taps: J.out.taps };
                A.pendingInterceptKind = A.interceptKind;
                A.interceptKind = null;
                if (me.ground) {
                    A.rescueHold = J.out.rescue !== undefined ? J.out.rescue : null; // a rescue grab lets go early (see aiHeldKeys)
                    A.E = { t: 0, mode: J.out.mode, taps: J.out.taps || 0 };
                    aiEngageKeys(me, b, A.E, k);
                }
            }
        }
        return;
    }
    const grip0 = aiCanGrip(me), mate = !raceBall && AI_TEAMWORK ? aiYield(me, b) : null;
    if (mate) {                                // a teammate has this ball (or is better placed): back them up (cover behind them) and stay clear of the death ball
        const anchor = s > 0 ? Math.min(b.x, mate.x) : Math.max(b.x, mate.x);
        const tx = Math.max(lo + 24, Math.min(hi, anchor - s * AI_SUPPORT_GAP));
        const gap = tx - me.x, toward = me.vx * Math.sign(gap);
        if (Math.abs(gap) > 16) {
            const brake = toward > 0 && Math.abs(gap) < toward * 0.5;
            k.r = gap > 0 !== brake;
            k.l = gap < 0 !== brake;
        }
        const dd = aiDodge(me, ball, lo, hi);
        if (dd) {
            k.l = dd.dir < 0;
            k.r = dd.dir > 0;
            k.up = dd.up;
        }
        A.invIdle = (A.invIdle || 0) + DT;
        if (AI_INVADE && !dd && grip0 && me.ground && !A.job && A.invCool <= 0 && A.invIdle > AI_INVADE_WAIT && aiInvadeSafe(me)) {
            const tgt = aiInvadeTarget(me, b);
            if (tgt) {                         // look for a jump that crashes into them (the keys we are pressing now are what the look-ahead assumes we keep pressing)
                A.out = {};
                A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
                Object.assign(k, aiNoKeys());  // stand still while it runs: the look-ahead plans from exactly here, so the real jump must start from exactly here
                A.invIdle = 0;
            }
        }
        return;
    }
    A.retCool = Math.max(0, (A.retCool || 0) - DT);
    A.invadePressureT = Math.max(0, (A.invadePressureT || 0) - DT);
    A.splitLaunchT = Math.max(0, (A.splitLaunchT || 0) - DT);
    // A strategic split is not just a stationary decoy: commit the active,
    // forward division to an invade while its rear copy remains home as cover.
    if (!raceBall && A.splitLaunchT > 0 && me.clones && me.clones.length && me.ground && grip0 && !A.job && A.invCool <= 0 && aiInvadeSafe(me)) {
        const launchTarget = aiInvadeTarget(me, ball);
        if (launchTarget) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), launchTarget, A.out), out: A.out, tgt: launchTarget, frozen: aiNoKeys(), age: 0, done: false, splitLaunch: true };
            A.splitLaunchT = 0;
            Object.assign(k, aiNoKeys());
            return;
        }
    }
    if (!raceBall && AI_AWAY && away) { // across the net: crash somebody only when no loose-ball race is active
        const tgt = aiInvadeTarget(me, b);
        if (me.ground && grip0 && tgt && A.invCool <= 0 && aiInvadeSafe(me)) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
            Object.assign(k, aiNoKeys());
            return;
        }
        const ballClose = grip0 && Math.hypot(b.x - me.x, b.y - me.y) < 560;
        const keepPressure = (A.invadePressureT || 0) > 0;
        if (keepPressure && !ballClose && me.ground) {
            const pressureTarget = aiInvadeTarget(me, b);
            if (pressureTarget) { const px = pressureTarget.x - me.x; k.l = px < -12; k.r = px > 12; k.up = pressureTarget.y < me.y - 65; }
            return;
        }
        if (!ballClose && !keepPressure && A.retCool <= 0) {
            if (!me.ground) { A.R = { t: 0, j: 0, taps: 3, run: 0 }; aiRetreatKeys(me, A.R, k); return; }
            A.out = {};
            A.job = { kind: 'retreat', gen: aiRetreatJob(me, aiNoKeys(), A.out), out: A.out, frozen: aiNoKeys(), age: 0, done: false };
            return;
        }
    } else if (!raceBall && AI_AWAY && !heldNear && !players.some(q => q !== me && q.team === me.team) && grip0 && me.ground && A.invCool <= 0 && aiInvadeSafe(me)) { // 1v1: an enemy holding the ball is busy: go and crash them
        const tgt = aiInvadeTarget(me, b);
        if (tgt && (tgt.onBall || aiInvadeEager(me, tgt))) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
            Object.assign(k, aiNoKeys());
            return;
        }
    }
    // a shot coming at us: schedule a jump so that we are up over its path when it arrives
    const grip = aiCanGrip(me), ready = grip && me.ground && (A.cool <= 0 || b !== A.heldBody) && (A.jcool || 0) <= 0, cnt = ready && aiCounterable(me, b), arr = ready ? (aiArrival(me) || (cnt ? aiCounterArrival(me) : null) || aiInterceptArrival(me)) : null; // (the sulking cooldown after a throw only applies to the body we just threw) // (no grip, no grab: with the grapple spent or locked out we only keep clear)
    A.grappleDecision = { tick: aiTickN, status: arr ? 'evaluating' : 'not-seeking', reason: arr ? (arr.kind || 'incoming-shot') : !me.ground ? 'not-grounded' : me.gCool > 0 ? 'grapple-cooldown' : me.gCharge <= AI_GRIP_MIN ? 'grip-meter-low' : A.cool > 0 && b === A.heldBody ? 'post-release-cooldown' : A.jcool > 0 ? 'jump-recovery' : 'no-predicted-window' };
    const urgent = arr ? aiUrgent(me) : false; // goal-bound shots may use the graze-rescue rollout; ordinary passes must pass the clean-grab safety test
    const ballAcrossNet = (me.x - NETX) * (ball.x - NETX) < 0;
    if (arr && (!raceBall || !ballAcrossNet && Math.hypot(ball.x - me.x, ball.y - me.y) < 420) && arr.t > (urgent ? 0.1 : 0.3) && arr.t < 1.9) {
        // launch as early as the reaction time allows, then later: the look-ahead takes the first (earliest) one that latches the ball and holds it. 2 or 4 grapple-jump taps are the usual winners;
        // fast, high shots need the taps, slow ones a plain jump.
        const last = Math.round(arr.t * 120) + 6, delays = [...new Set([0, 6, 14, 24, 36, 50, 66].map(d => Math.max(AI_PRE, AI_PRE + d)).filter(d => d <= last))];
        if (!delays.length) delays.push(AI_PRE);
        A.out = {};
        A.interceptKind = arr.kind || (urgent ? 'rescue' : 'goal-side');
        A.grappleDecision = { tick: aiTickN, status: 'evaluating', reason: A.interceptKind, arrival: arr.t, predictedX: arr.x ?? null, predictedY: arr.y };
        A.job = { kind: 'jump', gen: aiJumpJob(me, aiNoKeys(), delays, ['toward', 'none'], A.out, AI_LOW ? [2, 3, 4, 0, 6] : [2, 4, 3, 0, 6], false, urgent), out: A.out, frozen: aiNoKeys(), age: 0, done: false };
        if (!me.sim && arr.kind === 'opportunistic')
            aiStats.opportunityChecks = (aiStats.opportunityChecks || 0) + 1;
        return;
    }
    // the ball is behind us (between us and our own goal), slow and low: get round it first (see aiCrossJob). If crossing keeps failing, the normal approach below takes over.
    const behind = mine && (me.x - b.x) * s > 25 && Math.hypot(b.vx, b.vy) < 220 && b.y > aiFloorY(b.x) - 70 && (s > 0 ? b.x : W - b.x) > AI_CROSS_ROOM; // (and enough room between the ball and our goal to land and shoot from there)
    if (!behind)
        A.crossFail = 0;
    if (behind && me.ground && A.crossFail < 3 && (A.jcool || 0) <= 0 && Math.abs(dx) < 190 && Math.abs(dx) > 40) { // (a plain hop needs no grapple meter, and the sulking cooldown after a throw is about not re-grabbing: it does not apply to hopping round it)
        const pre = Math.hypot(b.vx, b.vy) < 30 ? AI_PRE_X : AI_PRE; // a ball lying still does not change while we think
        A.out = {};
        A.job = { kind: 'cross', gen: aiCrossJob(me, aiNoKeys(), A.out, pre), out: A.out, frozen: aiNoKeys(), age: 0, done: false, pre };
        return;
    }
    // the approach: run at the ball on t[2, 4, 0]he side we are already on, stopping a stand-off short of it (the jump check below picks the moment to go)
    let tx = null, cnt0 = null;
    // An enemy holding the ball over our half can swing it down steeply: it lands, loses its bounce and rolls to our goal faster than we can start running (we accelerate slowly). So while they hold
    // it we do not wait under it: we drop back towards our goal, where a ball rolling along the floor at us can be hopped and grabbed.
    const held = grip && heldNear && !me.onBall;
    A.retreat = held;
    if (held) {
        tx = Math.max(lo, Math.min(hi, NETX - s * NETX * AI_HELD_FRAC));
        if (!me.ground && me.y < aiFloorY(me.x) - 70 && !aiDodge(me, ball, lo, hi))
            k.x = true;                        // up in the air near the net (a contest that did not land): weight it, drop to the floor fast and get running (the weight key makes us fall quicker)
    }
    else if (raceBall) {
        // The loose-ball race outranks generic counter-positioning: the AI must
        // move to acquire this ball, not stand under a forecast lane or wait for
        // the opponent to make the first move.
        const leadX = b.x + Math.max(-100, Math.min(100, b.vx * 0.16));
        tx = Math.max(lo, Math.min(hi, leadX));
    } else if (grip && !arr && aiCounterable(me, b) && (cnt0 = aiCounterArrival(me))) { // an opponent's shot is on its way over: stand under where it will pass, ready to jump and grab it out of the air
        tx = Math.max(lo, Math.min(hi, cnt0.x));
    } else if (AI_CONTEST && grip && mine && !arr && aiUrgent(me)) { // the ball is going in and no jump is planned: go and stand where it will be, do not wait on the midline
        const f = aiForecast(), p = f.path.length ? f.path[Math.min(f.path.length - 1, Math.max(0, aiTickN - f.stamp) + 45)] : b;
        tx = Math.max(lo, Math.min(hi, p.x + (me.x >= p.x ? 1 : -1) * (A.stand || AI_STAND)));
    } else if (grip && mine && Math.abs(dx) < 500) {
        const side = me.x >= b.x ? 1 : -1, closing = -side * b.vx;
        const slow = Math.hypot(b.vx, b.vy) < 150 && me.ground; // a ball creeping along our floor (maybe towards our own goal): go right up to it and hop over it, do not hover at a safe stand-off while it trickles in
        tx = Math.max(lo, Math.min(hi, b.x + side * (slow ? 45 : (A.stand || AI_STAND))));
        if (closing > 90 && Math.abs(dx) < 220)
            tx = me.x;                         // it is rolling at us: hold, it will be grabbed or dodged
    } else if (grip && !mine && A.neutralBallWait > 1.0 && neutralBall && !heldNear) {
        // A ball sitting on/near the centre line is not a credible incoming shot.
        // After a short deadlock grace period, contest it from our side instead
        // of allowing both AIs to wait forever for the other to move first.
        tx = Math.max(lo, Math.min(hi, ball.x - s * (A.stand || AI_STAND)));
    } else
        tx = aiMid(me);                        // otherwise wait on the midline of our half (Midline Defense), not up against the net (Quell Rank Range)
    // Tempo waypoint: off-ball movement should remain purposeful even when no
    // immediate ball interception is available. It stages pressure, support, or
    // defensive counterplay without overriding urgent saves or active rollouts.
    const tempo = A.tactical && A.tactical.tempo;
    const supportCommit = tempo && tempo.mode === 'support';
    if (!raceBall && tempo && tempo.allowed && !arr && !aiUrgent(me) && !held &&
        (!mine || supportCommit || tempo.mode === 'equalize' || tempo.mode === 'counter' || tempo.mode === 'stabilize')) {
        const crossing = !!tempo.crossNet && (me.x - NETX) * aiGoalSign(me) < -me.r;
        const tempoLo = crossing ? me.r + 35 : lo + 35;
        const tempoHi = crossing ? W - me.r - 35 : hi - 35;
        tx = Math.max(tempoLo, Math.min(tempoHi, tempo.targetX));
        A.tempoPlan = { ...tempo, updatedAt: aiTickN, crossing };
    } else {
        A.tempoPlan = null;
    }
    // Spatial setup waypoint: only when ordinary movement is free to plan, the
    // current playbook explicitly requests a location, and no higher-priority
    // tactical intent (defense, counter, or ball acquisition) needs control.
    const spatial = A.sequencePlan && A.sequencePlan.action === 'accelerator' &&
        A.sequencePlan.phase === 'selected' && A.sequencePlan.setupTarget;
    const tacticalIntent = A.tactical && A.tactical.intent;
    if (!raceBall && spatial && (!tacticalIntent || tacticalIntent === 'reposition' || tacticalIntent === 'support') &&
        !aiUrgent(me) && Math.hypot(ball.x - me.x, ball.y - me.y) > 360 && !A.sp) {
        const sx = Math.max(lo + 90, Math.min(hi - 90, spatial.x));
        tx = sx;
        A.spatialPlan = { action: 'accelerator', stage: spatial.stage, x: sx, y: spatial.y, updatedAt: aiTickN };
    } else if (A.spatialPlan && A.spatialPlan.action === 'accelerator') {
        A.spatialPlan = null;
    }
    // Anticipate a likely opponent possession play. This is deliberately a
    // soft waypoint: immediate saves, planned interceptions, and held-ball
    // execution above retain priority over strategic lane positioning.
    const anticipation = A.tactical && A.tactical.anticipation;
    if (!raceBall && anticipation && !me.onBall && !arr && !aiUrgent(me) &&
        anticipation.confidence >= 0.22 &&
        (!A.tempoPlan || !A.tempoPlan.allowed || A.tempoPlan.mode === 'counter') &&
        (held || !mine || tacticalIntent === 'reposition' || tacticalIntent === 'support')) {
        tx = Math.max(lo + 35, Math.min(hi - 35, anticipation.x));
        A.anticipationPlan = { ...anticipation, updatedAt: aiTickN };
    } else {
        A.anticipationPlan = null;
    }
    // EVOLVED GENE: shift the waypoint toward (+) or away from (-) the goal we attack. Zero without a genome; never during an urgent save.
    const shift = typeof aiPlannerMobilityBias === 'function' && !aiUrgent(me) ? aiPlannerMobilityBias(me, 'baseline-run') / 65 * 90 * aiGoalSign(me) : 0;
    if (shift)
        tx = Math.max(Math.min(lo, tx), Math.min(Math.max(hi, tx), tx + shift));
    const gap = tx - me.x, toward = me.vx * Math.sign(gap);
    A.mvGap = gap;                             // (where we are heading: a dash with no cooldown uses it)
    if (Math.abs(gap) > 12) {
        const brake = toward > 0 && Math.abs(gap) < toward * 0.5; // too fast to stop in time: back off the throttle
        k.r = gap > 0 !== brake;
        k.l = gap < 0 !== brake;
    }
    // Detect a genuine lack of movement toward the chosen waypoint. A single
    // blocked run-up gets a jump attempt; we do not continually jump or disturb
    // an intentional defensive wait near the midline.
    const activeMove = Math.abs(gap) > 150 && (mine || heldNear || A.tactical?.intent === 'secure');
    const oldGap = A.lastMoveGap;
    if (activeMove && me.ground && oldGap !== null && oldGap !== undefined && Math.abs(gap) >= oldGap - 1.5)
        A.moveStallT = (A.moveStallT || 0) + DT;
    else if (!activeMove || Math.abs(gap) < 90)
        A.moveStallT = 0;
    A.lastMoveGap = Math.abs(gap);
    if ((A.moveStallT || 0) > 0.55 && me.ground && (A.moveStallJump || 0) <= 0) {
        A.moveStallJump = 0.45;
        A.moveStallT = 0;
    }
    if ((A.moveStallJump || 0) > 0) {
        k.up = true;
        A.moveStallJump = Math.max(0, A.moveStallJump - DT);
    }
    A.movementDecision = { targetX: tx, targetY: A.tempoPlan && A.tempoPlan.targetY, gap, mine, focusIsDecoy: AIB !== ball, intent: A.tactical && A.tactical.intent || 'legacy', stallT: A.moveStallT || 0,
        reason: raceBall ? 'cross-arena-loose-ball-race' : A.tempoPlan ? A.tempoPlan.reason : A.anticipationPlan ? A.anticipationPlan.reason : held ? 'enemy-ball-holder-retreat' : mine ? 'approach-focus' : neutralBall && A.neutralBallWait > 1.0 ? 'neutral-ball-contest' : 'midline-defense', tempoMode: A.tempoPlan && A.tempoPlan.mode };
    A.jcool = Math.max(0, (A.jcool || 0) - DT);
    A.idle = mine && Math.hypot(b.vx, b.vy) < 30 ? (A.idle || 0) + DT : 0; // a resting ball on our half that we are not getting anywhere with:
    if (A.idle > 4) {
        A.idle = 0;
        A.stand = AI_STANDS[(AI_STANDS.indexOf(A.stand) + 1) % AI_STANDS.length]; // come at it from a different distance
    }
    if (grip && mine && me.ground && A.cool <= 0 && A.jcool <= 0 && Math.hypot(dx, b.y - me.y) < 260 + (typeof aiPlannerMobilityBias === 'function' ? aiPlannerMobilityBias(me, 'baseline-jump') / 65 * 80 : 0) /* EVOLVED GENE: jump range */ && !(b === ball && Math.hypot(ball.vx, ball.vy) < AI_SLOW_BALL && aiDodge(me, ball, lo, hi))) { // worth asking whether a jump latches (not while the death ball is about to touch us as things stand: the look-ahead freezes our keys for several ticks, and a pivot slam on landing can slide us into it, so dodge first) (no longer waits for the dash to be ready: openings do not depend on it)
        if (Math.abs(dx) < 66) { k.l = k.r = false; }           // too close to keep running while we think
        A.out = {};
        A.job = { kind: 'jump', gen: aiJumpJob(me, { ...k }, [AI_PRE], ['toward', 'none', 'away'], A.out, dx * s > 20 ? AI_OVERHAND_TAPS : AI_LOW ? [2, 4, 0] : [2, 4, 0], true), out: A.out, frozen: { ...k }, age: 0, done: false };
        return;
    }
    let dodge = aiDodge(me, ball, lo, hi);    // the DEATH ball is going to reach us: pick the steering that keeps us furthest from it (our OWN decoys are harmless, but the enemy's kill on touch: see below)
    const dodgeBall = dodge;
    if (!dodge && AI_DECOY_DODGE) {            // an enemy decoy is solid and kills like the ball: steer clear of the one that will reach us first
        let best = null, bd = 1e9;
        for (const d of decoys)
            if (d.team !== me.team && Math.hypot(d.x - me.x, d.y - me.y) < bd) { bd = Math.hypot(d.x - me.x, d.y - me.y); best = d; }
        if (best && !(me.invT > 0))
            dodge = aiDodge(me, best, lo, hi);
    }
    // In the air with the ball about to be where we come down (a slow ball creeping under us, or one rolling at our landing spot): we cannot steer out of it for ever, and the grapple only
    // grabs the nearest thing, so if the ball is that, grab it NOW and let the held plans (which look ahead for a safe release) decide what to do with it.
    if (!me.ground && grip && (A.cool <= 0 || b !== A.heldBody) && (mine || (b.x - NETX) * s < 160) && (b === ball ? (dodgeBall || aiCounterable(me, b)) : aiUrgent(me))) { // (an opponent's shot in reach while we are already up: take it as an Aerial Counter, the boost makes the grab worth it)
        const gd = Math.hypot(dx, b.y - me.y);
        if (gd < RANGE - 15 && gd > me.r + b.r + 6) {
            const near = aiNearest(me, b);
            if (near && near.b && near.ball === b) {
                if (!(A.airT > 0)) {           // (a rollout is not free: redo it every few ticks, not every tick)
                    A.airOk = aiAirGrabSafe(me);
                    A.airT = 4;
                }
                A.airT--;
                if (A.airOk) {
                    k.z = true;
                    return;
                }
            }
        }
    }
    if (dodge) {
        k.l = dodge.dir < 0;
        k.r = dodge.dir > 0;
        k.up = dodge.up;
    } else if (AI_MOBILITY && !aiCampaign() && grip && !me.onBall && !me.casts.length && !A.job && !A.E && !A.X && !A.V && A.cool <= 0) {
        A.mobilityCool = Math.max(0, (A.mobilityCool || 0) - DT);
        const targetGap = Math.hypot(b.x - me.x, b.y - me.y);
        const crossingRace = raceBall && (me.x - NETX) * (b.x - NETX) < 0;
        const nearSurface = me.ground || (!me.ground && (me.x < 170 || me.x > W - 170));
        // Do not try to grapple-hop from the net's foot. Move into open floor
        // first so the nearest-hook rule can select a floor anchor, then launch
        // diagonally across the arena. This staging step is persistent and
        // deliberately suppresses the ordinary UP-to-climb behavior.
        if (crossingRace && me.ground && Math.abs(me.x - NETX) < 360) {
            const awayFromNet = me.x < NETX ? -1 : 1;
            k.l = awayFromNet < 0; k.r = awayFromNet > 0;
            k.up = false; k.x = false; k.z = false;
            A.grappleMobilityDecision = { tick: aiTickN, status: 'staging', reason: 'move-to-open-floor-before-weighted-cross', targetGap };
            return;
        }
        const ballBehind = b === ball && (me.x - b.x) * s > 35;
        const urgentRecovery = ballBehind && targetGap > 115 && targetGap < 1150;
        // A ball that has already passed us is a recovery sprint, not a normal
        // approach. Include that case even at shorter range; the weighted-floor
        // rollout must beat running/jumping before it is committed.
        if (A.mobilityCool <= 0 && nearSurface && (crossingRace ? targetGap < 1900 : (raceBall ? targetGap > 220 && targetGap < 1900 : ((targetGap > 210 && targetGap < 1100) || urgentRecovery)))) {
            A.out = {};
            A.job = { kind: 'mobility', crossingRace, gen: aiMobilityJob(me, { ...k }, b, A.out, crossingRace), out: A.out, frozen: { ...k }, age: 0, done: false };
            A.grappleMobilityDecision = { tick: aiTickN, status: 'evaluating', targetGap, crossingRace };
            return;
        }
    }
    // 2D tempo execution: a lane is only useful if the AI actually climbs or
    // drops toward it. Use short, cooldown-gated jump/weight pulses so this does
    // not become a permanent jump loop or override an imminent ball dodge.
    const laneY = A.tempoPlan && A.tempoPlan.targetY;
    if (!dodge && Number.isFinite(laneY) && !me.onBall && !me.rope && !me.pending) {
        if (me.ground && laneY < me.y - 105 && A.tempoJumpCool <= 0 && !k.up) {
            A.tempoJumpPulse = 0.11;
            A.tempoJumpCool = 0.62;
        }
        if (A.tempoJumpPulse > 0) k.up = true;
        if (!me.ground && laneY > me.y + 125 && A.tempoWeightCool <= 0 && !k.x) {
            k.x = true;
            A.tempoWeightCool = 0.24;
        }
    }
}
// An ENEMY decoy is solid and kills on touch, and none of the plans above (jobs, held swings, specials) look at it: they would walk, hop or swing straight into one. This runs last and overrides
// the movement keys: steer out of its way, let go of whatever we hold if it is about to hit us, and dash clear when it is close.
function aiDecoyReflex(me, A, k) {
    A.dcCool = Math.max(0, (A.dcCool || 0) - DT);
    A.decoyEscapeCool = Math.max(0, (A.decoyEscapeCool || 0) - DT);
    A.decoyEscapeT = Math.max(0, (A.decoyEscapeT || 0) - DT);
    if (!AI_DECOY_DODGE || me.invT > 0 || me.stunT > 0 || me.awakeT > 0)
        return;
    // Do not let a failed grapple-hop rollout turn into a deadlock between
    // nearby decoys. A plain UP jump is independent of grapple targeting and
    // gives the normal shot planner a fresh approach once the player clears them.
    if (A.decoyEscapeT > 0) {
        k.z = false; k.x = false; k.up = true; k.dn = false;
        k.l = false; k.r = false;
        return;
    }
    let d = null, bd = 1e9;
    for (const q of decoys) {
        const dist = Math.hypot(q.x - me.x, q.y - me.y);
        if (q.team !== me.team && dist < bd) { bd = dist; d = q; }
    }
    if (!d || bd > 380)
        return;
    const closeDecoys = decoys.filter(q => q.team !== me.team &&
        Math.abs(q.y - me.y) < me.r + q.r + 34 &&
        Math.abs(q.x - me.x) < (me.r + q.r) * 2.35);
    const boxed = closeDecoys.length >= 2 || bd < me.r + d.r + 24;
    const incomingDeathBall = aiDodge(me, ball, me.r, W - me.r);
    if (me.ground && boxed && !incomingDeathBall && A.decoyEscapeCool <= 0 && !me.onBall) {
        // Cancel stale grapple/interception work: its nearest-body assumption is
        // exactly what can keep choosing an unsafe grapple toward the decoy.
        A.job = null; A.E = null; A.X = null; A.M = null; A.V = null;
        A.rescueHold = null; A.pendingInterceptKind = null; A.interceptKind = null;
        A.decoyEscapeT = 0.18; A.decoyEscapeCool = 0.95;
        A.grappleDecision = { tick: aiTickN, status: 'bypassed', reason: 'plain-jump-decoy-escape' };
        k.z = false; k.x = false; k.up = true; k.dn = false;
        k.l = false; k.r = false;
        return;
    }
    const lo = me.r, hi = W - me.r, intent = (k.r ? 1 : 0) - (k.l ? 1 : 0);
    if (aiPathMin(me, d, intent, !!k.up, lo, hi) >= AI_THREAT)
        return;                                // what we were going to do is fine
    let dg = null, bestD = -1;                 // otherwise the steering that keeps us furthest from it
    for (const dir of [0, -1, 1])
        for (const up of [false, true]) {
            const m = aiPathMin(me, d, dir, up, lo, hi) + (dir === intent ? 6 : 0);
            if (m > bestD) { bestD = m; dg = { dir, up }; }
        }
    if (me.onBall)
        k.z = false;                           // (the rope would keep us in its path)
    k.l = dg.dir < 0; k.r = dg.dir > 0; k.up = dg.up;
    if (bd < 240 && A.dcCool <= 0 && me.dashSlot() >= 0 && !me.casts.length && !me.onBall) {
        const dir = dg.dir || (me.x >= d.x ? 1 : -1);
        if (aiSpotOk(me.x + dir * 300, me.y, me.r)) {
            k[aiDashKey(me)] = true; k.r = dir > 0; k.l = dir < 0; k.up = false; k.dn = false;
            A.dcCool = 0.5;
        }
    }
}
// PARRY REFLEX. A parry needs a fresh weight press, but the AI's keys are not presses (it taps weight all the time for grapple steps), so it opens the window itself (parryOn() in player-collide.js
// is false for it): whenever a death ball / an enemy decoy / an enemy arrow will be inside touching distance within AI_PARRY_T seconds. The window spends itself on the hit (the thing is thrown back
// off us instead of killing us) or, if the prediction was wrong, costs the usual PARRY_COOLDOWN, so it only fires on a real contact course. Not while invulnerable, or while holding that ball by the rope.
function aiParryThreat(me, b, R) {
    const rx = b.x - me.x, ry = b.y - me.y, vx = b.vx - me.vx, vy = b.vy - me.vy, vv = vx * vx + vy * vy;
    const t = vv > 1e-6 ? Math.max(0, Math.min(AI_PARRY_T, -(rx * vx + ry * vy) / vv)) : 0; // time of closest approach inside the horizon
    return Math.hypot(rx + vx * t, ry + vy * t) < R;
}
function aiParry(me, A) {
    A.pMiss = Math.max(0, (A.pMiss || 0) - DT);
    if (!AI_PARRY || !me.alive || me.sim || me.parryWin > 0 || me.parryCd > 0 || me.invT > 0 || me.awakeT > 0 || me.stunT > 0 || STG.safe)
        return;
    let hit = false;
    for (const b of [ball, ...decoys])
        if (!hit && b.team !== me.team && !(me.onBall && me.tball === b) && aiParryThreat(me, b, me.r + b.r))
            hit = true;
    if (!hit)
        for (const a of projOf('arrow'))
            if (!hit && a.team !== me.team && !a.stuck && !a.spent && !(a.ghost > 0) && aiParryThreat(me, a, me.r + ARROW_R))
                hit = true;
    if (!hit || A.pMiss > 0)
        return;
    if (Math.random() < AI_PARRY_SKILL) {
        me.parryWin = PARRY_WINDOW;
        aiStats.pw = (aiStats.pw || 0) + 1;
    } else
        A.pMiss = AI_PARRY_MISS_T;
}
// Bounded planner + loose-ball deadlock escape. Look-ahead jobs normally finish in a
// handful of slices; if one remains active too long it must not monopolize the
// controller indefinitely. The fallback is deliberately limited to a nearby,
// genuinely loose death ball (never a teammate's possession or an enemy carrier).
function aiStallRecovery(me, A, k) {
    const held = players.some(q => q.alive && q.onBall && q.tball === ball);
    const teammateHolding = players.some(q => q !== me && q.alive && q.team === me.team && q.onBall && q.tball === ball);
    const dist = Math.hypot(ball.x - me.x, ball.y - me.y);
    const active = me.alive && !me.onBall && !held && !teammateHolding && dist < 920;
    const WDG = A.__stallWatch || (A.__stallWatch = { x: me.x, y: me.y, t: 0, lastDist: dist });
    const moved = Math.hypot(me.x - WDG.x, me.y - WDG.y);
    const closing = dist < WDG.lastDist - 2.5;
    if (!active || moved > 5 || closing) {
        WDG.x = me.x; WDG.y = me.y; WDG.t = 0; WDG.lastDist = dist;
        return false;
    }
    WDG.t += DT;
    WDG.lastDist = dist;
    if (WDG.t < 0.72) return false;

    // Reclaim control from a stale look-ahead and take a direct, executable step.
    if (A.job && A.job.kind !== 'held') {
        A.job = null; A.out = null; A.jcool = Math.max(A.jcool || 0, 0.12);
    }
    if (A.E || A.X || A.M || A.V) {
        A.E = A.X = A.M = A.V = null;
        A.rescueHold = null;
    }
    const dx = ball.x - me.x, dy = ball.y - me.y;
    k.l = dx < -14; k.r = dx > 14;
    // If the ball is across the net, jump through the open upper gap rather than
    // repeatedly running into the net. Short pulses avoid permanent jump-lock.
    const across = (ball.x - NETX) * aiSide(me) < -me.r;
    if (across && me.ground && Math.abs(me.x - NETX) < 150) {
        A.__stallJump = Math.max(A.__stallJump || 0, 0.16);
    }
    if ((A.__stallJump || 0) > 0) {
        k.up = true;
        A.__stallJump = Math.max(0, A.__stallJump - DT);
    } else if (me.ground && dy < -125 && Math.abs(dx) < 420) {
        k.up = true;
    }
    if (dist < RANGE - 12 && dist > me.r + ball.r + 8 && aiCanGrip(me) &&
        (A.cool || 0) <= 0 && (A.jcool || 0) <= 0)
        k.z = true;
    A.movementDecision = { targetX: ball.x, targetY: ball.y, gap: dx, mine: true,
        focusIsDecoy: false, intent: 'stall-recovery', reason: 'loose-ball-deadlock-escape', stallT: WDG.t };
    // Reset the watchdog only after a real attempt, so it can retry if the first
    // jump/grapple was blocked but cannot spam an input every frame.
    if (WDG.t > 1.15) WDG.t = 0.25;
    return true;
}

function aiDrive(i) {
    if (i <= aiLastI)
        aiTickN++;                             // a new tick (aiDrive runs once per AI per tick, in order)
    aiLastI = i;
    const me = players[i], A = ai[i], k = aiNoKeys();
    // Planner watchdog: a generator that monopolizes the decision loop is not a
    // valid plan. Keep held-ball shaping intact; bound only free-movement jobs.
    if (A.job && A.job.kind !== 'held') {
        const limits = { jump: 150, cross: 150, mobility: 210, invade: 240, retreat: 210 };
        const limit = limits[A.job.kind] || 210;
        if (A.job.age > limit) {
            A.job = null; A.out = null;
            A.jcool = Math.max(A.jcool || 0, 0.12);
            A.invCool = Math.max(A.invCool || 0, 0.12);
        }
    }
    if (typeof aiSequenceAdvance === 'function')
        aiSequenceAdvance(me, A);
    AIB = A.fb = aiPickFocus(me, A);           // initial focus from the established focus rules
    if (typeof aiTacticalSelectFocus === 'function')
        AIB = A.fb = aiTacticalSelectFocus(me, A, AIB); // ranked intent can promote defense, counterplay, or ball acquisition
    A.t -= DT;
    A.cool = Math.max(0, (A.cool || 0) - DT);
    A.invCool = Math.max(0, (A.invCool || 0) - DT);
    A.shotT = Math.max(0, (A.shotT || 0) - DT); // time left in the window after letting go of the ball, when a follow-up shove / arrow may finish the shot
    A.noGrab = Math.max(0, A.noGrab - DT);
    if (me.onBall) {
        A.M = null;
        if (!A.held) {                         // just latched on
            A.held = true;
            A.hs = { t: 0, dashT: null, n: 0, plan: 'hold', next: 0.05, noDash: Math.random() >= AI_DASH_USE, opportunistic: A.pendingInterceptKind === 'opportunistic' };
            A.pendingInterceptKind = null;
            if (A.rescueHold != null) {       // this grab is a rescue: hold the 'hold' plan for the planned moment, then let go (no replanning)
                A.hs.rescue = A.rescueHold;
                A.hs.next = A.rescueHold; // (the normal plans take over once the rescue hold is over)
                A.rescueHold = null;
            }
            A.E = null;
            A.job = null;
        }
        const hs = A.hs;
        A.heldBody = AIB;                      // (remembered for the cooldown after we let go)
        if (me.tball === AIB && !A.job && hs.t >= hs.next && hs.dashT === null && !hs.commit) { // (re)plan; not once the dash is spent, that plan is committed
            A.out = { race: AI_RACE ? aiOtherThreat(me) : null };
            A.job = { kind: 'held', gen: aiHeldJob(me, hs, A.out), out: A.out, age: 0, done: false };
        }
        if (A.job && A.job.kind === 'held') {
            aiAdvance(A);
            if (A.job.done && A.job.age >= AI_PRE_H) {
                if (A.job.out.plan) {
                    hs.plan = A.job.out.plan;
                    if (AI_WHIPS[hs.plan]) aiStats.sw = (aiStats.sw || 0) + 1;
                    hs.warp = !!A.job.out.warp;
                    hs.plink = A.job.out.plink || null;
                }
                if (!A.job.out.race && A.job.out.val >= AI_COMMIT_V && !aiCanDash(me, hs) && /^(shoot|sling|loop|whip)/.test(hs.plan))
                    hs.commit = true;           // a shot that works in the look-ahead, and no dash to commit us: stop second-guessing it
                A.raceMode = !!A.job.out.race;  // (if we let go during a race, it is to go and deal with the other ball: no sulking cooldown)
                hs.next = hs.t + 0.15;
                A.job = null;
            }
        }
        aiHeldKeys(me, AIB, hs, k);
        // A held grapple is useful only while it is changing the ball's position
        // or velocity. If the ball and rope setup have stopped making progress,
        // release before the four-second grip meter tears the player away.
        const heldBall = me.tball || AIB;
        if (aiHeldProgressStalled(hs, heldBall) && !aiFlight(heldBall, me.team) && aiBallHit(heldBall, me) < AI_HIT_MIN) {
            k.z = false;
            A.grappleDecision = { tick: aiTickN, status: 'released', reason: 'held-ball-no-progress', stall: hs.stallT };
        }
        if (me.tball !== ball && aiPathMin(me, ball, 0, false, me.r, W - me.r) < me.r + ball.r + 12)
            k.z = false;                       // holding a decoy while the DEATH ball is about to reach us: let go and dodge
        else if (me.tball !== ball && A.combo === 'decoyArrow' && hs.t > 0.35 && aiDcaPressure(me) && !(aiFlight(me.tball, me.team) || aiBallHit(me.tball, me) >= AI_HIT_MIN))
            k.z = false;                       // stage 5: they are shooting on us and our decoy swing is not about to land: drop it and go and defend
        if (me.tball === AIB && players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === AIB)) { // tug of war: an enemy has it too
            hs.tug = (hs.tug || 0) + DT;
            if (hs.patience === undefined)
                hs.patience = 0.8 + Math.random() * 1.8; // random, so the two do not give up in lockstep
            if (hs.tug > hs.patience)
                k.z = false;                   // let go; the other one is left holding it and will shoot
        }
    } else {
        if (A.held) {                          // just let go (a throw): do not snatch it straight back
            A.held = false;
            A.hs = null;
            A.job = null;
            A.cool = A.raceMode ? 0.05 : 1;
            A.shotT = 1.5;
            A.raceMode = false;
            A.t = 0;
        }
        aiFree(i, me, A, k);
    }
    // If ordinary strategy has produced no physical progress toward a nearby
    // loose death ball, bypass the stand-off fallback and make a direct attempt.
    aiStallRecovery(me, A, k);
    if (AI_SPECIALS) aiSpecial(me, A, k);
    aiWallGuard(me, A, k);                 // Wallless stage: the keeper's weighted grapple hops overrule the plans above
    aiDecoyReflex(me, A, k);
    aiParry(me, A);
    Object.assign(me.keys, aiLag(A, k));
}
// ---- Wallless goal guard (see aiWallGuard below).
// On the Wallless stage the goal mouths reach the ceiling, so a high shot is a goal unless the keeper is up there to meet it. The AI nearest her own goal reacts to a shot (the ball flying at
// her goal at speed) that will arrive above her, or is already above her: WEIGHT held and the grapple tapped (a weighted grapple jump off the floor chains higher each time; in the air the tap
// re-hooks the nearest surface), and the moment the ball is within reach the grapple is held to grab it. Runs after the normal special logic each tick, so it owns the movement keys while it applies.
function aiWallGuard(me, A, k) {
    if (me.sim || !me.alive || !(me.stunT <= 0 || me.stunT === undefined) || typeof STG === 'undefined' || !STG.wallless || me.onBall) {
        A.wgT = 0;
        return;
    }
    const atk = aiGoalSign(me), gx = atk > 0 ? 0 : W, toward = -atk * ball.vx;      // her own goal line, and how fast the ball is flying at it
    if (toward < 250 || Math.abs(ball.x - gx) > W * 0.8 || Math.abs(me.x - gx) > W * 0.45) {
        A.wgT = 0;
        return;
    }
    const t = Math.min(1.5, Math.abs(ball.x - gx) / toward), arrives = ball.y + ball.vy * t;
    if (!(arrives < me.y - 45 || ball.y < me.y - 60)) {                               // it will not come in above her: the ordinary defence is enough
        A.wgT = 0;
        return;
    }
    A.wgT = (A.wgT || 0) + DT;
    k.x = true;
    if (Math.hypot(ball.x - me.x, ball.y - me.y) < playerReach(me)) {
        k.z = true;                                                                      // in reach: grab it
        return;
    }
    k.z = A.wgT % 0.26 < 0.16;                                                           // hop, hop, hop
    k.dn = false;
}
// Reaction delay: A.lvl (0..1, default 1 = none) is how sharp this computer player is. Below 1 it acts on what it decided a few ticks ago (up to AI_LAG_MAX ticks at lvl 0), which
// spoils the timing of its planned jumps and releases: the campaign uses it to make the early bosses beatable. The queue is dropped whenever the level changes.
const AI_LAG_MAX = 14;
function aiLag(A, k) {
    const lag = aiCampaign() ? Math.round((1 - Math.max(0, Math.min(1, A.lvl === undefined ? 1 : A.lvl))) * AI_LAG_MAX) : AI_LEVEL_LAG[aiLevelIdx()]; // (the campaign's bosses have their own level; everything else uses the menu's AI level)
    if (!lag) {
        A.kq = null;
        return k;
    }
    const q = A.kq && A.kq.lag === lag ? A.kq : (A.kq = { lag, a: [] });
    q.a.push({ ...k });
    return q.a.length > lag ? q.a.shift() : q.a[0];
}
