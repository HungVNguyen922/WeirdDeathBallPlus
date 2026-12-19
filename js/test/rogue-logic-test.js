// Headless logic test for game/rogue.js with stubbed globals (no physics / ai.js needed). Run: node test/rogue-logic-test.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..', 'new');
const mkPlayer = id => ({ id, team: id, alive: true, special: 'dash', special2: null, cd: { dash: 3, dash2: 3, arrow: 5, explode: 9, bat: 4 }, keys: { l: 0, r: 0, up: 0, dn: 0, z: 0, x: 0, sp: 0, sp2: 0 }, cdMulSeen: 0,
    has(i) { return this.special === i || this.special2 === i; }, reset() { this.alive = true; }, x: 0, y: 0, color: '#fff' });
const ctx = { console, Math, performance: { now: () => 0 }, localStorage: { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } } };
vm.createContext(ctx);
const run = (c) => vm.runInContext(c, ctx);
run(`var PL = 40, DT = 1/120, W = 1000, H = 600, NET_GAP_CLASSIC = 100, DASH_COOLDOWN = 4, NETX = 500, NET_GAP = 100; var score=[0,0], over=false, msg='', pause=0, swapOn=true, pickFixed=false, twoSpecials=false, teamSize=1;
var allPlayers=[${mkPlayer.toString()}(0), ${mkPlayer.toString()}(1)].map((f,i)=>f), players=allPlayers, ai=[{on:false},{on:false},{on:false},{on:false}]; var teamSize=1, rosterLog=[]; function layoutRoster(ids,teams){rosterLog.push([ids,teams]);}
var decoys=[], projectiles=[], portals=[], ball={}, STG={}, events={onNewRound(){}}; var calls=[];
function setNetGap(g){NET_GAP=g;} function stageApply(){} function layoutTeams(){} function resetMatch(){score=[0,0];over=false;calls.push('resetMatch');}
function keyBits(k){return (k.l?1:0)|(k.r?2:0)|(k.up?4:0)|(k.dn?8:0)|(k.z?16:0)|(k.x?32:0)|(k.sp?64:0)|(k.sp2?128:0);} function aiReset(){} function removeDecoy(){}
var Music = { play(n){ calls.push('music:'+n); } }; var campaignOn = () => campaign.on;
var skinClean = s => s;
var EXPLODE_R=200, EXPLODE_FALLOFF=1, EXPLODE_KICK_MIN=100, EXPLODE_KICK_MAX=600, EXPLODE_AMP_SPEED=500, EXPLODE_AMP_BLEND=.5, EXPLODE_AMP_GAIN=.3, ARROW_R=4, BALL_VMAX=2000, MARIONETTE_V=800, BARBWIRE_HALF_W=3, BOOMERANG_R=10, BOOMERANG_SPIN=9, BOOMERANG_V=300, OUT_D=50;
var splitR = s => 20 * Math.sqrt(s); var projectiles=[], pegs=[], ball={x:900,y:300,vx:0,vy:0,r:20,boost:0}, projOf=t=>projectiles.filter(p=>p.type===t), arrowKnock=(a,vx,vy)=>{a.vx=vx;a.vy=vy;}, liftBallCap=()=>{}, smogged=()=>false, sideSwap=t=>t, PROJ_TYPES={}, boomBump=()=>{},
 spawnProjectile=(type,owner,x,y,vx,vy,extra={})=>{const p={type,owner,x,y,vx,vy,r:10,...extra};projectiles.push(p);return p;}, distToSeg=(px,py,ax,ay,bx,by)=>{const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/l)):0;return Math.hypot(px-ax-t*dx,py-ay-t*dy);};
`);
// players were built with the toString trick: re-create properly
run(`allPlayers.length=0; players=allPlayers;`);
ctx.mk = mkPlayer;
vm.runInContext('(' + (function () {}).toString() + ')()', ctx);
ctx.allPlayers.push(mkPlayer(0), mkPlayer(1), mkPlayer(2), mkPlayer(3)); ctx.players = [ctx.allPlayers[0], ctx.allPlayers[1]];
for (const f of ['js/game/campaign.js', 'js/game/rogue-squad.js', 'js/game/rogue.js', 'js/game/rogue-augments.js', 'js/game/rogue-bosses.js'])
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8') + '\n;', ctx, { filename: f });
ctx.allPlayers[0].casting = function (t) { return this.casts && this.casts.find(c => c.type === t) || null; };
ctx.allPlayers[0].casts = []; ctx.allPlayers[0].invT = 0; ctx.allPlayers[0].dashT = 0; ctx.allPlayers[0].r = 20; ctx.allPlayers[1].r = 20; ctx.allPlayers[1].invT = 0;
let fails = 0;
const check = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const R = c => run(c);
// 1. maps: connected, boss reachable, every act
for (let n = 0; n < 300; n++)
    for (let act = 0; act < 3; act++) {
        const m = R(`rogueGenMap(${act})`), seen = new Set(m.cols[0].map(x => x.id)), q = [...seen];
        while (q.length) { const n0 = m.nodes[q.pop()]; for (const id of n0.next) if (!seen.has(id)) { seen.add(id); q.push(id); } }
        if (seen.size !== m.nodes.length) { check(false, 'unreachable nodes in map ' + act); break; }
        const boss = m.nodes.filter(x => x.type === 'boss');
        if (boss.length !== 1 || boss[0].f !== m.floors) { check(false, 'boss placement'); break; }
        if (!m.cols[0].every(x => x.type === 'fight')) { check(false, 'floor 0 not all fights'); break; }
        if (!m.nodes.filter(x => x.f === m.floors - 1).every(x => x.type === 'rest')) { check(false, 'pre-boss floor not rest'); break; }
        if (!m.nodes.every(x => x.f === m.floors || x.next.length >= 1)) { check(false, 'dead end'); break; }
        if (!m.nodes.filter(x => x.def).every(x => x.def.goal > 0 && x.allow > 0 && !x.def.time && x.def.boss)) { check(false, 'bad def'); break; }
    }
