// How the specials touch minions and bosses. Loads after dungeon-bosses.js. Bosses take the damage but are never pushed or dazed.
function dgDamage(m, n, sx, sy) { // (sx, sy): where it came from, for weak spots
    if (m.shield || m.spT > 0 || m.hp <= 0)
        return;
    const weak = DG_BOSS[m.type]?.weak, len = Math.hypot(sx - m.x, sy - m.y) || 1;
    if (weak && !weak((sx - m.x) / len, (sy - m.y) / len))
        return;
    m.hp -= n; m.spT = m.boss ? 0.5 : 0.35; m.flash = 0.25;
    dgBurst(m.x, m.y, '#fff', 14);
    if (m.hp <= 0)
        dgKill(m);
}
function dgShove(m, sx, sy, v, daze = 0.5) {
    if (m.boss || m.type === 'turret')
        return;
    const a = Math.atan2(m.y - sy, m.x - sx);
    m.kx = Math.cos(a) * v; m.ky = Math.sin(a) * v; m.daze = daze; m.st = 'idle'; m.warn = false;
}
function dgArea(x, y, R, n) { // a blast: hurts, throws and wipes pellets
    if (!dungeonOn())
        return;
    for (const m of [...dungeon.minions])
        if (Math.hypot(m.x - x, m.y - y) < R + m.r) { dgShove(m, x, y, 520); dgDamage(m, n, x, y); }
    dungeon.shots = dungeon.shots.filter(s => Math.hypot(s.x - x, s.y - y) > R);
}
function dgSegDist(x, y, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}
function dgSpecialHits(m) { // every step, for every enemy
    m.spT = (m.spT || 0) - DT;
    if (m.daze > 0) {
        m.daze -= DT;
        m.vx = m.kx; m.vy = m.ky; m.kx *= 0.94; m.ky *= 0.94;
    }
    const touch = (o, r = o.r || 6) => Math.hypot(o.x - m.x, o.y - m.y) < m.r + r;
    for (const b of [...decoys, ...projectiles]) { // decoys, arrows, boomerangs, blocks
        if (b.dead || b.stuck || !touch(b))
            continue;
        const sp = Math.hypot(b.vx, b.vy);
        if (sp >= (b.type === 'arrow' || b.type === 'boomerang' ? 250 : DG_HIT_V)) {
            dgDamage(m, 1, b.x, b.y);
            dgShove(m, b.x, b.y, 260, 0.3);
            b.vx *= -0.5; b.vy *= -0.5;
        }
    }
    for (const q of pegs) // Plinko pegs are bumpers
        if (touch(q)) dgShove(m, q.x, q.y, 260, 0.25);
    for (const s of lightning.strikes)
        if (s.id !== m.zap && Math.abs(m.x - s.x) < s.w / 2 + m.r) { m.zap = s.id; dgDamage(m, s.full ? 3 : 1, m.x, s.up ? m.y + 1 : m.y - 1); dgShove(m, m.x, m.y - 1, 200, 1); }
    for (const p of players) {
        if (!p.alive || p.dgOut)
            continue;
        const near = touch(p, p.r + 6);
        if (near && (p.thornT > 0 || p.awakeT > 0)) { dgDamage(m, 1, p.x, p.y); dgShove(m, p.x, p.y, 420); p.invT = Math.max(p.invT, 0.2); }
        else if (near && p.dashT > DASH_FX - 0.25) { dgShove(m, p.x, p.y, 480, 0.7); p.invT = Math.max(p.invT, 0.2); } // dash / hopper barge through
        for (const c of p.casts) {
            if (c.type === 'bat' && !c.charging) {
                const off = Math.atan2(m.y - p.y, m.x - p.x) - c.ang;
                if (Math.hypot(m.x - p.x, m.y - p.y) < BAT_REACH + m.r && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < BAT_ARC / 2) {
                    dgShove(m, p.x, p.y, 650, 0.8);
                    if (m.boss) dgDamage(m, 1, p.x, p.y);
                }
                dungeon.shots = dungeon.shots.filter(s => Math.hypot(s.x - p.x, s.y - p.y) > BAT_REACH); // the bat swats pellets
            }
            if (c.type === 'barbwire' && p.rope && dgSegDist(m.x, m.y, p.x, p.y, p.rope.x, p.rope.y) < m.r + 6)
                dgDamage(m, 1, (p.x + p.rope.x) / 2, (p.y + p.rope.y) / 2);
        }
    }
}
{ // the one-off specials: run the normal effect, then apply it to the enemies too
    const explode = Player.prototype.explode, mines_ = detonateMines, paint = paintBlast, katana = katanaFire;
    Player.prototype.explode = function (...a) { const r = explode.apply(this, a); if (!this.sim) dgArea(this.x, this.y, EXPLODE_R, 2); return r; };
    detonateMines = function (p, sel = null) {
        const set = mines.filter(q => q.owner === p && (!sel || sel.includes(q))).map(q => [q.x, mineY(q), q.n]);
        const r = mines_(p, sel);
        for (const [x, y, n] of set) dgArea(x, y, MINE_R, Math.min(4, 1 + n));
        return r;
    };
    paintBlast = function (owner, x, y, power = 1, size = 1) { paint(owner, x, y, power, size); dgArea(x, y, PAINT_BLAST_R * size, 1); };
    katanaFire = function (p, ox, oy, ux, uy, full, pow) {
        katana(p, ox, oy, ux, uy, full, pow);
        if (!dungeonOn() || p.sim) return;
        const D = katanaDims(p);
        for (const m of [...dungeon.minions])
            if (dgSegDist(m.x, m.y, ox, oy, ox + ux * D.range, oy + uy * D.range) < m.r + D.fw / 2) { dgDamage(m, full ? 3 : 1, ox, oy); dgShove(m, ox, oy, 350); }
    };
}
