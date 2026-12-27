# Hatchery

A breeding game (German "Brutstätte"): find two Pokémon that fit, pass on moves and natures, and hatch what the clients
have ordered. A run has 12 weeks and a closing day, the daily run has six weeks.

Route: `/hatchery`. Rules, numbers and reasons: [hatchery-contract.md](../hatchery-contract.md). This page describes what is
built.

## What it does

- **Start.** The rules in four pictures, `New run` or `Resume`, the last result and the best one. No timer anywhere.
- **Daily Hatchery** (German "Tages-Brutstätte", the one name for it everywhere). One scored run a day, the same for
  everybody: six weeks with six fixed Pokémon. Closed with at least one delivery it pays 40 coins, 10 more for each star and
  10 for the big order, at most 80, within the daily limit of all modes; when that leaves less, the card says why. Free runs
  pay nothing. The card shows the streak, the time until the next run, and the result once the day is done. In the first
  three weeks the page says that the first order often takes until week 4 while an egg is under way, and else what to do
  now.
- **Reputation.** The points of all finished runs, daily ones too, open gifts for free runs: at 1,500 points 11 Pokémon to
  choose from, at 4,000 a start with 150 Taler, at 8,000 seven come along, at 14,000 there are 12 to choose from, at 22,000
  a Power Bracer from the start. The start page shows the points, the open gifts and how much the next one still needs; the
  result says when one was just opened. The daily run never has a gift.
- **Choosing.** Six of the Pokémon on offer come along, seven from 8,000 points on. The suggestion takes some that can do
  the big order; the page says whether the chosen ones can. An heir comes along on top and is shown here.
- **Nest.** Two places (a third one can be bought), a place to learn a move, and the eggs. Below a pair stands why it fits
  or not, and who will hatch.
- **Stable.** Everybody in the run, with filters, the visitors and what can be bought. A tap opens a small menu: place 1,
  place 2, train, details.
- **Animal sheet.** Sex, nature, the values as one sentence (as numbers once the judge has looked), the moves with the
  length of their chain, the parents as a nested list, and Everstone, Power Bracer, judge, forgetting a move and selling.
- **Orders.** What each client wants, until when, whether it is still certain, and what is missing. One order is the big one.
  A free place says why nobody comes: late in a run only a client whose wish can surely still come true does.
- **Tip.** The first press says what to do next, the second does it. Who follows it finishes the big order.
- **Closing day and result.** What is ready stands first and can still be handed over. The result shows points, stars and what the next star
  needs, the orders, the longest chain and the points from all runs. The Taler of a run stay in it and never become coins.
- **Heir.** On the closing day of a free run one Pokémon that hatched in it and is still in the stable can become the heir.
  It keeps its moves, its nature and four fifths of its values, its chains start again at 1, and it comes along to every free
  run until another one is chosen. Choosing nobody keeps the old heir. Who is delivered after being chosen is not the heir
  any more, and the page says so. Selling the heir in a later run changes nothing: it comes along again.
- **Family tree** (German "Ahnentafel"). The last 100 heirs, the newest first, with nature, moves and parents. It opens from
  the start page and the result once there is an heir, at `/hatchery?tree=all`, so "back" of the browser closes it.
- **Achievements.** A chain of 3, one of 4 (it grows whenever a move goes to another species), and a big order with 31 in the
  value the client wishes for or without any tip.
- **Giving up** keeps only the longest chain; the points of such a run do not count. For a daily run they stay as the result
  of the day, but it pays no coins; the page says so before. A chosen heir is lost with the run, and the old one stays.
- **Collection.** Who hatches joins the collection at once with the source `hatchery`. It is not counted as a catch.
- **Play page.** A "Today" card for the daily run, a card under "All modes", and a row under "Continue" while a run is open.
- **Diary.** A run closed with a delivery counts as an activity of the day.

## Files

