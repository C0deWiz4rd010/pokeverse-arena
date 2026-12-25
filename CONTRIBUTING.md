# Contributing

## Setup

You need Node (`engines` in `package.json`; `.nvmrc` names the major that CI uses) and npm.

```bash
npm ci
npm start                              # http://localhost:4200
npx playwright install chromium        # once, for the browser checks (or set PW_CHANNEL=chrome)
                                       # test browsers draw without the graphics card; only the
                                       # perf-* tools need it: PW_GPU=1
```

## Checks

`npm run verify` runs typecheck (app and specs), lint (with the version check), formatting, translations, unit tests
with coverage thresholds and the production build. It must be green before a commit. Single jobs:
`npm run verify -- lint format`.

Browser checks need a build first (`npm run build`):

```bash
npm run accept                                       # routes x viewports, adventure, app flows, offline
node tools/with-dist.mjs tools/e2e-axe.mjs           # accessibility, English and German
node tools/with-dist.mjs tools/i18n-scan.mjs         # English text left in the German UI
```

More in [docs/acceptance.md](docs/acceptance.md).

## Conventions

- Standalone components, signals, `OnPush`, zoneless. Strict TypeScript; lint has zero warnings.
- Game rules are pure functions in `src/app/game/**` (no Angular, seeded RNG) and have specs.
- Persistence goes through `SaveService` / `appStore`; add new keys to [docs/storage.md](docs/storage.md).
- Every user-visible string is translatable ([docs/i18n.md](docs/i18n.md)).
- Mobile first, reduced motion respected, real buttons and labelled controls
  ([docs/mobile-first.md](docs/mobile-first.md)).
- Specs: shared builders are in `src/testing/`. `src/testing/setup.ts` runs before every spec file and, after each
  test, restores mocks, timers and stubbed globals and clears storage, so stub inside `beforeEach` or the test. Spec
  files share one window; remove your own event listeners and DOM nodes.

## Add a page

1. Create the standalone component under `src/app/features/<name>/`.
2. Add a lazy route with a `title` in `src/app/app.routes.ts`.
3. Add an entry to `APP_PAGES` in `src/app/core/pages/app-pages.ts` (`group` puts it in the navigation) and one with
   the same path to `PAGE_DETAILS` in `page-details.ts` (search words and, optionally, the Home card). Navigation,
   command palette and Home are built from these two; a spec checks that they match.
4. Add the German texts, a spec and a document in `docs/features/`.

## Add a translation

1. Write the English text through the `t` pipe or `I18nService`; the English text is the key.
2. Add the German entry to the matching `src/app/core/i18n/de.*.ts` file.
3. `npm run i18n:check`, then the German scan above. Plurals, parameters and names: [docs/i18n.md](docs/i18n.md).

## Add an Adventure map

1. Create `src/app/game/rpg/maps/<id>.ts`: equal-length ASCII rows parsed with `parseTiles` (symbols in
   `legend.ts`) and a `MapDef` (warps, signs, NPCs, items, optional encounters).
2. Register it in `maps/index.ts`.
3. Add warps in both directions.
4. Add German texts for names and dialogue to `de.data.rpg.ts`.
5. `npm test`: `maps.spec.ts` and `integrity.spec.ts` check sizes, warp targets and that everything is reachable.

## Branches (Git Flow)

- `develop` is the integration branch, `main` is production. Tags are `vX.Y.Z`.
- Once per clone: `git config gitflow.branch.master main`, `git config gitflow.branch.develop develop`,
  `git config gitflow.prefix.versiontag v`, then `git flow init -d`.
- One step is one `feature/<step>` branch with one commit, fast-forwarded into `develop` (`git flow feature finish`).
  Work in the project folder itself: no git worktrees, no second copy.
- After a big part: `git flow release start X.Y.Z`, `git flow release finish X.Y.Z`. Both branches publish the same site,
  so push `main` and the tag first, wait for its run, then push `develop`.

## Release

1. Set the same version in `package.json`, `package-lock.json` (`npm install --package-lock-only`) and
   `src/app/core/version.ts`.
2. Add a `## vX.Y.Z — date` entry at the top of [docs/changelog.md](docs/changelog.md). `npm run lint` fails when
   these four disagree (`tools/check-version.mjs`).
3. If players can try something new, add an entry in English and German at the top of
   `src/app/features/whats-new/notes.ts`. Without it the "What's new" card says nothing about the release.
4. `npm run verify`, commit, push to `develop`. CI verifies and, if everything passes, publishes the site
   ([docs/deployment.md](docs/deployment.md)).
