(function () {
'use strict';
const P = window.PM, KEY = 'arifpm-v1';
const $ = s => document.querySelector(s);
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => n === '' || n == null ? '' : Number(n).toLocaleString('en-MY');
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const now = P.today();
const maxDate = `${+now.slice(0, 4) + 5}-12-31`;
const minDate = `${+now.slice(0, 4) - 5}-01-01`;   // visit/warranty dates: 5 years back, rolls forward each year   // visit dates: at most 5 years ahead, rolls forward each year
/* Page title in the header. */
function hero(title, sub = '') { $('#title').textContent = title; $('#sub').innerHTML = sub; }

// ---------- Data ----------
let data, canSave = true;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { canSave = false; }
  if (raw) { data = P.migrate(JSON.parse(raw)); data.settings = { ...P.defaultSettings(), ...data.settings }; }
  else data = P.emptyData();
  if (data.machines.length) P.plan(data, now, { keepOpen: true });
  save();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); canSave = true; } catch { canSave = false; }
  $('#notice').hidden = canSave;
  if (!canSave) $('#notice').textContent = 'This browser window cannot save your work. Download the file and open it in Chrome or Edge.';
}
const mach = id => data.machines.find(m => m.id === id);
const job = id => data.jobs.find(j => j.id === id);
const jobsOf = id => data.jobs.filter(j => j.machineId === id);
const isLate = j => j.status === 'open' && j.date < now;
const lastDone = id => jobsOf(id).filter(P.isDone).sort((a, b) => b.doneOn.localeCompare(a.doneOn))[0];
const lastVisit = id => jobsOf(id).filter(j => j.status === 'done').sort((a, b) => b.doneOn.localeCompare(a.doneOn))[0];
const nextOpen = id => jobsOf(id).filter(j => j.status === 'open').sort((a, b) => a.date.localeCompare(b.date))[0];
const started = j => data.drafts[j.machineId] && nextOpen(j.machineId) === j;
const saved = () => data.jobs.filter(j => j.status === 'done' && mach(j.machineId)).sort((a, b) => b.doneOn.localeCompare(a.doneOn) || String(b.savedAt || '').localeCompare(a.savedAt || ''));

/* A visit is every job at one site on one date. */
function visits(jobs) {
  const by = new Map();
  jobs.forEach(j => { const m = mach(j.machineId); if (!m) return; const k = j.date + '|' + P.siteKey(m); if (!by.has(k)) by.set(k, { key: k, date: j.date, customer: m.customer, site: m.site, area: m.area, region: m.region, jobs: [], machines: [] }); const v = by.get(k); v.jobs.push(j); v.machines.push(m); });
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date) || P.placeOrder(a.site) - P.placeOrder(b.site) || a.customer.localeCompare(b.customer));
}
const visitLink = v => '#/visit/' + encodeURIComponent(v.key);
const doneCount = v => v.jobs.filter(P.isDone).length;
function visitPill(v) {
  const d = doneCount(v), open = v.jobs.filter(j => j.status === 'open').length;
  if (!open) return d ? '<span class="pill ok">Done</span>' : v.jobs.some(j => j.status === 'done') ? '<span class="pill warn">Not completed</span>' : '<span class="pill">Skipped</span>';
  if (v.date < now) return `<span class="pill late">${plural(P.daysBetween(v.date, now), 'day')} late</span>`;
  return d ? `<span class="pill warn">${d} of ${v.jobs.length} done</span>` : '<span class="pill">Planned</span>';
}
const models = ms => Object.entries(ms.reduce((a, m) => (a[m.model] = (a[m.model] || 0) + 1, a), {})).map(([k, n]) => n > 1 ? `${n} × ${k}` : k).join(', ');
const contacts = ms => { const seen = new Set(); return ms.flatMap(m => P.parseContacts(m.contact)).filter(c => !seen.has(c.phone) && seen.add(c.phone)); };
const warrantyPill = m => { const w = P.warranty(m, now); return `<span class="pill ${w.key}">${w.label}</span>`; };

// ---------- Helpers ----------
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 4000); }
/* Resolves to the form values, or null when cancelled. */
function ask(title, body, ok, { danger, check, cancel = 'Cancel' } = {}) {
  const d = $('#dialog');
  d.innerHTML = `<form method="dialog" novalidate><h2>${e(title)}</h2>${body}<p class="err" role="alert"></p><div class="actions"><button type="button" class="button secondary" data-x>${cancel}</button><button class="button${danger ? ' danger' : ''}" value="ok">${e(ok)}</button></div></form>`;
  d.showModal();
  return new Promise(res => {
    let result = null;
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('form').onsubmit = async ev => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(ev.target)), b = d.querySelector('[value=ok]'); b.disabled = true;
      const bad = check && await check(v); b.disabled = false;
      if (bad) d.querySelector('.err').textContent = bad; else { result = v; d.close(); }
    };
    d.onclose = () => res(result);
  });
}
function download(name, parts, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const options = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${e(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${e(l)}</option>`; }).join('');
const field = (label, name, value, attr = '', hint = '', cls = '') => `<div class="field ${cls}"><label for="f_${name}">${label}</label><input id="f_${name}" name="${name}" value="${e(value)}" ${attr}>${hint ? `<div class="help">${hint}</div>` : ''}</div>`;
const facts = (list, cls = '') => `<dl class="asset-summary ${cls}">${list.filter(Boolean).map(([k, v, full]) => `<div${full ? ' class="full"' : ''}><dt>${k}</dt><dd>${v || '—'}</dd></div>`).join('')}</dl>`;
const back = (href, text) => `<a href="${href}">${e(text)}</a>`;

// ---------- Locked database on GitHub ----------
const DB_FILE = 'data/database.json', DB_UPLOAD = 'https://github.com/arerive/Epson-Preventive-Maintenance/upload/main/data';   // branch that GitHub Pages serves
const GH_REPO = 'arerive/Epson-Preventive-Maintenance', VISITS_DIR = 'data/visits', TOKEN_KEY = 'arifpm-gh-token';   // auto-sync storage in the repo (encrypted month files)
const DB_KEY = 'arifpm-db';   // copy of the locked file, so the password also works without internet
let box = window.PM_BOX || null, unlocked = false, fetching;
let master, me, team, sessionKey = null, syncedState = null;   // the opened database, the signed-in user, (super admin only) all users with their keys, this tab's user key for Sync now, and the last auto-synced visits. In-memory only.
if (!box) try { box = JSON.parse(localStorage.getItem(DB_KEY)); if (box.format !== window.LOCK.FORMAT) box = null; } catch { /* no copy yet */ }
async function fetchBox() {
  if (!/^http/.test(location.protocol)) return;
  try {
    const r = await fetch(DB_FILE, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }); if (!r.ok) return;
    box = await r.json(); try { localStorage.setItem(DB_KEY, JSON.stringify(box)); } catch { /* storage is blocked or full */ }
  } catch { /* offline: use the copy */ }
}
const savedDay = iso => { const d = new Date(iso); return P.fmtDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
const showBox = '<label class="show"><input type="checkbox" data-in="show"> Show password</label>';
/* Shown every time the page opens. Nothing else is drawn until the password opens the database. */
function gate() {
  hero('Preventive maintenance', 'Enter your password to continue.');
  return `<form id="unlock" class="card unlock"><h2>Open the database</h2>
    <div class="field"><label for="f_pw">Password</label><input id="f_pw" name="pw" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" autofocus></div>${showBox}
    <p class="err" role="alert" id="pwerr"></p><div class="actions"><button class="button">Open</button></div></form>`;
}
async function unlock(f) {
  const b = f.querySelector('button'), err = t => { b.disabled = false; b.textContent = 'Open'; $('#pwerr').textContent = t; f.pw.focus(); };
  if (!f.pw.value.trim()) return err('Enter the password.');
  if (!window.LOCK.ready()) return err('This browser cannot open the locked database. Use a current version of Chrome, Edge or Safari.');
  $('#pwerr').textContent = ''; b.disabled = true; b.textContent = 'Opening…';
  await fetching;
  if (!box) await (fetching = fetchBox());
  if (!box) return err('The database could not be reached. Check your internet connection and try again.');
  const tryOpen = () => window.LOCK.open(box, f.pw.value).catch(() => null), was = box.saved; let db = await tryOpen();
  if (!db) { await (fetching = fetchBox()); if (box.saved !== was) db = await tryOpen(); }   // the page may have been open since before an update
  if (!db) return err('That password is not correct.');
  await applyDb(db);
  unlocked = true; render(); $('#title').focus({ preventScroll: true });
  maybeSyncVisits();
}
/* Merge the opened shared database into this device and remember who is signed in. */
async function applyDb(db) {
  const content = db.content;
  sessionKey = db.key || sessionKey;
  if (!data.machines.length || box.saved > (data.dbSaved || '')) {
    const r = P.useShared(data, content, now); data.dbSaved = box.saved; save();
    toast(r.added || r.updated || r.removed ? `${plural(content.machines.length, 'asset')} loaded from the database, visits synced` : `${plural(content.machines.length, 'asset')} loaded from the database`);
  } else { P.checkPending(data, content); save(); }
  ({ me, team } = db); master = content; if (team) await loadTeam();
}
/* Get the latest GitHub database and merge it, without asking for the password again. */
async function syncNow() {
  if (!/^http/.test(location.protocol)) return toast('Sync needs the website version, not the offline file');
  toast('Checking for updates…');
  const was = box && box.saved;
  await fetchBox();
  if (box && box.saved !== was && box.saved !== data.dbSaved) {
    let db; try { db = await window.LOCK.openKey(box, sessionKey); } catch { db = undefined; }
    if (!db) return toast('Your password was changed. Close and sign in again to sync');
    await applyDb(db);
  }
  let note = '';
  try { if (await syncVisits()) note = ' Visits synced too.'; else if (await ghToken() && !data.settings.syncKey) note = ' Visits auto-sync needs the super admin to Save to GitHub once.'; }
  catch (err) { note = ' Visits auto-sync failed: ' + err.message; }
  render(); toast('Synced with the shared database.' + note);
}

/* ---------- Auto-sync of visits through the GitHub repo ---------- */
const b64enc = s => { const u = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); };
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0)));
const hasTokenRaw = () => { try { return !!localStorage.getItem(TOKEN_KEY); } catch { return false; } };
/* The token is stored locked with the database sync key when there is one. */
async function ghToken() {
  let raw = null; try { raw = localStorage.getItem(TOKEN_KEY); } catch { return ''; }
  if (!raw) return '';
  try { const o = JSON.parse(raw); if (o && o.enc) return data.settings.syncKey ? await window.LOCK.dec(data.settings.syncKey, o.enc) : ''; } catch { /* a plain token, stored before any sync key */ }
  return raw.trim();
}
async function storeToken(t) {
  try {
    if (data.settings.syncKey) localStorage.setItem(TOKEN_KEY, JSON.stringify({ enc: await window.LOCK.enc(data.settings.syncKey, t) }));
    else localStorage.setItem(TOKEN_KEY, t);
  } catch { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* storage blocked */ } }
}
async function saveToken(f) {
  const t = f.token.value.trim();
  if (t.length < 10) return toast('Paste a valid GitHub token');
  await storeToken(t); f.reset(); render(); toast('Sync token saved on this device'); maybeSyncVisits();
}
async function ghFetch(path, token, opts = {}) {
  return fetch(`https://api.github.com/repos/${GH_REPO}/contents/${path}`, { ...opts, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opts.headers || {}) } });
}
async function ghReadFile(path, token) {
  const res = await ghFetch(path, token);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const j = await res.json();
  return { sha: j.sha, text: b64dec(j.content || '') };
}
async function ghWriteFile(path, text, message, token, sha) {
  const body = { message, content: b64enc(text) };
  if (sha) body.sha = sha;
  const res = await ghFetch(path, token, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (res.ok) return;
  const err = new Error(`GitHub upload failed (${res.status})`); err.status = res.status; throw err;
}
async function ghPublishFile(path, text, message, token) {
  for (let a = 0; a < 3; a++) {
    const cur = await ghReadFile(path, token);
    try { await ghWriteFile(path, text, message, token, cur && cur.sha); return; }
    catch (e) { if (e.status === 409 || e.status === 422) continue; throw e; }
  }
  throw new Error('GitHub keeps changing, try again');
}
const sameSet = (a, b, key, val) => a.length === b.length && b.every(x => { const y = a.find(z => key(z) === key(x)); return y && val(y) === val(x); });
function rememberSynced(jobs, deleted = []) {
  syncedState = { jobs: new Map(jobs.map(j => [j.id, JSON.stringify(j)])), deleted: new Map(deleted.map(t => [t.id, t.at])) };
}
let syncing = null, syncTimer = null;
const visitsFile = payload => JSON.stringify({ format: 'epson-pm-visits-sync-1', updatedAt: new Date().toISOString(), payload });
/* Merge this device's visits with the encrypted month files in the repo, then write back what changed.
   Two devices writing at once just retry against the fresh copy, so no visit is lost. No super admin involved. */
async function syncVisits() {
  if (syncing) return syncing;
  syncing = (async () => {
    if (!/^http/.test(location.protocol) || !data.settings.syncKey) return false;
    const token = await ghToken(); if (!token) return false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const listRes = await ghFetch(VISITS_DIR, token);
      let entries = [];
      if (listRes.status === 200) { const j = await listRes.json(); entries = Array.isArray(j) ? j.filter(x => x.type === 'file' && /\.json$/.test(x.name)) : []; }
      else if (listRes.status !== 404) throw new Error(`GitHub ${listRes.status}`);
      const remote = new Map(); let remoteJobs = [], remoteDeleted = [];
      for (const ent of entries) {
        const f = await ghReadFile(`${VISITS_DIR}/${ent.name}`, token); if (!f) continue;
        let p; try { p = await window.LOCK.dec(data.settings.syncKey, JSON.parse(f.text).payload); } catch { continue; }
        const month = ent.name.replace(/\.json$/, '');
        if (month === 'deleted') { remoteDeleted = p.deleted || []; remote.set(month, { sha: f.sha, deleted: remoteDeleted }); }
        else { remote.set(month, { sha: f.sha, jobs: p.jobs || [] }); remoteJobs.push(...(p.jobs || [])); }
      }
      P.mergeVisits(data, remoteJobs, remoteDeleted);
      P.plan(data, now, { keepOpen: true });
      const local = new Map();
      P.visitJobs(data).forEach(j => { const m = (j.doneOn || j.date || '').slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) { if (!local.has(m)) local.set(m, []); local.get(m).push(j); } });
      let conflict = false;
      for (const month of [...new Set([...remote.keys(), ...local.keys()])].filter(m => m !== 'deleted')) {
        const r = remote.get(month), mine = local.get(month) || [];
        if (r && sameSet(mine, r.jobs, j => j.id, j => JSON.stringify(j))) continue;
        const payload = await window.LOCK.enc(data.settings.syncKey, { jobs: mine });
        try { await ghWriteFile(`${VISITS_DIR}/${month}.json`, visitsFile(payload), `Sync PM visits ${month}`, token, r && r.sha); }
        catch (e) { if (e.status === 409 || e.status === 422) { conflict = true; break; } throw e; }
      }
      if (conflict) continue;
      const delRemote = remote.get('deleted');
      if (!sameSet(data.tombstones || [], delRemote ? delRemote.deleted : [], t => t.id, t => t.at)) {
        const payload = await window.LOCK.enc(data.settings.syncKey, { deleted: data.tombstones || [] });
        try { await ghWriteFile(`${VISITS_DIR}/deleted.json`, visitsFile(payload), 'Sync PM deleted visits', token, delRemote && delRemote.sha); }
        catch (e) { if (e.status === 409 || e.status === 422) continue; throw e; }
      }
      rememberSynced(P.visitJobs(data), data.tombstones || []);
      data.lastVisitSync = new Date().toISOString(); save();
      return true;
    }
    throw new Error('visits keep changing on GitHub, tap Sync now again');
  })();
  try { return await syncing; } finally { syncing = null; }
}
/* Run auto-sync in the background (after visiting recording, on open, after importing visits). Silent without a token. */
function maybeSyncVisits() {
  if (!/^http/.test(location.protocol)) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncVisits().then(ok => { if (ok) render(); }).catch(err => toast('Auto-sync failed: ' + err.message)); }, 800);
}
async function lockFile(f) {
  const b = f.querySelector('button'); b.disabled = true;
  if (!data.settings.syncKey) { data.settings.syncKey = window.LOCK.newKey(); save(); }   // key that locks technician visit files and the sync token copy in this browser
  const content = P.shared(data), sealed = await window.LOCK.seal(content, team), text = JSON.stringify(sealed, null, 1) + '\n';
  const token = await ghToken();
  if (token && /^http/.test(location.protocol)) {
    try {
      await ghPublishFile(DB_FILE, text, 'Update PM database', token);
      data.dbSaved = sealed.saved;
      master = { ...content, team: { changed: team.changed, users: team.users.map(({ id, name, role, pages }) => ({ id, name, role, pages })) } };
      P.checkPending(data, master); rememberSynced(P.visitJobs(data), data.tombstones || []); save();
      b.disabled = false; render(); return toast('Database saved to GitHub directly. Devices will sync');
    } catch (err) { toast('Direct save failed (' + err.message + '). Downloading the file instead'); }
  }
  b.disabled = false;
  download('database.json', [text], 'application/json'); toast('Locked file downloaded. Now upload it to GitHub');
}

