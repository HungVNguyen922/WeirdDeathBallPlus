// ROGUELIKE: one capstone (tier 4) per BRANCH of every skill tree. Needs that branch's tier 3. Loaded after rogue.js and rogue-perks2.js (it uses rogueP).
// Effects only use keys that rogue.js / rogue-augments.js / rogue-augments2.js already understand.
const ROGUE_CAPSTONES = {
    dash: {
        a: rogueP('Fourfold Flight', 'Dash 2 s shorter and recovers 50% faster', { dashN: 2, dashCut: 2, regen: 0.5 }),
        b: rogueP('Ghost Bomb', 'Dash is untouchable for 1.2 s and starts with a huge blast', { dashInv: 1.2, dashBlast: 1.8 }),
        c: rogueP('Perpetual Motion', 'Run 10% faster, dash recovers 70% faster, a point readies it', { speed: 0.1, regen: 0.7, refund: 1 }),
    },
    arrow: {
        a: rogueP('Thousand Needles', 'Every shot is a fan of 9 arrows', { arrowN: 9, regen: 0.2 }),
        b: rogueP("Sniper's Oath", 'Arrows track hard and send balls at the enemy at top speed', { homing: 5, arrowSend: 1100 }),
        c: rogueP('Carpet Bomber', 'Huge tip blasts and much faster recovery', { blastTips: 1.8, regen: 0.6 }),
    },
    explode: {
        a: rogueP('Machine Gun', 'Explode cooldown 1.5 s, and a point readies it', { explodeCd: 1.5, refund: 1 }),
        b: rogueP('Cluster Bomb', 'Over-powered chain blasts and a slower, heavier echo', { chain: 1.6, echo: 0.5 }),
        c: rogueP('Big Crunch', 'A massive second blast and a long stun', { over: 2, concuss: 1.3 }),
    },
    decoy: {
        a: rogueP('Behemoth', 'Your decoy is over three times the size', { decoySize: 3.2 }),
        b: rogueP('Trojan Horse', 'A huge booby-trap blast, and the decoy scores in the enemy goal', { booby: 2.4, decoyScore: 1 }),
        c: rogueP('Endless Troupe', 'Decoy recovers much faster, starts ready, a point readies it', { regen: 1, ready: 1, refund: 1 }),
    },
    barbwire: {
        a: rogueP('Razor Cage', 'Up to 8 anchors, with wires that kill all the time', { anchors: 8, web: 1, razor: 1 }),
        b: rogueP('Barbed Blitz', 'Starts ready, recovers much faster, a point readies it', { ready: 1, regen: 0.8, refund: 1 }),
        c: rogueP('Hellfence', 'Anchors last five times longer and blow up big', { anchorT: 5, anchorBlast: 2.2 }),
    },
    marionette: {
        a: rogueP('Cut Strings', 'The yank hurls the enemy at full force and stuns for over a second', { yank: 1.9, stun: 1.4 }),
        b: rogueP('Crushing Grip', 'The shove on the ball is 200% harder', { pullBoost: 2 }),
        c: rogueP('Puppet Theater', 'The shove is brutal on everything of yours and on the nearest enemy', { puppetAll: 1.8, puppetFoe: 2 }),
    },
    boomerang: {
        a: rogueP('Planetary Ring', 'Four boomerangs circle you', { orbit: 4 }),
        b: rogueP('Ricochet Bomb', 'Huge turnaround blasts and much faster recovery', { boomBlast: 2, regen: 0.6 }),
        c: rogueP("Reaper's Halo", 'Two orbiters that kill what they touch, and stun longer', { orbit: 2, orbKill: 1, orbStun: 1.2 }),
    },
    plinko: {
        a: rogueP('Avalanche Pegs', 'Pegs are four and a half times the size', { pegSize: 4.5 }),
        b: rogueP('Perpetual Board', 'Pegs never fade, recovery is much faster, ready every fight', { pegLife: 999, regen: 1, ready: 1 }),
        c: rogueP('Killing Floor', 'Pegs kill and stun, and a point readies plinko', { pegKill: 1, pegStun: 1.2, refund: 1 }),
    },
    warp: {
        a: rogueP('Rift Trail', 'A marker, a block and a big blast where you left from', { warpBack: 1, warpBlock: 1, warpOut: 1.8 }),
        b: rogueP('Ground Zero', 'A giant landing blast and a long stun', { warpBlast: 2.3, warpStun: 1.2 }),
        c: rogueP('Phase Loop', 'Ready every fight, recovers much faster, a point readies it', { ready: 1, regen: 0.7, refund: 1 }),
    },
    bat: {
        a: rogueP('Cyclone', 'The bat sweeps a hugely wider arc', { batArc: 2.3 }),
        b: rogueP('Meteor Swing', 'Everything the bat hits goes 140% faster', { batPower: 1.4 }),
        c: rogueP('Guillotine', 'Full-charge kills at smallest size, faster recovery, a point readies it', { batCut: 2, regen: 0.8, refund: 1 }),
    },
    awakened: {
        a: rogueP('Kaiju', 'Awakened makes you 90% bigger', { awakeSize: 0.9 }),
        b: rogueP('Lightspeed', 'Awakened makes you 80% faster', { awakeSpeed: 0.8 }),
        c: rogueP('Eternal Flame', 'Awakened lasts 150% longer and recovers twice as fast', { awakeLong: 1.5, regen: 1 }),
    },
    swerve: {
        a: rogueP('Hurricane Spin', 'A swerve spins the ball 300% harder again', { swerveSpin: 3 }),
        b: rogueP('Banana Shot', 'The hardest curve, and the boost lasts 8 s longer', { swerveMag: 3.5, swerveHold: 8 }),
        c: rogueP('Spin Doctor', 'A swerve injects huge spin, bends decoys, recovers faster', { swerveInject: 1.2, swerveDecoy: 1, regen: 0.4 }),
    },
    builder: {
        a: rogueP('Skyscraper', 'Your blocks are more than twice the size', { blockSize: 1.1 }),
        b: rogueP('Dynamite Crew', 'A block that breaks goes off like a huge blast', { blockBlast: 2.6 }),
        c: rogueP('Bedrock', 'Blocks take four times the punishment and crush enemies', { blockHeavy: 4, blockDur: 3 }),
    },
    portal: {
        a: rogueP('Abyssal Gate', 'Portals are 160% bigger', { portalSize: 1.6 }),
        b: rogueP('Open House', 'Starts ready, recovers faster, a point readies it', { ready: 1, refund: 1, regen: 0.5 }),
        c: rogueP('Gate Runner', 'You run 10% faster and cooldown recovers 30% faster', { speed: 0.1, regen: 0.3 }),
    },
    mines: {
        a: rogueP('Scorched Earth', '+8 mines can be out at once', { mineMax: 8 }),
        b: rogueP('Crater Maker', 'Mines blow up in a radius 150% bigger', { mineRadius: 1.5 }),
        c: rogueP('Mother Lode', 'Stacked mines hit 200% harder per extra mine', { mineStack: 2 }),
    },
    split: {
        a: rogueP('Riposte Master', 'Your parry window is enormous', { splitParry: 0.14 }),
        b: rogueP('Gravity Shift', 'Switching bodies drags everything very hard', { splitPull: 3 }),
        c: rogueP('Flickerform', 'Safe when small, recovers 80% faster, a point readies it', { splitInv: 1, regen: 0.8, refund: 1 }),
    },
    accelerator: {
        a: rogueP('Hadron Grid', '+8 accelerator nodes can be out at once', { accelMax: 8 }),
        b: rogueP('Overclock', 'Passing a line speeds things up 180% more', { accelBoost: 1.8 }),
        c: rogueP('Tesla Coil', 'One crossing triggers every line, each twice as strong', { accelAll: 1, accelBoost: 1, regen: 0.5 }),
    },
    hopper: {
        a: rogueP('Ghost Gecko', 'Safe on walls and mid-hop, ready every fight, faster recovery', { hopInv: 2, ready: 1, regen: 0.6 }),
        b: rogueP('Skullcrusher', 'A crash kills the small, safe on walls, faster recovery', { hopCrash: 2, hopInv: 1, regen: 0.6 }),
        c: rogueP('Hyperhop', 'Hopper starts ready, recovers much faster, a point readies it', { ready: 1, regen: 0.9, refund: 1 }),
    },
    smoke: {
        a: rogueP('Whiteout', 'The cloud is 160% bigger', { smokeSize: 1.6 }),
        b: rogueP('Eternal Fog', 'The cloud lasts 350% longer', { smokeLong: 3.5 }),
        c: rogueP('Shadow Dash', 'You run 90% faster inside your smoke', { smokeSpeed: 0.9 }),
    },
    swap: {
        a: rogueP('Overgrowth', 'What you swap with grows twice as big', { swapGrow: 1 }),
        b: rogueP('Maelstrom', 'A very long black hole that kills what reaches its centre', { swapHole: 4, swapHoleKill: 1 }),
        c: rogueP('Shell Game', 'Starts ready, recovers much faster, a point readies it', { ready: 1, regen: 0.9, refund: 1 }),
    },
    reel: {
        a: rogueP('Drift Net', 'What you reel drags 6 nearby things along', { reelChain: 6 }),
        b: rogueP('Depth Charge', 'A massive explosion at the end of the rope', { reelBlast: 3 }),
        c: rogueP('Harpoon Rush', 'Boosted releases, much faster recovery, a point readies it', { reelAbc: 1, regen: 0.8, refund: 1 }),
    },
    thorns: {
        a: rogueP('Porcupine', 'Spikes last 150% longer', { thornLong: 1.5 }),
        b: rogueP('Grim Harvest', 'A kill takes 12 s off the cooldown and adds 3 s to the spikes', { thornKillCd: 12, thornKillT: 3 }),
        c: rogueP('Martyr', 'Scoring costs no life, much faster recovery, a point readies it', { thornFree: 1, regen: 0.8, refund: 1 }),
    },
};
// The generic branches (every special without its own tree entry): a = cooldown recovery, b = openers / refunds, c = run speed.
ROGUE_CAPSTONES.generic = {
    a: rogueP('Chronomancer', 'Cooldown recovers 90% faster', { regen: 0.9 }),
    b: rogueP('Hot Streak', 'Starts ready, a point readies it, and recovery is 60% faster', { ready: 1, refund: 1, regen: 0.6 }),
    c: rogueP('Sonic Stride', 'You run 10% faster', { speed: 0.1 }),
};
