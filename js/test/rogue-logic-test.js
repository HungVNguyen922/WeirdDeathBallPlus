require('./ai-source.js');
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
for (const f of ['js/game/campaign.js', 'js/game/rogue-squad.js', 'js/game/rogue.js', 'js/game/rogue-perks2.js', 'js/game/rogue-augments.js', 'js/game/rogue-augments2.js', 'js/game/rogue-bosses.js'])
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
check(R('rogue.menu && rogue.menu.rows.length === 4 && rogue.points === 1'), 'normal fight: 2 relics + focus + mend, 1 skill point');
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
// Reel / Katana AI (ai-specials-utility.js / -melee.js / -mobility.js, dispatched by ai-specials.js)
R(`var recorded = [], KATANA_GLOBAL = 2000, KATANA_RANGE = 96, KATANA_FULL_W = 40, KATANA_W = 20, KATANA_MIN_T = 0.2, KATANA_FULL_T = 1, KATANA_DELAY = 0.5, fcEnd = 0;
 function aiGoalSign(me) { return me.team === 0 ? 1 : -1; } function aiFoes(me) { return players.filter(q => q.team !== me.team && q.alive); } function aiForecast() { return { end: fcEnd }; }

 var AI_SPECIAL_HANDLERS = {}; function aiSpecialAttempt(c) { const h = AI_SPECIAL_HANDLERS[c.id]; if (!h) { recorded.push('orig:' + c.id); return { available: false }; } const before = c.state.sp; h(c.me, c.state, c.keys); return { available: true, planChanged: c.state.sp !== before }; }
 function aiSpecialRun(me, A, k) { const S = A.sp; if (!S) return; if (S.id === 'reel') aiReelRun(me, A, k, S); else if (S.id === 'katana') aiKatanaRun(me, A, k, S); else recorded.push('origrun'); }`);
const secs = (f, a, b) => { const t = fs.readFileSync(path.join(root, 'js/game', f), 'utf8'); const i = t.indexOf(a), j = t.indexOf(b); if (i < 0 || j < 0) throw new Error('missing section ' + a + ' in ' + f); return t.slice(i, j + b.length); };
R(secs('ai-specials-utility.js', '// --- Reel AI ---', '// --- end Reel AI ---'));
R(secs('ai-specials-melee.js', '// --- Katana AI ---', '// --- end Katana AI ---'));
R('AI_SPECIAL_HANDLERS.reel = aiSpReel; AI_SPECIAL_HANDLERS.katana = aiSpKatana;');
check(R('typeof aiSpReel === "function" && typeof aiSpKatana === "function"'), 'Reel and Katana handlers are in the AI modules');
R(`var rm = allPlayers[1]; rm.team = 1; allPlayers[0].team = 0; rm.rope = {x:0,y:0}; rm.casts = []; rm.sim = false; rm.alive = true; rm.cd = {reel: 0, katana: 0}; rm.onBall = true; rm.tball = ball; rm.tp = -1;
   ball.x = 500; ball.y = 300; ball.r = 20; ball.vx = 0; ball.vy = 0; rm.x = 400; rm.y = 300; var A1 = { sp: null }, K1 = { sp: false, x: false };
   var res = aiSpecialAttempt({ id: 'reel', me: rm, state: A1, keys: K1 }); var res2 = aiSpecialAttempt({ id: 'dash', me: rm, state: A1, keys: K1 });`);
