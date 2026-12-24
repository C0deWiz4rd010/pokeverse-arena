# Settings

One page for everything the player can change about how the app looks, sounds and behaves, plus backup and reset of the save, at `#/settings`.

## What it does

- **Language**: English or Deutsch.
- **Colours**: the accent palette (Aurora, Ember, Verdant, Sakura, Solar and the ones bought in the [coin shop](shop.md)).
- **Sound**: sound effects on/off with volume, Adventure music on/off with its own volume, and Pokémon cries on/off.
- **Vibration and keys**: haptic feedback (shown only on devices that support vibration) and single-key shortcuts. A line
  below says that movement follows the device's "reduce motion" setting; the app has no switch of its own for it.
- **Battle**: battle speed (1×, 2× or 3×), the battle coach on/off, and battle help: the hints of the first Adventure
  battle once more in the next one. That can be cancelled until the battle begins.
- **Your data**: export every save to `pokeverse-save-<date>.json`, import such a file (after a confirmation it replaces the
  progress on this device), refresh the cached Pokémon data, and, set apart under "Careful!", reset all progress.
- **Save capsules**: named copies of the whole save that stay in this browser, at most five. Each one can be brought back or
  deleted, or saved as a file that "Import save" reads. Before a capsule is brought back, a save is imported or all
  progress is reset, the game keeps a safety copy by itself; the newest three of those stay.
- **What's new**: every release note, folded away at the end of the page. "Read all" on the Home card opens it
  (`#/settings#whats-new`).

The page is reached from the Profile group of the navigation, the card on the Trainer Profile, the footer of every page and
the command palette, which also finds it by what can be done here ("music", "speed", "coach", "backup").

## Files

