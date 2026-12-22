# PokéVerse Arena – Masterplan v3.1 → v3.7 (ohne RPG/Adventure)

> **Superseded and archived.** Quality phases Q1–Q8 shipped under this plan; everything left (Q9–Q11, K1–K6) continues in
> [plan v3.2](../plan-v3.2.md).

## Context

Der Verbesserungsplan v3.0.1 → v3.0.12 ist abgeschlossen. Ein neues, vollständiges Audit (11 Fachbereiche, 23 Agenten,
~1.800 Code-Zugriffe, jeder Befund von einem skeptischen Prüfer gegen den Code gegengecheckt) hat **281 Befunde**
ergeben: **0 widerlegt**, 39 in Details oder Schwere korrigiert; die 15 Befunde des Vollständigkeits-Kritikers sind
unverifiziert und werden beim Umsetzen zuerst bestätigt. Dazu hat ein Kreativ-Workflow (5 Blickwinkel + Jury)
**43 Ideen** bewertet: 4 × Muss, 21 × Sollte, 18 × Könnte.

Kernaussage: Architektur und Engine sind sauber, aber es gibt **echte Datenverlust-Bugs** (Team-Roster wird beim
Offline-Start gelöscht, Backup ohne Roster, ein kaputter Save-Wert blockiert den App-Start), **Design-Token-Bugs, die man
sieht** (`--bg` ist ein Verlauf → ~37 `color-mix` rendern transparent), **Engine-Fehler an den Rändern**
(Immun-Treffer lösen Kontakt-Effekte aus, Schlaf 1 Runde zu kurz, Explosion ohne Selbst-KO), **Flow-Bugs in den Modi**
(Liga ignoriert Regeln, Finalverlierer = Platz 9, Statistiken schrumpfen) und **lückenhafte i18n/A11y**.

**Ziel:** zuerst alles reparieren und härten (Qualitäts-Track Q1–Q11), dann die App mit den besten kreativen Ideen
besonders machen (Kreativ-Track K1–K6). Reihenfolge ist bewusst: K-Phasen bauen auf Q-Fixes auf
(Backup v2 → Save-Kapseln, Update-Flow → Update-Herold, Presenter-Fixes → Impact Grammar, Engine-Fixes → Boss-Phasen).

**Ausgeschlossen:** `src/app/features/rpg/**`, `src/app/game/rpg/**`, `docs/rpg-*.md`, `docs/features/rpg.md`,
`tools/e2e-adventure.mjs`, `tools/perf-overworld.mjs`. Gemeinsamer Code (Engine, Storage, i18n) wird geändert; RPG-Specs und
`npm run accept` laufen als Regressionstest mit.

**Konventionen (wie bisher):** ein fokussierter Commit pro Phase auf `develop`; Version in `package.json` +
`src/app/core/version.ts`; Changelog-Eintrag; `npm run verify` grün vor jedem Commit. Q-Phasen = v3.1.x (Patch je Phase),
K-Phasen = Minor-Releases v3.2.0 … v3.7.0.

**Befund-Referenz:** IDs in Klammern (z. B. `feat-a-01`) verweisen auf [audit/2026-12-audit.md](../audit/2026-12-audit.md)
(Belege, genaue Zeilen, Vorschläge, Prüfer-Notizen); die Kreativ-Ideen stehen in [audit/2026-12-ideas.md](../audit/2026-12-ideas.md).

## Status

| Phase | Inhalt | Version | Status |
| ----- | ------ | ------- | ------ |
| 0 | Vorbereitung: Plan + Audit ins Repo, offene Spec-Änderung | – | ✅ |
| Q1 | Datenverlust & Start-Robustheit | v3.1.0 | ✅ |
| Q2 | PWA, Offline & Update-Flow | v3.1.1 | ✅ |
| Q3 | Design-System, Overlays & Shell | v3.1.2 | ✅ |
| Q4 | Battle-Engine: Korrektheit | v3.1.2 | ✅ |
| Q5 | KI, Movesets & Tera | v3.1.2 | ✅ |
| Q6 | Battle-UI & Presenter | v3.1.3 | ✅ |
| Q7 | Spielmodi: Flows, Resume & Balance | v3.1.3 | ✅ |
| Q8 | Pokédex, Detail, Team Builder ↔ Arena | v3.1.2 | ✅ |
| Q9 | Barrierefreiheit & i18n durchgängig | v3.1.4 | ⏳ |
| Q10 | Tests, CI & Tooling | v3.1.5 | ⏳ |
| Q11 | Dokumentation | v3.1.6 | ⏳ |

Q3, Q4, Q5 und Q8 wurden parallel umgesetzt und — weil sie sich Dateien teilen (Wörterbücher, `battler-factory.ts`) — gemeinsam als
v3.1.2 ausgeliefert; Q6 und Q7 ebenso gemeinsam als v3.1.3. Die folgenden Versionsnummern rücken entsprechend nach.

**Offene Reste für die nächsten Phasen:** ⚠️ **Bundle-Budget zuerst** — initial 511 kB nach v3.1.3 (Warnung 470 kB, Fehler
520 kB): Ursachen im Haupt-Chunk finden (Seiten-Registry, Overlay/Route-Fokus, Collection, Engine-Importe in Core) und auslagern → Q10;
vorberechneter Dex-Index → Q10;
globales Vitest-Setup gegen Zustandslecks zwischen Spec-Dateien → Q10; animierte GIFs an `HeavyAssetPolicy.animatedSprites()` hängen
(Pokédex-Karte, Detail, Team Builder) und restliche A11y-Punkte außerhalb der Battle-UIs (Arena-Fortschrittsbalken, Fusion-Dex-Karten,
Spire-HP-Meter, Satzbausteine in Spire/Odyssey/World/Arena/Tournaments) → Q9; Spire-Shop-Käufe zwischen zwei Käufen nicht gespeichert
(Reload setzt auf die Etagenkarte zurück) → Q7-Nachtrag oder K5.
| K1 | Spielgefühl: Impact Grammar, Type Voice, Rang-Zeremonie, Play of the Battle | v3.2.0 | ⏳ |
| K2 | Kampftiefe: Boss-Phasen mit Ansage, Pakte, Omen | v3.3.0 | ⏳ |
| K3 | Teilen ohne Server: Team-Sigillen, Showdown-Gauntlet, Pass-and-Play | v3.4.0 | ⏳ |
| K4 | Pokédex-Tiefe: Formen-Labor, Damage Lens, Squad Doctor, Lern-Modi | v3.5.0 | ⏳ |
| K5 | Meta-Fortschritt: Forschungssterne, Ledger, Rivale, Revenant, Sternbild, Münz-Senke | v3.6.0 | ⏳ |
| K6 | Plattform: Comfort Console, Save-Kapseln, Update-Herold, Onboarding, Übergänge | v3.7.0 | ⏳ |

