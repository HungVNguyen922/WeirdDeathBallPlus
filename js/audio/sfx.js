// SFX - sound effects, made live with Web Audio from the recipes in sfx-recipes.js (no audio files). Load order: after sfx-recipes.js (and after the game's physics / rules, which it watches).
//   Sfx.play(name, { vol, pitch, x })   one sound.      Sfx.loop(key, name, level) / Sfx.stopLoop(key)   a charge-up tone that follows `level` (0..1)
//   sfxWatch()                          called once per drawn frame (render.js): turns what happened in the game into sounds (specials used, charges, deaths, side swaps, menus...)
// Everything is decided from the game state or from the game's events, never inside the physics, so it works the same offline, online and in a replay.
// Mute with the N key or the menu button. A volume knob (SFX_LEVEL) is just below.
// The Short maker sets Sfx.rec = [] to RECORD every sound (name, time, volume...) instead of playing it, then renders the same recipes offline.
const Sfx = (() => {
    const SFX_LEVEL = 0.6;                       // master volume of the effects (the music has its own: LEVEL in music.js)
    const GAP = 0.035;                           // s: the same sound is not started twice within this (a body scraping a wall must not machine-gun)
    let ctx = null, master, noiseBuf, enabled = true;
    try { enabled = localStorage.getItem('wdb-sfx') !== '0'; } catch (e) {}
    const last = {}, loops = {};
    const clock = () => (api.clock ? api.clock() : performance.now() / 1000);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const panOf = x => (x === undefined ? 0 : clamp((x / (typeof W !== 'undefined' ? W : 960) - 0.5) * 1.4, -0.8, 0.8));

    let rev = null;
    function init() {
        if (ctx) return;
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.12;
        master = ctx.createGain(); master.gain.value = SFX_LEVEL;
        master.connect(comp); comp.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        // the room: a generated noise tail (a darker and darker decay), the same recipe the Short maker uses
        const RV = SFX_REVERB, len = Math.floor(ctx.sampleRate * RV.len), ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
            const ch = ir.getChannelData(c); let y = 0, ss = 0;
            for (let i = 0; i < len; i++) { y += RV.lp * ((Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) - y); ch[i] = y; ss += y * y; }
            const k = Math.sqrt(RV.energy / ss);
            for (let i = 0; i < len; i++) ch[i] *= k;
        }
        const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = ir;
        rev = ctx.createGain(); const wet = ctx.createGain(); wet.gain.value = RV.wet;
        rev.connect(conv); conv.connect(wet); wet.connect(master);
    }
    const WAVE = { sine: 'sine', square: 'square', saw: 'sawtooth', tri: 'triangle' };
    const KIND = { bp: 'bandpass', lp: 'lowpass', hp: 'highpass' };
    function layer(L, t0, vol, pitch, out) {
        const t = t0 + (L.at || 0), d = L.d, e = L.e === undefined ? 6 : L.e, a = Math.min(L.a === undefined ? 0.004 : L.a, d * 0.5), G = Math.max(1e-4, L.g * vol);
        const g = ctx.createGain();
        g.gain.setValueAtTime(1e-4, t);
        g.gain.linearRampToValueAtTime(G, t + a);
        g.gain.exponentialRampToValueAtTime(Math.max(1e-5, G * Math.exp(-e)), t + d);
        let tail = g;                                  // (what the layer's source feeds into: an optional wobble stage comes first)
        if (L.am) {
            const wob = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
            wob.gain.value = 1 - L.am[1] / 2; lg.gain.value = L.am[1] / 2; lfo.frequency.value = L.am[0];
            lfo.connect(lg); lg.connect(wob.gain); wob.connect(g); lfo.start(t); lfo.stop(t + d + 0.03);
            tail = wob;
        }
        g.connect(out);
        const sweep = (param, f0, f1) => { param.setValueAtTime(f0, t); if (f1 !== f0) param.exponentialRampToValueAtTime(f1, t + d); };
        if (L.t === 'o') {
            const o = ctx.createOscillator(); o.type = WAVE[L.w] || 'sine';
            sweep(o.frequency, L.f[0] * pitch, L.f[1] * pitch);
            if (L.fm) {
                const m = ctx.createOscillator(), mg = ctx.createGain();
                sweep(m.frequency, L.f[0] * pitch * L.fm[0], L.f[1] * pitch * L.fm[0]);
                mg.gain.value = L.fm[1] * pitch;
                m.connect(mg); mg.connect(o.frequency);
                m.start(t); m.stop(t + d + 0.03);
            }
            if (L.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = L.lp; f.Q.value = 0.7; o.connect(f); f.connect(tail); } else o.connect(tail);
            o.start(t); o.stop(t + d + 0.03);
        } else {
            const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
            const f = ctx.createBiquadFilter(); f.type = KIND[L.k] || 'bandpass'; f.Q.value = L.q === undefined ? 1 : L.q;
            sweep(f.frequency, L.f[0] * pitch, L.f[1] * pitch);
            s.connect(f); f.connect(tail);
            s.start(t, Math.random() * 1.5); s.stop(t + d + 0.03);
        }
    }
    function play(name, o = {}) {
        const RC = SFX_RECIPES[name];
        if (!RC) return;
        const now = clock(), key = name + (o.k || '');
        if (now - (last[key] || -9) < (o.gap === undefined ? GAP : o.gap)) return;
        last[key] = now;
        const vol = o.vol === undefined ? 1 : o.vol, pitch = o.pitch || 1;
        if (api.rec) { api.rec.push({ k: 'p', n: name, t: now, v: vol, p: pitch, pan: panOf(o.x) }); return; }
        if (!enabled) return;
        if (!ctx) init();
        if (ctx.state === 'suspended') ctx.resume();
        const bus = ctx.createGain();                  // every layer of this sound: one dry path (panned) and one send to the room
        let out = master;
        if (ctx.createStereoPanner && o.x !== undefined) { const p = ctx.createStereoPanner(); p.pan.value = panOf(o.x); p.connect(master); out = p; }
        bus.connect(out);
        if (RC.rv > 0) { const send = ctx.createGain(); send.gain.value = RC.rv; bus.connect(send); send.connect(rev); }
        for (const L of RC.L) layer(L, ctx.currentTime + 0.005, vol, pitch, bus);
    }
    // ---- charge-up loops: tension noise that rises with the charge level ----
    function loop(key, name, level, x) {
        const D = SFX_LOOPS[name];
        if (!D) return;
        level = clamp(level, 0, 1);
        if (api.rec) { api.rec.push({ k: 'l', key, n: name, t: clock(), lv: level }); loops[key] = true; return; }
        if (!enabled) return;
        if (!ctx) init();
        let Lp = loops[key];
        if (!Lp) {
            const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
            const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = D.q;
            const wob = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
            lfo.type = 'sine'; lg.gain.value = D.am[2] / 2; wob.gain.value = 1 - D.am[2] / 2; g.gain.value = 0;
            lfo.connect(lg); lg.connect(wob.gain); s.connect(f); f.connect(wob); wob.connect(g); g.connect(master);
            let sub = null, sg = null;
            if (D.sub) { sub = ctx.createOscillator(); sg = ctx.createGain(); sg.gain.value = 0; sub.connect(sg); sg.connect(master); sub.start(); }
            s.start(0, Math.random()); lfo.start();
            Lp = loops[key] = { s, f, g, lfo, sub, sg, D };
        }
        const now = ctx.currentTime, f = D.n[0] * Math.pow(D.n[1] / D.n[0], level), amt = 0.3 + 0.7 * level;
        Lp.f.frequency.setTargetAtTime(f, now, 0.04);
        Lp.lfo.frequency.setTargetAtTime(D.am[0] + (D.am[1] - D.am[0]) * level, now, 0.05);
        Lp.g.gain.setTargetAtTime(D.g * amt * 2.2, now, 0.04);
        if (Lp.sub) { Lp.sub.frequency.setTargetAtTime(D.sub[0] + (D.sub[1] - D.sub[0]) * level, now, 0.05); Lp.sg.gain.setTargetAtTime(D.sub[2] * amt, now, 0.05); }
    }
    function stopLoop(key) {
        const Lp = loops[key];
        if (!Lp) return;
        delete loops[key];
        if (api.rec) { api.rec.push({ k: 's', key, t: clock() }); return; }
        const now = ctx.currentTime;
        Lp.g.gain.setTargetAtTime(0, now, 0.03);
        if (Lp.sg) Lp.sg.gain.setTargetAtTime(0, now, 0.03);
        for (const n of [Lp.s, Lp.lfo, Lp.sub]) if (n) n.stop(now + 0.2);
    }
    function toggle() {
        enabled = !enabled;
        try { localStorage.setItem('wdb-sfx', enabled ? '1' : '0'); } catch (e) {}
        if (!enabled) for (const k of Object.keys(loops)) stopLoop(k);
        label();
        if (enabled) play('menu_select');
    }
    function label() { const b = document.getElementById('sfx'); if (b) { b.textContent = '♫ SFX: ' + (enabled ? 'On' : 'Off'); b.classList.toggle('on', enabled); } }

    // ---- what the game's own events turn into ----
    const clampHard = (v, lo, hi) => clamp((v - lo) / (hi - lo), 0, 1);
    function hit(c, kind, speed) { // events.onHit: a player / the death ball / a decoy struck a surface at `speed`: kind 'floor' | 'ceiling' | 'wall' | 'veil'
        const isP = typeof Player !== 'undefined' && c instanceof Player, k = clampHard(speed, 110, 1300);
        if (k <= 0) return;
        const body = isP ? 1 : c === ball ? 0.8 : 0.9, o = { x: c.x, k: (isP ? 'p' + c.id : c === ball ? 'b' : 'd') + kind, vol: (0.25 + 0.75 * k) * (isP || c === ball ? 1 : 0.6), pitch: body * (1.15 - 0.3 * k) };
        play(kind, o);
    }
    function impact(p, x, v) { play('bonk', { x, k: 'p' + p.id, vol: 0.3 + 0.7 * clampHard(v, 80, 1200), pitch: 1.1 - 0.3 * clampHard(v, 80, 1200) }); }
    function batHit(p, b, x, k) { play('bat_hit', { x, vol: 0.5 + 0.5 * k, pitch: 1.1 - 0.25 * k }); }
    function parry(x) { play('parry', { x, gap: 0.1 }); }
    function point(team, why) {
        const over = typeof goalOf === 'function' && score[team] >= goalOf(team);
        if (typeof campaignOn === 'function' && campaignOn() && team === 1 && over) return play('lose');
        if (over) return play('win', { gap: 0 });
        if (why === 'scores!') play('goal', { gap: 0 });
    }

    // ---- the watcher: state changes -> sounds ----
    const CHARGES = { // cast type -> loop name and how to read its level (0..1)
        arrow: ['charge_arrow', c => c.charge],
        marionette: ['charge_marionette', c => (typeof MARIONETTE_CHARGE_T !== 'undefined' ? c.held / MARIONETTE_CHARGE_T : c.held)],
        bat: ['charge_bat', c => (c.charging ? c.charge : -1)],
        katana: ['charge_katana', c => c.held / KATANA_FULL_T],
        barbwire: ['charge_barbwire', c => c.held / (typeof BARBWIRE_MAX_T !== 'undefined' ? BARBWIRE_MAX_T : 2)],
    };
    const st = new Map();
    let prev = { banner: 0, zap: 0, pickCur: '', pickReady: '' };
    const seen = new WeakSet();
    function watch() {
        if (!enabled && !api.rec) return;
        if (typeof players === 'undefined' || !players.length) return;
        const frozenW = (typeof pause !== 'undefined' && pause > 0) || (typeof swapBanner !== 'undefined' && swapBanner > 0);
        for (const p of players) {
            let s = st.get(p.id);
            if (!s) st.set(p.id, s = { alive: p.alive, cd: { ...p.cd }, awake: p.awakeT || 0, counter: p.counterFx || 0, onBall: !!p.onBall, loops: new Set(), ready: new Set() });
            const x = p.x;
            if (s.alive && !p.alive) play('die', { x, vol: 0.9 });
            s.alive = p.alive;
            if (!s.onBall && p.onBall) play('grab', { x, k: 'p' + p.id, vol: 0.5 });
            s.onBall = !!p.onBall;
            const hy = (p.hyperT || 0) > 0, hl = !hy && (p.hyperLiteT || 0) > 0, xe = (p.xericT || 0) > 0;   // the auras: weighted hyper, grapple hyper (the weaker one), xeric
            if (hy && !s.hy) play('hyper', { x, k: 'p' + p.id, gap: 0.7 });
            else if (hl && !s.hl && !s.hy) play('hyper_lite', { x, k: 'p' + p.id, gap: 0.7 });
            if (xe && !s.xe) play('xeric', { x, k: 'p' + p.id, gap: 0.9 });
            s.hy = hy; s.hl = hl || hy; s.xe = xe;
            if ((p.counterFx || 0) > s.counter + 0.01) play('counter_catch', { x });
            s.counter = p.counterFx || 0;
            // casts: charge loops, and the sounds that go with a cast appearing
            const now = new Set();
            let katFull = false, katWait = false;
            for (const c of p.casts || []) {
                if (c.type === 'katanaS') { katWait = true; if (!seen.has(c)) { seen.add(c); katFull = true; play('katana_wait', { x }); } }
                if (c.type === 'barbwire' && !seen.has(c)) { seen.add(c); play('sp_barbwire', { x, k: 'p' + p.id, gap: 0.8 }); }
                const ch = CHARGES[c.type];
                if (!ch) continue;
                const lv = ch[1](c);
                if (lv < 0) continue;
                const key = p.id + ':' + c.type;
                now.add(key);
                loop(key, ch[0], lv, x);
                if (lv >= 0.999 && !s.ready.has(key)) { s.ready.add(key); play('charge_ready', { x, k: key }); }
            }
            const live = p.alive && !frozenW; // the aura loops (hyper static, xeric drone) run while their aura timer is on, and not while the world is frozen
            for (const [key, name, on, lv = 0.5] of [[p.id + ':swap', 'aim_swap', !!p.scast], [p.id + ':portal', 'aim_portal', !!p.pcast],
                    [p.id + ':xeric', 'drone_xeric', xe && live, 1], [p.id + ':hyper', 'static_hyper', hy && live, 1], [p.id + ':hyperlite', 'static_hyper_lite', hl && live, 1]])
                if (on) { now.add(key); loop(key, name, lv, x); }
            for (const key of [...s.loops]) if (!now.has(key)) { stopLoop(key); s.ready.delete(key); }
            s.loops = now;
            if (s.katWait && !katWait) { play('sp_katana_full', { x, gap: 0 }); s.katDone = clock(); } // the full-charge cut lands when its waiting cast ends
            s.katWait = katWait;
            // activations: a cooldown that jumps up = the special was just used
            const ids = p.slots().map(q => q[1]);
            for (const id of ids) {
                const c = p.cd[id] || 0, before = s.cd[id] || 0;
                if (id === 'awakened') { if ((p.awakeT || 0) > 0 && s.awake <= 0) play('sp_awakened', { x }); }
                else if (id === 'thorns') { if ((p.thornT || 0) > 0 && !(s.thorn > 0)) play('sp_thorns', { x }); } // (its cooldown starts when the spikes go, so the sound follows the spikes coming out)
                else if (c > before + 0.4) {
                    if (id === 'katana') { if (!(katFull || katWait || s.katWait || clock() - (s.katDone || -9) < 1.5)) play('sp_katana', { x }); }
                    else play('sp_' + id, { x, k: 'p' + p.id, gap: id === 'barbwire' ? 0.8 : undefined }); // (the barbwire also sounds when it goes out; the gap stops the second one)
                }
            }
            s.awake = p.awakeT || 0;
            s.thorn = p.thornT || 0;
                    s.cd = { ...p.cd };
        }
        if (typeof ball !== 'undefined') { if ((ball.zapFx || 0) > prev.zap + 0.01) play('counter_shot', { x: ball.x }); prev.zap = ball.zapFx || 0; }
        if (typeof ball !== 'undefined') { // SWERVE fan: whirs for as long as the ball's spin boost lasts (wBoost 1 -> 0 over ~5 s), spinning down as it fades; silent while the world is frozen (point pause, side-change banner)
            const wb = ball.wBoost || 0, frozen = (typeof pause !== 'undefined' && pause > 0) || (typeof swapBanner !== 'undefined' && swapBanner > 0);
            if (wb > 0.02 && !frozen) loop('ball:swerve', 'whir_swerve', wb, ball.x); else if (loops['ball:swerve']) stopLoop('ball:swerve');
        }
        if (typeof swapBanner !== 'undefined') { if (swapBanner > 0 && prev.banner <= 0) play('sideswap', { gap: 0 }); prev.banner = swapBanner; }
        if (typeof pick !== 'undefined' && pick.on) {
            const cur = pick.cur.join(','), rd = pick.ready.join(',');
            if (prev.pickCur && cur !== prev.pickCur) play('menu_move');
            if (prev.pickReady && rd !== prev.pickReady && pick.ready.filter(Boolean).length > prev.pickReady.split(',').filter(v => v === 'true').length) play('menu_select');
            prev.pickCur = cur; prev.pickReady = rd;
        } else { prev.pickCur = ''; prev.pickReady = ''; }
    }
    function reset() { st.clear(); for (const k of Object.keys(loops)) stopLoop(k); }

    // ---- menus (the DOM ones): moving focus between items ticks, pressing one selects ----
    if (typeof document !== 'undefined') {
        document.addEventListener('focusin', e => { const el = e.target; if (el && el.closest && el.closest('#menu, #gdlg, .overlay') && /^(BUTTON|INPUT|SELECT|A)$/.test(el.tagName)) play('menu_move', { gap: 0.05 }); }, true);
        document.addEventListener('click', e => { const el = e.target && e.target.closest ? e.target.closest('button') : null; if (el && el.closest('#menu, #gdlg, .overlay')) play(el.classList.contains('x') || el.id === 'menuclose' ? 'menu_back' : 'menu_select'); }, true);
        const first = () => { if (enabled && !ctx) init(); };
        window.addEventListener('keydown', first); window.addEventListener('pointerdown', first);
        window.addEventListener('keydown', e => { if (!e.repeat && (e.key === 'n' || e.key === 'N') && !/^(INPUT|TEXTAREA)$/.test((e.target || {}).tagName || '')) toggle(); });
        const btn = document.getElementById('sfx');
        if (btn) btn.addEventListener('click', e => { e.stopPropagation(); toggle(); const c = document.getElementById('c'); if (c) c.focus(); });
        document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (enabled) ctx.resume(); });
        label();
    }
    const api = { play, loop, stopLoop, toggle, hit, impact, batHit, parry, point, watch, reset, rec: null, clock: null, get enabled() { return enabled; } };
    return api;
})();
const sfxWatch = () => Sfx.watch();
