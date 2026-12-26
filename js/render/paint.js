// RENDER - paint: the PAINT special's ink walls, the brush with its live stroke, and the ink bar over the painter's head. Read-only on game state (physics/paint.js has the rules).
// Load after render/katana.js; render.js calls drawPaintWalls() (behind the players) and drawPaintFx() (the brush, over them).
//
// THE LOOK: a Chinese calligraphy brush in black ink. The line is a polygon whose width swells where the brush lands (a blot), thins and thickens with the direction of the stroke (a broad nib:
// downstrokes fat, cross-strokes lean), wobbles a little, and tapers to a flick at the end. Its edges are FEATHERED: two wider, fainter copies behind the black core and a fringe of short
// fibres off the edge; ink spatters sit beside the line and drops at its ends. Black on the dark arena would vanish, so a pale wash (the "paper" the ink bled into) sits under it.
// Nothing here uses Math.random: every blot and fibre comes from a hash of the stroke's id, so a stroke looks the same every frame (and in the Short maker's recordings).

const PAINT_INK_RGB = '10,10,14', PAINT_WASH_RGB = '226,214,190';
const paintHash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };
const paintNorm = (pts, i) => { // unit tangent at point i
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], m = Math.hypot(dx, dy) || 1;
    return [dx / m, dy / m];
};
function paintBlob(x, y, r, seed, rgb, alpha) { // an irregular ink blot: a clump of overlapping round drops
    cx.fillStyle = 'rgba(' + rgb + ',' + alpha + ')';
    cx.beginPath();
    const n = r < 4 ? 1 : 5;
    for (let i = 0; i < n; i++) {
        const a = paintHash(seed, i * 2.1) * Math.PI * 2, d = n === 1 ? 0 : r * 0.42 * paintHash(seed + 1, i * 3.7), rr = n === 1 ? r : r * (0.5 + 0.42 * paintHash(seed + 2, i));
        cx.moveTo(x + Math.cos(a) * d + rr, y + Math.sin(a) * d);
        cx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rr, 0, 7);
    }
    cx.fill();
}
// One brush stroke along pts (a polyline), seed = what makes its blots and fibres, a = overall opacity (0..1), pools = [[x, y, seconds paused], ...]: where the brush waited and the ink pooled.
function paintBrush(pts, seed, a, pools) {
    const n = pts.length;
    if (n < 2 || a <= 0)
        return;
    const W0 = PAINT_HALF_W * 2 * 1.05, TAPER = 64, cum = [0];
    for (let i = 1; i < n; i++)
        cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = cum[n - 1], width = [], tan = [];
    for (let i = 0; i < n; i++) {
        const t = paintNorm(pts, i), s = cum[i];
        tan.push(t);
        const nib = 0.42 + 0.58 * Math.pow(Math.abs(Math.sin(Math.atan2(t[1], t[0]) + 0.65)), 0.8); // a broad nib held at an angle: thick one way, hairline the other
        const wob = 0.78 + 0.22 * Math.sin(s / 13 + seed * 1.7) * Math.sin(s / 29 + seed);
        const swell = 1 + 0.55 * Math.pow(Math.max(0, Math.sin(s / 21 + seed * 2.3)), 3); // the ink gathers in places: the line fattens into a lump and thins again
        const press = 1 + 0.6 * Math.exp(-s / 14); // the brush lands: a swelling at the start
        const taper = Math.min(1, (L - s) / TAPER); // and lifts off: a flick at the end
        width.push(Math.max(1.6, W0 * nib * wob * swell * press * (0.3 + 0.7 * Math.pow(taper, 0.75))));
    }
    // the pools: the landing blot (a big one, so the line never starts abruptly), the lift-off drop, and a blot wherever the brush waited
    const blobs = [{ x: pts[0][0], y: pts[0][1], r: W0 * 1.35, sd: seed }, { x: pts[n - 1][0], y: pts[n - 1][1], r: 2.2 + W0 * 0.3, sd: seed + 9 }];
    for (const q of pools || [])
        if (q[2] >= 0.12)
            blobs.push({ x: q[0], y: q[1], r: W0 * (0.5 + 1.1 * Math.min(1, q[2] / 1.2)), sd: seed + q[0] * 0.13 + q[1] * 0.07, pool: true });
    const poly = (k, extra) => { // the outline at k times the width (and the pools, grown to match), as ONE path so the faint layers never double up where they overlap
        cx.beginPath();
        for (let i = 0; i < n; i++) {
            const t = tan[i], h = width[i] * k / 2, x = pts[i][0] - t[1] * h, y = pts[i][1] + t[0] * h;
            i ? cx.lineTo(x, y) : cx.moveTo(x, y);
        }
        for (let i = n - 1; i >= 0; i--) {
            const t = tan[i], h = width[i] * k / 2;
            cx.lineTo(pts[i][0] + t[1] * h, pts[i][1] - t[0] * h);
        }
        cx.closePath();
        if (extra)
            for (const bl of blobs) {
                const r = bl.r * (1 + (k - 1) * 0.55);
                cx.moveTo(bl.x + r, bl.y);
                cx.arc(bl.x, bl.y, r, 0, 7);
            }
        cx.fill();
    };
    cx.save();
    cx.lineJoin = cx.lineCap = 'round';
    cx.fillStyle = 'rgba(' + PAINT_WASH_RGB + ',' + 0.13 * a + ')'; poly(2.3, true);          // the pale wash the ink bled into (so black reads on the dark arena)
    cx.fillStyle = 'rgba(' + PAINT_WASH_RGB + ',' + 0.13 * a + ')'; poly(1.75, true);
    for (const [k, al] of [[1.55, 0.07], [1.38, 0.1], [1.22, 0.14], [1.1, 0.2]]) { // the feathered edge: ever blacker copies closing in on the core
        cx.fillStyle = 'rgba(' + PAINT_INK_RGB + ',' + al * a + ')'; poly(k, true);
    }
    cx.fillStyle = 'rgba(' + PAINT_INK_RGB + ',' + a + ')'; poly(1, false);                  // the core
    // fibres: fine hairs leaving the edge, leaning along the stroke
    cx.strokeStyle = 'rgba(' + PAINT_INK_RGB + ',' + 0.55 * a + ')'; cx.lineWidth = 0.8;
    cx.beginPath();
    for (let i = 1; i < n - 1; i++) {
        const h1 = paintHash(seed, i * 3.1), h2 = paintHash(seed + 5, i * 1.7);
        if (h1 < 0.3)
            continue;
        const side = h2 < 0.5 ? 1 : -1, t = tan[i], ox = -t[1] * side, oy = t[0] * side, hw = width[i] / 2 * 0.9, len = 3 + 9 * h1, lean = 0.45 + 0.5 * h2, dir = h1 < 0.65 ? 1 : -1;
        const sx = pts[i][0] + ox * hw, sy = pts[i][1] + oy * hw, ex = sx + (ox * Math.sin(lean) + t[0] * dir * Math.cos(lean)) * len, ey = sy + (oy * Math.sin(lean) + t[1] * dir * Math.cos(lean)) * len;
        cx.moveTo(sx, sy);
        cx.quadraticCurveTo(sx + ox * len * 0.5, sy + oy * len * 0.5, ex, ey);
    }
    cx.stroke();
    // the blots: the pools (a clump of overlapping drops with a few satellite drops around it) ...
    for (const bl of blobs) {
        paintBlob(bl.x, bl.y, bl.r, bl.sd, PAINT_INK_RGB, 0.95 * a);
        if (bl.pool || bl === blobs[0])
            for (let j = 0; j < 6; j++) {
                const ang = paintHash(bl.sd, j * 1.9) * Math.PI * 2, d = bl.r * (1.15 + 0.9 * paintHash(bl.sd + 3, j));
                paintBlob(bl.x + Math.cos(ang) * d, bl.y + Math.sin(ang) * d, 1 + 2.6 * paintHash(bl.sd + 5, j), bl.sd + j, PAINT_INK_RGB, 0.85 * a);
            }
    }
    // ... and the splotches along the line: spatter beside it, and lumps of ink on it
    for (let i = 2; i < n - 2; i++) {
        const h = paintHash(seed + 2, i * 2.3);
        if (h < 0.66)
            continue;
        const t = tan[i], side = paintHash(seed + 3, i) < 0.5 ? 1 : -1, off = width[i] / 2 + 3 + 16 * paintHash(seed + 4, i), k = (h - 0.66) / 0.34;
        paintBlob(pts[i][0] - t[1] * off * side, pts[i][1] + t[0] * off * side, 1.1 + 3.6 * k, seed + i, PAINT_INK_RGB, 0.85 * a);
        if (h > 0.9) {
            paintBlob(pts[i][0] + t[0] * 5, pts[i][1] + t[1] * 5, W0 * (0.5 + 0.45 * paintHash(seed + 8, i)), seed + i * 7, PAINT_INK_RGB, 0.92 * a); // a fat blot on the line itself
            paintBlob(pts[i][0] - t[1] * (off + 7) * -side, pts[i][1] + t[0] * (off + 7) * -side, 1 + 1.6 * k, seed + i * 3, PAINT_INK_RGB, 0.8 * a);
        }
    }
    cx.restore();
}

