const { parseCSVObjects, dmNum } = require('./lib.js');
const { resolveInvoiceDate, toISO, parseAnyDate } = require('./dateutils.js');
const fs = require('fs');

const CSV_PATH = process.env.IN_PO;
const OUT_DIR = process.env.OUT_DIR;

function jenisFromAging2(a) {
  return (a === '05_120-360' || a === '06_> 360') ? 'Hutang Lama' : 'Hutang Baru';
}

function run() {
  const text = fs.readFileSync(CSV_PATH, 'utf-8');
  const rows = parseCSVObjects(text);
  const macRows = rows.filter(r => (r['Entitas'] || '').trim() === 'MAC');
  console.log('total rows:', rows.length, 'MAC rows:', macRows.length);

  const apItems = [];
  for (const r of macRows) {
    const outstanding = dmNum(r['Outstanding']);
    if (!(outstanding > 0)) continue;
    const kategori = (r['Financing/Vendor'] || '').trim() || 'Vendor';
    const aging2 = (r['aging2'] || '').trim();
    const invDate = resolveInvoiceDate(r['Tanggal Invoice'], r['Tanggal PO']);
    const eff_date = invDate ? toISO(invDate) : toISO(r['Tanggal PO']);
    const dueParsed = parseAnyDate(r['Tanggal Jatuh Tempo']);
    const due_date = dueParsed ? toISO(dueParsed) : '';
    apItems.push({
      entitas: '',
      vendor: (r['Nama Vendor'] || '').trim(),
      kategori,
      nominal: outstanding,
      aging2,
      jenis: jenisFromAging2(aging2),
      ref: (r['Nomor PO'] || '').trim(),
      eff_date,
      due_date,
      category1: (r['CATEGORY 1'] || '').trim()
    });
  }
  console.log('AP_ITEMS (outstanding>0):', apItems.length);
  console.log('total outstanding:', apItems.reduce((s, x) => s + x.nominal, 0));

  // hutang_vendor_aging: per vendor, bucket by aging2
  const BUCKETS = ['01_< 45', '02_45-60', '03_61-90', '04_91-120', '05_120-360', '06_> 360'];
  const aging = {};
  for (const it of apItems) {
    const v = it.vendor || '(tanpa nama)';
    if (!aging[v]) {
      aging[v] = {};
      for (const b of BUCKETS) aging[v][b] = 0;
      aging[v]._total = 0;
    }
    const bucket = BUCKETS.includes(it.aging2) ? it.aging2 : null;
    if (bucket) aging[v][bucket] += it.nominal;
    aging[v]._total += it.nominal;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_DIR + '/AP_ITEMS.json', JSON.stringify(apItems));
  fs.writeFileSync(OUT_DIR + '/hutang_vendor_aging.json', JSON.stringify(aging));

  // sanity: kategori breakdown
  const byKat = {};
  for (const it of apItems) byKat[it.kategori] = (byKat[it.kategori] || 0) + it.nominal;
  console.log('by kategori:', byKat);

  // sanity: how many rows had unresolvable eff_date
  const noEff = apItems.filter(x => !x.eff_date).length;
  const noDue = apItems.filter(x => !x.due_date).length;
  console.log('items with blank eff_date:', noEff, 'blank due_date:', noDue);
}

run();
