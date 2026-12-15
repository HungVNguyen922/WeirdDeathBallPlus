# WDB+ Short Maker

Makes a vertical 1080x1920 "who wins?" video from two AIs playing the game, on your own machine.

## Setup (once)
    pip install pillow numpy playwright
    playwright install chromium
    # ffmpeg must be on PATH

## Use
    python make_short.py --game C:\Users\you\Documents\WeirdDeathBallPlus --music maintheme.mid

| option | meaning |
|---|---|
| `--left` / `--right` | specials for BLUE / RED: 1 or 2 ids, e.g. `dash,swap`; `random` = pick for me (`random,random` = two random specials). Default `random,random` |
| `--win N` | points to win (1-15, default 5) |
| `--continuous` | continuous play |
| `--seed N` | same seed and settings give the same match (default: random). Re-roll the seed for a different match |
| `--count N` | make N videos in a row (seed, seed+1, ...) |
| `--music file.mid` | background music (a small built-in synth plays it; omit for dings only) |
| `--out file.mp4` | output path (default `output/short_<seed>.mp4`) |
| `--max-seconds N` | skip a match that runs longer than this many video seconds (default 75) |

Examples
    python make_short.py --game ... --left arrow --right bat --win 3
    python make_short.py --game ... --left random,random --right random,random --count 10 --music maintheme.mid --continuous

Notes
- The game folder is copied to `work/` for each video and only the copy is edited (points-to-win), so your repo is never touched.
- Random picks come from the game's own AI pool (`AI_SPECIAL_POOL` in `js/game/ai.js`), so new AI-supported specials are picked up automatically. Katana is not in that pool yet (the AI cannot use it), but you can still name any special the game has in `--left/--right`.
- Matches are played at fast-forward during quiet moments and real speed during action. A longer `--win` means a longer video: Shorts must stay under 60 s (3 min on YouTube now), so check the length printed at the end.
- It takes roughly 2-3 minutes per video.
