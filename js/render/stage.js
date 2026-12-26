// RENDER - stage augments: the "stage changed" banner, the small status pill (which stage, how close the next trigger is), the Foggy stage's fog, and the Safe Ball glow. The geometry of each stage
// is drawn by arena.js from the live terrain arrays; this file is only the extras. Read-only on game state (STG, stage, stageOn). Load order: after render/smoke.js, before render.js.

// FOG (Foggy stage): you only see what is within FOG_R of one of your own players. Like the smoke, this is a screen-level effect (the snapshot still holds everything), and the viewer is the
// same one the smoke uses: online = my seat's team, offline = the human team when the other team is all computer, and with two people on one screen nobody is hidden from anybody, so there the
// fog is only drawn as a haze. fogViewer() returns 0, 1 or null.
const fogViewer = () => (STG.fog ? smokeViewer() : null);
function fogEyes() { // the circles you can see in: your living players (if none is alive, where they fell, so the screen does not go blind in the middle of a point)
    const v = fogViewer(), mine = players.filter(p => p.team === v);
    return v === null ? [] : mine.some(p => p.alive) ? mine.filter(p => p.alive) : mine;
}
function fogBeginHide() { // everything drawn until fogEndHide is cut to the circles you can see in
    const eyes = fogEyes();
    if (!eyes.length)
        return false;
    cx.save();
    cx.beginPath();
    for (const p of eyes) {
        cx.moveTo(p.x + FOG_R, p.y);
        cx.arc(p.x, p.y, FOG_R, 0, Math.PI * 2);
    }
    cx.clip(); // (all the circles run the same way round, so the clip is their union)
    return true;
}
function fogEndHide(cut) {
    if (cut)
        cx.restore();
}
function drawFog() { // the fog itself: over the arena, with a clear soft-edged hole round each of your players
    if (!STG.fog)
        return;
    const eyes = fogEyes();
    cx.save();
    cx.beginPath();
    cx.rect(-OX, 0, CW, H + PIT);
    for (const p of eyes) {
        cx.moveTo(p.x + FOG_R, p.y);
        cx.arc(p.x, p.y, FOG_R, 0, Math.PI * 2, true);
    }
    cx.fillStyle = eyes.length ? 'rgba(146,160,178,0.8)' : 'rgba(146,160,178,0.2)';
    cx.fill('evenodd');
    for (const p of eyes) { // the soft rim inside each hole, so the edge of what you see is not a hard line
        const g = cx.createRadialGradient(p.x, p.y, FOG_R * 0.7, p.x, p.y, FOG_R);
        g.addColorStop(0, 'rgba(146,160,178,0)');
        g.addColorStop(1, 'rgba(146,160,178,0.8)');
        cx.fillStyle = g;
        cx.beginPath(); cx.arc(p.x, p.y, FOG_R, 0, Math.PI * 2); cx.fill();
    }
    cx.restore();
}

// SAFE BALL: a green ring on every ball while the death ball cannot kill.
function drawStageBallFx() {
    if (!STG.safe)
        return;
    const tm = performance.now() / 1000;
    cx.save();
    cx.strokeStyle = '#5cf2a4'; cx.shadowColor = '#5cf2a4'; cx.shadowBlur = 10; cx.lineWidth = 2.5;
    for (const b of [ball, ...decoys]) {
        cx.globalAlpha = 0.55 + 0.25 * Math.sin(tm * 5);
        cx.beginPath(); cx.arc(b.x, b.y, b.r + 5, 0, Math.PI * 2); cx.stroke();
    }
    cx.restore();
}

// BANNER + STATUS PILL. Drawn over the scene in arena coordinates (after drawSideChangeBanner).
function drawStageHud() {
    if (!stageActive())
        return;
    const id = STG.id, name = STAGE_NAMES[id] || id;
    cx.save();
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    // the status pill: always there, tucked in the net's gap at the top (the net's top is where nobody needs to read anything)
    const pillY = 15, trig = stage.chain > 0 ? '  ' + '●'.repeat(stage.chain) + '○'.repeat(Math.max(0, STAGE_COUNTER_N - stage.chain)) : stage.joustT > 0.3 ? '  joust ' + Math.round(100 * Math.min(1, stage.joustT / STAGE_JOUST_T)) + '%' : '';
    cx.font = '600 12px system-ui, sans-serif';
    const label = 'STAGE · ' + name.toUpperCase() + trig, tw = cx.measureText(label).width + 20;
    cx.globalAlpha = 0.72;
    cx.fillStyle = '#0b0e12';
    cx.beginPath(); cx.roundRect(NETX - tw / 2, pillY - 10, tw, 20, 10); cx.fill();
    cx.globalAlpha = 0.95;
    cx.fillStyle = id === 'normal' ? '#c9d3df' : '#ffd24a';
    cx.fillText(label, NETX, pillY + 0.5);
    // the banner: slides in from above, holds, fades out
    if (stage.fx > 0) {
        const prog = 1 - stage.fx / STAGE_BANNER_T, inn = Math.min(1, prog / 0.15), out = Math.min(1, stage.fx / 0.4), e = 1 - Math.pow(1 - inn, 3);
        const y = H * 0.2 - 40 * (1 - e), why = STAGE_WHY[stage.why] ? STAGE_WHY[stage.why].toUpperCase() + ' → ' : '';
        cx.globalAlpha = out * 0.9;
        cx.fillStyle = '#0b0e12';
        cx.beginPath(); cx.roundRect(NETX - 260, y - 34, 520, 68, 12); cx.fill();
        cx.globalAlpha = out;
        cx.strokeStyle = '#ffd24a'; cx.lineWidth = 2;
        cx.beginPath(); cx.roundRect(NETX - 260, y - 34, 520, 68, 12); cx.stroke();
        cx.fillStyle = '#ffd24a';
        cx.font = '800 30px system-ui, sans-serif';
        cx.fillText(name.toUpperCase(), NETX, y - 8);
        cx.fillStyle = '#c9d3df';
        cx.font = '500 13px system-ui, sans-serif';
        cx.fillText(why + (STAGE_BLURBS[id] || ''), NETX, y + 19);
    }
    cx.restore();
}
