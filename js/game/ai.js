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
const AI_RESCUE_AFTER = 120;             // steps played after the release to see whether the ball still gets in
const AI_RESCUE_MARGIN = 7;              // a rescue grab only has to keep this many u clear of touching the ball (the normal search wants a 36 u gap); it must never touch
const AI_DASH_USE = 0.35;                 // chance that a latch is allowed to use the dash shot at all (0 = never dashes, 1 = old behaviour). The rest of the time it shoots with the rope alone.
const AI_THREAT = 50; // dodge when the ball would get this close (u; touching is 30)
const AI_SPECIALS = true;                  // false = the AI only ever uses Dash, like before
const AI_SPECIAL_POOL = ['dash', 'plinko', 'marionette', 'decoy', 'arrow', 'bat', 'barbwire', 'warp', 'awakened', 'explode', 'hopper', 'boomerang', 'portal', 'swap', 'smoke', 'swerve', 'mines', 'split', 'accelerator', 'builder'];
const AI_BAT_SEE = 300;                    // u: only look at the death ball for a swing when it is this close (the rollouts are not free)
const AI_BAT_MELEE = 50;                   // u: an enemy this far beyond the bat's reach is still looked at for a melee swing (they may walk into it)
const AI_BARB_HOLD = 1.1;                  // s: how long a barbwire that is out is held (its cooldown is 2x the time it was out)
const AI_BARB_TAPS = [0, 2, 3, 4];         // grapple-jump tap counts a barbwire jump tries (the wire wants a low, controlled float over the enemy)
const AI_BARB_NEAR = 300;                  // u: an enemy this close is checked for a lucky wire shot
const AI_WARP_HOME = 0.4;                  // fraction of NETX from our own goal line where the warp marker is dropped (the back half of our side)
const AI_WARP_FAR = 380;                   // u from that spot: further than this counts as "out invading"
const AI_AWAKE_SEE = 520;                  // u: an enemy this close makes an Awakened AI power up
const AI_SLAM_MIN = 250;                   // a ball slam must be worth this much in the rollout (it scores or hits an enemy)
const AI_EXPLODE_MIN = 200;                // a blast must leave the world worth this much (kills an enemy / scores / ...)
const AI_EXPLODE_GAIN = 200;               // ... and at least this much better than not blasting
const AI_LOW = true;                       // low-to-ground style
const AI_ALT_SOFT = H * 0.45, AI_ALT_PEN = 0.06; // held plans lose points for flying above this height
const AI_CONTEST = true;                   // move to meet a shot instead of waiting at the midline
const AI_AWAY = true;                      // 1v1: crash an enemy while across the net, otherwise get home
const AI_LOOP_DASH = true;                 // dash mid-loop to keep the orbit fast
const AI_PULL_ROOM = 110;                  // 'pull' stops running home once the ball is this far (u) onto our side of the net: enough room behind it for a shot (same number the plan scoring in aiHeldJob uses)
const AI_PULL_MAX = 0.9;                   // s: the longest a pull keeps running home after the latch
const AI_GOAL_BUFFER = 0.4;                // fraction of NETX: a plan that drags or swings the ball nearer our own goal line than this (on the rope, or after a release) is marked down
const AI_GOAL_PEN = 1.5;                   // points lost per u inside that buffer
const AI_COMMIT_V = 120;                   // a rope-only (no dash) latch whose best plan is worth at least this (it scores or hits someone in the look-ahead) sticks with it instead of re-planning every 0.15 s
const AI_OVERHAND_TAPS = [2, 3, 4, 0];     // the overhand setup: stand behind the ball and hop over it with a weighted grapple-jump (these tap counts, in this order); a plain jump only as the last resort
const AI_OVERHAND_BONUS = 40;              // a loopO whose release scores or hits beats an equally good dash shot: it is the more reliable shot and needs no dash
const AI_STICK = 24;                       // bonus for staying with the current plan when there is no dash to commit us (the dash holder keeps the old +6: spending the dash is its commitment)
let AI_COUNTER_ON = true;
const AI_COUNTER = true;                   // lean into the Aerial Counter Boost: go and meet a shot an opponent has just let go of, grab it in the air, and shoot it with the boost
const AI_COUNTER_BONUS = 80;               // a boosted release that scores or hits beats the other plans by this much
const AI_COUNTER_HOLD_PEN = 40;            // a plan that only holds / drops / drags the ball while the boost is charged loses this much (the boost is for shooting)
const AI_COUNTER_REACH = 150;              // u: how close to the ball's path we try to be to meet it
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
    Object.assign(ai[i], { plan: null, t: 0, age: 0, noGrab: 0, held: false, hs: null, E: null, job: null, cool: 0, jcool: 0, fails: 0, idle: 0, stand: undefined, threat: false, X: null, crossFail: 0, rescueHold: null, airT: 0, airOk: false, V: null, invCool: 0, invIdle: 0, sp: null, spCool: 0, spT: 0, R: null, retCool: 0, retFail: 0 });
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
        if (x > W - PL - r && y < roof && !STG.wallless)
            return false;                      // hit the jut above the goal (a wall-less arena has none: the goal mouth runs up to the ceiling)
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
const AI_HIT_STEPS = 90, AI_HIT_MIN = 110;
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
                let v = e.air ? 150 + ((ai[me.id] && ai[me.id].kill) || 0) : 90; // (a campaign boss with `kill`: a player who has been knocked up is a target worth more than a goal)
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
// ---- which body are we thinking about? ----
// There can be several balls on the field: the death ball and any decoys. A decoy scores like the death ball but never kills. Every prediction and look-ahead below works on ONE body, AIB:
// the one we are tethered to, else the one that will reach our goal soonest, else (if the death ball is not on our half) the nearest decoy on our half, else the death ball. The death ball is the only
// thing that can kill us, so the dodge always watches it, whatever AIB is.
const AI_DECOY_DODGE = true;               // an enemy decoy kills on touch: dodge it like the death ball
const AI_DECOYS = true;                    // false = decoys are ignored, like before
const AI_TEAMWORK = true;                  // 2v2: only the teammate best placed for a ball goes for it; the other stays clear (false = both pile in, like before)
const AI_SUPPORT_GAP = 140;                // u: the player giving way to a teammate holds position this far behind them (towards our goal) instead of freezing
const AI_YIELD_MARGIN = 20;                // u: a teammate has to be this much closer to the ball before we give way (ties go to the lower player id)
const AI_CEIL_MARGIN = 70, AI_CEIL_PEN = 5; // held plans: penalty per u that we get closer than this to the ceiling (a fast ball on the rope can drag us up there and kill us)
const AI_INVADE = true;                    // 2v2: the player giving way to a teammate may jump over the net and crash into an enemy to throw off their shot / positioning (false = never)
const AI_INVADE_TAPS = [2, 3, 4];          // grapple-jump tap counts the invade search tries
const AI_INVADE_RUNS = [0.4, 0.3, 0.5, 0.2, 0.6, 0.8, 0, 1.0, 1.2]; // seconds of running at the target before the jump (the search tries each)
const AI_INVADE_MIN_V = 180;               // u/s: the closing speed a crash needs to be worth the trip
const AI_INVADE_CD = 5;                    // s between invades
const AI_INVADE_WAIT = 0.8;                // s of backing up a teammate before the first invade
const AI_INVADE_REACH = 560;               // u: only enemies this close (horizontally) are worth a try
const AI_RACE = true;                      // the Shot Race: while holding a ball, weigh our shot against another ball about to score on us (false = ignore the other ball, like before)
const AI_RACE_MARGIN = 4;                  // ticks: our shot has to land at least this long before their ball does to count as winning the race
const AI_DEFEND_LEAD = 40;                 // ticks (~0.33 s) it takes us, once free, to react and jump to a ball coming at our goal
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
    for (const b of [ball, ...decoys])
        if (aiForecast(b).end === goal)
            return false;
    return Math.hypot(ball.x - me.x, ball.y - me.y) > 320 || Math.hypot(ball.vx, ball.vy) < 120; // (a ball lying around near us is no danger; one moving about near us is)
}

