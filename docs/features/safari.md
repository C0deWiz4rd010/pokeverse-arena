# Safari Expedition

Walk through one of eight regions, fill a backpack with wild Pokémon and bring it to camp before something scares you.
Every catch in the backpack raises what is at stake; at camp it is safe.

Route: `/safari`. Rules, numbers and reasons: [safari-contract.md](../safari-contract.md). This page describes what is
built.

## What it does

- **Start.** Eight regions as tiles (Kanto to Galar; Paldea has no encounter data and is not shown), with a mark for those
  that open offline. An open expedition stands above them with `Resume`. Below: the rules in three lines and the record
  (stars, most points, expeditions).
- **Camp.** Three areas of the region to choose from, each with its ways (on foot, rod, surf) and the three most common
  species of the chosen way with their points. Choosing is free. Here the expedition can also be ended.
- **Trail.** Each step brings a Pokémon and makes the next step riskier. Four buttons in fixed places: throw a ball, put out
  bait, go on, go to camp. The last 5 steps or 4 balls are announced as the final stretch.
- **Scare.** It empties the backpack, costs two more steps and leads back to camp.
- **Result.** Points, up to three stars (400, 650, 850), best catch, what was lost and the catches by area, with a mark for
  those new in the Safari book.
- **Play page.** A card under "All modes", and a row under "Continue" while an expedition is open.

Not built yet: the daily run with coins and the diary entry of a finished run (E2-4a); ranks, equipment, the page of the
Safari book and achievements (E2-4b). The progress they need is saved already, so nothing earned now is lost.

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/game/modes/safari/` | The rules without Angular: areas, encounters, risk, points, `reduce`, validation of a saved run, progress (`meta.ts`). |
| `src/app/core/api/safari-data.ts` | Loads and checks one region; `isKept` asks whether it opens offline. |
| `public/data/safari/*.json` | One file per region, built by `tools/gen-safari.mjs`. |
| `src/app/features/safari/safari.ts` | Page: screens, focus, live region, questions, keys and gamepad. |
| `src/app/features/safari/safari.service.ts` | Data, the shared course of a run (`core/modes/run-course.ts`), stars, book and collection. |
| `src/app/features/safari/start.ts`, `camp.ts`, `trail.ts`, `result.ts` | One component per screen. |
| `src/app/features/safari/safari-words.ts` | The sentences for the picture and the screen reader. |
| `src/app/features/play/mode-cards.ts`, `mode-status.ts` | Card and "Continue" row on the Play page (`safariResume`). |
| `tools/safari-states.mjs` | Plays a short expedition for the browser checks. |

## How it works

- **Every press is saved before anything is shown**, also before the ball wobbles. All luck hangs on the seed and the number
  of the step, so a reload repeats the result and never rolls again.
- **One save slot.** Starting while an expedition is open asks first. The old one then counts for nothing, but what was at
  camp stays in the collection and the book.
- **Recorded once.** `modes:safari:meta` keeps the seed of the last recorded run, and a Web Lock keeps two tabs apart. Keys:
  [storage.md](../storage.md). Export, import, save capsules and reset include them like every `pv:` key.
- **Catches** go to the living dex and to the week task "Catch Pokémon" as soon as they are safe.
- **The Play page reads the save with `peekSafari`** and never loads region data or the page. Steps left and safe points are
  shown behind their words, so the line needs no plural forms.
- **Offline.** The page itself and `traits.json` are precached; a region is kept after its first use. A missing region says so
  and starts nothing.

## Accessibility & mobile

- The trail fits on 320 × 640 without scrolling.
- One polite live region says one full sentence per press. Buttons that do nothing now keep the focus and say why.
- After a step to a Pokémon the focus is on the ball button and stays there, so repeated presses never walk away from it.
- Keys: `1` ball, `2` bait, `3` go on, `4` next way, `L` camp; they can be switched off in the settings. Gamepad: A presses,
  B goes on, X bait, Y camp, D-pad moves.
- With reduced motion the ball does not wobble. Unrest is a number, a bar and a word, never colour alone.

## Tests

- `src/app/game/modes/safari/*.spec.ts`: rules, saving and loading after every action; `sim.spec.ts` (in
  `npm run test:cost`) plays 2,000 runs per strategy.
- `src/app/features/play/play.spec.ts`: the card and the "Continue" row.
- `src/app/app.routes.spec.ts`, `src/app/core/pages/app-pages.spec.ts`: route, navigation, search words and German titles.
- `tools/e2e-flows.mjs`: five steps, a throw, a camp, a reload and the end. `tools/e2e-axe.mjs` and `tools/i18n-scan.mjs` look
  at every screen of the same walk, `tools/e2e-offline.mjs` opens the page without a network.

Good to know when changing it:

- A run starts at camp; `Set off` leads to the trail. At camp the gamepad sets off with Y, and B does nothing.
- A region that cannot be loaded says so on its tile. A run that ended before a reload is the card "Your last expedition".
- `node tools/with-dist.mjs tools/safari-fit.mjs` checks that nothing on the trail is cut or out of sight, in eight states
  and at all sizes. `e2e-flows` runs it too.