check(R('res.available && res.planChanged && A1.sp.id === "reel" && A1.sp.pay > 0 && K1.sp === true && K1.x === false') && R('recorded.join() === "orig:dash"'), 'reel: with the ball close and the cooldown ready it starts a whip (pay out first); other ids pass through');
R('var K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2); var xEarly = K2.x; for (let i = 0; i < 60; i++) { K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2); }');
check(R('K2.sp === true && K2.x === true && xEarly === false'), 'reel: pays out, then holds weight to reel in');
R('for (let i = 0; i < 200; i++) { K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2); } ');
check(R('A1.sp === null'), 'reel: the plan ends');
R('A1 = { sp: null, reelT: 0 }; K1 = { sp: false, x: false }; rm.cd.reel = 5; ball.x = 900; aiSpecialAttempt({ id: "reel", me: rm, state: A1, keys: K1 });');
check(R('A1.sp && A1.sp.pay === 0 && K1.x === true'), 'reel: cooldown running and the ball far: a quick pull only');
R('A1 = { sp: null }; K1 = { sp: false, x: false }; rm.onBall = false; rm.tball = null; rm.tp = 0; rm.cd.reel = 0; var f0 = allPlayers[0]; f0.alive = true; f0.x = 700; f0.y = 300; ball.x = 300; ball.y = 300; aiSpecialAttempt({ id: "reel", me: rm, state: A1, keys: K1 });');
check(R('A1.sp && A1.sp.pay > 0 && A1.sp.pull === 0'), 'reel: a hooked enemy with the ball on our side is flung away');
R('A1 = { sp: null }; K1 = { sp: false, x: false }; ball.x = 900; aiSpecialAttempt({ id: "reel", me: rm, state: A1, keys: K1 });');
check(R('A1.sp && A1.sp.pay === 0 && A1.sp.pull > 0'), 'reel: a hooked enemy with the ball beyond them is hauled back');
R('rm.rope = null; K2 = {sp:false,x:false}; aiSpecialRun(rm, A1, K2);'); check(R('A1.sp === null'), 'reel: the plan ends when the rope does');
// katana: the enemy (rm, team 1, attacks left: -1) shoots at x = 0; the ball is on the line to it
R(`rm.rope = null; rm.onBall = false; rm.tp = -1; rm.pending = null; rm.x = 800; rm.y = 300; ball.x = 600; ball.y = 300; ball.vx = -400; ball.vy = 0; fcEnd = -1; f0.x = 300; f0.y = 300; f0.invT = 0; f0.awakeT = 0; f0.vx = f0.vy = 0; f0.r = 20;
   var KL = aiKatanaLines(rm);`);
check(R('KL.full === true && KL.dx === -1 && KL.dy === 0 && KL.score >= 5'), 'katana: a line through the ball (toward her goal) and the enemy is a full charge');
R('A1 = { sp: null, katT: 0 }; K1 = { sp: false, x: false, l: false, r: false, up: false, dn: false }; aiSpecialAttempt({ id: "katana", me: rm, state: A1, keys: K1 });');
check(R('A1.sp && A1.sp.id === "katana" && A1.sp.hold > KATANA_FULL_T && K1.sp && K1.l && !K1.r'), 'katana: starts charging with the arrow on that line');
R('for (let i = 0; i < 200; i++) { K2 = {sp:false}; aiSpecialRun(rm, A1, K2); if (!K2.sp) break; }'); check(R('!K2.sp && A1.sp === null'), 'katana: lets go after the charge');
R('ball.x = 600; ball.y = 100; f0.y = 800; ball.vx = 400; fcEnd = 1;'); R('KL = aiKatanaLines(rm);');
check(R('!(KL.dx === 1 && KL.dy === 0 && KL.score > 1)'), 'katana: it does not choose a line that sends the ball into its own goal');
R('A1 = { sp: null, katT: 0 }; K1 = { sp: false }; f0.y = 800; ball.x = 600; ball.y = 100; ball.vx = 400; fcEnd = 1; f0.x = 1500; f0.y = 100; aiSpecialAttempt({ id: "katana", me: rm, state: A1, keys: K1 });');
check(R('!A1.sp || A1.sp.dx !== 1'), 'katana: does not blast its own goal');
check(R('recorded.includes("orig:dash")'), 'katana/reel: wrappers still call the original for other specials');
R('A1.sp = {id:"dash"}; aiSpecialRun(rm, A1, K2);'); check(R('recorded.includes("origrun")'), 'other plans pass through the run wrapper');

