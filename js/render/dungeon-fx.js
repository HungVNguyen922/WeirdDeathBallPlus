// RENDER - dungeon-fx.js: everything the DUNGEON mode (game/dungeon.js) draws: the goal panel and the doors, the enemies and their attacks, the lives plaque under the floor, and the
// screens (room banner, rewards, the fade between rooms, the map, run over / run clear). Display only: it reads `dungeon` and never writes it.
const DG_GOLD = '#ffd54a', DG_DOOR = '#7ae7ff', DG_BG = 'rgba(12,6,24,.97)';
const dgFont = (w, px) => w + ' ' + px + 'px system-ui, sans-serif';

function dgSide(g) { // the panel as a rectangle on the room's edge
    const T = 12;
    if (g.side === 'L') return [0, g.a, T, g.b - g.a];
    if (g.side === 'R') return [W - T, g.a, T, g.b - g.a];
    if (g.side === 'U') return [g.a, 0, g.b - g.a, T];
    return [g.a, FLOOR_Y - T, g.b - g.a, T];
}
function drawDungeonShrine() {
    const c = dungeon.pos;
    if (!c.shrine)
        return;
    const y = FLOOR_Y - 70, ready = !c.shrineUsed;
    cx.fillStyle = ready ? 'rgba(125,255,160,.25)' : 'rgba(150,150,150,.15)';
    cx.beginPath(); cx.arc(NETX, y, 26, 0, 7); cx.fill();
    cx.fillStyle = ready ? '#7dffa0' : '#777';
    cx.fillRect(NETX - 4, y - 14, 8, 28); cx.fillRect(NETX - 14, y - 4, 28, 8);
}
function drawDungeonBack() {
    drawDungeonShrine();
    drawDungeonQuest(); // the compass clue, forge / well / oracle, link puzzle pieces and ghosts
    const d = dungeon, tm = performance.now();
    if (!d.pos)
        return;
    cx.save();
    if (d.goal && !d.cleared) { // the goal: a gold panel with a pulse, and a label
        const [x, y, w, h] = dgSide(d.goal), pu = 0.6 + 0.4 * Math.sin(tm / 260);
        cx.shadowColor = DG_GOLD; cx.shadowBlur = 18 * pu;
        cx.fillStyle = DG_GOLD; cx.globalAlpha = 0.5 + 0.4 * pu;
        cx.fillRect(x, y, w, h);
        cx.globalAlpha = 0.12;
        const gx = d.goal.side === 'L' ? 0 : d.goal.side === 'R' ? W : x + w / 2, gy = d.goal.side === 'U' ? 0 : d.goal.side === 'D' ? FLOOR_Y : y + h / 2;
        const gr = cx.createRadialGradient(gx, gy, 4, gx, gy, 150);
        gr.addColorStop(0, DG_GOLD); gr.addColorStop(1, 'rgba(255,213,74,0)');
        cx.fillStyle = gr; cx.fillRect(0, 0, W, FLOOR_Y);
        cx.shadowBlur = 0; cx.globalAlpha = 0.9; cx.fillStyle = DG_GOLD;
        cx.font = dgFont('bold', 11); cx.textAlign = 'center';
        const lx = d.goal.side === 'L' ? 46 : d.goal.side === 'R' ? W - 46 : x + w / 2, ly = d.goal.side === 'U' ? 30 : d.goal.side === 'D' ? FLOOR_Y - 20 : y + h / 2 + 4;
        cx.fillText('GOAL', lx, ly);
    }
    for (const dir of d.sealed || []) { // the boss door before enough sigils
        const g = dir === 'L' || dir === 'R' ? { side: dir, a: H / 3, b: 2 * H / 3 } : { side: dir, a: W / 3, b: 2 * W / 3 }, [x, y, w, h] = dgSide(g);
        cx.globalAlpha = 1; cx.fillStyle = 'rgba(200,50,60,.75)'; cx.fillRect(x, y, w, h);
        cx.fillStyle = '#ff9a9a'; cx.font = dgFont('bold', 10); cx.textAlign = 'center';
        const lx = dir === 'L' ? 62 : dir === 'R' ? W - 62 : x + w / 2, ly = dir === 'U' ? 40 : dir === 'D' ? FLOOR_Y - 30 : y + h / 2 + 4;
        cx.fillText('BOSS \u00B7 NEEDS ' + DG_SIGILS_NEEDED + ' SIGILS', lx, ly);
    }
    for (const dir of ['L', 'R', 'U', 'D']) { // the doors: a frame in the middle third of every side that leads somewhere
        if (!d.doors.includes(dir))
            continue;
        const g = dir === 'L' || dir === 'R' ? { side: dir, a: H / 3, b: 2 * H / 3 } : { side: dir, a: W / 3, b: 2 * W / 3 };
        const [x, y, w, h] = dgSide(g), mine = d.exitDir === null || d.exitDir === dir;
        cx.globalAlpha = 1;
        if (!d.doorsOpen) { // sealed until the room is clear
            cx.fillStyle = 'rgba(90,40,60,.65)'; cx.fillRect(x, y, w, h);
            cx.strokeStyle = '#7a3a4a'; cx.lineWidth = 2; cx.strokeRect(x, y, w, h);
            continue;
        }
        cx.shadowColor = DG_DOOR; cx.shadowBlur = mine ? 16 : 0;
        cx.fillStyle = mine ? DG_DOOR : '#35404a';
        cx.globalAlpha = mine ? 0.55 + 0.35 * Math.sin(tm / 200) : 0.7;
        cx.fillRect(x, y, w, h);
        cx.globalAlpha = 1; cx.shadowBlur = 0;
        const n = dgNeighbour(d.pos, dir);
        cx.fillStyle = mine ? '#dffaff' : '#7d8a96'; cx.font = dgFont('bold', 10); cx.textAlign = 'center';
        const lx = dir === 'L' ? 46 : dir === 'R' ? W - 46 : x + w / 2, ly = dir === 'U' ? 28 : dir === 'D' ? FLOOR_Y - 18 : y + h / 2 + 4;
        const type = n && dgType(n), name = type && !(n.cleared && ['challenge', 'elite', 'treasure', 'link', 'sigil'].includes(type)) ? DG_TYPE_NAMES[type] : n && n.seen ? 'VISITED' : 'DOOR';
        cx.fillText(mine ? name + (dir === 'D' ? ' (HOLD DOWN)' : '') : 'LOCKED', lx, ly);
    }
    cx.restore();
    for (const p of players) // the door-entering ring
        if (p.alive && p.dgDoorT > 0) {
            cx.save();
            cx.strokeStyle = DG_DOOR; cx.lineWidth = 4; cx.lineCap = 'round';
            cx.beginPath(); cx.arc(p.x, p.y, p.r + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.dgDoorT / DG_DOOR_HOLD)); cx.stroke();
            cx.restore();
        }
}

