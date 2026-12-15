"""Background music from a .mid file (small synth, numpy only) + a ding on every point and a fanfare on the win."""
import json, struct, wave
import numpy as np
SR = 44100

def read_midi(path):
    d = open(path, 'rb').read(); fmt, nt, div = struct.unpack('>HHH', d[8:14]); pos = 14
    def vlq(b, p):
        v = 0
        while True:
            c = b[p]; p += 1; v = (v << 7) | (c & 127)
            if not c & 128: return v, p
    tempo = None; notes = []; voice = 0
    for _ in range(nt):
        ln = struct.unpack('>I', d[pos + 4:pos + 8])[0]; b = d[pos + 8:pos + 8 + ln]; pos += 8 + ln
        p = 0; t = 0; rs = 0; on = {}; had = False
        while p < len(b):
            dt, p = vlq(b, p); t += dt; s = b[p]
            if s == 0xFF:
                ty = b[p + 1]; l, p2 = vlq(b, p + 2); data = b[p2:p2 + l]; p = p2 + l
                if ty == 0x51 and tempo is None: tempo = int.from_bytes(data, 'big')   # first tempo event wins (BeepBox writes its own first)
                continue
            if s in (0xF0, 0xF7): l, p = vlq(b, p + 1); p += l; continue
            if s & 0x80: rs = s; p += 1
            ch = rs & 15; k = rs >> 4
            if k in (8, 9):
                n, v = b[p], b[p + 1]; p += 2
                if k == 9 and v > 0: on[(ch, n)] = (t, v)
                elif (ch, n) in on:
                    t0, v0 = on.pop((ch, n)); notes.append((t0, t, n, v0, ch, voice)); had = True
            elif k in (0xC, 0xD): p += 1
            else: p += 2
        if had: voice += 1
    sec = (tempo or 500000) / 1e6 / div
    return [(a * sec, b * sec, n, v, ch, vo) for a, b, n, v, ch, vo in notes]

def render(midi, meta, out_wav, fps=30, dings=True):
    N = len(meta); dur = N / fps + 0.2; n = int(dur * SR); L = np.zeros(n); R = np.zeros(n)
    def add(sig, t, g=1.0, pan=0.0):
        i = int(t * SR); e = min(n, i + len(sig))
        if 0 <= i < n:
            L[i:e] += sig[:e - i] * g * (1 - max(0, pan)); R[i:e] += sig[:e - i] * g * (1 + min(0, pan))
    def tone(f, d, kind, vel=1.0):
        d = max(d, 0.06); m = int((d + 0.12) * SR); t = np.arange(m) / SR; ph = 2 * np.pi * f * t
        s = {'bass': np.sin(ph) + 0.3 * np.sin(2 * ph), 'pluck': np.sin(ph + 1.5 * np.exp(-t * 18) * np.sin(2 * ph)),
             'sq': np.sign(np.sin(ph)) * 0.4 + np.sin(ph) * 0.4,
             'lead': np.sin(ph + 0.8 * np.sin(ph * 2) * np.exp(-t * 6) + 0.002 * np.sin(2 * np.pi * 5.5 * t) * f)}.get(kind, np.sin(ph))
        env = np.minimum(1, t / 0.004) * np.where(t < d, 1.0, np.exp(-(t - d) / 0.03)) * np.exp(-t * (2.2 if kind in ('pluck', 'sq') else 0.8))
        return s * env * vel
    def noise(d, dec, seed):
        t = np.arange(int(d * SR)) / SR; return np.diff(np.random.RandomState(seed).randn(len(t)), prepend=0) * np.exp(-t * dec)
    def kick():
        t = np.arange(int(.25 * SR)) / SR; return np.sin(2 * np.pi * np.cumsum(45 + 120 * np.exp(-t * 30)) / SR) * np.exp(-t * 12)
    hz = lambda m: 440 * 2 ** ((m - 69) / 12)
    voices = [('pluck', .30, -.3), ('lead', .22, .3), ('bass', .40, 0), ('pluck', .18, .2), ('sq', .10, -.4), ('lead', .16, .4)]
    if midi:
        ev = read_midi(midi); loop = max(e[1] for e in ev)
        for r in range(int(np.ceil(dur / loop))):
            for a, b, k, v, ch, vo in ev:
                t = a + r * loop
                if t >= dur: continue
                if ch == 9:
                    if k <= 38: add(kick(), t, .8)
                    elif k <= 42: add(noise(.18, 26, 3) * .6, t, .45)
                    else: add(noise(.06 if k == 55 else .15, 60 if k == 55 else 20, k), t, .14)
                else:
                    kd, g, p = voices[vo % len(voices)]; add(tone(hz(k), b - a, kd, v / 100), t, g, p)
        d1 = int(.23 * SR)
        for X in (L, R): X[d1:] += X[:-d1] * 0.25
    if dings:
        over_f = next((i for i, m in enumerate(meta) if m['over']), N - 1)
        for i in range(1, N):
            if meta[i]['score'] != meta[i - 1]['score'] and i != over_f:
                tt = i / fps; add(tone(880, .4, 'sin'), tt, .22 if midi else .5); add(tone(1318.5, .5, 'sin'), tt + .09, .18 if midi else .4)
        tf = over_f / fps
        for k, f in enumerate([523.25, 659.25, 783.99, 1046.5]): add(tone(f, .7, 'sq'), tf + k * .12, .3)
    m = max(abs(L).max(), abs(R).max()) or 1; L /= m * 1.15; R /= m * 1.15
    fo = int(.8 * SR); L[-fo:] *= np.linspace(1, 0, fo); R[-fo:] *= np.linspace(1, 0, fo)
    pcm = (np.stack([L, R], 1) * 32767).astype('<i2')
    w = wave.open(str(out_wav), 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes()); w.close()
