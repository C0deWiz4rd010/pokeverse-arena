# Settings

One page for everything the player can change about how the app looks, sounds and behaves, at `#/settings`.

## What it does

- **Language**: English or Deutsch.
- **Colours**: the accent palette (Aurora, Ember, Verdant, Sakura, Solar).
- **Sound**: sound effects on/off with volume, Adventure music on/off with its own volume, and Pokémon cries on/off.
- **Vibration and keys**: haptic feedback (shown only on devices that support vibration) and single-key shortcuts. A line
  below says that movement follows the device's "reduce motion" setting; the app has no switch of its own for it.
- **Battle**: battle speed (1×, 2× or 3×) and the battle coach on/off.

The page is reached from the Profile group of the navigation, the card on the Trainer Profile, the footer of every page and
the command palette, which also finds it by what can be changed here ("music", "speed", "coach"). Backup, import, data
refresh and reset are on the [Trainer Profile](profile.md).

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/features/settings/settings.ts`, `settings.html`, `settings.scss` | Page: pickers, switches and volume sliders. Keeps only the battle speed and the coach choice as signals of its own. |
| `src/app/core/i18n/i18n.service.ts` | Language and its lazy dictionary. |
| `src/app/core/theme/theme.service.ts` | Accent palettes (`theme:accent`), overrides the `--accent*` tokens on `<html>`; `choices()` lists the palettes the picker offers. |
| `src/app/core/audio/sfx.service.ts`, `music.service.ts` | Sound effects and music: on/off and volume. |
| `src/app/core/audio/cry.service.ts` | Pokémon cries on/off (`cry:muted`), shared with the mute button in the Pokédex. |
| `src/app/core/battle/battle-speed.ts` | Reads and writes the battle speed (`pv:battle:speed`); a bad value counts as 1×. |
| `src/app/core/battle/coach-preference.ts` | Reads and writes the coach choice (`pv:battle:coach`); on until switched off. |
| `src/app/core/haptics/haptics.service.ts` | Vibration on/off. |
| `src/app/core/ui/keyboard.ts` | `ShortcutsService`: single-key shortcuts on/off (WCAG 2.1.4). |

## How it works

- There is no save button: every change is stored and applies at once. The storage keys are listed in
  [../storage.md](../storage.md).
- Most controls read a signal of their service and call its setter; the service saves the value.
- Battle speed and coach have no service, only the two helper files in `core/battle/`. The page reads them once when it
  opens and keeps them in its own signals. The speed chip in a battle and the coach card use the same helpers, so each
  picks up the last choice when it is created.
- Music is silent while sound effects are off. A hint next to the switch says so, and also when music is off to save data or
  vibration is off because the device asks for reduced motion.
- "Reset all progress" keeps these preferences (`PREFERENCE_KEYS` in `core/storage/backup.ts`). A new preference needs an
  entry there.

## Accessibility & mobile

- Language and colour pickers are labelled groups of `aria-pressed` buttons, the chosen one also shows a check mark; the
  switches use `role="switch"` with `aria-checked`; both sliders are labelled; hints are linked with `aria-describedby`.
- Battle speed is a labelled radio group (`pvRadioGroup`): one tab stop, arrow keys, Home and End move and choose. The
  chosen speed also shows a check mark.
- One column on phones, two from `md` up; every target is at least 44 px high.

## Tests

- `src/app/features/settings/settings.spec.ts`: every picker, switch and slider, arrow keys on the battle speed, the
  hints, and no haptics switch without vibration.
- `src/app/core/battle/battle-speed.spec.ts`: stored speeds and bad values.
- `src/app/features/command-palette/command-palette.spec.ts`: the page is found by what can be changed on it, in English and
  German.
- `src/app/core/theme/theme.service.spec.ts`: palettes, persistence and DOM overrides.
- `src/app/core/storage/backup.spec.ts`: a reset keeps the preferences.
