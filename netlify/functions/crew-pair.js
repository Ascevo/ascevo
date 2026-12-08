// POST /.netlify/functions/crew-pair
// Body: { deviceId, action, code?, peerDeviceId?, share?, snapshot?, sport?, bereich? }
// actions: "generate" | "pair" | "unpair" | "status" | "setShare" | "pushSnapshot" | "peerData" | "assign" | "ack"
//
// Server-seitiger Teil des Crew-Ausbaus (technisches Fundament, siehe
// Fortsetzungs-Code.txt, "PUNKT 4"): zwei echte Geraete koennen sich ueber
// einen kurzen Code gegenseitig verbinden, jede Seite steuert PRO VERBINDUNG
// einzeln, welche Kategorien (Status, Bestwerte, Belastungsverlauf) sie der
// anderen Person zeigt (action "setShare", alles startet auf false), und
// jedes Geraet kann seinen eigenen, aktuellen Trainingsstand hochladen
// (action "pushSnapshot") bzw. den fuer es freigegebenen Ausschnitt einer
// verbundenen Person abrufen (action "peerData" - die Filterung nach
// Freigabe passiert serverseitig anhand DEREN Einstellung, nie clientseitig).
//
// Trainingsplan-Zuweisungssystem (symmetrisch ueber Crew, keine Rollen -
// Bibliothek-Redesign Schritt B): "assign" weist einer verbundenen Person
// einen Sportart+Bereich-Plan zu (genau ein aktiver Eintrag pro Zielperson,
// ungegatet - eine Zuweisung ist selbst schon eine bewusste Handlung), "ack"
// bestaetigt auf der annehmenden Seite, dass eine erhaltene Zuweisung
// uebernommen wurde. Beides wird ueber "peerData" ausgeliefert (kein neuer
// Poll-Mechanismus noetig), "status" liefert zusaetzlich die eigenen
// ausgehenden Zuweisungen, damit der Absender seinen Annahme-Status sieht.

const { getOrCreateCode, pair, unpair, getCrewRecord, setShare, pushSnapshot, getPeerData, assignPlan, ackAssignment } = require("./lib/crewStore");

function json(statusCode, body) {
  return { statusCode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Nur POST erlaubt" });
  }
  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Ungueltiger JSON-Body" });
  }
  const { deviceId, action } = payload;
  if (!deviceId) {
    return json(400, { error: "deviceId ist erforderlich" });
  }

  if (action === "generate") {
    const code = await getOrCreateCode(deviceId);
    const rec = await getCrewRecord(deviceId);
    return json(200, { ok: true, code, peers: rec.peers });
  }

  if (action === "status") {
    const rec = await getCrewRecord(deviceId);
    return json(200, { ok: true, code: rec.code, peers: rec.peers, assignmentsOut: rec.assignmentsOut || {} });
  }

  if (action === "pair") {
    const code = String(payload.code || "").trim().toUpperCase();
    if (!code) return json(400, { error: "code ist erforderlich" });
    const res = await pair(deviceId, code);
    if (!res.ok) return json(200, { ok: false, reason: res.reason });
    return json(200, { ok: true, peerDeviceId: res.peerDeviceId, peers: res.peers });
  }

  if (action === "unpair") {
    const { peerDeviceId } = payload;
    if (!peerDeviceId) return json(400, { error: "peerDeviceId ist erforderlich" });
    const res = await unpair(deviceId, peerDeviceId);
    return json(200, { ok: true, peers: res.peers });
  }

  if (action === "setShare") {
    const { peerDeviceId, share } = payload;
    if (!peerDeviceId) return json(400, { error: "peerDeviceId ist erforderlich" });
    const res = await setShare(deviceId, peerDeviceId, share || {});
    if (!res.ok) return json(200, { ok: false, reason: res.reason });
    return json(200, { ok: true, peers: res.peers });
  }

  if (action === "pushSnapshot") {
    const res = await pushSnapshot(deviceId, payload.snapshot || {});
    return json(200, res);
  }

  if (action === "peerData") {
    const { peerDeviceId } = payload;
    if (!peerDeviceId) return json(400, { error: "peerDeviceId ist erforderlich" });
    const res = await getPeerData(deviceId, peerDeviceId);
    return json(200, res);
  }

  if (action === "assign") {
    const { peerDeviceId, sport, bereich } = payload;
    if (!peerDeviceId || !sport || !bereich) return json(400, { error: "peerDeviceId, sport und bereich sind erforderlich" });
    const res = await assignPlan(deviceId, peerDeviceId, String(sport).slice(0, 60), String(bereich).slice(0, 60));
    if (!res.ok) return json(200, { ok: false, reason: res.reason });
    return json(200, res);
  }

  if (action === "ack") {
    const { peerDeviceId, sport, bereich } = payload;
    if (!peerDeviceId || !sport || !bereich) return json(400, { error: "peerDeviceId, sport und bereich sind erforderlich" });
    const res = await ackAssignment(deviceId, peerDeviceId, String(sport).slice(0, 60), String(bereich).slice(0, 60));
    if (!res.ok) return json(200, { ok: false, reason: res.reason });
    return json(200, res);
  }

  return json(400, { error: `Unbekannte action: ${action}` });
};
