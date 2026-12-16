# Pipeline update data dashboard MAC

Memperbarui `index.html` dari 3 CSV (tab "data" masing-masing sheet Drive):
`piutang.csv` (Data Piutang MAC Resume 2026), `po_credit.csv` (PO Credit Source Data Dashboard), `so.csv` (2018-2026_SO_Related_MAC).

    cd pipeline && npm install
    node update_data.js --html ../index.html --in <folder csv>
    python3 verify_pages.py ../index.html     # harus keluar "SEMUA HALAMAN BERSIH"

Yang diperbarui: AR, AP (termasuk tren/drill hutang), SO Analysis (bila berubah), label snapshot AR/AP, dan timestamp "Diperbarui".
Skrip berhenti tanpa menulis apa pun bila gerbang sanity gagal. Bagian Cash Management, P&L, Balance Sheet, Omzet tidak disentuh.
