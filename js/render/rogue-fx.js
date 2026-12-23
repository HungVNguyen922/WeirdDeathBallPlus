// RENDER - the roguelike's screens (route map, reward / rest / event lists, skill tree) and the in-fight threat meter. Display only; everything comes from `rogue` (game/rogue.js).
// Same look as the campaign screens (campaign-fx.js): a dark violet backdrop, gold for what matters, the selected card lit. Needs fxClamp / fxOutBack / FX_GOLD / sideRgb / iconGlyph / pickSp.
const ROGUE_NODE_COL = { fight: '#e8e8e4', elite: '#ef5350', rest: '#66bb6a', treasure: '#ffd54a', mystery: '#b39ddb', boss: '#ff7043' };
const ROGUE_NODE_CH = { fight: 'F', elite: 'E', rest: 'R', treasure: 'T', mystery: '?', boss: 'B' };
const ROGUE_NODE_INFO = { rest: ['REST SITE', 'Mend threat, or train for skill points'], treasure: ['TREASURE', 'A free relic'], mystery: ['MYSTERY', 'Something unknown. It might cost you'] };
function rogueBannerTitle() { // the big word on the stage banner
    return rogue.node && rogue.node.type === 'boss' ? 'BOSS' : 'ACT ' + (rogue.act + 1) + '-' + (rogue.node ? rogue.node.f + 1 : 1);
}
function rogueText(txt, x, y, font, col, align = 'center', stroke = 0) {
    cx.textAlign = align;
    cx.font = font;
    if (stroke) {
        cx.lineWidth = stroke;
        cx.strokeStyle = '#000';
        cx.lineJoin = 'round';
        cx.strokeText(txt, x, y);
    }
    cx.fillStyle = col;
    cx.fillText(txt, x, y);
}
function rogueBackdrop(title, sub, a = 1) {
    cx.fillStyle = 'rgba(9,5,18,.96)';
    cx.fillRect(0, 0, W, H);
    const wash = cx.createLinearGradient(0, 0, W, 0);
    wash.addColorStop(0, 'rgba(' + sideRgb(0) + ',.22)'); wash.addColorStop(0.4, 'rgba(' + sideRgb(0) + ',0)');
    wash.addColorStop(0.6, 'rgba(' + sideRgb(1) + ',0)'); wash.addColorStop(1, 'rgba(' + sideRgb(1) + ',.22)');
    cx.fillStyle = wash;
    cx.fillRect(0, 0, W, H);
    cx.globalAlpha = a;
    rogueText(title, W / 2, 62, 'italic 800 34px system-ui, sans-serif', '#fff', 'center', 6);
    if (sub)
        rogueText(sub, W / 2, 90, 'bold 13px system-ui, sans-serif', FX_GOLD);
    cx.globalAlpha = 1;
}
// The threat meter: what the computer has scored over the run (dark red) plus the fight in progress (light red), against the cap.
function rogueMeter(x, y, w, h, live) {
    const cap = Math.max(1, rogueCap()), base = rogue.aiBase, cur = live ? score[1] : 0, room = cap - base - cur, tm = performance.now();
    cx.save();
    cx.fillStyle = '#1a0e30';
    cx.beginPath(); cx.roundRect(x, y, w, h, h / 2); cx.fill();
    cx.save();
    cx.beginPath(); cx.roundRect(x, y, w, h, h / 2); cx.clip();
    cx.fillStyle = '#c62828';
    cx.fillRect(x, y, w * Math.min(1, base / cap), h);
    cx.fillStyle = '#ff8a65';
    cx.fillRect(x + w * Math.min(1, base / cap), y, w * Math.min(1 - base / cap, cur / cap), h);
    cx.restore();
    cx.lineWidth = 2;
    cx.strokeStyle = room <= 3 && Math.floor(tm / 250) % 2 ? '#ff5252' : '#4b2f7a';
    cx.beginPath(); cx.roundRect(x, y, w, h, h / 2); cx.stroke();
    rogueText('THREAT ' + (base + cur) + ' / ' + cap, x + w / 2, y + h / 2 + 4, 'bold ' + Math.max(9, h - 4) + 'px system-ui, sans-serif', '#fff', 'center', 3);
    cx.restore();
}
function drawRogueWorldFx() { // augment and boss effects, in arena coordinates
    const F = ROGUE_FX, me = (typeof perkHolder === 'function' && perkHolder()) || allPlayers[0], tm = performance.now();
    cx.save();
    cx.lineCap = 'round';
    for (const b of F.blasts) { // Explode-style blasts
        const u = 1 - b.t / 0.4;
        cx.globalAlpha = (1 - u) * 0.8;
        cx.strokeStyle = '#ffb74d'; cx.lineWidth = 2 + 6 * (1 - u);
        cx.beginPath(); cx.arc(b.x, b.y, b.r * (0.3 + 0.7 * u), 0, 7); cx.stroke();
    }
    cx.globalAlpha = 1;
    for (const id of (typeof ROGUE_SQUAD !== 'undefined' ? ROGUE_SQUAD.deadly : [])) { // DEADLY: a pulsing red halo, a skull-bright rim
        const e = allPlayers[id];
        if (!e || !e.alive)
            continue;
        const pu = 0.5 + 0.5 * Math.sin(tm / 130);
        cx.strokeStyle = '#ff1744'; cx.lineWidth = 3 + 3 * pu; cx.globalAlpha = 0.55 + 0.35 * pu;
        cx.beginPath(); cx.arc(e.x, e.y, e.r + 6 + 4 * pu, 0, 7); cx.stroke();
        cx.globalAlpha = 1;
    }
    if (typeof ROGUE_FX2 !== 'undefined') {
        for (const h of ROGUE_FX2.holes) { // a swap black hole: a dark disc with a spinning rim
            const R = 2 * PL, sp = tm / 180;
            cx.globalAlpha = 0.45;
            cx.fillStyle = '#000';
            cx.beginPath(); cx.arc(h.b.x, h.b.y, R, 0, 7); cx.fill();
            cx.globalAlpha = 0.9; cx.strokeStyle = h.kill ? '#ff1744' : '#b388ff'; cx.lineWidth = 3; cx.setLineDash([14, 10]); cx.lineDashOffset = -sp * 10;
            cx.beginPath(); cx.arc(h.b.x, h.b.y, R, 0, 7); cx.stroke();
            cx.setLineDash([]); cx.lineDashOffset = 0; cx.globalAlpha = 1;
        }
        const ch = ROGUE_FX2.chain;
        if (ch && ch.length > 1) { // a reel chain
            cx.strokeStyle = '#ffd54f'; cx.lineWidth = 3; cx.globalAlpha = 0.85; cx.setLineDash([8, 5]);
            cx.beginPath(); cx.moveTo(ch[0].x, ch[0].y);
            for (let i = 1; i < ch.length; i++)
                cx.lineTo(ch[i].x, ch[i].y);
            cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
        }
    }
    const rfx = typeof rogue !== 'undefined' && rogue.mods ? rogue.mods.fx : null;
    if (rfx && rfx.portalSize && typeof portals !== 'undefined' && typeof PORTAL_R !== 'undefined') // a bigger portal: a faint outer ring
        for (const p of portals)
            if (p.owner === me) {
                cx.strokeStyle = me.color; cx.globalAlpha = 0.35 + 0.15 * Math.sin(tm / 200); cx.lineWidth = 2; cx.setLineDash([6, 6]);
                cx.beginPath(); cx.arc(p.x, p.y, PORTAL_R * (1 + rfx.portalSize), 0, 7); cx.stroke();
                cx.setLineDash([]); cx.globalAlpha = 1;
            }
    for (const a of F.anchors || []) { // barbwire anchors
        cx.fillStyle = '#e8e8e4'; cx.strokeStyle = me.color; cx.lineWidth = 3;
        cx.beginPath(); cx.arc(a.x, a.y, 7, 0, 7); cx.fill(); cx.stroke();
    }
    for (const w of F.wires || []) { // barbed wires
        cx.strokeStyle = w.soft ? 'rgba(232,232,228,.35)' : '#e8e8e4'; cx.lineWidth = w.soft ? 1.5 : 3;
        cx.setLineDash([7, 5]);
        cx.beginPath(); cx.moveTo(w.ax, w.ay); cx.lineTo(w.bx, w.by); cx.stroke();
        cx.setLineDash([]);
    }
    for (const p of projectiles) // orbiting boomerangs
        if (p.type === 'orbiter') {
            cx.save();
            cx.translate(p.x, p.y); cx.rotate(p.rot || 0);
            cx.strokeStyle = me.color; cx.lineWidth = 4;
            cx.beginPath(); cx.arc(0, 0, p.r, 0.3, Math.PI * 1.4); cx.stroke();
            cx.restore();
        }
    const zn = rogue.storm && rogue.storm.zone; // the condemned half: a countdown, then the strike
    if (zn) {
        const x0 = zn.side === 0 ? 0 : NETX, x1 = zn.side === 0 ? NETX : W, struck = zn.hit > 0, k = struck ? 1 : 1 - zn.t / zn.warn, pulse = 0.5 + 0.5 * Math.sin(tm / (struck ? 30 : 140 - 80 * k));
        cx.fillStyle = struck ? 'rgba(255,255,255,' + Math.min(1, zn.hit / 0.2) + ')' : 'rgba(255,60,40,' + (0.08 + 0.22 * k * (0.6 + 0.4 * pulse)) + ')';
        cx.fillRect(x0, 0, x1 - x0, H);
        if (!struck) {
            cx.strokeStyle = 'rgba(255,90,60,.9)'; cx.lineWidth = 3;
            cx.strokeRect(x0 + 4, 4, x1 - x0 - 8, H - 8);
            rogueText(Math.max(0, zn.t).toFixed(1), (x0 + x1) / 2, H / 2 + 24, 'italic 800 72px system-ui, sans-serif', 'rgba(255,255,255,.8)', 'center', 8);
        }
    }
    const sg = rogue.strings; // the puppeteer's string, while it is armed
    if (sg && sg.arm > 0) {
        cx.strokeStyle = Math.floor(tm / 80) % 2 ? '#ff5252' : '#fff'; cx.lineWidth = 3;
        cx.beginPath(); cx.moveTo(allPlayers[1].x, allPlayers[1].y); cx.lineTo(me.x, me.y); cx.stroke();
    }
    cx.restore();
}
function drawPerkFx() { // Ascend (game/perks.js) outside the Ascent: the augment effects of whoever has perks, and the burst when a perk is bought
    if (rogueOn() || typeof perkHolders !== 'function')
        return;
    if (perkHolders().length)
        drawRogueWorldFx();
    const tm = performance.now();
    for (const p of players) {
        if (!(p.ascFx > 0))
            continue;
        const u = 1 - p.ascFx / 0.9;
        cx.save();
        cx.globalAlpha = 1 - u; cx.strokeStyle = '#ffd54a'; cx.lineWidth = 4 - 2 * u; cx.lineCap = 'round'; cx.lineJoin = 'round';
        cx.beginPath(); cx.arc(p.x, p.y, p.r + 6 + 26 * u, 0, 7); cx.stroke();
        for (let i = -1; i <= 1; i++) {
            const x = p.x + i * 14, y = p.y - p.r - 4 - 40 * u - Math.abs(i) * 6;
            cx.beginPath(); cx.moveTo(x - 6, y + 4); cx.lineTo(x, y - 3); cx.lineTo(x + 6, y + 4); cx.stroke();
        }
        cx.restore();
    }
}
function drawRogueHud() { // during a fight: the meter under the score line
    if (typeof ROGUE_FX !== 'undefined' && !rogue.screen)
        drawRogueWorldFx();
    const y = HUD_TOP + 50 + 16 + 28;
    cx.save();
    rogueMeter(W / 2 - 100, y, 200, 12, !rogue.screen);
    cx.restore();
}
function rogueStatLine(y) { // skill points and relics
    const rel = rogue.relics.map(id => rogueRelic(id).name).join(', ');
    rogueText('SKILL POINTS ' + rogue.points + (rogue.relics.length ? '   \u00B7   RELICS: ' + (rel.length > 90 ? rogue.relics.length + ' collected' : rel) : ''), W / 2, y, 'bold 12px system-ui, sans-serif', '#98a2ad');
}
// ---- the route map ----
function drawRogueMap() {
    const m = rogue.map, A = ROGUE_ACTS[rogue.act], tm = performance.now(), reach = rogueReachable(), sel = reach[Math.min(rogue.sel, reach.length - 1)], p = allPlayers[0];
    rogueBackdrop('ACT ' + (rogue.act + 1) + '  \u00B7  ' + A.name, 'CHOOSE YOUR ROUTE', fxClamp(rogue.t / 0.25));
    rogueMeter(W / 2 - 150, 108, 300, 16, false);
    rogueStatLine(146);
    const x0 = 110, x1 = W - 110, midY = H / 2 + 6, gap = 100, R = 24;
    const px = n => x0 + (x1 - x0) * n.f / m.floors, py = n => midY + (n.lane - 1) * gap;
    cx.lineCap = 'round';
    for (const n of m.nodes)
        for (const id of n.next) {
            const q = m.nodes[id], live = rogue.pos === n;
            cx.strokeStyle = live ? FX_GOLD : n.visited && q.visited ? '#7e57c2' : '#3a2566';
            cx.lineWidth = live ? 4 : 2;
            cx.beginPath(); cx.moveTo(px(n), py(n)); cx.lineTo(px(q), py(q)); cx.stroke();
        }
    for (const n of m.nodes) {
        const can = reach.includes(n), isSel = n === sel, col = ROGUE_NODE_COL[n.type], r = (n.type === 'boss' ? R + 10 : R) * (isSel ? 1.12 : 1) * (can ? 1 + 0.04 * Math.sin(tm / 200) : 1);
        cx.save();
        cx.globalAlpha = n.visited ? 0.4 : can ? 1 : 0.55;
        cx.fillStyle = n.visited ? '#2a1850' : '#1a0e30';
        cx.strokeStyle = isSel ? FX_GOLD : col;
        cx.lineWidth = isSel ? 5 : can ? 3 : 2;
        cx.beginPath(); cx.arc(px(n), py(n), r, 0, Math.PI * 2); cx.fill(); cx.stroke();
        rogueText(ROGUE_NODE_CH[n.type], px(n), py(n) + 7, 'bold ' + (n.type === 'boss' ? 24 : 18) + 'px system-ui, sans-serif', col);
        cx.restore();
    }
    if (rogue.pos) { // a marker on where you stand
        cx.fillStyle = p.color;
        cx.beginPath(); cx.arc(px(rogue.pos), py(rogue.pos) - R - 14, 5, 0, Math.PI * 2); cx.fill();
    }
    if (sel) { // what the highlighted node is
        const d = sel.def, info = ROGUE_NODE_INFO[sel.type];
        const l1 = d ? d.boss.toUpperCase() + '  \u00B7  FIRST TO ' + d.goal + '  \u00B7  +' + sel.allow + ' THREAT CAP' : info[0];
        const l2 = d ? [d.tag, d.rule].filter(Boolean).join('   \u00B7   ') : info[1];
        rogueText(l1, W / 2, H - 74, 'italic 800 20px system-ui, sans-serif', '#fff', 'center', 5);
        rogueText(l2.length > 130 ? l2.slice(0, 129) + '\u2026' : l2, W / 2, H - 50, '12px system-ui, sans-serif', '#b39ddb');
    }
    rogueText('UP / DOWN: CHOOSE     GRAPPLE: GO     SPECIAL KEY: SKILL TREE' + (rogue.points ? '  (' + rogue.points + ' POINTS TO SPEND)' : ''), W / 2, H - 22, 'bold 11px system-ui, sans-serif', rogue.points && Math.floor(tm / 500) % 2 ? FX_GOLD : '#98a2ad');
}
// ---- the list screens: rewards, rest sites, events, run over ----
function drawRogueMenu() {
    const mn = rogue.menu, rows = mn.rows, tm = performance.now(), p = allPlayers[0], RW = 640, RH = 54, GAP = 8, vis = 6, y0 = 176;
    rogueBackdrop(mn.title, mn.sub, fxClamp(rogue.t / 0.25));
    rogueMeter(W / 2 - 150, 108, 300, 16, false);
    rogueStatLine(146);
    const first = Math.max(0, Math.min(rows.length - vis, rogue.cur - 2));
    rows.slice(first, first + vis).forEach((r, j) => {
        const i = first + j, sel = rogue.cur === i, u = fxOutBack((rogue.t - 0.05 * j) / 0.35), x = W / 2 - RW / 2, y = y0 + j * (RH + GAP) + (1 - fxClamp(u)) * 40;
        if (u <= 0)
            return;
        cx.save();
        cx.globalAlpha = fxClamp(u);
        cx.translate(W / 2, y + RH / 2); const sc = sel ? 1 + 0.012 * Math.sin(tm / 130) : 1; cx.scale(sc, sc); cx.translate(-W / 2, -(y + RH / 2));
        cx.fillStyle = sel ? '#2a1850' : '#1a0e30'; cx.strokeStyle = sel ? p.color : '#4b2f7a'; cx.lineWidth = sel ? 4 : 2;
        cx.beginPath(); cx.roundRect(x, y, RW, RH, 12); cx.fill(); cx.stroke();
        rogueText(r.label, x + 22, y + (r.sub ? 24 : 34), 'bold 20px system-ui, sans-serif', sel ? '#fff' : '#d8d2e8', 'left');
        if (r.sub)
            rogueText(r.sub.length > 84 ? r.sub.slice(0, 83) + '\u2026' : r.sub, x + 22, y + 43, '12px system-ui, sans-serif', '#98a2ad', 'left');
        if (sel)
            rogueText('\u25B6', x + RW - 20, y + 34, 'bold 22px system-ui, sans-serif', p.color, 'right');
        cx.restore();
    });
    rogueText('UP / DOWN: MOVE     GRAPPLE: SELECT', W / 2, H - 22, 'bold 11px system-ui, sans-serif', '#98a2ad');
}
// ---- the skill tree ----
function drawRogueTree() {
    const sps = rogueMySpecials(), tab = Math.min(rogue.tab, sps.length - 1), sp = sps[tab], tree = rogueTree(sp), tm = performance.now(), p = allPlayers[0], c = rogue.tcur;
    rogueBackdrop('SKILL TREE', 'SKILL POINTS: ' + rogue.points, fxClamp(rogue.t / 0.25));
    sps.forEach((id, i) => { // the tabs: your specials
        const a = pickSp(id), x = W / 2 + (i - (sps.length - 1) / 2) * 190, on = i === tab;
        cx.save();
        cx.fillStyle = on ? '#2a1850' : '#1a0e30'; cx.strokeStyle = on ? p.color : '#4b2f7a'; cx.lineWidth = on ? 3 : 2;
        cx.beginPath(); cx.roundRect(x - 85, 100, 170, 32, 10); cx.fill(); cx.stroke();
        cx.translate(x - 62, 116); cx.scale(1.1, 1.1); iconGlyph(a.icon, 0, 0, on ? '#e8e8e4' : '#98a2ad');
        cx.restore();
        rogueText(a.name, x - 40, 121, 'bold 14px system-ui, sans-serif', on ? '#fff' : '#98a2ad', 'left');
    });
    const rowY = [172, 236, 300, 372], colX = [W / 2 - 190, W / 2, W / 2 + 190], pos = {};
    ROGUE_GRID.forEach((row, ri) => row.forEach((k, ci) => { pos[k] = { x: row.length === 1 ? W / 2 : colX[ci], y: rowY[ri] }; }));
    cx.lineWidth = 3;
    const link = (a, b) => { cx.strokeStyle = rogueOwned(sp, a) ? FX_GOLD : '#3a2566'; cx.beginPath(); cx.moveTo(pos[a].x, pos[a].y + 24); cx.lineTo(pos[b].x, pos[b].y - 24); cx.stroke(); };
    for (const br of ROGUE_BRANCHES) { link(br + '1', br + '2'); link(br + '2', br + '3'); link(br + '3', br + '4'); } // (each branch ends in a capstone of its own)
    ROGUE_GRID.forEach((row, ri) => row.forEach((k, ci) => {
        const t = tree[k], x = pos[k].x - 80, y = pos[k].y - 25, own = rogueOwned(sp, k), buy = rogueCanBuy(sp, k), sel = c[0] === ri && c[1] === ci;
        cx.save();
        cx.fillStyle = own ? '#4a3a10' : sel ? '#2a1850' : '#1a0e30';
        cx.strokeStyle = sel ? '#fff' : own ? FX_GOLD : buy ? '#66bb6a' : '#4b2f7a';
        cx.lineWidth = sel ? 4 : 3;
        cx.globalAlpha = own || buy || sel ? 1 : 0.6;
        cx.beginPath(); cx.roundRect(x, y, 160, 50, 11); cx.fill(); cx.stroke();
        rogueText(t.name.toUpperCase(), x + 80, y + 22, 'bold 13px system-ui, sans-serif', own ? FX_GOLD : '#fff');
        rogueText(own ? 'OWNED' : (k[1] === '4' ? 'CAPSTONE  \u00B7  ' : '') + 'COST ' + t.cost, x + 80, y + 40, 'bold 10px system-ui, sans-serif', own ? FX_GOLD : buy ? '#66bb6a' : '#98a2ad');
        cx.restore();
    }));
    const k = ROGUE_GRID[c[0]][c[1]], t = tree[k], need = rogueNeeds(sp, k), state = rogueOwned(sp, k) ? 'OWNED' : rogueCanBuy(sp, k) ? 'GRAPPLE TO BUY' : need ? 'LOCKED: ' + need : 'NOT ENOUGH POINTS (COST ' + t.cost + ')';
    rogueText(t.name.toUpperCase(), W / 2, 438, 'italic 800 17px system-ui, sans-serif', '#fff', 'center', 5);
    rogueText(t.desc, W / 2, 460, 'bold 13px system-ui, sans-serif', '#d8d2e8');
    rogueText(state, W / 2, 482, 'bold 12px system-ui, sans-serif', rogueCanBuy(sp, k) && Math.floor(tm / 400) % 2 ? FX_GOLD : '#98a2ad');
    rogueText('ARROWS: MOVE     GRAPPLE: BUY' + (sps.length > 1 ? '     SPECIAL KEY: OTHER SPECIAL' : '') + '     WEIGHT: BACK', W / 2, H - 22, 'bold 11px system-ui, sans-serif', '#98a2ad');
}
function drawRogueScreen() { // campaign-fx.js drawCampaignFx
    cx.save();
    cx.textBaseline = 'alphabetic';
    if (rogue.screen === 'map')
        drawRogueMap();
    else if (rogue.screen === 'tree')
        drawRogueTree();
    else if (rogue.menu)
        drawRogueMenu();
    cx.restore();
}
