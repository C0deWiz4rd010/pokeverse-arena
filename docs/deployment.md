# Deployment — GitHub Pages

PokéVerse Arena ships to GitHub Pages from a GitHub Actions workflow.

## How it works

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs on pushes and pull requests to `develop` and
`main`, and on manual dispatch. There is **one** production build, with `--base-href=/pokeverse-arena/`; the browser
checks test exactly those files and exactly those files are published. `index.html` is copied to `404.html` (so a
non-hash deep link still loads the app) and `.nojekyll` is added.

Routing uses `withHashLocation()`, so in-app links (`/#/pokedex/...`) need no server rewrites.

## One-time repository setup

In the GitHub repository: **Settings → Pages → Build and deployment → Source:
GitHub Actions**. After that, each push to `develop` (or `main`) redeploys the
live site automatically.

## Live URL

```
https://<owner>.github.io/pokeverse-arena/
```

> If the repository is ever renamed, update the `--base-href` value in the
> workflow to match the new sub-path.

## CI jobs

```
verify ─┐           ┌─ e2e ────────┐
        ├─ build ───┼─ a11y-i18n ──┼─ deploy   (not on pull requests)
        │           └─ lighthouse ─┘
```

| Job | What it enforces |
| --- | ---------------- |
| `verify` | Typecheck (app + specs), lint (with the version check), Prettier, translations, unit tests with coverage thresholds, `npm audit` of production dependencies (critical blocks; high is reported) |
| `build` | The production build for the Pages sub-path, shared by the jobs below |
| `e2e` | The browser acceptance suite ([acceptance.md](acceptance.md)); one retry absorbs a PokéAPI blip |
| `a11y-i18n` | axe in English and German, and the scan for untranslated text |
| `lighthouse` | Mobile audit, median of 3; accessibility ≥ 0.95, best practices ≥ 0.95 and SEO ≥ 0.9 are errors; performance has a floor per page (home 0.75, Team Builder 0.65, Pokédex 0.55, errors) |
| `deploy` | Needs all of the above; runs for `develop` and `main`, queued so that two branches never publish at once |

A newer push cancels the older run of the same ref. Node comes from `.nvmrc`.

Dependabot (`.github/dependabot.yml`) proposes npm and Actions updates weekly against `develop`; Angular and
TypeScript majors are upgraded by hand.
