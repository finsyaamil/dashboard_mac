const fs = require('fs');

function parseCSVRaw(text) {
  // quote-aware CSV line splitter
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const rows = [];
  for (const line of lines) {
    if (line === '') { rows.push(['']); continue; }
    const row = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQ) {
        if (c === '"') {
          if (line[i+1] === '"') { cur += '"'; i++; }
          else inQ = false;
        } else cur += c;
      } else {
        if (c === '"') inQ = true;
        else if (c === ',') { row.push(cur); cur = ''; }
        else cur += c;
      }
    }
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

function parseCSVObjects(text, headerLineIdx = 0) {
  const rows = parseCSVRaw(text);
  const header = rows[headerLineIdx].map(h => h.trim());
  const out = [];
  for (let i = headerLineIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.length === 1 && r[0].trim() === '') continue;
    const obj = {};
    for (let j = 0; j < header.length; j++) obj[header[j]] = r[j] !== undefined ? r[j] : '';
    out.push(obj);
  }
  return out;
}

function dmNum(v) {
  if (v === undefined || v === null || v === '') return 0;
  const s = String(v).replace(/\./g, '').replace(/,/g, '.');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function idNum(v) {
  if (v === undefined || v === null) return 0;
  let s = String(v).trim();
  if (s === '' || s === '-') return 0;
  let neg = false;
  if (s.startsWith('(') && s.endsWith(')')) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/\./g, '').replace(/,/g, '.');
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return neg ? -n : n;
}

function readText(p) {
  return fs.readFileSync(p, 'utf-8');
}

module.exports = { parseCSVRaw, parseCSVObjects, dmNum, idNum, readText };