// ---- economy / threat modes / layered augments ----
R('var goalOf = t => t === 0 ? campaignGoal() : campaignLose();');
check(R('ROGUE_PTS.fight === 1 && ROGUE_PTS.elite === 2 && ROGUE_PTS.boss === 3') && R('rogueTree("dash").a3.cost === 4 && rogueTree("dash").x.cost === 5'), 'skill points are scarcer and tier 3 / capstone cost more');
R(`campaign.stage = 0; ROGUE_DEF.stages[0] = { goal: 8, threat: 'double', lvl: .5 }; rogue.cap = 20; rogue.aiBase = 0; rogue.mods = rogue.mods || {}; score = [0, 0]; over = false; rogue.streak = 0;`);
R('score[1] = 1; rogueOnPoint(1);');
check(R('score[1]') === 2, 'double threat: her first point counts 2');
R(`ROGUE_DEF.stages[0].threat = 'snow'; score = [0, 0]; rogue.streak = 0; var seq = []; for (let i = 0; i < 4; i++) { score[1]++; rogueOnPoint(1); seq.push(score[1]); }`);
check(R('seq.join()') === '1,3,6,10', 'snowball: 1, then 2, 3, 4 points: ' + R('seq.join()'));
R('rogue.me = allPlayers[0]; rogueOnPoint(0);');
check(R('rogue.streak') === 0, 'a point for you resets the snowball');
R('ROGUE_DEF.stages[0].threat = null; score = [0, 0]; rogue.streak = 0; score[1] = 1; rogueOnPoint(1);');
check(R('score[1]') === 1, 'no threat mode: a point is a point');
R('ROGUE_DEF.stages[0] = { goal: 8, threat: "snow", lvl: .5 }; rogue.cap = 6; rogue.aiBase = 0; score = [0, 0]; rogue.streak = 0; over = false; for (let i = 0; i < 4; i++) { score[1]++; rogueOnPoint(1); if (over) break; }');
check(R('over && score[1] <= goalOf(1)'), 'a snowball can fill the meter early, and the score is clamped');
let lay = { 0: 0, 1: 0, 2: 0 }, termin = 0, thr = 0, badGroup = 0;
for (let n = 0; n < 3000; n++)
    for (let act = 0; act < 3; act++)
        for (const type of ['fight', 'elite']) {
            const s = R(`rogueMakeStage(${act}, "${type}")`);
            lay[Math.min(3, s.affixes.length)] = (lay[Math.min(3, s.affixes.length)] || 0) + 1;
            const names = s.affixes;
            if (names.filter(a => ['NO WALLS', 'ICE', 'ABYSS'].includes(a)).length > 1) badGroup++;
            if (names.filter(a => ['DOUBLE THREAT', 'SNOWBALL'].includes(a)).length > 1) badGroup++;
            if (s.map) termin++;
            if (s.threat) thr++;
            if (act === 0 && (s.threat || s.map === 'ice' || s.map === 'abyss')) badGroup++;
        }
check(badGroup === 0 && termin > 0 && thr > 0 && lay[2] > 0 && lay[3] > 0, 'layered affixes: at most one terrain and one threat rule ' + JSON.stringify(lay));
// ---- new skill-tree branches ----
for (const sp of ['swerve', 'builder', 'marionette', 'portal', 'mines', 'split', 'warp'])
    check(R(`(() => { const t = rogueTree("${sp}"); return Object.keys(t).length === 10 && Object.values(t).every(n => n.name && n.desc && n.m); })()`), sp + ' has a full tree');
check(R('rogueTree("swerve").a1.m.swerveSpin') === 0.5 && R('rogueTree("warp").a2.m.warpBlock') === 1 && R('rogueTree("mines").a3.m.mineMax') === 4, 'new nodes are the ones listed');
R(`var BALL_W_MAX = 10, ballWMax = b => BALL_W_MAX * (1 + 4 * Math.max(0, Math.min(1, b.wBoost || 0))), MARIONETTE_V = 800, PORTAL_R = 40, PORTAL_MIN_V = 100, PORTAL_EXIT_GAP = 6, MINE_R = 200, MINE_STACK_FACTOR = 2, MINE_KICK_MIN = 100, MINE_KICK_MAX = 600, MINE_FALLOFF = 1, PARRY_WINDOW = 0.05, SPLIT_FACTOR = 0.5, SPLIT_MIN_S = 0.2, BUILDER_MAX = 4, BALL_TM = 1;
 var mines = [], mineY = m => m.y, mineCount = p => mines.reduce((n, m) => n + (m.owner === p ? m.n : 0), 0), MINE_MAX = 3, NETX = 500;
 var bkShape = () => [[-10,-10],[10,-10],[10,10],[-10,10]], bkMass = pts => ({ pts, k2: 100 }), removeBlock = b => { projectiles.splice(projectiles.indexOf(b), 1); };
 var detonateCalls = 0, detonateMines = (p, sel) => { detonateCalls++; const mine = mines.filter(m => m.owner === p); mines = mines.filter(m => m.owner !== p); return mine.length > 0; }, breakBlock = b => { b.broken = 1; };
 function partnerOf(q) { for (const o of portals) if (o !== q && o.owner === q.owner) return o; return null; }
 var me2 = allPlayers[0]; me2.r = 20; me2.vx = me2.vy = 0; me2.x = 100; me2.y = 300; me2.cd = { swerve: 0, marionette: 0 }; me2.keys = { x: false }; me2.s = 1;
 rogue.on = true; rogueRecalc(); ROGUE_FX2.hooks = false; rogueAug2Reset();`);