| Path                                                                         | Responsibility                                                                                                                    |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/features/settings/settings.ts`, `settings.html`, `settings.scss`    | Page: pickers, switches and volume sliders. Keeps battle speed, coach and battle help as signals of its own.                      |
| `src/app/features/settings/save-data.ts`, `save-data.html`, `save-data.scss` | The "Your data" card at the end of the page.                                                                                      |
| `src/app/features/settings/save-data.service.ts`                             | `SaveDataService`: export, import, data refresh and reset.                                                                        |
| `src/app/features/settings/capsules.ts`, `capsules.html`, `capsules.scss`    | The "Save capsules" card after "Your data".                                                                                       |
| `src/app/features/settings/capsules.service.ts`                              | `CapsulesService`: keep, bring back, save as a file and delete, with questions and messages.                                      |
| `src/app/features/settings/capsule.store.ts`                                 | `CapsuleStore`: copies the save into the IndexedDB database `pokeverse-capsules`; no call throws.                                 |
| `src/app/features/settings/after-reload.ts`                                  | The message after a bring back, an import or a reset.                                                                             |
| `src/app/game/save/capsules.ts`                                              | Names, limits and order of capsules, and which safety copy makes room for a new one.                                              |
| `src/app/features/whats-new/whats-new-list.ts`                               | The "What's new" section at the end of the page.                                                                                  |
| `src/app/features/whats-new/notes.ts`                                        | The release notes in English and German, written by hand for each release.                                                        |
| `src/app/core/storage/backup.ts`                                             | `buildBackup`, `parseBackup`, `applyRestore`, `resetProgress`: which keys count, validation, rollback.                            |
| `src/app/core/update/page-reload.ts`                                         | `PAGE_RELOAD`: reloads the page, replaceable in specs.                                                                            |
| `src/app/core/i18n/i18n.service.ts`                                          | Language and its lazy dictionary.                                                                                                 |
| `src/app/core/theme/theme.service.ts`                                        | Accent palettes (`theme:accent`), overrides the `--accent*` tokens on `<html>`; `choices()` lists the palettes the picker offers. |
| `src/app/core/audio/sfx.service.ts`, `music.service.ts`                      | Sound effects and music: on/off and volume.                                                                                       |
| `src/app/core/audio/cry.service.ts`                                          | Pokémon cries on/off (`cry:muted`), shared with the mute button in the Pokédex.                                                   |
| `src/app/core/battle/battle-speed.ts`                                        | Reads and writes the battle speed (`pv:battle:speed`); a bad value counts as 1×.                                                  |
| `src/app/core/battle/coach-preference.ts`                                    | Reads and writes the coach choice (`pv:battle:coach`); on until switched off.                                                     |
| `src/app/core/haptics/haptics.service.ts`                                    | Vibration on/off.                                                                                                                 |
| `src/app/core/ui/keyboard.ts`                                                | `ShortcutsService`: single-key shortcuts on/off (WCAG 2.1.4).                                                                     |

## How it works

- There is no save button: every change is stored and applies at once. The storage keys are listed in
  [../storage.md](../storage.md).
- Most controls read a signal of their service and call its setter; the service saves the value.
- Battle speed and coach have no service, only the two helper files in `core/battle/`. The page reads them once when it
  opens and keeps them in its own signals. The speed chip in a battle and the coach card use the same helpers, so each
  picks up the last choice when it is created.
- "Explain my next battle" writes `wanted` to `tutorial:battle`, which the next Adventure battle reads when it begins; a
  running one is left alone. "Cancel" removes the key, so the battle decides by itself again: hints only for someone who
  has never fought. The row also follows changes made in another tab.
- Music is silent while sound effects are off. A hint next to the switch says so, and also when music is off to save data or
  vibration is off because the device asks for reduced motion.
- "Reset all progress" keeps these preferences (`PREFERENCE_KEYS` in `core/storage/backup.ts`). A new preference needs an
  entry there.
- Import, reset and bringing back a capsule start with `SaveDataService.beginReplace`: the other open tabs write their last
  state and stop writing (`SaveService.holdOthers`), a team still kept in IndexedDB moves into the save, then the
  `SaveService` is sealed until the page has reloaded. So no open mode (the Adventure saves on `pagehide`) can write its old state back. If a restore fails, the
  previous save is put back and saving goes on.
- Bringing back a capsule: its content passes `parseBackup` like an imported file. If parts of it are damaged or come from a
  newer version, the question says that they will be missing; if nothing is usable, the capsule is refused. After the
  question `beginReplace` runs, the safety copy is stored, and only then `applyRestore`. Without a complete safety copy
  nothing changes. The settings in a capsule are left out, so today's stay.
- Import and reset make the safety copy the same way, between `beginReplace` and the first change (`beginSafely`). Where a
  complete one cannot be made, everything goes on as before and a second question asks whether to go on without it; after a
  yes the game still tries to keep what it can. After the reload a message says what was done and where the last game is
  (`after-reload.ts`). `SaveDataService.busy` lets only one of keep, bring back, import and reset
  run at a time.
- A game that was only opened has nothing to keep: `hasProgress` ignores the zeros, empty lists and the unmet rival that the
  app stores at the start. So repeated resets never push the copy of the real game out with empty ones. A new start value
  that is not blank needs an entry there.
- "Save as file" downloads the stored copy unchanged after `parseBackup` accepted it, settings included. The file is named
  after the day and the name of the capsule.
- Limits are checked in the same IndexedDB transaction that writes, so two tabs cannot exceed them together. The player's own
  capsules never go by themselves, and a reset keeps all capsules.
- Once the save is replaced the other tabs reload (`SaveService.announceReplaced`); if it was not, they go on saving
  (`releaseOthers`), and by themselves after 15 seconds in case the tab that asked was closed. A tab that hears of it too
  late only stops writing, so its last steps are missing from the safety copy.
- State that is not written at every change registers with `SaveService.onCopy`, so exports and capsules hold it. If the
  storage is full, both take the last values from memory (`EnvelopeStore.unwritten`); an export that still lacks the last
  steps says so.
- Export takes every key the app owns, so what a new feature stores through `SaveService` is included without a change here;
  [../storage.md](../storage.md) lists what is left out.
- Offline the Pokémon data is not refreshed: the cache is all there is.
- The release notes do not come from the changelog and not from the dictionary: a release with something to try needs its
  own entry in `notes.ts`, in both languages (see "Release" in [CONTRIBUTING.md](../../CONTRIBUTING.md)).

## Accessibility & mobile

- Language and colour pickers are labelled groups of `aria-pressed` buttons, the chosen one also shows a check mark; the
  switches use `role="switch"` with `aria-checked`; both sliders are labelled; hints are linked with `aria-describedby`.
- Battle speed is a labelled radio group (`pvRadioGroup`): one tab stop, arrow keys, Home and End move and choose. The
  chosen speed also shows a check mark.
- The file input stays out of the tab order; a real button opens it. While the data refresh runs its button is
  `aria-disabled` and keeps the focus.
- One column on phones, two from `md` up, with "Your data" as a full-width card below; every target is at least 44 px high.

## Tests

- `src/app/features/settings/settings.spec.ts`: every picker, switch and slider, arrow keys on the battle speed, battle
  help wanted, cancelled and used up in another tab, the hints, and no haptics switch without vibration.
- `src/app/features/settings/save-data.spec.ts`: export, import and reset with their confirmations and errors, the safety
  copy before import and reset and the question when it cannot be made, no old
  Adventure save or team after a restore or a reset, data refresh on- and offline.
- `src/app/features/settings/capsules.spec.ts`: keep, delete, save as a file and import it, bring back; the safety copy comes first, full storage, roll
  back, damaged capsules, no IndexedDB, and an open Adventure that must not write itself back.
- `src/app/features/settings/capsule.store.spec.ts`, `src/app/game/save/capsules.spec.ts`: all-or-nothing writes, two tabs at
  once, limits, names and damaged rows.
- `src/app/features/whats-new/whats-new-list.spec.ts`, `notes.spec.ts`: the list in both languages, opened by the link;
  order, versions and length of the notes.
- `src/app/core/battle/battle-speed.spec.ts`: stored speeds and bad values.
- `src/app/features/command-palette/command-palette.spec.ts`: the page is found by what can be changed on it, in English and
  German.
- `src/app/core/theme/theme.service.spec.ts`: palettes, persistence and DOM overrides.
- `src/app/core/storage/backup.spec.ts`: a reset keeps the preferences.
