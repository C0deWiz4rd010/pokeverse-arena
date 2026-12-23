# Team Builder

Assemble, tune, analyze and persist a squad of up to six Pokémon.

## What it does

- **Add** a Pokémon by name or dex number, with autocomplete from the Pokédex index and, once the field is used, the alternate forms ("Mega Charizard X"). The roster is capped at 6 (a counter shows `n / 6`).
- **Discover**: filter the random pool by type and/or generation, then add one **Random** Pokémon or **Fill team** to complete every free slot. Pokémon already on the team are excluded; an empty pool shows an error.
- **Tune** each member: nickname, level slider (1-100), nature (all 25, with the boosted/lowered stat shown in the option), ability, and a collapsible move picker (up to 4 from the species' full move pool).
- **Live stats** are calculated at the chosen level and nature (31 IVs, 0 EVs). Each stat is an animated bar with a value colour and a ▲/▼ marker for the nature-boosted/lowered stat.
- **Member cards** are type-themed (dual-type gradient) and swap the still artwork for the animated sprite on hover.
- **Team profile**: average computed stats across the roster and a speed-tier list ordering members fastest-first.
- **Team Power Rating**: a 0-100 score with an S/A/B/C/D grade that counts up, a verdict, Offense and Defense meters (each out of 18 types) and concrete suggestions that name stacked weaknesses and coverage gaps.
- **Defensive analysis**: **blind spots** (attacking types nobody resists) or an all-clear message, and a ranked **shared weaknesses** list with member counts (rows with 2 or more are emphasised).
- **Offensive coverage**: types the roster hits super-effectively with its STAB types, and the remaining gaps.
- **Share** (`/team`): a link, a QR code, a picture (PNG with crest, Pokémon and QR code) and Pokémon Showdown text. Nicknames are part of the link and the picture.
- **Import**: a team link, a bare code, Showdown text or the app's JSON, pasted or as a file. Every way ends in a **preview** that names what is not taken over; the roster changes only after "Add to my team" or "Replace my team" (confirmed, with undo). `/team/:code` opens the same preview from a link.
- **Export**: download `pokeverse-team.json`, copy the JSON or the Showdown text.
- **Squad Doctor**: loaded on request (or with `?doctor=1`); the shared weakness it shows is marked on the member cards, in words too. The address, the chosen finding and the filters are kept, so Back from a suggestion's page finds it as it was.
- **Calculate damage** on every card opens the damage calculator with that member.
- The roster persists across reloads. Other features read it: the Arena uses it as the player's saved team and the detail page's "Add to team" writes to it.

## Files

| Path                                                                                      | Responsibility                                                                                                                            |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/team-builder/team-builder.ts`, `team-builder.html`, `team-builder.scss` | Page component: add form, discovery filters, member cards, profile, rating and analysis panels, toolbar, import box.                      |
| `src/app/features/team-builder/team-builder.service.ts`                                   | Roster state, add/remove/patch/toggleMove, `replaceStored`, `addStored`, `swap`, `checkSets`, random and fill, export, undo, persistence. |
| `src/app/features/team-builder/member-extras.ts`                                          | Hints below a member's settings and the calculator link.                                                                                  |
| `src/app/features/team-share/`                                                            | Share page, preview (page and dialog), import box, crest component, picture (`share-card.ts`).                                            |
| `src/app/game/team/team-code.ts`                                                          | The link code: bit-packed, versioned, with a checksum.                                                                                    |
| `src/app/game/team/team-import.ts`, `showdown-format.ts`                                  | Untrusted text to a checked team plus notes; Showdown text in both directions.                                                            |
| `src/app/game/team/crest.ts`, `src/app/game/share/qr.ts`                                  | Crest as SVG, QR encoder (byte mode, level M).                                                                                            |
| `tools/gen-team-data.mjs`, `public/data/team-data.json`                                   | Ids, slugs and types of every Pokémon, form, move and ability; only what is listed there can be imported.                                 |
| `src/app/game/team/team-rating.ts`                                                        | Pure `rateTeam`: score, grade, offense/defense counts, verdict, stacked weaknesses, coverage gaps, suggestions.                           |
| `src/app/core/utils/type-chart.ts`                                                        | `analyzeTeamTypes`, `offensiveCoverage` and the type chart.                                                                               |
| `src/app/core/utils/stat-calculator.ts`                                                   | `quickStats` / `calcStat`.                                                                                                                |
| `src/app/core/utils/natures.ts`                                                           | The 25 natures plus `natureByName` and `natureSummary`.                                                                                   |
| `src/app/features/team-builder/roster-storage.ts`                                         | Versioned save key and the shape guard for stored members.                                                                                |
| `src/app/features/pokedex/pokedex.service.ts`                                             | Supplies the name list and index used for autocomplete and random picks.                                                                  |

## How it works

- `add(name)` fetches the Pokémon through the cache-first API client and maps it to a `TeamMember` with defaults: level 50, Hardy, first ability, and the first four level-up moves. Each member gets a generated `uid`.
- `memberStats` is a `computed` map of `uid` to stats; `analysis` and `rating` are computed over the roster's typings, so every edit updates the panels.
- Random picks start from the Pokédex name list, intersect it with the type and generation name sets (fetched once and memoized), and drop names already on the team.
- Persistence: only a minimal shape per member (id, nickname, ability, moves, level, nature) is saved, as `pv:team-builder:roster` in localStorage; a roster from before 3.1 is migrated from IndexedDB once. Members are fetched again (cached) and the saved choices applied; moves and abilities the species cannot have are dropped. Members that cannot be loaded wait as `pending` and are never lost.
- If a save fails, a one-time toast tells the player to use Export.
- The JSON export is `{ "version": 1, "team": [...] }` in the same shape. Items, Tera types, EVs, IVs, genders and shiny colours do not exist here; the preview says so.
- A link carries `#/team/<code>`. A damaged code is refused by its checksum, a code of a newer version asks for an update. The code never holds text for an API path: ids are looked up in `team-data.json`.
- A QR code is shown up to version 20; above that phones cannot scan it well from a screen.
- The rating score eases toward its target with `requestAnimationFrame` (about 500 ms) whenever the roster changes.

## Key decisions

- **Minimal persisted shape.** Only the id and the user's choices are stored; everything else is re-derived from the cached API, so saves stay tiny and survive data changes.
- **Nothing changes before a button is pressed.** Links and pasted text come from strangers, so they only ever open a preview.
- **`[selected]` on options.** A native `<select>` `[value]` binding does not reliably show a value set during async restore, so each option also binds `[selected]`.
- **Pure rating and type logic.** Scoring, coverage and stat math live in tested `core/utils` and `game/team` modules; the feature is mostly wiring.

## Accessibility & mobile

- The name input has an `aria-label`, the nickname input is labelled per member, the remove button has a label, and level, nature, ability and the type/generation filters sit inside `<label>` elements. Errors use `role="alert"`; the empty state uses `pv-state`.
- Move choices are real buttons that disable at 4 moves; nature direction is shown by ▲/▼ glyphs and colour, and types by text badges.
- The roster is one column on phones, two at `md` and three at `xl`; per-member fields stack and split into columns at `sm`. Hover sprite swaps, count-ups and entrance animation are disabled under `prefers-reduced-motion`.

## Tests

- `team-builder.service.spec.ts`: adding and editing, random generation, checking and replacing teams, swap, undo, persistence.
- `team-builder.spec.ts`: component behaviour including discovery and import/export.
- `team-share/team-share.spec.ts`: share page, shared link, add, replace, errors.
- `game/team/*.spec.ts`, `game/share/qr.spec.ts`: codec and import against thousands of broken inputs, Showdown round trips, crest colours, QR codes that two foreign decoders have read.
- `game/team/team-rating.spec.ts`: rating, grades, suggestions.
- `core/utils/natures.spec.ts`, `core/utils/stat-calculator.spec.ts` and `core/utils/type-chart.spec.ts` cover natures, stats and the type analysis helpers.
