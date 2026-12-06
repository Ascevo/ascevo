// POST /.netlify/functions/crew-pair
// Body: { deviceId, action: "generate" | "pair" | "unpair" | "status" | "setShare", code?, peerDeviceId?, share? }
//
// Server-seitiger Teil des Crew-Ausbaus (technisches Fundament, siehe
// Fortsetzungs-Code.txt, "PUNKT 4"): zwei echte Geraete koennen sich ueber
// einen kurzen Code gegenseitig verbinden, und jede Seite steuert PRO
// VERBINDUNG einzeln, welche Kategorien (Status, Bestwerte, Belastungsverlauf)
// sie der anderen Person zeigt (action "setShare", alles startet auf false).
// WICHTIG: Das steuert bisher nur die Freigabe-EINSTELLUNG. Das tatsaechliche
// Zusammenstellen und Abrufen der echten Trainingsdaten anhand dieser
// Einstellung ist bewusst ein eigener, spaeterer Schritt.

const { getOrCreateCode, pair, unpair, getCrewRecord, setShare } = require("./lib/crewStore");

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
    return json(200, { ok: true, code: rec.code, peers: rec.peers });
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

  return json(400, { error: `Unbekannte action: ${action}` });
};