const setFx = o => R(`rogue.mods.fx = ${JSON.stringify(o)};`);
// swerve
setFx({ swerveSpin: 1, swerveInject: 0.5, swerveHold: 3, swerveDecoy: 1, swerveMag: 1 });
R(`ball.w = 0; ball.wBoost = 0; ball.vx = 500; ball.vy = 0; decoys.push({ owner: me2, vx: 100, vy: 0, x: 0, y: 0 }); rogueAug2Tick(me2, rogue.mods); me2.cd.swerve = 5; ball.w = 2; ball.wBoost = 1; rogueAug2Tick(me2, rogue.mods);`);
check(R('Math.abs(ball.w) >= 5') && R('decoys[0].vy !== 0'), 'swerve: injected spin and a curving decoy');
R('ball.wBoost = 0.4; for (let i = 0; i < 20; i++) rogueAug2Tick(me2, rogue.mods);');
check(R('ball.wBoost === 1'), 'swerve: the boost is held');
R('decoys.length = 0; ball.pull = null;');
// builder
setFx({ blockSize: 0.5, blockBlast: 1, blockHeavy: 2, blockDur: 1 });
R(`projectiles.length = 0; var blk = spawnProjectile('block', me2, 300, 300, 0, 0, { pts: [[-10,-10],[10,-10],[10,10],[-10,10]], r: 14, k2: 100, tm: 1, ti: 100, dur: 1, broken: 0 }); rogueAug2Tick(me2, rogue.mods);`);
check(R('blk.r') === 21 && R('blk.pts[0][0]') === -15 && R('blk.dur') === 2, 'builder: block is bigger and sturdier');
R('rogueAug2Tick(me2, rogue.mods); rogueAug2Tick(me2, rogue.mods);'); check(R('blk.r') === 21, 'builder: a block is only enlarged once');
R('var e1 = allPlayers[1]; e1.alive = true; e1.r = 20; e1.x = 300; e1.y = 300; e1.vx = 100; e1.vy = 0; rogueAug2Tick(me2, rogue.mods);');
check(R('e1.vx < 100 && e1.vy > 0'), 'builder: an enemy touching a block is weighed down');
R('var blastsBefore = ROGUE_FX.blasts.length; breakBlock(blk);'); check(R('ROGUE_FX.blasts.length') > R('blastsBefore'), 'builder: a breaking block detonates');
// marionette
setFx({ puppetAll: 1, puppetFoe: 1 });
R(`projectiles.length = 0; var arw = spawnProjectile('arrow', me2, 150, 300, 0, 0, {}); e1.vx = e1.vy = 0; me2.keys.x = true; rogueAug2Tick(me2, rogue.mods); me2.cd.marionette = 5; ball.pull = { t: 1, ux: 1, uy: 0 }; rogueAug2Tick(me2, rogue.mods);`);
check(R('arw.vx') > 400 && R('e1.vx') >= 800, 'marionette: the shove steers your arrow and, holding weight, the nearest enemy');
R('me2.keys.x = false; for (let i = 0; i < 100; i++) rogueAug2Tick(me2, rogue.mods); e1.vx = 0; me2.cd.marionette = 0; rogueAug2Tick(me2, rogue.mods); me2.cd.marionette = 5; ball.pull = { t: 1, ux: 1, uy: 0 }; rogueAug2Tick(me2, rogue.mods);');
check(R('e1.vx') === 0, 'marionette: without weight the enemy is not puppeted');
// portal
setFx({ portalSize: 1 });
R(`portals.length = 0; portals.push({ id: 1, x: 100, y: 100, ang: 0, owner: me2 }, { id: 2, x: 800, y: 100, ang: 0, owner: me2 }); ball.x = 100 + 90; ball.y = 100; ball.r = 20; ball.vx = 0; ball.vy = 0; rogueAug2Tick(me2, rogue.mods);`);
check(R('ball.x') > 800, 'portal: a body in the enlarged ring is carried through');
R('for (let i = 0; i < 5; i++) rogueAug2Tick(me2, rogue.mods);'); check(R('ball.x') > 800, 'portal: it is not sent straight back');
// mines
setFx({ mineMax: 2, mineRadius: 0.5, mineStack: 1 });
R(`mines.length = 0; mines.push({ owner: me2, n: 1, x: 0, y: 0 }, { owner: me2, n: 2, x: 300, y: 0 }); rogueAug2Tick(me2, rogue.mods);`);
check(R('mineCount(me2) < MINE_MAX') && R('mines.some(m => m.owner !== me2)'), 'mines: the extras move to the stand-in owner so more can be planted');
R(`e1.x = 380; e1.y = 0; e1.vx = e1.vy = 0; ball.x = 700; ball.y = 700; ball.vx = ball.vy = 0; var ok = detonateMines(me2);`);
check(R('ok === true && mines.length === 0') && R('e1.vx') !== 0, 'mines: both owners\' mines go off together, with an extra push');
// split
setFx({ splitParry: 0.1, splitPull: 1, splitInv: 1 });
R(`me2.parryWin = 0; rogueAug2Tick(me2, rogue.mods); me2.parryWin = PARRY_WINDOW; rogueAug2Tick(me2, rogue.mods);`);
check(Math.abs(R('me2.parryWin') - 0.15) < 1e-9, 'split: the parry window is longer');
R('me2.s = 0.2; me2.invT = 0; rogueAug2Tick(me2, rogue.mods);'); check(R('me2.invT') > 0, 'split: invulnerable at the smallest size');
R('me2.s = 1; me2.invT = 0; me2.splitLock = 0; me2.x = 100; me2.y = 300; rogueAug2Tick(me2, rogue.mods); ball.x = 150; ball.y = 300; ball.vx = ball.vy = 0; me2.x = 700; me2.splitLock = 1; rogueAug2Tick(me2, rogue.mods);');
check(R('ball.vx') > 0, 'split: switching bodies drags nearby things toward the new body');
// warp
setFx({ warpBlock: 1 });
R(`projectiles.length = 0; me2.warpFx = { t: 0.5, ax: 200, ay: 250, bx: 600, by: 250 }; rogueAug2Tick(me2, rogue.mods); for (let i = 1; i < 30; i++) { me2.warpFx = { ...me2.warpFx, t: 0.5 - i * 0.01 }; rogueAug2Tick(me2, rogue.mods); }`);
check(R('projOf("block").length') === 1 && R('projOf("block")[0].x') === 200, 'warp: ONE circle block is left where you jumped from, however many ticks the rings fade');
R('rogue.on = false;');

