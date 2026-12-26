// Render smoke test: every roguelike screen draws on a do-nothing canvas context without throwing. Run: node test/rogue-fx-smoke.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..', 'new'), ctx = { console, Math, performance: { now: () => 1234 }, localStorage: { getItem: () => null, setItem() {} } };
vm.createContext(ctx);
const R = c => vm.runInContext(c, ctx);
R(`var PL=40, DT=1/120, W=1000, H=600, HUD_TOP=660, NET_GAP_CLASSIC=100, NETX=500, NET_GAP=100, score=[0,0], over=false, msg='', pause=0, swapOn=true, pickFixed=false, twoSpecials=false, teamSize=1;
var mkp=id=>({id,team:id,alive:true,special:'dash',special2:'arrow',cd:{dash:0,dash2:0},keys:{},has(){return false},reset(){},x:10,y:10,color:'#4af'});
var allPlayers=[mkp(0),mkp(1),mkp(2),mkp(3)], players=[allPlayers[0],allPlayers[1]], ai=[{},{},{},{}], teamSize=1, layoutRoster=()=>{}, decoys=[];
function setNetGap(){} function stageApply(){} function resetMatch(){score=[0,0];over=false;} function keyBits(){return 0} function aiReset(){} var Music={play(){}}; var campaignOn=()=>campaign.on; var skinClean=s=>s;
var cx = new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
var FX_GOLD='#fd4', fxClamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)), fxOutBack=u=>fxClamp(u), fxOutCubic=u=>fxClamp(u), sideRgb=()=>'1,2,3', iconGlyph=()=>{}, pickSp=id=>({id,name:id.toUpperCase(),icon:id}), PICK_DESC={};
var drawBanner=()=>{}; var projectiles=[], pegs=[], ball={}, projOf=()=>[], PROJ_TYPES={}, EXPLODE_R=200;`);
for (const f of ['js/game/campaign.js', 'js/game/rogue-squad.js', 'js/game/rogue.js', 'js/game/rogue-perks2.js', 'js/game/rogue-augments.js', 'js/game/rogue-augments2.js', 'js/game/rogue-bosses.js', 'js/render/campaign-fx.js', 'js/render/rogue-fx.js'])
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8') + '\n;', ctx, { filename: f });
R('campaign.def = ROGUE_DEF; campaign.practice = null; campaignStart(); campaignDraftPick(0); campaign.draft.lock = 0.001; campaignHold();');
let n = 0;
const t = (label, code) => { try { R(code); n++; } catch (e) { console.log('FAIL', label, e.stack.split('\n').slice(0, 3).join(' | ')); process.exitCode = 1; } };
t('draft', 'drawCampaignFx()');
t('map', 'rogue.t = 1; drawCampaignFx()');
t('map with pos', 'rogue.pos = rogue.map.cols[0][0]; rogue.pos.visited = true; rogue.points = 3; rogue.relics = ["shoes","skin"]; rogueRecalc(); drawCampaignFx()');
t('tree', 'rogueOpenTree(); rogue.t = 1; for (const k of ["A","B","C","D","E"]) {} for (let r = 0; r < 3; r++) for (let c = 0; c < ROGUE_GRID[r].length; c++) { rogue.tcur = [r, c]; drawCampaignFx(); } rogue.tab = 1; drawCampaignFx()');
t('menu', 'rogueRest(); rogue.t = 1; drawCampaignFx()');
t('fight hud + banner', 'rogueStartFight(rogue.map.cols[0][0]); rogue.node = rogue.map.cols[0][0]; drawCampaignFx(); campaign.bannerT = 0; drawCampaignFx(); score[1] = 3; drawCampaignFx()');
t('world fx', 'ROGUE_FX.blasts.push({x:5,y:5,r:50,t:.2}); ROGUE_FX.anchors=[{x:1,y:1,t:5}]; ROGUE_FX.wires=[{ax:0,ay:0,bx:9,by:9}]; rogue.storm={every:5,warn:1,t:1,list:[{x:50,w:64,t:.5,warn:1},{x:90,w:64,t:-1,hit:.2,warn:1}]}; rogue.strings={arm:.3}; drawCampaignFx()');
t('lose menu', 'rogueLose(); rogue.t = 1; drawCampaignFx()');
t('hud label', 'if (!rogueHudLabel().includes("ACT")) throw new Error("label")');
t('banner title', 'rogueBannerTitle()');
console.log(process.exitCode ? 'smoke FAILED' : 'smoke ok (' + n + ' draws)');
