# Teluk Hujan GP — Monsoon Coast Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Jhoni1098/best-racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Jhoni1098/best-racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down circuit racer on a wet coastal road in the monsoon. 3 laps, 6 cars, one chequered line — and the rain never stops.

> The sea is at the bottom of the screen and the hairpin bites. Brake late on the coast straight, respect the standing water, and save your nitro for the run to the line.

## Play it

```sh
node serve.ts
```

Then open http://localhost:8080 — desktop Chrome, keyboard and mouse, no network, no build step.

- **↑/W** accelerate · **↓/S** brake · **←/→** steer · **SPACE** nitro · **P** pause · click or Enter to start
- **Lap counter** (3 laps, 8 gates a lap — cutting the hairpin buys nothing), **live speed in km/h**, **position P1–P6**, race clock, best/last lap, and a **minimap** with every car on it.
- The **finish line is a chequered band** across the road: cross it after all 8 gates and the lap counts; cross it after lap 3 and the race is over, with a full results table.
- Wet-weather racing: standing-water puddles kill your steering grip and throw up spray, grass runoff caps your speed, and a nitro tank that refills a second a lap.

## How it is built

- `main.ts` (Node 22, standard library only) is the entrypoint: it copies `game/` and `screenshots/` to the output and writes `dossier.json` with the vendored make.fun library.
- `game/` is plain static files: `index.html` plus ES modules under `game/src/` — a Catmull-Rom spline circuit (`track.js`), a velocity-vector car model with per-surface grip (`world.js`), a 5-car AI field with rubber-banding (`world.js`), canvas rendering with a follow camera, rain and spray (`render.js`), and synthesised WebAudio engine sound (`audio.js`).
- `screenshots/` holds 4 real renders of the game's own code, staged deterministically with `?shot=start|play|duel|end&seed=1` (see `shots.json`).
- No libraries, no network requests, no copied art or names: the circuit, the cars and the sounds are all original.

## Gate check

Verified locally: the game loads and plays in desktop Chrome from static files, all four screenshots render from the game's own code at 1280×720, and `main.ts` hands in `game/`, `screenshots/` and a `dossier.json` that passes the kit's caps (max 4 screenshots, each under 256 KiB).

---

<sub>Entered on [make.fun](https://make.fun/?ref=grokoli&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