// ---- accelerator / hopper / smoke / swap / reel augments ----
for (const sp of ['accelerator', 'hopper', 'smoke', 'swap', 'reel'])
    check(R(`(() => { const t = rogueTree("${sp}"); return Object.keys(t).length === 10 && Object.values(t).every(n => n.name && n.desc && n.m); })()`), sp + ' has a full tree');
R(`var ACCELERATOR_BOOST = 0.25, ACCELERATOR_MAX = 3, statics = [], STATIC_TYPES = { accelerator: { max: 3, step(s, bodies) { recorded.push('origstep'); } } }, segCross = () => true,
   acceleratorBoosts = (b, s) => b === s.owner; var SMOKE_T = 5, SMOKE_FADE = 1, SMOKE_R = 200; function smokeReach(p) { return SMOKE_R; } function smogged(p) { return p.alive && p.smokeT > 0; }
   var REEL_BALL_ACC = 3000, REEL_BALL_V = 800, COUNTER_T = 5, COUNTER_FX = .6, katanaCut = (q, b) => { b.s = Math.max(0.2, b.s - 0.25); b.r = 20 * b.s; return true; }, katanaCutOrKill = (q, b) => { if (b.s <= 0.2 + 1e-9) { q.alive = false; return true; } return katanaCut(q, b); }, splitR = s => 20 * s;
   function Player() {} allPlayers.forEach(p => Object.setPrototypeOf(p, Player.prototype)); rogue.on = true; ROGUE_FX2.hooks = false; ROGUE_FX2.accMax0 = undefined; rogueRecalc(); rogueAug2Reset();`);