---

## Phase 0 – Vorbereitung

1. Diesen Plan als `docs/improvement-plan-v3.1.md` ablegen (alter Plan bleibt als abgeschlossen in `docs/`; nach Abschluss nach `docs/archive/`).
2. Audit-Befunde als `docs/audit/2026-12-audit.md` exportieren (je Befund: ID, Titel, Schwere, Dateien, Beleg, Vorschlag, Prüfer-Notiz)
   und Kreativ-Ideen als `docs/audit/2026-12-ideas.md` – damit die Belege nicht nur im Session-Ordner liegen.
3. Uncommittete Änderung `src/app/features/pokemon-detail/pokemon-detail.spec.ts` sichten: behalten und in Q8 erweitern
   (deckt laut `feat-a-27` die buggy Pfade nicht ab, nutzt 10-s-`waitFor`).
4. Kritiker-Befunde (`critic-*`, 15 Stück) vor ihrer Phase kurz im Code bestätigen.

---

## Q1 – Datenverlust & Start-Robustheit (v3.1.0)

**Ziel:** Kein Weg mehr, auf dem Spielstand verloren geht oder die App nicht startet.

1. **Team-Roster nicht löschen** (`feat-a-01`, **critical**, bestätigt): `team-builder.service.ts:264-271` – `restore()` filtert
   fehlgeschlagene `hydrate()` weg, der Effect (`:94-98`) speichert sofort den gekürzten Roster. Fix: Rohdaten (`StoredMember[]`)
   als Quelle behalten; nicht ladbare Mitglieder als „ausstehend" (Platzhalter-Karte mit Retry) führen und beim Persistieren
   unverändert zurückschreiben. Persistieren erst nach erfolgreichem Restore **und** nur bei Nutzeränderung.
2. **Restore-Race** (`feat-a-16`): `add()` vor Restore-Ende wird überschrieben → Aktionen bis `restored` puffern oder `ready`-Promise awaiten.
3. **Validierte Envelope-Reads** (`core-01`, `perf-sec-09`, `modes-unvalidated-storage-reads`): `EnvelopeStore.read` bekommt einen
   optionalen `parse(raw): T | null`-Guard (Muster wie `parseRunCore` in `game/run/run-snapshot.ts`); alle Leser (Profil, Pokédex,
   Contest, World, Fusion, Daily, Achievements) übergeben einen Guard. Ungültig → Default + `…:corrupt`-Kopie (bestehender Mechanismus).
4. **Start-Fehlerbildschirm** (`core-01`): `src/main.ts` / `app.ts:76-78` – nicht mehr „Seitendaten löschen" raten; stattdessen
   „Backup exportieren" + „Nur Cache leeren" anbieten.
5. **Backup-Format 2** (`core-02`, `feat-a-23`, `docs-07`, `core-21`, `product-backup-team-reset`): `core/storage/backup.ts` sammelt
   zusätzlich den IndexedDB-Roster (`CacheService.loadState`), Sprache, SFX-/Cry-Einstellungen; Format-1-Import über `migrations.ts`.
6. **Restore sicher** (`core-11`, `a11y-i18n-11`): Ersetzen statt Mergen, vorher automatischer Rollback-Snapshot, Dateigröße begrenzen
   (z. B. 2 MB), Schema-Validierung, übersetzter `pvModal`-Dialog statt `confirm()`. Plus „Gesamten Fortschritt zurücksetzen".
7. **Team-Import härten** (`perf-sec-10`): ID-Bereich, Nickname-Länge, Nature-Whitelist prüfen.
8. **Migrationsleiter** (`core-12`): neuere Save-Versionen nicht downgraden (read-only + Hinweis), migrierte Daten zurückschreiben.
9. **Schreibfehler in `game/**` melden** (`core-10`, `docs-06`): `appStore` bekommt `onWriteFailed` → derselbe Toast wie `SaveService`.
10. **Cross-Tab-Sync** (`core-09`): `storage`-Event in `SaveService`/`EnvelopeStore` → Signale neu laden; veralteter Tab überschreibt nicht.
11. **Achievements stabil** (`critic-achievements-relock-retoast`): einmal freigeschaltet = persistiert, kein erneuter Toast.

**Tests:** Specs für Restore offline/teilweise fehlgeschlagen, korrupter Envelope je Leser, Backup v1→v2-Roundtrip, Rollback,
Cross-Tab-Event, neuere Save-Version.

## Q2 – PWA, Offline & Update-Flow (v3.1.1)

1. **Precache vollständig** (`perf-sec-01`, `core-04`): `tools/postbuild.mjs` schreibt alle Lazy-Chunks + deutsches Wörterbuch in die
   Precache-Liste von `public/sw.js` (nicht nur Skripte aus `index.html`).
2. **Offline ≠ neues Deployment** (`perf-sec-02`): `core/update/chunk-error.ts` prüft `navigator.onLine`/SW-Cache, bevor es „Update
   verfügbar" meldet; offline → „Seite offline nicht verfügbar" mit Retry.
3. **Update-Flow** (`core-05`, `perf-sec-03`): kein bedingungsloses `skipWaiting()` (`sw.js:31-34`); SW wartet auf `SKIP_WAITING`-Message;
   `UpdateService` (updatefound/controllerchange, periodischer `registration.update()`), Toast mit Aktion „Neu laden" (braucht Q3-Toast-Aktion).
   Alte Caches erst nach Übernahme löschen.
4. **Atomarer Precache** (`perf-sec-04`): Installation schlägt fehl, wenn ein Precache-Eintrag fehlt.
5. **Eine Wahrheit für API-Daten** (`core-06`, `perf-sec-05`, `docs-14`): SW cached PokéAPI nicht mehr dauerhaft (IndexedDB mit 7-Tage-TTL
   ist die Quelle) – oder stale-while-revalidate mit Ablauf; „Daten aktualisieren" in den Einstellungen.
6. **Cache-Grenzen** (`perf-sec-06`, `core-07`, `core-08`): IDB nicht endlos neu öffnen (Backoff, Memory-only-Modus), Größen-Budget nach
   Bytes, Trim inkrementell statt alle Keys pro Write.
7. `perf-sec-07` immutable Chunks cache-first, Navigation mit Timeout; `perf-sec-08` serve-dist liefert 404 für fehlende `.js/.css`;
   `core-19` Retry-After respektieren, Pool-Slot während Wartezeit freigeben, 404-Map begrenzen; `tests-ci-postbuild-partial-stamp` jeden
   fehlenden Platzhalter als Fehler.
