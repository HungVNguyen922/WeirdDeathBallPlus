// GAME - dungeon-enemies.js: the minions of the DUNGEON mode (game/dungeon.js). They do not swing the ball: they use plain RPG attack patterns (bolts, charges, blasts, orbiting orbs, pellet rings)
// that STUN (no grapple / special for a moment) or KILL (a life from the shared pool). Only the death ball hurts them: a hit at DG_HIT_V or faster costs 1 HP.
// The boss slot holds a placeholder "Warden" in this build (50 HP: a ball hit -1, a goal -2); the five animal bosses replace it later.

const DG_HIT_V = 260;      // the ball has to be this fast (u/s) to hurt an enemy
const DG_HIT_GAP = 0.35;   // seconds an enemy cannot be hurt again after a hit
const DG_STUN_T = 1.2, DG_STUN_SAFE = 2.4; // a stun, and the time after it that minions cannot stun you again
const DG_TYPES = {
    slime:   { name: 'SLIME',   r: 14, hp: 2, col: '#7be37b', tier: 1 },
    archer:  { name: 'ARCHER',  r: 13, hp: 2, col: '#ffd166', tier: 1 },
    boar:    { name: 'BOAR',    r: 17, hp: 3, col: '#c98a5a', tier: 2 },
    spinner: { name: 'SPINNER', r: 16, hp: 4, col: '#b388ff', tier: 2 },
    bomber:  { name: 'BOMBER',  r: 14, hp: 2, col: '#ff8a65', tier: 3 },
    turret:  { name: 'TURRET',  r: 18, hp: 5, col: '#90a4ae', tier: 3 },
    warden:  { name: 'WARDEN',  r: 64, hp: 50, col: '#e0b84a', tier: 9, boss: true },
};

function dgSpawnEnemies(cell, { add = 0, max = 8, tierUp = 0 } = {}) {
    const d = dungeon, list = d.minions;
    if (cell.kind === 'boss') {
        d.beams = [];
        list.push(dgMake(dgPick(Object.keys(DG_BOSS)), W / 2, 220)); // a random animal
        return;
    }
    const depth = cell.depth, tier = Math.min(3, (depth >= 5 ? 3 : depth >= 3 ? 2 : 1) + tierUp);
    const pool = Object.keys(DG_TYPES).filter(k => !DG_TYPES[k].boss && DG_TYPES[k].tier <= tier);
    const n = Math.max(1, Math.min(max, Math.min(6, 2 + Math.floor(depth / 2) + (dgRand() < 0.5 ? 1 : 0)) + add));
    for (let i = 0, tries = 0; i < n && tries < 80; tries++) {
        const type = dgPick(pool), T = DG_TYPES[type];
        let x = 80 + dgRand() * (W - 160), y = 60 + dgRand() * (FLOOR_Y * 0.6);
        if (type === 'turret') { // turrets sit on the ceiling or a side wall
            if (dgRand() < 0.5) { y = 30; } else { x = dgRand() < 0.5 ? 30 : W - 30; y = 80 + dgRand() * 300; }
        }
        if (list.some(m => Math.hypot(m.x - x, m.y - y) < m.r + T.r + 50))
            continue;
        const near = d.entry === 'L' ? x < 260 : d.entry === 'R' ? x > W - 260 : d.entry === 'U' ? y < 200 : y > FLOOR_Y - 200;
        if (near && type !== 'turret')
            continue; // not on top of the door they came in by
        list.push(dgMake(type, x, y));
        i++;
    }
}
function dgMake(type, x, y) {
    const T = DG_TYPES[type];
    return { type, x, y, vx: 0, vy: 0, r: T.r, hp: T.hp, hpMax: T.hp, col: T.col, boss: !!T.boss, t: dgRand() * 2, hitT: 0, flash: 0, st: 'idle', stT: 0, cd: 1 + dgRand() * 1.5, aim: 0, dx: 0, dy: 0, shield: false };
}
const dgTarget = m => {
    let best = null, bd = 1e9;
    for (const p of players)
        if (p.alive && !p.dgOut && !smokeClouds(p).length) { // smoke: they lose sight of you
            const dd = Math.hypot(p.x - m.x, p.y - m.y);
            if (dd < bd) { bd = dd; best = p; }
        }
    return best;
};
function dgHurt(p, kind) { // a minion's attack reaches a player
    if (!p.alive || p.dgOut || p.invT > 0)
        return false;
    if (kind === 'stun') {
        if (p.dgSafeT > 0)
            return false;
        p.stunT = Math.max(p.stunT, DG_STUN_T);
        p.dgSafeT = DG_STUN_SAFE;
        p.rope = null;
        p.pending = null;
        dgBurst(p.x, p.y, '#ffd166', 12);
        return true;
    }
    if (p.awakeT > 0)
        return false;
    p.alive = false;
    p.rope = null;
    p.onBall = false;
    return true;
}
function dgShot(x, y, ang, v, kind, r = 6, life = 5) { dungeon.shots.push({ x, y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, kind, r, life }); }
function dgSteer(m, tx, ty, speed, k = 3) { // ease the velocity toward a speed in a direction
    const a = Math.atan2(ty - m.y, tx - m.x);
    m.vx += (Math.cos(a) * speed - m.vx) * Math.min(1, k * DT);
    m.vy += (Math.sin(a) * speed - m.vy) * Math.min(1, k * DT);
}
const dgOrbs = m => (m.type === 'spinner' ? [0, 1, 2].map(k => { const a = m.t * 2.2 + k * Math.PI * 2 / 3; return { x: m.x + Math.cos(a) * 52, y: m.y + Math.sin(a) * 52, r: 8 }; }) : []);

