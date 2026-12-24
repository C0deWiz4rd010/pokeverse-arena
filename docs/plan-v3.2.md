# PokéVerse Arena – Plan v3.1.4 → v3.6: alles reparieren, RPG groß machen, neue Features

## Context

Auftrag: das ganze Projekt prüfen, jeden Punkt im Detail verbessern, neue Features ausdenken, dazu Gratis-Assets von itch.io fürs RPG.

**Ausgangslage**
- Masterplan v3.1 (`docs/archive/improvement-plan-v3.1.md`) ist bis Q8 live (v3.1.3). Q9 (Übersetzung/Barrierefreiheit) liegt halbfertig und uncommittet im Arbeitsverzeichnis. Q10, Q11 und K1–K6 sind offen.
- Das Adventure/RPG war von jedem Audit ausgenommen. Der Umbau von v3.1.2/3 wurde nie gegengelesen. Beides ist jetzt nachgeholt (6 Prüf-Agenten, schwerste Befunde selbst im Code bestätigt; die übrigen sind mit **(p)** markiert und werden vor dem Fix reproduziert).
- Statischer Stand: Typecheck grün, 1 ESLint-Fehler (`species-names.ts:26`), 2 Dateien unformatiert, i18n-Check grün. Tests und Build wurden in der Planung nicht ausgeführt.
- Startbundle live gemessen: 502 kB roh, 158 kB gzip. Hartes Limit: 520 kB.

**Entscheidungen des Nutzers:** Reihenfolge Fehler → RPG → Rest. Ein Commit pro Phase, Push auf `develop` (geht nach grüner CI live). Assets: Ninja Adventure, Stealthix, Kenney Emotes und Weiteres, das gratis ist und passt. Subagents immer **Sonnet 5.6, Effort medium**.

## Status

| Phase | Version | Status |
| ----- | ------- | ------ |
| A0 Vorbereitung | – | ✅ |
| A1 Spielstände & Offline | v3.1.4 | ✅ |
| A2 Engine, KI & Modi | v3.1.5 | ✅ |
| A3 RPG-Fehler | v3.1.6 | ✅ |
| A4 Übersetzung & Barrierefreiheit | v3.1.7 | ✅ |
| A5 Tempo, CI, Doku | v3.1.8 | ✅ |
| B1 RPG-Fundament (+ Musik aus B2) | v3.2.0 | ✅ |
| B2 Grafik & Spielgefühl | v3.2.1 | ✅ |
| B2b Passende Figuren (Wunsch) | v3.2.2 | ✅ |
| B3 Systeme mit Tiefe | v3.2.3 | ✅ |
| B4 Neue Inhalte | v3.3.0 | ✅ |
| E0 Modus-Fundament + Seite „Spielen“ (vorgezogen) | v3.3.1 | ✅ |
| E1 Tagesheft (vorgezogen) | v3.3.2 | ✅ |
| C1 Kampf | v3.4.0 | ✅ |
| C2 Wissen & Teilen | v3.5.0 | ✅ |
| C3 Fortschritt & Komfort (30 kleine Schritte) | v3.5.1–v3.6.25 | ✅ |
| D Roguelite-Modus „Rissjäger“ (neu) | v3.7.x | ⏳ |
| E2–E4 Safari, Dex-Poker, Brutstätte (Wunsch) | v3.8.x–v3.10.x | ⏳ |

**Seit 2026-12-24 geht es ohne Pause weiter.** Restplan mit Stand, Entscheidungen zu Lücken in Teil E und der Prompt
für eine neue Sitzung stehen in [handoff.md](handoff.md).

## Arbeitsweise

- **Subagents:** `model: sonnet`, `effort: medium`, je Phase 2–4 parallel mit **getrennten Dateien**. Ich schneide die Pakete, lese jeden Diff, führe zusammen und committe. Agenten committen nicht. Gemeinsame Dateien (Wörterbücher `de.*.ts`, `changelog.md`, `version.ts`) ändere nur ich.
- **Checks parallel:** `tools/verify.mjs` (neu) startet Typecheck App/Spec, Lint, Format und i18n gleichzeitig, danach Tests und Build. Umfang bleibt gleich wie `npm run verify`. `accept`, `axe` und `i18n-scan` laufen parallel auf eigenen Ports.
- **Pro Phase:** Fehler zuerst mit rotem Test nachstellen → Fix → volle Checks → Changelog + Version (`package.json`, `core/version.ts`) → Commit → Push → CI-Ergebnis lesen, erst dann weiter.

---

# Teil A – Fehler beheben

## A0 – Vorbereitung
1. Vorgabe „Subagents = Sonnet 5.6 medium“ im Projekt-Memory speichern.
2. Basis messen: volle Tests, Build, Bundle-Größe.
3. Lint- und Formatfehler der Q9-Arbeit beheben. Die zwei neuen CI-Schritte (axe, German-Scan) bleiben bis A4 aus `deploy.yml` draußen, sonst blockieren offene Punkte jedes Deployment.
4. Diesen Plan als `docs/plan-v3.2.md` ablegen, Roadmap verlinken. Q9-Infrastruktur als eigenen Commit sichern.

## A1 – Spielstände & Offline (v3.1.4)

| Problem | Fix |
|---|---|
| Restore/Reset im Profil wird durch das RPG rückgängig gemacht: `pagehide` schreibt den alten Stand zurück (`rpg.service.ts:276-287`) | Persistenz vor Restore/Reset sperren; `flush` nur bei echten Änderungen |
| Backup ohne Team, wenn der Team-Builder seit dem Update nie offen war (`team-builder.service.ts:581`) | Migration des alten IndexedDB-Rosters vor Export, Restore und Reset |
| Offline-Daten verfallen nach 7 Tagen, auch ohne Netz (`cache.service.ts:115,151`) | Abgelaufene Einträge behalten; bei Netzfehler alte Daten liefern, Räumung nach Größe |
| Service Worker löscht Caches anderer Apps derselben github.io-Domain (`sw.js:70`) | Nur Caches mit eigenem Präfix löschen |
| Neue `index.html` landet vor dem „Aktualisieren“ im alten Cache **(p)** | Versionierte Shell nicht überschreiben |
| Zweiter Tab überschreibt Münzen/Fortschritt (`arena-progress.store.ts:47`) **(p)** | Vor dem Schreiben neu lesen, `storage`-Event abonnieren; Contest und World prüfen |
| Zweiter Tab wertet den laufenden Daily-Kampf als Niederlage (`daily.service.ts:64`) **(p)** | Web Lock |
| Update-Toast wird verdrängt; volle Ablage verliert Fänge; Team-Sync-Race **(p)** | Klebende Toasts nie verdrängen; zusammenführen statt ersetzen; Sequenz-Token |

## A2 – Engine, KI & Modi (v3.1.5)

**Zuerst den Golden Master erweitern** (Pivot, Delegator, Verwirrung, Schilde, Tera, fehlende Fähigkeiten). Danach ändern sich Hashes nur bewusst und mit Begründung im Commit.

