// ROGUELIKE / ASCEND: the skill trees of KATANA, PAINT, ECHO and LIGHTNING (three branches of three tiers + a capstone each). Loaded after rogue-capstones.js, before perks.js.
// Tier values are CUMULATIVE (rogueMods keeps the strongest value of a key, it does not add them up). The effects are read in the physics files through perkFx(p):
//   KATANA    katW (the charged line is this much wider)  katRange (a poke reaches this much further)  katPush (shove)  katFar (share of the distance falloff given back: 1 = none)  katCut (extra share of size
//             a charged hit takes: 0.25 per step; the base cut is 25%)  katKillAll (a charged hit kills)                              -> physics/katana-perks.js
//   PAINT     paintInk (more ink)  paintBreak (harder to break)  paintLife (+s the wall lasts)  paintKick / paintReach (blast power / radius)    -> physics/paint.js
//   ECHO      echoRegen (the copy recovers faster)  echoCut (its first cooldown is this much shorter)  echoRefund (a point readies it)  echoTier (the copy also has the copied special's nodes up to this tier)
//             -> physics/echo.js, game/perks.js (echoBorrowFx)
//   LIGHTNING lightW / lightR (the bolt's width / the end disc's radius)  lightStun (+s)  lightPush  lightLock (longer overcharge: the grapple lockout)  lightFullAt (the charge that already counts as full)
//             -> physics/lightning.js
Object.assign(ROGUE_PERKS, {
    katana: {
        a: [rogueP('Broad Blade', 'The charged cut is 30% wider', { katW: 0.3 }), rogueP('Deep Cut', 'The charged cut is 60% wider and takes half of a player\'s size', { katW: 0.6, katCut: 0.25 }), rogueP('Cleaver', 'The charged cut is twice as wide and takes three quarters of a player\'s size', { katW: 1, katCut: 0.5 })],
        b: [rogueP('Long Grip', 'Pokes reach 25% further', { katRange: 0.25 }), rogueP('Longer Grip', 'Pokes reach 50% further', { katRange: 0.5 }), rogueP('Nodachi', 'Pokes reach almost twice as far', { katRange: 0.9 })],
        c: [rogueP('Follow Through', 'Everything is shoved 30% harder, and the push fades less with distance', { katPush: 0.3, katFar: 0.35 }), rogueP('Heavy Hand', 'Shoved 60% harder, and the push fades much less', { katPush: 0.6, katFar: 0.6 }), rogueP('Even Strike', 'Shoved twice as hard, and the push does not fade with distance at all', { katPush: 1, katFar: 1 })],
    },
    paint: {
        a: [rogueP('Full Tin', 'The tank holds 25% more ink', { paintInk: 0.25 }), rogueP('Big Tin', 'The tank holds 50% more ink', { paintInk: 0.5 }), rogueP('Drum of Ink', 'The tank holds almost twice the ink', { paintInk: 0.9 })],
        b: [rogueP('Thick Coat', 'The wall is harder to break and lasts 2 s longer', { paintBreak: 0.3, paintLife: 2 }), rogueP('Lacquer', 'Much harder to break, and lasts 4 s longer', { paintBreak: 0.7, paintLife: 4 }), rogueP('Reinforced', 'Very hard to break, and lasts 7 s longer', { paintBreak: 1.5, paintLife: 7 })],
        c: [rogueP('Splash', 'The blast of a finished stroke is 40% stronger and reaches 15% further', { paintKick: 0.4, paintReach: 0.15 }), rogueP('Splatter', 'Twice as strong, and 30% further', { paintKick: 1, paintReach: 0.3 }), rogueP('Burst', 'Almost three times as strong, and 50% further', { paintKick: 1.8, paintReach: 0.5 })],
    },
    echo: {
        a: [rogueP('Reverb', 'A copy recovers 30% faster', { echoRegen: 0.3 }), rogueP('Reverb II', 'A copy recovers 60% faster', { echoRegen: 0.6 }), rogueP('Resonance', 'A copy recovers twice as fast', { echoRegen: 1 })],
        b: [rogueP('Borrowed Power', 'A copy also has the first upgrades of the special it copies', { echoTier: 1 }), rogueP('Borrowed Skill', 'A copy also has the copied special\'s first two tiers of upgrades', { echoTier: 2 }), rogueP('Borrowed Mastery', 'A copy has all three tiers of the copied special\'s upgrades', { echoTier: 3 })],
        c: [rogueP('Afterimage', 'A copy\'s cooldown is 20% shorter', { echoCut: 0.2 }), rogueP('Afterimage II', 'A copy\'s cooldown is 40% shorter', { echoCut: 0.4 }), rogueP('Encore', 'A copy\'s cooldown is 60% shorter, and a point you score readies it', { echoCut: 0.6, echoRefund: 1 })],
    },
    lightning: {
        a: [rogueP('Broad Bolt', 'The strike is 40% wider', { lightW: 0.4 }), rogueP('Thick Bolt', 'The strike is 80% wider', { lightW: 0.8 }), rogueP('Pillar of Storm', 'The strike is almost two and a half times as wide', { lightW: 1.4 })],
        b: [rogueP('Wide Impact', 'The disc at the end of the strike is 30% bigger', { lightR: 0.3 }), rogueP('Wider Impact', 'The disc is 65% bigger', { lightR: 0.65 }), rogueP('Crater', 'The disc is twice the size', { lightR: 1.1 })],
        c: [rogueP('Thunderstruck', 'Stuns 0.4 s longer, pushes 35% harder, and an overcharge lasts 50% longer', { lightStun: 0.4, lightPush: 0.35, lightLock: 0.5 }), rogueP('Static Shock', 'Stuns 0.8 s longer, pushes 70% harder, an overcharge lasts twice as long', { lightStun: 0.8, lightPush: 0.7, lightLock: 1 }), rogueP('Grounded', 'Stuns 1.3 s longer, pushes twice as hard, an overcharge lasts two and a half times as long', { lightStun: 1.3, lightPush: 1.1, lightLock: 1.5 })],
    },
});
Object.assign(ROGUE_CAPSTONES, {
    katana: {
        a: rogueP('Executioner', 'The charged cut is 2.6 times as wide and kills outright', { katW: 1.6, katKillAll: 1 }),
        b: rogueP('Odachi', 'Pokes reach three times as far, and recover 40% faster', { katRange: 2, regen: 0.4 }),
        c: rogueP('Shockwave Edge', 'Shoved three times as hard, with no fading at all, and recovers 30% faster', { katPush: 2, katFar: 1, regen: 0.3 }),
    },
    paint: {
        a: rogueP('Bottomless Pot', 'The tank holds two and a half times the ink, and recovers 40% faster', { paintInk: 1.5, regen: 0.4 }),
        b: rogueP('Cast Iron', 'The wall cannot be broken and lasts 15 s longer', { paintBreak: 99, paintLife: 15 }),
        c: rogueP('Detonation', 'The blast is four and a half times as strong and twice as far-reaching', { paintKick: 3.5, paintReach: 1, regen: 0.3 }),
    },
    echo: {
        a: rogueP('Feedback Loop', 'A copy recovers three times as fast', { echoRegen: 3 }),
        b: rogueP('Perfect Copy', 'A copy has every upgrade of the special it copies, capstones too', { echoTier: 4 }),
        c: rogueP('Eternal Encore', 'A copy\'s cooldown is 85% shorter, and a point readies it', { echoCut: 0.85, echoRefund: 1, echoRegen: 1 }),
    },
    lightning: {
        a: rogueP('Wall of Thunder', 'The strike is 3.5 times as wide, with a bigger disc', { lightW: 2.5, lightR: 0.5 }),
        b: rogueP('Ground Zero', 'The disc is three times the size, and Lightning recovers 30% faster', { lightR: 2, regen: 0.3 }),
        c: rogueP('Tempest', 'Overcharges at half charge: stuns 2 s longer, pushes almost three times as hard, and an overcharge lasts three and a half times as long', { lightStun: 2, lightPush: 1.8, lightLock: 2.5, lightFullAt: 0.5 }),
    },
});
