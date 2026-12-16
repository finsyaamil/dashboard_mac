// Orkestrator update data dashboard MAC.
// Pakai: node update_data.js --html ../index.html --in <dir berisi piutang.csv po_credit.csv so.csv> [--now 2026-12-16T00:45:00+07:00]
// Hanya menyentuh: AR (window.__DATA__.arItems + EXTRA piutang_*), AP (apItems + EXTRA hutang_*), SO Analysis (jika berubah),
// label snapshot AR/AP, dan timestamp "Diperbarui". Bagian lain TIDAK disentuh.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const acorn = require('acorn');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const HTML = path.resolve(arg('html', '../index.html'));
const IN = path.resolve(arg('in'));
const NOW = arg('now') ? new Date(arg('now')) : new Date();
const OUT = fs.mkdtempSync('/tmp/mac_out_');

// --- tanggal/jam WIB
const fmt = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', ...opts }).formatToParts(NOW).reduce((o, p) => (o[p.type] = p.value, o), {});
const pt = fmt({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const TODAY_ISO = `${pt.year}-${pt.month}-${pt.day}`;
const MON = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const stamp = `${+pt.day} ${MON[+pt.month - 1]} ${pt.year}, ${pt.hour}:${pt.minute} WIB`;

const env = { ...process.env, OUT_DIR: OUT, TODAY_ISO,
  IN_PIUTANG: path.join(IN, 'piutang.csv'), IN_PO: path.join(IN, 'po_credit.csv'), IN_SO: path.join(IN, 'so.csv') };
for (const f of ['IN_PIUTANG', 'IN_PO', 'IN_SO']) if (!fs.existsSync(env[f])) throw new Error('input tidak ada: ' + env[f]);
for (const s of ['build_ar.js', 'build_ap.js', 'build_hutang_history.js', 'build_so.js'])
  cp.execFileSync('node', [path.join(__dirname, s)], { env, stdio: ['ignore', 'pipe', 'inherit'], cwd: __dirname });

const J = f => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8'));
const ar = J('AR_ITEMS.json'), ap = J('AP_ITEMS.json'), so = J('SO_DATA.json'), arMeta = J('ar_meta.json');
const hTl = J('hutang_timeline.json');

// --- gerbang sanity: kalau gagal, JANGAN tulis apa pun
const fail = m => { console.error('GAGAL SANITY: ' + m); process.exit(2); };
const sum = a => a.reduce((s, x) => s + x.nominal, 0);
if (ar.length < 100) fail('AR terlalu sedikit: ' + ar.length);
if (ap.length < 50) fail('AP terlalu sedikit: ' + ap.length);
if (so.rows.length < 1000) fail('SO terlalu sedikit: ' + so.rows.length);
if (!/^\d{4}-\d{2}-\d{2}$/.test(arMeta.latestKey)) fail('update_date AR tidak valid');
const hLast = hTl[TODAY_ISO]; if (!hLast) fail('timeline hutang tidak punya titik ' + TODAY_ISO);
if (Math.abs(hLast.Lama + hLast.Baru - sum(ap)) > 1) fail('timeline hutang tidak cocok dengan total AP');
if (ar.some(x => !x.eff_date || !x.due_date)) fail('AR ada tanggal kosong');
if (ap.some(x => !x.eff_date || !x.due_date)) fail('AP ada tanggal kosong');

let html = fs.readFileSync(HTML, 'utf8');
function walk(n, cb) { if (!n || typeof n.type !== 'string') return; cb(n); for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach(x => walk(x, cb)); else if (v && typeof v === 'object') walk(v, cb); } }
function objKeys(marker, finder) {
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/g; let m;
  while ((m = re.exec(html))) { if (!m[1].includes(marker)) continue; const off = m.index + m[0].indexOf(m[1]);
    const ast = acorn.parse(m[1], { ecmaVersion: 2022 }); let obj = null; walk(ast, n => { const o = finder(n, m[1]); if (o) obj = o; });
    if (obj) { const r = {}; for (const p of obj.properties) r[p.key.name || p.key.value] = { s: p.value.start + off, e: p.value.end + off }; return r; } }
  throw new Error('tidak ketemu: ' + marker);
}
const dataKeys = objKeys('window.__DATA__ = {', (n, c) => n.type === 'AssignmentExpression' && c.slice(n.left.start, n.left.end) === 'window.__DATA__' && n.right.type === 'ObjectExpression' ? n.right : null);
const extraKeys = objKeys('const EXTRA = {', n => n.type === 'VariableDeclarator' && n.id.name === 'EXTRA' && n.init && n.init.type === 'ObjectExpression' ? n.init : null);
const wexKeys = objKeys('window.__EXTRA__ = {', (n, c) => n.type === 'AssignmentExpression' && c.slice(n.left.start, n.left.end) === 'window.__EXTRA__' && n.right.type === 'ObjectExpression' ? n.right : null);
const soKeys = objKeys('const DATA = {"entities"', n => n.type === 'VariableDeclarator' && n.id.name === 'DATA' && n.init && n.init.type === 'ObjectExpression' && n.init.properties.some(p => (p.key.name || p.key.value) === 'entities') ? n.init : null);
const slice = k => html.slice(k.s, k.e);

// --- AR agregat
const AR_KEY = arMeta.latestKey; const [ay, am, ad] = AR_KEY.split('-');
const AR_LEG = `${+ad}-${MON[+am - 1]}-${ay}`;
let Lama = 0, Baru = 0; const byCust = {};
for (const x of ar) { if (x.jenis === 'Piutang Lama') Lama += x.nominal; else Baru += x.nominal; byCust[x.customer] = (byCust[x.customer] || 0) + x.nominal; }
const drill = Object.entries(byCust).sort((a, b) => b[1] - a[1]);
const tl = JSON.parse(slice(extraKeys.piutang_timeline)); tl[AR_KEY] = { Lama, Baru };
const cd = JSON.parse(slice(extraKeys.piutang_cust_drill)); cd[AR_KEY] = drill.map(([name, val]) => ({ name, val }));
const wtl = JSON.parse(slice(wexKeys.piutang_timeline)).filter(x => x.date !== AR_LEG); wtl.push({ date: AR_LEG, Lama, Baru });
const wcd = JSON.parse(slice(wexKeys.piutang_cust_drill)); wcd[AR_LEG] = drill.map(([customer, nominal]) => ({ customer, nominal }));

const repl = [
  [dataKeys.arItems, JSON.stringify(ar)], [dataKeys.apItems, JSON.stringify(ap)],
  [extraKeys.piutang_timeline, JSON.stringify(tl)], [extraKeys.piutang_cust_drill, JSON.stringify(cd)],
  [extraKeys.hutang_timeline, JSON.stringify(hTl)], [extraKeys.hutang_vendor_drill, JSON.stringify(J('hutang_vendor_drill.json'))],
  [extraKeys.hutang_vendor_month_detail, JSON.stringify(J('hutang_vendor_month_detail.json'))], [extraKeys.hutang_vendor_aging, JSON.stringify(J('hutang_vendor_aging.json'))],
  [wexKeys.piutang_timeline, JSON.stringify(wtl)], [wexKeys.piutang_cust_drill, JSON.stringify(wcd)],
];
// SO: hanya jika berubah
let soChanged = false;
for (const k of ['entities', 'sales', 'soldto', 'products', 'rows']) { const nw = JSON.stringify(so[k]); if (nw !== slice(soKeys[k])) { soChanged = true; repl.push([soKeys[k], nw]); } }
repl.sort((a, b) => b[0].s - a[0].s);
for (const [k, txt] of repl) html = html.slice(0, k.s) + txt + html.slice(k.e);

function sub(re, to) { const t = typeof to === 'function' ? to : () => to; if ((html.match(new RegExp(re.source, 'g')) || []).length !== 1) throw new Error('pola tidak unik: ' + re); html = html.replace(re, t); }
sub(/const AR_SNAPSHOT_DATE = "[^"]*";/, `const AR_SNAPSHOT_DATE = "${AR_KEY}";`);
sub(/const AP_SNAPSHOT_DATE = "[^"]*";/, `const AP_SNAPSHOT_DATE = "${TODAY_ISO}";`);
sub(/(id="shellLastUpdatedVal">)[^<]*(<)/, (m, a, b) => a + stamp + b);

// --- cek sintaks semua blok script sebelum menulis
const re = /<script\b[^>]*>([\s\S]*?)<\/script>/g; let m, bad = 0;
while ((m = re.exec(html))) { if (!m[1].trim()) continue; try { new Function(m[1]); } catch (e) { bad++; console.error('SYNTAX ERROR:', e.message); } }
if (bad) fail('syntax error di ' + bad + ' blok script');
fs.writeFileSync(HTML, html);
console.log(JSON.stringify({ ok: true, stamp, ar: { items: ar.length, total: sum(ar), snapshot: AR_KEY }, ap: { items: ap.length, total: sum(ap), snapshot: TODAY_ISO }, so: { rows: so.rows.length, changed: soChanged } }, null, 2));