8. `perf-sec-18`: `navigator.storage.persist()` erst nach erster Speicher-Aktion (kein Firefox-Prompt beim Start).
9. `docs-01`: `orientation: any` im Manifest wieder entfernen (war schon einmal als Bug gefixt).

**Tests:** `tools/e2e-offline.mjs` ohne feste Sleeps; unbesuchte Route offline öffnen; Update-Szenario (zwei Builds) im e2e.

## Q3 – Design-System, Overlays & Shell (v3.1.2)

1. **Farbtokens reparieren** (`ui-core-01`, `ui-core-02`, bestätigt): `src/styles/theme.scss:5-6` – neues `--bg-solid` (Farbe) neben dem
   Verlauf; alle ~37 `color-mix(var(--bg) …)` auf `--bg-solid`; `--surface-solid` für Modals/Type-Lab-Panels statt `var(--surface, #12132a)`.
2. **Zentraler Overlay-Stack** (`ui-core-03`, `-04`, `-08`, `-13`, `core-23`, `a11y-i18n-22`): `OverlayService` in `core/ui/modal/` verwaltet
   eine Stapel-Reihenfolge; nur der oberste Layer macht den Rest `inert`; Toast-Region liegt außerhalb (bleibt ansagbar). Ctrl+K über Modal,
   More-Sheet schließt bei Breakpoint-Wechsel, Burger-Menü mit Esc/Outside-Click/Höhenlimit.
3. **Fixe Bottom-Elemente & z-Index** (`ui-core-05`, `-06`, `a11y-i18n-08`): z-Index-Tokens (`--z-nav`, `--z-toast`, `--z-modal` …) und
   `--bottom-offset` (Tab-Bar + Safe-Area); Compare-Tray/FAB/Install-Banner/Toasts darauf ausrichten; doppelten Back-to-Top entfernen.
4. **Toasts** (`ui-core-09`): Typ `error`, optionaler Aktions-Button (Reload/Export), Warteschlange.
5. **Kleine Bugs:** `ui-core-07` `metersToFeet` Rundung (`core/ui/format.ts:16-21`); `ui-core-22` Safe-Area im Landscape; `ui-core-23`
   `scrollbar-gutter: stable`; `ui-core-24` Stat-Bar-Max 255; `ui-core-12` eigenes Fusion-Icon; `ui-core-14` Tooltip auf Touch (Tap-to-toggle,
   kein Clipping), Badge-Überlappung.
6. **Navigation** (`ui-core-11`, `core-03`, `core-24`, `critic-route-focus-and-title`): `aria-current`, aktiver „Mehr"-Zustand; Skip-Link per
   Fokus statt Hash-Navigation; 404-Seite statt stiller Weiterleitung; Fokus + Ansage nach Routenwechsel, Detailseiten-Titel mit Pokémon-Namen.
7. **Design-System konsolidieren** (`ui-core-15`, `-16`, `-17`, `-18`, `-20`): Spacing-/Type-Scale-Tokens und Mixins tatsächlich nutzen
   (schrittweise, beginnend mit den 6 duplizierten Button-Varianten → globale `.btn--*` inkl. `:disabled`, kein Lift auf Touch);
   `TypeBadge` mit `size`-Input statt `::ng-deep`; Akzent-Themes färben die Aurora-Glows; gemeinsames `pv-skeleton`; `ComingSoon` löschen.
8. **Status-Badge** (`ui-core-10`, `a11y-i18n-12`): Kontrast AA, min. 0.75rem, übersetzte Kürzel/Titel.
9. **Performance** (`ui-core-21`, `perf-sec-17`): Endlos-Filter-Animation nur bei `prefers-reduced-motion: no-preference` und ohne Fullscreen-Blur;
   Scroll-Listener außerhalb CD/passiv; `.glass` nicht auf Listen-Items, Fallback ohne `backdrop-filter`.
10. `ui-core-25`: `forced-colors`-Support, aktiver Nav-Zustand nicht nur per Hintergrund.

**Tests:** Specs für OverlayService (Stack, inert, Esc), Toast-Aktion, `metersToFeet`-Grenzen; UI-Shots in 7 Viewports vorher/nachher.

## Q4 – Battle-Engine: Korrektheit (v3.1.3)

Alle Änderungen pur in `src/app/game/engine/**`, jede mit gezielter Spec. **Golden Master wird bewusst neu erzeugt** – vorher das
Werkzeug dafür bauen (`tests-ci-golden-master-ergonomics`: Regenerieren per Env-Flag statt Quelltext-Throw, Seed im Fehlertext).

1. **Immun-Treffer** (`engine-immune-hit-side-effects`): Effektivität 0 = nicht verbunden → keine Kontakt-Effekte, kein Air-Balloon-Pop, kein Pivot (`battle-core.ts:404-487`).
2. **Schlaf 1–3 Runden** (`engine-sleep-one-turn-short`, `status.ts:106-137`).
3. **Explosion/Selbstzerstörung** mit Selbst-KO (`engine-explosion-no-self-ko`, `move-convert.ts:142`, Factory-Ranking).
4. **Self-Stat-Secondaries** auch bei KO/Substitute; Sheer Force entfernt nur echte Secondaries, nicht Nachteile/Life-Orb-Rückstoß korrekt (`engine-secondary-skipped-on-ko-and-sheer-force`).
5. **Hazard-KO beim Einwechseln** (`engine-hazard-ko-no-faint-no-end`): Faint-Event + Match-Ende in `team-battle.ts:274-422`.
6. **Levitate/Air Balloon vs. Spikes** (`engine-hazards-ignore-levitate-balloon`).
7. **Pivot sofort** (`engine-pivot-resolves-after-turn`): U-turn/Volt Switch/Flip Turn wechseln direkt nach dem Treffer.
8. **Beeren-Timing** (`engine-berry-timing`): Sitrus bei ≤50 % sofort, Lum beim Zustand.
9. **Toxic = schwer vergiftet** (`engine-toxic-move-is-regular-poison`); **Self-Stat-Liste** aus PokéAPI-`stat_changes`/Target ableiten statt
   Handliste (`engine-self-stat-move-list`); **Status-Moves** respektieren Typ-/Pulver-Immunität, Absorb-Fähigkeiten, Accuracy-Stages
   (`engine-status-moves-skip-immunity-and-stages`); „Es schlug fehl!" statt Slug-Echo (`engine-failed-status-log`).
