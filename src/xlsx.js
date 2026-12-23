/* Small .xlsx writer (stored zip, no compression). Cells: string, number, {d:'yyyy-mm-dd'}, or {v, s:'done'|'late'}. */
(function (root) {
'use strict';
const STYLE = { header: 1, date: 2, done: 3, late: 4, short: 5, shortDone: 6 };
const esc = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const serial = iso => (Date.parse(iso + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5;

function sheetXML(sh) {
  const cell = (c, r, ci) => {
    const ref = colName(ci) + (r + 1);
    if (c == null || c === '') return '';
    if (typeof c === 'number') return `<c r="${ref}"><v>${c}</v></c>`;
    if (c.d) return `<c r="${ref}" s="${STYLE[c.s || 'date']}"><v>${serial(c.d)}</v></c>`;
    const v = typeof c === 'object' ? c.v : c, s = r === 0 ? 1 : (c.s ? STYLE[c.s] : 7);
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  };
  const w = sh.rows[0].length, end = colName(w - 1) + sh.rows.length;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ${sh.freeze ? `xSplit="${sh.freeze}" topLeftCell="${colName(sh.freeze)}2" activePane="bottomRight"` : 'topLeftCell="A2" activePane="bottomLeft"'} ySplit="1" state="frozen"/></sheetView></sheetViews><cols>${sh.cols.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => cell(c, ri, ci)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${end}"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
const fill = c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/></patternFill></fill>`;
const xf = (num, font, fl, wrap) => `<xf numFmtId="${num}" fontId="${font}" fillId="${fl}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top"${wrap ? ' wrapText="1"' : ''}/></xf>`;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="d\\ mmm\\ yyyy"/><numFmt numFmtId="165" formatCode="d\\ mmm"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('1C4587')}${fill('D5EBDC')}${fill('F8D9D6')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">${xf(0, 0, 0)}${xf(0, 1, 2, 1)}${xf(164, 0, 0)}${xf(0, 0, 3)}${xf(0, 0, 4)}${xf(165, 0, 0)}${xf(165, 0, 3)}${xf(0, 0, 0, 1)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const bytes = f => { const b = new DataView(new ArrayBuffer(f.reduce((t, x) => t + x[0], 0))); let p = 0; f.forEach(([n, v]) => { n === 2 ? b.setUint16(p, v, true) : b.setUint32(p, v, true); p += n; }); return new Uint8Array(b.buffer); };
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), meta = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, crc(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    dir.push(bytes([[4, 0x02014b50], [2, 20], ...meta, [2, 0], [2, 0], [2, 0], [4, 0], [4, off]]), n);
    const head = bytes([[4, 0x04034b50], ...meta]); parts.push(head, n, d); off += head.length + n.length + d.length;
  }
  const size = dir.reduce((t, x) => t + x.length, 0);
  return [...parts, ...dir, bytes([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, off], [2, 0]])];
}
/* Returns an array of Uint8Array parts, ready for new Blob(). */
function workbook(sheets) {
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([
    ['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="r1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets><definedNames>${sheets.map((s, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name)}'!$A$1:$${colName(s.rows[0].length - 1)}$${s.rows.length}</definedName>`).join('')}${sheets.map((s, i) => `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">'${esc(s.name)}'!$1:$1</definedName>`).join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="r${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXML(s)]),
  ]);
}

// ---------- Reading ----------
async function unzip(buf) {
  const b = new Uint8Array(buf), v = new DataView(b.buffer, b.byteOffset, b.length), td = new TextDecoder(), files = {};
  if (b.length < 22 || v.getUint32(0, true) !== 0x04034b50) throw new Error('This is not an .xlsx file. In Excel, choose File > Save As > Excel Workbook (.xlsx), then import again.');
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This Excel file is damaged. Save it again in Excel, then import.');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), skip = v.getUint16(p + 30, true) + v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(start, start + size);
    files[td.decode(b.subarray(p + 46, p + 46 + nl)).replace(/^\//, '')] = async () => td.decode(method ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : raw);
    p += 46 + nl + skip;
  }
  return files;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1)) : ENT[k] ?? m);
const texts = x => [...x.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => unesc(m[1])).join('');
const attr = (s, k) => (new RegExp(`(?:^|\\s)${k}="([^"]*)"`).exec(s) || [])[1];
/* Reads every sheet as rows of text. Real Excel dates come back as yyyy-mm-dd. */
async function read(buf) {
  const f = await unzip(buf), get = async n => f[n] ? f[n]() : '';
  const wb = await get('xl/workbook.xml'), st = await get('xl/styles.xml'), shift = /date1904="(1|true)"/.test(wb) ? 1462 : 0;
  const strings = [...(await get('xl/sharedStrings.xml')).matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map(m => texts(m[1]));
  const custom = {}; for (const m of st.matchAll(/<(?:\w+:)?numFmt\s([^>]*)>/g)) custom[attr(m[1], 'numFmtId')] = unesc(attr(m[1], 'formatCode') || '');
  const isDate = id => (id >= 14 && id <= 17) || id == 22 || /[dy]/i.test((custom[id] || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  const xfs = (/<(?:\w+:)?cellXfs[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(st) || [])[1] || '';
  const dateStyle = [...xfs.matchAll(/<(?:\w+:)?xf\s([^>]*)>/g)].map(m => isDate(attr(m[1], 'numFmtId')));
  const names = Object.keys(f).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), out = [];
  for (const n of names) {
    const rows = [];
    for (const r of (await f[n]()).matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      const row = [];
      for (const c of (r[1] || '').matchAll(/<(?:\w+:)?c\b((?:[^>\/]|\/(?!>))*)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = /^[A-Z]+/.exec(attr(c[1], 'r') || ''), i = ref ? [...ref[0]].reduce((t, x) => t * 26 + x.charCodeAt(0) - 64, 0) - 1 : row.length;
        const type = attr(c[1], 't'), val = unesc((/<(?:\w+:)?v[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2] || '') || [])[1] || '');
        row[i] = (type === 's' ? strings[+val] || '' : type === 'inlineStr' ? texts(c[2] || '') : type === 'e' ? ''
          : !type || type === 'n' ? (val && dateStyle[+attr(c[1], 's') || 0] ? new Date(Date.UTC(1899, 11, 30) + (Math.floor(+val) + shift) * 864e5).toISOString().slice(0, 10) : val) : val.slice(0, type === 'd' ? 10 : undefined)).trim();
      }
      rows.push(Array.from(row, x => x || ''));
    }
    out.push(rows.filter(r => r.some(Boolean)));
  }
  return out;
}
const api = { workbook, read };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XLSXWriter = api;
})(typeof window !== 'undefined' ? window : globalThis);
