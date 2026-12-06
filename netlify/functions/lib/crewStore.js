// Duenner Wrapper um Netlify Blobs: Speichert, welche Geraete (deviceId) sich
// gegenseitig als "Crew" verbunden haben. Kein echtes Datenbankschema - ein
// JSON-Blob pro deviceId, plus ein zweiter Store als Code->deviceId-Index
// (gleiches Muster wie tokenStore.js fuer die Wearable-Tokens).
//
// Gespeicherte Form je deviceId im Store "crew":
// { code: "AB3F9K", peers: ["<deviceId2>", ...] }
//
// WICHTIG - was das (noch) NICHT macht: Diese erste Ausbaustufe tauscht nur
// die Verbindung selbst aus (Pairing), noch KEINE echten Trainingsdaten
// (Status, Bestwerte, Belastung). Das ist bewusst der naechste Schritt, erst
// wenn die Verbindung selbst zuverlaessig funktioniert.

const { getStore } = require("@netlify/blobs");

function store() {
  return getStore("crew");
}

function codeIndex() {
  return getStore("crew-code-index");
}

async function getCrewRecord(deviceId) {
  const raw = await store().get(deviceId, { type: "json" });
  return raw || { code: null, peers: [] };
}

// Vermeidet leicht verwechselbare Zeichen (0/O, 1/I/L), da der Code von Hand
// weitergegeben/abgetippt wird.
function randomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

async function getOrCreateCode(deviceId) {
  const rec = await getCrewRecord(deviceId);
  if (rec.code) return rec.code;
  for (let i = 0; i < 5; i++) {
    const candidate = randomCode();
    const existingOwner = await codeIndex().get(candidate);
    if (!existingOwner) {
      rec.code = candidate;
      await store().setJSON(deviceId, rec);
      await codeIndex().set(candidate, deviceId);
      return candidate;
    }
  }
  throw new Error("Konnte keinen freien Crew-Code erzeugen");
}

async function pair(deviceId, code) {
  const ownerDeviceId = await codeIndex().get(code);
  if (!ownerDeviceId) return { ok: false, reason: "code_not_found" };
  if (ownerDeviceId === deviceId) return { ok: false, reason: "self" };
  const mine = await getCrewRecord(deviceId);
  const theirs = await getCrewRecord(ownerDeviceId);
  if (mine.peers.indexOf(ownerDeviceId) === -1) mine.peers.push(ownerDeviceId);
  if (theirs.peers.indexOf(deviceId) === -1) theirs.peers.push(deviceId);
  await store().setJSON(deviceId, mine);
  await store().setJSON(ownerDeviceId, theirs);
  return { ok: true, peerDeviceId: ownerDeviceId, peers: mine.peers };
}

async function unpair(deviceId, peerDeviceId) {
  const mine = await getCrewRecord(deviceId);
  const theirs = await getCrewRecord(peerDeviceId);
  mine.peers = mine.peers.filter((id) => id !== peerDeviceId);
  theirs.peers = theirs.peers.filter((id) => id !== deviceId);
  await store().setJSON(deviceId, mine);
  await store().setJSON(peerDeviceId, theirs);
  return { ok: true, peers: mine.peers };
}

module.exports = { getCrewRecord, getOrCreateCode, pair, unpair };
