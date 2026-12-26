// ROGUELIKE - "The Ascent": a solo run in three acts on top of the campaign machinery (game/campaign.js). You are Blue (seat 0), every opponent is Red (seat 1, the computer).
// ROUGH FIRST PASS: the structure is all here, the numbers and the content (bosses, relics, skill trees, events) are placeholders to be tuned and polished later.
//
// THE RUN
//   * Three acts. Each act is a branching map (Slay-the-Spire style): pick the next node among the ones your current node connects to, 5-6 floors, then that act's boss.
//     Nodes: FIGHT, ELITE (harder, better rewards), REST (mend threat or train), TREASURE (a free relic), MYSTERY (a random event), BOSS.
//   * There are no lives. Instead the computer has a cumulative THREAT total over the whole run: every point it scores in a fight adds to it. The run is lost when the total reaches the CAP.
//     The cap is built from the fights you walk into: each fight adds ROGUE.allowK x its goal to it, so a long fight gives you more room than a short one, and skipping fights (the
//     branching routes, rest sites) is a real trade-off. A fight itself is first to `goal` points (you) with no clock; if the computer's points would take the total to the cap, the run is over.
//   * Fights are campaign stages (CAMPAIGN_STAGES / CAMPAIGN_STAGES_2 bosses reused as enemy templates, so their authored AI keeps working) with a goal, a level and a few random affixes per act.
//   * Progress: win a fight -> pick a reward (relics / boons). Win fights -> skill points. Two drafts like the campaign: your first special before act 1, your second at the start of act 2.
//     Every special has a small skill tree (5 nodes, 3 tiers) that you buy with skill points from the map screen (SPECIAL key). Relics are run-wide passives.
//
// HOW IT HOOKS IN (all small, all guarded by rogueOn()): campaign.js (start / stop / hold / after-over / over-text / lose goal / point / tick / theme), rules.js (the Guardian Angel check),
// render/campaign-fx.js + render/rogue-fx.js (screens and HUD), render/hud.js (plaque text), menu.js (button label). Offline only, like the campaign. Load right after campaign.js.
const ROGUE = {
    allowK: 0.55,      // threat allowance a fight adds to the cap, per point of its goal (rounded up)
    baseCap: 4,        // the cap before the first fight
    mend: 3,           // threat a rest site's MEND removes
    bossMend: 4,       // threat removed when an act's boss falls
    trainPts: 2,       // skill points from a rest site's TRAIN
    hiKey: 'wdb-rogue-best',
};
// ---- the enemies: existing campaign bosses used as templates. [list, index]; all the AI switches (combo, drive, duo, map, ...) come along ----
const ROGUE_S1 = CAMPAIGN_STAGES, ROGUE_S2 = CAMPAIGN_STAGES_2;
const ROGUE_ACTS = [
    { name: 'THE UNDERPASS', floors: 5, goals: [4, 6, 8], lvl: 0.5, normalAffix: 0.3, layer: 0.2, eliteAffix: 1,
        fight: [ROGUE_S1[0], ROGUE_S1[1], ROGUE_S2[0], ROGUE_S2[1], ROGUE_PAIRS.crossfire, ROGUE_PAIRS.mirrorgate], elite: [ROGUE_S1[2], ROGUE_S2[2], ROGUE_PAIRS.switchback], squad: [0, 0],
        boss: { t: ROGUE_S1[3], name: 'BLINK', boost: { phaseSet: 'blink' } } },
    { name: 'THE BREAKERS', floors: 6, goals: [5, 7, 9], lvl: 0.75, normalAffix: 0.55, layer: 0.35, eliteAffix: 1,
        fight: [ROGUE_S1[2], ROGUE_S1[4], ROGUE_S2[2], ROGUE_S1[3], ROGUE_PAIRS.switchback, ROGUE_PAIRS.demolition], elite: [ROGUE_S2[3], ROGUE_S2[4], ROGUE_PAIRS.trapper, ROGUE_PAIRS.stagehand], squad: [0.22, 0],
        boss: { t: ROGUE_S1[5], name: 'THE PUPPETEER', boost: { bossSpeed: 1.1, phaseSet: 'puppeteer' } } },
    { name: 'THE SUMMIT', floors: 6, goals: [6, 8, 11], lvl: 0.95, normalAffix: 1, layer: 0.5, eliteAffix: 2,
        fight: [ROGUE_S1[4], ROGUE_S2[2], ROGUE_S2[3], ROGUE_S1[5], ROGUE_PAIRS.crossfire, ROGUE_PAIRS.stagehand, ROGUE_PAIRS.trapper], elite: [ROGUE_S2[4], ROGUE_S2[5], ROGUE_S1[5], ROGUE_PAIRS.demolition], squad: [0.3, 0.3],
        boss: { t: ROGUE_S2[5], name: 'THE ARCHITECT', boost: { bossSpeed: 1.3, phaseSet: 'architect' } } },
];
const ROGUE_NAMES = { 'dash/': 'Sprinter', 'plinko/': 'Pegger', 'smoke/': 'Haze', 'boomerang/': 'Rebound', 'explode/warp': 'Blink', 'decoy/arrow': 'Mirage', 'mines/explode': 'Fuse', 'awakened/hopper': 'Rampage', 'barbwire/decoy': 'Bastion', 'marionette/bat': 'Puppeteer', 'arrow/swerve': 'Crossfire', 'explode/builder': 'Demolition', 'portal/decoy': 'Mirrorgate', 'barbwire/reel': 'Trapper', 'marionette/builder': 'Stagehand', 'boomerang/swap': 'Switchback', 'accelerator/builder': 'Architect' };
// Random modifiers on top of a template. apply(stage def) edits the clone; `act` = first act (0-based) it can appear in.
const ROGUE_AFFIXES = [
    { id: 'swift', name: 'SWIFT', rule: 'RUNS 12% FASTER', act: 0, apply: s => { s.bossSpeed = (s.bossSpeed || 1) * 1.12; } },
    { id: 'fierce', name: 'FIERCE', rule: 'PLAYS SHARPER', act: 0, apply: s => { s.lvl = Math.min(1, s.lvl + 0.1); } },
    { id: 'sharp', name: 'SHARPSHOOTER', rule: 'FLAT, FAST SHOTS', act: 1, apply: s => { s.drive = Math.max(s.drive || 0, 100); } },
    { id: 'swarm', name: 'SWARMING', rule: 'EXTRA DEATH BALLS ON HER SIDE', act: 1, apply: s => { if (!s.swarm) s.swarm = { first: 8, every: 12, max: 2, life: 20 }; } },
    { id: 'storm', name: 'CONDEMNING', rule: 'CONDEMNS HALF THE FIELD: BE ELSEWHERE', act: 1, apply: s => { s.storm = { every: 12, warn: 3.2 }; } },
    { id: 'deadly', name: 'DEADLY', rule: 'TOUCHING HER KILLS YOU', act: 1, apply: s => { s.deadlyTouch = true; } },
    { id: 'double', name: 'DOUBLE THREAT', rule: 'HER POINTS COUNT DOUBLE', act: 1, group: 'threat', apply: s => { s.threat = 'double'; } },
    { id: 'snow', name: 'SNOWBALL', rule: 'EACH POINT IN A ROW COUNTS ONE MORE', act: 2, group: 'threat', apply: s => { s.threat = 'snow'; } },
    { id: 'wallless', name: 'NO WALLS', rule: 'THE GOALS REACH THE CEILING', act: 0, group: 'terrain', apply: s => { s.map = 'wallless'; } },
    { id: 'ice', name: 'ICE', rule: 'EVERY SURFACE IS SLIPPERY', act: 1, group: 'terrain', apply: s => { s.map = 'ice'; } },
    { id: 'abyss', name: 'ABYSS', rule: 'THE FLOOR KILLS, YOU AND HER', act: 2, group: 'terrain', apply: s => { s.map = 'abyss'; s.floorSafe = false; } },
    { id: 'frenzy', name: 'FRENZIED', rule: 'RUNS 20% FASTER', act: 2, apply: s => { s.bossSpeed = (s.bossSpeed || 1) * 1.2; } },
];
// ---- relics: run-wide passives. m(M) adds the relic's effect to the aggregated mods (rogueRecalc) ----
const ROGUE_RELICS = [
    { id: 'shoes', name: 'Running Shoes', desc: 'You run 8% faster', m: M => { M.speed += 0.08; } },
    { id: 'metro', name: 'Metronome', desc: 'Every cooldown recovers 15% faster', m: M => { M.regenAll += 0.15; } },
    { id: 'skin', name: 'Thick Skin', desc: 'Threat cap +3', m: M => { M.capBonus += 3; } },
    { id: 'angel', name: 'Guardian Angel', desc: 'The first time you die in each fight, you get straight back up', m: M => { M.ward += 1; } },
    { id: 'glow', name: 'Afterglow', desc: '+1.5 s of protection every time you respawn', m: M => { M.inv += 1.5; } },
    { id: 'siphon', name: 'Siphon', desc: 'Every point you score removes 1 threat', m: M => { M.siphon += 1; } },
    { id: 'scholar', name: 'Scholar', desc: '+1 skill point from every fight', m: M => { M.scholar += 1; } },
    { id: 'head', name: 'Head Start', desc: 'Every fight starts with you 1 point up', m: M => { M.headStart = 1; } },
    { id: 'frost', name: 'Frostbite', desc: 'Enemies run 8% slower', m: M => { M.enemySlow += 0.08; } },
    { id: 'calm', name: 'Pacifier', desc: 'Enemies play a little worse', m: M => { M.enemyLvl += 0.08; } },
    { id: 'kit', name: "Medic's Kit", desc: 'Rest sites mend 2 more threat', m: M => { M.mendBonus += 2; } },
    { id: 'stand', name: 'Last Stand', desc: 'With 3 or less room left under the cap, cooldowns recover 35% faster', m: M => { M.lastStand += 0.35; } },
];
const rogueRelic = id => ROGUE_RELICS.find(r => r.id === id);
// ---- skill trees: every special has the same shape: three branches (a, b, c) of three tiers, and each branch ends in a capstone (tier 4) of its own. Costs: tiers 1 2 3 = 1 2 4, capstone 5.
// Node effects `m`: regen (cooldown recovers this much faster, additive), ready (starts every fight off cooldown), refund (a point you score makes it ready), speed (+run speed),
// dashCut (s off the dash cooldown), dashN (number of dashes), explodeCd (Explode's cooldown, s), arrowN (arrows per shot), arrowSend (a hit ball is sent at the enemy at this speed).
const ROGUE_COST = { 1: 1, 2: 2, 3: 4 }, ROGUE_X_COST = 5;   // (a full branch costs 12, a whole tree 36: you cannot have everything)
const ROGUE_PTS = { fight: 1, elite: 2, boss: 3, focus: 2 };   // skill points per fight type / FOCUS
const ROGUE_BRANCHES = ['a', 'b', 'c'];
const rogueP = (name, desc, m) => ({ name, desc, m });
// Every special has the same shape: THREE BRANCHES of three tiers (a1 a2 a3 / b1 b2 b3 / c1 c2 c3: each tier needs the one before it) and a CAPSTONE x (needs tier 2 in any two branches).
// A node: name, short description, and its effects `m`. Effects that every special understands: regen (cooldown recovers this much faster), ready (starts every fight off cooldown),
// refund (a point you score makes it ready), speed (+run speed). The rest are special-specific (see rogue-augments.js, which does them all): dashCut dashN dashInv dashBlast / arrowN arrowSend homing
// blastTips / explodeCd chain echo over concuss / decoySize decoyScore booby / anchors web razor anchorT anchorBlast / yank stun pullBoost / orbit boomBlast orbStun orbKill / pegSize pegLife pegStun
// pegKill / warpBack warpOut warpBlast warpStun / batArc batPower batCut / awakeSize awakeSpeed awakeLong. A special with no entry here gets the generic branches (cooldowns, openers, run speed).
const ROGUE_GENERIC = {
    a: [rogueP('Quick Hands', 'Cooldown recovers 25% faster', { regen: 0.25 }), rogueP('Quick Hands II', 'Cooldown recovers another 25% faster', { regen: 0.25 }), rogueP('Tempo Master', 'Cooldown recovers another 35% faster', { regen: 0.35 })],
    b: [rogueP('Opening Gambit', 'Starts every fight off cooldown', { ready: 1 }), rogueP('Momentum', 'A point you score makes it ready at once', { refund: 1 }), rogueP('Overdrive', 'Cooldown recovers 40% faster', { regen: 0.4 })],
    c: [rogueP('Fleet Feet', 'You run 4% faster', { speed: 0.04 }), rogueP('Fleet Feet II', 'You run another 4% faster', { speed: 0.04 }), rogueP('Fleet Feet III', 'You run another 5% faster', { speed: 0.05 })],
    x: rogueP('Mastery', 'Cooldown recovers 50% faster and a point readies it', { regen: 0.5, refund: 1 }),
};
const ROGUE_PERKS = {
    dash: {
        a: [rogueP('Light Feet', 'Dash cooldown 1 s shorter', { dashCut: 1 }), rogueP('Twin Dash', 'A second dash in every trip off the floor', { dashN: 2 }), rogueP('Triple Dash', 'Three dashes in every trip off the floor', { dashN: 3 })],
        b: [rogueP('Phase Dash', 'You cannot be hurt while dashing', { dashInv: 0.35 }), rogueP('Ghost Step', 'Dash invulnerability lasts almost a second', { dashInv: 0.9 }), rogueP('Shockwave Dash', 'Every dash sets off a blast where it starts', { dashBlast: 0.8 })],
        c: [rogueP('Quick Legs', 'You run 6% faster', { speed: 0.06 }), rogueP('Slipstream', 'Dash recovers 40% faster', { regen: 0.4 }), rogueP('Reset', 'A point you score makes dash ready', { refund: 1 })],
        x: rogueP('Blink Strike', 'Dash 2 s shorter, 1.2 s untouchable, a point readies it', { dashCut: 2, dashInv: 1.2, refund: 1 }),
    },
    arrow: {
        a: [rogueP('Split Shot', 'Every shot is a spread of 3 arrows', { arrowN: 3 }), rogueP('Arrow Fan', 'Every shot is a fan of 5 arrows', { arrowN: 5 }), rogueP('Arrow Rain', 'Every shot is a fan of 7 arrows', { arrowN: 7 })],
        b: [rogueP('Homing Tip', 'Arrows curve towards the enemy', { homing: 1.2 }), rogueP('Heat Seeker', 'Arrows track the enemy hard', { homing: 3 }), rogueP('Magnet Tip', 'An arrow that hits a ball sends it at the enemy, fast', { arrowSend: 700 })],
        c: [rogueP('Quick Nock', 'Arrow recovers 30% faster', { regen: 0.3 }), rogueP('Blast Tips', 'Arrows explode where they stick in', { blastTips: 0.6 }), rogueP('Big Bang', 'Bigger tip blasts, faster recovery', { blastTips: 1, regen: 0.3 })],
        x: rogueP('Arsenal', 'A 5-arrow fan that homes, and a point readies it', { arrowN: 5, homing: 2, refund: 1 }),
    },
    explode: {
        a: [rogueP('Short Fuse', 'Explode cooldown cut to 5 s', { explodeCd: 5 }), rogueP('Hair Trigger', 'Explode cooldown cut to 3.5 s', { explodeCd: 3.5 }), rogueP('Detonator', 'Cooldown 2.5 s, and a point readies it', { explodeCd: 2.5, refund: 1 })],
        b: [rogueP('Shrapnel', 'Your arrows, boomerangs and decoys explode with you', { chain: 0.6 }), rogueP('Fragmentation', 'The chain blasts are full power', { chain: 1 }), rogueP('Double Tap', 'The blast goes off again a third of a second later', { echo: 0.35 })],
        c: [rogueP('Overpressure', 'A second, bigger blast on top of every Explode', { over: 0.5 }), rogueP('Concussion', 'Explode stuns enemies caught in it', { concuss: 0.5 }), rogueP('Supernova', 'A huge second blast and a longer stun', { over: 1.2, concuss: 0.8 })],
        x: rogueP('Chain Reaction', 'Full chains, an echo and a 3 s cooldown', { chain: 1, echo: 0.35, explodeCd: 3 }),
    },
    decoy: {
        a: [rogueP('Big Decoy', 'Your decoy is 50% bigger', { decoySize: 1.5 }), rogueP('Giant Decoy', 'Your decoy is twice the size', { decoySize: 2 }), rogueP('Colossus', 'Your decoy is two and a half times the size', { decoySize: 2.5 })],
        b: [rogueP('Live Wire', 'Your decoy scores when it goes into the enemy goal', { decoyScore: 1 }), rogueP('Booby Trap', 'Your decoy blows up when an enemy comes near', { booby: 0.8 }), rogueP('Volatile', 'A much bigger booby-trap blast', { booby: 1.4 })],
        c: [rogueP('Quick Hands', 'Decoy recovers 30% faster', { regen: 0.3 }), rogueP('Overdrive', 'Decoy recovers another 30% faster', { regen: 0.3 }), rogueP('Momentum', 'A point you score makes the decoy ready', { refund: 1 })],
        x: rogueP('Hall of Mirrors', 'Faster recovery, and a point readies the decoy', { regen: 0.6, refund: 1 }),
    },
    barbwire: {
        a: [rogueP('Anchor Points', 'Casting plants an anchor. Roped, wires run to 2 anchors and kill', { anchors: 2 }), rogueP('Spiderweb', '4 anchors. The wires between them kill while you cast', { anchors: 4, web: 1 }), rogueP('Razor Net', 'The wires between anchors kill all the time', { anchors: 4, web: 1, razor: 1 })],
        b: [rogueP('Quick Reel', 'Barbwire recovers 30% faster', { regen: 0.3 }), rogueP('Hair Trigger', 'A point you score makes it ready', { refund: 1 }), rogueP('Fast Spool', 'Barbwire recovers 40% faster', { regen: 0.4 })],
        c: [rogueP('Long Lasting', 'Anchors last three times longer', { anchorT: 3 }), rogueP('Spark Gap', 'Anchors blow up when an enemy comes near', { anchorBlast: 0.8 }), rogueP('Minefield', 'Up to 6 anchors, and bigger blasts', { anchors: 6, anchorBlast: 1.2 })],
        x: rogueP('Iron Maiden', '5 long-lasting anchors with a web, and faster recovery', { anchors: 5, anchorT: 2, web: 1, regen: 0.5 }),
    },
    marionette: {
        a: [rogueP('Strings', 'The shove also hurls the enemy player', { yank: 0.55 }), rogueP('Tangled', 'A harder yank that stuns for half a second', { yank: 1, stun: 0.5 }), rogueP('Puppet Master', 'A full-force yank and a long stun', { yank: 1.3, stun: 0.9 })],
        b: [rogueP('Strong Arm', 'The shove on the ball is 40% harder', { pullBoost: 0.4 }), rogueP('Heavy Hand', 'The shove on the ball is 80% harder', { pullBoost: 0.8 }), rogueP('Overdraw', 'The shove on the ball is 120% harder', { pullBoost: 1.2 })],
        c: [rogueP('Quick Pull', 'Marionette recovers 30% faster', { regen: 0.3 }), rogueP('Momentum', 'A point you score makes it ready', { refund: 1 }), rogueP('Free Hand', 'Marionette recovers 40% faster', { regen: 0.4 })],
        x: rogueP('Grand Guignol', 'A harder shove and yank, faster recovery', { regen: 0.5, yank: 0.8, pullBoost: 0.6 }),
    },
    boomerang: {
        a: [rogueP('Satellite', 'A boomerang circles you for good and shoves what it touches', { orbit: 1 }), rogueP('Binary Stars', 'Two boomerangs circle you', { orbit: 2 }), rogueP('Storm Ring', 'Three boomerangs circle you', { orbit: 3 })],
        b: [rogueP('Quick Arm', 'Boomerang recovers 30% faster', { regen: 0.3 }), rogueP('Turnaround Blast', 'Thrown boomerangs explode where they turn back', { boomBlast: 0.7 }), rogueP('Big Turnaround', 'Bigger turnaround blasts, faster recovery', { boomBlast: 1.2, regen: 0.3 })],
        c: [rogueP('Spinning Blade', 'Orbiting boomerangs stun enemies they touch', { orbStun: 0.5 }), rogueP('Longer Stun', 'The orbiters stun for almost a second', { orbStun: 0.9 }), rogueP('Razor Orbit', 'Orbiting boomerangs kill what they touch', { orbKill: 1 })],
        x: rogueP('Eye of the Storm', 'Three stunning orbiters and faster recovery', { orbit: 3, orbStun: 0.6, regen: 0.5 }),
    },
    plinko: {
        a: [rogueP('Big Pegs', 'Pegs are 50% bigger', { pegSize: 1.5 }), rogueP('Huge Pegs', 'Pegs are twice the size', { pegSize: 2 }), rogueP('Boulder Pegs', 'Pegs are three times the size', { pegSize: 3 })],
        b: [rogueP('Lasting Pegs', 'Pegs last twice as long', { pegLife: 2 }), rogueP('Eternal Pegs', 'Pegs never fade', { pegLife: 999 }), rogueP('Quick Pegger', 'Plinko recovers 50% faster', { regen: 0.5 })],
        c: [rogueP('Static Pegs', 'Enemies touching a peg are stunned', { pegStun: 0.6 }), rogueP('Spiked Pegs', 'Pegs kill the enemy that touches them', { pegKill: 1 }), rogueP('Bloodlust', 'A point you score makes plinko ready', { refund: 1 })],
        x: rogueP('Pachinko Parlor', 'Bigger, longer-lived pegs, faster recovery, ready every fight', { pegSize: 1.5, pegLife: 3, regen: 0.6, ready: 1 }),
    },
    warp: {
        a: [rogueP('Round Trip', 'After you jump, a marker stays where you left from', { warpBack: 1 }), rogueP('Quick Jump', 'Warp recovers 40% faster', { regen: 0.4 }), rogueP('Departure Blast', 'A blast where you left from', { warpOut: 0.8 })],
        b: [rogueP('Arrival Blast', 'An Explode-style blast where you land', { warpBlast: 0.8 }), rogueP('Big Arrival', 'A bigger landing blast', { warpBlast: 1.3 }), rogueP('Stunning Landing', 'Enemies near your landing spot are stunned', { warpBlast: 1.3, warpStun: 0.6 })],
        c: [rogueP('Ready', 'Starts every fight ready', { ready: 1 }), rogueP('Phase Recharge', 'Warp recovers 30% faster', { regen: 0.3 }), rogueP('Momentum', 'A point you score makes warp ready', { refund: 1 })],
        x: rogueP('Blink Master', 'Return marker, landing blast, ready every fight, faster recovery', { warpBack: 1, warpBlast: 1, ready: 1, regen: 0.6 }),
    },
    bat: {
        a: [rogueP('Wide Swing', 'The bat sweeps a 35% wider arc', { batArc: 1.35 }), rogueP('Sweeper', 'The bat sweeps a 65% wider arc', { batArc: 1.65 }), rogueP('Full Circle', 'The bat sweeps nearly all the way round', { batArc: 1.95 })],
        b: [rogueP('Heavy Hitter', 'Everything the bat hits goes 25% faster', { batPower: 0.25 }), rogueP('Slugger', 'Everything the bat hits goes 50% faster', { batPower: 0.5 }), rogueP('Home Run Derby', 'Everything the bat hits goes 80% faster', { batPower: 0.8 })],
        c: [rogueP('Haymaker', 'Bat recovers 30% faster', { regen: 0.3 }), rogueP('Katana Edge', 'A full-charge hit on a player shrinks them by 25%', { batCut: 1 }), rogueP('Executioner', 'A full-charge hit kills a player who is already at their smallest', { batCut: 2 })],
        x: rogueP('Grand Slam', 'A wider, harder, shrinking swing with faster recovery', { batArc: 1.65, batPower: 0.4, batCut: 1, regen: 0.5 }),
    },
    awakened: {
        a: [rogueP('Growth', 'Awakened makes you 20% bigger', { awakeSize: 0.2 }), rogueP('Giant', 'Awakened makes you 40% bigger', { awakeSize: 0.4 }), rogueP('Titan', 'Awakened makes you 60% bigger', { awakeSize: 0.6 })],
        b: [rogueP('Fleet', 'Awakened makes you 15% faster', { awakeSpeed: 0.15 }), rogueP('Sprinter', 'Awakened makes you 30% faster', { awakeSpeed: 0.3 }), rogueP('Blur', 'Awakened makes you 45% faster', { awakeSpeed: 0.45 })],
        c: [rogueP('Long Trance', 'Awakened lasts 30% longer', { awakeLong: 0.3 }), rogueP('Endless Trance', 'Awakened lasts 70% longer', { awakeLong: 0.7 }), rogueP('Ascension', 'Awakened recovers 60% faster', { regen: 0.6 })],
        x: rogueP('Apotheosis', 'Bigger, faster, longer: awakened at its best', { awakeSize: 0.4, awakeSpeed: 0.3, awakeLong: 0.5, regen: 0.4 }),
    },
};
function rogueTree(id) { // the ten nodes of a special, keyed a1..a3 b1..b3 c1..c3 x
    const o = ROGUE_PERKS[id] || {}, t = {};
    for (const br of ROGUE_BRANCHES)
        for (let i = 0; i < 3; i++)
            t[br + (i + 1)] = Object.assign({ key: br + (i + 1), branch: br, tier: i + 1, cost: ROGUE_COST[i + 1] }, (o[br] || ROGUE_GENERIC[br])[i]);
    const caps = (typeof ROGUE_CAPSTONES !== 'undefined' && (ROGUE_CAPSTONES[id] || ROGUE_CAPSTONES.generic)) || {};
    for (const br of ROGUE_BRANCHES) // every branch ends in a capstone of its own (game/rogue-capstones.js), which needs that branch's tier 3
        t[br + '4'] = Object.assign({ key: br + '4', branch: br, tier: 4, cost: ROGUE_X_COST }, caps[br] || (o.x || ROGUE_GENERIC.x));
    return t;
}
// ---- the state ----
const rogue = { on: false, screen: null, t: 0, prev: 0, cur: 0, act: 0, map: null, pos: null, node: null, sel: 0, aiBase: 0, cap: 0, relics: [], tree: {}, points: 0, cleared: 0, runs: 0, wardLeft: 0, menu: null, tab: 0,
    mods: null, bossDown: false };
