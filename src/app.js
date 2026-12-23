(function () {
'use strict';
const P = window.PM, KEY = 'arifpm-v1';
const $ = s => document.querySelector(s);
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => n === '' || n == null ? '' : Number(n).toLocaleString('en-MY');
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const now = P.today();
const RESULT = { ok: 'OK', fixed: 'Fixed', problem: 'Problem', na: 'N/A' };

// ---------- Data ----------
let data, canSave = true;
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { canSave = false; }
  if (raw) { data = JSON.parse(raw); data.settings = { ...P.defaultSettings(), ...data.settings }; }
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
const lastDone = id => jobsOf(id).filter(j => j.status === 'done').sort((a, b) => b.doneOn.localeCompare(a.doneOn))[0];
const nextOpen = id => jobsOf(id).filter(j => j.status === 'open').sort((a, b) => a.date.localeCompare(b.date))[0];
const started = j => j.report && Object.keys(j.report.checks || {}).length;
const problems = j => P.CHECK_IDS.filter(c => j.report?.checks?.[c] === 'problem');

/* A visit is every job at one site on one date. */
function visits(jobs) {
  const by = new Map();
  jobs.forEach(j => { const m = mach(j.machineId); if (!m) return; const k = j.date + '|' + P.siteKey(m); if (!by.has(k)) by.set(k, { key: k, date: j.date, customer: m.customer, site: m.site, area: m.area, region: m.region, jobs: [], machines: [] }); const v = by.get(k); v.jobs.push(j); v.machines.push(m); });
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date) || P.placeOrder(a.site) - P.placeOrder(b.site) || a.customer.localeCompare(b.customer));
}
const visitLink = v => '#/visit/' + encodeURIComponent(v.key);
const doneCount = v => v.jobs.filter(j => j.status === 'done').length;
function visitPill(v) {
  const d = doneCount(v), open = v.jobs.filter(j => j.status === 'open').length;
  if (!open) return d ? `<span class="pill done">Done</span>` : '<span class="pill">Skipped</span>';
  if (v.date < now) return `<span class="pill late">${P.daysBetween(v.date, now)} days late</span>`;
  return d ? `<span class="pill follow">${d} of ${v.jobs.length} done</span>` : '<span class="pill">Planned</span>';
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
  d.innerHTML = `<form method="dialog" novalidate><h2>${e(title)}</h2>${body}<p class="err" role="alert"></p><div class="actions"><button type="button" data-x>Cancel</button><button class="${danger ? 'danger' : 'primary'}" value="ok">${e(ok)}</button></div></form>`;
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
const field = (label, name, value, attr = '', hint = '') => `<label class="f">${label}<input name="${name}" value="${e(value)}" ${attr}>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;

// ---------- Schedule ----------
let areaFilter = '';
function visitRow(v) {
  const c = contacts(v.machines);
  return `<a class="visit" href="${visitLink(v)}"><span><b>${e(v.customer)}</b><span class="soft">${e(v.site)}</span></span><span>${e(models(v.machines))}</span><span class="small">${c.length ? e(c[0].name) + '<br>' + e(c[0].phone) : '<span class="err">No contact number</span>'}</span>${visitPill(v)}</a>`;
}
function dayBlocks(vs) {
  const days = {}; vs.forEach(v => (days[v.date] = days[v.date] || []).push(v));
  return Object.entries(days).map(([d, list]) => `<div class="day"><div><time datetime="${d}">${P.DAYS[P.dow(d)]} ${P.fmtDate(d).slice(0, -5)}</time><span class="soft small">${[...new Set(list.map(v => v.area))].map(e).join('<br>')}</span></div><div>${list.map(visitRow).join('')}</div></div>`).join('');
}
const firstMonth = () => Math.max(P.monthIdx(data.settings.planStart || now), P.monthIdx(now));
const yearMonths = y => Array.from({ length: 12 }, (_, i) => y * 12 + i);
/* Links to the other calendar years that have PM dates. */
function yearNav(y, link) { const ys = [...new Set(data.jobs.map(j => +j.date.slice(0, 4)))].sort(); return ys.length > 1 ? ys.map(x => `<a class="btn${x === y ? ' primary' : ''}" href="${link(x)}"${x === y ? ' aria-current="true"' : ''}>${x}</a>`).join('') : ''; }
function schedule(mKey) {
  if (!data.machines.length) return emptyState();
  const sel = /^\d{4}-\d{2}$/.test(mKey) ? P.monthIdx(mKey + '-01') : firstMonth(), months = yearMonths(Math.floor(sel / 12));
  const pick = data.jobs.filter(j => { const m = mach(j.machineId); return m && (!areaFilter || m.area === areaFilter); });
  const late = visits(pick.filter(isLate)), inMonth = pick.filter(j => P.monthIdx(j.date) === sel && !isLate(j)), vs = visits(inMonth);
  const next = visits(pick.filter(j => j.status === 'open' && j.date >= now))[0];
  const year = Math.floor(sel / 12);
  return `<div class="head"><div><h1>PM schedule</h1><p class="soft">${next ? `Next visit: ${P.fmtDay(next.date)}, ${e(next.customer)}, ${e(next.site)}` : 'No visits planned'}</p></div>
    <div class="actions">${yearNav(year, y => `#/schedule/${y}-${y === Math.floor(firstMonth() / 12) ? P.monthKey(firstMonth()).slice(5) : '01'}`)}<select aria-label="Area" data-ch="area">${options([['', 'All areas'], ...areaNames()], areaFilter)}</select><button data-act="excel">Export to Excel</button></div></div>
  <div class="months">${months.map(i => { const js = pick.filter(j => P.monthIdx(j.date) === i), d = js.filter(j => j.status === 'done').length; return `<a href="#/schedule/${P.monthKey(i)}"${i === sel ? ' aria-current="true"' : ''}><b>${P.MONTHS[i % 12]}${i % 12 ? '' : ' ' + year}</b><span>${d ? `${d}/${js.length} done` : plural(js.length, 'machine')}</span><i style="--p:${js.length ? d / js.length * 100 : 0}%"></i></a>`; }).join('')}</div>
  ${late.length ? `<section><h2 class="err">Overdue: ${plural(late.reduce((t, v) => t + v.jobs.length, 0), 'machine')}</h2>${dayBlocks(late)}</section>` : ''}
  <section><h2>${P.monthLabel(sel)}: ${plural(vs.length, 'visit')}, ${plural(inMonth.length, 'machine')}</h2>
  ${P.hasHolidays(year) ? '' : `<p class="soft small">Moving public holidays for ${year} are not loaded. Check the dates, or add days off in Settings.</p>`}
  ${vs.length ? dayBlocks(vs) : '<p class="soft">No visits this month.</p>'}</section>`;
}
const areaNames = () => { const have = new Set(data.machines.map(m => m.area)); return [...P.AREAS.map(a => a.name).filter(a => have.delete(a)), ...have]; };
function emptyState() {
  return `<h1>Load your machine list</h1><section class="empty"><p>Choose your Excel database file (.xlsx). It needs a header row with End User, Region, Location, Model, Serial Number, Warranty Start Date, Expired Date, PIC Contact Number.</p><div class="actions"><button class="primary" data-act="import">Choose Excel file</button><button data-act="restore">Restore a backup</button></div></section>`;
}

// ---------- Year plan ----------
function yearRows() {
  const map = new Map();
  data.machines.filter(m => !m.retired).forEach(m => { const k = P.siteKey(m); if (!map.has(k)) map.set(k, { customer: m.customer, site: m.site, area: m.area, n: 0, cells: {} }); map.get(k).n++; });
  visits(data.jobs).forEach(v => { const r = map.get(v.customer + ' · ' + v.site), i = P.monthIdx(v.date); if (r) (r.cells[i] = r.cells[i] || []).push(v); });
  return [...map.values()].sort((a, b) => a.area.localeCompare(b.area) || P.placeOrder(a.site) - P.placeOrder(b.site) || a.customer.localeCompare(b.customer));
}
function year(arg) {
  if (!data.machines.length) return emptyState();
  const y = +arg || Math.floor(firstMonth() / 12), months = yearMonths(y), rows = yearRows(); let area = '';
  return `<div class="head"><div><h1>Year plan ${y}</h1><p class="soft">Each cell shows the day and, under it, the number of machines.</p></div><div class="actions">${yearNav(y, x => '#/year/' + x)}<button data-act="excel">Export to Excel</button></div></div>
  <div class="scroll" tabindex="0" role="region" aria-label="Year plan"><table class="year"><thead><tr><th>Customer</th>${months.map(i => `<th>${P.MONTHS[i % 12]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => {
    const h = r.area !== area ? `<tr class="area"><th colspan="13">${e(area = r.area)}</th></tr>` : '';
    return h + `<tr><td><b>${e(r.customer)}</b><br><span class="soft small">${e(r.site)}, ${plural(r.n, 'machine')}</span></td>${months.map(i => `<td>${(r.cells[i] || []).map(v => { const open = v.jobs.some(j => j.status === 'open'); return `<a href="${visitLink(v)}" class="${!open ? 'done' : v.date < now ? 'late' : ''}" aria-label="${P.fmtDay(v.date)}, ${plural(v.jobs.length, 'machine')}">${P.DAYS[P.dow(v.date)]} ${+v.date.slice(8)}<small>${v.jobs.length}</small></a>`; }).join('')}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table></div>`;
}

// ---------- Visit ----------
function visit(key) {
  const v = visits(data.jobs).find(x => x.key === key);
  if (!v) return notFound();
  const c = contacts(v.machines), open = v.jobs.filter(j => j.status === 'open'), off = P.dayOff(v.date, P.stateOf(v.region), data.settings.daysOff);
  return `<div class="head"><div><p><a href="#/schedule/${v.date.slice(0, 7)}">Schedule</a></p><h1>${e(v.customer)}</h1><p class="soft">${e(v.site)}. ${P.fmtDay(v.date)}${off ? ` <span class="err">(${e(off)})</span>` : ''}</p></div>
    <div class="actions">${open.length ? '<button data-act="move" data-k="' + e(key) + '">Change date</button>' : ''}<button data-act="printVisit" data-k="${e(key)}">Print PM forms</button></div></div>
  ${c.length ? `<div class="actions">${c.map(x => `<a class="btn" href="tel:${x.phone}">Call ${e(x.name)} ${e(x.phone)}</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/6${x.phone}?text=${encodeURIComponent(`Hi ${x.name}, we would like to service the Epson printer${v.machines.length > 1 ? 's' : ''} at ${v.customer} (${v.site}) on ${P.fmtDay(v.date)}. Is this date OK for you?`)}">WhatsApp ${e(x.name)}</a>`).join('')}</div>` : '<p class="err">No contact number. Add it on the machine page.</p>'}
  <section><h2>${plural(v.jobs.length, 'machine')}</h2><div class="scroll"><table class="cards"><thead><tr><th>Location</th><th>Model</th><th>Serial number</th><th>Warranty</th><th>PM</th><th></th></tr></thead><tbody>${v.jobs.map((j, i) => { const m = v.machines[i]; return `<tr><td><b>${e(m.location)}</b></td><td>${e(m.model)}</td><td><a href="#/machine/${m.id}">${e(m.serial)}</a></td><td data-l="Warranty">${warrantyPill(m)}</td><td data-l="PM">${jobPill(j)}</td><td><a class="btn ${j.status === 'open' ? 'primary' : ''}" href="#/job/${j.id}">${j.status === 'open' ? started(j) ? 'Continue PM' : 'Start PM' : 'View report'}</a></td></tr>`; }).join('')}</tbody></table></div></section>`;
}
function jobPill(j) {
  if (j.status === 'done') return problems(j).length ? '<span class="pill follow">Done, needs follow-up</span>' : '<span class="pill done">Done</span>';
  if (j.status === 'skipped') return '<span class="pill">Skipped</span>';
  return isLate(j) ? '<span class="pill late">Overdue</span>' : started(j) ? '<span class="pill follow">In progress</span>' : '<span class="pill">Planned</span>';
}
const notFound = () => '<h1>Not found</h1><p>This item was moved or removed. <a href="#/schedule">Go to the schedule</a></p>';

// ---------- PM form ----------
function jobView(id) {
  const j = job(id), m = j && mach(j.machineId);
  if (!m) return notFound();
  const r = j.report || {}, info = P.modelInfo(m.model), back = '#/visit/' + encodeURIComponent(j.date + '|' + P.siteKey(m)), w = P.warranty(m, now), last = lastDone(m.id);
  const head = `<div class="head"><div><p><a href="${back}">${e(m.customer)}, ${P.fmtDate(j.date)}</a></p><h1>${e(m.model)}, ${e(m.location)}</h1><p class="soft">Serial number ${e(m.serial)}</p></div><div class="actions"><button data-act="printJob" data-k="${e(id)}">Print PM form</button>${j.status === 'open' ? '' : `<button data-act="reopen" data-k="${e(id)}">Edit</button>`}</div></div>`;
  const facts = `<dl class="facts"><div><dt>Warranty</dt><dd>${m.expiry ? `${w.key === 'expired' ? 'Expired' : 'Until'} ${P.fmtDate(m.expiry)}` : 'No date'}${m.pageLimit ? ` or ${num(m.pageLimit)} pages` : ''}</dd></div><div><dt>Last PM</dt><dd>${last && last.id !== j.id ? `${P.fmtDate(last.doneOn)}, ${num(last.report.pages)} pages` : 'None recorded'}</dd></div>${info.box ? `<div><dt>Maintenance box</dt><dd>${e(info.box)}</dd></div>` : ''}${info.rollers ? `<div><dt>Paper feed rollers</dt><dd>${e(info.rollers)}</dd></div>` : ''}</dl>`;
  if (j.status === 'skipped') return head + facts + `<section><h2>Skipped</h2><p>${e(j.reason || 'No reason given')}</p></section>`;
  if (j.status === 'done') return head + facts + `<section><h2>Completed ${P.fmtDate(j.doneOn)} by ${e(r.tech)}</h2>
    <dl class="facts"><div><dt>Total pages</dt><dd>${num(r.pages)}</dd></div><div><dt>Colour pages</dt><dd>${num(r.colour) || 'Not recorded'}</dd></div><div><dt>Parts replaced</dt><dd>${e(r.parts) || 'None'}</dd></div><div><dt>Customer representative</dt><dd>${e(r.rep) || 'Not recorded'}</dd></div>${r.remarks ? `<div class="wide"><dt>Remarks</dt><dd>${e(r.remarks)}</dd></div>` : ''}</dl></section>
    ${P.CHECKLIST.map(g => `<div class="group"><h3>${g.group}</h3><ul class="report">${g.items.map(([k, t]) => `<li><span>${t}</span><span class="pill ${r.checks[k] === 'problem' ? 'late' : r.checks[k] === 'na' ? '' : 'done'}">${RESULT[r.checks[k]]}</span></li>`).join('')}</ul></div>`).join('')}`;
  return head + facts + `<form id="pm" data-id="${e(id)}" novalidate>
    ${P.CHECKLIST.map(g => `<div class="group"><h3>${g.group}</h3>${g.items.map(([k, t]) => `<fieldset class="check" data-k="${k}"><legend>${t}</legend><div class="opts">${Object.entries(RESULT).map(([v, l]) => `<label><input type="radio" name="c_${k}" value="${v}"${r.checks?.[k] === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`).join('')}</div>`).join('')}
    <section><h2>Service details</h2><div class="grid">
      ${field('Total page count', 'pages', r.pages, 'inputmode="numeric"', 'From the usage status sheet')}
      ${field('Colour page count (optional)', 'colour', r.colour, 'inputmode="numeric"')}
      ${field('Date completed', 'doneOn', r.doneOn || now, `type="date" max="${now}"`)}
      ${field('Technician', 'tech', r.tech ?? (data.settings.technicians.length === 1 ? data.settings.technicians[0] : ''), 'list="techs"')}
      <datalist id="techs">${options(data.settings.technicians)}</datalist>
      ${field('Customer representative (optional)', 'rep', r.rep ?? '')}
      ${field('Parts replaced (optional)', 'parts', r.parts, 'placeholder="Example: maintenance box"')}
      <label class="f wide">Remarks<textarea name="remarks">${e(r.remarks)}</textarea></label></div></section>
    <p class="err" role="alert" id="pmerr"></p>
    <div class="bar"><button class="primary">Complete PM</button><button type="button" data-act="restOk">Mark the rest OK</button><span class="soft" id="left"></span></div>
    <button type="button" class="danger" data-act="skip" data-k="${e(id)}">Skip this PM</button></form>`;
}
function readForm(f) {
  const v = Object.fromEntries(new FormData(f)), checks = {};
  P.CHECK_IDS.forEach(k => { if (v['c_' + k]) checks[k] = v['c_' + k]; });
  const n = s => s.replace(/[^\d]/g, '');
  return { checks, pages: n(v.pages), colour: n(v.colour), doneOn: v.doneOn, tech: v.tech.trim(), rep: v.rep.trim(), parts: v.parts.trim(), remarks: v.remarks.trim() };
}
function leftText() { const f = $('#pm'); if (!f) return; const n = P.CHECK_IDS.length - Object.keys(readForm(f).checks).length; $('#left').textContent = n ? `${plural(n, 'check')} left` : 'All checks filled'; }
function draft() { const f = $('#pm'); if (!f) return; job(f.dataset.id).report = readForm(f); save(); leftText(); }
function complete(f) {
  const j = job(f.dataset.id), r = readForm(f), m = mach(j.machineId);
  const miss = P.CHECK_IDS.filter(k => !r.checks[k]);
  f.querySelectorAll('.check').forEach(x => x.classList.toggle('miss', miss.includes(x.dataset.k)));
  const prev = lastDone(m.id);
  const msg = miss.length ? `Fill in the ${plural(miss.length, 'check')} marked in red.` : !r.pages ? 'Enter the total page count.'
    : prev && prev.doneOn <= r.doneOn && +r.pages < +prev.report.pages ? `Total pages cannot be lower than the last PM (${num(prev.report.pages)}).`
    : !r.doneOn || r.doneOn > now ? 'Enter the date completed. It cannot be in the future.' : !r.tech ? 'Enter the technician name.'
    : Object.values(r.checks).includes('problem') && !r.remarks ? 'Describe the problem in Remarks.' : '';
  if (msg) { $('#pmerr').textContent = msg; const t = miss.length ? f.querySelector('.check.miss input') : f.elements[!r.pages || /pages/.test(msg) ? 'pages' : /date/.test(msg) ? 'doneOn' : /technician/.test(msg) ? 'tech' : 'remarks']; t.focus(); t.scrollIntoView({ block: 'center' }); return; }
  Object.assign(j, { status: 'done', doneOn: r.doneOn, report: r });
  if (!data.settings.technicians.includes(r.tech)) data.settings.technicians.push(r.tech);
  save(); location.hash = '#/visit/' + encodeURIComponent(j.date + '|' + P.siteKey(m)); toast(`PM completed for ${m.model}, ${m.location}`);
}

// ---------- Machines ----------
let q = '', wf = 'all';
const TESTS = { all: ['All', () => 1], expired: ['Warranty expired', m => P.warranty(m, now).key === 'expired'], soon: ['Expiring in 90 days', m => P.warranty(m, now).key === 'soon'], info: ['Missing details', m => P.missingInfo(m).length], follow: ['Needs follow-up', m => { const j = lastDone(m.id); return j && problems(j).length; }], retired: ['Removed', m => m.retired] };
const pool = f => data.machines.filter(m => (f === 'retired' || !m.retired) && TESTS[f][1](m));
function machines() {
  if (!data.machines.length) return emptyState();
  return `<div class="head"><h1>Machines</h1><div class="actions"><button data-act="addMachine">Add machine</button><button data-act="excel">Export to Excel</button></div></div>
  <div class="tools"><input type="search" placeholder="Search customer, location, model, serial or contact" aria-label="Search machines" value="${e(q)}" data-in="q"></div>
  <div class="chips">${Object.keys(TESTS).map(k => { const n = pool(k).length; return n || k === 'all' || k === wf ? `<button data-act="wf" data-k="${k}" aria-pressed="${wf === k}">${TESTS[k][0]} (${n})</button>` : ''; }).join('')}</div>
  <div id="mlist">${machineTable()}</div>`;
}
function machineTable() {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = pool(wf).filter(m => { const t = [m.customer, m.region, m.location, m.model, m.serial, m.contact].join(' ').toLowerCase(); return words.every(w => t.includes(w)); });
  if (!list.length) return '<p class="soft">No machines match. Clear the search or choose another filter.</p>';
  return `<div class="scroll"><table class="cards"><thead><tr><th>Customer</th><th>Model</th><th>Contact</th><th>Warranty until</th><th>Last PM</th><th>Next PM</th></tr></thead><tbody>${list.map(m => { const l = lastDone(m.id), n = nextOpen(m.id), c = P.parseContacts(m.contact)[0], miss = P.missingInfo(m); return `<tr><td><a href="#/machine/${m.id}">${e(m.customer)}</a><br><span class="soft">${e(m.location)}${m.location !== m.region ? ', ' + e(m.region) : ''}</span></td><td>${e(m.model)}<br><span class="soft">${e(m.serial)}</span></td><td>${c ? `${e(c.name)}<br><span class="soft">${e(c.phone)}</span>` : '<span class="err">Missing</span>'}</td><td data-l="Warranty">${m.expiry ? P.fmtDate(m.expiry) + ' ' : ''}${warrantyPill(m)}</td><td data-l="Last PM">${l ? P.fmtDate(l.doneOn) : 'None'}</td><td data-l="Next PM">${n ? `<a href="#/job/${n.id}">${P.fmtDate(n.date)}</a>` : 'None'}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function machineView(id) {
  const m = mach(id); if (!m) return notFound();
  const js = jobsOf(id).sort((a, b) => a.date.localeCompare(b.date)), done = js.filter(j => j.status === 'done').sort((a, b) => a.doneOn.localeCompare(b.doneOn));
  let avg = ''; if (done.length > 1) { const a = done[0], b = done.at(-1), d = P.daysBetween(a.doneOn, b.doneOn); if (d > 0) avg = num(Math.round((b.report.pages - a.report.pages) / d * 30.4)); }
  const miss = P.missingInfo(m), info = P.modelInfo(m.model);
  return `<div class="head"><div><p><a href="#/machines">Machines</a></p><h1>${e(m.customer)}, ${e(m.location)}</h1><p class="soft">${e(m.model)}, serial number ${e(m.serial)}</p></div><div class="actions"><button data-act="editMachine" data-k="${id}">Edit</button>${m.retired ? `<button data-act="unretire" data-k="${id}">Return to schedule</button>` : `<button class="danger" data-act="retire" data-k="${id}">Remove from schedule</button>`}</div></div>
  ${miss.length ? `<p class="err">Missing: ${miss.join(', ')}</p><br>` : ''}
  <dl class="facts"><div><dt>Region and area</dt><dd>${e(m.region)}, ${e(m.area)}</dd></div><div><dt>Contact</dt><dd>${e(m.contact) || 'None'}</dd></div><div><dt>Warranty</dt><dd>${P.fmtDate(m.start) || 'No date'} to ${P.fmtDate(m.expiry) || 'no date'} ${warrantyPill(m)}</dd></div>${m.pageLimit ? `<div><dt>Warranty page limit</dt><dd>${num(m.pageLimit)}${done.length ? `, now ${num(done.at(-1).report.pages)}` : ''}</dd></div>` : ''}<div><dt>PM interval</dt><dd>Every ${P.intervalOf(m, data.settings)} months</dd></div>${avg ? `<div><dt>Average pages a month</dt><dd>${avg}</dd></div>` : ''}${info.box ? `<div><dt>Maintenance box</dt><dd>${info.box}</dd></div>` : ''}${info.rollers ? `<div><dt>Paper feed rollers</dt><dd>${info.rollers}</dd></div>` : ''}</dl>
  <section><h2>PM dates</h2>${js.length ? `<div class="scroll"><table class="cards"><thead><tr><th>Planned</th><th>Status</th><th>Completed</th><th>Total pages</th><th>Technician</th></tr></thead><tbody>${js.map(j => `<tr><td><a href="#/job/${j.id}">${P.fmtDay(j.date)}</a></td><td>${jobPill(j)}</td><td${j.status === 'done' ? ' data-l="Completed"' : ''}>${j.status === 'done' ? P.fmtDate(j.doneOn) : ''}</td><td${j.status === 'done' ? ' data-l="Pages"' : ''}>${j.status === 'done' ? num(j.report.pages) : ''}</td><td>${j.status === 'done' ? e(j.report.tech) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="soft">No PM dates.</p>'}</section>`;
}
async function machineDialog(m) {
  const isNew = !m; m = m || { customer: '', region: '', location: '', model: '', serial: '', start: '', expiry: '', contact: '' };
  const v = await ask(isNew ? 'Add machine' : 'Edit machine', `<div class="grid">
    ${field('Customer', 'customer', m.customer, 'list="dl1"')}<datalist id="dl1">${options([...new Set(data.machines.map(x => x.customer))])}</datalist>
    ${field('Region', 'region', m.region, 'list="dl2"')}<datalist id="dl2">${options([...new Set(data.machines.map(x => x.region))])}</datalist>
    ${field('Location or department', 'location', m.location)}
    ${field('Model', 'model', m.model, 'list="dl3"')}<datalist id="dl3">${options(Object.keys(P.MODELS))}</datalist>
    ${field('Serial number', 'serial', m.serial, isNew ? '' : 'readonly')}
    ${field('Contact name and number', 'contact', m.contact, 'placeholder="Name | 0123456789"')}
    ${field('Warranty start', 'start', m.start, 'type="date"')}${field('Warranty end', 'expiry', m.expiry, 'type="date"')}
    <label class="f">Area<select name="area">${options([['', 'Choose from location'], ...new Set([...P.AREAS.map(a => a.name), ...areaNames()])], isNew ? '' : m.area)}</select></label>
    <label class="f">PM interval<select name="interval">${options([['', 'Same as model'], ...[1, 2, 3, 4, 6, 12].map(n => [n, `Every ${n} month${n > 1 ? 's' : ''}`])], m.interval || '')}</select></label></div>`, isNew ? 'Add machine' : 'Save', {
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
  return `<div class="head"><h1>Settings</h1></div>
  ${data.machines.length ? `<form id="plan"><h2>PM plan</h2><p class="soft">Saving builds new future dates. Finished, overdue and hand-moved visits stay as they are.</p>
  <section><h3>How often each model needs PM</h3><div class="scroll"><table class="cards"><thead><tr><th>Model</th><th>Machines</th><th>PM interval</th><th>Maintenance box</th></tr></thead><tbody>${ms.map(m => `<tr><td><b>${e(m)}</b></td><td data-l="Machines">${count(x => x.model === m)}</td><td><select name="i_${e(m)}" aria-label="PM interval for ${e(m)}">${options([1, 2, 3, 4, 6, 12].map(n => [n, `Every ${n} month${n > 1 ? 's' : ''}`]), s.intervals[m] || P.modelInfo(m).interval)}</select></td><td data-l="Maintenance box">${e(P.modelInfo(m).box)}</td></tr>`).join('')}</tbody></table></div></section>
  <section><h3>When each area is visited</h3><p class="soft small">Six-month machines are done in these two months. Three-month machines in the same area are also done in between.</p><br><div class="scroll"><table class="cards"><thead><tr><th>Area</th><th>Machines</th><th>Months</th></tr></thead><tbody>${areaNames().map(a => `<tr><td><b>${e(a)}</b></td><td data-l="Machines">${count(x => x.area === a)}</td><td><select name="a_${e(a)}" aria-label="Months for ${e(a)}">${options(months, s.areaMonth[a])}</select></td></tr>`).join('')}</tbody></table></div></section>
  <section class="grid">${field('Most machines in one day', 'perDay', s.perDay, 'type="number" min="1" max="50"')}${field('Most customers in one day', 'visitsPerDay', s.visitsPerDay, 'type="number" min="1" max="20"')}
  <label class="f wide">Extra days off<textarea name="daysOff" placeholder="2027-02-05">${e(s.daysOff.join('\n'))}</textarea><span class="hint">One date per line, year-month-day. Weekends and 2027 public holidays are already skipped.</span></label></section>
  <p class="err" role="alert" id="planerr"></p><br><button class="primary">Save and rebuild future dates</button></form>` : ''}
  <section><h2>PM form</h2><form id="co" class="grid">${field('Company name on printed forms', 'company', s.company)}${field('Technicians', 'technicians', s.technicians.join(', '), '', 'Separate names with commas')}<div class="wide"><button>Save</button></div></form></section>
  <section><h2>Data</h2><p class="soft">Everything is saved in this browser on this device only. Download a backup often, and use it to move to another computer or phone.</p><br><div class="actions"><button data-act="backup">Download backup</button><button data-act="restore">Restore a backup</button><button data-act="import">Import machines from Excel</button></div></section>`;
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
  const status = j => j.status === 'done' ? { v: problems(j).length ? 'Done, follow-up' : 'Done', s: 'done' } : j.status === 'skipped' ? 'Skipped' : isLate(j) ? { v: 'Overdue', s: 'late' } : 'Planned';
  const cts = m => { const c = P.parseContacts(m.contact); return [c.map(x => x.name).join(' / '), c.map(x => x.phone).join(' / ')]; }, date = d => d ? { d } : '';
  const W = m => { const w = P.warranty(m, now); return w.key === 'expired' ? { v: 'Expired', s: 'late' } : w.label; };
  const active = data.machines.filter(m => !m.retired), at = data.jobs.map(j => P.monthIdx(j.date)), lo = Math.min(...at), months = at.length ? Array.from({ length: Math.max(...at) - lo + 1 }, (_, i) => lo + i) : [], rows = yearRows();
  const sched = visits(data.jobs).flatMap(v => v.jobs.map((j, i) => { const m = v.machines[i], r = j.status === 'done' ? j.report : {}; return [{ d: j.date }, P.DAYS[P.dow(j.date)], m.area, m.customer, m.location, m.model, m.serial, ...cts(m), date(m.expiry), W(m), status(j), date(j.doneOn), r.tech || '', r.pages ? +r.pages : '', r.parts || '', r.remarks || j.reason || '']; }));
  return [
    { name: 'PM Schedule', cols: [13, 6, 30, 30, 20, 12, 14, 20, 22, 14, 14, 15, 13, 16, 12, 22, 36], freeze: 0, rows: [['PM date', 'Day', 'Area', 'Customer', 'Location', 'Model', 'Serial number', 'Contact', 'Phone', 'Warranty until', 'Warranty', 'PM status', 'Completed', 'Technician', 'Total pages', 'Parts replaced', 'Remarks'], ...sched] },
    { name: 'Year Plan', cols: [30, 30, 18, 10, ...months.map(() => 10)], freeze: 2, rows: [['Area', 'Customer', 'Site', 'Machines', ...months.map(P.monthLabel)], ...rows.map(r => [r.area, r.customer, r.site, r.n, ...months.map(i => { const c = r.cells[i]; if (!c) return ''; const done = c.every(v => v.jobs.every(j => j.status === 'done')); return c.length === 1 ? { d: c[0].date, s: done ? 'shortDone' : 'short' } : { v: c.map(v => P.fmtDate(v.date).slice(0, -5)).join(', '), ...(done && { s: 'done' }) }; })])] },
    { name: 'Machines', cols: [6, 30, 15, 20, 12, 14, 14, 14, 14, 14, 20, 22, 12, 13, 13, 22], freeze: 0, rows: [['No.', 'Customer', 'Region', 'Location', 'Model', 'Serial number', 'Warranty start', 'Warranty until', 'Warranty', 'Page limit', 'Contact', 'Phone', 'PM every (months)', 'Last PM', 'Next PM', 'Missing details'], ...active.map(m => [+m.no || m.no || '', m.customer, m.region, m.location, m.model, m.serial, date(m.start), date(m.expiry), W(m), m.pageLimit || '', ...cts(m), P.intervalOf(m, data.settings), date(lastDone(m.id)?.doneOn), date(nextOpen(m.id)?.date), P.missingInfo(m).join(', ')])] },
    { name: 'PM Checklist', cols: [26, 82, 8, 8, 10, 8], freeze: 0, rows: [['Group', 'Check', 'OK', 'Fixed', 'Problem', 'N/A'], ...P.CHECKLIST.flatMap(g => g.items.map(([, t]) => [g.group, t, '', '', '', '']))] },
  ];
}

// ---------- Print ----------
function sheet(j) {
  const m = mach(j.machineId), r = j.status === 'done' ? j.report : {}, c = P.parseContacts(m.contact)[0], info = P.modelInfo(m.model), co = data.settings.company;
  const row = (a, b, x, y) => `<tr><td>${a}</td><td>${e(b)}</td><td>${x}</td><td>${e(y)}</td></tr>`;
  return `<div class="sheet"><header><div><h1>Preventive maintenance report</h1>${co ? `<div>${e(co)}</div>` : ''}</div><div>PM date: <b>${P.fmtDate(j.doneOn || j.date)}</b></div></header>
  <table class="info">${row('Customer', m.customer, 'Model', m.model)}${row('Location', m.location + (m.location !== m.region ? ', ' + m.region : ''), 'Serial number', m.serial)}${row('Contact', c ? `${c.name} ${c.phone}` : '', 'Warranty until', P.fmtDate(m.expiry) + (m.pageLimit ? ` or ${num(m.pageLimit)} pages` : ''))}${row('Total pages', num(r.pages), 'Colour pages', num(r.colour))}${row('Parts replaced', r.parts, 'Maintenance box code', info.box)}</table>
  <table style="margin-top:7pt"><tr><th>Check</th>${Object.values(RESULT).map(t => `<th class="tick">${t}</th>`).join('')}</tr>${P.CHECKLIST.map(g => `<tr><td colspan="5"><b>${g.group}</b></td></tr>${g.items.map(([k, t]) => `<tr><td>${t}</td>${Object.keys(RESULT).map(o => `<td class="tick">${r.checks?.[k] === o ? '✓' : ''}</td>`).join('')}</tr>`).join('')}`).join('')}</table>
  <h3>Remarks</h3><div class="remarks">${e(r.remarks)}</div>
  <div class="sign"><div>Technician: ${e(r.tech)}<br>Date:</div><div>Customer: ${e(r.rep)}<br>Date and company stamp:</div></div></div>`;
}
function print(js) { $('#print').innerHTML = js.filter(j => j.status !== 'skipped').map(sheet).join(''); window.print(); }

// ---------- Actions ----------
const act = {
  excel() { download(`PM schedule ${now}.xlsx`, window.XLSXWriter.workbook(excelSheets()), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Excel file downloaded'); },
  backup() { download(`ArifPM backup ${now}.json`, [JSON.stringify(data)], 'application/json'); toast('Backup downloaded'); },
  restore() { pickFile('.json,application/json', async file => {
    let d; try { d = JSON.parse(await file.text()); } catch { /* handled below */ }
    if (!d || !Array.isArray(d.machines) || !Array.isArray(d.jobs) || !d.settings) return toast('This is not an Arif PM backup file');
    if (data.machines.length && !await ask('Replace everything with this backup?', `<p>The backup has ${plural(d.machines.length, 'machine')} and ${plural(d.jobs.filter(j => j.status === 'done').length, 'completed PM')}. What is on this device now will be replaced.</p>`, 'Replace data', { danger: true })) return;
    data = { ...d, settings: { ...P.defaultSettings(), ...d.settings } }; if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Backup restored');
  }); },
  import() { pickFile('.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel', async file => {
    let res; try { res = /\.csv$/i.test(file.name) ? P.machinesFromCSV(await file.text()) : P.machinesFromSheets(await window.XLSXWriter.read(await file.arrayBuffer())); } catch (x) { return ask('Could not import', `<p>${e(x.message)}</p>`, 'Close'); }
    const fresh = res.machines.filter(m => !mach(m.id)).length, x = res.machines.find(m => m.expiry);
    if (!await ask('Import machines?', `<p>${plural(fresh, 'new machine')} and ${plural(res.machines.length - fresh, 'machine')} to update. PM history stays.</p>${x ? `<br><p>Date check: warranty for ${e(x.customer)} ends ${P.fmtDate(x.expiry)}.</p>` : ''}${res.skipped.length ? `<br><p class="err">Not imported: ${res.skipped.slice(0, 8).map(s => `row ${s.row} (${s.why})`).join(', ')}${res.skipped.length > 8 ? ` and ${res.skipped.length - 8} more` : ''}</p>` : ''}`, 'Import')) return;
    P.mergeMachines(data, res.machines); if (data.machines.length) P.plan(data, now, { keepOpen: true }); save(); render(); toast('Machines imported');
  }); },
  async move(k) {
    const v = visits(data.jobs).find(x => x.key === k), open = v.jobs.filter(j => j.status === 'open');
    const r = await ask('Change visit date', `<p>${e(v.customer)}, ${e(v.site)}: ${plural(open.length, 'machine')}</p><div class="grid">${field('New date', 'date', v.date < now ? now : v.date, `type="date" min="${now}"`)}</div><br><p class="soft" id="dinfo"></p>`, 'Change date', { check: x => !x.date ? 'Choose a date.' : x.date < now ? 'Choose today or a later date.' : '' });
    if (!r) return;
    open.forEach(j => { j.date = r.date; j.pinned = true; }); save(); location.hash = '#/visit/' + encodeURIComponent(r.date + '|' + k.slice(11)); toast(`Moved to ${P.fmtDay(r.date)}`);
  },
  printVisit(k) { print(visits(data.jobs).find(x => x.key === k).jobs); },
  printJob(k) { print([job(k)]); },
  reopen(k) { const j = job(k); j.status = 'open'; delete j.doneOn; delete j.reason; save(); render(); },
  restOk() { const f = $('#pm'); P.CHECK_IDS.forEach(k => { if (!f.querySelector(`[name=c_${k}]:checked`)) f.querySelector(`[name=c_${k}][value=ok]`).checked = true; }); f.querySelectorAll('.miss').forEach(x => x.classList.remove('miss')); draft(); },
  async skip(k) { const r = await ask('Skip this PM?', `<div class="grid">${field('Reason', 'reason', '', 'placeholder="Example: customer declined"')}</div>`, 'Skip PM', { danger: true }); if (!r) return; Object.assign(job(k), { status: 'skipped', reason: r.reason.trim() }); save(); render(); },
  wf(k) { wf = k; render(); },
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
  if (f.id === 'pm') complete(f); if (f.id === 'plan') savePlan(f);
  if (f.id === 'co') { data.settings.company = f.company.value.trim(); data.settings.technicians = f.technicians.value.split(',').map(x => x.trim()).filter(Boolean); save(); toast('Saved'); }
});
document.addEventListener('input', ev => {
  if (ev.target.dataset.in === 'q') { q = ev.target.value; $('#mlist').innerHTML = machineTable(); }
  if (ev.target.closest('#pm')) { ev.target.closest('.check')?.classList.remove('miss'); draft(); }
  const info = $('#dinfo'); if (info && ev.target.name === 'date') { const d = ev.target.value, js = data.jobs.filter(j => j.date === d && j.status === 'open'); info.textContent = d ? `${P.fmtDay(d)}${P.dayOff(d, '', data.settings.daysOff) ? ' is ' + P.dayOff(d, '', data.settings.daysOff) : ''}. ${js.length ? plural(js.length, 'machine') + ' already planned that day.' : 'Nothing else planned.'}` : ''; }
});
document.addEventListener('change', ev => { if (ev.target.dataset.ch === 'area') { areaFilter = ev.target.value; render(); } });

// ---------- Router ----------
const routes = { schedule, year, visit, job: jobView, machines, machine: machineView, settings };
const TAB = { visit: 'schedule', job: 'schedule', machine: 'machines' };
function render() {
  const [, r = 'schedule', arg] = location.hash.split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  const name = routes[r] ? r : 'schedule';
  $('#view').innerHTML = routes[name](arg);
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#/' + (TAB[name] || name) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  document.title = ($('h1')?.textContent || 'Arif PM') + ' - Arif PM'; leftText();
}
window.addEventListener('hashchange', () => { const month = /^#\/(schedule|year)\//.test(location.hash); render(); if (!month) { scrollTo(0, 0); $('#view').focus({ preventScroll: true }); } });
load(); render();
})();
