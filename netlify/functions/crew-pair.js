// POST /.netlify/functions/crew-pair
// Body: { deviceId, action: "generate" | "pair" | "unpair" | "status", code?, peerDeviceId? }
//
// Server-seitiger Teil des Crew-Ausbaus (technisches Fundament, siehe
// Fortsetzungs-Code.txt, "PUNKT 4"): zwei echte Geraete koennen sich ueber
// einen kurzen Code gegenseitig verbinden. Diese erste Stufe tauscht nur die
// Verbindung selbst aus - KEINE Trainingsdaten. Welche Daten (Status,
// Bestwerte, Belastungsverlauf) ueber eine bestehende Verbindung sichtbar
// werden, ist bewusst ein eigener, spaeterer Schritt (Datenschutz-relevant,
// nicht nebenbei mitgebaut).

const { getOrCreateCode, pair, unpair, getCrewRecord } = require("./lib/crewStore");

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

  return json(400, { error: `Unbekannte action: ${action}` });
};
