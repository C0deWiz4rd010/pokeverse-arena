# Rift Hunter

An action game (German "Rissjäger"): fight with a Pokémon through 15 rooms, choose a card after every fight, and beat
three bosses. The fights run in real time; everything between them waits for you.

Route: `/rift`. Rules, numbers and reasons: [rift-contract.md](../rift-contract.md). This page describes what is built.

## What it does

- **Start.** Choose one of six Pokémon and of those bought in the camp (18 in the end), or go on with the open run. A new run asks first, because it ends the open one.
- **Risk** (German "Risiko"). Levels 0 to 5 for a free run, each with all rules of those below it: 1 foes have 15 % more HP; 2 warnings
  are 15 % shorter; 3 one more foe may announce an attack, and the time between attacks is 15 % shorter; 4 you heal half as much; 5 bosses
  begin as they otherwise are after half their HP. A win opens the next level. Each level gives 10 % more Rift shards on all
  that come after the first 15 of a run. The last choice is kept.
- **Daily Run** (German "Tageslauf"). One scored run a day with the same Pokémon, map and foes for everybody, at risk level 1,
  without anything from the camp. It has a slot of its own, so the free run stays. A room can begin anew: the first time is free, the
  second costs half the HP, the third ends the run. One from an earlier day can be finished until today's takes its place. The page
  shows rooms, best result and streak, and the result can be shared as text.
- **Tutorial** (German "Übung"). About 40 seconds: walk, attack, roll out of a marked area, use a second attack, take a
  card. It is offered on the start page until it was played, skipped or declined; after that it is in the help of the start
  page. Every step waits for the player, never for a clock: the marked area stands still until you leave it, and the foe
  neither attacks nor falls before its time. A hit counts
  only from close by. The words follow what you play with. It is no run and writes only that it need
  not be offered again.
- **Rooms.** Fights in waves, elites, and a boss in every fifth room. Attacks need no aiming.
- **Cards.** Between the rooms: cards, doors, trader, rest and riddle.
- **Pause menu.** Go on, options, help, leave (the run stays) or end the run (asks first).
- **Help.** How a run goes, controls for each device, warnings, families and sets, Rift shards (German "Risssplitter"),
  and what helps when it is too hard.
- **Options.** Tempo, longer warnings, less damage, attack 1 by itself, sides swapped, calm view, strong outlines,
  vibration. They change neither shards nor coins; the result names them.
- **Result.** Room reached, time, foes, shards and cards, and what the camp has for the shards now.
- **Camp** (Rift Camp, German "Lager"). Spends the Rift shards: 12 Pokémon for 30 each, two item packs for 60 each (Life Orb
  with Shell Bell, Scope Lens with Metronome) and three comforts with three levels for 20, 40 and 60 (5 % more HP, one more
  free set of new cards, 10 Sparks to start with; each per level). 23 purchases, 840 shards, then everything is bought. A
  purchase counts from the next run on. The start page shows its door once the first run is over, whatever became of the
  tutorial. The shards of an open run come on top when that run is over; start page and camp say so.
- **Collector's book** (German "Sammelbuch"). All 24 cards with both ranks, 8 items, 20 foes and 3 bosses that you have met, the
  Pokémon you have won with, and the highest open level of risk. What is missing stays unnamed and says where to look. Reached from
  the start page (once something is in it), the result, the pause menu of a run and the address `/rift?book=all`. It has nothing to do
  with the Pokédex, and the page says so: the Rift catches no Pokémon.
- **Achievements.** One win, wins with 6 different Pokémon, a win at risk level 3 or higher. Older saves count at once.
- **Coins.** The Daily Run pays 20 for each boss that was beaten and 80 for a win; nothing when you end it yourself. The first win
  of all pays 100 once. Both within the daily limit of all modes. When the limit cuts the first win, the result says so and the
  rest is paid on a later visit.
- **Play page.** A card under "All modes" with the best room and the wins, and a row under "Continue" while a run is open.
- **Diary.** A run that was won or lost counts as an activity of the day; one that you end yourself does not.

## Files