// 2. a run start
R(`campaign.def = ROGUE_DEF; campaign.practice = null; campaignStart();`);
check(R('rogue.on && campaign.on && campaign.draft.on && campaign.draft.slot === 0'), 'run opens with the first draft');
check(R('campaign.draft.offer.length === 3 && new Set(campaign.draft.offer).size === 3'), 'three different offers');
R('campaignDraftPick(0)'); 
R('campaign.draft.lock = 0.001; campaignHold();');
check(R('!campaign.draft.on && rogue.screen === "map"'), 'draft closes onto the map');
// 3. points / cap
check(R('rogueCap()') === 4, 'base cap');
R('rogue.sel = 0; const r = rogueReachable(); rogueEnterNode(r[0]);');
check(R('rogue.screen === null && campaign.bannerT > 0 && campaignStage() === rogue.node.def'), 'a fight starts with a banner');
check(R('rogueCap()') === 4 + R('rogue.node.allow'), 'the fight added its allowance to the cap');
check(R('campaignGoal()') === R('rogue.node.def.goal') && R('campaignLose()') === R('rogueCap()'), 'goals: you = stage goal, she = what fills the meter');
// AI scores 2, player wins
R('score = [4, 2]; over = true; campaignOverText(0);');
check(R('rogue.aiBase') === 2, 'her points join the run total');
R('rogue.mods && 1; campaignAfterOver();');
check(R('rogue.menu && rogue.menu.rows.length === 4 && rogue.points === 2'), 'normal fight: 2 relics + focus + mend, 2 skill points');
// pick the mend row
R('rogue.menu.rows[3].go()');
check(R('rogue.aiBase') === 0 && R('rogue.screen') === 'map', 'mend removes 2 threat and returns to the map');
// 4. skill tree (3 branches x 3 tiers + capstone)
R("rogue.points = 30; allPlayers[0].special = \"dash\"; allPlayers[0].special2 = \"arrow\";");
check(!R('rogueCanBuy("dash","a2")'), 'a2 needs a1');
check(R('rogueCanBuy("dash","a1")'), 'a1 is buyable');
R('rogueOpenTree(); rogue.tcur=[0,0]; rogueTreeInput(16)');
check(R('rogueOwned("dash","a1") && rogue.points === 29'), 'buy a1 (cost 1)');
check(R('rogue.mods.dashCut') === 1, 'dash a1 gives dashCut 1');
R('rogueTreeInput(8); rogueTreeInput(16)'); // a2
check(R('rogueOwned("dash","a2")') === true && R('rogue.points') === 27, 'a2 after a1 (cost 2)');
check(!R('rogueCanBuy("dash","x")'), 'the capstone needs tier 2 in two branches');
R('rogue.tree["dash:b1"]=true; rogue.tree["dash:b2"]=true; rogueRecalc()');
check(R('rogueCanBuy("dash","x")'), 'x after two tier-2 nodes');
check(R('rogue.mods.fx.dashInv') === 0.9 && R('rogue.mods.dashN') === 2, 'fx merge (strongest wins)');
R('rogue.tree["arrow:a2"]=true; rogue.tree["arrow:b2"]=true; rogue.tree["arrow:b3"]=true; rogue.tree["arrow:c2"]=true; rogueRecalc()');
check(R('rogue.mods.arrowN') === 5 && R('rogue.mods.arrowSend') === 700 && R('rogue.mods.fx.homing') === 3 && R('rogue.mods.fx.blastTips') === 0.6, 'arrow fan + homing + magnet + blast tips');
// 5. relics + apply
R('rogue.relics = ["shoes","angel","siphon","skin","head"]; rogue.tree["dash:c3"] = true; rogueRecalc()');
check(R('rogueCap()') === 4 + R('rogue.node.allow') + 3, 'thick skin raises the cap');
R('rogueStartFight(rogue.map.cols[0][0]); rogue.node = rogue.map.cols[0][0];');
check(R('allPlayers[0].speedMul') === 1.08 && R('allPlayers[0].dashN') === 2 && R('allPlayers[0].arrowN') === 5 && R('score[0]') === 1, 'player buffs applied, head start');
// guardian angel
R('allPlayers[0].alive = false');
check(R('rogueWard()') === true && R('allPlayers[0].alive') && R('allPlayers[0].invT') === 2, 'angel saves once');
R('allPlayers[0].alive = false');
check(R('rogueWard()') === false, 'and only once');
// siphon + refund on a point
R('allPlayers[0].alive = true; score=[1,2]; allPlayers[0].cd.dash = 3; rogueOnPoint(0);');
check(R('score[1]') === 1 && R('allPlayers[0].cd.dash') === 0, 'siphon takes a point off her, momentum readies dash');
// regen tick
R('rogue.relics.push("metro"); rogueRecalc(); allPlayers[0].cd.explode = 9; allPlayers[0].cd.dash = 2; rogueTick();');
check(Math.abs(R('allPlayers[0].cd.dash') - (2 - 0.15 / 120)) < 1e-9, 'extra recovery on top of the normal tick (Metronome: +15%)');
// 6. loss
R('score = [1, 9]; over = true; campaignOverText(1);');
R('campaignAfterOver();');
check(R('rogue.menu.title') === 'RUN OVER', 'loss ends the run');
R('rogue.menu.rows[1].go()');
check(R('!campaign.on && !rogue.on && campaignHome.on'), 'quit goes back to the home screen');
check(R('allPlayers[0].speedMul') === 1 && R('allPlayers[0].dashN') === 1, 'player buffs cleared');
// 7. full-run walk: random choices through all three acts
R('campaignHomeClose(); campaign.def = ROGUE_DEF; campaignStart(); campaignDraftPick(1); campaign.draft.lock = 0.001; campaignHold();');
let acts = [], steps = 0, sawDraft2 = false;
while (R('rogue.on') && steps++ < 400) {
    const screen = R('rogue.screen');
    if (R('campaign.draft.on')) { sawDraft2 = true; R('campaignDraftPick(0); campaign.draft.lock = 0.001; campaignHold();'); continue; }
    if (screen === 'map') {
        const r = R('rogueReachable().length'); R('rogue.sel = Math.floor(Math.random() * ' + r + '); rogueEnterNode(rogueReachable()[rogue.sel]);');
        if (R('rogue.screen === null')) { // a fight: you win 5-0..
            R('score = [campaignGoal(), 0]; over = true; campaignOverText(0); campaignAfterOver();');
        }
    } else if (screen === 'menu') {
        const n = R('rogue.menu.rows.length'); R('rogue.menu.rows[' + Math.floor(Math.random() * n) + '].go()');
        if (!R('rogue.on')) break;
    } else break;
}
check(!R('rogue.on') || R('rogue.menu && rogue.menu.title') === 'THE ASCENT IS COMPLETE', 'a run of random choices reaches the end (steps ' + steps + ')');
check(sawDraft2, 'second draft happened at act 2');
// 8. augments
R('campaignHomeClose(); campaign.def = ROGUE_DEF; campaignStart(); campaignDraftPick(1); campaign.draft.lock = 0.001; campaignHold();');
const own = (sp, keys) => 'for (const k of ' + JSON.stringify(keys) + ') rogue.tree["' + sp + ':" + k] = true;';
R('var me = allPlayers[0]; me.special = "dash"; me.special2 = "explode"; rogue.tree = {}; ' + own('dash', ['b1', 'b2']) + own('explode', ['a1', 'a2', 'a3', 'b1', 'b2', 'b3']) + ' rogueRecalc(); rogueStartFight(rogue.map.cols[0][0]); rogue.node = rogue.map.cols[0][0]; campaign.bannerT = 0; me.invT = 0;');
check(R('rogue.mods.fx.chain') === 1 && R('rogue.mods.explodeCd') === 2.5 && R('rogue.mods.refund.explode') === 1, 'explode: fx merged, lowest cooldown wins');
R('allPlayers[0].dashT = 1; rogueTick(); ');
check(R('allPlayers[0].invT') >= 0.4, 'dashing makes you untouchable');
R('allPlayers[0].dashT = 0; for (let i = 0; i < 200; i++) { rogueTick(); }');
check(R('allPlayers[0].invT') === 0, 'and it wears off again');
R('allPlayers[1].x = 400; allPlayers[1].y = 300; allPlayers[1].vx = 0; allPlayers[1].vy = 0; allPlayers[0].x = 300; allPlayers[0].y = 300;');
R('projectiles.push({type:"arrow", owner: allPlayers[0], x: 420, y: 300, vx: 0, vy: 0, r: 4, stuck: true, immune: 0});');
const vx0 = R('allPlayers[1].vx');
R('rogueOnExplode(allPlayers[0])');
check(R('ROGUE_FX.blasts.length') >= 1 && R('allPlayers[1].vx') !== vx0, 'shrapnel: the arrow blast pushes the enemy');
R('rogue.mods.fx.concuss = 0.5; allPlayers[1].stunT = 0; rogueOnExplode(allPlayers[0]);');
check(R('allPlayers[1].stunT') === 0.5, 'concussion stuns');
// barbwire
R('rogue.tree = {}; ' + own('barbwire', ['a1', 'a2', 'a3', 'c1', 'c2']) + ' allPlayers[0].special = "barbwire"; allPlayers[0].special2 = null; rogueRecalc(); ROGUE_FX.timers = []; ROGUE_FX.anchors = []; allPlayers[0].casts = [{ type: "barbwire" }]; allPlayers[0].rope = {x:1,y:1}; allPlayers[0].x = 300; allPlayers[0].y = 300; rogueAugTick(allPlayers[0], rogue.mods);');
check(R('ROGUE_FX.anchors.length') === 1 && R('ROGUE_FX.anchors[0].t') > 50, 'casting plants a long-lasting anchor');
R('allPlayers[0].casts = []; allPlayers[0].x = 500; allPlayers[0].y = 100; rogueAugTick(allPlayers[0], rogue.mods); allPlayers[0].casts = [{ type: "barbwire" }]; rogueAugTick(allPlayers[0], rogue.mods);');
check(R('ROGUE_FX.anchors.length') === 2 && R('ROGUE_FX.wires.length') >= 3, 'roped: a wire to each anchor, plus the web between them');
R('allPlayers[1].alive = true; allPlayers[1].invT = 0; allPlayers[1].x = (ROGUE_FX.anchors[0].x + ROGUE_FX.anchors[1].x) / 2; allPlayers[1].y = (ROGUE_FX.anchors[0].y + ROGUE_FX.anchors[1].y) / 2; allPlayers[0].casts = []; rogueAugTick(allPlayers[0], rogue.mods);');
check(R('allPlayers[1].alive') === false, 'razor net kills on the wire between anchors');
// orbit
R('rogue.tree = {}; ' + own('boomerang', ['a1', 'a2']) + ' allPlayers[0].special = "boomerang"; rogueRecalc(); projectiles.length = 0; allPlayers[0].alive = true; rogueAugTick(allPlayers[0], rogue.mods);');
check(R('projectiles.filter(p => p.type === "orbiter").length') === 2, 'two orbiting boomerangs');
// plinko
R('rogue.tree = {}; ' + own('plinko', ['a1', 'a2', 'b1', 'b2', 'c1', 'c2']) + ' allPlayers[0].special = "plinko"; rogueRecalc(); allPlayers[1].alive = true; allPlayers[1].invT = 0; allPlayers[1].x = 700; allPlayers[1].y = 300; pegs.push({ owner: allPlayers[0], x: 720, y: 300, r: 10, life: 4 }); rogueAugTick(allPlayers[0], rogue.mods);');
check(R('pegs[0].r') === 20 && R('pegs[0].life') > 3000, 'pegs: twice the size, eternal');
check(R('allPlayers[1].alive') === false, 'spiked pegs kill the enemy that touches them');
// homing arrows
R('rogue.tree = {}; ' + own('arrow', ['b1', 'b2']) + ' allPlayers[0].special = "arrow"; rogueRecalc(); projectiles.length = 0; allPlayers[1].alive = true; allPlayers[1].x = 700; allPlayers[1].y = 100; allPlayers[0].x = 100; allPlayers[0].y = 300; projectiles.push({ type: "arrow", owner: allPlayers[0], x: 200, y: 300, vx: 600, vy: 0, r: 4, stuck: false }); for (let i = 0; i < 40; i++) rogueAugTick(allPlayers[0], rogue.mods);');
check(R('projectiles[0].vy') < -10, 'homing arrow bends towards the enemy');
// awakened growth and speed
R('rogue.tree = {}; ' + own('awakened', ['a1', 'a2', 'b1', 'b2']) + ' allPlayers[0].special = "awakened"; rogueRecalc(); var m2 = allPlayers[0]; m2.s = 1; m2.r = 20; m2.awakeT = 5; m2.alive = true; m2.speedMul = 1; rogueAugTick(m2, rogue.mods);');
check(Math.abs(R('allPlayers[0].s') - 1.4) < 1e-9 && Math.abs(R('allPlayers[0].speedMul') - 1.3) < 1e-9, 'awakened: bigger and faster');
R('allPlayers[0].awakeT = 0; rogueAugTick(allPlayers[0], rogue.mods);');
check(R('allPlayers[0].s') === 1 && R('allPlayers[0].speedMul') === 1, 'and back to normal');
// decoy size + score flag
R('rogue.tree = {}; ' + own('decoy', ['a1', 'b1']) + ' allPlayers[0].special = "decoy"; rogueRecalc(); decoys.length = 0; decoys.push({ owner: allPlayers[0], decoy: true, x: 800, y: 300, r: 20, m: 4 }); rogueAugTick(allPlayers[0], rogue.mods);');
check(R('decoys[0].r') === 30 && R('decoys[0].second') === true, 'decoy: bigger, scores in the enemy half');
// bosses
R('ROGUE_DEF.stages[0] = rogueMakeStage(0, "boss"); campaign.stage = 0; campaignApply(); rogueBossReset(campaignStage()); allPlayers[1].cd = { explode: 5, warp: 5 }; score = [4, 0]; rogueBossOnPoint();');
check(R('allPlayers[1].explodeCd') === 2 && R('allPlayers[1].cd.explode') === 0, 'Blink phase 1: Explode is back almost at once');
R('score = [7, 0]; rogueBossOnPoint();');
check(R('campaign.swarmT') > 0 && R('rogue.phaseDone.size') === 2, 'Blink phase 2: a death ball joins');
R('ROGUE_DEF.stages[0] = rogueMakeStage(2, "boss"); campaignApply(); rogueBossReset(campaignStage()); score = [11, 0]; rogueBossOnPoint();');
check(R('rogue.storm && rogue.storm.every') === 5.5 && R('rogue.phaseDone.size') === 3, 'Architect: all three phases');
// the condemned half: countdown, one instant kill, only if you are still there
R('allPlayers[0].alive = true; allPlayers[0].invT = 0; allPlayers[0].awakeT = 0; allPlayers[0].x = 100; rogue.storm.zone = { side: 0, t: 0.5, warn: 3, hit: 0 }; rogue.storm.t = 99; for (let i = 0; i < 30; i++) rogueBossTick();');
check(R('allPlayers[0].alive') === true, 'nothing happens before the countdown ends');
R('for (let i = 0; i < 40; i++) rogueBossTick();');
check(R('allPlayers[0].alive') === false, 'standing in the condemned half at zero kills');
R('allPlayers[0].alive = true; rogue.storm.zone = { side: 0, t: 0.01, warn: 3, hit: 0 }; allPlayers[0].x = 900; for (let i = 0; i < 5; i++) rogueBossTick();');
check(R('allPlayers[0].alive') === true, 'the other half is safe');
R('allPlayers[0].x = 100; for (let i = 0; i < 60; i++) rogueBossTick();');
check(R('allPlayers[0].alive') === true && R('rogue.storm.zone') === null, 'the strike is a single instant: it is over after 0.35 s and does not linger');
R('rogue.screen = "menu"; rogueOpenDraft(1);'); check(R('campaign.draft.on && rogue.screen === null'), 'the second draft is not hidden behind the previous menu');

