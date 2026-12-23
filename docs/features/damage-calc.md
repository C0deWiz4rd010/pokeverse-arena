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

From reading the code; the games' side is from game knowledge and was not checked against a
reference.

Probably bugs (to be fixed separately, because golden-master hashes change):

1. Guts boosts special moves too (games: Attack only).
2. Gyro Ball and Electro Ball ignore paralysis, Choice Scarf, Tailwind and weather speed.
3. The Tera 60-power floor also lifts variable-power moves.

Simplifications:

4. Burn halves the Attack stat before the formula (games: a late damage modifier).
5. All final modifiers are multiplied as decimals and rounded once, so Life Orb, type items and
   Expert Belt can be off by 1.
6. Terrain boost, Thick Fat and Tough Claws act on final damage.
7. Grassy Terrain does not weaken Earthquake, Bulldoze or Magnitude.
8. Solar Beam is not weakened in rain, sand or snow.
9. No special formulas for Psyshock, Body Press, Foul Play, Facade, Hex, Acrobatics, Freeze-Dry,
   Weather Ball, Terrain Pulse, Tera Blast, Brick Break, Sacred Sword and others.
10. Only the abilities and items in `game/engine` exist (no Filter, Solid Rock, Skill Link, resist
    berries and so on).
11. One ability per Pokémon by default; all IVs 31, no EVs.
12. No Stellar Tera type.
