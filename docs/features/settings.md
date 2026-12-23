# Settings

One page for everything the player can change about how the app looks, sounds and behaves, at `#/settings`.

## What it does

- **Language**: English or Deutsch.
- **Colours**: the accent palette (Aurora, Ember, Verdant, Sakura, Solar).
- **Sound**: sound effects on/off with volume, and Adventure music on/off with its own volume.
- **Vibration and keys**: haptic feedback (shown only on devices that support vibration) and single-key shortcuts.

The page is reached from the Profile group of the navigation, the card on the Trainer Profile, the footer of every page and
the command palette. Backup, import, data refresh and reset are on the [Trainer Profile](profile.md).

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/features/settings/settings.ts`, `settings.html`, `settings.scss` | Page: pickers, switches and volume sliders. Holds no state of its own. |
| `src/app/core/i18n/i18n.service.ts` | Language and its lazy dictionary. |
| `src/app/core/theme/theme.service.ts` | Accent palettes (`theme:accent`), overrides the `--accent*` tokens on `<html>`; `choices()` lists the palettes the picker offers. |
| `src/app/core/audio/sfx.service.ts`, `music.service.ts` | Sound effects and music: on/off and volume. |
| `src/app/core/haptics/haptics.service.ts` | Vibration on/off. |
| `src/app/core/ui/keyboard.ts` | `ShortcutsService`: single-key shortcuts on/off (WCAG 2.1.4). |

## How it works

- Every control reads a signal of its service and calls that service's setter; the service saves the value, so a change
  applies at once and there is no save button. The storage keys are listed in [../storage.md](../storage.md).
- Music is silent while sound effects are off. A hint next to the switch says so, and also when music is off to save data or
  vibration is off because the device asks for reduced motion.
- "Reset all progress" keeps these preferences (`PREFERENCE_KEYS` in `core/storage/backup.ts`). A new preference needs an
  entry there.

## Accessibility & mobile

- Language and colour pickers are labelled groups of `aria-pressed` buttons, the chosen one also shows a check mark; the
  switches use `role="switch"` with `aria-checked`; both sliders are labelled; hints are linked with `aria-describedby`.
- One column on phones, two from `md` up; every target is at least 44 px high.

## Tests

- `src/app/features/settings/settings.spec.ts`: every picker, switch and slider, the hints, and no haptics switch without
  vibration.
- `src/app/core/theme/theme.service.spec.ts`: palettes, persistence and DOM overrides.
- `src/app/core/storage/backup.spec.ts`: a reset keeps the preferences.
