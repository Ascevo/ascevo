// GET /.netlify/functions/oauth-callback?provider=whoop&code=...&state=<deviceId>
// Tauscht den Autorisierungscode gegen Access-/Refresh-Token und speichert sie
// in Netlify Blobs unter der deviceId (kam als state-Parameter durch den Flow).

const whoop = require("./lib/adapters/whoop");
const polar = require("./lib/adapters/polar");
const { setProviderTokens, mapProviderIdToDevice } = require("./lib/tokenStore");

const ADAPTERS = { whoop, polar };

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
    const tokens = await adapter.handleCallback(code, redirectUri, deviceId);
    await setProviderTokens(deviceId, provider, tokens);

    // Für den Webhook-Pfad: Anbieter-Nutzer-ID auf unsere deviceId mappen.
    // Polar liefert die eigene User-ID direkt beim Token-Austausch mit
    // (tokens.polarUserId); WHOOP braucht dafür noch einen zusätzlichen
    // Profil-Abruf, der ergänzt wird, sobald echte WHOOP-Keys vorliegen.
    if (tokens.polarUserId) {
      await mapProviderIdToDevice(provider, tokens.polarUserId, deviceId);
    }

    // Zurueck zur App: der UI-Hook in index.html liest ?wearable=&status= beim
    // Laden aus, setzt s.wearables[provider].connected und raeumt die URL danach auf.
    const appUrl = process.env.URL || `https://${event.headers.host}`;
    return {
      statusCode: 302,
      headers: { Location: `${appUrl}/?wearable=${provider}&status=connected` },
    };
  } catch (err) {
    const appUrl = process.env.URL || `https://${event.headers.host}`;
    return {
      statusCode: 302,
      headers: { Location: `${appUrl}/?wearable=${provider}&status=error` },
    };
  }
};
