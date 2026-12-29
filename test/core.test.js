// Made-up customers only: this repository is public.
const test = require('node:test'), assert = require('node:assert');
const P = require('../src/core.js'), X = require('../src/xlsx.js');
const NOW = '2026-12-23';
const csv = `No,End User,Region,Location,Model,Serial Number,Warranty Start Date,Expired Date,PIC Contact Number
1,Kedai A,Selangor,Puchong,WF-C579R,S001,1/10/2025,1/10/2026,Ali | 0121112222 / Siti | 01133334444
2,Firma B,Kuala Lumpur,Admin,WF-M21000,S002,12/27/2024,27/12/2028 / 3 MIL Pages,Tan l 012-3334445
3,Firma B,Kuala Lumpur,Finance,WF-M5899,S003,12/27/2024,12/27/2025,
4,"Kilang C, JB",Johor,JB,AM-C4000,S004,,,Lim | 0125556666
5,Gudang D,Penang,Penang,EM-C800,S005,2/3/2026,2/2/2031,Raj | 0127778888
5,Gudang D,Penang,Penang,EM-C800,S005,2/3/2026,2/2/2031,Raj | 0127778888`;
const make = () => { const d = P.emptyData(); P.mergeMachines(d, P.machinesFromCSV(csv).machines); return P.plan(d, NOW); };

