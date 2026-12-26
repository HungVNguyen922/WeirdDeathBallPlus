"""Stage 3: teach a small network to press what the champion presses.

Run from the project root, after "node nn.js collect":   python imitate.py
After a practice round, give the new model its own name:  python imitate.py round1
Needs only numpy (pip install numpy).
"""
import json, sys, time
from pathlib import Path
import numpy as np

DATA, MODELS = Path('research/nn/data'), Path('research/nn/models')
info = json.loads((DATA / 'info.json').read_text())
files = [DATA / 'champion.bin', *sorted(DATA.glob('practice-*.bin'))]   # demonstrations plus every practice round
rows = np.concatenate([np.fromfile(f, dtype=np.float32) for f in files]).reshape(-1, info['width'])
name = sys.argv[1] if len(sys.argv) > 1 else 'imitation'
inputs, keys = info['inputs'], info['keys']
held_out = np.isin(rows[:, -1].astype(int) % 10, (3, 6))   # whole matches the network never learns from
train, test = rows[~held_out], rows[held_out]
X, Y, TX, TY = train[:, :inputs], train[:, inputs:-1], test[:, :inputs], test[:, inputs:-1]
rng = np.random.default_rng(1)
sizes = [inputs, 128, 128, len(keys)]
params = []
for a, b in zip(sizes, sizes[1:]):
    params += [(rng.standard_normal((a, b)) * np.sqrt(2 / a)).astype(np.float32), np.zeros(b, np.float32)]
m = [np.zeros_like(p) for p in params]
v = [np.zeros_like(p) for p in params]

def forward(x):
    w1, b1, w2, b2, w3, b3 = params
    h1 = np.maximum(x @ w1 + b1, 0)
    h2 = np.maximum(h1 @ w2 + b2, 0)
    return h1, h2, 1 / (1 + np.exp(-np.clip(h2 @ w3 + b3, -30, 30)))

def report(epoch):
    p = forward(TX)[2]
    loss = float(-np.mean(TY * np.log(p + 1e-7) + (1 - TY) * np.log(1 - p + 1e-7)))
    agree = ((p > 0.5) == (TY > 0.5)).mean(axis=0)
    guess = np.maximum(TY.mean(axis=0), 1 - TY.mean(axis=0))   # always pressing, or never pressing
    return {'epoch': epoch, 'loss': round(loss, 4),
            'agreement': {k: round(float(a), 3) for k, a in zip(keys, agree)},
            'lazy_guess': {k: round(float(a), 3) for k, a in zip(keys, guess)}}

def save(name, history):
    MODELS.mkdir(parents=True, exist_ok=True)
    layers = [{'w': params[i].tolist(), 'b': params[i + 1].tolist()} for i in (0, 2, 4)]
    (MODELS / f'{name}.json').write_text(json.dumps({'layers': layers, 'history': history, 'data': info}))

print(f'{len(X)} moments to learn from, {len(TX)} held back')
history = [report(0)]
save(f'{name}-epoch00', history)                  # the untrained network, for the film
step, started = 0, time.time()
for epoch in range(1, 31):
    for batch in np.array_split(rng.permutation(len(X)), max(1, len(X) // 512)):
        x, y = X[batch], Y[batch]
        h1, h2, p = forward(x)
        d3 = (p - y) / len(x)
        d2 = (d3 @ params[4].T) * (h2 > 0)
        d1 = (d2 @ params[2].T) * (h1 > 0)
        grads = [x.T @ d1, d1.sum(0), h1.T @ d2, d2.sum(0), h2.T @ d3, d3.sum(0)]
        step += 1
        for i, g in enumerate(grads):               # Adam
            m[i] = 0.9 * m[i] + 0.1 * g
            v[i] = 0.999 * v[i] + 0.001 * g * g
            params[i] -= 0.001 * (m[i] / (1 - 0.9 ** step)) / (np.sqrt(v[i] / (1 - 0.999 ** step)) + 1e-8)
    history.append(report(epoch))
    print(f"epoch {epoch:2d}  loss {history[-1]['loss']:.4f}  ({time.time() - started:.0f}s)")
    if epoch in (1, 3, 10, 30):
        save(f'{name}-epoch{epoch:02d}', history)
print('agreement with the champion on held-back matches:', history[-1]['agreement'])
print('what a lazy guess would score:               ', history[-1]['lazy_guess'])
