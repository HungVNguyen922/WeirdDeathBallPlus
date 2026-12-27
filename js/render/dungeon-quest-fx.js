// RENDER - dungeon-quest-fx.js: draws what game/dungeon-quest.js adds: the compass clue, the forge / well / oracle, link puzzle pieces, ghosts, and the news banner. Read-only on `dungeon`.
function dgRing2(x, y, r, k, col) { // a hold-progress ring
    if (!(k > 0))
        return;
    cx.strokeStyle = col; cx.lineWidth = 5; cx.lineCap = 'round';
    cx.beginPath(); cx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, k)); cx.stroke();
}
function drawDungeonQuest() {
    const d = dungeon, c = d.pos, tm = performance.now();
    if (!c)
        return;
    cx.save();
    cx.textAlign = 'center';
    if (d.cleared && c.kind !== 'boss' && !c.clueRead) { // the compass, bobbing over the pike
        const s = dgClueSpot(c), y = s.y + Math.sin(tm / 300) * 4;
        cx.shadowColor = '#7ae7ff'; cx.shadowBlur = 16; cx.fillStyle = 'rgba(122,231,255,.25)';
        cx.beginPath(); cx.arc(s.x, y, 18, 0, 7); cx.fill();
        cx.shadowBlur = 0; cx.fillStyle = '#dffaff';
        cx.beginPath(); cx.moveTo(s.x, y - 14); cx.lineTo(s.x + 6, y); cx.lineTo(s.x, y + 14); cx.lineTo(s.x - 6, y); cx.fill();
        cx.font = dgFont('bold', 10); cx.fillText('CLUE \u00B7 HOLD GRAPPLE', s.x, y - 28);
        dgRing2(s.x, y, 24, d.clueHold / DG_DOOR_HOLD, '#7ae7ff');
    }
    if (d.cleared && ['forge', 'well', 'oracle'].includes(c.type)) {
        const s = dgFixture(), ready = dgCharges(c) > 0;
        cx.fillStyle = ready ? 'rgba(255,213,74,.3)' : 'rgba(150,150,150,.15)'; cx.strokeStyle = ready ? DG_GOLD : '#777'; cx.lineWidth = 3;
        cx.beginPath(); cx.roundRect(s.x - 26, s.y - 26, 52, 52, c.type === 'well' ? 26 : 8); cx.fill(); cx.stroke();
        cx.fillStyle = ready ? DG_GOLD : '#999'; cx.font = dgFont('800', 22);
        cx.fillText(c.type === 'forge' ? '\u2692' : c.type === 'well' ? '\u2665' : '\u25C9', s.x, s.y + 8);
        cx.font = dgFont('bold', 10);
        cx.fillText(DG_TYPE_NAMES[c.type] + (ready ? ' \u00B7 HOLD GRAPPLE' : ' \u00B7 NEEDS A SIGIL'), s.x, s.y - 34);
        dgRing2(s.x, s.y, 34, d.use / DG_DOOR_HOLD, DG_GOLD);
    }
    const L = d.link;
    if (L) {
        L.plates.forEach((s, i) => {
            cx.fillStyle = L.on[i] ? '#7dffa0' : '#c9b8f0'; cx.globalAlpha = L.on[i] ? 0.95 : 0.6;
            cx.fillRect(s.x - s.r, FLOOR_Y - 10, s.r * 2, 10);
            cx.globalAlpha = 1; cx.font = dgFont('bold', 10); cx.fillText('PLATE', s.x, FLOOR_Y - 18);
        });
        if (L.kind === 'twin') {
            for (const s of L.plates)
                dgRing2(s.x, FLOOR_Y - 46, 16, L.t / DG_LINK_TWIN_T, '#7dffa0');
        } else
            L.runes.forEach((s, i) => {
                const now = i === L.i, lit = i < L.i, live = now && L.on[0];
                cx.fillStyle = lit ? 'rgba(125,255,160,.6)' : live ? 'rgba(255,213,74,.35)' : 'rgba(150,130,200,.18)';
                cx.strokeStyle = lit ? '#7dffa0' : live ? DG_GOLD : '#6a5a90'; cx.lineWidth = 3; cx.setLineDash(now && !live ? [6, 6] : []);
                cx.beginPath(); cx.arc(s.x, s.y, 26, 0, 7); cx.fill(); cx.stroke(); cx.setLineDash([]);
                cx.fillStyle = '#fff'; cx.font = dgFont('800', 15); cx.fillText(String(i + 1), s.x, s.y + 5);
                if (now)
                    dgRing2(s.x, s.y, 34, L.t / DG_LINK_RUNE_T, '#7dffa0');
            });
    }
    for (const p of players) // ghosts
        if (p.dgDown) {
            cx.globalAlpha = 0.45; cx.fillStyle = p.color; cx.strokeStyle = '#fff'; cx.lineWidth = 2;
            cx.beginPath(); cx.arc(p.gx, p.gy + Math.sin(tm / 250 + p.id) * 3, p.r, 0, 7); cx.fill(); cx.stroke();
            cx.globalAlpha = 0.8; cx.fillStyle = '#fff'; cx.font = dgFont('bold', 10); cx.fillText('GHOST', p.gx, p.gy - p.r - 8);
        }
    cx.restore();
}
function drawDungeonNotes() {
    const d = dungeon;
    cx.save();
    cx.textAlign = 'center';
    const band = (text, y, col, px) => {
        cx.font = dgFont('800', px);
        const w = cx.measureText(text).width + 36;
        cx.fillStyle = 'rgba(12,6,24,.85)'; cx.beginPath(); cx.roundRect(W / 2 - w / 2, y - px, w, px * 1.8, 8); cx.fill();
        cx.fillStyle = col; cx.fillText(text, W / 2, y + px * 0.25);
    };
    if (d.ambushT > 0) {
        cx.fillStyle = 'rgba(255,40,40,' + 0.22 * Math.abs(Math.sin(performance.now() / 90)) + ')';
        cx.fillRect(0, 0, W, FLOOR_Y);
        band('AMBUSH!', 200, '#ff6b6b', 40);
    } else if (d.noteT > 0 && d.introT <= 0)
        band(d.note, 90, DG_GOLD, 18);
    else if (d.link && d.introT <= 0)
        band(d.link.kind === 'twin' ? 'Hold both plates at once' : 'One holds the plate, another lights the runes in order', 56, '#c9b8f0', 13);
    cx.restore();
}
function drawDungeonMapTag(c, x, y, s) { // the room type, and what a clue read there said
    const type = dgType(c);
    cx.textAlign = 'center';
    if (type && !(c.cleared && ['challenge', 'elite', 'treasure', 'link', 'sigil'].includes(type))) {
        cx.font = dgFont('bold', 8); cx.fillStyle = type === 'sigil' || type === 'boss' ? DG_GOLD : '#c9b8f0';
        cx.fillText(DG_TYPE_NAMES[type], x + s / 2, y + s - 5);
    }
    if (c.clue) {
        cx.font = dgFont('bold', 10); cx.fillStyle = '#7ae7ff';
        const arrows = { '0,-1': '\u2191', '0,1': '\u2193', '-1,0': '\u2190', '1,0': '\u2192', '-1,-1': '\u2196', '1,-1': '\u2197', '-1,1': '\u2199', '1,1': '\u2198' };
        cx.fillText((c.clue.label === 'BOSS' ? '\u2620' : '\u25C6') + (c.clue.dist !== undefined ? c.clue.dist : arrows[c.clue.dx + ',' + c.clue.dy] || ''), x + s / 2, y + 11);
    }
}
function dgRoomTitle(c) {
    if (c.kind === 'boss')
        return 'BOSS ROOM';
    if (c.cleared)
        return 'CONQUERED ROOM';
    const t = dgType(c);
    return t ? DG_TYPE_NAMES[t] + ' ROOM' : 'ROOM ' + (c.x + 1) + ',' + (c.y + 1);
}
function dgRoomHint(c) {
    if (c.cleared)
        return 'No enemies here. Take any door.';
    return c.kind === 'boss' ? 'Hit it with the ball. Goals hurt it twice as much.' : c.sigil ? 'Clear it to claim the sigil.' : c.type === 'link' ? 'Solve the puzzle together while they hunt you.'
        : c.type === 'challenge' ? 'Two waves.' : c.type === 'elite' ? 'Tougher enemies, a sure perk.' : 'Kill every enemy with the ball, or score the gold goal.';
}
