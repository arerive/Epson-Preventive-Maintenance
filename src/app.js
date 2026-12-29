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
  if (!open) return d ? '<span class="pill ok">Done</span>' : v.jobs.some(j => j.status === 'done') ? '<span class="pill warn">Not Completed</span>' : '<span class="pill">Skipped</span>';
  if (v.date < now) return `<span class="pill late">${plural(P.daysBetween(v.date, now), 'Day')} Late</span>`;
  return d ? `<span class="pill warn">${d} Of ${v.jobs.length} Done</span>` : '<span class="pill">Planned</span>';
}
const models = ms => Object.entries(ms.reduce((a, m) => (a[m.model] = (a[m.model] || 0) + 1, a), {})).map(([k, n]) => n > 1 ? `${n} × ${k}` : k).join(', ');
const contacts = ms => { const seen = new Set(); return ms.flatMap(m => P.parseContacts(m.contact)).filter(c => !seen.has(c.phone) && seen.add(c.phone)); };
const warrantyPill = m => { const w = P.warranty(m, now); return `<span class="pill ${w.key}">${w.label}</span>`; };

// ---------- Helpers ----------
let toastT;
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 4000); }
/* Resolves to the form values, or null when cancelled. */
function ask(title, body, ok, { danger, check, cancel = 'Cancel', className = '' } = {}) {
  const d = $('#dialog');
  d.className = className;
  d.innerHTML = `<form method="dialog" novalidate><h2>${e(title)}</h2>${body}<p class="err" role="alert"></p><div class="actions"><button type="button" class="button secondary" data-x>${cancel}</button><button class="button${danger ? ' danger' : ''}" value="ok">${e(ok)}</button></div></form>`;
  d.showModal();
  return new Promise(res => {
    let result = null;
    d.querySelector('[data-x]').onclick = () => d.close();
    /* Date fields inside a dialog: the shortcut chips and the month grid both write the hidden field,
       redraw the grid on the chosen month and keep the pressed states in step. */
    const chips = [...d.querySelectorAll('[data-set]')];
    const paint = () => {
      chips.forEach(b => { const i = d.querySelector(`[name="${b.dataset.set}"]`); b.setAttribute('aria-pressed', String(!!i && i.value === b.dataset.v)); });
      d.querySelectorAll('[data-cal-value]').forEach(line => { const i = d.querySelector(`[name="${line.dataset.calValue}"]`); line.textContent = i && i.value ? P.fmtDay(i.value) : 'No Date Chosen'; });
    };
    const pick = (name, value) => {
      const i = d.querySelector(`[name="${name}"]`); if (!i) return;
      i.value = value; i.dispatchEvent(new Event('change', { bubbles: true }));
      const box = d.querySelector(`[data-cal="${name}"]`); if (box) box.outerHTML = calendar(name, value, P.monthKey(P.monthIdx(value || now)));
      paint();
    };
    chips.forEach(b => b.onclick = () => pick(b.dataset.set, b.dataset.v));
    const form = d.querySelector('form');
    const jump = (name, month) => {   // redraw the grid on another month, keeping the chosen date
      const box = d.querySelector(`[data-cal="${name}"]`), i = d.querySelector(`[name="${name}"]`);
      if (!box) return;
      box.outerHTML = calendar(name, i.value, month); paint();
    };
    form.addEventListener('click', ev => {
      const day = ev.target.closest('[data-cal-day]');
      if (day) return pick(day.closest('[data-cal]').dataset.cal, day.dataset.calDay);
      const move = ev.target.closest('[data-cal-move]');
      if (move) { const box = move.closest('[data-cal]'); jump(box.dataset.cal, P.monthKey(P.monthIdx(box.dataset.month + '-01') + Number(move.dataset.calMove))); }
    });
    /* Month and year dropdowns jump straight there, so no tapping through months one by one. */
    form.addEventListener('change', ev => {
      const sel = ev.target.closest?.('[data-cal-month], [data-cal-year]');
      if (!sel) return;
      const box = sel.closest('[data-cal]'), name = box.dataset.cal;
      jump(name, `${box.querySelector('[data-cal-year]').value}-${box.querySelector('[data-cal-month]').value}`);
      const again = d.querySelector(`[data-cal="${name}"]`).querySelector(sel.dataset.calMonth ? '[data-cal-month]' : '[data-cal-year]');
      again?.focus();
    });
    paint();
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
/* A month grid for choosing a date: big day buttons, month arrows, today outlined. The chosen
   date lives in a hidden field named after the form control, so FormData still reads it. */
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];   // Monday first
function calendar(name, value, month) {
  const idx = month ? P.monthIdx(month + '-01') : P.monthIdx(value || now), first = P.monthKey(idx) + '-01';
  const blanks = (P.dow(first) + 6) % 7, days = P.daysBetween(first, P.addDays(P.monthKey(idx + 1) + '-01', -1)) + 1;
  const cells = Array.from({ length: blanks }, () => '<span class="cal-blank"></span>');
  for (let i = 1; i <= days; i++) {
    const iso = first.slice(0, 8) + String(i).padStart(2, '0');
    cells.push(`<button type="button" data-cal-day="${iso}" aria-label="${P.fmtDay(iso)}" aria-pressed="${String(iso === value)}"${iso === now ? ' class="today"' : ''}>${i}</button>`);
  }
  const year = Math.floor(idx / 12), monthNo = idx % 12 + 1;
  const years = [];   // any year the field may hold, plus the five either side of today
  for (let y = Math.min(+minDate.slice(0, 4), value ? +value.slice(0, 4) : +now.slice(0, 4)); y <= Math.max(+maxDate.slice(0, 4), value ? +value.slice(0, 4) : +now.slice(0, 4)); y++) years.push(y);
  return `<div class="cal" data-cal="${name}" data-month="${P.monthKey(idx)}">
    <div class="cal-head"><button type="button" class="cal-arrow" data-cal-move="-1" aria-label="Previous Month">‹</button>
      <select class="cal-pick cal-month" data-cal-month="${name}" aria-label="Month">${FULL_MONTHS.map((n, i) => `<option value="${String(i + 1).padStart(2, '0')}"${i + 1 === monthNo ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <select class="cal-pick cal-year" data-cal-year="${name}" aria-label="Year">${years.map(y => `<option value="${y}"${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select>
      <button type="button" class="cal-arrow" data-cal-move="1" aria-label="Next Month">›</button></div>
    <div class="cal-grid">${WEEK.map(([, l]) => `<span class="dow">${l}</span>`).join('')}${cells.join('')}</div></div>`;
}
/* A date field: the calendar grid plus Today / Yesterday / Last Week shortcuts. */
const dateField = (label, name, value) => `<div class="field full"><div class="label">${label}</div>
  <input type="hidden" name="${name}" value="${e(value)}">
  <p class="cal-value" data-cal-value="${name}">${value ? P.fmtDay(value) : 'No Date Chosen'}</p>
  ${calendar(name, value)}
  <div class="chips date-chips">${[['0', 'Today'], ['1', 'Yesterday'], ['7', 'Last Week']].map(([back, text]) => {
    const v = P.addDays(now, -Number(back));
    return `<button type="button" data-set="${name}" data-v="${v}" aria-pressed="${String(v === value)}">${text}</button>`;
  }).join('')}</div></div>`;
const options = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${e(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${e(l)}</option>`; }).join('');
const field = (label, name, value, attr = '', hint = '', cls = '') => `<div class="field ${cls}"><label for="f_${name}">${label}</label><input id="f_${name}" name="${name}" value="${e(value)}" ${attr}>${hint ? `<div class="help">${hint}</div>` : ''}</div>`;
const facts = (list, cls = '') => `<dl class="asset-summary ${cls}">${list.filter(Boolean).map(([k, v, full]) => `<div${full ? ' class="full"' : ''}><dt>${k}</dt><dd>${v || '—'}</dd></div>`).join('')}</dl>`;
const back = (href, text) => `<a href="${href}">${e(text)}</a>`;

// ---------- Locked database on GitHub ----------
const DB_FILE = 'data/database.json', DB_UPLOAD = 'https://github.com/arerive/EpsonPM/upload/main/data';   // branch that GitHub Pages serves
const GH_REPO = 'arerive/EpsonPM', VISITS_DIR = 'data/visits', TOKEN_KEY = 'arifpm-gh-token';   // auto-sync storage in the repo (encrypted month files)
const DB_KEY = 'arifpm-db';   // copy of the locked file, so the password also works without internet
let box = window.PM_BOX || null, unlocked = false, fetching;
let master, me, team, sessionKey = null, sessionDataKey = null, syncedState = null;   // the opened database, the signed-in user, (super admin only) all users with their keys, this tab's user key for Sync Now, and the last auto-synced visits. In-memory only.
if (!box) try { box = JSON.parse(localStorage.getItem(DB_KEY)); if (box.format !== window.LOCK.FORMAT) box = null; } catch { /* no copy yet */ }
async function fetchBox() {
  if (!/^http/.test(location.protocol)) return;
  try {
    const r = await fetch(DB_FILE, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }); if (!r.ok) return;
    box = await r.json(); try { localStorage.setItem(DB_KEY, JSON.stringify(box)); } catch { /* storage is blocked or full */ }
  } catch { /* offline: use the copy */ }
}
const savedDay = iso => { const d = new Date(iso); return P.fmtDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
const showBox = '<label class="show"><input type="checkbox" data-in="show"> Show Password</label>';
/* Shown every time the page opens. Nothing else is drawn until the password opens the database. */
function gate() {
  hero('Preventive Maintenance', 'Enter Your Password');
  return `<form id="unlock" class="card unlock"><h2>Open The Database</h2>
    <div class="field"><label for="f_pw">Password</label><input id="f_pw" name="pw" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" autofocus></div>${showBox}
    <p class="err" role="alert" id="pwerr"></p><div class="actions"><button class="button">Open</button></div></form>`;
}
async function unlock(f) {
  const b = f.querySelector('button'), err = t => { b.disabled = false; b.textContent = 'Open'; $('#pwerr').textContent = t; f.pw.focus(); };
  if (!f.pw.value.trim()) return err('Enter The Password.');
  if (!window.LOCK.ready()) return err('This Browser Cannot Open The Locked Database. Use A Current Version Of Chrome, Edge Or Safari.');
  $('#pwerr').textContent = ''; b.disabled = true; b.textContent = 'Opening…';
  await fetching;
  if (!box) await (fetching = fetchBox());
  if (!box) return err('The Database Could Not Be Reached. Check Your Internet Connection And Try Again.');
  const tryOpen = () => window.LOCK.open(box, f.pw.value).catch(() => null), was = box.saved; let db = await tryOpen();
  if (!db) { await (fetching = fetchBox()); if (box.saved !== was) db = await tryOpen(); }   // the page may have been open since before an update
  if (!db) return err('Incorrect Password.');
  await applyDb(db);
  unlocked = true;
  if (deepLink(location.hash)) render(); else go(home());   // sign-in always lands on the role's home page
  $('#title').focus({ preventScroll: true });
  maybeSyncVisits();
}
/* Merge the opened shared database into this device and remember who is signed in. */
async function applyDb(db) {
  const content = db.content;
  sessionKey = db.key || sessionKey; sessionDataKey = db.dataKey || sessionDataKey;
  if (!data.machines.length || box.saved > (data.dbSaved || '')) {
    const r = P.useShared(data, content, now); data.dbSaved = box.saved; save();
    toast(r.added || r.updated || r.removed ? `${plural(content.machines.length, 'Asset')} Loaded From The Database, Visits Synced` : `${plural(content.machines.length, 'Asset')} Loaded From The Database`);
  } else { P.checkPending(data, content); save(); }
  ({ me, team } = db); master = content; if (team) await loadTeam();
}
/* Get the latest GitHub database and merge it, without asking for the password again. */
async function syncNow() {
  if (!/^http/.test(location.protocol)) return toast('Sync Needs The Website Version, Not The Offline File');
  toast('Checking For Updates…');
  const was = box && box.saved;
  await fetchBox();
  if (box && box.saved !== was && box.saved !== data.dbSaved) {
    let db; try { db = await window.LOCK.openKey(box, sessionKey); } catch { db = undefined; }
    if (!db) return toast('Your Password Was Changed. Close And Sign In Again To Sync');
    await applyDb(db);
  }
  let note = '';
  try { if (await syncVisits()) note = ' Visits Synced Too.'; else if (await ghToken() && !data.settings.syncKey) note = ' Visits auto-sync needs one Save To Database first.'; }
  catch (err) { note = ' Visits Auto-Sync Failed: ' + err.message; }
  render(); toast('Synced With The Shared Database.' + note);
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
  if (t.length < 10) return toast('Paste A Valid GitHub Token');
  await storeToken(t); f.reset(); render(); toast('Sync Token Saved On This Device'); maybeSyncVisits();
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
        try { await ghWriteFile(`${VISITS_DIR}/${month}.json`, visitsFile(payload), `Sync PM Visits ${month}`, token, r && r.sha); }
        catch (e) { if (e.status === 409 || e.status === 422) { conflict = true; break; } throw e; }
      }
      if (conflict) continue;
      const delRemote = remote.get('deleted');
      if (!sameSet(data.tombstones || [], delRemote ? delRemote.deleted : [], t => t.id, t => t.at)) {
        const payload = await window.LOCK.enc(data.settings.syncKey, { deleted: data.tombstones || [] });
        try { await ghWriteFile(`${VISITS_DIR}/deleted.json`, visitsFile(payload), 'Sync PM Deleted Visits', token, delRemote && delRemote.sha); }
        catch (e) { if (e.status === 409 || e.status === 422) continue; throw e; }
      }
      rememberSynced(P.visitJobs(data), data.tombstones || []);
      data.lastVisitSync = new Date().toISOString(); save();
      return true;
    }
    throw new Error('Visits Keep Changing On GitHub, Tap Sync Now Again');
  })();
  try { return await syncing; } finally { syncing = null; }
}
/* Run auto-sync in the background (after visiting recording, on open, after importing visits). Silent without a token. */
function maybeSyncVisits() {
  if (!/^http/.test(location.protocol)) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncVisits().then(ok => { if (ok) render(); }).catch(err => toast('Auto-Sync Failed: ' + err.message)); }, 800);
}
/* Save this device's records to the shared database file.
   A super admin re-locks with a fresh key (so a removed user cannot open later versions).
   Every other signed-in user re-publishes with the data key already open in this tab, so a
   technician can save without the super admin and without knowing anyone else's password. */
async function lockFile(f, quiet = false) {
  const b = f && f.querySelector('button'); if (b) b.disabled = true;
  const stop = msg => { if (b) b.disabled = false; toast(msg); return undefined; };
  if (!data.settings.syncKey) { data.settings.syncKey = window.LOCK.newKey(); save(); }   // key that locks technician visit files and the sync token copy in this browser
  const shared = P.shared(data);
  let sealed, content;
  if (isAdmin()) {
    content = shared; sealed = await window.LOCK.seal(content, team);
  } else {
    if (!sessionDataKey) return stop('Save Needs This Tab To Know The Database Key. Tap Sync Now, Then Try Again');
    if (!master || !master.team || !master.team.users.length) return stop('The User List Is Missing From This Device. Tap Sync Now, Then Try Again');
    content = { ...shared, team: master.team };                      // the published user list stays exactly as it is
    sealed = await window.LOCK.republish(box, content, sessionDataKey);
  }
  const text = JSON.stringify(sealed, null, 1) + '\n', token = await ghToken();
  if (token && /^http/.test(location.protocol)) {
    try {
      await ghPublishFile(DB_FILE, text, 'Update PM database', token);
      data.dbSaved = sealed.saved;
      master = isAdmin() ? { ...content, team: { changed: team.changed, users: team.users.map(({ id, name, role, pages, machineEdit }) => ({ id, name, role, pages, machineEdit })) } } : content;
      P.checkPending(data, master); rememberSynced(P.visitJobs(data), data.tombstones || []); save();
      if (b) b.disabled = false;
      if (quiet) return toast('Visit Saved And Pushed To GitHub.');   // no re-render: the technician may be typing the next record
      render(); return toast('Database Saved. Every Device Picks It Up With Sync Now');
    } catch (err) {
      if (quiet) return stop('Saved On This Device, But The Database Push Failed (' + err.message + ')');
      toast('Direct Save Failed (' + err.message + '). Downloading The File Instead');
    }
  }
  if (b) b.disabled = false;
  if (quiet) return toast('Saved On This Device.');
  download('database.json', [text], 'application/json');
  toast('Locked File Downloaded. Upload It To GitHub, Or Save A Sync Token To Publish Directly');
}

/* After a maintenance record is submitted the database goes up by itself, so a technician taps once.
   Silent when this device has no token (the visits files still sync on their own) and quiet on failure. */
let publishTimer;
function maybePublishDatabase() {
  clearTimeout(publishTimer);
  publishTimer = setTimeout(async () => {
    if (!unlocked || !/^http/.test(location.protocol)) return;
    let token = '';
    try { token = await ghToken(); } catch { return; }
    if (!token) return;
    try { await lockFile(null, true); } catch (err) { toast('Could Not Push To The Database: ' + err.message); }
  }, 1200);
}

// ---------- Users And Page Access ----------
const PAGES = { dashboard: 'Dashboard', record: 'Record Visit', machines: 'Machines', settings: 'Settings' };
const isAdmin = () => !!team, can = p => isAdmin() || p === 'settings' || me.pages.includes(p), adminOnly = html => isAdmin() ? html : '';   // Settings stays open to every signed-in user; technicians only see the sync card there
/* Machines are view only for a plain technician. A super admin, or a technician marked "can edit machines", may change them. */
const ROLES = { tech: 'Technician', subadmin: 'Sub Admin', admin: 'Super Admin' };
const isSubAdmin = () => !!me && me.role === 'subadmin';
/* Where signing in lands: Dashboard for a super admin or sub admin, the Form for a plain technician.
   A shared link straight to one machine or visit still wins, so a link keeps working. */
const deepLink = h => /^#\/(machine|visit|job)\//.test(h || '');
const home = () => {
  const want = isAdmin() || isSubAdmin() ? 'dashboard' : 'record';   // technicians start on the form
  return '#/' + (can(want) ? want : Object.keys(PAGES).find(can) || 'record');
};
const canEditMachines = () => isAdmin() || isSubAdmin() || !!(me && me.machineEdit), machineOnly = html => canEditMachines() ? html : '';
/* User changes that are not in the database yet are kept on this device, locked with the admin key. */
const TEAM_KEY = 'arifpm-team', teamPending = () => team.changed !== master.team.changed;
async function loadTeam() {
  let d; try { d = await window.LOCK.dec(team.adminKey, JSON.parse(localStorage.getItem(TEAM_KEY))); } catch { return; }
  if (d.changed === master.team.changed) return;
  if (d.seen.includes(master.team.changed)) team = d; else toast('User Changes On This Device Were Replaced By Newer Ones From The Database');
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
  return `<section class="card" id="users"><div class="card-head"><h2>Users And Page Access</h2><button class="button" data-act="addUser">Add User</button></div>
    <p class="muted">Each User Has Their Own Password. It Decides Which Pages They Can Open.</p>${teamPending() ? '<p class="after"><span class="pill warn">Not In The Database Yet</span> <span class="small muted">These Changes Start Working After You Save To Database Below.</span></p>' : ''}
    ${team.users.map(u => `<div class="record"><span><strong>${e(u.name)}${u.id === me.id ? ' (You)' : ''}</strong><small>${u.role === 'admin' ? 'Super Admin · All Pages' : `${ROLES[u.role] || 'Technician'} · ${Object.keys(PAGES).filter(p => u.pages.includes(p)).map(p => PAGES[p]).join(', ')}${u.role === 'subadmin' ? ' · Can Edit Machines' : u.machineEdit ? ' · Can Edit Machines' : ''}`}</small></span><span class="actions"><button class="button secondary" data-act="editUser" data-k="${e(u.id)}" aria-label="Edit ${e(u.name)}">Edit</button>${u.id === me.id ? '' : `<button class="button danger" data-act="dropUser" data-k="${e(u.id)}" aria-label="Remove ${e(u.name)}">Remove</button>`}</span></div>`).join('')}</section>`;
}
async function userDialog(id) {
  const old = team.users.find(u => u.id === id), u = old || { name: '', role: 'tech', pages: ['dashboard', 'record', 'machines'] }, self = old && id === me.id;
  const v = await ask(old ? `Edit ${u.name}` : 'Add User', `<div class="fields">${field('Name *', 'name', u.name, 'autocomplete="off"')}
    <div class="field"><label for="f_role">Access</label><select id="f_role" name="role"${self ? ' disabled' : ''}>${options([['tech', 'Technician'], ['subadmin', 'Sub Admin'], ['admin', 'Super Admin']], u.role)}</select>${self ? '<div class="help">You Cannot Change Your Own Access.</div>' : ''}</div>
    <fieldset class="full" id="pagebox"${u.role === 'admin' ? ' hidden' : ''}><legend>Pages This Technician Can Open</legend>${Object.entries(PAGES).map(([k, l]) => `<label class="show"><input type="checkbox" name="p_${k}"${u.pages.includes(k) ? ' checked' : ''}> ${l}${k === 'settings' ? ' (sync and token only)' : ''}</label>`).join('')}</fieldset>
    <div class="field full" id="editbox"${u.role === 'tech' ? '' : ' hidden'}><label class="show"><input type="checkbox" name="machineEdit"${u.machineEdit ? ' checked' : ''}> Can Edit Machines</label><div class="help">View Only Unless This Is Ticked. Ticked Lets This Technician Add, Edit And Remove Machines, Consumables And Replacement History.</div></div>
    <div class="field full"><label for="f_newpw">${old ? 'New Password' : 'Password *'}</label><div class="withbtn"><input id="f_newpw" name="newpw" value="${old ? '' : window.LOCK.newPassword()}" autocomplete="off" autocapitalize="off" spellcheck="false"${old ? ' placeholder="Leave Empty To Keep The Current One"' : ''}><button type="button" class="button secondary" data-act="newPw">Create Password</button></div><div class="help">At Least 12 Characters. A Created Password Is The Safest Choice, Because The Locked File Is Public.</div></div></div>`, old ? 'Save user' : 'Add User', {
    check: async x => {
      const pw = x.newpw.trim(), role = x.role || u.role;
      if (!x.name.trim()) return 'Enter A Name.';
      if (team.users.some(y => y.id !== id && y.name.toLowerCase() === x.name.trim().toLowerCase())) return 'Another User Already Has This Name.';
      if (role !== 'admin' && !Object.keys(PAGES).some(p => x['p_' + p])) return 'Choose At Least One Page.';
      if (role === 'tech' && x.machineEdit && !x['p_machines']) return 'Tick The Machines Page For A User Who Can Edit Machines.';
      if (role === 'subadmin' && !x['p_machines']) return 'Tick The Machines Page For A Sub Admin, Who Edits Machines.';
      if ((!old || pw) && pw.length < 12) return 'Use At Least 12 Characters For The Password.';
      if (pw) { const o = await window.LOCK.owner(team, pw); if (o && o.id !== id) return 'Another User Already Has This Password. Create A Different One.'; }
      return '';
    } });
  if (!v) return;
  const pw = v.newpw.trim(), role = v.role || u.role, out = { ...u, id: id || crypto.randomUUID().slice(0, 8), name: v.name.trim(), role, pages: role === 'admin' ? [] : Object.keys(PAGES).filter(p => v['p_' + p]), machineEdit: role === 'tech' && !!v.machineEdit };
  if (pw) await window.LOCK.setPassword(team, out, pw);
  await saveTeam(old ? team.users.map(x => x.id === id ? out : x) : [...team.users, out]); render();
  if (!pw) return toast('User Saved');
  await ask(`Password For ${out.name}`, `<p>Write It Down Or Copy It Now. It Is Not Shown Again.</p><p class="pw" id="pwshow">${e(pw)}</p><p class="muted">It Starts Working After You Save To Database.${old ? ' Until Then The Old Password Still Works.' : ''}</p>`, 'Copy and close', { Cancel: 'Close', check: async () => { try { await navigator.clipboard.writeText(pw); toast('Password Copied'); return ''; } catch { getSelection().selectAllChildren($('#pwshow')); return 'Copying is blocked here. The password is selected, so copy it by hand, then choose Close.'; } } });
}

// ---------- Dashboard (home page) ----------
const recordRow = (href, title, sub, pill) => `<a class="record" href="${e(href)}"><span><strong>${title}</strong><small>${sub}</small></span>${pill}</a>`;
function dashboard() {
  const all = pool('all'), y = +now.slice(0, 4), info = pool('info'), last = saved().slice(0, 5);
  const { done } = P.yearProgress(data, y), total = all.length;
  // Extra visits can make the completed count exceed the asset count; cap only the bar.
  const pct = total ? Math.round(done / total * 100) : 0;
  const byModel = Object.entries(all.reduce((a, m) => (a[m.model] = (a[m.model] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]), most = byModel[0] ? byModel[0][1] : 1;
  const war = [['active', 'Active'], ['soon', 'Ending In 90 Days'], ['expired', 'Expired'], ['unknown', 'No Date']].map(([k, l]) => [k, l, all.filter(m => P.warranty(m, now).key === k).length]).filter(x => x[2]);
  hero('Dashboard', `${P.fmtDay(now)} · Signed In As ${e(me.name)}`);
  return `<div class="bar"><div><strong>${plural(all.length, 'Asset')} Loaded</strong><small>Synced With The Shared Database${data.dbSaved ? ` · ${savedDay(data.dbSaved)}` : ''}.</small></div><div class="bar-actions"><button class="button secondary" data-act="syncNow">Sync Now</button><button class="button secondary" data-act="excel">Export To Excel</button><a class="button" href="#/record">Record Visit</a></div></div>
  <section class="card progress"><div class="card-head"><h2>PM Completed In ${y}</h2><span class="help">${pct}% Of Assets</span></div><b>${done}<em> / ${total}</em></b><div class="track" aria-hidden="true"><i style="width:${Math.min(100, pct)}%"></i></div></section>
  <div class="halves"><section class="card"><div class="card-head"><h2>Machines By Model</h2><a class="small" href="#/machines/all">All Machines</a></div><dl class="bars">${byModel.map(([m, n]) => `<div><dt>${e(m)}</dt><dd><i style="width:${(n / most * 100).toFixed(1)}%"></i></dd><dd>${n}</dd></div>`).join('')}</dl></section>
  <div class="stack"><section class="card"><div class="card-head"><h2>Warranty</h2></div><div class="split" aria-hidden="true">${war.map(([k, , n]) => `<i class="${k}" style="flex:${n}"></i>`).join('')}</div>${war.map(([k, l, n]) => `<a class="wrow" href="#/machines/${k}"><i class="${k}"></i><span>${l}</span><b>${n}</b></a>`).join('')}</section>
  ${info.length ? `<section class="card"><div class="card-head"><h2>Needs Attention</h2></div>${recordRow('#/machines/info', `${plural(info.length, 'Machine')} With Missing Details`, 'Warranty Date Or Contact Number', '<span class="pill warn">Incomplete</span>')}</section>` : ''}</div></div>
  ${last.length ? `<section class="card"><div class="card-head"><h2>Latest Saved Visits</h2><a class="small" href="#/record">All Saved Visits</a></div>${last.map(savedRow).join('')}</section>` : ''}`;
}

// ---------- Record Visit ----------
let formJob = '';   // planned PM or Saved Visit the form was opened for
let showAll = false, formSign = '', formTechSign = '';   // customer and technician signatures drawn on the pads, kept with the form until submit
let assetModel = '';   // model filter in Record Visit ('' = all models)
const TECHNICIANS = ['Arif', 'Domo', 'Syahmi', 'Hafizi', 'Azwan'];   // choices in the Record Visit dropdown
/* The signed-in technician, used as the default in the Record Visit dropdown. A super admin is not a
   field technician, so they are never pre-picked and never added to those choices. */
const who = () => (me && me.name && !isAdmin() ? me.name : '');
const blank = () => ({ tasks: {}, pages: '', result: '', parts: '', notes: '', tech: '', techSign: '', rep: '', custSign: '', doneOn: now });
const RESULT_PILL = { ok: ['ok', 'Completed'], follow: ['warn', 'Follow-Up Required'], unable: ['warn', 'Unable To Complete'] };
const resultPill = j => `<span class="pill ${RESULT_PILL[j.report.result][0]}">${RESULT_PILL[j.report.result][1]}</span>`;
function record(arg) {
  const j = arg && job(arg), m = mach(j ? j.machineId : arg), n = data.machines.filter(x => !x.retired).length, edit = j && j.status === 'done';
  formJob = j && j.status !== 'skipped' ? j.id : '';
  const r = { ...blank(), ...(edit ? { ...j.report, doneOn: j.doneOn } : m && data.drafts[m.id]) };
  if (!edit) r.tech = who();   // a new visit starts on whoever signed in; the dropdown stays changeable
  formSign = r.custSign || ''; formTechSign = r.techSign || '';
  const techs = [...TECHNICIANS];   // keep a previously saved technician visible if it is not in the list
  if (r.tech && !techs.includes(r.tech)) techs.push(r.tech);
  if (who() && !techs.includes(who())) techs.push(who());   // the signed-in person is always a choice
  const models = [...new Set(data.machines.filter(x => !x.retired && x.model).map(x => x.model))].sort();
  const assets = data.machines.filter(x => (!x.retired || x === m) && (!assetModel || x.model === assetModel || x === m));   // the opened asset always stays in the list
  hero('Preventive Maintenance', 'Record A Service Visit Against An Asset In The Epson Equipment Database.');
  return `<div class="bar"><div><strong>${n ? `${plural(n, 'Asset')} Loaded` : 'Connect The Asset Database'}</strong><small>${n ? 'Stored In This Browser. Nothing Is Uploaded.' : 'Choose Database Epson.xlsx. It Is Read In This Browser And Is Not Uploaded.'}</small></div><div class="bar-actions">${adminOnly('<button class="button secondary" data-act="import">Choose Workbook</button>')}<button class="button secondary" data-act="excel"${n ? '' : ' disabled'}>Export To Excel</button></div></div>
  <form id="pm" class="grid" novalidate><section class="card">
    <h2 class="section-title"><span class="step">01</span> Asset &amp; visit</h2>
    <div class="fields">
      <div class="field"><label for="assetmodel">Filter By Model</label><select id="assetmodel" name="assetmodel">${options([['', 'All Models'], ...models], assetModel)}</select></div>
      <div class="field full"><label for="asset">Find Asset By Customer, Location, Model Or Serial Number *</label><select id="asset" name="asset"${n && !edit ? '' : ' disabled'}>${n ? options([['', assets.length ? 'Search And Select An Asset' : 'No Assets For This Model'], ...assets.map(x => [x.id, [x.customer, x.model, x.serial, x.location].join(' · ')])], m ? m.id : '') : '<option value="">Choose Workbook First</option>'}</select><div class="help">Select A Matching Asset To Fill Its Database Details. Use The Model Filter To Narrow The List.</div></div>
      ${field('Maintenance Date *', 'doneOn', r.doneOn, `type="date" min="${minDate}" max="${maxDate}"`)}
      <div class="field"><label for="f_tech">Technician *</label><select id="f_tech" name="tech">${options([['', 'Select Technician'], ...techs], r.tech)}</select><div class="help">${edit ? 'Kept From The Saved Visit. Change It If Needed.' : who() ? `Already Set To ${e(who())}. Change It If Someone Else Did The Visit.` : 'Choose The Technician Who Did The Visit.'}</div></div>
      ${field('Page Counter / Meter', 'pages', r.pages, 'type="number" min="0" inputmode="numeric" placeholder="Current Reading"')}
    </div>
    <div id="summary">${m ? assetSummary(m) : ''}</div>
    <h2 class="section-title next"><span class="step">02</span> Maintenance Checklist</h2>
    <div class="checklist">${P.TASKS.map(([k, t]) => `<div class="check" data-k="${k}"><label><input type="checkbox" name="t_${k}"${r.tasks[k] ? ' checked' : ''}><span>${t}</span></label><select name="s_${k}" aria-label="Result: ${t}">${options(Object.entries(P.TASK_RESULT), r.tasks[k] || 'done')}</select></div>`).join('')}</div>
    <div class="fields after">
      <div class="field"><label for="f_result">Overall Result *</label><select id="f_result" name="result">${options([['', 'Select Result'], ...Object.entries(P.RESULTS)], r.result)}</select></div>
      ${field('Parts / Consumables Used', 'parts', r.parts, 'placeholder="Part, Quantity Or None"')}
      <div class="field full"><label for="f_notes">Findings And Follow-Up Notes</label><textarea id="f_notes" name="notes" placeholder="Record Faults Found, Recommendations Or Next Steps">${e(r.notes)}</textarea></div>
    </div>
    <h2 class="section-title next"><span class="step">03</span> Signatures</h2>
    <div class="fields after">
      <div class="field full"><label>Technician Signature</label><div class="signbox"><canvas id="techsignpad" width="720" height="260" aria-label="Technician Signature Pad"></canvas></div><div class="help">Technician Signs Here After Completing The Checklist. Optional.</div><div class="actions after"><button type="button" class="button secondary" id="techsignclear">Clear Signature</button></div></div>
      ${field('Customer Representative Name', 'rep', r.rep || '', 'placeholder="Name Of Person Who Received The Service"')}
      <div class="field full"><label>Customer Signature</label><div class="signbox"><canvas id="signpad" width="720" height="260" aria-label="Customer Signature Pad"></canvas></div><div class="help">Ask The Customer To Sign On This Device. Optional — Leave Blank If The Customer Cannot Sign.</div><div class="actions after"><button type="button" class="button secondary" id="signclear">Clear Signature</button></div></div>
    </div></section>
    <aside class="card side"><h2 class="section-title">Visit Summary</h2>
      <div class="stat"><span>Assets Loaded</span><b>${n || '—'}</b></div>
      <div class="stat"><span>Checklist Marked</span><b id="marked">${Object.keys(r.tasks).length} / ${P.TASKS.length}</b></div>
      <div class="stat"><span>Saved Visits</span><b>${saved().length}</b></div>
      <span class="pill ${n ? 'ok' : ''}">${edit ? 'Editing a Saved Visit' : n ? 'Workbook ready' : 'No workbook selected'}</span>
      <p class="err" role="alert" id="pmerr" hidden></p>
      <button class="button"${n ? '' : ' disabled'}>${edit ? 'Save Changes To Database' : 'Save To Database'}</button>
      <div class="note">Saved In This Browser First, Then Saved To The Database By Itself When A Sync Token Is Saved On This Device. Without A Token, Use “Send My Visits To Super Admin” Below.</div></aside></form>
  ${savedCard()}`;
}
const savedRow = j => { const m = mach(j.machineId); return recordRow('#/job/' + encodeURIComponent(j.id), `${e(m.customer)} · ${e(m.model)} · ${e(m.serial)}`, `${P.fmtDate(j.doneOn)} · ${e(j.report.tech)} · ${P.RESULTS[j.report.result]}`, resultPill(j)); };
function savedCard() {
  const js = saved(), list = showAll ? js : js.slice(0, 12);
  return `<section class="card" id="saved"><div class="card-head"><h2>Saved Visits</h2><span class="help">Stored In This Browser</span></div>${list.length ? list.map(savedRow).join('') : '<div class="empty">No Visits Saved Yet. Select An Asset And Record The Service Checklist.</div>'}${js.length ? `<div class="actions after"><button class="button secondary" data-act="exportVisits">Send My Visits To Super Admin</button></div>` : ''}${js.length > list.length ? `<div class="actions after"><button class="button secondary" data-act="showAll">Show all ${js.length} visits</button></div>` : ''}</section>`;
}
function assetSummary(m) {
  const next = nextOpen(m.id);
  return facts([['Customer', e(m.customer)], ['Region', e(m.region)], ['Location', e(m.location)], ['Model', e(m.model)], ['Serial Number', e(m.serial)], ['Warranty Expiry', `${P.fmtDate(m.expiry) || 'No Date'} ${warrantyPill(m)}`], ['Contact', e(m.contact)], ['Next Planned PM', next ? P.fmtDate(next.date) : 'None']]);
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
/* Each pad exports a small JPEG on a white ground, so it stays light in the Saved Visit and prints/PDFs cleanly. */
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
  const clear = $(clearId); if (clear) clear.onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); set(''); draft(); toast('Signature Cleared'); };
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
  sel.innerHTML = options([['', list.length ? 'Search And Select An Asset' : 'No Assets For This Model'], ...list.map(x => [x.id, [x.customer, x.model, x.serial, x.location].join(' · ')])], m ? m.id : '');
}
function submit(f) {
  const r = readForm(f), id = f.asset.value || (editing() ? job(formJob).machineId : ''), m = mach(id), miss = r.result === 'unable' ? [] : P.TASKS.map(t => t[0]).filter(k => !r.tasks[k]);
  const prev = m && jobsOf(id).filter(j => j.status === 'done' && j.id !== formJob && j.report.pages && j.doneOn <= r.doneOn).sort((a, b) => b.doneOn.localeCompare(a.doneOn))[0];
  const [msg, el] = !m ? ['Select An Asset First.', 'asset'] : !r.doneOn ? ['Enter The Maintenance Date.', 'doneOn'] : r.doneOn > maxDate ? ['Enter The Maintenance Date. It Cannot Be More Than 5 Years Ahead.', 'doneOn'] : !r.tech ? ['Select The Technician.', 'tech']
    : r.pages && prev && +r.pages < +prev.report.pages ? [`The Page Counter Was ${num(prev.report.pages)} on ${P.fmtDate(prev.doneOn)}. It Cannot Be Lower Now.`, 'pages']
    : !r.result ? ['Select The Overall Result.', 'result'] : miss.length ? [`Tick The ${plural(miss.length, 'Task')} Marked In Red. Use N/A If A Task Does Not Apply.`, 't_' + miss[0]]
    : !r.notes && (r.result !== 'ok' || Object.values(r.tasks).includes('issue')) ? ['Describe The Issue In Findings And Follow-Up Notes.', 'notes'] : [];
  f.querySelectorAll('.check').forEach(x => x.classList.toggle('miss', el === 't_' + miss[0] && miss.includes(x.dataset.k)));
  $('#pmerr').hidden = !msg; $('#pmerr').textContent = msg || '';
  if (msg) { f.elements[el].focus(); f.elements[el].scrollIntoView({ block: 'center' }); if (matchMedia('(max-width: 760px)').matches) toast(msg); return; }
  const { doneOn, ...report } = r, wasEdit = editing(), old = wasEdit ? job(formJob).report : {};
  const j = P.recordVisit(data, { machineId: id, jobId: formJob, doneOn, report: { ...old, ...report }, stamp: Date.now() });
  j.savedAt = new Date().toISOString(); delete j.report.minutes;   // time-on-site was removed; drop it from edited old visits too
  if (!data.settings.technicians.includes(r.tech)) data.settings.technicians.push(r.tech);
  save(); maybeSyncVisits(); maybePublishDatabase(); toast(`Visit saved for ${m.customer}, ${m.model}`);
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
  return `<div class="bar"><div><strong>${c.length ? c.map(x => `${e(x.name)} ${e(x.phone)}`).join(' / ') : 'No Contact Number'}</strong><small>${off ? `This Date Is Not A Working Day: ${e(off)}.` : c.length ? 'Confirm The Date With The Customer Before You Go.' : 'Add It On The Machine Page.'}</small></div>
    <div class="bar-actions">${c.map(x => `<a class="button secondary" href="tel:${x.phone}">Call ${e(x.name)}</a><a class="button secondary" target="_blank" rel="noopener" href="https://wa.me/6${x.phone}?text=${encodeURIComponent(`Hi ${x.name}, we would like to service the Epson printer${v.machines.length > 1 ? 's' : ''} at ${v.customer} (${v.site}) on ${P.fmtDay(v.date)}. Is this date OK for you?`)}">WhatsApp ${e(x.name)}</a>`).join('')}${open.length ? `<button class="button secondary" data-act="move" data-k="${e(key)}">Change Date</button>` : ''}<button class="button secondary" data-act="printVisit" data-k="${e(key)}">Print Forms</button><button class="button secondary" data-act="pdfVisit" data-k="${e(key)}">PDF</button>${c.length && v.jobs.some(j => j.status === 'done') ? `<button class="button secondary" data-act="waVisit" data-k="${e(key)}">WhatsApp Report</button>` : ''}</div></div>
  <section class="card"><div class="card-head"><h2>${plural(v.jobs.length, 'Machine')}</h2>${visitPill(v)}</div><div class="scroll"><table class="cards"><thead><tr><th>Location</th><th>Model</th><th>Serial Number</th><th>Warranty</th><th>PM</th><th></th></tr></thead><tbody>${v.jobs.map((j, i) => { const m = v.machines[i], id = e(encodeURIComponent(j.id)); return `<tr><td><b>${e(m.location)}</b></td><td>${e(m.model)}</td><td><a href="#/machine/${m.id}">${e(m.serial)}</a></td><td data-l="Warranty">${warrantyPill(m)}</td><td data-l="PM">${jobPill(j)}</td><td><div class="actions">${j.status === 'open' ? `<button class="button danger" data-act="skip" data-k="${e(j.id)}" aria-label="Skip PM for ${e(m.model)}, ${e(m.location)}">Skip</button><a class="button" href="#/record/${id}">${started(j) ? 'Continue' : 'Record Visit'}</a>` : `<a class="button secondary" href="#/job/${id}">View</a>`}</div></td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function jobPill(j) {
  if (j.status === 'done') return resultPill(j);
  if (j.status === 'skipped') return '<span class="pill">Skipped</span>';
  return isLate(j) ? '<span class="pill late">Overdue</span>' : started(j) ? '<span class="pill warn">In Progress</span>' : '<span class="pill">Planned</span>';
}
function notFound() { hero('Not Found'); return `<section class="card"><div class="empty">This Item Was Moved Or Removed. ${back('#/machines', 'Go To Machines')}</div></section>`; }

// ---------- Saved report ----------
function jobView(id) {
  const j = job(id), m = j && mach(j.machineId);
  if (!m) return notFound();
  if (j.status === 'open') return record(id);
  const r = j.report || {}, k = e(id), skipped = j.status === 'skipped';
  hero(`${m.customer}, ${m.model}`, `${back('#/record', 'Record Visit')} · ${back('#/machine/' + m.id, m.serial)} · ${e(m.location)}`);
  return `<div class="bar"><div><strong>${skipped ? `Skipped PM, ${P.fmtDate(j.date)}` : P.RESULTS[r.result]}</strong><small>${skipped ? e(j.reason) || 'No Reason Given' : `${P.fmtDate(j.doneOn)} By ${e(r.tech)}`}</small></div><div class="bar-actions">${skipped ? `<button class="button secondary" data-act="unskip" data-k="${k}">Plan Again</button>` : `<button class="button secondary" data-act="printJob" data-k="${k}">Print Report</button><button class="button secondary" data-act="pdfJob" data-k="${k}">PDF</button>${P.parseContacts(m.contact)[0] ? `<button class="button secondary" data-act="waPdf" data-k="${k}">WhatsApp Report</button>` : ''}<a class="button secondary" href="#/record/${e(encodeURIComponent(id))}">Edit</a>${j.extra ? `<button class="button danger" data-act="remove" data-k="${k}">Delete</button>` : `<button class="button danger" data-act="undo" data-k="${k}">Undo</button>`}`}</div></div>
  ${skipped ? '' : `<section class="card"><h2 class="section-title">Visit Details</h2>${facts([['Page Counter', num(r.pages)], ['Parts Used', e(r.parts)], r.colour && ['Colour Pages', num(r.colour)], r.rep && ['Customer Representative', e(r.rep)], ['Notes', e(r.notes), true]], 'three')}</section>
  <section class="card"><h2 class="section-title">Maintenance Checklist</h2>${P.TASKS.map(([t, l]) => `<div class="record"><strong>${l}</strong><span class="pill ${{ done: 'ok', issue: 'warn' }[r.tasks[t]] || ''}">${P.TASK_RESULT[r.tasks[t]] || 'Not Marked'}</span></div>`).join('')}</section>`}`;
}

// ---------- Machines ----------
let q = '', wf = 'all';
const TESTS = { all: ['All', () => 1], active: ['Warranty Active', m => P.warranty(m, now).key === 'active'], expired: ['Warranty Expired', m => P.warranty(m, now).key === 'expired'], soon: ['Expiring In 90 Days', m => P.warranty(m, now).key === 'soon'], unknown: ['No warranty date', m => P.warranty(m, now).key === 'unknown'], info: ['Missing Details', m => P.missingInfo(m).length], follow: ['Needs follow-up', m => { const j = lastVisit(m.id); return j && j.report.result !== 'ok'; }], retired: ['Removed', m => m.retired] };
const pool = f => data.machines.filter(m => (f === 'retired' || !m.retired) && TESTS[f][1](m));
function machines(arg) {
  if (TESTS[arg]) wf = arg;
  const n = pool('all').length;
  hero('Machines', 'Warranty And Contacts For Every Asset.');
  return `<div class="bar"><div><strong>${plural(n, 'Asset')} Loaded</strong><small>${isAdmin() ? 'Stored In This Browser. Nothing Is Uploaded.' : canEditMachines() ? 'Stored In This Browser. Tap Save To Database In The Header To Share Your Changes.' : 'Stored In This Browser. Nothing Is Uploaded.'}</small></div><div class="bar-actions">${machineOnly('<button class="button secondary" data-act="addMachine">Add New Record</button>')}<button class="button secondary" data-act="excel">Export To Excel</button></div></div>
  <section class="card"><div class="field"><label for="q">Find Asset By Customer, Location, Model Or Serial Number</label><input id="q" type="search" value="${e(q)}" data-in="q"></div>
  <div class="chips">${Object.keys(TESTS).map(k => { const c = pool(k).length; return c || k === 'all' || k === wf ? `<button data-act="wf" data-k="${k}" aria-pressed="${wf === k}">${TESTS[k][0]} (${c})</button>` : ''; }).join('')}</div>
  <div id="mlist">${machineTable()}</div></section>`;
}
function machineTable() {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = pool(wf).filter(m => { const t = [m.customer, m.region, m.location, m.model, m.serial, m.contact].join(' ').toLowerCase(); return words.every(w => t.includes(w)); });
  if (!list.length) return '<div class="empty">No Machines Match. Clear The Search Or Choose Another Filter.</div>';
  return `<div class="scroll"><table class="cards"><thead><tr><th>Customer</th><th>Model</th><th>Contact</th><th>Warranty Until</th></tr></thead><tbody>${list.map(m => { const c = P.parseContacts(m.contact)[0]; return `<tr><td><a href="#/machine/${m.id}">${e(m.customer)}</a><br><span class="muted">${e(m.location)}${m.location !== m.region ? ', ' + e(m.region) : ''}</span></td><td>${e(m.model)}<br><span class="muted">${e(m.serial)}</span></td><td>${c ? `${e(c.name)}<br><span class="muted">${e(c.phone)}</span>` : '<span class="err">Missing</span>'}</td><td data-l="Warranty">${m.expiry ? P.fmtDate(m.expiry) + ' ' : ''}${warrantyPill(m)}</td></tr>`; }).join('')}</tbody></table></div>`;
}
const consumableValue = (v, isDate = false) => isDate ? P.fmtDate(v) || '—' : v === '' || v == null ? '—' : typeof v === 'number' ? num(v) : e(v);
function consumableActions(m, item, record) {
  if (!record) return '';
  const date = record.date && record.date.d ? record.date.d : record.date;
  const label = `${item.label}${date ? ' ' + P.fmtDate(date) : ''}`;
  return machineOnly(`<div class="actions consumable-actions">
    <button type="button" class="icon-button" data-act="editConsumable" data-k="${e(m.id)}" data-record="${e(record.id)}" aria-label="Edit ${e(label)}" title="Edit"><span class="edit-pencil" aria-hidden="true">✎</span></button>
    <button type="button" class="icon-button delete" data-act="deleteConsumable" data-k="${e(m.id)}" data-record="${e(record.id)}" aria-label="Delete ${e(label)}" title="Delete"><span aria-hidden="true">🗑</span></button>
  </div>`);
}
function currentConsumableCard(m, inkRecords) {
  const rows = P.consumableRows(m, inkRecords, true);
  const body = rows.map(x => {
    const hasCurrent = !!(x.date || (x.quantity !== '' && x.quantity != null));
    const latest = hasCurrent && x.history.length ? x.history[x.history.length - 1] : null;
    const record = latest && latest.record, cap = record && record.standardCap && P.INK_COLOURS.includes(x.key) ? '<span class="pill cap-pill">Standard Cap</span>' : '';
    return `<tr><td>${e(x.label)}${cap}</td><td data-l="Date">${consumableValue(x.date, true)}</td><td data-l="Quantity">${consumableValue(x.quantity)}</td><td data-l="Record">${hasCurrent ? '<span class="pill ok">Current</span>' : '<span class="muted">Not Set</span>'}</td><td data-l="Actions">${consumableActions(m, x, record)}</td></tr>`;
  }).join('');
  return `<section class="card current-consumable-card"><div class="card-head"><h2 class="section-title">Current Consumable</h2><span class="pill ok">Current Values</span></div><div class="scroll"><table class="cards"><thead><tr><th>Item</th><th>Date</th><th>Quantity</th><th>Record</th><th>Actions</th></tr></thead><tbody>${body}</tbody></table></div><p class="help after">Only the latest replacement for each consumable is shown. Add Replacement updates this card immediately.</p></section>`;
}
function consumableCard(m, inkRecords) {
  const rows = P.consumableRows(m, inkRecords, true);
  const body = rows.flatMap(x => {
    const history = x.history.length ? x.history : [{ date: x.date, quantity: x.quantity, record: null }];
    const hasCurrent = !!(x.date || (x.quantity !== '' && x.quantity != null));
    const previous = (hasCurrent ? history.slice(0, -1) : history).filter(r => r.date || (r.quantity !== '' && r.quantity != null));
    return previous.reverse().map(r => {
      const record = r.record, cap = record && record.standardCap && P.INK_COLOURS.includes(x.key) ? '<span class="pill cap-pill">Standard Cap</span>' : '';
      return `<tr><td>${e(x.label)}${cap}</td><td data-l="Date">${consumableValue(r.date, true)}</td><td data-l="Quantity">${consumableValue(r.quantity)}</td><td data-l="Record"><span class="muted">Previous</span></td><td data-l="Actions">${consumableActions(m, x, record)}</td></tr>`;
    });
  }).join('');
  const previousBody = body || '<tr><td colspan="5" class="muted">No previous records. Current values are shown in the Current Consumable card.</td></tr>';
  return `<section class="card"><div class="card-head"><h2 class="section-title">Consumable Ink &amp; Maintenance Box</h2>${machineOnly(`<button class="button secondary" data-act="addConsumable" data-k="${e(m.id)}">Add Replacement</button>`)}</div><div class="scroll consumable-scroll"><table class="cards"><thead><tr><th>Item</th><th>Date</th><th>Quantity</th><th>Record</th><th>Actions</th></tr></thead><tbody>${previousBody}</tbody></table></div><p class="help after">Previous records only. Use the edit or delete icon on a previous row. Add Replacement moves the current value here when a new replacement is added.</p></section>`;
}
function machineView(id) {
  const m = mach(id); if (!m) return notFound();
  P.ensureInkRecordsForMachine(data, m);
  const done = jobsOf(id).filter(j => j.status === 'done').sort((a, b) => a.doneOn.localeCompare(b.doneOn));
  const read = done.filter(j => j.report.pages); let avg = ''; if (read.length > 1) { const a = read[0], b = read.at(-1), d = P.daysBetween(a.doneOn, b.doneOn); if (d > 0) avg = num(Math.round((b.report.pages - a.report.pages) / d * 30.4)); }
  const miss = P.missingInfo(m);
  hero(`${m.customer}, ${m.location}`, `${back('#/machines', 'Machines')} · ${e(m.model)} · ${e(m.serial)}`);
  return `<div class="bar"><div><strong>${miss.length ? `Missing: ${miss.join(', ')}` : 'Details Complete'}</strong></div><div class="bar-actions">${m.retired ? machineOnly(`<button class="button secondary" data-act="unretire" data-k="${id}">Return To Schedule</button>`) : `<a class="button" href="#/record/${id}">Record Visit</a>`}${machineOnly(`<button class="button secondary" data-act="editMachine" data-k="${id}">Edit</button>${m.retired ? '' : `<button class="button danger" data-act="retire" data-k="${id}">Remove</button>`}`)}</div></div>
  <section class="card"><h2 class="section-title">Asset Details</h2>${facts([['Region', e(m.region)], ['Area', e(m.area)], ['Sales Person', e(m.salesPerson)], ['Contact', e(m.contact)], ['Warranty Start', P.fmtDate(m.start)], ['Warranty Expiry', `${P.fmtDate(m.expiry) || 'No Date'} ${warrantyPill(m)}`], m.pageLimit && ['Warranty Page Limit', num(m.pageLimit)], read.length && ['Last Page Counter', num(read.at(-1).report.pages)], avg && ['Average Pages A Month', avg]], 'three')}</section>
  ${currentConsumableCard(m, data.inkRecords)}
  ${consumableCard(m, data.inkRecords)}`;
}
const cleanSerial = s => s.toUpperCase().replace(/\s/g, '');
/* Marks a record as not in the database yet. */
const touch = id => { data.pending[id] = data.pending[id] || 'edit'; };
/* Remembers a Deleted Visit so the deletion travels with the next sync instead of the visit coming back. */
const tombstone = id => { data.tombstones = [...(data.tombstones || []).filter(t => t.id !== id), { id, at: new Date().toISOString() }]; };
/* Saved Visits changed on this device that the shared database does not have yet. */
function pendingVisits() {
  const inDb = new Map(((master && master.visits) || []).map(j => [j.id, j])), ids = new Set();
  P.visitJobs(data).forEach(j => { const r = inDb.get(j.id); if (!r || JSON.stringify(r) !== JSON.stringify(j)) ids.add(j.id); });
  (data.tombstones || []).forEach(t => { const r = inDb.get(t.id); if (r && (!r.savedAt || t.at > r.savedAt)) ids.add(t.id); });
  return ids.size;
}
async function machineDialog(m) {
  const isNew = !m; m = m || { customer: '', region: '', location: '', model: '', serial: '', start: '', expiry: '', contact: '', salesPerson: '' };
  const contacts = P.parseContacts(m.contact || ''), c0 = contacts[0] || { name: (m.contact || '').trim(), phone: '' };
  const salesPeople = [...new Set([...P.SALES_PERSONS, ...(m.salesPerson ? [m.salesPerson] : [])])];
  const v = await ask(isNew ? 'Add New Record' : 'Edit Record', `${isNew ? `<p class="muted">Record No. ${P.nextNo(data)} In The Database. PM Dates Are Planned For You.</p>` : ''}<div class="fields">
    ${field('Customer (end user) *', 'customer', m.customer, 'list="dl1"')}<datalist id="dl1">${options([...new Set(data.machines.map(x => x.customer))])}</datalist>
    <div class="field"><label for="f_region">Region</label><select id="f_region" name="region">${options([['', 'Choose Region'], ...new Set([...P.AREAS.map(a => a.name), ...data.machines.map(x => x.region).filter(Boolean).filter(r => !['cheras', 'n9', 'shah alam'].includes(r.trim().toLowerCase())), ...(m.region ? [m.region] : [])])], m.region)}</select></div>
    ${field('Location Or Department', 'location', m.location)}
    ${field('Model *', 'model', m.model, 'list="dl3"')}<datalist id="dl3">${options(Object.keys(P.MODELS))}</datalist>
    ${field('Serial Number *', 'serial', m.serial, isNew ? 'autocapitalize="characters" spellcheck="false"' : 'readonly')}
    ${field('Contact Name', 'contactName', c0.name)}${field('Contact Number', 'contactNumber', c0.phone, 'placeholder="0123456789"')}
    ${field('Warranty Start', 'start', m.start, `type="date" min="${minDate}" max="${maxDate}"`)}${field('Warranty End', 'expiry', m.expiry, `type="date" min="${minDate}" max="${maxDate}"`)}
    ${field('Area', 'area', '')}
    <div class="field"><label for="f_salesPerson">Sales Person</label><select id="f_salesPerson" name="salesPerson">${options([['', 'Choose Sales Person'], ...salesPeople], m.salesPerson)}</select></div>
</div>`, isNew ? 'Add record' : 'Save', {
    check: v => {
      if (!v.customer.trim() || !v.model.trim() || !v.serial.trim()) return 'Customer, Model And Serial Number Are Required.';
      if (isNew && !/^[A-Z0-9-]+$/.test(cleanSerial(v.serial))) return 'Use Only Letters, Numbers And Dashes In The Serial Number.';
      if (isNew && mach(cleanSerial(v.serial))) return `This Serial Number Is Already In The Database (${mach(cleanSerial(v.serial)).customer}).`;
      if (v.start && v.expiry && v.expiry < v.start) return 'Warranty End Is Before Warranty Start.';
      return '';
    } });
  if (!v) return;
  Object.keys(v).forEach(k => { v[k] = v[k].trim(); });
  // Consumable fields are intentionally not part of this dialog. Preserve the
  // existing embedded values; Add Replacement on the asset page changes history.
  const consumables = m.consumables || P.emptyConsumables();
  P.CONSUMABLE_ITEMS.forEach(({ key }) => { delete v[key + 'Date']; delete v[key + 'Quantity']; });
  const extras = contacts.slice(1).map(c => c.name && c.phone ? `${c.name} | ${c.phone}` : c.name || c.phone);
  v.contact = [v.contactNumber ? (v.contactName ? `${v.contactName} | ${v.contactNumber}` : v.contactNumber) : v.contactName, ...extras].filter(Boolean).join(' / ');
  delete v.contactName; delete v.contactNumber;
  const serial = isNew ? cleanSerial(v.serial) : m.serial, loc = P.locate(v.region, v.location), same = !isNew && v.region === m.region && v.location === m.location;
  const out = { ...m, ...v, consumables, model: v.model.toUpperCase(), serial, id: isNew ? serial : m.id, ...(isNew && { no: P.nextNo(data) }), site: same ? m.site : loc.site, area: v.area || (same ? m.area : loc.area) };
  const changed = isNew || out.area !== m.area || String(out.interval || '') !== String(m.interval || '') || out.model !== m.model;
  if (isNew) { data.machines.push(out); data.pending[serial] = 'new'; } else { touch(m.id); if (changed) data.jobs = data.jobs.filter(j => j.machineId !== m.id || j.status !== 'open' || j.date <= now || j.pinned); data.machines[data.machines.findIndex(x => x.id === m.id)] = out; }
  // Existing machines keep their linked consumable history when asset details change.
  if (isNew) P.syncInkRecords(data, out, null);
  P.plan(data, now, { keepOpen: true }); save(); toast(isNew ? `Record No. ${out.no} added` : 'Record Saved');
  if (isNew && page(location.href) !== 'settings') location.hash = '#/machine/' + serial; else render();
}
async function consumableDialog(m) {
  if (!m) return;
  const option = item => {
    const ink = P.INK_COLOURS.includes(item.key);
    return `<div class="consumable-option">
      <label class="show"><input type="checkbox" name="item_${item.key}" value="1"> ${e(item.label)}</label>
      <input type="number" name="quantity_${item.key}" value="1" min="0" step="any" inputmode="decimal" placeholder="Qty" aria-label="${e(item.label)} Quantity">
      ${ink ? `<label class="show standard-cap-option"><input type="checkbox" name="standardCap_${item.key}" value="1"> Standard Cap</label>` : ''}
    </div>`;
  };
  const inkItems = P.CONSUMABLE_ITEMS.filter(item => P.INK_COLOURS.includes(item.key)), otherItems = P.CONSUMABLE_ITEMS.filter(item => !P.INK_COLOURS.includes(item.key));
  const v = await ask('Add Consumable Replacement', `<p class="muted">${e(m.customer)} · ${e(m.model)} · ${e(m.serial)}</p><div class="fields">
    <fieldset class="full"><legend>Consumables *</legend><p class="help">Select one or more. Enter a quantity for each selected item. Each ink has its own Standard Cap tick.</p><div class="consumable-options">${inkItems.map(option).join('')}</div>
      <div class="consumable-options consumable-options-other">${otherItems.map(option).join('')}</div></fieldset>
    ${dateField('Replacement Date *', 'date', now)}
  </div><p class="help after">One date is used for every selected consumable. Standard Cap is an ink specification, not a separate consumable.</p>`, 'Add Replacement', {
    className: 'consumable-dialog',
    check: x => {
      const selected = P.CONSUMABLE_ITEMS.filter(item => x['item_' + item.key]);
      if (!selected.length) return 'Select At Least One Consumable.';
      for (const item of inkItems) {
        if (x['standardCap_' + item.key] && !x['item_' + item.key]) return `Select ${item.label} Before Ticking Standard Cap.`;
      }
      if (!x.date) return 'Choose The Replacement Date.';
      for (const item of selected) {
        const q = String(x['quantity_' + item.key] ?? '').trim();
        if (!q) return `Enter The Quantity For ${item.label}.`;
        if (!Number.isFinite(Number(q)) || Number(q) < 0) return `${item.label} Quantity Must Be Zero Or A Positive Number.`;
      }
      return '';
    },
  });
  if (!v) return;
  const items = P.CONSUMABLE_ITEMS.filter(item => v['item_' + item.key]);
  if (!items.length) return;
  items.forEach(item => P.addInkRecord(data, m, item.key, { date: v.date, quantity: v['quantity_' + item.key], standardCap: P.INK_COLOURS.includes(item.key) && !!v['standardCap_' + item.key] }));
  touch(m.id); save(); render(); toast(`${items.length} Replacement${items.length === 1 ? '' : 's'} Added`);
}
async function editConsumableDialog(m, record) {
  if (!m || !record) return;
  const item = P.CONSUMABLE_ITEMS.find(x => x.key === record.item);
  if (!item) return;
  const ink = P.INK_COLOURS.includes(record.item), date = record.date && record.date.d ? record.date.d : record.date;
  const v = await ask('Edit Consumable Replacement', `<p class="muted">${e(m.customer)} · ${e(m.model)} · ${e(m.serial)} · ${e(item.label)}</p><div class="fields">
    ${dateField('Replacement Date *', 'date', date)}
    ${field('Quantity *', 'quantity', record.quantity, 'type="number" min="0" step="any" inputmode="decimal"')}
    ${ink ? `<label class="show standard-cap-option full"><input type="checkbox" name="standardCap" value="1"${record.standardCap ? ' checked' : ''}> Standard Cap <span class="muted">(ink spec only)</span></label>` : ''}
  </div><p class="help after">This changes only the selected replacement row.</p>`, 'Save Changes', {
    className: 'consumable-dialog',
    check: x => {
      if (!x.date) return 'Choose The Replacement Date.';
      const q = String(x.quantity ?? '').trim();
      if (!q) return 'Enter The Quantity.';
      if (!Number.isFinite(Number(q)) || Number(q) < 0) return 'Quantity Must Be Zero Or A Positive Number.';
      return '';
    },
  });
  if (!v) return;
  P.updateInkRecord(data, m, record.id, { date: v.date, quantity: v.quantity, standardCap: ink && !!v.standardCap });
  touch(m.id); save(); render(); toast('Replacement Updated');
}

// ---------- Settings ----------
function databaseCard() {
  const ids = Object.keys(data.pending).filter(mach), list = ids.slice(0, 10), n = pool('all').length;
  return `<section class="card" id="db"><div class="card-head"><h2>Database</h2><span class="help">${box ? `Last saved to the database ${savedDay(box.saved)}` : ''}</span></div>
    <div class="addrow"><p class="muted">${plural(n, 'Record')}. Add a printer one at a time here.</p><button class="button" data-act="addMachine">Add New Record</button></div>
    ${ids.length ? `<h3 class="after">Not In The Database Yet (${ids.length})</h3>${list.map(id => { const m = mach(id), isNew = data.pending[id] === 'new'; return `<div class="record"><span><strong><a href="#/machine/${e(id)}">${e(m.customer)} · ${e(m.model)} · ${e(m.serial)}</a></strong><small>${isNew ? 'New record' : 'Changed'}${m.no ? `, No. ${e(m.no)}` : ''}${m.location ? ` · ${e(m.location)}` : ''}</small></span>${isNew ? `<button class="button danger" data-act="dropNew" data-k="${e(id)}" aria-label="Delete ${e(m.customer)}, ${e(m.serial)}">Delete</button>` : ''}</div>`; }).join('')}${ids.length > 10 ? `<p class="help after">And ${ids.length - 10} more.</p>` : ''}` : ''}
  </section>`;
}
function publishCard() {
  const n = Object.keys(data.pending).filter(mach).length, users = isAdmin() && teamPending(), visits = pendingVisits(), any = n || users || visits;
  return `<form id="lock" class="card"><div class="card-head"><h2>Save To Database</h2>${any ? '<span class="pill warn">Changes Waiting</span>' : '<span class="pill ok">Up To Date</span>'}</div><p class="muted">${any ? `${[n && plural(n, 'Record'), users && 'user changes', visits && plural(visits, 'Saved Visit')].filter(Boolean).join(' and ')} on this device only. Save To Database so every device gets them.` : 'Do this after you add or change records, users or visits.'}</p>
    <div class="actions after"><button class="button${any ? '' : ' secondary'}">${hasTokenRaw() ? '1. Save To Database Now' : '1. Download Locked File'}</button><a class="button secondary" href="${DB_UPLOAD}" target="_blank" rel="noopener">2. Upload It To GitHub (Fallback)</a></div><p class="help after">${hasTokenRaw() ? 'A sync token is saved on this device, so step 1 writes <b>database.json</b> straight to GitHub — no manual upload, no super admin needed. ' : ''}Without a token: on GitHub, drop in the file and choose Commit changes. The file must be named exactly <b>database.json</b>, not database (1).json. Wait about a minute, then open this site again or tap Sync Now to check that it says Up To Date.</p></form>`;
}
function logoCard() {
  const logo = data.settings.logo || '';
  return `<section class="card"><div class="card-head"><h2>Report Logo</h2>${logo ? '<span class="pill ok">Set</span>' : '<span class="pill warn">Not Set</span>'}</div>
  <p class="muted">Shown at the top of generated PDF reports (and printed forms) on every device. JPG or PNG; the image is resized and saved in the shared database.</p>
  ${logo ? `<div class="after"><img src="${e(logo)}" alt="Report Logo" style="max-height:64px;width:auto"></div>` : ''}
  <div class="actions after"><button type="button" class="button secondary" data-act="logo">Choose Logo Image</button>${logo ? '<button type="button" class="button danger" data-act="clearLogo">Remove Logo</button>' : ''}</div>
  <p class="help after">After Choosing Or Removing A Logo, Tap <b>Save To Database</b> Below (Or Sync Now With A Token) So Technicians' Devices Receive It Too.</p></section>`;
}
function syncCard() {
  const visits = pendingVisits(), hasTok = hasTokenRaw();
  return `<section class="card"><div class="card-head"><h2>Sync Between Devices</h2><span class="pill ${visits ? 'warn' : 'ok'}">${visits ? `${plural(visits, 'Visit')} Waiting` : 'Up To Date'}</span></div>
  <p class="muted">With A Token Saved Below, Visits Sync Automatically Between This Device And The GitHub Repo — On Open And Right After Recording. No Super Admin Handling Needed. Database Last Synced ${data.dbSaved ? savedDay(data.dbSaved) : '—'} · Visits Auto-Sync: <b>${data.lastVisitSync ? savedDay(data.lastVisitSync) : hasTok ? 'Waiting For First Sync — Tap Sync Now' : 'Not Set Up Yet'}</b>.</p>
  <div class="actions after"><button type="button" class="button secondary" data-act="syncNow">Sync Now</button><button type="button" class="button secondary" data-act="exportVisits">Send My Visits To Super Admin</button>${isAdmin() ? '<button type="button" class="button secondary" data-act="importVisits">Import Technician Visits</button>' : ''}</div>
  <form id="ghtoken" class="after"><div class="fields"><div class="field full"><label for="f_ghtoken">${isAdmin() ? 'GitHub Auto-Sync Token' : 'Auto-Sync Token (From Super Admin)'}</label><input type="password" id="f_ghtoken" name="token" autocomplete="off" spellcheck="false" placeholder="${hasTok ? 'Token Saved On This Device — Paste A New One To Replace It' : 'Paste The Token From The Super Admin'}"></div></div>
  <div class="actions after"><button class="button secondary">Save Token</button><button type="button" class="button secondary" data-act="clearToken">Remove Token</button></div></form>
  <p class="help after">${isAdmin() ? `<b>One-Time Setup:</b> On GitHub, Open Settings → Developer Settings → Fine-Grained Tokens → Generate Token. Choose Owner <b>arerive</b>, “Only Select Repositories” → <b>EpsonPM</b>, Repository Permissions → <b>Contents: Read And Write</b>. Send that token once to each technician (e.g. WhatsApp); each person pastes it in this box on their own device. Anyone holding this token can read/write this repo's data files, so share it only with technicians and revoke it in GitHub if a phone is lost. Without a token, the manual <b>Send My Visits</b> / <b>Import Technician Visits</b> Buttons Above Still Work As Fallback. With A Token Saved On This Device, <b>Save To Database</b> publishes machines and visits directly — any technician can do it, no super admin needed.` : `<b>Token:</b> Paste The Token Your Super Admin Sent You And Tap <b>Save Token</b> — Once Only. After That, Your Visits Sync Automatically And You Do Not Need To Send Files. Keep The Token Private And Do Not Share It With Anyone. Changed Phone? Paste It Again On The New Phone, Or Ask The Super Admin For A Fresh One. Without A Token, <b>Send My Visits To Super Admin</b> above still works as the manual fallback.`}</p></section>`;
}
function printersCard() {
  const companies = [...new Set(data.machines.map(m => m.customer))].sort((a, b) => a.localeCompare(b));
  const of = c => data.machines.filter(m => m.customer === c).sort((a, b) => (a.model + a.serial).localeCompare(b.model + b.serial));
  const opt = m => `<option value="${e(m.id)}">${e(m.model)} · ${e(m.serial)}${m.location ? ' · ' + e(m.location) : ''}</option>`;
  const first = companies.length ? of(companies[0]) : [];
  return `<section class="card"><div class="card-head"><h2>Existing Printers</h2><span class="help">${plural(data.machines.length, 'Record')}</span></div>
  <p class="muted">Pick A Company, Then Pick A Printer, Then Tap Edit To Change Its Details — Customer, Location, Model, Contact, Warranty Dates, Area And PM Interval. The Serial Number Cannot Be Changed.</p>
  <div class="fields">
    <div class="field"><label for="f_pco">Company</label><select id="f_pco" name="pco">${options(companies)}</select></div>
    <div class="field"><label for="f_pprinter">Printer</label><select id="f_pprinter" name="pprinter">${first.map(opt).join('') || '<option value="">No Printers For This Company</option>'}</select></div>
  </div>
  <div class="actions after"><button type="button" class="button" id="editPrinterBtn" data-act="editMachine" data-k="${first.length ? e(first[0].id) : ''}"${first.length ? '' : ' disabled'}>Edit Printer</button></div>
  <p class="help after">Moving A Printer To A New Region? Edit It And Set Its <b>Region</b> To The State (e.g. Kedah, Sabah, Sarawak) — The Area Follows Automatically. Afterwards Tap <b>Save To Database</b> Below So Every Device Gets The Change.</p></section>`;
}
function refreshPrinterOptions() {
  const co = $('#f_pco'), sel = $('#f_pprinter'), btn = $('#editPrinterBtn');
  if (!co || !sel || !btn) return;
  const list = data.machines.filter(m => m.customer === co.value).sort((a, b) => (a.model + a.serial).localeCompare(b.model + b.serial));
  sel.innerHTML = list.map(m => `<option value="${e(m.id)}">${e(m.model)} · ${e(m.serial)}${m.location ? ' · ' + e(m.location) : ''}</option>`).join('') || '<option value="">No Printers For This Company</option>';
  btn.dataset.k = list.length ? list[0].id : ''; btn.disabled = !list.length;
}
function settings() {
  hero('Settings', `Signed In As ${e(me.name)}`);
  if (!isAdmin()) return syncCard() + publishCard();   // technicians: sync, the save button and the token — no backup, printed forms, users or plan settings
  return `<div class="bar bar-backup"><div><strong>Back Up Your Records</strong><small>Everything Is Saved In This Browser On This Device Only. Use A Backup To Move To Another Computer Or Phone.</small></div><div class="bar-actions"><button class="button secondary" data-act="backup">Download Backup</button><button class="button secondary" data-act="restore">Restore A Backup</button>${adminOnly('<button class="button secondary" data-act="import">Choose Workbook</button>')}</div></div>
  ${usersCard() + databaseCard() + printersCard() + logoCard() + syncCard() + publishCard()}`;
}
function pickFile(accept, cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { if (i.files[0]) cb(i.files[0]); }; i.click(); }

// ---------- Excel ----------
/* The Machines sheet keeps the current values used by workbook import. This
   separate sheet has one row per linked record, so repeated replacements and
   older dates are not collapsed into the current value. */
function inkExportRows(machines) {
  const rows = [], hasValue = r => !!(r && (r.date || (r.quantity !== '' && r.quantity != null)));
  const dateCell = r => { const value = r.date && r.date.d ? r.date.d : r.date; return value ? { d: value } : ''; };
  machines.forEach(m => {
    const currentRows = P.consumableRows(m, data.inkRecords);
    P.CONSUMABLE_ITEMS.forEach(item => {
      const base = [m.customer, m.location, m.model, m.serial || m.id, item.label];
      const linked = (data.inkRecords || []).filter(r => r && r.machineId === m.id && r.item === item.key);
      if (linked.length) {
        const last = linked[linked.length - 1], current = last && !last.deleted && hasValue(last) ? last : null;
        linked.forEach(r => rows.push([...base, dateCell(r), r.quantity ?? '', r.standardCap && P.INK_COLOURS.includes(item.key) ? 'Yes' : 'No', r.deleted ? 'Cleared' : r === current ? 'Current' : 'Previous', r.id || '']));
        return;
      }
      // Older backups may still only have embedded consumable history.
      const currentRow = currentRows.find(x => x.key === item.key), history = currentRow.history || [], hasCurrent = hasValue(currentRow);
      history.forEach((r, i) => rows.push([...base, r.date ? { d: r.date } : '', r.quantity ?? '', 'No', hasCurrent && i === history.length - 1 ? 'Current' : 'Previous', `legacy:${m.id || m.serial}:${item.key}:${i}`]));
    });
  });
  return rows;
}
function excelSheets() {
  const status = j => j.status === 'done' ? { v: P.RESULTS[j.report.result], s: j.report.result === 'ok' ? 'done' : 'late' } : j.status === 'skipped' ? 'Skipped' : isLate(j) ? { v: 'Overdue', s: 'late' } : 'Planned';
  const cts = m => { const c = P.parseContacts(m.contact); return [c.map(x => x.name).join(' / '), c.map(x => x.phone).join(' / ')]; }, date = d => d ? { d } : '';
  const W = m => { const w = P.warranty(m, now); return w.key === 'expired' ? { v: 'Expired', s: 'late' } : w.label; };
  const active = data.machines.filter(m => !m.retired), at = data.jobs.map(j => P.monthIdx(j.date)), lo = Math.min(...at), months = at.length ? Array.from({ length: Math.max(...at) - lo + 1 }, (_, i) => lo + i) : [], rows = yearRows();
  const sched = visits(data.jobs).flatMap(v => v.jobs.map((j, i) => { const m = v.machines[i], r = j.status === 'done' ? j.report : {}; return [{ d: j.date }, P.DAYS[P.dow(j.date)], m.area, m.customer, m.location, m.model, m.serial, ...cts(m), date(m.expiry), W(m), status(j), date(j.doneOn), r.tech || '', r.pages ? +r.pages : '', ...P.TASKS.map(([t]) => r.tasks ? P.TASK_RESULT[r.tasks[t]] || 'Not Marked' : ''), r.parts || '', r.notes || j.reason || '']; }));
  return [
    { name: 'PM Schedule', cols: [13, 6, 30, 30, 20, 12, 14, 20, 22, 14, 14, 27, 13, 16, 12, ...P.TASKS.map(() => 14), 22, 36], freeze: 0, rows: [['PM Date', 'Day', 'Area', 'Customer', 'Location', 'Model', 'Serial Number', 'Contact', 'Phone', 'Warranty Until', 'Warranty', 'PM Status', 'Completed', 'Technician', 'Page Counter', ...P.TASKS.map(t => t[1]), 'Parts Used', 'Notes'], ...sched] },
    { name: 'Year Plan', cols: [30, 30, 18, 10, ...months.map(() => 10)], freeze: 2, rows: [['Area', 'Customer', 'Site', 'Machines', ...months.map(P.monthLabel)], ...rows.map(r => [r.area, r.customer, r.site, r.n, ...months.map(i => { const c = r.cells[i]; if (!c) return ''; const done = c.every(v => v.jobs.every(P.isDone)); return c.length === 1 ? { d: c[0].date, s: done ? 'shortDone' : 'short' } : { v: c.map(v => P.fmtDate(v.date).slice(0, -5)).join(', '), ...(done && { s: 'done' }) }; })])] },
    { name: 'Machines', cols: [6, 30, 15, 20, 12, 14, 14, 14, 14, 14, 20, 22, 14, 12, 13, 13, 22, ...P.CONSUMABLE_ITEMS.flatMap(() => [16, 14])], freeze: 0, rows: [['No.', 'Customer', 'Region', 'Location', 'Model', 'Serial Number', 'Warranty Start', 'Warranty Until', 'Warranty', 'Page Limit', 'Contact', 'Phone', 'Sales Person', 'PM Every (Months)', 'Last PM', 'Next PM', 'Missing Details', ...P.CONSUMABLE_ITEMS.flatMap(({ label }) => [`${label} Date`, `${label} Quantity`])], ...active.map(m => [+m.no || m.no || '', m.customer, m.region, m.location, m.model, m.serial, date(m.start), date(m.expiry), W(m), m.pageLimit || '', ...cts(m), m.salesPerson || '', P.intervalOf(m, data.settings), date(lastDone(m.id)?.doneOn), date(nextOpen(m.id)?.date), P.missingInfo(m).join(', '), ...P.consumableRows(m, data.inkRecords).flatMap(x => [x.date ? { d: x.date } : '', x.quantity])])] },
    { name: 'Ink Records', cols: [30, 20, 12, 14, 22, 16, 14, 14, 16, 36], freeze: 0, rows: [['Customer', 'Location', 'Model', 'Serial Number', 'Consumable', 'Date', 'Quantity', 'Standard Cap', 'Record Status', 'Record ID'], ...inkExportRows(active)] },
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
      ['Location', m.location + (m.location !== m.region ? ', ' + m.region : ''), 'Serial Number', m.serial],
      ['Contact', c ? `${c.name} ${c.phone}` : '', 'Warranty Expiry', P.fmtDate(m.expiry)],
      ['Page Counter', num(r.pages), 'Technician', r.tech || '']],
    checklistCols: Object.values(P.TASK_RESULT), checklistKeys: Object.keys(P.TASK_RESULT),
    checklist: P.TASKS.map(([k, t]) => [t, r.tasks && r.tasks[k] ? r.tasks[k] : '']),
    resultOptions: Object.entries(P.RESULTS), result: r.result || '',
    parts: r.parts || '', notes: r.notes || '',
    tech: r.tech || '', techSign: r.techSign || '', rep: r.rep || '', custSign: r.custSign || '' };
}
function sheet(j) {
  const v = reportView(j);
  const row = x => `<tr>${x.slice(0, 2).concat(x.slice(2)).map((cell, i) => `<td>${i % 2 === 0 ? cell : e(cell)}</td>`).join('')}</tr>`;
  return `<div class="sheet"><header><div>${v.logo ? `<img class="rptlogo" src="${e(v.logo)}" alt="">` : ''}<h1>Preventive Maintenance Report</h1>${v.company ? `<div>${e(v.company)}</div>` : ''}</div><div>Date: <b>${v.dateText}</b></div></header>
  <table class="info">${v.info.map(row).join('')}</table>
  <h2>Maintenance Checklist</h2><table><tr><th>Task</th>${v.checklistCols.map(t => `<th class="tick">${t}</th>`).join('')}</tr>${v.checklist.map(([t, res]) => `<tr><td>${t}</td>${v.checklistKeys.map(k => `<td class="tick">${k === res ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</table>
  <h2>Overall Result</h2><p>${v.resultOptions.map(([k, t]) => `${v.result === k ? '☑' : '☐'} ${t}`).join('&emsp;')}</p>
  <h2>Parts / Consumables Used</h2><div>${e(v.parts) || '<br>'}</div><h2>Findings And Follow-Up Notes</h2><div class="remarks">${e(v.notes)}</div>
  <div class="sign"><div class="${v.techSign ? 'signed' : ''}">${v.techSign ? `<img class="custsign" src="${e(v.techSign)}" alt="Technician Signature">` : ''}<span>Technician: ${e(v.tech)}<br>Date: ${e(v.dateText)}</span></div><div class="${v.custSign ? 'signed' : ''}">${v.custSign ? `<img class="custsign" src="${e(v.custSign)}" alt="Customer Signature">` : ''}<span>Customer: ${e(v.rep)}<br>Date: ${e(v.dateText)}</span></div></div></div>`;
}
function print(js) { $('#print').innerHTML = js.filter(j => j.status !== 'skipped').map(sheet).join(''); window.print(); }

/* ---------- PDF report and WhatsApp ---------- */
function sheetData(j) {
  const v = reportView(j);
  return { title: 'Preventive Maintenance Report', company: v.company, dateText: v.dateText, logo: v.logo, info: v.info,
    checklist: v.checklist, checklistCols: v.checklistCols, resultOptions: v.resultOptions, result: v.result,
    parts: v.parts, notes: v.notes, tech: v.tech, techSign: v.techSign, rep: v.rep, sign: v.custSign };
}
const pdfBlob = js => new Blob([window.PMPDF.build(js.map(sheetData))], { type: 'application/pdf' });
function pdfName(js) { const m = mach(js[0].machineId), r = js[0].report || {}; return `Epson PM report ${m.serial} ${r.doneOn || js[0].date}.pdf`; }
async function sharePdf(js) {
  js = js.filter(j => j.status !== 'skipped'); if (!js.length) return toast('No Completed Visit To Send');
  const m = mach(js[0].machineId), r = js[0].report || {}, c = P.parseContacts(m.contact)[0];
  const blob = pdfBlob(js), name = pdfName(js);
  const text = `Hi ${c ? c.name + ' ' : ''}, Here Is The Preventive Maintenance Report${js.length > 1 ? ` (${js.length} Machines)` : ''} for ${m.model} (${m.serial}) at ${m.customer}. Completed ${P.fmtDate(r.doneOn || js[0].date)} by ${r.tech || 'our technician'}. Overall Result: ${P.RESULTS[r.result] || ''}. Thank You.`;
  try {
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Epson PM report', text }); return; }
  } catch (err) { if (err.name === 'AbortError') return; }
  download(name, [blob], 'application/pdf');
  if (c) window.open(`https://wa.me/6${c.phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  toast('PDF Downloaded — Attach It In The WhatsApp Chat');
}

// ---------- Actions ----------
const act = {
  excel() { download(`PM schedule ${now}.xlsx`, window.XLSXWriter.workbook(excelSheets()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Excel File Downloaded'); },
  backup() { download(`Epson PM backup ${now}.json`, [JSON.stringify(data)], 'application/json'); toast('Backup Downloaded'); },
  syncNow() { syncNow(); },
  /* Header button: publish this device's records to the shared database. */
  saveDatabase() { if (!unlocked) return; toast('Saving To The Database…'); lockFile(); },
  async exportVisits() {
    let jobs = P.visitJobs(data), deleted = data.tombstones || [];
    if (!jobs.length && !deleted.length) return toast('No Saved Visits To Send Yet');
    try {
      if (!data.settings.syncKey && /^https?:/.test(location.protocol)) { await syncNow(); jobs = P.visitJobs(data); deleted = data.tombstones || []; }
      if (!data.settings.syncKey) return await ask('One More Step First', `<p>This Device Does Not Have The Shared Sync Key Yet, So The Visits File Cannot Be Locked For The Super Admin.</p><p><b>Super Admin:</b> Sign In On Your Own Device, Open Settings, Tap <b>Save To Database → 1. Download Locked File</b>, then upload it to GitHub with step 2. When it is published, the technician reopens this site and taps Send again. The super admin never needs to sign in on the technician'S Device.</p>`, 'Got it', { Cancel: 'Close' });
      const payload = await window.LOCK.enc(data.settings.syncKey, { jobs, deleted });
      const text = JSON.stringify({ format: 'epson-pm-visits-1', exportedAt: new Date().toISOString(), from: me ? me.name : '', payload }, null, 1);
      const name = `Epson PM visits ${now}.json`;
      try {
        const file = new File([text], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && window.matchMedia('(pointer: coarse)').matches) { await navigator.share({ files: [file], title: 'Epson PM Visits To Super Admin' }); return toast('Visits File Ready. Send It To The Super Admin'); }
      } catch (err) { if (err && err.name === 'AbortError') return; }
      download(name, [text], 'application/json');
      toast('Visits File Downloaded. Send It To The Super Admin');
    } catch (err) {
      console.error(err);
      toast('Could Not Create The Visits File. Please Try Again');
    }
  },
  clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch { /* storage blocked */ } render(); toast('Sync Token Removed From This Device'); },
  logo() { pickFile('image/*', async file => { try {
    const url = URL.createObjectURL(file), img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const scale = Math.min(1, 800 / (img.naturalWidth || 800)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * scale)); cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const cx = cv.getContext('2d'); cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    data.settings.logo = cv.toDataURL('image/jpeg', .82); save(); render(); toast('Logo Saved. Tap Save To Database So Every Device Gets It');
  } catch { toast('Could Not Use That Image. Try A JPG Or PNG File'); } }); },
  clearLogo() { data.settings.logo = ''; save(); render(); toast('Logo Removed. Tap Save To Database So Every Device Updates'); },
  importVisits() { pickFile('.json,application/json', async file => {
    let f; try { f = JSON.parse(await file.text()); } catch { /* handled below */ }
    if (!f || f.format !== 'epson-pm-visits-1' || !f.payload) return toast('This Is Not A Technician Visits File');
    if (!isAdmin()) return toast('Only The Super Admin Can Import Technician Visits');
    if (!data.settings.syncKey) return toast('Tap Sync Now First, Then Import Again');
    let p; try { p = await window.LOCK.dec(data.settings.syncKey, f.payload); } catch { return toast('Could Not Open This Visits File. It May Be From A Different Database Version'); }
    const jobs = Array.isArray(p.jobs) ? p.jobs : [], deleted = Array.isArray(p.deleted) ? p.deleted : [], unknown = jobs.filter(j => !mach(j.machineId)).length;
    if (!await ask('Import Technician Visits?', `<p>${plural(jobs.length, 'Visit')} From ${e(f.from || 'A Technician')}${f.exportedAt ? `, Sent ${savedDay(f.exportedAt)}` : ''} Will Be Merged Into This Device. Newer Copies Win.${unknown ? `<br>${plural(unknown, 'Visit')} For Machines Not In This Database Will Be Skipped.` : ''}${deleted.length ? `<br>${plural(deleted.length, 'Deleted Visit')} Will Also Be Applied.` : ''}</p><p>After Importing, Use Save To Database So Every Device Gets Them.</p>`, 'Import visits')) return;
    const r = P.mergeVisits(data, jobs, deleted);
    P.plan(data, now, { keepOpen: true }); P.checkPending(data, master); save(); maybeSyncVisits(); render();
    toast(`Visits synced: ${r.added} new, ${r.updated} updated, ${r.removed} removed`);
  }); },
  restore() { pickFile('.json,application/json', async file => {
    let d; try { d = JSON.parse(await file.text()); } catch { /* handled below */ }
    if (!d || !Array.isArray(d.machines) || !Array.isArray(d.jobs) || !d.settings) return toast('This Is Not A Backup File From This Site');
    if (data.machines.length && !await ask('Replace Everything With This Backup?', `<p>The Backup Has ${plural(d.machines.length, 'Machine')} And ${plural(d.jobs.filter(j => j.status === 'done').length, 'Saved Visit')}. What Is On This Device Now Will Be Replaced.</p>`, 'Replace data', { danger: true })) return;
    d = P.migrate(d); data = { ...d, settings: { ...P.defaultSettings(), ...d.settings } }; P.checkPending(data, master); if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Backup Restored');
  }); },
  import() { pickFile('.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel', async file => {
    let res; try { res = /\.csv$/i.test(file.name) ? P.machinesFromCSV(await file.text()) : P.machinesFromSheets(await window.XLSXWriter.read(await file.arrayBuffer())); } catch (x) { return ask('Could Not Import', `<p>${e(x.message)}</p>`, 'Close'); }
    const fresh = res.machines.filter(m => !mach(m.id)).length, x = res.machines.find(m => m.expiry);
    if (!await ask('Import Machines?', `<p>${plural(fresh, 'New Machine')} And ${plural(res.machines.length - fresh, 'Machine')} To Update. PM History Stays.</p>${x ? `<br><p>Date Check: Warranty For ${e(x.customer)} Ends ${P.fmtDate(x.expiry)}.</p>` : ''}${res.skipped.length ? `<br><p class="err">Not Imported: ${res.skipped.slice(0, 8).map(s => `Row ${s.row} (${s.why})`).join(', ')}${res.skipped.length > 8 ? ` and ${res.skipped.length - 8} More` : ''}</p>` : ''}`, 'Import')) return;
    const previousMachines = new Map(res.machines.map(m => [m.id, mach(m.id)]));
    res.machines.forEach(m => { const x = mach(m.id); if (!x) data.pending[m.id] = 'new'; else touch(m.id); });
    P.mergeMachines(data, res.machines);
    res.machines.forEach(m => P.syncInkRecords(data, m, previousMachines.get(m.id) || null));
    P.checkPending(data, master); if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Machines Imported');
  }); },
  async move(k) {
    const v = visits(data.jobs).find(x => x.key === k), open = v.jobs.filter(j => j.status === 'open');
    const r = await ask('Change Visit Date', `<p>${e(v.customer)}, ${e(v.site)}: ${plural(open.length, 'Machine')}</p><div class="fields">${field('New Date', 'date', v.date < now ? now : v.date, `type="date" min="${now}" max="${maxDate}"`, '', 'full')}</div><br><p class="muted" id="dinfo"></p>`, 'Change Date', { check: x => !x.date ? 'Choose a date.' : x.date < now ? 'Choose today or a later date.' : x.date > maxDate ? 'Choose a date within the next 5 years.' : '' });
    if (!r) return;
    open.forEach(j => { j.date = r.date; j.pinned = true; }); save(); location.hash = '#/visit/' + encodeURIComponent(r.date + '|' + k.slice(11)); toast(`Moved To ${P.fmtDay(r.date)}`);
  },
  printVisit(k) { print(visits(data.jobs).find(x => x.key === k).jobs); },
  printJob(k) { print([job(k)]); },
  pdfJob(k) { const j = job(k); download(pdfName([j]), [pdfBlob([j])], 'application/pdf'); toast('PDF Downloaded'); },
  waPdf(k) { sharePdf([job(k)]); },
  pdfVisit(k) { const js = visits(data.jobs).find(x => x.key === k).jobs.filter(j => j.status !== 'skipped'); download(pdfName(js), [pdfBlob(js)], 'application/pdf'); toast('PDF Downloaded'); },
  waVisit(k) { sharePdf(visits(data.jobs).find(x => x.key === k).jobs); },
  showAll() { showAll = true; $('#saved').outerHTML = savedCard(); },
  unskip(k) { const j = job(k); j.status = 'open'; delete j.reason; tombstone(k); save(); maybeSyncVisits(); go('#/record/' + encodeURIComponent(k)); },
  async undo(k) { if (!await ask('Undo This Visit?', '<p>The Report Is Deleted And The PM Goes Back To Planned.</p>', 'Undo Visit', { danger: true })) return; const j = job(k); j.status = 'open'; delete j.doneOn; delete j.report; delete j.savedAt; tombstone(k); save(); maybeSyncVisits(); go('#/record'); toast('Visit Removed. The PM Is Planned Again'); },
  async remove(k) { if (!await ask('Delete This Visit?', '<p>The Report Is Deleted. Planned PM Dates Do Not Change.</p>', 'Delete Visit', { danger: true })) return; tombstone(k); data.jobs = data.jobs.filter(j => j.id !== k); save(); maybeSyncVisits(); go('#/record'); toast('Visit Deleted'); },
  async skip(k) { const r = await ask('Skip This PM?', `<div class="fields">${field('Reason', 'reason', '', 'placeholder="Example: Customer Declined"', '', 'full')}</div>`, 'Skip PM', { danger: true }); if (!r) return; Object.assign(job(k), { status: 'skipped', reason: r.reason.trim(), savedAt: new Date().toISOString() }); save(); maybeSyncVisits(); render(); },
  wf(k) { go('#/machines/' + k); },
  async dropNew(k) {
    const m = mach(k);
    if (jobsOf(k).some(j => j.status === 'done')) return toast('This Record Has Saved Visits. Delete Those Visits First');
    if (!await ask('Delete This New Record?', `<p>${e(m.customer)}, ${e(m.model)}, ${e(m.serial)}. Its Planned PM Dates Are Deleted Too.</p>`, 'Delete Record', { danger: true })) return;
    data.machines = data.machines.filter(x => x.id !== k); data.jobs = data.jobs.filter(j => j.machineId !== k); data.inkRecords = (data.inkRecords || []).filter(r => r.machineId !== k); delete data.pending[k]; delete data.drafts[k]; save(); render(); toast('Record Deleted');
  },
  /* Locks the site again without a page refresh: the password screen comes back and this tab forgets who was signed in. */
  signout() {
    unlocked = false; me = undefined; team = undefined; master = undefined; sessionKey = null; syncedState = null;
    const dlg = $('#dialog'); if (dlg.open) dlg.close();
    $('#notice').hidden = true; render(); $('#f_pw').focus(); toast('Signed Out');
  },
  addUser() { userDialog(); }, editUser(k) { userDialog(k); }, newPw() { const f = $('#f_newpw'); f.value = window.LOCK.newPassword(); f.select(); },
  async dropUser(k) {
    const u = team.users.find(x => x.id === k);
    if (!await ask(`Remove ${u.name}?`, '<p>After You Save To Database, This Password No Longer Opens The Site. Machines And Visits Already On Their Device Stay In That Browser.</p>', 'Remove User', { danger: true })) return;
    await saveTeam(team.users.filter(x => x.id !== k)); render(); toast('User Removed');
  },
  addMachine() { machineDialog(); }, editMachine(k) { machineDialog(mach(k)); }, addConsumable(k) { consumableDialog(mach(k)); },
  editConsumable(k, recordId) {
    const m = mach(k); if (!m) return toast('Asset Not Found');
    P.ensureInkRecordsForMachine(data, m);
    const record = (data.inkRecords || []).find(r => r && String(r.id) === String(recordId) && String(r.machineId) === String(k));
    if (!record) return toast('Replacement Record Not Found');
    editConsumableDialog(m, record);
  },
  async deleteConsumable(k, recordId) {
    const m = mach(k); if (!m) return toast('Asset Not Found');
    P.ensureInkRecordsForMachine(data, m);
    const record = (data.inkRecords || []).find(r => r && String(r.id) === String(recordId) && String(r.machineId) === String(k));
    if (!record) return toast('Replacement Record Not Found');
    const item = P.CONSUMABLE_ITEMS.find(x => x.key === record.item), date = record.date && record.date.d ? record.date.d : record.date;
    if (!await ask('Delete This Replacement?', `<p>${e(item.label)}${date ? ' · ' + e(P.fmtDate(date)) : ''}</p><p>This Permanently Deletes Only This Replacement Row. Other Replacement History Stays.</p>`, 'Delete Replacement', { danger: true })) return;
    try { P.deleteInkRecord(data, m, record.id); } catch (err) { return toast(err.message); }
    touch(k); save(); render(); toast('Replacement Permanently Deleted');
  },
  async retire(k) { if (!await ask('Remove From Schedule?', '<p>Future PM Dates Are Deleted. Past Reports Are Kept, And You Can Return The Machine Later.</p>', 'Remove', { danger: true })) return; mach(k).retired = true; touch(k); data.jobs = data.jobs.filter(j => j.machineId !== k || j.status !== 'open'); save(); render(); toast('Removed From Schedule'); },
  unretire(k) { mach(k).retired = false; touch(k); P.plan(data, now, { keepOpen: true }); save(); render(); toast('Returned To Schedule'); },
};
const ADMIN_ACTS = ['import', 'importVisits', 'addUser', 'editUser', 'dropUser', 'newPw', 'logo', 'clearLogo'];
// Machine record actions: for a super admin and for a technician marked "can edit machines", never for a plain technician.
const MACHINE_ACTS = ['addMachine', 'editMachine', 'addConsumable', 'editConsumable', 'deleteConsumable', 'retire', 'unretire', 'dropNew'];
const mayAct = a => MACHINE_ACTS.includes(a) ? canEditMachines() : isAdmin() || !ADMIN_ACTS.includes(a);
// Embedded file viewers resolve "#/..." against the parent page and go blank, so set the hash directly.
document.addEventListener('click', ev => {
  const a = ev.target.closest('a[href^="#/"]');
  if (a && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); location.hash = a.getAttribute('href'); }
});
document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (b && mayAct(b.dataset.act) && (b.dataset.act !== 'excel' || can('machines'))) { ev.preventDefault(); act[b.dataset.act](b.dataset.k, b.dataset.record); } });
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
  const info = $('#dinfo'); if (info && ev.target.name === 'date') { const d = ev.target.value, js = data.jobs.filter(j => j.date === d && j.status === 'open'); info.textContent = d ? `${P.fmtDay(d)}${P.dayOff(d, '', data.settings.daysOff) ? ' is ' + P.dayOff(d, '', data.settings.daysOff) : ''}. ${js.length ? plural(js.length, 'Machine') + ' Already Planned That Day.' : 'Nothing Else Planned.'}` : ''; }
});
document.addEventListener('change', ev => { if (ev.target.name === 'role') { $('#pagebox').hidden = ev.target.value === 'admin'; $('#editbox').hidden = ev.target.value !== 'tech'; } if (ev.target.id === 'asset') pickAsset(ev.target.value); if (ev.target.id === 'assetmodel') { assetModel = ev.target.value; refreshAssetOptions(); } if (ev.target.id === 'f_pco') refreshPrinterOptions(); if (ev.target.id === 'f_pprinter') { const b = $('#editPrinterBtn'); if (b) { b.dataset.k = ev.target.value; b.disabled = !ev.target.value; } } });

// ---------- Router ----------
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const routes = { dashboard, record, visit, job: jobView, machines, machine: machineView, settings };
const TAB = { visit: 'machines', job: 'record', machine: 'machines' };
const tabOf = r => TAB[r] || (routes[r] ? r : 'dashboard');
function render() {
  document.body.classList.toggle('locked', !unlocked);
  if (!unlocked) { $('#view').innerHTML = gate(); document.title = 'Epson Preventive Maintenance'; return; }   // no page name left in the tab after signing out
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
