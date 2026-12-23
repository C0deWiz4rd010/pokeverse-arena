# Acceptance & quality gates

| Gate | Command | Where it runs |
| ---- | ------- | ------------- |
| Typecheck, lint and version check, format, translations | `npm run verify` | CI `verify` job |
| Unit tests and coverage thresholds | `npm run test:ci` | CI `verify` job |
| Production bundle budgets | `npm run build` | CI `build` job |
| Routes × 7 viewports: no console or page errors, no horizontal overflow | `npm run shots` | `npm run accept` |
| Adventure happy path (new game → starter → wild battle → save) | `npm run e2e` | `npm run accept` |
| Offline start through the service worker | `npm run e2e:offline` | `npm run accept` |
| App flows: Pokédex search → detail, a battle to its result, team export, command palette, Squad Doctor, team link into a fresh profile, Damage Calculator, Forms Lab, a training round, a duel to its winner | `npm run e2e:flows` | `npm run accept` |
| axe, English and German: no serious or critical finding | `node tools/with-dist.mjs tools/e2e-axe.mjs` | CI `a11y-i18n` job |
| No untranslated English in the German UI | `node tools/with-dist.mjs tools/i18n-scan.mjs` | CI `a11y-i18n` job |
| Lighthouse (mobile): accessibility and best practices ≥ 95, SEO ≥ 90 (errors); performance: home ≥ 75, Team Builder ≥ 65, Pokédex ≥ 55 (errors) | `npx @lhci/cli@0.14.0 autorun` | CI `lighthouse` job |
| Adventure frame time under CPU throttling | `npm run perf:overworld` | manual |

The coverage thresholds are in `angular.json` (`coverageThresholds`). They cover `src/app` without the files in
`coverageExclude` (Adventure UI, GPU and canvas rendering, dictionaries, DTOs, icon data) and sit about one point below
the measured values: raise them when coverage rises.

## Running the browser acceptance suite

```bash
npm run build
PW_CHANNEL=chrome npm run accept     # omit PW_CHANNEL on CI (uses Playwright's Chromium)
```

`tools/accept.mjs` serves `dist/pokeverse-arena/browser` with `tools/serve-dist.mjs` (gzip, like GitHub
Pages) and runs the browser checks listed above. The offline check uses `pv.localhost` because the service worker
deliberately skips plain `localhost` during development.

CI runs the same suite against the sub-path build in the `e2e` job; it is a required gate for the deploy (with one
automatic retry for network blips). Set `BASE_PATH=/pokeverse-arena/` to test such a build locally.

## Reference numbers (recorded for an earlier release; not re-measured)

* Lighthouse: performance 93–94, accessibility 100, best-practices 100, SEO 91; FCP 1.8 s, LCP 2.8–2.9 s,
  TBT ≈ 110 ms, CLS 0.
* Adventure overworld at 16× CPU throttle: ≈ 33–37 fps in Verdant Town (unthrottled and up to 10×: 58–60 fps).