// ---------- Users and page access ----------
const PAGES = { dashboard: 'Dashboard', record: 'Record visit', machines: 'Machines', settings: 'Settings' };
const isAdmin = () => !!team, can = p => isAdmin() || p === 'settings' || me.pages.includes(p), adminOnly = html => isAdmin() ? html : '';   // Settings stays open to every signed-in user; technicians only see the sync card there
/* User changes that are not on GitHub yet are kept on this device, locked with the admin key. */
const TEAM_KEY = 'arifpm-team', teamPending = () => team.changed !== master.team.changed;
async function loadTeam() {
  let d; try { d = await window.LOCK.dec(team.adminKey, JSON.parse(localStorage.getItem(TEAM_KEY))); } catch { return; }
  if (d.changed === master.team.changed) return;
  if (d.seen.includes(master.team.changed)) team = d; else toast('User changes on this device were replaced by newer ones from GitHub');
}
async function saveTeam(users) {
  team = { ...team, users, seen: [...(team.seen || []), team.changed], changed: new Date().toISOString() };
  try { localStorage.setItem(TEAM_KEY, JSON.stringify(await window.LOCK.enc(team.adminKey, team))); } catch { /* the notice at the top already says saving is blocked */ }
}
/* Takes away links to pages this user cannot open. */
function limitLinks() {
  if (!can('machines')) document.querySelectorAll('[data-act=excel]').forEach(x => x.remove());   // the export holds every machine
  document.querySelectorAll('#view a[href^="#/"], #sub a[href^="#/"]').forEach(a => { if (can(tabOf(page(a.getAttribute('href'))))) return; if (a.matches('.button, .small')) a.remove(); else a.removeAttribute('href'); });
}
function usersCard() {
  return `<section class="card" id="users"><div class="card-head"><h2>Users and page access</h2><button class="button" data-act="addUser">Add user</button></div>
    <p class="muted">Each user has their own password. It decides which pages they can open.</p>${teamPending() ? '<p class="after"><span class="pill warn">Not on GitHub yet</span> <span class="small muted">These changes start working after you save to GitHub below.</span></p>' : ''}
    ${team.users.map(u => `<div class="record"><span><strong>${e(u.name)}${u.id === me.id ? ' (you)' : ''}</strong><small>${u.role === 'admin' ? 'Super admin · All pages' : `Technician · ${Object.keys(PAGES).filter(p => u.pages.includes(p)).map(p => PAGES[p]).join(', ')}`}</small></span><span class="actions"><button class="button secondary" data-act="editUser" data-k="${e(u.id)}" aria-label="Edit ${e(u.name)}">Edit</button>${u.id === me.id ? '' : `<button class="button danger" data-act="dropUser" data-k="${e(u.id)}" aria-label="Remove ${e(u.name)}">Remove</button>`}</span></div>`).join('')}</section>`;
}
async function userDialog(id) {
  const old = team.users.find(u => u.id === id), u = old || { name: '', role: 'tech', pages: ['dashboard', 'record', 'machines'] }, self = old && id === me.id;
  const v = await ask(old ? `Edit ${u.name}` : 'Add user', `<div class="fields">${field('Name *', 'name', u.name, 'autocomplete="off"')}
    <div class="field"><label for="f_role">Access</label><select id="f_role" name="role"${self ? ' disabled' : ''}>${options([['tech', 'Technician'], ['admin', 'Super admin']], u.role)}</select>${self ? '<div class="help">You cannot change your own access.</div>' : ''}</div>
    <fieldset class="full" id="pagebox"${u.role === 'admin' ? ' hidden' : ''}><legend>Pages this technician can open</legend>${Object.entries(PAGES).map(([k, l]) => `<label class="show"><input type="checkbox" name="p_${k}"${u.pages.includes(k) ? ' checked' : ''}> ${l}${k === 'settings' ? ' (sync and token only)' : k === 'machines' ? ' (view only)' : ''}</label>`).join('')}</fieldset>
    <div class="field full"><label for="f_newpw">${old ? 'New password' : 'Password *'}</label><div class="withbtn"><input id="f_newpw" name="newpw" value="${old ? '' : window.LOCK.newPassword()}" autocomplete="off" autocapitalize="off" spellcheck="false"${old ? ' placeholder="Leave empty to keep the current one"' : ''}><button type="button" class="button secondary" data-act="newPw">Create password</button></div><div class="help">At least 12 characters. A created password is the safest choice, because the locked file is public.</div></div></div>`, old ? 'Save user' : 'Add user', {
    check: async x => {
      const pw = x.newpw.trim(), role = x.role || u.role;
      if (!x.name.trim()) return 'Enter a name.';
      if (team.users.some(y => y.id !== id && y.name.toLowerCase() === x.name.trim().toLowerCase())) return 'Another user already has this name.';
      if (role === 'tech' && !Object.keys(PAGES).some(p => x['p_' + p])) return 'Choose at least one page.';
      if ((!old || pw) && pw.length < 12) return 'Use at least 12 characters for the password.';
      if (pw) { const o = await window.LOCK.owner(team, pw); if (o && o.id !== id) return 'Another user already has this password. Create a different one.'; }
      return '';
    } });
  if (!v) return;
  const pw = v.newpw.trim(), role = v.role || u.role, out = { ...u, id: id || crypto.randomUUID().slice(0, 8), name: v.name.trim(), role, pages: role === 'admin' ? [] : Object.keys(PAGES).filter(p => v['p_' + p]) };
  if (pw) await window.LOCK.setPassword(team, out, pw);
  await saveTeam(old ? team.users.map(x => x.id === id ? out : x) : [...team.users, out]); render();
  if (!pw) return toast('User saved');
  await ask(`Password for ${out.name}`, `<p>Write it down or copy it now. It is not shown again.</p><p class="pw" id="pwshow">${e(pw)}</p><p class="muted">It starts working after you save to GitHub.${old ? ' Until then the old password still works.' : ''}</p>`, 'Copy and close', { cancel: 'Close', check: async () => { try { await navigator.clipboard.writeText(pw); toast('Password copied'); return ''; } catch { getSelection().selectAllChildren($('#pwshow')); return 'Copying is blocked here. The password is selected, so copy it by hand, then choose Close.'; } } });
}

