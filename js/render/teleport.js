// RENDER - Teleport: the skinned cursor you are aiming and the line to it. The landing rings are Warp's (drawWarps draws p.warpFx). Read-only on game state (see physics/player-teleport.js).
function drawTeleports() {
    const tm = performance.now();
    for (const p of players) {
        const d = p.tele;
        if (!p.alive || !d)
            continue;
        const col = p.team === 0 ? '#42a5f5' : '#ef5350', pulse = 0.5 + 0.5 * Math.sin(tm / 120);
        cx.save();
        cx.lineCap = 'round';
        cx.strokeStyle = col; cx.lineWidth = 2; cx.globalAlpha = 0.6; cx.setLineDash([7, 6]); cx.lineDashOffset = -(tm / 40) % 13; // marching dashes, from you to the cursor
        cx.beginPath(); line(p.x, p.y, d.cx, d.cy); cx.stroke();
        cx.setLineDash([]); cx.lineDashOffset = 0; cx.globalAlpha = 1;
        drawTimer(p.x, p.y, p.r + 8, 1 - Math.min(1, d.t / TELEPORT_AIM_T), col); // how long the aim can be held
        const sp = skinSprite(skinOf(p), p.color);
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
        cx.restore();
    }
}
