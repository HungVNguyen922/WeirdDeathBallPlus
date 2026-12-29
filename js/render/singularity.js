// RENDER - singularities (black / white holes) and the Break circle. Display only.
function drawSingularities() {
    const tm = performance.now();
    cx.save();
    for (const s of statics) {
        if (s.type !== 'singularity')
            continue;
        const col = s.team === 0 ? '#42a5f5' : '#ef5350', dir = s.white ? 1 : -1;
        cx.globalAlpha = 0.25; cx.strokeStyle = col; cx.lineWidth = 1.5; cx.setLineDash([4, 8]);
        cx.beginPath(); cx.arc(s.x, s.y, SINGULARITY_R, 0, 7); cx.stroke();
        cx.setLineDash([]);
        for (let i = 0; i < 3; i++) { // rings drifting in (black) or out (white)
            const u = (((dir * tm / 1400 + i / 3) % 1) + 1) % 1;
            cx.globalAlpha = 0.45 * Math.sin(u * Math.PI); cx.strokeStyle = s.white ? '#fff' : '#b36bff'; cx.lineWidth = 2;
            cx.beginPath(); cx.arc(s.x, s.y, SINGULARITY_CORE + u * (SINGULARITY_R - SINGULARITY_CORE) * 0.6, 0, 7); cx.stroke();
        }
        cx.globalAlpha = 1; cx.fillStyle = s.white ? '#fff' : '#000'; cx.strokeStyle = col; cx.lineWidth = 3;
        cx.beginPath(); cx.arc(s.x, s.y, SINGULARITY_CORE * 0.6, 0, 7); cx.fill(); cx.stroke();
    }
    cx.restore();
}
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
