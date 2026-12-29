"""Reinforcement learning (PPO): the network learns from winning and losing points.

Run from the project root:        python train.py
Stop at any time with Ctrl+C; run it again to carry on where it stopped. Needs only numpy.
Movement course, stage 1:   python train.py --task move
Stage 2 (spots in the air): python train.py --task air --start research/nn/rl/move1/iter00160.json
Stage 3 (grab the ball):    python train.py --task grab --start research/nn/rl/air1/best.json
Stage 4 (stay alive):       python train.py --task hold --start research/nn/rl/grab1/best.json
Shots (a rule works the grapple; the network learns to get into position):
                            python train.py --task under     then   --task over --start research/nn/rl/under1/best.json
Stage 5 (hit a target):     python train.py --task swing --run swing4 --start research/nn/rl/hold1/best.json
                            (the target starts large and shrinks to a real player as the network improves)
Options: --run NAME  --start imitation-epoch30 (or the path of a saved .json, or "none" for a blank network)  --hours 8
"""
import argparse, json, os, subprocess, time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('--task', choices=['match', 'move', 'air', 'grab', 'hold', 'swing', 'under', 'over'], default='match')
ap.add_argument('--run')
ap.add_argument('--start')
ap.add_argument('--hours', type=float, default=1e9)
ap.add_argument('--workers', type=int, default=max(1, min(10, (os.cpu_count() or 2) - 2)))
ap.add_argument('--games', type=int, default=8, help='matches per worker')
ap.add_argument('--steps', type=int, default=256, help='decisions per match between updates')
a = ap.parse_args()
moving = a.task != 'match'
rate = a.task in ('grab', 'hold', 'swing', 'under', 'over')                   # the score is the share of attempts that succeed
a.run = a.run or (a.task + '1' if moving else 'rl2')
a.start = a.start or {'move': 'none', 'under': 'none', 'over': 'none', 'match': 'imitation-epoch30'}.get(a.task)
if not a.start and not (Path('research/nn/rl') / a.run / 'latest.npz').exists():
    raise SystemExit('This stage builds on the one before: add --start with the best.json from that stage.')
OBS, KEYS, WIDTH = 44, 8, 48
shot = a.task in ('under', 'over')
MINE = np.array([1, 1, 1, 1, 0, 1, 0, 0] if shot else [1] * 8, np.float32)   # shots: a rule works the grapple, so that key is not learned
LEVELS = [0, 1, 3, 5, 7, 10]                    # match: the plain AI's difficulty; 0 = an opponent that stands still
if a.task == 'swing':
    LEVELS = [150, 110, 80, 55, 32]              # swing: how near the ball must get; 32 is a real hit
if a.task in ('under', 'over'):
    LEVELS = [25, 60, 100, 150]                  # shots: how far the starting position may stray from a good one, in percent
if a.task == 'hold':
    LEVELS = [6, 12, 24, 48]                     # hold: tenths-of-120-frames to hang on, i.e. 0.5, 1, 2 and 4 seconds
RUN = Path('research/nn/rl') / a.run
RUN.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(1)

def journal(text):
    with open('research/journal.md', 'a', encoding='utf-8') as f:
        f.write(f'- {datetime.now(timezone.utc).isoformat()}  {text}\n')

def blank(out, scale):
    sizes, p = [OBS, 128, 128, out], []
    for i, (m, n) in enumerate(zip(sizes, sizes[1:])):
        p += [(rng.standard_normal((m, n)) * np.sqrt(2 / m) * (scale if i == 2 else 1)).astype(np.float32), np.zeros(n, np.float32)]
    return p

def forward(p, x):
    h1 = np.maximum(x @ p[0] + p[1], 0)
    h2 = np.maximum(h1 @ p[2] + p[3], 0)
    return h1, h2, h2 @ p[4] + p[5]

def backward(p, x, h1, h2, d3):
    d2 = (d3 @ p[4].T) * (h2 > 0)
    d1 = (d2 @ p[2].T) * (h1 > 0)
    return [x.T @ d1, d1.sum(0), h1.T @ d2, d2.sum(0), h2.T @ d3, d3.sum(0)]

sigmoid = lambda z: 1 / (1 + np.exp(-np.clip(z, -6, 6)))
log_prob = lambda pr, act: ((act * np.log(pr) + (1 - act) * np.log(1 - pr)) * MINE).sum(-1)

state = RUN / 'latest.npz'
if state.exists():
    z = np.load(state)
    policy, value = [z[f'p{i}'] for i in range(6)], [z[f'v{i}'] for i in range(6)]
    mom = [z[f'm{i}'] for i in range(12)]
    var = [z[f's{i}'] for i in range(12)]
    iteration, updates, level_i, decisions, hours = int(z['iteration']), int(z['updates']), int(z['level']), int(z['decisions']), float(z['hours'])
    print(f'continuing {a.run} from update round {iteration}')
