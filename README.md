# MIRRORLINE GP

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![Rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Helo13/mirrorline-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![Reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Helo13/mirrorline-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

**Top-down arcade kart racer where a glowing Mirror Gate flips the entire world left-to-right, inverts steering, and mirrors the minimap across 8 karts, 3 laps, 12 item boxes, 4 items, and 2 flips per lap.**

## How to Play

1. Open `game/index.html` directly in any modern browser, or start a local server with:
   ```bash
   node serve.ts
   ```
   and visit `http://localhost:8080`.
2. Click **START RACE** (or press `Enter`). You start **4th** on the grid against 7 named AI rivals (`VEXA`, `KOBALT`, `SOLARA`, `NYX`, `MOSS`, `BRASS`, `CHILL`).
3. Drive through the purple **Mirror Gate** at half-lap distance to flip the circuit left-to-right with inverted steering and a mirrored minimap. Crossing the **Start/Finish** line flips the world back to normal — 2 flips per lap!
4. Grab respawning prismatic item boxes (4 rows of 3 = 12 boxes) for position-weighted power-ups:
   - **BOOST** — High-speed flame surge
   - **SHIELD** — Energy bubble blocking 1 oil hit or incoming SWAP
   - **OIL** — Drop an iridescent slick that spins trailing karts
   - **SWAP** — Trade positions with the kart immediately ahead
5. Drift around corners for blue/purple mini-turbo sparks, stay on the asphalt to avoid grass slowdown, and finish 3 laps first.

## Controls

| Action | Keys |
| :--- | :--- |
| Drive / Brake / Steer | `Arrow Keys` or `WASD` |
| Use Item | `Space` or `Shift` |
| Start / Restart | `Enter` (or click Start / Race Again) |
| Pause / Resume | `P` (or `Esc`) |
| Mute Audio | `M` |

## Screenshot Staging Queries

`game/index.html` supports deterministic scene staging for captures:
- `?shot=cover&seed=1` — Mid-race Mirror Gate flip moment with purple seam & title banner
- `?shot=grid&seed=1` — Starting grid with all 8 karts
- `?shot=items&seed=1` — Close-up over a row of 3 glowing item boxes
- `?shot=finish&seed=1` — Race finish results table
