# Curl Clash

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Evan-Ed/curl-clash/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Evan-Ed/curl-clash/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

A complete top-down curling game against an AI skip, built for the make.fun
"Make the best curling game" bounty. You throw red, the AI throws yellow:
four stones each, three ends, real curling scoring (only the closest stone's
team scores, one point per stone closer than the opponent's best) and the
hammer passing to the loser of each end.

## Play

Serve the game folder with any static server, or use the bundled one:

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no assets, no network requests — it plays offline in a
desktop browser.

## Controls

- **Mouse move** — aim (dotted line and ghost stone preview the shot)
- **Hold mouse / Space, release** — charge the weight and throw
- **A / D or arrow keys** — set the curl; the stone bends more as it slows
- **Hold S / Shift** — sweep while your stone slides: farther, straighter,
  with a brush trail on the ice
- **R** — restart, **M** — mute

## The AI skip

The AI reads the house like a player: draws to the button, guards a shot
stone, freezes onto yours, or calls a takeout when you sit shot — and a
broadcast-style AI STRATEGY graphic announces every call.

## Presentation

Restrained broadcast presentation: large-scale arena lighting over the ice
(bright centre, blue edge vignette, faint scrape and sweep marks — no
sparkle), granite stones with metal rims, handle posts and elliptical
contact shadows, a compact scoreboard with a three-end scorecard, hammer
marker and highlighted current end — team colours matched to the stones
throughout (coral red for you, gold yellow for the AI) — and overlays
that stay off the ice —
the AI strategy sits in a status strip under the scoreboard and the last-shot
analysis card (shot type, distance to the button in centimetres, rank and
outcome, fine trajectory replay) fades in small once a stone stops. The
aim line is one fine translucent stroke fading to a ghost-stone endpoint,
with a faint straight-line reference showing the curl. All procedural
canvas — still no assets.

## Shot Odds and measurement lines

While you aim or charge, **Shot Odds** runs the throw through the game's
own physics 96 times with small human errors in weight, line and curl —
collisions with the stones already in play included — and paints the
landing cloud on the ice: gold dots count, red dots finish in the house,
grey dots miss. The panel reports the percentage in the house, the
percentage in scoring position and the median distance from the button,
recomputed on a throttle so aiming stays smooth. Once a stone stops,
broadcast measurement lines run from the button to every stone that
currently counts, with a YOU COUNT n / AI COUNTS n tag; the AI strategy strip
only appears on the AI's turn, and the analysis card only after a stone
rests, so each phase of the game owns exactly one graphic. Stones are
speckled granite with a saturated team-colour handle cap and a pale halo
outline, so a red stone never disappears into the red ring.

Rules note: this is the short duel rule set — four stones each, three
ends, closest-stone scoring, hammer to the loser of the end. The
free-guard-zone protection for the first five stones is not modelled;
guards can be taken out at any time.

## Layout

- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output and writes `dossier.json` with the vendored make.fun library
- `vendor/makefun-game.ts` — the kit's library, unchanged
- `game/` — the static game (`index.html` + `src/main.js`, canvas + WebAudio)
- `screenshots/` — real renders of the game (`?shot=start|play|end`)
- `shots.json` — the screenshot scenes

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=pzvq8rt0&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