// accelerator
setFx({ accelBoost: 1, accelAll: 1, accelMax: 2 });
R('rogueAccelMax();'); check(R('STATIC_TYPES.accelerator.max') === 5, 'accelerator: +2 nodes');
R(`statics.length = 0; me2.alive = true; for (let i = 1; i <= 3; i++) statics.push({ type: 'accelerator', owner: me2, id: i, x: i * 100, y: 100 }); me2.vx = 100; me2.vy = 0; me2.x = 50; me2.y = 50;
   rogueAug2Tick(me2, rogue.mods); STATIC_TYPES.accelerator.step.call(STATIC_TYPES.accelerator, statics[2], [me2]); STATIC_TYPES.accelerator.step.call(STATIC_TYPES.accelerator, statics[1], [me2]);`);
check(Math.abs(R('me2.vx') - 100 * Math.min(3.5, Math.pow(1.5, 3))) < 1e-6, 'accelerator: one crossing gives every line\'s boost, once per tick: ' + R('me2.vx'));
setFx({}); R('recorded.length = 0; STATIC_TYPES.accelerator.step(statics[2], [me2]);'); check(R('recorded.includes("origstep")'), 'accelerator: without the nodes the original step runs');
// hopper
setFx({ hopInv: 2, hopCrash: 2 });
R(`me2.clinging = false; me2.hopT = 0.2; me2.hopDir = [1, 0]; me2.invT = 0; e1.alive = true; e1.invT = 0; e1.awakeT = 0; e1.smokeT = 0; e1.s = 1; e1.r = 20; e1.x = me2.x + 30; e1.y = me2.y; e1.vx = e1.vy = 0; rogueAug2Tick(me2, rogue.mods);`);
check(R('me2.invT') > 0 && R('e1.s') === 0.75 && R('e1.vx') > 0, 'hopper: invulnerable mid-hop; a crash cuts 25% and sends them flying');
R('e1.rgHop = 0; e1.s = 0.2; e1.r = 4; e1.x = me2.x + 10; rogueAug2Tick(me2, rogue.mods);'); check(R('e1.alive') === false, 'hopper: a crash kills one already at the smallest size');
R('e1.alive = true; e1.s = 1; e1.r = 20; me2.hopT = 0; me2.clinging = true; me2.invT = 0; rogueAug2Tick(me2, rogue.mods);'); check(R('me2.invT') > 0, 'hopper: invulnerable while clinging');
R('me2.clinging = false; me2.invT = 0; rogueAug2Tick(me2, rogue.mods);'); check(R('me2.invT') === 0, 'hopper: no armour in the open');
// smoke
setFx({ smokeLong: 1, smokeSize: 0.5, smokeSpeed: 0.5 });
R(`me2.speedMul = 1; me2.smokeT = 0; me2.smokeX = 100; me2.smokeY = 300; rogueAug2Tick(me2, rogue.mods); me2.smokeT = 5; rogueAug2Tick(me2, rogue.mods); var ticks = 0; while (me2.smokeT > 0 && ticks < 3000) { me2.smokeT -= DT; rogueAug2Tick(me2, rogue.mods); ticks++; }`);
check(R('ticks') * R('DT') > 8, 'smoke: the cloud lasts much longer (' + (R('ticks') * R('DT')).toFixed(1) + ' s)');
check(R('smokeReach(me2)') === 300 && R('smokeReach(allPlayers[1])') === 200, 'smoke: your cloud is 50% bigger, theirs is not');
R('me2.smokeT = 3; me2.speedMul = 1; ROGUE_FX2.smokeOn = false; rogueAug2Tick(me2, rogue.mods);'); check(R('me2.speedMul') === 1.5, 'smoke: faster inside it');
R('me2.smokeT = 0; rogueAug2Tick(me2, rogue.mods);'); check(R('me2.speedMul') === 1, 'smoke: back to normal outside');
// swap
setFx({ swapGrow: 0.5, swapHole: 2, swapHoleKill: 1 });
R(`me2.smokeT = 0; ball.x = 900; ball.y = 100; ball.r = 20; ROGUE_FX2.ballR0 = 20; e1.alive = true; e1.s = 1; e1.r = 20; e1.x = 400; e1.y = 400; e1.vx = e1.vy = 0; e1.ground = false; e1.invT = 0; var e2 = allPlayers[2]; Object.setPrototypeOf(e2, Player.prototype); e2.alive = true; e2.team = 1; e2.x = 480; e2.y = 400; e2.r = 20; e2.vx = e2.vy = 0; e2.invT = 0; e2.awakeT = 0; e2.smokeT = 0;
   players.push(e2); me2.swapFx = { t: 1, ax: 400, ay: 400, bx: 100, by: 300 }; rogueAug2Tick(me2, rogue.mods);`);
