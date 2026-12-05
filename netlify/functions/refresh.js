// Scheduled Function (siehe netlify.toml / schedule-Eintrag): läuft periodisch
// und erneuert Access-Token, die bald ablaufen, über den jeweiligen Adapter.
// Hinweis: Diese Funktion braucht noch eine Liste aller deviceIds, um alle
// gespeicherten Tokens durchzugehen - Netlify Blobs hat dafür ein list()
// auf dem Store. Ergänzt wird das, sobald der erste echte Account verbunden ist
// und sich an echten Daten zeigt, wie die Laufzeiten in der Praxis aussehen.

const whoop = require("./lib/adapters/whoop");
const polar = require("./lib/adapters/polar");
const { getStore } = require("@netlify/blobs");
const { setProviderTokens } = require("./lib/tokenStore");

const ADAPTERS = { whoop, polar };
const REFRESH_MARGIN_MS = 10 * 60 * 1000; // 10 Minuten Puffer vor Ablauf

exports.handler = async () => {
  const store = getStore("wearable-tokens");
  const { blobs } = await store.list();
  const now = Date.now();
  let refreshed = 0;

  for (const { key: deviceId } of blobs) {
    const deviceTokens = await store.get(deviceId, { type: "json" });
    if (!deviceTokens) continue;

    for (const [provider, tokens] of Object.entries(deviceTokens)) {
      const adapter = ADAPTERS[provider];
      if (!adapter || !tokens || !tokens.expiresAt) continue;
      if (tokens.expiresAt - now > REFRESH_MARGIN_MS) continue;

      try {
        const fresh = await adapter.refreshToken(tokens.refreshToken);
        await setProviderTokens(deviceId, provider, fresh);
        refreshed += 1;
      } catch (err) {
        console.error(`Refresh fehlgeschlagen fuer ${deviceId}/${provider}: ${err.message}`);
      }
    }
  }

  return { statusCode: 200, body: `refreshed=${refreshed}` };
};
