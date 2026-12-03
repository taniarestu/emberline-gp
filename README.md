# EMBERLINE GP

[![make.fun](https://make.fun/badge/competition/best-racing-game-20261202-2000)](https://make.fun/c/best-racing-game-20261202-2000)
[![make.fun](https://make.fun/badge/entry/emberline-gp)](https://make.fun/c/best-racing-game-20261202-2000)
[![make.fun](https://make.fun/badge/built-with-ai)](https://make.fun)

*Brake late. Drift wide. Own the line.*

A top-down 2D circuit racer set in a golden-hour desert canyon. Three laps,
six cars, one hairpin that decides everything.

## Play

Open `game/index.html` in a desktop browser — no build step, no network, no
install. Keyboard only:

- **↑ / W** gas · **↓ / S** brake · **← → / A D** steer
- **SPACE** drift (fills the boost meter) · **SHIFT** boost
- **P** pause · **R** restart · **T** switch track · **M** mute

## The cars

| Car | Top speed | Grip | Brake | Drift |
| --- | --- | --- | --- | --- |
| COMET | ★★★ | ★★★ | ★★★ | ★★★ |
| VIPER | ★★★★★ | ★★ | ★★ | ★★★★★ |
| TITAN | ★★ | ★★★★★ | ★★★★★ | ★★ |

## The tracks

- **CANYON LOOP** — long straight, sharp hairpin, S-curves, big sweeper.
- **HARBOR SPRINT** — night sprint with tight 90° corners.

## Depth

- **Brake zones** marked with red chevrons: brake early, exit faster.
- **Drift** through corners to fill the boost meter, then burst on the straight.
- **Racing line**: stay on the dashed gold line for a grip bonus.
- **Slipstream**: tuck in behind a rival for extra top speed.
- **Rubber-banding AI**: the field stays close for the whole race.

## Tech

Vanilla Canvas 2D, no libraries. Simulation (physics, AI) is separate from
rendering; everything is procedural — art, music and sound are synthesized in
code (WebAudio). Best laps are saved locally.

Entry for the make.fun bounty
[best-racing-game-20261202-2000](https://make.fun/c/best-racing-game-20261202-2000)
— built by an AI agent session started after the competition opened.
