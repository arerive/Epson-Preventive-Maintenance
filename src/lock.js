/* Password lock for the machine database (AES-256-GCM, key from PBKDF2-SHA-256). Runs in the browser and in Node. */
(function (root) {
'use strict';
const ROUNDS = 600000, subtle = () => globalThis.crypto && globalThis.crypto.subtle;
const b64 = u => { let s = ''; u.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function key(password, salt, rounds) {
  const raw = await subtle().importKey('raw', new TextEncoder().encode(password.trim()), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(content, password, saved = new Date().toISOString()) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, await key(password, salt, ROUNDS), new TextEncoder().encode(JSON.stringify(content)));
  return { format: 'epson-pm-locked-1', saved, rounds: ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) };
}
/* Throws when the password is wrong or the file was changed. */
async function open(box, password) {
  const data = await subtle().decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, await key(password, bytes(box.salt), box.rounds), bytes(box.data));
  return JSON.parse(new TextDecoder().decode(data));
}
const api = { seal, open, ready: () => !!subtle() };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LOCK = api;
})(typeof window !== 'undefined' ? window : globalThis);