function drawPaintWalls() {
    for (const s of statics) {
        if (s.type !== 'paint' || !s.pts || s.pts.length < 2)
            continue;
        const seed = (s.id * 7.31) % 97;
        const wet = s.form > 0 ? s.form / PAINT_FORM_T : 0; // 1 -> 0 while it hardens
        if (s.brk) { // broken: the line shakes and fades, ink drops fly from where it was hit
            const f = Math.max(0, (s.fade || 0) / PAINT_FADE), t = 1 - f;
            cx.save();
            cx.translate((paintHash(seed, Math.floor(t * 9)) - 0.5) * 4 * f, (paintHash(seed + 1, Math.floor(t * 9)) - 0.5) * 4 * f);
            paintBrush(s.pts, seed, 0.9 * f, s.pools);
            cx.restore();
            for (let i = 0; i < 14; i++) {
                const a = paintHash(seed, i) * Math.PI * 2, d = (10 + 46 * paintHash(seed + 6, i)) * Math.sqrt(t);
                paintBlob(s.brk.x + Math.cos(a) * d, s.brk.y + Math.sin(a) * d, 1.2 + 3 * paintHash(seed + 8, i) * f, seed + i, PAINT_INK_RGB, 0.9 * f);
            }
            cx.strokeStyle = 'rgba(' + PAINT_WASH_RGB + ',' + 0.55 * f + ')'; cx.lineWidth = 2 + 4 * f; // the slight blast
            cx.beginPath(); cx.arc(s.brk.x, s.brk.y, PAINT_BLAST_R * (s.reach || 1) * Math.sqrt(t), 0, 7); cx.stroke();
            continue;
        }
        const fadeOut = Math.max(0, Math.min(1, s.life / 1)); // the last second: it fades away
        paintBrush(s.pts, seed, (0.55 + 0.45 * (1 - wet)) * fadeOut, s.pools);
        if (wet > 0) { // the blast, as rings along the stroke while the ink is still wet
            const k = 1 - wet;
            for (const q of paintBlastPoints(s.pts)) {
                cx.strokeStyle = 'rgba(' + PAINT_WASH_RGB + ',' + 0.6 * wet + ')'; cx.lineWidth = 1.5 + 3.5 * wet;
                cx.beginPath(); cx.arc(q[0], q[1], PAINT_BLAST_R * (s.reach || 1) * (0.25 + 0.75 * Math.sqrt(k)), 0, 7); cx.stroke();
            }
        }
    }
}

