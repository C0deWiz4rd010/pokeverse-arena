# Übergabe – Stand und Restplan

*Stand: 2026-12-27, Version 3.12.1, pausiert.* **Alles aus dem alten Plan ist gebaut und veröffentlicht:** Teil A bis C,
Teil D (Rissjäger) und Teil E (Safari, Dex-Poker, Brutstätte). Was übrig ist, sind kleine Punkte und Dinge, die nur ein
Mensch prüfen kann. Sie stehen im [Restplan](#restplan).

Diese Datei hat vier Teile: den [Prompt für die neue Sitzung](#prompt-für-die-neue-sitzung), den [Restplan](#restplan),
was [schon fertig](#schon-fertig) ist, und die [Arbeitsweise](#arbeitsweise), die sich bewährt hat.

---

## Prompt für die neue Sitzung

Zum Kopieren:

```text
Arbeite weiter an PokéVerse Arena (https://github.com/C0deWiz4rd010/pokeverse-arena, Branch develop).

1. Nimm einen frischen Klon von GitHub, falls auf diesem Rechner noch keiner liegt. Keine Git-Worktrees und keine zweite
   Kopie: gearbeitet wird direkt im Projektordner auf feature/<schritt>, danach geht es nach develop.
2. Lies zuerst docs/handoff.md ganz, dann CONTRIBUTING.md, docs/architecture.md und docs/storage.md. Für einen Modus
   zusätzlich seinen Vertrag (docs/rift-contract.md, safari-contract.md, poker-contract.md, hatchery-contract.md), vor
   allem die Abschnitte „Settled in …". Prüfe mit git log und docs/changelog.md, was zuletzt live ging.
3. Zeig mir kurz den Restplan aus docs/handoff.md und frag mich, welche Schritte ich will. Schritte mit „Nutzer" in der
   Spalte „Wer" kann nur ich machen: erklär mir dann genau, was ich tun und worauf ich achten soll.
4. Danach in kleinen Schritten ohne Pause: bauen, gegenlesen, beheben, alle Prüfungen grün, je Schritt ein Commit und
   Push auf develop. Danach das GitHub-Ergebnis lesen und die Seite live öffnen. Nach einem größeren Teil Release auf main
   mit Versions-Tag. Frag nur nach, wenn ein Spielstand in Gefahr ist oder ein Schritt nach drei Anläufen rot bleibt.
5. Subagents nur mit Sonnet, Effort medium (klar beschriebene Arbeit), oder Opus, Effort high (schwierige Logik,
   Gegenlesen, Beheben). Sie committen nie. Lass auch die Korrekturen nach dem Gegenlesen noch einmal gegenlesen.
6. Test-Browser immer ohne Grafikkarte (--disable-gpu) und unsichtbar. Nichts installieren, ohne zu fragen.
7. Antworte auf Deutsch, kurz und in einfachen Worten. Zeig mir nach jedem größeren Teil Screenshots.
```

---

## Restplan

Nichts davon ist angefangen. Die Reihenfolge ist ein Vorschlag, jeder Schritt steht für sich.

| Schritt | Inhalt | Fertig, wenn | Wer |
|---|---|---|---|
| F-1 | **Auf echten Geräten spielen:** Rissjäger, Safari, Dex-Poker und Brutstätte auf einem Android-Handy und einem iPhone | je ein ganzer Lauf ohne Hänger; Bedienung mit zwei Daumen, Ton und Vibration passen | Nutzer |
| F-2 | **Gamepad und Vorleseprogramm:** ein echtes Gamepad im Rissjäger, NVDA oder VoiceOver in allen vier Modi | Menüs, Karten und Ergebnisse sind bedienbar und werden vorgelesen | Nutzer |
| F-3 | **Lizenz** für das Repo wählen (es hat noch keine). Bilder und Musik haben eigene Bedingungen, siehe `public/rpg/LICENSE.md` | `LICENSE` liegt im Repo | Nutzer entscheidet |
| F-4 | **Kopfzeile bei 200 % Schrift:** Sie ist auf Handys breiter als der Bildschirm, in der ganzen App | keine Seite scrollt bei 320 px und 200 % quer; ein Werkzeug misst das wie `rift-fit.mjs` | Claude |
| F-5 | **Zehn Update-Vorschläge von Dependabot** durchsehen, einzeln und mit voller Prüfung | übernommen oder mit Grund geschlossen | Claude, nach Freigabe |
| F-6 | **Rissjäger, Balance mit echten Spielern:** Der einfache Bot schafft den ersten Boss mit Knogga fast nie (3 %) und mit Despotar nur in gut der Hälfte der Läufe. Die Risikostufen sind nur mit Bots gemessen; dem guten Bot machen sie nichts aus | Zahlen in `rift-contract.md` ergänzt, Aufzeichnungen bleiben gleich | Nutzer spielt, Claude ändert |
| F-7 | **Rissjäger, letzter Boss:** im Browser einmal bis zum Ende kämpfen (bisher nur in der Simulation) | Sieg, Ergebnis, Münzen und neue Risikostufe stimmen | Claude oder Nutzer |
| F-8 | **Kleinigkeiten in den Modi:** langsames Doppeltippen zählt in der Brutstätte als zwei; `ModesStore.beginDaily` hält seine Sperre nicht 50 ms wie die anderen; der Text im Rissjäger-Tutorial wächst bei großer Schrift kaum mit | je ein Test dazu | Claude |
| F-9 | **Safari und Firefox:** alle vier Modi einmal ganz. Bisher rechnet nur der Rissjäger dort nachweislich gleich | keine Fehler in der Konsole, nichts abgeschnitten | Claude, iPhone: Nutzer |
| F-10 | Die [bekannten Kleinigkeiten](#bekannte-kleinigkeiten) in der übrigen App | Zeile dort gelöscht | Claude |

**Gut zu wissen für neue Arbeit am Rissjäger:** Startseite, erster Raum und Optionen liegen bei gut 119 von 120 kB. Wer
etwas hinzufügt, muss vorher Platz schaffen oder es erst bei Bedarf laden.

---

## Schon fertig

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
| D-10 | Risikostufen, Tageslauf, Sammelbuch, Erfolge; danach Release auf `main` | ✅ v3.12.1 |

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

### Entschieden

Name und Konzept „Rissjäger“ bleiben. `main` ist der Produktionszweig (Gitflow). Neue Modi stehen auf „Spielen“ in der
Gruppe „Abenteuer“; alle E-Modi und der Rissjäger zusammen zahlen höchstens 150 Münzen am Tag. Die Titelmusik im
Abenteuer ist freigegeben.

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
- Neue Seiten laden erst bei Bedarf. Startbundle zuletzt rund 428 kB; Warnung ab 430, Fehler ab 440 kB.
- `golden-master.hashes.json` und die `run-trace.hashes.json` von Spire und Odyssey ändern sich nur mit Absicht und
  Begründung im Commit. `GOLDEN_UPDATE=1` immer zusammen mit `--include`.

### Stolperfallen

- Ohne `--base-href` fehlt im Unterpfad-Build das deutsche Wörterbuch. In Git Bash zusätzlich `MSYS_NO_PATHCONV=1`
  setzen, sonst wird der Pfad umgeschrieben.
- `<pv-state>`: `[title]="'Text'"` statt `title="Text"`, sonst zeigt der Browser den englischen Text als Tooltip.
- Der PC hat wenig freien Speicher: immer nur ein Testlauf gleichzeitig, `VITEST_MAX_WORKERS=3`.
- `notes.spec.ts` ist rot, solange ein Eintrag neuer ist als die App-Version. Das löst sich mit dem Versionssprung.
- Hilfsskripte nie wie Python-Standardmodule nennen (`types.py`).
- Keine festen Wartezeiten in Browser-Prüfungen, sondern auf den echten Zustand warten. Die Rechner von GitHub sind viel
  langsamer: neue Abläufe vorher mit gebremstem Prozessor wiederholen (`Emulation.setCPUThrottlingRate`, Faktor 6).
- `@loading (after …)` in `@defer` zieht 3 kB in das Startbundle. Stattdessen eine CSS-Verzögerung nehmen.
- `MSYS_NO_PATHCONV=1` auch vor `e2e-axe.mjs "#/rift"` setzen, sonst prüft das Werkzeug die Seite gar nicht und meldet
  trotzdem „sauber“.
- Der Windows Defender nimmt manchmal eine Datei aus einem frischen Build (404 auf einen Chunk): neu bauen, nichts am
  Defender ändern.
