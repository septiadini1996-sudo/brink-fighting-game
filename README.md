# BRINK — Fight on the Edge of the Gorge

[![make.fun](https://make.fun/badge/best-two-player-fighting-game-20261129-1200.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![rank](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/septiadini1996-sudo/brink-fighting-game/rank.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)
[![reward](https://make.fun/badge/best-two-player-fighting-game-20261129-1200/septiadini1996-sudo/brink-fighting-game/reward.svg)](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200)

A two-player fighting game on a narrow stone bridge over a gorge, built for the [make.fun best two-player fighting game bounty](https://make.fun/bounty/best-two-player-fighting-game-20261129-1200).

## The idea: DAMAGE IS LAUNCH

One number rules everything, read four ways:

1. **Health** — HP = 100 − DAMAGE %. KO at 100%.
2. **Launch** — every hit's knockback scales with `(1 + DAMAGE% / 100) ÷ mass`. The more hurt you are, the farther you fly.
3. **Flying numbers** — every blow prints its force (N), the distance it sends you (m), and your new DAMAGE %.
4. **Cause of death** — the result card writes it plainly: `KO AT 100%` or `RING OUT AT 87% — FLEW 5.1 m PAST THE EDGE`.

The bridge is 10 m wide. The edge is always printed in metres — until it isn't, and you fall.

## The game

- **4 original fighters** (54–110 kg), each with its own silhouette, colours, reach and speed: MIRA the dockworker (92 kg), JIN the kite monk (54 kg), BRUNO the welder (110 kg), SABLE the knife dancer (63 kg). Mass enters the launch formula for real, so matchups can be learned.
- **12 moves** — LIGHT / HEAVY / SPECIAL per fighter, each with a printed data table: damage %, force (N), reach (cm), startup and recovery frames. Plus BLOCK, DASH and jump.
- **Feel** — hitstop (3–6 frames, scaled by force), readable blocks (chip damage printed), hit sparks scaled by newtons, screen shake, 6-frame input buffer.
- **Structure** — best-of-3 rounds, 99-second timer (timeout goes to the less-damaged fighter), round pips in the HUD.
- **Modes** — VERSUS (2 players, one keyboard) · SOLO VS CPU (3 labelled difficulties: ROOKIE / RIVAL / MASTER) · TRAINING (live frame data). Season ladder in the menu (win to unlock the night arena + costumes).
- **iPad** — solo mode plays fully on touch: an on-screen pad (◀ ▶ + LIGHT / HEAVY / BLOCK) appears automatically on touch devices.

## Play

Serve `game/` with any static server and open `index.html` — no build step, no network requests, no assets beyond the files in `game/`.

```sh
node serve.ts   # serves game/ at http://localhost:8080
```

- **P1:** A/D move · W jump · S block · F light · G heavy · H special · E dash
- **P2:** ←/→ move · ↑ jump · ↓ block · K light · L heavy · ; special
- Menu: `1` versus · `2` solo · `3` training · `A`/`D` change arena
- Versus screen: `A`/`D` pick P1 · `←`/`→` pick P2 · `Enter` fight
- Result card: `R` rematch · `M` menu

## Screenshots

Deterministic staging: `game/index.html?shot=title|versus|fight|end&seed=N` plays a real match forward from the seed and freezes the frame. The four shots in `screenshots/` were rendered that way from the game's own code.

## Files

| File | Job |
| --- | --- |
| `game/src/config.js` | Tuning numbers, palette, seeded RNG |
| `game/src/fighters.js` | Fighter definitions, move tables, the launch formula |
| `game/src/input.js` | Keyboard + touch controllers, input buffer |
| `game/src/physics.js` | Bodies, gravity, knockback arcs, the edge |
| `game/src/combat.js` | Match state machine, hits, blocks, rounds, timer |
| `game/src/ai.js` | CPU opponent + deterministic shot autopilot |
| `game/src/render.js` | All canvas drawing: menu, versus, fight, result card |
| `game/src/audio.js` | WebAudio synth effects (no audio files) |
| `game/src/shots.js` | Deterministic screenshot staging |
| `game/src/main.js` | App loop, screens, keyboard/mouse/touch wiring |
| `main.ts` | Hands the game in: copies `game/` + `screenshots/`, writes `dossier.json` |

## License

MIT — see [LICENSE](LICENSE).
