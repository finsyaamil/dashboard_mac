const { parseCSVObjects, dmNum } = require('./lib.js');
const { resolveInvoiceDate, toISO, parseAnyDate, monthEndsBetween, daysBetween } = require('./dateutils.js');
const fs = require('fs');

const CSV_PATH = process.env.IN_PO;
const OUT_DIR = process.env.OUT_DIR;
const CHART_START = new Date(Date.UTC(2024, 0, 1)); // sentinel for unresolvable invoice dates
const _t = (process.env.TODAY_ISO || '').split('-').map(Number);
const TODAY = new Date(Date.UTC(_t[0], _t[1] - 1, _t[2]));

function run() {
  const text = fs.readFileSync(CSV_PATH, 'utf-8');
  const rows = parseCSVObjects(text);
  const macRows = rows.filter(r => (r['Entitas'] || '').trim() === 'MAC');

  // Build row-level records with full payment history
  const records = [];
  for (const r of macRows) {
    const nominalInvoice = dmNum(r['Nominal Invoice']);
    if (!(nominalInvoice > 0)) continue; // rows with no invoice amount never contribute outstanding
    const invDate = resolveInvoiceDate(r['Tanggal Invoice'], r['Tanggal PO']);
    // Some rows (financing installment schedules) carry an invoice date in the future relative to
    // "today" (e.g. pre-booked monthly installments into 2027) but are already counted as outstanding
    // today (Outstanding > 0 right now). Cap at TODAY so they appear starting at the final "today"
    // snapshot (matching AP_ITEMS/current Outstanding) without retroactively showing up in past months.
    let effDateObj = invDate || CHART_START;
    if (effDateObj > TODAY) effDateObj = TODAY;
    const dueParsed = parseAnyDate(r['Tanggal Jatuh Tempo']);
    const payments = [];
    for (let i = 1; i <= 5; i++) {
      const dStr = r[`Tanggal Pembayaran ${i}`];
      const amtStr = r[`Nominal Pembayaran ${i}`];
      const amt = dmNum(amtStr);
      if (amt > 0) {
        const pd = parseAnyDate(dStr);
        // A payment with an unparseable/blank date (rare data-entry gap) is treated as already made,
        // so it still nets against the balance consistently with the static Outstanding column.
        payments.push({ date: pd, amount: amt, alwaysCount: !pd });
      }
    }
    records.push({
      vendor: (r['Nama Vendor'] || '').trim(),
      kategori: (r['Financing/Vendor'] || '').trim() || 'Vendor',
      category1: (r['CATEGORY 1'] || '').trim(),
      ref: (r['Nomor PO'] || '').trim(),
      effDateObj,
      dueParsed,
      nominalInvoice,
      payments
    });
  }
  console.log('records with invoice amount > 0:', records.length);

  // month-end snapshots: all FULLY completed months from Jan 2024 through the month before TODAY,
  // then one final snapshot AT today (partial current month).
  const fullMonthEnds = monthEndsBetween(2024, 1, TODAY);
  const snapshots = fullMonthEnds.concat([TODAY]);
  console.log('snapshot count:', snapshots.length, 'first:', toISO(snapshots[0]), 'last:', toISO(snapshots[snapshots.length - 1]));

  const hutang_timeline = {};
  const hutang_vendor_drill = {};
  const hutang_vendor_month_detail = {};

  for (const snap of snapshots) {
    const key = toISO(snap);
    let Lama = 0, Baru = 0, Vendor = 0, Financing = 0;
    const vendorTotals = {};
    const vendorItems = {};

    for (const rec of records) {
      if (rec.effDateObj > snap) continue; // not yet invoiced as of this snapshot
      let paid = 0;
      for (const p of rec.payments) {
        if (p.alwaysCount || (p.date && p.date <= snap)) paid += p.amount;
      }
      const outstandingAsOf = rec.nominalInvoice - paid;
      if (!(outstandingAsOf > 0.5)) continue; // fully paid by this snapshot (tolerate rounding)

      const ageDays = daysBetween(rec.effDateObj, snap);
      const jenis = ageDays > 120 ? 'Hutang Lama' : 'Hutang Baru';
      if (jenis === 'Hutang Lama') Lama += outstandingAsOf; else Baru += outstandingAsOf;
      if (rec.kategori === 'Financing') Financing += outstandingAsOf; else Vendor += outstandingAsOf;

      const vname = rec.vendor || '(tanpa nama)';
      vendorTotals[vname] = (vendorTotals[vname] || 0) + outstandingAsOf;
      if (!vendorItems[vname]) vendorItems[vname] = [];
      vendorItems[vname].push({
        ref: rec.ref,
        eff_date: toISO(rec.effDateObj),
        due_date: rec.dueParsed ? toISO(rec.dueParsed) : '',
        nominal: outstandingAsOf,
        kategori: rec.kategori,
        category1: rec.category1,
        jenis
      });
    }

    hutang_timeline[key] = { Lama, Baru, Vendor, Financing };
    hutang_vendor_drill[key] = Object.entries(vendorTotals)
      .map(([name, val]) => ({ name, val }))
      .sort((a, b) => b.val - a.val);
    hutang_vendor_month_detail[key] = vendorItems;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_DIR + '/hutang_timeline.json', JSON.stringify(hutang_timeline));
  fs.writeFileSync(OUT_DIR + '/hutang_vendor_drill.json', JSON.stringify(hutang_vendor_drill));
  fs.writeFileSync(OUT_DIR + '/hutang_vendor_month_detail.json', JSON.stringify(hutang_vendor_month_detail));

  // reconciliation: last snapshot total should match sum of current AP_ITEMS outstanding
  const lastKey = toISO(TODAY);
  const lastTot = hutang_timeline[lastKey];
  console.log('last snapshot (' + lastKey + '):', lastTot, 'sum=', lastTot.Lama + lastTot.Baru);
}

run();
