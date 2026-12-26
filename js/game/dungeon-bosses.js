// The five animal bosses. 50 HP, ball -1, goal -2. About 4.5 player lengths across. Each cycles through its own three moves.
const dgRing_ = (m, n, v, off, gap = 0) => { for (let i = gap; i < n; i++) dgShot(m.x, m.y, off + i * Math.PI * 2 / n, v, 'stun', 7); };
const dgBeam = (x, y, ang, warn = 1) => dungeon.beams.push({ x, y, ang, warn, on: 0.35 }); // a laser line through (x, y)
function dgCharge(m, tg, speed, wind = 0.7, flat = false) { // telegraphed ram: contact while charging kills
    m.aim = flat ? (tg.x > m.x ? 0 : Math.PI) : Math.atan2(tg.y - m.y, tg.x - m.x);
    m.st = 'wind'; m.stT = wind; m.speed = speed; m.vx = m.vy = 0;
}
const DG_BOSS = {
    shark: { name: 'SHARK', col: '#7f9bb3', moves: [
        (m, tg) => { m.dashes = 2; dgCharge(m, tg, 620); },                                   // triple lunge
        (m, tg) => { const a = Math.atan2(tg.y - m.y, tg.x - m.x); for (let i = -4; i <= 4; i++) dgShot(m.x, m.y, a + i * 0.18, 260, 'stun', 6); }, // tooth fan
        (m, tg) => { m.x = tg.x; m.y = FLOOR_Y - m.r - 4; dgCharge(m, { x: tg.x, y: 0 }, 700, 1); }, // breach from below
    ] },
    squid: { name: 'SQUID', col: '#c873d8', moves: [
        m => { m.spiral = 2.2; },                                                             // ink spiral
        m => { const o = dgRand() * 0.8; for (let i = 0; i < 4; i++) dgBeam(m.x, m.y, o + i * Math.PI / 4, 1.1); }, // tentacle star
        m => { m.guard = 2.5; m.vx = (dgRand() < 0.5 ? -1 : 1) * 320; m.vy = -200; dgRing_(m, 16, 150, 0); }, // ink cloud: untouchable jet
    ] },
    whale: { name: 'SPACE WHALE', col: '#4a68c8', weak: (nx, ny) => ny < -0.3, hint: 'BLOWHOLE ONLY (TOP)', moves: [
        m => { const o = 60 + dgRand() * 100; for (let x = o; x < W; x += 190) dgBeam(x, 0, Math.PI / 2, 1.2); },  // spout columns
        () => { for (let i = 0; i < 16; i++) dgShot(30 + i * 60 + dgRand() * 25, 12, Math.PI / 2, 120 + dgRand() * 110, 'stun', 8); }, // meteor rain
        (m, tg) => dgCharge(m, tg, 430, 1.1),                                                 // body slam
    ] },
    crab: { name: 'CRAB', col: '#e0663f', weak: (nx, ny) => ny > -0.5, hint: 'SHELL: HIT SIDES OR BELLY', moves: [
        (m, tg) => { m.dashes = 1; dgCharge(m, tg, 560, 0.6, true); },                         // scuttle
        (m, tg) => { dgBeam(tg.x, tg.y, 0); dgBeam(tg.x, tg.y, Math.PI / 2); dgBeam(tg.x, tg.y, Math.PI / 4, 1.7); dgBeam(tg.x, tg.y, -Math.PI / 4, 1.7); }, // claw cross, then X
        m => { m.lock = 4; dgRing_(m, 12, 180, dgRand()); },                                   // blocks the goal
    ] },
    seal: { name: 'SEAL', col: '#b9b2a8', moves: [
        m => { for (let i = -2; i <= 2; i++) { dgShot(m.x, m.y - m.r, -Math.PI / 2 + i * 0.35, 420, 'stun', 14, 4); dungeon.shots.at(-1).g = 620; } }, // juggled balls
        (m, tg) => { m.y = FLOOR_Y - m.r - 4; m.dashes = 1; dgCharge(m, tg, 600, 0.8, true); }, // belly slide
        m => { const gap = 3; dgRing_(m, 22, 170, dgRand() * 6, gap); m.guard = 1.2; },        // bark ring with a gap
    ] },
};
for (const k in DG_BOSS)
    DG_TYPES[k] = { name: DG_BOSS[k].name, r: 70, hp: 50, col: DG_BOSS[k].col, tier: 9, boss: true };

