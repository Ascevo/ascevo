// GET /.netlify/functions/oauth-callback?provider=whoop&code=...&state=<deviceId>
// Tauscht den Autorisierungscode gegen Access-/Refresh-Token und speichert sie
// in Netlify Blobs unter der deviceId (kam als state-Parameter durch den Flow).

const whoop = require("./lib/adapters/whoop");
const { setProviderTokens, mapProviderIdToDevice } = require("./lib/tokenStore");

const ADAPTERS = { whoop };

exports.handler = async (event) => {
  const { provider, code, state: deviceId } = event.queryStringParameters || {};
  if (!provider || !code || !deviceId) {
    return { statusCode: 400, body: "provider, code und state (deviceId) sind erforderlich" };
  }
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    return { statusCode: 400, body: `Unbekannter provider: ${provider}` };
  }

  const redirectUri = `${process.env.URL || `https://${event.headers.host}`}/.netlify/functions/oauth-callback?provider=${provider}`;

  try {
    const tokens = await adapter.handleCallback(code, redirectUri);
    await setProviderTokens(deviceId, provider, tokens);

    // Für den Webhook-Pfad: Anbieter-Nutzer-ID auf unsere deviceId mappen.
    // Dafür muss einmal ein Profil-/Nutzer-Endpunkt abgefragt werden, der die
    // providerUserId liefert - das ergänzt sich in fetchData, sobald echte
    // WHOOP-Keys vorliegen und der erste Live-Test läuft.

    return {
      statusCode: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
      body: "<p>Wearable verbunden. Du kannst dieses Fenster schliessen und zu Ascevo zurückkehren.</p>",
    };
  } catch (err) {
    return { statusCode: 500, body: err.message };
  }
};
