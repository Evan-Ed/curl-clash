# Curl Clash — Frostline Fracture

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/Evan-Ed/curl-clash/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/Evan-Ed/curl-clash/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Heavy takeouts crack the ice — and slow stones bend on the cracks.**

**12 rival skips · 12 ice conditions · 24 last-stone problems ·
20 achievements · 1 signature rule: Frostline Fracture.**

A complete top-down curling game built for the make.fun "Make the best
curling game" bounty. A heavy takeout shatters the sheet: impact above the
fracture threshold leaves a glowing crack network for the rest of the end,
and any slow stone crossing a crack is deflected sideways by the broken
surface. Fast stones ride over it. Shot Odds simulates the deflection, the
rival skips read the cracks before throwing, and the ice is re-flooded
every end.

You climb a championship ladder of twelve named rival skips — procedurally
painted portraits, distinct styles, tactic weights and error bars — each
defending a home venue on its own ice, in 60-second duels: four stones
each, three ends, real curling scoring and hammer rotation. Beat a rival
to unlock the next sheet. Between duels, solve 24 last-stone problems
(one-stone endgame puzzles with star ratings) and chase 20 achievements
across a persistent career ledger. All progress lives in `localStorage`,
fully offline.

## The ladder: 12 rivals, 12 sheets

| # | Rival | Style | Rating | Venue | Ice | Friction | Curl |
|---|-------|-------|--------|-------|-----|----------|------|
| 1 | Pippa Lane, The Metronome | Draw specialist | 62 | Milltown Curling Club | Club | x1.00 | x1.00 |
| 2 | Felix Marlowe, The Gambler | Trick-shot artist | 67 | Marlowe Curling Parlour | Grainy | x1.08 | x1.10 |
| 3 | Bruno Kovac, The Wrecker | Takeout artist | 71 | Ironworks Arena | Heavy | x1.18 | x0.80 |
| 4 | Rosa Delgado, The Matador | Counter-puncher | 75 | Solana Ice Pavilion | Polished | x0.80 | x1.05 |
| 5 | Sanna Lindqvist, The Architect | Guard and freeze | 78 | Lakeside Arena | Curly | x0.94 | x1.45 |
| 6 | Henrik Voss, The Glacier | Patient blocker | 81 | Northgate Arena | Deep Freeze | x1.12 | x0.95 |
| 7 | Marcus Reid, The Hammer Hunter | Aggressive closer | 84 | Capital Ice Hall | Fast | x0.84 | x0.90 |
| 8 | Priya Nair, The Cartographer | Angle player | 87 | Meridian Ice Hall | Velvet | x0.90 | x1.55 |
| 9 | Yuki Tanaka, The Surgeon | Precision freeze | 90 | Harbourfront Arena | Keen | x0.78 | x1.25 |
| 10 | Callum Fraser, The Highlander | Heavy hitter | 92 | Fraser Granite Arena | Black Ice | x0.72 | x1.15 |
| 11 | Vera Antonova, The Winter Queen | Ice reader | 94 | Antonov Palace Rink | Fractured | x0.88 | x1.28 |
| 12 | Ingrid Halvorsen, Frostline Champion | Complete skip | 96 | Frostline Arena | Championship | x0.86 | x1.35 |

Ice is physics, not paint: friction scales the deceleration and curl scales
the lateral bend, so the identical throw travels and bends differently in
every match. Error scales tighten from x1.15 for the opener to x0.48 for
the champion.

## Modes

| Mode | Content |
|------|---------|
| Championship ladder | 12 rival duels, 3 ends, 4 stones, real scoring |
| Last-stone problems | 24 one-stone endgame puzzles, 3-star ratings |
| Achievements & career | 20 honours, matches/wins/ends/takeouts/fractures ledger |

## Play

Serve the game folder with any static server, or use the bundled one:

```sh
node serve.ts        # then open http://localhost:8080
```

No build step, no assets, no network requests — it plays offline in a
desktop browser.

## Controls

- **Ladder** — arrow keys select a rival, **Enter** or click starts the duel,
  **P** opens the 24 problems, **A** opens achievements and career stats
- **Mouse move** — aim (trajectory line and ghost stone preview the shot,
  fracture deflection included)
- **Hold mouse / Space, release** — charge the weight and throw; guard /
  draw / takeout reference ticks on the meter are computed from the ice
- **A / D or arrow keys** — set the curl; the stone bends more as it slows
- **Hold S / Shift** — sweep while your stone slides
- **R** — rematch / retry problem, **L** — ladder, **M** — mute

## Shot Odds, House Cam and measurement lines

While you aim or charge, **Shot Odds** runs the throw through the game's own
physics 96 times with human error in weight, line and curl — collisions and
fracture deflection included — and paints the landing cloud on the ice.
Counting stones wear gold outlines, a **House Cam** inset magnifies the
button with measurement lines, and once a stone stops a Shot Analysis card
grades the last throw.

## Presentation

A quiet championship arena in one ink-navy family: desaturated crowd
terraces, hairline sponsor boards, liquid sheen bands in the ice, glowing
fracture networks where takeouts have shattered the sheet, champagne gold
as the single neutral accent, serif display type, procedurally painted
rival portraits and flat-silhouette athletes. Granite stones with polished
metal rims; a glass broadcast scoreboard with the rival's portrait and name.
All procedural canvas and WebAudio — still no assets.

Rules note: the short duel rule set — four stones each, three ends,
closest-stone scoring, hammer to the loser of the end. The free-guard-zone
protection is not modelled; guards can be taken out at any time. The
Frostline Fracture rule is this game's own: heavy impacts crack the ice,
slow stones bend on the cracks, the sheet is re-flooded each end.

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
