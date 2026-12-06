// POST /.netlify/functions/wearable-disconnect
// Body: { "deviceId": "...", "provider": "polar" }
//
// Das ist der server-seitige Teil der Trenn-/Revoke-Funktion (siehe
// Fortsetzungs-Code.txt, "PUNKT SERVER-SEITIGE TRENN-/REVOKE-FUNKTION"):
// bisher loeschte "Trennen" im Frontend nur lokalen State, die Tokens blieben
// im Blobs-Store liegen und der Anbieter selbst wusste nichts von der Trennung.
// Jetzt: 1) falls der Adapter es unterstuetzt, Widerruf direkt beim Anbieter
// (aktuell nur Polar - siehe lib/adapters/polar.js), 2) in jedem Fall die
// gespeicherten Tokens aus dem eigenen Blobs-Store loeschen.
//
// Ehrlich bleiben, nicht nur "optimistisch": der Rueckgabewert sagt dem Frontend
// explizit, ob der Widerruf beim Anbieter geklappt hat oder nur lokal/serverseitig
// bei uns aufgeraeumt wurde - das Frontend zeigt je nachdem einen anderen Toast.

const whoop = require("./lib/adapters/whoop");
const polar = require("./lib/adapters/polar");
const { deleteProviderTokens } = require("./lib/tokenStore");

const ADAPTERS = { whoop, polar };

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
  const { deviceId, provider } = payload;
  if (!deviceId || !provider) {
    return json(400, { error: "deviceId und provider sind erforderlich" });
  }
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    return json(400, { error: `Unbekannter provider: ${provider}` });
  }

  // Tokens VOR dem Loeschen holen - werden fuer den Widerruf beim Anbieter noch gebraucht.
  const removedTokens = await deleteProviderTokens(deviceId, provider);

  if (!removedTokens || !removedTokens.accessToken) {
    // War serverseitig ohnehin schon nicht (mehr) verbunden - fuer den Aufrufer ein Erfolg.
    return json(200, { ok: true, revokedAtProvider: false, reason: "not_connected" });
  }

  if (typeof adapter.deregisterUser !== "function") {
    // Anbieter unterstuetzt (bei uns) noch keinen Widerruf - ehrlich sagen, nicht so tun als ob.
    return json(200, { ok: true, revokedAtProvider: false, reason: "not_supported" });
  }

  try {
    await adapter.deregisterUser(removedTokens.accessToken, removedTokens.polarUserId);
    return json(200, { ok: true, revokedAtProvider: true });
  } catch (err) {
    // Lokale/serverseitige Tokens sind bereits weg (siehe oben) - der Widerruf beim
    // Anbieter selbst ist aber fehlgeschlagen. Auch das ehrlich melden.
    return json(200, { ok: true, revokedAtProvider: false, reason: "provider_error", error: err.message });
  }
};