10. **Struggle** typlos, 1/4 Max-HP-Rückstoß, eine Definition (`engine-struggle-not-typeless`); **Huge Power** nur Atk (`engine-huge-power-boosts-special`).
11. **Items** (`engine-item-descriptors-not-enforced`): Orbs vs. Immunität/Misty Terrain, Black Sludge, Eviolite nur NFE, Assault Vest blockt Status.
12. **Entry-Abilities** treffen den richtigen Gegner (`engine-entry-ability-hits-fainted-foe`); **Gym-Feld** permanent wiederherstellen (`engine-gym-field-lost`).
13. **Schadensformel** Gen-5+-Rundung und 16 diskrete Rolls (`engine-damage-rounding-roll`) – Voraussetzung für Damage Lens (K4).
14. Kleinkram (`engine-minor-mechanics-and-dead-state`): Toxic-Zähler beim Wechsel, Speed Boost, Speed-Tie per RNG, Leech-Seed-Cap; tote Legacy-Helfer
    entfernen (`engine-dead-legacy-helpers`).
15. **Seeds je Versuch** (`critic-constant-battle-seeds`): Seed = Match-ID + Versuchszähler, sonst wiederholen Retries das gleiche Glück.

**Tests:** `engine-spec-gaps` schließen – je Punkt eine Spec; Golden Master neu, Diff im Commit begründet.

## Q5 – KI, Movesets & Tera (v3.1.4)

1. **No-op-Status vermeiden** (`engine-ai-repeats-noop-status`, `ai.ts:105-147`): kein Iron Defense bei +6, kein 4. Stealth Rock, kein Wetter, das schon aktiv ist.
2. **Immunitäten & Taunt** (`engine-ai-ignores-immunities`): Ability-Immunitäten (Levitate, Flash Fire …) im Scoring, unmögliche Status-Moves 0, Taunt beachten.
3. **Switching** (`engine-ai-switch-ignores-rules-tera-hazards`): `effectivenessRuled` statt plain Chart (Inverse Cup), Hazards und Tera einrechnen, Ping-Pong-Dämpfung.
4. **Tiers mit echter Tiefe** (`engine-ai-tiers-shallow`): Accuracy, Recharge, Ladezüge, Rückstoß im Scoring; „elite" mit 1-Zug-Vorausschau (KO-Erkennung, Priorität, Setup wenn sicher).
5. **Tera vollständig** (`engine-tera-shallow`): `teraType` in Produktion zuweisen (BattlerFactory), CPU terastallisiert, 60-BP-Floor, Adaptability.
6. **Movesets** (`engine-factory-moveset-quality`, `critic-tournament-cpu-synthetic-moves`): BattlerFactory wählt aus dem ganzen Learnset nach
   Rolle (STAB + Coverage + ein Utility), variable Power/OHKO unterstützt; Turnier-CPU bekommt echte Moves, Ability, Item, PP statt Fake-STAB.

**Tests:** KI-Specs pro Regel (deterministisch per Seed), Turnier-Snapshot einer CPU-Mannschaft.

## Q6 – Battle-UI & Presenter (v3.1.5)

1. **Lifecycle** (`feat-b-04`): `BattlePresenterBase` bricht Timer/Sounds/Haptik bei `DestroyRef` ab (`battle-presenter.ts:212-343`).
2. **Rundentrenner** im Log aus den `turn`-Events (`feat-b-11`).
3. **Überspringen & Tempo** (`feat-b-12`): Tap/Leertaste spult die aktuelle Runde vor; Speed gilt für alle Animations-Timer.
4. **Indirekter Schaden** (`feat-b-13`): eigener FX/Sound für Burn/Poison/Hazards/Rückstoß statt Effekt des letzten Moves.
5. **PP sichtbar** im Quick Battle, Tooltip „verbleibend/max" (`feat-b-14`).
6. **Wechsel-Hotkeys** = Reihenfolge des Trays, beschriftet, Esc schließt (`feat-b-15`).
7. **i18n** aller Laufzeit-Meldungen (`feat-b-16`), Ergebnis-Ansagen per Live-Region, HP-Meter mit Wertetext (`a11y-i18n-17`, `-19`, `feat-b-21`).
8. **Bestätigungen** für Run-beendende/Fortschritt-löschende Aktionen (`feat-b-17`) über `pvModal`.
9. **FX-Performance** (`feat-b-25`, `perf-sec-22`): Partikel-Cap für Ringe/Strahlen, Pool für Graphics, Pause bei verstecktem Tab.
10. **Pixi-Gating vereinheitlichen** (`perf-sec-14`): eine `HeavyAssetPolicy` (Data Saver, 2G, Reduced Motion, Device Memory) für Pixi, Three, GIFs.

## Q7 – Spielmodi: Flows, Resume & Balance (v3.1.6)

**Turniere**
1. Liga-Formate übernehmen Modus-Regeln (Inverse/Weather/Survival/Ascent/Draft) auch für Spielermatches (`modes-league-rules-ignored`, `feat-b-20`, `product-tournament-draft-format`; `game/tournament/league.ts:68-111`); Lobby-Untertitel je Format.
2. Echte Platzierung bei K.-o.-Niederlage (`modes-elim-placement-wrong`, `feat-b-01`; `tournaments.service.ts:272-275`).
3. **Lebenszeit-Statistiken getrennt von der 30er-History** (`modes-profile-history-cap`): eigener Aggregat-Store (Siege, Münzen, Titel), Migration aus vorhandener History.
4. Pools ohne Duplikate, Legendary/LC-Filter, Mono-Type ohne Fremdtypen (`modes-tournament-pools`); Power-Seeding & `teamPower` ohne doppelten Level (`modes-seeding-and-power`); Swiss mit Buchholz, keine Rematches, echte KO-Zähler (`modes-league-standings-accuracy`); Pick'em-Quoten nach gezeigten Ergebnissen (`critic-pickem-stale-odds`); Scouting/Odds mit Modusregeln (`critic-scouting-ignores-mode-rules`).

**Arena & Gauntlet**
5. Gauntlet-Ladefehler → Fehlerzustand + Retry, leere Teams ablehnen (`modes-gauntlet-load-failure`, `feat-b-02`).
6. Arena nutzt das Team-Builder-Loadout (→ Q8.1).

