// RENDER - impact effects: an impact frame (white-hot flash and radial lines for a few frames), a shockwave ring, a streak along the launch direction and a spray of sparks
// in the team color. Used for bat hits (events.onBatHit) and for a player slamming into terrain, pegs, other players and balls (events.onImpact). Everything is sized by how hard
// the hit was. Read-only on game state: the physics only calls the events (see rules.js), and everything here lives in this file.
const impacts = []; // { x, y, ux, uy, k, r, tint, a (age, s), sparks: [{ x, y, vx, vy, life, w, mix }] }
let impSeed = 12345, impLast = 0;
const impRand = () => { impSeed = (impSeed * 1664525 + 1013904223) >>> 0; return impSeed / 4294967296; }; // small seeded generator: the effects never touch Math.random
const IMP_FRAME_T = 0.09, IMP_RING_T = 0.32, IMP_STREAK_T = 0.18, IMP_MAX = 12; // length (s) of the impact frame, shockwave and launch streak; most impacts alive at once
function impactsClear() { impacts.length = 0; if (typeof parries !== 'undefined') parries.length = 0; }
function spawnImpactFx(p, r, x, y, ux, uy, k, spread) { // p = whose team color, r = size of what was hit, (ux, uy) = where sparks fly, k = 0..1 how hard, spread = cone half-angle (rad)
    const sparks = [], n = Math.round(8 + 32 * k), base = Math.atan2(uy, ux);
    for (let i = 0; i < n; i++) {
        const cone = i % 4 === 3 ? Math.PI : spread; // most sparks fly along the direction, a quarter spray out sideways / back
        const ang = base + (impRand() - 0.5) * 2 * cone, sp = (140 + impRand() * 520) * (0.6 + 0.6 * k);
        sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.22 + impRand() * 0.38, w: 1.2 + impRand() * 1.8, mix: impRand() });
    }
    impacts.push({ x, y, ux, uy, k, r, tint: trailTint(p), a: 0, sparks });
    if (impacts.length > IMP_MAX)
        impacts.shift();
}
function spawnBatImpact(p, b, x, y, ux, uy, k) { spawnImpactFx(p, b.r, x, y, ux, uy, k, 0.8); } // k = 0..1: how hard the bat hit
const impHit = new WeakMap(); // player -> time of their last impact effect, so a body scraping along a wall does not spam them
function spawnImpact(p, x, y, ux, uy, v) { // a player hit something at speed v: from a small puff just over IMPACT_V0 up to a full burst at IMPACT_V1
    const now = performance.now();
    if (now - (impHit.get(p) || 0) < 70)
        return;
    impHit.set(p, now);
    spawnImpactFx(p, p.r * 0.5, x, y, ux, uy, 0.12 + 0.88 * clamp01((v - IMPACT_V0) / (IMPACT_V1 - IMPACT_V0)), 1.1);
}
function drawImpacts() {
    const now = performance.now(), dt = Math.min(0.05, impLast ? (now - impLast) / 1000 : 0);
    impLast = now;
    if (!impacts.length)
        return;
    cx.save();
    cx.globalCompositeOperation = 'lighter';
    cx.lineCap = 'round';
    for (let n = impacts.length - 1; n >= 0; n--) {
        const m = impacts[n], t = m.tint, sc = 0.45 + 0.55 * m.k, ga = 0.55 + 0.45 * m.k; // sc / ga: everything's size / brightness follows how hard the hit was
        m.a += dt;
        const rgb = u => `${(t.from[0] + (t.to[0] - t.from[0]) * u) | 0},${(t.from[1] + (t.to[1] - t.from[1]) * u) | 0},${(t.from[2] + (t.to[2] - t.from[2]) * u) | 0}`; // team color -> white-hot
        if (m.a < IMP_FRAME_T) { // the impact frame: a blown-out flash with radial lines, white-hot at the very start
            const u = m.a / IMP_FRAME_T, hot = 1 - u;
            cx.fillStyle = `rgba(${rgb(0.6 + 0.4 * hot)},${0.9 * Math.pow(hot, 0.6) * ga})`;
            cx.beginPath(); cx.arc(m.x, m.y, (m.r * 1.2 + (14 + 26 * m.k) * (0.4 + u)) * sc, 0, 7); cx.fill();
            const rays = 12, len = (22 + 70 * m.k) * (0.35 + u) * sc;
            cx.strokeStyle = `rgba(${rgb(0.85)},${hot * ga})`; cx.lineWidth = (1.5 + 2.5 * hot) * sc;
            cx.beginPath();
            for (let i = 0; i < rays; i++) {
                const ang = (i / rays) * Math.PI * 2 + 0.3, r0 = m.r * 0.7 + 6 * u;
                cx.moveTo(m.x + Math.cos(ang) * r0, m.y + Math.sin(ang) * r0);
                cx.lineTo(m.x + Math.cos(ang) * (r0 + len * (i % 2 ? 0.6 : 1)), m.y + Math.sin(ang) * (r0 + len * (i % 2 ? 0.6 : 1)));
            }
            cx.stroke();
        }
        if (m.a < IMP_RING_T) { // shockwave ring in the team color
            const u = m.a / IMP_RING_T;
            cx.strokeStyle = `rgba(${rgb(0.3)},${0.8 * (1 - u) * ga})`; cx.lineWidth = (1 + 5 * (1 - u)) * sc;
            cx.beginPath(); cx.arc(m.x, m.y, m.r * 0.8 + u * (60 + 90 * m.k) * sc, 0, 7); cx.stroke();
        }
        if (m.a < IMP_STREAK_T) { // a bright streak shooting off along the launch direction
            const u = m.a / IMP_STREAK_T, L = (50 + 130 * m.k) * (0.3 + 0.7 * Math.sqrt(u)) * sc, x0 = m.x + m.ux * m.r * 0.5 + m.ux * L * 0.15 * u;
            const y0 = m.y + m.uy * m.r * 0.5 + m.uy * L * 0.15 * u;
            cx.strokeStyle = `rgba(${t.glow},${0.35 * (1 - u) * ga})`; cx.lineWidth = (12 * (1 - u) + 2) * sc;
            cx.beginPath(); line(x0, y0, x0 + m.ux * L, y0 + m.uy * L); cx.stroke();
            cx.strokeStyle = `rgba(${rgb(0.9)},${0.9 * (1 - u) * ga})`; cx.lineWidth = (3.5 * (1 - u) + 0.8) * sc;
            cx.beginPath(); line(x0, y0, x0 + m.ux * L, y0 + m.uy * L); cx.stroke();
        }
        let alive = m.a < Math.max(IMP_RING_T, IMP_STREAK_T);
        for (const s of m.sparks) { // sparks: short streaks that fly out, drop a little, slow down and fade
            if (m.a >= s.life)
                continue;
            alive = true;
            s.x += s.vx * dt; s.y += s.vy * dt;
            s.vy += 520 * dt;
            const drag = Math.max(0, 1 - 3 * dt);
            s.vx *= drag; s.vy *= drag;
            const u = m.a / s.life, a = Math.pow(1 - u, 1.2), tx = s.x - s.vx * 0.03, ty = s.y - s.vy * 0.03;
            cx.strokeStyle = `rgba(${t.glow},${0.3 * a})`; cx.lineWidth = s.w * 3.2 * (1 - u * 0.6);
            cx.beginPath(); line(tx, ty, s.x, s.y); cx.stroke();
            cx.strokeStyle = `rgba(${rgb(s.mix * (1 - u * 0.5) * 0.4 + (1 - u) * 0.6)},${a})`; cx.lineWidth = s.w * (1 - u * 0.7);
            cx.beginPath(); line(tx, ty, s.x, s.y); cx.stroke();
        }
        if (!alive)
            impacts.splice(n, 1);
    }
    cx.restore();
}

