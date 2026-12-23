(function () {
'use strict';
const P = window.PM, KEY = 'arifpm-v1';
const $ = s => document.querySelector(s);
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => n === '' || n == null ? '' : Number(n).toLocaleString('en-MY');
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const now = P.today();
/* Page title in the header. */
function hero(title, sub = '') { $('#title').textContent = title; $('#sub').innerHTML = sub; }

// ---------- Data ----------
let data, canSave = true;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { canSave = false; }
  if (raw) { data = P.migrate(JSON.parse(raw)); data.settings = { ...P.defaultSettings(), ...data.settings }; }
  else { data = P.emptyData(); if (window.PM_SEED) P.mergeMachines(data, P.machinesFromCSV(window.PM_SEED).machines); }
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
function ask(title, body, ok, { danger, check } = {}) {
  const d = $('#dialog');
  d.innerHTML = `<form method="dialog" novalidate><h2>${e(title)}</h2>${body}<p class="err" role="alert"></p><div class="actions"><button type="button" class="button secondary" data-x>Cancel</button><button class="button${danger ? ' danger' : ''}" value="ok">${e(ok)}</button></div></form>`;
  d.showModal();
  return new Promise(res => {
    let result = null;
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('form').onsubmit = ev => {
      const v = Object.fromEntries(new FormData(ev.target)); const bad = check && check(v);
      if (bad) { ev.preventDefault(); d.querySelector('.err').textContent = bad; } else result = v;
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
const DB_FILE = 'data/database.json', DB_UPLOAD = 'https://github.com/yamaharazef-hub/arifpm/upload/arena/141919c7-arifpm/data';   // branch that GitHub Pages serves
let box = null, boxWait = /^http/.test(location.protocol);
const boxIsNew = () => box && box.saved > (data.dbSaved || '');
async function findBox() {
  try { const r = await fetch(DB_FILE, { cache: 'no-cache' }); if (r.ok) box = await r.json(); } catch { /* offline: the page still works with saved data */ }
  boxWait = false;
  if (!data.machines.length || $('.dash')) render();
}
const savedDay = iso => { const d = new Date(iso); return P.fmtDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); };
const showBox = '<label class="show"><input type="checkbox" data-in="show"> Show password</label>';
function unlockCard() {
  const have = data.machines.length;
  return `<form id="unlock" class="card unlock"><h2>Open the database</h2><p class="muted">${have ? 'Machine details are updated from GitHub. Your visits and PM dates stay as they are.' : 'The Epson machine list is saved on GitHub, locked with a password. You enter it once on each device.'}</p>
    <div class="field"><label for="f_pw">Password</label><input id="f_pw" name="pw" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false"></div>${showBox}
    <p class="err" role="alert" id="pwerr"></p><div class="actions"><button class="button">Open database</button>${have ? '<a class="button secondary" href="#/dashboard">Cancel</a>' : ''}</div></form>`;
}
async function unlock(f) {
  const b = f.querySelector('button'), err = t => { $('#pwerr').textContent = t; f.pw.focus(); };
  if (!f.pw.value.trim()) return err('Enter the password.');
  if (!window.LOCK.ready()) return err('This browser cannot open the locked database. Use a current version of Chrome, Edge or Safari.');
  b.disabled = true; b.textContent = 'Opening…'; let content;
  try { content = await window.LOCK.open(box, f.pw.value); } catch { b.disabled = false; b.textContent = 'Open database'; return err('That password is not correct.'); }
  P.useShared(data, content, now); data.dbSaved = box.saved; save(); go('#/dashboard'); toast(`${plural(content.machines.length, 'asset')} loaded`);
}
async function lockFile(f) {
  const pw = f.newpw.value.trim(), b = f.querySelector('button');
  $('#lockerr').textContent = pw.length < 12 ? 'Use at least 12 characters. The locked file is public, so a short password can be guessed.' : ''; if (pw.length < 12) return f.newpw.focus();
  b.disabled = true; const sealed = await window.LOCK.seal(P.shared(data), pw); b.disabled = false;
  data.dbSaved = sealed.saved; save(); download('database.json', [JSON.stringify(sealed, null, 1) + '\n'], 'application/json'); toast('Locked file downloaded. Now upload it to GitHub');
}
function database() {
  if (!box) return data.machines.length ? notFound() : emptyState('Database');
  hero('Database', `Saved on GitHub on ${savedDay(box.saved)}`);
  return unlockCard();
}

// ---------- Dashboard (home page) ----------
const recordRow = (href, title, sub, pill) => `<a class="record" href="${e(href)}"><span><strong>${title}</strong><small>${sub}</small></span>${pill}</a>`;
function dashboard() {
  if (!data.machines.length) return emptyState('Dashboard');
  const all = pool('all'), open = data.jobs.filter(j => j.status === 'open' && mach(j.machineId)), y = Math.floor(firstMonth() / 12);
  const inYear = data.jobs.filter(j => !j.extra && j.status !== 'skipped' && +j.date.slice(0, 4) === y && mach(j.machineId)), done = inYear.filter(P.isDone).length;
  const late = open.filter(isLate), soonEnd = P.addDays(now, 30), soon = open.filter(j => j.date >= now && j.date <= soonEnd), follow = pool('follow'), info = pool('info').length;
  const next = visits(open.filter(j => j.date >= now)), lateV = visits(late), last = saved().slice(0, 5);
  hero('Dashboard', `${P.fmtDay(now)}${next[0] ? ` · Next visit: ${P.fmtDay(next[0].date)}, ${e(next[0].customer)}` : ''}`);
  const tile = (href, label, n, sub, cls = '') => `<a class="tile ${cls}" href="${href}"><span>${label}</span><b>${n}</b><small>${sub}</small></a>`;
  const months = yearMonths(y).map(i => { const js = inYear.filter(j => P.monthIdx(j.date) === i), d = js.filter(P.isDone).length, l = js.filter(isLate).length; return { i, n: js.length, d, l, p: js.length - d - l }; });
  const top = Math.max(1, ...months.map(m => m.n)), part = (n, c) => n ? `<i class="${c}" style="height:${(n / top * 100).toFixed(1)}%"></i>` : '';
  const byModel = Object.entries(all.reduce((a, m) => (a[m.model] = (a[m.model] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]), most = byModel[0] ? byModel[0][1] : 1;
  const war = [['active', 'Active'], ['soon', 'Ending in 90 days'], ['expired', 'Expired'], ['unknown', 'No date']].map(([k, l]) => [k, l, all.filter(m => P.warranty(m, now).key === k).length]).filter(x => x[2]);
  const attention = [
    ...lateV.slice(0, 5).map(v => recordRow(visitLink(v), `${e(v.customer)} · ${e(v.site)}`, `${P.fmtDay(v.date)} · ${plural(v.jobs.length, 'machine')}`, visitPill(v))),
    lateV.length > 5 ? `<a class="more" href="#/schedule">All ${lateV.length} overdue visits</a>` : '',
    ...follow.slice(0, 5).map(m => { const j = lastVisit(m.id); return recordRow('#/job/' + encodeURIComponent(j.id), `${e(m.customer)} · ${e(m.model)}`, `${P.fmtDate(j.doneOn)} · ${e(j.report.notes) || e(m.serial)}`, resultPill(j)); }),
    follow.length > 5 ? `<a class="more" href="#/machines/follow">All ${follow.length} machines to follow up</a>` : '',
    info ? recordRow('#/machines/info', `${plural(info, 'machine')} with missing details`, 'Warranty date or contact number', '<span class="pill warn">Incomplete</span>') : '',
  ].join('');
  return `<div class="dash"><div class="bar"><div><strong>${plural(all.length, 'asset')} loaded</strong><small>${boxIsNew() ? `The database saved on GitHub on ${savedDay(box.saved)} is not on this device yet.` : 'Visits are stored in this browser.'}</small></div><div class="bar-actions">${boxIsNew() ? '<a class="button secondary" href="#/database">Open GitHub database</a>' : ''}<button class="button secondary" data-act="excel">Export to Excel</button><a class="button" href="#/record">Record visit</a></div></div>
  <div class="tiles">${tile('#/year/' + y, `PM completed in ${y}`, `${done}<em> / ${inYear.length}</em>`, `${inYear.length ? Math.round(done / inYear.length * 100) : 0}% of the year plan`)}
    ${tile(soon.length ? '#/schedule/' + soon[0].date.slice(0, 7) : '#/schedule', 'Due in 30 days', soon.length, `Until ${P.fmtDate(soonEnd)}`)}
    ${tile('#/schedule', 'Overdue', late.length, late.length ? plural(lateV.length, 'visit') + ' to reschedule' : 'All on time', late.length ? 'bad' : '')}
    ${tile('#/machines/follow', 'Needs follow-up', follow.length, follow.length ? 'From the last visit' : 'No open issues', follow.length ? 'warn' : '')}</div>
  <div class="halves"><section class="card"><div class="card-head"><h2>Next visits</h2><a class="small" href="#/schedule">Full schedule</a></div>${next.length ? next.slice(0, 5).map(v => recordRow(visitLink(v), `${e(v.customer)} · ${e(v.site)}`, `${P.fmtDay(v.date)} · ${e(models(v.machines))}`, visitPill(v))).join('') : '<div class="empty">No visits planned.</div>'}</section>
  <section class="card"><div class="card-head"><h2>Needs attention</h2></div>${attention || '<div class="empty">Nothing overdue and no open issues.</div>'}</section></div>
  <section class="card"><div class="card-head"><h2>PM by month, ${y}</h2><div class="legend"><span class="done">Completed</span><span class="plan">Planned</span>${late.length ? '<span class="lat">Overdue</span>' : ''}</div></div>
    <div class="chart">${months.map(m => `<a href="#/schedule/${P.monthKey(m.i)}" aria-label="${P.monthLabel(m.i)}: ${plural(m.n, 'machine')}, ${m.d} completed${m.l ? `, ${m.l} overdue` : ''}"><span class="col"><b>${m.n || ''}</b>${part(m.p, 'plan')}${part(m.l, 'lat')}${part(m.d, 'done')}</span><span>${P.MONTHS[m.i % 12]}</span></a>`).join('')}</div></section>
  <div class="halves"><section class="card"><div class="card-head"><h2>Machines by model</h2><a class="small" href="#/machines/all">All machines</a></div><dl class="bars">${byModel.map(([m, n]) => `<div><dt>${e(m)}</dt><dd><i style="width:${(n / most * 100).toFixed(1)}%"></i></dd><dd>${n}</dd></div>`).join('')}</dl></section>
  <section class="card"><div class="card-head"><h2>Warranty</h2></div><div class="split" aria-hidden="true">${war.map(([k, , n]) => `<i class="${k}" style="flex:${n}"></i>`).join('')}</div>${war.map(([k, l, n]) => `<a class="wrow" href="#/machines/${k}"><i class="${k}"></i><span>${l}</span><b>${n}</b></a>`).join('')}</section></div>
  ${last.length ? `<section class="card"><div class="card-head"><h2>Latest saved visits</h2><a class="small" href="#/record">All saved visits</a></div>${last.map(savedRow).join('')}</section>` : ''}</div>`;
}

// ---------- Record visit ----------
let formJob = '';   // planned PM or saved visit the form was opened for
let showAll = false;
const blank = () => ({ tasks: {}, pages: '', minutes: '', result: '', parts: '', notes: '', tech: data.settings.technicians.length === 1 ? data.settings.technicians[0] : '', doneOn: now });
const RESULT_PILL = { ok: ['ok', 'Completed'], follow: ['warn', 'Follow-up required'], unable: ['warn', 'Unable to complete'] };
const resultPill = j => `<span class="pill ${RESULT_PILL[j.report.result][0]}">${RESULT_PILL[j.report.result][1]}</span>`;
function record(arg) {
  const j = arg && job(arg), m = mach(j ? j.machineId : arg), n = data.machines.filter(x => !x.retired).length, edit = j && j.status === 'done';
  formJob = j && j.status !== 'skipped' ? j.id : '';
  const r = { ...blank(), ...(edit ? { ...j.report, doneOn: j.doneOn } : m && data.drafts[m.id]) };
  hero('Preventive maintenance', 'Record a service visit against an asset in the Epson equipment database.');
  return `<div class="bar"><div><strong>${n ? `${plural(n, 'asset')} loaded` : 'Connect the asset database'}</strong><small>${n ? 'Stored in this browser. Nothing is uploaded.' : 'Choose Database Epson.xlsx. It is read in this browser and is not uploaded.'}</small></div><div class="bar-actions">${!n && box ? '<a class="button" href="#/dashboard">Enter password</a>' : ''}<button class="button secondary" data-act="import">Choose workbook</button><button class="button secondary" data-act="excel"${n ? '' : ' disabled'}>Export to Excel</button></div></div>
  <form id="pm" class="grid" novalidate><section class="card">
    <h2 class="section-title"><span class="step">01</span> Asset &amp; visit</h2>
    <div class="fields">
      <div class="field full"><label for="asset">Find asset by customer, location, model or serial number *</label><select id="asset" name="asset"${n && !edit ? '' : ' disabled'}>${n ? options([['', 'Search and select an asset'], ...data.machines.filter(x => !x.retired || x === m).map(x => [x.id, [x.customer, x.model, x.serial, x.location].join(' · ')])], m ? m.id : '') : '<option value="">Choose workbook first</option>'}</select><div class="help">Select a matching asset to fill its database details.</div></div>
      ${field('Maintenance date *', 'doneOn', r.doneOn, `type="date" max="${now}"`)}
      ${field('Technician *', 'tech', r.tech, 'autocomplete="name" placeholder="Technician name" list="techs"')}
      ${field('Page counter / meter', 'pages', r.pages, 'type="number" min="0" inputmode="numeric" placeholder="Current reading"')}
      ${field('Time on site (minutes)', 'minutes', r.minutes, 'type="number" min="0" inputmode="numeric" placeholder="e.g. 45"')}
    </div><datalist id="techs">${options(data.settings.technicians)}</datalist>
    <div id="summary">${m ? assetSummary(m) : ''}</div>
    <h2 class="section-title next"><span class="step">02</span> Maintenance checklist</h2>
    <div class="checklist">${P.TASKS.map(([k, t]) => `<div class="check" data-k="${k}"><label><input type="checkbox" name="t_${k}"${r.tasks[k] ? ' checked' : ''}><span>${t}</span></label><select name="s_${k}" aria-label="Result: ${t}">${options(Object.entries(P.TASK_RESULT), r.tasks[k] || 'done')}</select></div>`).join('')}</div>
    <div class="fields after">
      <div class="field"><label for="f_result">Overall result *</label><select id="f_result" name="result">${options([['', 'Select result'], ...Object.entries(P.RESULTS)], r.result)}</select></div>
      ${field('Parts / consumables used', 'parts', r.parts, 'placeholder="Part, quantity or none"')}
      <div class="field full"><label for="f_notes">Findings and follow-up notes</label><textarea id="f_notes" name="notes" placeholder="Record faults found, recommendations or next steps">${e(r.notes)}</textarea></div>
    </div></section>
    <aside class="card side"><h2 class="section-title">Visit summary</h2>
      <div class="stat"><span>Assets loaded</span><b>${n || '—'}</b></div>
      <div class="stat"><span>Checklist marked</span><b id="marked">${Object.keys(r.tasks).length} / ${P.TASKS.length}</b></div>
      <div class="stat"><span>Saved visits</span><b>${saved().length}</b></div>
      <span class="pill ${n ? 'ok' : ''}">${edit ? 'Editing a saved visit' : n ? 'Workbook ready' : 'No workbook selected'}</span>
      <p class="err" role="alert" id="pmerr" hidden></p>
      <button class="button"${n ? '' : ' disabled'}>${edit ? 'Save changes' : 'Submit maintenance record'}</button>
      <div class="note">Records are saved in this browser on this device only. Download a backup in Settings.</div></aside></form>
  ${savedCard()}`;
}
const savedRow = j => { const m = mach(j.machineId); return recordRow('#/job/' + encodeURIComponent(j.id), `${e(m.customer)} · ${e(m.model)} · ${e(m.serial)}`, `${P.fmtDate(j.doneOn)} · ${e(j.report.tech)} · ${P.RESULTS[j.report.result]}`, resultPill(j)); };
function savedCard() {
  const js = saved(), list = showAll ? js : js.slice(0, 12);
  return `<section class="card" id="saved"><div class="card-head"><h2>Saved visits</h2><span class="help">Stored in this browser</span></div>${list.length ? list.map(savedRow).join('') : '<div class="empty">No visits saved yet. Select an asset and record the service checklist.</div>'}${js.length > list.length ? `<div class="actions after"><button class="button secondary" data-act="showAll">Show all ${js.length} visits</button></div>` : ''}</section>`;
}
function assetSummary(m) {
  const next = nextOpen(m.id);
  return facts([['Customer', e(m.customer)], ['Region', e(m.region)], ['Location', e(m.location)], ['Model', e(m.model)], ['Serial number', e(m.serial)], ['Warranty expiry', `${P.fmtDate(m.expiry) || 'No date'} ${warrantyPill(m)}`], ['Contact', e(m.contact)], ['Next planned PM', next ? P.fmtDate(next.date) : 'None']]);
}
function readForm(f) {
  const v = Object.fromEntries(new FormData(f)), tasks = {};
  P.TASKS.forEach(([k]) => { if (v['t_' + k]) tasks[k] = v['s_' + k]; });
  return { tasks, pages: v.pages, minutes: v.minutes, result: v.result, parts: v.parts.trim(), notes: v.notes.trim(), tech: v.tech.trim(), doneOn: v.doneOn };
}
const hasWork = r => Object.keys(r.tasks).length || r.pages || r.minutes || r.result || r.parts || r.notes;
const editing = () => formJob && job(formJob)?.status === 'done';
/* Keep half-filled forms, one per asset, so closing the browser loses nothing. */
function draft() {
  const f = $('#pm'); if (!f) return; const r = readForm(f), id = f.asset.value;
  $('#marked').textContent = `${Object.keys(r.tasks).length} / ${P.TASKS.length}`;
  if (!id || editing()) return;
  if (hasWork(r)) data.drafts[id] = r; else delete data.drafts[id];
  save();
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
function submit(f) {
  const r = readForm(f), id = f.asset.value || (editing() ? job(formJob).machineId : ''), m = mach(id), miss = r.result === 'unable' ? [] : P.TASKS.map(t => t[0]).filter(k => !r.tasks[k]);
  const prev = m && jobsOf(id).filter(j => j.status === 'done' && j.id !== formJob && j.report.pages && j.doneOn <= r.doneOn).sort((a, b) => b.doneOn.localeCompare(a.doneOn))[0];
  const [msg, el] = !m ? ['Select an asset first.', 'asset'] : !r.doneOn || r.doneOn > now ? ['Enter the maintenance date. It cannot be in the future.', 'doneOn'] : !r.tech ? ['Enter the technician name.', 'tech']
    : r.pages && prev && +r.pages < +prev.report.pages ? [`The page counter was ${num(prev.report.pages)} on ${P.fmtDate(prev.doneOn)}. It cannot be lower now.`, 'pages']
    : !r.result ? ['Select the overall result.', 'result'] : miss.length ? [`Tick the ${plural(miss.length, 'task')} marked in red. Use N/A if a task does not apply.`, 't_' + miss[0]]
    : !r.notes && (r.result !== 'ok' || Object.values(r.tasks).includes('issue')) ? ['Describe the issue in Findings and follow-up notes.', 'notes'] : [];
  f.querySelectorAll('.check').forEach(x => x.classList.toggle('miss', el === 't_' + miss[0] && miss.includes(x.dataset.k)));
  $('#pmerr').hidden = !msg; $('#pmerr').textContent = msg || '';
  if (msg) { f.elements[el].focus(); f.elements[el].scrollIntoView({ block: 'center' }); if (matchMedia('(max-width: 760px)').matches) toast(msg); return; }
  const { doneOn, ...report } = r, wasEdit = editing(), old = wasEdit ? job(formJob).report : {};
  const j = P.recordVisit(data, { machineId: id, jobId: formJob, doneOn, report: { ...old, ...report }, stamp: Date.now() });
  j.savedAt = new Date().toISOString();
  if (!data.settings.technicians.includes(r.tech)) data.settings.technicians.push(r.tech);
  save(); toast(`Visit saved for ${m.customer}, ${m.model}`);
  go(wasEdit ? '#/job/' + encodeURIComponent(j.id) : '#/record'); scrollTo(0, 0);
}

// ---------- Schedule ----------
let areaFilter = '';
function visitRow(v) {
  const c = contacts(v.machines);
  return `<a class="visit" href="${visitLink(v)}"><span><strong>${e(v.customer)}</strong><span class="muted">${e(v.site)}</span></span><span>${e(models(v.machines))}</span><span class="muted">${c.length ? e(c[0].name) + '<br>' + e(c[0].phone) : '<span class="err">No contact number</span>'}</span>${visitPill(v)}</a>`;
}
function dayBlocks(vs) {
  const days = {}; vs.forEach(v => (days[v.date] = days[v.date] || []).push(v));
  return Object.entries(days).map(([d, list]) => `<div class="day"><div><time datetime="${d}">${P.DAYS[P.dow(d)]} ${P.fmtDate(d).slice(0, -5)}</time><span class="muted small">${[...new Set(list.map(v => v.area))].map(e).join('<br>')}</span></div><div>${list.map(visitRow).join('')}</div></div>`).join('');
}
const firstMonth = () => Math.max(P.monthIdx(data.settings.planStart || now), P.monthIdx(now));
const yearMonths = y => Array.from({ length: 12 }, (_, i) => y * 12 + i);
/* Links to the other calendar years that have PM dates. */
function yearNav(y, link) { const ys = [...new Set(data.jobs.map(j => +j.date.slice(0, 4)))].sort(); return ys.length > 1 ? ys.map(x => `<a class="button${x === y ? '' : ' secondary'}" href="${link(x)}"${x === y ? ' aria-current="true"' : ''}>${x}</a>`).join('') : ''; }
function schedule(mKey) {
  if (!data.machines.length) return emptyState('PM schedule');
  const sel = /^\d{4}-\d{2}$/.test(mKey) ? P.monthIdx(mKey + '-01') : firstMonth(), months = yearMonths(Math.floor(sel / 12));
  const pick = data.jobs.filter(j => { const m = mach(j.machineId); return m && (!areaFilter || m.area === areaFilter); });
  const late = visits(pick.filter(isLate)), inMonth = pick.filter(j => P.monthIdx(j.date) === sel && !isLate(j)), vs = visits(inMonth);
  const next = visits(pick.filter(j => j.status === 'open' && j.date >= now))[0];
  const year = Math.floor(sel / 12);
  hero('PM schedule', next ? `Next visit: ${P.fmtDay(next.date)}, ${e(next.customer)}, ${e(next.site)}` : 'No visits planned');
  return `<div class="bar"><div><strong>${P.monthLabel(sel)}: ${plural(vs.length, 'visit')}, ${plural(inMonth.length, 'machine')}</strong><small>${P.hasHolidays(year) ? 'Weekends and public holidays are skipped.' : `Moving public holidays for ${year} are not loaded. Check the dates, or add days off in Settings.`}</small></div>
    <div class="bar-actions">${yearNav(year, y => `#/schedule/${y}-${y === Math.floor(firstMonth() / 12) ? P.monthKey(firstMonth()).slice(5) : '01'}`)}<select aria-label="Area" data-ch="area">${options([['', 'All areas'], ...areaNames()], areaFilter)}</select><button class="button secondary" data-act="excel">Export to Excel</button></div></div>
  <div class="months">${months.map(i => { const js = pick.filter(j => P.monthIdx(j.date) === i), d = js.filter(P.isDone).length; return `<a href="#/schedule/${P.monthKey(i)}"${i === sel ? ' aria-current="true"' : ''}><b>${P.MONTHS[i % 12]}</b><span>${d ? `${d} of ${js.length} done` : js.length ? plural(js.length, 'unit') : 'None'}</span></a>`; }).join('')}</div>
  ${late.length ? `<section class="card"><div class="card-head"><h2>Overdue</h2><span class="pill late">${plural(late.reduce((t, v) => t + v.jobs.length, 0), 'machine')}</span></div>${dayBlocks(late)}</section>` : ''}
  <section class="card"><div class="card-head"><h2>${P.monthLabel(sel)}</h2></div>${vs.length ? dayBlocks(vs) : `<div class="empty">No ${late.length ? 'other ' : ''}visits this month.</div>`}</section>`;
}
const areaNames = () => { const have = new Set(data.machines.map(m => m.area)); return [...P.AREAS.map(a => a.name).filter(a => have.delete(a)), ...have]; };
function emptyState(title) {
  hero(title, box ? 'Open the asset database to start.' : 'Connect the asset database to start.');
  if (boxWait) return '<section class="card"><div class="empty">Loading…</div></section>';
  return `${box ? unlockCard() : ''}<div class="bar${box ? ' below' : ''}"><div><strong>${box ? 'Use your own file instead' : 'Connect the asset database'}</strong><small>Choose Database Epson.xlsx. It is read in this browser and is not uploaded.</small></div><div class="bar-actions"><button class="button secondary" data-act="import">Choose workbook</button><button class="button secondary" data-act="restore">Restore a backup</button></div></div>${box ? '' : '<section class="card"><div class="empty">No assets loaded yet.</div></section>'}`;
}

// ---------- Year plan ----------
function yearRows() {
  const map = new Map();
  data.machines.filter(m => !m.retired).forEach(m => { const k = P.siteKey(m); if (!map.has(k)) map.set(k, { customer: m.customer, site: m.site, area: m.area, n: 0, cells: {} }); map.get(k).n++; });
  visits(data.jobs).forEach(v => { const r = map.get(v.customer + ' · ' + v.site), i = P.monthIdx(v.date); if (r) (r.cells[i] = r.cells[i] || []).push(v); });
  return [...map.values()].sort((a, b) => a.area.localeCompare(b.area) || P.placeOrder(a.site) - P.placeOrder(b.site) || a.customer.localeCompare(b.customer));
}
function year(arg) {
  if (!data.machines.length) return emptyState('Year plan');
  const y = +arg || Math.floor(firstMonth() / 12), months = yearMonths(y), rows = yearRows(); let area = '';
  hero(`Year plan ${y}`, 'Every customer and the days their machines are due.');
  return `<div class="bar"><div><strong>${plural(rows.length, 'site')}</strong><small>Each cell shows the day and, under it, the number of machines.</small></div><div class="bar-actions">${yearNav(y, x => '#/year/' + x)}<button class="button secondary" data-act="excel">Export to Excel</button></div></div>
  <section class="card"><div class="scroll" tabindex="0" role="region" aria-label="Year plan"><table class="year"><thead><tr><th>Customer</th>${months.map(i => `<th>${P.MONTHS[i % 12]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => {
    const h = r.area !== area ? `<tr class="area"><th colspan="13">${e(area = r.area)}</th></tr>` : '';
    return h + `<tr><td><b>${e(r.customer)}</b><br><span class="muted small">${e(r.site)}, ${plural(r.n, 'machine')}</span></td>${months.map(i => `<td>${(r.cells[i] || []).map(v => { const open = v.jobs.some(j => j.status === 'open'); return `<a href="${visitLink(v)}" class="${!open ? 'ok' : v.date < now ? 'late' : ''}" aria-label="${P.fmtDay(v.date)}, ${plural(v.jobs.length, 'machine')}">${P.DAYS[P.dow(v.date)]} ${+v.date.slice(8)}<small>${v.jobs.length}</small></a>`; }).join('')}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div></section>`;
}

// ---------- Visit ----------
function visit(key) {
  const v = visits(data.jobs).find(x => x.key === key);
  if (!v) return notFound();
  const c = contacts(v.machines), open = v.jobs.filter(j => j.status === 'open'), off = P.dayOff(v.date, P.stateOf(v.region), data.settings.daysOff);
  hero(v.customer, `${back('#/schedule/' + v.date.slice(0, 7), 'Schedule')} · ${e(v.site)} · ${P.fmtDay(v.date)}`);
  return `<div class="bar"><div><strong>${c.length ? c.map(x => `${e(x.name)} ${e(x.phone)}`).join(' / ') : 'No contact number'}</strong><small>${off ? `This date is not a working day: ${e(off)}.` : c.length ? 'Confirm the date with the customer before you go.' : 'Add it on the machine page.'}</small></div>
    <div class="bar-actions">${c.map(x => `<a class="button secondary" href="tel:${x.phone}">Call ${e(x.name)}</a><a class="button secondary" target="_blank" rel="noopener" href="https://wa.me/6${x.phone}?text=${encodeURIComponent(`Hi ${x.name}, we would like to service the Epson printer${v.machines.length > 1 ? 's' : ''} at ${v.customer} (${v.site}) on ${P.fmtDay(v.date)}. Is this date OK for you?`)}">WhatsApp ${e(x.name)}</a>`).join('')}${open.length ? `<button class="button secondary" data-act="move" data-k="${e(key)}">Change date</button>` : ''}<button class="button secondary" data-act="printVisit" data-k="${e(key)}">Print forms</button></div></div>
  <section class="card"><div class="card-head"><h2>${plural(v.jobs.length, 'machine')}</h2>${visitPill(v)}</div><div class="scroll"><table class="cards"><thead><tr><th>Location</th><th>Model</th><th>Serial number</th><th>Warranty</th><th>PM</th><th></th></tr></thead><tbody>${v.jobs.map((j, i) => { const m = v.machines[i], id = e(encodeURIComponent(j.id)); return `<tr><td><b>${e(m.location)}</b></td><td>${e(m.model)}</td><td><a href="#/machine/${m.id}">${e(m.serial)}</a></td><td data-l="Warranty">${warrantyPill(m)}</td><td data-l="PM">${jobPill(j)}</td><td><div class="actions">${j.status === 'open' ? `<button class="button danger" data-act="skip" data-k="${e(j.id)}" aria-label="Skip PM for ${e(m.model)}, ${e(m.location)}">Skip</button><a class="button" href="#/record/${id}">${started(j) ? 'Continue' : 'Record visit'}</a>` : `<a class="button secondary" href="#/job/${id}">View</a>`}</div></td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function jobPill(j) {
  if (j.status === 'done') return resultPill(j);
  if (j.status === 'skipped') return '<span class="pill">Skipped</span>';
  return isLate(j) ? '<span class="pill late">Overdue</span>' : started(j) ? '<span class="pill warn">In progress</span>' : '<span class="pill">Planned</span>';
}
function notFound() { hero('Not found'); return `<section class="card"><div class="empty">This item was moved or removed. ${back('#/schedule', 'Go to the schedule')}</div></section>`; }

// ---------- Saved report ----------
function jobView(id) {
  const j = job(id), m = j && mach(j.machineId);
  if (!m) return notFound();
  if (j.status === 'open') return record(id);
  const r = j.report || {}, k = e(id), skipped = j.status === 'skipped';
  hero(`${m.customer}, ${m.model}`, `${back('#/record', 'Record visit')} · ${back('#/machine/' + m.id, m.serial)} · ${e(m.location)}`);
  return `<div class="bar"><div><strong>${skipped ? `Skipped PM, ${P.fmtDate(j.date)}` : P.RESULTS[r.result]}</strong><small>${skipped ? e(j.reason) || 'No reason given' : `${P.fmtDate(j.doneOn)} by ${e(r.tech)}`}</small></div><div class="bar-actions">${skipped ? `<button class="button secondary" data-act="unskip" data-k="${k}">Plan again</button>` : `<button class="button secondary" data-act="printJob" data-k="${k}">Print report</button><a class="button secondary" href="#/record/${e(encodeURIComponent(id))}">Edit</a>${j.extra ? `<button class="button danger" data-act="remove" data-k="${k}">Delete</button>` : `<button class="button danger" data-act="undo" data-k="${k}">Undo</button>`}`}</div></div>
  ${skipped ? '' : `<section class="card"><h2 class="section-title">Visit details</h2>${facts([['Page counter', num(r.pages)], ['Time on site', r.minutes ? plural(+r.minutes, 'minute') : ''], ['Parts used', e(r.parts)], r.colour && ['Colour pages', num(r.colour)], r.rep && ['Customer representative', e(r.rep)], ['Notes', e(r.notes), true]], 'three')}</section>
  <section class="card"><h2 class="section-title">Maintenance checklist</h2>${P.TASKS.map(([t, l]) => `<div class="record"><strong>${l}</strong><span class="pill ${{ done: 'ok', issue: 'warn' }[r.tasks[t]] || ''}">${P.TASK_RESULT[r.tasks[t]] || 'Not marked'}</span></div>`).join('')}</section>`}`;
}

// ---------- Machines ----------
let q = '', wf = 'all';
const TESTS = { all: ['All', () => 1], active: ['Warranty active', m => P.warranty(m, now).key === 'active'], expired: ['Warranty expired', m => P.warranty(m, now).key === 'expired'], soon: ['Expiring in 90 days', m => P.warranty(m, now).key === 'soon'], unknown: ['No warranty date', m => P.warranty(m, now).key === 'unknown'], info: ['Missing details', m => P.missingInfo(m).length], follow: ['Needs follow-up', m => { const j = lastVisit(m.id); return j && j.report.result !== 'ok'; }], retired: ['Removed', m => m.retired] };
const pool = f => data.machines.filter(m => (f === 'retired' || !m.retired) && TESTS[f][1](m));
function machines(arg) {
  if (!data.machines.length) return emptyState('Machines');
  if (TESTS[arg]) wf = arg;
  const n = pool('all').length;
  hero('Machines', 'Warranty, contacts and PM dates for every asset.');
  return `<div class="bar"><div><strong>${plural(n, 'asset')} loaded</strong><small>Stored in this browser. Nothing is uploaded.</small></div><div class="bar-actions"><button class="button secondary" data-act="addMachine">Add machine</button><button class="button secondary" data-act="excel">Export to Excel</button></div></div>
  <section class="card"><div class="field"><label for="q">Find asset by customer, location, model or serial number</label><input id="q" type="search" value="${e(q)}" data-in="q"></div>
  <div class="chips">${Object.keys(TESTS).map(k => { const c = pool(k).length; return c || k === 'all' || k === wf ? `<button data-act="wf" data-k="${k}" aria-pressed="${wf === k}">${TESTS[k][0]} (${c})</button>` : ''; }).join('')}</div>
  <div id="mlist">${machineTable()}</div></section>`;
}
function machineTable() {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = pool(wf).filter(m => { const t = [m.customer, m.region, m.location, m.model, m.serial, m.contact].join(' ').toLowerCase(); return words.every(w => t.includes(w)); });
  if (!list.length) return '<div class="empty">No machines match. Clear the search or choose another filter.</div>';
  return `<div class="scroll"><table class="cards"><thead><tr><th>Customer</th><th>Model</th><th>Contact</th><th>Warranty until</th><th>Last PM</th><th>Next PM</th></tr></thead><tbody>${list.map(m => { const l = lastDone(m.id), n = nextOpen(m.id), c = P.parseContacts(m.contact)[0], miss = P.missingInfo(m); return `<tr><td><a href="#/machine/${m.id}">${e(m.customer)}</a><br><span class="muted">${e(m.location)}${m.location !== m.region ? ', ' + e(m.region) : ''}</span></td><td>${e(m.model)}<br><span class="muted">${e(m.serial)}</span></td><td>${c ? `${e(c.name)}<br><span class="muted">${e(c.phone)}</span>` : '<span class="err">Missing</span>'}</td><td data-l="Warranty">${m.expiry ? P.fmtDate(m.expiry) + ' ' : ''}${warrantyPill(m)}</td><td data-l="Last PM">${l ? P.fmtDate(l.doneOn) : 'None'}</td><td data-l="Next PM">${n ? `<a href="#/record/${n.id}">${P.fmtDate(n.date)}</a>` : 'None'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function machineView(id) {
  const m = mach(id); if (!m) return notFound();
  const js = jobsOf(id).sort((a, b) => a.date.localeCompare(b.date)), done = js.filter(j => j.status === 'done').sort((a, b) => a.doneOn.localeCompare(b.doneOn));
  const read = done.filter(j => j.report.pages); let avg = ''; if (read.length > 1) { const a = read[0], b = read.at(-1), d = P.daysBetween(a.doneOn, b.doneOn); if (d > 0) avg = num(Math.round((b.report.pages - a.report.pages) / d * 30.4)); }
  const miss = P.missingInfo(m), info = P.modelInfo(m.model);
  hero(`${m.customer}, ${m.location}`, `${back('#/machines', 'Machines')} · ${e(m.model)} · ${e(m.serial)}`);
  return `<div class="bar"><div><strong>${miss.length ? `Missing: ${miss.join(', ')}` : 'Details complete'}</strong><small>PM every ${plural(P.intervalOf(m, data.settings), 'month')}</small></div><div class="bar-actions">${m.retired ? `<button class="button secondary" data-act="unretire" data-k="${id}">Return to schedule</button>` : `<a class="button" href="#/record/${id}">Record visit</a>`}<button class="button secondary" data-act="editMachine" data-k="${id}">Edit</button>${m.retired ? '' : `<button class="button danger" data-act="retire" data-k="${id}">Remove</button>`}</div></div>
  <section class="card"><h2 class="section-title">Asset details</h2>${facts([['Region', e(m.region)], ['Area', e(m.area)], ['Contact', e(m.contact)], ['Warranty start', P.fmtDate(m.start)], ['Warranty expiry', `${P.fmtDate(m.expiry) || 'No date'} ${warrantyPill(m)}`], m.pageLimit && ['Warranty page limit', num(m.pageLimit)], read.length && ['Last page counter', num(read.at(-1).report.pages)], avg && ['Average pages a month', avg], info.box && ['Maintenance box code', info.box], info.rollers && ['Paper feed roller codes', info.rollers, true]], 'three')}</section>
  <section class="card"><h2 class="section-title">PM dates</h2>${js.length ? `<div class="scroll"><table class="cards"><thead><tr><th>Planned</th><th>Status</th><th>Completed</th><th>Page counter</th><th>Technician</th></tr></thead><tbody>${js.map(j => { const d = j.status === 'done', l = e(encodeURIComponent(j.id)); return `<tr><td><a href="#/${j.status === 'open' ? 'record' : 'job'}/${l}">${P.fmtDay(j.date)}</a></td><td>${jobPill(j)}</td><td${d ? ' data-l="Completed"' : ''}>${d ? P.fmtDate(j.doneOn) : ''}</td><td${d ? ' data-l="Page counter"' : ''}>${d ? num(j.report.pages) || 'Not recorded' : ''}</td><td>${d ? e(j.report.tech) : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">No PM dates.</div>'}</section>`;
}
async function machineDialog(m) {
  const isNew = !m; m = m || { customer: '', region: '', location: '', model: '', serial: '', start: '', expiry: '', contact: '' };
  const v = await ask(isNew ? 'Add machine' : 'Edit machine', `<div class="fields">
    ${field('Customer', 'customer', m.customer, 'list="dl1"')}<datalist id="dl1">${options([...new Set(data.machines.map(x => x.customer))])}</datalist>
    ${field('Region', 'region', m.region, 'list="dl2"')}<datalist id="dl2">${options([...new Set(data.machines.map(x => x.region))])}</datalist>
    ${field('Location or department', 'location', m.location)}
    ${field('Model', 'model', m.model, 'list="dl3"')}<datalist id="dl3">${options(Object.keys(P.MODELS))}</datalist>
    ${field('Serial number', 'serial', m.serial, isNew ? '' : 'readonly')}
    ${field('Contact name and number', 'contact', m.contact, 'placeholder="Name | 0123456789"')}
    ${field('Warranty start', 'start', m.start, 'type="date"')}${field('Warranty end', 'expiry', m.expiry, 'type="date"')}
    <div class="field"><label for="f_area">Area</label><select id="f_area" name="area">${options([['', 'Choose from location'], ...new Set([...P.AREAS.map(a => a.name), ...areaNames()])], isNew ? '' : m.area)}</select></div>
    <div class="field"><label for="f_interval">PM interval</label><select id="f_interval" name="interval">${options([['', 'Same as model'], ...[1, 2, 3, 4, 6, 12].map(n => [n, `Every ${n} month${n > 1 ? 's' : ''}`])], m.interval || '')}</select></div></div>`, isNew ? 'Add machine' : 'Save', {
    check: v => !v.customer.trim() || !v.model.trim() || !v.serial.trim() ? 'Customer, model and serial number are required.' : isNew && mach(v.serial.trim().toUpperCase()) ? 'This serial number is already in the list.' : v.start && v.expiry && v.expiry < v.start ? 'Warranty end is before warranty start.' : '' });
  if (!v) return;
  Object.keys(v).forEach(k => { v[k] = v[k].trim(); });
  const serial = v.serial.toUpperCase(), loc = P.locate(v.region, v.location), same = !isNew && v.region === m.region && v.location === m.location;
  const out = { ...m, ...v, model: v.model.toUpperCase(), serial, id: serial, site: same ? m.site : loc.site, area: v.area || loc.area };
  const changed = isNew || out.area !== m.area || String(out.interval || '') !== String(m.interval || '') || out.model !== m.model;
  if (isNew) data.machines.push(out); else { if (changed) data.jobs = data.jobs.filter(j => j.machineId !== m.id || j.status !== 'open' || j.date <= now || j.pinned); data.machines[data.machines.findIndex(x => x.id === m.id)] = out; }
  P.plan(data, now, { keepOpen: true }); save(); toast(isNew ? 'Machine added and scheduled' : 'Machine saved');
  if (isNew) location.hash = '#/machine/' + serial; else render();
}

// ---------- Settings ----------
function settings() {
  const s = data.settings, count = f => data.machines.filter(m => !m.retired && f(m)).length;
  const ms = [...new Set(data.machines.map(m => m.model))].sort(), months = P.MONTHS.slice(0, 6).map((m, i) => [i, `${m} and ${P.MONTHS[i + 6]}`]);
  hero('Settings', 'PM intervals, visit months, forms and backups.');
  return `<div class="bar"><div><strong>Back up your records</strong><small>Everything is saved in this browser on this device only. Use a backup to move to another computer or phone.</small></div><div class="bar-actions"><button class="button secondary" data-act="backup">Download backup</button><button class="button secondary" data-act="restore">Restore a backup</button><button class="button secondary" data-act="import">Choose workbook</button></div></div>
  <section class="card"><h2 class="section-title">Printed forms</h2><form id="co"><div class="fields">${field('Company name', 'company', s.company)}${field('Technicians', 'technicians', s.technicians.join(', '), '', 'Separate names with commas.')}</div><div class="actions after"><button class="button">Save</button></div></form></section>
  ${data.machines.length && window.LOCK.ready() ? `<section class="card"><div class="card-head"><h2>Save the database to GitHub</h2><span class="help">${box ? `Last saved ${savedDay(box.saved)}` : ''}</span></div><p class="muted">Do this after you add or change machines. Saved visits are not included.</p>
    <form id="lock" class="after"><div class="field"><label for="f_newpw">Password for the file</label><input id="f_newpw" name="newpw" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"><div class="help">Use the current password, or a new one to change it. Every technician needs this password.</div></div>${showBox}<p class="err" role="alert" id="lockerr"></p>
    <div class="actions"><button class="button">1. Download locked file</button><a class="button secondary" href="${DB_UPLOAD}" target="_blank" rel="noopener">2. Upload it to GitHub</a></div><p class="help after">On GitHub, drop in the file with the name <b>database.json</b> and choose Commit changes.</p></form></section>` : ''}
  ${data.machines.length ? `<form id="plan" class="card"><div class="card-head"><h2>PM plan</h2><span class="help">Finished, overdue and hand-moved visits stay as they are.</span></div>
  <div class="scroll"><table class="cards"><thead><tr><th>Model</th><th>Machines</th><th>PM interval</th><th>Maintenance box code</th></tr></thead><tbody>${ms.map(m => `<tr><td><b>${e(m)}</b></td><td data-l="Machines">${count(x => x.model === m)}</td><td><select name="i_${e(m)}" aria-label="PM interval for ${e(m)}">${options([1, 2, 3, 4, 6, 12].map(n => [n, `Every ${plural(n, 'month')}`]), s.intervals[m] || P.modelInfo(m).interval)}</select></td><td data-l="Maintenance box">${e(P.modelInfo(m).box)}</td></tr>`).join('')}</tbody></table></div>
  <p class="help after">Six-month machines are visited in the two months below. Three-month machines in the same area are also visited in between.</p><br>
  <div class="scroll"><table class="cards"><thead><tr><th>Area</th><th>Machines</th><th>Months</th></tr></thead><tbody>${areaNames().map(a => `<tr><td><b>${e(a)}</b></td><td data-l="Machines">${count(x => x.area === a)}</td><td><select name="a_${e(a)}" aria-label="Months for ${e(a)}">${options(months, s.areaMonth[a])}</select></td></tr>`).join('')}</tbody></table></div>
  <div class="fields after">${field('Most machines in one day', 'perDay', s.perDay, 'type="number" min="1" max="50"')}${field('Most customers in one day', 'visitsPerDay', s.visitsPerDay, 'type="number" min="1" max="20"')}
  <div class="field full"><label for="f_off">Extra days off</label><textarea id="f_off" name="daysOff" placeholder="2027-02-05">${e(s.daysOff.join('\n'))}</textarea><div class="help">One date per line, year-month-day. Weekends and 2027 public holidays are already skipped.</div></div></div>
  <p class="err after" role="alert" id="planerr"></p><div class="actions after"><button class="button">Save and rebuild future dates</button></div></form>` : ''}`;
}
async function savePlan(f) {
  const v = Object.fromEntries(new FormData(f)), s = data.settings, days = v.daysOff.split(/[\s,]+/).filter(Boolean), bad = days.find(d => !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d)) || new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) !== d);
  if (bad) { $('#planerr').textContent = `"${bad}" is not a date. Write it like 2027-02-05.`; return; }
  if (!(+v.perDay >= 1) || !(+v.visitsPerDay >= 1)) { $('#planerr').textContent = 'Daily limits must be 1 or more.'; return; }
  const intervals = {}, areaMonth = {}; for (const k in v) { if (k.startsWith('i_')) intervals[k.slice(2)] = +v[k]; if (k.startsWith('a_')) areaMonth[k.slice(2)] = +v[k]; }
  if (!await ask('Rebuild future dates?', '<p>Visits already confirmed with customers may move, unless you changed their date by hand.</p>', 'Rebuild dates')) return;
  Object.assign(s, { intervals, areaMonth, daysOff: days, perDay: Math.floor(+v.perDay), visitsPerDay: Math.floor(+v.visitsPerDay) });
  P.plan(data, now); save(); render(); toast('Future dates rebuilt');
}
function pickFile(accept, cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = async () => { if (i.files[0]) cb(i.files[0]); }; i.click(); }

// ---------- Excel ----------
function excelSheets() {
  const status = j => j.status === 'done' ? { v: P.RESULTS[j.report.result], s: j.report.result === 'ok' ? 'done' : 'late' } : j.status === 'skipped' ? 'Skipped' : isLate(j) ? { v: 'Overdue', s: 'late' } : 'Planned';
  const cts = m => { const c = P.parseContacts(m.contact); return [c.map(x => x.name).join(' / '), c.map(x => x.phone).join(' / ')]; }, date = d => d ? { d } : '';
  const W = m => { const w = P.warranty(m, now); return w.key === 'expired' ? { v: 'Expired', s: 'late' } : w.label; };
  const active = data.machines.filter(m => !m.retired), at = data.jobs.map(j => P.monthIdx(j.date)), lo = Math.min(...at), months = at.length ? Array.from({ length: Math.max(...at) - lo + 1 }, (_, i) => lo + i) : [], rows = yearRows();
  const sched = visits(data.jobs).flatMap(v => v.jobs.map((j, i) => { const m = v.machines[i], r = j.status === 'done' ? j.report : {}; return [{ d: j.date }, P.DAYS[P.dow(j.date)], m.area, m.customer, m.location, m.model, m.serial, ...cts(m), date(m.expiry), W(m), status(j), date(j.doneOn), r.tech || '', r.pages ? +r.pages : '', r.minutes ? +r.minutes : '', ...P.TASKS.map(([t]) => r.tasks ? P.TASK_RESULT[r.tasks[t]] || 'Not marked' : ''), r.parts || '', r.notes || j.reason || '']; }));
  return [
    { name: 'PM Schedule', cols: [13, 6, 30, 30, 20, 12, 14, 20, 22, 14, 14, 27, 13, 16, 12, 10, ...P.TASKS.map(() => 14), 22, 36], freeze: 0, rows: [['PM date', 'Day', 'Area', 'Customer', 'Location', 'Model', 'Serial number', 'Contact', 'Phone', 'Warranty until', 'Warranty', 'PM status', 'Completed', 'Technician', 'Page counter', 'Minutes', ...P.TASKS.map(t => t[1]), 'Parts used', 'Notes'], ...sched] },
    { name: 'Year Plan', cols: [30, 30, 18, 10, ...months.map(() => 10)], freeze: 2, rows: [['Area', 'Customer', 'Site', 'Machines', ...months.map(P.monthLabel)], ...rows.map(r => [r.area, r.customer, r.site, r.n, ...months.map(i => { const c = r.cells[i]; if (!c) return ''; const done = c.every(v => v.jobs.every(P.isDone)); return c.length === 1 ? { d: c[0].date, s: done ? 'shortDone' : 'short' } : { v: c.map(v => P.fmtDate(v.date).slice(0, -5)).join(', '), ...(done && { s: 'done' }) }; })])] },
    { name: 'Machines', cols: [6, 30, 15, 20, 12, 14, 14, 14, 14, 14, 20, 22, 12, 13, 13, 22], freeze: 0, rows: [['No.', 'Customer', 'Region', 'Location', 'Model', 'Serial number', 'Warranty start', 'Warranty until', 'Warranty', 'Page limit', 'Contact', 'Phone', 'PM every (months)', 'Last PM', 'Next PM', 'Missing details'], ...active.map(m => [+m.no || m.no || '', m.customer, m.region, m.location, m.model, m.serial, date(m.start), date(m.expiry), W(m), m.pageLimit || '', ...cts(m), P.intervalOf(m, data.settings), date(lastDone(m.id)?.doneOn), date(nextOpen(m.id)?.date), P.missingInfo(m).join(', ')])] },
    { name: 'PM Checklist', cols: [60, 10, 10, 14], freeze: 0, rows: [['Task', ...Object.values(P.TASK_RESULT)], ...P.TASKS.map(t => [t[1], '', '', ''])] },
  ];
}

// ---------- Print ----------
function sheet(j) {
  const m = mach(j.machineId), r = j.status === 'done' ? j.report : { tasks: {} }, c = P.parseContacts(m.contact)[0], co = data.settings.company;
  const row = (a, b, x, y) => `<tr><td>${a}</td><td>${e(b)}</td><td>${x}</td><td>${e(y)}</td></tr>`;
  return `<div class="sheet"><header><div><h1>Preventive maintenance report</h1>${co ? `<div>${e(co)}</div>` : ''}</div><div>Date: <b>${P.fmtDate(j.doneOn || j.date)}</b></div></header>
  <table class="info">${row('Customer', m.customer, 'Model', m.model)}${row('Location', m.location + (m.location !== m.region ? ', ' + m.region : ''), 'Serial number', m.serial)}${row('Contact', c ? `${c.name} ${c.phone}` : '', 'Warranty expiry', P.fmtDate(m.expiry))}${row('Page counter', num(r.pages), 'Time on site', r.minutes ? plural(+r.minutes, 'minute') : '')}</table>
  <h2>Maintenance checklist</h2><table><tr><th>Task</th>${Object.values(P.TASK_RESULT).map(t => `<th class="tick">${t}</th>`).join('')}</tr>${P.TASKS.map(([k, t]) => `<tr><td>${t}</td>${Object.keys(P.TASK_RESULT).map(o => `<td class="tick">${r.tasks[k] === o ? '✓' : ''}</td>`).join('')}</tr>`).join('')}</table>
  <h2>Overall result</h2><p>${Object.entries(P.RESULTS).map(([k, t]) => `${r.result === k ? '☑' : '☐'} ${t}`).join('&emsp;')}</p>
  <h2>Parts / consumables used</h2><div>${e(r.parts) || '<br>'}</div><h2>Findings and follow-up notes</h2><div class="remarks">${e(r.notes)}</div>
  <div class="sign"><div>Technician: ${e(r.tech)}<br>Date:</div><div>Customer: ${e(r.rep)}<br>Date and company stamp:</div></div></div>`;
}
function print(js) { $('#print').innerHTML = js.filter(j => j.status !== 'skipped').map(sheet).join(''); window.print(); }

// ---------- Actions ----------
const act = {
  excel() { download(`PM schedule ${now}.xlsx`, window.XLSXWriter.workbook(excelSheets()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Excel file downloaded'); },
  backup() { download(`Epson PM backup ${now}.json`, [JSON.stringify(data)], 'application/json'); toast('Backup downloaded'); },
  restore() { pickFile('.json,application/json', async file => {
    let d; try { d = JSON.parse(await file.text()); } catch { /* handled below */ }
    if (!d || !Array.isArray(d.machines) || !Array.isArray(d.jobs) || !d.settings) return toast('This is not a backup file from this site');
    if (data.machines.length && !await ask('Replace everything with this backup?', `<p>The backup has ${plural(d.machines.length, 'machine')} and ${plural(d.jobs.filter(j => j.status === 'done').length, 'saved visit')}. What is on this device now will be replaced.</p>`, 'Replace data', { danger: true })) return;
    d = P.migrate(d); data = { ...d, settings: { ...P.defaultSettings(), ...d.settings } }; if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Backup restored');
  }); },
  import() { pickFile('.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel', async file => {
    let res; try { res = /\.csv$/i.test(file.name) ? P.machinesFromCSV(await file.text()) : P.machinesFromSheets(await window.XLSXWriter.read(await file.arrayBuffer())); } catch (x) { return ask('Could not import', `<p>${e(x.message)}</p>`, 'Close'); }
    const fresh = res.machines.filter(m => !mach(m.id)).length, x = res.machines.find(m => m.expiry);
    if (!await ask('Import machines?', `<p>${plural(fresh, 'new machine')} and ${plural(res.machines.length - fresh, 'machine')} to update. PM history stays.</p>${x ? `<br><p>Date check: warranty for ${e(x.customer)} ends ${P.fmtDate(x.expiry)}.</p>` : ''}${res.skipped.length ? `<br><p class="err">Not imported: ${res.skipped.slice(0, 8).map(s => `row ${s.row} (${s.why})`).join(', ')}${res.skipped.length > 8 ? ` and ${res.skipped.length - 8} more` : ''}</p>` : ''}`, 'Import')) return;
    P.mergeMachines(data, res.machines); if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Machines imported');
  }); },
  async move(k) {
    const v = visits(data.jobs).find(x => x.key === k), open = v.jobs.filter(j => j.status === 'open');
    const r = await ask('Change visit date', `<p>${e(v.customer)}, ${e(v.site)}: ${plural(open.length, 'machine')}</p><div class="fields">${field('New date', 'date', v.date < now ? now : v.date, `type="date" min="${now}"`, '', 'full')}</div><br><p class="muted" id="dinfo"></p>`, 'Change date', { check: x => !x.date ? 'Choose a date.' : x.date < now ? 'Choose today or a later date.' : '' });
    if (!r) return;
    open.forEach(j => { j.date = r.date; j.pinned = true; }); save(); location.hash = '#/visit/' + encodeURIComponent(r.date + '|' + k.slice(11)); toast(`Moved to ${P.fmtDay(r.date)}`);
  },
  printVisit(k) { print(visits(data.jobs).find(x => x.key === k).jobs); },
  printJob(k) { print([job(k)]); },
  showAll() { showAll = true; $('#saved').outerHTML = savedCard(); },
  unskip(k) { const j = job(k); j.status = 'open'; delete j.reason; save(); go('#/record/' + encodeURIComponent(k)); },
  async undo(k) { if (!await ask('Undo this visit?', '<p>The report is deleted and the PM goes back to planned.</p>', 'Undo visit', { danger: true })) return; const j = job(k); j.status = 'open'; delete j.doneOn; delete j.report; delete j.savedAt; save(); go('#/record'); toast('Visit removed. The PM is planned again'); },
  async remove(k) { if (!await ask('Delete this visit?', '<p>The report is deleted. Planned PM dates do not change.</p>', 'Delete visit', { danger: true })) return; data.jobs = data.jobs.filter(j => j.id !== k); save(); go('#/record'); toast('Visit deleted'); },
  async skip(k) { const r = await ask('Skip this PM?', `<div class="fields">${field('Reason', 'reason', '', 'placeholder="Example: customer declined"', '', 'full')}</div>`, 'Skip PM', { danger: true }); if (!r) return; Object.assign(job(k), { status: 'skipped', reason: r.reason.trim() }); save(); render(); },
  wf(k) { go('#/machines/' + k); },
  addMachine() { machineDialog(); }, editMachine(k) { machineDialog(mach(k)); },
  async retire(k) { if (!await ask('Remove from schedule?', '<p>Future PM dates are deleted. Past reports are kept, and you can return the machine later.</p>', 'Remove', { danger: true })) return; mach(k).retired = true; data.jobs = data.jobs.filter(j => j.machineId !== k || j.status !== 'open'); save(); render(); toast('Removed from schedule'); },
  unretire(k) { mach(k).retired = false; P.plan(data, now, { keepOpen: true }); save(); render(); toast('Returned to schedule'); },
};
// Embedded file viewers resolve "#/..." against the parent page and go blank, so set the hash directly.
document.addEventListener('click', ev => {
  const a = ev.target.closest('a[href^="#/"]');
  if (a && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); location.hash = a.getAttribute('href'); }
});
document.addEventListener('click', ev => { const b = ev.target.closest('[data-act]'); if (b) { ev.preventDefault(); act[b.dataset.act](b.dataset.k); } });
document.addEventListener('submit', ev => {
  const f = ev.target; if (f.method === 'dialog') return; ev.preventDefault();
  if (f.id === 'unlock') unlock(f); if (f.id === 'lock') lockFile(f);
  if (f.id === 'pm') submit(f); if (f.id === 'plan') savePlan(f);
  if (f.id === 'co') { data.settings.company = f.company.value.trim(); data.settings.technicians = f.technicians.value.split(',').map(x => x.trim()).filter(Boolean); save(); toast('Saved'); }
});
document.addEventListener('input', ev => {
  if (ev.target.dataset.in === 'show') ev.target.closest('form').querySelector('.field input').type = ev.target.checked ? 'text' : 'password';
  if (ev.target.dataset.in === 'q') { q = ev.target.value; $('#mlist').innerHTML = machineTable(); }
  if (ev.target.closest('#pm') && ev.target.id !== 'asset') {
    const c = ev.target.closest('.check'); if (c) { if (ev.target.tagName === 'SELECT') c.querySelector('input').checked = true; c.classList.remove('miss'); }
    draft();
  }
  const info = $('#dinfo'); if (info && ev.target.name === 'date') { const d = ev.target.value, js = data.jobs.filter(j => j.date === d && j.status === 'open'); info.textContent = d ? `${P.fmtDay(d)}${P.dayOff(d, '', data.settings.daysOff) ? ' is ' + P.dayOff(d, '', data.settings.daysOff) : ''}. ${js.length ? plural(js.length, 'machine') + ' already planned that day.' : 'Nothing else planned.'}` : ''; }
});
document.addEventListener('change', ev => { if (ev.target.id === 'asset') pickAsset(ev.target.value); if (ev.target.dataset.ch === 'area') { areaFilter = ev.target.value; render(); } });

// ---------- Router ----------
const go = h => { if (location.hash === h) render(); else location.hash = h; };
const routes = { dashboard, database, record, schedule, year, visit, job: jobView, machines, machine: machineView, settings };
const TAB = { database: 'dashboard', visit: 'schedule', job: 'record', machine: 'machines' };
function render() {
  const [, r = 'dashboard', arg] = location.hash.split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const name = routes[r] ? r : 'dashboard';
  $('#view').innerHTML = routes[name](arg);
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#/' + (TAB[name] || name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = name === 'dashboard' ? 'Epson Preventive Maintenance' : $('#title').textContent + ' - Epson Preventive Maintenance';
  assetWas = $('#asset')?.value || ''; if ($('#pm')) return;
  formJob = '';
}
const page = u => (u.split('#/')[1] || '').split('/')[0];
/* Changing month, year or filter keeps the scroll position. */
window.addEventListener('hashchange', ev => { const same = page(ev.oldURL) === page(ev.newURL) && /^(schedule|year|machines)$/.test(page(ev.newURL)); render(); if (!same) { scrollTo(0, 0); $('#title').focus({ preventScroll: true }); } });
load(); render(); if (boxWait) findBox();
})();