function drawPaintFx() {
    for (const p of players) {
        const c = p.alive && p.casting('paint');
        if (!c)
            continue;
        const col = p.team === 0 ? '#42a5f5' : '#ef5350', tm = performance.now(), pulse = 0.5 + 0.5 * Math.sin(tm / 130);
        const live = paintTrim(c.pts, p).concat([[c.cx, c.cy]]); // (starting at your edge, as the wall will)
        paintBrush(live, (p.id * 13 + 3) % 97, 0.92, c.pools); // the stroke so far, wet
        // the brush: a ring in the team colour with a black tip, and the way it is heading
        cx.save();
        cx.lineCap = 'round';
        cx.strokeStyle = col; cx.lineWidth = 2.5; cx.globalAlpha = 0.7 + 0.3 * pulse;
        cx.beginPath(); cx.arc(c.cx, c.cy, 9 + 1.5 * pulse, 0, 7); cx.stroke();
        cx.globalAlpha = 1;
        cx.fillStyle = 'rgba(' + PAINT_INK_RGB + ',1)'; cx.strokeStyle = 'rgba(' + PAINT_WASH_RGB + ',.85)'; cx.lineWidth = 1.5;
        cx.beginPath(); cx.arc(c.cx, c.cy, 4.2, 0, 7); cx.fill(); cx.stroke();
        const sp = Math.hypot(c.cvx, c.cvy);
        if (sp > 20) { // a small flick of ink behind the brush, longer when it is fast
            const ux = c.cvx / sp, uy = c.cvy / sp;
            cx.strokeStyle = col; cx.globalAlpha = 0.55; cx.lineWidth = 2;
            cx.beginPath(); cx.moveTo(c.cx - ux * 13, c.cy - uy * 13); cx.lineTo(c.cx - ux * (13 + sp / 25), c.cy - uy * (13 + sp / 25)); cx.stroke();
        }
        cx.restore();
        // the ink bar above the painter's head: what is left in the tank
        const left = Math.max(0, Math.min(1, c.ink / (c.ink0 || PAINT_INK))), bw = 46, bh = 7, bx = p.x - bw / 2, by = p.y - p.r - 20, low = left < 0.2;
        cx.save();
        cx.fillStyle = 'rgba(226,214,190,.22)';
        cx.beginPath(); cx.roundRect(bx, by, bw, bh, 3.5); cx.fill();
        cx.fillStyle = 'rgba(' + PAINT_INK_RGB + ',1)';
        if (left > 0) {
            cx.beginPath(); cx.roundRect(bx, by, Math.max(bh, bw * left), bh, 3.5); cx.fill();
        }
        cx.strokeStyle = low ? (pulse > 0.5 ? '#ff6b5e' : '#a33') : 'rgba(226,214,190,.9)'; cx.lineWidth = 1.5;
        cx.beginPath(); cx.roundRect(bx, by, bw, bh, 3.5); cx.stroke();
        cx.restore();
    }
}
