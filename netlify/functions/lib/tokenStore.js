// Dünner Wrapper um Netlify Blobs: ein Key-Value-Store für die Wearable-Tokens
// pro Gerät (deviceId). Kein echtes Datenbankschema - ein JSON-Blob pro deviceId.
//
// Gespeicherte Form je deviceId:
// {
//   whoop: { accessToken, refreshToken, expiresAt, whoopUserId },
//   polar: { ... },   // folgt später, gleiches Muster
//   garmin: { ... }   // folgt später, gleiches Muster
// }

const { getStore } = require("@netlify/blobs");

function store() {
  return getStore("wearable-tokens");
}

async function getDeviceTokens(deviceId) {
  const raw = await store().get(deviceId, { type: "json" });
  return raw || {};
}

async function setProviderTokens(deviceId, provider, tokens) {
  const current = await getDeviceTokens(deviceId);
  current[provider] = { ...current[provider], ...tokens };
  await store().setJSON(deviceId, current);
  return current[provider];
}

// Loescht die gespeicherten Tokens eines Anbieters fuer ein Geraet wieder aus
// dem Blobs-Store (Server-seitiger Teil der Trenn-Funktion - das Gegenstueck
// zu setProviderTokens). Gibt die zuvor gespeicherten Tokens zurueck (oder
// null, falls gar nichts gespeichert war), damit der Aufrufer sie noch fuer
// einen Revoke-Aufruf beim Anbieter selbst nutzen kann, BEVOR sie geloescht werden.
async function deleteProviderTokens(deviceId, provider) {
  const current = await getDeviceTokens(deviceId);
  const removed = current[provider] || null;
  if (removed) {
    delete current[provider];
    await store().setJSON(deviceId, current);
  }
  return removed;
}

// Für den Webhook-Pfad: Anbieter liefern ihre eigene Nutzer-ID (z. B. whoopUserId),
// nicht unsere deviceId. Dieser Index bildet anbieterspezifische IDs auf deviceId ab.
function indexStore() {
  return getStore("wearable-provider-index");
}

async function mapProviderIdToDevice(provider, providerUserId, deviceId) {
  await indexStore().set(`${provider}:${providerUserId}`, deviceId);
}

async function findDeviceByProviderId(provider, providerUserId) {
  return indexStore().get(`${provider}:${providerUserId}`);
}

module.exports = { getDeviceTokens, setProviderTokens, deleteProviderTokens, mapProviderIdToDevice, findDeviceByProviderId };
