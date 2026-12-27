# Changelog

All notable, user-facing changes to PokéVerse Arena. Versions follow
[semver](https://semver.org/); the app version is surfaced in the footer and
kept in sync between `package.json` and `src/app/core/version.ts`.

## v3.12.1 — 2026-12-27

**Rift Hunter: a second look at the Daily Run**

- **A lost picture no longer stops the Daily Run.** When the browser had taken the picture away on the start page, the first room stood still and the try of the day was used up.
- **What you were shown is what you get:** when midnight passes or another tab plays on while the room loads, nothing is booked and the page says that something has changed.
- **No promise of coins that the daily limit would cut;** the page says that the run can be finished tomorrow instead.
- **Large text on phones:** "Start today's run" stands beside its Pokémon, and only the button to go on stays at the lower edge. `rift-fit` now measures these bars as well.

## v3.12.0 — 2026-12-27

**Rift Hunter: risk levels, Daily Run and collector's book (D-10)**

- **Daily Run:** one try a day with the same Pokémon, map and waves for everybody, 20 coins per zone and 20 for the win within the daily limit. It lives in a slot of its own (`modes:rift:dayrun`) beside a free run. The first restart of a room is free, the second costs half the HP, the third ends the run.
- **Risk levels 1 to 5** for free runs after the first win: each adds a rule and 10 % more Rift shards above the first 15. A win at the highest open level opens the next.
- **Collector's book** with 55 cards, items, foes and bosses, plus your wins; three achievements (first win, six Pokémon, risk 3).
- **Fixes on the way:** a room whose picture does not load costs neither the day nor a restart; an impossible day in a save no longer blocks the page; heal cards show the halved value at high risk.
- **Size:** the Rift page was slimmed by about 8 kB before anything was added.

## v3.11.2 — 2026-12-27

**Rift Hunter: the Rift Camp (D-9)**

- **Rift Camp:** spend your Rift shards on twelve more Pokémon, two packs with two items each, and three kinds of help with three levels (more HP, new cards, Sparks to start with). What you buy counts from the next run on. 840 shards buy everything.
- **Rift shards:** the bosses give 5, 15 and 25 instead of 10, 15 and 20, so that a whole run pays more than quitting early. A win brings as many as before.
- **Start page:** the button that starts a run stays in sight, however many Pokémon there are.
- **Two tabs:** when two tabs save in the same moment, neither loses what the other one wrote. This holds for all modes.

## v3.11.1 — 2026-12-27

**Hatchery: reputation, heir and family tree (E4-4b)**

- **Reputation:** the points of all finished runs open five gifts for free runs, from more Pokémon to choose from to a Power Bracer at the start. What you have earned so far counts.
- **Heir:** on the closing day of a free run you can choose one Pokémon that hatched. It keeps its moves, its nature and four fifths of its values and comes along to your next free runs.
- **Family tree** with your last 100 heirs, and **three achievements** for long breeding chains and a perfect handover.
- **Fixed:** in very rare runs the tip asked for a lesson that was already learnt, and the big order was lost.
- **Offline:** the German dictionary has grown past the size up to which the app keeps files for offline use, so the limit is higher now. Without this the app would have started in English without a network. `accept.mjs` repeats only the check that failed.

## v3.11.0 — 2026-12-27

**New mode: Rift Hunter (D-7)**

- **Rift Hunter** is on Play, in the menu and in the search. Choose one of six Pokémon, fight in real time through 15 rooms, take a card after every fight and beat three bosses.
- **Tutorial and help:** a short lesson for touch, keyboard or gamepad that waits for you and can be skipped. The help explains controls, warnings, cards and what to do when it is too hard.
- **Runs are saved** between the rooms, so you can go on later. The result shows room, time, foes and cards. The first win pays 100 coins within the daily limit.
- **Fixed:** the outcome of a fight counts at once, also when the page is closed right after it.

## v3.10.1 — 2026-12-27

**Daily Hatchery (E4-4a)**

- **Daily Hatchery:** once a day, six weeks with six fixed Pokémon, the same for everyone. Closed with at least one delivery it pays 40 to 80 coins within the daily limit of all modes. It has its card on Play and counts in the diary.
- **The first weeks are explained:** the page says why no order can be delivered yet and what to do meanwhile.
- **Fixed:** a tab that was closed at the wrong moment while a free run replaced the daily one could leave the day open for a second try (Hatchery, Dex Poker, Safari).
- **Fixed:** an unfinished daily run from an earlier day no longer promises coins when the daily limit is already reached.

## v3.10.0 — 2026-12-27

**New mode: Hatchery (E4-3b)**

- **Hatchery** is on Play, in the menu and in the search. Choose six Pokémon, find pairs that fit, pass on moves and natures, and fill the orders of your clients in twelve weeks.
- **A sheet for every Pokémon** shows its nature, values, moves and parents. From there you give it an item, have it judged or sell it.
- **Result** with stars, points, the longest breeding chain and your best run. Who hatched joins your collection.
- **Keyboard and gamepad** work through the whole run; the keys are shown on larger screens.
- **Fixed:** on a phone held sideways, long names in the Safari no longer push the ways under the navigation.

## v3.9.4 — 2026-12-27

**Rift Hunter: comfort and accessibility (D-8, not linked yet)**

- **Rift Hunter** (reachable by address only) has options: slower tempo, longer warnings, less damage, attacks that fire by themselves, swapped sides, a calm view, strong outlines and vibration. They are kept on the device and open from the start page, the pause and the result.
- **A start page** comes before the first room and says plainly that the fights cannot be played with a screen reader.
- **Fixed:** a picture that was lost for a moment in a fight comes back with a countdown.

## v3.9.3 — 2026-12-26

**Hatchery: the page (E4-3a, not linked yet)**

- **Hatchery** (reachable by address only): choose six animals, pair them in the nest, train them and fill the orders of your clients in twelve weeks. The page says what an order still needs, what hatches next week and why two animals do or do not fit; a tip is always one press away.
- **Fixed:** long headings in the windows of Dex Poker wrap instead of running out of the window.

## v3.9.2 — 2026-12-26

**Rift Hunter: three bosses (D-6b, not linked yet)**

- **Rift Hunter** (reachable by address only): Snorlax, Steelix and Giratina wait at the end of the three zones, each with announced attacks, a second phase and a bar of its own. Every attack leaves a safe place and time to react.
- **Balance:** several Pokémon, boons and sets were adjusted after thousands of simulated runs.

## v3.9.1 — 2026-12-26

**Dex Poker: combo book, stakes and achievements (E3-4b)**

- **Eight stakes per deck** for free runs: a win opens the next one. Each says in one sentence what gets harder. They bring no coins, they show how good you are.
- **Combo book:** 55 combos of colors, types, shapes and egg groups with your best size of each. It has its own address, and the back button works as expected.
- **Three achievements:** five cards of one color, a win with a deck of one type, and 5000 points with one hand. Earlier runs count at once.
- **Share your Daily Dex Poker** as 15 squares, without naming a card.
- **Fixed:** a question with large text on a low screen can be scrolled, so both answers can be reached. On a phone held sideways the start buttons of Dex Poker no longer lie under the navigation.

## v3.9.0 — 2026-12-26

**New mode: Dex Poker, with a daily run (E3-4a)**

- **Dex Poker is public:** play up to five Pokémon cards that share a color, a type, a shape or an egg group, beat 15 rounds with five bosses, and make the deck better in the shop. By touch, keyboard or gamepad. It stands on Play, in the menu and in the search.
- **Daily Dex Poker:** one run a day, the same for everybody. It pays 30, 60 or 100 coins within the shared limit of 150 a day; the card says how many are still possible and why.
- **Coins are never lost when the browser refuses to save:** in Daybook, Safari and Dex Poker they are paid as soon as saving works again.
- **Search:** pages whose name matches come first, so "poker" opens Dex Poker and not the Odyssey.

## v3.8.3 — 2026-12-26

**Dex Poker: gamepad, sound and first hints (E3-3b, not linked yet)**

- **Dialogs with a gamepad:** after a click with the mouse, the focus ring was missing when a dialog opened or closed. Poker shows it now; other pages can switch it on.
- **Dex Poker** (reachable by address only): gamepad, sounds, moving cards, a clear board for the points and three short hints for the first run.

## v3.8.2 — 2026-12-26

**Safari: ranks, equipment and the Safari book (E2-4b)**

- **Five ranks** for free expeditions: fewer balls, more risk, and from rank 4 on Pokémon that run away. 2 stars on the highest open rank open the next one.
- **Six pieces of equipment** for 3 to 50 stars in all, among them binoculars that show who waits on each way at the next step.
- **Safari book:** every region, area and species, with a shadow for everybody still missing. It has its own address, and the back button works as expected.
- **Three achievements:** 1000 points in one expedition, a complete area, and ten expeditions with a star and without a scare.
- **Stars earned since v3.8.0 count at once.** The daily run stays the same for everybody: rank 1, no equipment.
- **Fixed:** an expedition given up while the browser refuses to save no longer loses its catches; the new one waits instead.

## v3.8.1 — 2026-12-26

**Safari: the daily run with coins (E2-4a)**

- **Safari of the day:** one expedition a day in a region that is the same for everybody. It pays 40 coins and 10 more for each star, within the shared limit of 150 a day. A card on the start page and one under "Today" show whether it is open, running or done, with your streak.
- **Giving up is asked first:** it earns no coins, and there is no second try. A run left open over midnight can still be finished.
- **Diary and shop** know the Safari: finished expeditions are counted, and "How do I get coins?" names it.
- **Fixed for all daily modes to come:** a damaged day record no longer costs the coins of a run.

## v3.8.0 — 2026-12-25

**Safari Expedition: a new mode (E2-3)**

- **New on the Play page: the Safari Expedition.** Pick one of 8 regions, choose between three areas and walk, fish or surf. Every Pokémon is worth points once it is safe at camp. Each step raises the risk that something scares you and your backpack is gone: go on, or back to camp?
- **387 real areas** from the games with the Pokémon that live there, and 612 species. What you catch and bring to camp counts for your living dex.
- **By touch, keyboard and gamepad,** in German and English, from 320 px. A region you opened once works without internet, and a run goes on after a reload, also in another tab.
- **Dex Poker (not visible yet):** simulated players have checked that all six decks are fair.
- Still to come: the daily run with coins, ranks, equipment and the Safari book.

## v3.7.7 — 2026-12-25

**Rift Hunter: a whole run through 15 rooms (D-6a), and what the new modes stand on**

- **Rift Hunter, still not linked:** after a fight you choose a card, then a door: fight or elite, trader, rest or riddle. Three zones with five rooms each, then a result page. Everything works by touch, keyboard and gamepad. Bosses follow in the next step; until then a stronger fight stands in for them.
- **Every heal says what it does in HP,** and a door says when a rest would bring nothing.
- **For Safari, Dex Poker and Hatchery (not visible yet):** the course of a run (saving, two tabs, midnight, coins once) is one shared part now; the Daybook uses it and behaves as before. Safari has its 387 areas and its rules, Dex Poker its rules, decks, charms, bosses and shop.
- **Tests:** measurements that counting coverage would slow down run on their own.

## v3.7.6 — 2026-12-25

**New title music, and boons for Rift Hunter**

- The title screen of the Adventure has new, calm music: "The Keeper's Hearth", made with Google Gemini. It is half the
  size of the old one.
- Behind the scenes: Rift Hunter has 24 boons in six families with sets, eight items and the cards to choose them from,
  elite foes with a sign of their own, and sounds that announce attacks. There is still nothing to play yet.
- Behind the scenes: the rules for the coming modes Safari, Dex Poker and Hatchery are written down.

## v3.7.5 — 2026-12-25

**Rift Hunter in your hands**

- Behind the scenes: Rift Hunter can be steered with keyboard, gamepad or two thumbs, shows HP, attacks and status, and
  pauses by itself when you look away. A short countdown brings you back into the fight.

## v3.7.4 — 2026-12-25

**Foes for Rift Hunter**

- Behind the scenes: six kinds of foes with their own way to walk and attack, waves, rooms for all three zones and test
  players that measure how hard a fight is. Every hit is announced for at least half a second.

## v3.7.3 — 2026-12-25

**Rift Hunter gets a picture**

- Behind the scenes: Rift Hunter draws its three zones, crowds of foes, attacks and warnings smoothly, even with 80 foes at
  once. The page is not linked yet and nothing can be won there.

## v3.7.2 — 2026-12-25

**Rift Hunter learns to fight**

- Behind the scenes: attacks, dodging, damage, status effects and a character of its own for each of the 18 types now work
  in Rift Hunter. There is nothing to play yet.
- `npm run verify` and CI also check what a single step of the simulation costs in time and memory.

## v3.7.1 — 2026-12-24

**Eighteen fighters for Rift Hunter**

- Behind the scenes: eighteen Pokémon, one for each type, with four real moves each are ready for Rift Hunter. Strength,
  accuracy and effects come from the original games. There is nothing to play yet.

## v3.7.0 — 2026-12-24

**Groundwork for Rift Hunter**

- Behind the scenes: the core of a new real-time mode, Rift Hunter. It moves in fixed steps and whole numbers, so the
  same start and the same inputs always give the same run. There is nothing to play yet.

## v3.6.25 — 2026-12-24

**One daily attempt for Spire and Odyssey**

- Behind the scenes: the Ascension Spire and the Odyssey now share the code for the daily attempt and for leaving a
  run while something is still loading. Nothing changes for you; saved runs and daily records carry on as before.

## v3.6.24 — 2026-12-24

**One bag for Spire and Odyssey**

- Under the hood: Ascension Spire and Odyssey now share the same code for party, coins, relics and held items. Nothing
  changes in how they play.

## v3.6.23 — 2026-12-24

**Week stamps**

- Week stamps: finish 3, 5 or 7 week pass tasks for a bronze, silver or gold stamp.
- Your stamps are kept on the Play page, below the week pass, also for earlier weeks your diary still remembers.

## v3.6.22 — 2026-12-24

**Recorded runs guard Spire and Odyssey**

- Behind the scenes: the Ascension Spire and the Odyssey are now guarded by recorded runs, so upcoming clean-up work
  cannot change your climbs, marches or saves by accident. Nothing changes in the game.

## v3.6.21 — 2026-12-24

**The week pass**

- New on the Play page: the week pass with seven small tasks, new every Monday.
- All seven are open until Sunday, in any order. Battles, catches, the Daybook, contests and type training count.
- Every task takes you to a page where you can do it.

## v3.6.20 — 2026-12-24

**A clear view of the battlefield**

- Weather, screens and traps in battle no longer cover names, levels or HP on phones; tap the field conditions button
  to see them all.
- Traps on the field (Stealth Rock, Spikes, Toxic Spikes) are now listed with the other field conditions.
- In a Duel the arena no longer changes its height when conditions start or end.
- The weather chips and the battle speed button are easier to read on bright skies.

## v3.6.19 — 2026-12-24

**Catches and activities count**

- The Battle Diary now has a "Today" line: your battles, the Pokémon you caught and what else you finished today.
- Catches in the World Explorer, the Odyssey and the Adventure count.
- A finished Daybook page, a contest (won or lost) and a round of type training show up there too.

## v3.6.18 — 2026-12-24

**What your battles say about you**

- The Battle Diary now shows your best partner and your wins in a row.
- It also tells you which opposing type is hard for you, with a shortcut to practise in the Type Lab.

## v3.6.17 — 2026-12-24

**Battle backgrounds in the shop**

- Six battle backgrounds are new in the Coin Shop: beach, forest, desert, cave, mountains by night and the League
  hall.
- You see yours in Arena, cup, Spire and Odyssey fights. Names, HP bars and the log stay easy to read.
- Try each one on in the shop before you buy it. With Data Saver on, backgrounds stay off.

## v3.6.16 — 2026-12-24

**Research stars in the Pokédex**

- The Pokédex now shows the research stars on every card, with a crown for five stars.
- You can sort by research stars and show only Pokémon you started but have not finished.
- The top of the Pokédex counts your fully researched Pokémon.
- In the list view, names and types no longer cover each other on tablets.

## v3.6.15 — 2026-12-24

**Battle help when you want it**

- Settings can explain your next Adventure battle again, and you can cancel that before the battle starts.
- On the trainer profile, the Edit link, the name fields and the buttons are now easier to tap, and the name fields
  fit on small phones.

## v3.6.14 — 2026-12-24

**Research stars for every Pokémon**

- Every Pokémon now has five research stars on its page: see it, catch it, fight with it, win with it and train it.
- The last star needs five wins with the Pokémon, or a Pokémon that evolves into it in the Adventure or in Odyssey.
- Pokémon you have already caught get their first two stars right away.

## v3.6.13 — 2026-12-24

**Frames for the trainer card**

- Frames for your trainer card: five new ones in the Coin Shop, from Double line to Crystal edge.
- Try a frame on before you buy it. It shows on your profile and on the card picture you share.

## v3.6.12 — 2026-12-24

**The first Adventure battle explains itself**

- Your first battle in the Adventure now explains itself: short hints show you how to attack, heal, catch and switch.
- You don't need them? Tap “Skip help” and they stay away.
- Phones held sideways: the Back button of the move menu is no longer hidden behind the bottom bar at 640 x 360.

## v3.6.11 — 2026-12-24

**Try a colour before you buy it**

- Try a new colour on in the Coin Shop before you buy it.
- The shop now tells you how to get coins.
- You can reach the shop from your profile, from Settings, and after a climb or cup when you can afford something.

## v3.6.10 — 2026-12-24

**Safety copies by themselves**

- Before you import a save or reset all progress, the game now keeps a safety copy by itself and tells you where to
  find it: under "Save capsules" on the Settings page. If no copy can be made, it asks you first.
- New button "Save as file" on every save capsule: keep it on your device and bring it back with "Import save", also
  on another device.
- "Export save" now also holds your last steps when the browser storage is full.
- The search (Ctrl+K) finds the Settings page when you type "capsule" or "copy".

## v3.6.9 — 2026-12-24

**The Coin Shop opens**

- The Coin Shop is open: buy five new accent colours (Lagoon, Meadow, Peach, Orchid, Moonlight) with the coins you
  win. You find it in the menu under "Profile".
- Colours are only looks. There is no chance, no offer that ends and no real money.
- Home, the Arena and your profile now show the coins you have left. The Spire shows the coins you earned there, and
  the achievement for 1000 coins still counts everything you ever earned.
- Some small texts and the icons in the page headers are easier to read in every colour.

## v3.6.8 — 2026-12-24

**Save capsules**

- New save capsules in the Settings: keep up to five named copies of your game in this browser and bring one back
  whenever you like.
- Before a capsule is brought back, the game keeps a safety copy of your current game by itself. Your settings stay as
  they are.
- If parts of a capsule are damaged, the game tells you before anything changes.
- With an import, a reset or a capsule, other open tabs of the game stop saving first and then reload, so they can't
  write the old game back.

## v3.6.7 — 2026-12-24

**Your last battles, Adventure included**

- The Battle Diary lists your last 30 battles: won or lost, mode, turns and the Pokémon on both sides.
- Battles in the Adventure count in the diary now. Wild battles count in the numbers only, and a catch counts as a
  win.

## v3.6.6 — 2026-12-23

**Your data in the settings**

- Exporting, importing and resetting your save now live on the Settings page, in the section "Your data".
- "Reset all progress" stands apart from the other buttons, so nobody taps it by accident.
- Typing "save" or "backup" in the search now takes you to the Settings page.

## v3.6.5 — 2026-12-23

**A diary of your battles**

- New page "Battle Diary" in the Profile menu: see how many battles you have fought and won, in all and in each mode.
- It counts quick battles, the Daily Challenge, Arena, Champion Gauntlet, tournaments, Spire and Odyssey.
- Counting starts with this version, and the page tells you since which day it counts.

## v3.6.4 — 2026-12-23

**What is new, on the start page**

- The start page now tells you what is new after an update, with the full list at the bottom of Settings.
- Cups: the "Change" button next to your crystal-ball call now looks like the other buttons.
- Cups: with the keyboard you keep your place when you make or change your crystal-ball call.

## v3.6.3 — 2026-12-23

**The Champion Gauntlet pays once a day**

- Each stage of the Champion Gauntlet now pays once a day, up to 600 coins per day.
- The Arena shows what your gauntlet run earned and how many coins are still open today.

## v3.6.2 — 2026-12-23

**Battle speed, coach and cries in Settings**

- Settings now has battle speed, the battle coach and a switch for Pokémon cries.
- In German, every page now has a German browser tab title.
- The search (Ctrl+K) now finds more pages with German words, such as "Rätsel", "Schwäche" or "Rechner".

## v3.6.1 — 2026-12-23

**The best cup of the day counts**

- Cups: the best cup of the day counts. A better cup pays the missing coins, a worse one pays nothing new, and coins
  you already have stay yours.
- The end screen of a cup tells you how many coins you got and why.
- A right crystal-ball call still counts for your profile, even when the cup pays no new coins.

## v3.6.0 — 2026-12-23

**All settings in one place**

- New Settings page: language, colours, sound, music, vibration and shortcut keys are now in one place.
- You find it in the Profile menu, on your profile and at the bottom of every page.
- "Reset all progress" no longer forgets whether you switched single-key shortcuts off.

## v3.5.5 — 2026-12-23

**Calm cards and more German**

- Cards and buttons no longer jump away from the mouse pointer: they light up instead of lifting.
- A boss no longer announces a heavy attack that would not actually hit any harder.
- More German texts: what gym leaders say, some leader titles, gym field names, Spire map places and opponents,
  Odyssey regions and guardians, and Champion Gauntlet stages.

## v3.5.4 — 2026-12-23

**The best climb of the day counts**

- Ascension Spire: your best climb of the day now counts. A better climb pays the missing coins, a weaker one pays
  nothing extra.
- The end screen tells you how many coins you got and why.
- Playing the Spire in two tabs no longer loses records.
- Coins you already have stay yours.

## v3.5.3 — 2026-12-23

**Coins are called coins, and gyms ignore clock tricks**

- Coins are now called coins everywhere in the Arena, the Spire, the Cups and your profile. The Adventure keeps its
  own money.
- Setting the clock back no longer pays a gym's rematch reward a second time.
- The Spire start page now fits on small phones when you have a saved run.

## v3.5.2 — 2026-12-23

**Move names that do not break, and small polish**

- Move names no longer break in the middle of a word on phones and tablets: the effectiveness badge now always sits
  beside the type.
- In a duel, the check mark sits on the corner of the chosen move, so the buttons no longer jump when you tap one.
- The damage calculator shows a single number when a move always does the same damage.
- German names of regional forms are written with a hyphen, such as Alola-Raichu.

## v3.5.1 — 2026-12-23

**Damage rules as in the current games**

- Guts now only makes physical moves stronger. Gyro Ball and Electro Ball now count paralysis, Choice Scarf, Tailwind
  and weather.
- After Terastallizing, weak moves no longer hit harder than they should, and Adaptability only boosts the new type.
- When two Pokémon are equally fast after rounding, chance now decides who goes first.
- The Damage Calculator and the battle coach use the same new numbers.

## v3.5.0 — 2026-12-23

🧠 **Knowledge and sharing** (phase C2 of the [plan v3.2](plan-v3.2.md)).

### Added

- **Damage calculator:** how hard a move hits and how many uses it takes, worked out by the battle engine itself, with
  weather, terrain, abilities, items, stat stages and Tera.
- **Type training:** short rounds in the Type Lab that come back to the matchups you got wrong.
- **Forms Lab:** a Pokémon next to its Mega, regional and other forms.
- **Squad Doctor:** says in plain words what a team lacks and suggests Pokémon that fix it, with before and after.
- **Share a team:** as a link, a QR code, a picture with a crest, or Showdown text. Nothing is sent to a server, and a
  shared team never replaces yours without asking.
- **Duel:** two players on one device, with a screen between the turns that hides the other one's choice.

## v3.4.1 — 2026-12-23

### Fixed

- Adventure battles on short phones: the way back out of the moves is no longer half hidden by the bottom bar.

## v3.4.0 — 2026-12-23

⚔️ **Battles with more weight, new rules and a coach** (phase C1 of the [plan v3.2](plan-v3.2.md)).

### Added

- **Weight and voice:** hits stop, shake and sound by type, effectiveness and share of HP, in every battle mode.
- **Boss phases:** guardians in the Spire and the Odyssey and the Arena champion change at half HP and announce a heavy
  attack one turn ahead. A shield holds until then.
- **Seven Omens:** rules for one fight that change how you play, such as swapped type matchups or slower Pokémon first.
- **Four Pacts:** handicaps you may take on in the Spire and the Odyssey. Guardians beaten under a pact leave a seal; seals
  are for collecting and pay no coins.
- **Play of the Battle:** after a win, the moment that mattered most, to watch again and to share.
- **Battle coach:** after a lost match, the turn it tipped and a better choice, worked out by replaying the fight with only
  what you could know. It says so when there was no better choice.

### Changed

- Runs started before this version keep their old rules until they end.
- The battle engine is split into small modules; battles without the new rules play out exactly as before.

## v3.3.2 — 2026-12-23

📔 **The Daybook: four small puzzles a day** (phase E1 of the [plan v3.2](plan-v3.2.md)).

### Added

- **Redacted file:** name the Pokémon whose Pokédex text has its names blacked out. Hints cost points, and every wrong
  guess tells you something.
- **Cry:** name a Pokémon by its cry, or by a fact card if you cannot or do not want to listen.
- **Tape measure:** put five Pokémon in order by height or weight.
- **Bridge:** lead from one Pokémon to another; each step must share two features.
- The same page for everyone, with stars, a streak, coins, a result to share without spoilers, an archive of the last
  30 days and a practice mode.
- Three achievements for the Daybook.

### Changed

- German: a Pokémon's cry is now a „Ruf“ everywhere, as in the German Pokédex.
- Angular 22.3 and current build tools; no known vulnerabilities, and a stricter content security policy.

## v3.3.1 — 2026-12-23

🎯 **One page for everything you can play** (phase E0 of the [plan v3.2](plan-v3.2.md)).

### Added

- **Play page:** today's challenges with your result, streak and the time left, every unfinished run to continue, and all
  modes at a glance. It also shows today's outbreak and notice board of your Adventure.
- Groundwork for the coming modes: data on all 1,025 species, saved runs that continue exactly where they stopped, and
  one shared daily coin limit.

## v3.3.0 — 2026-12-23

⛺ **New content for the Adventure** (phase B4 of the [plan v3.2](plan-v3.2.md)).

### Added

- **Camp:** rest on any route and cook five dishes from berries. A meal gives a small bonus until your next Pokémon
  Center.
- **Friendship:** wins, meals and playing together make friends of your team. Some Pokémon evolve because of it.
- **Berry garden** in Verdant Town with four plots that grow in real time, also while the app is closed.
- **Mass outbreaks:** one species a day gathers on one route, with better shiny odds.
- **Notice boards** in all six towns with three requests a day.
- **Crystal Depths:** a cave for Champions with new floors on every visit, a Warden every five floors and relics for your
  team. Leave in time to keep all your shards.
- **Your rival Blue** challenges you five times with a team chosen against your first partner.
- **Two new places,** Glimmer Cove and Starfall Crater, 15 new trainers and calls from Prof. Oak that explain the game.
- **Copy your Adventure team to the Team Builder.** Nothing there is overwritten.

## v3.2.3 — 2026-12-22

🗺️ **Systems with depth** (phase B3 of the [plan v3.2](plan-v3.2.md)).

### Added

- **Learning moves:** you decide on level-up which move to learn or forget. Every Pokémon keeps its moves and PP; the
  Pokémon Center restores them, and its move reminder brings back earlier moves.
- **Individuals:** every Pokémon has a nature and an ability, and a summary page shows stats, moves and held item.
- **World map** (M, Select or the map button) with fast travel to every town whose Pokémon Center you have used.
- **Mart:** the stock grows with your badges, you can sell and buy in quantities. New: Premier, Quick, Dusk and Net
  Balls, Max Potion, Max Revive and Ethers.
- **League rematch:** as Champion you face full teams with a smarter AI, Terastallization and weather; the big reward
  comes once a day.

### Changed

- Day and night bring different wild Pokémon; the map and the Pokédex show who only comes out at night.
- Buttons no longer flicker when the pointer rests on their lower edge.
- Older saves keep everything: moves, nature, ability and visited towns are filled in from what the save holds.

## v3.2.2 — 2026-12-22

🧢 **People who belong here** (phase B2b of the [plan v3.2](plan-v3.2.md)).

### Added

- Design your own trainer: skin, hair, headgear, clothes, backpack, eyes, glasses and more, with a live preview and a
  dice for a surprise. When you start an adventure, or later in the menu under *Change look*.
- Your own look appears on the map, in trainer battles, in the menu and on the title screen.

### Changed

- All 40 people of the Adventure are new: hikers with beard and backpack, miners with a headlamp, swimmers, scientists,
  nurses, and gym leaders and a champion with presence. No more ninjas and masks. Their portraits match the figure.
- People are taller and stand properly in tall grass and behind houses. The project draws them itself, from layers.

## v3.2.1 — 2026-12-22

🎨⚔️ **A new look for the Adventure** (phase B2 of the [plan v3.2](plan-v3.2.md)).

### Added — the world

- Every region has its own look: spring meadow, deep wood, rocky heights, desert, misty swamp, snow and the paved
  Crownspire. The cave is dark, with light around you and glowing crystals.
- Whole buildings: a red Pokémon Center, a blue Mart, houses, the lab and a different front for every gym. Rooms have
  furniture, and windows and lanterns glow at night.
- 40 different people instead of seven, and cats, dogs, chickens, frogs and other animals in towns and on routes.
- A trainer who spots you shows a “!”, walks up to you and then challenges you.

### Added — battles

- A scene for every place that changes with the time of day.
- Catching shows the throw and up to three wobbles. Afterwards you can give your catch a nickname right away.
- The XP bar fills live, over several levels, and lists the stats you gained.
- Trainer battles open with both portraits; small balls show how many Pokémon each side has left.
- Hits shake the scene by how hard they land, and the HP bar shows what was just lost. Skip a turn with one tap.

### Added — you

- A new adventure starts with your look (six to choose from) and your name.
- The title screen is a scene, and save slots show your portrait, team and progress.

### Changed

- Walking no longer hitches between tiles, and the camera follows softly.
- Tall grass covers your feet.
- With reduced motion the new effects are skipped or shortened.
- Screen readers hear a move's details once instead of twice.
- The map uses less processor time while you stand still.

### Fixed

- On phones with a sharp display the view was centred on the wrong spot, so your character stood in the upper left.

## v3.2.0 — 2026-12-22

🎵🗺️ **The Adventure gets music and a new foundation** (phase B1 of the [plan v3.2](plan-v3.2.md)).

### Added — music

- Every place has its tune: towns, routes, the cave, the misty coast, the summit and the gyms. Battles have theirs, gym
  leaders and the champion a bigger one. After a battle the route's tune carries on where it stopped.
- Music has its own switch and volume in the Trainer Profile. A tune is downloaded when it is first needed and works
  offline afterwards. With Data Saver, music stays off until you switch it on.
- The tracks come from the free [Ninja Adventure](https://pixel-boy.itch.io/ninja-adventure-asset-pack) pack (CC0).

### Changed

- Luck is part of the save: reloading no longer changes which wild Pokémon appears, what bites or whether a ball holds.
- The map stays in place during battles, menus and shops, so it is back at once afterwards.
- Keyboard, touch and gamepad share one set of rules. The A button also continues conversations, the run button stays on
  after a battle, and holding a key no longer repeats a move or closes a menu at once.

### Fixed

- Stepping onto an item counts like any other step for Repel, poison and trainers.
- The poison count no longer carries over to another save slot, nor does a cast fishing line.
- Changes made while a new Pokémon was loading are no longer lost.
- Battle keys no longer react while the command palette is open.

## v3.1.8 — 2026-12-22

🧭⚡ **Find your way, faster** (phase A5 of the [plan v3.2](plan-v3.2.md)).

### Changed — navigation

- The header has five groups with a name instead of fourteen bare icons: Pokédex, Battle, Adventure, Lab and Profile.
  They open with mouse, touch or keyboard. The *More* sheet on phones shows the same groups.
- The 3D Showcase is part of the navigation.
- With large text the header switches to the menu button instead of running over.

### Improved — speed

- The Pokédex list with names and types comes with the app: one request to PokéAPI instead of nineteen, types and filters
  work at once, and it opens offline even if you never visited it before. Newly published Pokémon are still added.
- Pokédex pictures load when they come close to the screen, the first row first.

### Under the hood

- [Contributing guide](../CONTRIBUTING.md) and [storage reference](storage.md); finished plans moved to `docs/archive/`.
- Shared test fixtures, automatic clean-up between tests, higher coverage limits, a version check and exhaustive `switch`
  checks. The unused `@angular/forms` package is gone.

## v3.1.7 — 2026-12-22

🇩🇪♿ **German all the way, and usable by everyone** (phase A4 of the [plan v3.2](plan-v3.2.md)).

### Added — German names

- Pokémon carry their German names in every mode, in battle messages and in the Adventure. Alternate forms keep their
  English form name.
- Search understands both languages: "Glurak" and "Charizard" find the same Pokémon, types can be searched in German.
- "Name A–Z" sorts by the name you see. The name field of the Battle Arena suggests and accepts German names.
- Moves, abilities and natures have German names, on buttons, in lists and in the battle log. A dozen abilities had
  invented German names; they now use the official ones.

### Improved — German texts

- Whole sentences instead of glued fragments: singular and plural, numbers, percentages and dates follow the language.
- Share texts are written in your language.
- The last English leftovers in Adventure menus, shop, badges and battle results are gone.

### Improved — accessibility

- Pokédex cards: the actions are buttons of their own next to the link, named after the Pokémon, and always visible and
  at least 44 px large on touch screens.
- The tournament bracket can be read by screen readers, round by round. Battle turns are announced once, after they play.
- Single-choice buttons work with the arrow keys. HP bars, meters and buttons have unique names, headings follow an order.
- Animated sprites stay still with reduced motion or Data Saver.

### Improved — speed

- The app starts with a quarter less code (393 kB instead of 525 kB): achievements load after the first page is up.

### Fixed

- Phones: the Pokédex search field is full width again, the list view no longer runs off the screen.
- *Who's That Pokémon?* fits on a phone held sideways.
- Renaming a Pokémon in the Adventure without a change no longer stores the translated name as its nickname.
- The haptics switch explains why it is off with reduced motion, and can be switched on anyway.

## v3.1.6 — 2026-12-22

🗺️🎒 **An Adventure without dead ends** (phase A3 of the [plan v3.2](plan-v3.2.md)).

### Fixed — dead ends and losses

- *Struggle* appears when a Pokémon has no usable move left, so trainer battles can no longer get stuck.
- Tapping during an evolution shows the result instead of cancelling it.
- Confirming the last line of a conversation with Z, Enter or Space closes it and no longer starts it again.
- Sunreach's mart can be entered; villagers no longer block doorways; two trainers on Route 5 left the trees.
- A lost battle brings you back to the last Pokémon Center you healed at, not to the start.
- Leaving or reloading during a battle resumes it with HP, status, PP and items as they were. Stat changes, weather and hazards
  start fresh.
- Nuzlocke: a double knock-out is settled by who is left; saves with an empty team are repaired from the storage box.
- Two quick taps on a starter give one starter.

### Fixed — details

- Berries are used up when eaten, an Antidote cures bad poisoning, and every status ailment helps the catch.
- Pokémon caught or evolved in the Adventure count for your collection. Shiny Pokémon look shiny in battle.
- The battle log scrolls to the newest line. Messages in battle, menu and shop are visible.
- The night quest asks for a catch at night; whoever has already completed it keeps it.

### Improved — controls

- The gamepad works in every menu, shop, conversation and battle.
- With reduced motion you walk tile by tile at a normal pace.
- Browser shortcuts (Ctrl, Cmd, Alt) and open dialogs no longer move the character.
- Phones: the control pad, the A/B buttons and the team display no longer overlap, menus scroll, landscape fits on screen.
- Screen readers hear each line of a conversation once; HP bars have names; menu tabs work with the arrow keys.
- If the map graphics cannot load, a simple view takes over.

## v3.1.5 — 2026-12-22

⚔️🧠 **Fair fights, honest rewards** (phase A2 of the [plan v3.2](plan-v3.2.md)).

### Fixed — battle engine

- A fainted Pokémon is no longer brought back by draining moves, and takes no further damage.
- When both last Pokémon go down in the same turn, the side whose Pokémon fell first loses (it used to be always the same side).
  In game modes that carry HP over, the winner's last Pokémon goes on with 1 HP.
- Moves that hit two to five times use the right odds; recoil, Life Orb and draining count damage taken by a Substitute; Fire
  moves thaw a frozen target; a Pokémon that can only use status moves under Taunt uses Struggle.
- U-turn and similar moves no longer switch once the battle is won. Two-turn moves are cancelled by flinching or paralysis.
- The computer's next Pokémon can faint to entry hazards without the match getting stuck.

### Changed — computer opponents

- Elite opponents only plan with moves they have seen you use.
- No more Aurora Veil without snow or priority moves into Psychic Terrain.

### Fixed — game modes

- A result counts the moment the battle ends. Reloading or leaving on the victory screen no longer turns a win into a loss.
- Spire and Odyssey: runs you gave up stay given up, and nothing is paid twice. Shops, item choices, level-ups and chimera rewards
  survive a reload.
- Quitting a cup pays neither prize nor pick bonus. Gym rematches pay a reduced reward, once per gym and day.
- Opponents no longer show up with a smaller team when a download fails; you can retry instead.
- World, Fusion and Contest ignore answers that arrive too late and understand names and numbers like the Pokédex does.
- "Added to team" only appears when it is true, and *Undo* in the Team Builder keeps Pokémon you added since.
- Playing the same cup in two tabs no longer overwrites it.

## v3.1.4 — 2026-12-22

💾📡 **Saves that stay saved, offline that stays offline** (phase A1 of the [plan v3.2](plan-v3.2.md)).

### Fixed — saves

- Restoring a backup or resetting progress is final: the Adventure (or any other open page) no longer writes its old state back
  while the page reloads. If a restore fails, saving simply continues.
- Backups, restores and resets include a team that still lives in the older database slot.
- Two open tabs no longer overwrite each other's coins, badges, contest, world and tournament records.
- A second tab no longer counts a running Daily Challenge as a loss. A rematch after midnight does not count for the next day, and
  leaving while the challengers load does not cost the attempt.
- Quick changes in the Team Builder are stored in order; an older write can no longer win.

### Fixed — offline and updates

- Pokémon data you have already seen stays available offline, also after seven days. Expired data is refreshed when there is a
  connection and used as it is when there is none. _Refresh Pokémon data_ keeps the stored data while you are offline.
- An update no longer mixes the new page with the old files: the running version stays complete until you accept the update. Other
  open tabs get a _Reload_ offer instead of a silent change.
- If the app cannot start, or a file of an old version is gone, _Reload_ fetches the newest version first.
- The app only clears its own caches, never those of other apps on the same domain.
- The update message is not pushed away by other messages, and catches are kept when the browser storage is full.

## v3.1.3 — 2026-12-04

⚔️🗺️ **Battle screens that respect you, game modes that keep score honestly** (phases Q6 and Q7 of the
[master plan v3.1](archive/improvement-plan-v3.1.md)).

### Fixed — battle UI (Q6)

- Leaving a battle mid-turn no longer keeps playing sounds, vibrations or effects on the next page, and the post-turn flow stops.
- Burn, poison, weather, hazards, recoil, Life Orb, Substitute and confusion damage get their own soft effect instead of the last
  move's colour and hit sound.
- The speed setting (1×/2×/3×) covers every animation in Quick Battle and party matches (send-in, faint, damage numbers, particles).
- Switch hotkeys follow the tray order and each ball shows its number; digits no longer fire moves while the tray is open.
- Space/Enter only skip a turn when the focus is inside the battle (header links and other controls keep working).
- The move buttons' power/accuracy/PP row wraps instead of being cut off on narrow phones.

### Changed — battle UI (Q6)

- U-turn, Volt Switch and Flip Turn: you pick who comes in with the move (automatic with one option) and the switch happens right
  after the hit.
- Skip a turn's animation with the ⏭ button or Space/Enter; "Turn N" dividers in the log; remaining PP on each move.
- HP bars announce name and real HP, results and the replacement prompt are announced, focus moves to the team tray when needed,
  Escape closes the switch tray.
- Lighter battle effects (particle cap and pooling, nothing renders while hidden) and one heavy-asset policy (Data Saver, 2G,
  reduced motion, low memory) for the PixiJS effects and the 3D home hero.

### Fixed — game modes (Q7)

- Tournaments: real placement and prize when you lose in a knockout; Round Robin / Swiss keep the cup's rules for your matches;
  Swiss never forces a rematch and breaks ties by Buchholz; real KO counts in league standings; no repeated species (also not between
  your draft board and the CPU field); real Legendary / Little Cup / Mono-Type pools; pick'em payouts and scouting odds fixed.
- Career stats, coins and rank no longer drop when old runs leave the 30-run history.
- Champion Gauntlet: a failed load shows *Retry match* instead of a fight against an empty team.
- Spire: recruits survive a reload; fainted Pokémon stay fainted (Spire and Odyssey); rewards and shops name what they give and never
  offer an owned relic; a new held item asks who gets it.
- Odyssey: no empty page while leveling up; "New personal best!" only on a real record; the snapshot is saved after the catch window.
- World: a late throw cannot bring back an old encounter; the catch % follows the chosen ball.
- Stat Showdown never pairs a Pokémon with itself and saves the record at once; Fusion Lab can't save or share a half-loaded fusion.
- Daily Challenge: the day rolls over at midnight; an abandoned first attempt counts — but only once the battle really started (opening
  Home or a failed download never spends the day's attempt).

### Changed — game modes (Q7)

- Tournament and Champion Gauntlet runs survive a reload; leaving a running match counts as a loss everywhere (no free retries);
  quitting or replacing a saved run asks first and records it. Every retry gets its own battle seed.
- Spire difficulty follows your party's level (capped at 100) and Elite floors are tougher; Odyssey keeps scaling after wave 55
  ("Loop N"); daily Spire climbs and Odyssey marches allow one counted attempt per day with their own record.
- World balls are a limited pouch that restocks daily; fixed rarity per area; rare Pokémon may flee. Contest: the performer's types
  matter, berries are limited, every category has its own rank ladder.
- Catches and recruits from World, Odyssey and the Spire count toward your collection; Arena, Spire and tournament coins form one wallet
  (shown in the Arena and the Profile); Fusion donor suggestions work from the keyboard.

## v3.1.2 — 2026-12-04

🎨⚔️📘 **Design system, a correct battle engine, smarter AI and a deeper Pokédex / Team Builder** (phases Q3, Q4, Q5 and Q8
of the [master plan v3.1](archive/improvement-plan-v3.1.md), shipped together because they share files).

### Fixed — design system & shell (Q3)

- Move buttons, their tooltips, the Battle orb ring, the sticky Pokédex filter bar and most Tournament surfaces show their dark
  backgrounds again: `--bg` was a gradient, so every `color-mix(var(--bg) …)` was invalid and rendered transparent.
- Pokédex compare, quick view, Who's That and the sticky Type Lab headers are solid instead of see-through.
- Ctrl+K while a dialog is open no longer freezes the app: one overlay stack owns `inert`, the palette opens on top and Escape closes
  only the top layer. Toasts and the confirm dialog stay usable under any overlay.
- The "More" sheet closes on Back and when the window gets wider than 768 px; the tablet menu closes on Escape, an outside tap or
  navigation and scrolls when taller than the screen.
- Compare tray, install banner, toasts and back-to-top no longer cover each other or hide behind the phone tab bar (z-index tokens,
  one bottom offset); the duplicate back-to-top is gone.
- 0.6 m shows as 2'00" (not 1'12"); the landscape tab bar clears the iPhone home indicator; opening a dialog no longer shifts the page;
  stat bars scale to 255.
- The move tooltip is no longer clipped and works on touch (info button); the effectiveness badge no longer covers the category icon.
- "Skip to main content" jumps to the content instead of opening Home; unknown addresses show a *Page not found* page.
- Status badges are readable (AA contrast, larger, translated, full names for screen readers).

### Changed — design system & shell (Q3)

- Navigation exposes the current page (`aria-current`), the More tab lights up for sheet-only pages, the active link no longer relies on
  colour alone and Windows High Contrast is supported. After a page change focus moves to the new heading and the page is announced.
- Detail pages carry the Pokémon's name in the tab title; Fusion has its own DNA icon.
- One shared button style (real disabled state, no hover lift on touch); type badges come in sizes; new `pv-skeleton`; glows follow the
  accent theme; the background animation and frosted-glass blur are lighter on touch devices. The unused ComingSoon component is gone.

### Fixed — battle engine (Q4)

- Moves that cannot affect the target no longer trigger contact damage, pop an Air Balloon, hit a Substitute or pivot.
- Sleep lasts 1–3 turns as in Gen 9; Rest sleeps exactly two turns.
- Explosion and Self-Destruct knock out the user (the AI only uses them as a last resort).
- Drawbacks and self-boosts (Close Combat, Draco Meteor, Ice Hammer, Aqua Step …) apply on a KO and into a Substitute and always affect the
  user; Sheer Force keeps Close Combat's drops; Life Orb recoil only disappears for moves that really lose an effect.
- A Pokémon knocked out by entry hazards on switch-in faints properly and can end the match; nobody attacks a fainted target any more.
- Levitate / Air Balloon float over Spikes and Toxic Spikes; Stealth Rock follows the Inverse Cup chart.
- Sitrus and Lum Berries trigger at once; Toxic badly poisons (and Immunity blocks it); Thunder Wave, powder and Prankster immunities,
  absorb abilities and evasion apply to status moves; failed status moves say "But it failed!" / "It doesn't affect …".
- Typeless Struggle with ¼ max-HP recoil; Huge Power only boosts Attack; Orbs, Black Sludge, Eviolite and Assault Vest follow their rules;
  Intimidate after a double KO hits the replacement; a gym's permanent weather/terrain returns.
- Damage uses Gen 5+ rounding and the 16 real damage rolls; speed ties are random; toxic counter, Speed Boost and Leech Seed fixed.

### Changed — AI, movesets & Tera (Q5)

- The AI stops useless setup/weather/hazards, respects immunities and Taunt, switches by the active rules and hazards without ping-pong,
  weighs accuracy, recharge, charge turns and recoil; the elite tier looks one turn ahead.
- Pokémon get a Tera type; computer trainers Terastallize when it pays; Tera's 60-power floor and Adaptability are modelled.
- Movesets are chosen by role from the level-up learnset (STAB, coverage, one support move; variable-power and OHKO moves work), cached
  per species. Tournament CPUs fight with real moves, PP, ability, item and Tera type.
- U-turn / Volt Switch / Flip Turn switch out right after the hit for computer trainers.
- The golden-master replay hashes live in a JSON file, are regenerated with `GOLDEN_UPDATE=1` and a failure names its seed. They were
  regenerated for this release because the fixes above intentionally change battle outcomes.

### Fixed — Pokédex, detail & Team Builder (Q8)

- Arena and the Champion Gauntlet use your Team Builder loadout (moves, ability, nature, nickname); the Gauntlet fields up to six, a short
  roster is topped up and a toast says where the squad comes from.
- Pokédex: Back keeps the filters, palette "Show my favorites" works, shared type links show loading, a failed type download offers
  *Try again* (also when back online), caught markers update right after a catch.
- Detail: fast prev/next can't show the wrong Pokémon, error states instead of endless loading, sprite toggles fixed, prev/next on form
  pages, dragging to select text no longer switches Pokémon, the *Battle* button pre-fills the fighter.
- Full evolution conditions (friendship, time, moves, locations, items, trades …), also for screen readers.
- Shortcuts ignore modifiers, typing and open dialogs and can be switched off on the Profile page.
- Team Builder: import on an empty team, keyboard-accessible import buttons, "#25" works in the add field; searching "Mr. Mime",
  "tapu koko" or "Farfetch'd" works everywhere; Profile mastery maxima; the Trainer Card fits long names; Home suggests the Gauntlet at 8 badges.

### Changed — Pokédex, detail & Team Builder (Q8)

- Team Builder: engine-picked default moves, a move picker with search, sorting and info, Clear asks first and Remove/Clear/Import can be
  undone, reorderable members (the first three are the Arena squad), Pokémon Showdown text import/export.
- Ratings and coverage count the chosen moves and immunity abilities; the Type Lab uses the same rating, can load your roster and works
  fully with the keyboard.
- Detail move list filterable by game with every learn method; achievements show progress and new ones exist for the Pokédex, Team Builder,
  Stat Showdown and Who's That; Stat Showdown is in the palette; faster Pokédex (small sprites, fewer requests, cheaper hover).

## v3.1.1 — 2026-12-04

📶 **Really offline, safely updated** (phase Q2 of the [master plan v3.1](archive/improvement-plan-v3.1.md)).

### Fixed

- **Pages never visited did not work offline** — only the shell was precached. The service worker now also precaches every lazy
  route chunk and the German dictionary (best effort; the big PixiJS / Three.js engines are cached on first use).
- **An offline lazy page was reported as a new deploy**, with an automatic reload and an "Update available" toast. Offline, the app now
  says the page is not cached yet; only a real stale chunk after a deploy reloads (once).
- **A new version took over mid-session** (`skipWaiting` on install) and deleted the chunks the open tab still needed. A new version now
  waits; an *Update available* toast with a *Reload* button activates it. Long-lived tabs check for a deploy every 30 minutes.
- A **partly failed precache** still installed and then deleted the previous working caches; the shell is now all-or-nothing.
- **PokéAPI data was cached twice** and the service worker's cache-first copy never expired, so the 7-day TTL had no effect. PokéAPI
  JSON now lives only in IndexedDB; *Refresh Pokémon data* on the Profile page clears it.
- The manifest's `orientation: any` was back (it overrides Android's rotation lock — the v1.12 bug); the member is removed again.
- `tools/postbuild.mjs` only failed when *all* placeholders were missing; a lost `BUILD_ID` would have shipped the shared cache name
  `dev`. Every placeholder is now required.

### Changed

- Hashed chunks are served cache-first (they are immutable); navigations fall back to the cached shell after 4 s on a hanging network.
- Cache trimming runs every 25 writes instead of walking all keys on every write.
- PokéAPI client: a request only holds one of the six slots while it is on the wire (not during its backoff), honours `Retry-After`
  on 429/503 (capped at 10 s), and the 404 memo is pruned.
- IndexedDB: after a failed open the app stops retrying for 30 s (private mode used to retry on every lookup), the idle sweep is
  scheduled once per session and the API cache is capped at 3,000 entries (oldest first).
- Toasts can carry an action button and stay until dismissed; new `error` kind.
- `tools/serve-dist.mjs` answers missing assets with 404 like GitHub Pages; `npm run e2e:offline` now opens routes never visited
  online (and the German UI) and waits for the real precache instead of sleeping.

## v3.1.0 — 2026-12-04

🛟 **No more lost saves** (phase Q1 of the [master plan v3.1](archive/improvement-plan-v3.1.md), based on the
[December 2026 audit](audit/2026-12-audit.md)).

### Fixed

- **Team Builder roster was deleted when Pokémon could not be loaded** (offline start, expired cache, PokéAPI error): the
  restore dropped every member it could not fetch and immediately saved the shorter roster. Members that cannot be loaded
  now stay in the team as *pending* (with *Try again* and *Remove*), keep their slot and are saved back unchanged.
- **Adding a Pokémon while the roster was still loading** (e.g. *Add to team* from a deep-linked detail page) was
  overwritten by the restore; every roster action now waits for the restore, and the button shows *Adding…* meanwhile.
- **One damaged save value could stop the app from starting.** Stored values are now checked against their expected
  shape when read (`core/storage/guards.ts`): unusable values fall back to defaults and are kept as a `…:corrupt` copy.
  Covers profile, Pokédex, World, Contest, Fusion Dex, Daily, recent Pokémon, theme, haptics and achievements.
- **Earned achievements could re-lock and toast again** after progress went down (spent coins, a lost streak). Earning
  is now permanent.
- The **start-error screen** told players to clear site data (which deletes every save); it now offers *Reload* and
  *Download backup*, in English or German.
- Write failures in Spire, Odyssey, tournament history and the rival were silent; the "progress could not be saved"
  toast now covers every system (one shared store).
- Saves from a **newer app version** (e.g. after a rollback) are no longer silently downgraded: they are kept as a
  `…:future` copy and never overwritten; migrated saves are written back upgraded.
- A **stale tab** no longer overwrites progress made in another tab: rosters, Fusion Dex, favourites, World catches and
  recent Pokémon pick up changes from other tabs.

### Changed

- The Team Builder roster moved from IndexedDB into the versioned save (`pv:team-builder:roster`, migrated once), so
  it is part of every backup.
- **Backup format 2:** also contains sound settings, language and battle speed; format-1 files still import.
  **Restoring replaces** this device's progress instead of merging into it (preferences the file lacks are kept),
  rejects files over 10 MB and entries from newer app versions, and rolls everything back if a write fails. The native
  `confirm()` became a translated dialog.
- New **Reset all progress** action on the Profile page (settings stay).
- The browser is asked to keep storage persistent only after the first save, not at startup (no Firefox prompt for
  first-time visitors).
- New shared `ConfirmService` / `pv-confirm-host` dialog for destructive actions.
- Imported teams are validated (real Pokémon ids, nickname ≤ 20 characters, known natures).

## v3.0.12 — 2026-10-28

📚 **Documentation rebuilt** (phase 12 — the last phase of the [improvement plan](archive/improvement-plan.md)).

### Changed

- All 17 feature docs rewritten against the code as it is now, in one schema (*What it does · Files · How it works · Key decisions ·
  Accessibility & mobile · Tests*) with no version history (that lives here). New: `docs/features/showdown.md`. The old docs had many stale
  claims (arena leaders were described as "top-3 BST", tournaments as "ten formats", the Type Lab as three tabs, 10 achievements instead of 29 …).
- `README.md`, `docs/architecture.md`, `docs/roadmap.md` and the feature index describe the current structure (BattleCore, BattlerFactory,
  EnvelopeStore, `game/run`, `game/evolution`, split dictionary, CI pipeline, test and coverage numbers); the Berry Garden mention (an
  Adventure-only feature) is gone.
- Finished plans moved to `docs/archive/`.

### Fixed (found while checking the docs against the code)

- **Pokédex "caught" markers** read the raw `world:caught` key while World Explorer saves it as `pv:world:caught`, so the Pokédex never saw caught species
  in a real browser.
- **Ascension Spire shop:** the relic's label and the relic actually sold came from two separate random picks and could differ.
- The app shell now removes its global image-fallback listener when it is destroyed (it leaked between specs and made one image spec flaky).

### Known gaps (documented, not changed)

- Fusion Lab's suggestion list is pointer-only (no arrow-key navigation); `core/ui/coming-soon` and a few Spire/Cache helpers are unused.

## v3.0.11 — 2026-10-28

🚦 **Stricter, cheaper CI** (phase 11 of the [improvement plan](archive/improvement-plan.md)).

### Changed

- The production bundle is built **once** and shared with the e2e and Lighthouse jobs as an artifact (it was built three times);
  the GitHub Pages build stays separate because of its sub-path base href.
- **e2e is required**: `deploy` now waits for it (with one automatic retry for PokéAPI hiccups). Lint with `--max-warnings 0`,
  the Prettier check and the duplicate-key i18n check run in `verify`.
- **Lighthouse**: median of three runs, accessibility ≥ 0.95 is an error; the report is kept as a workflow artifact instead of being
  uploaded to a public service.
- `npm audit`: critical findings block, high findings are reported.
- **Dependabot** for npm (Angular/tooling groups, no automatic majors) and GitHub Actions.
- `@xmldom/xmldom` updated past its high-severity advisories; `.lighthouseci/` is ignored.

### Notes

- Deployment still happens from both `develop` and `main` (the docs now say so instead of calling `main` the production branch).
- Two high advisories remain in the Angular CLI tooling chain (`zod`) and moderate ones in Angular 22.1 patch versions; `npm audit fix`
  crashes in this npm version, Dependabot will propose the bumps.

## v3.0.10 — 2026-10-28

📦 **Bundle budgets & dictionary structure** (phase 10 of the [improvement plan](archive/improvement-plan.md)).

### Changed

- **Budgets measured and tightened:** the initial bundle is 448 kB raw / 123 kB transferred (limits were 450/600 kB, now **470 warning / 520 error**);
  the largest lazy chunk is PixiJS at 748 kB (limits 900 kB/1 MB → **800 / 900 kB**). Pixi and Three.js stay out of the initial bundle and of
  the idle route preloads (they are loaded by dynamic `import()` only when a battle / the hero starts).
- **German dictionary split by domain:** `de.data.ts` (1,364 lines) became `de.data.ts` (rest), `de.data.game.ts` (battle, abilities, items,
  tournaments, spire, odyssey), `de.data.rpg.ts` (Adventure) and `de.patterns.ts` (sentence patterns). Smaller diffs, clear ownership.
- `npm run i18n:check` now **fails on duplicated keys** across the dictionary files (the merge used to let a later file silently override an earlier one).

### Fixed

- 28 entries were defined twice. One of them was a real conflict: the *Clear* buttons (Pokédex, World) showed "Klar" (a stale data entry)
  instead of "Leeren".

## v3.0.9 — 2026-10-28

🧪 **Honest test coverage** (phase 9 of the [improvement plan](archive/improvement-plan.md)).

### Changed

- **Coverage is now measured over all of `src/app`** (previously only files a test happened to import, which hid ~55 % of the code).
  Excluded on purpose: the Adventure UI (covered by the browser flow), PixiJS/Three.js/canvas rendering and the generated data files.
  Honest baseline was 45 %; it is now **97.7 % lines / 96 % statements / 88.5 % branches / 96.8 % functions** with thresholds raised to
  94 / 92 / 82 / 92.
- 1,378 tests (was 610): services and components of Pokédex, detail, Team Builder, Type Lab, Battle, Tournaments, Arena, Spire, Odyssey, World,
  Contest, Fusion, Showdown, Profile, Home, the command palette, the app shell and routes, and all shared UI and core services.
- **New browser flows** in `npm run accept`: Pokédex search → detail with stat meters, a full battle to its result, team export, and the
  command palette (inert background, Escape).

### Fixed (found by the new specs)

- **Who's That?** read a required input in its constructor (a runtime error as soon as it opened); it now starts its first round once the pool is bound.
- **Pokédex infinite scroll** never observed the sentinel on a first visit (it only exists after the list loads); it is observed whenever it appears.
- A failed quick-detail load no longer leaves an unhandled promise rejection behind.
- **Ascension Spire** counted every run twice in its lifetime stats (once at the start, once when it ended); it is counted once, at the end.

## v3.0.8 — 2026-10-28

♿ **Accessibility pass** (phase 8 of the [improvement plan](archive/improvement-plan.md)).

### Changed

- **Dialogs:** while one is open the page behind is `inert` (keyboard, pointer and screen readers) and scrolling is locked; both are
  restored on close (nested dialogs are reference-counted). The opener is remembered before the dialog can move focus, so closing
  always returns to it. The Pokédex quick view is now a proper modal (Escape, focus trap).
- **Stat bars** are `role="meter"` with value and range; **toasts** announce via a text-only live region (no buttons inside it);
  move tooltips are tied to their button (`aria-describedby`); the *More* sheet button has `aria-controls`; Pokédex prev/next
  buttons carry labels.

### Notes

- The audit's other findings (error and empty states for Spire, World, Contest and the command palette) were already in place;
  Type Lab, Profile and the party match have no asynchronous failure source to report.

## v3.0.7 — 2026-10-23

🖥️ **Battle UI deduplicated + interface for the new mechanics** (phase 7 of the [improvement plan](archive/improvement-plan.md)).

### Added

- **Terastallize** button in party matches (Arena, Tournaments, Spire, Odyssey) with the Tera type, hotkey `T`, and a *Tera <type>* chip.
- **State chips** under each fighter (Substitute, Confused, Seeded, Taunted, Encore, Charging, Recharging, Move locked) and **field chips**
  for screens, Tailwind and Trick Room with owner and remaining turns.
- Moves are greyed out when a Choice lock, Encore or a charging move forces another one; a **Struggle** button appears when all PP is gone.
- After a pivot move the switch tray asks *Choose who takes over!*.

### Changed

- `BattlePresenterBase` owns the shared battle state (stages, weather/terrain, volatiles, field) and `applyBattleState`; the duel and
  party screens no longer duplicate it, the stage-chip helper or the number-key handling.

### Tests

- View-helper specs for the stage, state and field chips. Checked in the real app: Terastallizing in an Arena match changes the log, the
  chip and the typing.

## v3.0.6 — 2026-10-23

⚔️ **One battle core, deeper mechanics** (phase 6 of the [improvement plan](archive/improvement-plan.md)). The interface for these
mechanics lands in v3.0.7.

### Changed

- `Battle` (1-v-1) and `TeamBattle` (parties) share one `BattleCore`. Behaviour that had drifted apart is unified: Leech Seed
  now works in party battles, **Magic Guard** blocks recoil, Rough Skin and hazards there too, and the Flash Fire log line is the same.
- **Choice items now lock** the holder into its first move (until it switches out).
- Hail was folded into Snow (Gen 9): the Hail move sets Snow, nobody takes weather chip from snow.

### Added

- **Moves & field:** Reflect, Light Screen, Aurora Veil, Tailwind, Trick Room, Substitute, Taunt, Encore, Protect/Detect, Leech Seed,
  confusion (moves and secondary effects), Seismic Toss / Night Shade / Dragon Rage / Super Fang, Knock Off, recharge moves,
  two-turn moves, Struggle, and pivot moves (U-turn, Volt Switch) in party battles.
- **Terastallization** in party battles (once per team).
- **Abilities:** Mold Breaker, Sheer Force, Prankster, Moxie, Clear Body, Download, Tough Claws.
- **Items:** Weakness Policy, Air Balloon, Heavy-Duty Boots and 18 type-boosting items.
- The AI values the new moves; German translations for every new log line, ability and item.

### Tests

- 40 new mechanics specs, move-conversion specs, an Elite Four spec, a relics spec, and a golden-master replay guard that hashes
  80 seeded battles (this found and documents the intentional Magic Guard / choice-lock behaviour changes).

## v3.0.5 — 2026-10-23

💾 **One persistence layer + resumable runs** (phase 5 of the [improvement plan](archive/improvement-plan.md)).

### Added

- **Continue run:** Ascension Spire and Odyssey save at the start of every floor / wave; after a reload (or closing the tab)
  the start screen offers *Continue run*. Damaged saves are ignored, finishing or abandoning a run discards it.

### Changed

- Arena (badges, champion, coins, stars), Spire meta, tournament history, the rival and Odyssey meta now use the versioned
  `pv:` save format (`EnvelopeStore`) instead of raw `localStorage` keys. Existing progress is imported automatically on first read,
  and old backups still restore. The pure game modules use the shared `appStore` — no Angular dependency.
- Failed saves are no longer silent: the Team Builder warns once when IndexedDB is unavailable (`CacheService.saveState`
  reports success).

### Tests

- New specs for the store (legacy import, corrupt blobs, failed writes), run snapshots, resume/abandon flows and the Spire and
  Odyssey services. Coverage is measured on more of the code now (the services were not loaded by any test before).

## v3.0.4 — 2026-10-23

✂️ **Big services split** (phase 4 of the [improvement plan](archive/improvement-plan.md)). Behaviour is unchanged.

### Changed

- `tournaments.service.ts` (808 → 315 lines) is now a facade over `TournamentRoster`, `TournamentRecords` and three pure
  modules in `game/tournament/` (`match-runner`, `league`, `trainers`) with specs; the league is a testable state machine.
- `arena.service.ts` (471 → 252 lines) delegates to `ArenaProgressStore`, `ArenaTeams` and `ArenaGauntlet`
  (+ pure `game/arena/match-setup.ts`); the progress store has a spec.
- Spire and Odyssey keep their party and HP as signals instead of plain fields (Odyssey's manual `version` counter is gone).

### Fixed

- Spire's party view is reactive now (it previously read non-signal fields and could show stale HP/items).

## v3.0.3 — 2026-10-23

🏗️ **Architecture decoupled** (phase 3 of the [improvement plan](archive/improvement-plan.md)). No user-visible change except
that the detail-page radar now shares its geometry (and look) with the other radars.

### Changed

- `PlayerMatchSetup` / `MatchOutcome` live in `game/tournament/types.ts`; Arena, Spire and Odyssey no longer import
  from the Tournaments feature.
- `BattlerFactory` (`core/battle/battler-factory.ts`) replaces `features/battle/battle.service.ts` as the single place that
  builds battlers (the old name stays as an alias for the Adventure). The duplicated `baseStats` is gone.
- New pure `game/run/run-economy.ts` (coin income, duplicate-relic refunds, held-item assignment) shared by Spire and
  Odyssey, with a spec.
- Level-up evolution helpers moved to `game/evolution/`; Odyssey no longer depends on `game/rpg`.
- UI weather type renamed `Ambience` (no clash with the engine's `Weather`); the `battle-weather` shim and the duplicated
  engine→backdrop map are gone.
- One stat radar: geometry + component in `core/ui/stat-radar/`, used by detail, quick view, compare and showcase.

## v3.0.2 — 2026-10-23

🧹 **Stricter types, lint & formatting** (phase 2 of the [improvement plan](archive/improvement-plan.md)).

### Changed

- **TypeScript:** `noUncheckedIndexedAccess` and `strictTemplates` (extended diagnostics as errors) are on. Indexing is
  checked everywhere; in-range lookups use `!`, everything else got a real guard. No behaviour change.
- **ESLint:** type-aware rules (`recommendedTypeChecked`: floating/misused promises, unsafe `any`, redundant assertions …),
  `no-explicit-any` / `no-unused-vars` are errors, `--max-warnings 0`, and `tools/**` is linted too.
- **Prettier:** `npm run format` / `format:check` (part of `verify` and CI); the code base was formatted once.
  The Adventure code and the i18n dictionaries are excluded on purpose (`.prettierignore`).

### Fixed

- Unawaited promises in the compare view and the detail page, an `any`-typed host element, a needless `async` in Odyssey.

## v3.0.1 — 2026-10-23

🔧 **Quick wins & bugfixes** (phase 1 of the [improvement plan](archive/improvement-plan.md)).

### Fixed

- **CI:** a pull-request run could cancel a production deploy (shared `pages` concurrency group); groups are now per ref.
- **Stat radar:** the Pokémon detail radar used a different axis order (…Spe, SpD, SpA) than quick view and compare;
  the same Pokémon now has the same shape everywhere.
- **Stat Showdown:** going offline mid-round left the spinner forever; there is now an error state with *Try again*.
- **Leaks:** the detail page's count-up animation and the achievement watcher's timers/listeners are cleaned up.
- **API client:** requests that raced the cache lookup could fetch twice; the cache write no longer delays the response;
  missing ids (404) are remembered for a minute; `byUrl` only follows PokéAPI links.
- **Start-up failure** now shows a message instead of a blank page.

### Changed

- **Security:** the CSP no longer allows `'unsafe-eval'` (PixiJS runs through `pixi.js/unsafe-eval`) and gained `base-uri 'self'`.
- Removed the unused **GSAP** dependency.

## v3.0.0 — 2026-10-09

🏁 **The polish release** — the A–Z pass over the whole app, rolled up. Nothing new on top of v2.9.0 except documentation.

What changed since v2.0, in one list (details in the entries below):

- **Foundation & quality** (v2.1): CI with typecheck/lint/tests, ESLint, strict budgets.
- **Robustness** (v2.2): service worker, storage and race-condition fixes; throttled, retrying API client; versioned saves with
  export/import; IndexedDB cache sweep.
- **Load performance & PWA**: app-shell precache, PNG icons, CSP, idle preloading, Lighthouse CI.
- **Responsive system** (v2.3): fluid tokens, unified breakpoints, `dvh`, safe areas, landscape layouts.
- **Accessibility & German/English** (v2.4).
- **Rendering performance** (v2.5): chunk-culled Pixi map, delta-time, batched particles, pause when unseen, adaptive quality.
- **Graphics** (v2.6): type-specific battle effects, smooth day/night.
- **Game logic** (v2.7): status moves in live battles, contact table, Magic Guard, one time-of-day source.
- **Input, audio & haptics** (v2.8): shared input layer, WebAudio sound effects, battle vibration.
- **Tests & acceptance** (v2.9): offline/route/adventure acceptance suite, coverage thresholds, CLS fix.
- **Docs**: architecture, PWA, mobile-first, deployment, README and roadmap brought up to date.

## v2.9.0 — 2026-10-09

✅ **Tests & acceptance** (phase K of the polish plan). See [docs/acceptance.md](acceptance.md).

### Added

- **Browser acceptance suite** (`npm run accept`): routes × 7 viewports (no errors, no overflow), the adventure
  happy path, and an **offline start** through the service worker — all against the production build. Runs in
  CI as the informational `e2e` job.
- `tools/serve-dist.mjs` (gzip static server), `tools/perf-overworld.mjs` (frame-time probe with CPU throttle).
- **Coverage thresholds** enforced by `npm run test:ci` (`@vitest/coverage-v8`; statements 78 / branches 68 /
  functions 82 / lines 80).
- New specs: `CacheService` (IndexedDB via `fake-indexeddb`: TTL, sweep, LRU mirror, savegame store),
  `ToastService` (pause/resume, cap), endpoint builders.

### Fixed

- **Layout shift:** the footer no longer jumps down when the first page fills in (CLS 0.15 → 0).
- **Footstep sound cost:** steps are baked into one buffer and played through a single node, and only every other
  step sounds. Building a filter graph per step cost up to 40 % of the frame rate on a heavily throttled CPU.

### Measured

- Mobile Lighthouse on the production build: performance 93–94, accessibility 100, best-practices 100, SEO 91.
- Lighthouse CI thresholds raised to performance 0.9, accessibility 0.95, best-practices 0.95.

## v2.8.0 — 2026-10-09

🎮 **Input, audio & haptics** (phase J of the polish plan).

### Added

- **Sound effects** (`SfxService`): synthesised with WebAudio, so nothing to download or cache. Taps, steps, item pickups,
  encounters, whooshes, hits (normal / super effective / critical), stat changes, status, healing, faints, catches and
  level-ups. *Profile → Feel* has a sound switch and a volume slider; both persist.
- **Haptics in battle.** Hits, crits, faints, catches and level-ups now vibrate on the adventure's battle screen too.

### Changed

- **One input layer for both adventure renderers** (`rpg/overworld/input.ts`): keyboard, on-screen pad, swipe-to-steer,
  tap-to-interact and gamepad now behave identically on the canvas and the Pixi map (the canvas gained the gamepad, Pixi
  gained swipe/tap and haptics). The latest pressed direction wins instead of a fixed priority.
- Held inputs clear on window blur, tab hide and pointer cancel, so the walker never keeps going on its own. A cancelled
  touch never counts as a tap. Keys typed into a text field no longer steer.
- Touch pad and A/B buttons are larger (56 px, 50 px on short landscape phones), respect left/right safe areas and disable
  browser touch gestures on the buttons.
- Pokémon cries reuse two audio elements instead of allocating a new one per play; the Fusion Lab's chimera cry goes through
  the same service.

### Tests

- `input.spec.ts` (steering, latest-wins, blur/hide, run, typing guard, swipe, tap, cancel) and `sfx.service.spec.ts`.

## v2.7.0 — 2026-10-09

🧠 **Game logic** (phase I of the polish plan).

### Fixed

- **Status moves now work in live battles.** The move converter used to drop every non-damaging move and
  mislabel the rest, so Growl, Thunder Wave, Swords Dance, Recover, weather and hazard moves never appeared.
  A new pure `convertMove` (`game/engine/move-convert.ts`) maps the PokéAPI data onto the engine: stat changes
  (user or opponent), guaranteed ailments, healing, weather, terrain and hazards. Every moveset keeps one useful
  status move when the species has one.
- Damaging moves get their real stat riders (Psychic lowers Sp. Def, Close Combat lowers the user's Defense) and
  ailment chances, no longer mixed up with flinch.
- Contact now comes from a table (Earthquake, Rock Slide, Stone Edge … do not make contact) instead of "every physical
  move"; punch, bite and sound moves are tagged for the abilities that care.
- **Magic Guard** blocks all indirect damage consistently: recoil, Rough Skin, Rocky Helmet, hazards, chip damage.

### Changed

- One time-of-day source (`game/rpg/time.ts`): the encounter band, the new `timeOfDay()` (night/dawn/day/dusk) and
  the overworld light grade now share the same hour keyframes, so the world you see matches the Pokémon you meet.

### Tests

- `move-convert.spec.ts` (fixtures for status and damaging moves, plus two engine round-trips) and `time.spec.ts`.

## v2.6.0 — 2026-10-09

🎨 **Graphics polish** (phase H of the polish plan).

### Added

- **Type-specific battle effects.** Fire throws rising embers, water and poison splash droplets, electric forks
  lightning, grass and bug spin leaves, ice shatters into shards, psychic/ghost/fairy/dark release drifting stars
  and a second ring, ground and rock fling debris, and fighting/normal/steel/dragon/flying burst into impact lines.
  Crits throw half again as many particles.
- **Smooth day/night.** The adventure map's light grade interpolates between keyframes (night → dawn → morning →
  day → golden hour → dusk) on the real clock instead of stepping between bands.

### Fixed

- Battle effects now aim at the actual Pokémon sprite instead of a fixed spot, which missed it in the adventure
  battle layout.

## v2.5.0 — 2026-10-02

⚡ **Rendering performance** (phase G of the polish plan).

### Performance

- **Adventure map (PixiJS)**
  - Tiles live in 8×8 chunks that are hidden when off-screen; water and tall-grass animation
    only runs for visible tiles.
  - Movement, particles, weather and easing use delta-time, so the game runs at the same
    speed at 30, 60 or 144 fps.
  - Rain, sand, petals and dust are batched sprites from one shared texture; particles are pooled
    and capped.
  - Gradient textures are cached and released, as are the frame textures.
  - The clock and gamepad are no longer re-allocated every frame.
  - The renderer uses `devicePixelRatio` (max 2, 1× on low-end devices) with `autoDensity`.
  - A `ResizeObserver` replaces the window listener; a resize no longer re-rolls the weather.
  - Sustained slow frames switch off the colour grade, fireflies, petals and glow and drop to 1× resolution.
- **Sleep when unseen:** the overworld, the Three.js hero and the battle effects stop their loops while
  the tab is hidden, the canvas is scrolled out of view or the GPU context is lost.
  The battle effects tick only while particles exist.
- **WebGL contexts** are handed back explicitly (capability probe, overworld, battle effects, hero), so
  moving between battle and map never runs into the browser's context limit.
- **Three.js hero:** fewer particles and no MSAA on low-end devices, `low-power` GPU preference,
  adaptive pixel ratio, and a time base that no longer jumps after a pause.
- Animated Pokémon GIFs start as still images for visitors who prefer reduced motion.

### Fixed

- Losing window focus no longer leaves a movement key stuck on the adventure map.

## v2.4.0 — 2026-10-02

🇩🇪 **Deutsch / English + accessibility pass** (phase F of the polish plan).

### Added

- **German translation** of the whole interface — pages, tooltips, toasts, battle log,
  NPC dialogue, quests, items, achievements, game data and the shareable Trainer Card.
  The language follows the browser on first visit and switches instantly via the `DE | EN`
  button or *Profile → Language*; the choice is remembered. See [docs/i18n.md](i18n.md).
- German Pokédex entry and genus on the Pokémon detail page, quick view and showcase.
- `tools/i18n-check.mjs` (runs in CI) and `tools/i18n-scan.mjs` keep translations complete.

### Accessibility

- Dialogs trap focus, close on Escape and return focus to the control that opened them
  (compare, Who's That, "More" sheet, command palette, field menu).
- Real buttons instead of clickable spans; HP bars expose `progressbar`; adventure map
  canvases are labelled; toasts are `role=status`, pause on hover/focus and clear the tab-bar.
- Type badges use dark or light text per type for WCAG-AA contrast; hover effects are limited to
  devices that can hover (no sticky hover on touch).
- ESLint's template accessibility rules are errors again.

## v2.3.0 — 2026-10-02

🛠️ **Quality, resilience & responsive foundation** (phases A–E of the polish plan).

### Added

- **Offline-first PWA** — the service worker now precaches the app shell on first
  visit (list + build id stamped by `tools/postbuild.mjs`), PNG/maskable icons,
  manifest shortcuts, and a CSP.
- **Save backup** — export/import all progress as JSON from the Profile page.
- **Resilient data layer** — API requests are throttled (6 at once), time out and
  retry with backoff; the cache sweeps expired entries and caps memory; saves are
  versioned with a migration ladder, corrupt blobs are backed up, and RPG saves are
  repaired/quarantined instead of crashing.
- **Responsive system** — fluid design tokens (`--dvh`, spacing/type scales,
  `--gutter`, `--content-max`), unified breakpoints (+`xs`, `xxl`), landscape-phone
  (`short`) layouts for the shell, bottom nav, battles and detail page, safe-area
  handling, fluid battle sprites via container queries, 44px touch targets.
- **Shared `pv-state`** loading/empty/error block (with retry) in Pokédex, Pokémon
  detail and Team Builder.
- **Tooling** — ESLint, CI verify job (typecheck, lint, tests), Lighthouse job,
  tighter bundle budgets, 7-viewport screenshot matrix.

### Fixed

- `ng test` compiled no specs (typing errors) — the suite runs again (435 tests).
- Stale service-worker shell/opaque-image caching; unguarded `localStorage` reads
  that could crash start-up; hero scene leaking when leaving Home mid-load; achievement
  polling in background tabs; stale-chunk errors after a deploy now reload or notify.
- Desktop nav no longer wraps to two rows (icon-only with tooltips below 1600px).

## v2.2.4 — 2026-07-31

📱 **Mobile-first polish** — a careful pass over every view to fix cramped
spacing and clipped controls on phones.

### Fixed

- **Footer no longer hides behind the tab-bar** — the app shell now reserves the
  bottom navigation's height, so the footer credits and version badge always sit
  above the bar on both short and long pages.
- **Ascension Spire stats** — the meta chips (Best depth / Clears / Ascension /
  Banked ₽) now form a 2×2 grid on phones instead of a single row that clipped
  the last chip.
- **Team Builder controls** — the Type/Generation filters and the Random / Fill
  team buttons stack into clean, full-width rows on phones instead of the roll
  buttons overlapping the generation selector.
- **Battle headroom** — during a fight the arena reserves space at the top so the
  weather/terrain banner never lands on the opponent's info card on phones.

## v2.2.3 — 2026-07-31

🏝️ **Shorelines & scenery props** — the coast comes alive and towns gain natural
clutter.

### Added

- **Living shorelines** — every water edge now laps the land with an animated
  foam thread that breathes tile by tile (motion-safe), so ponds and coasts read
  as real water meeting real ground.
- **Decorative props** — new `rock`, `bush` and `stump` tiles (drawn
  procedurally in both the WebGL and canvas renderers) dress the world; the
  starter town is framed with corner boulders, shrubs and cut stumps. Maps can
  place them with the `o`, `b` and `u` legend characters.

## v2.2.2 — 2026-07-31

🌦️ **Adventure depth & weather** — the overworld gains ground detail and battles
now answer the sky.

### Added

- **Battle weather** — rain and snow from the map you're standing on now fall
  over the fight (motion-safe; never underground or indoors), so encounters
  match the overworld mood.
- **Meadow depth** — seeded mossy rocks scatter across open grass and every tree
  casts a soft contact shadow, so forests and fields read with real depth
  instead of a flat carpet.
- **Living combatants** — battle sprites breathe with a gentle idle bob between
  turns (disabled under reduced-motion).

## v2.2.1 — 2026-07-31

✨ **Adventure ambience polish** — a follow-up pass that adds gentle motion and
colour to the visual overhaul.

### Added

- **Cinematic colour-grade** — the WebGL overworld now runs a subtle filmic
  grade (richer greens/blues, a touch of contrast) for a warmer, more modern
  look; skipped entirely under reduced-motion.
- **Living battle backdrops** — clouds drift across the sky, the sun/moon gently
  breathes and the scenery band sways, so fights feel alive instead of static
  (all disabled automatically under reduced-motion; hidden underground/indoors).

### Changed

- **Colour-graded wildflowers** — meadow blossoms now bloom in a cottage-garden
  spread (scarlet, gold, blush pink, lavender) instead of one repeated dot.

## v2.2.0 — 2026-07-31

🎨 **Adventure visual overhaul** — the RPG mode gets a modern, cooler coat of
paint across the overworld, battles and even the reduced-motion fallback.

### Added

- **Biome & time-aware battle backdrops** — wild and trainer fights now open on a
  layered scene (sky gradient + rolling scenery band + a sun/moon orb) chosen
  from where you're standing: meadow, water, cave, sandstorm, snow or indoor,
  with a cool night wash after dark.
- **Trainer look customization** — pick your overworld appearance (Red, Leaf,
  Ace or Blaze) from the field menu's Pokémon tab; the choice live-swaps in both
  renderers and persists to your save.

### Changed

- **Livelier meadows** — the Pixi overworld now scatters tinted grass variants
  and rare wildflowers for a hand-planted look, and the day/night cycle adds
  soft golden-hour and cool-morning light bands.
- **Prettier reduced-motion fallback** — the shape-drawn canvas overworld was
  rebuilt with gradients, layered tiles and textured grass/water/trees, so
  players without WebGL (or with reduced-motion) get a far nicer map.

## v2.1.0 — 2026-07-29

📱 **Mobile-first overhaul & new arcade mode** — a thumb-friendly navigation
rebuild, device haptics, swipe gestures everywhere, and a brand-new duel game.

### Added

- **Mobile bottom tab-bar** — phones now get a thumb-reachable tab-bar (Home ·
  Dex · a raised Battle action · Quest · More) instead of the 13-item burger
  dropdown. "More" opens a bottom sheet with every destination. Hidden at `md`+
  where the header nav takes over.
- **Stat Showdown** (`/showdown`) — a fast "higher-or-lower" duel: two Pokémon,
  one random base stat, guess the winner and stack a streak. Tap, swipe or use
  arrow keys; best streak persists and results are shareable. Teased on Home.
- **Haptic feedback** — a `HapticsService` fires tuned vibration patterns on
  catches, hits, taps and menu confirms (Vibration API). Respects reduced-motion
  and a new **Feel** toggle in the Trainer Profile; hidden on unsupported
  devices.
- **PWA install prompt** — a dismissible add-to-home-screen banner (native
  `beforeinstallprompt` on Chromium, manual Share-sheet hint on iOS); never
  shown once installed or dismissed.

### Changed

- **RPG overworld touch controls** — the whole map is now a virtual joystick
  (drag to steer, tap to interact), the on-screen D-pad grew to 48 px thumb
  targets, and encounters/steps carry haptic feedback.
- **Adventure field systems** — daily **forage** spots (seeded berry bushes
  that refill at local midnight), **catch combos** (chain the same species for
  better shiny odds and bonus XP), and **badge boons** (each gym badge grants a
  passive field perk), surfaced in the field menu and shop.
- **Pokédex** — the stats/gen pips and type-chip filters now collapse behind a
  **Filter** toggle on phones so the grid starts a full screen earlier; the
  page-header subtitle is hidden on the smallest screens.
- **Pokémon detail** — swipe left/right to move to the next/previous entry
  (mirrors the ←/→ keys), with a haptic tick.
- **Safe-area aware shell** — a shared `--nav-h` token plus safe-area mixins
  keep the topbar, content, back-to-top and install banner clear of notches and
  the gesture bar.
- **Contest** — the performer artwork is now fluid (`clamp`) and the berry
  grid is overflow-guarded on small screens.

### Verification

- Full build green; **393/393** unit tests pass (incl. new Stat Showdown logic
  specs).
- UI-shots sweep extended to `/showdown` with an added hard assertion for
  horizontal overflow at 320 px *and* 375 px across every route.

## v2.0.1 — 2026-07-15

📱 **Horizontal-overflow sweep** — a scripted scan of all 16 routes at 375 px
*and* 320 px hunted down every mobile horizontal scroll.

### Fixed

- **Pokédex toolbar** (the reported bug): the *Who's That?* + *3D Showcase*
  chips pushed the toolbar's min-content past the viewport, which silently
  un-clamped the type-chip swipe row and made the whole page scroll
  sideways. The toolbar and its left group now wrap (with slimmer chips
  ≤480 px), and the dex root carries an `overflow-x: clip` guard.
- **Topbar on ≤360 px phones** — brand + search + burger were 327 px of
  min-content, so *every* route scrolled 7 px on an iPhone SE. Tighter
  gaps/padding and the ARENA sub-brand steps aside below 360 px.
- **Pokémon detail** — the Back/prev/next top nav couldn't wrap and widened
  the page at 320 px.
- **Global safety net** — the app's `main.content` now clips horizontal
  overflow: an over-wide child can never widen the page again, while
  internal swipe rows keep their own scrolling.

### Verification

- Playwright overflow sweep: 16 routes × {375 px, 320 px} → **32/32 clean**
  (`scrollWidth === clientWidth`, 0 page errors); the mobile dex screenshot
  confirms the wrapped toolbar reads naturally. 378/378 unit tests; clean
  production build.

## v2.0.0 — 2026-07-15

👑 **PokéVerse Arena 2.0** — the adventure gets its ending, the Pokédex gets
a second (3D) identity, and a self-playthrough hunted down every reported bug.

### Added

- **The Elite finale (RPG endgame)** — three new maps close the story:
  **Victory Pass** (Route 5, a snow-swept climb with Lv 26–30 wilds incl.
  rare Snorlax/Lapras/Jynx and two sight-line Ace Trainers), **Crownspire
  City** (fifth town: plaza, Center/Mart, lore NPCs) and the **Elite Hall**
  — a no-healing gauntlet where Elite Rin (psychic) and Elite Kael
  (dragon-fang) challenge on sight from *beside* the corridor (beaten elites
  never block the path), and **Champion Aria** (Pidgeot/Rhydon/Arcanine/
  Alakazam/Dragonite, Lv 32–35) waits on the dais. Beating her sets
  `beat-champion`, pays 10 000 ₽ and rolls the Hall-of-Fame epilogue.
  Mistfall's east gate opens with the Tide Badge; two new quests (16 total)
  and the objective banner point the way.
- **Pokédex Showcase (the "3D dex")** — a second dex *version* at
  `#/showcase` (the classic grid is untouched; a **3D Showcase** chip in the
  dex toolbar and a ⌘K entry switch): one Pokémon at a time on a
  type-colored stage with orbiting rings, a giant blurred artwork echo,
  pointer-parallax tilt + levitation, stat radar, evolution chain, cry and
  shiny toggles, ‹ › / arrow-key / swipe navigation and a jump-to-number
  field. Deep-linkable (`?id=94`), mobile-first, zero horizontal overflow.
- **Compare radars** — the compare overlay opens with **overlaid stat
  polygons** (up to four, color-coded with a legend, `screen`-blended) above
  the classic table; geometry shared with the quickview via a new pure
  `stat-radar` module.
- **Evolution chain in the quickview** — stages with pixel sprites and the
  current Pokémon ringed; branching families (Eevee) fan out inside their
  stage; single-stage lines hide the strip. Memoized per species.

### Fixed (found by playing the game myself)

- **"No encounters in tall grass"** — encounter rolls were fine; the v1.18
  art swap had made tall grass nearly indistinguishable from decorated
  meadow. Encounter grass is now an unmistakable dense thicket: darker
  tinted bed + three staggered, swaying tufts.
- **Escape never closed the RPG field menu or shop** (only the Resume
  button did) — both now close on Esc/X, matching the key that opens them.
- **Field menu overflowed phone viewports** (tabs forced a ~560 px minimum
  width; the HP bars and Resume button ran off-screen) — the menu is
  shrinkable now with a swipeable tab row.
- **Home page horizontal overflow on phones** — the progression chip row's
  no-wrap scroll made the hero grid column wider than the viewport
  (`.hero-copy` now has `min-width: 0`); the more chips you earned, the
  wider the page got.
- **`InvalidStateError` on every load** — Angular's view transition raced
  the first paint; the initial navigation now skips it.
- **Stale PWA caches** — the service worker version moved to `v3`, clearing
  caches that predate the Ninja Adventure art swap.
- **Compare/Who's-That ignored Escape** — one handler now dismisses
  whichever dex overlay is open.

### Verification

- 378/378 unit tests (map-registry spec validates the three new maps);
  production build clean.
- **Self-playthrough**: scripted runs covered new game → starter → grass
  battle *to the win* (incl. forced-switch after a recoil KO) → field-menu
  tabs → save, plus a seeded 4-badge save that stormed the Elite Hall and
  **beat Rin, Kael and Champion Aria back-to-back** — 0 console errors.
  Mobile runs verified the menu fix, the showcase and the home page
  (overflow gone).

## v1.20.0 — 2026-07-15

🎴 **Quickview 2.0 & VS banners** — the dex popover flips to a stat radar,
and RPG trainers announce themselves face-first.

### Added

- **Quickview card flip** — a *Radar* chip flips the Pokédex popover
  (rotateY, `preserve-3d`, instant under reduced motion) to a back face with
  an **SVG stat radar**: a type-colored hexagon over 25/50/75/100 % rings,
  labeled axes with raw values (HP at 12 o'clock), BST in the header, and a
  ‹ chip to flip back. Radar geometry is pure math shared by rings, axes,
  labels and the shape polygon.
- **Quickview parallax** — the popover itself tilts subtly (5°) under the
  pointer, matching the grid's holo cards.
- **Trainer VS banner (RPG)** — trainer battles open with a cinematic pill:
  the challenger's **faceset** plus "«Name» wants to battle!", sliding in
  and fading after ~2.4 s. The character key rides `BattleSetup.portrait`,
  fed by all three entry paths (interaction, line-of-sight spotting,
  rematch).

### Verification

- 378/378 unit tests; production build clean.
- Playwright: quickview opened on Charizard, front shot, flipped to the
  radar (all six axes + BST verified readable; a clipped Back chip was found
  and moved into the header before release) — 0 console errors. The VS
  banner is template/AOT-covered; its portrait keys reuse the v1.19 faceset
  set.

## v1.19.0 — 2026-07-15

✨ **Portraits, holo cards & staged battles** — JRPG dialogue faces, a 3D
Pokédex and grounded battle arenas on every screen size.

### Added

- **Dialogue portraits (RPG)** — the Ninja Adventure facesets
  (`public/rpg/facesets/`, CC0) frame the speaker beside every dialogue line:
  NPC interactions pass their character key through `runScript`, well-known
  narrators (Prof. Oak, Mom) resolve via a static map, and a redundant
  "Name: " text prefix is stripped since the label already names them.
  Unknown keys (e.g. roaming-Pokémon NPCs) gracefully show no portrait.
- **Ambient petals (RPG)** — outdoor maps breathe: ten drifting, slowly
  spinning petals tinted per region (sakura pink at home/Verdant, desert
  amber around Sunreach, sea mist near Mistfall, leaf green elsewhere);
  suppressed during rain/snow/sandstorms and under reduced motion.

### Changed

- **Pokédex cards go 3D-holo** — deeper pointer tilt (12°) with hover scale,
  a TCG-style **holo foil** (pointer-angled rainbow, masked at the glare,
  `color-dodge`; loud on shiny/favorites), true depth layers
  (artwork/name/types ride `translateZ` above the card plane) and an idle
  **levitation** on the artwork, staggered per card. Touch drives the same
  tilt; `prefers-reduced-motion` disables all of it.
- **Battle stages** — elliptical, accent-lit **ground platforms** under both
  combatants in the quick battle, tournament/spire matches (plus a faint
  horizon line) and the RPG battle, sized for phone and desktop; the chimera
  hue filter now keeps its drop shadow.

### Verification

- 378/378 unit tests; production build clean.
- Playwright: Oak's portrait confirmed in a fresh intro, holo tilt shot on a
  hovered dex card, quick battle shot on desktop (fog weather) and 375 px
  mobile (one-screen fight intact) — 0 console errors across all runs.

## v1.18.0 — 2026-07-15

🎨 **Adventure art overhaul** — the RPG overworld moves to the gorgeous CC0
**Ninja Adventure** pack (pixel-boy & AAA) with autotiling and real walk cycles.

### Changed

- **New tilesets** (`public/rpg/tilesets/nj-*.png`, CC0 — see LICENSE.md):
  a 28-column outdoor master sheet (houses with doors, trees, fences, signs,
  props), patterned interior floors and room-frame walls. The old Kenney
  sheets are retired with thanks.
- **Autotiled paths & walls** — `pathAutoIndex`/`wallAutoIndex` (pure,
  unit-tested) pick rounded 3×3-blob tiles from same-kind neighbor masks, so
  dirt roads get rounded corners on grass and interiors read as framed rooms;
  1-thick wall runs face their side toward the floor via hints.
- **Trees with depth** — tree rows fuse alternating pine halves into full
  two-tile-tall conifers whose crowns land on a **canopy layer above
  entities** (you walk behind treetops); isolated trunks and odd row ends use
  a self-contained round tree.
- **Living ground** — seeded grass texture variants (`tileHash`), tall grass
  as swaying tufts from the pack, water re-tinted to the pack's palette
  (#72C4E6) with **deep-rim + foam shorelines** and the occasional lily pad
  on calm open water.
- **Real 4-direction walk cycles** — every character sheet carries
  down/up/left/right columns × 4 walk frames; the player animates while
  stepping (and faces on blocked bumps), wandering NPCs face their travel
  direction and cycle frames mid-glide. Seven distinct villagers: hero, girl,
  professor, nurse, straw-hat clerk, gym leader, elder.
- **Doors as overlays** — a standalone door leaf on house walls outdoors and
  on the floor indoors, so entrances read at a glance.

### Verification

- 378/378 unit tests (11 new: blob autotiling incl. floor-side hints, frame
  rects per sheet, char frame layout, tile hash).
- Playwright drove a fresh adventure (intro → starter → overworld walk →
  town tour) on desktop + a mobile new-game run — 0 console errors; bedroom,
  town and mobile screenshots inspected.

## v1.17.0 — 2026-07-14

🧬 **Secret chimera bosses** — the Fusion Lab escapes into the Ascension Spire.

### Added

- **Chimera keepers** — late boss floors (10: 25 %, summit: 40 %, seeded per
  run, so daily climbs share the encounter) may swap the floor guardian for a
  **Chimera Keeper** (Geneweaver Syl, Dr. Helix, The Splice Warden, Curator
  Myx). Their ace is a real **fused Pokémon**: `fuseBattlers` (new in
  `game/fusion/fusion.ts`) splices name, types, head/body-weighted stats and
  an interleaved four-move set from two seeded donors, built two levels hot.
  In battle it wears the body's artwork **hue-rotated toward the head's
  palette** (new UI-only `Battler.hue`), and the keeper announces it with an
  ace quip.
- **Tell, don't spoil** — the boss door's blurb turns to *"Something in there
  sounds… stitched together."*, and the hub rules line now carries the rumor.
- **Tame the chimera** — beating a keeper pays +60 ₽ and puts a unique
  **"Tame …"** card on top of the reward draft: the defeated chimera joins
  your party at full HP (party full → it dissolves into coins).
- **Meta + honors** — `SpireMeta.chimeraWins` (persisted, survives run
  records) shows as an iridescent *Chimeras slain* stat on the hub once > 0,
  a *Chimeras slain* Records row on the profile, and two achievements:
  **Chimera Slayer** (first kill) and **Myth Hunter** (three). 27 total.

### Verification

- 367/367 unit tests (6 new: `fuseBattlers` splice/moves/id, chimera roll
  determinism + floor gating, meta carry-through, achievement thresholds).
- Playwright: scripted Spire run into a real floor-1 battle (sprites, trays,
  moves render; 0 console errors) + hub/profile shots.

## v1.16.0 — 2026-07-12

Nuzlocke honors — a memorial in the field menu and profile achievements.

### Added

- **In memoriam** — on Nuzlocke saves the field menu's Dex tab shows the
  memorial: every fallen partner as a grayscale sprite with name and the
  level it fell at, framed by a dashed mourning border.
- **Nuzlocke achievements** — `ProfileState.nuzlockeBadges` (the most
  Adventure badges held on any single Nuzlocke slot; all three save slots
  are scanned) drives **Survivor** (first badge on a Nuzlocke run) and
  **Iron Grit** (all four demo badges on one run), plus a *Nuzlocke badges*
  Records row. 25 achievements total.

## v1.15.0 — 2026-07-12

💀 **Nuzlocke mode** for the Adventure (RPG) — the classic hardcore challenge,
opt-in per save slot.

### Added

- **Nuzlocke runs** — every empty save slot offers a *Nuzlocke* start next to
  *New Adventure* (rules in the tooltip and in Prof. Oak's intro). The three
  classic rules, enforced by a pure, unit-tested rules module
  (`game/rpg/nuzlocke.ts`, 8 specs):
  1. **One catch per route** — only the first wild battle on each map may
     throw balls; the chance is spent when the battle starts, win, lose,
     flee or catch (fishing counts). Later attempts get a battle-log refusal.
  2. **Permadeath** — fainted partners leave the party for a **memorial**:
     the battle result lists `💀 … fell in battle`, and the title-screen slot
     shows the fallen count.
  3. **Whiteout ends the run** — with no survivors the save is erased after
     a farewell beat, with a global toast honouring the fallen.
- **UI ties** — a 💀 marker in the overworld location HUD (both renderers)
  and on the title-slot name; Nuzlocke state lives on the save
  (`RpgSave.nuzlocke`), so classic saves are byte-compatible and unaffected.

## v1.14.0 — 2026-07-12

Home page decluttered — a phone now sees the whole landing page in a third of
the scroll — plus a daily silhouette game and a stamped Trainer Card.

### Changed

- **Mobile home redesign** (~4600 px → ~1500 px page height at 375 px width):
  - The **3D hero orb is desktop-only** — below `lg` it's hidden *and* the
    WebGL scene is never initialized (saves a context + ~320 px of scroll
    before any content).
  - The **feature grid becomes a dense two-column launcher** on phones (icon +
    title only; descriptions and "Explore →" return at `md`). Thirteen big
    cards were the bulk of the scroll height.
  - The **"Today" strip is a horizontal swipe row** with scroll-snap on
    mobile (three cards at ≥900 px), and the **dashboard chips scroll in one
    row** instead of wrapping four deep.
  - Tighter hero paddings/lead; section titles scale down on phones.

### Added

- **Daily silhouette** — a third "Today" card plays *Who's that Pokémon?*
  right on the landing page: a seeded, blacked-out sprite of the day; the
  first tap fades the colours in, the second opens its detail page. Zero API
  calls, like the rest of the strip.
- **Trainer Card stamp** — the shareable card now carries a tilted, dashed
  "LAB SPECIAL of the day" rubber stamp with both seeded donor sprites, so
  every card is unique to its day.

## v1.13.0 — 2026-07-12

Today at a glance + a shareable Trainer Card.

### Added

- **"Today" strip on Home** — two compact cards between the hero and the
  feature grid: the **Daily Challenge** (state-aware copy — ready / cleared /
  attempt spent — plus live streak and both matchup sprites) and **Today's
  Lab Special** (both seeded donors), each one tap from playing. Sprites come
  straight off the id-addressed CDN — zero API calls on the landing page.
- **Trainer Card** — a *Share Trainer Card* button on the profile renders a
  1200×630 PNG on an offscreen canvas: accent-palette border and glows, name,
  title, rank pill, achievement bar, six record chips and up to three
  favourite Pokémon artworks (a drawn Poké-orb when there are none). Uses the
  Web Share API where available, otherwise downloads — verified end-to-end
  with a scripted download check.

### Changed

- **Micro-polish** — text selection now uses the accent palette and the grey
  mobile tap-flash is gone (`-webkit-tap-highlight-color: transparent`).

## v1.12.0 — 2026-07-12

Mobile & pacing quality-of-life: the PWA respects the OS rotation lock, a
whole fight fits one phone screen, battles play at 1×/2×/3×, and the RPG gets
a touch run toggle.

### Fixed

- **Installed PWA no longer rotates against the OS rotation lock.** The
  manifest declared `"orientation": "any"`, which overrides the system
  auto-rotate setting in standalone mode on Android — the app kept rotating
  even with the lock on. The member is now omitted, so the installed app
  follows the system lock exactly like the browser; the service-worker cache
  version was bumped (`v1` → `v2`) so installed clients pick the fix up.

### Added

- **Battle speed 1×/2×/3×** — the shared battle presenter owns a persisted
  playback speed that divides every pacing beat; a small ×-chip on the arena
  cycles it in the quick battle, tournament matches and RPG fights alike.
  Scripted RPG beats (catch shakes, item use, whiteout) are speed-aware too.
- **RPG touch run toggle** — a sticky 🏃 button joins A/B on the on-screen
  pad in both overworld renderers; the canvas fallback also gained keyboard
  Shift-run for parity.

### Changed

- **Mobile battle fit** — below 768 px the page header hides once a fight
  starts, fighters/info cards/log tighten, and the full fight (arena, four
  moves, log) fits one screen — no more scrolling to reach the attacks. The
  RPG battle got the same compaction (field 225 px, log 74 px).

## v1.11.0 — 2026-07-12

Fusion Lab round 2 — the daily **Lab Special** — plus shiny sparkles in the
Pokédex and deeper cross-app ties.

### Added

- **Today's Lab Special** — a seeded fusion of the day (`dailyFusionPair`,
  pure + unit-tested, same pair for every trainer, head ≠ body guaranteed).
  A golden banner on the Fusion Lab previews the spliced name and both donors
  straight from the in-memory dex index (zero fetches) and loads the pair on
  click; the ⌘K palette gains a "Splice today's Lab Special" action.
- **Shiny sparkles** — with shiny mode on, every Pokédex card gets two
  twinkling golden sparks over the artwork, de-synchronized per card by
  reusing the grid's entrance-stagger delay (pure CSS, reduced-motion safe).
- **Quickview → Fuse** — the Pokédex quick-view popover gains a *Fuse* chip
  that sends the Pokémon into the lab as head donor.
- **Profile** — a *Fusions registered* row in Records; the Home "What's next"
  coach now suggests your first splice once you've won a cup.

### Notes

- `dailyFusionPair` reuses the shared `SeededRng` + `dailySeed` machinery the
  Daily Challenge is built on — one seeding convention across the app.

## v1.10.0 — 2026-07-12

⚗️ **Fusion Lab** — a brand-new mode — plus a global UI/FX pass.

### Added

- **Fusion Lab** (`/fusion`) — splice any two Pokémon into a new species
  ([full doc](features/fusion-lab.md)):
  - Deterministic engine (`game/fusion/fusion.ts`, pure + 17 unit tests):
    syllable-spliced **name**, head-primary + differing-body **typing**,
    head/body **2:1-weighted stats** (mind vs. physique), seeded ability &
    epithet, averaged height/weight.
  - **Fused visual** — the body's artwork re-tinted toward the head's palette
    via a type-hue `hue-rotate`, inside a spinning two-tone halo ring.
  - **DNA-merge animation** — parents stream into a pulsing energy beam, the
    fusion pops in with a spring reveal + spark burst (reduced-motion safe).
  - **Chimera cry** — head's cry answered by the body's, pitched up.
  - **Fusion Dex** — persist keepers, reload or remove them from a gallery;
    registering pops the shared toast.
  - **Share links** — the pair lives in the URL (`?head=6&body=150`); Share
    copies a summary + deep link.
- **Cross-app integration** — a **Fuse** quick action on the Pokémon detail
  page, a Fusion Lab page + "Fuse two random Pokémon" action in the ⌘K
  palette, a Home feature card, a nav entry, and two achievements
  (**Mad Scientist**, **Gene Weaver**) via `ProfileState.fusionsRegistered`.
- **Back-to-top FAB** — a glass floating button fades in after deep scroll on
  any page (great for the infinite-scroll Pokédex) and smooth-scrolls up.
- **Primary-button light sweep** — `.btn-primary` gets a hover shine sweep,
  app-wide, pure CSS, disabled under reduced motion.

### Fixed / tooling

- `npm run shots` now covers **Fusion, Odyssey and Adventure**, and routes
  with query params no longer crash the screenshot writer on Windows
  (filename sanitization).
- `package.json` version (stale at 1.7.0) re-synced with `core/version.ts`.

## v1.9.0 — 2026-07-04

Adventure (RPG) overhaul, part 2 — "The Misted Coast".

### Added

- **New region beyond Sunreach** — a badge-gated south gate (needs the
  **Knuckle Badge**) opens **Route 4**, the rain-swept **Mistfall Town** built
  around a tidal bay, and the **Mistfall Gym** — Leader Nerida (Water) and the
  fourth demo badge, the **Tide Badge**. Route 4 adds a line-of-sight Ranger
  and Mistfall a Swimmer trainer, ground items, and bay **fishing** (day/night
  tables including a rare night **Lapras**).
- **Day/night encounters** — `EncounterEntry.time` restricts a wild to `'day'`
  or `'night'`; `rollEncounter` filters the table by the current band
  (`timeBand`, pure + unit-tested). Route 4 fields sun-lovers (Psyduck,
  Meowth, Staryu) by day and nocturnals (Zubat, Hoothoot, Murkrow) after dark;
  the overworld header shows a 🌞/🌙 badge so the clock is legible.
- **Quests** — two new milestones: *Earn the Tide Badge* and *Catch a
  nocturnal Pokémon*; the objective banner now points to Mistfall after the
  third badge.

### Notes

- The map-registry integrity spec validates the three new maps (dimensions,
  warp targets, NPC/sign/item bounds) in CI.

## v1.8.0 — 2026-07-04

Odyssey deep pass — economy, relics, guardian fields & profile ties.

### Added

- **Coins & wandering trader** — clearing a wave now pays coins (scaling with
  wave + kind). After every **guardian** falls, a seeded shop appears: restock
  Poké Balls, buy a team heal, pick up a held item, or buy one of two **relics**
  (`coinsForWave` + `generateOdysseyShop`, unit-tested).
- **Relics** — the Odyssey borrows the Spire's run-long relic system (Lucky
  Coin, Vitamin Boost, Leftovers Aura, Swift Feather, Guardian Shell,
  Berserker Band, Focus Charm). Held relics tint the party bar as chips and
  boost the team via `applyRelicsToTeam` each fight.
- **Guardian field conditions** — each biome's boss imposes a persistent
  battlefield from turn one (Grassy/Psychic/Electric Terrain, Rain, Sun, Sand,
  Snow), shown on the wave preview and passed to the match via `setup.field`.
- **Profile integration** — `ProfileState` gains `odysseyBestWave` +
  `odysseyUnlocked`; two records rows and three achievements (**Wayfarer**
  wave 10, **Endless Marcher** wave 30, **Roster Builder** 12 starters), and
  Odyssey depth now feeds the rank score.

## v1.7.0 — 2026-07-03

### Added

- **Odyssey** (`/odyssey`) — a new, PokéRogue-inspired **endless roguelike**
  mode, complementing the Spire's fixed climb:
  - **Eight cycling biomes** (ten waves each, +15 foe levels per full lap),
    each with its own species pool, tint and a wave-10 **guardian boss**;
    elite packs every 5th wave; AI tier scales basic → strong → elite.
  - **Daze-catch**: winning a wave opens one catch window on the lead foe
    (65/45/25% per ball by wave kind, balls are scarce). Catches join the
    team level-matched *and* permanently **unlock the species as a starter**
    (`odyssey:meta`) — the collection is the meta-progression.
  - **Growth**: the team levels after every wave and **auto-evolves** past
    evolution thresholds (live chain lookup, cache-first); HP carries between
    waves as max-HP fractions (no free healing).
  - **Seeded reward drafts** (heal / ball cache / Rare Candy / held item) and
    a **Daily march** seed shared by everyone.
  - Fights reuse the shared `pv-tournament-match` component, so the full
    engine depth applies. Pure wave/meta logic in `game/odyssey/` (11 specs).
  - Wired into the nav, home grid and the ⌘K palette (try "pokerogue").

## v1.6.0 — 2026-07-03

Adventure (RPG) overhaul, part 1 — "Angler, Ledges & Wild Luck".

### Added

- **🎣 Fishing** — Fisher Finn by the Verdant Town pond hands over the **Old
  Rod** (new key item + two quest-log entries). Face any water tile and press
  A to cast: maps can define a `fishing` encounter table (`MapDef.fishing`),
  authored for the Verdant pond (Magikarp/Poliwag/Psyduck) and the Sunreach
  fountain (Goldeen/Staryu/… and a 1-in-10 **Dratini**). Hooked battles open
  with "The hooked X attacks!".
- **🧴 Repel** — new Mart item (₽350): suppresses wild rolls for 100 steps
  (`RpgSave.repelSteps`), used straight from the Bag without a target, with a
  wear-off toast. New `field` item category.
- **✨ Shiny wilds** — every wild roll (grass *and* fishing) has a 1/128 shiny
  chance: shiny artwork in battle, a sparkle log line, and the caught
  `PartyMon.shiny` flag surfaces as ✨ in the party HUD, field menu and box
  (shiny box sprites).
- **🪾 One-way ledges** — classic hop-down ledges (`ledgeLanding` in
  `movement.ts`, unit-tested): pressing down vaults the ledge with a little
  arc + landing dust; every other approach is blocked. Ledge tiles are tinted
  earthy so they read as drops. Route 3's authored ledges now behave.
- **🗺️ Area-name banner** — entering any map pops an animated location banner
  (also on first load — found & fixed: the initial map build ran before the
  ticker, so the banner never fired on entry).
- **🎮 Gamepad support** — the Pixi overworld polls the first connected pad:
  left stick / d-pad walks, A interacts, B opens the menu, X runs.

### Changed

- **Overworld graphics pass** — soft drop shadows under the player and every
  NPC (grounded while the sprite bobs/hops), wandering sparkle glints on
  water tiles.

### Fixed

- Fisher Finn originally spawned in the town's main walking column and could
  block the path south (caught by the checked-in adventure E2E); he now fishes
  from the pond's east bank.

## v1.5.0 — 2026-07-03

### Added

- **Share your daily** — the daily result panel gains a *Share result* button
  that builds a Wordle-style text: challenge number + date, outcome + turn
  count + streak, and one emoji per player turn (🟩 super effective, 🟨
  neutral, 🟥 resisted, 🟪 immune, ⬜ miss, 💥 crit), wrapped at ten per row.
  Uses the native share sheet when available, otherwise copies to the
  clipboard with a confirmation toast. Pure helpers (`dailyNumber`,
  `turnEmoji`, `buildShareText`) are unit-tested.
- **Daily-streak achievements** — two new milestones, *On Fire* (3-day best
  streak) and *Eternal Flame* (7-day), evaluated from the persisted daily
  record; the achievement watcher toasts them like any other unlock. The
  profile records grid shows *Daily streak (best N)* and the home dashboard
  gains a 🔥 streak chip.

### Changed

- **Component-style budgets** raised in `angular.json` (warn 8 kB → 20 kB,
  error 20 kB → 32 kB): five feature stylesheets (tournaments 18.1 kB, arena
  14.3 kB, contest 12.7 kB, team-builder 11.8 kB, pokemon-detail 11.1 kB) are
  intentionally rich single-page components; the old threshold produced
  permanent warning noise on every build.

## v1.4.0 — 2026-07-03

### Added

- **Daily Challenge** — the Battle Arena's setup screen gains a challenge card:
  every UTC day derives one deterministic matchup (fighters *and* battle seed)
  from the date via `SeededRng`, so every trainer worldwide fights the same
  battle. The first attempt of the day counts toward a consecutive-day win
  streak (current / best / total wins, persisted as `pv:daily:record`); a loss
  breaks it, a skipped day lapses it, retries replay the identical seeded
  battle without touching the record. A counted win pops a streak toast.
  - Pure logic in `src/app/game/daily/daily.ts` (day keys, matchup derivation,
    streak fold) with 10 unit tests.
  - `DailyService` handles persistence + reporting; `?daily=1` deep-links and
    auto-starts (also from a finished battle), wired to a new ⌘K palette
    action "Fight the Daily Challenge".

### Fixed

- Deep-linking `?daily=1` while a finished battle was still on screen did not
  start the challenge (the auto-start guard only accepted the setup phase).

## v1.3.0 — 2026-07-03

### Added

- **Achievement unlock toasts** — earning any of the ten achievements now pops
  a celebratory toast (gold gradient icon, name + description) no matter which
  system earned it. `AchievementWatcherService` re-aggregates progression on
  every navigation plus a slow 30 s poll, diffs the unlocked set against a
  persisted "seen" list (`pv:achievements:seen`) and toasts only the delta.
  The very first run baselines silently, so pre-existing progress doesn't
  spam; a progress reset re-arms the toasts. Pure diff logic
  (`achievement-diff.ts`) is unit-tested.
- **Global toast system** (`src/app/core/ui/toast/`) — a reusable
  `ToastService` + `pv-toasts` stack (bottom-right, `aria-live="polite"`,
  click to dismiss, auto-dismiss after 6 s, capped at 4). Feature-local inline
  toasts (Spire, World, RPG) are unchanged; this is for cross-cutting
  notifications.

## v1.2.0 — 2026-07-03

### Added

- **Recent Pokémon in the palette** — the command palette now opens with a
  *Recent* group: the last eight detail pages you visited, most recent first,
  with sprite thumbnails. Recorded at the data layer
  (`PokemonDetailService.load` success → `RecentPokemonService`), so every way
  of reaching a detail page counts; deduplicated and persisted. Pure list
  logic (`pushRecent`) is unit-tested.
- **Accent themes** — an *Appearance* section on the Trainer Profile with five
  curated palettes (Aurora default, Ember, Verdant, Sakura, Solar). The new
  `ThemeService` (`src/app/core/theme/`) overrides the `--accent*` design
  tokens on `<html>`, so the whole app retints instantly; the choice persists
  and is re-applied at startup by the shell. Picking Aurora removes the
  overrides so the stylesheet defaults rule again.

### Documentation

- New feature doc `docs/features/command-palette.md`; index, app-shell and
  profile docs updated accordingly.

## v1.1.0 — 2026-07-03

### Added

- **⌘K Command Palette** (`src/app/features/command-palette/`) — a global
  overlay opened with `Ctrl+K` (or the topbar search pill) that offers:
  - *Go to* — every page, searchable by name and hidden keywords
    (e.g. "gym" finds the Arena).
  - *Actions* — "Surprise me" (random Pokémon detail page), shiny-sprite
    toggle, jump to favorites.
  - *Pokémon* — live search over the Pokédex index by name or #number with
    sprite thumbnails; `Enter` opens the detail page.
  - Fully keyboard-driven (`↑`/`↓`, `Enter`, `Esc`), ARIA combobox/listbox
    semantics, backdrop click closes. Lazy-loaded via `@defer (on idle)` so it
    costs the initial bundle nothing.
- **Pokédex skeleton loading** — the first load now shows 12 shimmering
  placeholder cards (staggered fade-in) instead of a spinner; screen readers
  still get a loading status announcement.

### Changed

- **Router view transitions** — `withViewTransitions()` plus a fade-out /
  rise-in animation between pages (View Transitions API). Unsupported browsers
  skip it; `prefers-reduced-motion` disables it.
- **Topbar** — new search pill (icon-only on mobile, `Ctrl K` hint on desktop,
  full "Search…" label ≥1600px), a subtle shadow once the page scrolls, and
  `min-height` instead of a fixed height so the 11-item nav wraps gracefully
  inside the glass panel on mid-size screens (previously it could overflow).
- **Buttons** — global `:active` press feedback (tiny scale-down) for snappier
  micro-interactions.
