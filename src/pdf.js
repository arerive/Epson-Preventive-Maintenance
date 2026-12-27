/* Minimal PDF writer for the maintenance report form. No dependencies, so it also runs in the offline build.
   Input is one page-data object per machine visit:
   { title, subtitle, rows: [[label, value]], checklist: [[task, result]], notes, tech, techSign, rep, sign }
   where sign/techSign/logo are JPEG data URLs (customer/technician signature, report logo) or empty. Output is a Uint8Array PDF (A4). */
(function (root) {
'use strict';
const W = 595, H = 842, M = 48, TOP = H - M, BOTTOM = M;   // A4 in points, margins
const bytesOf = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) > 255 ? 63 : s.charCodeAt(i); return u; };
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
function wrap(text, max) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean), lines = [];
  let line = '';
  const put = w => { if (line && line.length + 1 + w.length <= max) line += ' ' + w; else { if (line) lines.push(line); while (w.length > max) { lines.push(w.slice(0, max)); w = w.slice(max); } line = w; } };
  words.forEach(put); if (line) lines.push(line);
  return lines.length ? lines : [''];
}
function jpegBytes(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return null;
  const bin = atob(m[1]), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function jpegSize(u) {
  if (!u || u[0] !== 0xFF || u[1] !== 0xD8) return null;
  for (let i = 2; i + 9 < u.length;) {
    if (u[i] !== 0xFF) { i++; continue; }
    const marker = u[i + 1];
    if (marker === 0xC0 || marker === 0xC2) return { w: (u[i + 7] << 8) + u[i + 8], h: (u[i + 5] << 8) + u[i + 6] };
    if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { i += 2; continue; }
    const len = (u[i + 2] << 8) + u[i + 3]; if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
/* Turns the visit pages into physical PDF pages of draw commands, flowing to a new page when full. */
function layout(pages) {
  const physical = [];
  (pages || []).forEach(pg => {
    let page = null, y = TOP;
    const newPage = () => { page = { ops: [], imgs: {} }; physical.push(page); y = TOP; };
    newPage();
    const ensure = h => { if (y - h < BOTTOM) newPage(); };
    const text = (s, x, size = 10, bold = false) => { ensure(size + 6); y -= size + 4; page.ops.push({ k: 't', s: String(s), x, y, size, bold }); };
    const blank = gap => { ensure(gap); y -= gap; };
    const rule = () => { ensure(14); y -= 6; page.ops.push({ k: 'l', x1: M, y1: y, x2: W - M, y2: y }); y -= 10; };
    const logoImg = jpegBytes(pg.logo), logoSize = logoImg && jpegSize(logoImg);
    if (logoSize) {
      const scale = Math.min(160 / logoSize.w, 56 / logoSize.h, 1), lw = Math.max(1, Math.round(logoSize.w * scale)), lh = Math.max(1, Math.round(logoSize.h * scale));
      ensure(lh + 10); y -= lh + 6;
      page.imgs[3] = logoImg; (page.imgDims = page.imgDims || {})[3] = logoSize;
      page.ops.push({ k: 'i', ref: 3, x: W - M - lw, y, w: lw, h: lh });
      blank(4);
    }
    text(pg.title || 'Preventive maintenance report', M, 16, true);
    if (pg.subtitle) text(pg.subtitle, M, 11, true);
    rule();
    (pg.rows || []).filter(([, v]) => String(v ?? '').trim()).forEach(([label, value]) => {
      ensure(16); const top = y;
      page.ops.push({ k: 't', s: String(label), x: M, y: top - 11, size: 10, bold: true });
      const lines = wrap(value, 66);
      y = top; lines.forEach((ln, i) => { if (i) y -= 14; else y -= 11; page.ops.push({ k: 't', s: ln, x: 192, y, size: 10, bold: false }); });
      y -= 5;
    });
    if ((pg.checklist || []).length) {
      blank(8); text('Maintenance checklist', M, 12, true); blank(2);
      pg.checklist.forEach(([task, result]) => {
        ensure(15); y -= 14;
        page.ops.push({ k: 't', s: wrap(task, 74)[0], x: M, y, size: 10, bold: false });
        page.ops.push({ k: 't', s: String(result || ''), x: 438, y, size: 10, bold: true });
      });
    }
    blank(6); text('Findings and follow-up notes', M, 11, true); blank(2);
    wrap(pg.notes, 92).forEach(ln => text(ln, M, 10, false));
    ensure(132);
    const techImg = jpegBytes(pg.techSign), custImg = jpegBytes(pg.sign);
    if (techImg) { page.imgs[2] = techImg; page.ops.push({ k: 'i', ref: 2, x: M, y: y - 78, w: 200, h: 72 }); }
    if (custImg) { page.imgs[1] = custImg; page.ops.push({ k: 'i', ref: 1, x: W - M - 200, y: y - 78, w: 200, h: 72 }); }
    page.ops.push({ k: 'l', x1: M, y1: y - 92, x2: M + 210, y2: y - 92 });
    page.ops.push({ k: 'l', x1: W - M - 210, y1: y - 92, x2: W - M, y2: y - 92 });
    page.ops.push({ k: 't', s: wrap(`Technician: ${pg.tech || ''}`, 40)[0], x: M, y: y - 108, size: 10, bold: false });
    page.ops.push({ k: 't', s: wrap(`Customer: ${pg.rep || ''}`, 40)[0], x: W - M - 210, y: y - 108, size: 10, bold: false });
    page.ops.push({ k: 't', s: 'Date and company stamp', x: W - M - 210, y: y - 122, size: 9, bold: false });
    y -= 134;
  });
  return physical;
}
function contentOf(page) {
  return bytesOf(page.ops.map(o => o.k === 't' ? `BT /${o.bold ? 'F2' : 'F1'} ${o.size} Tf 1 0 0 1 ${o.x} ${o.y} Tm (${esc(o.s)}) Tj ET`
    : o.k === 'l' ? `0.45 G 0.6 w ${o.x1} ${o.y1} m ${o.x2} ${o.y2} l S 0 G`
      : `q ${o.w} 0 0 ${o.h} ${o.x} ${o.y} cm /Im${o.ref || 1} Do Q`).join('\n'));
}
function build(pages) {
  const physical = layout(pages);
  let next = 5;   // 1 catalog, 2 pages, 3 font, 4 font bold
  physical.forEach(p => { p.pageId = next++; p.contentId = next++; p.imgIds = {}; [1, 2, 3].forEach(n => { if (p.imgs[n]) p.imgIds[n] = next++; }); });
  const objects = [
    { dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { dict: `<< /Type /Pages /Kids [${physical.map(p => p.pageId + ' 0 R').join(' ')}] /Count ${physical.length} >>` },
    { dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>' },
    { dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>' },
  ];
  physical.forEach(p => {
    const content = contentOf(p);
    const xo = [1, 2, 3].filter(n => p.imgIds[n]).map(n => `/Im${n} ${p.imgIds[n]} 0 R`).join(' ');
    const res = xo ? `<< /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xo} >> >>` : '<< /Font << /F1 3 0 R /F2 4 0 R >> >>';
    objects.push({ dict: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources ${res} /Contents ${p.contentId} 0 R >>` });
    objects.push({ dict: `<< /Length ${content.length} >>`, stream: content });
    [1, 2, 3].forEach(n => { if (p.imgIds[n]) { const d = (p.imgDims && p.imgDims[n]) || { w: 720, h: 260 }; objects.push({ dict: `<< /Type /XObject /Subtype /Image /Width ${d.w} /Height ${d.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.imgs[n].length} >>`, stream: p.imgs[n] }); } });
  });
  const chunks = [], offsets = [];
  let len = 0;
  const push = c => { const b = typeof c === 'string' ? bytesOf(c) : c; chunks.push(b); len += b.length; };
  push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  objects.forEach((o, i) => {
    offsets[i] = len; push(`${i + 1} 0 obj\n${o.dict}\n`);
    if (o.stream) { push('stream\n'); push(o.stream); push('\nendstream\n'); }
    push('endobj\n');
  });
  const xref = len;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join(''));
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len); let at = 0;
  chunks.forEach(c => { out.set(c, at); at += c.length; });
  return out;
}
const api = { build, layout, wrap };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PMPDF = api;
})(typeof window !== 'undefined' ? window : globalThis);