**Spire & Odyssey**
7. Recruit vor dem Snapshot auflösen, Münzen nicht verlieren (`modes-spire-recruit-not-persisted`, `feat-b-08`, `product-spire-recruit-snapshot`).
8. Besiegte Mitglieder bleiben besiegt (Revive über Items/Rast) (`modes-fainted-revive`, `feat-b-07`).
9. **Balance:** Spire-Kurve an Partylevel koppeln und bei 100 kappen (`modes-spire-difficulty-curve`); Elite-Knoten echt stärker (Items, +Level, bessere KI) (`modes-spire-elite-not-tougher`); Odyssey skaliert nach Welle 55 weiter über Loop-Bonus, Level-Cap 100 (`modes-odyssey-endless-flat`).
10. Belohnungen/Shop sichtbar und ohne bereits besessene Relikte; Item-Tausch statt Überschreiben (`modes-blind-rewards-and-items`).
11. Neuer Run überschreibt Save nur nach Bestätigung und protokolliert ihn (`modes-new-run-discards-save`); „Persönlicher Rekord" nur bei echtem Rekord (`feat-b-23`); leere Seite nach Sieg in Odyssey (`feat-b-10`).
12. Gemeinsamen Run-Code extrahieren (Avatar-Helfer, Match-Setup, HP-Rücklesen, Odds-Verdict) nach `game/run/` bzw. `features/battle/` (`modes-run-service-duplication`, `feat-b-22`, `perf-sec-23`).

**Resume überall** (`modes-resume-gaps`, `feat-b-05`, `product-resume-all-runs`)
13. Turnier- und Gauntlet-Läufe als Snapshot (gleiches Muster wie Spire/Odyssey); Verlassen mitten im Kampf = Niederlage bzw. gespeicherter Kampfzustand – keine Gratis-Retries.

**Daily, World, Contest, Showdown, Fusion**
14. Daily: Datum nicht beim Konstruieren einfrieren, Mitternachts-Rollover, abgebrochene Versuche zählen (`modes-daily-stale-day`, `feat-b-06`); tägliche Spire-/Odyssey-Runs mit eigenem Rekord & einem Versuch (`modes-daily-runs-shallow`).
15. World: Wurf-Timer-Race, Fangquote aktualisiert sich mit Ball, Bälle kosten etwas / Seltenheit pro Gebiet (`modes-world-throw-race`, `modes-world-depth`, `feat-b-18`, `product-world-catch-tension`).
16. Contest: Performer beeinflusst Wertung, Beeren kosten, Ränge pro Kategorie statt globalem Cap, tote alte Engine löschen (`modes-contest-depth-and-dead-code`).
17. Showdown: kein Pokémon gegen sich selbst, Streak beim Verlassen sichern (`critic-showdown-identical-pair`, `feat-b-19`).
18. Fusion: kein Speichern/Teilen während Laden/Fehler (`feat-b-09`); Pfeiltasten-Navigation der Vorschläge (`feat-b-03`, bekannte Lücke).
19. Doppelte `track`-IDs in Trays und Spire-Karte (`modes-duplicate-track-ids`).
20. **Münz-Senke** (`modes-no-currency-sink`, `feat-b-24`, `product-coins-no-sink`): eine Geldbörse statt drei Töpfe – die Ausgabe-Seite kommt in K5.

## Q8 – Pokédex, Detail, Team Builder ↔ Arena (v3.1.7)

1. **Ein Loadout für alle Modi** (`feat-a-03`, `modes-arena-ignores-team-builder`, `product-team-loadout-ignored`): `BattlerFactory` bekommt
   `fromLoadout(stored)` (Moves, Ability, Nature, Level, Nickname); Arena/Gauntlet nutzen es, Teamgröße passend zu Elite-Teams, Herkunft sichtbar.
2. **Team Builder:** Import auch bei leerem Team (`feat-a-04`); Bestätigen/Rückgängig für destruktive Aktionen, Export-Link nicht synchron widerrufen (`feat-a-19`);
   Move-Picker mit Suche, Sortierung, Move-Info, sinnvolle Default-Moves (`feat-a-18`); Showdown-Text-Import/-Export (`feat-a-17`, Teil-Grundlage K3);
   Bewertung berücksichtigt gewählte Moves/Abilities, eine Gap-Logik (`critic-team-rating-ignores-moves`); Import-Buttons per Tastatur (`feat-a-25`).
3. **Type Lab** nutzt `rateTeam` aus `game/team/team-rating.ts` und kann den echten Roster laden (`feat-a-20`, `product-team-presets-typelab`); Tastatur-Matrix, Tab-Pattern, `aria-pressed` (`feat-a-21`).
4. **Pokédex-Zustand** (`feat-a-02`): URL ist Quelle der Wahrheit (setzen statt toggeln) → Back-Button und Palette-„Favoriten" funktionieren; Deep-Link-Filter zeigen Laden statt „keine Treffer" (`feat-a-13`); Enrichment-Fehler mit Retry (`perf-sec-19`).
5. **Gefangen-Status** als zentrales Signal (`feat-a-14`, `product-collection-unified`): `CollectionService` speist Pokédex, HUD und Palette; Fänge aus allen Modi zählen.
6. **Detail:** Stale-Response-Guard bei schnellem Prev/Next (`feat-a-05`, `tests-ci-detail-race-untested`); Fehlerzustände in Expandern/Compare/Showcase (`feat-a-06`);
   Sprite-Toggles korrekt (`feat-a-07`); Learnset nach Methode & Version-Group (`feat-a-08`, `core-18`); Evolutionsbedingungen vollständig + für Screenreader (`feat-a-09`, `core-17`);
   Prev/Next robust bei Form-IDs (`feat-a-10`, Formen selbst in K4); Maus-Drag ≠ Swipe (`critic-swipe-mouse-drag-navigates`); „Kampf"-Link übernimmt das Pokémon (`feat-a-28`).
