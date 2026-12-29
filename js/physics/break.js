// PHYSICS - BREAK: an instant circle around the caster. Never draws (see render/singularity.js). Load after builder.js, mines.js, portals.js and paint.js.
//
// Every ENEMY rope that passes through the circle (tether or hook in flight) is cut, and that player cannot grapple for BREAK_JAM s.
// Every placed structure the circle touches is destroyed, whoever owns it (BREAK_OWN = false spares your own team's): accelerator nodes, paint walls, singularities,
// builder blocks, portals, plinko pegs, mines, decoys, warp markers and stuck arrows.
function breakBlast(p) {
    const x = p.x, y = p.y, R = BREAK_R;
    const near = (ax, ay, pad = 0) => Math.hypot(ax - x, ay - y) <= R + pad;
    const hit = team => BREAK_OWN || team !== p.team;
    p.breakFx = { t: BREAK_FX, x, y };
    for (const q of players) {
        if (q.team === p.team || !q.alive)
            continue;
        const e = ropeEnd(q);
        if (!e || distToSeg(x, y, q.x, q.y, e.x, e.y) > R)
            continue;
        q.rope = q.pending = q.ropeBase = q.tball = null; // (cleared directly: a cut rope gives no release flick)
        q.onBall = false;
        q.tp = -1;
        q.driveT = q.stretchT = 0;
        q.kickReq = false;
        q.gJam = BREAK_JAM;
        q.gBurst = GRAPPLE_BURST_T;
    }
    for (let i = statics.length - 1; i >= 0; i--) {
        const s = statics[i];
        if (hit(s.team) && (s.pts ? s.pts.some(([ax, ay]) => near(ax, ay)) : near(s.x, s.y)))
            statics.splice(i, 1);
    }
    for (let i = pegs.length - 1; i >= 0; i--)
        if (hit(pegs[i].team) && near(pegs[i].x, pegs[i].y, pegs[i].r))
            pegs.splice(i, 1);
    for (let i = portals.length - 1; i >= 0; i--)
        if (hit(portals[i].team) && near(portals[i].x, portals[i].y, PORTAL_R))
            portals.splice(i, 1);
    for (let i = mines.length - 1; i >= 0; i--)
        if (hit(mines[i].team) && near(mines[i].x, mineY(mines[i])))
            mines.splice(i, 1);
    for (const b of projectiles.slice()) {
        if (!hit(b.team))
            continue;
        if (b.type === 'block' && bkCircle(b, x, y, R))
            removeBlock(b);
        else if (b.type === 'arrow' && b.stuck && distToSeg(x, y, b.x - Math.cos(b.ang) * ARROW_LEN, b.y - Math.sin(b.ang) * ARROW_LEN, b.x, b.y) <= R)
            projectiles.splice(projectiles.indexOf(b), 1);
    }
    rebuildStuck();
    for (const d of decoys.slice())
        if (!d.swarm && hit(d.team) && near(d.x, d.y, d.r))
            removeDecoy(d);
    for (const q of players)
        for (const k of ['warp', 'warpE'])
            if (q[k] && hit(q.team) && near(q[k].x, q[k].y))
                q[k] = null;
}
