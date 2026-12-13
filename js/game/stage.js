// GAME - stage augments: the "Stage changes" menu toggle. The arena cycles through STAGE_CYCLE (constants.js, section 12) as a closed loop, one step every time a trigger fires.
// Drives the physics (terrain.js builds the geometry, the rest of the physics reads the STG switches) and never draws (render/stage.js does that).
//
// TRIGGERS (each one calls stageAdvance(why); nothing else decides when the stage changes):
//   hit     two OPPOSING players collide at STAGE_HIT_V u/s or faster                  (rules.js update(), where players bump)
//   counter STAGE_COUNTER_N Aerial Counter Boost catches in a row (a rally of counters) (player-grapple.js counterCatch -> stageCounter)
//   joust   an opposing pair both tethered to the same ball for STAGE_JOUST_T s          (stageTick below)
// After any change STAGE_COOLDOWN s must pass before the next one. To add a trigger: call stageAdvance('name') from where it happens, and add its name to STAGE_WHY below.
//
// STATE: stageOn is the toggle (like continuousOn), `stage` holds where we are in the loop and the trigger counters. Both are in saveState / loadState (game/simstate.js), so online play, prediction
// and rollback stay in step. The geometry is rebuilt from the id alone (setStageTerrain), so loading a snapshot just calls stageApply(false).
// Load order: after game/rules.js, before game/simstate.js.
let stageOn = false; // the menu toggle: stage changes on / off. Off = the Normal stage all match
const stage = {
    i: STAGE_START,    // index into STAGE_CYCLE
    cd: 0,             // s of cooldown left before the next change
    fx: 0,             // s left on the "stage changed" banner (display only, but saved so every screen shows it together)
    why: '',           // what caused the last change (a STAGE_WHY key)
    chain: 0,          // counters in the current streak
    chainT: 0,         // s left before the streak is forgotten
    joustT: 0,         // s the current joust has lasted
    joustFired: false, // this joust already changed the stage: it has to break before it can again
    seed: 0,           // picks the random Normal each round starts on (set at the start of a match, saved, so every screen and the host agree)
    n: 0,              // rounds started this match (counts into the pick)
};
const STAGE_NAMES = {
    normal: 'Normal', bouncy: 'Bouncy', enclosed: 'Enclosed', large: 'Large Ball', broken: 'Broken Net', ice: 'Ice', wallless: 'Wallless', second: 'Second Ball', full: 'Full Net', foggy: 'Foggy',
    island: 'Midline Island', small: 'Small Ball', nonet: 'No Net', quake: 'Full Quake', trench: 'Trench', safe: 'Safe Ball', horizontal: 'Horizontal Net',
};
const STAGE_BLURBS = {
    normal: 'Back to the classic arena', bouncy: 'The walls and ceiling bounce like the hatchet', enclosed: 'The goals are sealed shut: nothing can score', large: 'The death ball is twice as big',
    broken: 'A hole in the middle of the net', ice: 'Every platform is slippery', wallless: 'No walls: the goals reach the ceiling', second: 'A second death ball drops from the net gap',
    full: 'The net reaches the ceiling', foggy: 'You can only see so far', island: 'A floating island in the middle of each half', small: 'The death ball is much smaller',
    nonet: 'The net is gone', quake: 'The whole floor can pop', trench: 'The floor drops: steeper scoops and pike', safe: 'The death ball cannot kill', horizontal: 'The net lies across the middle',
};
const STAGE_WHY = { hit: 'Hard hit', counter: 'Counter streak', joust: 'Long joust', fast: 'Lightning shot' };

const stageActive = () => stageOn && !campaignOn(); // never in the campaign: its stages set their own net
const stageId = () => (stageActive() ? STAGE_CYCLE[stage.i % STAGE_CYCLE.length] : (campaignOn() && campaign.terrain) || 'normal'); // (a campaign stage may name its own terrain, e.g. 'wallless' or 'trench+island+deadly': see CAMPAIGN_MAPS)

