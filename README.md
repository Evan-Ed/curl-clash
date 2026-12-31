# Curl Clash — Frostline Championship

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Evan-Ed/curl-clash/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Evan-Ed/curl-clash/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

Six rival skips. Six sheets of ice. One Frostline trophy.

**Curl Clash — Frostline Championship** is a complete top-down curling game
built for the make.fun "Make the best curling game" bounty. You climb a
championship ladder of six named rival skips, each defending a home venue on
its own ice, in 60-second duels: four stones each, three ends, real curling
scoring (only the closest stone's team scores, one point per stone closer
than the opponent's best) and the hammer passing to the loser of each end.
Beat a rival to unlock the next sheet; progress persists in `localStorage`,
fully offline.

## The ladder

| # | Rival | Style | Rating | Venue | Ice | Friction | Curl |
|---|-------|-------|--------|-------|-----|----------|------|
| 1 | Pippa Lane, The Metronome | Draw specialist | 62 | Milltown Curling Club | Club | x1.00 | x1.00 |
| 2 | Bruno Kovac, The Wrecker | Takeout artist | 71 | Ironworks Arena | Heavy | x1.18 | x0.80 |
| 3 | Sanna Lindqvist, The Architect | Guard and freeze | 78 | Lakeside Arena | Curly | x0.94 | x1.45 |
| 4 | Marcus Reid, The Hammer Hunter | Aggressive closer | 84 | Capital Ice Hall | Fast | x0.84 | x0.90 |
| 5 | Yuki Tanaka, The Surgeon | Precision freeze | 90 | Harbourfront Arena | Keen | x0.78 | x1.25 |
| 6 | Ingrid Halvorsen, Frostline Champion | Complete skip | 96 | Frostline Arena | Championship | x0.86 | x1.35 |

Ice is physics, not paint: friction scales the deceleration and curl scales
the lateral bend, so the identical throw travels and bends differently in
every match — weight and line must be relearned on each sheet, and the
conditions are quantified on the ladder cards, the boards and the broadcast
ice chip. Rivals play their styles through tactic weights (how eagerly they
call takeouts, guards and freezes) and an error scale that tightens from
x1.15 for the opener to x0.48 for the champion. Every call is announced in a
broadcast strategy strip naming the rival.

## Play

Serve the game folder with any static server, or use the bundled one:

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no assets, no network requests — it plays offline in a
desktop browser.

## Controls

- **Ladder** — arrow keys select a rival, **Enter** or click starts the duel
- **Mouse move** — aim (trajectory line and ghost stone preview the shot)
- **Hold mouse / Space, release** — charge the weight and throw
- **A / D or arrow keys** — set the curl; the stone bends more as it slows
- **Hold S / Shift** — sweep while your stone slides: farther, straighter,
  with a brush trail on the ice and your sweeper working beside it
- **R** — rematch, **L** — back to the ladder, **M** — mute

## Shot Odds and measurement lines

While you aim or charge, **Shot Odds** runs the throw through the game's own
physics 96 times with human error in weight, line and curl — collisions with
the stones already in play included — and paints the landing cloud on the
ice: gold dots count, red dots finish in the house, grey dots miss, with
in-house and scoring percentages and the median distance from the button.
Once a stone stops, broadcast measurement lines run from the button to every
stone that currently counts, a Shot Analysis card grades the last throw
(type, centimetres from the button, rank, outcome, trajectory replay), and
the rival's strategy strip appears only on their turn — each phase of the
duel owns exactly one graphic.

## Presentation

A quiet championship arena in one ink-navy family: desaturated crowd
terraces wrapping the sheet, hairline sponsor boards carrying the venue, ice
and duel format, liquid sheen bands and flow lines poured into the ice, a
centre-ice Frostline logo and champagne gold as the single neutral accent —
serif display type over the broadcast furniture, with the house kept clean so
stones always read. Flat-silhouette athletes in deep team kit throw from the
hack, sweep beside the sliding stone and skip from beyond the house, pointing
the line. Granite stones with polished metal rims, handle posts, speckle and
elliptical contact shadows; a glass broadcast scoreboard with serif numerals,
the rival's name, a three-end scorecard, hammer marker and stones-left pips —
team colours matched to the stones throughout (coral red for you, amber for
the rival). Panels spring-settle, screens fade, pressed keys travel. All
procedural canvas and WebAudio — still no assets.

Rules note: this is the short duel rule set — four stones each, three ends,
closest-stone scoring, hammer to the loser of the end. The free-guard-zone
protection for the first five stones is not modelled; guards can be taken
out at any time.

## Layout

- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to the
  output and writes `dossier.json` with the vendored make.fun library
- `vendor/makefun-game.ts` — the kit's library, unchanged
- `game/` — the static game (`index.html` + `src/main.js`, canvas + WebAudio)
- `screenshots/` — real renders of the game
  (`?shot=cover|ladder|odds|champion`)
- `shots.json` — the screenshot scenes

## License

MIT — see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=pzvq8rt0&utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