else:
    policy, value = blank(KEYS, 0.01), blank(1, 0.1)
    if a.start != 'none':
        saved = Path(a.start) if a.start.endswith('.json') else Path(f'research/nn/models/{a.start}.json')
        model = json.loads(saved.read_text())
        policy = [np.array(layer[k], np.float32) for layer in model['layers'] for k in ('w', 'b')]
    mom = [np.zeros_like(x) for x in policy + value]
    var = [np.zeros_like(x) for x in policy + value]
    iteration = updates = level_i = decisions = 0
    hours = 0.0
    journal(f'Reinforcement run {a.run} ({a.task}) started from {a.start}.')

def save_model(name):
    layers = [{'w': policy[i].tolist(), 'b': policy[i + 1].tolist()} for i in (0, 2, 4)]
    (RUN / f'{name}.json').write_text(json.dumps({'layers': layers, 'iteration': iteration, 'decisions': decisions, 'level': LEVELS[level_i]}))

def save_state():
    tmp = RUN / 'latest.tmp.npz'
    np.savez(tmp, best=best, lr_scale=lr_scale, iteration=iteration, updates=updates, level=level_i, decisions=decisions, hours=hours,
             **{f'p{i}': x for i, x in enumerate(policy)}, **{f'v{i}': x for i, x in enumerate(value)},
             **{f'm{i}': x for i, x in enumerate(mom)}, **{f's{i}': x for i, x in enumerate(var)})
    os.replace(tmp, state)

N = a.workers * a.games
games = [subprocess.Popen(['node', 'rl-env.js', str(a.games), str(1000 + w * 1000003 + iteration * 104729), a.task],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) for w in range(a.workers)]

def step(actions):
    for w, g in enumerate(games):
        g.stdin.write(bytes([LEVELS[level_i]]) + actions[w * a.games:(w + 1) * a.games].astype(np.uint8).tobytes())
        g.stdin.flush()
    need, parts = a.games * WIDTH * 4, []
    for g in games:
        data = g.stdout.read(need)
        if len(data) < need:
            raise SystemExit('A game process stopped. The error it printed is above.')
        parts.append(np.frombuffer(data, np.float32).reshape(a.games, WIDTH))
    r = np.concatenate(parts)
    return r[:, :OBS].copy(), r[:, OBS], r[:, OBS + 1], r[:, OBS + 2], r[:, OBS + 3]

obs = step(np.zeros((N, KEYS)))[0]
if iteration == 0:
    save_model('iter00000')
window = max(200, 8 * N) if rate else 200
points, running, finished = np.zeros((N, 2)), deque(maxlen=window), 0
warmup = 10 if iteration == 0 else 0                 # the value estimate learns first, before it may change how the network plays
best, lr_scale = 0.0, 1.0                            # the best result so far, and how big each learning step is
if state.exists() and 'best' in z:
    best, lr_scale = float(z['best']), float(z['lr_scale'])

def go_back_to_best():
    z = np.load(RUN / 'best.npz')
    for arrays, key in ((policy, 'p'), (value, 'v'), (mom, 'm'), (var, 's')):
        for i, x in enumerate(arrays):
            x[...] = z[f'{key}{i}']

def adam(params, grads, offset, lr):
    scale = min(1.0, 0.5 / (np.sqrt(sum(float((g * g).sum()) for g in grads)) + 1e-8))     # no single update may be huge
    for i, (param, g) in enumerate(zip(params, grads), offset):
        g = g * scale
        mom[i] = 0.9 * mom[i] + 0.1 * g
        var[i] = 0.999 * var[i] + 0.001 * g * g
        param -= lr * (mom[i] / (1 - 0.9 ** updates)) / (np.sqrt(var[i] / (1 - 0.999 ** updates)) + 1e-8)
