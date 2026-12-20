# Ascevo – Projektkontext für Claude

Ascevo ist eine deutschsprachige Boxen-/Trainings-App. Dieses Repo ist ein **Single-File-Prototyp**:
die gesamte App (HTML/CSS/JS) lebt in **einer** Datei, `index.html`. Es gibt kein Build-System,
keine Module, kein Framework – Vanilla JS, global eingebunden.

## Dateien & Deploy

- **`index.html`** – die einzige Quelle der Wahrheit. Alles (Markup, CSS, JS) steht inline in dieser
  einen Datei.
- **`p.html`** – lokale 1:1-Kopie von `index.html`, nur zur Bequemlichkeit beim lokalen Testen.
  **Niemals `git add`en.** Nach jeder Änderung an `index.html` per `cp index.html p.html`
  synchron halten, aber nicht tracken.
- **`sw.js`** – Service Worker. Bei jedem Release die Cache-Version
  (`var CACHE="ascevo-vNNN"`) um eins hochzählen, sonst bekommen Nutzer alte gecachte Assets.
- **Deploy:** `git push` auf `origin/main` → Netlify deployt automatisch
  (`https://lighthearted-puffpuff-690338.netlify.app`).
- **Claude-Artifact:** Es existiert zusätzlich ein öffentliches Claude-Artifact
  (Slug `256841a6-db87-450e-a388-010a5a77c4d0`), das bei jedem Release, das `index.html`/`sw.js`
  verändert, über `publish_files` erneut veröffentlicht werden muss (`shared_live:"public"`,
  `artifact_title` = aktueller Titel, `title` = neuer Titel z. B. "Ascevo – Prototyp vNNN").
  Die "eigenen Dateien" des Artifacts sind **nur** die statischen Assets (`index.html`, `sw.js`,
  `manifest.json`, Icons, `three.module.min.js`, `ec3d-loader.js`, `netlify.toml`, der komplette
  `jsm/`-Ordner) – **nicht** `netlify/functions/*` oder `package.json`.

## Architektur-Fallstricke (wichtig, bevor man etwas ändert)

- **`render()` ersetzt bei jeder Zustandsänderung den kompletten `#app`-Inhalt.** Das heißt: reine
  CSS-Transitions animieren nie von selbst, weil es kein persistierendes DOM-Element gibt, von dem
  aus übergegangen werden könnte. Etablierter Trick: **doppeltes `requestAnimationFrame`** – erst
  mit dem alten Wert rendern, zwei rAF-Ticks später per `.style` den neuen Zielwert setzen (siehe
  `obBarFill`/`obLastPct` für den Onboarding-Balken, `ringLastOff` für `progressRing()`).
- **Doppelte `function`/`var`-Deklarationen desselben Namens im selben Scope werfen in JS keinen
  Fehler** – die spätere im Quelltext gewinnt stillschweigend. Das hat bereits zwei echte Bugs
  verursacht (`starGlyph()`-Kollision, `CD`-Kollision, siehe Git-Historie v255). Bei
  größeren Audits lohnt ein Scan auf `^(var|function) NAME` am Zeilenanfang.
- **Die Zeilennummer des Haupt-`<script>`-Tags verschiebt sich** bei jeder CSS/HTML-Änderung davor.
  Für Syntax-Checks (`new Function(code)`) immer frisch per `grep -n "^<script>"` suchen, nie eine
  Zeilennummer hardcoden.
- `localStorage`-Key des App-Zustands: `"ascevo_state"`. Persistenz über `save()`.

## Tests

Es gibt keine Tests im Repo selbst (kein `package.json`-Testziel). Die etablierte Konvention in
Claude-Sessions: Node-Testdateien unter `/tmp/test_*.js`, die über `/tmp/test_harness.js`
(`freshApp()` liefert eine isolierte App-Instanz per `eval()` des extrahierten Inline-Scripts) eine
isolierte App-Instanz bekommen. `Runner(name).check(label,cond)` + `.report()` gibt eine Zeile JSON
`{"suite":...,"passed":N,"failed":N,"fails":[...]}`. Diese Dateien sind **flüchtig** (nicht
versioniert) – bei Bedarf in einer neuen Session aus dem Kontext/Continuation-Doc rekonstruieren,
oder neu schreiben.

## Wie mit mir (Claude) an diesem Projekt gearbeitet wird

- **Immer auf Deutsch antworten.** Nutzer wird geduzt, nie "Sie"/"ihr".
- **Echter Sparringspartner, kein Ja-Sager:** Vor dem Umsetzen nicht-trivialer, mehrdeutiger oder
  widersprüchlicher Entscheidungen eine unabhängige "Andere Einschätzung" geben, explizit markiert
  – außer die bessere Lösung ist eindeutig ohne echten Trade-off, dann direkt sagen.
  **Der Plan ändert sich nie von selbst.**
- **Verstanden-Check:** Vor dem Umsetzen eines nicht-trivialen Auftrags kurz das eigene Verständnis
  zurückspiegeln.
- Nach jeder substanziellen Änderung: Tests laufen lassen, Syntax prüfen, dann erst committen/pushen.
- Commit-Footer (Format, nicht wortwörtlich fix – die Session-URL ändert sich je Session):
  ```
  Co-Authored-By: Claude <Modellname> <noreply@anthropic.com>
  Claude-Session: <aktuelle Session-URL, falls vom System vorgegeben>
  ```
- Es existiert zusätzlich ein separates, sehr ausführliches **Fortsetzungs-Dokument**
  (`Ascevo_Fortsetzungs-Code.txt`), das als Chat-Übergabe-Dokument zwischen Claude-Gesprächen dient
  (nicht Teil dieses Repos, sondern vom Nutzer außerhalb verwaltet). Diese `CLAUDE.md` ersetzt das
  nicht – sie ist die kompakte, technische Projekt-Referenz für eine Claude-Code-Session; das
  Fortsetzungsdokument ist das ausführliche Änderungs-/Entscheidungsprotokoll.
