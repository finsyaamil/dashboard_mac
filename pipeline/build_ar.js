const fs = require('fs');
const csv = require('csv-parse/sync');
const { parseAnyDate, toISO } = require('./dateutils.js');

const FILE = process.env.IN_PIUTANG;
const OUT = process.env.OUT_DIR;

function dmNum(v) {
  if (v === undefined || v === null || v === '') return 0;
  const s = String(v).trim().replace(/\./g, '').replace(/,/g, '.');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

// due_date column is numeric dash format DD-MM-YYYY (NOT the "DD-Mon-YYYY" format parseAnyDate
// already handles for Effective Date / update_date). Add a dedicated parser for it.
function parseDMYDash(s) {
  if (!s) return null;
  s = String(s).trim();
  const m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const mon = parseInt(m[2], 10);
  const year = parseInt(m[3], 10);
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, mon - 1, day));
  return isNaN(d.getTime()) ? null : d;
}

const monthsId = { Jan:'01',Feb:'02',Mar:'03',Apr:'04',Mei:'05',May:'05',Jun:'06',Jul:'07',Agu:'08',Aug:'08',Sep:'09',Okt:'10',Oct:'10',Nov:'11',Des:'12',Dec:'12' };
function parseUpdateDateKey(s) {
  s = (s || '').trim();
  if (!s) return '';
  const parts = s.split('-');
  if (parts.length === 3 && monthsId[parts[1]]) {
    let yr = parts[2];
    if (yr.length === 2) yr = '20' + yr;
    return `${yr}-${monthsId[parts[1]]}-${parts[0].padStart(2, '0')}`;
  }
  return s;
}

function run() {
  const text = fs.readFileSync(FILE, 'utf-8');
  const rows = csv.parse(text, { columns: true, skip_empty_lines: true, bom: true });
  console.log('total rows:', rows.length);

  // resolve latest update_date batch
  let latestKey = '';
  for (const r of rows) {
    const k = parseUpdateDateKey(r['update_date']);
    if (k > latestKey) latestKey = k;
  }
  console.log('latest update_date key:', latestKey);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/ar_meta.json`, JSON.stringify({ latestKey }));
  const latestRows = rows.filter(r => parseUpdateDateKey(r['update_date']) === latestKey);
  console.log('rows in latest batch:', latestRows.length);

  const macRows = latestRows.filter(r => (r['Entitas'] || '').trim() === 'PT MAC');
  console.log('PT MAC rows in latest batch:', macRows.length);

  const arItems = [];
  let noEff = 0, noDue = 0;
  for (const r of macRows) {
    const customer = (r['Customer'] || '').trim();
    const nominal = dmNum(r['sum Outstanding Payment IDR']);
    if (!customer || !(nominal > 0)) continue;

    const effParsed = parseAnyDate(r['Effective Date']);
    const eff_date = effParsed ? toISO(effParsed) : '';
    const dueParsed = parseDMYDash(r['due_date']);
    const due_date = dueParsed ? toISO(dueParsed) : '';
    if (!eff_date) noEff++;
    if (!due_date) noDue++;

    const aging2 = (r['aging2'] || '').trim();
    // ~69 rows (fresh invoices, this-batch eff_date) arrive with blank "jenis piutang" /
    // blank aging2 in the source (not yet classified upstream). Fall back to the same
    // old/new rule already used for AP (aging2 in the two oldest buckets => "Lama").
    let jenis = (r['jenis piutang'] || '').trim();
    if (!jenis) {
      jenis = (aging2 === '05_120-360' || aging2 === '06_> 360') ? 'Piutang Lama' : 'Piutang Baru';
    }

    arItems.push({
      entitas: '',
      sales: (r['Nama Sales'] || '').trim(),
      customer,
      kategori: (r['Kategori'] || '').trim().toUpperCase(),
      nominal,
      aging2,
      jenis,
      ref: (r['Remarks'] || '').trim(),
      eff_date,
      due_date
    });
  }
  console.log('AR_ITEMS (customer & nominal>0):', arItems.length);
  console.log('items with blank eff_date:', noEff, 'blank due_date:', noDue);
  console.log('total outstanding:', arItems.reduce((s, x) => s + x.nominal, 0));

  const byKat = {};
  for (const it of arItems) byKat[it.kategori] = (byKat[it.kategori] || 0) + it.nominal;
  console.log('by kategori:', byKat);

  const byJenis = {};
  for (const it of arItems) byJenis[it.jenis] = (byJenis[it.jenis] || 0) + it.nominal;
  console.log('by jenis:', byJenis);

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/AR_ITEMS.json`, JSON.stringify(arItems));
  console.log('wrote', `${OUT}/AR_ITEMS.json`);
}

run();
