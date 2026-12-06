// Polar-Adapter (Polar AccessLink API, die echte Sport-API von Polar Electro -
// NICHT zu verwechseln mit "polar.sh", einer Merchant-of-Record-Plattform mit
// aehnlichem Namen). Oeffentliche Doku: https://www.polar.com/accesslink-api/
//
// Gleiches Adapter-Interface wie whoop.js:
//   getAuthUrl(deviceId, redirectUri)        -> string
//   handleCallback(code, redirectUri, deviceId) -> { accessToken, refreshToken, expiresAt, polarUserId }
//   refreshToken(refreshTok)                 -> { accessToken, refreshToken, expiresAt }
//   parseWebhook(payload)                    -> { polarUserId, event } (oder null)
//   fetchData(accessToken, polarUserId)      -> beliebiges Datenobjekt vom Anbieter
//
// BESONDERHEIT GEGENUEBER WHOOP (wichtig, deshalb ausfuehrlich kommentiert):
// 1) Token-Austausch laeuft nicht per client_id/client_secret im Body, sondern
//    per HTTP Basic Auth (client_id:client_secret base64-codiert im
//    Authorization-Header).
// 2) Nach dem Token-Austausch muss der Nutzer einmalig explizit REGISTRIERT
//    werden (POST /v3/users) - ohne diesen Schritt lassen sich keine Daten
//    abrufen. Antwortet der Server mit 409 (schon registriert), ist das kein
//    Fehler, sondern der Normalfall bei jedem weiteren Verbinden.
// 3) Trainingsdaten (Exercises) laufen ueber ein Transaktions-Modell, nicht
//    ueber ein einfaches GET: Transaktion anlegen -> Liste der neuen Eintraege
//    abrufen -> jeden Eintrag einzeln abrufen -> Transaktion committen (sonst
//    liefert der naechste Abruf dieselben Eintraege erneut).

const AUTH_URL = "https://flow.polar.com/oauth2/authorization";
const TOKEN_URL = "https://polarremote.com/v2/oauth2/token";
const API_BASE = "https://www.polaraccesslink.com/v3";
const SCOPE = "accesslink.read_all";

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Fehlende Umgebungsvariable: ${name} (in Netlify unter Environment Variables eintragen)`);
  }
  return value;
}

function basicAuthHeader() {
  const clientId = requiredEnv("POLAR_CLIENT_ID");
  const clientSecret = requiredEnv("POLAR_CLIENT_SECRET");
  return "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
}

function getAuthUrl(deviceId, redirectUri) {
  const clientId = requiredEnv("POLAR_CLIENT_ID");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPE,
    state: deviceId,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

async function exchangeToken(body) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      Authorization: basicAuthHeader(),
    },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    throw new Error(`Polar-Token-Austausch fehlgeschlagen: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : null,
    polarUserId: data.x_user_id ? String(data.x_user_id) : null,
  };
}

// deviceId dient hier zugleich als "member-id" - die frei waehlbare, eigene
// Nutzer-Kennung, die Polar bei der Registrierung verlangt.
async function registerUser(accessToken, deviceId) {
  const res = await fetch(`${API_BASE}/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ "member-id": deviceId }),
  });
  if (res.status === 409) return; // bereits registriert - normaler Fall bei erneutem Connect
  if (!res.ok) {
    throw new Error(`Polar-Nutzerregistrierung fehlgeschlagen: ${res.status} ${await res.text()}`);
  }
}

async function handleCallback(code, redirectUri, deviceId) {
  const tokens = await exchangeToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  await registerUser(tokens.accessToken, deviceId);
  return tokens;
}

async function refreshToken(currentRefreshToken) {
  return exchangeToken({ grant_type: "refresh_token", refresh_token: currentRefreshToken });
}

// Echter Server-seitiger Widerruf bei Polar selbst (nicht nur lokales Vergessen):
// DELETE /v3/users/{user-id} deregistriert den Nutzer und widerruft laut Polars
// eigener Doku (https://www.polar.com/accesslink-api/) dabei den Access-Token.
// 204 = erfolgreich entfernt. 404 = war serverseitig ohnehin schon nicht (mehr)
// registriert - fuer unsere Zwecke ebenfalls ein Erfolg (Ziel erreicht), kein Fehler.
async function deregisterUser(accessToken, polarUserId) {
  if (!polarUserId) return false; // keine Polar-Nutzer-ID bekannt - nichts zu widerrufen
  const res = await fetch(`${API_BASE}/users/${polarUserId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 204 || res.status === 404) return true;
  throw new Error(`Polar-Widerruf fehlgeschlagen: ${res.status} ${await res.text()}`);
}

// Polar schickt Webhook-Events mit user_id (= polarUserId aus dem Token-Austausch,
// NICHT unsere deviceId) - die Zuordnung zu deviceId laeuft ueber den Provider-Index
// in tokenStore.js, genau wie bei WHOOP.
function parseWebhook(payload) {
  if (!payload || !payload.user_id || !payload.event) return null;
  return { polarUserId: String(payload.user_id), event: payload.event };
}

async function fetchData(accessToken, polarUserId) {
  // Schritt 1: Transaktion fuer neue Exercises anlegen.
  const createRes = await fetch(`${API_BASE}/users/${polarUserId}/exercise-transactions`, {
    method: "POST",
    headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
  });
  if (createRes.status === 204) {
    return { exercises: [] }; // keine neuen Daten seit dem letzten Abruf
  }
  if (!createRes.ok) {
    throw new Error(`Polar-Transaktion fehlgeschlagen: ${createRes.status} ${await createRes.text()}`);
  }
  const { "transaction-id": transactionId, "resource-uri": listUri } = await createRes.json();

  // Schritt 2: Liste der neuen Exercise-Ressourcen abrufen.
  const listRes = await fetch(listUri, { headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` } });
  const { exercises: exerciseUris = [] } = listRes.ok ? await listRes.json() : {};

  // Schritt 3: jede Exercise einzeln abrufen (Dauer, Puls, Kalorien, Sportart).
  const exercises = [];
  for (const uri of exerciseUris) {
    const res = await fetch(uri, { headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` } });
    if (res.ok) exercises.push(await res.json());
  }

  // Schritt 4: Transaktion committen, sonst liefert der naechste Aufruf dieselben Eintraege erneut.
  await fetch(`${API_BASE}/users/${polarUserId}/exercise-transactions/${transactionId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  return { exercises };
}

module.exports = { getAuthUrl, handleCallback, refreshToken, parseWebhook, fetchData, deregisterUser };
