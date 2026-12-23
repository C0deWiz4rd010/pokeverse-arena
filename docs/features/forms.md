# Forms Lab (`/forms`)

Megas, Primal, regional and other battle-relevant forms against the default form of their species.

## What it does

- Search by name or number, filters for kind, type and generation.
- Default form beside the chosen form: artwork, types, base stats with the difference, new and lost weaknesses and
  resistances, abilities, size. From there to the team, a battle or the Pokémon page.
- Species, form and filters are kept in the address; `?s=<slug>` opens a species. The Pokémon page links here when the
  species has other forms.

## Files

| Path | Responsibility |
| ---- | -------------- |
| `src/app/features/forms/forms.ts` | The page. |
| `src/app/game/forms/compare.ts` | Pure comparison of two forms. |
| `src/app/core/api/form-index.ts` | Loads and checks `public/data/forms.json` (225 forms of 182 species). |
| `tools/gen-form-index.mjs`, `tools/lib/form-names.mjs` | Write that file and the German form names. Run again for new forms. |

## Key decisions

- The data file is shared by all versions of the app, so species and forms newer than the code are skipped, not an error.
- Forms whose name would be the same as another one's (the two Power Construct Zygarde) are left out.
- A form fights as it is for the whole battle; there is no Mega Evolution during a battle.

## Tests

`src/app/game/forms/compare.spec.ts`, `src/app/core/api/form-index.spec.ts`, `src/app/features/forms/forms.spec.ts`.
