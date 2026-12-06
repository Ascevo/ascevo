// WHOOP-Adapter: kapselt alle WHOOP-spezifischen Details hinter dem
// gemeinsamen Adapter-Interface, das jeder Wearable-Anbieter implementiert:
//   getAuthUrl(deviceId)      -> string
//   handleCallback(code)      -> { accessToken, refreshToken, expiresAt }
//   refreshToken(refreshTok)  -> { accessToken, refreshToken, expiresAt }
//   handleWebhook(payload)    -> { deviceId, event }  (oder null, wenn nicht zuordenbar)
//   fetchData(accessToken)    -> beliebiges Datenobjekt vom Anbieter
//
// Ein weiterer Anbieter (Polar, Garmin) bekommt später eine eigene Datei
// nach demselben Muster in diesem Ordner - an dieser Datei ändert sich dafür nichts.

const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/v2";

const SCOPES = [
  "read:recovery",
  "read:cycles",
  "read:sleep",
  "read:workout",
  "read:profile",
  "offline",
];

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Fehlende Umgebungsvariable: ${name} (in Netlify unter Environment Variables eintragen)`);
  }
  return value;
}

function getAuthUrl(deviceId, redirectUri) {
  const clientId = requiredEnv("WHOOP_CLIENT_ID");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPES.join(" "),
    state: deviceId,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

async function exchangeToken(body) {
  const clientId = requiredEnv("WHOOP_CLIENT_ID");
  const clientSecret = requiredEnv("WHOOP_CLIENT_SECRET");
  const params = new URLSearchParams({
    ...body,
    client_id: clientId,
    client_secret: clientSecret,
  });
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  if (!res.ok) {
    throw new Error(`WHOOP-Token-Austausch fehlgeschlagen: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

async function handleCallback(code, redirectUri) {
  return exchangeToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
}

async function refreshToken(currentRefreshToken) {
  return exchangeToken({ grant_type: "refresh_token", refresh_token: currentRefreshToken });
}

// WHOOP schickt pro Event einen eigenen Webhook-Aufruf; die deviceId steckt
// im user_id-Feld, das beim Verbinden auf die eigene deviceId gemappt werden muss
// (Mapping liegt in Netlify Blobs, siehe oauth-callback.js).
function parseWebhook(payload) {
  if (!payload || !payload.user_id || !payload.type) return null;
  return { whoopUserId: String(payload.user_id), event: payload.type, id: payload.id };
}

async function fetchOne(accessToken, path) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`WHOOP-API-Aufruf fehlgeschlagen (${path}): ${res.status} ${await res.text()}`);
  }
  return res.json();
}

// Fuer Ascevo relevant sind erstmal nur drei Werte: Recovery (Ampel fuer den
// Tagesplan), Strain (Tagesbelastung) und Sleep Performance (Schlafqualitaet).
// Workout-Autologging (Herzfrequenz/Dauer je Einheit) folgt spaeter als
// zweite Stufe, sobald die Grund-Ampel steht.
async function fetchData(accessToken) {
  const [recovery, cycles, sleep] = await Promise.all([
    fetchOne(accessToken, "/recovery?limit=1"),
    fetchOne(accessToken, "/cycle?limit=1"),
    fetchOne(accessToken, "/activity/sleep?limit=1"),
  ]);
  return { recovery, cycles, sleep };
}

// Kein deregisterUser() hier (bewusst, wie schon bei fetchData() oben): WHOOP hat
// einen eigenen Token-Widerruf-Endpunkt, aber ohne ein echtes WHOOP-Konto zum
// Testen wuerde ich hier nur raten statt verlaesslich wissen, ob Pfad/Parameter
// stimmen - lieber ehrlich nicht implementiert als stillschweigend falsch.
// wearable-disconnect.js behandelt das als "kein Revoke beim Anbieter moeglich"
// und loescht trotzdem die lokal/serverseitig gespeicherten Tokens.
module.exports = { getAuthUrl, handleCallback, refreshToken, parseWebhook, fetchData };
