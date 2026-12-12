// Atlas Energy Core (v180): laedt Three.js als ES-Modul aus einer eigenen, mitgelieferten
// Datei (kein CDN - gleicher Ursprung, kein Netzwerk-Risiko, in sw.js separat cachebar).
// Erfolg/Fehlschlag landet in window.__EC3D_STATE, das der Haupt-Code (unten, kein Modul)
// pollt, da moderne Three.js-Builds kein globales <script>-taugliches Bundle mehr liefern.
// Seit v188: zusaetzlich die Postprocessing-Module fuer echtes Bloom (UnrealBloomPass) -
// ebenfalls lokal mitgeliefert (jsm/-Ordner, keine CDN-Abhaengigkeit).
// Seit v190: KEINE Import-Map mehr (type=importmap-Tag entfernt) - die jsm/-Dateien
// importieren "three" per direktem relativem Pfad (../../three.module.min.js).
// Seit v191 (Fix): Dieser Lade-Code steht jetzt in einer EIGENEN Datei statt als INLINE
// <script type="module"> in index.html. Grund: Auf der claude.ai-Artefakt-Vorschau (Domain
// claudeusercontent.com) schlugen die import()-Aufrufe mit "Failed to fetch dynamically
// imported module: https://www.claudeusercontent.com/three.module.min.js" fehl - die blanke
// Root-Domain statt des echten Dateipfads. Vermutliche Ursache: Bei einem INLINE-Modul-Skript
// loest der Browser relative import()-Pfade gegen die Basis-URL des DOKUMENTS auf: wenn das
// Artefakt-Hosting das Dokument so ausliefert, dass document.baseURI nicht dem tatsaechlichen
// Dateipfad entspricht, zeigt "./three.module.min.js" ins Leere. Ein EXTERNES Modul-Skript
// (<script type="module" src="...">) nutzt dagegen den normalen Ressourcen-Abruf des Browsers,
// um ueberhaupt erst geladen zu werden - denselben Mechanismus, ueber den auch Bilder, Icons
// und die manifest.json im Artefakt bereits korrekt ausgeliefert werden. Relative Importe
// INNERHALB dieser Datei loesen dann korrekt gegen die tatsaechliche URL dieser Datei auf.
Promise.all([
 import("./three.module.min.js"),
 import("./jsm/postprocessing/EffectComposer.js"),
 import("./jsm/postprocessing/RenderPass.js"),
 import("./jsm/postprocessing/UnrealBloomPass.js"),
 import("./jsm/postprocessing/OutputPass.js")
]).then(function(mods){
 // HEUTE 2.0 (v202->v203): mods[0] ist ein ES-Modul-Namespace-Objekt - per Sprachdefinition
 // NICHT erweiterbar (keine neuen Eigenschaften zuweisbar), unabhaengig vom Bundler. Die vorherige
 // Version (window.THREE direkt auf mods[0] gesetzt, danach EffectComposer als neue Eigenschaft
 // ergaenzt) hat deshalb bei JEDEM Aufruf eine
 // TypeError geworfen ("Attempted to assign to readonly property" in Safari/WebKit) - dadurch ist
 // __EC3D_STATE seit v188 (Einfuehrung der Postprocessing-Module) nie "ready" geworden und die App
 // ist unbemerkt immer auf die flache CSS-Notloesung zurueckgefallen (die als gekippte 2D-Flaeche
 // unter Perspektive genau wie eine Ellipse/ein Kristall aussieht - exakt das gemeldete Symptom).
 // Fix: ein NEUES, gewoehnliches Objekt bauen statt das Namespace-Objekt selbst zu beschreiben.
 window.THREE=Object.assign({},mods[0],{
  EffectComposer:mods[1].EffectComposer,
  RenderPass:mods[2].RenderPass,
  UnrealBloomPass:mods[3].UnrealBloomPass,
  OutputPass:mods[4].OutputPass
 });
 window.__EC3D_STATE="ready";
}).catch(function(err){
 window.__EC3D_STATE="failed";
 window.__EC3D_FAILMSG=(err&&err.message)?String(err.message):String(err);
});