*Engine* (`game/engine/`)
1. Drain belebt besiegte Angreifer wieder (`battle-core.ts:1490`): `heal()` bricht bei 0 KP ab.
2. Doppel-K.o. geht immer an Seite 0 (`team-battle.ts:518`): wer zuerst fällt, verliert.
3. CPU-Ersatz stirbt an Fallen und bleibt stehen (`tournament-match.ts:404`, `if` → `while`).
4. KI: Auroraschleier ohne Schnee, Priorität unter Psychofeld, `canKo` mit gesperrten Attacken. Die Elite-KI liest keine unbekannten Spielerattacken mehr. **(p)**
5. Delegator schluckt Rückstoß/Leben-Orb/Drain; Trefferverteilung 35/35/15/15; Verzweifler trotz Verhöhner; Struggle vs. Magieschild; Feuer taut auf; U-turn nach Match-Ende. **(p)**
6. Fehlgeschlagener Attacken-Download wird für die Sitzung gecacht (`battler-factory.ts:215`). **(p)**

*Battle-UI*: Verwirrungstreffer wirken wie indirekter Schaden (`battle-presenter.ts:102`); KP bei Wechselrunden verraten das Rundenende (`tournament-match.ts:491`). **(p)**

*Modi*
1. **Gewonnener Kampf zählt als verloren, wenn man vor „Weiter“ neu lädt** (`tournament-match.ts:354`): Ergebnis bei Kampfende speichern.
2. Aufgegebene Spire-/Odyssey-Läufe kommen zurück und zahlen doppelt: Lauf-Token nach jedem `await`, Knöpfe sperren. **(p)**
3. Turnier-Aufgabe zahlt Preis und Tippbonus (`tournaments.service.ts:299`): keine Auszahlung bei Aufgabe.
4. Snapshots lückenlos: Spire-Shop, Chimären-Belohnung, Odyssey-Levelphase, Item-Wahl, geworfene Bälle.
5. Daily: Revanche nach Mitternacht und Verlassen beim Laden zählen nicht mehr. **(p)**
6. Veraltete Antworten in World, Fusion und Contest; unvollständige Gegnerteams bei wackligem Netz; „hinzugefügt“-Meldung trotz Fehler; Undo verliert Mitglied. **(p)**
7. Eine Suche überall (Fusion, Contest, World über `core/utils/search.ts`).

## A3 – RPG-Fehler (v3.1.6)

**Sackgassen und Verluste**
1. Kein Struggle bei 0 AP → Trainerkampf hängt. Knopf über `tb.mustStruggle(0)` wie in `battle.ts:151`.
2. Antippen während der Entwicklung verwirft sie (`ui/evolution.ts:62-81`); frühes „Weiter“ ebenso (`rpg-battle.ts` `finalize`).
3. Letzte Dialogzeile startet per Z/Enter endlos neu (`dialogue-box.ts:102` + `input.ts:154`).
4. Sunreach-Markt unerreichbar: Warp (10,3) → Tür (9,3), `maps/sunreach.ts`.
5. Heilen setzt den Respawn nie; man wacht immer am Start auf.
6. Kampf verlassen umgeht Niederlage und Nuzlocke-Tod: Checkpoint je Runde.
7. Doppel-K.o. in Nuzlocke hinterlässt leeres Team; Entscheidung nach Überlebenden.
8. Gamepad tot nach Menüöffnung; bei reduzierter Bewegung läuft die Figur unkontrolliert (Schrittpause 140 ms bleibt).
9. Meldungen in Kampf, Menü und Shop unsichtbar → `ToastService`.

**Weitere:** Beeren verbrauchen sich; Fänge zählen in der Sammlung (`CatchSource 'adventure'`); Gegengift heilt `toxic`; Kampf-Log scrollt; Shiny im Kampf sichtbar; Feldmenü scrollt auf dem Handy; zwei Starter per Doppelklick; hängendes Zielbanner; Trainer in Bäumen (Route 5); Tastatur schluckt Strg-Kürzel; Steuerkreuz/A-B bei 360 px; benannte KP-Anzeigen.

**Karten-Spec:** Jeder Warp begehbar, jedes Ziel gültig, alle Orte und Trainer per Flood-Fill erreichbar.

## A4 – Übersetzung & Barrierefreiheit fertig (Rest Q9, v3.1.7)

Die Infrastruktur steht, hat aber kaum Nutzer. Verdrahten:
1. **Deutsche Pokémon-Namen** anzeigen, suchen, sortieren (`SpeciesNamesService` in Pokédex, Palette, Detail, Team-Builder, allen Modi, RPG).
2. Plurale (`| tn`), Satzvorlagen, Zahlen/Daten; Reste wie „No badge boosts yet“, „# Lowest“, „Generation Iii“, Daily-Teilen-Text.
3. Karten-Aktionen aus dem Link lösen, ≥ 44 px, eindeutige Namen; Pfeiltasten für Radios/Tabs; Turnierbaum für Screenreader; Who's-That im Querformat; Haptik-Hinweis.
4. Animierte GIFs an `HeavyAssetPolicy.animatedSprites()` hängen.
5. axe (en/de) und German-Scan inkl. `/adventure` grün → dann beide CI-Schritte aktivieren.

## A5 – Tempo, CI, Doku (Q10 + Q11, v3.1.8)

1. **Startbundle deutlich unter 470 kB:** Achievement-Watcher erst im Leerlauf per `import()` laden (`app.ts:19` zieht über `profile.service` Engine und Turniere mit, ca. 125 kB App-Code). Dann Icons aufteilen, `@defer` für „Mehr“-Sheet und Install-Hinweis.
2. **Navigation:** Bei 1024 px stehen 14 Icons ohne Text. Neu: 5 Gruppen mit Beschriftung – Pokédex, Kampf, Abenteuer, Labor, Profil – mit Untermenüs, gespeist aus der Seiten-Registry.
3. Dex-Index (Typ/Generation) vorberechnet statt 27 Abfragen.
4. CI: eine Pages-Gruppe, Test des ausgelieferten Unterpfad-Builds, Lighthouse als Gate, minimale Rechte, Timeouts, Fehler-Screenshots, Playwright-Cache, Dependabot auf `develop`.
5. Vitest-Setup-Datei, gemeinsame Fixtures, Exhaustiveness-Lint, Prettier für HTML/YAML, Coverage-Ratchet, Versions-Check. `@angular/forms` entfernen, `engines` + `.nvmrc`.
6. Doku: README, `storage.md`, `CONTRIBUTING.md`, Credits, Architektur. Alte Pläne nach `docs/archive/`. Eine Lizenz fürs Repo wähle ich nicht, das bleibt deine Entscheidung.

---

# Teil B – RPG-Ausbau (v3.2.0 → v3.3.0)

## Gratis-Assets