| Path                                                                                              | Responsibility                                                                                      |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `src/app/game/modes/hatchery/`                                                                    | The rules without Angular: pairs, inheriting, orders, the search behind tips, `reduce`.             |
| `src/app/game/modes/hatchery/meta.ts`                                                             | Progress, and `peekHatchery` for the Play page. Small, without the data and the search.             |
| `src/app/game/modes/hatchery/facts.ts`                                                            | What the profile reads for the achievements, without the rest of the mode.                          |
| `src/app/game/modes/hatchery/born.ts`                                                             | Who has hatched in the run, however they left it: for the collection and the result.                |
| `src/app/game/modes/hatchery/daily.ts`                                                            | Seed of the day, and whether the daily run is open, running or done.                                |
| `src/app/game/modes/hatchery/score.ts`                                                            | Points, stars, and the coins of a daily run.                                                        |
| `src/app/features/hatchery/hatchery.ts`                                                           | Page: screens, tabs, dialogs, focus, live region.                                                   |
| `src/app/features/hatchery/hatchery.service.ts`                                                   | The shared course of a run (`core/modes/run-course.ts`), progress, collection, daily run and coins. |
| `src/app/features/hatchery/press-lock.ts`                                                         | The short rest after a press, so that a double tap is only one.                                     |
| `src/app/features/hatchery/questions.ts`                                                          | What is asked before a press, and when.                                                             |
| `src/app/features/hatchery/news.ts`                                                               | What is said after a press, and where the focus goes.                                               |
| `src/app/features/hatchery/controls.ts`                                                           | Keys and gamepad.                                                                                   |
| `src/app/features/hatchery/start.ts`, `pick.ts`, `week-report.ts`, `end.ts`                       | One component per screen; `end.ts` is the result.                                                   |
| `src/app/features/hatchery/nest.ts`, `stable.ts`, `orders.ts`, `market.ts`                        | The three tabs, and what can be bought.                                                             |
| `src/app/features/hatchery/animal-menu.ts`, `animal-sheet.ts`, `place-sheet.ts`, `train-sheet.ts` | The dialogs.                                                                                        |
| `src/app/features/hatchery/daily.ts`, `replace-dialog.ts`                                         | The daily card on the start page, and the question before an open run is lost.                      |
| `src/app/features/hatchery/gifts.ts`, `gift-words.ts`                                             | The reputation on the start page, and the words for the gifts.                                      |
| `src/app/features/hatchery/heir.ts`                                                               | The choice of the heir on the closing day.                                                          |
| `src/app/features/hatchery/lineage.ts`, `tree-link.ts`, `tree-place.ts`                           | The family tree (loaded on demand), the link to it, and its address.                                |
| `src/app/features/hatchery/hatchery-words.ts`                                                     | The sentences.                                                                                      |
| `src/app/features/hatchery/outlook.ts`                                                            | What the page can say about an order, a free place and the slow first weeks.                        |
| `src/app/features/play/mode-cards.ts`, `mode-status.ts`                                           | "Today" card (`hatcheryDaily`), card and "Continue" row (`hatcheryResume`) on the Play page.        |
| `tools/hatchery-states.mjs`, `hatchery-fit.mjs`, `hatchery-keys.mjs`, `hatchery-pad.mjs`          | The browser checks: every screen, all sizes, a run by keyboard, one by gamepad.                     |

## How it works

- **Every press is saved before anything is shown,** and all luck hangs on the seed. A reload in the week report shows the
  same animals and the same eggs.
- **Recorded once.** `modes:hatchery:meta` keeps the seed of the last recorded run, and a Web Lock keeps two tabs apart. If a
  tab dies between the two writes, the next visit records the run. Keys: [storage.md](../storage.md).
- **Heir, family tree and points are one write,** together with the mark of the run. So a crash loses all of them or none,
  and the next visit makes up for it. The choice itself is part of the run and outlives a reload.
- **Gifts and heir are read when a run is built,** after the run it replaces is recorded. The daily run is built without
  them, and the rules ignore an heir and a level there.
- **Damaged saves.** A damaged heir or family tree is lost alone. An heir whose line the data no longer have stays in the save
  but does not come along.
- **The daily run is paid first,** then come diary, progress and the mark. The day is closed before the coins are written: a
  tab that dies exactly between these two loses the coins, but never pays twice. If the coins cannot be saved, the run stays
  unrecorded, the result says so, and it is tried again when the player comes back to the tab.
