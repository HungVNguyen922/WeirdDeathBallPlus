// ROGUELIKE: skill-tree branches for the specials that only had the generic cooldown / opener / speed tree. Loaded after rogue.js (it adds to ROGUE_PERKS); the effects are implemented in
// rogue-augments2.js. Same shape as the others: a, b, c = three tiers each (a tier needs the one before it), x = the capstone.
Object.assign(ROGUE_PERKS, {
    swerve: {
        a: [rogueP('Extra Spin', 'A swerve spins the ball 50% harder again', { swerveSpin: 0.5 }), rogueP('Whirl', 'A swerve spins the ball 100% harder again', { swerveSpin: 1 }), rogueP('Dervish', 'A swerve spins the ball 160% harder again', { swerveSpin: 1.6 })],
        b: [rogueP('Magnus Bend', 'While the spin boost lasts, the ball curves harder', { swerveMag: 0.6 }), rogueP('Lingering Curve', 'Harder curve, and the boost lasts 2 s longer', { swerveMag: 1.2, swerveHold: 2 }), rogueP('Curveball', 'The strongest curve, and the boost lasts 4 s longer', { swerveMag: 2, swerveHold: 4 })],
        c: [rogueP('Inject', 'A swerve puts spin into a still ball instead of multiplying nothing', { swerveInject: 0.35 }), rogueP('Curving Decoys', 'A swerve also bends your decoys into a curve', { swerveInject: 0.35, swerveDecoy: 1 }), rogueP('Deep Inject', 'A swerve injects a lot of spin, and bends your decoys', { swerveInject: 0.7, swerveDecoy: 1 })],
        x: rogueP('Magnus Force', 'More spin, a longer harder curve, injected spin, curving decoys', { swerveSpin: 1, swerveMag: 1, swerveHold: 3, swerveInject: 0.5, swerveDecoy: 1, regen: 0.3 }),
    },
    builder: {
        a: [rogueP('Big Blocks', 'Your blocks are 20% bigger', { blockSize: 0.2 }), rogueP('Bigger Blocks', 'Your blocks are 40% bigger', { blockSize: 0.4 }), rogueP('Monoliths', 'Your blocks are 65% bigger', { blockSize: 0.65 })],
        b: [rogueP('Brittle Charge', 'A block that breaks goes off like a small blast', { blockBlast: 0.6 }), rogueP('Demolition', 'A block that breaks goes off like a blast', { blockBlast: 1 }), rogueP('Controlled Demolition', 'A block that breaks goes off like a big blast', { blockBlast: 1.5 })],
        c: [rogueP('Dead Weight', 'Enemies touching your blocks are weighed down', { blockHeavy: 1 }), rogueP('Lead Weight', 'Enemies touching your blocks are weighed down much more', { blockHeavy: 2 }), rogueP('Reinforced', 'Your blocks take twice the punishment, and weigh enemies down', { blockHeavy: 2.5, blockDur: 1 })],
        x: rogueP('Foreman', 'Bigger blocks that explode and weigh enemies down, faster recovery', { blockSize: 0.3, blockBlast: 1, blockHeavy: 1.5, regen: 0.4 }),
    },
    marionette: {
        a: [rogueP('Strings', 'The shove also hurls the enemy player', { yank: 0.55 }), rogueP('Tangled', 'A harder yank that stuns for half a second', { yank: 1, stun: 0.5 }), rogueP('Puppet Master', 'A full-force yank and a long stun', { yank: 1.3, stun: 0.9 })],
        b: [rogueP('Strong Arm', 'The shove on the ball is 40% harder', { pullBoost: 0.4 }), rogueP('Heavy Hand', 'The shove on the ball is 80% harder', { pullBoost: 0.8 }), rogueP('Overdraw', 'The shove on the ball is 120% harder', { pullBoost: 1.2 })],
        c: [rogueP('Long Strings', 'The shove also pushes your arrows, boomerangs, blocks and decoys', { puppetAll: 0.6 }), rogueP('Stage Hands', 'A harder shove on everything of yours', { puppetAll: 1.1 }), rogueP('Aimed Strings', 'Hold weight when you fire: the shove goes hard at the nearest enemy too', { puppetAll: 1.1, puppetFoe: 1.2 })],
        x: rogueP('Grand Guignol', 'A harder shove and yank, strings on everything, faster recovery', { regen: 0.5, yank: 0.8, pullBoost: 0.6, puppetAll: 1 }),
    },
    portal: {
        a: [rogueP('Wide Mouth', 'Portals are 25% bigger', { portalSize: 0.25 }), rogueP('Gateway', 'Portals are 55% bigger', { portalSize: 0.55 }), rogueP('Maw', 'Portals are 90% bigger', { portalSize: 0.9 })],
        x: rogueP('Event Horizon', 'Huge portals and faster recovery', { portalSize: 0.8, regen: 0.4 }),
    },
    mines: {
        a: [rogueP('Extra Mine', '+1 mine can be out at once', { mineMax: 1 }), rogueP('Minefield', '+2 mines can be out at once', { mineMax: 2 }), rogueP('Carpet', '+4 mines can be out at once', { mineMax: 4 })],
        b: [rogueP('Wider Blast', 'Mines blow up in a 25% bigger radius', { mineRadius: 0.25 }), rogueP('Big Bang', 'Mines blow up in a 50% bigger radius', { mineRadius: 0.5 }), rogueP('Shockwave', 'Mines blow up in an 85% bigger radius', { mineRadius: 0.85 })],
        c: [rogueP('Packed Charge', 'Stacked mines hit 30% harder per extra mine in the stack', { mineStack: 0.3 }), rogueP('Shaped Charge', 'Stacked mines hit 60% harder per extra mine', { mineStack: 0.6 }), rogueP('Chain Reaction', 'Stacked mines hit 100% harder per extra mine', { mineStack: 1 })],
        x: rogueP('Sapper', 'More mines, a bigger blast and harder stacks', { mineMax: 2, mineRadius: 0.4, mineStack: 0.5, regen: 0.3 }),
    },
    split: {
        a: [rogueP('Sharper Parry', 'Your parry window is a little longer', { splitParry: 0.03 }), rogueP('Quick Reflex', 'Your parry window is much longer', { splitParry: 0.06 }), rogueP('Perfect Guard', 'Your parry window is far longer', { splitParry: 0.1 })],
        b: [rogueP('Pull Switch', 'Switching bodies drags nearby things toward you', { splitPull: 0.5 }), rogueP('Vortex Switch', 'Switching bodies drags things harder', { splitPull: 1 }), rogueP('Singularity', 'Switching bodies drags everything hard', { splitPull: 1.7 })],
        c: [rogueP('Quick Split', 'Split recovers 30% faster', { regen: 0.3 }), rogueP('Quicker Split', 'Split recovers 50% faster', { regen: 0.5 }), rogueP('Pinprick', 'You cannot be hurt while at your smallest size', { splitInv: 1 })],
        x: rogueP('Many Bodies', 'A longer parry, a stronger pull, safer when small', { splitParry: 0.06, splitPull: 1, splitInv: 1, regen: 0.3 }),
    },
});
// WARP gets a new second node: it leaves a circle block where you jumped from (the old second node was a cooldown that Phase Recharge still gives)
ROGUE_PERKS.warp.a[1] = rogueP('Stepping Stone', 'A circle block is left where you jumped from', { warpBlock: 1 });
ROGUE_PERKS.warp.x = rogueP('Blink Master', 'Return marker, a block left behind, landing blast, ready every fight, faster recovery', { warpBack: 1, warpBlock: 1, warpBlast: 1, ready: 1, regen: 0.6 });

