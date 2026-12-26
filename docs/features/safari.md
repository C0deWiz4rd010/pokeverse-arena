# Safari Expedition

Walk through one of eight regions, fill a backpack with wild Pokémon and bring it to camp before something scares you.
Every catch in the backpack raises what is at stake; at camp it is safe.

Route: `/safari`. Rules, numbers and reasons: [safari-contract.md](../safari-contract.md). This page describes what is
built.

## What it does

- **Daily Safari** (German "Tagessafari", the one name for it everywhere). One scored run a day, the same for everybody: the region follows from the date, always rank 1 without
  equipment. Its card shows region, streak and the time left, then the result. It pays 40 coins and 10 more per star, within
  the daily limit of all modes, which the result page names when it cuts something. Free expeditions pay nothing.
- **Start.** Eight regions as tiles (Kanto to Galar; Paldea has no encounter data and is not shown), with a mark for those
  that open offline. An open expedition stands above them with `Resume`. Below: the rules in short and the record (stars,
  most points, expeditions). What is new comes when it is earned: the book and the way to the next piece of equipment after
  the first expedition, the choice of the rank with the second rank, each piece of equipment with its stars.
- **Rank.** Five ranks for free expeditions: fewer balls, faster unrest, from rank 4 on Pokémon that run away. 2 stars on the
  highest open rank open the next one. The choice is kept; under it stand the balls and the risk it means.
- **Equipment.** Six pieces for 3, 8, 15, 24, 35 and 50 stars in all, each used without a choice. The level is stored in the
  run when it starts. What you have stands above the regions and says what it does when opened; the way to the next piece
  stands in the record.
- **Binoculars.** From 8 stars on a button beside the ways (key `F`). They show who waits on every way at the next step, not
  whether a scare comes. While a Pokémon is there, the button changes between it and the view. Used at the start of the way,
  they show the next step in all three areas once back at camp. Until they were used once, the picture says what they are for.
- **Safari book.** `/safari?book=all` → `?book=kanto` → `?book=kanto&area=285`: regions, their areas (those with a catch
  first), and everybody who lives in one, as a picture or still as a shadow. The start page and the result lead there, and
  its back button really goes back in the history.
- **Camp.** Three areas of the region to choose from, each with its ways (on foot, rod, surf) and the three most common
  species of the chosen way with their points. Choosing is free. Here the expedition can also be ended.
- **Trail.** Each step brings a Pokémon and makes the next step riskier. Four buttons in fixed places: throw a ball, put out
  bait, go on, go to camp. The last 5 steps or 4 balls are announced as the final stretch.
- **Scare.** It empties the backpack, costs two more steps and leads back to camp.
- **Result.** Points, up to three stars (400, 650, 850), a rank or equipment just earned, best catch, what was lost and the
  catches by area, with a mark for those new in the Safari book.
- **Achievements.** 1000 points in one expedition, a complete area, and 10 expeditions with a star and without a scare.
- **Play page.** A "Today" card for the daily run, a card under "All modes", and a row under "Continue" while an
  expedition is open.
- **Diary.** A finished expedition of any kind stands under "Today". It is no task of the week pass; the catches count there.

## Files

