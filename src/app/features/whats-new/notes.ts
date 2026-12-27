import type { ReleaseNote } from '../../game/news/whats-new';

/**
 * What players can try, newest first. A release with nothing to try gets no entry; a new one is
 * written by hand in both languages (1 to 4 sentences of at most 90 characters).
 */
export const NOTES: readonly ReleaseNote[] = [
  {
    version: '3.12.0',
    date: '2026-12-27',
    en: [
      'Rift Hunter has a Daily Run: one try a day, the same for everybody, up to 80 coins.',
      'After your first win you can choose risk levels. They are harder and give more shards.',
      "The collector's book shows every card, item, foe and boss you have met.",
      'Three new achievements are waiting for Rift Hunters.',
    ],
    de: [
      'Der Rissjäger hat einen Tageslauf: ein Versuch am Tag, für alle gleich, bis 80 Münzen.',
      'Nach deinem ersten Sieg wählst du Risikostufen. Sie sind schwerer und geben mehr Splitter.',
      'Das Sammelbuch zeigt alle Karten, Items, Gegner und Bosse, die du schon getroffen hast.',
      'Dazu gibt es drei neue Erfolge für Rissjäger.',
    ],
  },
  {
    version: '3.11.2',
    date: '2026-12-27',
    en: [
      'Rift Hunter: the Rift Camp is open. Spend your Rift shards there after your first run.',
      'It has twelve more Pokémon, four items and help such as more HP.',
      'The first boss now gives fewer shards, the last one more. A win brings as many as before.',
    ],
    de: [
      'Rissjäger: Das Lager ist offen. Nach deinem ersten Lauf kaufst du dort mit Risssplittern.',
      'Es gibt zwölf weitere Pokémon, vier Items und Hilfen wie mehr KP.',
      'Der erste Boss gibt jetzt weniger Splitter, der letzte mehr. Ein Sieg bringt gleich viel.',
    ],
  },
  {
    version: '3.11.1',
    date: '2026-12-27',
    en: [
      'Hatchery: your points from all runs now open five gifts for free runs.',
      'Choose an heir on the closing day. It comes along to your next free run.',
      'All your heirs stand in the family tree. Three new achievements are waiting.',
    ],
    de: [
      'Brutstätte: Deine Punkte aus allen Läufen öffnen jetzt fünf Geschenke.',
      'Wähle am Schlusstag einen Erben. Er kommt mit in deinen nächsten freien Lauf.',
      'Alle deine Erben stehen in der Ahnentafel. Dazu gibt es drei neue Erfolge.',
    ],
  },
  {
    version: '3.11.0',
    date: '2026-12-27',
    en: [
      'New mode: Rift Hunter. Walk, dodge and attack in real time through 15 rooms.',
      'Take a new card after every fight and beat three bosses.',
      'Too hard? The options slow it down, warn you longer and soften the hits.',
      'Your first win brings 100 coins.',
    ],
    de: [
      'Neuer Modus: der Rissjäger. Laufen, ausweichen und angreifen in 15 Räumen.',
      'Nimm nach jedem Kampf eine neue Karte und besiege drei Bosse.',
      'Zu schwer? In den Optionen machst du es langsamer und die Treffer schwächer.',
      'Dein erster Sieg bringt 100 Münzen.',
    ],
  },
  {
    version: '3.10.1',
    date: '2026-12-27',
    en: [
      'Daily Hatchery: six weeks with six Pokémon, the same for everyone.',
      'It pays 40 to 80 coins once at least one client got a Pokémon.',
    ],
    de: [
      'Tages-Brutstätte: sechs Wochen mit sechs Pokémon, für alle gleich.',
      'Sie bringt 40 bis 80 Münzen, sobald mindestens ein Kunde ein Pokémon bekommen hat.',
    ],
  },
  {
    version: '3.10.0',
    date: '2026-12-27',
    en: [
      'New mode: the Hatchery. Find pairs that fit and hatch what your clients want.',
      'Pass moves on from parents to children, week by week, for twelve weeks.',
      'Stuck? A tip is always one press away, and it costs nothing.',
    ],
    de: [
      'Neuer Modus: die Brutstätte. Finde Paare und brüte aus, was deine Kunden wollen.',
      'Vererbe Attacken von den Eltern an die Kinder, Woche für Woche, zwölf Wochen lang.',
      'Du kommst nicht weiter? Einen Tipp gibt es jederzeit, und er kostet nichts.',
    ],
  },
  {
    version: '3.9.1',
    date: '2026-12-26',
    en: [
      'Dex Poker: win with a deck to open its next stake. There are eight for each deck.',
      'The combo book collects 55 combos and your best size of each.',
      'Three new achievements, and you can share your Daily Dex Poker.',
    ],
    de: [
      'Dex-Poker: Gewinn mit einem Deck und öffne seinen nächsten Einsatz, bis Stufe 8.',
      'Das Kombo-Buch sammelt 55 Kombos und wie groß deine beste war.',
      'Dazu gibt es drei neue Erfolge, und du kannst deinen Tages-Poker teilen.',
    ],
  },
  {
    version: '3.9.0',
    date: '2026-12-26',
    en: [
      'New mode: Dex Poker. Play Pokémon cards that belong together.',
      'Beat 15 rounds and five bosses, and make your deck better in the shop.',
      'Daily Dex Poker: one run a day, the same for everybody, up to 100 coins.',
    ],
    de: [
      'Neuer Modus: Dex-Poker. Spiel Pokémon-Karten aus, die zusammengehören.',
      'Schaff 15 Runden und fünf Bosse und verbessere dein Deck im Laden.',
      'Tages-Poker: jeden Tag ein Lauf, für alle gleich, mit bis zu 100 Münzen.',
    ],
  },
  {
    version: '3.8.2',
    date: '2026-12-26',
    en: [
      'Safari: your stars open five ranks and six pieces of equipment.',
      'The binoculars show who waits on each way at the next step.',
      'The Safari book collects who you caught, and where: 612 species in 387 areas.',
      'Stars you already have count at once, and there are three new achievements.',
    ],
    de: [
      'Safari: Deine Sterne öffnen fünf Stufen und sechs Teile Ausrüstung.',
      'Das Fernglas zeigt dir, wer auf jedem Weg beim nächsten Schritt wartet.',
      'Das Fangbuch sammelt, wen du wo gefangen hast: 612 Arten in 387 Gebieten.',
      'Deine bisherigen Sterne zählen sofort. Dazu gibt es drei neue Erfolge.',
    ],
  },
  {
    version: '3.8.1',
    date: '2026-12-26',
    en: [
      'Daily Safari: one expedition a day, the same region for everybody.',
      'It pays 40 coins, and 10 more for each of its three stars.',
    ],
    de: [
      'Tagessafari: jeden Tag eine Expedition, für alle in derselben Region.',
      'Dafür gibt es 40 Münzen und 10 mehr für jeden der drei Sterne.',
    ],
  },
  {
    version: '3.8.0',
    date: '2026-12-25',
    en: [
      'New mode: the Safari Expedition. Catch Pokémon in 387 real places of 8 regions.',
      'Every step is a risk: bring your backpack to camp before something scares you.',
      'You find it on the Play page.',
    ],
    de: [
      'Neuer Modus: die Safari-Expedition. Fang Pokémon an 387 echten Orten in 8 Regionen.',
      'Jeder Schritt ist ein Risiko: Bring deinen Rucksack rechtzeitig ins Lager!',
      'Du findest sie auf der Seite „Spielen“.',
    ],
  },
  {
    version: '3.7.6',
    date: '2026-12-25',
    en: ['The Adventure has new, calm title music: "The Keeper\'s Hearth".'],
    de: ['Das Abenteuer hat eine neue, ruhige Titelmusik: „The Keeper’s Hearth“.'],
  },
  {
    version: '3.6.23',
    date: '2026-12-24',
    en: [
      'Week stamps: 3 week pass tasks earn bronze, 5 silver and 7 gold.',
      'Find your stamps on the Play page, below the week pass.',
    ],
    de: [
      'Wochen-Stempel: 3 Aufgaben im Wochenpass geben Bronze, 5 Silber und 7 Gold.',
      'Deine Stempel findest du auf der Seite „Spielen“, unter dem Wochenpass.',
    ],
  },
  {
    version: '3.6.21',
    date: '2026-12-24',
    en: [
      'New on the Play page: the week pass with seven small tasks, new every Monday.',
      'All seven are open until Sunday, so do them in any order you like.',
    ],
    de: [
      'Neu auf der Seite „Spielen“: der Wochenpass mit sieben Aufgaben, jeden Montag neu.',
      'Alle sieben sind bis Sonntag offen. Du suchst dir die Reihenfolge aus.',
    ],
  },
  {
    version: '3.6.20',
    date: '2026-12-24',
    en: [
      'Weather, screens and traps in battle no longer hide names or HP on phones.',
      'Tap the field conditions button to see all of them, hazards included.',
    ],
    de: [
      'Wetter, Schilde und Fallen verdecken im Kampf auf dem Handy keine Namen und KP mehr.',
      'Tippe auf die Feldzustände, um alle zu sehen, auch die Fallen.',
    ],
  },
  {
    version: '3.6.19',
    date: '2026-12-24',
    en: [
      'Your Battle Diary now shows what you did today: battles, catches and more.',
      'Finish a Daybook page, a contest or a round of type training to see it there.',
    ],
    de: [
      'Dein Kampf-Tagebuch zeigt jetzt, was du heute gemacht hast: Kämpfe, Fänge und mehr.',
      'Auch ein fertiges Tagesheft, ein Wettbewerb und Typen-Training stehen dort.',
    ],
  },
  {
    version: '3.6.18',
    date: '2026-12-24',
    en: [
      'Your Battle Diary now shows your best partner and your wins in a row.',
      'It also tells you which type is hard for you, so you can practise.',
    ],
    de: [
      'Dein Kampf-Tagebuch zeigt jetzt deinen besten Partner und deine Siege in Folge.',
      'Es sagt dir auch, welcher Typ dir schwerfällt, damit du üben kannst.',
    ],
  },
  {
    version: '3.6.17',
    date: '2026-12-24',
    en: [
      'Fight at the beach, in the forest or in the League hall: six backgrounds are in the shop.',
      'You see them in the Arena, in cups, in the Spire and in the Odyssey.',
    ],
    de: [
      'Kämpfe am Strand, im Wald oder in der Ligahalle: Sechs Hintergründe gibt es im Münzladen.',
      'Du siehst sie in der Arena, in Turnieren, im Turm und in der Odyssee.',
    ],
  },
  {
    version: '3.6.16',
    date: '2026-12-24',
    en: ['The Pokédex now shows research stars. You can sort by them and find unfinished ones.'],
    de: ['Der Pokédex zeigt jetzt Forschungssterne. Du kannst danach sortieren und filtern.'],
  },
  {
    version: '3.6.15',
    date: '2026-12-24',
    en: ['Want the battle hints again? Settings can explain your next Adventure battle.'],
    de: ['Noch mal Kampftipps? Die Einstellungen erklären dir den nächsten Abenteuer-Kampf.'],
  },
  {
    version: '3.6.14',
    date: '2026-12-24',
    en: [
      'Each Pokémon now has five research stars. You find them on its page in the Pokédex.',
      'See it, catch it, fight with it, win with it and train it.',
    ],
    de: [
      'Jedes Pokémon hat jetzt fünf Forschungssterne. Du findest sie auf seiner Seite im Pokédex.',
      'Sehen, fangen, mit ihm kämpfen, gewinnen und trainieren: Für alles gibt es einen Stern.',
    ],
  },
  {
    version: '3.6.13',
    date: '2026-12-24',
    en: [
      'Your trainer card can wear a frame now: five new ones are in the Coin Shop.',
      'The frame shows on your profile and on the card picture you share.',
    ],
    de: [
      'Deine Trainerkarte kann jetzt einen Rahmen tragen: Fünf neue gibt es im Münzladen.',
      'Du siehst ihn in deinem Profil und auf dem Bild deiner Karte.',
    ],
  },
  {
    version: '3.6.11',
    date: '2026-12-24',
    en: [
      'Try new colours on in the Coin Shop before you buy them.',
      'The shop also tells you how to get coins.',
    ],
    de: [
      'Probier neue Farben im Münzladen an, bevor du sie kaufst.',
      'Dort steht jetzt auch, wie du Münzen bekommst.',
    ],
  },
  {
    version: '3.6.10',
    date: '2026-12-24',
    en: [
      'The game now keeps a safety copy before you import a save or reset your progress.',
      'You can also save a capsule as a file and bring it back on another device.',
    ],
    de: [
      'Vor dem Importieren oder Zurücksetzen macht das Spiel jetzt eine Sicherheitskopie.',
      'Du kannst eine Kapsel auch als Datei sichern und auf einem anderen Gerät laden.',
    ],
  },
  {
    version: '3.6.9',
    date: '2026-12-24',
    en: [
      'The Coin Shop is open! Buy five new colours with the coins you win.',
      'You find it in the menu under “Profile”.',
    ],
    de: [
      'Der Münzladen ist offen! Kauf dir mit deinen Münzen fünf neue Farben.',
      'Du findest ihn im Menü unter „Profil“.',
    ],
  },
  {
    version: '3.6.8',
    date: '2026-12-24',
    en: [
      'New save capsules: keep up to five copies of your game in this browser.',
      'Bring a copy back whenever you like. You find them on the Settings page.',
    ],
    de: [
      'Neu: Spielstand-Kapseln! Hebe bis zu fünf Kopien deines Spiels im Browser auf.',
      'Hol dir eine Kopie zurück, wann du willst – auf der Seite „Einstellungen“.',
    ],
  },
  {
    version: '3.6.7',
    date: '2026-12-24',
    en: [
      'The Battle Diary now lists your last 30 battles.',
      'Battles in the Adventure count there too.',
    ],
    de: [
      'Das Kampf-Tagebuch zeigt dir jetzt deine letzten 30 Kämpfe.',
      'Kämpfe im Abenteuer zählen dort jetzt auch.',
    ],
  },
  {
    version: '3.6.6',
    date: '2026-12-23',
    en: ['Back up, bring back or reset your save on the Settings page.'],
    de: ['Sichere deinen Spielstand jetzt auf der Seite „Einstellungen“.'],
  },
  {
    version: '3.6.5',
    date: '2026-12-23',
    en: ['New Battle Diary: see how many battles you have fought and won.'],
    de: ['Neu: Das Kampf-Tagebuch zeigt dir, wie oft du kämpfst und gewinnst.'],
  },
  {
    version: '3.6.4',
    date: '2026-12-23',
    en: [
      'The start page now tells you what is new in the game.',
      'All news is at the bottom of the Settings page.',
    ],
    de: [
      'Die Startseite sagt dir jetzt, was im Spiel neu ist.',
      'Alle Neuigkeiten findest du unten auf der Seite „Einstellungen“.',
    ],
  },
  {
    version: '3.6.3',
    date: '2026-12-23',
    en: ['Each stage of the Champion Gauntlet pays once a day.'],
    de: ['Jede Stufe im Champion-Gauntlet zahlt einmal am Tag Münzen.'],
  },
  {
    version: '3.6.2',
    date: '2026-12-23',
    en: ['Choose battle speed, coach and Pokémon cries in Settings.'],
    de: ['Stelle Kampftempo, Coach und Pokémon-Rufe in den Einstellungen ein.'],
  },
  {
    version: '3.6.1',
    date: '2026-12-23',
    en: ['Your best cup of the day counts. Play a better one to get the missing coins.'],
    de: ['Dein bestes Turnier des Tages zählt. Spiel besser und hol dir die fehlenden Münzen.'],
  },
  {
    version: '3.6.0',
    date: '2026-12-23',
    en: ['Language, colours, sound and keys are now together on the Settings page.'],
    de: ['Sprache, Farben, Ton und Tasten findest du jetzt auf der Seite „Einstellungen“.'],
  },
  {
    version: '3.5.4',
    date: '2026-12-23',
    en: ['Your best Spire climb of the day counts. Climb higher to get the missing coins.'],
    de: ['Im Turm zählt dein bester Aufstieg des Tages. Komm höher für die fehlenden Münzen.'],
  },
  {
    version: '3.5.0',
    date: '2026-12-23',
    en: [
      'Work out hits with the Damage Calculator and train types in the Type Lab.',
      'Compare forms in the Forms Lab and let the Squad Doctor check your team.',
      'Share your team, or duel a friend on one device.',
    ],
    de: [
      'Rechne Treffer im Schadensrechner aus und übe Typen im Typ-Labor.',
      'Vergleiche Formen im Formen-Labor und lass den Team-Doktor dein Team prüfen.',
      'Teile dein Team oder spiel ein Duell zu zweit an einem Gerät.',
    ],
  },
  {
    version: '3.4.0',
    date: '2026-12-23',
    en: [
      'After a lost match the battle coach shows you a better choice.',
      'Big bosses now warn you before a heavy attack.',
      'Try the Pacts in the Spire and the Odyssey for an extra hard run.',
    ],
    de: [
      'Nach einer Niederlage zeigt dir der Kampf-Coach eine bessere Wahl.',
      'Große Bosse warnen dich jetzt vor einem schweren Angriff.',
      'Probiere die Pakte im Turm und in der Odyssee für einen besonders schweren Lauf.',
    ],
  },
  {
    version: '3.3.2',
    date: '2026-12-23',
    en: ['New in the Daybook: four small puzzles every day.'],
    de: ['Neu im Tagesheft: jeden Tag vier kleine Rätsel.'],
  },
  {
    version: '3.3.1',
    date: '2026-12-23',
    en: ['The Play page shows everything you can play and every run you can continue.'],
    de: ['Auf der Seite „Spielen“ siehst du alle Spiele und alles, was du fortsetzen kannst.'],
  },
  {
    version: '3.3.0',
    date: '2026-12-23',
    en: [
      'Adventure: camp and cook, grow berries and help out at the notice boards.',
      'Visit the Crystal Depths and take on your rival Blue.',
    ],
    de: [
      'Abenteuer: Zelte und koche, züchte Beeren und hilf an den Aushangbrettern.',
      'Besuche die Kristalltiefen und fordere deinen Rivalen Blau heraus.',
    ],
  },
];
