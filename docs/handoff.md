# Übergabe – Restplan nach Teil C

*Stand: 2026-12-27.* **Der Restplan ist fertig gebaut (v3.12.0):** Teil D (Rissjäger) und E2–E4 (Safari, Dex-Poker,
Brutstätte). Was in welcher Version kam, zeigt die Spalte „Stand“ im Restplan. Offen sind nur Dinge, die ein Mensch
prüfen muss: echte Handys, Gamepads und Vorleseprogramme, dazu die Lizenzfrage.

Diese Datei hat drei Teile: den [Prompt für die neue Sitzung](#prompt-für-die-neue-sitzung), den
[Restplan in kleinen Schritten](#restplan) und die [Arbeitsweise](#arbeitsweise), die sich bewährt hat.

---

## Prompt für die neue Sitzung

Zum Kopieren:

```text
Arbeite weiter an PokéVerse Arena (https://github.com/C0deWiz4rd010/pokeverse-arena, Branch develop).

1. Arbeite in einem frischen Klon von GitHub auf Laufwerk C:. Die Kopie auf Laufwerk D: ist veraltet und die
   Festplatte ist defekt: dort nichts schreiben und nichts daraus übernehmen.
2. Lies zuerst docs/handoff.md ganz, dann docs/rift-contract.md, docs/plan-v3.2.md (Teil E), CONTRIBUTING.md,
   docs/architecture.md und docs/storage.md. Prüfe mit git log und docs/changelog.md, welcher Schritt zuletzt live ging.
3. Mach mit dem ersten offenen Schritt aus dem Restplan in docs/handoff.md weiter, in der Reihenfolge der Tabellen.
   Der Entwurf für Teil D ist abgenommen. Frag nur nach, wenn ein Spielstand in Gefahr ist oder ein Schritt nach
   drei Anläufen rot bleibt.
4. Arbeite in kleinen Schritten ohne Pause: bauen, gegenlesen, beheben, alle Prüfungen grün, dann je Schritt
   ein Commit und Push auf develop. Danach das GitHub-Ergebnis lesen und die Seite live öffnen.
5. Subagents nur mit Sonnet, Effort medium (klar beschriebene Arbeit), oder Opus, Effort high (schwierige Logik,
   Gegenlesen, Beheben). Sie committen nie.
6. Antworte auf Deutsch, kurz und in einfachen Worten. Zeig mir nach jedem größeren Teil Screenshots.
```

---

## Restplan

Jeder Schritt ist ein Commit und eine Version. Die Regeln von E2–E4 stehen in [plan-v3.2.md](plan-v3.2.md), die
ergänzten Entscheidungen unten.

### Teil D – Rissjäger (v3.7.x)

Echtzeit-Roguelite von oben: Du steuerst ein Pokémon selbst. **Vertrag mit allen Regeln, Zahlen und Typen:
[rift-contract.md](rift-contract.md)** (vom Nutzer am 2026-12-24 abgenommen). Was je Schritt „fertig“ heißt, steht dort in
Abschnitt 13. Zahlen dürfen sich in den dort genannten Bändern ändern, Regeln nicht. Reihenfolge = Baureihenfolge.

| Schritt | Inhalt | Stand |
|---|---|---|
| D-0 | Vertrag und dieser Restplan | ✅ |
| D-1 | Kern in `game/rift/`: Takt, Bewegung, Ausweichen, Kollision, Hash, Messung mit 80 Gegnern | ✅ v3.7.0 |
| D-2a | Bild und Tempo; Seite noch nicht verlinkt. **Entscheidungspunkt:** 60 fps bei 4-facher Drosselung | ✅ v3.7.3 |
| D-2b | Steuerung (Tastatur, Gamepad, zwei Daumen), Anzeige, Pause | ✅ v3.7.5 |
| D-3a | `tools/gen-rift-data.mjs`: Attackenwerte für 18 Pokémon (gibt es offline noch nicht) | ✅ v3.7.1 |
| D-3b | Attacken, 18 Typen, Statuseffekte | ✅ v3.7.2 |
| D-4 | Gegner, Wellen, Räume, Test-Bots, `tools/rift-sim.mjs` | ✅ v3.7.4 |
| D-5 | Gaben, Sets, Items, Angebote | ✅ v3.7.6 |
| D-6a | Weg mit Türen, Händler, Rast, Rätsel, Elite-Räume | ✅ v3.7.7 |
| D-6b | Drei Bosse und Balance je Starter | ✅ v3.9.2 |
| D-8 | Zugänglichkeit (vor D-7, damit nichts Unfertiges öffentlich wird) | ✅ v3.9.4 |
| D-7 | Fortsetzen, Ergebnis, Hilfe, Tagebuch, Eintrag auf „Spielen“. **Ab hier öffentlich** | ✅ v3.11.0 |
| D-9 | Lager und Risssplitter | ✅ v3.11.2 |
| D-10 | Risikostufen, Tageslauf, Sammelbuch, Erfolge; danach Release auf `main` | ✅ v3.12.0 |

### Teil E – vor jedem Modus ein kurzer Vertrag mit Kritiker

Die Verträge sind geschrieben und gegengelesen: [Safari und E-0](safari-contract.md), [Dex-Poker](poker-contract.md),
[Brutstätte](hatchery-contract.md). Alle Zahlen darin kommen aus Simulationen mit echten Daten. Was je Schritt „fertig“
heißt, steht dort in Abschnitt 9.

| Schritt | Inhalt | Stand |
|---|---|---|
| E-0a | Aufzeichnung des Tagebuchs mit dem **unveränderten** Dienst: 3 Tage, dazu ein gespeicherter Lauf aus v3.7.x | ✅ |
| E-0b | Gemeinsames zuerst: Lauf-Ablauf aus `daybook.service.ts` herauslösen, abgeleitete Zufallsströme (`seed:strom:runde`), gemeinsame Merkmal-Namen, Zeile für den Münzdeckel | ✅ v3.7.7 |
| E2-1 | `tools/gen-safari.mjs`, `public/data/safari/*`, Loader, Offline je Region. 8 Regionen; Generation 9 hat keine Fundorte und wird nicht gezeigt | ✅ v3.7.7 |
| E2-2 | Regeln in `game/modes/safari/` mit Simulation | ✅ v3.7.7 |
| E2-3 (v3.8.0) | Seite, Bedienung mit einer Hand, Fortsetzen, Eintrag auf „Spielen“. **Ab hier öffentlich** | ✅ v3.8.0 |
| E2-4a | Tageslauf, Münzen, Wochenpass, Tagebuch | ✅ v3.8.1 |
| E2-4b | Ränge, Ausrüstung, Fangbuch, Erfolge; danach Release auf `main` | ✅ v3.8.2 |
| E3-1 | Kombos, Punkte, Decks in `game/modes/poker/` mit Tabellen-Tests | ✅ v3.7.7 |
| E3-2a1 | 24 Glücksbringer und Boss-Regeln | ✅ v3.7.7 |
| E3-2a2 | Laden, Ablauf eines Laufs, sicheres Laden alter Stände | ✅ v3.7.7 |
| E3-2b | Balance per Simulation, Werkzeug `tools/poker-sim.mjs` | ✅ v3.8.0 |
| E3-3a (v3.9.0) | Tisch: 8 Karten auf 320 px ohne Scrollen, Vorschau, Fortsetzen; noch nicht verlinkt | ✅ v3.8.1 |
| E3-3b | Laden, Entwickeln, Freilassen, Deck-Ansicht, Gamepad, Ton, Hinweise | ✅ v3.8.3 |
| E3-4a | Tageslauf, Freischaltungen, Münzen, Eintrag auf „Spielen“. **Ab hier öffentlich** | ✅ v3.9.0 |
| E3-4b | Sammelbuch, Einsatz-Stufen, Erfolge; danach Release auf `main` | ✅ v3.9.1 |
| E4-1a (v3.10.0) | `tools/gen-breeding.mjs`, `public/data/breeding.json` (Zucht- und Level-up-Attacken), Loader, Hinweis-Sätze | ✅ vor v3.9.0 |
| E4-1b | Passen und Vererben mit Tabellen-Tests | ✅ vor v3.9.0 |
| E4-2a | Aufträge, unabhängiger Prüfer und Lösbarkeitssuche | ✅ nach v3.9.0 |
| E4-2b | Ablauf der 12 Wochen, Zettel, Simulation: 200 Seeds nachweislich lösbar | ✅ nach v3.9.0 |
| E4-3a | Seite: Stall, Nest, Aufträge, Wochenbericht; noch nicht verlinkt | ✅ v3.9.3 |
| E4-3b | Steckbrief, Ergebnis, Tastatur, Gamepad, Texte, Eintrag auf „Spielen“. **Ab hier öffentlich** | ✅ v3.10.0 |
| E4-4a | Tageslauf, Münzen, Tagebuch | ✅ v3.10.1 |
| E4-4b | Ruf, Erbe, Ahnentafel, Erfolge; danach Release auf `main` | ✅ v3.11.1 |

**Lücken in [plan-v3.2.md](plan-v3.2.md), so entschieden:**

- **E2:** Endphase = letzte 5 Schritte statt „Minute 7“. Ein Fehlwurf kostet nur den Ball. Köder = +2 Prozentpunkte
  Unruhe. Eine Punkteformel für alle Arten, weil es Pal-Park-Werte nur für 493 gibt.
- **E3:** Die Grenze 450 gilt je Karte. Ein leerer Stapel wird neu gemischt. Die zwei besten Boni müssen verschiedene
  Merkmale sein. „Keine Eier“ ist keine Kombo.
- **E4:** Das Kind ist die erste züchtbare Stufe der Kette. Mit Ditto zählt der andere Elternteil. Die
  Lösbarkeitssuche verlässt sich nur auf Sicheres, nie auf Glück.
- **Münzen:** Jeder Modus meldet, wenn der gemeinsame Tagesdeckel von 150 greift.

### Offene Fragen an den Nutzer

1. Soll das Repo eine Lizenz bekommen? Es hat noch keine.

Schon entschieden: Name und Konzept „Rissjäger“ bleiben; D und E2–E4 kommen am Stück; `main` ist der Produktionszweig
(Gitflow). Neue Modi stehen auf „Spielen“ in der Gruppe „Abenteuer“; alle E-Modi zusammen zahlen höchstens
150 Münzen am Tag.

### Bekannte Kleinigkeiten

- Namensfelder im Profil haben nur Platzhalter, keine Beschriftung; beim Wechsel Bearbeiten/Speichern geht der Fokus verloren.
- Einige Schilder und Kartennummern haben nur etwa 4,4:1 Kontrast.
- Der Schadensrechner kennt Rückenwind und den Status des Ziels nicht.
- Die KI bewertet Bizarroraum nach der Grund-Initiative.
- Elf sehr lange deutsche Attackennamen brechen im Duell bei 320 px um.
- „Jetzt eine Kopie behalten“ lehnt ab, wenn der Speicher voll ist.
- Pokédex-Liste bei 320 px: Der grüne Fang-Haken berührt die Typ-Schilder leicht.
- `rpg-battle.scss` liegt über seiner Größenwarnung (nur Warnung).

### Nie geprüft

Echte Handys, echte Gamepads und Vorleseprogramme · Safari und Firefox · Musik nach Gehör · Windows-Kontrastmodus ·
der Team-QR-Code mit einer echten Handykamera.

---

## Arbeitsweise

**Keine Git-Worktrees und keine zweite Kopie des Projekts** (Wunsch vom 2026-12-24, spart Platz auf der Platte). Gearbeitet
und geprüft wird direkt im Projektordner auf `feature/<schritt>`, danach geht es nach `develop`. Beim Aufräumen nie
angefangene Arbeit löschen.

### Ein Schritt

1. **Vertrag:** Umfang in wenigen Sätzen, betroffene Dateien, was nicht dazugehört. Große Teile bekommen vorher einen
   Entwurf und einen Kritiker.
2. **Bauen:** ein Agent je Schritt. Zwei oder drei Schritte dürfen parallel laufen, wenn sie verschiedene Dateien und
   eigene Ports nutzen.
3. **Gegenlesen:** ein zweiter Agent (Opus, high) liest nur und sucht echte Fehler mit konkretem Ablauf, auch im Browser
   bei 320, 375, 768 und 1280 px auf Deutsch und Englisch.
4. **Beheben:** ein dritter Agent prüft jeden Fund, behebt die echten an der Wurzel und schreibt einen Test dazu.
5. **Volle Prüfung** auf dem gemeinsamen Stand:
   - `npm run verify`
   - Build mit `npm run build -- --base-href /pokeverse-arena/`, dann mit `PW_CHANNEL=chrome` und
     `BASE_PATH=/pokeverse-arena/`: `npm run accept`, `node tools/with-dist.mjs tools/e2e-axe.mjs`,
     `node tools/with-dist.mjs tools/i18n-scan.mjs`
6. **Veröffentlichen** nach „Release“ in [CONTRIBUTING.md](../CONTRIBUTING.md): Version, Changelog, `notes.ts` (nur wenn
   Spieler etwas davon merken), ein Commit je Schritt, Push auf `develop`.
7. **Danach:** GitHub-Lauf lesen, geänderte Seiten auf der Live-Seite öffnen, Konsole auf Fehler prüfen.

Nur die Leitung ändert `changelog.md`, Pläne, Versionsdateien, `angular.json` und `src/testing/`.

### Regeln für den Code

- Spielregeln in `src/app/game/` ohne Angular, ohne `Date.now` und `Math.random`.
- Englischer Text ist der Schlüssel, Deutsch steht in `core/i18n/de.*.ts`: natürlich, „Du“, für Kinder verständlich.
- 320 px ohne Querscrollen, Ziele mindestens 44 px, sichtbarer Fokus, der nie verloren geht; nie nur Farbe oder nur Ton.
- Gespeicherte Werte sind nicht vertrauenswürdig: prüfen, begrenzen, migrieren. Ein alter Spielstand muss laden.
- Neue Seiten laden erst bei Bedarf. Startbundle zuletzt rund 426 kB; Warnung ab 430, Fehler ab 440 kB.
- `golden-master.hashes.json` und die `run-trace.hashes.json` von Spire und Odyssey ändern sich nur mit Absicht und
  Begründung im Commit. `GOLDEN_UPDATE=1` immer zusammen mit `--include`.

### Stolperfallen

- Ohne `--base-href` fehlt im Unterpfad-Build das deutsche Wörterbuch. In Git Bash zusätzlich `MSYS_NO_PATHCONV=1`
  setzen, sonst wird der Pfad umgeschrieben.
- `<pv-state>`: `[title]="'Text'"` statt `title="Text"`, sonst zeigt der Browser den englischen Text als Tooltip.
- Der PC hat wenig freien Speicher: immer nur ein Testlauf gleichzeitig, `VITEST_MAX_WORKERS=3`.
- `notes.spec.ts` ist rot, solange ein Eintrag neuer ist als die App-Version. Das löst sich mit dem Versionssprung.
- Hilfsskripte nie wie Python-Standardmodule nennen (`types.py`).
- Keine festen Wartezeiten in Browser-Prüfungen, sondern auf den echten Zustand warten.