function dgBossAI(m, tg) {
    const d = dungeon, rage = m.hp <= 20 ? 1.4 : 1;
    m.stT -= DT; m.guard = (m.guard || 0) - DT; m.lock = (m.lock || 0) - DT;
    m.shield = m.guard > 0;
    for (const s of d.shots)
        if (s.g) s.vy += s.g * DT;
    for (const b of d.beams) {
        if (b.warn > 0) { b.warn -= DT; continue; }
        b.on -= DT;
        for (const p of players)
            if (Math.abs((p.x - b.x) * Math.sin(b.ang) - (p.y - b.y) * Math.cos(b.ang)) < p.r + 7) dgHurt(p, 'kill');
    }
    d.beams = d.beams.filter(b => b.on > 0);
    if (m.spiral > 0) {
        m.spiral -= DT;
        if ((m.tick = (m.tick || 0) - DT) <= 0) { m.tick = 0.09; m.ang = (m.ang || 0) + 0.42; for (let i = 0; i < 3; i++) dgShot(m.x, m.y, m.ang + i * 2.094, 170, 'stun', 6); }
    }
    if (m.st === 'wind') {
        m.vx = m.vy = 0;
        if (m.stT <= 0) { m.st = 'charge'; m.stT = 0.7; m.vx = Math.cos(m.aim) * m.speed * rage; m.vy = Math.sin(m.aim) * m.speed * rage; }
    } else if (m.st === 'charge') {
        if (m.stT <= 0 || m.hitWall) {
            if (m.dashes > 0 && tg) { m.dashes--; dgCharge(m, tg, m.speed, 0.4, m.type !== 'shark'); }
            else { m.st = 'idle'; m.vx *= 0.1; m.vy *= 0.1; m.cd = 2; }
        }
    } else {
        if (tg) dgSteer(m, tg.x, Math.min(tg.y - 140, 300), 80 * rage, 1.5);
        if (tg && !(m.spiral > 0) && (m.cd -= DT * rage) <= 0) {
            m.cd = 2.6;
            m.move = ((m.move ?? Math.floor(dgRand() * 3)) + 1) % 3;
            DG_BOSS[m.type].moves[m.move](m, tg);
        }
    }
}
function dgDrawBoss(m) { // features on top of the round body, lasers and the warnings
    const B = DG_BOSS[m.type], r = m.r;
    for (const b of dungeon.beams) {
        cx.strokeStyle = b.warn > 0 ? 'rgba(255,80,80,.35)' : '#fff'; cx.lineWidth = b.warn > 0 ? 3 : 14;
        const ux = Math.cos(b.ang) * 1500, uy = Math.sin(b.ang) * 1500;
        cx.beginPath(); cx.moveTo(b.x - ux, b.y - uy); cx.lineTo(b.x + ux, b.y + uy); cx.stroke();
    }
    const tri = (...p) => { cx.beginPath(); cx.moveTo(m.x + p[0] * r, m.y + p[1] * r); cx.lineTo(m.x + p[2] * r, m.y + p[3] * r); cx.lineTo(m.x + p[4] * r, m.y + p[5] * r); cx.fill(); };
    cx.fillStyle = m.col; cx.strokeStyle = m.col; cx.lineWidth = 9;
    if (m.type === 'shark') { tri(-0.4, -0.8, 0.1, -1.5, 0.4, -0.8); tri(-0.9, 0, -1.5, -0.6, -1.5, 0.6); }
    else if (m.type === 'whale') { tri(0.9, 0, 1.55, -0.6, 1.55, 0.3); cx.fillStyle = '#7ae7ff'; tri(-0.2, -0.95, 0, -1.35, 0.2, -0.95); }
    else if (m.type === 'squid') for (let i = -3; i <= 3; i += 2) { cx.beginPath(); cx.moveTo(m.x + i * r * 0.22, m.y + r * 0.8); cx.quadraticCurveTo(m.x + i * r * 0.3 + Math.sin(m.t * 5 + i) * 25, m.y + r * 1.3, m.x + i * r * 0.28, m.y + r * 1.6); cx.stroke(); }
    else if (m.type === 'crab') for (const s of [-1, 1]) { cx.beginPath(); cx.arc(m.x + s * r * 1.25, m.y - r * 0.5, r * 0.35, 0.5, 5.8); cx.fill(); }
    else { tri(-0.8, 0.5, -1.5, 1, -0.3, 0.9); tri(0.8, 0.5, 1.5, 1, 0.3, 0.9); }
    cx.fillStyle = '#fff'; cx.font = '700 13px sans-serif'; cx.textAlign = 'center';
    const note = m.lock > 0 ? 'GOAL BLOCKED' : m.shield ? 'INVINCIBLE' : B.hint;
    if (note) cx.fillText(note, m.x, m.y + r * 0.6);
}