| Path                                                                   | Responsibility                                                                                                         |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/app/game/modes/safari/`                                           | The rules without Angular: areas, encounters, risk, points, `reduce`, validation of a saved run, progress (`meta.ts`). |
| `src/app/core/api/safari-data.ts`                                      | Loads and checks one region; `isKept` asks whether it opens offline.                                                   |
| `public/data/safari/*.json`                                            | One file per region, built by `tools/gen-safari.mjs`.                                                                  |
| `src/app/features/safari/safari.ts`                                    | Page: screens, focus, live region, questions, keys and gamepad.                                                        |
| `src/app/game/modes/safari/daily.ts`                                   | Seed of the day, and whether the daily run is open, running or done.                                                   |
| `src/app/features/safari/safari.service.ts`                            | Data, the shared course of a run (`core/modes/run-course.ts`), stars, book, collection, daily run and coins.           |
| `src/app/features/safari/daily.ts`                                     | The daily card on the start screen.                                                                                    |
| `src/app/features/safari/start.ts`, `camp.ts`, `trail.ts`, `result.ts` | One component per screen.                                                                                              |
| `src/app/features/safari/rank-picker.ts`, `kit.ts`, `kit-goal.ts`, `kit-look.ts` | Choice of the rank, and the equipment with the way to the next piece.                                                  |
| `src/app/features/safari/book.ts`, `book-region.ts`, `book-area.ts`    | The Safari book: cover, a region, an area. `book-place.ts` reads the address.                                          |
| `src/app/game/modes/safari/atlas.ts`                                   | How many areas and species each region has, and how many are in the book, without loading a region.                    |
| `src/app/game/modes/safari/facts.ts`                                   | The three facts for the achievements. Small, because the profile is part of the start bundle.                          |
| `src/app/features/safari/safari-words.ts`                              | The sentences for the picture and the screen reader.                                                                   |
| `src/app/features/play/mode-cards.ts`, `mode-status.ts`                | "Today" card (`safariDaily`), card and "Continue" row (`safariResume`) on the Play page.                               |
| `tools/safari-states.mjs`                                              | Plays a short expedition and the daily one for the browser checks.                                                     |

## How it works

- **Every press is saved before anything is shown**, also before the ball wobbles. All luck hangs on the seed and the number
  of the step, so a reload repeats the result and never rolls again.
- **One save slot.** Starting while an expedition is open asks first. The old one then counts for nothing, but what was at
  camp stays in the collection and the book.
- **Recorded once.** `modes:safari:meta` keeps the seed of the last recorded run, and a Web Lock keeps two tabs apart. Keys:
  [storage.md](../storage.md). Export, import, save capsules and reset include them like every `pv:` key.
- **The daily run is paid first,** then come diary, stars and the mark. A tab that dies in between never pays twice. If the
  browser refuses to save that the day is over, the run stays unrecorded and is tried again.
- **The day is used once the run starts.** Given up for a free one, it keeps its safe points as the result of the day, without
  coins; the page asks first. Left open over midnight, it can still be finished and paid until the next daily run starts.
  A day that was booked but lost its run (closed between two writes) builds the same run again. The other
  way round, a run whose day record is lost books its day again, so it is still paid and gives no second try.
- **Catches** go to the living dex and to the week task "Catch Pokémon" as soon as they are safe.
- **The Play page reads the save with `peekSafari`** and never loads region data or the page. Steps left and safe points are
  shown behind their words, so the line needs no plural forms.
- **The Safari book lies over the page.** While the address asks for it, it is shown instead of the start, the trail or the
  result; a run underneath stays as it is and takes no keys. Closed, it gives the focus back.
- **The table in `atlas.ts` is written by hand** and its spec compares it with the shipped files. After a new
  `gen-safari.mjs` run with other areas, the spec says which numbers to change.
- **Offline.** The page itself and `traits.json` are precached; a region is kept after its first use. A missing region says so
  and starts nothing.

## Accessibility & mobile

- The trail fits on 320 × 640 without scrolling.
- One polite live region says one full sentence per press. Buttons that do nothing now keep the focus and say why.
- After a step to a Pokémon the focus is on the ball button and stays there, so repeated presses never walk away from it.
- Keys: `1` ball, `2` bait, `3` go on, `4` next way, `F` binoculars, `L` camp; they can be switched off in the settings. Gamepad: A presses,
  B goes on, X bait, Y camp, D-pad moves.
- With reduced motion the ball does not wobble. Unrest is a number, a bar and a word, never colour alone.

## Tests

- `src/app/game/modes/safari/*.spec.ts`: rules, saving and loading after every action; `sim.spec.ts` (in
  `npm run test:cost`) plays 2,000 runs per strategy.
- `src/app/features/safari/daily.service.spec.ts`: coins, limit, midnight, giving up, crashes and refused saves of the daily
  run; `daily.spec.ts`: its card, questions and result.
- `src/app/features/safari/equipment.spec.ts`: ranks, equipment and binoculars; `book.spec.ts`: the Safari book.
- `src/app/features/play/play.spec.ts`: the cards and the "Continue" row.
- `src/app/app.routes.spec.ts`, `src/app/core/pages/app-pages.spec.ts`: route, navigation, search words and German titles.
- `tools/e2e-flows.mjs`: five steps, a throw, a camp, a reload and the end, then the daily run with its coins, the Safari
  book, and rank 5 with binoculars that show who comes.
  `tools/e2e-axe.mjs` and `tools/i18n-scan.mjs` look at every screen of the same walk, `tools/e2e-offline.mjs` opens the page without a network.

Good to know when changing it:

- A run starts at camp; `Set off` leads to the trail. At camp the gamepad sets off with Y, and B does nothing.
- A region that cannot be loaded says so on its tile. A run that ended before a reload is the card "Your last expedition".
- `node tools/with-dist.mjs tools/safari-fit.mjs` checks that nothing on the trail is cut or out of sight, in 14
  states and at all sizes, and that the binoculars take no height from the picture. `e2e-flows` runs it too.