T, GAMMA, LAMBDA = a.steps, 0.998, 0.95
started, at_level = time.time(), 0
try:
    while time.time() - started < a.hours * 3600:
        began = time.time()
        O = np.zeros((T, N, OBS), np.float32); A = np.zeros((T, N, KEYS), np.float32)
        L = np.zeros((T, N), np.float32); V = np.zeros((T, N), np.float32)
        R = np.zeros((T, N), np.float32); D = np.zeros((T, N), np.float32)
        for t in range(T):
            pr = sigmoid(forward(policy, obs)[2])
            act = (rng.random(pr.shape) < pr).astype(np.float32)
            O[t], A[t], L[t], V[t] = obs, act, log_prob(pr, act), forward(value, obs)[2][:, 0]
            obs, R[t], D[t], won, lost = step(act)
            points[:, 0] += won; points[:, 1] += lost
            for i in np.nonzero(D[t])[0]:
                running.append(tuple(points[i])); points[i] = 0; finished += 1; at_level += 1
        adv = np.zeros((T, N), np.float32); last = np.zeros(N, np.float32); nxt = forward(value, obs)[2][:, 0]
        for t in range(T - 1, -1, -1):
            alive = 1 - D[t]
            delta = R[t] + GAMMA * nxt * alive - V[t]
            last = delta + GAMMA * LAMBDA * alive * last
            adv[t], nxt = last, V[t]
        returns = (adv + V).reshape(-1)
        O, A, L, adv = O.reshape(-1, OBS), A.reshape(-1, KEYS), L.reshape(-1), adv.reshape(-1)
        adv = (adv - adv.mean()) / (adv.std() + 1e-6)
        learn, kl = iteration >= warmup, 0.0
        for _ in range(4):
            for batch in np.array_split(rng.permutation(len(O)), max(1, len(O) // 1024)):
                x = O[batch]
                updates += 1
                g1, g2, out = forward(value, x)
                adam(value, backward(value, x, g1, g2, (out[:, 0] - returns[batch])[:, None] / len(batch)), 6, 5e-4 * lr_scale)
                if not learn:
                    continue
                h1, h2, z = forward(policy, x)
                pr = sigmoid(z)
                logratio = log_prob(pr, A[batch]) - L[batch]
                ratio = np.exp(np.clip(logratio, -10, 10))
                kl = float(np.mean(ratio - 1 - logratio))          # how far the network has moved from how it just played
                if kl > 0.03:
                    learn = False                                  # far enough for this round
                    continue
                use = ~(((ratio > 1.2) & (adv[batch] > 0)) | ((ratio < 0.8) & (adv[batch] < 0)))
                d_logit = -(use * adv[batch] * ratio)[:, None] * (A[batch] - pr) * MINE
                d_logit += 0.003 * np.clip(z, -8, 8) * pr * (1 - pr)   # keep a little curiosity
                adam(policy, backward(policy, x, h1, h2, d_logit / len(batch)), 0, 3e-4 * lr_scale)
        if not all(np.isfinite(x).all() for x in policy + value):
            raise SystemExit('The network numbers broke (not finite). Nothing was saved this round.')
        pr = sigmoid(forward(policy, O[:4096])[2])
        curiosity = float(-(pr * np.log(pr) + (1 - pr) * np.log(1 - pr)).sum(-1).mean())
        iteration += 1; decisions += T * N; hours += (time.time() - began) / 3600
        mine, theirs = (sum(p[0] for p in running), sum(p[1] for p in running))
        share = mine / max(1, mine + theirs)
        win = sum(p[0] > p[1] for p in running) / max(1, len(running))
        if moving:
            share = mine / max(1, len(running))           # spots reached per 15 second course
        row = f'{iteration},{decisions},{hours:.3f},{LEVELS[level_i]},{finished},{share:.3f},{win:.3f},{R.sum() / N:.3f}'
        log = RUN / 'log.csv'
        if not log.exists():
            log.write_text('round,decisions,hours,opponent_level,matches_finished,' + ('success_rate' if rate else 'spots_per_course' if moving else 'points_share') + ',win_rate,reward_per_match_slot\n')
        with open(log, 'a') as f:
            f.write(row + '\n')
        result = (f'target size {LEVELS[level_i]:3d} | ' if a.task == 'swing' else f'hold {LEVELS[level_i] / 12:3.1f} s | ' if a.task == 'hold' else f'starts {LEVELS[level_i]:3d}% | ' if a.task in ('under', 'over') else '') + f'attempts succeeded {share:5.1%}' if rate else f'spots reached per course {share:5.2f}' if moving else f'opponent {LEVELS[level_i]:2d} | points share {share:5.1%} | wins {win:5.1%}'
        print(f'round {iteration:5d} | {result} | '
              f'curiosity {curiosity:.2f} | {T * N / (time.time() - began):6.0f} decisions/s | {hours:.2f} h')
        improved = slipped = False
        if len(running) == window:                         # judged on the latest matches, courses or attempts
            if share > best * 1.01:
                best, improved = share, True
            elif (not rate and best > (2 if moving else 0.4) and share < 0.7 * best   # ball stages never reset or stop themselves
                  and (RUN / 'best.npz').exists()):   # a real fall, not an ordinary wobble
                slipped = True
        if slipped:
            go_back_to_best()
            lr_scale *= 0.7
            running.clear()
            journal(f'{a.run}: slipped from {best:.2f} to {share:.2f}; went back to the best version and shrank the learning step.')
            print(f'slipped from {best:.2f}: going back to the best version, with smaller learning steps')
            if lr_scale < 0.1:
                save_model('latest'); save_state()
                print('No more progress to be had. The best version is saved as best.json in ' + str(RUN))
                break
        if a.task in ('match', 'swing', 'hold', 'under', 'over') and level_i < len(LEVELS) - 1 and at_level >= window and len(running) == window and share >= (0.5 if a.task in ('under', 'over') else 0.55 if rate else 0.65):
            level_i += 1; running.clear(); at_level = 0; best = 0.0; improved = False; lr_scale = 1.0
            save_model(f'reached-level{LEVELS[level_i]:02d}')
            journal(f'{a.run}: moved up a level: {LEVELS[level_i]} after {decisions:,} decisions ({hours:.1f} h).')
        if iteration % 20 == 0 or iteration == 1:
            save_model(f'iter{iteration:05d}')
        save_model('latest')
        save_state()
        if improved:
            save_model('best')
            (RUN / 'best.npz').write_bytes(state.read_bytes())
except KeyboardInterrupt:
    print('\nstopped; run the same command to continue')