function drawDungeonFront() {
    const d = dungeon, tm = performance.now();
    cx.save();
    for (const b of d.blasts) { // blast warning rings and the burst
        if (b.t < b.warn) {
            const k = b.t / b.warn;
            cx.strokeStyle = 'rgba(255,90,70,' + (0.4 + 0.5 * k) + ')'; cx.lineWidth = 3; cx.setLineDash([6, 5]);
            cx.beginPath(); cx.arc(b.x, b.y, b.r, 0, 7); cx.stroke();
            cx.setLineDash([]); cx.fillStyle = 'rgba(255,90,70,' + 0.25 * k + ')';
            cx.beginPath(); cx.arc(b.x, b.y, b.r * k, 0, 7); cx.fill();
        } else {
            const k = 1 - (b.t - b.warn) / b.life;
            cx.fillStyle = 'rgba(255,200,120,' + Math.max(0, k) + ')';
            cx.beginPath(); cx.arc(b.x, b.y, b.r, 0, 7); cx.fill();
        }
    }
    for (const m of d.minions) {
        const flash = m.flash > 0;
        if ((m.st === 'wind') || m.warn) { // the telegraph line of a charge or a shot
            cx.strokeStyle = 'rgba(255,80,80,' + (0.35 + 0.35 * Math.sin(tm / 50)) + ')'; cx.lineWidth = m.boss ? 10 : 4;
            cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(m.x + Math.cos(m.aim) * 700, m.y + Math.sin(m.aim) * 700); cx.stroke();
        }
        for (const o of dgOrbs(m)) {
            cx.strokeStyle = 'rgba(179,136,255,.4)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(m.x, m.y); cx.lineTo(o.x, o.y); cx.stroke();
            cx.fillStyle = '#d1b3ff'; cx.beginPath(); cx.arc(o.x, o.y, o.r, 0, 7); cx.fill();
        }
        cx.fillStyle = flash ? '#fff' : m.col;
        cx.strokeStyle = m.shield ? '#7ae7ff' : m.elite ? DG_GOLD : '#12081f'; cx.lineWidth = m.shield || m.elite ? 5 : 3;
        cx.beginPath();
        if (m.type === 'turret') cx.roundRect(m.x - m.r, m.y - m.r, m.r * 2, m.r * 2, 5);
        else if (m.type === 'boar') { cx.ellipse(m.x, m.y, m.r * 1.15, m.r * 0.9, m.st === 'idle' ? 0 : m.aim, 0, 7); }
        else cx.arc(m.x, m.y, m.r, 0, 7);
        cx.fill(); cx.stroke();
        cx.fillStyle = '#12081f'; // two eyes looking at the nearest player
        const tg = dgTarget(m), a = tg ? Math.atan2(tg.y - m.y, tg.x - m.x) : 0, er = m.r * 0.28, ex = Math.cos(a) * m.r * 0.18, ey = Math.sin(a) * m.r * 0.18;
        for (const s of [-1, 1]) { cx.beginPath(); cx.arc(m.x + ex + s * m.r * 0.32, m.y + ey - m.r * 0.1, er, 0, 7); cx.fill(); }
        if (DG_BOSS[m.type]) dgDrawBoss(m);
        if (m.hp < m.hpMax && !m.boss) { // a small HP bar
            cx.fillStyle = '#12081f'; cx.fillRect(m.x - m.r, m.y - m.r - 10, m.r * 2, 5);
            cx.fillStyle = '#ff6b6b'; cx.fillRect(m.x - m.r, m.y - m.r - 10, m.r * 2 * Math.max(0, m.hp) / m.hpMax, 5);
        }
    }
    for (const s of d.shots) {
        cx.fillStyle = s.kind === 'kill' ? '#ff4d4d' : '#ffd166';
        cx.shadowColor = cx.fillStyle; cx.shadowBlur = 8;
        cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 7); cx.fill();
    }
    cx.shadowBlur = 0;
    for (const f of d.fx) {
        const k = f.t / f.life;
        cx.strokeStyle = f.col; cx.globalAlpha = 1 - k; cx.lineWidth = 3;
        cx.beginPath(); cx.arc(f.x, f.y, f.r * (0.4 + k), 0, 7); cx.stroke();
    }
    cx.restore();
    const boss = d.minions.find(m => m.boss); // the boss bar across the top
    if (boss) {
        cx.save();
        cx.fillStyle = 'rgba(12,6,24,.85)'; cx.fillRect(W / 2 - 200, 8, 400, 18);
        cx.fillStyle = boss.shield ? '#7ae7ff' : '#ff6b6b'; cx.fillRect(W / 2 - 198, 10, 396 * Math.max(0, boss.hp) / boss.hpMax, 14);
        cx.fillStyle = '#fff'; cx.font = dgFont('bold', 11); cx.textAlign = 'center';
        cx.fillText(DG_TYPES[boss.type].name + '  ' + Math.max(0, boss.hp) + '/' + boss.hpMax, W / 2, 21);
        cx.restore();
    }
}

