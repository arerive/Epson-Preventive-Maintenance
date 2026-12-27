// The PDF writer cannot be opened here, so the tests check the file structure itself:
// header, xref offsets pointing at the right objects, page count and embedded signature.
// The page data mirrors sheetData() in app.js, which follows the printed report template.
const test = require('node:test'), assert = require('node:assert');
const PDF = require('../src/pdf.js');
const sign = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64');
const page = o => ({ title: 'Preventive Maintenance Report', company: '', dateText: '27 Dec 2026', logo: '',
  info: [['Customer', 'Kedai A', 'Model', 'WF-C579R'], ['Location', 'Puchong', 'Serial number', 'S001'],
    ['Contact', 'Ali 0121112222', 'Warranty expiry', '1 Oct 2026'], ['Page counter', '88', 'Technician', 'Arif']],
  checklist: [['Clean the printer', 'done'], ['Check print quality with a test page', 'issue'], ['Update printer firmware', 'na']],
  checklistCols: ['Done', 'N/A', 'Issue found'],
  resultOptions: [['ok', 'Completed - serviceable'], ['follow', 'Completed - follow-up required'], ['unable', 'Unable to complete']], result: 'ok',
  parts: '', notes: 'All good except the (worn) roller.', tech: 'Arif', rep: 'Ali', sign, ...o });
const text = pdf => Buffer.from(pdf).toString('latin1');

test('builds a structurally valid PDF with a signature image', () => {
  const pdf = PDF.build([page({})]), s = text(pdf);
  assert.equal(s.slice(0, 8), '%PDF-1.4');
  assert.ok(s.includes('/Filter /DCTDecode'), 'signature image embedded');
  assert.ok(s.includes('(Preventive Maintenance Report)'));
  assert.ok(s.includes('(Completed - serviceable)'));
  assert.ok(s.includes('\\(worn\\)'), 'parentheses escaped in text');
  assert.ok(!s.includes('(All good except the (worn) roller.)'), 'raw unescaped text is not there');
  assert.equal((s.match(/\/Type \/Page[^s]/g) || []).length, 1);
  const head = /\nxref\n0 (\d+)\n/.exec(s); assert.ok(head, 'xref table found');
  const count = parseInt(head[1]), at = head.index + head[0].length;   // entries are fixed 20 bytes each; entry 0 is the free one
  for (let i = 1; i < count; i++) {
    const off = parseInt(s.slice(at + i * 20, at + i * 20 + 10));
    assert.ok(s.startsWith(`${i} 0 obj`, off), `xref offset for object ${i}`);
  }
  assert.ok(s.trimEnd().endsWith('%%EOF'));
});
test('long notes flow onto a second page and each visit gets its own pages', () => {
  const long = page({ notes: 'word '.repeat(1500) });
  const pdf = PDF.build([long, page({ info: [['Customer', 'Firma B', 'Model', 'WF-M21000'], ['Location', 'Admin', 'Serial number', 'S002'], ['Contact', '', 'Warranty expiry', ''], ['Page counter', '', 'Technician', '']] })]), s = text(pdf);
  const pages = PDF.layout([long, page({})]).length;
  assert.ok(pages >= 3);
  assert.equal((s.match(/\/Type \/Page[^s]/g) || []).length, pages);
  assert.ok(s.includes(`/Count ${pages}`));
});
test('no signature means no image object, but the signing lines stay', () => {
  const s = text(PDF.build([page({ sign: '' })]));
  assert.ok(!s.includes('DCTDecode'));
  assert.ok(s.includes('(Technician: Arif)'));
  assert.ok(s.includes('(Customer: Ali)'));
});
test('technician and customer signatures embed as two images', () => {
  const s = text(PDF.build([page({ techSign: sign })]));
  assert.equal((s.match(/DCTDecode/g) || []).length, 2);
  assert.ok(s.includes('/Im1') && s.includes('/Im2'));
  assert.ok(s.includes('/Im2 Do'), 'technician signature drawn');
  const only = text(PDF.build([page({ sign: '', techSign: sign })]));
  assert.equal((only.match(/DCTDecode/g) || []).length, 1);
  assert.ok(only.includes('/Im2 Do') && !only.includes('/Im1 Do'));
});
test('text wrapping breaks long words and keeps lines within the width', () => {
  assert.deepEqual(PDF.wrap('one two three', 7), ['one two', 'three']);
  assert.ok(PDF.wrap('x'.repeat(30), 10).every(l => l.length <= 10));
  assert.deepEqual(PDF.wrap('', 10), ['']);
});

test('a report logo embeds as a third image at its real size', () => {
  const logoBytes = Buffer.from([0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xC8, 0x03, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1, 0xFF, 0xD9]);
  const logo = 'data:image/jpeg;base64,' + logoBytes.toString('base64');
  const s = text(PDF.build([page({ logo, sign: '' })]));
  assert.ok(s.includes('/Im3'), 'logo image referenced');
  assert.ok(s.includes('/Width 200') && s.includes('/Height 100'), 'logo dimensions from the JPEG');
  assert.equal((s.match(/DCTDecode/g) || []).length, 1);
});
test('follows the printed template: info table, tick checklist, result, parts and findings box', () => {
  const p = page({ parts: 'Toner cartridge' }), s = text(PDF.build([p])), ops = PDF.layout([p])[0].ops;
  for (const t of ['(Customer)', '(Model)', '(Serial number)', '(Warranty expiry)', '(Page counter)', '(Technician)', '(27 Dec 2026)',
    '(TASK)', '(DONE)', '(N/A)', '(ISSUE FOUND)', '(Clean the printer)', '(Parts / consumables used)', '(Toner cartridge)',
    '(Findings and follow-up notes)', '(Date: 27 Dec 2026)'])
    assert.ok(s.includes(t), `template text ${t}`);
  const rects = ops.filter(o => o.k === 'r');
  assert.ok(rects.length >= 12, `bordered table cells and findings box drawn (${rects.length} rects)`);   // 4 info rows + checklist header + 3 rows + 3 checkboxes + findings box
  const ticks = ops.filter(o => o.k === 'l' && o.wdt === 1.15);
  assert.equal(ticks.length, 8, 'a tick (2 strokes) per marked task plus the selected result');   // 3 tasks + 1 result
  assert.equal(PDF.layout([p]).length, 1, 'a typical report fits on one A4 page');
  assert.ok(!s.toLowerCase().includes('company stamp'), 'no company stamp text');
  assert.equal((s.match(/\(Date: 27 Dec 2026\)/g) || []).length, 2, 'both signature dates auto-filled');
});
test('legacy page data (rows and Done / Issue found text) still builds', () => {
  const pdf = PDF.build([{ title: 'Preventive maintenance report', subtitle: 'Kedai A (WF-C579R) S001',
    rows: [['Location', 'Puchong'], ['Overall result', 'Completed - serviceable']],
    checklist: [['Clean the printer', 'Done'], ['Check print quality with a test page', 'Issue found']],
    notes: 'All good.', tech: 'Arif', rep: 'Ali', sign }]), s = text(pdf);
  assert.ok(s.includes('(Location)') && s.includes('(Puchong)'));
  assert.ok(s.includes('(TASK)') && s.includes('(DONE)'));
  assert.equal(PDF.layout([{ rows: [['Location', 'Puchong']], checklist: [['Clean the printer', 'Done']], notes: '', tech: '', rep: '' }])[0].ops.filter(o => o.k === 'l' && o.wdt === 1.15).length, 2, 'Done text ticks the Done column');
});
