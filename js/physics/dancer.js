// RENDER - Dancer: the route being drawn and the skinned cursor, then the route still ahead while it is ridden. Read-only on game state (see physics/player-dancer.js).
function dancePath(d, from, x0, y0) { // trace the route from node `from` on the current path (starting at x0, y0 if given); a portal jump lifts the pen
    const n = d.p.length / 3;
    if (x0 !== undefined)
        cx.moveTo(x0, y0);
    for (let i = from; i < n; i++) {
        const x = d.p[3 * i], y = d.p[3 * i + 1];
        if (d.p[3 * i + 2] || (i === from && x0 === undefined))
            cx.moveTo(x, y);
        else
            cx.lineTo(x, y);
    }
}
function drawDancers() {
    const tm = performance.now();
    for (const p of players) {
        const d = p.dance;
        if (!p.alive || !d)
            continue;
        const col = p.team === 0 ? '#42a5f5' : '#ef5350', n = d.p.length / 3;
        cx.save();
        cx.lineCap = cx.lineJoin = 'round';
        if (d.ph === 'plan') {
            cx.strokeStyle = col; cx.shadowColor = col; cx.shadowBlur = 10; cx.globalAlpha = 0.85; cx.lineWidth = 3;
            cx.beginPath(); dancePath(d, 0); cx.lineTo(d.cx, d.cy); cx.stroke(); // (the last stretch up to the cursor)
            cx.shadowBlur = 0;
            for (let q = 0; q < d.j.length; q += 3) // a ring where the route went into a portal and where it came out
                for (const i of [d.j[q] - 1, d.j[q]]) {
                    cx.beginPath(); cx.arc(d.p[3 * i], d.p[3 * i + 1], 6, 0, 7); cx.stroke();
                }
            cx.globalAlpha = 1;
            drawTimer(p.x, p.y, p.r + 8, 1 - Math.min(1, Math.max(d.t / DANCE_PLAN_T, d.len / DANCE_MAX_LEN)), col); // what is left to draw with (time or length, whichever is shorter)
            const sp = skinSprite(skinOf(p), p.color), pulse = 0.5 + 0.5 * Math.sin(tm / 120);
            cx.globalAlpha = 0.8;
            cx.fillStyle = p.color; cx.beginPath(); cx.arc(d.cx, d.cy, p.r, 0, 7); cx.fill();
            if (sp)
                cx.drawImage(sp.inner, d.cx - p.r, d.cy - p.r, 2 * p.r, 2 * p.r);
            cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.setLineDash([5, 4]); cx.lineDashOffset = -(tm / 50) % 9;
            cx.beginPath(); cx.arc(d.cx, d.cy, p.r, 0, 7); cx.stroke();
            cx.setLineDash([]);
            if (sp && sp.outer)
                cx.drawImage(sp.outer, d.cx - SKIN_EXTENT * p.r, d.cy - SKIN_EXTENT * p.r, 2 * SKIN_EXTENT * p.r, 2 * SKIN_EXTENT * p.r);
            cx.globalAlpha = 0.3 + 0.3 * pulse; cx.strokeStyle = col; // crosshair ticks round the cursor
            cx.beginPath();
            for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                cx.moveTo(d.cx + ux * (p.r + 4), d.cy + uy * (p.r + 4)); cx.lineTo(d.cx + ux * (p.r + 10), d.cy + uy * (p.r + 10));
            }
            cx.stroke();
        } else {
            cx.strokeStyle = col; cx.globalAlpha = 0.5; cx.lineWidth = 2; cx.setLineDash([7, 6]); cx.lineDashOffset = -(tm / 40) % 13;
            cx.beginPath(); dancePath(d, d.i + 1, p.x, p.y); cx.stroke(); // what is still ahead
            cx.setLineDash([]);
            cx.globalAlpha = 0.7; cx.beginPath(); cx.arc(d.p[3 * n - 3], d.p[3 * n - 2], 5, 0, 7); cx.stroke(); // the end of the route
            if (d.v > DANCE_V * 1.15) { // boosted: a streak behind the player and a brighter ring
                cx.globalAlpha = Math.min(1, (d.v / DANCE_V - 1) * 0.5); cx.lineWidth = 3;
                cx.beginPath(); line(p.x, p.y, p.x - d.tx * (d.v - DANCE_V) * 0.12, p.y - d.ty * (d.v - DANCE_V) * 0.12); cx.stroke();
                cx.beginPath(); cx.arc(p.x, p.y, p.r + 5, 0, 7); cx.stroke();
            }
        }
        cx.restore();
    }
}