7. **Suche:** Normalisierung (Leer-/Satzzeichen, „Mr Mime", „Tapu Koko") und eine gemeinsame Suchfunktion statt drei Kopien (`critic-name-search-normalization`).
8. **Shortcuts** nur ohne Modifier/außerhalb Eingabefeldern, abschaltbar (`feat-a-15`, `docs-18`).
9. **Profil:** korrekte Mastery-Maxima (`feat-a-22`); Achievement-Fortschritt („37/50") und Achievements für Pokédex/Team Builder/Showdown (`feat-a-24`, `product-achievement-progress`, `product-minigames-disconnected`);
   Trainer-Karten-Name passend zur Eingabe (`critic-trainer-card-name-overflow`).
10. **Performance:** kleine Sprites statt 475-px-Artwork für Thumbnails (`perf-sec-12`); keine versteckten GIFs (`perf-sec-13`); Card-Tilt per CSS-Variable statt Signale (`perf-sec-16`);
    Typ-/Generations-Index vorberechnen statt 27 Requests (`perf-sec-20`); Listenkosten begrenzen, View-Switcher beschriftet (`feat-a-26`).
11. Kleinere Kopien zentralisieren: Dex-Maximum 1025 als Konstante (`critic-dex-max-duplicated`), Seiten-Registry für Nav/Palette/Home/Shots (`critic-page-registry-duplicated`),
    Share-/Copy-Helfer (`critic-share-helpers-inconsistent`), Stat-Showdown in der Palette (`product-palette-showdown`), Home-„Was als Nächstes" ab 8 Orden (`critic-home-nextstep-gauntlet`).

## Q9 – Barrierefreiheit & i18n durchgängig (v3.1.8)

1. **i18n-Infrastruktur:** Plural über `Intl.PluralRules` (`core-15`, `a11y-i18n-05`); übersetzte Parameter (`a11y-i18n-04`); Satzvorlagen statt Fragment-Ketten (`a11y-i18n-06`);
   Zahlen/Daten via `Intl.NumberFormat`/`DateTimeFormat` (`a11y-i18n-07`); Memo-Bug nach Rekursionstiefe (`core-13`); Wörterbuch-Ladefehler → Fallback auf `en` + Timeout (`core-14`).
2. **Alle Texte durch `t`:** Toasts, Fehlertexte, `pv-state`-`text`, TS-Konstanten-Labels, Spinner/Radar/Wetter (`a11y-i18n-01`, `-02`, `feat-a-11`, `ui-core-19`).
3. **Deutsche Pokémon-Namen** aus `pokemon-species.names` anzeigen und durchsuchbar machen; Profilwerte lokalisiert („Generation III") (`feat-a-12`, `a11y-i18n-24`).
4. **Tooling:** `i18n:check` erkennt `t('…')`/`i18n.t()`-Aufrufe und Service-Strings; `i18n:scan` in CI (`core-16`, `a11y-i18n-03`, `tests-ci-i18n-check-blind-spots`, `docs-19`);
   Wörterbuch-Split korrigieren (Core-Keys nicht in der RPG-Datei, `a11y-i18n-26`).
5. **A11y-Muster:** Pokédex-Karten-Aktionen nicht hover-only, ≥44 px, nicht im Link verschachtelt, eindeutige Namen (`a11y-i18n-09`); Tab/Radio/Listbox mit Tastaturverhalten (`a11y-i18n-14`);
   `aria-pressed`/`aria-expanded` (`a11y-i18n-16`); Palette-Suchfeld korrekt benannt (`a11y-i18n-15`); `aria-label` nicht auf nackten `div`s, Tabellen/Brackets für Screenreader (`a11y-i18n-18`);
   Touch-Ziele ≥44 px (`a11y-i18n-20`); Hover-only-Hinweise (`a11y-i18n-13`); unbeschriftete Inputs (`a11y-i18n-25`); Who's-That im Landscape (`a11y-i18n-21`); Save-Import per Tastatur (`a11y-i18n-10`).
6. **Haptik-Schalter ehrlich** bei Reduced Motion (`core-22`).

**Tests:** axe-core in `e2e-flows` für alle Routen (en + de) (`a11y-i18n-23`).

## Q10 – Tests, CI & Tooling (v3.1.9)

1. **Deploy:** eine Concurrency-Gruppe für Pages, nur ein Deploy-Branch oder sequenziell (`tests-ci-dual-branch-deploy-race`); getestet wird der ausgelieferte
   `/pokeverse-arena/`-Build (`tests-ci-deployed-build-untested`); zweiter Build nicht auf PRs.
2. **Lighthouse als echtes Gate** über mehrere Routen, mit SW, Perf ≥ 0.9 als Fehler (`tests-ci-lighthouse-not-a-gate`, `perf-sec-21`, `docs-12`).
3. **Rechte & Hygiene:** `pages:write`/`id-token:write` nur im Deploy-Job, Lighthouse-CLI gepinnt (`tests-ci-workflow-permissions`); e2e mit Timeouts, Screenshots bei Fehler, Playwright-Cache (`tests-ci-e2e-job-hygiene`).
4. **e2e-Abdeckung:** fehlende Routen, deutscher Durchlauf, mehr Flows (Team-Import, Palette-Filter, Spire-Resume, Backup-Roundtrip), keine geschluckten Fehler (`tests-ci-e2e-flows-overclaim`, `tests-ci-e2e-route-and-flow-coverage`, `tests-ci-offline-e2e-weak`).
5. **Vitest-Setup-Datei** für Cleanup/Stubs (`tests-ci-no-global-test-setup`); gemeinsame Battler-Fixtures, `golden-fixtures.ts` aus `src/` raus (`tests-ci-duplicated-fixtures`).
6. Specs: Showcase in Coverage aufnehmen (`tests-ci-showcase-excluded`), PokeApiClient-Timeout/404-Ablauf (`tests-ci-pokeapi-client-branches`), Daily-Mitternacht mit Fake-Timern (`tests-ci-daily-midnight`).
7. **Lint/Format:** `switch-exhaustiveness-check`, Vitest-ESLint-Plugin (`tests-ci-eslint-exhaustiveness`); Prettier auch für HTML/Configs/Workflows (`tests-ci-prettier-scope`).
8. Coverage-Schwellen auf Messwert −1 (Ratchet) und Report als Artefakt (`tests-ci-coverage-ratchet`); Versions-Sync-Check `package.json` ↔ `version.ts` (`core-25`, `docs-10`).
9. Dependabot auf `develop`, three + @types/three gruppiert (`tests-ci-dependabot-config`); Node-Version in `package.json#engines` + `.nvmrc` (`tests-ci-scripts-docs-drift`).

## Q11 – Dokumentation (v3.1.10)

1. README auf Ist-Stand: keine nicht existierenden Features, Odyssey einmal, keine fest verdrahteten Zahlen (`docs-02`, `docs-03`).
2. `tech-decisions.md` (PixiJS-Rolle, Fallbacks) und `architecture.md` (`appStore` in `game/**`, OverlayService, CollectionService, Loadout) aktualisieren (`docs-04`, `docs-17`).
3. Neu: `docs/storage.md` – Registry aller Speicher-Keys, Envelope-Versionen, Backup-Format 2 (`docs-08`); `CONTRIBUTING.md`, Lizenz, Toolchain (`docs-09`);
   Tastenkürzel-Referenz (`docs-18`); Credits/Lizenz für DiceBear (`docs-05`).
4. `acceptance.md`, `pwa.md`, `i18n.md`, `features/README.md` auf das tatsächlich Geprüfte korrigieren (`docs-11`, `docs-13`, `docs-14`, `docs-19`).
5. Roadmap-Tabelle reparieren, Backlog-Abschnitt (die „Könnte"-Ideen) (`docs-15`); veraltete Kommentare/verwaiste Übersetzungen (`docs-16`).

---

## K1 – Spielgefühl (v3.2.0)

1. **Impact Grammar** *(Muss)*: pure `impactWeight(dealt, maxHp, crit, eff)` in `features/battle/battle-view.ts`; Default-`onImpact` in `BattlePresenterBase`
   (bereits awaited, `battle-presenter.ts:241`): Hit-Stop `wait(40–120 ms × Gewicht)` skaliert mit Tempo, Richtungs-Kick per CSS-Variable,
   Ghost-HP-Balken, „Gefahr"-Vignette + gedrosselter Herzschlag < 25 % HP, KO-Freeze/Flash; `HapticsService.pulse(weight)`.
   Gilt automatisch für Quick Battle und `tournament-match` (Arena/Turniere/Spire/Odyssey). Reduced Motion: nur statischer Ghost-Marker.
2. **Type Voice:** je Typ kurzer Synth-Sound + Vibrationsmuster (`sfx.service.ts`-Primitive, `battle-fx.ts` `STYLE`-Tabelle, `pendingType`); super effektiv = doppelter Puls, immun = dumpfer Ton.
3. **Rang-Zeremonie & Toast-Queue:** Rang-Aufstieg (`RANK_TIERS`/`rankFor` in `core/models/profile.ts`) mit kurzer, überspringbarer Zeremonie; Achievement-Toasts in Warteschlange; persistiertes `rank:seen`.
4. **Play of the Battle:** Turn-Journal im Presenter, pure `pickHighlight()` (größter Swing, Comeback < 20 %, Clutch-Crit), Filmstreifen + Halbtempo-Replay im Ergebnis-Panel.

## K2 – Kampftiefe (v3.3.0)

1. **Boss-Phasen mit Ansage** *(Muss)*: optionales `script?: BossScript` auf `Battler` (Phasen mit `hpBelow` → Wetter/Terrain/Ability-Tausch/Bollwerk/Hazard/`queueIntent`);
   Auswertung in `TeamBattle` nach Schaden; `chooseAction` respektiert die angesagte Absicht; neue Events `phase`/`intent`, Banner + Intent-Chip.
   Skripte für 18 Gym-Asse, Top 4, Champion, 8 Odyssey-Wächter; Spire-Bosse mit geseedeten generischen Skripten. Ohne Skript = strikt No-op (Golden Master unverändert).
2. **Pakte:** freiwillige Handicaps auf dem VS-Screen (z. B. „Dünnes Eis" = Start-HP über vorhandenes `startHpA`, „Kristall erloschen" = kein Tera) gegen Belohnungs-Multiplikator und 4. Stern pro Gym.
3. **Omen:** ~8 geseedete Kampf-Mutatoren als Vorhersage vor dem Kampf; `omens?: OmenId[]` in `BattleRules` (`rules.ts`), Registry `game/engine/omens.ts` mit deklarativen Hooks.

## K3 – Teilen ohne Server (v3.4.0)

1. **Team-Sigillen** *(Muss)*: kompakter Team-Codec (`game/team/sigil.ts`, versioniert, Prüfsumme) → Link (Hash-Routing, Payload bleibt lokal), QR, deterministisches Wappen,
   Teilen-Karte (Canvas/Web Share). Eingangsvorschau „Übernehmen / In freie Slots / Herausfordern", überschreibt nie den eigenen Roster. Showdown-Textformat (aus Q8) als zweiter Codec.
2. **Showdown-Gauntlet-Links:** pures `roundAt(seed, n)` statt `Math.random` (`showdown.ts:261`), Freundes-Geistmarker „Lena fiel hier", täglicher Gauntlet.
3. **Pass-and-Play (Stufe 1):** zwei Spieler an einem Gerät, geseedeter Snake-Draft, Sichtschutz zwischen Zügen; `TeamBattle.takeTurn(a, b)` nimmt schon zwei Aktionen.

## K4 – Pokédex-Tiefe (v3.5.0)

1. **Formen-Labor** *(Muss)*: Filter `id <= 10000` (`pokedex.service.ts:132`) aufheben für Varietäten; Varietäten-Loader im Detail-Service; Diff (Stats, Typen, Abilities) mit Radar-Morph; Megas/Regionalformen/Gigantamax im Pokédex filterbar.
2. **Damage Lens:** `game/calc/damage-lens.ts` auf `computeMoveDamage` mit 16 Rolls (aus Q4.13), Crit-Geisterbalken, „62 % OHKO", Zustand im teilbaren Hash.
3. **Squad Doctor:** Team-Builder-Bewertung erklärt Schwächen, schlägt 3 Ersatz-Pokémon (Rating-Delta) und Coverage-Moves aus dem echten Movepool vor.
4. **Typen-Meisterschaft:** Lern-Tab im Type Lab (Leitner-Boxen, persönliche Heatmap über die 18×18-Matrix, nicht nur farbcodiert).
5. **Geschwärzte Einträge:** Rate-Spiel aus dem Pokédex-Text mit Hinweis-Leiter (Gattung, Typen, Ruf, Silhouette), tägliche geseedete Ausgabe, deutsch im deutschen UI.

## K5 – Meta-Fortschritt (v3.6.0)

1. **Forschungssterne + Meisterschaft:** 5 Sterne pro Art aus natürlichen Aktionen (ansehen, Ruf, Shiny, Fang, Fusion, Kämpfe) → Siegel, Titel, „Professor-Notiz".
2. **Trainer-Ledger:** jeder Kampf als kompakte Zeile (Modus, Seed, Teams, Züge); Profil-Tab mit Spieltage-Heatmap, Nemesis, Partner, Typ-Mix, Monatsrückblick-Karte (`product-battle-stats-ledger`).
3. **Lernender Rivale:** studiert meistgenutzte Typen/Lead, kontert ein Mitglied, taucht als optionaler Spire-Knoten/Odyssey-Hinterhalt auf; `RivalState` v2 per Migration in `loadRival`.
4. **Revenant:** verlorener Spire-/Odyssey-Run kehrt als verdunkeltes Echo zurück; Sieg holt ein Mitglied + Relikt zurück (`parseRunCore`, `applyRelicsToTeam`, `fusionHueShift`).
5. **Streak-Sternbild:** jeder Daily-Sieg = typfarbener Stern; gerissene Serie wird als benanntes Sternbild archiviert; Tages-Postkarte exportierbar.
6. **Münz-Senke:** Trainer-Shop für Kosmetik (Kartenrahmen, Kampf-Hintergründe, Avatar-Paletten) und Pakt-/Omen-Freischaltungen – keine Pay-to-win-Werte.

## K6 – Plattform (v3.7.0)

1. **Comfort Console:** eine Einstellungsseite mit Presets (Pendeln / Couch / Ruhig) und Live-Vorschau; `PreferencesService` (Motion, FX-Qualität, Tempo, Textgröße, Kontrast, Typ-Muster, Data Saver)
   ersetzt verstreute Keys (`pv:battle:speed`, SFX, Haptik, Hero-Flag); adaptive Qualitätsstufe (`product-settings-scattered`).
2. **Save-Kapseln:** benannte Snapshots („Vor Top 4"), regelbasiertes Zusammenführen zwischen Geräten per Datei – baut auf Backup v2 (Q1) auf.
3. **Update-Herold:** „Was ist neu"-Reel nach Updates; Update wartet auf sicheren Moment (`BusyService` während Kampf/Run) – baut auf dem Update-Flow (Q2) auf.
4. **First Sparring:** spielbares Onboarding – geskripteter 3-Züge-Kampf auf der echten Engine mit Coach-Markern; ersetzt den „direkt in die Arena"-Einstieg (`product-onboarding`).
5. **Shared-Element-Übergänge:** Artwork fliegt von Pokédex-Karte ins Detail (`withViewTransitions` ist aktiv; bekannte `InvalidStateError`-Race beachten), Swipe-Richtung = Slide-Richtung.

**Backlog (Könnte, nicht eingeplant):** Momentum-Seil, Replay-Reels mit „Was wäre wenn", Challenge-Schmiede, Same Cup, Ghost Trails, Pocket Buddy, Maskottchen-Leerzustände,
Dawn Bell, Share Portal, Palette-Verben, Evolutions-Zeitmaschine, Beute-Tausch, Circuit Seasons, Dex-Brücken, Stat-Sternbild, Stat Song, Echo-Trainer, Field Kits, Two-Phone-Duell.
Kommt nach Q11 in die Roadmap.

---

## Kritische Dateien (Auswahl)

- Persistenz: `core/storage/{envelope-store,save.service,backup,migrations}.ts`, `core/cache/cache.service.ts`, `features/team-builder/team-builder.service.ts`
- PWA: `public/sw.js`, `tools/postbuild.mjs`, `core/update/chunk-error.ts`, `src/main.ts`, `public/manifest.webmanifest`
- Shell/UI: `src/styles/theme.scss`, `src/app/app.{ts,html,scss}`, `core/ui/{modal,toast,bottom-nav,status-badge,move-button,type-badge,format}`
- Engine: `game/engine/{battle-core,team-battle,damage,status,hazards,ai,move-convert,items,abilities,rules}.ts`, `core/battle/battler-factory.ts`, `golden-master.spec.ts`
- Battle-UI: `features/battle/{battle-presenter,battle,battle-view}.ts`, `features/battle/pixi/battle-fx.ts`, `features/tournaments/tournament-match/*`
- Modi: `game/tournament/{league,history,modes}.ts`, `features/tournaments/*.service.ts`, `features/{arena,spire,odyssey,world,contest,showdown,fusion}/*.service.ts`, `features/battle/daily.service.ts`
- i18n: `core/i18n/{i18n.service,translate.pipe,de.*}.ts`, `tools/i18n-{check,scan}.mjs`
- CI: `.github/workflows/deploy.yml`, `lighthouserc.json`, `.github/dependabot.yml`, `angular.json`, `eslint.config.js`, `tools/{e2e-flows,e2e-offline,accept,serve-dist}.mjs`

## Wiederverwenden statt neu bauen

`parseRunCore` (`game/run/run-snapshot.ts`) als Muster für Guards · `SeededRng` (`core/utils/rng.ts`) für alles Zufällige · `pvModal` für Dialoge ·
`rateTeam` (`game/team/team-rating.ts`) als einzige Team-Bewertung · `effectivenessRuled` (`game/engine/rules.ts`) überall statt plain Chart ·
`BattlePresenterBase`-Hooks (`onImpact`, `onEnd`, `wait`) für UI-Effekte · `computeMoveDamage` (`damage.ts`) für die Damage Lens ·
`withHashLocation` für teilbare Links · `diffUnlocked` (`achievement-diff.ts`) als Muster für Rang-Diff · `EnvelopeStore`-Migrationsleiter für jedes neue Format.

## Verifikation

**Pro Phase:** `npm run verify` (typecheck, lint, format, i18n, Tests + Coverage, Build) grün; `npm run build && npm run accept`
(Routen × 7 Viewports, Offline-Start, RPG-Happy-Path als Regression); Changelog-Eintrag; Versionsbump.

**Phasenspezifisch:**
- Q1: Roster speichern → offline + abgelaufenen Cache simulieren → neu laden → Roster vollständig; manipuliertes Backup importieren → App startet, Daten verworfen mit Hinweis; Backup v1 → v2 Roundtrip; zwei Tabs parallel.
- Q2: frischer Besuch → offline → jede Route inkl. Deutsch erreichbar; neuer Build ausrollen → Update-Toast, kein Chunk-Fehler im offenen Tab.
- Q3: UI-Shots vorher/nachher (Move-Button, Pokédex-Sticky, Modals nicht mehr transparent); Ctrl+K über offenem Modal; Resize über 768 px mit offenem Sheet.
- Q4/Q5: Engine-Specs je Mechanik; Golden Master bewusst neu (Diff begründet); Replay gleicher Seed ⇒ gleiches Ergebnis für Battle und TeamBattle.
- Q6: Kampf verlassen mitten in der Animation → keine Sounds/Timer mehr (Spec + manuell); Skip und 3× Tempo.
- Q7: Liga mit Inverse-Regel spielen; Finale verlieren → Platz 2; Reload mitten im Spire-Kampf → kein Gratis-Retry.
- Q8: Back-Button im Pokédex behält Filter; Arena nutzt gesetzte Moves/Nature; schnelles Prev/Next zeigt das richtige Pokémon.
- Q9: axe ohne Verstöße auf allen Routen (en/de); `i18n:check` findet absichtlich eingefügten TS-String.
- Q10: CI-Lauf auf PR (kein Deploy) und auf `develop` (Deploy nach e2e + Lighthouse).
- K-Phasen: pure Logik mit Specs (Codec-Roundtrip, `impactWeight`, `pickHighlight`, Boss-Skript-Trigger, Leitner, Damage-Lens-Rolls gegen bekannte Werte);
  Golden Master unverändert, solange kein Skript/Omen aktiv ist; manuelle Abnahme im Browser (Mobile + Desktop, Reduced Motion).
