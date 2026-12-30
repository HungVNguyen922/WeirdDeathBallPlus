// RENDER - the Break circle. Display only.
function drawBreaks() {
    cx.save();
    for (const p of players) {
        const f = p.breakFx;
        if (!f)
            continue;
        const u = f.t / BREAK_FX;
        cx.globalAlpha = u; cx.strokeStyle = '#fff'; cx.lineWidth = 2 + 6 * u;
        cx.beginPath(); cx.arc(f.x, f.y, BREAK_R, 0, 7); cx.stroke();
        cx.globalAlpha = 0.2 * u; cx.fillStyle = p.color; cx.fill();
    }
    cx.restore();
}