// Build the current stage. entities = true when the stage really just changed during play (resize the balls, cut platform ropes, ...); false when a snapshot is being loaded: the
// snapshot already holds the right balls and ropes, only the geometry has to match.
function stageApply(entities = true) {
    const id = stageId(), changed = STG.id !== id;
    if (changed)
        setStageTerrain(id);
    if (!entities || !changed)
        return;
    for (const b of [ball, ...decoys]) {
        b.r = BALL_R * STG.ballScale; // Large / Small Ball (the geometry pushes a ball that outgrew its spot back out on the next step)
        if ((STG.enclosed && (b.x < 0 || b.x > W)) || (STG.sealR && b.x > W)) { // a ball that was out in a goal tunnel when the goal got sealed: back in the arena
            b.x = Math.max(b.r + LEDGE_T + 1, Math.min(W - b.r - LEDGE_T - 1, b.x));
            b.vx = 0;
        }
    }
    for (const p of players)
        if (!p.onBall && !p.pegHook && p.tp < 0 && (p.rope || p.pending)) { // a rope on the floor, a wall, the net or a platform: that thing may be gone or moved, so it lets go
            p.rope = null;
            p.pending = null;
            p.driveT = 0;
            p.stretchT = 0;
        }
    stageSyncBalls();
}
// The Second Ball stage: exactly one extra death ball (a decoy that kills everyone, team -1, and CAN score), dropped on the net line from the gap. Other stages: none.
// force = true removes the old one first (after a point it is gone out of a goal anyway: the next one drops fresh).
function stageSyncBalls(force = false) {
    for (const d of decoys.filter(d => d.second && (force || !STG.second)))
        removeDecoy(d);
    if (!STG.second || decoys.some(d => d.second))
        return;
    const d = new Ball();
    d.x = NETX;
    d.y = Math.max(d.r + 6, Math.min(NET_GAP, 3 * PL) - d.r);
    d.decoy = true;
    d.second = true;
    d.team = -1; // nobody's: it kills (and bumps) players of both teams
    decoys.push(d);
}
// Step to the next stage in the loop. Returns true if it changed. Ignored while the toggle is off, in the campaign, during the cooldown, or when a point is being celebrated.
function stageAdvance(why) {
    if (!stageActive() || stage.cd > 0 || pause > 0 || over)
        return false;
    stage.i = (stage.i + 1) % STAGE_CYCLE.length;
    stage.cd = STAGE_COOLDOWN;
    stage.fx = STAGE_BANNER_T;
    stage.why = why || '';
    stage.chain = 0;
    stage.chainT = 0;
    stageApply(true);
    return true;
}
function stageCounter() { // an Aerial Counter Boost was just caught: STAGE_COUNTER_N in a row (each within STAGE_COUNTER_GAP s of the last) changes the stage
    if (!stageActive())
        return;
    stage.chain = stage.chainT > 0 ? stage.chain + 1 : 1;
    stage.chainT = STAGE_COUNTER_GAP;
    if (stage.chain >= STAGE_COUNTER_N)
        stageAdvance('counter');
}
function stageFastKill(speed) { // a player was just killed by something moving this fast (death ball, or an arrow): bat, arrow, boomerang and grapple shots all count, since it is the speed that matters
    if (speed >= STAGE_FAST_V)
        stageAdvance('fast');
}
const stageJousting = () => [ball, ...decoys].some(b => [0, 1].every(t => players.some(p => p.alive && p.team === t && p.onBall && p.tball === b))); // both teams tethered to one ball
function stageTick() { // once per tick, from update()
    stage.cd = Math.max(0, stage.cd - DT);
    stage.fx = Math.max(0, stage.fx - DT);
    stage.chainT = Math.max(0, stage.chainT - DT);
    if (stage.chainT <= 0)
        stage.chain = 0;
    if (!stageActive())
        return;
    if (stageJousting()) {
        stage.joustT += DT;
        if (stage.joustT >= STAGE_JOUST_T && !stage.joustFired && stageAdvance('joust'))
            stage.joustFired = true;
    } else {
        stage.joustT = 0;
        stage.joustFired = false;
    }
    stageSyncBalls(); // (a round just started, or the extra ball fell out of the world)
}
function stageNewRound() { // rules.js newRound(): every round starts on a random Normal (one of the loop's Normals, so the loop picks up from there); the counters and the joust start fresh
    stage.chain = 0;
    stage.chainT = 0;
    stage.joustT = 0;
    stage.joustFired = false;
    if (stageActive()) {
        const normals = STAGE_CYCLE.map((id, i) => (id === 'normal' ? i : -1)).filter(i => i >= 0);
        stage.n++;
        let h = Math.imul(stage.seed ^ Math.imul(stage.n, 0x9e3779b1), 0x85ebca6b); // deterministic, so a client that predicts the new round lands on the same stage as the host
        h ^= h >>> 15; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 13;
        stage.i = normals[(h >>> 0) % normals.length];
        stage.cd = 0;
        stage.fx = 0;
        stage.why = '';
        stageApply(true);
    }
    stageSyncBalls();
}
function stageReset() { // a new match: a fresh random seed, and the first round starts on a random Normal
    stage.seed = (Math.random() * 4294967296) >>> 0;
    stage.n = 0;
    stage.i = STAGE_START;
    stage.cd = 0;
    stage.fx = 0;
    stage.why = '';
    stageApply(true);
    stageNewRound();
}
function setStageMode(on) { // the menu toggle: restarts the match
    if (campaignOn()) campaignAbort(); // changing the match type ends the campaign
    stageOn = !!on;
    resetMatch();
}
