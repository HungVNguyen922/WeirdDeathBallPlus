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
// The band's own frame: x along the line (0 at the origin), y across it. Draws fn() in that frame.
function katanaFrame(ox, oy, ux, uy, fn) {
    cx.save();
    cx.translate(ox, oy); cx.rotate(Math.atan2(uy, ux));
    fn();
    cx.restore();
}
// WAIT (f: 0 -> 1 over KATANA_DELAY): the band starts HOLLOW, just its two edges, then floods with colour from you outward; a pulse of energy rides the flood front and reaches the far end as the cut lands.
function katanaWaitFx(c, f) {
    const hw = KATANA_FULL_W, L = KATANA_GLOBAL, front = L * f, pulse = 0.5 + 0.5 * Math.sin(performance.now() / 1000 * 40);
    katanaFrame(c.ox, c.oy, c.ux, c.uy, () => {
        cx.globalCompositeOperation = 'lighter';
        cx.strokeStyle = `rgba(155,231,255,${0.55 + 0.35 * f})`; cx.lineWidth = 2; // the hollow outline
        cx.beginPath(); cx.moveTo(0, -hw); cx.lineTo(L, -hw); cx.moveTo(0, hw); cx.lineTo(L, hw); cx.stroke();
        cx.fillStyle = 'rgba(155,231,255,0.07)'; cx.fillRect(0, -hw, L, hw * 2); // (barely tinted)
        const g = cx.createLinearGradient(0, 0, front, 0); // the colour, flooding in behind the pulse
        g.addColorStop(0, 'rgba(120,210,255,0.55)'); g.addColorStop(1, 'rgba(190,245,255,0.8)');
        cx.fillStyle = g; cx.fillRect(0, -hw, front, hw * 2);
        const pg = cx.createLinearGradient(front - 90, 0, front + 14, 0); // the pulse: a bright head with a tail, a little wider than the band
        pg.addColorStop(0, 'rgba(255,255,255,0)'); pg.addColorStop(0.85, `rgba(255,255,255,${0.7 + 0.3 * pulse})`); pg.addColorStop(1, 'rgba(255,255,255,0)');
        cx.fillStyle = pg; cx.fillRect(front - 90, -hw * 1.25, 104, hw * 2.5);
        cx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * f})`; // the source glows as it charges
        cx.beginPath(); cx.arc(0, 0, hw * (0.5 + 0.7 * f), 0, 7); cx.fill();
    });
}
// SLICE (f: 0 -> 1): the air is cut apart. A white flash fills the band, then a seam opens down its middle, the two halves of the sky shear apart (dark, with jagged torn edges), the seam closes and the
// whole thing fades. Pressure lines streak off either side, and every body on the line takes a ring and two cuts.
function katanaSliceFx(fx, f) {
    const hw = fx.hw, L = fx.len, reveal = Math.min(1, f / 0.06), open = f < 0.2 ? f / 0.2 : Math.max(0, 1 - (f - 0.2) / 0.5), fade = Math.pow(1 - f, 1.2), flash = Math.max(0, 1 - f / 0.12);
    katanaFrame(fx.ox, fx.oy, fx.ux, fx.uy, () => {
        const X = L * reveal, gap = hw * 0.75 * (1 - Math.pow(1 - open, 2)); // half-width of the open seam
        cx.globalCompositeOperation = 'source-over';
        cx.fillStyle = `rgba(8,14,34,${0.78 * Math.min(1, open * 3 + 0.2) * fade})`; // the two torn halves: dark, pushed apart
        cx.fillRect(0, -hw - gap * 0.6, X, hw + gap * 0.6 - gap); cx.fillRect(0, gap, X, hw + gap * 0.6 - gap);
        cx.fillStyle = `rgba(210,240,255,${0.9 * fade})`; // the jagged, torn edges (serrated like a shock front)
        cx.beginPath();
        for (const sg of [-1, 1]) {
            const edge = sg * (hw + gap * 0.6);
            for (let x = 0; x < X; x += 22) {
                const j = (Math.sin(x * 12.9898 + sg * 78.233) * 43758.5453 % 1 + 1) % 1, h = (5 + 13 * j) * (1 - f * 0.6);
                cx.moveTo(x, edge); cx.lineTo(x + 11, edge + sg * h); cx.lineTo(x + 22, edge);
            }
        }
        cx.fill();
        cx.globalCompositeOperation = 'lighter';
        const sg = cx.createLinearGradient(0, -gap, 0, gap); // the seam itself: white-hot in the middle, cyan at its lips
        sg.addColorStop(0, `rgba(120,220,255,${0.9 * fade})`); sg.addColorStop(0.5, `rgba(255,255,255,${fade})`); sg.addColorStop(1, `rgba(120,220,255,${0.9 * fade})`);
        cx.fillStyle = sg; cx.fillRect(0, -gap - 2, X, gap * 2 + 4);
        if (flash > 0) { cx.fillStyle = `rgba(255,255,255,${0.85 * flash})`; cx.fillRect(0, -hw, X, hw * 2); } // the instant it lands
        cx.strokeStyle = `rgba(190,240,255,${0.6 * fade})`; cx.lineWidth = 1.5; // pressure lines streaking off the cut
        cx.beginPath();
        for (let k = 1; k <= 2; k++) for (const s2 of [-1, 1]) {
            const y = s2 * (hw + 10 + k * 14 + f * 60 * k), x0 = X * (0.04 * k), x1 = X * (0.5 + 0.12 * k);
            cx.moveTo(Math.min(x0, X), y); cx.lineTo(Math.min(x1, X), y);
        }
        cx.stroke();
        cx.fillStyle = `rgba(255,255,255,${0.9 * flash})`; // a burst at your end of the cut
        cx.beginPath(); cx.arc(0, 0, hw * (1 + 2 * (1 - flash)), 0, 7); cx.fill();
    });
    for (const h of fx.hits || []) { // each body the cut passed through: an expanding ring and two crossing cuts
        const k = Math.min(1, f / 0.3);
        cx.globalCompositeOperation = 'lighter';
        cx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - k) * (1 - f)})`; cx.lineWidth = 3;
        cx.beginPath(); cx.arc(h.x, h.y, h.r + 6 + 46 * k, 0, 7); cx.stroke();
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
                        cx.globalAlpha = (0.12 + 0.1 * pulse) * a; cx.strokeStyle = '#ffffff'; cx.lineWidth = KATANA_FULL_W * 2; cx.lineCap = 'butt'; // the area it will cut: 1.25 PL thick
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
            } else if (c.type === 'katanaS') { // a full charge waiting to land: an empty outline, flooded with colour by a pulse of energy racing down it
                katanaWaitFx(c, 1 - Math.max(0, c.delay) / KATANA_DELAY);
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
            if (fx.full) { // the cut that splits the air itself
                cx.restore(); cx.save();
                katanaSliceFx(fx, f);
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
