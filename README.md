<div align="center">

# ⚡ PokéVerse Arena

**A Pokémon fan project: Pokédex, tools and several games in the browser, built on the [PokéAPI](https://pokeapi.co/).**

Advanced interactive Pokédex · Type Lab · Team Builder · Turn-based Battles ·
Arena · Tournaments · Ascension Spire · Odyssey · World Explorer · Fusion Lab · Contests

Built with **Angular 22** · **Signals** · **PixiJS** · **Three.js** · **IndexedDB** · English and German

</div>

---

## ✨ Features

- **⌘K Command Palette** — press `Ctrl+K` anywhere to jump to
  any page, run quick actions, revisit recent Pokémon or fuzzy-find any Pokémon
  by name/number — fully keyboard-driven.
- **Accent themes** — five curated color palettes (Aurora, Ember, Verdant,
  Sakura, Solar), switchable on the Trainer Profile and persisted.
- **Achievement toasts** — unlocking any milestone pops a celebratory
  notification, no matter which mode earned it.
- **Daily Challenge** — one seeded battle per day, identical for every trainer;
  win to build a day streak (first attempt counts, retries are for fun) and
  share a Wordle-style emoji recap of your run.
- **Interactive Pokédex** — search, filter, infinite scroll, shiny toggle, base-stat
  radar, abilities, moves, evolution tree, compare — with shimmer skeleton loading.
- **Type Lab** — interactive type chart, attacker/defender calculator, team
  weakness analyzer.
- **Team Builder** — build teams of 1–6, pick level/nature/ability/moves/item,
  move-legality validation, JSON export/import.
- **Battle Engine** — one deterministic, seeded turn core shared by 1v1 duels and 3v3 party battles: STAB, type effectiveness,
  crits, status, stat stages, 41 abilities, 42 held items, weather/terrain/hazards, screens, Tailwind, Trick Room, Substitute,
  Taunt/Encore/Protect, confusion, pivots, Terastallization — pure & unit-tested, guarded by a replay golden master.
- **Battle Arena (PixiJS)** — animated sprites, HP bars, damage numbers, attack
  particles, screen shake.
- **Arena** — challenge eighteen type-themed gym leaders, earn badges and become
  Champion (progress saved locally).
- **Tournaments** — ten modes in knockout, round-robin or Swiss formats with a persistent rival, pick'em and history;
  auto-sim or play each 3-v-3 match yourself (switching, Tera, pivots).
- **Ascension Spire** — a seeded 15-floor roguelike climb with relics, shops and chimera bosses. **Odyssey** — an endless
  seeded march through eight biomes: daze-catch foes, level and evolve on the way, and unlock every catch as a starter.
  Both resume after a reload ("Continue run").
- **Stat Showdown** — a quick higher-or-lower duel on base stats with a streak and a shareable result.
- **World Explorer** — roam the nine regions, browse each one's native Pokédex and
  find where any Pokémon first appeared.
- **Fusion Lab** — splice any two Pokémon into a brand-new species: spliced
  name, blended typing, head/body-weighted stats, a re-tinted palette and a
  two-voice chimera cry — deterministic, shareable via `?head=&body=` links and
  collectable in a persistent Fusion Dex.
- **Contest Hall** — blend berries into Poffins to raise contest conditions, then
  dazzle the judges in multi-round appeals against seeded rivals.
- **Adventure (RPG)** — a top-down tile-world story with four gyms, quests,
  fishing, one-way ledges, shiny wilds, day/night encounters, save slots and
  gamepad support.
- **Deutsch / English** — the whole UI in both languages, switchable any time (`DE | EN`), including NPC dialogue,
  battle log, items, quests and German Pokédex entries.
- **Sound & haptics** — synthesised sound effects (volume/mute in the profile) and vibration on hits, catches and level-ups.
- **Installable, offline-first PWA** — the app shell is precached on the first visit, PokéAPI data and sprites are cached,
  and the app starts without a network.
- **Responsive & accessible** — fluid layouts from 320 px phones (portrait and landscape) to ultrawide, safe areas,
  focus-trapped dialogs, WCAG-AA contrast, `prefers-reduced-motion` respected throughout.

## 🚀 Quick start

```bash
npm ci
npm start          # http://localhost:4200
```

| Script | What it does |
| ------ | ------------ |
| `npm start` | Dev server |
| `npm test` | Unit tests (Vitest), watch mode |
| `npm run test:ci` | Unit tests once, with coverage thresholds |
| `npm run typecheck` | `tsc` for app and specs |
| `npm run lint` | Version check, then ESLint |
| `npm run format` / `format:check` | Prettier |
| `npm run i18n:check` / `i18n:scan` | German dictionary check / scan of the built app |
| `npm run build` | Production build (plus service worker stamping) |
| `npm run serve:dist` | Serve the build |
| `npm run verify` | All of the above gates and the build |
| `npm run accept` | Browser acceptance on the build |
| `npm run e2e`, `e2e:flows`, `e2e:offline`, `e2e:axe` | Single browser checks |
| `npm run shots` | Screenshots of every route |
| `npm run perf:overworld` | Adventure frame-time measurement |

Contributing, conventions and release steps: [CONTRIBUTING.md](CONTRIBUTING.md).

## 🧱 Architecture

Angular 22 standalone components with signals, pure game logic in `src/app/game/`, PixiJS and Three.js loaded lazily,
saves in `localStorage` and an IndexedDB cache for PokéAPI data. See [docs/architecture.md](docs/architecture.md).

## 📚 Documentation

- [`docs/architecture.md`](docs/architecture.md) — folder structure, principles, data flow.
- [`docs/features/`](docs/features/README.md) — one document per feature.
- [`docs/storage.md`](docs/storage.md) — everything the app stores in the browser.
- [`docs/i18n.md`](docs/i18n.md) — the English/German layer.
- [`docs/pwa.md`](docs/pwa.md), [`docs/mobile-first.md`](docs/mobile-first.md), [`docs/tech-decisions.md`](docs/tech-decisions.md).
- [`docs/acceptance.md`](docs/acceptance.md) — quality gates. [`docs/deployment.md`](docs/deployment.md) — CI and Pages.
- [`docs/roadmap.md`](docs/roadmap.md) and the current [plan](docs/plan-v3.2.md).
- [`docs/changelog.md`](docs/changelog.md) — release notes; [`docs/archive/`](docs/archive/) — finished plans.

## 🙏 Data and credits

- Pokémon data, sprites and cries: [PokéAPI](https://pokeapi.co/) and its sprite and cry repositories.
- Avatars: [DiceBear](https://www.dicebear.com/).
- Icons: [Lucide](https://lucide.dev) (ISC).
- Adventure art and sound: CC0 packs, listed file by file in [public/rpg/LICENSE.md](public/rpg/LICENSE.md).

## Legal

This is an unofficial, non-commercial fan project. It is not affiliated with, endorsed by or sponsored by Nintendo,
Game Freak, Creatures or The Pokémon Company. Pokémon and Pokémon character names are trademarks of their owners.

No licence has been chosen for this repository, so no permission to reuse its code is granted beyond what the law
and the hosting service allow. Third-party material keeps its own licence.
