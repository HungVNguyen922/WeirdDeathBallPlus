// CAMPAIGN - solo play: six stages, one boss each, in the style of Touhou's stage list. You are Blue (seat 0), the boss is Red (seat 1, the computer).
// It is ONE LONG RUN: there is no restart (R is off, and the menu button asks before it quits). Win a stage by scoring its `goal` points before the boss scores the same number; then the
// next stage starts with a fresh score, its own net, and the next boss. LOSE a stage and the whole run starts again from stage 1 (`continues` counts the tries).
// Points do not end the round: after a point the ball respawns at the top of the net and falls down the net line, anyone who was killed respawns at once, and play carries on.
// Offline only, never saved: a plain local mode that sits on top of rules.js (goalOf(), point(), newRound()) and ai.js (aiPickSpecial, ai[i].lvl / .plunge, aiLag).
// ROGUELIKE LOADOUT: the campaign is always a two-special game. Before stage 1 you are offered 3 random specials and keep one; before stage 3 you are offered 3 more (never the one
// you have) for your second key. After that the loadout is fixed for the run (the free-swap menu is off). A new run (after a loss) drafts again. Every stage opens with a banner.
// Load after ai.js. A boss is one entry of CAMPAIGN_STAGES; campaignApply() puts it into the game. Add fields there for new bosses and read them in campaignApply().
// Boss skins: one list of layers per stage (see skin-data.js: t shape, x/y centre in player radii, w/h half size, r rotation, c colour, o 0 = inside the circle / 1 = outside, like a hat).
// The team colour rim is always drawn on top, so the boss stays Red. Draw new ones in the skin editor and paste the layers here.
const L = (t, x, y, w, h, r, c, o) => ({ t, x, y, w, h, r, c, o });
const CAMPAIGN_SKINS = [
    [L('oval', 0, 0, 1, 1, 0, '#ffd54f', 0), L('oval', -0.35, -0.2, 0.14, 0.2, 0, '#222222', 0), L('oval', 0.35, -0.2, 0.14, 0.2, 0, '#222222', 0), L('half', 0, 0.4, 0.45, 0.3, 0, '#c62828', 0), L('tri', 0, -1.2, 0.55, 0.5, 0, '#8d6e63', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#7e57c2', 0), L('star', -0.4, -0.3, 0.25, 0.25, 0, '#ffffff', 0), L('star', 0.4, 0.1, 0.25, 0.25, 0, '#ffffff', 0), L('star', -0.1, 0.5, 0.2, 0.2, 0, '#ffffff', 0), L('ring', 0, 0, 1.3, 1.3, 0, '#b39ddb', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#26c6da', 0), L('rect', -0.35, 0, 0.12, 1.2, 25, '#006064', 0), L('rect', 0.35, 0, 0.12, 1.2, 25, '#006064', 0), L('rect', 0, -0.55, 1.15, 0.13, 0, '#ffffff', 1), L('tri', -0.6, -1.0, 0.3, 0.4, -20, '#00838f', 1), L('tri', 0.6, -1.0, 0.3, 0.4, 20, '#00838f', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#37474f', 0), L('cross', -0.35, -0.15, 0.2, 0.2, 45, '#ff7043', 0), L('cross', 0.35, -0.15, 0.2, 0.2, 45, '#ff7043', 0), L('moon', -1.3, 0, 0.5, 0.7, 0, '#ff7043', 1), L('moon', 1.3, 0, 0.5, 0.7, 180, '#ff7043', 1), L('tri', -0.5, -1.15, 0.25, 0.45, 0, '#263238', 1), L('tri', 0.5, -1.15, 0.25, 0.45, 0, '#263238', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#d2c4a7', 0), L('moon', 0.42, -0.62, 0.89, 0.9, -45, '#ffffff', 0, 1), L('moon', 0.94, -0.78, 0.89, 0.9, -45, '#ffffff', 0, 1), L('moon', 0, -0.53, 0.89, 0.9, 57, '#ffffff', 0, 1), L('half', 0.52, 0.01, 0.4, 0.4, -8, '#5f1111', 0, 2), L('half', -0.52, 0.01, 0.4, 0.24, 8, '#5f1111', 0, 2), L('half', 0, 0.58, 0.4, 0.15, 180, '#000000', 0), L('tri', 1.36, 0.1, 0.16, 0.4, 81, '#d2c4a7', 1), L('tri', -1.36, 0.1, 0.16, 0.4, -81, '#d2c4a7', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#212121', 0), L('ring', 0, 0, 0.75, 0.75, 0, '#d50000', 0), L('star', 0, 0, 0.35, 0.35, 0, '#d50000', 0), L('tri', -0.5, -1.2, 0.25, 0.4, 0, '#ffca28', 1), L('tri', 0, -1.3, 0.25, 0.5, 0, '#ffca28', 1), L('tri', 0.5, -1.2, 0.25, 0.4, 0, '#ffca28', 1), L('rect', -0.7, -2.3, 0.03, 1.2, 0, '#e0e0e0', 1), L('rect', 0.7, -2.3, 0.03, 1.2, 0, '#e0e0e0', 1)],
];
const CAMPAIGN_STAGES = [
    // name / boss: shown to the player (placeholders for most).
    // goal: points to clear the stage = points the boss needs to beat you. gap: the net's gap at the top (NET_GAP): 4*PL = the classic net, a smaller gap = a taller net, H = no net.
    // special: the boss' ability (any id the AI knows, AI_SPECIAL_POOL). special2: a second one on the boss' second key (the AI uses dash from either key). dashes: 2 = a second, separate dash.
    // gimmick: 'dashCut' = every point (either way) shaves 1 s (CAMPAIGN_DASH_CUT) off one of her two dash cooldowns, picked at random.   plunge: how much the AI likes shots that come down steeply (0 = no preference).
    // lvl: how sharp the boss is (0..1; a lower level reacts later, see aiLag in ai.js).
    // time: the stage clock in seconds (none = no limit): when it runs out the player wins only by being AHEAD (a tie is a loss, and a timeout win is worth less).
    // speedAt: with 'dashCut', the player reaching this many points takes every cooldown off her dashes.   drive: how much the AI likes flat, fast shots at the top half of the goal (see plunge).   sweep: the same for shots that skim the floor into the bottom half.
    // combo: a combined AI plan for her two specials ('decoyArrow', 'transmit' = stage 4's instant transmission, 'sweep' = stage 6's volleying).
    { name: 'Stage 1', boss: 'Boss 1', goal: 5, time: 60, gap: 6 * PL, special: 'dash', plunge: 120, lvl: 0.5, skin: CAMPAIGN_SKINS[0] },
    { name: 'Stage 2', boss: 'Boss 2', goal: 5, time: 90, gap: 6 * PL, special: 'plinko', plinkoBoost: true, lvl: 0.6, skin: CAMPAIGN_SKINS[1] },
    { name: 'Stage 3', boss: 'Boss 3', goal: 7, time: 120, gap: 4 * PL, special: 'dash', dashes: 2, gimmick: 'dashCut', speedAt: 4, plunge: 120, lvl: 0.7, skin: CAMPAIGN_SKINS[2] },
    { name: 'Stage 4', boss: 'Boss 4', goal: 7, time: 180, gap: 4 * PL, special: 'explode', special2: 'warp', combo: 'transmit', explodeCd: 3, drive: 100, lvl: 0.8, skin: CAMPAIGN_SKINS[3] },
    { name: 'Stage 5', boss: 'Boss 5', goal: 7, time: 210, gap: 4 * PL, special: 'decoy', special2: 'arrow', arrows: 5, arrowSend: 700, combo: 'decoyArrow', drive: 100, lvl: 0.9, skin: CAMPAIGN_SKINS[4] },
    { name: 'Stage 6', boss: 'Boss 6', goal: 9, gap: 4 * PL, special: 'marionette', special2: 'bat', combo: 'sweep', sweep: 100, lvl: 1, skin: CAMPAIGN_SKINS[5], swarm: { first: 6, every: 9, max: 4, life: 30 } },
];

// ================= CAMPAIGN 2: THE TRICKSTERS =================
// Six rivals, each built round a pair of the base game's specials. Its own draft (CAMPAIGN_OFFERS_2 below: fixed cards, like campaign 1's), its own terrain per stage (CAMPAIGN_MAPS) and a few new stage fields:
// tag / rule: the two extra lines of the stage banner.   map: a CAMPAIGN_MAPS id ('wallless', 'abyss' = trench + midline islands + deadly floor, 'ice').
// duo: the boss plays BOTH of her specials on their own keys (like a two-special player in the base game) instead of one combined plan.   noCd: ids of HER specials that never cool down.
// freeMines: nobody's Mines ever cool down, and a blast can pick which of your mines go off (hold an arrow: only the mines that way, see physics/mines.js). Applies to you and to her.
// bossSpeed: her ground speed multiplier (you keep yours).   noVeil: YOU can be knocked past the goal line (the veil that stops decoys and the boss does not stop you): fully inside a goal = dead.
// floorSafe: the boss is not hurt by a deadly floor, walls or ceiling (you still are).   chuck: her shots are only worth anything if they hit YOU (stage 5: her goal is sealed, so there is nothing else to aim at).
// abcAt: after this many Aerial Boost Counters (ABCs, from either side, cumulative over the stage) her abcZero specials have no cooldown for the rest of the stage.
// boomSpam / kill / mineNet / stomp / perch / step: AI style switches read in ai.js (see the Campaign 2 section there).
const CAMPAIGN_SKINS_2 = [
    [L('oval', 0, 0, 1, 1, 0, '#90a4ae', 0), L('rect', -0.36, -0.14, 0.3, 0.19, 0, '#212121', 0), L('rect', 0.36, -0.14, 0.3, 0.19, 0, '#212121', 0), L('rect', 0, -0.16, 0.1, 0.04, 0, '#212121', 0), L('half', 0, 0.42, 0.3, 0.12, 180, '#37474f', 0), L('oval', -0.55, -1.1, 0.45, 0.35, 0, '#cfd8dc', 1), L('oval', 0, -1.3, 0.55, 0.45, 0, '#eceff1', 1), L('oval', 0.55, -1.1, 0.45, 0.35, 0, '#cfd8dc', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#ffb74d', 0), L('oval', -0.32, 0.05, 0.11, 0.15, 0, '#212121', 0), L('oval', 0.32, 0.05, 0.11, 0.15, 0, '#212121', 0), L('rect', 0, -0.35, 1, 0.12, 0, '#c62828', 0), L('moon', 0, 0.45, 0.5, 0.4, 180, '#6d4c41', 0), L('moon', -1.3, -0.6, 0.42, 0.55, 30, '#6d4c41', 1), L('moon', 1.3, -0.6, 0.42, 0.55, 150, '#6d4c41', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#ef6c00', 0), L('ring', 0, 0.1, 0.75, 0.75, 0, '#212121', 0), L('tri', -0.35, -0.2, 0.22, 0.12, 20, '#212121', 0), L('tri', 0.35, -0.2, 0.22, 0.12, -20, '#212121', 0), L('star', 0, 0.15, 0.3, 0.3, 0, '#ffeb3b', 0), L('rect', 0.1, -1.25, 0.04, 0.35, 12, '#8d6e63', 1), L('star', 0.2, -1.65, 0.22, 0.22, 0, '#fff176', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#43a047', 0), L('half', 0, 0.38, 0.6, 0.35, 180, '#1b5e20', 0), L('rect', -0.28, 0.4, 0.05, 0.1, 0, '#ffffff', 0), L('rect', 0.28, 0.4, 0.05, 0.1, 0, '#ffffff', 0), L('oval', -0.5, -0.95, 0.3, 0.32, 0, '#ffffff', 1), L('oval', 0.5, -0.95, 0.3, 0.32, 0, '#ffffff', 1), L('oval', -0.5, -0.92, 0.12, 0.2, 0, '#b71c1c', 1), L('oval', 0.5, -0.92, 0.12, 0.2, 0, '#b71c1c', 1), L('ring', 0, 0, 1.28, 1.28, 0, '#ff1744', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#1a237e', 0), L('ring', -0.42, 0.05, 0.36, 0.5, 0, '#ff9800', 0), L('ring', 0.42, 0.05, 0.36, 0.5, 0, '#29b6f6', 0), L('oval', -0.42, 0.05, 0.16, 0.28, 0, '#ffcc80', 0), L('oval', 0.42, 0.05, 0.16, 0.28, 0, '#b3e5fc', 0), L('rect', 0, -1.2, 0.5, 0.45, 0, '#111111', 1), L('rect', 0, -0.8, 0.9, 0.09, 0, '#111111', 1), L('rect', 0, -0.92, 0.5, 0.08, 0, '#ab47bc', 1)],
    [L('oval', 0, 0, 1, 1, 0, '#78909c', 0), L('rect', 0, 0.25, 0.75, 0.05, 0, '#e3f2fd', 0), L('rect', -0.35, 0.05, 0.05, 0.3, 0, '#e3f2fd', 0), L('rect', 0.35, 0.05, 0.05, 0.3, 0, '#e3f2fd', 0), L('oval', -0.32, -0.12, 0.1, 0.14, 0, '#212121', 0), L('oval', 0.32, -0.12, 0.1, 0.14, 0, '#212121', 0), L('half', 0, -0.5, 1, 0.55, 0, '#ffb300', 1), L('rect', 0, -0.5, 1.2, 0.07, 0, '#ff8f00', 1), L('rect', 0, -1.1, 0.12, 0.12, 0, '#ff8f00', 1)],
];
const CAMPAIGN_STAGES_2 = [
    { name: 'Stage 1', boss: 'Haze', tag: 'THE FOG MACHINE', rule: 'SMOKE SCREEN  ·  SHE DRIVES FLAT AND FAST', goal: 5, time: 60, gap: 6 * PL, special: 'smoke', drive: 100, lvl: 0.5, skin: CAMPAIGN_SKINS_2[0] },
    { name: 'Stage 2', boss: 'Rebound', tag: 'THE LONG WAY ROUND', rule: 'BOOMERANGS SWEEP THE FLOOR  ·  KNOCK-UPS GET PUNISHED', goal: 5, time: 90, gap: 6 * PL, special: 'boomerang', boomSpam: true, kill: 200, lvl: 0.6, skin: CAMPAIGN_SKINS_2[1] },
    { name: 'Stage 3', boss: 'Fuse', tag: 'MINEFIELD', rule: 'NO WALLS  ·  HER MINES NEVER COOL DOWN', goal: 7, time: 120, gap: 4 * PL, special: 'mines', special2: 'explode', duo: true, map: 'wallless', freeMines: true, mineNet: true, drive: 100, lvl: 0.7, skin: CAMPAIGN_SKINS_2[2] },
    { name: 'Stage 4', boss: 'Rampage', tag: 'ALL OR NOTHING', rule: 'NO WALLS  ·  THE GOALS KILL YOU  ·  3 ABC UNLEASH HER', goal: 7, time: 180, gap: 4 * PL, special: 'awakened', special2: 'hopper', duo: true, map: 'wallless', noVeil: true, abcAt: 3, abcZero: ['awakened', 'hopper'], stomp: true, lvl: 0.8, skin: CAMPAIGN_SKINS_2[3] },
    { name: 'Stage 5', boss: 'Bastion', tag: 'THE KILL BOX', rule: 'THE WALLS AND CEILING KILL YOU, NOT HER  ·  HER GOAL IS SEALED  ·  SHE JUST THROWS THE BALL AT YOU', goal: 7, time: 210, gap: 4 * PL, special: 'barbwire', special2: 'decoy', duo: true, map: 'fortress', chuck: true, floorSafe: true, lvl: 0.9, skin: CAMPAIGN_SKINS_2[4] },
    { name: 'Stage 6', boss: 'The Architect', tag: 'BREAKNECK', rule: 'ICE  ·  HER SPEED +25%  ·  NO CLOCK', goal: 9, gap: 4 * PL, special: 'accelerator', special2: 'builder', combo: 'stepBuild', map: 'ice', bossSpeed: 1.25, step: true, lvl: 1, skin: CAMPAIGN_SKINS_2[5] },
];
// What campaign 2's drafts offer (slot 0 = before stage 1, slot 1 = before stage 3). Fixed, like CAMPAIGN_OFFERS.
const CAMPAIGN_OFFERS_2 = [['split', 'swerve', 'marionette'], ['boomerang', 'mines', 'builder']];
const CAMPAIGN_DASH_CUT = 1;           // seconds every point (either way) takes off one of a 'dashCut' boss' two dash cooldowns
const CAMPAIGN_INV_T = 1;              // seconds of invincibility for a player who respawns after a point (so a carried-over decoy cannot spawn-camp)
const CAMPAIGN_BANNER_T = 2.2;         // seconds of the stage banner (the world holds still)
const CAMPAIGN_LOCK_T = 0.7;           // seconds the chosen card shows before the draft closes
const CAMPAIGN_DRAFT_AT = [0, 2];      // the stages (0-based) that open with a draft: the first special (before stage 1) and the second (before stage 3: you clear stage 2 with one special)
// The campaigns on the home screen. Add one by adding an entry with its own stages array (same fields as CAMPAIGN_STAGES).
const CAMPAIGN_LIST = [
    { id: 'bosses', num: 1, name: 'THE SIX BOSSES', blurb: 'Six fights, one long run. Lose a stage and it starts over.', stages: CAMPAIGN_STAGES },
    { id: 'tricksters', num: 2, name: 'THE TRICKSTERS', blurb: 'Six rivals, six dirty tricks. One long run: lose a stage and it starts over.', stages: CAMPAIGN_STAGES_2, offers: CAMPAIGN_OFFERS_2 },
];
const campaignStages = () => (campaign.def || CAMPAIGN_LIST[0]).stages;
// Music: every stage has its own theme file in js/audio/themes, named c<campaign number>s<stage number> (c1s6 = campaign 1, stage 6); everywhere else (the menu, the home screen, the base game) is mainTheme.
// A stage whose song does not exist yet just keeps playing mainTheme. (Song names are listed in THEME_FILES at the top of js/audio/music.js.)
const rogueOn = () => typeof rogue !== 'undefined' && rogue.on; // the roguelike run (game/rogue.js) is on top of the campaign
const campaignThemeName = () => rogueOn() ? rogueTheme() : campaign.on ? 'c' + ((campaign.def || CAMPAIGN_LIST[0]).num || 1) + 's' + (campaign.stage + 1) : 'mainTheme';
function campaignMusic() {
    if (typeof Music !== 'undefined')
        Music.play(campaignThemeName());
}
const campaign = { on: false, terrain: null, abc: 0, abcZero: false, def: null, practice: null, pts: 0, pops: [], clock: 0, timeT: null, newHi: false, stage: 0, continues: 0, won: null, clear: false, saved: null, bannerT: 0, draft: { on: false, slot: 0, offer: [], cur: 1, t: 0, lock: 0, chosen: -1, prev: 0 } }; // won = who took the stage that just ended (0 = you, 1 = the boss); clear = the last stage was just beaten
const campaignStage = () => campaignStages()[Math.min(campaign.stage, campaignStages().length - 1)];
const campaignGoal = () => campaignStage().goal;
const campaignLose = () => rogueOn() ? rogueLoseGoal() : campaignStage().lose || campaignStage().goal; // (roguelike: the points that fill the threat meter)
function campaignBossReset() { // the boss' extra mechanics back to the normal game
    const b = allPlayers[1];
    b.dual = false;
    b.dashN = 1;
    b.dashCut = [0, 0];
    b.dashMin = 0.5;
    b.explodeCd = 0;
    ai[1].lvl = 1;
    ai[1].drive = 0;
    ai[1].sweep = 0;
    ai[1].plinkoBoost = false;
    ai[1].plunge = 0;
    campaignSwarmClear();
    campaignMapSet(null);
    b.arrowN = 1;
    b.arrowSend = 0;
    b.invT = 0;
    ai[1].combo = null;
    b.speedMul = 1;
    campaign.abc = 0;
    campaign.abcZero = false;
    for (const k of ['duo', 'boomSpam', 'mineNet', 'stomp', 'perch', 'step', 'floorSafe', 'chuck'])
        ai[1][k] = false;
    ai[1].kill = 0;
}
// The boss' settings and the net for the current stage. Called whenever a stage starts (and again when the run starts over).
function campaignApply() {
    const s = campaignStage(), b = allPlayers[1];
    ai[0].on = false;
    ai[1].on = true;
    ai[1].lvl = s.lvl;
    ai[1].plunge = s.plunge || 0;
    b.special = s.special;
    b.special2 = s.special2 || null;     // (the campaign is a two-special game: a boss without a second ability just has none)
    b.dual = !!s.special2;
    b.dashN = s.dashes || 1;
    b.dashCut = [0, 0];
    b.dashMin = 0.5;                     // (stage 3: Speed of Light sets this to 0)
    b.explodeCd = s.explodeCd || 0;      // stage 4: her blast comes back much sooner, so she can chain them
    campaign.timeT = s.time || null;     // the stage clock
    setNetGap(s.gap);
    campaignSwarmClear();
    campaign.swarmT = s.swarm ? s.swarm.first : 0;
    campaignMapSet(s);
    b.arrowN = s.arrows || 1;            // arrows per shot (a spread)
    b.arrowSend = s.arrowSend || 0;      // an arrow that hits any ball sends it at the other player at this speed (u/s)
    ai[1].combo = s.combo || null;       // a combined AI plan for her two specials (see aiSpDecoyArrow)
    ai[1].drive = s.drive || 0;          // how much the AI likes flat, fast shots at the top half of the goal
    ai[1].plinkoBoost = !!s.plinkoBoost;  // stage 2: her second peg goes up by the net, where her shots can bounce off it
    ai[1].sweep = s.sweep || 0;          // how much it likes shots that skim the floor into the bottom half of the goal
    b.speedMul = s.bossSpeed || 1;       // campaign 2, stage 6: she runs faster
    campaign.abc = 0;                    // Aerial Boost Counters caught this stage (either side), and whether they have unleashed her yet
    campaign.abcZero = false;
    for (const k of ['duo', 'boomSpam', 'mineNet', 'stomp', 'perch', 'step', 'floorSafe', 'chuck'])
        ai[1][k] = !!s[k];               // AI style switches (ai.js, campaign 2 section)
    ai[1].kill = s.kill || 0;            // stage 2: how much she wants a kill on a player who has been knocked up
    campaignMusic();                     // this stage's theme
}
function campaignStart() {
    if (campaign.on)
        return;
    if (campaign.def && campaign.def.rogue)
        rogueInit();                               // the roguelike run (game/rogue.js)
    else if (typeof rogue !== 'undefined')
        rogue.on = false;
    campaign.saved = { swapOn, pickFixed, twoSpecials, teamSize, ai0: ai[0].on, ai1: ai[1].on, sp: allPlayers.map(p => [p.special, p.special2]) };
    swapOn = false;                            // one fixed side per stage
    pickFixed = false;                         // the boss' ability is set by the stage, not by a pick screen
    twoSpecials = true;                        // always two slots (you have the second one from stage 3 on)
    campaignLoadoutReset();
    if (teamSize !== 1) {
        layoutTeams(1);
        teamSize = 1;
    }
    Object.assign(campaign, { on: true, stage: 0, continues: 0, won: null, clear: false, pts: 0, pops: [], clock: 0, newHi: false, pass: false, held: false });
    campaignApply();
    resetMatch();
    campaignBegin();
}
// Leave the campaign and put the borrowed settings back. restore = false when something else (2v2, Flex, ...) just changed them on purpose.
function campaignStop(restore = true) {
    if (!campaign.on)
        return;
    campaign.on = false;
    if (typeof rogueStop === 'function')
        rogueStop();
    const s = campaign.saved;
    campaign.saved = null;
    campaignBossReset();
    setNetGap(NET_GAP_CLASSIC);
    campaign.bannerT = 0;
    campaign.draft.on = false;
    allPlayers.forEach((p, i) => { // the menu's two-special mode needs a second special: back to what they had, or a sensible one
        const was = s && s.sp && s.sp[i];
        p.special = was && was[0] ? was[0] : p.special;
        p.special2 = was && was[1] ? was[1] : p.special2 && p.special2 !== p.special ? p.special2 : (p.special === 'plinko' ? 'dash' : 'plinko');
    });
    if (s) { // (the setters that end a campaign set their own option right after this, so putting these back first is always safe)
        swapOn = s.swapOn;
        pickFixed = s.pickFixed;
        twoSpecials = s.twoSpecials;
    }
    if (restore && s) {
        ai[0].on = s.ai0;
        ai[1].on = s.ai1;
        if (s.teamSize !== teamSize) {
            layoutTeams(s.teamSize);
            teamSize = s.teamSize;
        }
    }
    if (restore)
        resetMatch();
    campaignMusic();                           // back to the main theme
}
const campaignAbort = () => campaignStop(false); // a setter in rules.js that changes the match type (2v2, Flex, roster, ...) calls this first
// The text after the score message when a stage ends (rules.js point()).
function campaignOverText(t, kind = 'win') {
    if (rogueOn())
        return rogueOverText(t);
    campaign.won = t;
    if (t === 0) { // the stage bonuses
        campaignAward(kind === 'time' ? CAMPAIGN_POINTS.timeout : CAMPAIGN_POINTS.win, kind === 'time' ? 'TIME BONUS' : 'STAGE CLEAR');
        if (score[1] === 0)
            campaignAward(CAMPAIGN_POINTS.perfect, 'PERFECT');
    }
    campaign.clear = t === 0 && campaign.practice == null && campaign.stage >= campaignStages().length - 1;
    if (campaign.practice != null)
        return t === 0 ? ' - stage clear!' : ' - you lose! try it again';
    return t === 0 ? (campaign.clear ? ' - CAMPAIGN CLEAR!' : ' - stage clear!') : ' - you lose! back to stage 1';
}
// The WIN_PAUSE after a stage ended is over: on to the next stage, or (a loss) back to the very first one, or back to normal play after the last. Runs before the new round is set up.
function campaignAfterOver() {
    if (rogueOn())
        return rogueAfterFight();                  // a reward screen, then the map
    if (campaign.practice != null) { // practising one stage: a win goes back to the campaign screen, a loss tries the same stage again (same loadout)
        if (campaign.won === 0) {
            campaignFinish('STAGE ' + (campaign.stage + 1) + ' CLEARED');
            return;
        }
        campaign.continues++;
        campaignApply();
        campaign.bannerT = CAMPAIGN_BANNER_T;
        return;
    }
    if (campaign.won === 0) {
        if (campaign.clear) {
            campaignFinish('CAMPAIGN CLEAR!');   // (campaignStop inside runs resetMatch itself; rules.js then builds one more round, which is harmless)
            return;
        }
        campaign.stage++;
    } else {
        campaignRecordHi();
        campaign.pts = 0;
        campaign.stage = 0;                    // one long run: a lost stage means starting over
        campaign.continues++;
        campaignLoadoutReset();                // ... and the loadout is drafted again
    }
    campaignApply();
    campaignBegin();
}
// ---- every point (either way), called from rules.js point() before the next round starts ----
function campaignOnPoint(t, why) {
    const s = campaignStage(), b = allPlayers[1], me = allPlayers[0];
    if (rogueOn())
        rogueOnPoint(t);
    if (t === me.team)
        campaignAward(why === 'scores!' ? CAMPAIGN_POINTS.goal : CAMPAIGN_POINTS.kill, why === 'scores!' ? 'GOAL' : 'KILL');
    if (s.gimmick === 'dashCut' && b.dashMin !== 0) { // one of her two dashes, at random, comes back 1 s sooner for good (and the one that is cooling down right now is helped too)
        const i = Math.random() < 0.5 ? 0 : 1, id = i ? 'dash2' : 'dash';
        b.dashCut[i] = Math.min(b.dashCut[i] + CAMPAIGN_DASH_CUT, DASH_COOLDOWN - 0.5); // (never below 0.5 s)
        b.cd[id] = Math.max(0, b.cd[id] - CAMPAIGN_DASH_CUT);
    }
    if (s.speedAt && score[me.team] >= s.speedAt && b.dashMin !== 0) { // SPEED OF LIGHT: both dashes have no cooldown any more
        b.dashMin = 0;
        b.dashCut = [DASH_COOLDOWN, DASH_COOLDOWN];
        b.cd.dash = 0;
        b.cd.dash2 = 0;
        campaignPop('SPEED OF LIGHT', W / 2, 150, true);
    }
}

// ---- CAMPAIGN 2 GIMMICKS ----
// NO VEIL (stage 4): the line in front of each goal that stops decoys, and the boss, does not stop YOU (player-collide.js asks): knocked fully into a goal you die.
const campaignFreeMines = () => campaign.on && !!campaignStage().freeMines;
const campaignFloorSafe = p => campaign.on && p.id === 1 && !!campaignStage().floorSafe; // (stage 5: the dead walls and ceiling do not kill the boss)
const campaignNoVeil = p => campaign.on && p.id === 0 && !!campaignStage().noVeil;
function campaignKill(p) { // a stage hazard got the player
    p.alive = false;
    p.rope = null;
    p.pending = null;
    p.onBall = false;
    p.tball = null;
}
// DEAD GROUND (stage 5, STG.deadly): touching the floor kills a player (the flat floor, the ramps up to the goals and the middle peak: everything but the islands, the net and the ceiling).
function campaignOnFloor(p) {
    if (p.y + p.r >= FLOOR_Y - 1.5)
        return true;
    return SEGS.some(sg => distToSeg(p.x, p.y, sg[0], sg[1], sg[2], sg[3]) < p.r + 1.5);
}
// DEAD WALLS (stage 5, STG.deadWalls): touching the ceiling, a goal jut (or the sealed goal) or the side wall kills a player. Your own goal mouth is open: the veil there stops you, not the wall.
function campaignOnWall(p) {
    if (p.y - p.r <= 1.5)
        return true;
    if ((p.x - p.r <= 1.5 || p.x + p.r >= W - 1.5) && !(p.y > GOAL_Y0 && p.y < GOAL_Y1))
        return true;
    return LEDGES.some(sg => sg.wall && distToSeg(p.x, p.y, sg[0], sg[1], sg[2], sg[3]) < p.r + LEDGE_T + 1.5); // (a jut holds you LEDGE_T off its line)
}
// An Aerial Boost Counter was caught by anyone (player-grapple.js counterCatch): stage 4 counts them, and the third unleashes the boss.
function campaignAbc(p) {
    const s = campaignStage();
    if (!campaign.on || !s.abcAt || campaign.abcZero)
        return;
    campaign.abc++;
    if (campaign.abc >= s.abcAt) {
        campaign.abcZero = true;
        const b = allPlayers[1];
        for (const id of s.abcZero || [])
            b.cd[id] = 0;
        campaignPop('UNLEASHED', W / 2, 150, true);
    } else
        campaignPop('ABC ' + campaign.abc + '/' + s.abcAt, W / 2, 150, true);
}
function campaignGimmickTick() { // every live tick of a campaign stage
    const s = campaignStage(), b = allPlayers[1];
    for (const id of s.noCd || [])
        b.cd[id] = 0;
    if (s.freeMines)
        for (const p of players)
            p.cd.mines = 0;                        // stage 3: mines never cool down (for either of you)
    if (campaign.abcZero)
        for (const id of s.abcZero || [])
            b.cd[id] = 0;                          // stage 4: after the third ABC, Awakened and Hopper are always ready
    for (const p of players) {
        if (!p.alive || p.invT > 0 || p.awakeT > 0)
            continue;
        if (campaignNoVeil(p) && (p.x + p.r < 0 || p.x - p.r > W))
            campaignKill(p);                       // all of you is inside a goal
        else if (STG.deadly && !campaignFloorSafe(p) && !(p.parryGrace > 0) && campaignOnFloor(p))
            campaignKill(p);
        else if (STG.deadWalls && !campaignFloorSafe(p) && !(p.parryGrace > 0) && campaignOnWall(p))
            campaignKill(p);                       // stage 5: the walls and the ceiling
    }
}
// ---- the score: ----
const CAMPAIGN_POINTS = { graze: 300, pass: 100, kill: 300, goal: 500, timeout: 100, win: 300, perfect: 500 };
const CAMPAIGN_GRAZE_PAD = 26;         // u beyond touching that still counts as a graze
const CAMPAIGN_GRAZE_GAP = 1.5;        // s before the same object can be grazed again
const campaignFmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
function campaignPop(txt, x, y, big = false) {
    campaign.pops.push({ txt, x, y, t: 0, big });
}
function campaignAward(n, label) {
    const me = allPlayers[0];
    campaign.pts += n;
    campaignPop('+' + n + ' ' + label, me.x, me.y - 30); // (drawn as a list above the score plaque: several at once stack, they do not overlap)
}
// Anything that can kill you passing close without touching you: the death ball, the boss' decoys, her arrows. Each object pays once per CAMPAIGN_GRAZE_GAP.
function campaignGrazeTick() {
    const me = allPlayers[0], boss = allPlayers[1], T = campaign.clock;
    // A PASS: the death ball was last touched by the boss, it has been in the air since (no floor, wall or ceiling), and you grapple it
    const held = me.tball === ball, was = campaign.held;
    campaign.held = held;
    if (held && !was && campaign.pass && me.alive)
        campaignAward(CAMPAIGN_POINTS.pass, 'PASS');
    const flying = ball.lastGrab === boss.id && boss.tball !== ball && !held && ball.x > ball.r + 3 && ball.x < W - ball.r - 3 && ball.y > ball.r + 3 && ball.y + ball.r < aiFloorY(ball.x) - 2;
    campaign.pass = flying && (campaign.pass || Math.hypot(ball.vx, ball.vy) > 60 || ball.y + ball.r < aiFloorY(ball.x) - 40);
    if (!me.alive || me.invT > 0)
        return;
    // A GRAZE: anything of hers that can kill you passing close without touching you: a ball she touched last, her decoys, her arrows. Each object pays once per CAMPAIGN_GRAZE_GAP.
    const near = (b, rr) => { const d = Math.hypot(b.x - me.x, b.y - me.y), lim = me.r + rr; return d > lim && d < lim + CAMPAIGN_GRAZE_PAD; };
    for (const b of [ball, ...decoys])
        if (b !== me.tball && (b === ball ? ball.lastGrab === boss.id : b.team !== me.team) && Math.hypot(b.vx, b.vy) >= 250 && near(b, b.r) && !(b.gz > T - CAMPAIGN_GRAZE_GAP)) {
            b.gz = T;
            campaignAward(CAMPAIGN_POINTS.graze, 'GRAZE');
        }
    for (const a of projectiles)
        if (a.type === 'arrow' && !a.stuck && a.team !== me.team && near(a, ARROW_R) && !(a.gz > T - CAMPAIGN_GRAZE_GAP)) {
            a.gz = T;
            campaignAward(CAMPAIGN_POINTS.graze, 'GRAZE');
        }
}
// Every live tick of a campaign stage: the clock, grazes, the floating score texts.
function campaignClockTick() {
    campaign.clock += DT;
    if (over)
        return;
    if (campaign.timeT !== null) {
        campaign.timeT -= DT;
        if (campaign.timeT <= 0)
            campaignTimeUp();
    }
    campaignGimmickTick();
    if (rogueOn())
        rogueTick();
    campaignGrazeTick();
    for (const p of campaign.pops)
        p.t += DT;
    campaign.pops = campaign.pops.filter(p => p.t < 2.2);
}
function campaignTimeUp() { // the clock ran out: whoever is AHEAD wins (a tie goes to the boss)
    campaign.timeT = 0;
    const t = score[0] > score[1] ? 0 : 1;
    over = true;
    msg = (t === 0 ? 'Blue' : 'Red') + ' - time is up!' + campaignOverText(t, 'time');
    pause = WIN_PAUSE;
}
// ---- the high score (one per campaign, in the browser) ----
const CAMPAIGN_HI_KEY = 'wdb-campaign-hi';
function campaignHi(id) { try { return (JSON.parse(localStorage.getItem(CAMPAIGN_HI_KEY)) || {})[id] | 0; } catch (e) { return 0; } }
function campaignRecordHi() { // a full run's score (never practice), when the run ends: cleared, or lost and starting over
    campaign.newHi = false;
    if (campaign.practice != null || campaign.pts <= 0)
        return;
    const id = (campaign.def || CAMPAIGN_LIST[0]).id;
    if (campaign.pts > campaignHi(id)) {
        campaign.newHi = true;
        try { const o = JSON.parse(localStorage.getItem(CAMPAIGN_HI_KEY)) || {}; o[id] = campaign.pts; localStorage.setItem(CAMPAIGN_HI_KEY, JSON.stringify(o)); } catch (e) {}
    }
}
// Where the ball appears: the top of the net, falling straight down the net line.
function campaignSpawnBall() {
    if (STG.second) { // the Second Ball stage (campaign 2, stage 5): like the base game, one ball rests on the peak (ball.reset) and the other drops from the net gap (stageSyncBalls)
        campaign.pass = false;
        stageSyncBalls(true);
        return;
    }
    ball.x = NETX;
    ball.y = Math.max(ball.r + 6, Math.min(NET_GAP, 3 * PL) - ball.r);
    ball.vx = 0; // straight down the net line: nothing is carried over from the last ball
    ball.vy = 0;
    ball.w = 0;
    ball.lastGrab = -1; // nobody has touched the new ball
    campaign.pass = false;
}
// ---- SKIN, MAP, SWARM (per-stage looks and gimmicks) ----
const campaignSkin = () => { const s = campaignStage(); return s._skin || (s._skin = typeof skinClean === 'function' ? skinClean(s.skin) : (s.skin || [])); }; // (cleaned once: the sprite cache keys on the array)
// Map changes: a stage names one with `map: 'id'`; CAMPAIGN_MAPS.id = { on() { ... }, off() { ... } } is run when the stage starts / is left. (Empty for now.)
function campaignTerrain(id) { // a stage's own arena (an id for setStageTerrain: stages of the base game, or several joined with '+'); null = the normal one
    campaign.terrain = id;
    stageApply(true);
}
const CAMPAIGN_MAPS = {
    wallless: { on() { campaignTerrain('wallless'); }, off() { campaignTerrain(null); } },                          // no jut over the goals: the goal mouths reach the ceiling
    fortress: { on() { campaignTerrain('deadwalls+sealboss+bouncy+second'); }, off() { campaignTerrain(null); } },     // her goal is sealed, the ceiling / walls / goal juts kill players but bounce (parry them to live), a second death ball, flat floor, no islands
    abyss: { on() { campaignTerrain('trench+island+deadly'); }, off() { campaignTerrain(null); } },               // a deeper floor, a floating island on each side, and the floor kills players
    ice: { on() { campaignTerrain('ice'); }, off() { campaignTerrain(null); } },                                   // every platform is slippery
};
function campaignMapSet(s) {
    if (campaign.mapId && CAMPAIGN_MAPS[campaign.mapId])
        CAMPAIGN_MAPS[campaign.mapId].off();
    campaign.mapId = null;
    if (s && s.map && CAMPAIGN_MAPS[s.map]) {
        CAMPAIGN_MAPS[s.map].on();
        campaign.mapId = s.map;
    }
}
function campaignSwarmClear() {
    for (const d of decoys.filter(d => d.swarm))
        removeDecoy(d);
}
// A boss with a `swarm` spawns another death ball on her half every `every` seconds (up to `max`, each gone after `life` seconds). Her marionette shoves all of them (player-casts.js).
function campaignSwarmTick() {
    const sw = campaignStage().swarm, b = allPlayers[1];
    if (!sw)
        return;
    const mine = decoys.filter(d => d.swarm);
    for (const d of mine) {
        d.age = (d.age || 0) + DT;
        if (d.age > sw.life)
            removeDecoy(d);
    }
    campaign.swarmT -= DT;
    if (campaign.swarmT <= 0) {
        campaign.swarmT = sw.every;
        if (b.alive && decoys.filter(d => d.swarm).length < sw.max)
            spawnSwarmBall(b, NETX - aiSide(b) * (120 + Math.random() * 260));
    }
}
function campaignInvTick() {
    for (const p of players)
        if (p.invT > 0) {
            p.invT = Math.max(0, p.invT - DT);
            if (p.invT < 0.3 && (p.invHold || 0) < 4 && decoys.some(d => d.team !== p.team && Math.hypot(d.x - p.x, d.y - p.y) < 170)) { // an enemy decoy still parked on top of the spawn: stay unkillable a little longer (at most 4 s) instead of being spawn-killed the moment the second ends
                p.invT = 0.3;
                p.invHold = (p.invHold || 0) + DT;
            }
        } else
            p.invHold = 0;
}
// A point that does not end the stage: no pause, no new round. The ball respawns, whoever was killed comes back at their spawn, everything else carries on.
function campaignRespawn() {
    if (campaignStage().perch && !allPlayers[1].alive) // (stage 5: when she dies her portals go with her: she opens a fresh pair after she respawns)
        for (let i = portals.length - 1; i >= 0; i--)
            if (portals[i].owner === allPlayers[1])
                portals.splice(i, 1);
    for (const p of players) {
        if (p.tball === ball) { // let go of the old ball (it is about to be moved; someone holding a decoy keeps holding it)
            p.onBall = false;
            p.tball = null;
            p.rope = null;
            p.pending = null;
        }
        if (!p.alive) {
            p.reset();
            p.invT = CAMPAIGN_INV_T + (rogueOn() && p === allPlayers[0] ? rogueInvBonus() : 0);
        }
    }
    // (decoys, arrows, pegs, mines and the rest all carry over: the stage plays as one continuous round)
    ball.reset();
    campaignSpawnBall();
    ai.forEach((a, i) => aiReset(i));          // forget plans made for the old ball
    events.onNewRound();
}

// ---- THE CAMPAIGN HOME SCREEN ----
// Its own screen between the base game and a campaign (render/campaign-fx.js draws it; the world holds still behind it, see rules.js update()). Seat 0's keys drive it: up / down move, GRAPPLE selects,
// WEIGHT goes back (from the first screen: back to the base game). views: 'list' (the campaigns + BACK TO BASE GAME), 'mode' (one campaign: PLAY THE FULL RUN / STAGE SELECT), 'stages'.
const CAMPAIGN_CLEARS_KEY = 'wdb-campaign-clears';
function campaignClears(id) { try { return (JSON.parse(localStorage.getItem(CAMPAIGN_CLEARS_KEY)) || {})[id] | 0; } catch (e) { return 0; } }
function campaignAddClear(id) { try { const o = JSON.parse(localStorage.getItem(CAMPAIGN_CLEARS_KEY)) || {}; o[id] = (o[id] | 0) + 1; localStorage.setItem(CAMPAIGN_CLEARS_KEY, JSON.stringify(o)); } catch (e) {} }
const campaignHome = { on: false, view: 'list', cur: 0, def: null, t: 0, prev: 0, note: '' };
function campaignHomeOpen(note = '') {
    if (dungeonOn()) dungeonStop(true); // the campaign must not start inside a dungeon room
    Object.assign(campaignHome, { on: true, view: 'list', cur: 0, def: null, t: 0, prev: keyBits(allPlayers[0].keys), note }); // (a key already held is not a press)
}
function campaignHomeClose() {
    campaignHome.on = false;
}
// The rows of the current view: { label, sub, go() }.
function campaignHomeRows() {
    const h = campaignHome, rows = [];
    if (h.view === 'list') {
        for (const def of CAMPAIGN_LIST)
            rows.push({ label: def.name, sub: (def.rogue ? '3 ACTS' : def.stages.length + ' STAGES') + '  ·  ' + (campaignClears(def.id) ? 'CLEARED ' + campaignClears(def.id) + 'x' : 'NOT CLEARED YET') + '  ·  HIGH SCORE ' + campaignFmt(campaignHi(def.id)), go() { h.def = def; h.view = 'mode'; h.cur = 0; } });
        rows.push({ label: 'BACK TO BASE GAME', sub: '', go() { campaignHomeClose(); } });
    } else if (h.view === 'mode') {
        if (h.def.rogue) {
            rows.push({ label: 'START A RUN', sub: 'Three acts of branching routes. Relics, skill trees, a threat meter instead of lives', go() { campaignRun(h.def, null); } });
            rows.push({ label: 'BACK', sub: '', go() { h.view = 'list'; h.cur = 0; } });
        } else {
        rows.push({ label: 'PLAY THE FULL RUN', sub: 'Stage 1 to ' + h.def.stages.length + ', picking your two specials on the way', go() { campaignRun(h.def, null); } });
        rows.push({ label: 'STAGE SELECT', sub: 'Practise one stage on its own', go() { h.view = 'stages'; h.cur = 0; } });
        rows.push({ label: 'BACK', sub: '', go() { h.view = 'list'; h.cur = 0; } });
        }
    } else {
        h.def.stages.forEach((s, i) => rows.push({ label: 'STAGE ' + (i + 1) + '  ·  ' + s.boss.toUpperCase(), sub: 'FIRST TO ' + s.goal + '  ·  ' + (typeof campaignNetText === 'function' ? campaignNetText(s) : ''), go() { campaignRun(h.def, i); } }));
        rows.push({ label: 'BACK', sub: '', go() { h.view = 'mode'; h.cur = 1; } });
    }
    return rows;
}
function campaignHomeBack() {
    const h = campaignHome;
    if (h.view === 'stages') { h.view = 'mode'; h.cur = 1; }
    else if (h.view === 'mode') { h.view = 'list'; h.cur = 0; }
    else campaignHomeClose();
}
function campaignHomeStep() { // one tick while the home screen is up
    const h = campaignHome, bits = keyBits(allPlayers[0].keys), fresh = bits & ~h.prev;
    h.prev = bits;
    h.t += DT;
    if (h.t < 0.25)
        return;
    const rows = campaignHomeRows();
    if (fresh & 4) h.cur = (h.cur + rows.length - 1) % rows.length;
    if (fresh & 8) h.cur = (h.cur + 1) % rows.length;
    if (fresh & 32) campaignHomeBack();
    else if (fresh & 16) rows[Math.min(h.cur, rows.length - 1)].go();
}
// Start a run of def: practice = null for the whole run, or the 0-based stage to practise (the drafts before it come first).
function campaignRun(def, practice) {
    campaignHomeClose();
    if (campaign.on)
        campaignStop(true);
    campaign.def = def;
    campaign.practice = practice;
    campaignStart();
}
// The run is over (cleared, or the practice stage was): back to the base game's settings, then straight on to the campaign screen.
function campaignFinish(note) {
    const id = (campaign.def || CAMPAIGN_LIST[0]).id, full = campaign.practice == null;
    if (full)
        campaignRecordHi();
    const text = full ? note + '  ·  SCORE ' + campaignFmt(campaign.pts) + (campaign.newHi ? '  ·  NEW HIGH SCORE!' : '') : note;
    campaignStop(true);
    if (full)
        campaignAddClear(id);
    campaign.practice = null;
    campaignHomeOpen(text);
}
// Practising stage N: the loadout drafts of the stages before it (and its own) happen first, one after another. Returns true when it moved on (to the next draft, or to the stage itself).
function campaignPracticeNext() {
    if (campaign.practice == null || campaign.stage >= campaign.practice)
        return false;
    const next = CAMPAIGN_DRAFT_AT.find(i => i > campaign.stage && i <= campaign.practice);
    campaign.stage = next === undefined ? campaign.practice : next;
    campaignApply();
    resetMatch();
    if (next === undefined)
        campaign.bannerT = CAMPAIGN_BANNER_T;
    else
        campaignBegin();
    return true;
}
// ---- THE LOADOUT DRAFT ----
// Your specials start empty each run: special = your first (key 1), special2 = your second (null until stage 3's draft).
function campaignLoadoutReset() {
    const p = allPlayers[0];
    p.special = p.special && p.special !== 'fighter' ? p.special : 'dash'; // (a placeholder until the first draft; the first slot always has something)
    p.special2 = null;
    allPlayers.forEach(q => { if (q.special === 'fighter' || q.special2 === 'fighter') { q.special = 'dash'; q.special2 = null; } });
}
// What each draft offers (index = the slot: 0 = the first special, 1 = the second). Three ids each; change them here.
const CAMPAIGN_OFFERS = [['dash', 'plinko', 'arrow'], ['bat', 'warp', 'decoy']];
function campaignOffer(slot) {
    if (rogueOn())
        return rogueOffer(slot);
    const have = [allPlayers[0].special, allPlayers[0].special2].filter(Boolean);
    const offers = (campaign.def && campaign.def.offers) || CAMPAIGN_OFFERS; // (each campaign may bring its own fixed cards)
    return offers[slot].filter(id => slot === 0 || !have.includes(id)); // (never one you already have; the lists above do not overlap)
}
// A stage is about to start: the draft first when this stage has one, then the stage banner.
function campaignBegin() {
    if (rogueOn())
        return rogueBegin();                       // a run opens with the first draft, then the map
    const d = campaign.draft, slot = CAMPAIGN_DRAFT_AT.indexOf(campaign.stage);
    campaign.bannerT = 0;
    if (slot < 0) {
        campaign.bannerT = CAMPAIGN_BANNER_T;
        return;
    }
    Object.assign(d, { on: true, slot, offer: campaignOffer(slot), cur: 1, t: 0, lock: 0, chosen: -1, prev: keyBits(allPlayers[0].keys) }); // (a key already held is not a press)
    if (slot === 1)
        allPlayers[0].special2 = null;
}
function campaignDraftPick(i) { // take card i
    const d = campaign.draft, p = allPlayers[0];
    d.chosen = i;
    d.lock = CAMPAIGN_LOCK_T;
    if (d.slot === 0)
        p.special = d.offer[i];
    else
        p.special2 = d.offer[i];
}
// One tick while a draft or a banner is up: the world holds still. Returns true while it does (rules.js update()).
function campaignHold() {
    const d = campaign.draft;
    if (rogueOn() && !d.on && rogueScreenStep())   // a roguelike screen (map, rewards, skill tree, ...)
        return true;
    if (d.on) {
        const p = allPlayers[0], bits = keyBits(p.keys), fresh = bits & ~d.prev;
        d.prev = bits;
        d.t += DT;
        if (d.lock > 0) {
            d.lock -= DT;
            if (d.lock <= 0) {
                d.on = false;
                for (const q of players) { // keys still held from the screen must not start a cast on the first tick
                    q.prevSp = q.keys.sp;
                    q.prevSp2 = q.keys.sp2;
                    q.prevX = q.keys.x;
                }
                if (rogueOn())
                    rogueAfterDraft();
                else if (!campaignPracticeNext())
                    campaign.bannerT = CAMPAIGN_BANNER_T;
            }
        } else if (d.t > 0.35) { // (the cards are still dealing in)
            if (fresh & 1)
                d.cur = (d.cur + 2) % 3;
            if (fresh & 2)
                d.cur = (d.cur + 1) % 3;
            if (fresh & (16 | 64 | 128)) // grapple or either special key
                campaignDraftPick(d.cur);
        }
        return true;
    }
    if (campaign.bannerT > 0) {
        campaign.bannerT = Math.max(0, campaign.bannerT - DT);
        return true;
    }
    return false;
}
