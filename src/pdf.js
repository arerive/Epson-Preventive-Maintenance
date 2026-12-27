/* Minimal PDF writer for the maintenance report form. No dependencies, so it also runs in the offline build.
   The layout follows the printed report template exactly (see sheet()/reportView() in app.js):
   logo + title/date header, two-column info table, tick-box checklist (Done / N/A / Issue Found),
   overall result checkboxes, parts used, findings box, then signature lines.
   Input is one page-data object per machine visit:
   { title, company, dateText, logo, info: [[label, value, label, value], ...],
     checklist: [[task, 'done'|'na'|'issue'|'']], checklistCols: ['Done', 'N/A', 'Issue Found'],
     resultOptions: [[key, label], ...], result, parts, notes, tech, techSign, rep, sign }
   where sign/techSign/logo are JPEG data URLs (customer/technician signature, report logo) or empty.
   Legacy { subtitle, rows: [[label, value]], checklist: [[task, 'Done'|'Issue Found']] } is still accepted.
   Output is a Uint8Array PDF (A4). */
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
  const totalW = W - 2 * M;
  const grid = [0.55, 0.65, 0.72];        // table borders, like the printed form (#9aabb6)
  const headerCol = [0.09, 0.31, 0.47];   // header rule (#174f78)
  (pages || []).forEach(pg => {
    let page = null, y = TOP;
    const newPage = () => { page = { ops: [], imgs: {} }; physical.push(page); y = TOP; };
    newPage();
    const ensure = h => { if (y - h < BOTTOM) newPage(); };
    const text = (s, x, size = 10, bold = false) => { ensure(size + 6); y -= size + 4; page.ops.push({ k: 't', s: String(s), x, y, size, bold }); };
    const blank = gap => { ensure(gap); y -= gap; };
    const textAt = (s, x, yy, size = 9.5, bold = false) => { if (String(s ?? '').trim()) page.ops.push({ k: 't', s: String(s), x: Math.round(x), y: Math.round(yy), size, bold: !!bold }); };
    const line = (x1, y1, x2, y2, wdt = 0.6, c) => page.ops.push({ k: 'l', x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), wdt, c });
    const rect = (x, yy, w, h, wdt = 0.6, c) => page.ops.push({ k: 'r', x: Math.round(x), y: Math.round(yy), w: Math.round(w), h: Math.round(h), wdt, c });
    const tick = (cx, cy, s = 1) => { line(cx - 5 * s, cy + 0.5 * s, cx - 1.5 * s, cy - 3.5 * s, 1.15); line(cx - 1.5 * s, cy - 3.5 * s, cx + 5 * s, cy + 4.5 * s, 1.15); };
    const estW = (s, size, bold) => String(s).length * size * (bold ? 0.58 : 0.54);
    const charsFor = (w, size, bold) => Math.max(4, Math.floor(w / (size * (bold ? 0.58 : 0.54))));
    const heading = s => { blank(6); text(s, M, 12.5, true); blank(1); };
    /* Header: logo top-left, title with the date on the same line, company underneath, ruled. */
    const logoImg = jpegBytes(pg.logo), logoSize = logoImg && jpegSize(logoImg);
    if (logoSize) {
      const scale = Math.min(44 / logoSize.h, 220 / logoSize.w);
      const lw = Math.max(1, Math.round(logoSize.w * scale)), lh = Math.max(1, Math.round(logoSize.h * scale));
      ensure(lh + 10); y -= lh + 6;
      page.imgs[3] = logoImg; (page.imgDims = page.imgDims || {})[3] = logoSize;
      page.ops.push({ k: 'i', ref: 3, x: M, y: Math.round(y), w: lw, h: lh });
      blank(2);
    }
    ensure(30); y -= 23;
    const titleY = y;
    textAt(pg.title || 'Preventive Maintenance Report', M, titleY, 19, true);
    if (pg.dateText || pg.date) {
      const label = 'Date: ', dateStr = String(pg.dateText || pg.date);
      const xR = W - M - estW(label, 10, false) - estW(dateStr, 10, true);
      textAt(label, xR, titleY, 10, false);
      textAt(dateStr, xR + estW(label, 10, false), titleY, 10, true);
    }
    if (pg.company) { y -= 15; textAt(pg.company, M, y, 10, false); }
    ensure(16); y -= 4; line(M, y, W - M, y, 1.5, headerCol); y -= 10;
    /* Info table: label/value pairs in two columns, empty cells still drawn. */
    let infoRows = pg.info;
    if (!infoRows || !infoRows.length) {   // legacy rows: [[label, value], ...] chunked two per row
      infoRows = [];
      (pg.rows || []).forEach((r, i) => { if (i % 2 === 0) infoRows.push([r[0], r[1], '', '']); else infoRows[infoRows.length - 1][2] = r[0], infoRows[infoRows.length - 1][3] = r[1]; });
    }
    if (infoRows.length) {
      const colWs = [Math.round(totalW * 0.19), Math.round(totalW * 0.31), Math.round(totalW * 0.19)];
      colWs.push(totalW - colWs.reduce((a, b) => a + b, 0));
      const bounds = [M]; colWs.forEach(w => bounds.push(bounds[bounds.length - 1] + w));
      infoRows.forEach(row => {
        const cells = [row[0] || '', row[1] || '', row[2] || '', row[3] || ''];
        const wrapped = cells.map((cell, i) => wrap(cell, charsFor(colWs[i] - 14, 9.5, i % 2 === 1)));
        const rowH = Math.max(21, Math.max(...wrapped.map(w => w.length)) * 13 + 9);
        ensure(rowH + 1);
        const top = y, bottom = y - rowH;
        rect(M, bottom, totalW, rowH, 0.6, grid);
        bounds.slice(1, -1).forEach(x => line(x, bottom, x, top, 0.6, grid));
        cells.forEach((cell, i) => wrapped[i].forEach((ln, li) => textAt(ln, bounds[i] + 7, top - 14 - li * 13, 9.5, i % 2 === 1)));
        y = bottom;
      });
    }
    /* Checklist table with a tick in the Done / N/A / Issue Found column. */
    if ((pg.checklist || []).length) {
      const cols = (pg.checklistCols && pg.checklistCols.length) ? pg.checklistCols : ['Done', 'N/A', 'Issue Found'];
      const tickW = 62, taskW = totalW - tickW * cols.length;
      const bounds = [M, M + taskW]; cols.forEach(() => bounds.push(bounds[bounds.length - 1] + tickW));
      const resultCol = res => {
        const r = String(res || '').trim().toLowerCase(); if (!r) return -1;
        const norm = s => s === 'n/a' ? 'na' : s;
        let idx = cols.findIndex(c => norm(String(c).trim().toLowerCase()) === norm(r));
        if (idx < 0 && r === 'done') idx = cols.findIndex(c => /done/i.test(c));
        if (idx < 0 && (r === 'na' || r === 'n/a')) idx = cols.findIndex(c => /n\/a/i.test(c));
        if (idx < 0 && r.startsWith('issue')) idx = cols.findIndex(c => /issue/i.test(c));
        return idx;
      };
      const drawHeader = () => {
        const rh = 18; ensure(rh + 1);
        const top = y, bottom = y - rh;
        rect(M, bottom, totalW, rh, 0.6, grid);
        bounds.slice(1, -1).forEach(x => line(x, bottom, x, top, 0.6, grid));
        textAt('TASK', M + 7, top - 12.5, 8.5, true);
        cols.forEach((c, i) => { const label = String(c).toUpperCase(); textAt(label, bounds[i + 1] + tickW / 2 - estW(label, 8, true) / 2, top - 12.5, 8, true); });
        y = bottom;
      };
      heading('Maintenance Checklist');
      drawHeader();
      pg.checklist.forEach(([task, result]) => {
        const lines = wrap(task, charsFor(taskW - 14, 9.5, false));
        const rh = Math.max(17, lines.length * 13 + 6);
        if (y - rh < BOTTOM) { newPage(); drawHeader(); }
        const top = y, bottom = y - rh;
        rect(M, bottom, totalW, rh, 0.6, grid);
        bounds.slice(1, -1).forEach(x => line(x, bottom, x, top, 0.6, grid));
        lines.forEach((ln, li) => textAt(ln, M + 7, top - 12 - li * 13, 9.5, false));
        const ci = resultCol(result);
        if (ci >= 0) tick(bounds[ci + 1] + tickW / 2, (top + bottom) / 2, 1);
        y = bottom;
      });
    }
    /* Overall result: checkbox + label for each option, ticking the selected one. */
    if ((pg.resultOptions || []).length) {
      heading('Overall Result');
      ensure(18); y -= 15;
      let baseline = y, x = M;
      pg.resultOptions.forEach(opt => {
        const key = Array.isArray(opt) ? opt[0] : opt, label = String(Array.isArray(opt) ? opt[1] : opt);
        const need = 13 + estW(label, 9.5, false) + 18;
        if (x > M && x + need > W - M) { x = M; y -= 16; baseline = y; }
        rect(x, baseline - 3, 9, 9, 0.8);
        if (String(pg.result ?? '') === String(key) || String(pg.result ?? '') === label) tick(x + 4.5, baseline + 1.5, 0.75);
        textAt(label, x + 13, baseline, 9.5, false);
        x += need;
      });
      y = baseline - 6;
    }
    /* Parts / Consumables Used */
    heading('Parts / Consumables Used');
    wrap(pg.parts, charsFor(totalW - 14, 9.5, false)).forEach(ln => { if (String(ln).trim()) text(ln, M, 9.5, false); else blank(13); });
    /* Findings And Follow-Up Notes: the notes inside a box (the box continues on the next page if the notes are long). */
    if (y - 150 < BOTTOM) newPage();
    heading('Findings And Follow-Up Notes');
    const noteLines = wrap(pg.notes, charsFor(totalW - 14, 9.5, false));
    let idx = 0, firstSeg = true;
    while (idx < noteLines.length) {
      if (y - 8 - BOTTOM < 24) { newPage(); continue; }
      const top = y - 8, avail = top - BOTTOM;
      const take = Math.min(Math.max(1, Math.floor((avail - 12) / 13)), noteLines.length - idx);
      let segH = take * 13 + 12;
      if (firstSeg && idx + take === noteLines.length) segH = Math.max(78, segH);
      if (segH > avail) segH = avail;
      const bottom = top - segH;
      rect(M, bottom, totalW, segH, 0.7, grid);
      noteLines.slice(idx, idx + take).forEach((ln, li) => textAt(ln, M + 7, top - 16 - li * 13, 9.5, false));
      y = bottom; idx += take; firstSeg = false;
      if (idx < noteLines.length) newPage();
    }
    /* Signatures: images above the lines, technician left and customer right, kept together. */
    blank(28); ensure(96);
    const lineY = y - 58, rightX = W - M - 210;
    const techImg = jpegBytes(pg.techSign), custImg = jpegBytes(pg.sign);
    const putImg = (img, ref, x) => { if (!img) return; page.imgs[ref] = img; const d = jpegSize(img); if (d) (page.imgDims = page.imgDims || {})[ref] = d; page.ops.push({ k: 'i', ref, x, y: Math.round(lineY + 6), w: 150, h: 48 }); };
    putImg(techImg, 2, M);
    putImg(custImg, 1, rightX);
    line(M, lineY, M + 210, lineY, 0.8);
    line(rightX, lineY, W - M, lineY, 0.8);
    textAt(wrap(`Technician: ${pg.tech || ''}`, 40)[0], M, lineY - 16, 10, false);
    textAt(`Date:${pg.dateText ? ' ' + pg.dateText : ''}`, M, lineY - 30, 10, false);
    textAt(wrap(`Customer: ${pg.rep || ''}`, 40)[0], rightX, lineY - 16, 10, false);
    textAt(`Date:${pg.dateText ? ' ' + pg.dateText : ''}`, rightX, lineY - 30, 10, false);
    y = lineY - 36;
  });
  return physical;
}
function contentOf(page) {
  const stroke = o => `${o.c ? `${o.c[0]} ${o.c[1]} ${o.c[2]} RG ` : ''}${o.wdt || 0.6} w `;
  const reset = o => o.c ? ' 0 0 0 RG' : '';
  return bytesOf(page.ops.map(o => o.k === 't' ? `BT /${o.bold ? 'F2' : 'F1'} ${o.size} Tf 1 0 0 1 ${o.x} ${o.y} Tm (${esc(o.s)}) Tj ET`
    : o.k === 'l' ? `${stroke(o)}${o.x1} ${o.y1} m ${o.x2} ${o.y2} l S${reset(o)}`
      : o.k === 'r' ? `${stroke(o)}${o.x} ${o.y} ${o.w} ${o.h} re S${reset(o)}`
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
