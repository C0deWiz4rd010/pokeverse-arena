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
| B3–B4 RPG-Ausbau | v3.2.3–v3.3.0 | ⏳ |
| C1–C3 Übrige Modi | v3.4.0–v3.6.0 | ⏳ |
| D1–D2 Roguelite-Modus „Rissjäger“ (neu) | v3.7.0–v3.7.1 | ⏳ |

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

**C3 – Fortschritt & Komfort (v3.6.0):** gemeinsamer Lauf-Controller für Spire/Odyssey (Doppelcode weg) · Münz-Shop nur für Kosmetik (erst Farm-Lücken schließen, `spent` in `wallet.ts`) · Forschungssterne · Kampf-Tagebuch mit Statistik · **Wochenpass** *(neu)*: sieben geseedete Aufgaben quer durch alle Modi, verpasste Tage nachholbar, kein Druck · Einstellungsseite · Save-Kapseln · spielbares Tutorial · „Was ist neu“.

---

# Teil D – Neuer Roguelite-Modus „Rissjäger“ (v3.7.0 → v3.7.1)

*Wunsch vom 2026-12-22, bewusst erst nach Teil C.* Spire (15 Etagen) und Odyssey (endlos) sind Rundenkämpfe, die
Kristalltiefen (B4) gehören zum Adventure. Der neue Modus soll sich deshalb klar anders spielen: **in Echtzeit, von oben,
in der Grafik des Adventures.** Der Name ist ein Arbeitstitel, das Konzept darf vor D1 noch umgeworfen werden.

**D1 – Kern (v3.7.0)**
- Du steuerst **ein Pokémon selbst** durch geseedete Räume (12–15 Minuten je Lauf): laufen, ausweichen, vier Attacken mit
  Abklingzeit. Typen, Werte und Attackendaten kommen aus der vorhandenen Datenbasis, Feuer brennt, Elektro springt über.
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