function drawDungeonHud() { // the plaque under the floor where the score normally lives
    const d = dungeon, cw = 340, ch = 50, x = W / 2 - cw / 2, y = HUD_TOP, mid = W / 2;
    cx.save();
    cx.fillStyle = '#0b0e12'; cx.strokeStyle = '#d5dbe1'; cx.lineWidth = 3;
    cx.beginPath(); cx.roundRect(x, y, cw, ch, 6); cx.fill(); cx.stroke();
    cx.textAlign = 'center';
    cx.font = dgFont('bold', 10); cx.fillStyle = '#98a2ad';
    const c = d.pos;
    cx.fillText('DUNGEON \u00B7 ROOM ' + (c ? (c.x + 1) + ',' + (c.y + 1) : '') + ' \u00B7 ' + d.rooms + ' EXPLORED \u00B7 M = MAP', mid, y + 15);
    cx.font = dgFont('bold', 24);
    cx.fillStyle = '#ff6b8b';
    cx.fillText('\u2665'.repeat(Math.min(d.lives, 9)) || '\u2620', mid - 40, y + 42);
    cx.fillStyle = DG_GOLD;
    cx.fillText('\u25C6'.repeat(d.sigils) + '\u25C7'.repeat(DG_SIGILS - d.sigils), mid + 120, y + 42);
    cx.restore();
}

