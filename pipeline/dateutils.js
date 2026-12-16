const MONS_ID = { jan:1, feb:2, mar:3, apr:4, mei:5, jun:6, jul:7, agu:8, sep:9, okt:10, nov:11, des:12 };

function parseIndoMonDate(s) {
  if (!s) return null;
  s = String(s).trim();
  const m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const monAbbr = m[2].toLowerCase();
  const mon = MONS_ID[monAbbr];
  if (!mon) return null;
  const year = parseInt(m[3], 10);
  const d = new Date(Date.UTC(year, mon - 1, day));
  if (isNaN(d.getTime())) return null;
  return d;
}

function parseDMY(s) {
  if (!s) return null;
  s = String(s).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const mon = parseInt(m[2], 10);
  let year = parseInt(m[3], 10);
  if (year < 100) year += 2000;
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, mon - 1, day));
  if (isNaN(d.getTime())) return null;
  return d;
}

// Tries indo-month format first (dominant format for Tanggal Invoice), then D/M/Y numeric (Tanggal PO / Jatuh Tempo).
function parseAnyDate(s) {
  return parseIndoMonDate(s) || parseDMY(s);
}

function toISO(d) {
  if (!d) return '';
  if (typeof d === 'string') {
    const parsed = parseAnyDate(d);
    if (!parsed) return '';
    d = parsed;
  }
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function resolveInvoiceDate(invoiceStr, poStr) {
  return parseAnyDate(invoiceStr) || parseAnyDate(poStr) || null;
}

function monthEndsBetween(startYear, startMonth1, endDateUTC) {
  // returns array of Date (UTC, last day of month) from startYear-startMonth1 through the month BEFORE endDateUTC's month,
  // i.e. all FULLY completed months.
  const out = [];
  let y = startYear, m = startMonth1; // 1-based month
  const endY = endDateUTC.getUTCFullYear(), endM = endDateUTC.getUTCMonth() + 1;
  while (y < endY || (y === endY && m < endM)) {
    const lastDay = new Date(Date.UTC(y, m, 0)); // day 0 of next month = last day of this month
    out.push(lastDay);
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

function daysBetween(a, b) {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

module.exports = { parseIndoMonDate, parseDMY, parseAnyDate, toISO, resolveInvoiceDate, monthEndsBetween, daysBetween, MONS_ID };