function dgMinionAI(m, tg) {
    const dt = DT;
    if (m.type === 'slime') {
        if (tg) dgSteer(m, tg.x, tg.y, 70, 2);
        if ((m.cd -= dt) <= 0 && tg) { m.cd = 1.6; const a = Math.atan2(tg.y - m.y, tg.x - m.x); m.vx += Math.cos(a) * 170; m.vy += Math.sin(a) * 170; }
    } else if (m.type === 'archer') {
        if (tg) {
            const dd = Math.hypot(tg.x - m.x, tg.y - m.y), a = Math.atan2(tg.y - m.y, tg.x - m.x), sp = dd < 220 ? -90 : dd > 330 ? 80 : 0;
            m.vx += (Math.cos(a) * sp + Math.cos(a + 1.57) * 40 * Math.sin(m.t) - m.vx) * Math.min(1, 2 * dt);
            m.vy += (Math.sin(a) * sp + Math.sin(a + 1.57) * 40 * Math.sin(m.t) - m.vy) * Math.min(1, 2 * dt);
            m.aim = a;
        }
        m.cd -= dt;
        m.warn = m.cd < 0.5 && m.cd > 0;
        if (m.cd <= 0) { dgShot(m.x, m.y, m.aim, 300, 'stun'); m.cd = 2.3 + dgRand(); }
    } else if (m.type === 'boar') {
        m.stT -= dt;
        if (m.st === 'idle') {
            if (tg) dgSteer(m, tg.x, tg.y, 55, 2);
            if ((m.cd -= dt) <= 0 && tg) { m.st = 'wind'; m.stT = 0.8; m.vx = m.vy = 0; m.aim = Math.atan2(tg.y - m.y, tg.x - m.x); }
        } else if (m.st === 'wind') {
            m.vx = m.vy = 0;
            if (m.stT <= 0) { m.st = 'charge'; m.stT = 0.7; m.vx = Math.cos(m.aim) * 520; m.vy = Math.sin(m.aim) * 520; }
        } else if (m.st === 'charge') {
            if (m.stT <= 0 || m.hitWall) { m.st = 'rest'; m.stT = 1.1; m.vx *= 0.1; m.vy *= 0.1; }
        } else if (m.stT <= 0) { m.st = 'idle'; m.cd = 1.4; }
    } else if (m.type === 'spinner') {
        if (tg) dgSteer(m, tg.x, tg.y, 45, 1.5);
    } else if (m.type === 'bomber') {
        m.vx += (Math.cos(m.t * 0.8) * 60 + (tg ? Math.sign(tg.x - m.x) * 40 : 0) - m.vx) * Math.min(1, 2 * dt);
        m.vy += ((110 + 30 * Math.sin(m.t * 1.3)) - m.y) * 1.5 * dt - m.vy * 2 * dt;
        if ((m.cd -= dt) <= 0) {
            m.cd = 2.6;
            const ps = players.filter(p => p.alive && !p.dgOut).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y)).slice(0, 2);
            for (const p of ps) dungeon.blasts.push({ x: p.x, y: p.y, r: 48, t: 0, warn: 1.0, life: 0.25 });
        }
    } else if (m.type === 'turret') {
        m.vx = m.vy = 0;
        if ((m.cd -= dt) <= 0) {
            m.cd = 2.6;
            m.volley = (m.volley || 0) + 1;
            const off = (m.volley % 2) * Math.PI / 8;
            for (let i = 0; i < 8; i++) dgShot(m.x, m.y, off + i * Math.PI / 4, 170, 'stun');
        }
    } else if (m.type === 'warden') {
        dgWardenAI(m, tg);
    }
}
function dgWardenAI(m, tg) { // the placeholder boss: drifts, fires pellet rings, charges (shielded while it winds up)
    m.stT -= DT;
    m.shield = m.st === 'wind';
    if (m.st === 'idle') {
        if (tg) dgSteer(m, tg.x, tg.y, 60, 1.5);
        if ((m.cd -= DT) <= 0) {
            m.volley = (m.volley || 0) + 1;
            if (m.volley % 3 === 0 && tg) { m.st = 'wind'; m.stT = 1.0; m.vx = m.vy = 0; m.aim = Math.atan2(tg.y - m.y, tg.x - m.x); }
            else { const off = dgRand() * 6; for (let i = 0; i < 14; i++) dgShot(m.x, m.y, off + i * Math.PI * 2 / 14, 190, 'stun', 7); m.cd = 2.2; }
        }
    } else if (m.st === 'wind') {
        m.vx = m.vy = 0;
        if (m.stT <= 0) { m.st = 'charge'; m.stT = 0.8; m.vx = Math.cos(m.aim) * 480; m.vy = Math.sin(m.aim) * 480; }
    } else if (m.st === 'charge') {
        if (m.stT <= 0 || m.hitWall) { m.st = 'rest'; m.stT = 1.2; m.vx *= 0.1; m.vy *= 0.1; }
    } else if (m.stT <= 0) { m.st = 'idle'; m.cd = 1.5; }
}
function dgBossGoal() { // a goal on the boss: -2 HP, the ball goes back up
    const d = dungeon, m = d.minions.find(q => q.boss);
    if (m && !m.shield && !(m.lock > 0) && !(m.goalT > 0)) {
        m.hp -= 2;
        m.flash = 0.4;
        m.goalT = 1.5;
        dgBurst(m.x, m.y, '#ffd54a', 60);
    }
    ball.x = W / 2; ball.y = 150; ball.vx = ball.vy = 0;
    if (m && m.hp <= 0)
        dgKill(m);
}
function dgKill(m) {
    const d = dungeon, i = d.minions.indexOf(m);
    if (i >= 0) d.minions.splice(i, 1);
    d.kills++;
    dgBurst(m.x, m.y, m.col, m.r * 1.6);
    if (m.boss)
        dgClearRoom('boss');
}

