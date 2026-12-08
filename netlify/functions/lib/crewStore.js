// Duenner Wrapper um Netlify Blobs: Speichert, welche Geraete (deviceId) sich
// gegenseitig als "Crew" verbunden haben, UND pro Verbindung, was man selbst
// freigibt (gleiches Muster wie tokenStore.js fuer die Wearable-Tokens).
//
// Gespeicherte Form je deviceId im Store "crew":
// { code: "AB3F9K", peers: [
//     { deviceId: "<deviceId2>", pairedAt: 169..., share: { status:false, bestwerte:false, belastung:false } }
// ] }
//
// WICHTIG: "share" steht auf MEINEM eigenen Eintrag und beschreibt, was ICH
// dieser Person zeige - nicht umgekehrt. Jede Seite steuert ihre eigene
// Freigabe unabhaengig (bewusst nicht symmetrisch: du kannst deinem Trainer
// mehr zeigen als einem Trainingspartner, ohne dass das automatisch auch
// andersrum gilt). Alle drei Kategorien starten auf false (Opt-in, nichts
// wird automatisch geteilt).
//
// Zusaetzlich traegt jeder Datensatz optional ein "snapshot"-Feld - der
// eigene, aktuelle Trainingsstand des Geraets (von diesem selbst per
// pushSnapshot() geschickt): { name, status, bestwerte, belastung, updatedAt }.
// Das Filtern nach Freigabe passiert erst beim LESEN (getPeerData), nie beim
// Schreiben - ein Snapshot wird also ungefiltert gespeichert, aber nur
// gefiltert an andere herausgegeben.

const { getStore } = require("@netlify/blobs");

function store() {
  return getStore("crew");
}

function codeIndex() {
  return getStore("crew-code-index");
}

function defaultShare() {
  return { status: false, bestwerte: false, belastung: false };
}

// Alte Form (peers als reine deviceId-Strings, aus v169) wird beim Lesen
// stillschweigend in die neue Objekt-Form ueberfuehrt, statt einen Migrations-
// Schritt zu brauchen.
function normalizeRecord(rec) {
  if (!rec) return { code: null, peers: [] };
  rec.peers = (rec.peers || []).map((p) =>
    typeof p === "string" ? { deviceId: p, pairedAt: null, share: defaultShare() } : { share: defaultShare(), ...p }
  );
  return rec;
}

async function getCrewRecord(deviceId) {
  const raw = await store().get(deviceId, { type: "json" });
  return normalizeRecord(raw);
}

// Vermeidet leicht verwechselbare Zeichen (0/O, 1/I/L), da der Code von Hand
// weitergegeben/abgetippt wird.
function randomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

async function getOrCreateCode(deviceId) {
  const rec = await getCrewRecord(deviceId);
  if (rec.code) return rec.code;
  for (let i = 0; i < 5; i++) {
    const candidate = randomCode();
    const existingOwner = await codeIndex().get(candidate);
    if (!existingOwner) {
      rec.code = candidate;
      await store().setJSON(deviceId, rec);
      await codeIndex().set(candidate, deviceId);
      return candidate;
    }
  }
  throw new Error("Konnte keinen freien Crew-Code erzeugen");
}

async function pair(deviceId, code) {
  const ownerDeviceId = await codeIndex().get(code);
  if (!ownerDeviceId) return { ok: false, reason: "code_not_found" };
  if (ownerDeviceId === deviceId) return { ok: false, reason: "self" };
  const mine = await getCrewRecord(deviceId);
  const theirs = await getCrewRecord(ownerDeviceId);
  const now = Date.now();
  if (!mine.peers.some((p) => p.deviceId === ownerDeviceId)) {
    mine.peers.push({ deviceId: ownerDeviceId, pairedAt: now, share: defaultShare() });
  }
  if (!theirs.peers.some((p) => p.deviceId === deviceId)) {
    theirs.peers.push({ deviceId, pairedAt: now, share: defaultShare() });
  }
  await store().setJSON(deviceId, mine);
  await store().setJSON(ownerDeviceId, theirs);
  return { ok: true, peerDeviceId: ownerDeviceId, peers: mine.peers };
}

async function unpair(deviceId, peerDeviceId) {
  const mine = await getCrewRecord(deviceId);
  const theirs = await getCrewRecord(peerDeviceId);
  mine.peers = mine.peers.filter((p) => p.deviceId !== peerDeviceId);
  theirs.peers = theirs.peers.filter((p) => p.deviceId !== deviceId);
  await store().setJSON(deviceId, mine);
  await store().setJSON(peerDeviceId, theirs);
  return { ok: true, peers: mine.peers };
}

// Setzt, was "deviceId" der Person "peerDeviceId" zeigt - wirkt sich nur auf
// den eigenen Eintrag aus, nie auf den der anderen Seite.
async function setShare(deviceId, peerDeviceId, share) {
  const mine = await getCrewRecord(deviceId);
  const entry = mine.peers.find((p) => p.deviceId === peerDeviceId);
  if (!entry) return { ok: false, reason: "not_paired" };
  entry.share = {
    status: !!share.status,
    bestwerte: !!share.bestwerte,
    belastung: !!share.belastung,
  };
  await store().setJSON(deviceId, mine);
  return { ok: true, peers: mine.peers };
}

