// SFX RECIPES - every sound effect in the game, as plain data (no audio files). Edit freely: sfx.js plays these live with Web Audio, and the Short maker renders the very same numbers offline.
// The style: FOLEY and cinematic, not chiptune. Most sounds are built from the same three parts, like a sound designer would layer them:
//   a TRANSIENT (a short click / crack of filtered noise: the "contact"), a BODY (a low sine thump, or a whoosh of swept noise), and a TAIL (the room: every sound is sent to a shared reverb).
// A recipe is  R(reverb, [layers])  - reverb 0..1 is how much of the sound goes to the room (0 = dry). Layers start together (or `at` seconds later):
//   O(wave, f0, f1, dur, gain, opts)   an oscillator: wave 'sine' | 'tri' | 'saw' | 'square', pitch glides (exponentially) from f0 to f1 Hz over dur seconds.
//                                      opts: lp: Hz  low-pass it (a saw with lp: 700 is a soft, brassy pad), fm: [ratio, deviationHz] (metallic: use sparingly, it rings), am: [Hz, depth 0..1] wobble
//   N(kind, f0, f1, dur, gain, opts)   filtered noise: kind 'bp' (band) | 'lp' (low) | 'hp' (high) whose centre glides f0 -> f1. opts: q (narrowness: higher = more whistly), am: [Hz, depth] (a swirling pulse)
//   both:  at: start delay (s), a: attack (s), e: how fast it dies away (gain * exp(-e * t / dur): 3 = long, 6 = normal, 9 = a click)
// Play from code with  Sfx.play('name', { vol: 0..1, pitch: 1 (a multiplier), x: world x for stereo pan }).
// The room itself (length, brightness, how loud it comes back) is SFX_REVERB at the bottom. Charge-up LOOPS are the SFX_LOOPS table: tension noise that rises with the charge, nothing that rings.
const O = (w, f0, f1, d, g, o = {}) => ({ t: 'o', w, f: [f0, f1], d, g, ...o });
const N = (k, f0, f1, d, g, o = {}) => ({ t: 'n', k, f: [f0, f1], d, g, ...o });
const R = (rv, L) => ({ rv, L });
const SFX_RECIPES = {
    // ---- menu: soft ticks, not beeps ----
    menu_move:   R(0.06, [N('bp', 3200, 2400, 0.03, 0.18, { q: 2, e: 8 }), O('sine', 420, 360, 0.07, 0.12, { e: 6 })]),
    menu_select: R(0.15, [N('bp', 2000, 900, 0.06, 0.25, { q: 1.5, e: 7 }), O('sine', 330, 500, 0.14, 0.2, { e: 5 }), O('sine', 660, 990, 0.2, 0.08, { at: 0.04, e: 5 })]),
    menu_back:   R(0.12, [N('bp', 1500, 500, 0.07, 0.22, { e: 7 }), O('sine', 380, 250, 0.14, 0.18, { e: 6 })]),
    // ---- match: stingers with weight ----
    goal:        R(0.55, [O('sine', 95, 38, 1.0, 0.9, { e: 5 }),   // no noise layers (the riser, the falling sweep and the shimmer were the whoosh): just the low thump and the ringing chord
                      O('sine', 262, 262, 1.4, 0.16, { a: 0.12, e: 3 }), O('sine', 392, 392, 1.4, 0.14, { a: 0.12, e: 3 }), O('sine', 523, 523, 1.4, 0.12, { a: 0.12, e: 3 }), O('sine', 659, 659, 1.4, 0.09, { a: 0.12, e: 3 })]),
    die:         R(0.35, [O('sine', 160, 35, 0.5, 0.9, { e: 6 }), N('lp', 2500, 120, 0.45, 0.6, { e: 6 }), N('bp', 1800, 300, 0.25, 0.3, { q: 0.7, e: 7 }), O('sine', 55, 40, 0.7, 0.5, { at: 0.05, e: 4 })]),
    win:         R(0.7,  [N('bp', 200, 6000, 0.35, 0.4, { q: 0.8, a: 0.3, e: 2 }), O('sine', 90, 34, 1.6, 0.8, { at: 0.35, e: 4 }), N('lp', 4000, 150, 1.2, 0.55, { at: 0.35, e: 4 }),
                      O('saw', 131, 131, 2.2, 0.16, { at: 0.35, a: 0.25, e: 2.5, lp: 900 }), O('saw', 196, 196, 2.2, 0.15, { at: 0.35, a: 0.25, e: 2.5, lp: 900 }), O('saw', 262, 262, 2.2, 0.14, { at: 0.35, a: 0.25, e: 2.5, lp: 1100 }), O('saw', 330, 330, 2.2, 0.12, { at: 0.35, a: 0.25, e: 2.5, lp: 1200 }),
                      N('hp', 6000, 9000, 1.8, 0.14, { at: 0.4, a: 0.25, e: 3 })]),
    lose:        R(0.6,  [O('sine', 120, 38, 1.4, 0.7, { e: 4 }), O('saw', 196, 196, 1.6, 0.13, { a: 0.2, e: 3, lp: 500 }), O('saw', 233, 233, 1.6, 0.12, { a: 0.2, e: 3, lp: 500 }), N('lp', 800, 150, 1.3, 0.4, { e: 4 })]),
    sideswap:    R(0.27, [N('bp', 200, 2800, 0.5, 0.45, { q: 1.2, a: 0.2, e: 3 }), N('bp', 2800, 200, 0.5, 0.45, { q: 1.2, at: 0.4, e: 4 }), O('sine', 70, 45, 0.9, 0.5, { a: 0.3, e: 3 })]),
    // ---- collisions (vol / pitch are set from how hard) ----
    floor:       R(0.12,  [O('sine', 95, 42, 0.2, 0.9, { e: 7 }), N('lp', 700, 150, 0.1, 0.5, { e: 8 }), N('bp', 1800, 600, 0.03, 0.25, { e: 8 })]),
    ceiling:     R(0.21, [O('sine', 150, 70, 0.22, 0.7, { e: 7 }), N('bp', 1200, 400, 0.07, 0.35, { q: 1, e: 8 }), N('bp', 3500, 1800, 0.05, 0.15, { e: 9 })]),
    wall:        R(0.12,  [O('sine', 140, 60, 0.16, 0.6, { e: 7 }), N('bp', 1500, 500, 0.06, 0.35, { e: 8 })]),
    veil:        R(0.3,  [N('bp', 2500, 6000, 0.35, 0.3, { q: 3, a: 0.02, e: 4, am: [40, 0.5] }), N('hp', 5000, 9000, 0.25, 0.22, { e: 5 }), O('sine', 200, 110, 0.22, 0.4, { e: 6 })]),   // an energy barrier: a soft electric "zzp" and a thud
    bonk:        R(0.09, [O('sine', 210, 90, 0.14, 0.8, { e: 7 }), N('bp', 2200, 700, 0.05, 0.35, { e: 8 })]),
    ballhit:     R(0.18,  [O('sine', 80, 34, 0.35, 1.0, { e: 6 }), N('lp', 1400, 200, 0.18, 0.6, { e: 7 }), N('bp', 900, 300, 0.1, 0.3, { e: 7 })]),
    bat_hit:     R(0.12,  [N('bp', 3200, 900, 0.05, 0.7, { q: 1.2, e: 8 }), O('sine', 130, 55, 0.22, 0.9, { e: 6 }), N('lp', 1200, 250, 0.12, 0.45, { e: 7 })]),   // crack + thump
    parry:       R(0.24,  [N('bp', 5000, 2500, 0.08, 0.55, { q: 1.5, e: 8 }), O('sine', 1200, 1200, 0.25, 0.22, { fm: [3.01, 500], e: 8 }), O('sine', 100, 50, 0.2, 0.5, { e: 7 }), N('hp', 6000, 6000, 0.1, 0.3, { e: 8 })]),
    counter_catch: R(0.21, [N('bp', 400, 3500, 0.22, 0.4, { q: 1.2, a: 0.1, e: 3 }), O('sine', 200, 500, 0.25, 0.25, { a: 0.1, e: 3 }), N('hp', 6000, 9000, 0.15, 0.2, { at: 0.1, e: 6 })]),
    counter_shot:  R(0.24,  [N('bp', 500, 7000, 0.3, 0.5, { q: 1.5, a: 0.1, e: 3 }), O('sine', 60, 200, 0.3, 0.5, { a: 0.1, e: 4 }), N('hp', 4000, 8000, 0.25, 0.3, { at: 0.2, e: 5 }), O('sine', 110, 45, 0.35, 0.7, { at: 0.2, e: 5 })]),
    grab:        R(0.06, [N('bp', 2500, 1200, 0.04, 0.17, { q: 1.5, e: 8 }), O('sine', 300, 200, 0.06, 0.14, { e: 7 })]),   // the grapple latching on (played at vol 0.5 in sfx.js): ~45% quieter than before
    charge_ready:R(0.09, [N('bp', 3000, 1800, 0.05, 0.3, { q: 2, e: 8 }), O('sine', 140, 90, 0.12, 0.4, { e: 7 })]),                     // a soft low "click-thok": the charge is full (no chime, it would ring)
    // ---- auras ----
    hyper:       R(0.3,  [N('bp', 150, 3000, 0.5, 0.4, { q: 1.2, a: 0.2, e: 3 }), O('sine', 50, 120, 0.5, 0.6, { a: 0.2, e: 3 }), O('sine', 120, 45, 0.4, 0.7, { at: 0.35, e: 6 })]),   // weighted hyper: pressure builds, then releases. (The noisy tail - a hiss burst and a gravel sweep that landed at the top of the jump - is gone: it was the 'sandy maraca')
    hyper_lite:  R(0.18,  [N('bp', 200, 2500, 0.35, 0.12, { q: 1.2, a: 0.15, e: 3 }), O('sine', 70, 140, 0.35, 0.35, { a: 0.15, e: 3 }), O('sine', 140, 70, 0.25, 0.4, { at: 0.22, e: 6 }), N('hp', 4000, 8000, 0.25, 0.03, { at: 0.2, e: 5 })]),   // grapple hyper: the same sound, smaller and lighter
    xeric:       R(0.24,  [O('sine', 60, 28, 0.9, 1.0, { e: 4.5 }), N('lp', 500, 100, 0.9, 0.6, { e: 4 }), N('bp', 300, 120, 0.6, 0.4, { q: 1, at: 0.05, e: 4, am: [18, 0.6] }), N('bp', 2000, 900, 0.05, 0.25, { e: 8 })]),   // heavy, grounded: a stone settling, gravel
    // ---- specials: the moment you use one ----
    sp_dash:       R(0.1,  [N('lp', 1800, 900, 0.55, 0.55, { a: 0.09, e: 3, am: [7, 0.25] }), N('bp', 700, 2200, 0.5, 0.44, { q: 0.6, a: 0.1, e: 3.2 }), N('hp', 2500, 4500, 0.4, 0.11, { a: 0.08, e: 4 }), O('sine', 70, 120, 0.3, 0.25, { a: 0.04, e: 5 })]),   // a rush of wind: wide noise that swells in and blows away (a slow gust wobble), a little air on top, a soft body underneath
    sp_plinko:     R(0.15, [N('bp', 700, 2800, 0.06, 0.45, { q: 2, e: 7 }), O('sine', 200, 500, 0.1, 0.5, { e: 7 }), N('lp', 2000, 400, 0.15, 0.3, { at: 0.03, e: 6 })]),
    sp_marionette: R(0.18,  [N('bp', 200, 1500, 0.3, 0.4, { q: 3, a: 0.1, e: 3 }), O('sine', 110, 70, 0.35, 0.5, { e: 5 }), N('hp', 3000, 6000, 0.08, 0.25, { e: 8 })]),
    sp_decoy:      R(0.21, [N('lp', 2500, 300, 0.35, 0.55, { a: 0.02, e: 4 }), O('sine', 180, 360, 0.1, 0.4, { e: 6 }), N('bp', 1200, 2400, 0.08, 0.3, { e: 7 })]),
    sp_arrow:      R(0.1,  [N('bp', 1300, 800, 0.05, 0.4, { q: 1.5, e: 9 }), O('sine', 190, 80, 0.16, 0.4, { e: 6 }), O('sine', 150, 130, 0.3, 0.1, { e: 5, am: [34, 0.7] }),
                      N('bp', 3400, 2000, 0.85, 1.8, { at: 0.02, a: 0.12, q: 18, e: 3.2, am: [28, 0.2] }), N('bp', 1800, 1050, 0.8, 0.85, { at: 0.03, a: 0.1, q: 9, e: 3.2 }),
                      O('sine', 3100, 1900, 0.85, 0.07, { at: 0.02, a: 0.1, e: 3.2, am: [26, 0.15] }), O('sine', 6200, 3800, 0.7, 0.02, { at: 0.03, a: 0.1, e: 3.2 })]),   // the release (click, thump, string thrum), then a WHISTLE: a thin pure tone gliding down 3.1k -> 1.9k (the arrow passing) over very narrow noise bands
    sp_bat:        R(0.18,  [N('bp', 500, 2500, 0.22, 0.6, { q: 1.1, a: 0.07, e: 3.5 }), N('hp', 3500, 7000, 0.12, 0.2, { at: 0.1, e: 6 }), O('sine', 90, 60, 0.2, 0.4, { e: 6 })]),
    sp_barbwire:   R(0.18,  [N('bp', 3500, 6500, 0.18, 0.45, { q: 4, e: 5 }), N('hp', 6000, 9000, 0.1, 0.3, { e: 7 }), O('sine', 140, 90, 0.2, 0.4, { e: 6 })]),
    sp_warp:       R(0.33, [N('bp', 200, 6000, 0.25, 0.4, { q: 1.5, a: 0.15, e: 2.5 }), O('sine', 60, 300, 0.25, 0.4, { a: 0.15, e: 3 }), N('bp', 6000, 200, 0.35, 0.4, { at: 0.25, q: 1.5, e: 4 }), O('sine', 500, 60, 0.3, 0.3, { at: 0.25, e: 5 })]),
    sp_awakened:   R(0.36,  [O('sine', 45, 70, 1.0, 0.6, { a: 0.4, e: 2.5 }), N('bp', 200, 3500, 0.9, 0.35, { q: 0.9, a: 0.55, e: 2.2 }), O('saw', 110, 165, 0.9, 0.16, { a: 0.4, e: 2.5, lp: 700 }), O('saw', 165, 220, 0.9, 0.14, { a: 0.4, e: 2.5, lp: 700 }), N('hp', 5000, 9000, 0.6, 0.2, { at: 0.3, a: 0.3, e: 3 })]),
    sp_thorns:     R(0.3,  [O('saw', 52, 38, 1.1, 0.55, { a: 0.04, e: 2.2, lp: 420, am: [41, 0.85] }), O('saw', 78, 57, 1.0, 0.4, { a: 0.05, e: 2.4, lp: 650, am: [53, 0.8] }), O('saw', 104, 76, 0.8, 0.22, { a: 0.06, e: 3, lp: 900, am: [67, 0.9] }),   // a low, rattling sawtooth rumble: three saws a fifth and an octave apart, each chopped at its own fast rate so the teeth show
                      N('lp', 500, 130, 1.0, 0.5, { a: 0.05, e: 2.6, am: [33, 0.7] }), N('bp', 2600, 900, 0.1, 0.3, { q: 3, e: 8 }), O('sine', 46, 32, 0.5, 0.7, { e: 5 })]),   // grit under it, a snap of spikes coming out, and a thump
    sp_lightning:  R(0.35, [N('hp', 7000, 1800, 0.3, 0.5, { e: 6 }), N('bp', 3400, 700, 0.6, 0.38, { q: 1.2, am: [38, 0.9], e: 3 }), O('saw', 72, 44, 0.6, 0.3, { lp: 520, am: [60, 0.9], e: 3 })]),   // a crack, and a buzzing crackle that dies away
    sp_ascend:    R(0.3,  [O('sine', 330, 990, 0.38, 0.8, { at: 0.02, e: 2 }), O('sine', 495, 1485, 0.28, 0.6, { at: 0.1, e: 2 })]),   // (rising chirps)
    sp_paint:      R(0.22, [N('bp', 2400, 500, 0.5, 0.38, { q: 1.1, a: 0.03, e: 2.4 }), N('lp', 1200, 180, 0.35, 0.34, { e: 3.5 }), O('sine', 95, 40, 0.38, 0.75, { at: 0.04, e: 5 })]),   // a wet brush swish as the stroke is sealed, and the thump of the blast under it
    sp_explode:    R(0.36,  [O('sine', 110, 24, 1.2, 0.9, { e: 5 }), N('lp', 5000, 120, 1.0, 0.7, { e: 5 }), N('bp', 1500, 200, 0.4, 0.5, { e: 6 }), N('lp', 700, 80, 1.4, 0.4, { at: 0.1, e: 3 })]),
    sp_hopper:     R(0.12,  [O('sine', 180, 520, 0.12, 0.45, { e: 5 }), O('sine', 520, 200, 0.2, 0.4, { at: 0.1, e: 5 }), N('bp', 900, 1800, 0.08, 0.25, { e: 7 })]),
    sp_boomerang:  R(0.18,  [N('bp', 500, 1600, 0.7, 0.5, { q: 2.5, a: 0.15, e: 3, am: [8, 0.6] }), O('sine', 90, 70, 0.6, 0.2, { e: 4 })]),
    sp_portal:     R(0.36,  [N('bp', 200, 2600, 0.4, 0.4, { q: 2, a: 0.15, e: 3, am: [10, 0.35] }), N('bp', 2600, 300, 0.4, 0.4, { at: 0.3, q: 2, e: 4 }), O('sine', 55, 110, 0.5, 0.5, { a: 0.2, e: 3 })]),
    sp_swap:       R(0.24,  [N('bp', 900, 3000, 0.15, 0.4, { q: 2, e: 5 }), N('bp', 3000, 900, 0.15, 0.4, { at: 0.12, q: 2, e: 5 }), O('sine', 300, 600, 0.15, 0.25, { e: 6 }), O('sine', 600, 300, 0.15, 0.25, { at: 0.12, e: 6 })]),
    sp_smoke:      R(0.3,  [N('lp', 3500, 500, 0.7, 0.55, { a: 0.06, e: 3.5 }), N('bp', 1200, 400, 0.7, 0.3, { q: 0.7, e: 4 }), O('sine', 100, 60, 0.5, 0.3, { e: 5 })]),
    sp_swerve:     R(0.12, [N('bp', 300, 1400, 0.45, 0.5, { q: 1.6, a: 0.1, e: 2.5, am: [22, 0.5] }), O('sine', 60, 110, 0.4, 0.3, { a: 0.1, e: 3 })]),   // only the spin-up whoosh as it switches on; the whirring fan that follows is the SFX_LOOPS entry whir_swerve
    sp_mines:      R(0.15, [N('bp', 2000, 1200, 0.04, 0.35, { q: 2, e: 8 }), N('bp', 2000, 1200, 0.04, 0.35, { at: 0.1, q: 2, e: 8 }), O('sine', 150, 70, 0.2, 0.5, { at: 0.18, e: 6 })]),
    sp_split:      R(0.21, [N('bp', 800, 2400, 0.12, 0.4, { q: 2, e: 5 }), N('bp', 2400, 800, 0.12, 0.4, { at: 0.02, q: 2, e: 5 }), O('sine', 200, 400, 0.1, 0.3, { e: 6 }), O('sine', 200, 100, 0.1, 0.3, { e: 6 })]),
    sp_accelerator:R(0.18,  [N('bp', 300, 4500, 0.3, 0.4, { q: 1.5, a: 0.1, e: 3 }), O('sine', 80, 260, 0.3, 0.4, { a: 0.1, e: 4 })]),
    sp_builder:    R(0.15, [O('sine', 150, 70, 0.12, 0.7, { e: 7 }), N('bp', 800, 300, 0.1, 0.5, { e: 7 }), N('bp', 1800, 700, 0.05, 0.3, { at: 0.07, e: 8 }), O('sine', 180, 80, 0.1, 0.5, { at: 0.08, e: 7 })]),
    sp_fighter:    R(0.12,  [N('bp', 700, 2600, 0.08, 0.5, { q: 1, e: 6 }), O('sine', 130, 50, 0.2, 0.9, { e: 6 }), N('lp', 1500, 300, 0.1, 0.4, { at: 0.05, e: 7 })]),
    sp_reel:       R(0.09, [N('hp', 2500, 2500, 0.03, 0.3, { e: 8 }), N('hp', 2500, 2500, 0.03, 0.3, { at: 0.06, e: 8 }), N('hp', 2500, 2500, 0.03, 0.3, { at: 0.12, e: 8 }), O('sine', 200, 120, 0.15, 0.3, { e: 6 })]),
    sp_katana:     R(0.21, [N('hp', 3500, 10000, 0.14, 0.55, { a: 0.01, e: 4 }), N('bp', 2500, 6000, 0.2, 0.3, { q: 2, e: 5 }), O('sine', 200, 100, 0.1, 0.3, { e: 6 })]),
    katana_wait:   R(0.3,  [N('bp', 300, 6000, 0.5, 0.4, { q: 2, a: 0.3, e: 2 }), O('sine', 55, 160, 0.5, 0.45, { a: 0.3, e: 3 }), N('hp', 6000, 10000, 0.4, 0.15, { at: 0.1, a: 0.3, e: 3 })]),
    sp_katana_full:R(0.33, [N('hp', 2500, 11000, 0.4, 0.7, { a: 0.005, e: 4 }), N('bp', 3000, 500, 0.5, 0.4, { q: 1.5, e: 5 }), O('sine', 100, 36, 0.8, 1.0, { at: 0.02, e: 5 }), N('lp', 2000, 150, 0.6, 0.5, { at: 0.02, e: 5 })]),
};
// CHARGE-UP LOOPS: while you hold, tension builds - swept noise (n: band centre Hz from empty to full, q = narrowness) with a low sub-rumble (sub: [Hz, Hz, gain]) and a slow wobble
// (am: [wobble Hz at empty, at full, depth]). No pure tone, so nothing rings. g = loudness; the level also raises the volume (30% -> 100%).
const SFX_LOOPS = {
    charge_arrow:      { n: [180, 700], q: 4.5, g: 0.34, sub: [42, 70, 0.1], am: [9, 26, 0.85] },     // a rope stretching: narrow, creaky band that rises as the tension does, with a fast stick-slip flutter (am) that speeds up
    charge_marionette: { n: [180, 900],  q: 1.8, g: 0.16, sub: [50, 85, 0.14], am: [2, 6, 0.3] },
    charge_bat:        { n: [150, 1100], q: 1.5, g: 0.16, sub: [45, 80, 0.16], am: [3, 9, 0.4] },
    charge_katana:     { n: [600, 6000], q: 2.5, g: 0.14, sub: [60, 110, 0.1], am: [4, 14, 0.3] },
    charge_barbwire:   { n: [400, 1200], q: 3,   g: 0.06, sub: [60, 70, 0.05], am: [2, 4, 0.2] },
    whir_swerve:       { n: [350, 1500], q: 2.2, g: 0.27, sub: [70, 120, 0.09], am: [14, 34, 0.7] },     // a fan: soft broadband air + motor hum + a blade-pass flutter. Level = the ball's swerve boost (1 -> 0), so it spins up, then winds down
    // AURA LOOPS: they run for as long as the aura is on (sfx.js watch(), level fixed at 1). Hyper = soft airy noise; the grapple hyper (hyper_lite) is the same idea but weaker: an octave lower, softer. Xeric = a low drone.
    static_hyper:      { n: [2800, 2800], q: 0.6, g: 0.045, am: [1, 1.6, 0.35] },     // weighted hyper: airy noise only, no pitched tone: a wide, soft band (n = its centre, lower q = wider and airier) that slowly swells (am)
    static_hyper_lite: { n: [1400, 1400], q: 0.6, g: 0.028, am: [1, 1.3, 0.3] },       // grapple hyper: the weaker version: the same airy noise an octave lower and softer
    drone_xeric:       { n: [110, 160],   q: 3.5, g: 0.22, sub: [62, 70, 0.07],    am: [2, 3, 0.4] },       // xeric: a low drone: a deep hum plus a narrow band of rumble, with a slow throb
    aim_swap:          { n: [700, 1100], q: 3,   g: 0.05, am: [2, 3, 0.2] },
    aim_portal:        { n: [200, 400],  q: 2,   g: 0.07, sub: [50, 60, 0.08], am: [2, 3, 0.3] },
};
// THE ROOM: one shared reverb (a generated noise tail). len = seconds, lp = how dark the tail is (0..1, lower = darker), energy = loudness of the tail, wet = how much comes back overall.
const SFX_REVERB = { len: 2.2, lp: 0.35, energy: 2.5, wet: 0.55 };