// ---------- Dashboard (home page) ----------
const recordRow = (href, title, sub, pill) => `<a class="record" href="${e(href)}"><span><strong>${title}</strong><small>${sub}</small></span>${pill}</a>`;
function dashboard() {
  const all = pool('all'), y = Math.floor(firstMonth() / 12), info = pool('info'), last = saved().slice(0, 5);
  const inYear = data.jobs.filter(j => !j.extra && j.status !== 'skipped' && +j.date.slice(0, 4) === y && mach(j.machineId)), done = inYear.filter(P.isDone).length, pct = inYear.length ? Math.round(done / inYear.length * 100) : 0;
  const byModel = Object.entries(all.reduce((a, m) => (a[m.model] = (a[m.model] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]), most = byModel[0] ? byModel[0][1] : 1;
  const war = [['active', 'Active'], ['soon', 'Ending in 90 days'], ['expired', 'Expired'], ['unknown', 'No date']].map(([k, l]) => [k, l, all.filter(m => P.warranty(m, now).key === k).length]).filter(x => x[2]);
  hero('Dashboard', `${P.fmtDay(now)} · Signed in as ${e(me.name)}`);
  return `<div class="bar"><div><strong>${plural(all.length, 'asset')} loaded</strong><small>Synced with the shared database${data.dbSaved ? ` · ${savedDay(data.dbSaved)}` : ''}.</small></div><div class="bar-actions"><button class="button secondary" data-act="syncNow">Sync now</button><button class="button secondary" data-act="excel">Export to Excel</button><a class="button" href="#/record">Record visit</a></div></div>
  <section class="card progress"><div class="card-head"><h2>PM completed in ${y}</h2><span class="help">${pct}% of the year plan</span></div><b>${done}<em> / ${inYear.length}</em></b><div class="track" aria-hidden="true"><i style="width:${pct}%"></i></div></section>
  <div class="halves"><section class="card"><div class="card-head"><h2>Machines by model</h2><a class="small" href="#/machines/all">All machines</a></div><dl class="bars">${byModel.map(([m, n]) => `<div><dt>${e(m)}</dt><dd><i style="width:${(n / most * 100).toFixed(1)}%"></i></dd><dd>${n}</dd></div>`).join('')}</dl></section>
  <div class="stack"><section class="card"><div class="card-head"><h2>Warranty</h2></div><div class="split" aria-hidden="true">${war.map(([k, , n]) => `<i class="${k}" style="flex:${n}"></i>`).join('')}</div>${war.map(([k, l, n]) => `<a class="wrow" href="#/machines/${k}"><i class="${k}"></i><span>${l}</span><b>${n}</b></a>`).join('')}</section>
  ${info.length ? `<section class="card"><div class="card-head"><h2>Needs attention</h2></div>${recordRow('#/machines/info', `${plural(info.length, 'machine')} with missing details`, 'Warranty date or contact number', '<span class="pill warn">Incomplete</span>')}</section>` : ''}</div></div>
  ${last.length ? `<section class="card"><div class="card-head"><h2>Latest saved visits</h2><a class="small" href="#/record">All saved visits</a></div>${last.map(savedRow).join('')}</section>` : ''}`;
}

// ---------- Record visit ----------
let formJob = '';   // planned PM or saved visit the form was opened for
let showAll = false, formSign = '', formTechSign = '';   // customer and technician signatures drawn on the pads, kept with the form until submit
let assetModel = '';   // model filter in Record visit ('' = all models)
const TECHNICIANS = ['Arif', 'Domo', 'Syahmi', 'Hafizi', 'Azwan'];   // choices in the Record visit dropdown
const blank = () => ({ tasks: {}, pages: '', result: '', parts: '', notes: '', tech: '', techSign: '', rep: '', custSign: '', doneOn: now });
const RESULT_PILL = { ok: ['ok', 'Completed'], follow: ['warn', 'Follow-up required'], unable: ['warn', 'Unable to complete'] };
const resultPill = j => `<span class="pill ${RESULT_PILL[j.report.result][0]}">${RESULT_PILL[j.report.result][1]}</span>`;
function record(arg) {
  const j = arg && job(arg), m = mach(j ? j.machineId : arg), n = data.machines.filter(x => !x.retired).length, edit = j && j.status === 'done';
  formJob = j && j.status !== 'skipped' ? j.id : '';
  const r = { ...blank(), ...(edit ? { ...j.report, doneOn: j.doneOn } : m && data.drafts[m.id]) };
  formSign = r.custSign || ''; formTechSign = r.techSign || '';
  const techs = [...TECHNICIANS];   // keep a previously saved technician visible if it is not in the list
  if (r.tech && !techs.includes(r.tech)) techs.push(r.tech);
  const models = [...new Set(data.machines.filter(x => !x.retired && x.model).map(x => x.model))].sort();
  const assets = data.machines.filter(x => (!x.retired || x === m) && (!assetModel || x.model === assetModel || x === m));   // the opened asset always stays in the list
  hero('Preventive maintenance', 'Record a service visit against an asset in the Epson equipment database.');
  return `<div class="bar"><div><strong>${n ? `${plural(n, 'asset')} loaded` : 'Connect the asset database'}</strong><small>${n ? 'Stored in this browser. Nothing is uploaded.' : 'Choose Database Epson.xlsx. It is read in this browser and is not uploaded.'}</small></div><div class="bar-actions">${adminOnly('<button class="button secondary" data-act="import">Choose workbook</button>')}<button class="button secondary" data-act="excel"${n ? '' : ' disabled'}>Export to Excel</button></div></div>
  <form id="pm" class="grid" novalidate><section class="card">
    <h2 class="section-title"><span class="step">01</span> Asset &amp; visit</h2>
    <div class="fields">
      <div class="field"><label for="assetmodel">Filter by model</label><select id="assetmodel" name="assetmodel">${options([['', 'All models'], ...models], assetModel)}</select></div>
      <div class="field full"><label for="asset">Find asset by customer, location, model or serial number *</label><select id="asset" name="asset"${n && !edit ? '' : ' disabled'}>${n ? options([['', assets.length ? 'Search and select an asset' : 'No assets for this model'], ...assets.map(x => [x.id, [x.customer, x.model, x.serial, x.location].join(' · ')])], m ? m.id : '') : '<option value="">Choose workbook first</option>'}</select><div class="help">Select a matching asset to fill its database details. Use the model filter to narrow the list.</div></div>
      ${field('Maintenance date *', 'doneOn', r.doneOn, `type="date" min="${minDate}" max="${maxDate}"`)}
      <div class="field"><label for="f_tech">Technician *</label><select id="f_tech" name="tech">${options([['', 'Select technician'], ...techs], r.tech)}</select></div>
      ${field('Page counter / meter', 'pages', r.pages, 'type="number" min="0" inputmode="numeric" placeholder="Current reading"')}
    </div>
    <div id="summary">${m ? assetSummary(m) : ''}</div>
    <h2 class="section-title next"><span class="step">02</span> Maintenance checklist</h2>
    <div class="checklist">${P.TASKS.map(([k, t]) => `<div class="check" data-k="${k}"><label><input type="checkbox" name="t_${k}"${r.tasks[k] ? ' checked' : ''}><span>${t}</span></label><select name="s_${k}" aria-label="Result: ${t}">${options(Object.entries(P.TASK_RESULT), r.tasks[k] || 'done')}</select></div>`).join('')}</div>
    <div class="fields after">
      <div class="field"><label for="f_result">Overall result *</label><select id="f_result" name="result">${options([['', 'Select result'], ...Object.entries(P.RESULTS)], r.result)}</select></div>
      ${field('Parts / consumables used', 'parts', r.parts, 'placeholder="Part, quantity or none"')}
      <div class="field full"><label for="f_notes">Findings and follow-up notes</label><textarea id="f_notes" name="notes" placeholder="Record faults found, recommendations or next steps">${e(r.notes)}</textarea></div>
    </div>
    <h2 class="section-title next"><span class="step">03</span> Signatures</h2>
    <div class="fields after">
      <div class="field full"><label>Technician signature</label><div class="signbox"><canvas id="techsignpad" width="720" height="260" aria-label="Technician signature pad"></canvas></div><div class="help">Technician signs here after completing the checklist. Optional.</div><div class="actions after"><button type="button" class="button secondary" id="techsignclear">Clear signature</button></div></div>
      ${field('Customer representative name', 'rep', r.rep || '', 'placeholder="Name of person who received the service"')}
      <div class="field full"><label>Customer signature</label><div class="signbox"><canvas id="signpad" width="720" height="260" aria-label="Customer signature pad"></canvas></div><div class="help">Ask the customer to sign on this device. Optional — leave blank if the customer cannot sign.</div><div class="actions after"><button type="button" class="button secondary" id="signclear">Clear signature</button></div></div>
    </div></section>
    <aside class="card side"><h2 class="section-title">Visit summary</h2>
      <div class="stat"><span>Assets loaded</span><b>${n || '—'}</b></div>
      <div class="stat"><span>Checklist marked</span><b id="marked">${Object.keys(r.tasks).length} / ${P.TASKS.length}</b></div>
      <div class="stat"><span>Saved visits</span><b>${saved().length}</b></div>
      <span class="pill ${n ? 'ok' : ''}">${edit ? 'Editing a saved visit' : n ? 'Workbook ready' : 'No workbook selected'}</span>
      <p class="err" role="alert" id="pmerr" hidden></p>
      <button class="button"${n ? '' : ' disabled'}>${edit ? 'Save changes' : 'Submit maintenance record'}</button>
      <div class="note">Saved in this browser. Use “Send my visits to super admin” below so the super admin receives them too.</div></aside></form>
  ${savedCard()}`;
}
const savedRow = j => { const m = mach(j.machineId); return recordRow('#/job/' + encodeURIComponent(j.id), `${e(m.customer)} · ${e(m.model)} · ${e(m.serial)}`, `${P.fmtDate(j.doneOn)} · ${e(j.report.tech)} · ${P.RESULTS[j.report.result]}`, resultPill(j)); };
function savedCard() {
  const js = saved(), list = showAll ? js : js.slice(0, 12);
  return `<section class="card" id="saved"><div class="card-head"><h2>Saved visits</h2><span class="help">Stored in this browser</span></div>${list.length ? list.map(savedRow).join('') : '<div class="empty">No visits saved yet. Select an asset and record the service checklist.</div>'}${js.length ? `<div class="actions after"><button class="button secondary" data-act="exportVisits">Send my visits to super admin</button></div>` : ''}${js.length > list.length ? `<div class="actions after"><button class="button secondary" data-act="showAll">Show all ${js.length} visits</button></div>` : ''}</section>`;
}
function assetSummary(m) {
  const next = nextOpen(m.id);
  return facts([['Customer', e(m.customer)], ['Region', e(m.region)], ['Location', e(m.location)], ['Model', e(m.model)], ['Serial number', e(m.serial)], ['Warranty expiry', `${P.fmtDate(m.expiry) || 'No date'} ${warrantyPill(m)}`], ['Contact', e(m.contact)], ['Next planned PM', next ? P.fmtDate(next.date) : 'None']]);
}
function readForm(f) {
  const v = Object.fromEntries(new FormData(f)), tasks = {};
  P.TASKS.forEach(([k]) => { if (v['t_' + k]) tasks[k] = v['s_' + k]; });
  return { tasks, pages: v.pages, result: v.result, parts: v.parts.trim(), notes: v.notes.trim(), tech: v.tech.trim(), techSign: formTechSign || '', rep: (v.rep || '').trim(), custSign: formSign || '', doneOn: v.doneOn };
}
const hasWork = r => Object.keys(r.tasks).length || r.pages || r.result || r.parts || r.notes || r.techSign || r.rep || r.custSign;
const editing = () => formJob && job(formJob)?.status === 'done';
/* Keep half-filled forms, one per asset, so closing the browser loses nothing. */
function draft() {
  const f = $('#pm'); if (!f) return; const r = readForm(f), id = f.asset.value;
  $('#marked').textContent = `${Object.keys(r.tasks).length} / ${P.TASKS.length}`;
  if (!id || editing()) return;
  if (hasWork(r)) data.drafts[id] = r; else delete data.drafts[id];
  save();
}
/* Each pad exports a small JPEG on a white ground, so it stays light in the saved visit and prints/PDFs cleanly. */
function captureSign(cv) {
  const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height;
  const x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.drawImage(cv, 0, 0);
  return t.toDataURL('image/jpeg', 0.65);
}
function wirePad(cvId, clearId, initial, set) {
  const cv = $(cvId); if (!cv || cv.dataset.ready) return; cv.dataset.ready = '1';
  const ctx = cv.getContext('2d'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = '#17406b';
  if (initial) { const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, cv.width, cv.height); img.src = initial; }
  let down = false, last = null;
  const pos = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) * cv.width / r.width, (ev.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', ev => { ev.preventDefault(); down = true; last = pos(ev); try { cv.setPointerCapture(ev.pointerId); } catch { /* mouse only */ } ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(last[0] + 0.1, last[1] + 0.1); ctx.stroke(); });
  cv.addEventListener('pointermove', ev => { if (!down) return; const p = pos(ev); ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); last = p; });
  const end = () => { if (!down) return; down = false; set(captureSign(cv)); draft(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  const clear = $(clearId); if (clear) clear.onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); set(''); draft(); toast('Signature cleared'); };
}
function initSignpad() {
  wirePad('#techsignpad', '#techsignclear', formTechSign, v => { formTechSign = v; });
  wirePad('#signpad', '#signclear', formSign, v => { formSign = v; });
}
let assetWas = '';
function pickAsset(id) {
  const r = readForm($('#pm'));
  if (id && data.drafts[id]) { go('#/record/' + id); return; }              // continue that asset's saved draft
  if (assetWas && data.drafts[assetWas]) delete data.drafts[assetWas];      // same work, corrected asset
  if (id && hasWork(r)) data.drafts[id] = r;
  assetWas = id; formJob = ''; save();
  $('#summary').innerHTML = id ? assetSummary(mach(id)) : '';
  try { history.replaceState(null, '', '#/record' + (id ? '/' + id : '')); } catch { /* embedded viewer */ }
}
/* Rebuild the asset list for the chosen model, keeping the currently opened asset selectable. */
function refreshAssetOptions() {
  const sel = $('#asset'); if (!sel) return;
  const j = formJob && job(formJob), m = (j && mach(j.machineId)) || (sel.value && mach(sel.value));
  const list = data.machines.filter(x => (!x.retired || x === m) && (!assetModel || x.model === assetModel || x === m));
  sel.innerHTML = options([['', list.length ? 'Search and select an asset' : 'No assets for this model'], ...list.map(x => [x.id, [x.customer, x.model, x.serial, x.location].join(' · ')])], m ? m.id : '');
}
function submit(f) {
  const r = readForm(f), id = f.asset.value || (editing() ? job(formJob).machineId : ''), m = mach(id), miss = r.result === 'unable' ? [] : P.TASKS.map(t => t[0]).filter(k => !r.tasks[k]);
  const prev = m && jobsOf(id).filter(j => j.status === 'done' && j.id !== formJob && j.report.pages && j.doneOn <= r.doneOn).sort((a, b) => b.doneOn.localeCompare(a.doneOn))[0];
  const [msg, el] = !m ? ['Select an asset first.', 'asset'] : !r.doneOn ? ['Enter the maintenance date.', 'doneOn'] : r.doneOn > maxDate ? ['Enter the maintenance date. It cannot be more than 5 years ahead.', 'doneOn'] : !r.tech ? ['Select the technician.', 'tech']
    : r.pages && prev && +r.pages < +prev.report.pages ? [`The page counter was ${num(prev.report.pages)} on ${P.fmtDate(prev.doneOn)}. It cannot be lower now.`, 'pages']
    : !r.result ? ['Select the overall result.', 'result'] : miss.length ? [`Tick the ${plural(miss.length, 'task')} marked in red. Use N/A if a task does not apply.`, 't_' + miss[0]]
    : !r.notes && (r.result !== 'ok' || Object.values(r.tasks).includes('issue')) ? ['Describe the issue in Findings and follow-up notes.', 'notes'] : [];
  f.querySelectorAll('.check').forEach(x => x.classList.toggle('miss', el === 't_' + miss[0] && miss.includes(x.dataset.k)));
  $('#pmerr').hidden = !msg; $('#pmerr').textContent = msg || '';
  if (msg) { f.elements[el].focus(); f.elements[el].scrollIntoView({ block: 'center' }); if (matchMedia('(max-width: 760px)').matches) toast(msg); return; }
  const { doneOn, ...report } = r, wasEdit = editing(), old = wasEdit ? job(formJob).report : {};
  const j = P.recordVisit(data, { machineId: id, jobId: formJob, doneOn, report: { ...old, ...report }, stamp: Date.now() });
  j.savedAt = new Date().toISOString(); delete j.report.minutes;   // time-on-site was removed; drop it from edited old visits too
  if (!data.settings.technicians.includes(r.tech)) data.settings.technicians.push(r.tech);
  save(); maybeSyncVisits(); toast(`Visit saved for ${m.customer}, ${m.model}`);
  go(wasEdit ? '#/job/' + encodeURIComponent(j.id) : '#/record'); scrollTo(0, 0);
}

const firstMonth = () => Math.max(P.monthIdx(data.settings.planStart || now), P.monthIdx(now));
const areaNames = () => { const have = new Set(data.machines.map(m => m.area)); return [...P.AREAS.map(a => a.name).filter(a => have.delete(a)), ...have]; };

// ---------- Year plan (Excel sheet) ----------
function yearRows() {
  const map = new Map();
  data.machines.filter(m => !m.retired).forEach(m => { const k = P.siteKey(m); if (!map.has(k)) map.set(k, { customer: m.customer, site: m.site, area: m.area, n: 0, cells: {} }); map.get(k).n++; });
  visits(data.jobs).forEach(v => { const r = map.get(v.customer + ' · ' + v.site), i = P.monthIdx(v.date); if (r) (r.cells[i] = r.cells[i] || []).push(v); });
  return [...map.values()].sort((a, b) => a.area.localeCompare(b.area) || P.placeOrder(a.site) - P.placeOrder(b.site) || a.customer.localeCompare(b.customer));
}

// ---------- Visit ----------
function visit(key) {
  const v = visits(data.jobs).find(x => x.key === key);
  if (!v) return notFound();
  const c = contacts(v.machines), open = v.jobs.filter(j => j.status === 'open'), off = P.dayOff(v.date, P.stateOf(v.region), data.settings.daysOff);
  hero(v.customer, `${v.machines.length === 1 ? back('#/machine/' + v.machines[0].id, v.machines[0].serial) : back('#/machines', 'Machines')} · ${e(v.site)} · ${P.fmtDay(v.date)}`);
  return `<div class="bar"><div><strong>${c.length ? c.map(x => `${e(x.name)} ${e(x.phone)}`).join(' / ') : 'No contact number'}</strong><small>${off ? `This date is not a working day: ${e(off)}.` : c.length ? 'Confirm the date with the customer before you go.' : 'Add it on the machine page.'}</small></div>
    <div class="bar-actions">${c.map(x => `<a class="button secondary" href="tel:${x.phone}">Call ${e(x.name)}</a><a class="button secondary" target="_blank" rel="noopener" href="https://wa.me/6${x.phone}?text=${encodeURIComponent(`Hi ${x.name}, we would like to service the Epson printer${v.machines.length > 1 ? 's' : ''} at ${v.customer} (${v.site}) on ${P.fmtDay(v.date)}. Is this date OK for you?`)}">WhatsApp ${e(x.name)}</a>`).join('')}${open.length ? `<button class="button secondary" data-act="move" data-k="${e(key)}">Change date</button>` : ''}<button class="button secondary" data-act="printVisit" data-k="${e(key)}">Print forms</button><button class="button secondary" data-act="pdfVisit" data-k="${e(key)}">PDF</button>${c.length && v.jobs.some(j => j.status === 'done') ? `<button class="button secondary" data-act="waVisit" data-k="${e(key)}">WhatsApp report</button>` : ''}</div></div>
  <section class="card"><div class="card-head"><h2>${plural(v.jobs.length, 'machine')}</h2>${visitPill(v)}</div><div class="scroll"><table class="cards"><thead><tr><th>Location</th><th>Model</th><th>Serial number</th><th>Warranty</th><th>PM</th><th></th></tr></thead><tbody>${v.jobs.map((j, i) => { const m = v.machines[i], id = e(encodeURIComponent(j.id)); return `<tr><td><b>${e(m.location)}</b></td><td>${e(m.model)}</td><td><a href="#/machine/${m.id}">${e(m.serial)}</a></td><td data-l="Warranty">${warrantyPill(m)}</td><td data-l="PM">${jobPill(j)}</td><td><div class="actions">${j.status === 'open' ? `<button class="button danger" data-act="skip" data-k="${e(j.id)}" aria-label="Skip PM for ${e(m.model)}, ${e(m.location)}">Skip</button><a class="button" href="#/record/${id}">${started(j) ? 'Continue' : 'Record visit'}</a>` : `<a class="button secondary" href="#/job/${id}">View</a>`}</div></td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function jobPill(j) {
  if (j.status === 'done') return resultPill(j);
  if (j.status === 'skipped') return '<span class="pill">Skipped</span>';
  return isLate(j) ? '<span class="pill late">Overdue</span>' : started(j) ? '<span class="pill warn">In progress</span>' : '<span class="pill">Planned</span>';
}
function notFound() { hero('Not found'); return `<section class="card"><div class="empty">This item was moved or removed. ${back('#/machines', 'Go to machines')}</div></section>`; }

// ---------- Saved report ----------
function jobView(id) {
  const j = job(id), m = j && mach(j.machineId);
  if (!m) return notFound();
  if (j.status === 'open') return record(id);
  const r = j.report || {}, k = e(id), skipped = j.status === 'skipped';
  hero(`${m.customer}, ${m.model}`, `${back('#/record', 'Record visit')} · ${back('#/machine/' + m.id, m.serial)} · ${e(m.location)}`);
  return `<div class="bar"><div><strong>${skipped ? `Skipped PM, ${P.fmtDate(j.date)}` : P.RESULTS[r.result]}</strong><small>${skipped ? e(j.reason) || 'No reason given' : `${P.fmtDate(j.doneOn)} by ${e(r.tech)}`}</small></div><div class="bar-actions">${skipped ? `<button class="button secondary" data-act="unskip" data-k="${k}">Plan again</button>` : `<button class="button secondary" data-act="printJob" data-k="${k}">Print report</button><button class="button secondary" data-act="pdfJob" data-k="${k}">PDF</button>${P.parseContacts(m.contact)[0] ? `<button class="button secondary" data-act="waPdf" data-k="${k}">WhatsApp report</button>` : ''}<a class="button secondary" href="#/record/${e(encodeURIComponent(id))}">Edit</a>${j.extra ? `<button class="button danger" data-act="remove" data-k="${k}">Delete</button>` : `<button class="button danger" data-act="undo" data-k="${k}">Undo</button>`}`}</div></div>
  ${skipped ? '' : `<section class="card"><h2 class="section-title">Visit details</h2>${facts([['Page counter', num(r.pages)], ['Parts used', e(r.parts)], r.colour && ['Colour pages', num(r.colour)], r.rep && ['Customer representative', e(r.rep)], ['Notes', e(r.notes), true]], 'three')}</section>
  <section class="card"><h2 class="section-title">Maintenance checklist</h2>${P.TASKS.map(([t, l]) => `<div class="record"><strong>${l}</strong><span class="pill ${{ done: 'ok', issue: 'warn' }[r.tasks[t]] || ''}">${P.TASK_RESULT[r.tasks[t]] || 'Not marked'}</span></div>`).join('')}</section>`}`;
}

// ---------- Machines ----------
let q = '', wf = 'all';
const TESTS = { all: ['All', () => 1], active: ['Warranty active', m => P.warranty(m, now).key === 'active'], expired: ['Warranty expired', m => P.warranty(m, now).key === 'expired'], soon: ['Expiring in 90 days', m => P.warranty(m, now).key === 'soon'], unknown: ['No warranty date', m => P.warranty(m, now).key === 'unknown'], info: ['Missing details', m => P.missingInfo(m).length], follow: ['Needs follow-up', m => { const j = lastVisit(m.id); return j && j.report.result !== 'ok'; }], retired: ['Removed', m => m.retired] };
const pool = f => data.machines.filter(m => (f === 'retired' || !m.retired) && TESTS[f][1](m));
function machines(arg) {
  if (TESTS[arg]) wf = arg;
  const n = pool('all').length;
  hero('Machines', 'Warranty and contacts for every asset.');
  return `<div class="bar"><div><strong>${plural(n, 'asset')} loaded</strong><small>Stored in this browser. Nothing is uploaded.</small></div><div class="bar-actions">${adminOnly('<button class="button secondary" data-act="addMachine">Add new record</button>')}<button class="button secondary" data-act="excel">Export to Excel</button></div></div>
  <section class="card"><div class="field"><label for="q">Find asset by customer, location, model or serial number</label><input id="q" type="search" value="${e(q)}" data-in="q"></div>
  <div class="chips">${Object.keys(TESTS).map(k => { const c = pool(k).length; return c || k === 'all' || k === wf ? `<button data-act="wf" data-k="${k}" aria-pressed="${wf === k}">${TESTS[k][0]} (${c})</button>` : ''; }).join('')}</div>
  <div id="mlist">${machineTable()}</div></section>`;
}
function machineTable() {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = pool(wf).filter(m => { const t = [m.customer, m.region, m.location, m.model, m.serial, m.contact].join(' ').toLowerCase(); return words.every(w => t.includes(w)); });
  if (!list.length) return '<div class="empty">No machines match. Clear the search or choose another filter.</div>';
  return `<div class="scroll"><table class="cards"><thead><tr><th>Customer</th><th>Model</th><th>Contact</th><th>Warranty until</th></tr></thead><tbody>${list.map(m => { const c = P.parseContacts(m.contact)[0]; return `<tr><td><a href="#/machine/${m.id}">${e(m.customer)}</a><br><span class="muted">${e(m.location)}${m.location !== m.region ? ', ' + e(m.region) : ''}</span></td><td>${e(m.model)}<br><span class="muted">${e(m.serial)}</span></td><td>${c ? `${e(c.name)}<br><span class="muted">${e(c.phone)}</span>` : '<span class="err">Missing</span>'}</td><td data-l="Warranty">${m.expiry ? P.fmtDate(m.expiry) + ' ' : ''}${warrantyPill(m)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function machineView(id) {
  const m = mach(id); if (!m) return notFound();
  const js = jobsOf(id).sort((a, b) => a.date.localeCompare(b.date)), done = js.filter(j => j.status === 'done').sort((a, b) => a.doneOn.localeCompare(b.doneOn));
  const read = done.filter(j => j.report.pages); let avg = ''; if (read.length > 1) { const a = read[0], b = read.at(-1), d = P.daysBetween(a.doneOn, b.doneOn); if (d > 0) avg = num(Math.round((b.report.pages - a.report.pages) / d * 30.4)); }
  const miss = P.missingInfo(m), info = P.modelInfo(m.model);
  hero(`${m.customer}, ${m.location}`, `${back('#/machines', 'Machines')} · ${e(m.model)} · ${e(m.serial)}`);
  return `<div class="bar"><div><strong>${miss.length ? `Missing: ${miss.join(', ')}` : 'Details complete'}</strong><small>PM every ${plural(P.intervalOf(m, data.settings), 'month')}</small></div><div class="bar-actions">${m.retired ? adminOnly(`<button class="button secondary" data-act="unretire" data-k="${id}">Return to schedule</button>`) : `<a class="button" href="#/record/${id}">Record visit</a>`}${adminOnly(`<button class="button secondary" data-act="editMachine" data-k="${id}">Edit</button>${m.retired ? '' : `<button class="button danger" data-act="retire" data-k="${id}">Remove</button>`}`)}</div></div>
  <section class="card"><h2 class="section-title">Asset details</h2>${facts([['Region', e(m.region)], ['Area', e(m.area)], ['Contact', e(m.contact)], ['Warranty start', P.fmtDate(m.start)], ['Warranty expiry', `${P.fmtDate(m.expiry) || 'No date'} ${warrantyPill(m)}`], m.pageLimit && ['Warranty page limit', num(m.pageLimit)], read.length && ['Last page counter', num(read.at(-1).report.pages)], avg && ['Average pages a month', avg], info.box && ['Maintenance box code', info.box], info.rollers && ['Paper feed roller codes', info.rollers, true]], 'three')}</section>
  <section class="card"><h2 class="section-title">PM dates</h2>${js.length ? `<div class="scroll"><table class="cards"><thead><tr><th>Planned</th><th>Status</th><th>Completed</th><th>Page counter</th><th>Technician</th></tr></thead><tbody>${js.map(j => { const d = j.status === 'done', l = e(encodeURIComponent(j.id)); return `<tr><td><a href="${j.status === 'open' ? e(visitLink({ key: j.date + '|' + P.siteKey(m) })) : '#/job/' + l}">${P.fmtDay(j.date)}</a></td><td>${jobPill(j)}</td><td${d ? ' data-l="Completed"' : ''}>${d ? P.fmtDate(j.doneOn) : ''}</td><td${d ? ' data-l="Page counter"' : ''}>${d ? num(j.report.pages) || 'Not recorded' : ''}</td><td>${d ? e(j.report.tech) : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">No PM dates.</div>'}</section>`;
}
const cleanSerial = s => s.toUpperCase().replace(/\s/g, '');
/* Marks a record as not on GitHub yet. */
const touch = id => { data.pending[id] = data.pending[id] || 'edit'; };
/* Remembers a deleted visit so the deletion travels with the next sync instead of the visit coming back. */
const tombstone = id => { data.tombstones = [...(data.tombstones || []).filter(t => t.id !== id), { id, at: new Date().toISOString() }]; };
/* Saved visits changed on this device that the shared database does not have yet. */
function pendingVisits() {
  const inDb = new Map(((master && master.visits) || []).map(j => [j.id, j])), ids = new Set();
  P.visitJobs(data).forEach(j => { const r = inDb.get(j.id); if (!r || JSON.stringify(r) !== JSON.stringify(j)) ids.add(j.id); });
  (data.tombstones || []).forEach(t => { const r = inDb.get(t.id); if (r && (!r.savedAt || t.at > r.savedAt)) ids.add(t.id); });
  return ids.size;
}
async function machineDialog(m) {
  const isNew = !m; m = m || { customer: '', region: '', location: '', model: '', serial: '', start: '', expiry: '', contact: '' };
  const contacts = P.parseContacts(m.contact || ''), c0 = contacts[0] || { name: (m.contact || '').trim(), phone: '' };
  const v = await ask(isNew ? 'Add new record' : 'Edit record', `${isNew ? `<p class="muted">Record No. ${P.nextNo(data)} in the database. PM dates are planned for you.</p>` : ''}<div class="fields">
    ${field('Customer (end user) *', 'customer', m.customer, 'list="dl1"')}<datalist id="dl1">${options([...new Set(data.machines.map(x => x.customer))])}</datalist>
    <div class="field"><label for="f_region">Region</label><select id="f_region" name="region">${options([['', 'Choose region'], ...new Set([...P.AREAS.map(a => a.name), ...data.machines.map(x => x.region).filter(Boolean).filter(r => !['cheras', 'n9', 'shah alam'].includes(r.trim().toLowerCase())), ...(m.region ? [m.region] : [])])], m.region)}</select></div>
    ${field('Location or department', 'location', m.location)}
    ${field('Model *', 'model', m.model, 'list="dl3"')}<datalist id="dl3">${options(Object.keys(P.MODELS))}</datalist>
    ${field('Serial number *', 'serial', m.serial, isNew ? 'autocapitalize="characters" spellcheck="false"' : 'readonly')}
    ${field('Contact name', 'contactName', c0.name)}${field('Contact number', 'contactNumber', c0.phone, 'placeholder="0123456789"')}
    ${field('Warranty start', 'start', m.start, `type="date" min="${minDate}" max="${maxDate}"`)}${field('Warranty end', 'expiry', m.expiry, `type="date" min="${minDate}" max="${maxDate}"`)}
    ${field('Area', 'area', '')}
</div>`, isNew ? 'Add record' : 'Save', {
    check: v => !v.customer.trim() || !v.model.trim() || !v.serial.trim() ? 'Customer, model and serial number are required.' : isNew && !/^[A-Z0-9-]+$/.test(cleanSerial(v.serial)) ? 'Use only letters, numbers and dashes in the serial number.' : isNew && mach(cleanSerial(v.serial)) ? `This serial number is already in the database (${mach(cleanSerial(v.serial)).customer}).` : v.start && v.expiry && v.expiry < v.start ? 'Warranty end is before warranty start.' : '' });
  if (!v) return;
  Object.keys(v).forEach(k => { v[k] = v[k].trim(); });
  const extras = contacts.slice(1).map(c => c.name && c.phone ? `${c.name} | ${c.phone}` : c.name || c.phone);
  v.contact = [v.contactNumber ? (v.contactName ? `${v.contactName} | ${v.contactNumber}` : v.contactNumber) : v.contactName, ...extras].filter(Boolean).join(' / ');
  delete v.contactName; delete v.contactNumber;
  const serial = isNew ? cleanSerial(v.serial) : m.serial, loc = P.locate(v.region, v.location), same = !isNew && v.region === m.region && v.location === m.location;
  const out = { ...m, ...v, model: v.model.toUpperCase(), serial, id: isNew ? serial : m.id, ...(isNew && { no: P.nextNo(data) }), site: same ? m.site : loc.site, area: v.area || (same ? m.area : loc.area) };
  const changed = isNew || out.area !== m.area || String(out.interval || '') !== String(m.interval || '') || out.model !== m.model;
  if (isNew) { data.machines.push(out); data.pending[serial] = 'new'; } else { touch(m.id); if (changed) data.jobs = data.jobs.filter(j => j.machineId !== m.id || j.status !== 'open' || j.date <= now || j.pinned); data.machines[data.machines.findIndex(x => x.id === m.id)] = out; }
  P.plan(data, now, { keepOpen: true }); save(); toast(isNew ? `Record No. ${out.no} added` : 'Record saved');
  if (isNew && page(location.href) !== 'settings') location.hash = '#/machine/' + serial; else render();
}

// ---------- Settings ----------
function databaseCard() {
  const ids = Object.keys(data.pending).filter(mach), list = ids.slice(0, 10), n = pool('all').length;
  return `<section class="card" id="db"><div class="card-head"><h2>Database</h2><span class="help">${box ? `Last saved to GitHub ${savedDay(box.saved)}` : ''}</span></div>
    <div class="addrow"><p class="muted">${plural(n, 'record')}. Add a printer one at a time here.</p><button class="button" data-act="addMachine">Add new record</button></div>
    ${ids.length ? `<h3 class="after">Not on GitHub yet (${ids.length})</h3>${list.map(id => { const m = mach(id), isNew = data.pending[id] === 'new'; return `<div class="record"><span><strong><a href="#/machine/${e(id)}">${e(m.customer)} · ${e(m.model)} · ${e(m.serial)}</a></strong><small>${isNew ? 'New record' : 'Changed'}${m.no ? `, No. ${e(m.no)}` : ''}${m.location ? ` · ${e(m.location)}` : ''}</small></span>${isNew ? `<button class="button danger" data-act="dropNew" data-k="${e(id)}" aria-label="Delete ${e(m.customer)}, ${e(m.serial)}">Delete</button>` : ''}</div>`; }).join('')}${ids.length > 10 ? `<p class="help after">And ${ids.length - 10} more.</p>` : ''}` : ''}
  </section>`;
}
function publishCard() {
  const n = Object.keys(data.pending).filter(mach).length, users = teamPending(), visits = pendingVisits(), any = n || users || visits;
  return `<form id="lock" class="card"><div class="card-head"><h2>Save to GitHub</h2>${any ? '<span class="pill warn">Changes waiting</span>' : '<span class="pill ok">Up to date</span>'}</div><p class="muted">${any ? `${[n && plural(n, 'record'), users && 'user changes', visits && plural(visits, 'saved visit')].filter(Boolean).join(' and ')} on this device only. Save to GitHub so every device gets them.` : 'Do this after you add or change records, users or visits.'}</p>
    <div class="actions after"><button class="button${any ? '' : ' secondary'}">${hasTokenRaw() ? '1. Save to GitHub now' : '1. Download locked file'}</button><a class="button secondary" href="${DB_UPLOAD}" target="_blank" rel="noopener">2. Upload it to GitHub (fallback)</a></div><p class="help after">${hasTokenRaw() ? 'A sync token is saved on this device, so step 1 uploads <b>database.json</b> to GitHub directly — no manual upload needed. ' : ''}Without a token: on GitHub, drop in the file and choose Commit changes. The file must be named exactly <b>database.json</b>, not database (1).json. Wait about a minute, then open this site again or tap Sync now to check that it says Up to date.</p></form>`;
}
function logoCard() {
  const logo = data.settings.logo || '';
  return `<section class="card"><div class="card-head"><h2>Report logo</h2>${logo ? '<span class="pill ok">Set</span>' : '<span class="pill warn">Not set</span>'}</div>
  <p class="muted">Shown at the top of generated PDF reports (and printed forms) on every device. JPG or PNG; the image is resized and saved in the shared database.</p>
  ${logo ? `<div class="after"><img src="${e(logo)}" alt="Report logo" style="max-height:64px;width:auto"></div>` : ''}
  <div class="actions after"><button type="button" class="button secondary" data-act="logo">Choose logo image</button>${logo ? '<button type="button" class="button danger" data-act="clearLogo">Remove logo</button>' : ''}</div>
  <p class="help after">After choosing or removing a logo, tap <b>Save to GitHub</b> below (or Sync now with a token) so technicians' devices receive it too.</p></section>`;
}
function syncCard() {
  const visits = pendingVisits(), hasTok = hasTokenRaw();
  return `<section class="card"><div class="card-head"><h2>Sync between devices</h2><span class="pill ${visits ? 'warn' : 'ok'}">${visits ? `${plural(visits, 'visit')} waiting` : 'Up to date'}</span></div>
  <p class="muted">With a token saved below, visits sync automatically between this device and the GitHub repo — on open and right after recording. No super admin handling needed. Database last synced ${data.dbSaved ? savedDay(data.dbSaved) : '—'} · visits auto-sync: <b>${data.lastVisitSync ? savedDay(data.lastVisitSync) : hasTok ? 'waiting for first sync — tap Sync now' : 'not set up yet'}</b>.</p>
  <div class="actions after"><button type="button" class="button secondary" data-act="syncNow">Sync now</button><button type="button" class="button secondary" data-act="exportVisits">Send my visits to super admin</button>${isAdmin() ? '<button type="button" class="button secondary" data-act="importVisits">Import technician visits</button>' : ''}</div>
  <form id="ghtoken" class="after"><div class="fields"><div class="field full"><label for="f_ghtoken">${isAdmin() ? 'GitHub auto-sync token' : 'Auto-sync token (from super admin)'}</label><input type="password" id="f_ghtoken" name="token" autocomplete="off" spellcheck="false" placeholder="${hasTok ? 'Token saved on this device — paste a new one to replace it' : 'Paste the token from the super admin'}"></div></div>
  <div class="actions after"><button class="button secondary">Save token</button><button type="button" class="button secondary" data-act="clearToken">Remove token</button></div></form>
  <p class="help after">${isAdmin() ? `<b>One-time setup:</b> on GitHub, open Settings → Developer settings → Fine-grained tokens → Generate token. Choose owner <b>arerive</b>, “Only select repositories” → <b>Epson-Preventive-Maintenance</b>, Repository permissions → <b>Contents: Read and write</b>. Send that token once to each technician (e.g. WhatsApp); each person pastes it in this box on their own device. Anyone holding this token can read/write this repo's data files, so share it only with technicians and revoke it in GitHub if a phone is lost. Without a token, the manual <b>Send my visits</b> / <b>Import technician visits</b> buttons above still work as fallback. With a token saved on this device, <b>Save to GitHub</b> below also publishes machines/users directly.` : `<b>Token:</b> paste the token your super admin sent you and tap <b>Save token</b> — once only. After that, your visits sync automatically and you do not need to send files. Keep the token private and do not share it with anyone. Changed phone? Paste it again on the new phone, or ask the super admin for a fresh one. Without a token, <b>Send my visits to super admin</b> above still works as the manual fallback.`}</p></section>`;
}
function printersCard() {
  const companies = [...new Set(data.machines.map(m => m.customer))].sort((a, b) => a.localeCompare(b));
  const of = c => data.machines.filter(m => m.customer === c).sort((a, b) => (a.model + a.serial).localeCompare(b.model + b.serial));
  const opt = m => `<option value="${e(m.id)}">${e(m.model)} · ${e(m.serial)}${m.location ? ' · ' + e(m.location) : ''}</option>`;
  const first = companies.length ? of(companies[0]) : [];
  return `<section class="card"><div class="card-head"><h2>Existing printers</h2><span class="help">${plural(data.machines.length, 'record')}</span></div>
  <p class="muted">Pick a company, then pick a printer, then tap Edit to change its details — customer, location, model, contact, warranty dates, area and PM interval. The serial number cannot be changed.</p>
  <div class="fields">
    <div class="field"><label for="f_pco">Company</label><select id="f_pco" name="pco">${options(companies)}</select></div>
    <div class="field"><label for="f_pprinter">Printer</label><select id="f_pprinter" name="pprinter">${first.map(opt).join('') || '<option value="">No printers for this company</option>'}</select></div>
  </div>
  <div class="actions after"><button type="button" class="button" id="editPrinterBtn" data-act="editMachine" data-k="${first.length ? e(first[0].id) : ''}"${first.length ? '' : ' disabled'}>Edit printer</button></div>
  <p class="help after">Moving a printer to a new region? Edit it and set its <b>Region</b> to the state (e.g. Kedah, Sabah, Sarawak) — the area follows automatically. Afterwards tap <b>Save to GitHub</b> below so every device gets the change.</p></section>`;
}
function refreshPrinterOptions() {
  const co = $('#f_pco'), sel = $('#f_pprinter'), btn = $('#editPrinterBtn');
  if (!co || !sel || !btn) return;
  const list = data.machines.filter(m => m.customer === co.value).sort((a, b) => (a.model + a.serial).localeCompare(b.model + b.serial));
  sel.innerHTML = list.map(m => `<option value="${e(m.id)}">${e(m.model)} · ${e(m.serial)}${m.location ? ' · ' + e(m.location) : ''}</option>`).join('') || '<option value="">No printers for this company</option>';
  btn.dataset.k = list.length ? list[0].id : ''; btn.disabled = !list.length;
}
function settings() {
  hero('Settings', `Signed in as ${e(me.name)}`);
  if (!isAdmin()) return syncCard();   // technicians: add the sync token and sync only — no backup, printed forms or plan settings
  return `<div class="bar"><div><strong>Back up your records</strong><small>Everything is saved in this browser on this device only. Use a backup to move to another computer or phone.</small></div><div class="bar-actions"><button class="button secondary" data-act="backup">Download backup</button><button class="button secondary" data-act="restore">Restore a backup</button>${adminOnly('<button class="button secondary" data-act="import">Choose workbook</button>')}</div></div>
  ${usersCard() + databaseCard() + printersCard() + logoCard() + syncCard() + publishCard()}`;
}
function pickFile(accept, cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { if (i.files[0]) cb(i.files[0]); }; i.click(); }

// ---------- Excel ----------
function excelSheets() {
  const status = j => j.status === 'done' ? { v: P.RESULTS[j.report.result], s: j.report.result === 'ok' ? 'done' : 'late' } : j.status === 'skipped' ? 'Skipped' : isLate(j) ? { v: 'Overdue', s: 'late' } : 'Planned';
  const cts = m => { const c = P.parseContacts(m.contact); return [c.map(x => x.name).join(' / '), c.map(x => x.phone).join(' / ')]; }, date = d => d ? { d } : '';
  const W = m => { const w = P.warranty(m, now); return w.key === 'expired' ? { v: 'Expired', s: 'late' } : w.label; };
  const active = data.machines.filter(m => !m.retired), at = data.jobs.map(j => P.monthIdx(j.date)), lo = Math.min(...at), months = at.length ? Array.from({ length: Math.max(...at) - lo + 1 }, (_, i) => lo + i) : [], rows = yearRows();
  const sched = visits(data.jobs).flatMap(v => v.jobs.map((j, i) => { const m = v.machines[i], r = j.status === 'done' ? j.report : {}; return [{ d: j.date }, P.DAYS[P.dow(j.date)], m.area, m.customer, m.location, m.model, m.serial, ...cts(m), date(m.expiry), W(m), status(j), date(j.doneOn), r.tech || '', r.pages ? +r.pages : '', ...P.TASKS.map(([t]) => r.tasks ? P.TASK_RESULT[r.tasks[t]] || 'Not marked' : ''), r.parts || '', r.notes || j.reason || '']; }));
  return [
    { name: 'PM Schedule', cols: [13, 6, 30, 30, 20, 12, 14, 20, 22, 14, 14, 27, 13, 16, 12, ...P.TASKS.map(() => 14), 22, 36], freeze: 0, rows: [['PM date', 'Day', 'Area', 'Customer', 'Location', 'Model', 'Serial number', 'Contact', 'Phone', 'Warranty until', 'Warranty', 'PM status', 'Completed', 'Technician', 'Page counter', ...P.TASKS.map(t => t[1]), 'Parts used', 'Notes'], ...sched] },
    { name: 'Year Plan', cols: [30, 30, 18, 10, ...months.map(() => 10)], freeze: 2, rows: [['Area', 'Customer', 'Site', 'Machines', ...months.map(P.monthLabel)], ...rows.map(r => [r.area, r.customer, r.site, r.n, ...months.map(i => { const c = r.cells[i]; if (!c) return ''; const done = c.every(v => v.jobs.every(P.isDone)); return c.length === 1 ? { d: c[0].date, s: done ? 'shortDone' : 'short' } : { v: c.map(v => P.fmtDate(v.date).slice(0, -5)).join(', '), ...(done && { s: 'done' }) }; })])] },
    { name: 'Machines', cols: [6, 30, 15, 20, 12, 14, 14, 14, 14, 14, 20, 22, 12, 13, 13, 22], freeze: 0, rows: [['No.', 'Customer', 'Region', 'Location', 'Model', 'Serial number', 'Warranty start', 'Warranty until', 'Warranty', 'Page limit', 'Contact', 'Phone', 'PM every (months)', 'Last PM', 'Next PM', 'Missing details'], ...active.map(m => [+m.no || m.no || '', m.customer, m.region, m.location, m.model, m.serial, date(m.start), date(m.expiry), W(m), m.pageLimit || '', ...cts(m), P.intervalOf(m, data.settings), date(lastDone(m.id)?.doneOn), date(nextOpen(m.id)?.date), P.missingInfo(m).join(', ')])] },
    { name: 'PM Checklist', cols: [60, 10, 10, 14], freeze: 0, rows: [['Task', ...Object.values(P.TASK_RESULT)], ...P.TASKS.map(t => [t[1], '', '', ''])] },
  ];
}

// ---------- Print / PDF report (one shared template for every report output) ----------
/* reportView() collects everything a report needs, once. sheet() renders it as the printed
   form and sheetData() as the generated PDF, so print, PDF download and WhatsApp PDF all
   follow the same template: header, info table, tick checklist, result, parts, findings, signatures. */
function reportView(j) {
  const m = mach(j.machineId), r = j.status === 'done' ? j.report || {} : {}, c = P.parseContacts(m.contact)[0];
  return { m, r,
    company: data.settings.company, logo: data.settings.logo || '', dateText: P.fmtDate(j.doneOn || j.date),
    info: [['Customer', m.customer, 'Model', m.model],
      ['Location', m.location + (m.location !== m.region ? ', ' + m.region : ''), 'Serial number', m.serial],
      ['Contact', c ? `${c.name} ${c.phone}` : '', 'Warranty expiry', P.fmtDate(m.expiry)],
      ['Page counter', num(r.pages), 'Technician', r.tech || '']],
    checklistCols: Object.values(P.TASK_RESULT), checklistKeys: Object.keys(P.TASK_RESULT),
    checklist: P.TASKS.map(([k, t]) => [t, r.tasks && r.tasks[k] ? r.tasks[k] : '']),
    resultOptions: Object.entries(P.RESULTS), result: r.result || '',
    parts: r.parts || '', notes: r.notes || '',
    tech: r.tech || '', techSign: r.techSign || '', rep: r.rep || '', custSign: r.custSign || '' };
}
function sheet(j) {
  const v = reportView(j);
  const row = x => `<tr>${x.slice(0, 2).concat(x.slice(2)).map((cell, i) => `<td>${i % 2 === 0 ? cell : e(cell)}</td>`).join('')}</tr>`;
  return `<div class="sheet"><header><div>${v.logo ? `<img class="rptlogo" src="${e(v.logo)}" alt="">` : ''}<h1>Preventive maintenance report</h1>${v.company ? `<div>${e(v.company)}</div>` : ''}</div><div>Date: <b>${v.dateText}</b></div></header>
  <table class="info">${v.info.map(row).join('')}</table>
  <h2>Maintenance checklist</h2><table><tr><th>Task</th>${v.checklistCols.map(t => `<th class="tick">${t}</th>`).join('')}</tr>${v.checklist.map(([t, res]) => `<tr><td>${t}</td>${v.checklistKeys.map(k => `<td class="tick">${k === res ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</table>
  <h2>Overall result</h2><p>${v.resultOptions.map(([k, t]) => `${v.result === k ? '☑' : '☐'} ${t}`).join('&emsp;')}</p>
  <h2>Parts / consumables used</h2><div>${e(v.parts) || '<br>'}</div><h2>Findings and follow-up notes</h2><div class="remarks">${e(v.notes)}</div>
  <div class="sign"><div class="${v.techSign ? 'signed' : ''}">${v.techSign ? `<img class="custsign" src="${e(v.techSign)}" alt="Technician signature">` : ''}<span>Technician: ${e(v.tech)}<br>Date: ${e(v.dateText)}</span></div><div class="${v.custSign ? 'signed' : ''}">${v.custSign ? `<img class="custsign" src="${e(v.custSign)}" alt="Customer signature">` : ''}<span>Customer: ${e(v.rep)}<br>Date: ${e(v.dateText)}</span></div></div></div>`;
}
function print(js) { $('#print').innerHTML = js.filter(j => j.status !== 'skipped').map(sheet).join(''); window.print(); }

/* ---------- PDF report and WhatsApp ---------- */
function sheetData(j) {
  const v = reportView(j);
  return { title: 'Preventive maintenance report', company: v.company, dateText: v.dateText, logo: v.logo, info: v.info,
    checklist: v.checklist, checklistCols: v.checklistCols, resultOptions: v.resultOptions, result: v.result,
    parts: v.parts, notes: v.notes, tech: v.tech, techSign: v.techSign, rep: v.rep, sign: v.custSign };
}
const pdfBlob = js => new Blob([window.PMPDF.build(js.map(sheetData))], { type: 'application/pdf' });
function pdfName(js) { const m = mach(js[0].machineId), r = js[0].report || {}; return `Epson PM report ${m.serial} ${r.doneOn || js[0].date}.pdf`; }
async function sharePdf(js) {
  js = js.filter(j => j.status !== 'skipped'); if (!js.length) return toast('No completed visit to send');
  const m = mach(js[0].machineId), r = js[0].report || {}, c = P.parseContacts(m.contact)[0];
  const blob = pdfBlob(js), name = pdfName(js);
  const text = `Hi ${c ? c.name + ' ' : ''}, here is the preventive maintenance report${js.length > 1 ? ` (${js.length} machines)` : ''} for ${m.model} (${m.serial}) at ${m.customer}. Completed ${P.fmtDate(r.doneOn || js[0].date)} by ${r.tech || 'our technician'}. Overall result: ${P.RESULTS[r.result] || ''}. Thank you.`;
  try {
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Epson PM report', text }); return; }
  } catch (err) { if (err.name === 'AbortError') return; }
  download(name, [blob], 'application/pdf');
  if (c) window.open(`https://wa.me/6${c.phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  toast('PDF downloaded — attach it in the WhatsApp chat');
}

// ---------- Actions ----------
const act = {
  excel() { download(`PM schedule ${now}.xlsx`, window.XLSXWriter.workbook(excelSheets()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Excel file downloaded'); },
  backup() { download(`Epson PM backup ${now}.json`, [JSON.stringify(data)], 'application/json'); toast('Backup downloaded'); },
  syncNow() { syncNow(); },
  async exportVisits() {
    let jobs = P.visitJobs(data), deleted = data.tombstones || [];
    if (!jobs.length && !deleted.length) return toast('No saved visits to send yet');
    try {
      if (!data.settings.syncKey && /^https?:/.test(location.protocol)) { await syncNow(); jobs = P.visitJobs(data); deleted = data.tombstones || []; }
      if (!data.settings.syncKey) return await ask('One more step first', `<p>This device does not have the shared sync key yet, so the visits file cannot be locked for the super admin.</p><p><b>Super admin:</b> sign in on your own device, open Settings, tap <b>Save to GitHub → 1. Download locked file</b>, then upload it to GitHub with step 2. When it is published, the technician reopens this site and taps Send again. The super admin never needs to sign in on the technician's device.</p>`, 'Got it', { cancel: 'Close' });
      const payload = await window.LOCK.enc(data.settings.syncKey, { jobs, deleted });
      const text = JSON.stringify({ format: 'epson-pm-visits-1', exportedAt: new Date().toISOString(), from: me ? me.name : '', payload }, null, 1);
      const name = `Epson PM visits ${now}.json`;
      try {
        const file = new File([text], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia('(pointer: coarse)').matches) { await navigator.share({ files: [file], title: 'Epson PM visits to super admin' }); return toast('Visits file ready. Send it to the super admin'); }
      } catch (err) { if (err && err.name === 'AbortError') return; }
      download(name, [text], 'application/json');
      toast('Visits file downloaded. Send it to the super admin');
    } catch (err) {
      console.error(err);
      toast('Could not create the visits file. Please try again');
    }
  },
  clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } render(); toast('Sync token removed from this device'); },
  logo() { pickFile('image/*', async file => { try {
    const url = URL.createObjectURL(file), img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const scale = Math.min(1, 800 / (img.naturalWidth || 800)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * scale)); cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const cx = cv.getContext('2d'); cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    data.settings.logo = cv.toDataURL('image/jpeg', .82); save(); render(); toast('Logo saved. Tap Save to GitHub so every device gets it');
  } catch { toast('Could not use that image. Try a JPG or PNG file'); } }); },
  clearLogo() { data.settings.logo = ''; save(); render(); toast('Logo removed. Tap Save to GitHub so every device updates'); },
  importVisits() { pickFile('.json,application/json', async file => {
    let f; try { f = JSON.parse(await file.text()); } catch { /* handled below */ }
    if (!f || f.format !== 'epson-pm-visits-1' || !f.payload) return toast('This is not a technician visits file');
    if (!isAdmin()) return toast('Only the super admin can import technician visits');
    if (!data.settings.syncKey) return toast('Tap Sync now first, then import again');
    let p; try { p = await window.LOCK.dec(data.settings.syncKey, f.payload); } catch { return toast('Could not open this visits file. It may be from a different database version'); }
    const jobs = Array.isArray(p.jobs) ? p.jobs : [], deleted = Array.isArray(p.deleted) ? p.deleted : [], unknown = jobs.filter(j => !mach(j.machineId)).length;
    if (!await ask('Import technician visits?', `<p>${plural(jobs.length, 'visit')} from ${e(f.from || 'a technician')}${f.exportedAt ? `, sent ${savedDay(f.exportedAt)}` : ''} will be merged into this device. Newer copies win.${unknown ? `<br>${plural(unknown, 'visit')} for machines not in this database will be skipped.` : ''}${deleted.length ? `<br>${plural(deleted.length, 'deleted visit')} will also be applied.` : ''}</p><p>After importing, use Save to GitHub so every device gets them.</p>`, 'Import visits')) return;
    const r = P.mergeVisits(data, jobs, deleted);
    P.plan(data, now, { keepOpen: true }); P.checkPending(data, master); save(); maybeSyncVisits(); render();
    toast(`Visits synced: ${r.added} new, ${r.updated} updated, ${r.removed} removed`);
  }); },
  restore() { pickFile('.json,application/json', async file => {
    let d; try { d = JSON.parse(await file.text()); } catch { /* handled below */ }
    if (!d || !Array.isArray(d.machines) || !Array.isArray(d.jobs) || !d.settings) return toast('This is not a backup file from this site');
    if (data.machines.length && !await ask('Replace everything with this backup?', `<p>The backup has ${plural(d.machines.length, 'machine')} and ${plural(d.jobs.filter(j => j.status === 'done').length, 'saved visit')}. What is on this device now will be replaced.</p>`, 'Replace data', { danger: true })) return;
    d = P.migrate(d); data = { ...d, settings: { ...P.defaultSettings(), ...d.settings } }; P.checkPending(data, master); if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Backup restored');
  }); },
  import() { pickFile('.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel', async file => {
    let res; try { res = /\.csv$/i.test(file.name) ? P.machinesFromCSV(await file.text()) : P.machinesFromSheets(await window.XLSXWriter.read(await file.arrayBuffer())); } catch (x) { return ask('Could not import', `<p>${e(x.message)}</p>`, 'Close'); }
    const fresh = res.machines.filter(m => !mach(m.id)).length, x = res.machines.find(m => m.expiry);
    if (!await ask('Import machines?', `<p>${plural(fresh, 'new machine')} and ${plural(res.machines.length - fresh, 'machine')} to update. PM history stays.</p>${x ? `<br><p>Date check: warranty for ${e(x.customer)} ends ${P.fmtDate(x.expiry)}.</p>` : ''}${res.skipped.length ? `<br><p class="err">Not imported: ${res.skipped.slice(0, 8).map(s => `row ${s.row} (${s.why})`).join(', ')}${res.skipped.length > 8 ? ` and ${res.skipped.length - 8} more` : ''}</p>` : ''}`, 'Import')) return;
    res.machines.forEach(m => { const x = mach(m.id); if (!x) data.pending[m.id] = 'new'; else touch(m.id); });
    P.mergeMachines(data, res.machines); P.checkPending(data, master); if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Machines imported');
  }); },
  async move(k) {
    const v = visits(data.jobs).find(x => x.key === k), open = v.jobs.filter(j => j.status === 'open');
    const r = await ask('Change visit date', `<p>${e(v.customer)}, ${e(v.site)}: ${plural(open.length, 'machine')}</p><div class="fields">${field('New date', 'date', v.date < now ? now : v.date, `type="date" min="${now}" max="${maxDate}"`, '', 'full')}</div><br><p class="muted" id="dinfo"></p>`, 'Change date', { check: x => !x.date ? 'Choose a date.' : x.date < now ? 'Choose today or a later date.' : x.date > maxDate ? 'Choose a date within the next 5 years.' : '' });
    if (!r) return;
    open.forEach(j => { j.date = r.date; j.pinned = true; }); save(); location.hash = '#/visit/' + encodeURIComponent(r.date + '|' + k.slice(11)); toast(`Moved to ${P.fmtDay(r.date)}`);
  },
  printVisit(k) { print(visits(data.jobs).find(x => x.key === k).jobs); },
  printJob(k) { print([job(k)]); },
  pdfJob(k) { const j = job(k); download(pdfName([j]), [pdfBlob([j])], 'application/pdf'); toast('PDF downloaded'); },
  waPdf(k) { sharePdf([job(k)]); },
  pdfVisit(k) { const js = visits(data.jobs).find(x => x.key === k).jobs.filter(j => j.status !== 'skipped'); download(pdfName(js), [pdfBlob(js)], 'application/pdf'); toast('PDF downloaded'); },
  waVisit(k) { sharePdf(visits(data.jobs).find(x => x.key === k).jobs); },
  showAll() { showAll = true; $('#saved').outerHTML = savedCard(); },
  unskip(k) { const j = job(k); j.status = 'open'; delete j.reason; tombstone(k); save(); maybeSyncVisits(); go('#/record/' + encodeURIComponent(k)); },
  async undo(k) { if (!await ask('Undo this visit?', '<p>The report is deleted and the PM goes back to planned.</p>', 'Undo visit', { danger: true })) return; const j = job(k); j.status = 'open'; delete j.doneOn; delete j.report; delete j.savedAt; tombstone(k); save(); maybeSyncVisits(); go('#/record'); toast('Visit removed. The PM is planned again'); },
  async remove(k) { if (!await ask('Delete this visit?', '<p>The report is deleted. Planned PM dates do not change.</p>', 'Delete visit', { danger: true })) return; tombstone(k); data.jobs = data.jobs.filter(j => j.id !== k); save(); maybeSyncVisits(); go('#/record'); toast('Visit deleted'); },
  async skip(k) { const r = await ask('Skip this PM?', `<div class="fields">${field('Reason', 'reason', '', 'placeholder="Example: customer declined"', '', 'full')}</div>`, 'Skip PM', { danger: true }); if (!r) return; Object.assign(job(k), { status: 'skipped', reason: r.reason.trim(), savedAt: new Date().toISOString() }); save(); maybeSyncVisits(); render(); },
  wf(k) { go('#/machines/' + k); },
  async dropNew(k) {
    const m = mach(k);
    if (jobsOf(k).some(j => j.status === 'done')) return toast('This record has saved visits. Delete those visits first');
    if (!await ask('Delete this new record?', `<p>${e(m.customer)}, ${e(m.model)}, ${e(m.serial)}. Its planned PM dates are deleted too.</p>`, 'Delete record', { danger: true })) return;
    data.machines = data.machines.filter(x => x.id !== k); data.jobs = data.jobs.filter(j => j.machineId !== k); delete data.pending[k]; delete data.drafts[k]; save(); render(); toast('Record deleted');
  },
  addUser() { userDialog(); }, editUser(k) { userDialog(k); }, newPw() { const f = $('#f_newpw'); f.value = window.LOCK.newPassword(); f.select(); },
  async dropUser(k) {
    const u = team.users.find(x => x.id === k);
    if (!await ask(`Remove ${u.name}?`, '<p>After you save to GitHub, this password no longer opens the site. Machines and visits already on their device stay in that browser.</p>', 'Remove user', { danger: true })) return;
    await saveTeam(team.users.filter(x => x.id !== k)); render(); toast('User removed');
  },
  addMachine() { machineDialog(); }, editMachine(k) { machineDialog(mach(k)); },
  async retire(k) { if (!await ask('Remove from schedule?', '<p>Future PM dates are deleted. Past reports are kept, and you can return the machine later.</p>', 'Remove', { danger: true })) return; mach(k).retired = true; touch(k); data.jobs = data.jobs.filter(j => j.machineId !== k || j.status !== 'open'); save(); render(); toast('Removed from schedule'); },
  unretire(k) { mach(k).retired = false; touch(k); P.plan(data, now, { keepOpen: true }); save(); render(); toast('Returned to schedule'); },
};
const ADMIN_ACTS = ['import', 'importVisits', 'addMachine', 'editMachine', 'retire', 'unretire', 'dropNew', 'addUser', 'editUser', 'dropUser', 'newPw', 'logo', 'clearLogo'];
// Embedded file viewers resolve "#/..." against the parent page and go blank, so set the hash directly.
document.addEventListener('click', ev => {
  const a = ev.target.closest('a[href^="#/"]');
  if (a && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); location.hash = a.getAttribute('href'); }
});
document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (b && (isAdmin() || !ADMIN_ACTS.includes(b.dataset.act)) && (b.dataset.act !== 'excel' || can('machines'))) { ev.preventDefault(); act[b.dataset.act](b.dataset.k); } });
document.addEventListener('submit', ev => {
  const f = ev.target; if (f.method === 'dialog') return; ev.preventDefault();
  if (f.id === 'unlock') unlock(f); if (f.id === 'lock') lockFile(f); if (f.id === 'ghtoken') saveToken(f);
  if (f.id === 'pm') submit(f);
});
document.addEventListener('input', ev => {
  if (ev.target.dataset.in === 'show') ev.target.closest('form').querySelector('.field input').type = ev.target.checked ? 'text' : 'password';
  if (ev.target.dataset.in === 'q') { q = ev.target.value; $('#mlist').innerHTML = machineTable(); limitLinks(); }
  if (ev.target.closest('#pm') && ev.target.id !== 'asset') {
    const c = ev.target.closest('.check'); if (c) { if (ev.target.tagName === 'SELECT') c.querySelector('input').checked = true; c.classList.remove('miss'); }
    draft();
  }
  const info = $('#dinfo'); if (info && ev.target.name === 'date') { const d = ev.target.value, js = data.jobs.filter(j => j.date === d && j.status === 'open'); info.textContent = d ? `${P.fmtDay(d)}${P.dayOff(d, '', data.settings.daysOff) ? ' is ' + P.dayOff(d, '', data.settings.daysOff) : ''}. ${js.length ? plural(js.length, 'machine') + ' already planned that day.' : 'Nothing else planned.'}` : ''; }
});
document.addEventListener('change', ev => { if (ev.target.name === 'role') $('#pagebox').hidden = ev.target.value === 'admin'; if (ev.target.id === 'asset') pickAsset(ev.target.value); if (ev.target.id === 'assetmodel') { assetModel = ev.target.value; refreshAssetOptions(); } if (ev.target.id === 'f_pco') refreshPrinterOptions(); if (ev.target.id === 'f_pprinter') { const b = $('#editPrinterBtn'); if (b) { b.dataset.k = ev.target.value; b.disabled = !ev.target.value; } } });

// ---------- Router ----------
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const routes = { dashboard, record, visit, job: jobView, machines, machine: machineView, settings };
const TAB = { visit: 'machines', job: 'record', machine: 'machines' };
const tabOf = r => TAB[r] || (routes[r] ? r : 'dashboard');
function render() {
  document.body.classList.toggle('locked', !unlocked);
  if (!unlocked) { $('#view').innerHTML = gate(); return; }
  const [, r = 'dashboard', arg] = location.hash.split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const name = routes[r] && can(tabOf(r)) ? r : Object.keys(PAGES).find(can);
  $('#view').innerHTML = routes[name](arg); limitLinks();
  document.querySelectorAll('nav a').forEach(a => { a.hidden = !can(page(a.getAttribute('href'))); });
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#/' + (TAB[name] || name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = name === 'dashboard' ? 'Epson Preventive Maintenance' : $('#title').textContent + ' - Epson Preventive Maintenance';
  initSignpad();
  assetWas = $('#asset')?.value || ''; if ($('#pm')) return;
  formJob = '';
}
const page = u => (u.split('#/')[1] || '').split('/')[0];
/* Changing the filter keeps the scroll position. */
window.addEventListener('hashchange', ev => { const same = page(ev.oldURL) === page(ev.newURL) && page(ev.newURL) === 'machines'; render(); if (!same) { scrollTo(0, 0); $('#title').focus({ preventScroll: true }); } });
load(); fetching = fetchBox(); render(); $('#f_pw').focus();
})();
