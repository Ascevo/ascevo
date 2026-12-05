// POST /.netlify/functions/webhook-polar
// Nimmt Polar-AccessLink-Webhook-Events entgegen. Beim Anlegen des Webhooks
// in Polars Admin-Oberflaeche schickt Polar selbst einen "Ping" an diese URL,
// der sofort mit 200 OK beantwortet werden muss, sonst wird der Webhook gar
// nicht erst angelegt - deshalb antwortet diese Funktion auf einen Ping immer
// mit 200, bevor sie ueberhaupt ein echtes Event erwartet.

const { findDeviceByProviderId } = require("./lib/tokenStore");
const { parseWebhook } = require("./lib/adapters/polar");

function isSignatureValid(/* event */) {
  // TODO: HMAC-SHA256-Signatur mit POLAR_CLIENT_SECRET pruefen, sobald ein
  // echter Webhook-Call zum Abgleich der genauen Header-Form vorliegt.
  return Boolean(process.env.POLAR_CLIENT_SECRET);
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Nur POST erlaubt" };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, body: "Ungueltiges JSON" };
  }

  // Ping-Verifizierung beim Erstellen/Aendern des Webhooks: Polar erwartet
  // hier ausschliesslich ein 200 OK, unabhaengig von der Signaturpruefung.
  if (payload.event === "PING") {
    return { statusCode: 200, body: "ok" };
  }

  if (!isSignatureValid(event)) {
    return { statusCode: 401, body: "Signatur fehlt oder ungueltig" };
  }

  const parsed = parseWebhook(payload);
  if (!parsed) {
    return { statusCode: 200, body: "ignoriert (unbekanntes Format)" };
  }

  const deviceId = await findDeviceByProviderId("polar", parsed.polarUserId);
  if (!deviceId) {
    return { statusCode: 200, body: "ignoriert (kein verbundenes Geraet gefunden)" };
  }

  console.log(`Polar-Event ${parsed.event} fuer deviceId ${deviceId}`);
  return { statusCode: 200, body: "ok" };
};
