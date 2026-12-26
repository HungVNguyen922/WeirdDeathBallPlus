// PHYSICS - katana skill-tree effects (The Ascent / Ascend). Loaded AFTER katana.js: it replaces katanaFire (a later declaration of a global function wins) with a version that reads the caster's perks.
// perkFx(p) keys (all absent = the plain special): katW (the full charge's line is this much wider), katRange (a poke reaches this much further), katPush (the shove is this much stronger),
// katFar (0..1: how much of the push lost with distance is given back; 1 = none lost), katCut (share of ORIGINAL size a full-charge hit takes, on top of KATANA_SHRINK), katKillAll (a full-charge hit kills).
// The proximity push (katanaFall, from katana.js) is used as it is; a longer poke stretches its distance.
function katanaDims(p) {
    const fx = perkFx(p);
    return { range: KATANA_RANGE * (1 + (fx.katRange || 0)), fw: KATANA_FULL_W * (1 + (fx.katW || 0)), push: 1 + (fx.katPush || 0), far: Math.max(0, Math.min(1, fx.katFar || 0)), shrink: KATANA_SHRINK + (fx.katCut || 0), kill: !!fx.katKillAll, reach: 1 + (fx.katRange || 0) };
}
// The proximity falloff of the push (1 right next to you, less further out), as katana.js has it, with the perks: the distance counts as shorter by the poke's reach, and `far` of what is lost is given back.
function katanaPushScale(D, dist) {
    const f = typeof katanaFall === 'function' ? katanaFall(dist / D.reach) : 1;
    return D.push * (f + (1 - f) * D.far);
}
function katanaKillBody(q, body) { // the same death as katanaCutOrKill's
    if (body === q) {
        q.alive = false;
        q.rope = null;
        q.pending = null;
        q.onBall = false;
    } else
        q.clones.splice(q.clones.indexOf(body), 1);
    return true;
}
// A full-charge cut on one body of the victim q: killed if the caster has Cull, or it is already as small as it gets (KATANA_KILL), else it shrinks by the caster's share of the original size.
function katanaPerkCut(p, q, body, D) {
    if (D.kill)
        return katanaKillBody(q, body);
    if (D.shrink <= KATANA_SHRINK + 1e-9)
        return katanaCutOrKill(q, body); // (no perks: exactly the old cut)
    if (KATANA_KILL === 'always' || (KATANA_KILL === 'min' && body.s <= SPLIT_MIN_S + 1e-9))
        return katanaKillBody(q, body);
    const s = Math.max(SPLIT_MIN_S, body.s - D.shrink);
    if (s >= body.s - 1e-9)
        return false;
    const old = body.r;
    body.s = s;
    body.r = splitR(s);
    if (body === q) {
        q.cut = true;
        if (q.ground)
            q.y += old - q.r;
    }
    return true;
}
// The cut itself (as katana.js's, with the perks): everything within the blade's width of the segment (ox, oy) -> + (ux, uy) * len. Nothing happens in the AI's planning copies.
function katanaFire(p, ox, oy, ux, uy, full, pow) {
    if (p.sim)
        return;
    const D = katanaDims(p), len = full ? KATANA_GLOBAL : D.range, ex = ox + ux * len, ey = oy + uy * len;
    const hw = full ? D.fw : KATANA_W, touches = (x, y, r) => distToSeg(x, y, ox, oy, ex, ey) < r + hw;
    const hits = [];
    const push = (b, v, cancel) => { // a shove along the blade, weaker the further from you the body is (and stronger with the perks): the part of the speed going against it is cancelled first (by `cancel`)
        const f = katanaPushScale(D, Math.hypot(b.x - ox, b.y - oy)), vn = b.vx * ux + b.vy * uy;
        if (vn < 0) { b.vx -= vn * ux * cancel * Math.min(1, f); b.vy -= vn * uy * cancel * Math.min(1, f); }
        b.vx += ux * v * f;
        b.vy += uy * v * f;
    };
    const bv = katanaLerp(KATANA_BALL_V_MIN, KATANA_BALL_V_MAX, pow), pv = katanaLerp(KATANA_PLAYER_V_MIN, KATANA_PLAYER_V_MAX, pow);
    if (touches(ball.x, ball.y, ball.r)) {
        push(ball, bv, pow);
        liftBallCap(ball, Math.hypot(ball.vx, ball.vy));
        ball.pull = { t: MARIONETTE_FX, ux, uy, col: p.color };
        hits.push({ x: ball.x, y: ball.y, r: ball.r });
    }
    for (const d of decoys)
        if (d.team !== p.team && touches(d.x, d.y, d.r)) {
            push(d, bv, pow);
            hits.push({ x: d.x, y: d.y, r: d.r });
        }
    for (const q of players) {
        if (q === p || !q.alive)
            continue;
        const safe = q.awakeT > 0 || q.invT > 0; // (Awakened and a fresh respawn: nothing touches you)
        if (touches(q.x, q.y, q.r) && !safe) {
            push(q, pv, 0);
            if (full)
                katanaPerkCut(p, q, q, D);
            hits.push({ x: q.x, y: q.y, r: q.r });
        }
        if (q.clones && !safe)
            for (const c of q.clones.slice())
                if (touches(c.x, c.y, c.r)) {
                    push(c, pv, 0);
                    if (full)
                        katanaPerkCut(p, q, c, D);
                    hits.push({ x: c.x, y: c.y, r: c.r });
                }
    }
    p.katFx = { t: full ? KATANA_FULL_FX : KATANA_FX, t0: full ? KATANA_FULL_FX : KATANA_FX, ox, oy, ux, uy, len, full, pow, hits, hw };
}
