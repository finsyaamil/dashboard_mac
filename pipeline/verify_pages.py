import asyncio, json, sys
from playwright.async_api import async_playwright

pages = ["dash-budget","dash-cashmgmt","dash-analysis","dash-ap","dash-balancesheet","dash-pnl","dash-finratio","dash-ar"]

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        errors = []
        def on_console(msg):
            if msg.type == "error":
                txt = msg.text
                if "ERR_TUNNEL_CONNECTION_FAILED" in txt or "net::ERR" in txt:
                    return
                errors.append(f"[console] {txt}")
        page.on("pageerror", lambda exc: errors.append(f"[pageerror] {exc}"))
        page.on("console", on_console)

        await page.add_init_script("""
            window.Chart = function(){ return { destroy: ()=>{}, update: ()=>{}, data:{datasets:[]}, options:{} }; };
            window.Chart.register = () => {};
        """)

        await page.goto("file://" + __import__("os").path.abspath(__import__("sys").argv[1]) + "", wait_until="networkidle", timeout=60000)
        await page.wait_for_timeout(1500)

        results = {}
        for pg in pages:
            errors.clear()
            try:
                el = await page.query_selector(f'[data-page="{pg}"]')
                if el:
                    await el.click()
                else:
                    await page.evaluate(f"document.querySelector('[data-page=\"{pg}\"]')?.click()")
                await page.wait_for_timeout(1200)
            except Exception as e:
                results[pg] = f"CLICK FAILED: {e}"
                continue
            body_text = await page.inner_text("body")
            issues = [bad for bad in ["NaN", "undefined", "Invalid Date"] if bad in body_text]
            results[pg] = {"errors": list(errors), "text_issues": issues}

        print(json.dumps(results, indent=2))
        await browser.close()
        bad=[k for k,v in results.items() if not isinstance(v,dict) or v['errors'] or v['text_issues']]
        if bad:
            print('GAGAL:',bad); raise SystemExit(1)
        print('SEMUA HALAMAN BERSIH')

asyncio.run(main())
