// GET /.netlify/functions/wearable-data?deviceId=...&provider=polar
// Liefert die zuletzt abrufbaren Trainingsdaten eines verbundenen Wearables,
// normalisiert auf eine schlanke Form, die das Frontend direkt anzeigen kann
// (statt des anbieterspezifischen Rohformats). Erneuert bei Bedarf zuerst
// das Access-Token, bevor der eigentliche Datenabruf passiert.

const whoop = require("./lib/adapters/whoop");
const polar = require("./lib/adapters/polar");
const { getDeviceTokens, setProviderTokens } = require("./lib/tokenStore");

const ADAPTERS = { whoop, polar };
const REFRESH_MARGIN_MS = 60 * 1000;

function json(statusCode, body) {
  return { statusCode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

// Polar liefert Dauer als ISO-8601-Zeitspanne ("PT1H5M30S") - in Sekunden umrechnen.
function parsePTSeconds(iso) {
  if (!iso) return null;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(iso);
  if (!m) return null;
  const h = Number(m[1] || 0), min = Number(m[2] || 0), sec = Number(m[3] || 0);
  return h * 3600 + min * 60 + sec;
}

// Auf eine anbieterunabhaengige Form bringen, die das Frontend ohne Kenntnis
// des jeweiligen Rohformats anzeigen kann.
function normalize(provider, data) {
  if (provider === "polar") {
    return (data.exercises || []).map((ex) => ({
      date: ex["start-time"] || null,
      sport: ex.sport || null,
      durationSec: parsePTSeconds(ex.duration),
      calories: ex.calories != null ? ex.calories : null,
      hrAvg: ex["heart-rate"] ? ex["heart-rate"].average : null,
      hrMax: ex["heart-rate"] ? ex["heart-rate"].maximum : null,
    }));
  }
  // WHOOP liefert bislang Recovery/Cycle/Sleep statt einzelner Trainingseinheiten -
  // noch keine sinnvolle Normalisierung auf dasselbe Item-Schema moeglich, solange
  // kein echtes Konto getestet wurde (siehe lib/adapters/whoop.js fetchData()).
  return [];
}

exports.handler = async (event) => {
  const { deviceId, provider } = event.queryStringParameters || {};
  if (!deviceId || !provider) {
    return json(400, { error: "deviceId und provider sind erforderlich" });
  }
  const adapter = ADAPTERS[provider];
  if (!adapter) {
    return json(400, { error: `Unbekannter provider: ${provider}` });
  }

  const deviceTokens = await getDeviceTokens(deviceId);
  let tokens = deviceTokens[provider];
  if (!tokens || !tokens.accessToken) {
    return json(404, { error: "Dieses Gerät hat noch keine Verbindung zu diesem Anbieter." });
  }

  try {
    if (tokens.expiresAt && tokens.expiresAt - Date.now() < REFRESH_MARGIN_MS) {
      const fresh = await adapter.refreshToken(tokens.refreshToken);
      tokens = await setProviderTokens(deviceId, provider, fresh);
    }
    const data = await adapter.fetchData(tokens.accessToken, tokens.polarUserId);
    return json(200, { provider, items: normalize(provider, data) });
  } catch (err) {
    return json(502, { error: err.message });
  }
};