// Speichert den eigenen, ungefilterten Trainingsstand. Wird bei jedem
// Oeffnen des Crew-Tabs ueberschrieben (kein Verlauf, nur der aktuelle Stand) -
// Filterung nach Freigabe passiert erst beim Abruf durch eine andere Person.
async function pushSnapshot(deviceId, snapshot) {
  const rec = await getCrewRecord(deviceId);
  rec.snapshot = {
    name: typeof snapshot.name === "string" ? snapshot.name.slice(0, 60) : "",
    status: snapshot.status || null,
    bestwerte: snapshot.bestwerte || null,
    belastung: snapshot.belastung || null,
    updatedAt: Date.now(),
  };
  await store().setJSON(deviceId, rec);
  return { ok: true };
}

// Liefert, was "peerDeviceId" der Person "deviceId" zeigt - geprueft anhand
// von PEER_DEVICE_ID'S EIGENEM Freigabe-Eintrag fuer deviceId (nicht
// umgekehrt). Der Name ist nie gegated (ohne ihn ist eine Verbindung in der
// Liste nicht benutzbar; beide Seiten kennen sich bereits durch den
// Pairing-Code-Austausch).
//
// Traegt seit dem Trainingsplan-Zuweisungssystem (symmetrisch ueber Crew,
// keine Rollen) zusaetzlich zwei ungegatete Felder, weil eine Zuweisung
// selbst schon eine bewusste, adressierte Handlung ist (kein "share"-Opt-in
// noetig, genau wie bei pair()):
//  - "assignment": was peerDeviceId MIR (deviceId) zugewiesen hat
//    (liegt in theirs.assignmentsOut[deviceId])
//  - "ack": ob peerDeviceId meine (deviceId's) letzte Zuweisung AN SIE
//    angenommen hat (liegt in theirs.assignmentAcks[deviceId])
async function getPeerData(deviceId, peerDeviceId) {
  const theirs = await getCrewRecord(peerDeviceId);
  const entry = theirs.peers.find((p) => p.deviceId === deviceId);
  if (!entry) return { ok: false, reason: "not_paired" };
  const snap = theirs.snapshot || null;
  const out = { ok: true, name: snap ? snap.name : "", updatedAt: snap ? snap.updatedAt : null };
  const share = entry.share || {};
  if (share.status) out.status = snap ? snap.status : null;
  if (share.bestwerte) out.bestwerte = snap ? snap.bestwerte : null;
  if (share.belastung) out.belastung = snap ? snap.belastung : null;
  out.assignment = (theirs.assignmentsOut && theirs.assignmentsOut[deviceId]) || null;
  out.ack = (theirs.assignmentAcks && theirs.assignmentAcks[deviceId]) || null;
  return out;
}

// Weist "peerDeviceId" einen Trainingsplan (sport+bereich) zu - liegt auf dem
// EIGENEN Datensatz des Absenders, adressiert an die Zielperson (genau wie
// "share"). Genau ein aktiver Eintrag pro Zielperson, wird bei erneutem
// Zuweisen ueberschrieben - keine Warteschlange/Historie, passend zum Rest
// des Zuweisungssystems (symmetrisch, keine Rollen, bewusst schlank).
async function assignPlan(deviceId, peerDeviceId, sport, bereich) {
  const mine = await getCrewRecord(deviceId);
  if (!mine.peers.some((p) => p.deviceId === peerDeviceId)) return { ok: false, reason: "not_paired" };
  mine.assignmentsOut = mine.assignmentsOut || {};
  mine.assignmentsOut[peerDeviceId] = { sport, bereich, createdAt: Date.now() };
  await store().setJSON(deviceId, mine);
  return { ok: true, assignmentsOut: mine.assignmentsOut };
}

// Bestaetigt (auf dem EIGENEN Datensatz der annehmenden Person, adressiert an
// die urspruengliche absendende Person), dass eine Zuweisung uebernommen
// wurde - keine Rueckfrage/Workflow auf Serverseite, nur ein Zeitstempel,
// den die absendende Person beim naechsten peerData-Abruf sieht.
async function ackAssignment(deviceId, peerDeviceId, sport, bereich) {
  const mine = await getCrewRecord(deviceId);
  if (!mine.peers.some((p) => p.deviceId === peerDeviceId)) return { ok: false, reason: "not_paired" };
  mine.assignmentAcks = mine.assignmentAcks || {};
  mine.assignmentAcks[peerDeviceId] = { sport, bereich, acceptedAt: Date.now() };
  await store().setJSON(deviceId, mine);
  return { ok: true };
}

module.exports = { getCrewRecord, getOrCreateCode, pair, unpair, setShare, pushSnapshot, getPeerData, assignPlan, ackAssignment };