// ---- teamwork (2v2) ----
// Should we leave this ball to a teammate? Yes if they are holding it, or are clearly better placed for it (and able to grapple). Two defenders going for the same ball get in each other's way.
function aiYield(me, b) {
    const dm = Math.hypot(b.x - me.x, b.y - me.y);
    for (const t of players) {
        if (t === me || t.team !== me.team || !t.alive)
            continue;
        if (t.onBall && t.tball === b)
            return t;                          // they have it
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
const aiInGoal = b => (b.x < -8 || b.x > W + 8) && (STG.wallless || b.y > GOAL_Y0) && b.y < GOAL_Y1; // (wall-less: no jut, so a ball above the usual opening is in the goal too)
const AI_FC_STEPS = 300, AI_FC_EVERY = 20; // (re-forecast a body every 20 ticks at most, and at most one body per tick; a body that leaves its predicted path is re-done at once)
let aiFcDoneTick = -1;
let aiTickN = 0, aiLastI = 99;
const aiFcMap = new Map();                 // body -> its forecast (the death ball and every decoy get one)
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
        return null;                           // not coming at us (or already past)
    const path = aiForecast().path;
    for (let n = 0; n < path.length; n++)
        if ((path[n].x - me.x) * s < 50)
            return { t: (n + 1) * DT, y: path[n].y };
    return null;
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
const AI_GRIP_MIN = 1.6, AI_FLOAT_T = 0.5, AI_JUMP_HOLD = 0.6, AI_STAND = 90, AI_STANDS = [90, 130, 70, 160, 110], AI_HOLD_MAX = 1.6;
const AI_SLICE = 96, AI_PRE = 8;          // jump jobs: physics steps per tick, and the ticks of latency they plan around
const AI_SLICE_H = 48, AI_PRE_H = 24;      // held-plan jobs: bigger, because they must finish within their latency window (AI_PRE_H ticks) to be about the moment they land
const AI_JUMP_STEPS = 180, AI_SAFE_STEPS = 84, AI_HELD_STEPS = 96, AI_AFTER_STEPS = 72, AI_LOOP_STEPS = 180, AI_LOOP_MAX = 2.4, AI_STALL_MAX = 2.2; // look-ahead lengths (steps): a jump, the safe time after latching, a held plan, the time after a release
const AI_WAIT_FRAC = 0.5; // where the AI waits when the ball is not its business: 0 = against the net, 0.5 = the midline of its half (the book's Midline Defense), 1 = at its goal. (The old spot was 90 u from the net, about 0.19.)
const AI_RICOCHET = true;                  // a plinko user drops pegs where a shot is going to pass, to aim it (false = pegs only for dodging and at the usual spots)
const AI_SPEED_OF_LIGHT = true;            // a dash with no cooldown (dashMin 0) is used as locomotion
const AI_HELD_FRAC = 0.8;                  // how far back towards our goal we wait while the enemy holds the ball over our half (1 = at the goal line)
const aiMid = me => NETX - aiSide(me) * AI_WAIT_FRAC * NETX;
// Grapple-jump launches: tap the grapple on the floor with weight held (weight multiplies the kick, and each tap within 1.5 s of the last makes the next one stronger and adds to our
// upward speed), then fly up with jump held. n taps reach higher, faster, than a plain jump; the look-ahead decides which n works.
const AI_TAP_T = 0.17, AI_TAP_ON = 0.13; // one tap every 0.17 s, the grapple down for 0.13 s (the hook needs 0.1 s to land)
const aiSide = me => (aiLeft(me.team) ? 1 : -1); // +1: we defend the left goal and attack to the right
const aiNoKeys = () => ({ l: false, r: false, up: false, dn: false, z: false, x: false, sp: false, sp2: false });
const aiNearest = (me, b) => me.candidates(me.sim ? b : ball).reduce((m, o) => (!m || o.d < m.d ? o : m), null); // (a planning copy only knows the body it plans with; the real game also offers the death ball and every decoy)
const aiDashKey = me => (me.slots().find(s => s[1] === 'dash') || ['sp'])[0]; // the key the dash is on (a campaign boss may have it on the second key)
const aiPlinkoKey = me => (me.slots().find(s => s[1] === 'plinko') || ['sp'])[0]; // the key the plinko is on
const aiCanDash = (me, hs) => me.has('dash') && me.dashSlot() >= 0 && !(hs && hs.noDash); // hs.noDash: this latch shoots with the rope only
const aiCanGrip = me => me.gCool <= 0 && me.gCharge > AI_GRIP_MIN; // the grapple meter: enough left to latch on and do something with it

// Keys for a tethered AI. hs = { t: seconds since the latch, plan, dashT: when we dashed (or null), n: tick counter }.
function aiHeldKeys(me, b, hs, k) {
    const s = aiSide(me), tb = me.tball || b, plan = hs.plan || 'hold', dashPlan = plan === 'shootF' || plan === 'shootU', shoot = dashPlan || plan === 'sling' || plan === 'slingU', loop = plan === 'loopO' || plan === 'loopU';
    hs.t += DT;
    hs.n = (hs.n || 0) + 1;
    k.z = plan !== 'drop';                     // 'drop' = let go right now (the ball is about to get us)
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
    if ((shoot || loop) && hs.n % 2 === 0 && (hs.dashT !== null ? hs.t - hs.dashT > 0.14 : hs.t > (loop ? 0.35 : 0.4)) && (aiFlight(tb, me.team) || aiBallHit(tb, me) >= AI_HIT_MIN))
        k.z = false;                           // it will score (or hit an enemy that cannot get out of the way): let go
    else if (hs.t > (loop ? AI_LOOP_MAX : AI_HOLD_MAX) && (plan !== 'pull' || !pulling) && plan !== 'push' && !aiRisky(tb, me))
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
const AI_CROSS_MIN_GAP = 46;               // u: a hop over the ball must stay at least this far from it (contact is ~32: the old 34 left 2 u, and the real jump never starts exactly where the plan assumed)
const AI_CROSS_HOLDS = [0.7, 1.1, 1.6], AI_CROSS_CLEAR = 40, AI_CROSS_ROOM = 150; // how long the jump key is held (s), and how far behind the ball we must land (u)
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
    if (me.tball)
        me.tball = me.tball === AIB ? b : aiBallCopy(me.tball);
    for (const q of players)                   // an enemy tethered to the ball too (tug of war): their rope matters, keys frozen
        if (q !== me0 && q.team !== me0.team && q.alive && q.onBall && q.tball === AIB) {
            const f = aiClone(q);
            f.tball = b;
            foes.push(f);
        }
    return { me, b, foes };
}
function aiSimFork(S) {
    const b = aiBallCopy(S.b), me = aiClone(S.me);
    if (S.me.tball)
        me.tball = b;
    return { me, b, foes: S.foes.map(f => { const c = aiClone(f); c.tball = b; return c; }) };
}
function aiSimStep(S, k) { // one physics step; returns the scoring team if the ball scored
    Object.assign(S.me.keys, k);
    for (const f of S.foes)
        f.step(S.b);
    S.me.step(S.b);
    const sc = S.b.step(); // the SIDE that scored (0 = the left team's end), not the team: after a side swap they differ
    return sc === null ? null : sideSwap(sc);
}
const aiGap = S => Math.hypot(S.me.x - S.b.x, S.me.y - S.b.y);
const AI_DEAD_PAD = 6;                     // u: a look-ahead calls it a death when the gap is this much more than touching. (Dying costs a boss her cooldowns, so she would rather concede a goal than shave a ball: the real game never matches the look-ahead to the last u)
const aiDead = S => aiGap(S) < S.me.r + S.b.r + AI_DEAD_PAD || (STG.deadly && !campaignFloorSafe(S.me) && campaignOnFloor(S.me)); // (campaign 2, stage 5: the floor kills, so a plan that ends on it is a death too)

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
    const S = aiSimNew(me0), hs = { ...hs0 }, plans = aiCanDash(me0, hs0) ? ['shootU', 'shootF', 'sling', 'loopO', 'loopU', 'pull', 'push', 'hold', 'drop'] : ['sling', 'slingU', 'loopO', 'loopU', 'pull', 'push', 'hold', 'drop'], s = aiSide(me0), x0 = S.b.x;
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
        let minD = 1e9, minY = 1e9, minHome = 1e9, v = null, relT = Infinity, scoreT = Infinity, relX = 0, dead = false; // minHome: the ball's closest approach to our goal line
        const steps = plan === 'loopO' || plan === 'loopU' ? AI_LOOP_STEPS : AI_HELD_STEPS; // a loop needs time to come round
        for (let i = 0; i < steps && v === null; i++) {
            const k = aiNoKeys();
            if (!V.me.onBall) {                // let go: where does it go, and does it then hit us?
                relT = AI_PRE_H + i;
                relX = V.me.x;
                const rest = aiRestFromOwn(V.b, V.me.team);   // a toss that ends up upfield is a fine thing to do with a ball we cannot score with; dropping it near our own goal is not
                const restV = rest > NETX + 40 ? 30 : rest > NETX * 0.6 ? 0 : -60 * (1 - rest / (NETX * 0.6));
                v = Math.max(aiFlight(V.b, V.me.team) ? 200 - i * 0.05 : -40 + restV, aiBallHit(V.b, V.me) - 40) - (aiFlight(V.b, 1 - V.me.team) ? 300 : 0);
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
                            v += (ai[V.me.id].plunge || 0) * Math.min(1, pv / (Math.PI / 3)); // plunge shots (a boss trait, ai[i].plunge): a score that comes down steeply is worth more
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
                if (R && !dead && scoreT === Infinity) { // did not score inside the look-ahead: does it still, later? (only worth knowing in a race)
                    const e = aiRollEnd(V.b);
                    if (e.end === atk)
                        scoreT = relT + AI_AFTER_STEPS + e.steps;
                }
                break;
            }
            aiHeldKeys(V.me, V.b, h, k);
            const sc = aiSimStep(V, k);
            if (aiDead(V)) {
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
            v -= (AI_CEIL_MARGIN - minY) * AI_CEIL_PEN; // a plan that flings us up into the ceiling (fast ball + rope) ends with us and the ball in the same corner
        if (AI_LOW && minY < AI_ALT_SOFT) v -= (AI_ALT_SOFT - minY) * AI_ALT_PEN; // stay low: coming down from a high float is where shots get through
        if (me0.counterT > 0) { // the Aerial Counter Boost is charged: the release is boosted (it is in the look-ahead already), so shoot it rather than sit on it
            if (v >= 90 && /^(shoot|sling|loop)/.test(plan))
                v += AI_COUNTER_BONUS;
            else if (/^(hold|drop|pull|push)/.test(plan))
                v -= AI_COUNTER_HOLD_PEN;
        }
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

// ================= SPECIALS =================
const aiGoalSign = me => (aiLeft(me.team) ? 1 : -1); // the goal we attack: +1 = right
function aiBallAt(n, body = ball) { // where the free body will be n ticks from now (real-physics forecast)
    const f = aiForecast(body);
    if (!f.path.length)
        return { x: body.x + body.vx * n * DT, y: body.y + body.vy * n * DT };
    return f.path[Math.max(0, Math.min(f.path.length - 1, aiTickN - f.stamp + n - 1))];
}
// Value of a ball future: advance the ball `delay` ticks, add a kick (kx, ky), play on. +260 kills an enemy, +300 scores for us, -400 scores on us, -1000 kills us, 0 nothing happens.
function aiPushValue(me, b0, delay, kx, ky, cancel, keep = 0) { // keep = the share of the ball's motion against the shove that survives the cancel (a weak marionette charge takes less off; 0 = it stops dead)
    const fx = snapshotFx(), atk = aiGoalSign(me), b = aiBallCopy(b0), self = aiEnemySnap(me);
    const foes = players.filter(q => q.team !== me.team && q.alive).map(aiEnemySnap);
    let v = 0;
    for (let n = 0; n < 150 + delay; n++) {
        if (n === delay && (kx || ky)) {
            if (cancel) { const m = Math.hypot(kx, ky), ux = kx / m, uy = ky / m; if (ux && b.vx * ux < 0) b.vx *= keep; if (uy && b.vy * uy < 0) b.vy *= keep; } // (marionette cancels motion against the shove)
            b.vx += kx;
            b.vy += ky;
            const s = Math.hypot(b.vx, b.vy);
            if (s > BALL_VMAX) b.boost = Math.max(b.boost, Math.min(1, (s - BALL_VMAX) / (PAD_MAX - BALL_VMAX)));
        }
        const sc = b.step();
        aiEnemyStep(self);
        for (const e of foes) aiEnemyStep(e);
        if (Math.hypot(b.x - self.x, b.y - self.y) < self.r + b.r) { v = -1000; break; }
        if (foes.some(e => Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r)) { v = 260 - n * 0.4; break; }
        if (sc !== null || aiInGoal(b)) { v = (b.x < W / 2 ? -1 : 1) === atk ? 300 - n * 0.4 : -400; break; }
    }
    restoreFx(fx);
    return v;
}

function aiPegHelps(me, x, y) { // does a peg at (x, y) stop a shot that would score on us?
    const threat = -aiGoalSign(me), fx = snapshotFx();
    if (aiRollEnd(ball).end !== threat) return false;
    pegs.push({ x, y, vx: 0, vy: 0, r: PEG_R, team: me.team, owner: me, flash: 0, life: PEG_LIFE });
    const after = aiRollEnd(ball).end;
    pegs.pop();
    restoreFx(fx);
    return after !== threat;
}

// ---- MARIONETTE: shove the ball the way a rollout says is best (kill a holder, reverse a jumper's ball into their goal, deny a shot) ----
const AI_MARIO_DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
// The shove grows with how long the special key is HELD (marionetteV in player-casts.js: a tap is only MARIONETTE_V_MIN, a hold of MARIONETTE_CHARGE_T s is the full MARIONETTE_V). So the computer holds
// the key down for the charge it wants, then lets go. The rollouts below start the kick when the key comes up, i.e. `ticks` from now; a shove that arrives too late to matter simply scores badly.
// A full hold is always tried; a shorter, weaker one too when something is about to happen (the ball is at us / their holder is on it).
const AI_MARIO_HOLDS = [MARIONETTE_CHARGE_T, 0.55];
const aiMarioKick = (dx, dy, hold) => { const m = Math.hypot(dx, dy), V = marionetteV(hold); return { kx: dx / m * V, ky: dy / m * V, keep: MARIONETTE_CANCEL_SCALES ? 1 - V / MARIONETTE_V : 0, ticks: Math.ceil(hold / DT) + 2 }; };
const aiMarioValue = (me, dx, dy, hold) => { const q = aiMarioKick(dx, dy, hold); return aiPushValue(me, ball, q.ticks, q.kx, q.ky, true, q.keep); };
// The campaign swarm: with two or more of my extra death balls out, shove them all along the arrow that sends the most of them through the other player (and doesn't wreck the real ball).
function aiSwarmShove(me, A, k, foes) {
    const sw = decoys.filter(d => d.swarm && d.owner === me);
    if (sw.length < 2 || !foes.length)
        return false;
    const v0 = aiPushValue(me, ball, 0, 0, 0, false);
    let best = null;
    for (const [dx, dy] of AI_MARIO_DIRS) {
        if (me.ground && dy < 0)
            continue;
        const m = Math.hypot(dx, dy), ux = dx / m, uy = dy / m;
        let hits = 0;
        for (const d of sw) {
            const vx = (ux && d.vx * ux < 0 ? 0 : d.vx) + ux * MARIONETTE_V, vy = (uy && d.vy * uy < 0 ? 0 : d.vy) + uy * MARIONETTE_V; // (a full charge: she holds the key for it)
            let hit = false;
            for (let t = 0.1; t <= 1.6 && !hit; t += 0.1) {
                const x = d.x + vx * t, y = d.y + vy * t + 0.5 * BALL_G * t * t;
                hit = foes.some(f => Math.hypot(f.x - x, f.y - y) < f.r + d.r + 60);
            }
            if (hit)
                hits++;
        }
        if (hits && aiMarioValue(me, dx, dy, MARIONETTE_CHARGE_T) >= v0 - 300 && (!best || hits > best.hits))
            best = { hits, dx, dy };
    }
    if (!best || best.hits < Math.max(2, Math.ceil(sw.length / 2)))
        return false;
    k.sp = true;
    k.l = best.dx < 0; k.r = best.dx > 0; k.up = best.dy < 0; k.dn = best.dy > 0;
    A.sp = { id: 'mario', dx: best.dx, dy: best.dy, hold: MARIONETTE_CHARGE_T, t: 0 };
    return true;
}
function aiSpMarionette(me, A, k) {
    if (me.cd.marionette > 0 || me.onBall || me.rope || me.pending)
        return;
    if (players.some(q => q !== me && q.team === me.team && q.alive && q.onBall && q.tball === ball))
        return; // a teammate has it
    const foes = players.filter(q => q.team !== me.team && q.alive);
    if (aiSwarmShove(me, A, k, foes))
        return;
    const holder = foes.some(q => q.onBall && q.tball === ball), near = foes.some(q => Math.hypot(q.x - ball.x, q.y - ball.y) < 380), threat = aiForecast(ball).end === -aiGoalSign(me);
    const shot = (A.shotT || 0) > 0; // we have just let go of the ball: a shove may carry it into their goal
    if (!holder && !near && !threat && !shot)
        return; // (the rollouts are not free: only look when something is going on)
    const v0 = aiPushValue(me, ball, 0, 0, 0, false);
    let best = null;
    const urgent = holder || threat || foes.some(q => Math.hypot(q.x - ball.x, q.y - ball.y) < 200);
    for (const hold of urgent ? AI_MARIO_HOLDS : [MARIONETTE_CHARGE_T])
        for (const [dx, dy] of AI_MARIO_DIRS) {
            if (me.ground && dy < 0) continue; // an up arrow on the floor would also jump
            const v = aiMarioValue(me, dx, dy, hold);
            if (!best || v > best.v + (hold < best.hold ? 60 : 0)) best = { v, dx, dy, hold }; // (a full charge wins a near tie)
        }
    if (best && ((best.v >= 200 && best.v - v0 >= 400 && best.v > 100) || (shot && best.v >= 240 && v0 < 100))) { // (the second case: it was going nowhere, and the shove puts it in their goal or on an enemy)
        k.sp = true;
        k.l = best.dx < 0; k.r = best.dx > 0; k.up = best.dy < 0; k.dn = best.dy > 0;
        A.sp = { id: 'mario', dx: best.dx, dy: best.dy, hold: best.hold, t: 0 }; // keep the key down for the charge (aiSpecialRun), then let go with the arrows still held = fire
    }
}

// ---- ARROW ----
function aiArrowAng(me, S, charge) {
    const V = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * charge, T = S.kind === 'ball' ? ball : S.foe;
    let t = Math.hypot(T.x - me.x, T.y - me.y) / V, px = T.x, py = T.y;
    for (let i = 0; i < 2; i++) {
        if (S.kind === 'ball') { const p = aiBallAt(Math.round(t * 120)); px = p.x; py = p.y; }
        else { px = T.x + T.vx * t; py = T.y + T.vy * t + (T.ground ? 0 : 0.5 * G * t * t); }
        t = Math.hypot(px - me.x, py - me.y) / V;
    }
    return Math.atan2(py - 0.5 * ARROW_G * t * t - me.y, px - me.x); // aim high by the drop
}
function aiArrowPlan(me) {
    const dist = Math.hypot(ball.x - me.x, ball.y - me.y);
    if (dist < 1000) { // shoot the death ball when a rollout says it saves a goal or scores one
        const S = { kind: 'ball' }, ch = 0.8, V = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * ch, n = Math.round(dist / V * 120), ang = aiArrowAng(me, S, ch);
        const v = aiPushValue(me, ball, n, Math.cos(ang) * V * ARROW_BALL_K, Math.sin(ang) * V * ARROW_BALL_K, false), v0 = aiPushValue(me, ball, 0, 0, 0, false);
        if (v >= v0 + 150 && v > -100)
            return { kind: 'ball', charge: ch };
    }
    let best = null, bd = 900; // cover fire: an enemy in the air, or one holding the ball (setting up a shot)
    for (const e of players)
        if (e.team !== me.team && e.alive && (!e.ground || e.onBall)) {
            const d = Math.hypot(e.x - me.x, e.y - me.y);
            if (d < bd) { bd = d; best = e; }
        }
    return best ? { kind: 'foe', foe: best, charge: 0.6 } : null;
}
function aiSpArrow(me, A, k) {
    if (me.cd.arrow > 0 || me.onBall || me.rope || me.pending || me.casts.length)
        return;
    if (Math.hypot(ball.x - me.x, ball.y - me.y) < 160 || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2)
        return; // aiming roots us to the spot: never with the death ball about to arrive
    const plan = aiArrowPlan(me);
    if (plan) { k.sp = true; A.sp = { id: 'arrow', t: 0, ...plan }; }
}
function aiArrowRun(me, A, k, S) {
    S.t += DT;
    const c = me.casting('arrow');
    if (!c || (S.kind === 'foe' && !S.foe.alive) || S.t > 2.2) { A.sp = null; A.spCool = 0.5; return; }
    const diff = wrapAng(aiArrowAng(me, S, S.charge) - c.ang), danger = !!aiDodge(me, ball, me.r, W - me.r);
    k.l = diff < -0.06; k.r = diff > 0.06; k.up = false; k.dn = false; // (RIGHT turns clockwise; a deadband avoids double taps, which would snap the aim)
    k.sp = true;
    if (danger || (c.charge >= S.charge && Math.abs(diff) < 0.08)) { // fire
        k.sp = false;
        A.sp = null;
        A.spCool = 0.3;
    }
}

// ---- PLINKO: a peg in the way of a shot (and step out of it), or a wall of pegs in front of our goal ----
const aiPlinkoWant = me => pegs.filter(q => q.owner === me).length < PEG_MAX && ((ball.x - NETX) * aiSide(me) >= 40 || players.some(q => q.team !== me.team && q.alive && q.onBall));
const aiPlinkoSpot = me => {
    const n = pegs.filter(q => q.owner === me).length;
    if (ai[me.id].plinkoBoost && n === 1)  // the boosting peg (stage 2): up by the net on our half: a shot that clips it comes off faster (pegs bounce like the hatchet), and the held-ball plans look for exactly that
        return NETX - aiSide(me) * PL * 4.5;
    const off = RUN + PL * (n ? 3.2 : 1.4);
    return aiLeft(me.team) ? off : W - off;
};
const aiWaitX = me => (AI_SPECIALS && me.has('plinko') && me.cd.plinko <= 0 && aiPlinkoWant(me) ? aiPlinkoSpot(me) : aiMid(me));
// ---- PLINKO RICOCHET: a peg bounces whatever hits it along the contact normal at twice its speed (PAD_E, at least 500 u/s), so a peg dropped where a shot is going to pass is a mirror that can aim it.
// She looks at where the free ball is going, tries a peg at each spot on the floor near her (with her pushed out left, right or up, like the real cast), plays the ball on through the peg and keeps the spot
// when that is clearly better than doing nothing: the ball ends up hitting the player, going into their goal, or at least not into hers. Never when it would also hit her.
const AI_RIC_REACH = 190, AI_RIC_STEP = 24, AI_RIC_MIN_GAIN = 150;
function aiRicochetFind(me) {
    if (ball.vx * ball.vx + ball.vy * ball.vy < 150 * 150 || me.casts.length)
        return null;
    const foes = aiFoes(me);
    if (!foes.length)
        return null;
    const atk = aiGoalSign(me), fo = foes.reduce((m, q) => (!m || Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(m.x - ball.x, m.y - ball.y) ? q : m), null);
    const path = [], b = aiBallCopy(ball), fx = snapshotFx();
    for (let n = 0; n < 150; n++) {            // where the ball goes if nothing changes
        path.push({ x: b.x, y: b.y });
        if (b.step() !== null || aiInGoal(b))
            break;
    }
    restoreFx(fx);
    const v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(ball), foes.map(aiEnemySnap));
    let best = null;
    const spots = [];                          // where a peg could go: right where we are (in the air too: the peg appears where the cast began), or on the floor within a short walk
    spots.push({ x: me.x, y: me.y, dx: 0 });
    if (me.ground)
        for (let dx = -AI_RIC_REACH; dx <= AI_RIC_REACH; dx += AI_RIC_STEP)
            if (Math.abs(dx) > 8)
                spots.push({ x: me.x + dx, y: aiFloorY(me.x + dx) - me.r, dx });
    for (const sp of spots) {
        const px = sp.x, py = sp.y;
        if ((px - NETX) * aiSide(me) > -PL * 1.5 || px < PL * 2 || px > W - PL * 2 || !aiSpotOk(px, Math.min(py, aiFloorY(px) - me.r - 9), me.r))
            continue;                          // (our half only, and not against the net or a wall)
        let when = -1;                         // the ball has to pass close enough to touch a peg there (and late enough for us to get there, cast and be out of the way)
        for (let n = 0; n < path.length; n++)
            if (Math.hypot(path[n].x - px, path[n].y - py) < ball.r + PEG_R + 4) { when = n; break; }
        if (when < 0 || when * DT < 2 * Math.sqrt(Math.abs(sp.dx) / 185) + PLINKO_CAST + 0.15) // (she accelerates slowly: about 2 s for 170 u)
            continue;
        for (const [pk, ux, uy] of [['l', -1, 0], ['r', 1, 0], ['up', 0, -1], ['dn', 0, 1]]) {
            const sx = px + ux * (me.r + PEG_R + 1), sy = py + uy * (me.r + PEG_R + 1);
            if (!aiSpotOk(sx, Math.min(sy, aiFloorY(sx) - me.r - 9), me.r))
                continue;
            const peg = { x: px, y: py, vx: 0, vy: 0, r: PEG_R, team: me.team, owner: me, flash: 0, life: PEG_LIFE };
            pegs.push(peg);
            let v;
            try { v = aiRollWorld(atk, { x: sx, y: sy, vx: 0, vy: 0, r: me.r, up: false }, aiBallCopy(ball), foes.map(aiEnemySnap)); }
            finally { pegs.pop(); }
            if (v - v0 >= AI_RIC_MIN_GAIN && v <= 0 && v0 <= -400)
                v = aiRicReturn(peg, fo, sx, sy, me); // not a goal or a hit, but a shot that was going to hurt us now comes back at them: worth something (0 to 120)
            if (v - v0 >= AI_RIC_MIN_GAIN && v > 0 && (!best || v > best.v))
                best = { v, x: px, y: py, key: pk, when, air: !sp.dx && !me.ground };
        }
    }
    return best;
}
// the ball comes off the peg fast and heading at the player (within about 30 degrees of the line to them): 60 to 120 (0 if it also hits us, or the peg does nothing)
function aiRicReturn(peg, fo, sx, sy, me) {
    const b = aiBallCopy(ball), fx = snapshotFx();
    pegs.push(peg);
    let out = 0, pv = Math.hypot(b.vx, b.vy);
    try {
        for (let n = 0; n < 110; n++) {
            if (b.step() !== null)
                break;
            if (Math.hypot(b.x - sx, b.y - sy) < me.r + b.r + 4)
                { out = 0; break; }
            const v = Math.hypot(b.vx, b.vy);
            if (v - pv > 120) {                // that was the peg
                const ex = fo.x - b.x, ey = fo.y - b.y, el = Math.hypot(ex, ey) || 1, dot = (b.vx * ex + b.vy * ey) / (v * el);
                out = dot > 0.85 ? 60 + Math.min(60, (v - 450) / 8) : 0;
                break;
            }
            pv = v;
        }
    } finally { pegs.pop(); restoreFx(fx); }
    return out;
}
function aiRicochetRun(me, A, k, S) { // walk to the spot, press plinko with the push direction held, then stay out of the way for a moment
    S.t += DT;
    if (me.cd.plinko > 0 || S.t > 1.6 || (!S.pressed && (me.onBall || Math.hypot(ball.vx, ball.vy) < 100))) {
        A.sp = null;
        A.spCool = 0.4;
        return;
    }
    const dx = S.x - me.x;
    if (S.pressed) {
        if (S.t - S.pressed > 0.3) { A.sp = null; A.spCool = 0.3; }
        return;
    }
    if ((me.ground || S.air) && Math.abs(dx) < 7) {
        k.l = S.key === 'l'; k.r = S.key === 'r'; k.up = S.key === 'up'; k.dn = S.key === 'dn';
        k[aiPlinkoKey(me)] = true;
        S.pressed = S.t;
        aiStats.ric = (aiStats.ric || 0) + 1;
    } else {
        k.r = dx > 7; k.l = dx < -7; k.up = false; k.dn = false;
    }
}
function aiSpPlinko(me, A, k) {
    if (me.cd.plinko > 0 || me.onBall || me.casts.length)
        return;
    if (AI_RICOCHET && ((A.ricT = (A.ricT || 0) - 1) <= 0)) {
        A.ricT = 8;                            // (about fifteen looks a second)
        const r = aiRicochetFind(me);
        if (r) {
            A.sp = { id: 'ric', t: 0, x: r.x, key: r.key, pressed: 0, air: r.air };
            A.job = null;
            return;
        }
    }
    if (A.E || A.X || A.V)
        return;                                // (the dodge peg and the standing spot are for when we are not in the middle of a jump)
    const f = aiForecast(ball), off = Math.max(0, aiTickN - f.stamp);
    if (f.path.length && (f.end === -aiGoalSign(me) || aiDodge(me, ball, me.r, W - me.r))) {
        let close = 1e9, at = null, when = 0;
        for (let n = off; n < Math.min(f.path.length, off + 100); n++) {
            const d = Math.hypot(f.path[n].x - me.x, f.path[n].y - me.y);
            if (d < close) { close = d; at = f.path[n]; when = n - off; }
        }
        if (at && close < 70 && when > 15) { // it passes right by us: peg goes where we stand, we get pushed out along the arrows (away from the ball)
            const ux = me.x - at.x, uy = me.y - at.y, m = Math.hypot(ux, uy) || 1;
            k.l = ux / m < -0.38; k.r = ux / m > 0.38; k.up = uy / m < -0.38; k.dn = uy / m > 0.38 && !me.ground;
            if (!k.l && !k.r && !k.up && !k.dn) k.up = true;
            k.sp = true;
            A.spCool = 0.4;
            return;
        }
    }
    if (me.ground && Math.abs(me.x - aiPlinkoSpot(me)) < 16 && aiPlinkoWant(me)) {
        k.sp = true;
        A.spCool = 0.5;
    }
}

// ---- DECOY: constant pressure on whoever is near ----
function aiSpDecoy(me, A, k) {
    if (me.cd.decoy > 0 || me.onBall || me.casts.length || !me.ground)
        return;
    if (aiForecast(ball).end === -aiGoalSign(me) || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2)
        return; // defend first
    let foe = null, fd = 1e9;
    for (const q of players)
        if (q.team !== me.team && q.alive) { const d = Math.hypot(q.x - me.x, q.y - me.y); if (d < fd) { fd = d; foe = q; } }
    if (!foe || !(fd < 420 || (foe.onBall && fd < 800)))
        return;
    const mine = decoys.find(d => d.owner === me);
    if (mine && Math.hypot(mine.x - foe.x, mine.y - foe.y) < 300)
        return; // the one we have is already on them
    k.sp = true;
    A.spCool = 1;
}

// ---- DECOY + ARROW (the stage 5 boss): her arrows send ANY ball at the other player (arrowSend), so the plan is only: always have a decoy out, and put an arrow into a ball (the decoy first, else the
// death ball) as soon as one can connect. A shot's cost = the time to charge / turn to it + the arrow's flight; she fires when a shot costs under 2.2 s. ----
const aiKeyOf = (me, id) => (me.slots().find(s => s[1] === id) || ['sp'])[0];
const AI_DCA_ANGS = Array.from({ length: 24 }, (_, i) => -Math.PI + i * Math.PI / 12);
function aiDcaSend(me, T, x, y) { // an arrow hits body T at (x, y): is the ball, sent at the nearest enemy at me.arrowSend, going to reach them (walls and the net included)?
    let f0 = null, fd = 1e9;
    for (const q of players)
        if (q.team !== me.team && q.alive) { const d = Math.hypot(q.x - x, q.y - y); if (d < fd) { fd = d; f0 = q; } }
    if (!f0)
        return false;
    const S = me.arrowSend || 700, fx = snapshotFx(), b = aiBallCopy(T), e = aiEnemySnap(f0);
    b.x = x; b.y = y; b.vx = (f0.x - x) / (fd || 1) * S; b.vy = (f0.y - y) / (fd || 1) * S;
    let ok = false;
    for (let n = 0; n < 80 && !ok; n++) {
        b.step();
        aiEnemyStep(e);
        ok = Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r;
    }
    restoreFx(fx);
    return ok;
}
function aiDcaShot(me, T) { // { cost, ang, ch }: the quickest arrow that reaches body T (straight line + gravity against T's ballistic path), or null
    let best = null;
    for (const ch of [0.3, 0.6, 1]) {
        const V = ARROW_V_MIN + (ARROW_V_MAX - ARROW_V_MIN) * ch;
        for (const ang of AI_DCA_ANGS) {
            const ux = Math.cos(ang), uy = Math.sin(ang), d0 = me.r + ARROW_R + 2;
            let ax = me.x + ux * d0, ay = me.y + uy * d0, avx = ux * V, avy = uy * V, hit = -1;
            if (Math.hypot(ax - T.x, ay - T.y) < T.r + ARROW_R)
                hit = 0;
            for (let n = 0; n < 150 && hit < 0; n++) {
                avy += ARROW_G * DT;
                ax += avx * DT;
                ay += avy * DT;
                const t = (n + 1) * DT, bx = T.x + T.vx * t, by = T.y + T.vy * t + 0.5 * BALL_G * t * t;
                if (Math.hypot(ax - bx, ay - by) < T.r + ARROW_R) { hit = n; break; }
                if (arrowHitsTerrain({ x: ax, y: ay })) break; // it would stick in a wall first
            }
            if (hit < 0) continue;
            const th = (hit + 1) * DT;
            if (!aiDcaSend(me, T, T.x + T.vx * th, T.y + T.vy * th + 0.5 * BALL_G * th * th)) continue; // a truly good angle: the ball it sends must reach them from where the arrow meets it
            const cost = Math.max(ch * ARROW_CHARGE_T, Math.abs(wrapAng(ang - me.arrowAng)) / ARROW_TURN) + hit * DT;
            if (!best || cost < best.cost) best = { cost, ang, ch };
        }
    }
    return best;
}
function aiSpDecoyArrow(me, A, k) {
    if (me.onBall || me.rope || me.pending || me.casts.length)
        return;
    const close = Math.hypot(ball.x - me.x, ball.y - me.y) < 160 || aiPathMin(me, ball, 0, false, me.r, W - me.r) < AI_THREAT * 2; // (aiming roots us to the spot: not with the ball about to arrive)
    const threat = aiForecast(ball).end === -aiGoalSign(me), mine = decoys.find(d => d.owner === me && !d.swarm), press = aiDcaPressure(me);
    A.dcaT = (A.dcaT || 0) - 1;
    if (me.cd.arrow <= 0 && A.dcaT <= 0 && !close) {
        A.dcaT = 8; // (a plan is a few dozen steps: fifteen times a second is plenty)
        let shot = mine ? aiDcaShot(me, mine) : null, at = 'decoy';
        if (!shot || shot.cost > 2.2 || threat || press) { // the death ball itself: it is sent at them too (and it saves us when it is coming our way)
            const s2 = aiDcaShot(me, ball);
            if (s2 && (!shot || press || s2.cost < shot.cost - 0.3 || shot.cost > 2.2)) { shot = s2; at = 'ball'; }
        }
        if (shot && shot.cost < (threat || press ? 1.6 : 1.8)) {
            const key = aiKeyOf(me, 'arrow');
            k[key] = true;
            A.sp = { id: 'dca', t: 0, rp: 0.25, at, ang: shot.ang, ch: shot.ch, key };
            return;
        }
    }
    if (me.cd.decoy <= 0 && me.ground && !close && !threat && !press) { // a decoy every time one is ready (a new one replaces the old)
        k[aiKeyOf(me, 'decoy')] = true;
        A.spCool = 1;
    }
}
function aiDcaRun(me, A, k, S) {
    S.t += DT;
    const c = me.casting('arrow'), T = S.at === 'ball' ? ball : decoys.find(d => d.owner === me && !d.swarm);
    if (!c && S.t < 0.05 && T) { k[S.key] = true; return; } // (the cast starts a tick or two after the press: keep holding, or the arrow is let go at once, uncharged)
    if (!c || !T || S.t > 2.8) { A.sp = null; A.spCool = 0.3; return; }
    if ((S.rp -= DT) <= 0) { // the target moves: look again
        S.rp = 0.25;
        const p = aiDcaShot(me, T);
        if (p && p.cost < 2.4) { S.ang = p.ang; S.ch = p.ch; }
    }
    const diff = wrapAng(S.ang - c.ang), danger = Math.hypot(ball.x - me.x, ball.y - me.y) < 110;
    k.l = diff < -0.06; k.r = diff > 0.06; k.up = false; k.dn = false;
    k[S.key] = true;
    if (danger || (c.charge >= S.ch && Math.abs(diff) < 0.1)) {
        k[S.key] = false;
        A.sp = null;
        A.spCool = 0.3;
    }
}

// ---- DASH (the loop dash is in aiHeldKeys): get back to a slow, far-away ball quickly ----
const aiDashSafe = (me, dir, dodge) => { // a dash goes ~300 u and keeps its speed a while: never to somewhere nearer the death ball than we are now, or within its reach a moment from now (it kills)
    const bd = Math.hypot(ball.x - me.x, ball.y - me.y), dest = me.x + dir * 300, bx = ball.x + ball.vx * 0.3, by = ball.y + ball.vy * 0.3, dd = Math.hypot(ball.x - dest, ball.y - me.y);
    return !(dd < Math.max(200, bd) && !(dodge && dd > bd)) && Math.hypot(bx - dest, by - me.y) >= 130 && !(dir * (ball.x - me.x) > 0 && Math.abs(ball.x - me.x) < 340 && Math.abs(ball.y - me.y) < 110 && !dodge);
};
// DASH EVADE: the free ball is going to hit us even if we run or jump as well as we can, so try the dashes (left / right, flat or up) in a rollout and take the one that clears it. She does not always do it:
// each threat she rolls whether she sees it in time (SPEED OF LIGHT 80 %, a boss with a cooldown 60 %), so a shot that is well placed, or two in a row, can still get through. Returns true when it pressed the dash.
const AI_EVADE_STEPS = 84, AI_EVADE_SEE = { sol: 0.8, other: 0.6 };
function aiDashEvade(me, A, k) {
    if (me.dashSlot() < 0 || me.onBall || me.casts.length || me.stunT > 0 || !me.alive)
        return false;
    const b = AIB, bd = Math.hypot(b.x - me.x, b.y - me.y);
    A.evT = Math.max(0, (A.evT || 0) - DT * (A.spT > 0 ? 3 : 1));
    if (bd > 650 || bd < 100 || (me.tball === b) || players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === b))
        return false;
    if (aiPathMin(me, b, 0, false, me.r, W - me.r) >= AI_THREAT * 1.4 && aiPathMin(me, b, 0, true, me.r, W - me.r) >= AI_THREAT * 1.4 && !A.evHot)
        return false;
    const sol = me.dashMin === 0 && AI_SPEED_OF_LIGHT;
    if (A.evT <= 0) { // a new threat: does she see it?
        A.evT = 1.2;
        A.evSees = Math.random() < (sol ? AI_EVADE_SEE.sol : AI_EVADE_SEE.other);
    }
    A.evHot = false;
    if (!A.evSees)
        return false;
    const lo = me.r, hi = W - me.r, dd = aiDodge(me, b, lo, hi), need = me.r + b.r + 14;
    const run = (dash, dir, up, steps) => { // the closest the ball gets over the next steps, with this dash then the plain dodge (or nothing)
        const S = aiSimNew(me);
        let min = 1e9, sc = null;
        for (let i = 0; i < steps; i++) {
            const kk = aiNoKeys();
            if (dash && i === 0) { kk[aiDashKey(me)] = true; kk.r = dir > 0; kk.l = dir < 0; kk.up = up; }
            else if (dd) { kk.r = dd.dir > 0; kk.l = dd.dir < 0; kk.up = dd.up; }
            sc = aiSimStep(S, kk);
            min = Math.min(min, aiGap(S));
            if (aiDead(S) || sc !== null)
                break;
        }
        return min;
    };
    const base = run(false, 0, false, AI_EVADE_STEPS);
    if (base > need)
        return false;                              // the plain dodge already clears it: save the dash
    let best = null, bestM = base;
    for (const dir of [-1, 1])
        for (const up of [false, true]) {
            if (!aiSpotOk(me.x + dir * 300, me.y + (up ? -120 : 0), me.r))
                continue;
            const m = run(true, dir, up, AI_EVADE_STEPS);
            if (m > bestM + 6) { bestM = m; best = { dir, up }; }
        }
    if (!best || bestM <= me.r + b.r + 2)
        return false;
    k[aiDashKey(me)] = true; k.r = best.dir > 0; k.l = best.dir < 0; k.up = best.up; k.dn = false;
    A.spCool = sol ? 0.15 : 0.4;
    A.evHot = true; // she is dodging this one: look again next tick
    return true;
}
function aiSpDash(me, A, k) {
    if (me.dashSlot() >= 0 && !me.onBall && !me.casts.length && ball.vy > 250 && ball.vy > 1.5 * Math.abs(ball.vx) && (ball.x - NETX) * aiSide(me) < 60) { // a steep shot is coming down on our half: it will land and roll to our goal, so dash back past where it lands and meet it there
        const g = -aiSide(me), f = aiForecast();
        let land = null;
        for (let q = 0; q < f.path.length && q < 150 && !land; q++)
            if (f.path[q].y > aiFloorY(f.path[q].x) - 30)
                land = f.path[q];
        const ahead = land ? (land.x - me.x) * g : -1;
        if (land && ahead > -140 && ahead < 250 && (me.x + g * 300 - land.x) * g >= 60 && aiSpotOk(me.x + g * 300, me.y, me.r)) {
            k[aiDashKey(me)] = true; k.r = g > 0; k.l = g < 0; k.up = false; k.dn = false;
            A.spCool = 0.5;
            return;
        }
    }
    const sol = me.dashMin === 0 && AI_SPEED_OF_LIGHT; // SPEED OF LIGHT (campaign stage 3): no cooldown at all, so a dash is how she walks, on the ground and in the air
    if (sol && me.dashSlot() >= 0 && !me.onBall && !me.casts.length) {
        const dg = A.mvGap || 0, bd = Math.hypot(ball.x - me.x, ball.y - me.y), dodge = bd < 300 ? aiDodge(me, ball, me.r, W - me.r) : null;
        let dir = 0;
        if (dodge)
            dir = dodge.dir;                                   // the death ball is coming: a dash is the quickest way out of its path
        else if (Math.abs(dg) > 90 && bd > 220 && !A.job && !A.E && !A.X && !A.V && me.ground)                               // (more dashes in the air come from the dodge, the engage jumps and the swing itself)
            dir = Math.sign(dg);                               // (in the air too, when it is a long way)                               // wherever she is heading, dash there
        if (dir && aiDashSafe(me, dir, dodge)) {
            k[aiDashKey(me)] = true; k.r = dir > 0; k.l = dir < 0; k.up = false; k.dn = false;
            A.spCool = 0.2;
            return;
        }
    }
    if (me.dashSlot() < 0 || me.onBall || me.casts.length || !me.ground || !aiCanGrip(me))
        return;
    const b = AIB, dx = b.x - me.x, two = me.dashN > 1; // a boss with two dashes spends them freely: they are there for uptime (back into play quickly, high tempo), not for the shots
    if (two && aiFlight(b, 1 - me.team) && Math.abs(dx) > 220 && (!sol || aiDashSafe(me, Math.sign(dx), null))) { // recover: their shot is on its way to our goal and we are not there yet
        k[aiDashKey(me)] = true; k.r = dx > 0; k.l = dx < 0; k.up = false; k.dn = false;
        A.spCool = 0.35;
        return;
    }
    if ((b.x - NETX) * aiSide(me) >= 40 || Math.abs(dx) < (two ? 300 : 650) || Math.hypot(b.vx, b.vy) > (two ? 380 : 200) || sol && !aiDashSafe(me, Math.sign(dx), null))
        return;
    k[aiDashKey(me)] = true; k.r = dx > 0; k.l = dx < 0; k.up = false; k.dn = false;
    A.spCool = two ? 0.4 : 1;
}

// ================= THE NEXT FIVE SPECIALS: BAT, BARBWIRE, WARP, AWAKENED, EXPLODE =================
// What each one is for (how the AI plays it):
//   BAT       charge it and keep holding it while we grapple around; swing when a full charge catches an enemy (it overcharges them), or when a rollout says a swing deflects a shot at our goal / scores.
//   BARBWIRE  an invader's tool: get above an enemy, hook what is beneath them, and the rope kills. A look-ahead (aiBarbJob) finds a jump that ends with the wire through them; it also fires when it happens by chance.
//   WARP      the marker lives in the back half of our side. When we are out invading and the enemy is about to shoot, we drop the rope and warp home. Held-ball plans may also warp mid-swing to whip the rope.
//   AWAKENED  power up when an enemy (or a loose ball) is close, then chase the enemy who has their grapple out (touching an enemy with YOUR grapple out overcharges YOU, and we cannot be overcharged, so we ram them and they pay) and slam the ball (x3 crashes).
//   EXPLODE   blast when a rollout says it kills an enemy, scores, or saves a shot; invade to get up close (aiBlastJob); and add a blast to the release of a loop / swing for a faster shot.
const aiFoes = me => players.filter(q => q.team !== me.team && q.alive);
const aiQuant = a => Math.round(a / (Math.PI / 4)) * (Math.PI / 4); // the nearest of the 8 directions the arrow keys can hold

// Plays a ball forward with simple stand-ins for us (self, may be null) and the enemies. +260 an enemy is hit by it, +300 it scores for us (atk = the goal we attack), -400 it scores on us, -1000 it kills us.
function aiRollWorld(atk, self, b, foes) {
    const fx = snapshotFx();
    let v = 0;
    for (let n = 0; n < 150; n++) {
        const sc = b.step();
        if (self)
            aiEnemyStep(self);
        for (const e of foes)
            aiEnemyStep(e);
        if (self && Math.hypot(b.x - self.x, b.y - self.y) < self.r + b.r) { v = -1000; break; }
        if (foes.some(e => Math.hypot(b.x - e.x, b.y - e.y) < e.r + b.r)) { v = 260 - n * 0.4; break; }
        if (sc !== null || aiInGoal(b)) { v = (b.x < W / 2 ? -1 : 1) === atk ? 300 - n * 0.4 : -400; break; }
    }
    restoreFx(fx);
    return v;
}

// ---- SWEEP (the stage 6 boss, combo 'sweep'): she keeps the death balls on her half moving at the player: marionette shoves them all (aiSwarmShove), and when they pool within the bat's reach she
// charges the bat and swings it along the line that sends the most of them towards the player.
const aiSweepBodies = (me, pad) => [ball, ...decoys.filter(d => d.swarm && d.owner === me)].filter(b => !(me.onBall && me.tball === b) && Math.hypot(b.x - me.x, b.y - me.y) < BAT_REACH + b.r + pad);
function aiSweepAim(me, c, force) { // the best of the eight swings: { ang, hits, q } (q: how well it points at the player)
    const bodies = aiSweepBodies(me, 8), fo = aiFoes(me).reduce((m, q) => (!m || Math.hypot(q.x - me.x, q.y - me.y) < Math.hypot(m.x - me.x, m.y - me.y) ? q : m), null);
    if (!bodies.length || !fo)
        return null;
    const fx = snapshotFx(), bear = Math.atan2(fo.y - me.y, fo.x - me.x);
    let best = null;
    for (const [dx, dy] of AI_MARIO_DIRS) {
        const ang = Math.atan2(dy, dx), q = Math.cos(ang - bear);
        let hits = 0;
        for (const b of bodies)
            if (aiBatHitTick(me, c, ang, aiBallCopy(b), x => x.step()) >= 0)
                hits++;
        const sc = hits * 2 + q;
        if (hits && (force || (q > 0.3 && (hits >= 2 || q > 0.7))) && (!best || sc > best.sc))
            best = { ang, hits, q, sc };
    }
    restoreFx(fx);
    return best;
}
function aiSweepRun(me, A, k, S) {
    const c = me.casting('bat');
    if (!c) {
        A.sp = null;
        A.spCool = 0.2;
        return;
    }
    S.n++;
    if (!c.charging)
        return;                                // the swing is running
    k[S.key] = true;                           // keep charging
    if (S.n % 3 !== 0 && S.n < 200)
        return;
    const best = aiSweepAim(me, c, S.n >= 200);
    if (best || S.n >= 200) {
        const ang = best ? best.ang : 0, hx = Math.round(Math.cos(ang)), hy = Math.round(Math.sin(ang));
        k[S.key] = false;
        k.l = hx < 0; k.r = hx > 0; k.up = hy < 0; k.dn = hy > 0;
        A.sp = null;
        A.spCool = 0.4;
    }
}
function aiSpSweep(me, A, k) {
    if (me.casts.length)
        return;
    if (me.cd.bat <= 0 && !me.onBall && !me.rope && !me.pending) {
        const near = aiSweepBodies(me, 40);
        if (near.length >= 2 || (near.length === 1 && Math.hypot(near[0].vx, near[0].vy) < 150 && near[0] !== ball)) {
            const key = aiKeyOf(me, 'bat');
            k[key] = true;                     // start charging: the swing goes when it would send them at the player
            A.sp = { id: 'sweep', n: 0, key, keep: true };
            return;
        }
    }
    aiSpMarionette(me, A, k);
}

// ---- BAT ----
const aiBatProxy = me => Object.assign(Object.create(Player.prototype), { x: me.x, y: me.y, vx: me.vx, vy: me.vy, r: me.r, team: me.team, sim: true });
const aiBatCast = (c0, ang) => ({ type: 'bat', t: BAT_T, t0: BAT_T, charging: false, charge: c0.charge, pow: c0.charge, hx: 0, hy: 0, inv: !!c0.inv, ang, hits: 0 });
// After how many ticks does a swing aimed at ang (released now) catch `body`? -1 = it never does. Uses the real sweep maths (batStep) on a copy of the body.
function aiBatHitTick(me, c0, ang, body, stepBody) {
    const p = aiBatProxy(me), c = aiBatCast(c0, ang);
    for (let n = 0; n < Math.round(BAT_T / DT) + 2; n++) {
        batStep(p, c, body);
        if (c.hits)
            return n;
        c.t -= DT;
        stepBody(body);
        p.x += p.vx * DT;
        p.y += p.vy * DT;
    }
    return -1;
}
// What a swing aimed at ang does to the death ball: { hit: does the swing reach it, v: the value of the ball's future after it (aiRollWorld) }
function aiBatBallValue(me, c0, ang) {
    const fx = snapshotFx(), b = aiBallCopy(ball), p = aiBatProxy(me), c = aiBatCast(c0, ang), self = aiEnemySnap(me), foes = aiFoes(me).map(aiEnemySnap);
    let hit = false;
    for (let n = 0; n < Math.round(BAT_T / DT) + 2 && !hit; n++) {
        batStep(p, c, b);
        hit = c.hits !== 0;
        c.t -= DT;
        b.step();
        aiEnemyStep(self);
        for (const e of foes)
            aiEnemyStep(e);
        p.x += p.vx * DT;
        p.y += p.vy * DT;
    }
    restoreFx(fx);
    return { hit, v: hit ? aiRollWorld(aiGoalSign(me), aiEnemySnap(me), b, foes) : 0 };
}
// Would this swing hit a teammate, or send the ball somewhere bad?
function aiBatSafe(me, c, ang) {
    for (const m of players)
        if (m !== me && m.team === me.team && m.alive && Math.hypot(m.x - me.x, m.y - me.y) < BAT_REACH + m.r + 60 && aiBatHitTick(me, c, ang, aiEnemySnap(m), aiEnemyStep) >= 0)
            return false;
    if (!(me.onBall && me.tball === ball) && Math.hypot(ball.x - me.x, ball.y - me.y) < BAT_REACH + ball.r + 80) {
        const r = aiBatBallValue(me, c, ang);
        if (r.hit && r.v < -100)
            return false;
    }
    return true;
}
function aiBatRelease(A, k, ang) { // let go of the key with the arrows pointing the way: the swing aims along them
    const hx = Math.round(Math.cos(ang)), hy = Math.round(Math.sin(ang));
    k.sp = false;
    k.l = hx < 0;
    k.r = hx > 0;
    k.up = hy < 0;
    k.dn = hy > 0;
    A.sp = null;
    A.spCool = 0.3;
}
// One tick of a charging bat: should it go now?
function aiBatDecide(me, A, S, k, c) {
    // 1) melee: a FULL charge that catches an enemy also overcharges them (their grapple is torn away and locked out)
    if (c.charge >= BAT_OVERCHARGE_MIN - 0.01) {
        let best = null;
        for (const e of aiFoes(me)) {
            if (Math.hypot(e.x - me.x, e.y - me.y) > BAT_REACH + e.r + AI_BAT_MELEE)
                continue;
            const ang = aiQuant(Math.atan2(e.y + e.vy * 0.06 - me.y, e.x + e.vx * 0.06 - me.x)), n = aiBatHitTick(me, c, ang, aiEnemySnap(e), aiEnemyStep);
            if (n >= 0 && (!best || n < best.n))
                best = { ang, n };
        }
        if (best && aiBatSafe(me, c, best.ang)) {
            aiBatRelease(A, k, best.ang);
            return true;
        }
    }
    // 2) the ball: deflect a shot that would score on us (or kill us), or hit one into their goal / an enemy
    if (S.n % 3 === 0 && !(me.onBall && me.tball === ball) && Math.hypot(ball.x - me.x, ball.y - me.y) < AI_BAT_SEE) {
        const v0 = aiPushValue(me, ball, 0, 0, 0, false);
        let best = null;
        for (const [dx, dy] of AI_MARIO_DIRS) {
            const ang = Math.atan2(dy, dx), r = aiBatBallValue(me, c, ang);
            if (r.hit && (!best || r.v > best.v))
                best = { v: r.v, ang };
        }
        if (best && ((best.v >= 200 && best.v - v0 >= 200) || (v0 <= -300 && best.v - v0 >= 300)) && aiBatSafe(me, c, best.ang)) {
            aiBatRelease(A, k, best.ang);
            return true;
        }
    }
    return false;
}
function aiBatRun(me, A, k, S) {
    const c = me.casting('bat');
    if (!c) {
        A.sp = null;
        A.spCool = 0.2;
        return;
    }
    S.n++;
    if (!c.charging)
        return;                                // the swing is running: nothing to hold
    k.sp = true;                               // keep charging
    aiBatDecide(me, A, S, k, c);
}
function aiSpBat(me, A, k) {
    if (me.cd.bat > 0 || me.casts.length)
        return;
    k.sp = true;                               // start charging (and keep going: the swing is only let go for a reason)
    A.sp = { id: 'bat', n: 0, keep: true };
}

// ---- BARBWIRE ----
// Would hooking the nearest thing right now put the rope through `en` (in 0.04 s)? That is what the hook takes: the nearest thing in reach, no choice in it.
function aiBarbLine(me, en, b) {
    const near = aiNearest(me, b);
    if (!near)
        return false;
    return distToSeg(en.x + en.vx * 0.04, en.y + en.vy * 0.04, me.x, me.y, near.p.x, near.p.y) < en.r + BARBWIRE_HALF_W - 4;
}
const aiBarbKill = (me, en) => { const e = ropeEnd(me); return !!e && distToSeg(en.x, en.y, me.x, me.y, e.x, e.y) < en.r + BARBWIRE_HALF_W; };
// Keys of a barbwire jump (an invade jump that stops short of the crash): run up, grapple-jump to height, float over the enemy, and the moment a hook would put the rope through them, fire it and hold.
function aiBarbKeys(me, en, B, k, b) {
    B.t += DT;
    if (B.fireT !== undefined) {               // the wire is out: hold it where it is
        B.hold += DT;
        k.sp = true;
        k.z = true;
        k.up = !me.ground;
        if (B.hold > AI_BARB_HOLD || (!me.rope && !me.pending && B.hold > 0.2))
            B.done = true;
        return;
    }
    const taps = B.taps, jt = B.t - (B.run || 0), dx = en.x - me.x;
    if (jt < 0) {
        if (Math.abs(dx) > 10)
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    k.up = jt < Math.max(AI_JUMP_HOLD, taps * AI_TAP_T + 0.2) || !me.ground && me.vy > 0 && me.y > en.y - 70; // (float while above them, so they stay below the rope)
    if (taps && jt < taps * AI_TAP_T) {
        const i = Math.floor(jt / AI_TAP_T);
        k.z = i < taps && jt - i * AI_TAP_T < AI_TAP_ON;
        k.x = true;
        k[dx > 0 ? 'r' : 'l'] = Math.abs(dx) > 10;
        return;
    }
    if (me.ground) {                           // taking off
        k[dx > 0 ? 'r' : 'l'] = Math.abs(dx) > 10;
        return;
    }
    const lead = dx + en.vx * 0.15 - me.vx * 0.1;  // line up over them
    if (Math.abs(lead) > 6)
        k[lead > 0 ? 'r' : 'l'] = true;
    if (me.y < en.y - 12 && !me.rope && !me.pending && aiCanGrip(me) && aiBarbLine(me, en, b)) {
        B.fireT = B.t;
        B.hold = 0;
        k.sp = true;
        k.z = true;
    }
}
function* aiBarbJob(me0, frozen, tgt, out) {
    const S = aiSimNew(me0), en0 = aiEnemySnap(tgt);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {
        aiSimStep(S, frozen);
        aiEnemyStep(en0);
        if (aiDead(S))
            return;
    }
    for (const run of AI_INVADE_RUNS) for (const taps of AI_BARB_TAPS) {
        const V = aiSimFork(S), en = Object.assign({}, en0), B = { t: 0, taps, run };
        for (let i = 0; i < 420; i++) {
            const k = aiNoKeys();
            aiBarbKeys(V.me, en, B, k, V.b);
            const sc = aiSimStep(V, k);
            aiEnemyStep(en);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;
            if (B.fireT !== undefined && aiBarbKill(V.me, en)) {
                out.ok = true;
                out.kind = 'barb';
                out.taps = taps;
                out.run = run;
                return;
            }
            if (B.done || Math.hypot(V.me.x - en.x, V.me.y - en.y) < V.me.r + en.r + 2 || (V.me.ground && B.t > run + 0.3))
                break;                         // the wire missed, or we crashed into them (a rope out then overcharges US), or we landed
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}
// Wire out by chance: an enemy close by happens to be right behind what the hook would take.
function aiSpBarbwire(me, A, k) {
    if (me.cd.barbwire > 0 || me.casts.length || me.onBall || me.rope || me.pending || !aiCanGrip(me))
        return;
    for (const e of aiFoes(me))
        if (Math.hypot(e.x - me.x, e.y - me.y) < AI_BARB_NEAR && aiBarbLine(me, e, ball)) {
            k.sp = true;
            k.z = true;
            A.sp = { id: 'barb', t: 0, keep: true };
            return;
        }
}
function aiBarbRun(me, A, k, S) {
    S.t += DT;
    k.sp = true;
    k.z = true;
    k.l = k.r = k.dn = false;                  // hold still: the line is what kills
    if (S.t > AI_BARB_HOLD || (S.t > 0.2 && !me.rope && !me.pending) || !aiFoes(me).length) {
        k.sp = false;
        A.sp = null;
        A.spCool = 0.6;
    }
}

// ---- WARP ----
const aiWarpHomeX = me => (aiLeft(me.team) ? NETX * AI_WARP_HOME : W - NETX * AI_WARP_HOME); // the back half of our side
function aiWarpDanger(me) { // out invading, and the enemy is about to shoot (or a shot is on its way) and we are not about to deal with it
    const s = aiSide(me), hx = aiWarpHomeX(me);
    if (!((me.x - NETX) * s > 40 || Math.abs(me.x - hx) > AI_WARP_FAR))
        return false;
    if (aiCanGrip(me) && Math.hypot(ball.x - me.x, ball.y - me.y) < 260)
        return false;
    const holder = aiFoes(me).some(q => q.onBall && q.tball === ball);
    return holder || aiForecast(ball).end === -aiGoalSign(me);
}
function aiSpWarp(me, A, k) {
    const w = me.warp, hx = aiWarpHomeX(me);
    if (w && me.cd.warp <= 0 && aiWarpDanger(me) && Math.hypot(ball.x - w.x, ball.y - w.y) > 140) {
        k.z = false;                           // the rope goes first: a rope left on its pivot would snap us back from the far end
        A.sp = { id: 'warpout', t: 0 };
        return;
    }
    if (me.ground && !me.rope && !me.pending && Math.abs(me.x - hx) < 70 && (!w || (me.cd.warp > 0 && Math.abs(w.x - hx) > 160))) {
        k.sp = true;                           // drop (or, during the cooldown, move) the marker here
        A.spCool = 1;
    }
}
function aiWarpOutRun(me, A, k, S) {
    S.t += DT;
    k.z = false;
    if (S.t >= 2 * DT) {
        if (me.warp && me.cd.warp <= 0)
            k.sp = true;
        A.sp = null;
        A.spCool = 1;
    }
}

// ---- EXPLODE ----
// The kick explode() gives body q: [vx, vy] to add, or null when it is out of reach (the same maths).
function aiBlastKick(me, q) {
    const dx = q.x - me.x, dy = q.y - me.y, d = Math.hypot(dx, dy), reach = EXPLODE_R + q.r;
    if (d > reach)
        return null;
    const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, power = Math.pow(1 - Math.min(1, d / reach), EXPLODE_FALLOFF);
    let kick = EXPLODE_KICK_MIN + (EXPLODE_KICK_MAX - EXPLODE_KICK_MIN) * power;
    const into = Math.min(0, q.vx * nx + q.vy * ny), mx = q.vx - into * nx, my = q.vy - into * ny, ms = Math.hypot(mx, my);
    let ux = nx, uy = ny;
    if (ms > 1e-6) {
        const w = Math.min(1, ms / EXPLODE_AMP_SPEED) * EXPLODE_AMP_BLEND;
        ux = nx * (1 - w) + (mx / ms) * w;
        uy = ny * (1 - w) + (my / ms) * w;
        const m = Math.hypot(ux, uy) || 1;
        ux /= m;
        uy /= m;
        kick += ms * EXPLODE_AMP_GAIN;
    }
    return [ux * kick, uy * kick];
}
// Value of blasting now against not blasting: { v0, v1 }. b0 = the ball, foes = snapshots of the enemies.
function aiExplodeValueFor(me, b0, foes) {
    const atk = aiGoalSign(me), v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(b0), foes.map(e => ({ ...e })));
    const b = aiBallCopy(b0), sn = foes.map(e => ({ ...e }));
    const kb = aiBlastKick(me, b);
    if (kb) {
        b.vx += kb[0];
        b.vy += kb[1];
        const s = Math.hypot(b.vx, b.vy);
        if (s > BALL_VMAX && b.boost !== undefined)
            b.boost = Math.max(b.boost, Math.min(1, (s - BALL_VMAX) / (PAD_MAX - BALL_VMAX)));
    }
    for (const e of sn) {
        const ke = aiBlastKick(me, e);
        if (ke) {
            e.vx += ke[0];
            e.vy += ke[1];
        }
    }
    return { v0, v1: aiRollWorld(atk, aiEnemySnap(me), b, sn) };
}
function aiSpExplode(me, A, k) {
    if (me.cd.explode > 0 || me.casts.length)
        return;
    const foes = aiFoes(me), R = EXPLODE_R + 30;
    if (!foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < R + q.r) && Math.hypot(ball.x - me.x, ball.y - me.y) > R + ball.r)
        return;                                // nothing in reach: the rollouts are not free
    const r = aiExplodeValueFor(me, ball, foes.map(aiEnemySnap));
    if (r.v1 >= AI_EXPLODE_MIN && r.v1 - r.v0 >= AI_EXPLODE_GAIN) {
        k.sp = true;
        if (me.onBall)
            k.z = false;                       // a held ball is let go in the same tick: the rope would eat the kick
        A.spCool = 0.5;
    }
}
// Is a body of radius r allowed to stand here: inside the arena, clear of the floor, the net, the goal ledges and the goal mouths (with a margin)? Used for teleports.
function aiSpotOk(x, y, r) {
    if (x < PL + r + 8 || x > W - PL - r - 8 || y < r + 8 || y + r + 8 > aiFloorY(x))
        return false;
    for (const [list, t] of [[SEGS, 8], [LEDGES, LEDGE_T + 8], [NETSEGS, NET_T + 8]])
        for (const sg of list) {
            const p = nearestOnSeg(sg, x, y);
            if (Math.hypot(x - p.x, y - p.y) < r + t)
                return false;
        }
    return true;
}
// INSTANT TRANSMISSION (the stage 4 boss, combo 'transmit'): her Warp does not drop a marker: it lets her appear anywhere within 1 PL of the ball (the Warp cooldown still applies), and she plays
// Explode as eagerly as it can be played: any blast that is a little better than none goes off, and the teleport is used to get the blast in range (teleport, then blast in the same tick).
function aiSpTransmit(me, A, k) {
    if (me.casts.length || me.cd.explode > 0)
        return;
    const foes = aiFoes(me), snaps = foes.map(aiEnemySnap), R = EXPLODE_R + 30;
    const inReach = foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < R + q.r) || Math.hypot(ball.x - me.x, ball.y - me.y) < R + ball.r;
    const ok = r => r.v1 >= AI_EXPLODE_MIN * 0.5 && r.v1 - r.v0 >= AI_EXPLODE_GAIN * 0.4;
    if (inReach) {
        const r = aiExplodeValueFor(me, ball, snaps);
        if (ok(r)) {
            k.sp = true;
            if (me.onBall)
                k.z = false;
            A.spCool = 0.3;
            return;
        }
    }
    if (me.cd.warp > 0 || me.onBall || me.rope || me.pending)
        return;
    const best = { v: -Infinity, x: 0, y: 0 };
    for (const rad of [ball.r + me.r + 24, ball.r + me.r + 48])   // two rings round the ball, outside its body (touching it kills us) but well inside the blast
        for (let a = 0; a < 8; a++) {
            const ang = a * Math.PI / 4, x = ball.x + Math.cos(ang) * rad, y = ball.y + Math.sin(ang) * rad;
            if (!aiSpotOk(x, y, me.r))
                continue;                      // (inside a wall, the net, a ledge or the floor, or in a goal mouth: never)
            let hit = false;                   // the ball must not be able to reach that spot in the next third of a second (it is still moving when we arrive)
            for (let t = 0; t <= 0.35 && !hit; t += 0.05)
                if (Math.hypot(ball.x + ball.vx * t - x, ball.y + ball.vy * t - y) < ball.r + me.r + 16)
                    hit = true;
            if (hit || foes.some(q => Math.hypot(q.x - x, q.y - y) < q.r + me.r + 30))
                continue;                      // (and not into somebody's face: their body is a hazard if they carry the death ball)
            const pr = Object.create(me);
            pr.x = x;
            pr.y = y;
            const r = aiExplodeValueFor(pr, ball, snaps);
            if (ok(r) && r.v1 > best.v) {
                best.v = r.v1;
                best.x = x;
                best.y = y;
            }
        }
    if (best.v === -Infinity)
        return;
    me.warpFx = { t: WARP_FX, ax: me.x, ay: me.y, bx: best.x, by: best.y };
    me.x = best.x;
    me.y = best.y;
    me.warp = null;
    me.cd.warp = WARP_COOLDOWN;
    me.netSide = me.x < NETX ? 0 : 1;
    k.sp = true;                               // ... and the blast, in the same tick
    A.spCool = 0.3;
}
// An invade jump that ends up close to the enemy and the ball with a blast that pays off.
function* aiBlastJob(me0, frozen, tgt, out) {
    const S = aiSimNew(me0), en0 = aiEnemySnap(tgt);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++) {
        aiSimStep(S, frozen);
        aiEnemyStep(en0);
        if (aiDead(S))
            return;
    }
    for (const run of AI_INVADE_RUNS) for (const taps of AI_INVADE_TAPS) {
        const V = aiSimFork(S), en = Object.assign({}, en0), I = { t: 0, taps, run };
        for (let i = 0; i < 420; i++) {
            const k = aiNoKeys();
            aiInvadeKeys(V.me, en, I, k);
            const sc = aiSimStep(V, k);
            aiEnemyStep(en);
            if (aiDead(V) || (sc !== null && sc !== V.me.team))
                break;
            if (i % 4 === 0 && (Math.hypot(V.me.x - en.x, V.me.y - en.y) < EXPLODE_R + en.r - 10 || Math.hypot(V.me.x - V.b.x, V.me.y - V.b.y) < EXPLODE_R + V.b.r - 10)) {
                const r = aiExplodeValueFor(V.me, V.b, [en]);
                n += 12;
                if (r.v1 >= AI_EXPLODE_MIN && r.v1 - r.v0 >= AI_EXPLODE_GAIN) {
                    out.ok = true;
                    out.kind = 'blast';
                    out.taps = taps;
                    out.run = run;
                    return;
                }
            }
            if (Math.hypot(V.me.x - en.x, V.me.y - en.y) < V.me.r + en.r + 2 || (V.me.ground && I.t > run + 0.3))
                break;
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}

// ---- AWAKENED ----
// Slam keys: run (and hop) at the ball so that the crash sends it on. I = { t, taps, jump }.
function aiSlamKeys(me, b, I, k) {
    I.t += DT;
    const dx = b.x - me.x;
    if (!I.jump) {
        if (Math.abs(dx) > 4)
            k[dx > 0 ? 'r' : 'l'] = true;
        return;
    }
    k.up = I.t < Math.max(0.35, I.taps * AI_TAP_T + 0.25);
    if (I.taps) {
        const i = Math.floor(I.t / AI_TAP_T);
        k.z = i < I.taps && I.t - i * AI_TAP_T < AI_TAP_ON;
        k.x = I.t < I.taps * AI_TAP_T;
    }
    if (Math.abs(dx) > 4)
        k[dx > 0 ? 'r' : 'l'] = true;
}
const AI_SLAM_STYLES = [{ jump: false, taps: 0 }, { jump: true, taps: 0 }, { jump: true, taps: 2 }, { jump: true, taps: 3 }];
// Does a run at the ball (awake: its crash is x3 and it cannot kill us) send it into their goal or into an enemy?
function* aiSlamJob(me0, frozen, out) {
    const S = aiSimNew(me0), atk = aiGoalSign(me0);
    let n = 0;
    for (let i = 0; i < AI_PRE; i++)
        aiSimStep(S, frozen);
    const foes0 = aiFoes(me0).map(aiEnemySnap);
    for (const st of AI_SLAM_STYLES) {
        const V = aiSimFork(S), I = { t: 0, taps: st.taps, jump: st.jump }, fl = foes0.map(e => ({ ...e }));
        for (let i = 0; i < 300; i++) {
            const k = aiNoKeys();
            aiSlamKeys(V.me, V.b, I, k);
            const sc = aiSimStep(V, k);
            for (const e of fl)
                aiEnemyStep(e);
            if (sc !== null)
                break;
            if (Math.hypot(V.me.x - V.b.x, V.me.y - V.b.y) < V.me.r + V.b.r) {
                crashShot(V.me, V.b);          // the real crash maths: awake, so we live and it is hit x3
                const v = aiRollWorld(atk, null, aiBallCopy(V.b), fl);
                if (v >= AI_SLAM_MIN) {
                    out.ok = true;
                    out.taps = st.taps;
                    out.jump = st.jump;
                    out.v = v;
                    return;
                }
                break;
            }
            if (V.me.ground && I.t > 0.4 && st.jump)
                break;
            if (++n % AI_SLICE === 0)
                yield;
        }
    }
}
function aiSpAwakened(me, A, k) {
    if (me.cd.awakened > 0 || me.awakeT > 0 || me.casts.length)
        return;
    const foes = aiFoes(me);
    if (!foes.length)
        return;
    const near = foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < (A.stomp ? 1200 : AI_AWAKE_SEE)), loose = Math.hypot(ball.x - me.x, ball.y - me.y) < 320 && !players.some(q => q.onBall && q.tball === ball);
    if (near || loose) {
        k.sp = true;
        A.spCool = 0.5;
    }
}
// Every tick while awake. Slam the ball when a look-ahead says it works, otherwise ram an enemy: one with a rope out first (whoever has their grapple out when two players touch is the one overcharged, and we cannot be).
function aiAwakeRun(me, A, k) {
    const Z = A.aw || (A.aw = { t: 0, next: 0, job: null, slam: null });
    Z.t += DT;
    const free = AIB === ball && !players.some(q => q.onBall && q.tball === ball) && !me.onBall;
    if (Z.slam) {                              // a slam in progress
        const gap = Math.hypot(ball.x - me.x, ball.y - me.y);
        Z.slam.t += DT;
        if (Z.slam.t > 2.5 || !free || (gap < me.r + ball.r + 6 && Z.slam.t > 0.3)) {
            Z.slam = null;
            Z.next = Z.t + 0.3;
        } else {
            Object.assign(k, aiNoKeys());
            aiSlamKeys(me, ball, Z.slam.I, k);
            A.job = A.E = A.X = A.V = A.R = null;
            return;
        }
    }
    if (Z.job) {                               // a slam look-ahead is running
        const fx = snapshotFx(), r = Z.job.gen.next();
        restoreFx(fx);
        if (r.done) {
            const o = Z.job.out;
            Z.job = null;
            Z.next = Z.t + 0.5;
            if (o.ok && free) {
                Z.slam = { t: 0, I: { t: 0, taps: o.taps, jump: o.jump } };
                A.job = A.E = A.X = A.V = A.R = null;
                aiSlamKeys(me, ball, Z.slam.I, Object.assign(k, aiNoKeys()));
                return;
            }
        }
    } else if (free && Z.t >= Z.next && Math.abs(ball.x - me.x) < 700 && Math.hypot(ball.vx, ball.vy) < 700) {
        const out = {};
        Z.job = { gen: aiSlamJob(me, aiNoKeys(), out), out };
    }
    // chase: the nearest enemy
    let tgt = null, bd = Infinity;
    for (const e of aiFoes(me)) {
        const d = Math.hypot(e.x - me.x, e.y - me.y) - (e.rope || e.pending || e.onBall ? 250 : 0);
        if (d < bd) {
            bd = d;
            tgt = e;
        }
    }
    if (!tgt)
        return;
    A.invCool = Math.min(A.invCool || 0, 0.3); // (the invade pause is for a careful AI: ten seconds of power are not for waiting around)
    const dx = tgt.x - me.x, dy = tgt.y - me.y, d = Math.hypot(dx, dy), s = aiSide(me), cross = (tgt.x - NETX) * (me.x - NETX) < 0;
    if (A.V || (A.job && A.job.kind === 'invade'))
        return;                                // a look-ahead jump at them is under way: let it
    if (me.ground && !me.onBall && aiCanGrip(me) && (cross || d > 170) && A.invCool <= 0 && !A.job && !A.R) {
        A.out = {};
        A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
        Object.assign(k, aiNoKeys());
        return;
    }
    if (A.job && A.job.kind !== 'invade')
        A.job = null;
    A.R = A.E = A.X = null;
    Object.assign(k, aiNoKeys());              // run at them
    if (Math.abs(dx) > 8)
        k[dx > 0 ? 'r' : 'l'] = true;
    k.up = dy < -50 || (!me.ground && dy < 10);
}

// ---- which look-ahead an invade runs, and its keys ----
function* aiInvadeGen(me0, frozen, tgt, out) {
    if (me0.has('barbwire') && me0.cd.barbwire <= 0)
        yield* aiBarbJob(me0, frozen, tgt, out);
    else if (me0.has('explode') && me0.cd.explode <= 0)
        yield* aiBlastJob(me0, frozen, tgt, out);
    else {
        if (me0.has('awakened') && me0.awakeT > 0)
            out.minV = 40;                     // awake: any hard contact will do (they are thrown x3)
        yield* aiInvadeJob(me0, frozen, tgt, out);
    }
}
function aiInvKeys(me, en, V, k) {
    if (V.kind === 'barb') {
        aiBarbKeys(me, en, V, k, ball);
        return;
    }
    aiInvadeKeys(me, en, V, k);
}
// A 1v1 invade beyond "the enemy is holding the ball": the specials that want to be up close
function aiInvadeEager(me, tgt) {
    if (me.has('barbwire') && me.cd.barbwire <= 0)
        return Math.abs(tgt.x - me.x) < 420;
    if (me.has('bat')) {
        const c = me.casting('bat');
        return !!c && c.charging && c.charge >= 0.9 && Math.abs(tgt.x - me.x) < 450;
    }
    if (me.has('explode') && me.cd.explode <= 0)
        return Math.hypot(tgt.x - ball.x, tgt.y - ball.y) < 300;
    return false;
}



// ================= HOPPER / BOOMERANG / PORTAL / SWAP / SMOKE =================
// HOPPER   (passive: push into a wall, the net or the ceiling and you cling and crawl along it at HOPPER_CRAWL; the hop flies to the opposite surface.)
//          OPENING: tethered to the ball at the net on a fresh round, run into the net and climb it: the rope hauls the ball up the net, which wins the early joust.
//          RECOVER: invading and need to be home: hop to the ceiling, crawl home along it (1000 u/s), let go over our half.
//          DROP:    an enemy on the floor within reach: hop to the ceiling, crawl over them, let go and fall on them (a crash that can also change the stage / overcharge them).
// BOOMERANG: aimed sideways at an enemy near the floor WITH weight, the volley arcs down into the floor and sweeps them up; against an enemy up high or holding the ball, without weight it arcs up to disrupt.
// PORTAL   : one on our half (placed at home) and one on theirs (placed while invading): walking into the far one drops us straight back home. See aiSpPortal.
// SWAP     : swap with the ball when it is about to score on us and the swap puts it somewhere harmless; swap with an enemy who is hogging the ball on their half.
// SMOKE    : just before an enemy projectile hits us, when invading an enemy who has the ball next to them, and while swinging a shot.
const AI_HOP_HOME = 0.5;                   // the crawl home stops this fraction of NETX from our goal line... measured from the net: 0.5 = the middle of our half
const AI_HOP_DROP_REACH = 760;             // u: an enemy this close (sideways) on the floor is worth a ceiling drop
const AI_HOP_CLIMB_NEAR = 150;             // u: close enough to the net (and the ball) at the start of a round for the opening climb
const AI_BOOM_RANGE = 650;                 // u: an enemy this far off gets a volley
const AI_BOOM_MIN = 100;                   // u: nearer than this the volley is wasted on the spot
const AI_BOOM_LOW = 110;                   // an enemy within this of the floor counts as on the ground (sweep) rather than up high (disrupt)
const AI_SMOKE_PROJ = 320;                 // u: an enemy arrow / boomerang this close and flying at us makes us smoke
const AI_SWAP_HOG = 1.5;                   // s an enemy must have held the ball on their half before we swap with them
const AI_SWAP_AIM_T = 2.2;                 // s: give up aiming a swap after this long
const AI_PORTAL_WALK = 420;                // u: walk to our far portal from this close
const aiRound = () => score[0] + score[1];
function aiSpHopper(me, A, k) {
    if (me.hopT > 0 || me.casts.length)
        return;
    const s = aiSide(me), rnd = aiRound();
    // OPENING: holding the ball at the net as the round starts
    if (me.onBall && me.tball === ball && A.hclRound !== rnd && Math.abs(me.x - NETX) < AI_HOP_CLIMB_NEAR && Math.abs(ball.x - NETX) < AI_HOP_CLIMB_NEAR && Math.hypot(ball.vx, ball.vy) < 250 && (me.x - NETX) * s < 40) {
        A.hclRound = rnd;
        const pl = aiHclPlan(me);
        if (pl)
            A.sp = { id: 'hclimb', t: 0, T1: pl.T1, push: pl.push, T2: AI_HCL_T2, hs: { t: 0, dashT: null, plan: pl.plan, noDash: true } };
        return;
    }
    if (me.cd.hopper > 0 || me.onBall || me.rope || me.pending || !me.ground || me.clinging)
        return;
    const foes = aiFoes(me);
    if (!foes.length)
        return;
    const away = (me.x - NETX) * s > 40;
    const held = foes.some(q => q.onBall && q.tball === ball), ballHome = (ball.x - NETX) * s < 40;
    // DROP: an enemy standing on the floor close by, on our side of the net (or the net gap is open above us), and not about to shoot (they have no ball)
    const prey = foes.filter(q => !netBetween(me, q) && Math.abs(q.x - me.x) < AI_HOP_DROP_REACH && Math.abs(q.x - me.x) > 60 && q.y > aiFloorY(q.x) - 70 && !q.onBall).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
    if (prey && (away || A.hopDrop > 0) && !aiDodge(me, ball, me.r, W - me.r)) {
        A.sp = { id: 'hop', mode: 'drop', tgt: prey.id, t: 0, stage: 0 };
        return;
    }
    // RECOVER: over the net and the ball (or the enemy's hold on it) is our problem
    if (away && (held || (ballHome && aiUrgent(me)) || (ballHome && Math.hypot(ball.vx, ball.vy) > 200)) && A.retCool <= 0) {
        A.sp = { id: 'hop', mode: 'rec', t: 0, stage: 0 };
        return;
    }
}
function aiHopRun(me, A, k, S) {
    S.t += DT;
    const s = aiSide(me);
    if (S.t > 4 || !me.has('hopper') || me.onBall) { A.sp = null; A.spCool = 0.5; return; }
    if (S.stage === 0) { // start the hop (from the floor it flies to the ceiling)
        if (me.hopT > 0 || me.clinging) { S.stage = 1; return; }
        if (me.cd.hopper > 0 || !me.ground) { A.sp = null; A.spCool = 0.5; return; }
        k.sp = S.t < 0.05;
        if (S.t > 0.3) { A.sp = null; A.spCool = 0.5; }
        return;
    }
    if (me.hopT > 0)
        return;                                // flying
    if (!me.clinging || me.surf !== 'C') {     // landed somewhere that is not the ceiling, or fell
        A.sp = null;
        A.spCool = 1;
        return;
    }
    k.up = true;                               // stay stuck
    k.l = k.r = false;
    let tx, done = false;
    if (S.mode === 'rec') {
        tx = NETX - s * NETX * AI_HOP_HOME;
        done = Math.abs(me.x - tx) < 40 || (me.x - NETX) * s < -NETX * 0.35;
    } else {
        const q = allPlayers[S.tgt];
        if (!q || !q.alive) { A.sp = null; A.spCool = 1; k.up = false; k.dn = true; return; }
        tx = q.x + q.vx * 0.22;
        done = Math.abs(me.x - tx) < 22;
    }
    if (done || S.t > 3.2) {
        k.up = false;
        k.dn = true;                           // let go and fall (a crash for a drop, home for a recovery)
        A.sp = null;
        A.spCool = 1.5;
        return;
    }
    k.r = tx > me.x;
    k.l = tx < me.x;
}
// THE OPENING NET CLIMB. Walking up the net with the ball on the rope is only worth it if it does not get us killed (the ball whips round behind us faster than we can steer once we are
// up there), so the plan is rolled forward first: climb for T1 s, then swing the ball with one of the usual tethered plans for T2 s. Only a plan that stays clear of the ball the whole way
// (and does not give the goal away) is played, the best-looking one; if none does, we do not climb at all and the usual tethered play carries on.
const AI_HCL_T1 = [0.1, 0.35, 0.8];
const AI_HCL_PUSH = [1, 0];                // the net angle: 1 = push into the net while climbing, 0 = just climb (no push, the rope's pull decides)   // s of climbing before the swing
const AI_HCL_PLANS = ['sling', 'loopO', 'hold'];
const AI_HCL_T2 = 1.2;                     // s of swinging up there
function aiHclKeys(me, b, S, k) {
    const s = aiSide(me);
    if (S.t < S.T1) {
        k.z = true;                            // keep the rope on
        k.r = S.push && s > 0;
        k.l = S.push && s < 0;
        k.up = true;
    } else
        aiHeldKeys(me, b, S.hs, k);
}
const AI_HCL_MARGIN = 8;                  // u: the ball has to stay this much further off than touching all the way (the real ball never matches the rollout exactly: an enemy on the rope, a tick of lag)
const AI_HCL_JIT = [[0, 0], [30, 0], [-30, 0]]; // the ball starts a little off in each trial: a plan has to survive all of them (in testing the real ball drifts ~30 u off the rolled one within a second, e.g. an enemy on the rope; 18 was not enough)
function aiHclPlan(me) {
    const fx = snapshotFx(); // (a rolled ball nudges the pegs and the saw: put them back)
    try { return aiHclPlanRun(me); } finally { restoreFx(fx); }
}
function aiHclPlanRun(me) {
    let best = null;
    const s = aiSide(me), V0 = aiSimNew(me);
    for (const T1 of AI_HCL_T1)
      for (const push of AI_HCL_PUSH)
        for (const plan of AI_HCL_PLANS) {
            let ok = true, goal = 0, end = null;
            for (const [jx, jy] of AI_HCL_JIT) {
                const S = { T1, push, T2: AI_HCL_T2, t: 0, hs: { t: 0, dashT: null, plan, noDash: true } }, V = aiSimFork(V0);
                V.b.x += jx;
                V.b.y += jy;
                for (let i = 0, n = Math.round((T1 + AI_HCL_T2) / DT); i < n && ok; i++) {
                    const k = aiNoKeys();
                    aiHclKeys(V.me, V.b, S, k);
                    S.t += DT;
                    const sc = aiSimStep(V, k);
                    if (V.me.alive === false || aiGap(V) < V.me.r + V.b.r + AI_HCL_MARGIN)
                        ok = false;
                    else if (sc !== null) {
                        goal = sc === me.team ? 1 : -1;
                        if (goal < 0)
                            ok = false;
                        break;
                    }
                }
                if (!ok)
                    break;
                if (!end)
                    end = V;
            }
            if (!ok)
                continue;
            const v = goal * 400 - (end.b.x - NETX) * s + (end.b.y < end.me.y ? 30 : 0); // a goal for us; else the ball ending up on their side (and above us)
            if (!best || v > best.v)
                best = { v, T1, push, plan };
        }
    return best;
}
function aiHclimbRun(me, A, k, S) {
    S.t += DT;
    if (S.t > S.T1 + S.T2 || !me.onBall || me.tball !== ball) { A.sp = null; A.spCool = 0.3; return; }
    const dx = me.x - ball.x, dy = me.y - ball.y, g = Math.hypot(dx, dy) || 1, closing = ((ball.vx - me.vx) * dx + (ball.vy - me.vy) * dy) / g;
    if (g < me.r + ball.r + 70 && closing > 200) { // the real ball is not the rolled one: it is about to get us. Let go of the rope now (and carry on with the usual play)
        k.z = false;
        A.sp = null;
        A.spCool = 0.3;
        return;
    }
    aiHclKeys(me, ball, S, k);
}
function aiSpBoomerang(me, A, k) {
    const spam = !!A.boomSpam;                 // campaign 2, stage 2: she keeps the floor swept, and goes for a player who has been knocked up
    if (me.cd.boomerang > 0 || me.onBall || me.casts.length || (typeof boomCount === 'function' && boomCount(me) > (spam ? BOOMERANG_MAX - BOOMERANG_VOLLEY : 0)))
        return;
    let best = null;
    for (const q of aiFoes(me)) {
        const dx = q.x - me.x, dy = q.y - me.y, d = Math.abs(dx), fl = aiFloorY(q.x);
        if (d > AI_BOOM_RANGE * (spam ? 1.5 : 1) || d < AI_BOOM_MIN || (!spam && netBetween(me, q)))
            continue;
        const low = q.y > fl - AI_BOOM_LOW && Math.abs(dy) < 130 && !q.onBall;
        const knocked = spam && !low && !q.onBall && !q.ground && !q.rope && !q.pending && Math.hypot(dx, dy) < AI_BOOM_RANGE * 1.2; // up in the air with nothing to hold on to
        const up = !low && (q.onBall || q.y < fl - 150) && d < AI_BOOM_RANGE * 0.8;
        if (!low && !up && !knocked)
            continue;
        const pr = knocked ? 3 : low ? 2 : 1;
        if (!best || pr > best.pr || (pr === best.pr && d < best.d))
            best = { pr, d, dx, dy, dir: Math.sign(dx), low, knocked };
    }
    if (!best && spam) {                       // nobody in reach: sweep the floor toward them anyway, so they never get a free landing
        const q = aiFoes(me)[0];
        if (q && Math.abs(q.x - me.x) > AI_BOOM_MIN)
            best = { pr: 0, d: Math.abs(q.x - me.x), dx: q.x - me.x, dy: 0, dir: Math.sign(q.x - me.x), low: true, knocked: false };
    }
    if (!best)
        return;
    k.l = best.dir < 0;
    k.r = best.dir > 0;
    k.up = k.dn = false;
    if (best.knocked) {                        // aimed at the knocked-up player (the volley is a fan along the arrows held)
        k.l = best.dx < -40;
        k.r = best.dx > 40;
        k.up = best.dy < -60;
        k.dn = best.dy > 60;
    }
    k.x = best.low;                            // weight arcs the volley down into the floor (a sweep); without it they arc up
    k.sp = true;
    A.spCool = spam ? 0.25 : 0.6;
}
function aiSpSmoke(me, A, k) {
    if (me.cd.smoke > 0 || me.smokeT > 0)
        return;
    const s = aiSide(me), foes = aiFoes(me);
    let go = false;
    for (const pr of projectiles) { // an enemy arrow or boomerang flying at us
        if (pr.team === me.team || pr.stuck || (pr.type !== 'arrow' && pr.type !== 'boomerang'))
            continue;
        const dx = me.x - pr.x, dy = me.y - pr.y, d = Math.hypot(dx, dy), sp = Math.hypot(pr.vx, pr.vy);
        if (d < AI_SMOKE_PROJ && sp > 100 && (pr.vx * dx + pr.vy * dy) / (sp * Math.max(d, 1)) > 0.7) { go = true; break; }
    }
    if (!go && (me.x - NETX) * s > 0 && foes.some(q => Math.hypot(q.x - me.x, q.y - me.y) < 420 && Math.hypot(q.x - ball.x, q.y - ball.y) < 320))
        go = true;                             // invading, with the ball by them: they cannot see what they are about to walk into
    if (!go && me.onBall && A.hs && /^(shoot|sling|loop)/.test(A.hs.plan || '') && A.hs.t > 0.2 && Math.hypot(ball.vx, ball.vy) > 200)
        go = true;                             // hide the angle and timing of our shot
    if (go) {
        k.sp = true;
        A.spCool = 0.5;
    }
}
function aiSpPortal(me, A, k) {
    if (me.casts.length || me.pcast || me.onBall || me.rope || me.pending)
        return;
    const s = aiSide(me), mine = portals.filter(q => q.owner === me), away = (me.x - NETX) * s > 80, home = (me.x - NETX) * s < -60;
    if (mine.length >= 2) { // a pair: if we are over the net, walk into the one on their half and come out at home
        const far = mine.find(q => (q.x - NETX) * s > 0);
        if (away && far && me.ground && Math.abs(far.x - me.x) < AI_PORTAL_WALK && A.retCool <= 0)
            A.sp = { id: 'pwalk', t: 0, pid: far.id };
        return;
    }
    if (me.cd.portal > 0 || !me.ground)
        return;
    // DEFENCE: the ball is going to score on us and passes right by where we stand: put a portal on ourselves (we are the one standing in its way) and step back out of it; the ball goes in and
    // comes out of the other end. Needs the other end to exist already (so it is the second one).
    if (mine.length === 1) {
        const f = aiForecast(ball);
        if (f.end === -aiGoalSign(me) && f.path.length > 20) {
            const hit = f.path.findIndex((q, i) => i * DT > 0.2 && i * DT < 1.2 && Math.hypot(q.x - me.x, q.y - me.y) < PORTAL_R + ball.r + 20);
            if (hit >= 0 && Math.hypot(ball.vx, ball.vy) > 300 && Math.hypot(ball.x - mine[0].x, ball.y - mine[0].y) > 120) {
                A.sp = { id: 'portal', t: 0, back: Math.sign(me.x - ball.x) || s };
                return;
            }
        }
    }
    const homeX = NETX - s * NETX * 0.5, calm = !aiFoes(me).some(q => Math.hypot(q.x - me.x, q.y - me.y) < 140) && !aiDodge(me, ball, me.r, W - me.r);
    if (!calm)
        return;
    if (mine.length === 0) {
        if ((home && Math.abs(me.x - homeX) < 200) || away)
            A.sp = { id: 'portal', t: 0 };     // the first one: at home, or (if we are already over there) on their side
    } else if ((mine[0].x - NETX) * s < 0 ? away : home) { // the second goes on the other side of the net from the first
        A.sp = { id: 'portal', t: 0 };
    } else if (home && Math.abs(me.x - mine[0].x) > 260 && Math.hypot(ball.vx, ball.vy) < 600) { // not over there (yet): a pair on our own half, one at each end of it, so a shot can be caught and sent out the other
        A.sp = { id: 'portal', t: 0 };
    }
}
function aiPortalRun(me, A, k, S) {
    S.t += DT;
    if (S.t < 0.05)
        k.sp = true;                           // hold: anchors it where we stand, pointing up
    else if (S.back && S.t < 0.35) {           // (a portal put on ourselves to catch a shot: step out of it)
        k.sp = false;
        k.r = S.back > 0;
        k.l = S.back < 0;
    } else {
        k.sp = false;
        A.sp = null;
        A.spCool = 1;
    }
    if (!S.back)
        k.l = k.r = false;
}
function aiPwalkRun(me, A, k, S) {
    S.t += DT;
    const q = portals.find(o => o.id === S.pid);
    if (!q || S.t > 3 || (me.x - NETX) * aiSide(me) < 0 || !me.ground) { A.sp = null; A.spCool = 1; return; }
    const dx = q.x - me.x;
    k.l = dx < -4;
    k.r = dx > 4;
    k.up = k.dn = false;
}
function aiSpSwap(me, A, k) {
    if (me.cd.swap > 0 || me.casts.length || me.scast || me.pcast || me.swapTo >= 0)
        return;
    const s = aiSide(me), foes = aiFoes(me), holder = foes.find(q => q.onBall && q.tball === ball);
    A.eHold = holder ? (A.eHold || 0) + 2 * DT : 0; // (this runs every other tick)
    // SAVE: the ball is about to score on us and would not if it were where we are
    const f = aiForecast(ball), threat = f.end === -aiGoalSign(me) && f.path.length * DT < 1.3 && Math.hypot(ball.x - me.x, ball.y - me.y) > 220;
    if (threat) {
        const v0 = aiPushValue(me, ball, 0, 0, 0, false), v1 = aiPushValue(me, { ...ball, x: me.x, y: me.y }, 0, 0, 0, false);
        if (v0 <= -300 && v1 > v0 + 300 && v1 > -200) {
            A.sp = { id: 'swap', tgt: 'ball', t: 0, dir: 0 };
            return;
        }
    }
    // STEAL: an enemy sitting on the ball on their half, not about to shoot it at us
    if (holder && A.eHold > AI_SWAP_HOG && (ball.x - NETX) * s > 80 && Math.hypot(ball.vx, ball.vy) < 350 && !threat && me.ground && aiCanGrip(me) && !holder.casts.length) {
        A.sp = { id: 'swap', tgt: holder.id, t: 0, dir: 0 };
        A.eHold = 0;
    }
}
function aiSwapRun(me, A, k, S) {
    S.t += DT;
    const tgt = S.tgt === 'ball' ? ball : allPlayers[S.tgt];
    if (!tgt || tgt.alive === false || S.t > AI_SWAP_AIM_T) { A.sp = null; A.spCool = 0.5; return; }
    k.sp = true;                               // hold: the cone opens
    const sc = me.scast;
    if (!sc)
        return;
    const want = Math.atan2(tgt.y - me.y, tgt.x - me.x), diff = wrapAng(want - sc.ang);
    if (Math.abs(diff) > 0.1) {
        if (!S.dir)
            S.dir = diff > 0 ? 1 : -1;         // pick the way round once (pressing the other arrow could count as a double tap, which snaps the aim)
        if (S.dir * diff < 0 && Math.abs(diff) < 0.5) { A.sp = null; A.spCool = 0.5; k.sp = false; return; } // overshot: let it go
        k.r = S.dir > 0;
        k.l = S.dir < 0;
        return;
    }
    k.l = k.r = false;
    if (swapPick(me, sc.ang, false) === tgt) {
        k.sp = false;                          // let go: swap
        A.sp = null;
        A.spCool = 1;
    }
}

// ================= SWERVE / MINES / SPLIT / ACCELERATOR / BUILDER =================
// SWERVE : press once the ball is in flight and spinning: x5 spin and an instant bend. The AI rolls the shot forward as it is, swerved, and swerved with weight (the other way round), and
//          presses (with weight when that is the better curve) if the swerve wins by enough. A weighted swerve drops an overhand onto the enemy, a plain one an underhand.
// MINES  : plant (a) a stack on our own goal (an emergency save, and exponential: 4+ beat Explode), (b) a few on our own side of the net. Blow them (special + weight) when they push the ball
//          somewhere better, or throw an enemy off their spot.
// SPLIT  : one split, the big half staying home (so its grapple reach stays usable); switch to the copy when it is better placed for the ball, or to dodge a ball that would kill us.
// ACCELERATOR: nodes alternate between low (floor) and high (near the ceiling) close together, so a shot crossing the gap crosses a line ("screen").
// BUILDER: blocks thrown at an enemy who is close (zoning / body-blocking) and into the path of a ball that is coming at our goal.
const AI_SWERVE_GAIN = 150;                // a swerve must beat the plain shot by this much (rollout units)
const AI_SWERVE_MIN_V = 250;               // u/s: slower balls are not worth it
const AI_SWERVE_MIN_W = 1.5;               // rad/s of spin the ball needs (no spin: x5 of nothing)
const AI_MINE_GOAL_N = 4;                  // mines stacked on our goal
const AI_MINE_GOAL_X = 90;                 // u from our goal wall
const AI_MINE_NET_N = 2;                   // mines near the net on our side
const AI_MINE_GAIN = 200;                  // a blast must be worth this much to the ball's fate
const AI_ACC_PAIR = 380;                   // u: a node should be this close (sideways) to the one before it
const AI_ACC_HIGH = 230;                   // y above which a node counts as a high one
const AI_BLD_RANGE = 520;                  // u: an enemy this close gets a block
const aiOwnGoalX = me => (aiSide(me) > 0 ? 0 : W);
function aiSwerveBall(b0, rev) { // what a Swerve cast does to the ball (physics/player-casts.js 'swerve')
    const b = aiBallCopy(b0), wm = ballWMax({ wBoost: 1 });
    b.w = Math.max(-wm, Math.min(wm, b.w * (rev ? -SWERVE_SPIN_MULT : SWERVE_SPIN_MULT)));
    b.wBoost = 1;
    const turn = Math.sign(b.w) * SWERVE_TURN * Math.min(1, Math.abs(b.w) / BALL_W_MAX), c = Math.cos(turn), sn = Math.sin(turn), vx = b.vx, vy = b.vy;
    b.vx = vx * c - vy * sn;
    b.vy = vx * sn + vy * c;
    return b;
}
function aiSpSwerve(me, A, k) {
    if (me.cd.swerve > 0 || me.onBall || me.casts.length || Math.abs(ball.w) < AI_SWERVE_MIN_W || Math.hypot(ball.vx, ball.vy) < AI_SWERVE_MIN_V || players.some(q => q.onBall && q.tball === ball))
        return;
    const atk = aiGoalSign(me), foes = aiFoes(me);
    if (!foes.length || Math.sign(ball.vx) !== atk)
        return;                                // only a shot on its way to their end
    const sn = foes.map(aiEnemySnap), v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(ball), sn.map(e => ({ ...e })));
    let best = null;
    for (const rev of [false, true]) {
        const v = aiRollWorld(atk, aiEnemySnap(me), aiSwerveBall(ball, rev), sn.map(e => ({ ...e })));
        if (v - v0 >= AI_SWERVE_GAIN && v > 100 && (!best || v > best.v))
            best = { v, rev };
    }
    if (best) {
        k.sp = true;
        k.x = best.rev;
        A.spCool = 0.6;
    }
}
function aiMineKick(me, q, sel = null) { // the push all of our mines (or just `sel`) would give body q (the same formula as detonateMines)
    let kx = 0, ky = 0;
    for (const m of mines)
        if (m.owner === me && (!sel || sel.includes(m))) {
            const my = mineY(m), dx = q.x - m.x, dy = q.y - my, d = Math.hypot(dx, dy), reach = MINE_R + (q.r || 0);
            if (d > reach)
                continue;
            const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, power = Math.pow(1 - Math.min(1, d / reach), MINE_FALLOFF), kk = Math.pow(MINE_STACK_FACTOR, m.n - 1) * (MINE_KICK_MIN + (MINE_KICK_MAX - MINE_KICK_MIN) * power);
            kx += nx * kk;
            ky += ny * kk;
        }
    const km = Math.hypot(kx, ky);
    return km > MINE_KICK_CAP ? { kx: kx * MINE_KICK_CAP / km, ky: ky * MINE_KICK_CAP / km, km: MINE_KICK_CAP } : { kx, ky, km };
}
function aiMineSets(me) { // the blasts open to us: all of our mines (no arrow), and, where the stage lets her pick (freeMines), the mines each arrow would pick: [{ sel, dir }]
    const all = [{ sel: null, dir: null }];
    if (typeof campaignFreeMines !== 'function' || !campaignFreeMines())
        return all;
    const seen = new Set([mines.filter(m => m.owner === me).map(m => m.id).join()]);
    for (const [hx, hy] of [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
        const sel = mineSelectionAt(me, hx, hy), key = sel.map(m => m.id).join();
        if (sel.length && !seen.has(key)) {
            seen.add(key);
            all.push({ sel, dir: { l: hx < 0, r: hx > 0, up: hy < 0, dn: hy > 0 } });
        }
    }
    return all;
}
function aiSpMines(me, A, k) {
    if (me.casts.length)
        return;
    const n = mineCount(me), foes = aiFoes(me), s = aiSide(me), atk = aiGoalSign(me);
    A.mineHit = Math.max(0, (A.mineHit || 0) - 2 * DT);
    if (n) { // BLAST?  (stage 3 of campaign 2: she may also pick WHICH mines go off, by holding an arrow: every cone is tried, and the best one is fired)
        const sets = aiMineSets(me);
        let fire = null, v0 = null;
        const sn = foes.map(aiEnemySnap);
        if (!(me.onBall && me.tball === ball))
            for (const st of sets) {
                const kb = aiMineKick(me, ball, st.sel);
                if (kb.km <= 300)
                    continue;
                const b1 = aiBallCopy(ball);
                b1.vx += kb.kx;
                b1.vy += kb.ky;
                if (v0 === null)
                    v0 = aiRollWorld(atk, aiEnemySnap(me), aiBallCopy(ball), sn.map(e => ({ ...e })));
                const v1 = aiRollWorld(atk, aiEnemySnap(me), b1, sn.map(e => ({ ...e })));
                if (v1 - v0 >= AI_MINE_GAIN && v1 > -150 && (!fire || v1 - v0 > fire.gain))
                    fire = { st, gain: v1 - v0 };
            }
        if (!fire && (A.mineHit || 0) <= 0)    // an enemy thrown out of their spot (we are not caught in it ourselves)
            for (const st of sets)
                if (aiMineKick(me, me, st.sel).km < 120 && foes.some(q => aiMineKick(me, q, st.sel).km > 900 && !q.onBall)) {
                    fire = { st, gain: 0 };
                    break;
                }
        if (fire) {
            A.sp = { id: 'mboom', t: 0, dir: fire.st.dir };
            return;
        }
    }
    if (me.cd.mines > 0 || n >= MINE_MAX || !me.ground || me.onBall || me.rope || me.pending || aiUrgent(me))
        return;
    const own = aiOwnGoalX(me), ballFar = Math.hypot(ball.x - me.x, ball.y - me.y) > 450 && Math.hypot(ball.vx, ball.vy) < 700;
    if (!ballFar)
        return;
    const atGoal = mines.filter(m => m.owner === me && Math.abs(m.x - own) < 190).reduce((a, m) => a + m.n, 0), atNet = mines.filter(m => m.owner === me && Math.abs(m.x - NETX) < 160).reduce((a, m) => a + m.n, 0);
    let tx = null;
    if (A.mineNet && atNet < AI_MINE_NET_N + 3 && (ball.x - NETX) * s > -40) // (stage 3: the net is her anvil: mines there turn a shot round, so they come first, and more of them)
        tx = NETX - s * 70;
    else if (atGoal < (A.mineNet ? 2 : AI_MINE_GOAL_N))
        tx = own + (own === 0 ? 1 : -1) * AI_MINE_GOAL_X;
    else if (atNet < AI_MINE_NET_N && (ball.x - NETX) * s > 0) // the ball is on their side: a safe moment to go to our end of the net
        tx = NETX - s * 70;
    if (tx === null)
        return;
    const sf = nearestSurface(me.x, me.y);
    if (Math.abs(me.x - tx) < 55 && sf && sf.d <= MINE_REACH) {
        k.sp = true;
        A.spCool = 0.3;
    } else if (Math.abs(me.x - tx) < 650 && (ball.x - NETX) * s > -40)
        A.sp = { id: 'mwalk', t: 0, tx };      // walk over to the spot (only while the ball is not on our side)
}
function aiMwalkRun(me, A, k, S) {
    S.t += DT;
    if (S.t > 3 || me.onBall || Math.abs(me.x - S.tx) < 40 || !me.ground || (ball.x - NETX) * aiSide(me) < -80 || aiUrgent(me)) { A.sp = null; A.spCool = 0.2; return; }
    k.r = S.tx > me.x;
    k.l = S.tx < me.x;
}
function aiMboomRun(me, A, k, S) { // hold the special key, then press weight on top of it: every mine goes off
    S.t += DT;
    k.sp = true;
    if (S.dir) {                               // (a picked blast: the arrows are held through the press)
        k.l = S.dir.l;
        k.r = S.dir.r;
        k.up = S.dir.up;
        k.dn = S.dir.dn;
    }
    k.x = S.t > 0.02 && S.t < 0.04;
    if (S.t >= 0.05) { A.sp = null; A.spCool = 1; A.mineHit = 3; }
}
function aiSpSplit(me, A, k) {
    if (me.casts.length || me.onBall || !me.clones)
        return;
    const f = aiForecast(ball), s = aiSide(me), atk = aiGoalSign(me);
    // DODGE: the ball is about to get us and there is a copy to carry on as (the old body is left to be destroyed)
    const bv = Math.hypot(ball.vx, ball.vy), dx = me.x - ball.x, dy = me.y - ball.y, d = Math.hypot(dx, dy);
    if (me.clones.length && me.splitLock <= 0 && d < me.r + ball.r + 170 && bv > 500 && (ball.vx * dx + ball.vy * dy) / (bv * Math.max(d, 1)) > 0.8) {
        k.sp = true; k.x = true; A.spCool = 0.5;
        return;
    }
    // TAKE OVER: a copy that is far better placed to deal with a ball coming at our goal
    if (me.clones.length && me.splitLock <= 0 && f.end === -atk && d > 350) {
        const c = me.clones.reduce((a, q) => (Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(a.x - ball.x, a.y - ball.y) ? q : a));
        if (Math.hypot(c.x - ball.x, c.y - ball.y) < d - 250 && c.lock <= 0) {
            k.sp = true; k.x = true; A.spCool = 0.8;
            return;
        }
    }
    // SPLIT: one split only (the halves stay as big as they can: the grapple reach shrinks with the size). The copy is left behind on our half; we go on over the net.
    if (me.cd.split > 0 || me.clones.length || !me.ground || me.s < 1 - 1e-6 || aiUrgent(me) || aiFoes(me).some(q => Math.hypot(q.x - me.x, q.y - me.y) < 320))
        return;
    if ((me.x - NETX) * s > -40 && (me.x - NETX) * s < 260) { // near the net, on our side: set the copy up at home
        k.r = s > 0;
        k.l = s < 0;
        k.up = true;                           // (the way we hold is the way the active half goes)
        k.sp = true;
        A.spCool = 0.5;
    }
}
function aiSpAccelerator(me, A, k) {
    if (me.cd.accelerator > 0 || me.casts.length || me.onBall || me.rope || me.pending || aiUrgent(me) || !me.alive)
        return;
    const mine = statics.filter(q => q.type === 'accelerator' && q.owner === me).sort((a, b) => b.id - a.id), last = mine[0];
    const fl = aiFloorY(me.x), low = me.y > fl - 70 && me.ground, high = me.y < AI_ACC_HIGH;
    if (!last) { // the first node: low, on our side of the net
        if (low && (me.x - NETX) * aiSide(me) < -80) { k.sp = true; A.spCool = 0.4; }
        return;
    }
    const wantHigh = last.y > AI_ACC_HIGH, sameSide = (last.x - NETX) * (me.x - NETX) > 0;
    if (sameSide && Math.abs(me.x - last.x) < AI_ACC_PAIR && Math.abs(me.x - last.x) > 60 && ((wantHigh && high) || (!wantHigh && low))) {
        k.sp = true;
        A.spCool = 0.4;
    } else if (mine.length >= ACCELERATOR_MAX && (!sameSide || Math.abs(me.x - last.x) > 3 * AI_ACC_PAIR) && low) { // a screen on this side is done: start the next one here
        k.sp = true;
        A.spCool = 0.4;
    }
}
function aiSpBuilder(me, A, k) {
    if (me.cd.builder > 0 || me.casts.length || me.onBall || me.rope || me.pending)
        return;
    const s = aiSide(me), foes = aiFoes(me), atk = aiGoalSign(me);
    // a ball coming at our goal, close: put something in its way
    const f = aiForecast(ball);
    if (f.end === -atk && Math.hypot(ball.x - me.x, ball.y - me.y) < 330 && Math.hypot(ball.vx, ball.vy) > 350 && Math.abs(ball.x - aiOwnGoalX(me)) < NETX) {
        const dx = ball.x - me.x, dy = ball.y - me.y;
        k.r = dx > 30; k.l = dx < -30; k.up = dy < -60 && Math.abs(dx) < 80; k.dn = false; k.x = false;
        k.sp = true;
        A.spCool = 0.8;
        return;
    }
    let tgt = null;
    for (const q of foes) {
        const dx = q.x - me.x, dy = q.y - me.y;
        if (Math.abs(dx) > AI_BLD_RANGE || Math.abs(dx) < 60 || netBetween(me, q) || Math.abs(dy) > 240)
            continue;
        if (!tgt || Math.abs(dx) < Math.abs(tgt.x - me.x))
            tgt = q;
    }
    if (!tgt)
        return;
    const dx = tgt.x - me.x, ground = tgt.y > aiFloorY(tgt.x) - 60;
    k.r = dx > 0;
    k.l = dx < 0;
    k.up = !ground;                            // up: a flat slab aimed at someone in the air; level: a square
    k.dn = false;
    k.x = ground && Math.abs(dx) < 300;        // weight + sideways: a ramp (a wedge) to shove them into the air... square otherwise
    k.sp = true;
    A.spCool = 1.2;
}

// ================= CAMPAIGN 2 COMBOS =================
// PORTAL + SWAP (stage 5, combo 'portalSwap'): on her island she opens a pair of portals a step apart: the first pointing DOWN (an exit into the dead ground), the second pointing up, which she then stands in.
// When you are somewhere safe for her to land (not near the floor), she Swaps with you: you arrive inside the portal she is standing in and come out of the other one heading down at the floor.
// (physics: stepSwaps runs before stepPortals, so a swapped body that lands in a portal goes through it that same tick.)  PERCH (A.perch, aiPerchGuard): she stays on her island, never walking off its edge.
const AI_PS_OFF = 34;                      // u either side of the island's middle where her two portals go (a portal is 32 u across: they must not overlap)
function aiIsland(me) { // the island on her half
    const cx = NETX - aiSide(me) * NETX / 2;
    return { cx, half: ISLAND_LEN / 2 - LEDGE_T - 4, standY: ISLAND_Y - (ISLAND_H / 2 - LEDGE_T) - LEDGE_T - me.r };
}
const aiOnIsland = (me, isl) => me.ground && Math.abs(me.y - isl.standY) < 8 && Math.abs(me.x - isl.cx) <= isl.half + 6;
function aiSpPortalSwap(me, A, k) {
    if (me.casts.length || me.pcast || me.scast || me.onBall || me.rope || me.pending || me.swapTo >= 0)
        return;
    const isl = aiIsland(me), mine = portals.filter(q => q.owner === me), on = aiOnIsland(me, isl);
    if (mine.length < 2) {                     // SET UP: the exit X (pointing down) at the right end of the island, then the entry E (pointing up) at the left end, which she stays standing in. (A portal is 32 u across and the island 96 long, so the two discs cover all of it:
        // stepping into E sends her out of X, down into the floor; stepping into X sends her out of E, harmlessly, and she comes to rest inside E: that is how she gets back to it.)
        if (!on)
            return;
        const tx = isl.cx + (mine.length === 0 ? AI_PS_OFF : -AI_PS_OFF);
        if (Math.abs(me.x - tx) > 6 || Math.abs(me.vx) > 40)
            A.sp = { id: 'pstep', t: 0, tx };
        else if (me.cd.portal > 0)
            A.sp = { id: 'phold', t: 0 };      // (the first portal's cooldown: wait where she is)
        else
            A.sp = { id: 'pplace', t: 0, down: mine.length === 0 };
        return;
    }
    if (me.cd.swap > 0)
        return;
    const E = mine[mine.length - 1]; // (the exit, pointing down; and the entry, pointing up)
    const foe = aiFoes(me).find(q => q.alive && !(q.invT > 0) && q.y < FLOOR_Y - 220 && Math.hypot(q.x - me.x, q.y - me.y) < SWAP_RANGE * 0.9); // (a swap needs no line of sight: the net does not matter)
    if (!foe)
        return;
    if (Math.hypot(me.x - E.x, me.y - E.y) < PORTAL_R && me.ground)
        A.sp = { id: 'swap', tgt: foe.id, t: 0, dir: 0, s2: true };

}
function aiPplaceRun(me, A, k, S) { // hold the portal key; for the exit, double-tap DOWN to snap it that way; let go to open it
    S.t += DT;
    const T = S.down ? 0.16 : 0.05;
    k.sp = S.t < T;
    if (S.down) {
        k.dn = (S.t > 0.02 && S.t < 0.05) || (S.t > 0.08 && S.t < 0.11);
        k.l = k.r = false;
    }
    if (S.t >= T + DT * 2) { A.sp = null; A.spCool = 0.5; }
}
function aiPholdRun(me, A, k, S) {
    S.t += DT;
    if (S.t > 0.3 || me.cd.portal <= 0) { A.sp = null; A.spCool = 0.05; }
}
function aiPstepRun(me, A, k, S) {          // walk along the island to x = S.tx
    S.t += DT;
    const dx = S.tx - me.x;
    if (S.t > 3 || (Math.abs(dx) < 5 && Math.abs(me.vx) < 30 && !S.into) || !me.ground) { A.sp = null; A.spCool = 0.1; return; }
    const want = Math.max(-55, Math.min(55, dx * 1.8));  // (a proportional walk: the island is only 96 u long, and a player has momentum)
    k.r = me.vx < want - 6;
    k.l = me.vx > want + 6;
}
function aiPortalKeepOut(me, k) { // never walk INTO her own entry portal (it leads down into the floor): only the exit is safe to step into
    const mine = portals.filter(q => q.owner === me);
    if (mine.length < 2)
        return;
    const E = mine[mine.length - 1];
    if (Math.hypot(me.x - E.x, me.y - E.y) < PORTAL_R)
        return;                                // (already inside it: she stays put there)
    if (k.r && E.x > me.x && E.x - me.x < PORTAL_R + 20)
        k.r = false;
    if (k.l && E.x < me.x && me.x - E.x < PORTAL_R + 20)
        k.l = false;
}
function aiPerchGuard(me, A, k) { // stay on her island
    if (A.sp && (A.sp.id === 'swap' || A.sp.id === 'pplace'))
        return;                                // (these use the arrow keys to AIM, not to walk): never walk off its edge, and if she is below it (or on the ground away from it) grapple-jump straight back up to it
    const isl = aiIsland(me);
    if (me.onBall)
        return;
    aiPortalKeepOut(me, k);
    const pair = portals.filter(q => q.owner === me);
    if (pair.length >= 2 && Math.hypot(me.x - pair[pair.length - 1].x, me.y - pair[pair.length - 1].y) < PORTAL_R && !A.sp && !A.floorSafe) {
        k.l = k.r = k.up = k.z = false;        // armed and standing in her entry (unless the floor cannot hurt her): any step or hop out of it ends with her falling back in, and out of the exit, into the floor. She holds still.
        return;
    }
    const mineP = portals.filter(q => q.owner === me), hub = mineP.length >= 2 ? mineP[mineP.length - 1].x : isl.cx; // (once the pair is up she waits inside the entry)
    const on = aiOnIsland(me, isl), above = me.y <= isl.standY + 6 && Math.abs(me.x - isl.cx) < isl.half + 40;
    if (on || (above && !me.rope)) {
        if (k.r && me.x > isl.cx + isl.half - 14)
            k.r = false;                       // (a jump from the island comes back down on it)
        if (k.l && me.x < isl.cx - isl.half + 14)
            k.l = false;
        if (on && Math.hypot(ball.x - me.x, ball.y - me.y) > 230 && aiPathMin(me, ball, 0, false, me.r, W - me.r) > me.r + ball.r + 70) {
            k.up = false;                      // nothing to go for and nothing coming: she keeps her feet on the island (a jump off it can end on the floor)
            k.z = false;
        }
        if (on && !k.l && !k.r && !k.up && !k.z && Math.abs(me.x - hub) > 24 && !A.sp && mineP.length < 2) {
            k.r = me.x < hub;
            k.l = me.x > hub;
        }
        return;
    }
    if (!me.rope && (me.pending || me.ground || me.y > isl.standY + 60)) { // the way back up: toward the island with a grapple jump
        A.sp = null;
        const dx = isl.cx - me.x;
        k.l = dx < -10;
        k.r = dx > 10;
        k.up = true;
        A.pgT = (A.pgT || 0) + 1;
        k.z = !!me.pending || A.pgT % 16 < 12; // (hold it while the hook is still flying: letting go cancels it; then let go and throw again)
        k.x = false;
    }
}
// ACCELERATOR + BUILDER (stage 6, combo 'stepBuild'): she lays her accelerator screens, PUMPS speed with weighted grapple steps (grapple-with-weight one way, let go and re-grapple the floor so the rubber band swings her the other way,
// then the other side), and keeps firing Builder blocks at you and at the ball.
const AI_STEP_T = 0.42;                    // s per step of the pump
function aiSpStepBuild(me, A, k) {
    if (me.onBall || me.rope || me.pending)
        return;
    aiSpAccelerator(me, A, k);                 // (key sp)
    if (!k.sp)
        aiSpBuilderAim(me, A, aiK2(k));        // (key sp2)
    if (!A.sp && !k.sp && !k.sp2 && me.ground && !aiUrgent(me) && (ball.x - NETX) * aiSide(me) < 0 && Math.abs(me.x - NETX) > 120)
        A.sp = { id: 'step', t: 0, dir: Math.sign(NETX - me.x) || 1, n: 0 };   // (only while the ball is on her half, and away from the net)
}
function aiStepRun(me, A, k, S) {
    S.t += DT;
    const ph = S.t % (2 * AI_STEP_T), dir = ph < AI_STEP_T ? S.dir : -S.dir;
    if (S.t > 4 || me.onBall || aiUrgent(me) || (ball.x - NETX) * aiSide(me) > 60) { A.sp = null; A.spCool = 0.6; return; }
    k.r = dir > 0;
    k.l = dir < 0;
    k.x = true;                                // weight
    k.z = ph % AI_STEP_T < AI_STEP_T * 0.8;    // grapple, let go for a moment, grapple again
}
function aiSpBuilderAim(me, A, k) { // Builder for the boss of stage 6: blocks at you when you are in reach, and at the ball when it is loose on her half
    if (me.cd.builder > 0 || me.casts.length)
        return;
    const foe = aiFoes(me)[0];
    let tgt = null;
    if (foe && Math.abs(foe.x - me.x) < AI_BLD_RANGE * 1.6 && !netBetween(me, foe))
        tgt = foe;
    else if (!aiFoes(me).some(q => q.onBall) && (ball.x - NETX) * aiSide(me) < 100 && Math.hypot(ball.x - me.x, ball.y - me.y) > 150)
        tgt = ball;
    if (!tgt)
        return;
    const dx = tgt.x - me.x, dy = tgt.y - me.y;
    k.r = dx > 40;
    k.l = dx < -40;
    k.up = dy < -80;
    k.dn = false;
    k.x = tgt !== ball && dy > -60 && Math.abs(dx) < 300;
    k.sp = true;
    A.spCool = 0.7;
}
function aiSpecialRun(me, A, k) {
    const S = A.sp;
    if (S.id === 'mario') { // hold the key (arrows held on the shove's line) for the charge, then let go with the arrows still held: the shove fires
        k.l = S.dx < 0; k.r = S.dx > 0; k.up = S.dy < 0; k.dn = S.dy > 0;
        S.t += DT;
        if (S.t < S.hold + DT && me.cd.marionette <= 0 && !me.onBall && !me.rope && !me.pending)
            k.sp = true; // still charging
        else {
            k.sp = false;
            A.sp = null;
            A.spCool = 0.4;
        }
    } else if (S.id === 'pplace')
        aiPplaceRun(me, A, k, S);
    else if (S.id === 'pstep')
        aiPstepRun(me, A, k, S);
    else if (S.id === 'phold')
        aiPholdRun(me, A, k, S);
    else if (S.id === 'step')
        aiStepRun(me, A, k, S);
    else if (S.id === 'hop')
        aiHopRun(me, A, k, S);
    else if (S.id === 'hclimb')
        aiHclimbRun(me, A, k, S);
    else if (S.id === 'portal')
        aiPortalRun(me, A, k, S);
    else if (S.id === 'pwalk')
        aiPwalkRun(me, A, k, S);
    else if (S.id === 'swap')
        aiSwapRun(me, A, k, S);
    else if (S.id === 'mwalk')
        aiMwalkRun(me, A, k, S);
    else if (S.id === 'mboom')
        aiMboomRun(me, A, k, S);
    else if (S.id === 'dca')
        aiDcaRun(me, A, k, S);
    else if (S.id === 'arrow')
        aiArrowRun(me, A, k, S);
    else if (S.id === 'ric')
        aiRicochetRun(me, A, k, S);
    else if (S.id === 'sweep')
        aiSweepRun(me, A, k, S);
    else if (S.id === 'bat')
        aiBatRun(me, A, k, S);
    else if (S.id === 'barb')
        aiBarbRun(me, A, k, S);
    else if (S.id === 'warpout')
        aiWarpOutRun(me, A, k, S);
    else
        A.sp = null;
}
// A player with two specials (the two-specials toggle) has two keys: sp and sp2. The first slot is played as it always was; the second slot gets the same chance through a view of the keys
// where 'sp' means 'sp2' (so every special's code, which presses sp, works from either key). A multi-tick plan remembers which slot started it (A.spSlot). Not in the campaign (bosses have their own plans).
const aiK2 = k => new Proxy(k, { get: (t, q) => q === 'sp' ? t.sp2 : t[q], set: (t, q, v) => { t[q === 'sp' ? 'sp2' : q] = v; return true; } }); // the second special's view of the keys: 'sp' means 'sp2'
function aiSpecial(me, A, k) {
    A.spCool = Math.max(0, (A.spCool || 0) - DT);
    if (me.stunT > 0) { A.sp = null; return; }
    if (me.awakeT > 0 && me.has('awakened'))
        aiAwakeRun(me, A, k);
    else if (A.aw)
        A.aw = null;
    const sl = me.slots(), k2 = sl.length > 1 && (!aiCampaign() || A.duo) && !A.combo && sl[1][0] === 'sp2' ? aiK2(k) : null; // (a campaign 2 boss with `duo` plays both of her specials like a two-special player; a boss with a `combo` plays them as one plan)
    if (A.sp) { aiSpecialRun(me, A, A.spSlot === 1 && k2 ? k2 : A.sp.s2 ? aiK2(k) : k); return; }
    aiSpecialOne(me, A, k, sl[0][1], 0);
    if (k2 && !A.sp && !k.sp && !k.sp2 && sl[1][1] !== sl[0][1])
        aiSpecialOne(me, A, k2, sl[1][1], 1);
}
function aiSpecialOne(me, A, k, slotId, slot) {
    const id0 = slotId;
    const id = A.combo === 'decoyArrow' && me.has('decoy') && me.has('arrow') ? 'decoyArrow' : A.combo === 'transmit' && me.has('explode') && me.has('warp') ? 'transmit' : A.combo === 'sweep' && me.has('marionette') && me.has('bat') ? 'sweep' : A.combo === 'portalSwap' && me.has('portal') && me.has('swap') ? 'portalSwap' : A.combo === 'stepBuild' && me.has('accelerator') && me.has('builder') ? 'stepBuild' : id0; // (a campaign boss with both plays them as one plan)
    const busy = (A.E || A.X || A.V) && id !== 'explode' && id !== 'transmit' && id !== 'sweep' && id !== 'bat' && id !== 'plinko' && id !== 'portalSwap' && id !== 'stepBuild'; // a committed jump is in flight; a look-ahead is not. (A blast or a swing may go off mid-jump: that is what the jump is for)
    if (id === 'dash' && !A.sp && (A.spCool <= 0 || A.evHot) && aiDashEvade(me, A, k)) { // a dash that gets us out of the ball's way beats any plan we were in the middle of
        A.job = null;
        return;
    }
    if (slot === 0 && !A.sp && !aiCampaign() && aiLevel < 10) { // a lower level gets round to its special less often: now and then it just does not think of it for a while
        A.lvT = Math.max(0, (A.lvT || 0) - DT);
        if (A.lvT > 0)
            return;
        if (Math.random() > AI_LEVEL_SPECIAL[aiLevelIdx()]) {
            A.lvT = 0.3 + 2 * (1 - AI_LEVEL_SPECIAL[aiLevelIdx()]);
            return;
        }
    }
    const tk = slot ? 'spT2' : 'spT';
    if (A.spCool > 0 || busy || (A[tk] = (A[tk] || 0) - 1) > 0)
        return;

    A[tk] = 2;

    const f = {
        dash: aiSpDash,
        plinko: aiSpPlinko,
        marionette: aiSpMarionette,
        decoy: aiSpDecoy,
        arrow: aiSpArrow,
        bat: aiSpBat,
        barbwire: aiSpBarbwire,
        warp: aiSpWarp,
        awakened: aiSpAwakened,
        explode: aiSpExplode,
        decoyArrow: aiSpDecoyArrow,
        transmit: aiSpTransmit,
        sweep: aiSpSweep,
        hopper: aiSpHopper,
        boomerang: aiSpBoomerang,
        portal: aiSpPortal,
        swap: aiSpSwap,
        smoke: aiSpSmoke,
        swerve: aiSpSwerve,
        mines: aiSpMines,
        split: aiSpSplit,
        accelerator: aiSpAccelerator,
        builder: aiSpBuilder,
        portalSwap: aiSpPortalSwap,
        stepBuild: aiSpStepBuild
    }[id];

    if (f) {
        const before = A.sp;
        f(me, A, k);
        if (A.sp !== before)
            A.spSlot = slot;
        if ((A.sp !== before || k.sp) && !(A.sp && A.sp.keep))
            A.job = null; // a special was started: drop the look-ahead (not for one that just charges up in the background)
    }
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

function aiFree(i, me, A, k) { // keys for an AI that is not tethered
    A.mvGap = 0;
    A.retreat = false;
    const s = aiSide(me), b = AIB, dx = b.x - me.x, away = (me.x - NETX) * s > 0; // away: we are over the net, on their half (a dash shot carries us there)
    const left = aiLeft(me.team), lo = left || away ? me.r : NETX + me.r, hi = left && !away ? NETX - me.r : W - me.r; // the room to dodge in: our half, or the whole arena when we are on theirs (the dodge model clamps to it, so a clamp to the wrong half 'teleports' us to the net and hides the ball)
    const mine = (b.x - NETX) * s < 40 || (away && Math.abs(b.x - me.x) < 450);        // the ball is on our half (or right at the net)
    const heldNear = players.some(q => q.team !== me.team && q.alive && q.onBall && q.tball === ball) && (mine || Math.abs(ball.x - NETX) < 300); // an enemy has the ball near the net: it can be swung down at our goal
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
                A.cool = 0.3;
            }
            return;
        }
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
                A.job = null;
                A.jcool = 0.1;
                if (++A.fails % 6 === 0)
                    A.stand = AI_STANDS[(AI_STANDS.indexOf(A.stand) + 1) % AI_STANDS.length]; // standing still and failing: try another distance
            } else if (J.age >= J.out.delay + AI_LAG) {
                A.job = null;
                A.jcool = 0.1;
                A.fails = 0;
                if (me.ground) {
                    A.rescueHold = J.out.rescue !== undefined ? J.out.rescue : null; // a rescue grab lets go early (see aiHeldKeys)
                    A.E = { t: 0, mode: J.out.mode, taps: J.out.taps || 0 };
                    aiEngageKeys(me, b, A.E, k);
                }
            }
        }
        return;
    }
    const grip0 = aiCanGrip(me), mate = AI_TEAMWORK ? aiYield(me, b) : null;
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
    if (AI_AWAY && away) { // across the net: crash somebody if a look-ahead finds a hard hit, grab the ball if it is close, otherwise get home
        const tgt = aiInvadeTarget(me, b);
        if (me.ground && grip0 && tgt && A.invCool <= 0 && aiInvadeSafe(me)) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
            Object.assign(k, aiNoKeys());
            return;
        }
        const ballClose = grip0 && Math.hypot(b.x - me.x, b.y - me.y) < 380;
        if (!ballClose && A.retCool <= 0) {
            if (!me.ground) { A.R = { t: 0, j: 0, taps: 3, run: 0 }; aiRetreatKeys(me, A.R, k); return; }
            A.out = {};
            A.job = { kind: 'retreat', gen: aiRetreatJob(me, aiNoKeys(), A.out), out: A.out, frozen: aiNoKeys(), age: 0, done: false };
            return;
        }
    } else if (AI_AWAY && !heldNear && !players.some(q => q !== me && q.team === me.team) && grip0 && me.ground && A.invCool <= 0 && aiInvadeSafe(me)) { // 1v1: an enemy holding the ball is busy: go and crash them
        const tgt = aiInvadeTarget(me, b);
        if (tgt && (tgt.onBall || aiInvadeEager(me, tgt))) {
            A.out = {};
            A.job = { kind: 'invade', gen: aiInvadeGen(me, aiNoKeys(), tgt, A.out), out: A.out, tgt, frozen: aiNoKeys(), age: 0, done: false };
            Object.assign(k, aiNoKeys());
            return;
        }
    }
    // a shot coming at us: schedule a jump so that we are up over its path when it arrives
    const grip = aiCanGrip(me), ready = grip && me.ground && (A.cool <= 0 || b !== A.heldBody) && (A.jcool || 0) <= 0, cnt = ready && aiCounterable(me, b), arr = ready ? (aiArrival(me) || (cnt ? aiCounterArrival(me) : null)) : null; // (the sulking cooldown after a throw only applies to the body we just threw) // (no grip, no grab: with the grapple spent or locked out we only keep clear)
    const urgent = arr ? aiUrgent(me) : false; // a shot at our goal is worth a try even when it is nearly on us (a rescue grab only needs ~0.1 s of warning); otherwise a jump needs 0.3 s
    if (arr && arr.t > (urgent ? 0.1 : 0.3) && arr.t < 1.9) {
        // launch as early as the reaction time allows, then later: the look-ahead takes the first (earliest) one that latches the ball and holds it. 2 or 4 grapple-jump taps are the usual winners;
        // fast, high shots need the taps, slow ones a plain jump.
        const last = Math.round(arr.t * 120) + 6, delays = [...new Set([0, 6, 14, 24, 36, 50, 66].map(d => Math.max(AI_PRE, AI_PRE + d)).filter(d => d <= last))];
        if (!delays.length) delays.push(AI_PRE);
        A.out = {};
        A.job = { kind: 'jump', gen: aiJumpJob(me, aiNoKeys(), delays, ['toward', 'none'], A.out, AI_LOW ? [0, 2, 3, 4, 6] : [2, 4, 0, 3, 6], false, urgent), out: A.out, frozen: aiNoKeys(), age: 0, done: false };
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
    else if (grip && !arr && aiCounterable(me, b) && (cnt0 = aiCounterArrival(me))) { // an opponent's shot is on its way over: stand under where it will pass, ready to jump and grab it out of the air
        tx = Math.max(lo, Math.min(hi, cnt0.x));
    }
    else if (AI_CONTEST && grip && mine && !arr && aiUrgent(me)) { // the ball is going in and no jump is planned: go and stand where it will be, do not wait on the midline
        const f = aiForecast(), p = f.path.length ? f.path[Math.min(f.path.length - 1, Math.max(0, aiTickN - f.stamp) + 45)] : b;
        tx = Math.max(lo, Math.min(hi, p.x + (me.x >= p.x ? 1 : -1) * (A.stand || AI_STAND)));
    } else if (grip && mine && Math.abs(dx) < 500) {
        const side = me.x >= b.x ? 1 : -1, closing = -side * b.vx;
        const slow = Math.hypot(b.vx, b.vy) < 150 && me.ground; // a ball creeping along our floor (maybe towards our own goal): go right up to it and hop over it, do not hover at a safe stand-off while it trickles in
        tx = Math.max(lo, Math.min(hi, b.x + side * (slow ? 45 : (A.stand || AI_STAND))));
        if (closing > 90 && Math.abs(dx) < 220)
            tx = me.x;                         // it is rolling at us: hold, it will be grabbed or dodged
    } else
        tx = aiMid(me);                        // otherwise wait on the midline of our half (Midline Defense), not up against the net (Quell Rank Range)
    const gap = tx - me.x, toward = me.vx * Math.sign(gap);
    A.mvGap = gap;                             // (where we are heading: a dash with no cooldown uses it)
    if (Math.abs(gap) > 12) {
        const brake = toward > 0 && Math.abs(gap) < toward * 0.5; // too fast to stop in time: back off the throttle
        k.r = gap > 0 !== brake;
        k.l = gap < 0 !== brake;
    }
    A.jcool = Math.max(0, (A.jcool || 0) - DT);
    A.idle = mine && Math.hypot(b.vx, b.vy) < 30 ? (A.idle || 0) + DT : 0; // a resting ball on our half that we are not getting anywhere with:
    if (A.idle > 4) {
        A.idle = 0;
        A.stand = AI_STANDS[(AI_STANDS.indexOf(A.stand) + 1) % AI_STANDS.length]; // come at it from a different distance
    }
    if (grip && mine && me.ground && A.cool <= 0 && A.jcool <= 0 && Math.hypot(dx, b.y - me.y) < 260) { // worth asking whether a jump latches (no longer waits for the dash to be ready: openings do not depend on it)
        if (Math.abs(dx) < 66) { k.l = k.r = false; }           // too close to keep running while we think
        A.out = {};
        A.job = { kind: 'jump', gen: aiJumpJob(me, { ...k }, [AI_PRE], ['toward', 'none', 'away'], A.out, dx * s > 20 ? AI_OVERHAND_TAPS : AI_LOW ? [0, 2, 4] : [2, 4, 0], true), out: A.out, frozen: { ...k }, age: 0, done: false };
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
    }
}
// An ENEMY decoy is solid and kills on touch, and none of the plans above (jobs, held swings, specials) look at it: they would walk, hop or swing straight into one. This runs last and overrides
// the movement keys: steer out of its way, let go of whatever we hold if it is about to hit us, and dash clear when it is close.
function aiDecoyReflex(me, A, k) {
    A.dcCool = Math.max(0, (A.dcCool || 0) - DT);
    if (!AI_DECOY_DODGE || me.invT > 0 || me.stunT > 0 || me.awakeT > 0)
        return;
    let d = null, bd = 1e9;
    for (const q of decoys) {
        const dist = Math.hypot(q.x - me.x, q.y - me.y);
        if (q.team !== me.team && dist < bd) { bd = dist; d = q; }
    }
    if (!d || bd > 380)
        return;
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
function aiDrive(i) {
    if (i <= aiLastI)
        aiTickN++;                             // a new tick (aiDrive runs once per AI per tick, in order)
    aiLastI = i;
    const me = players[i], A = ai[i], k = aiNoKeys();
    AIB = A.fb = aiPickFocus(me, A);           // the body every prediction below is about (see aiPickFocus)
    A.t -= DT;
    A.cool = Math.max(0, (A.cool || 0) - DT);
    A.invCool = Math.max(0, (A.invCool || 0) - DT);
    A.shotT = Math.max(0, (A.shotT || 0) - DT); // time left in the window after letting go of the ball, when a follow-up shove / arrow may finish the shot
    A.noGrab = Math.max(0, A.noGrab - DT);
    if (me.onBall) {
        if (!A.held) {                         // just latched on
            A.held = true;
            A.hs = { t: 0, dashT: null, n: 0, plan: 'hold', next: 0.05, noDash: Math.random() >= AI_DASH_USE };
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
                    hs.warp = !!A.job.out.warp;
                    hs.plink = A.job.out.plink || null;
                }
                if (!A.job.out.race && A.job.out.val >= AI_COMMIT_V && !aiCanDash(me, hs) && /^(shoot|sling|loop)/.test(hs.plan))
                    hs.commit = true;           // a shot that works in the look-ahead, and no dash to commit us: stop second-guessing it
                A.raceMode = !!A.job.out.race;  // (if we let go during a race, it is to go and deal with the other ball: no sulking cooldown)
                hs.next = hs.t + 0.15;
                A.job = null;
            }
        }
        aiHeldKeys(me, AIB, hs, k);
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
    if (AI_SPECIALS) aiSpecial(me, A, k);
    if (A.perch)
        aiPerchGuard(me, A, k);
    aiDecoyReflex(me, A, k);
    Object.assign(me.keys, aiLag(A, k));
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