function dgEnemiesStep() {
    const d = dungeon;
    for (const m of [...d.minions]) {
        m.t += DT;
        m.hitT -= DT;
        m.flash -= DT;
        if (m.goalT !== undefined) m.goalT -= DT;
        const tg = dgTarget(m);
        m.hitWall = false;
        if (!(m.daze > 0))
            (DG_BOSS[m.type] ? dgBossAI : dgMinionAI)(m, tg);
        if (m.haste && m.cd > 0 && !(m.daze > 0))
            m.cd -= DT * m.haste; // sigils: they attack more often
        dgSpecialHits(m);
        if (m.hp <= 0)
            continue;
        m.x += m.vx * DT;
        m.y += m.vy * DT;
        const x0 = m.r + 4, x1 = W - m.r - 4, y0 = m.r + 4, y1 = FLOOR_Y - m.r - 4;
        if (m.type !== 'turret') {
            if (m.x < x0) { m.x = x0; m.vx = Math.abs(m.vx) * 0.3; m.hitWall = true; }
            if (m.x > x1) { m.x = x1; m.vx = -Math.abs(m.vx) * 0.3; m.hitWall = true; }
            if (m.y < y0) { m.y = y0; m.vy = Math.abs(m.vy) * 0.3; m.hitWall = true; }
            if (m.y > y1) { m.y = y1; m.vy = -Math.abs(m.vy) * 0.3; m.hitWall = true; }
        }
        // the ball: it bounces off every enemy, and hurts one when it is fast enough
        const dx = ball.x - m.x, dy = ball.y - m.y, dist = Math.hypot(dx, dy) || 1, rr = ball.r + m.r;
        if (dist < rr) {
            const nx = dx / dist, ny = dy / dist, vn = (ball.vx - m.vx) * nx + (ball.vy - m.vy) * ny, sp = Math.hypot(ball.vx, ball.vy);
            ball.x = m.x + nx * rr;
            ball.y = m.y + ny * rr;
            if (vn < 0) {
                ball.vx -= 1.8 * vn * nx;
                ball.vy -= 1.8 * vn * ny;
                if (!m.shield && (!DG_BOSS[m.type]?.weak || DG_BOSS[m.type].weak(nx, ny)) && sp >= DG_HIT_V && m.hitT <= 0) {
                    m.hp -= 1;
                    m.hitT = m.boss ? 0.5 : DG_HIT_GAP;
                    m.flash = 0.25;
                    if (!m.boss) { m.vx -= nx * 220; m.vy -= ny * 220; }
                    dgBurst(m.x + nx * m.r, m.y + ny * m.r, '#fff', 12);
                    if (m.hp <= 0) { dgKill(m); continue; }
                }
            }
        }
        // what the enemy does to players
        for (const p of players) {
            if (!p.alive || p.dgOut)
                continue;
            const hit = Math.hypot(p.x - m.x, p.y - m.y) < p.r + m.r;
            if (hit) {
                if ((m.type === 'boar' || m.boss) && m.st === 'charge')
                    dgHurt(p, 'kill');
                else if (m.type === 'slime' || m.boss || m.type === 'boar') {
                    if (dgHurt(p, 'stun')) { const a = Math.atan2(p.y - m.y, p.x - m.x); p.vx += Math.cos(a) * 220; p.vy += Math.sin(a) * 220; }
                }
            }
            for (const o of dgOrbs(m))
                if (Math.hypot(p.x - o.x, p.y - o.y) < p.r + o.r)
                    dgHurt(p, 'stun');
        }
    }
    for (let i = d.shots.length - 1; i >= 0; i--) { // pellets and bolts
        const s = d.shots[i];
        s.x += s.vx * DT;
        s.y += s.vy * DT;
        s.life -= DT;
        let gone = s.life <= 0 || s.x < -10 || s.x > W + 10 || s.y < -10 || s.y > FLOOR_Y + 10;
        for (const p of players)
            if (!gone && p.alive && !p.dgOut && Math.hypot(p.x - s.x, p.y - s.y) < p.r + s.r && dgHurt(p, s.kind))
                gone = true;
        if (gone)
            d.shots.splice(i, 1);
    }
    for (let i = d.blasts.length - 1; i >= 0; i--) { // blast circles: a warning ring first, then the burst kills what is inside
        const b = d.blasts[i];
        b.t += DT;
        if (b.t >= b.warn && !b.fired) {
            b.fired = true;
            for (const p of players)
                if (p.alive && !p.dgOut && Math.hypot(p.x - b.x, p.y - b.y) < b.r + p.r)
                    dgHurt(p, 'kill');
        }
        if (b.t >= b.warn + b.life)
            d.blasts.splice(i, 1);
    }
}