test('reads the database columns, mixed dates and page limits', () => {
  const { machines: m, skipped } = P.machinesFromCSV(csv);
  assert.equal(m.length, 5); assert.equal(skipped[0].why, 'Serial Number Repeated');
  assert.equal(m[0].expiry, '2026-01-10'); assert.equal(m[1].expiry, '2028-12-27'); assert.equal(m[1].pageLimit, 3e6);
  assert.equal(m[3].customer, 'Kilang C, JB');
  assert.deepEqual(P.parseContacts(m[0].contact), [{ name: 'Ali', phone: '0121112222' }, { name: 'Siti', phone: '01133334444' }]);
  assert.deepEqual(P.parseContacts(m[1].contact), [{ name: 'Tan', phone: '0123334445' }]);
  assert.equal(P.siteKey(m[1]), P.siteKey(m[2]), 'departments share one site');
});
test('consumable dates and quantities survive shared database and pending checks', () => {
  const values = {};
  P.CONSUMABLE_ITEMS.forEach((item, i) => {
    values[item.key + 'Date'] = `2026-01-${String(i + 1).padStart(2, '0')}`;
    values[item.key + 'Quantity'] = String(i * 10);
  });
  const consumables = P.consumablesFromValues(values);
  const rows = P.consumableRows({ consumables });
  assert.deepEqual(rows.map(x => x.key), ['black', 'cyan', 'magenta', 'yellow', 'maintenanceBox']);
  rows.forEach((x, i) => {
    assert.equal(x.date, `2026-01-${String(i + 1).padStart(2, '0')}`);
    assert.equal(x.quantity, i * 10, x.label);
  });
  assert.equal(rows[0].quantity, 0, 'zero is a real quantity');

  const d = make(), id = d.machines[0].id; d.machines[0].consumables = consumables; d.pending[id] = 'edit';
  const content = JSON.parse(JSON.stringify(P.shared(d)));
  const fresh = P.emptyData(); P.useShared(fresh, content, NOW);
  assert.deepEqual(fresh.machines[0].consumables, consumables);
  P.checkPending(d, content); assert.deepEqual(d.pending, {});
  d.pending[id] = 'edit'; content.machines[0].consumables.ink.cyan.quantity = 99;
  P.checkPending(d, content); assert.equal(d.pending[id], 'edit');
});
test('consumable replacements keep every record, including identical replacements', () => {
  let consumables = P.emptyConsumables();
  consumables = P.addConsumableReplacement(consumables, 'black', { date: '2026-01-10', quantity: '2' });
  consumables = P.addConsumableReplacement(consumables, 'black', { date: '2026-02-10', quantity: '2' });
  consumables = P.addConsumableReplacement(consumables, 'black', { date: '2026-02-10', quantity: '2' });
  consumables = P.addConsumableReplacement(consumables, 'cyan', { date: '2026-03-10', quantity: '1' });
  consumables = P.addConsumableReplacement(consumables, 'maintenanceBox', { date: '2026-04-10', quantity: '0' });
  const rows = P.consumableRows({ consumables });
  const black = rows.find(x => x.key === 'black');
  assert.deepEqual(black.history.map(x => [x.date, x.quantity]), [
    ['2026-01-10', 2], ['2026-02-10', 2], ['2026-02-10', 2],
  ]);
  assert.equal(black.date, '2026-02-10'); assert.equal(black.quantity, 2);
  assert.equal(rows.find(x => x.key === 'cyan').history.length, 1);
  assert.equal(rows.find(x => x.key === 'maintenanceBox').history[0].quantity, 0, 'zero quantity is retained');

  const values = Object.fromEntries(rows.flatMap(x => [[x.key + 'Date', x.date], [x.key + 'Quantity', x.quantity]]));
  values.blackDate = '2026-02-11'; values.blackQuantity = '3';
  const corrected = P.consumablesFromValues(values, consumables);
  const correctedBlack = P.consumableRows({ consumables: corrected }).find(x => x.key === 'black');
  assert.equal(correctedBlack.history.length, 3, 'a correction does not create a replacement');
  assert.deepEqual(correctedBlack.history.slice(0, 2), black.history.slice(0, 2));
  assert.deepEqual(correctedBlack.history[2], { date: '2026-02-11', quantity: 3 });
});
test('replacement history and sales person stay pending until shared', () => {
  const d = make(), id = d.machines[0].id;
  d.machines[0].consumables = P.addConsumableReplacement(undefined, 'black', { date: '2026-01-10', quantity: '2' });
  const beforeRepeat = JSON.parse(JSON.stringify(P.shared(d)));
  d.pending[id] = 'edit';
  d.machines[0].consumables = P.addConsumableReplacement(d.machines[0].consumables, 'black', { date: '2026-01-10', quantity: '2' });
  d.machines[0].salesPerson = 'Nazrul';
  P.checkPending(d, beforeRepeat);
  assert.equal(d.pending[id], 'edit', 'a repeated replacement is still a database change');
  const content = JSON.parse(JSON.stringify(P.shared(d)));
  const fresh = P.emptyData(); P.useShared(fresh, content, NOW);
  assert.equal(fresh.machines[0].consumables.ink.black.history.length, 2);
  assert.equal(fresh.machines[0].salesPerson, 'Nazrul');
  assert.deepEqual(P.SALES_PERSONS, ['Jimmy', 'Keen', 'Nazrul', 'Razef', 'TY', 'SE']);
});
test('linked ink records allow multiple dates per machine and survive shared sync', () => {
  const d = make(), m = d.machines[0], id = m.id;
  P.addInkRecord(d, m, 'black', { id: 'ink-1', date: '2026-01-10', quantity: '2' });
  P.addInkRecord(d, m, 'black', { id: 'ink-2', date: '2026-02-10', quantity: '3' });
  P.addInkRecord(d, m, 'black', { id: 'ink-3', date: '2026-02-10', quantity: '3' });
  P.addInkRecord(d, m, 'cyan', { id: 'ink-4', date: '2026-03-10', quantity: '1' });
  assert.equal(d.inkRecords.length, 4);
  assert.ok(d.inkRecords.every(r => r.machineId === id));
  const black = P.consumableRows(m, d.inkRecords).find(x => x.key === 'black');
  assert.deepEqual(black.history.map(x => [x.date, x.quantity]), [['2026-01-10', 2], ['2026-02-10', 3], ['2026-02-10', 3]]);
  assert.equal(black.date, '2026-02-10'); assert.equal(black.quantity, 3);
  assert.equal(P.consumableRows(m, d.inkRecords).find(x => x.key === 'cyan').history.length, 1);
  const content = JSON.parse(JSON.stringify(P.shared(d))), fresh = P.emptyData(); P.useShared(fresh, content, NOW);
  assert.equal(fresh.inkRecords.length, 4);
  assert.deepEqual(fresh.inkRecords.map(x => x.id).sort(), ['ink-1', 'ink-2', 'ink-3', 'ink-4']);
  assert.equal(P.consumableRows(fresh.machines[0], fresh.inkRecords).find(x => x.key === 'black').history.length, 3);
  assert.throws(() => P.addInkRecord(fresh, { id: 'UNKNOWN' }, 'black', { date: '2026-01-01', quantity: 1 }), /Unknown machine primary ID/);
});
test('standard cap ink spec survives normalization, pending checks and shared sync', () => {
  const d = make(), m = d.machines[0], id = m.id, before = JSON.parse(JSON.stringify(P.shared(d)));
  d.pending[id] = 'edit';
  P.addInkRecord(d, m, 'black', { id: 'cap-black', date: '2026-05-01', quantity: '2', standardCap: true });
  P.addInkRecord(d, m, 'cyan', { id: 'plain-cyan', date: '2026-05-01', quantity: '1' });
  P.addInkRecord(d, m, 'maintenanceBox', { id: 'box-no-cap', date: '2026-05-01', quantity: '1', standardCap: true });
  P.checkPending(d, before); assert.equal(d.pending[id], 'edit');
  const content = JSON.parse(JSON.stringify(P.shared(d)));
  P.checkPending(d, content); assert.deepEqual(d.pending, {});
  const fresh = P.emptyData(); P.useShared(fresh, content, NOW);
  assert.equal(fresh.inkRecords.find(x => x.id === 'cap-black').standardCap, true);
  assert.equal(fresh.inkRecords.find(x => x.id === 'plain-cyan').standardCap, undefined);
  assert.equal(fresh.inkRecords.find(x => x.id === 'box-no-cap').standardCap, undefined, 'maintenance box never gets ink spec metadata');
});
test('linked ink records can be edited in place with independent Standard Cap values', () => {
  const d = make(), m = d.machines[0];
  P.addInkRecord(d, m, 'black', { id: 'edit-black', date: '2026-01-10', quantity: '2' });
  P.addInkRecord(d, m, 'black', { id: 'latest-black', date: '2026-02-10', quantity: '3', standardCap: true });
  P.addInkRecord(d, m, 'cyan', { id: 'edit-cyan', date: '2026-03-10', quantity: '1' });
  const updated = P.updateInkRecord(d, m, 'edit-black', { date: '2026-01-11', quantity: '4', standardCap: true, savedAt: '2026-12-29T00:00:00.000Z' });
  assert.equal(updated.id, 'edit-black');
  assert.equal(updated.date, '2026-01-11'); assert.equal(updated.quantity, 4); assert.equal(updated.standardCap, true);
  assert.equal(d.inkRecords.length, 3);
  assert.equal(d.inkRecords.find(x => x.id === 'latest-black').standardCap, true);
  assert.equal(d.inkRecords.find(x => x.id === 'edit-cyan').standardCap, undefined);
  const detailed = P.consumableRows(m, d.inkRecords, true).find(x => x.key === 'black');
  assert.equal(detailed.history[0].record.id, 'edit-black');
  assert.equal(detailed.history[0].date, '2026-01-11');
  assert.throws(() => P.updateInkRecord(d, m, 'missing', { date: '2026-01-01' }), /Ink record not found/);
});
test('permanent ink deletion removes one row and stays deleted across stale shared copies', () => {
  const d = make(), m = d.machines[0], id = m.id;
  P.addInkRecord(d, m, 'black', { id: 'black-1', date: '2026-01-10', quantity: '2' });
  P.addInkRecord(d, m, 'black', { id: 'black-2', date: '2026-02-10', quantity: '3' });
  P.addInkRecord(d, m, 'cyan', { id: 'cyan-1', date: '2026-03-10', quantity: '1' });
  const before = JSON.parse(JSON.stringify(P.shared(d)));
  d.pending[id] = 'edit';
  P.deleteInkRecord(d, m, 'black-2', { at: '2026-12-29T00:00:00.000Z' });
  P.deleteInkRecord(d, m, 'cyan-1', { at: '2026-12-29T00:01:00.000Z' });
  assert.deepEqual(d.inkRecords.map(x => x.id), ['black-1']);
  assert.deepEqual(d.deletedInkRecords.map(x => x.id), ['black-2', 'cyan-1']);
  assert.equal(P.consumableRows(m, d.inkRecords).find(x => x.key === 'black').history.length, 1);
  assert.equal(P.consumableRows(m, d.inkRecords).find(x => x.key === 'cyan').date, '');
  P.checkPending(d, before); assert.equal(d.pending[id], 'edit');
  const content = JSON.parse(JSON.stringify(P.shared(d)));
  P.checkPending(d, content); assert.deepEqual(d.pending, {});
  const stale = P.emptyData(); P.useShared(stale, before, NOW);
  assert.ok(stale.inkRecords.some(x => x.id === 'black-2'));
  P.useShared(stale, content, NOW);
  assert.ok(!stale.inkRecords.some(x => x.id === 'black-2' || x.id === 'cyan-1'));
  P.useShared(stale, before, NOW);
  assert.ok(!stale.inkRecords.some(x => x.id === 'black-2' || x.id === 'cyan-1'), 'older copies cannot resurrect deleted rows');
  assert.equal(P.consumableRows(stale.machines[0], stale.inkRecords).find(x => x.key === 'black').history.length, 1);
  assert.equal(P.consumableRows(stale.machines[0], stale.inkRecords).find(x => x.key === 'cyan').date, '');
  const restored = P.emptyData();
  restored.machines = JSON.parse(JSON.stringify(before.machines)); restored.inkRecords = JSON.parse(JSON.stringify(before.inkRecords)); restored.deletedInkRecords = JSON.parse(JSON.stringify(content.deletedInkRecords));
  P.migrate(restored);
  assert.ok(!restored.inkRecords.some(x => x.id === 'black-2' || x.id === 'cyan-1'), 'a backup cannot restore a tombstoned row');
});
test('permanent deletion preserves other legacy rows when the linked collection is old', () => {
  const d = P.emptyData(); d.version = 2; delete d.inkRecords;
  d.machines = [{ id: 'OLD', consumables: P.consumablesFromValues({ blackDate: '2025-01-01', blackQuantity: '2' }) }];
  d.machines[0].consumables.ink.black.history = [{ date: '2025-02-01', quantity: '3' }];
  P.migrate(d);
  const before = JSON.parse(JSON.stringify(P.shared(d))), deleted = d.inkRecords[0];
  const oldContent = JSON.parse(JSON.stringify(before)); oldContent.inkRecords = [];
  oldContent.deletedInkRecords = [{ id: deleted.id, machineId: 'OLD', item: 'black', date: deleted.date, quantity: deleted.quantity, at: '2026-12-29T00:00:00.000Z' }];
  const fresh = P.emptyData(); P.useShared(fresh, oldContent, NOW);
  assert.equal(fresh.inkRecords.length, 1);
  assert.equal(fresh.inkRecords[0].date, '2025-01-01');
  assert.ok(!fresh.inkRecords.some(x => x.id === deleted.id));
});
test('linked ink records preserve corrections, cleared values and legacy history', () => {
  const d = make(), m = d.machines[0];
  P.addInkRecord(d, m, 'black', { id: 'correct-1', date: '2026-01-10', quantity: '2' });
  P.addInkRecord(d, m, 'black', { id: 'correct-2', date: '2026-02-10', quantity: '3' });
  const values = Object.fromEntries(P.CONSUMABLE_ITEMS.flatMap(({ key }) => {
    const x = P.consumableRows(m, d.inkRecords).find(y => y.key === key); return [[key + 'Date', x.date], [key + 'Quantity', x.quantity]];
  }));
  values.blackDate = '2026-03-10'; values.blackQuantity = '4';
  const corrected = { ...m, consumables: P.consumablesFromValues(values, m.consumables) };
  P.syncInkRecords(d, corrected, m); d.machines[d.machines.findIndex(x => x.id === m.id)] = corrected;
  assert.equal(d.inkRecords.filter(x => x.machineId === m.id && x.item === 'black').length, 2);
  assert.equal(d.inkRecords.find(x => x.id === 'correct-2').date, '2026-03-10');
  assert.equal(d.inkRecords.find(x => x.id === 'correct-1').date, '2026-01-10');

  const clearValues = Object.fromEntries(P.CONSUMABLE_ITEMS.flatMap(({ key }) => {
    const x = P.consumableRows(corrected, d.inkRecords).find(y => y.key === key); return [[key + 'Date', x.date], [key + 'Quantity', x.quantity]];
  }));
  clearValues.blackDate = ''; clearValues.blackQuantity = '';
  const cleared = { ...corrected, consumables: P.consumablesFromValues(clearValues, corrected.consumables) };
  P.syncInkRecords(d, cleared, corrected);
  const black = P.consumableRows(cleared, d.inkRecords).find(x => x.key === 'black');
  assert.equal(black.date, ''); assert.equal(black.history.length, 1); assert.ok(d.inkRecords.find(x => x.id === 'correct-2').deleted);

  const old = P.emptyData(); old.version = 2; delete old.inkRecords;
  old.machines = [{ id: 'OLD', consumables: P.consumablesFromValues({ blackDate: '2025-01-01', blackQuantity: '2' }) }];
  P.migrate(old);
  assert.equal(old.version, 3); assert.equal(old.inkRecords[0].machineId, 'OLD');
  assert.equal(P.consumableRows(old.machines[0], old.inkRecords).find(x => x.key === 'black').history.length, 1);
  P.checkPending(old, { machines: old.machines, settings: old.settings, visits: [], deletedVisits: [] });
  assert.equal(old.pending.OLD, 'edit', 'an older shared database must be published with the new collection');
});
test('linked ink record inserts remain pending until published', () => {
  const d = make(), id = d.machines[0].id, before = JSON.parse(JSON.stringify(P.shared(d)));
  d.pending[id] = 'edit';
  P.addInkRecord(d, d.machines[0], 'black', { id: 'pending-ink', date: '2026-04-10', quantity: '2' });
  P.checkPending(d, before); assert.equal(d.pending[id], 'edit');
  P.checkPending(d, JSON.parse(JSON.stringify(P.shared(d)))); assert.deepEqual(d.pending, {});
});
test('day-first columns are detected', () => {
  assert.equal(P.parseDate('5/1/2026', P.dateOrder(['25/1/2026', '5/1/2026'])), '2026-01-05');
  assert.equal(P.parseDate('31/2/2026', 'dmy'), '');
});
test('warranty status', () => {
  const s = x => P.warranty({ expiry: x }, NOW).key;
  assert.deepEqual([s('2026-12-22'), s('2026-12-23'), s('2027-03-23'), s('2027-03-24'), s('')], ['expired', 'soon', 'soon', 'active', 'unknown']);
});
test('dashboard counts completed PM by the actual completion year, including early and extra visits', () => {
  const d = P.emptyData(); d.machines = [{ id: 'M1' }, { id: 'M2' }];
  const job = (id, machineId, date, status, extra = {}) => ({ id, machineId, date, status, ...extra });
  d.jobs = [
    job('open-current', 'M1', '2026-02-01', 'open'),
    job('early', 'M1', '2027-01-01', 'done', { doneOn: '2026-12-01', report: { result: 'ok' } }),
    job('extra', 'M2', '2026-12-02', 'done', { extra: true, doneOn: '2026-12-02', report: { result: 'follow' } }),
    job('late', 'M1', '2026-03-01', 'done', { doneOn: '2027-01-01', report: { result: 'ok' } }),
    job('unable', 'M2', '2026-04-01', 'done', { doneOn: '2026-04-02', report: { result: 'unable' } }),
    job('skipped', 'M1', '2026-05-01', 'skipped'),
    job('unknown-machine', 'NOPE', '2026-06-01', 'done', { doneOn: '2026-06-02', report: { result: 'ok' } }),
  ];
  assert.deepEqual(P.yearProgress(d, 2026), { done: 2, total: 5, pct: 40 });
  assert.deepEqual(P.yearProgress(d, 2027), { done: 1, total: 2, pct: 50 });
});
test('12-month plan follows intervals and avoids days off', () => {
  const d = make(), n = id => d.jobs.filter(j => j.machineId === id).length;
  assert.deepEqual(['S001', 'S002', 'S003', 'S004', 'S005'].map(n), [2, 4, 2, 4, 2]);
  d.jobs.forEach(j => assert.equal(P.dayOff(j.date, P.stateOf(d.machines.find(m => m.id === j.machineId).region)), '', j.date));
  assert.ok(d.jobs.every(j => j.date >= '2027-01-01' && j.date <= '2027-12-31'));
});
test('topping up changes nothing now and adds the new month later', () => {
  const d = make(), before = JSON.stringify(d.jobs);
  P.plan(d, NOW, { keepOpen: true }); assert.equal(JSON.stringify(d.jobs), before);
  P.plan(d, '2027-08-01', { keepOpen: true });
  assert.ok(d.jobs.some(j => j.date > '2028-01-01'));
  assert.ok(JSON.parse(before).every(b => d.jobs.some(j => j.id === b.id && j.date === b.date)));
});
test('rebuild keeps finished, overdue and hand-moved jobs', () => {
  const d = make(), js = d.jobs.filter(j => j.machineId === 'S002');
  js[0].status = 'done'; js[0].doneOn = js[0].date; js[0].report = { result: 'ok' }; js[2].pinned = true; js[2].date = '2027-09-30';
  d.settings.intervals['WF-M21000'] = 6; const late = js[1];
  P.plan(d, '2027-06-30');
  for (const j of [js[0], js[2], late]) assert.ok(d.jobs.includes(j));
  assert.equal(new Set(d.jobs.map(j => j.id)).size, d.jobs.length);
});
test('a machine added at a booked site joins that visit', () => {
  const d = make(), date = d.jobs.find(j => j.machineId === 'S001').date;
  d.machines.push({ ...d.machines[0], id: 'S009', serial: 'S009' });
  P.plan(d, NOW, { keepOpen: true });
  assert.equal(d.jobs.find(j => j.machineId === 'S009').date, date);
});
test('daily limit splits large sites', () => {
  const d = P.emptyData(); for (let i = 0; i < 20; i++) d.machines.push({ id: 'W' + i, customer: 'Big', region: 'Selangor', ...P.locate('Selangor', 'Dept ' + i), model: 'WF-M5899' });
  P.plan(d, NOW); const n = {}; d.jobs.forEach(j => { n[j.date] = (n[j.date] || 0) + 1; });
  assert.ok(Math.max(...Object.values(n)) <= 8); assert.equal(Object.keys(n).length, 6);
});
test('workbook is a zip', () => { const b = Buffer.concat(X.workbook([{ name: 'A', cols: [9], rows: [['H'], ['a & b']] }])); assert.equal(b.toString('latin1', 0, 2), 'PK'); });
test('reads back its own Excel export format, picking the machine sheet', async () => {
  const head = ['No.', 'Customer', 'Region', 'Location', 'Model', 'Serial Number', 'Warranty Start', 'Warranty Until', 'Warranty', 'Page Limit', 'Contact', 'Phone'];
  const b = Buffer.concat(X.workbook([{ name: 'Plan', cols: [9], rows: [['Customer', 'Model', 'Serial Number'], ['Kedai A', 'L15180', 'S1']] },
    { name: 'Machines', cols: [9], rows: [head, [1, 'A & B <Co>', 'Selangor', 'Puchong', 'L15180', 'S1', { d: '2025-01-10' }, { d: '2027-01-09' }, 'Active', 3000000, 'Ali / Siti', '0121112222 / 01133334444']] }]));
  const { machines: [m] } = P.machinesFromSheets(await X.read(b));
  assert.deepEqual([m.customer, m.start, m.expiry, m.pageLimit], ['A & B <Co>', '2025-01-10', '2027-01-09', 3e6]);
  assert.deepEqual(P.parseContacts(m.contact).map(c => c.phone), ['0121112222', '01133334444']);
});
test('consumable columns round-trip through Excel', async () => {
  const headers = ['No.', 'Customer', 'Region', 'Location', 'Model', 'Serial Number', 'Warranty Start', 'Warranty Until', 'Warranty', 'Page Limit', 'Contact', 'Phone', 'Sales Person', 'PM Every (Months)', 'Last PM', 'Next PM', 'Missing Details', ...P.CONSUMABLE_ITEMS.flatMap(({ label }) => [`${label} Date`, `${label} Quantity`])];
  const consumableCells = P.CONSUMABLE_ITEMS.flatMap((item, i) => [{ d: `2026-02-${String(i + 1).padStart(2, '0')}` }, i * 10]);
  const rows = [headers, [1, 'A', 'Selangor', 'Puchong', 'WF-C579R', 'S1', { d: '2025-01-01' }, { d: '2027-01-01' }, 'Active', 0, 'Ali', '0121112222', 'Razef', 6, '', '', '', ...consumableCells]];
  const b = Buffer.concat(X.workbook([{ name: 'Machines', cols: headers.map(() => 12), rows }]));
  const { machines: [m] } = P.machinesFromSheets(await X.read(b));
  assert.deepEqual(P.consumableRows(m).map(x => [x.date, x.quantity]), P.CONSUMABLE_ITEMS.map((item, i) => [`2026-02-${String(i + 1).padStart(2, '0')}`, i * 10]));
  assert.equal(m.salesPerson, 'Razef');
});
test('old or wrong files give a clear message', async () => { await assert.rejects(X.read(Buffer.from('not a workbook, just some text')), /not an \.xlsx/); });
const rec = (d, o) => P.recordVisit(d, { machineId: 'S002', doneOn: NOW, stamp: 1, report: { result: 'ok', tasks: {} }, ...o });
test('a visit completes the nearest planned PM', () => {
  const d = make(), first = d.jobs.find(j => j.machineId === 'S002');
  assert.equal(rec(d, { doneOn: first.date }), first); assert.equal(first.status, 'done');
  const far = d.jobs.find(j => j.machineId === 'S005'), n = d.jobs.length;
  const extra = rec(d, { machineId: 'S005', doneOn: '2026-08-01' });
  assert.ok(extra.extra); assert.equal(far.status, 'open'); assert.equal(d.jobs.length, n + 1);
});
test('unable to complete keeps the planned PM open, and can be corrected', () => {
  const d = make(), first = d.jobs.find(j => j.machineId === 'S002');
  const v = rec(d, { jobId: first.id, report: { result: 'unable', tasks: {} } });
  assert.ok(v.extra); assert.equal(first.status, 'open'); assert.equal(P.isDone(v), false);
  const n = d.jobs.length; P.plan(d, NOW, { keepOpen: true }); assert.equal(d.jobs.length, n);
  rec(d, { jobId: first.id }); assert.equal(first.status, 'done');
  rec(d, { jobId: first.id, doneOn: '2026-12-20' }); assert.equal(first.doneOn, '2026-12-20'); assert.equal(d.jobs.length, n);
});
test('version 1 reports are converted without losing answers', () => {
  const d = make(), [a, b] = d.jobs.filter(j => j.machineId === 'S002'); d.version = 1; delete d.drafts;
  Object.assign(a, { status: 'done', doneOn: NOW, report: { checks: { nozzle: 'problem', align: 'ok', ink: 'na', box: 'na', outside: 'fixed' }, pages: '100', tech: 'T', remarks: 'gap' } });
  b.report = { checks: { glass: 'ok' }, tech: 'T', remarks: '' };
  P.migrate(d);
  assert.deepEqual(a.report.tasks, { exterior: 'done', quality: 'issue', supplies: 'na' });
  assert.deepEqual([a.report.result, a.report.notes, a.report.checks.nozzle], ['follow', 'gap', 'problem']);
  assert.equal(b.report, undefined); assert.equal(d.drafts.S002.tasks.scanner, 'done');
});
const LOCK = require('../src/lock.js');
const copy = x => JSON.parse(JSON.stringify(x));
async function makeTeam() {
  const t = LOCK.newTeam(); t.changed = 'a';
  for (const [id, role, pages] of [['boss', 'admin', []], ['ali', 'tech', ['record']]]) t.users.push(await LOCK.setPassword(t, { id, name: id + '-name', role, pages }, id + '-long-password'));
  return t;
}
test('each user opens the locked database with their own password and gets the same dates', async () => {
  const a = make(), box = copy(await LOCK.seal(P.shared(a), await makeTeam())), text = JSON.stringify(box);
  a.machines.forEach(m => assert.ok(!text.includes(m.customer) && !text.includes(m.id))); assert.ok(!text.includes('ali-name'));
  await assert.rejects(LOCK.open(box, 'ali-long-passwore'));
  const tech = await LOCK.open(box, ' ali-long-password '); assert.deepEqual([tech.me.pages, tech.team], [['record'], undefined]);
  assert.equal((await LOCK.open(box, 'boss-long-password')).team.users.length, 2);
  const b = P.emptyData(); P.useShared(b, tech.content, NOW);
  assert.deepEqual(b.jobs, P.plan({ ...P.emptyData(), machines: a.machines, settings: a.settings }, NOW).jobs);
});
test('a technician can be allowed to edit machines without becoming a super admin', async () => {
  const t = LOCK.newTeam(); t.changed = 'a';
  t.users.push(await LOCK.setPassword(t, { id: 'boss', name: 'Boss', role: 'admin', pages: [] }, 'boss-long-password'));
  t.users.push(await LOCK.setPassword(t, { id: 'techs', name: 'All technicians', role: 'tech', pages: ['machines'] }, 'techs-long-password'));
  t.users.push(await LOCK.setPassword(t, { id: 'yoke', name: 'Yoke Keen', role: 'tech', pages: ['dashboard', 'record', 'machines'], machineEdit: true }, 'yoke-long-password'));
  const box = copy(await LOCK.seal(P.shared(make()), t));
  const yoke = await LOCK.open(box, 'yoke-long-password'), plain = await LOCK.open(box, 'techs-long-password');
  assert.deepEqual([yoke.me.name, yoke.me.role, yoke.me.machineEdit], ['Yoke Keen', 'tech', true]);
  assert.equal(plain.me.machineEdit, undefined);
  assert.equal(yoke.team, undefined);   // still not a super admin: no user editing, no saving
  // A plain technician stays view only and the flag does not leak into their entry.
  assert.equal(plain.content.team.users.find(u => u.id === 'yoke').machineEdit, true);
  assert.equal(plain.content.team.users.find(u => u.id === 'techs').machineEdit, undefined);
  assert.deepEqual([plain.me.role, plain.team], ['tech', undefined]);
});

