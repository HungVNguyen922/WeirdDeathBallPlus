// PHYSICS - SINGULARITY: a placed black hole, or (cast with WEIGHT held) a white hole that pushes. Never draws (see render/singularity.js).
// Load order: after statics.js and player-casts.js, before game/rules.js.
//
// A STATIC of type 'singularity' (statics.js), so it is saved, rolled back and cleared at round end. One per player: casting again moves it (and re-picks black / white).
// An Echo copy keeps its own, so with Echo a player can have two.
// SHOTS (balls and projectiles) are SWERVED: their flight is turned toward the hole (black) or away from it (white) and their speed is left exactly as it was, so they trace an arc through the field.
// The turn is per distance travelled, not per second: a fast shot and a slow one follow the same curve. Only the sideways part of the field acts, so a shot aimed dead at the centre goes straight.
// Players (the caster included) only get a mild nudge. Affects everyone's shots.
function placeSingularity(p, white, echo) {
    return placeStatic('singularity', p, p.x, p.y, { white, echo });
}
function singularityPull(s, b) { // one tick of one hole acting on one moving body
    const dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy);
    if (d >= SINGULARITY_R || d < 1e-6)
        return;
    const near = (1 - (d / SINGULARITY_R) ** 2) * Math.min(1, d / SINGULARITY_CORE), dir = s.white ? -1 : 1; // near: 0 at the rim, fading out again inside the core
    if (b.gCharge !== undefined || b.capT === undefined && b.type === undefined) { // a player or a Split copy
        const a = SINGULARITY_PLAYER_PULL * near * dir * DT;
        b.vx += dx / d * a;
        b.vy += dy / d * a;
        return;
    }
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 1)
        return;
    const side = (b.vx * dy - b.vy * dx) / (sp * d); // sine of the angle from where it is heading to where the centre is
    const turn = SINGULARITY_BEND * sp * DT * near * side * dir, c = Math.cos(turn), n = Math.sin(turn), vx = b.vx;
    b.vx = vx * c - b.vy * n;
    b.vy = vx * n + b.vy * c;
    if (b.sp > 0) // a boomerang rebuilds its velocity from its heading and speed every tick
        b.ang = Math.atan2(b.vy, b.vx);
}
STATIC_TYPES.singularity = {
    max: 1, life: SINGULARITY_LIFE, fx: 0.4,
    step(s, bodies) {
        for (const b of bodies)
            singularityPull(s, b);
        for (const p of players) // Split copies move on their own too
            if (p.alive && p.clones)
                for (const c of p.clones)
                    singularityPull(s, c);
    },
};
