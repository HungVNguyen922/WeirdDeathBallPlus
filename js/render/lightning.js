// RENDER - lightning: the storm cloud on the ceiling (with the preview of where it will strike), the strike itself, and the shock on the players it hit.
// Pure drawing (physics/lightning.js has the state); the jitter comes from a hash of (who, when), never Math.random, so a frame is repeatable. Colour: the stun orange of Fighter (drawStuns).
const LIGHT_COL = '#ff984a', LIGHT_CORE = '#fff1d6', LIGHT_CLOUD = '#2a2e45', LIGHT_CLOUD_HI = '#4b5273';
const lhash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
function lightPath(x1, y1, x2, y2, seed, tick, amp) { // a jagged polyline from 1 to 2 (a point every ~16 u)
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, n = Math.max(2, Math.round(len / 16)), pts = [[x1, y1]];
    for (let i = 1; i < n; i++) {
        const off = (lhash(seed + i, tick) - 0.5) * 2 * amp * Math.min(1, Math.sin(Math.PI * i / n) * 2);
        pts.push([x1 + dx * i / n + nx * off, y1 + dy * i / n + ny * off]);
    }
    pts.push([x2, y2]);
    return pts;
}
function lightStroke(pts, alpha, w) { // glow, body and white core of one polyline
    const path = () => { cx.beginPath(); cx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) cx.lineTo(pts[i][0], pts[i][1]); };
    cx.strokeStyle = LIGHT_COL;
    cx.globalAlpha = alpha * 0.3; cx.lineWidth = w * 3.2; path(); cx.stroke();
    cx.globalAlpha = alpha; cx.lineWidth = w; path(); cx.stroke();
    cx.strokeStyle = LIGHT_CORE; cx.globalAlpha = alpha; cx.lineWidth = Math.max(1, w * 0.4); path(); cx.stroke();
}
function lightBolt(x1, y1, x2, y2, seed, tick, amp, alpha, w = 2.4, forks = 2) { // a bolt with a few forks off it
    const pts = lightPath(x1, y1, x2, y2, seed, tick, amp);
    lightStroke(pts, alpha, w);
    for (let f = 0; f < forks; f++) {
        const i = 1 + Math.floor(lhash(seed + f * 5, tick + 3) * (pts.length - 2));
        if (!pts[i] || pts.length < 4)
            continue;
        const a = Math.atan2(y2 - y1, x2 - x1) + (lhash(seed + f, tick + 9) < 0.5 ? -1 : 1) * (0.5 + 0.5 * lhash(f, seed)), l = 18 + 40 * lhash(seed * 3 + f, tick + 1);
        lightStroke(lightPath(pts[i][0], pts[i][1], pts[i][0] + Math.cos(a) * l, pts[i][1] + Math.sin(a) * l, seed + 40 + f, tick, 6), alpha * 0.8, w * 0.55);
    }
}
function lightCloud(x, charge, tm, full) { // the storm cloud: a few overlapping puffs, a dark flat base, and a glow underneath that grows with the charge
    const puffs = [[-44, 6, 15], [-26, -1, 20], [-4, -4, 24], [20, -1, 21], [40, 5, 16], [0, 8, 22]], br = Math.sin(tm / 380);
    cx.save();
    cx.globalAlpha = 0.18 + 0.4 * charge + (full ? 0.2 * (0.5 + 0.5 * Math.sin(tm / 70)) : 0);
    const g = cx.createRadialGradient(x, 26, 4, x, 26, 70);
    g.addColorStop(0, LIGHT_COL); g.addColorStop(1, 'rgba(255,152,74,0)');
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, 26, 70, 0, 7); cx.fill(); // the glow under it
    cx.globalAlpha = 1;
    for (let pass = 0; pass < 2; pass++) { // dark body, then a lighter top edge
        cx.fillStyle = pass ? LIGHT_CLOUD_HI : LIGHT_CLOUD;
        for (let i = 0; i < puffs.length; i++) {
            const [dx, dy, r] = puffs[i], pulse = 1 + 0.05 * Math.sin(tm / 300 + i * 1.7) + 0.03 * br;
            cx.beginPath(); cx.arc(x + dx, 6 + dy - (pass ? 3 : 0), (r - (pass ? 5 : 0)) * pulse, 0, 7); cx.fill();
        }
    }
    cx.strokeStyle = 'rgba(0,0,0,0.35)'; cx.lineWidth = 1.5;
    for (const [dx, dy, r] of puffs) { cx.beginPath(); cx.arc(x + dx, 6 + dy, r, 0, 7); cx.stroke(); }
    const tick = Math.floor(tm / 70); // flashes inside the cloud: more of them, and brighter, with the charge
    for (let i = 0; i < 1 + Math.round(charge * 5); i++) {
        if (lhash(i * 3 + 1, tick) > 0.35 + 0.6 * charge)
            continue;
        const sx = x - 38 + lhash(i, tick + 2) * 76, sy = 4 + lhash(i + 9, tick) * 18, a = lhash(i, tick + 6) * 6.283;
        lightBolt(sx, sy, sx + Math.cos(a) * 20, sy + Math.sin(a) * 14 + 8, i * 13 + 5, tick, 4, 0.5 + 0.5 * charge, 1.6, 0);
    }
    cx.restore();
}
function lightColumn(x, up, fy, a, dashed, tm, w, cr) { // the strike's hitbox as ONE shape (lightRegion in physics/lightning.js): the column and the disc at its end, hugging the ground
    const pts = lightRegion({ x, up, fy, w, cr });
    cx.beginPath();
    if (!pts.length)
        return;
    cx.moveTo(pts[0].x, pts[0].top);
    for (const q of pts) cx.lineTo(q.x, q.top);
    for (let i = pts.length - 1; i >= 0; i--) cx.lineTo(pts[i].x, pts[i].bot);
    cx.closePath();
}
function drawLightning() {
    const L = lightning, clouds = players.filter(p => p.alive && p.casting && p.casting('lightning')), shocked = players.filter(p => p.alive && p.shockT > 0);
    if (!clouds.length && !L.strikes.length && !shocked.length)
        return;
    const tm = performance.now(), tick = Math.floor(tm / 55);
    cx.save();
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    for (const p of clouds) { // the cloud and where it would strike
        const c = p.casting('lightning'), charge = Math.min(1, c.held / LIGHTNING_CHARGE_T), D = lightDims(p), full = charge >= D.fullAt - 1e-9, fy = lightFloorY(c.cx), up = !!c.up, pulse = 0.5 + 0.5 * Math.sin(tm / 90);
        const a = 0.35 + 0.65 * charge;
        lightColumn(c.cx, up, fy, a, true, tm, D.w, D.cr);
        cx.globalAlpha = 0.04 + 0.12 * charge + (full ? 0.08 * pulse : 0); cx.fillStyle = LIGHT_COL; cx.fill();
        cx.globalAlpha = 0.25 + 0.45 * charge + (full ? 0.2 * pulse : 0); cx.strokeStyle = LIGHT_COL; cx.lineWidth = full ? 2.4 : 1.8;
        cx.setLineDash([7, 6]); cx.lineDashOffset = (up ? 1 : -1) * tm / 40; cx.stroke(); cx.setLineDash([]); cx.lineDashOffset = 0;
        const hw = D.w / 2; // chevrons running the way the strike will go
        cx.strokeStyle = LIGHT_CORE; cx.lineWidth = 1.8;
        for (let i = 0; i < 6; i++) {
            const f = ((tm / 900 + i / 6) % 1), y = up ? fy - f * fy : f * fy, d = up ? -1 : 1;
            cx.globalAlpha = (0.15 + 0.35 * charge) * Math.sin(Math.PI * f);
            cx.beginPath(); cx.moveTo(c.cx - 9, y - 5 * d); cx.lineTo(c.cx, y + 3 * d); cx.lineTo(c.cx + 9, y - 5 * d); cx.stroke();
        }
        cx.globalAlpha = 1;
        lightCloud(c.cx, charge, tm, full);
        if (charge > 0.1) // a thin thread from you to the cloud
            lightBolt(p.x, p.y - p.r, c.cx, 28, p.id * 17, tick, 5, 0.25 + 0.4 * charge, 1.4, 0);
        drawTimer(p.x, p.y, p.r + 9, charge, LIGHT_COL); // the charge, round you
        if (full) {
            cx.globalAlpha = 0.35 + 0.35 * pulse; cx.strokeStyle = LIGHT_CORE; cx.lineWidth = 2;
            cx.beginPath(); cx.arc(p.x, p.y, p.r + 13 + 3 * pulse, 0, 7); cx.stroke();
            cx.globalAlpha = 1;
        }
    }
    for (const s of L.strikes) { // the strike
        const f = 1 - s.t / LIGHTNING_FX_T, fade = Math.pow(1 - f, 1.6), capY = s.up ? 0 : s.fy, R = s.cr || LIGHTNING_CAP_R;
        lightColumn(s.x, s.up, s.fy, 1, false, tm, s.w, s.cr);
        cx.globalAlpha = 0.5 * fade * (s.full ? 1.2 : 1); cx.fillStyle = LIGHT_COL; cx.fill();
        cx.globalAlpha = Math.min(1, 1.3 * fade); cx.strokeStyle = LIGHT_CORE; cx.lineWidth = 2; cx.stroke();
        const y1 = s.up ? s.fy : 6, y2 = s.up ? 6 : s.fy, w = s.full ? 4.6 : 2.2 + 1.8 * s.charge, jt = Math.floor(tm / 40);
        for (let i = 0; i < (s.full ? 3 : 1); i++) // the bolt itself (a full charge has a second and a third, off to the sides)
            lightBolt(s.x + (i ? (i === 1 ? -1 : 1) * 14 : 0), y1, s.x + (i ? (i === 1 ? -1 : 1) * 8 : 0), y2, s.id * 7 + i * 31, jt, 12, Math.min(1, 1.6 * fade), i ? w * 0.6 : w, 3);
        cx.save(); lightColumn(s.x, s.up, s.fy, 1, false, tm, s.w, s.cr); cx.clip(); // (the shockwave and sparks stay inside the hit area, so on a slope they do not dig into it)
        const rr = R * (0.45 + 0.55 * Math.min(1, f * 2.2)); // the shockwave where the end cap lands
        cx.globalAlpha = 0.9 * fade; cx.strokeStyle = LIGHT_COL; cx.lineWidth = 3.5 * (1 - f) + 1;
        cx.beginPath(); cx.arc(s.x, capY, rr, s.up ? 0 : Math.PI, s.up ? Math.PI : 2 * Math.PI); cx.stroke();
        for (let i = 0; i < 7; i++) { // sparks thrown off the end
            const a = (s.up ? 0 : Math.PI) + lhash(i + s.id, 3) * Math.PI, d = R * (0.4 + 0.9 * f) * (0.6 + 0.4 * lhash(i, s.id));
            cx.globalAlpha = fade; cx.lineWidth = 1.6; cx.strokeStyle = LIGHT_CORE;
            cx.beginPath(); cx.moveTo(s.x + Math.cos(a) * d, capY + Math.sin(a) * d); cx.lineTo(s.x + Math.cos(a) * (d + 8), capY + Math.sin(a) * (d + 8)); cx.stroke();
        }
        cx.restore();
        lightCloud(s.x, 1, tm, true);
    }
    for (const p of shocked) { // a player the strike hit: crackling round them (an overcharge: more, bigger, white-hot)
        const fade = Math.min(1, p.shockT / 0.3), n = p.shockO ? 6 : 3, R = p.r + (p.shockO ? 16 : 10);
        if (p.shockO) { cx.globalAlpha = 0.25 * fade; cx.fillStyle = LIGHT_CORE; cx.beginPath(); cx.arc(p.x, p.y, R, 0, 7); cx.fill(); }
        for (let k = 0; k < n; k++) {
            const a = lhash(p.id * 7 + k, tick) * 6.283, r0 = p.r * 0.7, r1 = R * (0.8 + 0.7 * lhash(k, tick + 5));
            lightBolt(p.x + Math.cos(a) * r0, p.y + Math.sin(a) * r0, p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1, p.id * 11 + k, tick, 4, 0.9 * fade, p.shockO ? 2.4 : 1.8, 0);
        }
    }
    cx.restore();
}