test('a sub admin edits machines by role and still cannot manage users', async () => {
  const t = LOCK.newTeam(); t.changed = 'a';
  t.users.push(await LOCK.setPassword(t, { id: 'boss', name: 'Boss', role: 'admin', pages: [] }, 'boss-long-password'));
  t.users.push(await LOCK.setPassword(t, { id: 'sub', name: 'Sub Admin', role: 'subadmin', pages: ['dashboard', 'record', 'machines'] }, 'sub-long-password')) ;
  const box = copy(await LOCK.seal(P.shared(make()), t));
  const sub = await LOCK.open(box, 'sub-long-password');
  assert.deepEqual([sub.me.name, sub.me.role, sub.me.pages], ['Sub Admin', 'subadmin', ['dashboard', 'record', 'machines']]);
  assert.equal(sub.team, undefined);              // no admin key: no user changes, no Save to GitHub
  assert.equal(sub.me.machineEdit, undefined);    // the role itself carries the machine editing
  assert.deepEqual(sub.content.team.users.map(u => u.role), ['admin', 'subadmin']);
  // A super admin can change the role again; the next save decides what opens.
  const second = copy(await LOCK.seal(sub.content, { ...t, users: t.users.map(u => u.id === 'sub' ? { ...u, role: 'tech' } : u) }));
  assert.equal((await LOCK.open(second, 'sub-long-password')).me.role, 'tech');
});