function dgWrap(t, w, px) { // split text into lines that fit
    cx.font = dgFont('normal', px);
    const lines = [];
    let cur = '';
    for (const word of String(t).split(' ')) {
        const q = cur ? cur + ' ' + word : word;
        if (cur && cx.measureText(q).width > w) { lines.push(cur); cur = word; } else cur = q;
    }
    lines.push(cur);
    return lines;
}
function drawDungeonMap(title) {
    const d = dungeon, cs = 58, gx = W / 2 - DG_N * cs / 2, gy = 118;
    cx.save();
    cx.fillStyle = DG_BG; cx.fillRect(0, 0, W, H);
    cx.textAlign = 'center'; cx.fillStyle = DG_GOLD; cx.font = dgFont('800', 26);
    cx.fillText(title || 'DUNGEON MAP', W / 2, 62);
    cx.fillStyle = '#98a2ad'; cx.font = dgFont('bold', 12);
    cx.fillText('Rooms ' + d.rooms + ' \u00B7 Lives ' + d.lives + ' \u00B7 Press the grapple key or M to close', W / 2, 86);
    const dot = (c, col) => { cx.fillStyle = col; cx.beginPath(); cx.arc(gx + c.x * cs + cs / 2, gy + c.y * cs + cs / 2, 6, 0, 7); cx.fill(); };
    for (const c of d.cells) {
        if (c.gap) continue;
        const x = gx + c.x * cs + 4, y = gy + c.y * cs + 4, s = cs - 8;
        if (c.seen) {
            cx.fillStyle = c.cleared ? '#3a2470' : '#5a2a2a';
            cx.strokeStyle = c === d.pos ? '#fff' : '#9a63f0'; cx.lineWidth = c === d.pos ? 4 : 2;
            cx.beginPath(); cx.roundRect(x, y, s, s, 6); cx.fill(); cx.stroke();
            for (const dir in DG_DIRS) { // a link toward every neighbour that exists
                const n = dgNeighbour(c, dir);
                if (!n || !(c.cleared || n.seen)) continue;
                const q = DG_DIRS[dir];
                cx.strokeStyle = '#9a63f0'; cx.lineWidth = 4;
                cx.beginPath(); cx.moveTo(x + s / 2 + q.dx * s / 2, y + s / 2 + q.dy * s / 2); cx.lineTo(x + s / 2 + q.dx * (s / 2 + 8), y + s / 2 + q.dy * (s / 2 + 8)); cx.stroke();
            }
            cx.fillStyle = '#e8e8e4'; cx.font = dgFont('bold', 18); cx.textAlign = 'center';
            cx.fillText(c.shrine && !c.shrineUsed ? '+' : c.kind === 'boss' ? '\u2620' : c.kind === 'start' ? '\u2302' : c.sigil && !c.claimed ? '\u25C6' : c.cleared ? '\u2713' : '!', x + s / 2, y + s / 2 + 6);
            drawDungeonMapTag(c, x, y, s);
        } else if (c.known) {
            cx.strokeStyle = '#6a5a90'; cx.lineWidth = 2; cx.setLineDash([4, 4]);
            cx.beginPath(); cx.roundRect(x, y, s, s, 6); cx.stroke(); cx.setLineDash([]);
            cx.fillStyle = '#6a5a90'; cx.font = dgFont('bold', 18); cx.textAlign = 'center'; cx.fillText('?', x + s / 2, y + s / 2 + 6);
            drawDungeonMapTag(c, x, y, s);
        }
    }
    if (d.pos) dot({ x: d.pos.x, y: d.pos.y }, '#7ae7ff');
    cx.fillStyle = DG_GOLD; cx.font = dgFont('bold', 13); cx.textAlign = 'center';
    cx.fillText('Sigils ' + d.sigils + ' of ' + DG_SIGILS + (d.clueText ? ' \u00B7 Last clue: ' + d.clueText : ''), W / 2, 106);
    cx.restore();
}
function drawDungeonScreens() {
    const d = dungeon, tm = performance.now();
    if (d.fade && !d.map) { // black fade out and in
        const k = d.fade.t / DG_FADE_T, a = k < 0.5 ? k * 2 : (1 - k) * 2;
        cx.fillStyle = 'rgba(5,2,12,' + Math.min(1, a * 1.3) + ')';
        cx.fillRect(-OX, 0, CW, H + PIT);
    }
    if (d.phase === 'play' && d.introT > 0 && !d.fade && d.pos) { // the room banner
        const a = Math.min(1, d.introT / 0.4, (DG_INTRO_T - d.introT) / 0.2 + 0.001);
        cx.save(); cx.globalAlpha = Math.max(0, a); cx.textAlign = 'center';
        cx.fillStyle = 'rgba(12,6,24,.7)'; cx.fillRect(0, 230, W, 130);
        cx.fillStyle = d.pos.kind === 'boss' ? '#ff6b6b' : DG_GOLD; cx.font = dgFont('800', 34);
        cx.fillText(d.ambush ? 'ROOM ' + (d.pos.x + 1) + ',' + (d.pos.y + 1) : dgRoomTitle(d.pos), W / 2, 285);
        cx.fillStyle = '#e8e8e4'; cx.font = dgFont('bold', 14);
        cx.fillText(d.ambush ? 'Something feels wrong...' : dgRoomHint(d.pos), W / 2, 320);
        cx.restore();
    }
    if (d.phase === 'play' && !d.fade && !d.map && !d.rw) drawDungeonNotes(); // ambush warning, clues and other news
    if (d.rw && !d.map) { // the rewards
        const rw = d.rw, n = rw.items.length, cwid = Math.min(220, (W - 40) / n - 10), tot = n * (cwid + 10) - 10, x0 = W / 2 - tot / 2;
        cx.save(); cx.fillStyle = DG_BG; cx.fillRect(0, 0, W, H); cx.textAlign = 'center';
        cx.fillStyle = DG_GOLD; cx.font = dgFont('800', 30); cx.fillText(rw.title || 'ROOM CLEARED', W / 2, 120);
        rw.items.forEach((it, i) => {
            const x = x0 + i * (cwid + 10), y = 160;
            cx.fillStyle = '#1a0e30'; cx.strokeStyle = it.p.color; cx.lineWidth = 3;
            cx.beginPath(); cx.roundRect(x, y, cwid, 290, 10); cx.fill(); cx.stroke();
            cx.fillStyle = it.p.color; cx.font = dgFont('bold', 16); cx.fillText('PLAYER ' + (it.p.id + 1), x + cwid / 2, y + 30);
            cx.fillStyle = it.kind === 'none' ? '#98a2ad' : DG_GOLD; cx.font = dgFont('bold', 15);
            dgWrap(it.text, cwid - 20, 15).forEach((l, j) => cx.fillText(l, x + cwid / 2, y + 70 + j * 20));
            cx.fillStyle = '#c9b8f0'; cx.font = dgFont('normal', 12);
            dgWrap(it.sub, cwid - 24, 12).forEach((l, j) => cx.fillText(l, x + cwid / 2, y + 130 + j * 16));
            if (it.choice && !it.choice.done)
                it.choice.opts.forEach((o, j) => {
                    const oy = y + 190 + j * 28, on = j === it.choice.cur;
                    cx.fillStyle = on ? '#9a63f0' : '#2a1850'; cx.beginPath(); cx.roundRect(x + 10, oy, cwid - 20, 24, 6); cx.fill();
                    cx.fillStyle = on ? '#fff' : '#a893d4'; cx.font = dgFont('bold', 12); cx.fillText(o, x + cwid / 2, oy + 16);
                });
        });
        cx.fillStyle = '#98a2ad'; cx.font = dgFont('bold', 12);
        const wait = rw.items.some(it => it.choice && !it.choice.done);
        cx.fillText(wait ? 'Left / Right to choose, grapple key to confirm' : 'Grapple key to continue', W / 2, 490);
        cx.restore();
    }
    if (d.map)
        drawDungeonMap();
    if (d.phase === 'lost' || d.phase === 'won') {
        const won = d.phase === 'won';
        drawDungeonMap(won ? 'RUN CLEAR' : 'RUN OVER');
        cx.save(); cx.textAlign = 'center'; cx.fillStyle = won ? DG_GOLD : '#ff6b6b'; cx.font = dgFont('800', 22);
        cx.fillText(won ? 'The boss is down!' : 'The team is out of lives', W / 2, 560);
        cx.fillStyle = '#e8e8e4'; cx.font = dgFont('bold', 13);
        cx.fillText(d.rooms + ' rooms explored \u00B7 ' + d.kills + ' enemies beaten \u00B7 ' + d.deaths + ' deaths', W / 2, 586);
        if (d.t > 1) { cx.fillStyle = '#98a2ad'; cx.fillText('Grapple key to leave the dungeon', W / 2, 614); }
        cx.restore();
    }
}
