# Übergabe – Restplan nach Teil C

*Stand: 2026-12-24.* Teil A, B und C sowie E0 und E1 aus [plan-v3.2.md](plan-v3.2.md) sind fertig und live
(zuletzt v3.6.25). **Hier ist bewusst Pause.** Offen sind Teil D (Rissjäger) und E2–E4 (Safari, Dex-Poker, Brutstätte).

Diese Datei hat drei Teile: den [Prompt für die neue Sitzung](#prompt-für-die-neue-sitzung), den
[Restplan in kleinen Schritten](#restplan) und die [Arbeitsweise](#arbeitsweise), die sich bewährt hat.

---

## Prompt für die neue Sitzung

Zum Kopieren:

```text
Arbeite weiter an PokéVerse Arena (https://github.com/C0deWiz4rd010/pokeverse-arena, Branch develop).

1. Arbeite in einem frischen Klon von GitHub auf Laufwerk C:. Die Kopie auf Laufwerk D: ist veraltet und die
   Festplatte ist defekt: dort nichts schreiben und nichts daraus übernehmen.
2. Lies zuerst docs/handoff.md ganz, dann docs/plan-v3.2.md (Teil D und E), CONTRIBUTING.md, docs/architecture.md
   und docs/storage.md. Prüfe mit git log und docs/changelog.md, welcher Schritt zuletzt live ging.
3. Mach mit dem ersten offenen Schritt aus dem Restplan in docs/handoff.md weiter: Teil D (Rissjäger), danach
   E2 Safari, E3 Dex-Poker, E4 Brutstätte. Beginne Teil D mit dem Entwurf (D-0) und zeig ihn mir kurz,
   bevor du baust.
4. Arbeite in kleinen Schritten ohne Pause: bauen, gegenlesen, beheben, alle Prüfungen grün, dann je Schritt
   ein Commit und Push auf develop. Danach das GitHub-Ergebnis lesen und die Seite live öffnen.
5. Subagents nur mit Sonnet, Effort medium (klar beschriebene Arbeit), oder Opus, Effort high (schwierige Logik,
   Gegenlesen, Beheben). Sie committen nie.
6. Antworte auf Deutsch, kurz und in einfachen Worten. Zeig mir nach jedem größeren Teil Screenshots.
```

---

## Restplan

Jeder Schritt ist ein Commit und eine Version. Die Nummern sind ein Vorschlag. Die Zahlen und Regeln von E2–E4
stehen vollständig in [plan-v3.2.md](plan-v3.2.md); hier steht nur die Aufteilung. Die Aufteilung von Teil D ist neu
und noch nicht gegengeprüft. D-0 darf sie ändern.

### Teil D – Rissjäger (v3.7.x)

Echtzeit-Roguelite von oben: Du steuerst ein Pokémon selbst. Konzept: Teil D in plan-v3.2.md.

| Schritt | Inhalt | Fertig heißt |
|---|---|---|
| D-0 | **Entwurf**, kein Spielcode: Regeln, Zahlen, Typen, Dateiaufteilung, Bedienung auf 375 px; ein Kritiker prüft ihn. Dem Nutzer kurz zeigen | Vertrag liegt vor, offene Fragen unten beantwortet |
| D-1 | Kern in `game/rift/`: fester Takt, Bewegung, Kollision, Zufall über `SeededRng`, Eingaben als Daten. Ohne Grafik | gleicher Seed + gleiche Eingaben = gleicher Hash; 80 Gegner je Takt gemessen |
| D-2 | Spielbarer Raum: Pixi zeichnet nur, Steuerung mit Tastatur, Gamepad und zwei Daumen, Pause. Seite noch nicht verlinkt | auf 375 px spielbar; 60 fps bei 4-facher Drosselung |
| D-3 | Vier Attacken mit Abklingzeit aus echten Attackendaten, Typwirkung, Statuseffekte, Ausweichen | Tabellen-Tests; jeder Typ spielt sich erkennbar anders |
| D-4 | Gegner-Verhalten und Wellen, angesagte Angriffe (Form **und** Farbe) | Simulation: einfacher Spieler schafft Zone 1 in einem festen Band |
| D-5 | Gaben: eine von dreien nach jedem Raum, Sets, Items | keine Gabe ist nie oder immer die beste (Simulation) |
| D-6 | Drei Zonen mit Weggabelung, Händler, Rast, Rätsel; ein Boss je Zone | Lauf dauert 12–15 Minuten |
| D-7 | Speichern und Fortsetzen, Ende mit Auswertung, Eintrag auf „Spielen“, Hilfe, Tagebuch. **Ab hier öffentlich** | Lauf übersteht Neuladen; alter Spielstand lädt |
| D-8 | Zugänglichkeit: Tempo, Treffer-Hilfe, reduzierte Bewegung | axe grün, ohne Farbe spielbar |
| D-9 | Lager und Splitter: Freischaltungen, auch ein verlorener Lauf bringt etwas | keine Münz-Farm (siehe [economy.md](economy.md)) |
| D-10 | Risikostufen, Tageslauf, Sammelbuch, Erfolge | Tageslauf für alle gleich, ein gewerteter Versuch |

Vorhanden und wiederverwendbar: `core/input/` (Tastatur, Touch, Gamepad), `features/rpg/overworld/` (Atlas, Kamera,
Karten-Bau, Effekte), `game/run/` (`session.ts`, Pakte, Tageslauf), `features/run/`, `public/rpg/` (Grafik, Musik),
`HeavyAssetPolicy`, `CollectionService`.

### Teil E2 – Safari-Expedition (v3.8.x)

| Schritt | Inhalt |
|---|---|
| E2-1 | `tools/gen-safari.mjs` und `public/data/safari/*`; Gen-9-Gebiete prüfen, sonst ausblenden |
| E2-2 | Regeln in `game/modes/safari/` mit Simulation; Sterne mit Köder neu eichen |
| E2-3 | Seite, Bedienung mit einer Hand, Fortsetzen, Eintrag auf „Spielen“ |
| E2-4 | Tageslauf, Belohnungen, Fangbuch, Ausrüstung, Erfolge |

### Teil E3 – Dex-Poker (v3.9.x)

| Schritt | Inhalt |
|---|---|
| E3-1 | Kombos, Punkte, Deck in `game/modes/poker/` mit Tabellen-Tests |
| E3-2 | Laden, Glücksbringer, Boss-Regeln; Balance per Simulation (Gewinnquote 30–60 %) |
| E3-3 | Seite: 8 Karten auf 320 px ohne Querscrollen, Vorschau, Fortsetzen |
| E3-4 | Tageslauf, Starterdecks, Sammelbuch, Einsatz-Stufen, Erfolge |

### Teil E4 – Brutstätte (v3.10.x)

| Schritt | Inhalt |
|---|---|
| E4-1 | `tools/gen-breeding.mjs`, `public/data/breeding.json`, Passen und Vererben mit Tabellen-Tests |
| E4-2 | Aufträge und Lösbarkeitssuche: 200 Seeds nachweislich lösbar |
| E4-3 | Seite: Stall, Pension, Aufträge, Fortsetzen |
| E4-4 | Ruf, Erbe, Ahnentafel, Tageslauf, Erfolge |

### Offene Fragen an den Nutzer

1. Rissjäger: Bleiben Name und Konzept (Echtzeit, ein Pokémon, 12–15 Minuten)?
2. Nach Teil D gleich alle drei Modi aus Teil E, oder nach E2 erst einmal schauen?
3. Soll das Repo eine Lizenz bekommen? Es hat noch keine.

Schon entschieden: Neue Modi stehen auf „Spielen“ in der Gruppe „Abenteuer“; alle E-Modi zusammen zahlen höchstens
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