const ROGUE_DEF = { id: 'rogue', num: 3, rogue: true, name: 'THE ASCENT', blurb: 'Three acts of branching routes, relics and skill trees. The threat meter is your only life.', stages: [null] };
CAMPAIGN_LIST.push(ROGUE_DEF);
const rogueShuffle = a => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const rogueCap = () => rogue.cap + (rogue.mods ? rogue.mods.capBonus : 0);
const rogueThreat = () => rogue.aiBase + score[1];   // the computer's total including the fight in progress
const rogueLoseGoal = () => Math.max(1, rogueCap() - rogue.aiBase); // points the computer needs in THIS fight to fill the meter (campaignLose)
const rogueInvBonus = () => (rogue.mods ? rogue.mods.inv : 0);
const rogueHudLabel = () => 'ACT ' + (rogue.act + 1) + ' \u00B7 ' + (rogue.node ? 'FLOOR ' + (rogue.node.f + 1) : '') + ' \u00B7 TO ' + campaignGoal();
const rogueTheme = () => ['c1s4', 'c1s5', 'c1s6'][Math.min(rogue.act, 2)];
// ---- aggregated modifiers: relics + bought skill nodes ----
function rogueRecalc() {
    rogue.mods = rogueMods(rogue.tree, rogue.relics);
}
function rogueMods(tree, relics) { // the aggregated modifiers of a set of bought nodes ({'dash:a1': true, ...}) and relics. The Ascent uses it for the run; Ascend (game/perks.js) for one player's perks
    const M = { speed: 0, regenAll: 0, regen: {}, ready: {}, refund: {}, dashCut: 0, dashN: 1, explodeCd: 0, arrowN: 1, arrowSend: 0, inv: 0, ward: 0, siphon: 0, capBonus: 0, scholar: 0,
        headStart: 0, enemySlow: 0, enemyLvl: 0, mendBonus: 0, lastStand: 0 };
    for (const id of relics)
        rogueRelic(id).m(M);
    M.fx = {};
    for (const key of Object.keys(tree)) {
        if (!tree[key])
            continue;
        const [sp, k] = key.split(':'), node = rogueTree(sp)[k];
        if (!node)
            continue; // (a node of the old shared capstone, from an older save)
        const m = node.m;
        if (m.regen) M.regen[sp] = (M.regen[sp] || 0) + m.regen;
        if (m.ready) M.ready[sp] = 1;
        if (m.refund) M.refund[sp] = 1;
        if (m.speed) M.speed += m.speed;
        if (m.dashCut) M.dashCut = Math.max(M.dashCut, m.dashCut);
        if (m.dashN) M.dashN = Math.max(M.dashN, m.dashN);
        if (m.explodeCd) M.explodeCd = M.explodeCd ? Math.min(M.explodeCd, m.explodeCd) : m.explodeCd;
        if (m.arrowN) M.arrowN = Math.max(M.arrowN, m.arrowN);
        if (m.arrowSend) M.arrowSend = Math.max(M.arrowSend, m.arrowSend);
        for (const f of Object.keys(m)) // everything else: the special-specific effects of game/rogue-augments.js (the strongest value wins)
            if (!['regen', 'ready', 'refund', 'speed', 'dashCut', 'dashN', 'explodeCd', 'arrowN', 'arrowSend'].includes(f))
                M.fx[f] = Math.max(M.fx[f] || 0, m[f]);
    }
    return M;
}
const rogueMySpecials = () => [allPlayers[0].special, allPlayers[0].special2].filter(Boolean);
function rogueApplyPlayer() { // after a fight is set up (resetMatch has reset the cooldowns): the run's buffs onto seat 0
    const me = allPlayers[0], M = rogue.mods;
    me.speedMul = 1 + M.speed;
    me.dashCut = [M.dashCut, 0];
    me.dashN = M.dashN;
    me.explodeCd = M.explodeCd;
    me.arrowN = M.arrowN;
    me.arrowSend = M.arrowSend;
    for (const id in M.ready) {
        me.cd[id] = 0;
        if (id === 'dash')
            me.cd.dash2 = 0;
    }
    rogue.wardLeft = M.ward;
}
function rogueClearPlayer() {
    const me = allPlayers[0];
    me.speedMul = 1;
    me.dashCut = [0, 0];
    me.dashN = 1;
    me.explodeCd = 0;
    me.arrowN = 1;
    me.arrowSend = 0;
}
// ---- map generation ----
function rogueWeighted(list) { // [[value, weight], ...]
    const tot = list.reduce((a, e) => a + e[1], 0);
    let r = Math.random() * tot;
    for (const e of list)
        if ((r -= e[1]) < 0)
            return e[0];
    return list[0][0];
}
function rogueRollType(f, A) {
    if (f === 0)
        return 'fight';
    if (f === A.floors - 1)
        return 'rest';
    return rogueWeighted([['fight', 46], ['elite', f >= 2 ? 16 : 0], ['rest', 12], ['treasure', 9], ['mystery', 17]]);
}
function rogueMakeStage(act, type) { // one enemy: a template clone with this act's goal / level, a name, and the affixes
    const A = ROGUE_ACTS[act], t = type === 'boss' ? A.boss.t : A[type][Math.floor(Math.random() * A[type].length)];
    const s = Object.assign({}, t);
    delete s.time;                               // no stage clock: the threat meter is the pressure
    delete s._skin;                              // (the cleaned-skin cache belongs to the stage object)
    s.goal = A.goals[type === 'boss' ? 2 : type === 'elite' ? 1 : 0];
    s.lvl = Math.min(1, A.lvl + (type === 'elite' ? 0.1 : type === 'boss' ? 0.15 : 0));
    const base = t.dashes > 1 ? 'Velocity' : ROGUE_NAMES[t.special + '/' + (t.special2 || '')] || t.boss;
    s.boss = type === 'boss' ? A.boss.name : (type === 'elite' ? 'Elite ' : '') + base;
    if (type === 'boss')
        Object.assign(s, A.boss.boost);
    let opp = 1;                                 // opponents: some fights (never a boss) put 2 or 3 two-special enemies on the field
    if (type !== 'boss' && A.squad && (type === 'elite' || Math.random() < 0.8)) {
        const r = Math.random();
        opp = r < A.squad[1] ? 3 : r < A.squad[1] + A.squad[0] ? 2 : 1;
        if (opp > 1)
            rogueSquadRoll(s, opp);
    }
    let n = type === 'boss' ? 0 : type === 'elite' ? A.eliteAffix : (Math.random() < A.normalAffix ? 1 : 0);
    if (n > 0 && Math.random() < (A.layer || 0))
        n++;                                     // layered stage augments: a fight can stack two or three (one terrain, one threat rule, plus the rest)
    const got = [], groups = new Set();
    for (const a of rogueShuffle(ROGUE_AFFIXES.filter(a => a.act <= act))) {
        if (got.length >= n)
            break;
        if (a.group && (groups.has(a.group) || (a.group === 'terrain' && s.map)))
            continue;                            // (one terrain, one threat rule; a template with its own arena keeps it)
        if (a.id === 'deadly' && type === 'boss')
            continue;
        a.apply(s);
        got.push(a);
        if (a.group)
            groups.add(a.group);
    }
    if (type === 'boss' && act >= 1 && Math.random() < 0.35) {   // a deadly boss: touching it kills
        const dl = ROGUE_AFFIXES.find(a => a.id === 'deadly');
        dl.apply(s);
        got.push(dl);
    }
    if (type === 'boss' && act >= 1 && Math.random() < 0.3) {   // a boss that scores harder
        const th = ROGUE_AFFIXES.find(a => a.id === (act >= 2 ? 'snow' : 'double'));
        th.apply(s);
        got.push(th);
    }
    s.tag = [opp === 3 ? 'TRIO' : opp === 2 ? 'DUO' : '', type === 'elite' ? 'ELITE' : type === 'boss' ? 'ACT ' + (act + 1) + ' BOSS' : '', ...got.map(a => a.name)].filter(Boolean).join('  \u00B7  ') || t.tag || '';
    s.rule = [t.rule, ...got.map(a => a.rule)].filter(Boolean).join('  \u00B7  ');
    s.affixes = got.map(a => a.name);
    s.nodeType = type;
    return s;
}
function rogueMakeNode(id, f, lane, type, act) {
    const n = { id, f, lane, type, act, next: [], visited: false, def: null, allow: 0 };
    if (type === 'fight' || type === 'elite' || type === 'boss') {
        n.def = rogueMakeStage(act, type);
        n.allow = Math.ceil(n.def.goal * ROGUE.allowK);   // the longer the fight, the more room it gives
    }
    return n;
}
function rogueGenMap(act) {
    const A = ROGUE_ACTS[act], nodes = [], cols = [];
    for (let f = 0; f <= A.floors; f++) {
        const col = [];
        if (f === A.floors)
            col.push(rogueMakeNode(nodes.length, f, 1, 'boss', act));
        else {
            const n = f === 0 ? 3 : (Math.random() < 0.5 ? 2 : 3);
            for (const lane of rogueShuffle([0, 1, 2]).slice(0, n).sort((a, b) => a - b))
                col.push(rogueMakeNode(nodes.length + col.length, f, lane, rogueRollType(f, A), act));
        }
        nodes.push(...col);
        cols.push(col);
    }
    for (let f = 0; f < A.floors; f++) {           // every node connects to the nearest node of the next floor (maybe a second one); nothing is left without a way in
        const a = cols[f], b = cols[f + 1], inc = new Set();
        for (const n of a) {
            const near = b.slice().sort((p, q) => Math.abs(p.lane - n.lane) - Math.abs(q.lane - n.lane) || Math.random() - 0.5);
            n.next.push(near[0].id);
            inc.add(near[0].id);
            if (near[1] && Math.abs(near[1].lane - n.lane) <= 1 && Math.random() < 0.5) {
                n.next.push(near[1].id);
                inc.add(near[1].id);
            }
        }
        for (const q of b)
            if (!inc.has(q.id)) {
                const from = a.slice().sort((p, r) => Math.abs(p.lane - q.lane) - Math.abs(r.lane - q.lane))[0];
                from.next.push(q.id);
            }
    }
    return { act, floors: A.floors, nodes, cols };
}
const rogueReachable = () => !rogue.map ? [] : rogue.pos ? rogue.pos.next.map(id => rogue.map.nodes[id]) : rogue.map.cols[0];
// ---- starting and stopping a run (campaignStart / campaignStop call these) ----
function rogueInit() { // campaignStart, when the chosen campaign is the roguelike
    Object.assign(rogue, { on: true, screen: null, t: 0, cur: 0, act: 0, pos: null, node: null, sel: 0, aiBase: 0, cap: ROGUE.baseCap, relics: [], tree: {}, points: 0, cleared: 0, wardLeft: 0, menu: null, tab: 0, bossDown: false });
    rogue.runs++;
    rogue.map = rogueGenMap(0);
    rogueRecalc();
    ROGUE_DEF.stages[0] = Object.assign({}, ROGUE_S1[0], { goal: 4, lvl: 0.5 }); // (a placeholder until the first fight: campaignApply wants a stage)
    delete ROGUE_DEF.stages[0].time;
}
function rogueStop() {
    if (!rogue.on)
        return;
    rogue.on = false;
    rogue.screen = null;
    rogueClearPlayer();
    rogueSquadClear();
    if (typeof rogueAccelMax === 'function')
        rogueAccelMax(true);
}
function rogueOffer(slot) { // the draft: 3 random specials (the second draft never offers the one you have)
    const start = ['dash', 'plinko', 'arrow', 'bat', 'warp', 'decoy', 'explode', 'boomerang', 'smoke', 'swerve'];
    const all = start.concat(['marionette', 'mines', 'builder', 'hopper', 'split', 'accelerator', 'awakened', 'thorns', 'katana', 'paint', 'lightning', 'echo']), have = rogueMySpecials();
    return rogueShuffle((slot === 0 ? start : all).filter(id => slot === 0 || !have.includes(id))).slice(0, 3);
}
function rogueOpenDraft(slot) {
    rogue.screen = null;                           // (the reward menu that led here must not stay on top of the draft)
    const d = campaign.draft;
    Object.assign(d, { on: true, slot, offer: rogueOffer(slot), cur: 1, t: 0, lock: 0, chosen: -1, prev: keyBits(allPlayers[0].keys) });
    if (slot === 1)
        allPlayers[0].special2 = null;
}
const rogueBegin = () => rogueOpenDraft(0);        // campaignBegin: a run opens with the first draft
function rogueAfterDraft() {                       // campaignHold: the draft has closed
    rogueRecalc();
    rogueShow('map');
    campaignMusic();
}
// ---- the screens (the world holds still behind them: campaignHold -> rogueScreenStep) ----
function rogueShow(name) {
    rogue.screen = name;
    rogue.t = 0;
    rogue.prev = keyBits(allPlayers[0].keys);      // (a key already held is not a press)
    if (name === 'map')
        rogue.sel = 0;
}
function rogueMenu(title, sub, rows) {             // a list screen: rows = [{ label, sub, go() }]
    rogue.menu = { title, sub, rows };
    rogue.cur = 0;
    rogueShow('menu');
}
function rogueScreenStep() { // true while a screen is up
    if (!rogue.screen)
        return false;
    const bits = keyBits(allPlayers[0].keys), fresh = bits & ~rogue.prev;
    rogue.prev = bits;
    rogue.t += DT;
    if (rogue.t < 0.3)
        return true;
    if (rogue.screen === 'map') {
        const r = rogueReachable();
        if (fresh & 4) rogue.sel = (rogue.sel + r.length - 1) % r.length;
        if (fresh & 8) rogue.sel = (rogue.sel + 1) % r.length;
        if (fresh & 64) rogueOpenTree();
        else if (fresh & 16) rogueEnterNode(r[Math.min(rogue.sel, r.length - 1)]);
    } else if (rogue.screen === 'tree')
        rogueTreeInput(fresh);
    else {
        const rows = rogue.menu.rows;
        if (fresh & 4) rogue.cur = (rogue.cur + rows.length - 1) % rows.length;
        if (fresh & 8) rogue.cur = (rogue.cur + 1) % rows.length;
        if (fresh & 16) rows[Math.min(rogue.cur, rows.length - 1)].go();
    }
    return true;
}
// ---- the skill tree screen ----
const ROGUE_GRID = [['a1', 'b1', 'c1'], ['a2', 'b2', 'c2'], ['a3', 'b3', 'c3'], ['a4', 'b4', 'c4']];
function rogueOpenTree() {
    rogue.tab = 0;
    rogue.tcur = [0, 0];
    rogueShow('tree');
}
const rogueOwned = (sp, k) => !!rogue.tree[sp + ':' + k];
function rogueNeeds(sp, k) { // why a node is locked ('' = nothing missing)
    const t = +k[1];
    return t === 1 || rogueOwned(sp, k[0] + (t - 1)) ? '' : 'NEEDS THE NODE ABOVE';
}
function rogueCanBuy(sp, k) {
    return !rogueOwned(sp, k) && rogue.points >= rogueTree(sp)[k].cost && !rogueNeeds(sp, k);
}
function rogueTreeInput(fresh) {
    const sps = rogueMySpecials(), sp = sps[Math.min(rogue.tab, sps.length - 1)], c = rogue.tcur;
    if (fresh & 32) { rogueShow('map'); return; }
    if (fresh & 4) c[0] = Math.max(0, c[0] - 1);
    if (fresh & 8) c[0] = Math.min(ROGUE_GRID.length - 1, c[0] + 1);
    if (fresh & 1) c[1] = Math.max(0, c[1] - 1);
    if (fresh & 2) c[1] = Math.min(ROGUE_GRID[c[0]].length - 1, c[1] + 1);
    c[1] = Math.min(c[1], ROGUE_GRID[c[0]].length - 1);
    if ((fresh & (64 | 128)) && sps.length > 1)
        rogue.tab = (rogue.tab + 1) % sps.length;
    if (fresh & 16) {
        const k = ROGUE_GRID[c[0]][c[1]];
        if (rogueCanBuy(sp, k)) {
            rogue.points -= rogueTree(sp)[k].cost;
            rogue.tree[sp + ':' + k] = true;
            rogueRecalc();
        }
    }
}
// ---- walking the map ----
function rogueEnterNode(n) {
    rogue.pos = n;
    rogue.node = n;
    n.visited = true;
    if (n.type === 'rest')
        return rogueRest();
    if (n.type === 'treasure')
        return rogueRewardRelics('TREASURE', 'A free relic. Take one.', 3, rogueAdvance);
    if (n.type === 'mystery')
        return rogueMystery();
    rogue.cap += n.allow;                           // walking into a fight is what gives you room for it
    rogueStartFight(n);
}
function rogueStartFight(n) {
    rogue.screen = null;
    ROGUE_DEF.stages[0] = n.def;
    campaign.stage = 0;
    campaign.continues = 0;
    campaignApply();
    const b = allPlayers[1], M = rogue.mods;
    rogue.streak = 0;
    rogueSquadApply(n.def);                         // (2-3 opponents: the roster is laid out before the match resets)
    ai[1].lvl = Math.max(0.1, ai[1].lvl - M.enemyLvl);
    b.speedMul = (b.speedMul || 1) * (1 - M.enemySlow);
    for (const i of [2, 3]) {
        ai[i].lvl = Math.max(0.1, ai[i].lvl - M.enemyLvl);
        allPlayers[i].speedMul = (allPlayers[i].speedMul || 1) * (1 - M.enemySlow);
    }
    resetMatch();
    rogueApplyPlayer();
    rogueAugReset();
    rogueAug2Reset();
    rogueBossReset(n.def);
    if (M.headStart)
        score[0] = Math.min(n.def.goal - 1, M.headStart);
    campaign.pops = [];
    campaign.bannerT = CAMPAIGN_BANNER_T;
    for (const q of players) {                      // keys still held from the screen must not start a cast on the first tick
        q.prevSp = q.keys.sp;
        q.prevSp2 = q.keys.sp2;
        q.prevX = q.keys.x;
    }
    campaignMusic();
}
// campaign.js hooks while a fight runs ------------------------------------------------------------------------------------------------------------------------------------
function rogueOverText(t) { // the fight just ended (point() -> campaignOverText)
    campaign.won = t;
    campaign.clear = false;
    if (t === 0) {
        rogue.aiBase += score[1];                    // what she scored in this fight counts against you for good
        return ' - fight won!';
    }
    return ' - the threat meter is full!';
}
function rogueAfterFight() { // the pause after a fight is over (campaignAfterOver)
    const n = rogue.node;
    if (campaign.won !== 0)
        return rogueLose();
    rogue.cleared++;
    const pts = ROGUE_PTS[n.type === 'boss' ? 'boss' : n.type === 'elite' ? 'elite' : 'fight'] + rogue.mods.scholar + (n.def.squad ? 1 : 0);
    rogue.points += pts;
    if (n.type === 'boss')
        return rogueRewardRelics('BOSS DOWN', '+' + pts + ' SKILL POINTS  \u00B7  PICK A RELIC', 3, rogueAdvance);
    if (n.type === 'elite')
        return rogueRewardRelics('ELITE DOWN', '+' + pts + ' SKILL POINTS  \u00B7  PICK A RELIC', 3, rogueAdvance);
    const rows = rogueRelicRows(2, rogueAdvance);
    rows.push({ label: 'FOCUS', sub: '+' + ROGUE_PTS.focus + ' skill points', go() { rogue.points += ROGUE_PTS.focus; rogueAdvance(); } });
    rows.push({ label: 'MEND', sub: 'Remove 2 threat', go() { rogueMend(2); rogueAdvance(); } });
    rogueMenu('FIGHT WON', '+' + pts + ' SKILL POINT' + (pts > 1 ? 'S' : '') + '  \u00B7  PICK A REWARD', rows);
}
function rogueOnPoint(t) { // every point, before the next round starts (campaignOnPoint)
    const M = rogue.mods, me = allPlayers[0];
    rogueBossOnPoint();
    if (t !== me.team) {                             // her point: double / snowball stages make it count for more
        const mode = campaignStage().threat;
        rogue.streak = (rogue.streak || 0) + 1;
        const n = mode === 'double' ? 2 : mode === 'snow' ? Math.min(rogue.streak, 8) : 1;
        if (n > 1) {
            score[1] += n - 1;
            over = score[1] >= goalOf(1);
            if (over)
                score[1] = Math.min(score[1], goalOf(1));
        }
        campaignPop('+' + n + ' THREAT', me.x, me.y - 30, n > 2);
        return;
    }
    rogue.streak = 0;
    if (M.siphon) {
        if (score[1] > 0)
            score[1] = Math.max(0, score[1] - M.siphon);
        else
            rogue.aiBase = Math.max(0, rogue.aiBase - M.siphon);
        campaignPop('SIPHON -' + M.siphon, me.x, me.y - 30);
    }
    for (const id in M.refund) {                     // Momentum: a point readies the special
        if (!me.has(id))
            continue;
        me.cd[id] = 0;
        if (id === 'dash')
            me.cd.dash2 = 0;
    }
}
function rogueTick() { // every live tick of a fight: the cooldown recovery the skill trees and relics give, the augments, the boss
    const M = rogue.mods, me = allPlayers[0];
    rogueAugTick(me, M);
    rogueAug2Tick(me, M);
    rogueBossTick();
    rogueDeadlyTick();
    let all = 1 + M.regenAll;
    if (M.lastStand && rogueCap() - rogue.aiBase - score[1] <= 3)
        all += M.lastStand;
    for (const id in me.cd) {
        const mult = all * (1 + (M.regen[id === 'dash2' ? 'dash' : id] || 0));
        if (mult > 1 && me.cd[id] > 0)
            me.cd[id] = Math.max(0, me.cd[id] - DT * (mult - 1));
    }
}
function rogueWard() { // rules.js, after the deaths of a tick: Guardian Angel. true = the player was saved.
    const me = allPlayers[0];
    if (!rogue.on || me.alive || rogue.wardLeft <= 0)
        return false;
    rogue.wardLeft--;
    me.alive = true;
    me.vx = me.vy = 0;
    me.invT = 2;
    me.rope = null;
    me.pending = null;
    campaignPop('GUARDIAN ANGEL', me.x, me.y - 40, true);
    return true;
}
// ---- the nodes that are not fights ----
function rogueMend(n) {
    rogue.aiBase = Math.max(0, rogue.aiBase - n);
}
function rogueRest() {
    const heal = ROGUE.mend + rogue.mods.mendBonus;
    rogueMenu('REST SITE', 'THREAT ' + rogue.aiBase + ' / ' + rogueCap(), [
        { label: 'MEND', sub: 'Remove ' + heal + ' threat', go() { rogueMend(heal); rogueAdvance(); } },
        { label: 'TRAIN', sub: '+' + ROGUE.trainPts + ' skill points', go() { rogue.points += ROGUE.trainPts; rogueAdvance(); } },
    ]);
}
function rogueRelicRows(n, then) { // n random relics you do not have, as rows
    const have = new Set(rogue.relics);
    return rogueShuffle(ROGUE_RELICS.filter(r => !have.has(r.id))).slice(0, n).map(r => ({ label: r.name.toUpperCase(), sub: r.desc, go() { rogue.relics.push(r.id); rogueRecalc(); then(); } }));
}
function rogueRewardRelics(title, sub, n, then) {
    const rows = rogueRelicRows(n, then);
    if (!rows.length)
        rows.push({ label: 'FOCUS', sub: 'You have every relic: +' + ROGUE_PTS.focus + ' skill points', go() { rogue.points += ROGUE_PTS.focus; then(); } });
    rogueMenu(title, sub, rows);
}
function rogueResult(title, text) {
    rogueMenu(title, text, [{ label: 'CONTINUE', sub: '', go: rogueAdvance }]);
}
const ROGUE_EVENTS = [
    { title: 'THE GAMBLER', sub: 'A stranger flips a coin and grins.', opts: () => [
        { label: 'FLIP IT', sub: 'Heads: remove 4 threat.   Tails: add 3.', go() { if (Math.random() < 0.5) { rogueMend(4); rogueResult('HEADS', 'Threat -4.'); } else { rogue.aiBase += 3; rogueResult('TAILS', 'Threat +3.'); } } },
        { label: 'WALK AWAY', sub: '', go: rogueAdvance }] },
    { title: 'THE ALTAR', sub: 'It will pay you, in exchange for room to fail.', opts: () => [
        { label: 'SACRIFICE', sub: 'Threat cap -2: a free relic', go() {
            if (rogueCap() - rogue.aiBase <= 3) return rogueResult('NOT NOW', 'You have no room left to give.');
            rogue.cap -= 2;
            rogueRewardRelics('THE ALTAR', 'Your cap shrinks by 2. Take a relic.', 3, rogueAdvance);
        } },
        { label: 'LEAVE', sub: '', go: rogueAdvance }] },
    { title: 'THE COACH', sub: 'He will train you hard, and you will pay for it.', opts: () => [
        { label: 'TRAIN HARD', sub: '+3 skill points, add 2 threat', go() { rogue.points += 3; rogue.aiBase += 2; rogueResult('SORE LEGS', '+3 skill points, threat +2.'); } },
        { label: 'LEAVE', sub: '', go: rogueAdvance }] },
    { title: 'A QUIET CORNER', sub: 'Nobody is watching. You catch your breath.', opts: () => [
        { label: 'REST', sub: 'Remove 2 threat', go() { rogueMend(2); rogueResult('RESTED', 'Threat -2.'); } },
        { label: 'STUDY', sub: '+1 skill point', go() { rogue.points += 1; rogueResult('STUDIED', '+1 skill point.'); } }] },
];
function rogueMystery() {
    const e = ROGUE_EVENTS[Math.floor(Math.random() * ROGUE_EVENTS.length)];
    rogueMenu(e.title, e.sub, e.opts());
}
// ---- moving on, losing, winning ----
function rogueAdvance() {
    if (rogue.node && rogue.node.type === 'boss')
        return rogueNextAct();
    rogueShow('map');
}
function rogueNextAct() {
    rogue.act++;
    if (rogue.act >= ROGUE_ACTS.length)
        return rogueWin();
    rogue.map = rogueGenMap(rogue.act);
    rogue.pos = null;
    rogue.node = null;
    rogueMend(ROGUE.bossMend);                      // a boss down is a breather
    campaignMusic();
    if (rogue.act === 1)
        rogueOpenDraft(1);                          // the second special
    else
        rogueShow('map');
}
function rogueRecordBest() {
    try {
        const o = JSON.parse(localStorage.getItem(ROGUE.hiKey)) || {}, here = rogue.act * 100 + rogue.cleared;
        if (here > (o.score | 0))
            localStorage.setItem(ROGUE.hiKey, JSON.stringify({ score: here, act: rogue.act + 1, fights: rogue.cleared }));
    } catch (e) {}
}
function rogueLose() {
    campaignRecordHi();
    rogueRecordBest();
    const def = campaign.def;
    rogueMenu('RUN OVER', 'THE THREAT METER IS FULL  \u00B7  ACT ' + (rogue.act + 1) + '  \u00B7  ' + rogue.cleared + ' FIGHTS WON', [
        { label: 'NEW RUN', sub: 'Start again from act 1', go() { campaignStop(true); campaignRun(def, null); } },
        { label: 'BACK TO MENU', sub: '', go() { campaignStop(true); campaignHomeOpen('RUN OVER  \u00B7  ACT ' + (rogue.act + 1)); } },
    ]);
}
function rogueWin() {
    rogue.act = ROGUE_ACTS.length - 1;
    campaignRecordHi();
    rogueRecordBest();
    campaignAddClear(ROGUE_DEF.id);
    rogueMenu('THE ASCENT IS COMPLETE', rogue.cleared + ' FIGHTS WON  \u00B7  ' + rogue.relics.length + ' RELICS', [
        { label: 'BACK TO MENU', sub: '', go() { campaignStop(true); campaignHomeOpen('THE ASCENT IS COMPLETE'); } },
    ]);
}
