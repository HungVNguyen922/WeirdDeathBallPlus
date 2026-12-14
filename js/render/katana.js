// RENDER - katana: how KATANA looks (charging, the full charge waiting to land, and the slash itself). Display only: reads the casts and p.katFx the physics keeps (physics/katana.js).
// Load after render/reel.js; render.js calls drawKatanaFx() after the players so the blade and the slash sit on top of them.
const KATANA_STEEL = '#e8f4ff', KATANA_GLINT = '#9be7ff';
function katanaBlade(x0, y0, ux, uy, len, col, alpha) { // a katana from (x0, y0) pointing (ux, uy), kept simple: a grip in the team colour and a blade that is a right trapezoid (straight back, flat tip, a sloped cutting edge)
    const nx = -uy, ny = ux, gl = 9, bx = x0 + ux * gl, by = y0 + uy * gl, tx = x0 + ux * (gl + len), ty = y0 + uy * (gl + len), w0 = 5, w1 = 1.6;
    cx.save();
    cx.globalAlpha = alpha; cx.lineCap = 'butt';
    cx.strokeStyle = col; cx.lineWidth = 4.5; cx.beginPath(); line(x0, y0, bx, by); cx.stroke(); // the handle
    cx.fillStyle = KATANA_STEEL; cx.shadowColor = KATANA_GLINT; cx.shadowBlur = 8; // the blade: back edge straight along the axis, right angles at the guard and at the tip
    cx.beginPath();
    cx.moveTo(bx, by);
    cx.lineTo(tx, ty);
    cx.lineTo(tx + nx * w1, ty + ny * w1);
    cx.lineTo(bx + nx * w0, by + ny * w0);
    cx.closePath(); cx.fill();
    cx.restore();
}
function katanaSlashMark(x, y, ux, uy, r, a, col) { // two quick diagonal cuts crossing at a hit body
    const nx = -uy, ny = ux, L = r + 12;
    cx.strokeStyle = col; cx.lineCap = 'round';
    for (const s of [1, -1]) {
        const dx = (ux * 0.55 + nx * 0.85 * s), dy = (uy * 0.55 + ny * 0.85 * s);
        cx.globalAlpha = a; cx.lineWidth = 3;
        cx.beginPath(); line(x - dx * L, y - dy * L, x + dx * L, y + dy * L); cx.stroke();
    }
}
function drawKatanaFx() {
    const now = performance.now() / 1000;
    for (const p of players) {
        const col = p.team === 0 ? '#42a5f5' : '#ef5350';
        for (const c of p.casts || []) {
            if (!p.alive)
                continue;
            if (c.type === 'katana') { // charging: a ring filling up round you, the blade drawn along the aim, and at full charge the whole line it will cut
                const pow = katanaPower(c.held), full = c.held >= KATANA_FULL_T, pulse = 0.5 + 0.5 * Math.sin(now * 14), dirOn = c.hx || c.hy;
                cx.save();
                cx.lineCap = 'round';
                cx.globalAlpha = full ? 0.75 + 0.25 * pulse : 0.9; cx.lineWidth = full ? 4.5 : 3.5; cx.strokeStyle = full ? '#ffffff' : KATANA_GLINT;
                cx.beginPath(); cx.arc(p.x, p.y, p.r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, c.held / KATANA_FULL_T)); cx.stroke();
                if (dirOn) {
                    const m = Math.hypot(c.hx, c.hy), ux = c.hx / m, uy = c.hy / m, a = 1;
                    if (full) { // the global line: faint, pulsing, all the way across
                        cx.globalAlpha = (0.12 + 0.1 * pulse) * a; cx.strokeStyle = '#ffffff'; cx.lineWidth = KATANA_FULL_W * 2; cx.lineCap = 'butt'; // the area it will cut: 0.75 PL thick
                        cx.beginPath(); line(p.x, p.y, p.x + ux * KATANA_GLOBAL, p.y + uy * KATANA_GLOBAL); cx.stroke();
                        cx.globalAlpha = (0.4 + 0.3 * pulse) * a; cx.lineWidth = 1.5; cx.setLineDash([10, 8]); // and its edges
                        for (const sg of [1, -1]) { cx.beginPath(); line(p.x - uy * KATANA_FULL_W * sg, p.y + ux * KATANA_FULL_W * sg, p.x - uy * KATANA_FULL_W * sg + ux * KATANA_GLOBAL, p.y + ux * KATANA_FULL_W * sg + uy * KATANA_GLOBAL); cx.stroke(); }
                        cx.setLineDash([]);
                    }
                    katanaBlade(p.x + ux * (p.r - 2), p.y + uy * (p.r - 2), ux, uy, KATANA_RANGE - p.r + 2 - 9, col, a * (0.55 + 0.45 * pow));
                } else {
                    cx.globalAlpha = 0.5; cx.lineWidth = 1.5; cx.setLineDash([3, 4]);
                    cx.beginPath(); cx.arc(p.x, p.y, p.r + 14, 0, 7); cx.stroke();
                    cx.setLineDash([]);
                }
                cx.restore();
            } else if (c.type === 'katanaS') { // a full charge waiting to land: the fixed line brightens and flickers until it cuts
                const f = 1 - Math.max(0, c.delay) / KATANA_DELAY, ex = c.ox + c.ux * KATANA_GLOBAL, ey = c.oy + c.uy * KATANA_GLOBAL;
                cx.save();
                cx.lineCap = 'round'; cx.globalCompositeOperation = 'lighter';
                cx.lineCap = 'butt';
                cx.strokeStyle = `rgba(155,231,255,${0.15 + 0.35 * f})`; cx.lineWidth = KATANA_FULL_W * 2; // the 0.75 PL band it will cut, filling in as the cut gets close
                cx.beginPath(); line(c.ox, c.oy, ex, ey); cx.stroke();
                cx.lineCap = 'round';
                cx.restore();
                katanaBlade(c.ox + c.ux * (p.r - 2), c.oy + c.uy * (p.r - 2), c.ux, c.uy, KATANA_RANGE - p.r + 2 - 9, col, 1);
            }
        }
        const fx = p.katFx;
        if (fx) { // the cut: the blade flashes out along the line (it sweeps out over the first part of the animation), thins and fades; every body it touched is crossed by two slashes
            const ox = fx.full ? fx.ox : p.x, oy = fx.full ? fx.oy : p.y; // a poke is attached to you and moves as you move; the full charge stays where it cut
            const f = 1 - fx.t / fx.t0, sweep = Math.min(1, f / (fx.full ? 0.2 : 0.35)), fade = Math.pow(1 - f, 1.4), len = fx.len * sweep, w = (fx.full ? 11 : 6 + 4 * fx.pow) * (1 - f * 0.7);
            const ex = ox + fx.ux * len, ey = oy + fx.uy * len, nx = -fx.uy, ny = fx.ux, mx = (ox + ex) / 2, my = (oy + ey) / 2;
            cx.save();
            cx.lineCap = 'round'; cx.globalCompositeOperation = 'lighter';
            if (fx.full) { // the area: the whole 0.75 PL band flashes and fades, 
                cx.lineCap = 'butt';
                cx.strokeStyle = `rgba(155,231,255,${0.6 * fade})`; cx.lineWidth = fx.hw * 2 * (1 - f * 0.5);
                cx.beginPath(); line(ox, oy, ex, ey); cx.stroke();
                cx.lineCap = 'round';
            } else { // a poke: a lens along the blade
                cx.fillStyle = `rgba(155,231,255,${0.55 * fade})`;
                cx.beginPath(); cx.moveTo(ox, oy); cx.quadraticCurveTo(mx + nx * w, my + ny * w, ex, ey); cx.quadraticCurveTo(mx - nx * w, my - ny * w, ox, oy); cx.fill();
            }
            if (!fx.full) // a poke ends in the blade itself
                katanaBlade(ox + fx.ux * (p.r - 2), oy + fx.uy * (p.r - 2), fx.ux, fx.uy, Math.max(0, len - p.r - 7), col, fade);
            const mk = Math.min(1, f / 0.25);
            for (const h of fx.hits || [])
                katanaSlashMark(h.x, h.y, fx.ux, fx.uy, h.r * (0.6 + 0.4 * mk), fade, '#ffffff');
            cx.restore();
        }
    }
}
