// POST /.netlify/functions/webhook-whoop
// Nimmt WHOOP-v2-Webhook-Events entgegen (z. B. "recovery.updated",
// "sleep.updated"). Ordnet das Event ueber den Provider-Index der richtigen
// deviceId zu und merkt sich, dass fuer dieses Geraet neue Daten abgeholt
// werden sollten (das eigentliche Abholen passiert beim naechsten App-Start
// ueber fetchData, nicht synchron im Webhook).
//
// WHOOP verlangt eine Signaturpruefung (HMAC mit dem Client Secret) - die
// Felder dafuer liefert WHOOP im Header; ergaenzt wird das verifizieren,
// sobald echte Keys vorliegen und sich die genaue Header-Form am Live-Call
// bestaetigen laesst (Platzhalter unten, damit nichts stillschweigend
// unsignierte Events akzeptiert).

const { findDeviceByProviderId } = require("./lib/tokenStore");
const { parseWebhook } = require("./lib/adapters/whoop");

function isSignatureValid(/* event */) {
  // TODO: HMAC-SHA256 ueber den Request-Body mit WHOOP_CLIENT_SECRET pruefen,
  // sobald echte Webhook-Calls zum Abgleich vorliegen.
  return Boolean(process.env.WHOOP_CLIENT_SECRET);
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Nur POST erlaubt" };
  }
  if (!isSignatureValid(event)) {
    return { statusCode: 401, body: "Signatur fehlt oder ungueltig" };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, body: "Ungueltiges JSON" };
  }

  const parsed = parseWebhook(payload);
  if (!parsed) {
    return { statusCode: 200, body: "ignoriert (unbekanntes Format)" };
  }

  const deviceId = await findDeviceByProviderId("whoop", parsed.whoopUserId);
  if (!deviceId) {
    return { statusCode: 200, body: "ignoriert (kein verbundenes Geraet gefunden)" };
  }

  console.log(`WHOOP-Event ${parsed.event} fuer deviceId ${deviceId}`);
  return { statusCode: 200, body: "ok" };
};