- **Giving the daily run up,** or replacing it with another run, ends the day without coins; the page asks first. Left open
  over midnight, it can still be finished and paid until the next daily run starts.
- **The run remembers who hatched** (`born`: lines, shiny ones, longest chain), so that nobody is forgotten who was sold or
  has forgotten a move. Collection and chain are written again whenever a run is opened. A save without the field gets it
  from who is still there.
- **When the browser saves nothing,** the result says so and promises nothing. It tries again when the player comes back to
  the tab.
- **One save slot.** Starting while a run is open asks first, because that gives the open one up.
- **The page asks** when a press would make a certain order uncertain, once per run before a week without a pair, and on the
  closing day while something is ready to be handed over.
- **`data-locked`** on `pv-hatchery` means that the page is busy or rests: 300 ms after a press, 700 ms after a new screen.
- **Offline.** `data/breeding.json` is not precached. After one visit it is kept, and a run can start without a network.

## Accessibility & mobile

- One column at 320 px, two columns in landscape and from 768 px. With text at 200 % the page wraps and scrolls down, never
  sideways.
- Sex, state and result always have a word or a sign besides the color. Buttons that do nothing now keep the focus and say
  why.
- One polite live region says one full sentence per press.
- Keys: `1` `2` `3` tab, `T` tip, `N` end week, Escape closes; while choosing, `T` takes the suggestion and `N` starts. They
  can be switched off in the settings.
- The heir is a radio group: one stop for Tab, the arrows choose; with a gamepad the D-pad only looks and A chooses. Escape and B leave the family tree, the focus returns to
  its link; the D-pad scrolls it.
- Gamepad: LB and RB tab, X tip, Start end week, Y details of the animal under the focus, A press, B back.
- With reduced motion nothing moves.

## Tests

- `src/app/game/modes/hatchery/*.spec.ts`: the rules; `sim.spec.ts` and `worth.spec.ts` play whole runs (`npm run test:sim`).
- `src/app/features/hatchery/hatchery.service.spec.ts`: recorded once, also after a crash between two writes and with a
  second tab; a run given up counts for its chain only; the collection; gifts and heir, also when the tab dies between any
  two writes or the browser refuses to save. `heir.spec.ts`, `lineage.spec.ts`, `gift-words.spec.ts`: their parts of the page.
- `src/app/features/hatchery/daily.service.spec.ts`: coins, limit, midnight, giving up, a crash after every single write,
  another tab and refused saves of the daily run; `daily.spec.ts`: its card, questions, result and first weeks.
- `src/app/features/hatchery/hatchery.spec.ts`, `controls.spec.ts`, `animal-sheet.spec.ts`, `end.spec.ts`: page, keys and
  gamepad, sheet, result. `texts.spec.ts`: German for texts that are chosen in code.
- `tools/e2e-flows.mjs`: whole runs by pointer, by keyboard and by gamepad, a reload in the week report, a run given up, the
  daily run with its coins, and the two smallest screens. `tools/e2e-axe.mjs` and `tools/i18n-scan.mjs` look at every screen
  of the same walk, `tools/e2e-offline.mjs` starts a free run and the daily run without a network.

Good to know when changing it:

- `node tools/with-dist.mjs tools/hatchery-fit.mjs` measures all sizes in both languages (about 8 minutes); `e2e-flows` runs
  the two smallest in German.
- The browser runs shorten the two rests of the page to a tenth (`shortenRests` in `tools/lib/hatchery.mjs`). The real ones
  are tested in `hatchery.spec.ts`.
- The browser walk puts the closing day of the daily run into the save (`nearlyDone` in `tools/lib/hatchery.mjs`), because
  playing there takes long and depends on the animals of the day.
- `node tools/hatchery-sim.mjs --weeks 12 --only "note, heir,expert, gifts and heir"` plays with an heir from a run before;
  the rows are in `ROWS`.
- In Git Bash `node tools/e2e-axe.mjs "#/hatchery"` needs `MSYS_NO_PATHCONV=1`. Else the address becomes a path, and the scan
  is green without having seen the page.
- A script that presses a button has to wait for `pv-hatchery:not([data-locked])`.
