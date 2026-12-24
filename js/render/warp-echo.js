// RENDER - the second Warp marker: the one an Echo copy of Warp placed (p.warpE, physics/player-specials.js warpPress). The real marker is drawn by drawWarps (render/special-fx.js).
// Same look, plus a second dotted ring, so the two are told apart.
function drawWarpEcho() {
    const tm = performance.now();
    cx.save();
    cx.lineCap = 'round';
    for (const p of players) {
        const w = p.warpE;
        if (!w || !p.alive)
            continue;
        const col = p.team === 0 ? '#42a5f5' : '#ef5350', left = p.echo && p.echo.id === 'warp' ? p.cd.warp : 0, ready = left <= 0, pulse = 0.5 + 0.5 * Math.sin(tm / 160);
        cx.strokeStyle = col; cx.lineWidth = 1.6; cx.globalAlpha = ready ? 0.6 : 0.35;
        cx.setLineDash([3, 5]); cx.lineDashOffset = -(tm / 40) % 8; // dots marching from you to the spot (the real marker's dashes are longer)
        cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(w.x, w.y); cx.stroke();
        cx.setLineDash([4, 4]); cx.lineDashOffset = 0;
        cx.globalAlpha = ready ? 0.65 + 0.35 * pulse : 0.45; cx.lineWidth = 2;
        cx.beginPath(); cx.arc(w.x, w.y, p.r, 0, 7); cx.stroke();
        cx.setLineDash([]);
        cx.beginPath(); cx.moveTo(w.x - 4, w.y); cx.lineTo(w.x + 4, w.y); cx.moveTo(w.x, w.y - 4); cx.lineTo(w.x, w.y + 4); cx.stroke();
        cx.globalAlpha = 0.5; cx.lineWidth = 1.5; cx.setLineDash([2, 4]); // the second ring: "this one is the Echo's"
        cx.beginPath(); cx.arc(w.x, w.y, p.r + 8 + 2 * pulse, 0, 7); cx.stroke();
        cx.setLineDash([]); cx.globalAlpha = 1;
        if (!ready)
            drawTimer(w.x, w.y, p.r + 5, 1 - left / WARP_COOLDOWN, col);
    }
    cx.restore();
}