// PARRY: the cyan twin of the Aerial Counter Boost's release (drawZap in render/balls.js): a cyan-white flash, an expanding shock ring, then sparkling triangles that tumble out, slow down
// and fade, all in cyan. They lean the way the parried thing was thrown (ux, uy points from what was hit towards the parrier). Same for whoever parried.
// Nothing is stored but the age: every triangle is a pure function of how far through the effect we are (u) and its own number.
const parries = []; // { x, y, ux, uy, a }
const PARRY_FX_T = 0.7, PARRY_CYAN = '0,229,255';
const PARRY_TRIS = 18;                  // triangles in a burst (it was 40; each fill with a shadow glow is costly, and a burst of 40 made the game stutter)
const PARRY_R = 16;                     // size the burst is scaled from (the same as a ball's radius, so it matches the release effect)
function spawnParry(p, x, y, ux, uy) {
    parries.push({ x, y, ux, uy, a: 0 });
    if (parries.length > 4)
        parries.shift();
}
function drawParries() {
    if (!parries.length)
        return;
    const hash = (i, k) => { const t = Math.sin((i + 1) * 127.1 + k * 311.7) * 43758.5453; return t - Math.floor(t); };
    cx.save();
    cx.globalCompositeOperation = 'lighter';
    const tri = (x, y, ang, sz) => { // a triangle pointing along ang (the same one the Aerial Counter Boost draws)
        cx.beginPath();
        cx.moveTo(x + Math.cos(ang) * sz, y + Math.sin(ang) * sz);
        cx.lineTo(x + Math.cos(ang + 2.4) * sz * 0.75, y + Math.sin(ang + 2.4) * sz * 0.75);
        cx.lineTo(x + Math.cos(ang - 2.4) * sz * 0.75, y + Math.sin(ang - 2.4) * sz * 0.75);
        cx.closePath(); cx.fill();
    };
    for (let n = parries.length - 1; n >= 0; n--) {
        const m = parries[n], u = m.a / PARRY_FX_T, f = 1 - u, R = PARRY_R;
        m.a += 1 / 60;
        if (u >= 1) {
            parries.splice(n, 1);
            continue;
        }
        const lean = Math.atan2(m.uy, m.ux);
        const fl = Math.max(0, 1 - u * 3.5); // the flash, over the first third
        if (fl > 0) {
            const g = cx.createRadialGradient(m.x, m.y, 0, m.x, m.y, R * 3.6);
            g.addColorStop(0, 'rgba(225,253,255,' + 0.95 * fl + ')'); g.addColorStop(0.45, 'rgba(' + PARRY_CYAN + ',' + 0.55 * fl + ')'); g.addColorStop(1, 'rgba(0,160,200,0)');
            cx.fillStyle = g; cx.beginPath(); cx.arc(m.x, m.y, R * 3.6, 0, 7); cx.fill();
        }
        const ease = 1 - Math.pow(1 - u, 2.4); // fast out of the blast, slowing down
        cx.strokeStyle = '#7ee8f4'; cx.lineWidth = 3 * (1 - u) + 0.5; cx.globalAlpha = Math.min(1, f * 2) * 0.8; // the shock ring
        cx.beginPath(); cx.arc(m.x, m.y, R + ease * R * 5.5, 0, 7); cx.stroke();
        // (no shadowBlur on the triangles: a blurred shadow per fill is what made this effect slow; the flash gradient above is the glow)
        for (let i = 0; i < PARRY_TRIS; i++) {
            const a = i * 2.39996 + 0.9 * (hash(i, 1) - 0.5),                       // spread evenly round the point (the golden angle), jittered
                  thrown = i % 4 === 0,                                              // a few more fly the way the parried thing was thrown
                  ang = thrown ? lean + (hash(i, 2) - 0.5) * 1.6 : a,
                  reach = (thrown ? 50 + 50 * hash(i, 3) : 26 + 62 * hash(i, 4)),   // how far out this one flies
                  d = R * 0.5 + ease * reach,
                  tumble = ang + u * (3 + 6 * hash(i, 5)) * (hash(i, 6) < 0.5 ? -1 : 1);
            cx.globalAlpha = Math.min(1, f * 1.8) * (0.55 + 0.45 * hash(i, 7)) * (0.7 + 0.3 * Math.sin(m.a * 70 + i * 2.3)); // the sparkle
            cx.fillStyle = i % 3 ? (i % 2 ? '#00e5ff' : '#4fd8e8') : '#b8f8ff';
            tri(m.x + Math.cos(ang) * d, m.y + Math.sin(ang) * d, tumble, (5.5 + 5.5 * hash(i, 8)) * (1 - 0.45 * u));
        }
    }
    cx.restore();
}