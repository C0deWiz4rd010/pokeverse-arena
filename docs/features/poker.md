# Dex Poker

A card game with Pokémon: play up to five cards that share a color, a type, a shape or an egg group, reach the target of
the round, and make the deck better in the shop. A run has 15 rounds, and every third one has a boss with a rule of its own.

Route: `/poker`. Rules, numbers and reasons: [poker-contract.md](../poker-contract.md). This page describes what is built.

## What it does

- **Daily Dex Poker** (German "Tages-Poker", the one name for it everywhere). One scored run a day, the same for everybody:
  the deck follows from the date, always at stake 1 and with all 24 charms, whatever the player has opened. Bosses, first
  cards and the order of the charms follow from the seed of the day. Its card shows deck, last boss, streak, the time left
  and how many coins are still possible today, then the result. It pays 30 coins from 5 rounds, 60 from 10 and 100 for all
  15, within the daily limit of all modes; when that leaves less than 100, the card says why. Free runs pay nothing.
- **Start.** Six decks as tiles; two are open at first, the others open with the rounds won in all runs. An open run stands
  above them with `Resume`. Below: the combo book, the rules with one example and the record.
- **Stakes** (German "Einsatz"). Eight per deck, each makes one more thing harder and keeps what came before; winning at the
  highest open one opens the next. A deck that was never won starts at once; a won one asks first, with one sentence per
  stake, and offers the stake chosen last. Stakes pay no coins, and the daily run has none.
- **Combo book.** At `/poker?book=all`: all 55 words that can make a combo (10 colors, 18 types, 14 shapes, 13 egg groups),
  each with the size of the biggest one so far. The open run counts at once. Its link appears after the first run or combo.
  Only a collection: it pays nothing.
- **Achievements.** `poker-five` (a combo of five of one color), `poker-pure` (a win with a deck whose cards share a type),
  `poker-5000` (5,000 points with one hand). What was played before they existed counts.
- **Table.** Eight cards, four hands and three swaps a round. Every group in the hand has a letter and a tile that chooses
  its cards. The star finds the best hand. The line above the buttons says what the choice brings before it is played.
- **Shop.** After every round: three cards (the first one fits the deck), two charms (at most five are owned), evolving one
  card, releasing up to two, and new offers. Unused hands and swaps bring the Marks for it.
- **Bosses.** Ten rules, for example "Colors don't count". The next one is named ahead.
- **Hints.** Three in the first run (star, swap, the card that fits), each until it was followed once.
- **Result.** Rounds won, the coins of the daily run or the reason why there are none, what is newly open (also a stake),
  the last hand and the best one. `Again with …` starts a free run with the same deck at the stake chosen last, or asks when
  the win has just opened a new one; it is missing after a daily run whose deck is not open to the player yet.
- **Sharing.** Only the daily run, which is the same for everybody: title and date, the round, 15 squares (won, lost, not
  reached; a round that was given up is not lost) and today's streak from two days on. No cards, no deck, nothing personal.
- **Play page.** A "Today" card for the daily run, a card under "All modes", and a row under "Continue" while a run is open.
- **Diary.** A run that was finished, won or lost, stands under "Today"; one that was given up does not. It is no task of
  the week pass.

## Files

