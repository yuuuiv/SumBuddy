"""Exercise exchange-specific calendar labels using only a mock portfolio."""
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright
from apk_webview import BASE, resources, route_assets


def run(browser, assets, width):
    page = browser.new_page(viewport={'width': width, 'height': 880}, is_mobile=True,
                            has_touch=True, locale='zh-CN', reduced_motion='reduce',
                            timezone_id='Europe/London', service_workers='block')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(3500)
    route_assets(page, assets)
    page.add_init_script("""window.App={appearance:()=>'b',night:()=>false,load:()=>'',ready(){},
        id:()=>crypto.randomUUID(),save(){throw Error('unexpected ledger write')}};""")
    page.goto(BASE+'index.html')
    js = page.evaluate
    js("""()=>{
      Date.now=()=>Date.parse('2027-01-02T01:00:00+08:00');
      db=LocalBook.create([{name:'钱包',b:1000}]);
      Object.assign(db,{autoPrices:false,asof:'2026-12-01',rates:{CNY:1,USD:7},
        positions:[{product:'A 股',bank:'证券',ccy:'CNY',value:10,cny:10},
                   {product:'美股',bank:'海外',ccy:'USD',value:20,cny:140}],
        securities:[{g:0,c:'600111.SH',n:'境内示例',q:1,p:10,v:10,d:'2026-12-22'},
                    {g:1,c:'DEMO',n:'海外示例',q:1,p:20,v:20,d:'2026-12-22'}],
        returnBasis:{costs:[],wallet:[],interest:[],closes:[{day:'2026-12-24',at:'2026-12-24',net:1150,USD:[7,20]}]},
        series:{fxUSD:[['2026-12-24',7],['2026-12-25',7.1]],
                sh600111:[['2026-12-24',10],['2026-12-25',11]],
                usDEMO:[['2026-12-23',20],['2026-12-24',21],['2026-12-28',22]]}});
      m=L.replay(db);PerformanceUI.reset();goto('valuation');
    }""")

    def tap(action, value):
        page.locator(f'[data-act="{action}"][data-id="{value}"]').first.click()
        assert not errors, errors
        assert js('document.documentElement.scrollWidth<=innerWidth')

    def pick(day):
        tap('pickPeriod', f'{day}|{day}')

    def closed(day, key, reason, next_day):
        tile = page.locator(f'.pcell[data-id="{day}|{day}"]')
        assert tile.locator('b').inner_text() == '休市'
        assert reason in tile.get_attribute('aria-label')
        assert 'partial' not in tile.get_attribute('class')
        assert reason in page.inner_text('.perfHero')
        assert next_day in page.inner_text(f'.valGroup[data-kind="{key}"]')
        assert '缺当日行情' not in page.inner_text('.valGroups')
        if len(sys.argv) > 2:
            page.screenshot(path=str(Path(sys.argv[2])/f'closed-{key}-{width}.png'), full_page=True)

    tap('perfScope', '1')
    pick('2027-01-01')
    closed('2027-01-01', 'cn', '元旦休市', '2027-01-04')
    assert '截至 01/02' in page.inner_text('.calFoot')
    assert '本期尚无交易日' in page.inner_text('.calFoot')
    tap('perfScope', '3')
    tap('moveMonth', '-1')
    pick('2026-12-25')
    closed('2026-12-25', 'us', '圣诞节休市', '2026-12-28')
    tap('perfMode', '1')
    closed('2026-12-25', 'us', '圣诞节休市', '2026-12-28')
    tap('perfScope', '0')
    assert '圣诞节休市' in page.inner_text('[data-kind=us] summary')
    assert '1.00' in page.inner_text('[data-kind=cn] summary')
    assert '3.00' in page.inner_text('.perfHero') and '已知部分' not in page.inner_text('.perfHero')
    tap('perfScope', '3')
    pick('2026-12-29')
    assert '缺当日行情' in page.inner_text('[data-kind=us]')
    assert '元旦休市' in js("Pricing.state('1:usDEMO')")
    js("""()=>{
      Date.now=()=>Date.parse('2027-02-15T19:00:00+08:00');
      db={...db,securities:db.securities.slice(0,1),positions:db.positions.slice(0,1),
        series:{sh600111:[['2027-02-03',10],['2027-02-04',11],['2027-02-15',12]]}};
      m=L.replay(db);PerformanceUI.reset();goto('valuation')
    }""")
    tap('perfScope', '1')
    tap('perfPreset', '5')
    page.fill('#perfFrom', '2027-02-05')
    page.locator('[data-act=perfApply]').click()
    assert '已知部分' not in page.inner_text('.perfHero')
    assert '1.00' in page.inner_text('.perfHero')
    tap('perfPreset', '5')
    page.fill('#perfTo', '2027-02-14')
    page.locator('[data-act=perfApply]').click()
    assert '区间休市' in page.inner_text('.perfHero')
    assert not errors, errors
    print('PASS: market holidays, true gaps, time zones and long closure windows', width)
    page.close()


if __name__ == '__main__':
    if sys.argv[1] == 'source':
        root = Path(__file__).resolve().parents[1]/'app/src/main/assets'
        assets = {f.name: f.read_bytes() for f in root.iterdir() if f.suffix in ('.js', '.css', '.html')}
    else:
        assets = resources(sys.argv[1])
    with sync_playwright() as pt:
        browser = pt.chromium.launch(channel='chrome', headless=True,
                                     args=['--disable-background-networking', '--disable-extensions'])
        for w in (390, 320, 412):
            run(browser, assets, w)
        browser.close()
