# Duel (`/duel`)

Two people fight on one device. They choose in secret, one after the other, and watch the turn together.

## What it does

- **Setup**: a name each, and a team each: random, from the Team Builder, or pasted (team link, code, Showdown text or
  JSON). Three or six Pokémon, Terastallizing on or off, everyone at level 50. Free places get random partners (when
  the team size grows, the rest of the own team comes first); two random teams are drawn as an even pair.
- **Turn**: curtain, first choice, curtain, second choice, "Show the turn", the turn plays, "Next turn". Who holds the
  device chooses first in the next turn.
- **Replacements**: when one Pokémon faints, its owner picks in the open. When both faint, both pick behind the curtain.
- **Result**: winner, series score, scene of the fight, rematch. A duel pays no coins and counts for no record.

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/game/duel/turn.ts` | Pure state machine: who may see what, and when a turn runs. |
| `src/app/game/duel/fair-teams.ts`, `setup.ts` | Random teams, legal sets, names, order of replacements. |
| `src/app/features/duel/duel.ts`, `duel-player.ts` | Setup page and one player's half of it. |
| `src/app/features/duel/duel-match.ts` | One fight on `BattlePresenterBase`. |
| `src/app/features/duel/duel-curtain.ts`, `duel-pick.ts`, `duel-bench.ts` | The curtain and the secret choice. |
| `src/app/features/duel/duel-save.ts` | `pv:duel:match`: setup and series, checked on reading. |

## Secrecy

- Behind the curtain the page contains neither player's moves nor choice, not even as an attribute or for a screen
  reader. A spec compares the markup of the curtain after different choices.
- Focus lands on a heading or a neutral button. A key held down since the last press does not open the next screen.
- Pasted text is cleared after reading. Notes that would name moves or abilities become one general sentence.
- When the page goes into the background, an open choice closes again.

## Left out

A turn timer, play side by side, other levels, and resuming a fight: leaving a running one asks first, then it is lost.
Inside the app the route asks; on reload or closing the browser asks (not on iOS, which has no such question).

## Tests

`src/app/game/duel/*.spec.ts`, `src/app/features/duel/*.spec.ts`, and a whole duel in `tools/e2e-flows.mjs`.