test('removing the machine flag takes the power away again', async () => {
  const t = LOCK.newTeam(); t.changed = 'a';
  t.users.push(await LOCK.setPassword(t, { id: 'boss', name: 'Boss', role: 'admin', pages: [] }, 'boss-long-password'));
  t.users.push(await LOCK.setPassword(t, { id: 'yoke', name: 'Yoke Keen', role: 'tech', pages: ['machines'], machineEdit: true }, 'yoke-long-password'));
  const yoke = await LOCK.open(copy(await LOCK.seal(P.shared(make()), t)), 'yoke-long-password');
  // Removing the flag takes the power away again on the next save.
  const second = await LOCK.seal(yoke.content, t.users.length ? { ...t, users: t.users.map(u => u.id === 'yoke' ? { ...u, machineEdit: false } : u) } : t);
  assert.equal((await LOCK.open(copy(second), 'yoke-long-password')).me.machineEdit, undefined);
});

test('the locked shared database carries linked ink records', async () => {
  const d = make(), m = d.machines[0];
  P.addInkRecord(d, m, 'black', { id: 'locked-ink', date: '2026-05-01', quantity: '2' });
  const box = copy(await LOCK.seal(P.shared(d), await makeTeam()));
  const { content } = await LOCK.open(box, 'boss-long-password');
  assert.equal(content.inkRecords.length, 1);
  assert.equal(content.inkRecords[0].machineId, m.id);
  assert.equal(content.inkRecords[0].item, 'black');
  assert.equal(content.inkRecords[0].date, '2026-05-01');
});
test('a super admin can add, change and remove users without knowing the other passwords', async () => {
  const first = copy(await LOCK.seal(P.shared(make()), await makeTeam())), { team, content } = await LOCK.open(first, 'boss-long-password');
  team.users.push(await LOCK.setPassword(team, { id: 'siti', name: 'Siti', role: 'tech', pages: ['machines'] }, 'siti-long-password'));
  team.users[1].pages = ['dashboard'];
  const second = copy(await LOCK.seal(content, team)); assert.deepEqual((await LOCK.open(second, 'ali-long-password')).me.pages, ['dashboard']);
  assert.equal((await LOCK.owner(team, 'siti-long-password')).id, 'siti'); assert.equal(await LOCK.owner(team, 'nobody-has-this'), undefined);
  const third = copy(await LOCK.seal(content, { ...team, users: team.users.filter(u => u.id !== 'ali') }));
  await assert.rejects(LOCK.open(third, 'ali-long-password')); assert.equal((await LOCK.open(third, 'siti-long-password')).me.name, 'Siti');
  // The old user key does not open the new file either.
  for (const u of third.users) await assert.rejects(LOCK.dec(team.users[1].key, u.key));
});
test('any technician can re-publish the database without the super admin, and every password still opens it', async () => {
  const t = LOCK.newTeam(); t.changed = 'a';
  t.users.push(await LOCK.setPassword(t, { id: 'boss', name: 'Boss', role: 'admin', pages: [] }, 'boss-long-password'));
  t.users.push(await LOCK.setPassword(t, { id: 'techs', name: 'All technicians', role: 'tech', pages: ['machines'] }, 'techs-long-password'));
  const first = copy(await LOCK.seal(P.shared(make()), t));
  const tech = await LOCK.open(first, 'techs-long-password');
  assert.equal(tech.team, undefined);                       // a technician still has no admin key
  const content = copy(tech.content);
  content.machines[0].customer = 'Edited By A Technician';
  const second = copy(await LOCK.republish(first, content, tech.dataKey));
  // The change is published and nobody's password changed.
  assert.equal((await LOCK.open(second, 'boss-long-password')).content.machines[0].customer, 'Edited By A Technician');
  assert.equal((await LOCK.open(second, 'techs-long-password')).content.machines[0].customer, 'Edited By A Technician');
  // The wrapped user keys and the vault are untouched: that is what saves the super admin from having to take part.
  assert.deepEqual(second.users, first.users);
  assert.deepEqual(second.vault, first.vault);
  assert.notEqual(second.data.data, first.data.data);
  assert.ok(second.saved >= first.saved);
  // A super admin save still rotates the data key, so a removed user cannot open later versions.
  const dataKeyOf = async (entry, userKey) => (await LOCK.dec(userKey, entry.key)).dataKey;
  const rotated = copy(await LOCK.seal(content, { ...t, users: t.users.map(u => ({ ...u })) }));
  assert.notEqual(await dataKeyOf(rotated.users[0], t.users[0].key), await dataKeyOf(first.users[0], t.users[0].key));
  assert.equal(await dataKeyOf(second.users[0], t.users[0].key), await dataKeyOf(first.users[0], t.users[0].key));   // technician save keeps the key
});