| Path                                                                          | Responsibility                                                                                    |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `src/app/game/rift/`                                                          | The rules without Angular: whole numbers only, 60 ticks a second, the run between the rooms.      |
| `src/app/game/rift/meta.ts`, `parse-run.ts`                                   | Progress and saved runs, and how damaged ones are repaired.                                       |
| `src/app/game/rift/camp.ts`, `perks.ts`                                       | What the camp sells and one function that buys; what a new run gets from it.                      |
| `src/app/game/rift/risk.ts`, `daily.ts`                                       | What each level of risk does; the Daily Run: who plays, coins, rooms cleared.                     |
| `src/app/game/rift/book.ts`, `facts.ts`                                       | What the book shows; the three numbers for the achievements, without the rules.                   |
| `src/app/game/rift/peek.ts`                                                   | Open room, best room and wins for the Play page, without the rest of the rules.                   |
| `src/app/features/rift/rift.ts`                                               | Page: what is due next, clock, pause, focus, live region.                                         |
| `src/app/features/rift/rift.service.ts`                                       | The shared course of a run (`core/modes/run-course.ts`), progress, first win, diary.              |
| `src/app/features/rift/course.ts`, `open-course.ts`                           | What is played in the rooms: a run, a demo or the tutorial.                                       |
| `src/app/features/rift/tutorial/`                                             | `tutorial-course.ts` the room, `coach.ts` the words over it, `lesson-cards.ts` the pages after it |
| `src/app/features/rift/start/`, `end/`, `help/`, `options/`                   | One page each.                                                                                    |
| `src/app/features/rift/camp/`                                                 | The camp: `goods.ts` the words, `ask.ts` the question, `purchase.ts` one purchase.                |
| `src/app/features/rift/daily/`, `start/daily-card.ts`, `start/risk-picker.ts` | Page of the Daily Run, its card on the start page, the choice of the risk.                        |
| `src/app/features/rift/run/rift-slot.ts`                                      | What the free run and the Daily Run have in common.                                               |
| `src/app/features/rift/book/`                                                 | The book: `book-place.ts` keeps it and the address in step, `fold.ts` is one chapter.             |
| `src/app/features/rift/cards/`, `offer/`, `fork/` …                           | The pages between two rooms.                                                                      |
| `src/app/features/rift/controls/`                                             | Keyboard, gamepad and fingers, HUD, pause menu; `device.ts` knows what you chose with last.       |
| `src/app/features/rift/render/`                                               | The picture, drawn with Pixi.                                                                     |
| `src/app/features/rift/offer/load-cards.ts`                                   | The parts that are loaded on demand.                                                              |
| `src/app/features/play/mode-cards.ts`, `mode-status.ts`                       | Card and "Continue" row (`riftResume`, `riftRecord`) on the Play page.                            |
| `tools/rift-states.mjs`, `rift-tutorial.mjs`, `rift-fit.mjs`                  | The browser checks: every screen, the tutorial with each device, all sizes.                       |

## How it works

- **Saved between the rooms.** Every step is saved before it is shown. Inside a room nothing is saved: after a reload the
  room begins anew with the HP you came in with.
- **Recorded once.** `modes:rift:meta` keeps the seeds of the last 16 recorded runs, and a Web Lock keeps two tabs apart.
  The lock is kept for 50 ms after every write (`core/modes/lock.ts`), because in Chrome the next tab can have it up to 15 ms
  before it sees what was written. A run that is replaced is sealed under the same lock.
  The slot is emptied only when the result was left, so a reload comes back to it. Keys: [storage.md](../storage.md).
- **The first win** is a milestone (`rift:first-win`). The page asks for it on every opening and every return to the tab
  while there is a win; `ModesStore.payMilestone` knows what is still due, so it is never paid twice.
- **Buying** is one write of `modes:rift:meta` under the same Web Lock, so price and thing are saved together or not at all,
  and two tabs cannot spend the same shards. Where the browser has no locks, two presses in the same moment still can. With
  refused storage nothing is bought and the page says so. The question before it is a dialog of the Rift and not that of the coin shop, which the gamepad cannot reach from here.
- **Perks stay with the run.** The state of a run holds what the camp gave it at the start; later purchases do not touch it.
- **The book and its address.** Many things close a page of the menu, so the address follows it; only an address nobody asked for here
  (reload, forward button, link) opens or closes the book. In a fight it opens the pause menu first. Closing goes one step back in
  the history when the book was opened with a button, otherwise the address is replaced.
