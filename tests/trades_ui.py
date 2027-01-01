"""Exercise the packaged stock screens with simulated local OCR, prices and Sheets."""
from pathlib import Path
import sys
from apk_webview import resources, route_assets, BASE
from playwright.sync_api import sync_playwright


def check(browser, assets, width, theme):
    page = browser.new_page(viewport={'width': width, 'height': 820},
                            is_mobile=True, has_touch=True, reduced_motion='reduce', locale='zh-CN')
    page.set_default_timeout(3200)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    route_assets(page, assets)
    # The fixture includes two A-share closes and a US trade. Freeze a
    # regular session in both markets, including across the reload below.
    page.add_init_script("Date.now=()=>Date.parse('2026-12-23T23:15:00+08:00')")
    page.add_init_script("""window.App={
        appearance:()=>'%s',night:()=>false,load:()=>localStorage.book||'',ready(){},
        save(s){localStorage.book=s;window.saves++;return true},
        pick(){receive('image',window.photo)}
    };window.saves=0;
    window.SheetPort={linked:()=>true,readHoldings(){
        receive('holdingRows',JSON.stringify(window.notes))
    }};""" % theme)
    page.goto(BASE + 'index.html')
    js = page.evaluate

    def snap(name):
        assert not errors, errors
        assert js("document.documentElement.scrollWidth<=innerWidth"), name
        if len(sys.argv) > 2:
            page.screenshot(path=str(Path(sys.argv[2]) / (name + str(width) + '.png')), full_page=True)

    def tap(key, value=None):
        selector = '[data-act="' + key + '"]'
        if value is not None:
            selector += '[data-id="' + value + '"]'
        page.locator(selector).first.click()
        assert not errors, errors

    js(r"""()=>{
       const prev=L.day(-1),day=L.day();
       db={...sample(),demo:false,autoPrices:false,rates:{CNY:1,USD:7},asof:prev,fxDate:prev,
         positions:[{bank:'众安',product:'美股碎股',value:2,cny:14,ccy:'USD'},
                    {bank:'示例证券',product:'股票',value:1500,cny:1500,ccy:'CNY'}],
         securities:[{g:0,c:'XYZ',n:'示例股票',q:0.02,p:100,v:2,d:prev},
           {g:1,c:'600111.SH',n:'示例甲',q:100,p:10,v:1000,d:prev,last:{feed:true,p:11,close:10.25,at:day+' 15:00:01'}},
           {g:1,c:'000001.SZ',n:'示例乙',q:100,p:5,v:500,d:prev,last:{feed:true,p:4,close:4.1,at:day+' 15:00:02'}}],
         history:[],friends:[],batches:[],accounts:[{n:'现金',ccy:'CNY',b:12}],cash:1526};
       window.photo='股票买入成交\n委托金额 XYZ（示例股票） USD 1.95\n成交详情：\nXYZ（示例股票）- 0.0196 股 @ USD\n100.4321\n请登入众安银行';
       const str=stringValue=>({effectiveValue:{stringValue}});
       window.notes=[{values:[str('众安 · 美股')]},{},{values:[str('XYZ'),str('示例股票'),{
         effectiveValue:{numberValue:0.0396},
         note:day+' 众安 · XYZ 买入 0.0196 股 @ USD 100.4321。委托 USD 1.95。原有 0.02 股，合计 0.0396 股。'}]}];
       m=L.replay(L.validate(db));goto('home');
    }""")
    assert page.locator('[data-act="valuation"]').count() == 1
    assert '+¥65.00' in page.inner_text('.dailyMove')
    tap('valuation')
    assert '+¥65.00' in page.inner_text('.total')
    assert page.locator('.valGroup summary strong').all_text_contents() == ['A 股', '基金', '美股', '理财', '汇率变动']
    page.locator('[data-kind="cn"] summary').click()
    assert '¥1,500.00' in page.inner_text('.cnValue')
    snap('mainland')
    assert '上次估值' not in page.inner_text('#view')
    tap('portfolio')
    tap('pic')
    assert js("page==='tradeEdit'&&saves===0")
    assert page.input_value('#tradeQty') == '0.0196'
    snap('fillEdit')
    tap('previewTrade')
    snap('fillPreview')
    tap('saveTrade')
    assert js("saves===0&&page==='tradeReview'")
    js("backAction()")
    assert page.input_value('#tradePrice') == '100.4321'
    tap('previewTrade')
    page.check('#ack')
    tap('saveTrade')
    assert js("page==='portfolio'&&saves===1&&db.securities[0].q===0.0396&&db.history.length===0&&m.accounts[0].b===12")
    assert js("!localStorage.book.includes('请登入')")
    snap('fillPortfolio')
    tap('tradeLog')
    tap('tradeRead')
    assert '没有可补录' in page.inner_text('#view')
    js('backAction()')
    tap('undoTrade')
    tap('confirmUndoTrade')
    assert js("saves===2&&db.securities[0].q===0.02")
    tap('tradeRead')
    tap('tradeSelect')
    assert js("saves===2&&page==='tradeReview'")
    page.check('#ack')
    tap('saveTrade')
    assert js("saves===3&&db.securities[0].q===0.0396")
    page.reload()
    assert js("db.securities[0].q===0.0396")
    js(r"""receive('image','股票买入成交\n成交详情：XYZ(示例) - 0.0196股 @ USD 100.4321\n众安银行')""")
    tap('previewTrade')
    assert '重复' in page.inner_text('#toast')
    assert js("page==='tradeEdit'&&saves===0")
    js("backAction()")
    js(r"""receive('image','股票卖出成交\n成交详情：XYZ(示例) - 0.0396股 @ USD 102.01\n众安银行')""")
    tap('previewTrade')
    page.check('#ack')
    tap('saveTrade')
    assert js("saves===1&&m.positions[0].value===0&&m.accounts[0].b===12")
    js("receive('image','股票买入成交 订单未成交')")
    assert js("page==='home'&&saves===1")
    assert not errors, errors
    page.close()
    print('PASS: OCR review, price comparison, sheet deduplication, undo, restart and sell', width, theme)


if __name__ == '__main__':
    if sys.argv[1] == 'source':
        root = Path(__file__).resolve().parents[1] / 'app/src/main/assets'
        assets = {f.name: f.read_bytes() for f in root.iterdir() if f.suffix in ('.js', '.css', '.html')}
    else:
        assets = resources(sys.argv[1])
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True, args=['--disable-background-networking'])
        for w, t in [(320, 'g'), (390, 'm'), (412, 'b')]:
            check(browser, assets, w, t)
        browser.close()
