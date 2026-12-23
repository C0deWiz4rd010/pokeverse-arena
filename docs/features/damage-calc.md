# Damage calculator (`/damage-calc`)

How hard does one Pokémon's move hit another? The page never restates a damage rule: the core
(`game/calc/damage-calc.ts`) builds two battle sides and a field and runs the engine's own hit loop
on clones, with dice that are told which of the 16 rolls to take. `damage-calc.spec.ts` compares it
with real turns of `Battle`; a change to the dice methods `resolveHits` or `applyAftermath` call
shows up there.

## What it covers

- Species by name or number, or a member of the own team with the set a battle would really use.
- Level, nature, ability, held item, HP left, stat stages, Tera on/off, status (attacker).
- Weather and terrain (from abilities or by hand), screens, critical hit.
- Damage range of a use, the 16 values of the first strike, chance of a knock-out after 1 to 4 uses.

## Address

`?a=&d=&m=` (Pokémon ids, move slug) or `?slot=` (0..5 in the stored team). Anything outside the
whitelist in `calc-link.ts` is ignored. A target taken from the team is written as its Pokémon id,
so a reload shows that species with its default set. Another link opened while the page is showing
replaces the fight; the plain address (menu) keeps it.

## Left out

The range of a multi-hit move covers every order of rolls, because strikes stop when the target
faints. Misses are not counted, so for a move that can miss the page says "if it hits" instead of
"always".

End-of-turn effects, misses and chance effects, boss barriers, gym fields, omens and relics, EVs and
IV choice.

## Where the engine differs from the games

These rules were checked on 2026-12-23 against Pokémon Showdown and the Smogon damage calculator
(Gen 9), and the engine follows them since v3.5.1:

- Guts boosts Attack only, never Sp. Atk.
- Gyro Ball and Electro Ball use the Speed after stat stages, Choice Scarf, weather abilities,
  Tailwind and paralysis. Trick Room does not count.
- Speed is rounded down at every step, so two rounded Speeds can tie.
- After Terastallizing, a move of the Tera type that is still at 60 power or less after all power
  boosts (Technician, Sheer Force, Tough Claws, type items, Muscle Band, Wise Glasses, terrain) hits
  with exactly 60. Variable-power, priority and multi-hit moves are never lifted.
- After Terastallizing, Adaptability boosts only the Tera type; the old types stay at ×1.5.

The page has no switch for Tailwind and no status for the target, so it cannot show those two cases.

Simplifications that remain. This list comes from reading the code; the games' side is from game
knowledge unless the point says otherwise.

1. Burn halves the Attack stat before the formula (games: a late damage modifier).
2. All final modifiers are multiplied as decimals and rounded once, so Life Orb, type items and
   Expert Belt can be off by 1.
3. Terrain boost, type items, Muscle Band, Wise Glasses and Tough Claws count as power for the Tera
   floor but are multiplied onto the final damage, like Thick Fat.
4. Power boosts are rounded as decimals, so Sheer Force can be off by 1 power (checked).
5. Mold Breaker does not ground a Levitate target for terrain (checked).
6. Grassy Terrain does not weaken Earthquake, Bulldoze or Magnitude.
7. Solar Beam is not weakened in rain, sand or snow.
8. No special formulas for Psyshock, Body Press, Foul Play, Facade, Hex, Acrobatics, Freeze-Dry,
   Weather Ball, Terrain Pulse, Tera Blast, Brick Break, Sacred Sword and others.
9. Only the abilities and items in `game/engine` exist (no Filter, Solid Rock, Skill Link, resist
   berries and so on).
10. One ability per Pokémon by default; all IVs 31, no EVs.
11. No Stellar Tera type.