check(Math.abs(R('e1.s') - 1.5) < 1e-9 && R('ROGUE_FX2.holes.length') === 1, 'swap: the swapped player grows 50% and becomes a black hole');
R('for (let i = 0; i < 30; i++) rogueAug2Tick(me2, rogue.mods);');
check(R('e2.vx') < 0 || R('e2.x') < 480 || R('e2.alive') === false, 'swap: things within 2 PL are pulled in (and die at the centre)');
R('players.pop(); ROGUE_FX2.holes = [];');
// reel
setFx({ reelChain: 2, reelBlast: 1, reelAbc: 1 });
R(`me2.tp = -1; me2.onBall = true; me2.tball = ball; me2.counterT = 0; me2.x = 100; me2.y = 300; ball.x = 300; ball.y = 300; ball.vx = ball.vy = 0; decoys.length = 0; decoys.push({ owner: me2, x: 340, y: 300, vx: 0, vy: 0, r: 10 });
   var rcast = { type: 'reel', rem: 0, mode: 2 }; me2.casting = t => t === 'reel' ? rcast : null; rogueAug2Tick(me2, rogue.mods);`);
check(R('decoys[0].vx') < 0 && R('ROGUE_FX2.chain.length') >= 3, 'reel: a decoy near the reeled ball is pulled along, chain drawn');
check(R('me2.counterT') === 5, 'reel: pulling the ball in arms the counter boost');
R('var b0 = ROGUE_FX.blasts.length; rcast = { type: "reel", rem: 50, mode: 1 }; rogueAug2Tick(me2, rogue.mods); rcast = { type: "reel", rem: 0, mode: 0 }; rogueAug2Tick(me2, rogue.mods);');
check(R('ROGUE_FX.blasts.length') > R('b0'), 'reel: a pay-out that reaches full length explodes');
R('rogue.on = false; rogueAccelMax(true);');

// ---- wallless goal guard ----
R(`var STG = { wallless: true }, W = 2000, playerReach = () => 300, wgOrig = 1;`);
R(secs('ai.js', '// ---- Wallless goal guard', '    k.dn = false;\n}'));
R('function aiSpecial(me, A, k) { aiWallGuard(me, A, k); }');
R(`var g1 = allPlayers[1]; g1.team = 1; g1.alive = true; g1.onBall = false; g1.sim = false; g1.stunT = 0; g1.ground = true; g1.x = 1900; g1.y = 800; ball.x = 1200; ball.y = 300; ball.vx = 600; ball.vy = 0; ball.r = 20; var GA = {}, GK = { x: false, z: false, up: false, dn: false };
   aiSpecial(g1, GA, GK);`);
check(R('wgOrig === 1 && GK.x === true && GK.z === true'), 'wallless: a high shot at her goal -> weight held and the grapple tapped (first tap)');
R('var zs = []; for (let i = 0; i < 60; i++) { GK = { x: false, z: false, up: false, dn: false }; aiSpecial(g1, GA, GK); zs.push(GK.z); }');
check(R('zs.includes(true) && zs.includes(false)') && R('GK.x === true'), 'wallless: the grapple is tapped, not held, while hopping');
R('ball.x = g1.x - 100; ball.y = g1.y - 150; GK = { x: false, z: false, up: false, dn: false }; aiSpecial(g1, GA, GK);');
check(R('GK.z === true && GK.x === true'), 'wallless: ball in reach -> the grapple is held to grab it');
R('STG.wallless = false; ball.x = 1200; ball.y = 300; GK = { x: false, z: false, up: false, dn: false }; aiSpecial(g1, GA, GK);'); check(R('!GK.x && !GK.z'), 'normal stage: untouched');
R('STG.wallless = true; ball.y = 900; ball.vy = 0; GK = { x: false, z: false, up: false, dn: false }; aiSpecial(g1, GA, GK);'); check(R('!GK.x && !GK.z'), 'wallless: a low shot is left to the ordinary defence');
R('ball.y = 300; ball.vx = -600; GK = { x: false, z: false, up: false, dn: false }; aiSpecial(g1, GA, GK);'); check(R('!GK.x'), 'wallless: a ball flying away from her goal is ignored');
check(R('ROGUE_DEF.name') === 'THE ASCENT', 'mode is named THE ASCENT');
console.log(fails ? fails + ' FAILED' : 'all rogue logic checks passed');
process.exit(fails ? 1 : 0);
