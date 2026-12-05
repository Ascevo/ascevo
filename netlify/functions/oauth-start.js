// GET /.netlify/functions/oauth-start?provider=whoop&deviceId=<zufällige-id>
// Baut die Autorisierungs-URL des Anbieters und leitet dorthin weiter.
// deviceId kommt vom Frontend (zufällig erzeugt, neben ascevo_state in localStorage
// abgelegt) und wird als state-Parameter durchgereicht, damit der Callback weiss,
// zu welchem Gerät die Tokens später gehören.

const whoop = require("./lib/adapters/whoop");
const polar = require("./lib/adapters/polar");

const ADAPTERS = { whoop, polar };

exports.handler = async (event) => {
  const { provider, deviceId } = event.queryStringParameters || {};
  if (!provider || !deviceId) {
    return { statusCode: 400, body: "provider und deviceId sind erforderlich" };
  }
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    return { statusCode: 400, body: `Unbekannter provider: ${provider}` };
  }

  const redirectUri = `${process.env.URL || `https://${event.headers.host}`}/.netlify/functions/oauth-callback?provider=${provider}`;

  try {
    const url = adapter.getAuthUrl(deviceId, redirectUri);
    return { statusCode: 302, headers: { Location: url } };
  } catch (err) {
    return { statusCode: 500, body: err.message };
  }
};