// ---- spiced-up fights: pairs, squads, deadly ----
check(R('ROGUE_PAIR_LIST.length') === 6 && R('ROGUE_PAIR_LIST.every(p => p.duo && p.special && p.special2)'), 'six two-special pair templates');
const pairs = R('ROGUE_PAIR_LIST.map(p => [p.special, p.special2].sort().join("+"))').sort().join(',');
check(pairs === ['arrow+swerve','builder+explode','decoy+portal','barbwire+reel','builder+marionette','boomerang+swap'].sort().join(','), 'the requested pairs: ' + pairs);
let sq = { 1: 0, 2: 0, 3: 0 }, dead = 0, bossDead = 0, bad = 0;
for (let n = 0; n < 1500; n++)
    for (let act = 0; act < 3; act++)
        for (const type of ['fight', 'elite', 'boss']) {
            const s = R(`rogueMakeStage(${act}, "${type}")`), opp = 1 + (s.squad ? s.squad.length : 0);
            sq[opp]++;
            if (s.deadlyTouch) { dead++; if (type === 'boss') bossDead++; }
            if (s.squad && (s.squad.length > 2 || !s.special2 || !s.squad.every(e => e.special && e.special2 && e.special !== e.special2))) bad++;
            if (type === 'boss' && s.squad) bad++;
            if (act === 0 && (s.squad || s.deadlyTouch)) bad++;
            if (s.time || !s.goal) bad++;
        }