- **On demand:** cards, result, help, options, camp, Daily Run, book, tutorial, the parts for bosses and the diary. The route itself has to stay
  under 120 kB transferred without Pixi, so new parts belong there. The Rift draws its rooms with `scene.ts` of the
  Adventure; houses and furniture are in `map-scene.ts`, which it must not import. For the same reason the looks of the
  regions it uses are in `game/rpg/wild-themes.ts`, and `perks.ts` is apart from `camp.ts`.
- **Offline.** After one visit a run and the tutorial start without a network. A Pokémon whose picture was never loaded gets
  a stand-in in the rooms; on the cards its place stays empty, name and words are there. The camp opens offline once it was
  open with a network, otherwise the button says that it did not load.
- **Addresses to try things out:** `/rift?seed=abc` plays that very run in memory only (`&hero=25` chooses the Pokémon);
  `?offer=boss` shows cards; `?zone=`, `?probe=`, `?boons=` and `?items=` open demo rooms, see `demo-course.ts`. None of
  them saves or counts.

## Accessibility & mobile

- **The fights cannot be played with a screen reader.** Start page and help say so. Cards, menus, help and result can be
  read out, and a live region says where you are.
- For whoever needs it easier: tempo down to 70 %, warnings up to 160 %, damage down to 40 %, attack 1 by itself.
- Dangerous areas have an outline and a pattern, not only a color; strong outlines make them clearer still.
- From 320 px, upright and on its side. All targets have at least 44 px, and sides can be swapped.
- Keyboard: WASD or arrows, space rolls, `J` `K` `L` `I` or `1` to `4` attack, Escape pauses. Gamepad: left stick or d-pad,
  B rolls, A X Y RB attack, Start pauses. In menus and cards the Tab key and the d-pad move the
  focus; in the book the d-pad first scrolls until the next button is in sight (`controls/pad-scroll.ts`). Fingers: a stick wherever the thumb lands, five round buttons.
- With reduced motion (or the calm view) nothing shakes or flashes.

## Tests

- `src/app/game/rift/**/*.spec.ts`: the rules; replays with fixed hashes keep them from changing by accident.
- `src/app/features/rift/rift.service.spec.ts`: recorded once, first win with and without the limit, refused saves, another
  tab. `rift.spec.ts`, `rift-saves.spec.ts`: the page and its reloads.
- `src/app/game/rift/camp.spec.ts`, `src/app/features/rift/rift-buying.spec.ts`: every purchase from 840 shards to 0, refusals,
  crashes between two writes, two tabs. `src/app/features/rift/camp/*.spec.ts`: the page and the ways to it.
- `src/app/game/rift/risk.spec.ts`, `daily.spec.ts`, `book.spec.ts`, `facts.spec.ts` and `src/app/features/rift/rift-daily.spec.ts`,
  `daily/*.spec.ts`, `book/*.spec.ts`: levels, Daily Run and book, with every way in and out.
- `src/app/features/rift/tutorial/*.spec.ts`: every step, with keyboard, gamepad and fingers, skipped in each way, and that
  it leaves the slot of an open run alone.
- `tools/e2e-flows.mjs`: the tutorial with each device, a run with a real first room, a reload, giving up, a win with its
  coins, the camp with nothing, something and everything bought, the book empty, half full and full, the Daily Run, and the two smallest screens. `tools/e2e-axe.mjs` and `tools/i18n-scan.mjs` look at every screen of the same walk,
  `tools/e2e-offline.mjs` starts the tutorial and a run without a network.

Good to know when changing it:

- `node tools/with-dist.mjs tools/rift-fit.mjs` measures all sizes in both languages, tutorial, camp, book and Daily Run also with large
  text (over 5 minutes); `e2e-flows` runs the two smallest in German.
- The browser walk puts what lies deeper in a run into the save (`jump` in `tools/rift-states.mjs`). A seed counts only once,
  so a second result needs another one.
- Without a graphics card the pictures are slow: wait for a state, never for a time or a frame rate.
- Buttons on cards rest for half a second, in the camp also after every answer to its question. A script has to
  wait until `aria-disabled` is gone (`press` in
  `tools/lib/rift.mjs`).