// ---- accelerator, hopper, smoke, swap, reel ----
Object.assign(ROGUE_PERKS, {
    accelerator: {
        a: [rogueP('Extra Node', '+1 accelerator node can be out at once', { accelMax: 1 }), rogueP('Node Cluster', '+2 accelerator nodes can be out at once', { accelMax: 2 }), rogueP('Lattice', '+4 accelerator nodes can be out at once', { accelMax: 4 })],
        b: [rogueP('Hot Wire', 'Passing a line speeds things up 30% more', { accelBoost: 0.3 }), rogueP('Hotter Wire', 'Passing a line speeds things up 60% more', { accelBoost: 0.6 }), rogueP('Redline', 'Passing a line speeds things up 100% more', { accelBoost: 1 })],
        c: [rogueP('Quick Wire', 'Accelerator recovers 30% faster', { regen: 0.3 }), rogueP('Conductor', 'Crossing ONE line gives the boost of ALL your lines', { accelAll: 1 }), rogueP('Superconductor', 'Crossing one line gives every line\'s boost, and each is 40% stronger', { accelAll: 1, accelBoost: 0.4 })],
        x: rogueP('Particle Ring', 'More nodes, stronger lines, one crossing triggers them all', { accelMax: 2, accelBoost: 0.5, accelAll: 1, regen: 0.3 }),
    },
    hopper: {
        a: [rogueP('Wall Armor', 'You cannot be hurt while clinging to a surface', { hopInv: 1 }), rogueP('Wall Dive', 'You cannot be hurt while clinging OR mid-hop', { hopInv: 2 }), rogueP('Spider Silk', 'Protected on walls and mid-hop, and Hopper recovers 30% faster', { hopInv: 2, regen: 0.3 })],
        b: [rogueP('Ram', 'A hop that crashes into an enemy cuts them down 25%', { hopCrash: 1 }), rogueP('Wrecking Ball', 'A crash cuts 25% and sends them flying', { hopCrash: 1.5 }), rogueP('Impact Event', 'A crash cuts 25%, and kills one already at the smallest size', { hopCrash: 2 })],
        c: [rogueP('Quick Hop', 'Hopper recovers 30% faster', { regen: 0.3 }), rogueP('Ready Hop', 'Starts every fight off cooldown', { ready: 1 }), rogueP('Rapid Hop', 'Hopper recovers 40% faster and a point readies it', { regen: 0.4, refund: 1 })],
        x: rogueP('Apex Predator', 'Safe on walls, crashes cut, faster recovery', { hopInv: 2, hopCrash: 1.5, regen: 0.5 }),
    },
    smoke: {
        a: [rogueP('Thicker Smoke', 'The cloud is 25% bigger', { smokeSize: 0.25 }), rogueP('Billowing', 'The cloud is 50% bigger', { smokeSize: 0.5 }), rogueP('Fog Bank', 'The cloud is 80% bigger', { smokeSize: 0.8 })],
        b: [rogueP('Slow Burn', 'The cloud lasts 40% longer', { smokeLong: 0.4 }), rogueP('Lingering Haze', 'The cloud lasts 90% longer', { smokeLong: 0.9 }), rogueP('Permanent Haze', 'The cloud lasts 160% longer', { smokeLong: 1.6 })],
        c: [rogueP('Light Feet', 'You run 15% faster inside your smoke', { smokeSpeed: 0.15 }), rogueP('Smoke Runner', 'You run 30% faster inside your smoke', { smokeSpeed: 0.3 }), rogueP('Ghost Sprint', 'You run 50% faster inside your smoke', { smokeSpeed: 0.5 })],
        x: rogueP('Vanishing Act', 'A bigger, longer cloud and a faster you inside it', { smokeSize: 0.4, smokeLong: 0.6, smokeSpeed: 0.3, regen: 0.3 }),
    },
    swap: {
        a: [rogueP('Bloat', 'What you swap with grows 15% bigger', { swapGrow: 0.15 }), rogueP('Swell', 'What you swap with grows 30% bigger', { swapGrow: 0.3 }), rogueP('Engorge', 'What you swap with grows 50% bigger', { swapGrow: 0.5 })],
        b: [rogueP('Gravity Well', 'What you swap with becomes a black hole for a moment, dragging in everything within 2 PL', { swapHole: 1.2 }), rogueP('Collapse', 'The black hole lasts longer', { swapHole: 2 }), rogueP('Event Horizon', 'A long black hole, and enemies that reach its centre die', { swapHole: 2.6, swapHoleKill: 1 })],
        c: [rogueP('Quick Swap', 'Swap recovers 30% faster', { regen: 0.3 }), rogueP('Ready Swap', 'Starts every fight off cooldown', { ready: 1 }), rogueP('Rapid Swap', 'Swap recovers 40% faster and a point readies it', { regen: 0.4, refund: 1 })],
        x: rogueP('Singularity Engine', 'A bigger swapped thing, a black hole, faster recovery', { swapGrow: 0.3, swapHole: 1.8, regen: 0.4 }),
    },
    reel: {
        a: [rogueP('Daisy Chain', 'What you reel drags 1 nearby thing along with it', { reelChain: 1 }), rogueP('Chain Gang', 'What you reel drags 2 nearby things along', { reelChain: 2 }), rogueP('Spider Web', 'What you reel drags 3 nearby things along', { reelChain: 3 })],
        b: [rogueP('Bomb Line', 'Something paid out to the end of the rope explodes', { reelBlast: 0.7 }), rogueP('Big Bomb', 'A bigger explosion at the end of the rope', { reelBlast: 1.1 }), rogueP('Payload', 'A huge explosion at the end of the rope', { reelBlast: 1.6 })],
        c: [rogueP('Whiplash', 'Reel the ball in and let go: the shot gets the Aerial Counter Boost', { reelAbc: 1 }), rogueP('Quick Spool', 'Reel recovers 30% faster', { regen: 0.3 }), rogueP('Hot Release', 'Counter boost on release, and Reel recovers 40% faster', { reelAbc: 1, regen: 0.4 })],
        x: rogueP('Deep Sea Rig', 'Chains, bombs and boosted releases', { reelChain: 2, reelBlast: 1, reelAbc: 1, regen: 0.4 }),
    },
});
// THORNS (physics/thorns.js): duration, kill rewards, and the goal sacrifice.
Object.assign(ROGUE_PERKS, {
    thorns: {
        a: [rogueP('Barbed Hide', 'Spikes last 20% longer', { thornLong: 0.2 }), rogueP('Long Thorns', 'Spikes last 40% longer', { thornLong: 0.4 }), rogueP('Iron Maiden', 'Spikes last 60% longer', { thornLong: 0.6 })],
        b: [rogueP('Bloodthirst', 'A kill with the spikes out takes 4 s off the cooldown', { thornKillCd: 4 }), rogueP('Frenzy', 'A kill adds 1 s to the spikes', { thornKillCd: 4, thornKillT: 1 }), rogueP('Reaper', 'A kill takes 8 s off the cooldown and adds 1.5 s', { thornKillCd: 8, thornKillT: 1.5 })],
        c: [rogueP('Quick Spikes', 'Thorns recovers 30% faster', { regen: 0.3 }), rogueP('Quicker Spikes', 'Thorns recovers another 30% faster', { regen: 0.3 }), rogueP('Free Pass', 'Reaching the score line scores without costing your life', { thornFree: 1 })],
        x: rogueP('Death Incarnate', 'Longer spikes, kills pay back, faster recovery', { thornLong: 0.5, thornKillCd: 6, thornKillT: 1, regen: 0.5 }),
    },
});