test('loading the database on a device with visits keeps them', () => {
  const a = make(), d = make(); const j = d.jobs.find(x => x.machineId === 'S002'); rec(d, { jobId: j.id }); d.settings.perDay = 3;
  const before = JSON.stringify(d.jobs); P.useShared(d, JSON.parse(JSON.stringify(P.shared(a))), NOW);
  assert.equal(JSON.stringify(d.jobs), before); assert.equal(d.settings.perDay, 3);
});
test('new and changed records stay on the device until the shared database has them', () => {
  const d = make(), old = copy(P.shared(d));
  assert.equal(P.nextNo({ machines: [{ no: '97' }, { no: '' }] }), '98');
  d.machines.push({ ...d.machines[0], id: 'NEW1', serial: 'NEW1', no: P.nextNo(d) }); d.pending.NEW1 = 'new';
  d.machines[0].contact = 'Changed | 0120000000'; d.pending[d.machines[0].id] = 'edit';
  const newer = copy(old); newer.machines[1].contact = 'Other device | 0130000000';
  P.useShared(d, newer, NOW);
  assert.equal(d.machines[0].contact, 'Changed | 0120000000'); assert.equal(d.machines[1].contact, 'Other device | 0130000000');
  assert.deepEqual(d.pending, { NEW1: 'new', [d.machines[0].id]: 'edit' });
  assert.ok(d.jobs.some(j => j.machineId === 'NEW1'));
  P.checkPending(d, copy(P.shared(d))); assert.deepEqual(d.pending, {});
});
test('saved visits merge by id: newer wins, unknown machines and old copies are ignored', () => {
  const d = make(), j = d.jobs.find(x => x.machineId === 'S002'); rec(d, { jobId: j.id }); j.savedAt = '2026-12-23T10:00:00.000Z';
  const older = copy(j); older.report = { ...j.report, notes: 'old' }; older.savedAt = '2026-12-23T09:00:00.000Z';
  assert.deepEqual(P.mergeVisits(d, [older]), { added: 0, updated: 0, removed: 0, ignored: 0 });
  assert.equal(j.report.notes, undefined);
  const newer = copy(j); newer.report = { ...j.report, notes: 'newer' }; newer.savedAt = '2026-12-23T11:00:00.000Z';
  assert.deepEqual(P.mergeVisits(d, [newer, { ...newer, id: 'NOPE@x', machineId: 'NOPE' }]), { added: 0, updated: 1, removed: 0, ignored: 1 });
  assert.equal(d.jobs.find(x => x.id === j.id).report.notes, 'newer');
  // An old tombstone does nothing; a newer one removes the visit and keeps older copies from bringing it back.
  assert.equal(P.mergeVisits(d, [], [{ id: j.id, at: '2026-12-23T09:30:00.000Z' }]).removed, 0);
  assert.equal(P.mergeVisits(d, [], [{ id: j.id, at: '2026-12-24T00:00:00.000Z' }]).removed, 1);
  assert.ok(!d.jobs.some(x => x.id === j.id));
  assert.equal(P.mergeVisits(d, [newer]).added, 0);
  P.plan(d, NOW, { keepOpen: true });
  assert.equal(d.jobs.find(x => x.id === j.id).status, 'open');
});
test('the shared database carries saved visits, deletions and the sync key, but no planned visits', () => {
  const d = make(), j = d.jobs.find(x => x.machineId === 'S002'); rec(d, { jobId: j.id }); j.savedAt = '2026-12-23T10:00:00.000Z';
  d.tombstones = [{ id: 'gone@x', at: '2026-12-23T12:00:00.000Z' }]; d.settings.syncKey = 'test-sync-key';
  const s = P.shared(d);
  assert.deepEqual([s.syncKey, s.visits.map(v => v.id), s.deletedVisits], ['test-sync-key', [j.id], d.tombstones]);
  assert.ok(s.visits.every(v => v.status === 'done' || v.status === 'skipped'));
  const fresh = P.emptyData(); const r = P.useShared(fresh, copy(s), NOW);
  assert.equal(r.added, 1); assert.equal(fresh.jobs.find(x => x.id === j.id).status, 'done');
  assert.equal(fresh.settings.syncKey, 'test-sync-key');
});
test('a technician visits file opens for the super admin, and the session key opens a newer database', async () => {
  const a = make(), j = a.jobs.find(x => x.machineId === 'S002'); rec(a, { jobId: j.id }); j.savedAt = '2026-12-23T10:00:00.000Z';
  a.settings.syncKey = LOCK.newKey();
  const box1 = copy(await LOCK.seal(P.shared(a), await makeTeam()));
  const tech = await LOCK.open(box1, 'ali-long-password');
  assert.equal(tech.content.syncKey, a.settings.syncKey); assert.equal(typeof tech.key, 'string');
  const payload = await LOCK.enc(tech.content.syncKey, { jobs: P.visitJobs(a), deleted: [] });
  const boss = await LOCK.open(box1, 'boss-long-password');
  assert.deepEqual((await LOCK.dec(boss.content.syncKey, payload)).jobs.map(v => v.id), [j.id]);
  const content2 = copy(boss.content); content2.machines[0].contact = 'Synced | 0120000000';
  const box2 = copy(await LOCK.seal(content2, boss.team));
  const synced = await LOCK.openKey(box2, tech.key);
  assert.deepEqual([synced.me.id, synced.content.machines[0].contact], ['ali', 'Synced | 0120000000']);
  const box3 = copy(await LOCK.seal(content2, { ...boss.team, users: boss.team.users.filter(u => u.id !== 'ali') }));
  assert.equal(await LOCK.openKey(box3, tech.key), undefined);
});
test('checklist has the job-list items that were not already covered, without duplicates', () => {
  const keys = P.TASKS.map(t => t[0]), labels = P.TASKS.map(t => t[1]);
  assert.equal(P.TASKS.length, 11);
  assert.equal(new Set(keys).size, keys.length); assert.equal(new Set(labels).size, labels.length);
  ['exterior', 'paper', 'quality', 'supplies', 'headclean', 'alignment', 'noises', 'firmware', 'feedback', 'cssticker']
    .forEach(k => assert.ok(keys.includes(k), k));
  assert.equal(P.TASKS.find(t => t[0] === 'exterior')[1], 'Clean The Printer');
});
test('areas cover all Malaysian states and territories, and locate maps towns to them', () => {
  const names = P.AREAS.map(a => a.name);
  ['Selangor', 'Kuala Lumpur', 'Putrajaya', 'Negeri Sembilan', 'Melaka', 'Johor', 'Pahang', 'Perak', 'Penang', 'Kedah', 'Perlis', 'Kelantan', 'Terengganu', 'Sabah', 'Sarawak', 'Labuan']
    .forEach(n => assert.ok(names.includes(n), n));
  assert.equal(P.locate('Selangor', 'Puchong').area, 'Selangor');
  assert.equal(P.locate('Kuala Lumpur', 'Cheras').area, 'Kuala Lumpur');
  assert.equal(P.locate('Kedah', 'Alor Setar').area, 'Kedah');
  assert.equal(P.locate('Sabah', 'Sandakan').area, 'Sabah');
  assert.equal(P.locate('Sarawak', 'Miri').area, 'Sarawak');
  assert.equal(P.locate('Pahang', 'Cameron').area, 'Pahang');
});

test('report logo is carried in shared settings to existing devices', () => {
  const a = make(); a.settings.logo = 'data:image/jpeg;base64,abc';
  assert.equal(P.shared(a).settings.logo, 'data:image/jpeg;base64,abc');
  const b = make(); P.useShared(b, P.shared(a), NOW);
  assert.equal(b.settings.logo, 'data:image/jpeg;base64,abc');
});
