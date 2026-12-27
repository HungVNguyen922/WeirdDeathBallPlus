// RENDER - the static arena: background, floor (follows the seesaw), goal juts, tunnels, hatchets, net.
function drawOutside() { // tunnels, threshold lines and hatchets, mirrored on both sides
    const tm = performance.now();
    cx.lineWidth = 3;
    cx.fillStyle = TERRAIN;
    cx.fillRect(0, FLOOR_Y, W, PIT + H - FLOOR_Y); // base under the arena floor
    const gy0 = STG.wallless ? 0 : GOAL_Y0; // top of the goal mouth: the ceiling normally, the ceiling still in Wallless (the wall above the goal is gone, so the goal reaches all the way up)
    for (const side of [0, 1]) {
        const s = side === 0 ? -1 : 1, base = side === 0 ? 0 : W, X = d => base + s * d, lift = sawY(base);
        col = teamColor(sideSwap(side)), far = slopeY(OUT_D) + lift, fp = [0, PAD_D0, OUT_D].map(d => [X(d), slopeY(d) + lift]);
        cx.fillStyle = TERRAIN; // solid mass over the tunnel... (none in Wallless)
        if (!STG.wallless)
            cx.fillRect(side === 0 ? -OX : W, 0, OX, GOAL_Y0);
        cx.beginPath(); // ...and under its sloped floor (it carries on past the threshold)
        fp.forEach(([x, y], i) => (i ? cx.lineTo(x, y) : cx.moveTo(x, y))); cx.lineTo(X(OX), far); cx.lineTo(X(OX), H + PIT); cx.lineTo(X(0), H + PIT);
        cx.closePath(); cx.fill();
        cx.fillStyle = '#07090c'; // void past the threshold
        cx.fillRect(Math.min(X(OUT_D), X(OX)), gy0, OX - OUT_D, far - gy0);
        const tg = cx.createLinearGradient(X(0), 0, X(OUT_D), 0); // tunnel glows in the defending team's color, stronger toward the line
        tg.addColorStop(0, col + '10'); tg.addColorStop(1, col + '38');
        cx.fillStyle = tg;
        cx.beginPath();
        cx.moveTo(X(0), gy0); cx.lineTo(X(OUT_D), gy0);
        for (let i = fp.length - 1; i >= 0; i--) cx.lineTo(fp[i][0], fp[i][1]);
        cx.closePath(); cx.fill();
        cx.strokeStyle = EDGE; cx.lineWidth = 6; // the goal's ceiling: as thick as the jut's walls next to it (drawArena)
        if (!STG.wallless) {
            cx.beginPath();
            line(base, GOAL_Y0, X(OX), GOAL_Y0);
            cx.stroke();
        }
        cx.lineWidth = 6; // the floor outline (as thick as the platforms): the scoop's face toward the goal (the lip from the goal's bottom down to where the hatchet starts), the hatchet and the strip at its foot
        cx.beginPath();
        cx.moveTo(X(0), GOAL_Y1 + lift);
        fp.forEach(([x, y]) => cx.lineTo(x, y)); cx.lineTo(X(OX), far);
        cx.stroke();
        // threshold line
        const lf = hud.line[side];
        cx.save();
        cx.strokeStyle = col; cx.lineWidth = 4 + 6 * lf; cx.shadowColor = col; cx.shadowBlur = 14 + 26 * lf;
        cx.setLineDash(lf > 0.05 ? [] : [14, 8]);
        cx.beginPath(); line(X(OUT_D), gy0, X(OUT_D), far); cx.stroke();
        cx.restore();
        // hatchet: the floor's 45-degree section, with a glowing plate on it facing up and out
        const A = padA(side), B = padB(side), pf = padFlash[side];
        const Tx = s * Math.cos(PAD_ANG), Ty = Math.sin(PAD_ANG), Nx = s * Math.sin(PAD_ANG), Ny = -Math.cos(PAD_ANG); // along the plate (outward/down) and its up-and-out normal
        cx.save();
        cx.shadowColor = '#ffb020'; cx.shadowBlur = 10 + 24 * pf;
        cx.fillStyle = '#ffb020';
        cx.beginPath();
        cx.moveTo(A.x, A.y + lift); cx.lineTo(B.x, B.y + lift); cx.lineTo(B.x - Nx * PAD_LIFT, B.y - Ny * PAD_LIFT + lift); cx.lineTo(A.x - Nx * PAD_LIFT, A.y - Ny * PAD_LIFT + lift);
        cx.closePath(); cx.fill();
        cx.fillStyle = 'rgba(255,255,255,' + 0.85 * pf + ')';
        cx.fill();
        cx.restore();
        const nch = Math.max(3, Math.round(PAD_LEN / 40)); // one chevron per ~40 u of plate
        for (let i = 0; i < nch; i++) { // chevrons pointing the way the hatchet launches
            const u = (i + 0.5) / nch, px = A.x + (B.x - A.x) * u + Nx * 13, py = A.y + (B.y - A.y) * u + lift + Ny * 13;
            cx.strokeStyle = 'rgba(255,205,90,' + (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tm / 140 - i * 1.1))) + ')';
            cx.lineWidth = 2.5;
            cx.beginPath();
            cx.moveTo(px - Tx * 6 - Nx * 4, py - Ty * 6 - Ny * 4);
            cx.lineTo(px + Nx * 4, py + Ny * 4);
            cx.lineTo(px + Tx * 6 - Nx * 4, py + Ty * 6 - Ny * 4);
            cx.stroke();
        }
    }
}
function drawArena() { // background, terrain, goals, net line
    cx.fillStyle = '#0b0e12'; // out of bounds
    cx.fillRect(-OX, 0, CW, H + PIT);
    cx.fillStyle = '#14181d';
    cx.fillRect(0, 0, W, FLOOR_Y); // (down to the floor, which is deeper than H in the Trench stage)
    if (!STG.room) { // the dungeon room has no team sides or goal mouths
        cx.fillStyle = 'rgba(' + sideRgb(0) + ',' + TINT + ')'; // each side is lightly tinted in its team color
        cx.fillRect(0, 0, NETX, FLOOR_Y);
        cx.fillStyle = 'rgba(' + sideRgb(1) + ',' + TINT + ')';
        cx.fillRect(NETX, 0, NETX, FLOOR_Y);
        if (STG.sky) { // Sky Boost: the top half, where a shot gets the free boost, is a lighter shade of each team's colour
            for (const side of [0, 1]) {
                cx.fillStyle = 'rgba(' + sideRgb(side) + ',0.11)';
                cx.fillRect(side === 0 ? 0 : NETX, 0, NETX, FLOOR_Y / 2);
                cx.fillStyle = 'rgba(255,255,255,0.045)';
                cx.fillRect(side === 0 ? 0 : NETX, 0, NETX, FLOOR_Y / 2);
            }
            cx.save();
            cx.strokeStyle = 'rgba(255,255,255,.2)'; cx.lineWidth = 2; cx.setLineDash([10, 10]);
            cx.beginPath(); cx.moveTo(0, FLOOR_Y / 2); cx.lineTo(W, FLOOR_Y / 2); cx.stroke();
            cx.restore();
        }
        drawOutside();
    }
    const fillC = STG.ice ? '#17324a' : TERRAIN, edgeC = STG.ice ? '#a8ecff' : EDGE; // Ice: the platforms turn glassy blue
    cx.fillStyle = fillC;
    cx.strokeStyle = edgeC;
    cx.lineWidth = 6; // the scoops, the floor between them and the pike: as thick as the other platforms
    const sl = sawY(0), sr = sawY(W); // each ramp lifts as one block (its pop weight is 1 over the whole ramp)
    for (const pts of [[[0, GOAL_Y1 + sl], [RUN, FLOOR_Y + sl], [RUN, FLOOR_Y], [0, FLOOR_Y]], [[W, GOAL_Y1 + sr], [W - RUN, FLOOR_Y + sr], [W - RUN, FLOOR_Y], [W, FLOOR_Y]], PEAK]) {
        cx.beginPath();
        pts.forEach(([x, y], i) => (i ? cx.lineTo(x, y) : cx.moveTo(x, y)));
        cx.closePath();
        cx.fill();
        if (pts === PEAK)
            cx.stroke();
        else {
            cx.beginPath();
            cx.moveTo(pts[0][0], pts[0][1]);
            cx.lineTo(pts[1][0], pts[1][1]);
            cx.stroke();
        }
    }
    cx.beginPath(); // the floor between the ramps follows the quake
    for (let x = RUN; x <= W - RUN; x += 8)
        x === RUN ? cx.moveTo(x, FLOOR_Y + sawY(x)) : cx.lineTo(x, FLOOR_Y + sawY(x));
    cx.lineTo(W - RUN, FLOOR_Y);
    cx.lineTo(RUN, FLOOR_Y);
    cx.closePath();
    cx.fill();
    cx.beginPath();
    for (let x = RUN; x <= W - RUN; x += 8)
        x === RUN ? cx.moveTo(x, FLOOR_Y + sawY(x)) : cx.lineTo(x, FLOOR_Y + sawY(x));
    cx.stroke();
    if (STG.room) { // the dungeon: the scoops and pike mirrored onto the ceiling are filled like the ones on the floor (their outlines are LEDGES, drawn below)
        cx.fillStyle = fillC;
        for (const pts of [[[0, 0], [0, H - GOAL_Y1], [RUN, 0]], [[W, 0], [W, H - GOAL_Y1], [W - RUN, 0]], PEAK.map(([x, y]) => [x, H - y])]) {
            cx.beginPath();
            pts.forEach(([x, y], i) => (i ? cx.lineTo(x, y) : cx.moveTo(x, y)));
            cx.closePath();
            cx.fill();
        }
    }
    cx.fillStyle = TERRAIN; // the juts over the goals (Wallless has none). They are walls, not platforms, so Ice leaves them alone
    if (!STG.wallless) {
        cx.fillRect(0, 0, PL, GOAL_Y0);
        cx.fillRect(W - PL, 0, PL, GOAL_Y0);
    }
    drawKeyHints();
    if (!STG.room) { // the dungeon room has no team sides or goal mouths
        cx.fillStyle = STG.enclosed ? TERRAIN : 'rgba(' + sideRgb(0) + ',.35)'; // the goal barrier (solid when Enclosed has sealed the goals)
        const gTop = STG.wallless ? 0 : GOAL_Y0; // (Wallless: the goal mouth reaches the ceiling)
        cx.fillRect(0, gTop, STG.enclosed ? 6 : 10, GOAL_Y1 - gTop);
        const sealedR = STG.enclosed || STG.sealR; // (the boss' goal alone can be sealed)
        cx.fillStyle = sealedR ? TERRAIN : 'rgba(' + sideRgb(1) + ',.35)';
        cx.fillRect(W - (sealedR ? 6 : 10), gTop, sealedR ? 6 : 10, GOAL_Y1 - gTop);
    }
    cx.strokeStyle = edgeC;
    cx.lineWidth = 6;
    cx.beginPath();
    const cl = STG.wallless ? 0 : PL - 3; // the ceiling's outline runs between the walls (the jut faces), and only out to the veil when there are no walls (Wallless)
    line(cl, 0, W - cl, 0);
    line(0, FLOOR_Y, W, FLOOR_Y);
    cx.stroke();
    if (STG.deadly) { // the floor kills: a hot red edge along all of it
        cx.save();
        cx.strokeStyle = '#ff1744'; cx.shadowColor = '#ff1744'; cx.shadowBlur = 16; cx.lineWidth = 5;
        cx.globalAlpha = 0.65 + 0.25 * Math.sin(performance.now() / 260);
        cx.beginPath();
        line(0, FLOOR_Y, W, FLOOR_Y);
        for (const sg of SEGS)
            line(sg[0], sg[1], sg[2], sg[3]);
        cx.stroke();
        cx.restore();
    }
    cx.strokeStyle = STG.bouncy ? '#ffb020' : EDGE; // the walls and ceiling glow like the hatchet while they bounce
    cx.lineWidth = 6;
    if (STG.bouncy) { cx.save(); cx.shadowColor = '#ffb020'; cx.shadowBlur = 14; }
    cx.beginPath();
    if (STG.bouncy)
        line(STG.wallless ? 0 : PL - 3, 0, STG.wallless ? W : W - PL + 3, 0); // (the ceiling again, in the bounce colour)
    for (const sg of LEDGES) // the goal juts, the seals over the goals, and the Midline Island, as the collision sees them
        if (sg.wall)
            line(sg[0], sg[1], sg[2], sg[3]);
    cx.stroke();
    if (STG.bouncy) cx.restore();
    if (STG.island) { // the floating slabs
        cx.fillStyle = fillC; cx.strokeStyle = edgeC; cx.lineWidth = 3;
        for (const x0 of [NETX / 2, NETX + NETX / 2]) {
            cx.beginPath(); cx.roundRect(x0 - ISLAND_LEN / 2, ISLAND_Y - ISLAND_H / 2, ISLAND_LEN, ISLAND_H, 4); cx.fill(); cx.stroke();
        }
    }
    drawNet();
}
function drawNet() { // every piece of the net, as the collision has it (Broken Net: two pieces with a hole, Horizontal Net: two pieces across the arena, No Net: none)
    const vertical = STG.net !== 'horizontal', cuts = [];
    cx.strokeStyle = 'rgba(255,255,255,.35)';
    cx.lineWidth = 3;
    cx.fillStyle = 'rgba(255,255,255,.07)'; // the gap at the top of the net: a faint lit doorway
    if (STG.net === 'horizontal')
        cx.fillRect(NETX - NET_GAP_CLASSIC / 2, HORIZ_NET_Y - 5, NET_GAP_CLASSIC, 10);
    else if (NETSEGS.length && NET_TOP > 0)
        cx.fillRect(NETX - 5, 0, 10, NET_TOP);
    cx.setLineDash([6, 6]);
    cx.beginPath();
    for (const s of NETSEGS) {
        line(s[0], s[1], s[2], s[3]);
        for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) // a cap on every cut end (not where the net meets the ceiling, the floor or a wall), so the edge of the gap reads clearly
            if (y > 0 && y < NET_BOT && x > 0 && x < W || (!vertical && x > 0 && x < W))
                cuts.push([x, y]);
    }
    cx.stroke();
    cx.setLineDash([]);
    cx.strokeStyle = 'rgba(255,255,255,.75)';
    cx.lineWidth = 4;
    cx.lineCap = 'round';
    cx.beginPath();
    for (const [x, y] of cuts)
        vertical ? line(x - 7, y, x + 7, y) : line(x, y - 7, x, y + 7);
    cx.stroke();
    cx.lineCap = 'butt';
}

