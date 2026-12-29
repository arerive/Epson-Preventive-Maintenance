/* Planning rules, CSV import and warranty logic. No DOM access, so it can run in Node tests. */
(function (root) {
'use strict';

// ---------- Dates (ISO yyyy-mm-dd strings everywhere) ----------
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const pad = n => String(n).padStart(2, '0');
const utc = iso => new Date(iso + 'T00:00:00Z');
const isoOf = d => d.toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = utc(iso); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
const dow = iso => utc(iso).getUTCDay();
const monthIdx = iso => +iso.slice(0, 4) * 12 + +iso.slice(5, 7) - 1;       // absolute month number
const monthKey = idx => Math.floor(idx / 12) + '-' + pad(idx % 12 + 1);
const monthLabel = idx => MONTHS[idx % 12] + ' ' + Math.floor(idx / 12);
const fmtDate = iso => iso ? `${+iso.slice(8)} ${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '';
const fmtDay = iso => iso ? `${DAYS[dow(iso)]} ${fmtDate(iso)}` : '';
function today() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

// ---------- Models ----------
// Part codes come from Epson user guides and product sheets; some are from the US/EU/AU editions.
// `interval` (months) is this app's starting assumption, not an Epson figure. Edit it in Settings.
const AMC = { interval: 3, box: 'C12C937181', rollers: 'Cassette C12C937321 (300,000 pages), paper tray C12C937361 (100,000), ADF C12C937341 (200,000)' };
const WFC8 = { interval: 6, box: 'C13T671400', rollers: '' };
const MODELS = {
  'AM-C4000': AMC, 'AM-C5000': AMC, 'AM-C6000': AMC,
  'WF-M21000': { interval: 3, box: 'C13T671300', rollers: 'Cassette C12C935961' },
  'AM-C400': { interval: 6, box: 'C12C937201', rollers: 'Cassette C12C937631, paper tray C12C937651, ADF C12C937611' },
  'WF-C878R': WFC8, 'WF-C879R': WFC8, 'EM-C8101': WFC8,
  'WF-C579R': { interval: 6, box: 'T6716 (C13T671600)', rollers: '' },
  'WF-M5899': { interval: 6, box: 'C12C938211', rollers: 'Cassette A C12C938261, cassette B C12C938281' },
  'EM-C800': { interval: 6, box: 'C12C938211', rollers: '' },
  'L15180': { interval: 6, box: 'C9345 (C12C934591)', rollers: '' },
};
const modelInfo = m => MODELS[m] || { interval: 6, box: '', rollers: '' };

// ---------- Machine consumables ----------
/* Current values are kept beside a history array. The last history entry is the current
   replacement; older entries stay here when a new ink or maintenance box is added. */
const SALES_PERSONS = ['Jimmy', 'Keen', 'Nazrul', 'Razef', 'TY', 'SE'];
const INK_COLOURS = ['black', 'cyan', 'magenta', 'yellow'];
const CONSUMABLE_ITEMS = [
  ...INK_COLOURS.map(key => ({ key, label: key[0].toUpperCase() + key.slice(1) + ' Ink' })),
  { key: 'maintenanceBox', label: 'Maintenance Box' },
];
const emptyConsumable = () => ({ date: '', quantity: '', history: [] });
const emptyConsumables = () => ({
  ink: Object.fromEntries(INK_COLOURS.map(key => [key, emptyConsumable()])),
  maintenanceBox: emptyConsumable(),
});
const consumableItem = (consumables, key) => key === 'maintenanceBox' ? consumables && consumables.maintenanceBox : consumables && consumables.ink && consumables.ink[key];
const hasConsumableValue = item => !!(item && (item.date || (item.quantity !== '' && item.quantity != null)));
const consumableRecord = item => {
  const rawDate = item && item.date ? (item.date.d || item.date) : '';
  return { date: String(rawDate || ''), quantity: item && item.quantity != null ? item.quantity : '' };
};
const sameConsumable = (a, b) => {
  const aq = a.quantity == null ? '' : String(a.quantity).trim(), bq = b.quantity == null ? '' : String(b.quantity).trim();
  const an = Number(aq), bn = Number(bq);
  const quantity = !aq || !bq ? aq === bq : Number.isFinite(an) && Number.isFinite(bn) ? an === bn : aq === bq;
  return String(a.date || '') === String(b.date || '') && quantity;
};
const consumableHistory = item => {
  const current = consumableRecord(item);
  const records = Array.isArray(item && item.history) ? item.history.filter(x => hasConsumableValue(x)).map(consumableRecord) : [];
  // Legacy records have no history array. Treat their current value as the first record.
  if (hasConsumableValue(current) && !sameConsumable(records[records.length - 1] || {}, current)) records.push(current);
  return records;
};
const copyConsumables = consumables => {
  const out = emptyConsumables();
  CONSUMABLE_ITEMS.forEach(({ key }) => {
    const item = consumableItem(consumables, key), current = consumableRecord(item), target = key === 'maintenanceBox' ? out.maintenanceBox : out.ink[key];
    target.date = current.date; target.quantity = current.quantity; target.history = consumableHistory(item);
  });
  return out;
};
const consumableRows = (m, inkRecords, withRecords = false) => CONSUMABLE_ITEMS.map(({ key, label }) => {
  const item = consumableItem(m.consumables, key), current = consumableRecord(item);
  const records = Array.isArray(inkRecords) ? inkRecords.filter(r => r && r.machineId === m.id && r.item === key) : [];
  const historyRecord = r => withRecords ? { ...consumableRecord(r), record: r } : consumableRecord(r);
  if (records.length) {
    const last = records[records.length - 1];
    const latest = last && !last.deleted ? consumableRecord(last) : { date: '', quantity: '' };
    return { key, label, ...latest, history: records.filter(r => !r.deleted && hasConsumableValue(r)).map(historyRecord) };
  }
  // Before the linked collection is migrated, the machine's embedded values are the fallback.
  return { key, label, ...current, history: consumableHistory(item).map(r => withRecords ? { ...r, record: null } : r) };
});

/* Ink records are a separate collection inside the shared database. machineId is the
   foreign key to machines.id (the existing serial-number primary key). Deleted current
   values remain as tombstones so a sync cannot accidentally bring them back. */
const normaliseInkRecord = r => {
  if (!r || !r.id || !r.machineId || !CONSUMABLE_ITEMS.some(x => x.key === r.item)) return null;
  const { standardCap, ...record } = r, rawDate = r.date && r.date.d ? r.date.d : r.date;
  return { ...record, id: String(r.id), machineId: String(r.machineId), date: String(rawDate || ''), quantity: consumableQuantity(r.quantity), savedAt: String(r.savedAt || ''), deleted: !!r.deleted, ...(standardCap === true && INK_COLOURS.includes(r.item) ? { standardCap: true } : {}) };
};
const normaliseInkRecords = records => {
  const out = [], ids = new Set();
  (Array.isArray(records) ? records : []).forEach(r => {
    const x = normaliseInkRecord(r);
    if (x && !ids.has(x.id)) { out.push(x); ids.add(x.id); }
  });
  return out;
};
/* Permanent ink deletion needs its own tombstones. Visits use tombstones too, but their
   IDs and merge rules are different, so ink deletions are kept in a separate collection. */
const normaliseInkTombstones = records => {
  const byId = new Map();
  (Array.isArray(records) ? records : []).forEach(t => {
    if (!t || !t.id) return;
    const id = String(t.id), at = String(t.at || ''), old = byId.get(id);
    if (!old || at > String(old.at || '')) byId.set(id, {
      id, machineId: String(t.machineId || (old && old.machineId) || ''), item: t.item || (old && old.item) || '', at,
      date: t.date !== undefined ? String(t.date && t.date.d ? t.date.d : t.date || '') : (old && old.date) || '',
      quantity: t.quantity !== undefined ? t.quantity : old && old.quantity !== undefined ? old.quantity : '',
    });
  });
  return [...byId.values()];
};
function mergeInkTombstones(data, incoming = []) {
  const local = normaliseInkTombstones(data.deletedInkRecords), remote = normaliseInkTombstones(incoming);
  data.deletedInkRecords = normaliseInkTombstones([...local, ...remote]);
  return data.deletedInkRecords;
}
function pruneInkRecords(data) {
  const gone = new Set((data.deletedInkRecords || []).map(t => t.id));
  if (!gone.size) return;
  data.inkRecords = (data.inkRecords || []).filter(r => r && !gone.has(r.id));
  data.machines.forEach(m => rebuildMachineConsumables(data, m));
}
const newInkRecordId = () => `ink-${globalThis.crypto && globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
function ensureInkRecordsForMachine(data, m) {
  if (!m || !m.id) return;
  if (!Array.isArray(data.inkRecords)) data.inkRecords = [];
  const deleted = normaliseInkTombstones(data.deletedInkRecords);
  CONSUMABLE_ITEMS.forEach(({ key }) => {
    const row = consumableRows(m).find(x => x.key === key);
    const records = data.inkRecords.filter(r => r && r.machineId === m.id && r.item === key);
    const permanentlyDeleted = deleted.some(t => t.machineId === m.id && t.item === key);
    // Once linked records exist they are authoritative. If an older backup has
    // no linked collection, migrate the other embedded rows but skip deletions.
    if (permanentlyDeleted && records.length) return;
    const hasDeleted = records.some(r => r.deleted);
    // Match existing records by value and occurrence, so identical replacements are not collapsed.
    if (!hasDeleted) {
      const available = records.filter(r => !r.deleted), used = new Set();
      const deletedValues = permanentlyDeleted ? deleted.filter(t => t.machineId === m.id && t.item === key) : [], deletedUsed = new Set();
      row.history.forEach((r, i) => {
        const match = available.findIndex((a, j) => !used.has(j) && sameConsumable(a, r));
        if (match >= 0) { used.add(match); return; }
        const deletedMatch = permanentlyDeleted ? deletedValues.findIndex((t, j) => !deletedUsed.has(j) && sameConsumable(t, r)) : -1;
        if (deletedMatch >= 0) { deletedUsed.add(deletedMatch); return; }
        const record = normaliseInkRecord({ id: `legacy:${m.id}:${key}:${i}`, machineId: m.id, item: key, date: r.date, quantity: r.quantity, savedAt: '', deleted: false, legacy: true });
        if (record && !deleted.some(t => String(t.id) === record.id) && !data.inkRecords.some(x => x.id === record.id)) data.inkRecords.push(record);
      });
    }
    // A cleared current value is represented by a tombstone after the earlier records.
    if (!hasConsumableValue(row) && row.history.length && !data.inkRecords.some(r => r.machineId === m.id && r.item === key && r.deleted)) {
      const record = normaliseInkRecord({ id: `legacy:${m.id}:${key}:cleared`, machineId: m.id, item: key, date: '', quantity: '', savedAt: '', deleted: true, legacy: true });
      if (record && !data.inkRecords.some(x => x.id === record.id)) data.inkRecords.push(record);
    }
  });
}
function rebuildMachineConsumables(data, m) {
  const legacyRows = consumableRows(m), out = emptyConsumables();
  const deleted = normaliseInkTombstones(data.deletedInkRecords), deletedIds = new Set(deleted.map(t => t.id));
  CONSUMABLE_ITEMS.forEach(({ key }) => {
    const target = key === 'maintenanceBox' ? out.maintenanceBox : out.ink[key];
    const records = (data.inkRecords || []).filter(r => r && r.machineId === m.id && r.item === key && !deletedIds.has(r.id));
    if (!records.length) {
      const permanentlyDeleted = deleted.some(t => t.machineId === m.id && t.item === key);
      if (permanentlyDeleted) {
        target.date = ''; target.quantity = ''; target.history = [];
        return;
      }
      const legacy = legacyRows.find(x => x.key === key);
      target.date = legacy.date; target.quantity = legacy.quantity; target.history = legacy.history;
      return;
    }
    const last = records[records.length - 1], current = last && !last.deleted ? consumableRecord(last) : { date: '', quantity: '' };
    target.date = current.date; target.quantity = current.quantity;
    target.history = records.filter(r => !r.deleted && hasConsumableValue(r)).map(consumableRecord);
  });
  m.consumables = out;
}
function contentInkRecords(content) {
  const tmp = {
    machines: Array.isArray(content.machines) ? content.machines : [],
    inkRecords: normaliseInkRecords(content.inkRecords),
    deletedInkRecords: normaliseInkTombstones(content.deletedInkRecords),
  };
  tmp.machines.forEach(m => ensureInkRecordsForMachine(tmp, m));
  const gone = new Set(tmp.deletedInkRecords.map(t => t.id));
  return tmp.inkRecords.filter(r => !gone.has(r.id));
}
function mergeInkRecords(data, incoming = [], deleted = []) {
  mergeInkTombstones(data, deleted);
  const known = new Set(data.machines.map(m => String(m.id))), pending = data.pending || {};
  const gone = new Set((data.deletedInkRecords || []).map(t => t.id));
  const byId = new Map(normaliseInkRecords(data.inkRecords).filter(r => !gone.has(r.id)).map(r => [r.id, r]));
  let added = 0, updated = 0, ignored = 0;
  normaliseInkRecords(incoming).forEach(r => {
    if (gone.has(r.id) || !known.has(r.machineId) || pending[r.machineId]) { ignored++; return; }
    const old = byId.get(r.id);
    if (!old) { byId.set(r.id, r); added++; return; }
    const oldAt = String(old.savedAt || ''), newAt = String(r.savedAt || '');
    if ((oldAt && (!newAt || newAt < oldAt)) || JSON.stringify(old) === JSON.stringify(r)) { ignored++; return; }
    byId.set(r.id, r); updated++;
  });
  data.inkRecords = [...byId.values()].filter(r => !gone.has(r.id));
  return { added, updated, ignored };
}
function addInkRecord(data, machine, key, values = {}) {
  const stored = data.machines.find(m => m.id === machine.id);
  if (!stored) throw new Error('Unknown machine primary ID.');
  machine = stored;
  if (!CONSUMABLE_ITEMS.some(x => x.key === key)) throw new Error('Unknown consumable.');
  ensureInkRecordsForMachine(data, machine);
  const record = normaliseInkRecord({ id: values.id || newInkRecordId(), machineId: machine.id, item: key, date: values.date, quantity: values.quantity, savedAt: values.savedAt || new Date().toISOString(), deleted: false, ...(values.standardCap ? { standardCap: true } : {}) });
  if (!record) throw new Error('Invalid ink record.');
  if ((data.deletedInkRecords || []).some(t => String(t.id) === record.id)) throw new Error('Ink record ID is permanently deleted.');
  if (data.inkRecords.some(x => x.id === record.id)) throw new Error('Ink record ID already exists.');
  data.inkRecords.push(record);
  rebuildMachineConsumables(data, machine);
  return record;
}
function updateInkRecord(data, machine, id, values = {}) {
  const stored = data.machines.find(m => m.id === machine.id);
  if (!stored) throw new Error('Unknown machine primary ID.');
  ensureInkRecordsForMachine(data, stored);
  const index = (data.inkRecords || []).findIndex(r => r && String(r.id) === String(id) && String(r.machineId) === String(stored.id));
  if (index < 0) throw new Error('Ink record not found.');
  const old = data.inkRecords[index];
  const record = normaliseInkRecord({
    ...old,
    date: values.date !== undefined ? values.date : old.date,
    quantity: values.quantity !== undefined ? values.quantity : old.quantity,
    standardCap: values.standardCap !== undefined ? values.standardCap : old.standardCap,
    savedAt: values.savedAt || new Date().toISOString(),
  });
  if (!record) throw new Error('Invalid ink record.');
  if ((data.deletedInkRecords || []).some(t => String(t.id) === String(id))) throw new Error('Ink record is permanently deleted.');
  data.inkRecords[index] = record;
  rebuildMachineConsumables(data, stored);
  return record;
}
function deleteInkRecord(data, machine, id, values = {}) {
  const stored = data.machines.find(m => m.id === machine.id);
  if (!stored) throw new Error('Unknown machine primary ID.');
  ensureInkRecordsForMachine(data, stored);
  const index = (data.inkRecords || []).findIndex(r => r && String(r.id) === String(id) && String(r.machineId) === String(stored.id));
  if (index < 0) throw new Error('Ink record not found.');
  const [record] = data.inkRecords.splice(index, 1);
  mergeInkTombstones(data, [{ id: record.id, machineId: record.machineId, item: record.item, date: record.date, quantity: record.quantity, at: values.at || new Date().toISOString() }]);
  // Keep the embedded fallback in step with the remaining linked records. This
  // matters when the last record for an item is permanently deleted.
  stored.consumables = stored.consumables || emptyConsumables();
  const remaining = data.inkRecords.filter(r => r && r.machineId === stored.id && r.item === record.item);
  const active = remaining.filter(r => !r.deleted && hasConsumableValue(r));
  const last = remaining[remaining.length - 1];
  const current = last && !last.deleted ? consumableRecord(last) : { date: '', quantity: '' };
  const target = record.item === 'maintenanceBox' ? stored.consumables.maintenanceBox : stored.consumables.ink[record.item];
  target.date = current.date; target.quantity = current.quantity; target.history = active.map(consumableRecord);
  rebuildMachineConsumables(data, stored);
  return record;
}
function syncInkRecords(data, machine, previous) {
  if (!Array.isArray(data.inkRecords)) data.inkRecords = [];
  ensureInkRecordsForMachine(data, previous || machine);
  if (!previous) data.inkRecords.forEach(r => { if (r.machineId === machine.id && !r.savedAt) r.savedAt = new Date().toISOString(); });
  const before = previous ? consumableRows(previous) : [];
  consumableRows(machine).forEach((row, i) => {
    if (previous && sameConsumable(before[i], row)) return;
    if (!previous) return; // ensure() already created the records for a new machine
    const records = data.inkRecords.filter(r => r.machineId === machine.id && r.item === row.key), last = records[records.length - 1];
    if (last) {
      last.date = row.date; last.quantity = row.quantity; last.deleted = !hasConsumableValue(row); last.savedAt = new Date().toISOString();
    } else if (hasConsumableValue(row)) {
      data.inkRecords.push(normaliseInkRecord({ id: newInkRecordId(), machineId: machine.id, item: row.key, date: row.date, quantity: row.quantity, savedAt: new Date().toISOString(), deleted: false }));
    }
  });
  rebuildMachineConsumables(data, machine);
  return machine;
}

// ---------- Visit record ----------
/* The 6 original tasks plus the ARK IT GLOBAL job-list items that were not already covered
   (exterior cleaning, roller condition, print quality and ink/maintenance-box levels were duplicates). */
const TASKS = [
  ['exterior', 'Clean The Printer'],
  ['paper', 'Inspect Paper Feed Path And Rollers'],
  ['quality', 'Check Print Quality With A Test Page'],
  ['headclean', 'Print Head Cleaning (If Quality Out)'],
  ['alignment', 'Head Alignment (If Applicable)'],
  ['supplies', 'Review Consumables And Maintenance Alerts'],
  ['noises', 'Check For Any Unusual Noises'],
  ['firmware', 'Update Printer Firmware'],
  ['operation', 'Confirm Device Operation And Report Faults'],
  ['feedback', 'Get Feedback From End User (EU)'],
  ['cssticker', 'Check CS Sticker Info'],
];
const TASK_RESULT = { done: 'Done', na: 'N/A', issue: 'Issue Found' };
const RESULTS = { ok: 'Completed - Serviceable', follow: 'Completed - Follow-Up Required', unable: 'Unable To Complete' };
/* "Unable To Complete" is a visit, but the PM itself is still outstanding. */
const isDone = j => j.status === 'done' && j.report.result !== 'unable';

/* Dashboard totals must use the date the work was actually completed. A planned job can be done early,
   and an extra visit can be completed without a planned slot. Include both kinds of job in the year's
   denominator so the percentage never counts the same job twice or exceeds 100%. */
function yearProgress(data, year) {
  const known = new Set(data.machines.map(m => m.id));
  const jobs = data.jobs.filter(j => known.has(j.machineId) && j.status !== 'skipped');
  const planned = jobs.filter(j => !j.extra && +j.date.slice(0, 4) === year);
  const completed = jobs.filter(j => isDone(j) && +String(j.doneOn || '').slice(0, 4) === year);
  const included = new Map();
  planned.forEach(j => included.set(j.id, j));
  completed.forEach(j => included.set(j.id, j));
  return { done: completed.length, total: included.size, pct: included.size ? Math.round(completed.length / included.size * 100) : 0 };
}

/* Version 1 used a 19-point checklist. Fold it into the six tasks; the original answers stay in report.checks. */
const V1 = { exterior: ['outside'], scanner: ['glass', 'adf', 'copy'], paper: ['jam', 'rollers', 'counter', 'cassette', 'duplex'], quality: ['nozzle', 'align'],
  supplies: ['ink', 'box'], operation: ['ask', 'errors', 'firmware', 'network', 'password', 'demo'] };
function migrate(data) {
  data.drafts = data.drafts || {}; data.pending = data.pending || {}; data.tombstones = data.tombstones || [];
  data.machines = Array.isArray(data.machines) ? data.machines : [];
  data.inkRecords = Array.isArray(data.inkRecords) ? data.inkRecords : [];
  data.deletedInkRecords = normaliseInkTombstones(data.deletedInkRecords);
  if (data.version < 2) {
    (data.jobs || []).forEach(j => {
      const r = j.report; if (!r) return;
      const tasks = {};
      for (const t in V1) { const c = V1[t].map(k => (r.checks || {})[k]).filter(Boolean); if (c.length) tasks[t] = c.includes('problem') ? 'issue' : c.every(x => x === 'na') ? 'na' : 'done'; }
      const out = { ...r, tasks, notes: r.remarks || '', result: Object.values(tasks).includes('issue') ? 'follow' : 'ok' };
      delete out.remarks; delete out.doneOn;
      if (j.status === 'done') j.report = out;
      else { data.drafts[j.machineId] = { ...out, result: '' }; delete j.report; }
    });
  }
  // Version 3 adds the linked ink-record collection and migrates embedded history once.
  data.machines.forEach(m => ensureInkRecordsForMachine(data, m));
  data.machines.forEach(m => rebuildMachineConsumables(data, m));
  pruneInkRecords(data);
  data.version = 3;
  return data;
}

/* Save a visit. It completes the chosen planned PM, or the nearest one due; otherwise it is kept as an extra visit. */
function recordVisit(data, { machineId, jobId, doneOn, report, stamp }) {
  const m = data.machines.find(x => x.id === machineId);
  let j = data.jobs.find(x => x.id === jobId && x.machineId === machineId && x.status !== 'skipped');
  if (j && j.extra) { Object.assign(j, { date: doneOn, doneOn, report }); return j; }
  if (j && j.status === 'done') { j.status = 'open'; delete j.doneOn; delete j.report; }
  if (!j) j = data.jobs.filter(x => x.machineId === machineId && x.status === 'open' && monthIdx(x.date) - monthIdx(doneOn) <= Math.floor(intervalOf(m, data.settings) / 2)).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!j || report.result === 'unable') { j = { id: `${machineId}@visit-${stamp}`, machineId, slot: doneOn.slice(0, 7), date: doneOn, extra: true }; data.jobs.push(j); }
  Object.assign(j, { status: 'done', doneOn, report });
  delete data.drafts[machineId];
  data.jobs.sort((a, b) => a.date.localeCompare(b.date));
  return j;
}

// ---------- Areas ----------
// Places are listed in driving order so neighbouring sites land on the same day.
// trip: outstation, keep the days together inside one working week. dayPerState: long drive between states, never mix them in a day.
const AREAS = [
  { name: 'Selangor', places: ['Selangor', 'PJ', 'Petaling Jaya', 'Damansara', 'Sungai Buloh', 'Puchong', 'Subang Jaya', 'Shah Alam', 'Kota Kemuning', 'Setia Alam', 'Klang', 'Seri Kembangan', 'Balakong', 'Kajang', 'KSSA', 'Suria Harmoni', 'Gombak', 'Cyberjaya', 'Sepang', 'Rawang', 'Bangi', 'Semenyih', 'Banting', 'Tanjung Sepat'] },
  { name: 'Kuala Lumpur', places: ['Kuala Lumpur', 'KL', 'Bangsar', 'Kuchai', 'Residensi Pitta', 'Cheras', 'Pandan Indah', 'Segambut', 'Kepong', 'Sentul', 'Setapak', 'Wangsa Maju', 'Titiwangsa'] },
  { name: 'Putrajaya', places: ['Putrajaya'] },
  { name: 'Negeri Sembilan', trip: true, places: ['Negeri Sembilan', 'N9', 'Seremban', 'Port Dickson', 'Nilai', 'Bahau', 'Jelebu', 'Kuala Pilah'] },
  { name: 'Melaka', trip: true, places: ['Melaka', 'Alor Gajah', 'Batu Berendam', 'Bukit Piatu', 'Jasin', 'Masjid Tanah', 'Merlimau', 'Ayer Keroh', 'Banda Hilir'] },
  { name: 'Johor', trip: true, places: ['Johor', 'JB', 'Johor Bahru', 'Tebrau', 'Skudai', 'Kulai', 'Pasir Gudang', 'Iskandar Puteri', 'Batu Pahat', 'Muar', 'Kluang', 'Segamat', 'Pontian', 'Yong Peng'] },
  { name: 'Pahang', trip: true, places: ['Pahang', 'Kuantan', 'Temerloh', 'Bentong', 'Raub', 'Cameron', 'Cameron Highlands', 'Pekan', 'Jerantut', 'Maran', 'Gambang', 'Kuala Lipis'] },
  { name: 'Perak', trip: true, places: ['Perak', 'Ipoh', 'Lumut', 'Sitiawan', 'Manjung', 'Teluk Intan', 'Taiping', 'Kuala Kangsar', 'Kampar', 'Tapah', 'Bagan Serai', 'Sungai Siput'] },
  { name: 'Penang', trip: true, places: ['Penang', 'Pulau Pinang', 'Georgetown', 'Bayan Lepas', 'Bukit Mertajam', 'Butterworth', 'Seberang Perai', 'Seberang Jaya', 'Nibong Tebal', 'Balik Pulau', 'Bukit Tambun'] },
  { name: 'Kedah', trip: true, places: ['Kedah', 'Alor Setar', 'Sungai Petani', 'Kulim', 'Langkawi', 'Jitra', 'Bedong', 'Gurun', 'Pendang', 'Baling'] },
  { name: 'Perlis', trip: true, places: ['Perlis', 'Kangar', 'Arau', 'Kuala Perlis'] },
  { name: 'Kelantan', trip: true, places: ['Kelantan', 'Kota Bharu', 'Pasir Mas', 'Tanah Merah', 'Kuala Krai', 'Gua Musang', 'Bachok', 'Tumpat', 'Wakaf Bharu', 'Pasir Puteh'] },
  { name: 'Terengganu', trip: true, places: ['Terengganu', 'Kuala Terengganu', 'Kemaman', 'Dungun', 'Marang', 'Besut', 'Jerteh', 'Kuala Berang', 'Hulu Terengganu'] },
  { name: 'Sabah', trip: true, dayPerState: true, places: ['Sabah', 'Kota Kinabalu', 'Penampang', 'Tuaran', 'Ranau', 'Keningau', 'Beaufort', 'Sandakan', 'Lahad Datu', 'Tawau', 'Kudat', 'Semporna', 'Kota Belud', 'Pappar'] },
  { name: 'Sarawak', trip: true, dayPerState: true, places: ['Sarawak', 'Kuching', 'Kota Samarahan', 'Sri Aman', 'Sibu', 'Mukah', 'Bintulu', 'Miri', 'Limbang', 'Lawas', 'Kapit', 'Serian', 'Betong'] },
  { name: 'Labuan', trip: true, places: ['Labuan', 'Wilayah Persekutuan Labuan'] },
];
const REGION_AREA = {
  'selangor': 'Selangor', 'shah alam': 'Selangor', 'kuala lumpur': 'Kuala Lumpur', 'kl': 'Kuala Lumpur',
  'cheras': 'Kuala Lumpur', 'putrajaya': 'Putrajaya', 'negeri sembilan': 'Negeri Sembilan', 'n9': 'Negeri Sembilan',
  'melaka': 'Melaka', 'johor': 'Johor', 'pahang': 'Pahang', 'perak': 'Perak', 'penang': 'Penang', 'pulau pinang': 'Penang',
  'kedah': 'Kedah', 'perlis': 'Perlis', 'kelantan': 'Kelantan', 'terengganu': 'Terengganu', 'sabah': 'Sabah',
  'sarawak': 'Sarawak', 'labuan': 'Labuan',
};
const REGION_STATE = { 'cheras': 'KL', 'kuala lumpur': 'KL', 'kl': 'KL', 'putrajaya': 'KL', 'shah alam': 'Selangor', 'negeri sembilan': 'N9', 'n9': 'N9' };
const PLACE = {};
AREAS.forEach((a, ai) => a.places.forEach((p, pi) => { PLACE[p.toLowerCase()] = { area: a.name, order: ai * 100 + pi }; }));
const stateOf = region => REGION_STATE[(region || '').toLowerCase()] || region || '';

/* A location is either a place (Puchong) or a department inside one building (Finance).
   Departments share a site, so their machines are serviced in one visit. */
function locate(region, location) {
  const p = PLACE[(location || '').toLowerCase()];
  if (p) return { area: p.area, site: location };
  return { area: REGION_AREA[(region || '').toLowerCase()] || region || 'Other', site: region || location || '' };
}
const placeOrder = site => (PLACE[(site || '').toLowerCase()] || { order: 9999 }).order;
const siteKey = m => m.customer + ' · ' + m.site;

// ---------- Holidays ----------
const H = (d, name, states) => ({ d, name, states });
const YEARLY = [
  H('01-01', "New Year's Day", ['KL','Selangor','Melaka','N9','Pahang','Perak','Penang']), H('02-01', 'Federal Territory Day', ['KL']),
  H('05-01', 'Labour Day'), H('08-31', 'National Day'), H('09-16', 'Malaysia Day'), H('12-25', 'Christmas Day'),
];
const MOVING = {
  2027: [
    H('01-06', 'Israk and Mikraj', ['N9']), H('01-14', 'Birthday of the Yang di-Pertuan Besar', ['N9']),
    H('01-22', 'Thaipusam', ['KL','Selangor','Johor','N9','Perak','Penang']),
    H('02-06', 'Chinese New Year'), H('02-07', 'Chinese New Year'),
    H('02-08', 'Chinese New Year holiday / first day of Ramadan'), H('02-09', 'Chinese New Year replacement', ['Johor']),
    H('02-24', 'Nuzul Al-Quran', ['KL','Selangor','Pahang','Perak','Penang']),
    H('03-10', 'Hari Raya Aidilfitri'), H('03-11', 'Hari Raya Aidilfitri'), H('03-12', 'Hari Raya Aidilfitri', ['Melaka']),
    H('03-23', "Sultan of Johor's Birthday", ['Johor']), H('05-17', 'Hari Raya Haji'), H('05-20', 'Wesak Day'),
    H('06-07', "Agong's Birthday"), H('06-08', 'Awal Muharram replacement'),
    H('07-07', 'George Town World Heritage Day', ['Penang']), H('07-12', 'Hari Hol replacement', ['Johor']),
    H('07-30', "Sultan of Pahang's Birthday", ['Pahang']), H('08-16', 'Maulidur Rasul replacement'),
    H('08-24', "Governor of Melaka's Birthday", ['Melaka']), H('10-28', 'Deepavali'), H('11-05', "Sultan of Perak's Birthday", ['Perak']),
  ],
};
const hasHolidays = year => !!MOVING[year];
/* Reason a date is not a working day in a state, or '' if it is. */
function dayOff(iso, state, extra) {
  const w = dow(iso);
  if (w === 0 || w === 6) return w ? 'Saturday' : 'Sunday';
  const md = iso.slice(5);
  const h = [...YEARLY, ...(MOVING[iso.slice(0, 4)] || [])].find(x => x.d === md && (!x.states || x.states.includes(state)));
  if (h) return h.name;
  return (extra || []).includes(iso) ? 'Day off (Settings)' : '';
}

// ---------- CSV import ----------
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  const sep = (text.split(/\r?\n/)[0].match(/;/g) || []).length > (text.split(/\r?\n/)[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f.replace(/\r$/, '')); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}
const DATE_RE = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/;
/* The database mixes month/day/year with a few day/month/year cells. The column's majority decides
   the order; a value that is impossible in that order is read the other way round. */
function dateOrder(values) {
  let d = 0, m = 0;
  values.forEach(v => { const x = DATE_RE.exec(v || ''); if (x) { if (+x[1] > 12) d++; if (+x[2] > 12) m++; } });
  return d > m ? 'dmy' : 'mdy';
}
function parseDate(v, order) {
  let x = /(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); if (x) return x[0];
  x = DATE_RE.exec(v || ''); if (!x) return '';
  let [a, b] = order === 'dmy' ? [+x[2], +x[1]] : [+x[1], +x[2]];
  if (a > 12) [a, b] = [b, a];
  const iso = `${x[3]}-${pad(a)}-${pad(b)}`;
  return a >= 1 && a <= 12 && b >= 1 && b <= new Date(Date.UTC(+x[3], a, 0)).getUTCDate() ? iso : '';
}
function parsePageLimit(v) { const x = /([\d.,]+)\s*mil/i.exec(v || ''); return x ? Math.round(parseFloat(x[1].replace(',', '.')) * 1e6) : 0; }
const consumableQuantity = v => {
  if (v == null || String(v).trim() === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n : String(v).trim();
};
/* Add a replacement even when its date and quantity match the previous entry. */
function addConsumableReplacement(consumables, key, values = {}) {
  if (!CONSUMABLE_ITEMS.some(x => x.key === key)) throw new Error('Unknown consumable.');
  const out = copyConsumables(consumables), target = key === 'maintenanceBox' ? out.maintenanceBox : out.ink[key];
  const rawDate = values.date, record = { date: String(rawDate && rawDate.d ? rawDate.d : rawDate || '').trim(), quantity: consumableQuantity(values.quantity) };
  target.date = record.date; target.quantity = record.quantity;
  target.history = [...consumableHistory(consumableItem(consumables, key)), record];
  return out;
}
/* Form and workbook values use the same flat keys: blackDate, blackQuantity, etc.
   With a previous value, editing corrects the current record without discarding older history. */
function consumablesFromValues(values = {}, previous) {
  const out = copyConsumables(previous);
  CONSUMABLE_ITEMS.forEach(({ key }) => {
    const target = key === 'maintenanceBox' ? out.maintenanceBox : out.ink[key];
    const before = consumableItem(previous, key), old = consumableRecord(before), records = consumableHistory(before);
    const rawDate = values[key + 'Date'];
    const next = { date: String(rawDate && rawDate.d ? rawDate.d : rawDate || '').trim(), quantity: consumableQuantity(values[key + 'Quantity']) };
    target.date = next.date; target.quantity = next.quantity;
    if (!previous) target.history = hasConsumableValue(next) ? [next] : [];
    else if (sameConsumable(old, next)) target.history = records;
    else if (hasConsumableValue(old)) {
      // A correction changes the current record; Add Replacement is the explicit append action.
      if (hasConsumableValue(next)) records[records.length - 1] = next;
      else records.pop();
      target.history = records;
    } else {
      if (hasConsumableValue(next)) records.push(next);
      target.history = records;
    }
  });
  return out;
}
function consumablesFromRow(r, at, col, orders) {
  const values = {}; let any = false;
  CONSUMABLE_ITEMS.forEach(({ key }) => {
    const dateCol = col[key + 'Date'], quantityCol = col[key + 'Quantity'];
    if (dateCol >= 0 || quantityCol >= 0) any = true;
    const raw = dateCol >= 0 ? at(r, key + 'Date') : '';
    const rawDate = raw && raw.d ? raw.d : raw;
    values[key + 'Date'] = rawDate ? parseDate(rawDate, orders[key]) : '';
    values[key + 'Quantity'] = quantityCol >= 0 ? at(r, key + 'Quantity') : '';
  });
  return any ? consumablesFromValues(values) : null;
}
function parseContacts(raw) {
  const out = []; let last = 0; const re = /0\d[\d\- ]{6,11}\d/g; let x;
  while ((x = re.exec(raw || ''))) {
    const name = raw.slice(last, x.index).replace(/^[\s\/|,]+/, '').replace(/(\s*[|,]|\s+l)\s*$/, '').trim();
    out.push({ name, phone: x[0].replace(/\D/g, '') }); last = x.index + x[0].length;
  }
  return out;
}
/* This app's own Excel export keeps names and numbers in separate columns. */
function withPhones(names, phones) {
  if (!phones) return names;
  const n = names.split(' / '); return phones.split(' / ').map((p, i) => `${n[i] || ''} | ${/^[1-9]\d{7,9}$/.test(p) ? '0' + p : p}`).join(' / ');
}
const HEADERS = {
  no: /^no\.?$/i, customer: /end user|customer|company/i, region: /region|state/i, location: /location|dept|department/i, model: /model/i,
  serial: /serial/i, start: /start/i, expiry: /expir|end date|until/i, contact: /pic|contact|phone/i, phone: /phone/i, limit: /page limit/i, salesPerson: /^sales\s*person$/i,
};
CONSUMABLE_ITEMS.forEach(({ key, label }) => {
  HEADERS[key + 'Date'] = new RegExp('^' + label + '\\s+date$', 'i');
  HEADERS[key + 'Quantity'] = new RegExp('^' + label + '\\s+quantity$', 'i');
});
const machinesFromCSV = text => machinesFromRows(parseCSV(text));
/* A workbook can have several sheets. Use the one with the most database columns, then the most machines. */
function machinesFromSheets(sheets) {
  let best, error;
  sheets.forEach(rows => { try { const r = machinesFromRows(rows); if (!best || r.columns > best.columns || (r.columns === best.columns && r.machines.length > best.machines.length)) best = r; } catch (x) { error = error || x; } });
  if (!best) throw error || new Error('This file has no data.');
  return best;
}
function machinesFromRows(rows) {
  const h = rows.findIndex(r => r.some(c => HEADERS.serial.test(c)));
  if (h < 0) throw new Error('No "Serial Number" Column Found. Keep The Header Row From Your Database.');
  const col = {};
  for (const k in HEADERS) col[k] = rows[h].findIndex(c => HEADERS[k].test(c.replace(/\s+/g, ' ')));
  if (col.phone === col.contact) col.phone = -1;
  const missing = ['customer', 'model'].filter(k => col[k] < 0);
  if (missing.length) throw new Error('Missing column: ' + missing.map(k => k === 'customer' ? 'End User' : 'Model').join(', '));
  const body = rows.slice(h + 1), at = (r, k) => (col[k] < 0 ? '' : r[col[k]] ?? '');
  const so = dateOrder(body.map(r => at(r, 'start'))), eo = dateOrder(body.map(r => at(r, 'expiry')));
  const consumableOrders = {};
  CONSUMABLE_ITEMS.forEach(({ key }) => { consumableOrders[key] = dateOrder(body.map(r => at(r, key + 'Date'))); });
  const seen = new Set(), machines = [], skipped = [];
  body.forEach((r, i) => {
    const serial = at(r, 'serial').toUpperCase().replace(/\s/g, '');
    if (!serial || !at(r, 'customer') || seen.has(serial)) { skipped.push({ row: h + i + 2, why: serial ? (seen.has(serial) ? 'Serial Number Repeated' : 'No Customer') : 'No Serial Number' }); return; }
    seen.add(serial);
    const region = at(r, 'region'), location = at(r, 'location');
    const consumables = consumablesFromRow(r, at, col, consumableOrders);
    machines.push({ id: serial, no: at(r, 'no'), customer: at(r, 'customer'), region, location, ...locate(region, location),
      model: at(r, 'model').toUpperCase(), serial, start: parseDate(at(r, 'start'), so), expiry: parseDate(at(r, 'expiry'), eo),
      pageLimit: parsePageLimit(at(r, 'expiry')) || +at(r, 'limit') || 0, contact: withPhones(at(r, 'contact'), at(r, 'phone')), salesPerson: at(r, 'salesPerson'),
      ...(consumables ? { consumables } : {}) });
  });
  return { machines, skipped, columns: Object.values(col).filter(i => i >= 0).length };
}

// ---------- Warranty ----------
function warranty(m, now) {
  if (!m.expiry) return { key: 'unknown', label: 'No Date' };
  const left = daysBetween(now, m.expiry);
  if (left < 0) return { key: 'expired', label: 'Expired', left };
  return left <= 90 ? { key: 'soon', label: `${left} Day${left === 1 ? '' : 's'} Left`, left } : { key: 'active', label: 'Active', left };
}
const missingInfo = m => [!m.start && 'Warranty Start', !m.expiry && 'Warranty End', !parseContacts(m.contact).length && 'Contact Number'].filter(Boolean);

// ---------- Planning ----------
const defaultSettings = () => ({ intervals: {}, areaMonth: {}, perDay: 8, visitsPerDay: 3, planStart: '', company: '', technicians: [], daysOff: [], logo: '', syncKey: '' });
const intervalOf = (m, s) => +m.interval || +s.intervals[m.model] || modelInfo(m.model).interval;

/* Give each area without a month (0-5 = Jan-Jun) the month that keeps the busiest month as light as possible. */
function assignAreaMonths(machines, s) {
  const by = {}; machines.forEach(m => (by[m.area] = by[m.area] || []).push(m));
  const load = Array(12).fill(0);
  const cells = (ms, p) => { const l = Array(12).fill(0); ms.forEach(m => { const k = intervalOf(m, s); for (let i = 0; i < 12; i++) if (((i - p) % k + k) % k === 0) l[i]++; }); return l; };
  const add = (a, p) => cells(by[a], p).forEach((n, i) => { load[i] += n; });
  Object.keys(by).filter(a => s.areaMonth[a] != null).forEach(a => add(a, +s.areaMonth[a]));
  Object.keys(by).filter(a => s.areaMonth[a] == null).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b)).forEach(a => {
    let best = 0, score = Infinity;
    for (let p = 0; p < 6; p++) { const v = cells(by[a], p).reduce((t, n, i) => t + (n + load[i]) ** 2, 0); if (v < score) { score = v; best = p; } }
    s.areaMonth[a] = best; add(a, best);
  });
}

/* Build or extend the 12-month plan.
   keepOpen: leave every existing date alone and only add what is missing.
   Otherwise future dates are rebuilt; finished, overdue and hand-moved jobs always stay. */
function plan(data, now, { keepOpen = false } = {}) {
  const s = data.settings;
  if (!s.planStart) s.planStart = monthKey(monthIdx(now) + 1) + '-01';
  const from = s.planStart > addDays(now, 1) ? s.planStart : addDays(now, 1);
  const active = data.machines.filter(m => !m.retired);
  const ids = new Set(active.map(m => m.id));
  assignAreaMonths(active, s);
  const jobs = data.jobs.filter(j => j.status !== 'open' || (ids.has(j.machineId) && (keepOpen || j.pinned || j.date <= now)));
  const byMachine = {}; jobs.filter(j => j.status !== 'done' || isDone(j)).forEach(j => (byMachine[j.machineId] = byMachine[j.machineId] || []).push(j));
  const first = monthIdx(from), last = Math.max(monthIdx(s.planStart), monthIdx(now)) + 11;

  for (let mi = first; mi <= last; mi++) {
    const due = active.filter(m => {
      const k = intervalOf(m, s), p = +s.areaMonth[m.area];
      if ((((mi - p) % k) + k) % k !== 0) return false;
      return !(byMachine[m.id] || []).some(j => Math.abs(monthIdx(j.slot + '-01') - mi) < Math.max(1, k / 2));
    });
    if (!due.length) continue;
    const newJob = (m, date) => { const j = { id: `${m.id}@${monthKey(mi)}`, machineId: m.id, slot: monthKey(mi), date, status: 'open' }; jobs.push(j); };
    // Join a visit already booked at the same site this month.
    const booked = {};
    jobs.filter(j => j.slot === monthKey(mi) && j.status === 'open' && j.date > now).forEach(j => { const m = active.find(x => x.id === j.machineId); if (m) booked[siteKey(m)] = j.date; });
    const rest = due.filter(m => { const d = booked[siteKey(m)]; if (d) newJob(m, d); return !d; });

    // Fill days area by area, neighbours together.
    const areas = [...new Set(rest.map(m => m.area))].sort((a, b) => placeOrder((AREAS.find(x => x.name === a) || { places: [''] }).places[0]) - placeOrder((AREAS.find(x => x.name === b) || { places: [''] }).places[0]));
    const blocks = areas.map(a => {
      const def = AREAS.find(x => x.name === a) || {};
      const sites = {}; rest.filter(m => m.area === a).forEach(m => (sites[siteKey(m)] = sites[siteKey(m)] || []).push(m));
      const days = []; let cur = null;
      Object.values(sites).sort((x, y) => placeOrder(x[0].site) - placeOrder(y[0].site) || x[0].customer.localeCompare(y[0].customer)).forEach(ms => {
        for (let i = 0; i < ms.length; i += s.perDay) {
          const part = ms.slice(i, i + s.perDay);
          if (!cur || cur.n + part.length > s.perDay || cur.visits >= s.visitsPerDay || (def.dayPerState && cur.ms[0].region !== part[0].region)) { cur = { n: 0, visits: 0, ms: [] }; days.push(cur); }
          cur.ms.push(...part); cur.n += part.length; cur.visits++;
        }
      });
      return Object.assign(days, { trip: !!def.trip });
    });
    const work = []; for (let d = monthKey(mi) + '-01'; monthIdx(d) === mi; d = addDays(d, 1)) if (d >= from && !dayOff(d, '', s.daysOff)) work.push(d);
    if (!work.length) continue;
    const used = new Set(jobs.filter(j => j.status === 'open' && monthIdx(j.date) === mi).map(j => j.date));
    const total = blocks.reduce((t, b) => t + b.length, 0), gap = Math.max(0, Math.floor((work.length - total) / (blocks.length + 1)));
    let w = 0;
    blocks.forEach(days => {
      w += gap;
      const freeFor = day => { const states = [...new Set(day.ms.map(m => stateOf(m.region)))]; return d => states.every(st => !dayOff(d, st, s.daysOff)); };
      if (days.trip) {
        const fits = i => days.every((day, n) => work[i + n] === addDays(work[i], n) && freeFor(day)(work[i + n]) && !used.has(work[i + n]));
        const starts = work.map((_, i) => i).filter(fits);
        if (starts.length) w = starts.find(i => i >= w) ?? starts[starts.length - 1];
      }
      days.forEach(day => {
        const free = freeFor(day);
        let k = w; while (k < work.length && !(free(work[k]) && !used.has(work[k]))) k++;
        if (k >= work.length) { k = work.findIndex(d => free(d) && !used.has(d)); if (k < 0) k = Math.max(0, work.findIndex(free)); } else w = k + 1;
        used.add(work[k]); day.ms.forEach(m => newJob(m, work[k]));
      });
    });
  }
  data.jobs = jobs.sort((a, b) => a.date.localeCompare(b.date));
  return data;
}

/* Add or update machines by serial number. PM history is kept. */
function mergeMachines(data, incoming) {
  let added = 0, updated = 0;
  incoming.forEach(m => {
    const i = data.machines.findIndex(x => x.id === m.id);
    if (i < 0) { data.machines.push(m); added++; } else { data.machines[i] = { ...data.machines[i], ...m, interval: 'interval' in m ? m.interval : data.machines[i].interval }; updated++; }
  });
  return { added, updated };
}
/* The part of the data that belongs in the shared database: machines, linked ink records,
   plan rules and Saved Visits. Planned (open) jobs are rebuilt on each device. */
const visitJobs = data => data.jobs.filter(j => j.status === 'done' || j.status === 'skipped');
function shared(data) {
  mergeInkTombstones(data, []);
  data.machines.forEach(m => ensureInkRecordsForMachine(data, m));
  pruneInkRecords(data);
  data.machines.forEach(m => rebuildMachineConsumables(data, m));
  const { intervals, areaMonth, perDay, visitsPerDay, planStart, daysOff, logo } = data.settings;
  const machines = JSON.parse(JSON.stringify(data.machines)), inkRecords = JSON.parse(JSON.stringify(data.inkRecords || [])), deletedInkRecords = JSON.parse(JSON.stringify(data.deletedInkRecords || []));
  return { machines, inkRecords, deletedInkRecords, settings: { intervals, areaMonth, perDay, visitsPerDay, planStart, daysOff, logo: logo || '' }, visits: visitJobs(data), deletedVisits: data.tombstones || [], syncKey: data.settings.syncKey || '' };
}
/* Merge Saved Visits from another device (or the shared database) into this one, by job id.
   The copy with the later savedAt wins. `deleted` lists visits undone/removed on the other device:
   a tombstone older than the visit it names does nothing, and keeps an older copy from coming back.
   Visits for machines this device does not have are ignored. Call plan() afterwards. */
function mergeVisits(data, incoming = [], deleted = []) {
  data.tombstones = data.tombstones || [];
  const gone = new Map(data.tombstones.map(t => [t.id, t.at]));
  (deleted || []).forEach(t => { if (t && t.id && (!gone.has(t.id) || t.at > gone.get(t.id))) gone.set(t.id, t.at); });
  data.tombstones = [...gone].map(([id, at]) => ({ id, at }));
  let added = 0, updated = 0, removed = 0, ignored = 0;
  const known = new Set(data.machines.map(m => m.id));
  const wins = (a, b) => !b || (a.savedAt || b.savedAt ? String(a.savedAt || '') >= String(b.savedAt || '') : JSON.stringify(a) !== JSON.stringify(b));
  (incoming || []).forEach(j => {
    const at = gone.get(j && j.id);
    if (!j || !j.id || !known.has(j.machineId) || (at && (!j.savedAt || at > j.savedAt))) { ignored++; return; }
    const i = data.jobs.findIndex(x => x.id === j.id);
    if (i < 0) { data.jobs.push(JSON.parse(JSON.stringify(j))); added++; }
    else if (wins(j, data.jobs[i])) { data.jobs[i] = JSON.parse(JSON.stringify(j)); updated++; }
  });
  for (const [id, at] of gone) {
    const i = data.jobs.findIndex(x => x.id === id);
    if (i >= 0 && (!data.jobs[i].savedAt || at >= data.jobs[i].savedAt)) { data.jobs.splice(i, 1); removed++; }
  }
  data.jobs.sort((a, b) => a.date.localeCompare(b.date));
  return { added, updated, removed, ignored };
}
const DB_FIELDS = ['no', 'customer', 'region', 'location', 'site', 'area', 'model', 'serial', 'start', 'expiry', 'pageLimit', 'contact', 'salesPerson', 'interval', 'retired', 'consumables'];
const recordValue = (v, k) => k === 'consumables'
  ? JSON.stringify(consumableRows({ consumables: v }).map(x => [x.date, x.quantity, x.history.map(r => [r.date, r.quantity])]))
  : String(v || '');
const sameRecord = (a, b) => DB_FIELDS.every(k => recordValue(a[k], k) === recordValue(b[k], k));
const inkSignature = (records, machineId) => JSON.stringify(normaliseInkRecords(records).filter(r => r.machineId === machineId).map(r => [r.id, r.item, r.date, r.quantity, r.deleted, !!r.standardCap, r.savedAt || '']).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
const inkTombstoneSignature = (records, machineId) => JSON.stringify(normaliseInkTombstones(records).filter(t => t.machineId === machineId).map(t => [t.id, t.item, t.at]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
/* data.pending lists records added ('new') or changed ('edit') here that the shared database does not have yet. */
function checkPending(data, content) {
  data.deletedInkRecords = normaliseInkTombstones(data.deletedInkRecords);
  data.machines.forEach(m => ensureInkRecordsForMachine(data, m));
  const remoteRecords = contentInkRecords(content), inDb = new Map((content.machines || []).map(m => [m.id, m])), was = data.pending || {}, hasRemoteCollection = Array.isArray(content.inkRecords), hasRemoteDeletions = Array.isArray(content.deletedInkRecords); data.pending = {};
  data.machines.forEach(m => {
    const r = inDb.get(m.id), hasLocalDeletions = data.deletedInkRecords.some(t => t.machineId === m.id);
    const needsCollection = (!hasRemoteCollection && (data.inkRecords.some(x => x.machineId === m.id) || hasLocalDeletions)) || (!hasRemoteDeletions && hasLocalDeletions);
    if (!r) data.pending[m.id] = 'new';
    else if (needsCollection || (was[m.id] && (!sameRecord(m, r) || inkSignature(data.inkRecords, m.id) !== inkSignature(remoteRecords, m.id) || inkTombstoneSignature(data.deletedInkRecords, m.id) !== inkTombstoneSignature(content.deletedInkRecords, m.id)))) data.pending[m.id] = 'edit';
  });
}
const nextNo = data => String(Math.max(0, ...data.machines.map(m => +m.no || 0)) + 1);
/* Load the shared database. A device that already has machines keeps its own plan rules, dates, visits and pending records. */
function useShared(data, content, now) {
  if (content.syncKey) data.settings.syncKey = content.syncKey;
  if (content.settings && content.settings.logo !== undefined) data.settings.logo = content.settings.logo;
  if (!data.machines.length) Object.assign(data.settings, content.settings);
  data.deletedInkRecords = normaliseInkTombstones(data.deletedInkRecords);
  mergeInkTombstones(data, content.deletedInkRecords || []);
  pruneInkRecords(data);
  const incomingRecords = contentInkRecords(content);
  data.machines.forEach(m => ensureInkRecordsForMachine(data, m));
  checkPending(data, content);
  content = { ...content, machines: content.machines || [], inkRecords: incomingRecords };
  const res = mergeMachines(data, content.machines.filter(m => !data.pending[m.id]).map(m => ({ interval: '', retired: false, ...m })));
  const ink = mergeInkRecords(data, incomingRecords);
  data.machines.forEach(m => { ensureInkRecordsForMachine(data, m); rebuildMachineConsumables(data, m); });
  const synced = mergeVisits(data, content.visits || [], content.deletedVisits || []);
  plan(data, now, { keepOpen: true });
  return { ...res, ...synced, inkRecordsAdded: ink.added, inkRecordsUpdated: ink.updated };
}
const emptyData = () => ({ version: 3, machines: [], inkRecords: [], deletedInkRecords: [], jobs: [], drafts: {}, pending: {}, tombstones: [], settings: defaultSettings() });

const api = { MONTHS, DAYS, addDays, daysBetween, dow, monthIdx, monthKey, monthLabel, fmtDate, fmtDay, today, MODELS, modelInfo, SALES_PERSONS, INK_COLOURS, CONSUMABLE_ITEMS, emptyConsumables, consumableRows, consumablesFromValues, addConsumableReplacement, addInkRecord, updateInkRecord, deleteInkRecord, ensureInkRecordsForMachine, syncInkRecords, mergeInkRecords, mergeInkTombstones, TASKS, TASK_RESULT, RESULTS, isDone, yearProgress, migrate, recordVisit, AREAS,
  stateOf, locate, siteKey, placeOrder, dayOff, hasHolidays, parseCSV, parseDate, dateOrder, parseContacts, machinesFromCSV, machinesFromSheets, warranty, missingInfo,
  defaultSettings, intervalOf, assignAreaMonths, plan, mergeMachines, shared, useShared, checkPending, nextNo, emptyData, visitJobs, mergeVisits };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PM = api;
})(typeof window !== 'undefined' ? window : globalThis);
