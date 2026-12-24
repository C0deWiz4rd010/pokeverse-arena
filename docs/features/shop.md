# Coin Shop

Accent colours, frames for the trainer card and battle backgrounds, for the coins won in the game, at `#/shop`.

## What it does

- Shows the coins left, and five colours for 150, 400 or 900 coins. The page says that they are only looks.
- **Buy** asks first and names the price and the coins left afterwards. A bought colour is worn at once.
- **Wear** and **Take off** switch a bought colour on and off; without one the app is back on Aurora.
- A colour that is too expensive has no button but says how many coins are missing.
- Five card frames (150, 150, 400, 400, 900) in the current accent colours. A bought frame is worn at once and shows on
  the [profile](profile.md) card and on the shared picture. **Try it on** puts it on a sample card, which stays in view.
- Six battle backgrounds: beach (150), forest, desert, cave (400 each), mountains by night (900), League hall (2000). The one
  in use shows in Arena, cups, Spire and Odyssey fights. **Try it on** shows it on a sample battlefield.
- No chance, no offers that end, no real money.

The page is reached from the Profile group of the navigation and the command palette. Settings offers the free colours and the
ones already bought.

## Files

| Path                                                      | Responsibility                                                 |
| --------------------------------------------------------- | -------------------------------------------------------------- |
| `src/app/features/shop/shop.ts`, `shop.html`, `shop.scss` | Page: one card per item, the question before buying, messages. |
| `src/app/core/shop/shop.store.ts`                         | `ShopStore`: purchases and wallet as signals, `buy()`.         |
| `src/app/game/shop/catalog.ts`                            | `SHOP_ITEMS` with prices, `buyItem()`.                         |
| `src/app/game/shop/owned.ts`                              | Shape of `shop:owned`, its guard, `spentOn()`.                 |
| `src/app/game/shop/worn.ts`                               | Shape of `shop:worn`: the bought looks in use.                 |
| `src/app/game/shop/frames.ts`                             | The frame tiles (SVG), one for page and picture.               |
| `src/app/game/shop/backgrounds.ts`                        | Which Adventure scene and hour each background is.             |
| `src/app/features/battle/battle-scenery.ts`               | Draws a background with a dark layer over it.                  |
| `src/app/game/run/wallet.ts`                              | `readWallet()`: `total` (ever earned), `spent`, `balance`.     |
| `src/app/core/theme/theme.service.ts`                     | The palettes; those marked `shop` can only be worn when owned. |

## How it works

- `shop:owned` maps an item id to the coins paid for it. This one record is both the item and the payment: what was spent is
  its sum, so there is no second counter that could disagree, and a later price change never touches an old purchase.
- `buy()` reads coins and purchases from storage before it writes, because another tab may have bought something while the
  question was open. The same item can only be in the record once. If the write fails, nothing is bought.
- The Home tile, the profile record and the Arena show the balance. `ProfileState.coins` stays the total ever earned, so an
  achievement is never lost by buying. The Spire page shows what the Spire paid so far and calls it "Coins earned here".
- "Reset all progress" deletes the coins and the purchases, and its question says so. It keeps the chosen
  colour (a setting); `ThemeService` then falls back to Aurora.
- A frame is one 120 x 120 tile with corners of 40. The picture draws it 10 to 50 px from the edge before any text. The page
  lays it over the card as two `border-image` layers (mixin `card-frame`): lines are stretched, ornaments repeated, because
  repeated edges have hairline gaps that would cut a line into dashes. Without a frame the picture is as before.
- A background is a scene of the Adventure (`sceneryBackdrop()` in `game/rpg/backdrops.ts`) in dry weather; the weather of the
  fight is drawn on top. `tournament-match` loads it with `@defer` only when one is in use, and reads the choice once per
  fight. The battle rules never see it.
- Measured in v3.6.17, gzipped, on top of a fight without a background: 6 kB of code plus the picture. That is 6 kB for the
  League hall, 7 kB for desert and mountains, 13 to 15 kB for beach and cave, and 58 kB for the forest, which needs the whole
  sheet `nature.png`. The shop loads the pictures only when the cards come into view.
- On Data Saver or 2G (`HeavyAssetPolicy.decorPictures()`) nothing of this loads, in fights or in the shop, and the shop says so.
- Never rename an item id. An id this version does not know is kept and still counts as paid.
- `ThemeService` is in the start bundle, so it may import `owned.ts` but not the catalogue or the store.

## Accessibility & mobile

- Over a background, name plates and log keep their solid base; chips and damage numbers get a darker one (`.arena.scenic`).
- When a try starts, the pressed button scrolls out from under the sample, which then stays on top.
- Every state is a word: price, coins missing, "Yours", "Worn".
- A card has a single button that changes its label, so the focus stays on it after buying. If the button disappears because
  another tab spent the coins, the focus moves to the name of the colour.
- Accents carry dark text (`--on-accent`), never white: every palette has at least 4.5:1 against `#0b0a1f`.

## Tests

- `src/app/game/shop/shop.spec.ts`: damaged data, prices, every result of `buyItem()`.
- `src/app/game/shop/backgrounds.spec.ts`: every background sold can be drawn. `tournament-match.spec.ts`: worn, not worn, Data Saver.
- `src/app/core/shop/shop.store.spec.ts`: two tabs, failed write, items and palettes match.
- `src/app/features/shop/shop.spec.ts`: states in words, question, focus, messages.
- `src/app/core/theme/theme.service.spec.ts`: colours not owned, reset, contrast of every palette.
- `src/app/game/run/wallet.spec.ts`: balance and total.