// QUAKE graphic (the seesaw floor popping up): dust rings and cracks where the slam landed, debris thrown up, a bright pulse racing along the floor to the end that
// pops, and dust and grit streaming off that raised end. Display only: it reads quakeFx (set by sawHit) and the live floor shape, and never writes anything.
function drawQuakeFx() {
    const q = quakeFx;
    if (q.t <= 0)
        return;
    const u = 1 - q.t / QUAKE_FX_T, s = q.s, hitSide = q.x < NETX ? 0 : 1, popSide = 1 - hitSide, fade = 1 - u;
    const fy = x => FLOOR_Y + sawY(x); // the floor's surface at x, following the quake
    const rnd = (i, k) => { const t = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return t - Math.floor(t); }; // fixed "random" numbers: no flicker between frames
    cx.save();
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    cx.shadowColor = 'rgba(255,240,200,.8)'; cx.shadowBlur = 8;
    // 1) where the slam landed: two flat shock rings, and cracks running down into the floor
    const hx = q.x, hy = fy(hx);
    for (let i = 0; i < 2; i++) {
        const v = Math.min(1, Math.max(0, (u - i * 0.12) / 0.55));
        if (v <= 0 || v >= 1) continue;
        cx.globalAlpha = (1 - v) * 0.85; cx.strokeStyle = i ? '#cfc4a8' : '#fff6dc'; cx.lineWidth = 1.5 + 3.5 * (1 - v);
        cx.beginPath(); cx.ellipse(hx, hy, 14 + v * (80 + 110 * s), 3 + v * (8 + 9 * s), 0, Math.PI, 2 * Math.PI); cx.stroke();
    }
    cx.shadowBlur = 0; cx.strokeStyle = '#fff6dc'; cx.lineWidth = 1.5; cx.globalAlpha = fade * fade * 0.7;
    for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.18 + 0.64 * i / 4) + (rnd(i, 1) - 0.5) * 0.2, len = (16 + 26 * s) * (0.6 + 0.6 * rnd(i, 2)), m = len * 0.5;
        cx.beginPath(); cx.moveTo(hx, hy + 1);
        cx.lineTo(hx + Math.cos(a) * m + (rnd(i, 3) - 0.5) * 6, hy + Math.sin(a) * m);
        cx.lineTo(hx + Math.cos(a) * len, hy + Math.sin(a) * len); cx.stroke();
    }
    // 2) debris thrown up from the impact (simple ballistic arcs)
    const t = u * QUAKE_FX_T;
    cx.fillStyle = '#d8cfb8';
    for (let i = 0; i < 4 + Math.round(6 * s); i++) {
        const vx = (rnd(i, 4) - 0.5) * 220, vy = -(90 + 200 * rnd(i, 5)) * (0.5 + 0.7 * s);
        const x = hx + vx * t, y = hy - 2 + vy * t + 300 * t * t;
        if (y > fy(x)) continue; // it has landed in the floor
        cx.globalAlpha = Math.min(1, fade * 1.6); cx.save(); cx.translate(x, y); cx.rotate(t * (6 + 10 * rnd(i, 6)));
        const w = 2 + 2.5 * rnd(i, 7); cx.fillRect(-w / 2, -w / 2, w, w * 0.7); cx.restore();
    }
    // 3) the pulse: a bright streak racing along the floor from the hit to the end that pops
    const span = SAW_HALF - SAW_RAMP; // the zone that pops at full height
    const tx = popSide === 1 ? W - Math.min(60, span / 2) : Math.min(60, span / 2), run = Math.min(1, u / 0.35), px = hx + (tx - hx) * run, dir = Math.sign(tx - hx) || 1;
    cx.shadowColor = '#fff2c0'; cx.shadowBlur = 10; cx.strokeStyle = '#fff6dc'; cx.lineWidth = 5 - 2.5 * u; cx.globalAlpha = Math.min(1, fade * 1.3) * (0.6 + 0.4 * s);
    cx.beginPath();
    for (let x = px, n = 0; n <= 16 && (x - hx) * dir >= 0; x -= dir * 8, n++)
        n === 0 ? cx.moveTo(x, fy(x) - 2) : cx.lineTo(x, fy(x) - 2);
    cx.stroke();
    // 4) the popping end: grit and dust streaming up off the raised floor, and a glow on its edge, once the pulse gets there
    const arrive = Math.min(1, Math.max(0, (u - 0.25) / 0.2)), x0 = popSide === 1 ? W - span : 0, wide = span / 120; // the zone that pops at full height: Full Quake's is the whole flat floor, so it is wider and gets more grit
    if (arrive > 0) {
        const lift = Math.min(1, sawQ(popSide) / 14);
        cx.shadowBlur = 8; cx.strokeStyle = '#fff2c0'; cx.lineWidth = 3; cx.globalAlpha = arrive * Math.min(1, fade * 1.4) * (0.4 + 0.6 * lift);
        cx.beginPath(); for (let x = x0; x <= x0 + span; x += 8) x === x0 ? cx.moveTo(x, fy(x) - 3) : cx.lineTo(x, fy(x) - 3); cx.stroke();
        cx.shadowBlur = 0; cx.fillStyle = '#e8e0cc';
        for (let i = 0; i < Math.round((6 + 8 * s) * wide); i++) {
            const ph = (u * 1.6 + rnd(i, 8)) % 1, x = x0 + span * rnd(i, 9) + (rnd(i, 10) - 0.5) * 16 * ph, y = fy(x) - 4 - ph * (26 + 34 * s) * (0.5 + rnd(i, 11));
            cx.globalAlpha = arrive * Math.min(1, fade * 1.5) * (1 - ph) * 0.95;
            cx.beginPath(); cx.arc(x, y, 1.8 + 3 * ph * rnd(i, 12), 0, 7); cx.fill();
        }
        cx.strokeStyle = '#fff6dc'; cx.lineWidth = 2.2; // speed lines straight up off the raised end
        for (let i = 0, n = Math.max(5, Math.round(5 * wide)); i < n; i++) {
            const x = x0 + span * (0.1 + 0.8 * i / (n - 1)), ph = (u * 2 + i * 0.37) % 1, y = fy(x) - 8 - ph * 30 * (0.5 + s);
            cx.globalAlpha = arrive * Math.min(1, fade * 1.5) * (1 - ph) * (0.35 + 0.5 * lift);
            cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x, y - 6 - 8 * s); cx.stroke();
        }
    }
    cx.restore();
}
