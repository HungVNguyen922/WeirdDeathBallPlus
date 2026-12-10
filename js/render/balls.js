// RENDER - the death ball (and decoys, which look the same), the marionette pull effect, and the round / match banner. Read-only on game state.
function drawBall(b) { // the Death Ball sprite (decoys use it too): a glowing purple disc with two black squares centered in it (one turned 45 degrees) - their corners reach almost to the rim, so the purple is left as 8 wedges between 8 black spikes; it spins with the ball
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260); // slow glow pulse
    const R = b.r * 0.97;                                         // how far a black spike reaches (half the squares' diagonal)
    cx.save();
    cx.translate(b.x, b.y);
    cx.shadowColor = '#b36bff';
    cx.shadowBlur = 12 + 12 * pulse;
    cx.fillStyle = '#a04bf0';
    cx.beginPath();
    cx.arc(0, 0, b.r, 0, 7);
    cx.fill();
    cx.shadowBlur = 0;
    cx.fillStyle = '#000';
    for (let q = 0; q < 2; q++) {                                 // the two squares
        const h = R / Math.SQRT2;                                 // (a square of half-side h has its corners R from the center)
        cx.save();
        cx.rotate(b.th + q * Math.PI / 4);
        cx.fillRect(-h, -h, 2 * h, 2 * h);
        cx.restore();
    }
    cx.restore();
}
function drawPull(b) { // marionette: a ring and streaks in the caster's color behind the ball, fading over MARIONETTE_FX
    const q = b.pull;
    if (!q || q.t <= 0)
        return;
    const f = q.t / MARIONETTE_FX, nx = -q.uy, ny = q.ux;
    cx.save();
    cx.globalCompositeOperation = 'lighter';
    cx.lineCap = 'round';
    cx.strokeStyle = q.col; cx.shadowColor = q.col; cx.shadowBlur = 12;
    cx.globalAlpha = 0.7 * f; cx.lineWidth = 2;
    cx.beginPath(); cx.arc(b.x, b.y, b.r + (1 - f) * 22, 0, 7); cx.stroke();
    for (const o of [-0.7, 0, 0.7]) {
        const len = (22 + 70 * f) * (o ? 0.8 : 1);
        cx.globalAlpha = 0.8 * f * (o ? 0.7 : 1);
        cx.lineWidth = o ? 2 : 6;
        cx.beginPath();
        line(b.x + nx * o * b.r, b.y + ny * o * b.r, b.x + nx * o * b.r - q.ux * len, b.y + ny * o * b.r - q.uy * len);
        cx.stroke();
    }
    cx.restore();
}
function drawZap(b) { // AERIAL COUNTER BOOST release: the golden triangles the player charged up with burst out of the ball in an explosion. A white-gold flash and a shock ring at first, then the triangles
    // (the same shape, colours and glow as the ones that orbit the player while charging, only more of them, bigger and faster) fly out in every direction, tumbling, slowing as they go and fading.
    // Nothing is stored: every triangle is a pure function of how far through the effect we are (u) and its own number.
    const f = b.zapFx || 0;
    if (f <= 0.01)
        return;
    const u = 1 - f, hash = (i, k) => { const t = Math.sin((i + 1) * 127.1 + k * 311.7) * 43758.5453; return t - Math.floor(t); }, sp = Math.atan2(b.vy, b.vx);
    cx.save();
    cx.globalCompositeOperation = 'lighter';
    const fl = Math.max(0, 1 - u * 3.5); // the flash, over the first third
    if (fl > 0) {
        const g = cx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 3.6);
        g.addColorStop(0, 'rgba(255,250,220,' + 0.95 * fl + ')'); g.addColorStop(0.45, 'rgba(255,200,60,' + 0.55 * fl + ')'); g.addColorStop(1, 'rgba(255,150,20,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(b.x, b.y, b.r * 3.6, 0, 7); cx.fill();
    }
    const ease = 1 - Math.pow(1 - u, 2.4); // fast out of the blast, slowing down
    cx.strokeStyle = '#ffd24a'; cx.lineWidth = 3 * (1 - u) + 0.5; cx.globalAlpha = Math.min(1, f * 2) * 0.8; // the shock ring
    cx.beginPath(); cx.arc(b.x, b.y, b.r + ease * b.r * 5.5, 0, 7); cx.stroke();
    cx.shadowColor = '#ff8a1a'; cx.shadowBlur = 8;
    const tri = (x, y, ang, sz) => { // a triangle pointing along ang (the same one the charge-up draws)
        cx.beginPath();
        cx.moveTo(x + Math.cos(ang) * sz, y + Math.sin(ang) * sz);
        cx.lineTo(x + Math.cos(ang + 2.4) * sz * 0.75, y + Math.sin(ang + 2.4) * sz * 0.75);
        cx.lineTo(x + Math.cos(ang - 2.4) * sz * 0.75, y + Math.sin(ang - 2.4) * sz * 0.75);
        cx.closePath(); cx.fill();
    };
    const N = 40, k = b.r / BALL_R; // (scaled with the ball: Large / Small Ball)
    for (let i = 0; i < N; i++) {
        const a = i * 2.39996 + 0.9 * (hash(i, 1) - 0.5), // spread evenly round the ball (the golden angle), jittered
            back = i % 4 === 0 ? 1 : 0, // a few more of them trail behind the ball's flight, where it has just come from
            ang = back ? sp + Math.PI + (hash(i, 2) - 0.5) * 1.6 : a,
            reach = (back ? 50 + 50 * hash(i, 3) : 26 + 62 * hash(i, 4)) * k, // how far out this one flies
            d = b.r * 0.5 + ease * reach,
            tumble = ang + u * (3 + 6 * hash(i, 5)) * (hash(i, 6) < 0.5 ? -1 : 1);
        cx.globalAlpha = Math.min(1, f * 1.8) * (0.55 + 0.45 * hash(i, 7));
        cx.fillStyle = i % 3 ? (i % 2 ? '#ffb21f' : '#ff9b2e') : '#ffe45a';
        tri(b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d, tumble, (4.5 + 5 * hash(i, 8)) * k * (1 - 0.45 * u));
    }
    cx.restore();
}
function drawSpinSwirl(b) { // Pong: comet tails circle the ball in the direction it spins (clockwise for + spin), fastest and brightest right after the cast, fading out with the boost
    const f = b.wBoost || 0;
    if (f <= 0.01 || Math.abs(b.w) < 0.05)
        return;
    const dir = b.w >= 0 ? 1 : -1, tm = performance.now() / 1000, a0 = Math.min(1, f * 2.5);
    cx.save();
    cx.lineCap = 'round';
    for (let k = 0; k < 3; k++) { // three tails, each with its own radius so they braid round the ball
        const R = b.r + 7 + k * 5 + 2.5 * Math.sin(tm * 6 + k * 2), head = dir * tm * (7 + 6 * f) + k * Math.PI * 2 / 3;
        for (let j = 0; j < 10; j++) { // the tail: short arcs behind the head, thinner and fainter the further back
            const t0 = head - dir * j * 0.16, t1 = head - dir * (j + 1) * 0.16 - dir * 0.02;
            cx.strokeStyle = '#e6d6ff';
            cx.globalAlpha = a0 * (1 - j / 10) * 0.9;
            cx.lineWidth = 4 - j * 0.28;
            cx.beginPath();
            cx.arc(b.x, b.y, R, Math.min(t0, t1), Math.max(t0, t1)); // (always drawn low -> high angle: a tiny arc, never the long way round)
            cx.stroke();
        }
    }
    cx.restore();
}
function drawBalls() { // speed lines, decoys, then the death ball on top
    drawTrail(ball);
    for (const d of decoys)
        drawTrail(d);
    for (const d of decoys) { // decoys look exactly like the death ball (under it), plus an optional ring in their caster's color
        drawBall(d);
        if (DECOY_TELL || d.swarm) { // (a swarm ball always wears its owner's ring, so you can tell it from the real one)
            cx.save();
            cx.strokeStyle = d.team === 0 ? '#42a5f5' : '#ef5350'; cx.lineWidth = 2; cx.globalAlpha = 0.9;
            cx.setLineDash([4, 4]); cx.lineDashOffset = -performance.now() / 80;
            cx.beginPath(); cx.arc(d.x, d.y, d.r + 6, 0, 7); cx.stroke();
            cx.restore();
        }
    }
    drawBall(ball);
    drawSpinSwirl(ball);
    drawZap(ball);
    drawPull(ball);
    for (const d of decoys) if (d.swarm) drawPull(d);
}
function drawMessage() { // round / match banner
    cx.textAlign = 'center';
    cx.font = 'bold 30px system-ui, sans-serif';
    if (msg) {
        cx.fillStyle = '#fff';
        cx.font = 'bold 34px system-ui, sans-serif';
        cx.fillText(msg, W / 2, H / 2 - 40);
    }
}