check(bad === 0, 'squad / deadly generation sane');
check(sq[2] > 0 && sq[3] > 0 && dead > 0 && bossDead > 0, 'duos, trios, deadly fights and deadly bosses all occur ' + JSON.stringify(sq) + ' ' + dead + '/' + bossDead);
// applying a squad: roster, specials, ai flags
R(`rosterLog.length = 0; var sd = rogueMakeStage(2, "elite"); while (!sd.squad || sd.squad.length < 2) sd = rogueMakeStage(2, "elite"); rogueSquadApply(sd);`);
check(R('rosterLog[0][0].join() === "0,1,2,3" && rosterLog[0][1].join() === "0,1,1,1" && teamSize === 2'), 'a trio is laid out 1 vs 3');
check(R('[2,3].every(i => ai[i].on && ai[i].duo && allPlayers[i].special && allPlayers[i].special2 && allPlayers[i].dual)'), 'each extra opponent has two specials and the AI on');
R('rogueSquadApply({})');
check(R('rosterLog[1][0].join() === "0,1" && teamSize === 1 && !ai[2].on && !ai[3].on'), 'a plain fight puts the roster back to 1v1');
// deadly touch
R('rogueSquadApply({ deadlyTouch: true, lvl: .5 }); var me0 = allPlayers[0], e1 = allPlayers[1]; me0.alive = true; me0.invT = 0; me0.awakeT = 0; me0.r = 20; e1.r = 20; e1.alive = true; me0.x = 100; me0.y = 100; e1.x = 400; e1.y = 100;');
R('for (let i = 0; i < 300; i++) rogueDeadlyTick(); ROGUE_SQUAD.grace = 1.2; e1.x = me0.x + 10; e1.y = me0.y;');
check(R('rogueDeadlyTick(), me0.alive === true'), 'no kill during the spawn grace');
R('for (let i = 0; i < 200; i++) rogueDeadlyTick();');
check(R('me0.alive === false'), 'touching a deadly enemy kills after the grace');
R('me0.alive = true; me0.invT = 1; for (let i = 0; i < 400; i++) rogueDeadlyTick();');
check(R('me0.alive === true'), 'protection (invT) stops a deadly touch');
R('me0.invT = 0; e1.x = 600; for (let i = 0; i < 400; i++) rogueDeadlyTick();');
check(R('me0.alive === true'), 'no touch, no kill');
R('rogueSquadApply({});');
R('me0.alive = true; e1.x = me0.x; e1.y = me0.y; for (let i = 0; i < 400; i++) rogueDeadlyTick();');
check(R('me0.alive === true'), 'not deadly: touching is fine');
// reel AI shim
R(`var recorded = []; function aiSpecialAttempt(c){ recorded.push('orig:' + c.id); return { available: false }; } function aiSpecialRun(){ recorded.push('origrun'); } rogueSquadApply({}); `);
R(`var rm = allPlayers[1]; rm.rope = {x:0,y:0}; rm.tp = 0; rm.cd = {reel: 0}; rm.sim = false; var A1 = { sp: null }, K1 = { sp: false, x: false };
   var res = aiSpecialAttempt({ id: 'reel', me: rm, state: A1, keys: K1 }); var res2 = aiSpecialAttempt({ id: 'dash', me: rm, state: A1, keys: K1 });`);
check(R('res.available && res.planChanged && A1.sp && A1.sp.id === "rreel" && K1.sp === true') && R('recorded.join() === "orig:dash"'), 'reel plan starts through the wrapper, other specials pass through');
R('var K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2); var xEarly = K2.x; for (let i = 0; i < 60; i++) { K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2); }');
check(R('K2.sp === true && K2.x === true && xEarly === false'), 'pay out first, then hold weight to reel in');
R('rm.rope = null; K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2);');
check(R('A1.sp === null && K2.sp === false'), 'the plan ends when the rope does');
R('A1.sp = {id:"dash"}; aiSpecialRun(rm, A1, K2);'); check(R('recorded.includes("origrun")'), 'other plans pass through the run wrapper');
console.log(fails ? fails + ' FAILED' : 'all rogue logic checks passed');
process.exit(fails ? 1 : 0);