| Paket | Lizenz (Seite geprüft) | Einsatz |
|---|---|---|
| [Ninja Adventure](https://pixel-boy.itch.io/ninja-adventure-asset-pack), 90 MB | CC0, ohne KI | **Hauptquelle**, gleicher 16-px-Stil wie jetzt: Figuren + Porträts, Tilesets, Weltkarte, Camping, Tiere, Items, 30+ Effekte, 100+ Sounds, 37 Musikstücke |
| [Stealthix Backgrounds](https://stealthix.itch.io/various-backgrounds), 87 kB | CC0, ohne KI | Kampfhintergründe je Gebiet |
| [Kenney Emotes](https://kenney.nl/assets/emotes-pack), 480 Stück | CC0 | „!“, Herz, Note über Figuren |
| [HydroGene 16-bit RPG Music](https://hydrogene.itch.io/high-quality-16-bit-music) | CC0, ohne KI | Reserve, falls Musik für Liga/Finale fehlt |

**Bewusst nicht:** Sprout Lands (Gratisversion verbietet Weitergabe), itchabop (kostenpflichtig), SorceressGameLab und ansimuz-Battle-LITE (keine klare Lizenz auf der Seite).

**Regeln:** Archive in eigenen leeren Scratchpad-Ordner, prüfen, nur benötigte Dateien übernehmen. `tools/build-rpg-atlas.mjs` baut daraus kleine Atlanten (WebP/PNG) und Musik (Opus + AAC-Fallback). Musik lädt erst bei Bedarf und nie im Precache. Ziel: Grafik ≤ 1 MB, Musik ≤ 6 MB insgesamt. Herkunft je Datei in `public/rpg/LICENSE.md`.

## B1 – Fundament (v3.2.0)
- `rpg.service.ts` (1158 Zeilen) teilen: reine Logik nach `game/rpg/{inventory,battle-outcome,script,step}.ts`; dazu `RpgStore`, `WorldService`, `EncounterService`, `PartyService`, `DialogueService`. `RpgService` bleibt als Fassade. Vorher Specs für Warps, Whiteout, Items, Trainer, Entwicklung.
- `pixi-overworld.ts` (1180 Zeilen) → `map-builder`, `actors`, `ambience-fx`, `camera`; gemeinsamer `movement-controller` und HUD für Pixi und Canvas.
- Zentrale Eingabe (Tastatur, Touch, Gamepad) mit Kontext-Stapel, auch für Dialog, Menü und Kampf.
- Overworld bleibt bei Kampf/Menü gemountet und pausiert (kein WebGL-Neuaufbau).
- Zufall über `SeededRng`; Save v-next mit Migration.

## B2 – Grafik, Klang, Spielgefühl (v3.2.1)
- **Welt:** eigener Look je Region (Küste, Höhle, Nebelsumpf, Schnee, Kristallstadt), Kanten-Autotiling, Tiere, hohes Gras verdeckt Füße, Laternen- und Fensterlicht nachts.
- **Figuren:** 12+ verschiedene Trainer/NPCs mit Porträts, Spielerauswahl (Aussehen + Name statt fest „Red“).
- **Bewegung:** nahtloses Laufen, weiche Kamera, Emotes, Übergang in den Kampf ohne Schnitt.
- **Kampf:** Gebietshintergrund, Treffer-Stopp, Geister-KP, Ballwurf mit drei Wacklern, XP-Balken, Runde überspringen.
- **Musik:** Stück je Ort, Kampf, Arena, Sieg; Überblendung; eigener Lautstärkeregler; startet erst nach einer Eingabe.

## B2b – Passende Figuren (v3.2.2)

*Wunsch vom 2026-12-22: Die Figuren aus dem Ninja-Paket (Ninjas, Masken, Mönche) passen nicht zu Pokémon-Trainern.*

- **Eigener Figuren-Baukasten** (`tools/build-trainers.mjs`, reine Daten in `game/rpg/trainer-parts.ts`): Trainer aus Schichten
  – Haut, Frisur, Kopfbedeckung, Oberteil, Hose, Rucksack, Bart, Brille – mit eigenen Farben, 16×23 px statt 16×16,
  vier Richtungen mit Laufschritten. Selbst gezeichnet, also ohne Lizenzfragen und beliebig erweiterbar.
- **Alle 40 Rollen neu**: erkennbare Trainerklassen (Wanderer, Camper, Schwimmer, Karateka, Skifahrer, Forscher …), Arenaleiter und
  Liga in den Farben ihres Typs, Schwester, Verkäufer und Professor auf einen Blick erkennbar.
- **Porträts aus demselben Baukasten**, damit Figur und Bild immer zusammenpassen.
- **Eigene Figur gestalten**: Hautton, Frisur, Haarfarbe, Mütze, Jacke und Rucksack frei wählbar, auch später im Menü.
  Alte Spielstände behalten ein passendes Aussehen.
- Freie Pakete von itch.io und OpenGameArt werden vorher verglichen und genutzt, wenn sie besser passen.

## B3 – Systeme mit Tiefe (v3.2.3)
1. **Attacken lernen:** Auswahl beim Levelaufstieg, Attacken-Erinnerer, gespeicherte Attacken und AP (`BattlerFactory.fromLoadout`).
2. **Wesen, Fähigkeiten, Zusammenfassung** je Pokémon.
3. **Weltkarte + Schnellreise** zwischen besuchten Centern (Ninja-Weltkarte, `respawn`).
4. **Markt nach Orden**, Verkaufen (`sellPrice` existiert), Hyperbälle/Tränke.
5. **Fangformel mit Wacklern**, Status zählt; Tag/Nacht ändert Begegnungen.
6. **Rückkampf-Stufe** für Arenen und Liga: höhere Level, Elite-KI, Tera, Arena-Wetter.

## B4 – Neue Inhalte (v3.3.0)
1. **Lager & Kochen** *(neu)*: auf Routen zelten, aus Beeren Gerichte kochen (kleine Boni bis zum nächsten Center), Freundschaft steigern → Freundschafts-Entwicklungen.
2. **Massenausbruch** *(neu)*: täglich geseedet, eine Art häuft sich auf einer Route, höhere Shiny-Chance, passt zu `combo.ts`.
3. **Aushangbrett** *(neu)*: drei Tagesaufträge pro Stadt (fangen, liefern, besiegen).
4. **Kristalltiefen** *(neu)*: Post-Game-Höhle mit geseedeten Etagen aus Raum-Bausteinen, Relikte aus `game/run/`, Wächter alle fünf Etagen.
5. **Rivale + Geschichte:** fünf Begegnungen, Team kontert deinen Starter, Finale nach der Liga.
6. **Beerengarten**, zwei neue Orte, ca. 15 neue Trainer, Tutorials über Prof. Eich.
7. **Brücke zu den Modi:** Adventure-Team in den Team-Builder übernehmen.

---

# Teil C – Übrige Modi (v3.4 → v3.6)

Die Ideen aus K1–K6 bleiben gültig (Details in `docs/audit/2026-12-ideas.md`), neu sortiert und ergänzt:

**C1 – Kampf (v3.4.0):** Treffergewicht und Typ-Klang für alle Modi · Boss-Phasen mit Ansage · Omen (Kampf-Mutatoren) · Pakte (Handicap gegen Belohnung) · „Play of the Battle“ · **Kampf-Coach** *(neu)*: zeigt nach einer Niederlage die Wendepunkt-Runde und die bessere Aktion, berechnet mit `moveDamageRange`. Vorher `battle-core.ts` (1516 Zeilen) bei unveränderten Hashes in Module teilen.

**C2 – Wissen & Teilen (v3.5.0):** Formen-Labor (Megas, Regionalformen) · Schadensrechner · Squad Doctor · Typen-Training · Team-Link mit QR und Wappen · Showdown-Text · Zwei Spieler an einem Gerät.

**C3 – Fortschritt & Komfort (v3.6.0):** gemeinsamer Lauf-Controller für Spire/Odyssey (Doppelcode weg) · Münz-Shop nur für Kosmetik (erst Farm-Lücken schließen, `spent` in `wallet.ts`) · Forschungssterne · Kampf-Tagebuch mit Statistik · **Wochenpass** *(neu)*: sieben geseedete Aufgaben quer durch alle Modi, verpasste Tage nachholbar, kein Druck · Karten und Sonderknöpfe, die beim Überfahren an der Unterkante flackern (Anheben per `translateY`; die gemeinsamen Knöpfe sind seit v3.2.3 behoben) · Einstellungsseite · Save-Kapseln · spielbares Tutorial · „Was ist neu“.

---

# Teil D – Neuer Roguelite-Modus „Rissjäger“ (v3.7.0 → v3.7.1)

*Wunsch vom 2026-12-22, bewusst erst nach Teil C.* Spire (15 Etagen) und Odyssey (endlos) sind Rundenkämpfe, die
Kristalltiefen (B4) gehören zum Adventure. **Verbindlich ist [rift-contract.md](rift-contract.md);** dieser Abschnitt ist die
ursprüngliche Idee. Der neue Modus soll sich deshalb klar anders spielen: **in Echtzeit, von oben,
in der Grafik des Adventures.** Der Name ist ein Arbeitstitel, das Konzept darf vor D1 noch umgeworfen werden.

**D1 – Kern (v3.7.0)**
- Du steuerst **ein Pokémon selbst** durch geseedete Räume (12–15 Minuten je Lauf): laufen, ausweichen, vier Attacken mit
  Abklingzeit. Typen und Werte kommen aus der vorhandenen Datenbasis, Attackendaten aus einem neuen Generator (offline gibt es sie
  noch nicht), Feuer brennt, Elektro springt über.
- **Nach jedem Raum eine von drei Gaben**; Gaben desselben Typs verstärken sich (Sets), Items verändern Attacken.
- **Drei Zonen** mit Weggabelung (Kampf, Elite, Händler, Rast, Rätsel) und je einem Boss mit angesagten Angriffsmustern.
- Reine Simulation mit festem Takt in `game/rift/` (Seed + Eingaben = gleicher Lauf), Pixi zeichnet nur. Dadurch testbar,
  fortsetzbar und für einen Tageslauf geeignet.
- Tastatur, Gamepad und Handy (Stick links, Attacken rechts, automatisches Zielen).

**D2 – Dauerhafter Fortschritt (v3.7.1)**
- **Lager** zwischen den Läufen: Splitter schalten Start-Pokémon, Gaben und kleine Boni frei; auch ein verlorener Lauf
  bringt etwas.
- Risikostufen mit eigenen Regeln, Tageslauf für alle gleich, Sammelbuch der Gaben, Erfolge, Übergabe an die Sammlung.
- Zugänglichkeit: Tempo regelbar, Treffer-Hilfe, reduzierte Bewegung ohne Wackeln, Muster nie nur über Farbe.

**Fertig heißt:** gleicher Seed und gleiche Eingaben ergeben denselben Lauf; 60 fps bei 4-facher Drosselung mit 80 Gegnern;
ein Lauf übersteht das Neuladen; auf 375 px mit zwei Daumen spielbar.

---

# Teil E – Neue Spielmodi aus der PokéAPI (v3.3.1–v3.3.2 und v3.8.0–v3.10.0)

*Wunsch vom 2026-12-22.* Nur Planung, noch nichts gebaut. Teil D („Rissjäger“, Echtzeit-Roguelite) bleibt wie er ist. Teil E baut **keinen** zweiten Echtzeit- oder Kampf-Roguelite: kein Modus hier nutzt die Kampf-Engine.

## Überblick

| Phase | Version | Inhalt | Aufwand | Wert |
|---|---|---|---|---|
| E0 | v3.3.1 | Fundament: Merkmals-Index, Lauf-Gerüst, Modus-Seite, Speicher | M | Grundlage |
| E1 | v3.3.2 | **Tagesheft**: vier tägliche Rätsel | M | hoch |
| E2 | v3.8.0 | **Safari-Expedition**: Push-your-luck durch echte Fanggebiete | M–L | hoch |
| E3 | v3.9.0 | **Dex-Poker**: Karten-Roguelite mit Pokémon als Karten | L | hoch |
| E4 | v3.10.0 | **Brutstätte**: Zucht-Roguelite über Generationen | L | mittel–hoch |

Reihenfolge nach Nutzen pro Aufwand. Jede Phase ist für sich auslieferbar.

### Verworfen
- **Beerengarten/Küche:** Teil B4 hat schon Lager, Kochen und Beerengarten; Contest Hall nutzt die Geschmäcker bereits.
- **Pokéathlon/Rennen:** nach der Aufstellung entscheidest du kaum noch etwas; wäre Zuschauen mit Werten.
- **Contest-Kombo-Bühne:** zu nah an Contest Hall, und neue Attacken (z. B. Moonblast) haben keine Contest-Daten.
- **Ruf-Quiz oder Größen-Reihe als eigene Modi:** allein zu dünn, stecken deshalb im Tagesheft.

### Aus dem Backlog übernommen
„Dex Bridges“ und „Redacted Entries“ (`docs/audit/2026-12-ideas.md`) gehen in E1 auf.

### Reihenfolge
**Entscheidung des Nutzers (2026-12-22): E0 + E1 kommen direkt nach B4, vor Teil C.** Der Wochenpass aus C3 kann die Rätsel dann gleich mitzählen. E2–E4 folgen nach Teil D, damit nicht zwei große Roguelites gleichzeitig offen sind.

---

## Datengrundlage (geprüft an pokeapi.co)

- Für alle 1025 Arten vorhanden: Farbe (10), Form (14), Eigruppe (15), Wachstum (6), Geschlechterquote, Schlüpfzähler, Fangrate, Größe, Gewicht, Werte, deutsche Gattung, deutscher Pokédex-Text, Ruf (`latest`).
- Lückenhaft: Lebensraum nur 386 Arten → **nirgends als Regel**. Pal-Park nur 493 Arten. Ruf `legacy` nur 649. Texte pro Art: im Schnitt 23 verschiedene bei #1–151, nur 2 bei Gen 9.
- Gebiete: 1541 `location-area`, davon 835 mit mindestens 8 Arten; 846 Arten sind irgendwo fangbar. Deutschen Gebietsnamen haben nur 747 → Rückfall auf Ortsnamen oder aufbereiteten Slug.
- Attacken: 467 mit Contest-Typ (hier nicht gebraucht).

### Vorberechnete Dateien (gzip, gemessen an einem Prototyp-Format)

| Datei | Inhalt (API-Felder) | gzip | Laden |
|---|---|---|---|
| `data/traits.json` | `color`, `shape`, `egg_groups`, `growth_rate`, `gender_rate`, `hatch_counter`, `capture_rate`, `is_legendary/mythical/baby`, `evolves_from_species`, `evolution_chain`, `pal_park_encounters`, `height`, `weight`, `stats` | 24 kB | Precache (neben `dex-index.json`) |
| `data/genus-de.json` + EN | `genera` | ~5 kB je Sprache | beim ersten Modus-Besuch |
| `data/flavor-{de,en}.json` | 1 bereinigter `flavor_text_entries` je Art | ~63 kB (3 Texte: ~139 kB, nicht empfohlen) | erst im Tagesheft |
| `data/safari/{region}.json` | je Gebiet eine Version: Art, `max_chance`, `min/max_level`, `method` | zusammen ~52 kB | je Region bei Bedarf |
| `data/breeding.json` | Zuchtattacken und Level-up-Attacken der züchtbaren Arten | ~16 kB (hochgerechnet aus 67 Stichproben) | erst in der Brutstätte |

Nichts davon kommt ins Startbundle. Artwork und Rufe bleiben Einzelanfragen an `raw.githubusercontent.com`; der Service Worker hält sie nach dem ersten Laden. **Offline:** Alle Regeln laufen aus den Dateien; fehlt ein Bild, greift `image-fallback`; fehlt ein Ruf, wird das Ruf-Rätsel durch ein Steckbrief-Rätsel ersetzt (zählt gleich viel).

---

## E0 – Fundament (v3.3.1)

1. **`tools/gen-trait-index.mjs`** nach dem Vorbild von `gen-dex-index.mjs`: höchstens 8 parallele Anfragen, Zwischenspeicher außerhalb des Repos, Plausibilitätsprüfung (1025 Einträge, keine leeren Pflichtfelder), feste Sortierung für stabile Diffs. Loader `core/api/trait-index.ts` mit Prüfung wie `parseDexIndex`.
2. **Lauf-Gerüst `game/run/session.ts`** (rein): `Session<S, A> = { v, mode, seed, rngState, state: S }`, `step(session, action) → session`. Nach **jeder** Aktion speichern. Der Zufallszustand steckt im Spielstand, damit Neuladen nichts neu auswürfelt. `SeededRng` bekommt dafür Lesen/Setzen des Zustands. C3 (gemeinsamer Controller für Spire/Odyssey) baut auf demselben Typ auf; wer zuerst kommt, legt ihn an.
3. **Tageslauf:** `daily-run.ts` unverändert wiederverwenden (ein gewerteter Versuch pro Tag, Serie, Bestwert). Seed = `dailyKey()` + Modusname (UTC wie bisher). Web Lock gegen zweiten Tab.
4. **Speicher:** `pv:modes:<mode>:run`, `…:meta`, `…:daily`, `pv:modes:coins`. Liegt unter `pv:`, ist also im Backup. Jeder Schlüssel mit Guard und Migration.
5. **Belohnungen ohne Farm-Lücken:**
   - Münzen nur aus dem **ersten Tagesversuch** und aus **einmaligen Meilensteinen**. Freie Läufe zahlen nie.
   - Deckel: höchstens 150 Münzen pro Tag über alle E-Modi. Neue Quelle `modes` in `wallet.ts`.
   - Sammlung: `CollectionService.register` bekommt `source: 'safari' | 'hatchery'`; nur gesicherte Fänge zählen.
   - Abbrechen zahlt nichts; der Tagesversuch ist trotzdem verbraucht.
6. **Modus-Seite `/play`:** Karten mit Kurzbeschreibung, Tagesstatus, „Weiterspielen“. Eintrag in `app-pages.ts` in der Gruppe **Abenteuer** (dort steht bisher nur eine Seite). Lazy Route je Modus.
7. **Eingabe:** `input-hub.ts`/`gamepad.ts` aus `features/rpg/overworld/` nach `core/input/` verschieben, damit alle Modi dieselbe Belegung nutzen: Steuerkreuz bewegt den Fokus, A wählt, B zurück, X zweite Aktion, Y Info.
8. **Gemeinsame UI-Regeln:** Ziele ≥ 44 px, alles ohne Ziehen bedienbar, Farbe nie allein (Name/Symbol dazu), eine `aria-live`-Region pro Modus mit ganzen Sätzen, reduzierte Bewegung = Überblenden statt Fliegen.

**Fertig heißt:** Index-Tool läuft zweimal mit identischer Ausgabe · `session`-Spec „speichern, laden, weiter = ohne Unterbrechung“ · `/play` in 7 Viewports, axe ohne Treffer · Startbundle wächst um höchstens 2 kB.

---

## E1 – Tagesheft (v3.3.2)

**Pitch:** Jeden Tag vier kurze Rätsel aus echten Pokédex-Daten, für alle gleich. Am Ende gibt es eine Punktzahl, eine Serie und eine Teilen-Zeile ohne Lösung.

**Anders als bisher:** Daily ist ein Kampf, Who's That rät Silhouetten aus vier Antworten, Showdown vergleicht zwei Werte. Hier wird kombiniert und sortiert, ohne Antwortauswahl und ohne Zeitdruck.

**Ablauf (5–8 Minuten)**
1. **Akte geschwärzt:** Pokédex-Text, Namen und Entwicklungsreihe als Balken. Hinweise nacheinander: Gattung → Typen → Größe/Gewicht → Farbe und Form → Silhouette.
2. **Ruf:** Schrei anhören, Art über Suche nennen; 3 Versuche, nach jedem Fehler ein Hinweis (Generation, Typ).
3. **Maßband:** 5 Pokémon nach Größe oder Gewicht ordnen; 2 Prüfungen.
4. **Brücke:** Von Start zu Ziel. Jeder Schritt muss **mindestens 2 Merkmale** teilen (Typ, Eigruppe, Farbe, Form).

**Regeln und Zahlen**
- Je Rätsel 0–100, zusammen 400. Sterne: 1 ab 160, 2 ab 260, 3 ab 340.
- Akte: 100 − 15 je Hinweis − 5 je Fehlversuch (mindestens 10 bei Lösung).
- Ruf: 100 / 60 / 30 beim 1./2./3. Versuch.
- Maßband: 20 je richtigem Platz; zweite Prüfung zählt halb. Nachbarwerte unterscheiden sich um mindestens 15 % (nur 54 verschiedene Größen, sonst Gleichstände).
- Brücke: 100 − 15 je Schritt über dem Kürzesten − 5 je Rückzug. Tagespaare haben **kürzesten Weg genau 3**. Gemessen (60 Startpunkte): bei „1 gemeinsames Merkmal“ ist alles in 1–2 Schritten erreichbar (zu leicht); bei 2 Merkmalen sind es 11 % / 73 % / 16 % für 1 / 2 / 3 Schritte, im Schnitt 115 Nachbarn. Es gibt also reichlich Paare, und man findet immer Anschluss.
- Wochenkurve: Mo–Di Arten aus Gen 1–3, Mi–Fr Gen 1–6, Sa–So alle.

**Steuerung**
- 375 px: eine Aufgabe pro Bildschirm, Suchfeld unten über der Tastatur; Maßband mit ▲/▼ (Ziehen nur zusätzlich).
- Tastatur: Autocomplete mit Pfeilen/Enter; Maßband: Leertaste nimmt auf, Pfeile verschieben.
- Gamepad: Buchstaben-Rad entfällt; Suche über Bildschirmtastatur mit Vorschlagsliste.
- Screenreader: Balken werden als „geschwärzt“ gelesen; Silhouetten ohne verratenden Alt-Text; Ruf hat „nochmal abspielen“ und für Gehörlose „durch Steckbrief ersetzen“.

**Daten:** `traits.json`, `flavor-*`, `genus-*`, `species-names-de.json`, `cryUrl(id)`. Die vier Tageslösungen werden beim Öffnen vorgeladen (Bilder, Ruf).

**Fortschritt und Belohnung:** 40 Münzen beim ersten Tagesheft, +20 bei 3 Sternen. Erfolge: 7 Tage Serie, 400 Punkte, Brücke in 3. Freies Üben ohne Münzen. Archiv der letzten 30 Tage (nur Punkte).

**Spielstand:** `{ day, step, answers[], score[], done }` + `{ streak, best, history[≤30] }`. Fortsetzen mitten im Rätsel.

**Module:** `game/modes/daybook/{seed,redact,lineup,bridge,score,share}.ts` · `features/daybook/`. Genutzt: `daily.ts` (Schlüssel, Serie, Teilen), `whos-that.ts` (Silhouette, Ruf), `core/utils/search.ts`, `CryService`.

**Grafik/Ton:** Artwork per CSS geschwärzt/als Silhouette, vorhandene Typ-Abzeichen und `sfx`.

**Risiken:** Texte verraten die Art (Entwicklungsnamen, Signatur-Attacke) → Maskierung von Namen aller Kettenglieder (DE und EN, auch Wortteile ab 4 Buchstaben), Sperrliste, Texte unter 60 Zeichen überspringen. Gen 9 hat kaum Auswahl. `.ogg` auf älterem iOS ist nicht geprüft.

**Tests / Fertig heißt:** 365 Tagesseeds erzeugen je vier lösbare Rätsel · kein Akten-Text enthält einen Namen der Kette (alle 1025 geprüft) · jede Brücke hat Abstand 3 · offline lösbar nach einmaligem Öffnen · Neuladen ändert keinen Stand und keinen Versuch.

---

## E2 – Safari-Expedition (v3.8.0)

**Pitch:** Du ziehst mit 20 Bällen durch echte Gebiete aus den Spielen und entscheidest ständig: weitergehen oder die Beute ins Lager bringen. Je länger du draußen bleibst, desto eher stürmt etwas heran und du verlierst alles im Rucksack.

**Anders als bisher:** World Explorer würfelt aus Dex-Bereichen und jeder Fang ist sofort sicher. Hier zählen echte Fundorte mit echten Häufigkeiten, ein begrenzter Vorrat und Risiko.

**Ablauf (8–10 Minuten)**
1. Minute 0: Region wählen, 3 Gebiete werden gezogen; Karte zeigt je Gebiet Methoden (Gras, Angel, Surfen) und drei sichtbare Arten.
2. Minute 1–7: Schritt → Begegnung → **Ball** / **Köder** / **Weitergehen**. Unruhe-Anzeige steigt. Jederzeit **Ins Lager** (sichert alles, kostet 2 Schritte, Unruhe 0, Gebiet wechselbar).
3. Ab Minute 7: letzte Schritte, Abrechnung wie im Pal Park (Punkte, Vielfalt, Seltenstes), Stern-Ziele.

**Regeln und Zahlen**
- Vorrat: 30 Schritte, 20 Bälle, 4 Köder.
- Begegnung: gewichtet nach `chance` des Gebiets. Methode wählbar, wenn das Gebiet mehrere hat.
- Fangchance: `min(90 %, 25 % + Fangrate/255 × 65 %)`. Köder +15 Punkte, Unruhe +2.
- Unruhe: 2 % × Begegnungen seit dem Lager, **offen angezeigt**. Bei Aufschreck: Rucksack weg, −2 Schritte.
- Punkte je Fang: Pal-Park-`base_score`, sonst `30 + round((255 − Fangrate)/255 × 70)` (Zusammenhang mit base_score 0,68 – passt, ist aber nicht gleich).
- Vielfalt: × (1 + 0,1 × min(5, verschiedene Arten)); Doppelte × 0,5. Was am Ende im Rucksack liegt, zählt halb.
- Simulation (6000 Läufe je Strategie, 765 Gebiete, ohne Köder/Weitergehen), „Lager nach k Begegnungen“: k=2 → 616 Punkte, **k=4 → 694**, k=6 → 596, k=10 → 341, nie → 89. Es gibt also ein echtes Optimum in der Mitte, und Gier wird bestraft.
- Sterne: 500 / 800 / 1100 (vor Auslieferung mit Köder- und Auswahlstrategie neu eichen).
- Schwierigkeit: Ränge 1–5 (weniger Bälle, Unruhe 2,5 %, Flucht nach Fehlwurf).

**Steuerung:** 375 px: Bild oben, drei große Knöpfe unten, „Ins Lager“ separat links (kein Fehltipp). Tastatur 1/2/3, L = Lager. Gamepad A = Ball, X = Köder, B = weiter, Y = Lager. Screenreader: „Wildes Traunfugil, Level 14, Fangchance 54 Prozent, Unruhe 6 Prozent, Rucksack 210 Punkte.“

**Daten:** `data/safari/{region}.json`, `traits.json`; nur Gebiete mit ≥ 8 Arten; eine Spielversion je Gebiet. Offline je Region nach erstem Besuch; in der Regionsliste sichtbar markiert.

**Fortschritt:** Ausrüstung freischalten (1 Ball mehr, ein Fernglas, ein Lager-Trick), maximal 6 kleine Stufen über Expeditions-Sterne, **im Tageslauf aus**. Fangbuch je Gebiet („7/12 gefunden“). Gesicherte Fänge gehen in die Sammlung. Tageslauf: 40 Münzen + 10 je Stern. Erfolge: 1000 Punkte, Gebiet komplett, 10 Läufe ohne Aufschreck.

**Spielstand:** `session.state = { regionId, areas[3], areaIdx, steps, balls, bait, streak, bag[], banked[], encounter? }`. Offene Begegnung wird mitgespeichert.

**Module:** `game/modes/safari/{areas,encounter,risk,score,state}.ts` · `features/safari/`. Genutzt: `regions.ts` (Akzente, Namen), Muster aus `world/encounters.ts`, `CollectionService`, RPG-Kampfhintergründe `public/rpg/backdrops`, RPG-Musik.

**Risiken:** „Safari“ und World Explorer wirken ähnlich → klar verlinken, keine Freischaltungen teilen. Gen-9-Regionen haben möglicherweise keine Gebietsdaten (vor Bau prüfen, sonst ausblenden). Aufschreck kann frustrieren → Wahrscheinlichkeit immer sichtbar.

**Fertig heißt:** gleicher Seed + gleiche Eingaben = gleiche Begegnungen · Neuladen nach dem Wurf ändert das Ergebnis nicht · Sim-Spec: die Strategie k=4 schlägt „nie“ und „immer sofort“ · mit einer Hand auf 375 px spielbar.

---

## E3 – Dex-Poker (v3.9.0)

**Pitch:** Jede Art ist eine Karte: Basiswerte sind Chips, gemeinsame Farbe, Form, Eigruppe oder Typ sind die Kombos. Du baust über 15 Runden ein Deck, das unmögliche Punktziele knackt.

**Anders als bisher:** kein Kampf, kein Gegner-Zug, keine Typentabelle. Reiner Deckbau mit Auswählen, Tauschen und Rechnen.

**Ablauf (15–25 Minuten)**
1. Minute 0: Starterdeck (32 Karten, Basiswertsumme ≤ 450) wählen.
2. Je Runde (~1 Minute): 8 Handkarten, 5 auswählen und ausspielen, **4 Hände**, **3 Tausche** zu je bis 3 Karten. Vorschau zeigt Punkte vor dem Ausspielen.
3. Nach der Runde Laden: Karten kaufen/entfernen/entwickeln (`evolution_chain`: gleiche Kette, +Chips), Glücksbringer (max. 5).
4. Jede 3. Runde Boss-Regel („Farben zählen nicht“, „Nur Karten unter 1 m“).

**Regeln und Zahlen**
- Chips je Karte = Basiswertsumme / 10. Handwert = Chips × (1 + die **zwei besten** Kombo-Boni) × Glücksbringer.
- Bonus nach Gruppengröße 3 / 4 / 5: Farbe 0,6/1,5/4 · Typ 0,5/1,5/3,5 · Form 0,4/1,2/3 · Eigruppe 0,2/0,8/2. Eigruppe zählt wenig, weil Arten oft zwei haben.
- Simulation, zufälliges Startdeck, beste 5 aus 8: Gruppe ≥ 4 bei Farbe 7 %, Typ 8 %, Form 10 %, Eigruppe 23 %. Handwert Median 336.
- Ganze Runde (4 Hände, einfache Tausch-Strategie), Median: Startdeck **1729** (10 %: 1326) · Deck halb eine Eigruppe **2341** · Wasser-Deck **3440**. Spezialisieren lohnt sich klar.
- Punktziele je Etappe (3 Runden): 900/1200/1500 · 1700/2000/2400 · 2700/3100/3600 · 4000/4600/5200 · 5800/6500/7500. Ab Etappe 3 braucht es Glücksbringer; **deren Stärke muss die Sim noch eichen**.
- Glücksbringer (24 Stück) aus Items, Wesen und Fähigkeiten benannt, z. B. „Seltene Farbe: Farb-Bonus ×2“, „Leichtgewicht: Karten < 10 kg +8 Chips“, „Familie: 2 Karten einer Kette +1“.
- Geld nur im Lauf (kein Umtausch in Münzen).

**Steuerung:** 375 px: Hand als 4×2-Raster (je ≥ 80 × 110 px), Antippen wählt, unten „Spielen (N Punkte)“ und „Tauschen“; Sortierknöpfe nach Farbe/Typ. Tastatur 1–8, Enter, T. Gamepad: Kreuz + A, X tauschen, Y Kartendetail. Screenreader: Karte als „Karpador, 20 Chips, rot, Fisch, Wasser, ausgewählt“; Vorschau als Satz mit allen Boni.

**Daten:** nur `traits.json` + `dex-index.json` + Artwork-URLs → voll offline (Karten ohne Bild zeigen Name und Symbole).

**Fortschritt:** neue Starterdecks und Glücksbringer durch Siege; Sammelbuch der gespielten Kombos; 8 Einsatz-Stufen. Tageslauf: gleiches Deck und Laden, 30 Münzen für 5 Runden, +30 für 10, +40 für Sieg. Erfolge: Fünfer-Farbe, Sieg mit reinem Typ-Deck, 10 000 in einer Hand.

**Spielstand:** `{ round, deck: id[], hand, discard, charms[], money, handsLeft, swapsLeft, score }` (wenige kB).

**Module:** `game/modes/poker/{combo,score,deck,shop,bosses,state}.ts` · `features/poker/`. Grafik: `pokemon-card`-Stil, Typ-Farben aus `theme.scss`, Treffer-Töne aus `sfx`.

**Risiken:** Balance; ein Merkmal dominiert → Sim-Skript als Spec, die Gewinnquoten je Startdeck in einem Band hält (30–60 % bei einfacher Strategie). Zu viele Regeln für Einsteiger → erste Etappe nur Farbe und Typ.

**Fertig heißt:** `score()` mit Tabellen-Specs · Sim-Band grün · ein Lauf übersteht Neuladen mitten in der Auswahl · 8 Karten auf 320 px ohne Querscrollen.

---

## E4 – Brutstätte (v3.10.0)

**Pitch:** Du führst eine Pension und erfüllst Zuchtaufträge: richtige Art, richtiges Wesen, seltene Zuchtattacken. Was du heute schlüpfen lässt, sind die Eltern von morgen – und dein Ruf vererbt sich in den nächsten Lauf.

**Anders als bisher:** kein Kampf und keine Fusion (Fusion Lab mischt sofort und frei). Hier planst du Stammbäume über mehrere Schritte mit knappen Plätzen.

**Ablauf (15–20 Minuten, 12 Wochen je Lauf)**
1. Woche 0: 6 Zuchttiere aus gezogenem Angebot, erster Auftrag sichtbar, dazu der große Schlussauftrag.
2. Je Woche (~1 Minute): 2 Pensionsplätze belegen, Halteitem geben, Woche beenden → Eier, Brutfortschritt, Besucher bietet Tiere an.
3. Aufträge abliefern → Geld, Ausbau (dritter Platz, Brutkasten). Woche 12: Schlussauftrag, Abrechnung, **ein** Nachkomme wandert als Erbe in den nächsten Lauf.

**Regeln und Zahlen**
- Paar passt bei gemeinsamer Eigruppe und verschiedenem Geschlecht; `no-eggs` nie; Geschlechtslose nur mit Ditto. Kind hat die Art der Mutter (Basisform der Kette).
- Geschlecht nach `gender_rate` (Achtel weiblich).
- Brutzeit: `hatch_counter` ≤ 15 → 1 Woche, ≤ 25 → 2, ≤ 40 → 3, sonst 4.
- Wesen: zufällig (25); mit Ewigstein vom Träger sicher.
- Attacken: Kind erbt Zuchtattacken, die ein Elternteil kennt und die in seiner Liste stehen; Level-up lernt es selbst beim „Aufziehen“ (1 Woche). Damit entstehen echte Zuchtketten über Zwischenarten.
- Anlagen (6 Werte, 0–31): 3 vom Elternpaar, Rest zufällig. Sichtbar ist nur der deutsche `characteristic`-Satz („Liebt es zu essen“) als Hinweis; ein Richter deckt für Geld alles auf.
- Auftragspunkte: 100 Grund + 50 je verlangter Attacke + 40 Wesen + 5 je Anlage-Punkt über 20 bei Wunschwert.
- Kurve: Auftrag 1–2 ohne Attacke, 3–4 eine Attacke (direkter Spender), ab 5 eine Kette über eine Zwischenart, Schlussauftrag zwei Attacken + Wesen.
- Jeder Auftrag wird vor dem Anzeigen **per Suche auf Lösbarkeit** in ≤ 8 Wochen geprüft.
- Datenlage: 400 züchtbare Basisarten, im Schnitt 9 Zuchtattacken (Stichprobe 67).

**Steuerung:** 375 px: Stall als Liste mit Filterchips („passt zu Platz 1“), zwei Platz-Karten oben. Tippen statt Ziehen. Tastatur Pfeile/Enter, N = nächste Woche. Gamepad LB/RB wechselt Stall/Pension/Aufträge. Screenreader: Stammbaum als verschachtelte Liste; Kompatibilität als Satz mit Grund („Passt nicht: keine gemeinsame Eigruppe“).

**Daten:** `traits.json`, `breeding.json`, `species-names-de.json` (Attacken), `nature`- und `characteristic`-Texte fest im Index. Voll offline bis auf Bilder.

**Fortschritt:** Ruf-Stufen (mehr Startangebot, neue Auftraggeber), Ahnentafel als Sammlung, Erbe-Tier (höchstens eins, Anlagen beim Vererben −20 %, damit es nicht eskaliert). Geschlüpfte Arten gehen in die Sammlung, Schillernde mit 1/512 (nur Spielstand dieses Modus + `register`). Tageslauf: fester Stall, 6 Wochen, ohne Erbe, 40–80 Münzen. Erfolge: erste Zuchtkette, 3er-Kette, perfekter Schlussauftrag.

**Spielstand:** `{ week, stable: Mon[≤20], daycare, eggs[], orders[], money, upgrades }`, `Mon = { id, dex, sex, nature, ivs[6], moves[≤4], parents? }`; Meta `{ reputation, heirloom?, lineage[≤100] }`.

**Module:** `game/modes/hatchery/{compat,inherit,order,solver,state}.ts` · `features/hatchery/`. Grafik: RPG-Figuren (`trainer/`) als Kunden, Ei in CSS/SVG, Rufe beim Schlüpfen.

**Risiken:** Zuchtregeln sind je Generation anders und PokéAPI beschreibt die Vererbung nicht → unsere Regel ist bewusst vereinfacht und im Spiel erklärt. Menülastig auf dem Handy → Stall auf 20 begrenzen. Suche kann teuer sein → Eigruppen-Graph (15 Knoten) statt Arten-Graph.

**Fertig heißt:** 200 Seeds: jeder Auftrag nachweislich lösbar · Vererbung hat Tabellen-Specs · ein Lauf von Woche 1 bis 12 im e2e · Spielstand < 30 kB.

---

## Abhängigkeiten

| Phase | braucht | hilft |
|---|---|---|
| E0 | B1 (Eingabe, fertig) | C3 (Lauf-Typ), D (Modus-Seite) |
| E1 | E0 | C3 Wochenpass |
| E2 | E0, B2 (Hintergründe, fertig) | – |
| E3 | E0 | – |
| E4 | E0, B2b (Figuren, fertig); Wesen-Anzeige aus B3 wiederverwendbar | – |

C3 führt den Münz-Shop mit `spent` ein: neue Quelle `modes` dort mitrechnen.

## Aufteilung auf Agenten (Sonnet, medium; getrennte Dateien)

Nur der Koordinator fasst an: `app.routes.ts`, `app-pages.ts`, `de.*.ts`, `changelog.md`, `version.ts`, `package.json`, `profile.ts` (Erfolge), `wallet.ts`, `collection.service.ts`, `sw.js`, `postbuild.mjs`. Agenten liefern ihre deutschen Texte und Erfolge als Liste mit.

| Phase | Agent 1 | Agent 2 | Agent 3 |
|---|---|---|---|
| E0 | `tools/gen-trait-index.mjs`, `public/data/`, `core/api/trait-index.ts` | `game/run/session.ts`, `rng.ts`, Speicher-Guards | `core/input/` (Umzug, RPG-Specs grün), `features/play/` |
| E1 | `gen-dex-texts.mjs`, `daybook/redact`, `bridge` | `daybook/seed, lineup, score, share` | `features/daybook/` |
| E2 | `gen-safari.mjs`, `safari/areas` | `safari/encounter, risk, score, state` + Sim-Spec | `features/safari/` |
| E3 | `poker/combo, score, deck` + Sim-Spec | `poker/shop, bosses, state` | `features/poker/` |
| E4 | `gen-breeding.mjs`, `hatchery/compat, inherit` | `hatchery/order, solver, state` | `features/hatchery/` |

Je Phase zuerst die Typen der Logik festlegen (kleiner Vertrag), dann arbeiten die drei parallel. Danach volle Checks, `npm run accept`, Sichtprüfung 375 px und Desktop.

## Offene Entscheidungen für dich
1. ~~E0+E1 vor Teil C ziehen?~~ Ja, entschieden.
2. Modus-Seite in der Gruppe „Abenteuer“, oder eine sechste Gruppe „Spiele“?
3. Münzen für die neuen Modi (Deckel 150 pro Tag) – oder nur Erfolge, bis der Shop aus C3 da ist?
4. Alle vier Modi, oder nach E1 + E2 erst mal schauen?
5. Namen: „Tagesheft“, „Safari-Expedition“, „Dex-Poker“, „Brutstätte“ sind Arbeitstitel.

## Noch nicht geprüft
- Gebietsdaten speziell für Gen 9; Qualität der Häufigkeiten je Version (Summen über 100 % habe ich gekappt).
- Ob der deutsche Pokédex-Text nach dem Schwärzen immer noch rätselbar und nicht verräterisch ist.
- `.ogg`-Wiedergabe auf älteren iPhones.
- Vollständige Größe von `breeding.json` (Hochrechnung) und endgültige Dateiformate.
- Balance mit Glücksbringern (E3), Köder/Auswahl (E2), Lösbarkeitssuche (E4).
- Steuerung per Gamepad und Screenreader: nur entworfen.

---

## Wiederverwenden
`BattlePresenterBase` · `EnvelopeStore` + Migrationen · `parseRunCore` · `SeededRng` · `pvModal`/Overlay-Stack · `ToastService` · `HeavyAssetPolicy` · `rateTeam` · `CollectionService.register` · `BattlerFactory.fromLoadout` · Tokens in `theme.scss`.

## Risiken
- **Golden-Master-Hashes:** nur in A2 bewusst ändern, sonst unverändert.
- **Spielstände:** jede Formatänderung mit Migration und Spec aus echtem v3.1.3-Save; `sanitizeSave` prüft neue Felder.
- **Umfang:** Teil A, B und C sind je eigenständig auslieferbar. Nach jedem Teil Zwischenstand mit Screenshots, du kannst dort umsteuern.

## Verifikation
**Jede Phase:** volle Checks grün, `npm run accept` (Routen × 7 Viewports, Flows, Offline, Adventure), Sichtprüfung im Browser auf Desktop und 375 px, CI-Lauf nach dem Push.

- **A1:** Backup einspielen nach RPG-Besuch → Stand bleibt; 8 Tage vorgespulte Uhr offline → Pokédex lädt; zwei Tabs parallel.
- **A2:** je Engine-Fix eine Spec; Neuladen auf dem Siegbildschirm → Sieg bleibt; Turnier aufgeben → 0 Münzen.
- **A3:** Trainerkampf ohne AP beenden; Entwicklung antippen → entwickelt; Dialog per Enter schließt; Karten-Flood-Fill grün; Durchlauf mit reduzierter Bewegung und Gamepad-Mock.
- **A4:** „Glurak“ findet Glurak; axe und German-Scan ohne Treffer in beiden Sprachen.
- **A5:** Bundle vorher/nachher; CI blockiert bei absichtlich schlechtem Lighthouse-Wert (Testlauf auf Branch).
- **B:** e2e vom Start bis zum ersten Orden; `perf:overworld` nicht schlechter als die Referenz (33–37 fps bei 16× Drosselung); Größenlimit der Assets im Build geprüft; alter Save lädt.
- **C:** Hashes ohne Omen/Skript unverändert; Codec-Roundtrip; Schadensrechner gegen bekannte Werte.
