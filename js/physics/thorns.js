// PHYSICS - thorns: the THORNS special. Press to grow spikes for THORNS_T s: you are a second death ball. Never draws (see drawThorns in render/special-fx.js).
// - Crash into an enemy (their body touches yours, spikes included) and they die. Awakened / freshly respawned / Safe Ball players, and the net, still protect.
// - Symmetric: reach the score line of your OWN goal and you simply die (the other team scores, as for any death).
// - The spikes cannot take you through the wall above a goal: only the mouth (below the jut) is open to you.
// - Names: the VEIL is the line that stops players entering a goal, the GOAL is the space behind it, the SCORE LINE is the dashed line at the back of the goal (OUT_D out).
// - The veil stops nobody who has spikes, and being inside a goal does not kill them (physics/portals.js has that rule): walk to the SCORE LINE of the ENEMY goal and you score for your team, at the cost of your life. Your death counts for the other team as usual, so
//   a sacrifice scores for BOTH sides at the same time (a 1v1 sacrifice is a 1-1 trade). If that leaves both teams at the target score it is a draw and an overtime of
//   THORNS_OT_GOAL points starts (see point() in game/rules.js). Dying resets your cooldowns like any death, so the next round you start fresh.
// - The key of your OTHER special is locked while the spikes are out (it cannot be pressed). Anything that works without the key keeps working: Hopper's wall climbing, Reel's
//   grapple on players, and anything already placed (decoys, plinko pegs, portals, mines...).
// - It runs out after THORNS_T s, then the cooldown starts (like Awakened). You can still be killed (by the ball, a decoy, a rope...) while it is on.
const SCORE_LINE_D = OUT_D; // how far behind the veil the score line is (the dashed line at the back of each goal: the ball scores when it crosses it)
// (THORNS_T, THORNS_COOLDOWN, THORNS_REACH and THORNS_OT_GOAL live in physics/special-constants.js, with the rest of the specials' numbers; THORNS is also in its ABILITY table.)
let thornsFree = null; // a team whose free (no-death) goal scored: point() is called for it by game/rules.js
let thornsBonus = null; // a team whose sacrifice just scored: its point is banked in point() together with the point its death gives the other side
mixin(Player, {
    // Spikes on / off. Wearing off starts the cooldown; being swapped away from (cooling = false) does not.
    setThorns(on, cooling = true) {
        if (on)
            this.thornT = THORNS_T * (this.thornMul || 1);
        else {
            this.thornT = 0;
            if (cooling)
                this.cd.thorns = THORNS_COOLDOWN;
        }
    },
    // Which goal this player scores in with their body: the enemy goal, the one whose score line the ball has to cross for their team (0 = the left goal, 1 = the right).
    thornsEnemyGoal() { return sideSwap(1) === this.team ? 0 : 1; },
    // Has this player reached the score line at the back of the goal on side `goal` (0 = left, 1 = right)? Default: the enemy goal.
    thornsAtScoreLine(goal = this.thornsEnemyGoal()) {
        return goal === 0 ? this.x < -SCORE_LINE_D + 1 : this.x > W + SCORE_LINE_D - 1;
    }
});
// The HATCHET for a spiked body inside a goal: the same bounce pad the death ball gets (collision.js padBounce): it leaves along the plate's normal (up and out toward the score line), mirror-bouncing
// along the plate, with the pad's gain, but capped at THORNS_PAD_MAX (a body is not the ball). Returns true while touching a pad.
const THORNS_PAD_MAX = 1000;
function thornsPadBounce(c) {
    let touching = false;
    for (let i = 0; i < PADS.length; i++) {
        const sg = PADS[i], q = nearestOnSeg(sg, c.x, c.y), dx = c.x - q.x, dy = c.y - q.y, d = Math.hypot(dx, dy);
        if (d >= c.r || d === 0)
            continue;
        touching = true;
        const nx = dx / d, ny = dy / d;
        c.x = q.x + nx * c.r;
        c.y = q.y + ny * c.r;
        const vn = c.vx * nx + c.vy * ny;
        if (vn >= 0)
            continue;
        const tx = c.vx - vn * nx, ty = c.vy - vn * ny, nOut = Math.max(HATCHET_EXIT_N, -vn * HATCHET_NORMAL_E);
        const gain = 1 + (HATCHET_BOOST - 1) * Math.min(1, -vn / HATCHET_BOOST_V);
        let vx = (tx + nOut * nx) * gain, vy = (ty + nOut * ny) * gain;
        const sp = Math.hypot(vx, vy);
        if (sp > THORNS_PAD_MAX) {
            vx *= THORNS_PAD_MAX / sp;
            vy *= THORNS_PAD_MAX / sp;
        }
        c.vx = vx;
        c.vy = vy;
        padFlash[i] = 1; // (the pad's glow)
    }
    return touching;
}
function thornsKill(q) { // (the same clean-up as every other kill)
    q.alive = false;
    q.rope = null;
    q.pending = null;
    q.onBall = false;
    q.tball = null;
}
// Once per tick, after everything has moved (game/rules.js update()): kills by spikes, then the goals.
function thornsStep() {
    for (const p of players) {
        if (!p.alive || !(p.thornT > 0))
            continue;
        for (const q of players)
            if (q !== p && q.alive && q.team !== p.team && !(q.awakeT > 0) && !(q.invT > 0) && !STG.safe && Math.hypot(q.x - p.x, q.y - p.y) <= p.r + q.r + THORNS_REACH && !netBetween(p, q)) {
                thornsKill(q);
                if (p.thornKillCd)
                    p.cd.thorns = Math.max(0, p.cd.thorns - p.thornKillCd);
                if (p.thornKillT)
                    p.thornT += p.thornKillT;
            }
    }
    for (const p of players)
        if (p.alive && p.thornT > 0 && p.thornsAtScoreLine(1 - p.thornsEnemyGoal())) { // the score line of your OWN goal: the same trip the other way, and it only kills you (the other team scores, as for any death)
            if (p.awakeT > 0 && !p.sim) { // (Awakened cannot die in a goal: back to the spawn point, nothing conceded, spikes still out)
                p.awakeRespawn();
                continue;
            }
            thornsKill(p);
            p.thornT = 0;
        }
    for (const p of players)
        if (p.alive && p.thornT > 0 && p.thornsAtScoreLine()) {
            if (p.thornFree || p.awakeT > 0) { // (a skill, or Awakened: the goal does not cost your life, only the spikes: +1 for your team and nothing for theirs)
                p.setThorns(false);
                thornsFree = p.team;
            } else {
                thornsKill(p);
                p.thornT = 0;
                thornsBonus = p.team;
            }
        }
}
