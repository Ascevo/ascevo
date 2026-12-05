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

module.exports = { getDeviceTokens, setProviderTokens, mapProviderIdToDevice, findDeviceByProviderId };