| Path                                                       | Responsibility                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/app/game/modes/poker/`                                | The rules without Angular: decks, combos, score, charms, bosses, shop, `reduce`, checking a saved run. |
| `src/app/game/modes/poker/meta.ts`                         | Progress, coins of a daily run, and `peekPoker` for the Play page. Small, without decks and charms.    |
| `src/app/game/modes/poker/daily.ts`                        | Seed of the day, and whether the daily run is open, running or done.                                   |
| `src/app/game/modes/poker/book.ts`, `share.ts`             | The combo book as 55 digits, its pages and counts; the text to share.                                  |
| `src/app/game/modes/poker/facts.ts`                        | What the achievements read of the save, without the rest of the game.                                  |
| `src/app/core/api/trait-index.ts`                          | Loads `traits.json`: color, types, shape, egg groups, size and evolution of every species.             |
| `src/app/features/poker/poker.ts`                          | Page: screens, focus, live region, the count of a hand, keys and gamepad.                              |
| `src/app/features/poker/poker.service.ts`                  | The shared course of a run (`core/modes/run-course.ts`), progress, news, daily run and coins.          |
| `src/app/features/poker/start.ts`, `table.ts`, `shop.ts`, `result.ts` | One component per screen; `daily.ts` is the daily card on the start page.                   |
| `src/app/features/poker/book.ts`, `book-place.ts`          | The page of the combo book, and its address.                                                           |
| `src/app/features/poker/details.ts`, `pick-cards.ts`, `pick-charm.ts`, `pick-stake.ts`, `replace-dialog.ts` | The dialogs, all in the frame of `dialog.ts`.        |
| `src/app/features/poker/poker-words.ts`, `reasons.ts`      | The sentences, and why a press does nothing.                                                           |
| `src/app/features/play/mode-cards.ts`, `mode-status.ts`    | "Today" card (`pokerDaily`), card and "Continue" row (`pokerResume`) on the Play page.                 |
| `tools/poker-states.mjs`, `poker-fit.mjs`, `poker-pad.mjs` | The browser checks: every screen, the tightest tables, and a run with the gamepad only.                |

## How it works

- **Every press is saved before anything is shown.** All luck hangs on the seed, so a reload repeats the result.
- **One save slot.** Starting while a run is open asks first, with `Resume` as the main button. The rounds won so far count
  for the player in every case.
- **Recorded once.** `modes:poker:meta` keeps the seed of the last recorded run, and a Web Lock keeps two tabs apart. Keys:
  [storage.md](../storage.md).
- **The daily run is paid first,** then come diary, progress and the mark. A tab that dies in between never pays twice. If
  the browser refuses to save the finished day or the coins, the run stays unrecorded, the page says so, and it is paid later.
- **The day is used once the run starts.** Given up, or ended for another run, it keeps its rounds as the result of the day,
  without coins. Left open over midnight, it can still be finished and paid until the next daily run starts. If its rounds
  cannot be recorded then, the new one does not start and the old one stays. A day that was booked but lost its run builds
  the same run again; a run whose day record is lost books its day again.
- **Coins still possible** are the 100 of a full run or what the daily limit of all modes leaves, whichever is less.
- **The combo book lies over the page,** like the Safari book: the back button of the browser closes it, its own button goes
  back in the history too, and an open run stays untouched below it.
- **A stake is checked against the save** when a run starts, so another tab cannot make it start a closed one.
- **The Play page reads the save with `peekPoker`** and never loads decks, charms or the page.
- **Offline.** The page and `traits.json` are precached. If the cards are missing all the same, the page says so and starts
  nothing.

## Accessibility & mobile

- The table fits on 320 × 640 and 568 × 320 without scrolling, with every boss and the longest German words. With text at
  200 % it scrolls down, never sideways.
- Groups have a letter besides their color and sign. Buttons that do nothing now keep the focus and say why.
- One polite live region says one full sentence per press; the result is told with coins and what is newly open.
- Keys: `1` to `8` cards, `B` best hand, `P` or Enter play, `T` swap, `I` details; they can be switched off in the
  settings. Gamepad: LB star, Start play, X swap, Y details, D-pad and A for everything else.
- With reduced motion no number counts up and nothing flies.
- Who taps twice loses nothing: shop, result and start page ignore presses for a second after they have come.

## Tests

- `src/app/game/modes/poker/*.spec.ts`: rules, saving and loading after every action; `sim.spec.ts` (in
  `npm run test:cost`) plays whole runs per strategy.
- `src/app/features/poker/daily.service.spec.ts`: coins, limit, midnight, giving up, crashes, other tabs and refused saves of
  the daily run; `daily.spec.ts`: its card, questions and result.
- `src/app/features/poker/book.spec.ts`, `stakes.spec.ts`: address, focus and history of the book, a damaged save; which
  stakes can be chosen, what a win opens. `share.spec.ts` holds the shared text in both languages.
- `src/app/features/poker/poker.spec.ts`, `pad*.spec.ts`, `hints.spec.ts`, `feel.spec.ts`: page, gamepad, hints, motion.
- `src/app/features/play/play.spec.ts`: the cards and the "Continue" row.
- `tools/e2e-flows.mjs`: two rounds with a swap, the shop, a reload and giving up, the book, the daily run with its coins and its
  shared text, and a win that opens a stake; the table, start page, stakes and book on the two smallest screens; two rounds with the gamepad only. `tools/e2e-axe.mjs` and `tools/i18n-scan.mjs` look at
  every screen of the same walk, `tools/e2e-offline.mjs` opens the page without a network.

Good to know when changing it:

- `node tools/with-dist.mjs tools/poker-fit.mjs` measures the table at all sizes, in both languages, with big hands and
  with text at 200 %; `tools/poker-pad.mjs` plays a whole run with the gamepad. `e2e-flows` runs a short part of both.
- The browser walk writes the rounds between the first and the eleventh of the daily run into the save, because playing them
  takes minutes and is luck.
- A script that presses a button right after a screen has changed has to wait for `pv-poker:not([data-locked])`.
