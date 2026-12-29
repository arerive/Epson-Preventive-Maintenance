/* Locks the shared database so that each user opens it with their own password. Runs in the browser and in Node.
   password -> (PBKDF2) -> user key -> data key -> database. The data key is new at every save, so a removed user cannot open later versions.
   Super Admins also get the admin key, which opens the vault with every user key. That lets them save without knowing other passwords. */
(function (root) {
'use strict';
const ROUNDS = 600000, FORMAT = 'epson-pm-locked-2', subtle = () => globalThis.crypto && globalThis.crypto.subtle;
const b64 = u => { let s = ''; u.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
const load = raw => subtle().importKey('raw', bytes(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function fromPassword(password, salt, rounds) {
  const raw = await subtle().importKey('raw', new TextEncoder().encode(password.trim()), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: rounds }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function enc(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), k = typeof key === 'string' ? await load(key) : key;
  return { iv: b64(iv), data: b64(new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(value))))) };
}
async function dec(key, x) {
  const k = typeof key === 'string' ? await load(key) : key;
  return JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: 'AES-GCM', iv: bytes(x.iv) }, k, bytes(x.data))));
}
const newTeam = () => ({ salt: random(16), adminKey: random(32), changed: '', users: [] });
function newPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', n = crypto.getRandomValues(new Uint32Array(16));
  return Array.from(n, x => abc[x % abc.length]).join('').replace(/(.{4})(?!$)/g, '$1-');
}
/* Returns the user whose password this is, or undefined. */
async function owner(team, password) {
  const k = await fromPassword(password, team.salt, ROUNDS);
  for (const u of team.users) try { await dec(k, u.lock); return u; } catch { /* not this user */ }
}
async function setPassword(team, user, password) {
  user.key = random(32); user.lock = await enc(await fromPassword(password, team.salt, ROUNDS), { key: user.key });
  return user;
}
async function seal(content, team, saved = new Date().toISOString()) {
  // machineEdit: a technician who may change machine records without becoming a super admin.
  const dataKey = random(32), list = team.users.map(({ id, name, role, pages, machineEdit }) => ({ id, name, role, pages, ...(machineEdit && { machineEdit: true }) }));
  return { format: FORMAT, saved, rounds: ROUNDS, salt: team.salt,
    users: await Promise.all(team.users.map(async u => ({ id: u.id, lock: u.lock, key: await enc(u.key, { dataKey, ...(u.role === 'admin' && { adminKey: team.adminKey }) }) }))),
    vault: await enc(team.adminKey, Object.fromEntries(team.users.map(u => [u.id, u.key]))),
    data: await enc(dataKey, { ...content, team: { changed: team.changed, users: list } }) };
}
/* Re-publishes with the same data key, so any signed-in device can save without another user's
   password and without the super admin's vault. The data key does not change, so a user removed
   later can still open versions published before the next super admin save. */
async function republish(box, content, dataKey, saved = new Date().toISOString()) {
  const key = typeof dataKey === 'string' ? await load(dataKey) : dataKey;
  return { format: FORMAT, saved, rounds: box.rounds, salt: box.salt, users: box.users, vault: box.vault, data: await enc(key, content) };
}
/* Builds the open result for one user entry. It also carries the user key and data key for this session only,
   so the app can open a newer published database ("sync now") without asking for the password again. */
async function opened(box, u, userKey, payload) {
  const { dataKey, adminKey } = payload, content = await dec(dataKey, box.data), me = content.team.users.find(x => x.id === u.id);
  if (!adminKey) return { content, me, key: userKey, dataKey };
  const keys = await dec(adminKey, box.vault), locks = Object.fromEntries(box.users.map(x => [x.id, x.lock]));
  return { content, me, key: userKey, dataKey, team: { salt: box.salt, adminKey, changed: content.team.changed, users: content.team.users.map(x => ({ ...x, key: keys[x.id], lock: locks[x.id] })) } };
}
/* Resolves to { content, me, team }. team is only there for a super admin. Throws when no user has this password. */
async function open(box, password) {
  const k = await fromPassword(password, box.salt, box.rounds);
  for (const u of box.users) {
    let own; try { own = await dec(k, u.lock); } catch { continue; }
    return opened(box, u, own.key, await dec(own.key, u.key));
  }
  throw new Error('Wrong Password');
}
/* Like open(), but with a user key kept from an earlier open in this tab. Returns undefined when the key
   no longer opens this version (for example the password was changed and saved since). */
async function openKey(box, key) {
  if (!key) return undefined;
  for (const u of box.users) { let payload; try { payload = await dec(key, u.key); } catch { continue; } return opened(box, u, key, payload); }
  return undefined;
}
const api = { FORMAT, newTeam, newPassword, newKey: () => random(32), setPassword, owner, seal, republish, open, openKey, enc, dec, ready: () => !!subtle() };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LOCK = api;
})(typeof window !== 'undefined' ? window : globalThis);
