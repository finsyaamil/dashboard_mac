const fs = require('fs');
const csv = require('csv-parse/sync');


const OUT = process.env.OUT_DIR;
const FILE = process.env.IN_SO;

const text = fs.readFileSync(FILE, 'utf-8');
const rows = csv.parse(text, { columns: true, skip_empty_lines: true });

function idNum(s) {
  if (s === undefined || s === null || s === '') return 0;
  s = String(s).trim();
  if (s === '') return 0;
  s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
// total_cost/gross_profit columns are corrupted into "DD/MM/NNNNN"-style strings in the
// source export (same corruption present in the prior MAC upload too); replicate the
// established deployed parsing exactly: take the integer before the first '/'.
function dateCorruptedNum(s) {
  if (s === undefined || s === null || s === '') return 0;
  s = String(s).trim();
  if (!s) return 0;
  const part = s.split('/')[0];
  const n = parseInt(part, 10);
  return isNaN(n) ? 0 : n;
}

const entities = [];
const sales = [];
const soldto = [];
const products = [];
const entityIdx = new Map(), salesIdx = new Map(), soldtoIdx = new Map(), productIdx = new Map();
function idxOf(arr, map, val) {
  if (map.has(val)) return map.get(val);
  const i = arr.length; arr.push(val); map.set(val, i); return i;
}

const outRows = [];
let filteredOut = 0;
let noPeriod = 0, noPeriodBruto = 0, noPeriodNetto = 0;
for (const r of rows) {
  const entity = (r['Entity'] || '').trim();
  if (entity !== 'MEDIAQU') { filteredOut++; continue; }
  const salesVal = (r['Sales'] || '').trim();
  const soldtoVal = (r['Sold_To'] || '').trim();
  const productVal = (r['Description1'] || '').trim();
  const year = parseInt(r['year'], 10);
  const month = parseInt(r['month'], 10);
  const bruto = idNum(r['bruto']);
  const netto = idNum(r['netto']);
  const totalCost = dateCorruptedNum(r['total_cost']);
  const grossProfit = dateCorruptedNum(r['gross_profit']);
  const qty = idNum(r['qty']);

  // Source rows with no 'year'/'month' at all (and no date/first_purchase/
  // last_purchase/update_date either) cannot be mapped to any period — they
  // would render as "NaN" in the year/month-driven UI (dropdowns, table
  // headers, "2024-NaN" range labels). Exclude them rather than inject NaN.
  if (isNaN(year) || isNaN(month)) {
    noPeriod++; noPeriodBruto += bruto; noPeriodNetto += netto;
    continue;
  }

  const eI = idxOf(entities, entityIdx, entity);
  const sI = idxOf(sales, salesIdx, salesVal);
  const stI = idxOf(soldto, soldtoIdx, soldtoVal);
  const pI = idxOf(products, productIdx, productVal);

  outRows.push([eI, sI, stI, pI, year, month, bruto, netto, totalCost, grossProfit, qty]);
}

const DATA = { entities, sales, soldto, products, rows: outRows };
fs.writeFileSync(`${OUT}/SO_DATA.json`, JSON.stringify(DATA));
console.log('total CSV rows:', rows.length, 'MEDIAQU filtered out (other entities):', filteredOut, 'kept:', outRows.length);
console.log('excluded (no year/month/date at all):', noPeriod, 'bruto:', noPeriodBruto, 'netto:', noPeriodNetto);
console.log('entities:', entities, 'sales:', sales, 'soldto count:', soldto.length, 'products count:', products.length);
console.log('sample rows:', outRows.slice(0, 3));
