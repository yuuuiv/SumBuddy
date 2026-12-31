"""Run the Android image event, expense preview and valuation view in a mock book."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from apk_webview import BASE, resources, route_assets


def run(browser, assets, width):
    p = browser.new_page(viewport={'width': width, 'height': 820}, is_mobile=True,
                         has_touch=True, locale='zh-CN', reduced_motion='reduce', service_workers='block')
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(3000)
    route_assets(p, assets)
    p.add_init_script("""window.App={load:()=>sessionStorage.book||'', ready(){}, night:()=>false,
        appearance:()=>'b', save(s){sessionStorage.book=s;return true}, id:()=>crypto.randomUUID()};
        window.SheetPort={read(){throw Error('no network')},confirm(){throw Error('no writes')}};""")
    p.goto(BASE+'index.html')
    js = p.evaluate
    js("""()=>{
        const base=LocalBook.create(['上海交通卡','工资卡','储蓄卡','支付宝余额','微信零钱'].map(name=>({name,b:500})));
        const localCards=['工资卡','储蓄卡'].map((account,i)=>({account,number:'0'.repeat(12)+(i?'2002':'1001')}));
        persist({...base,localCards,asof:L.day(-5),autoPrices:false}); goto('home');
    }""")

    def tap(action):
        p.locator(f'[data-act="{action}"]').first.click()
        assert not errors, errors

    def check(image, amount, account, category, date, memo):
        before = js('sessionStorage.book')
        js("s=>receive('image',s)", image)
        assert js("page==='edit' && draft.length===1"), errors
        for field, value in dict(type='支出', amount=amount, account=account, category=category,
                                 memo=memo, date=date, ccy='CNY').items():
            assert p.input_value(f'[data-k="{field}"]') == value, field
        assert js('document.documentElement.scrollWidth<=innerWidth')
        tap('review')
        assert js("page==='review' && review.results.length===1"), errors
        assert js("review.results[0].r.net") == -float(amount)
        assert js("review.results[0].r.memo") == memo
        assert js('sessionStorage.book') == before
        tap('back')
        tap('back')
        assert js("page==='home' && !m.history.length"), errors

    date = js('L.day(-1)')
    check('交易记录\n消费记录 充值记录\n消费 -4.00元\n交易成功 '+date+' 15:30:05\n消费 -0.00元\n交易成功 '+date+' 15:18:33',
          '4.00', '上海交通卡', '交通', date, '上海公共交通卡 · 15:30:05')
    check('借记卡动账提醒\n交易金额（人民币） 支出 128.50\n交易账号/卡号 尾号1001\n交易时间 '+date+' 14:57:02\n'
          '交易类型 网上快捷支付\n动账类型 转出\n交易金额 人民币128.50\n对方账户 财付通-示例超市Z100****123X\n交易渠道 银企对接',
          '128.50', '工资卡', '购物', date, '示例超市')
    check('收支详情\n-21.32\n余额 9,588.00\n交易卡号 0000****2002\n交易账户 1000****1001\n交易时间 '+date+' 08:55:01\n'
          '业务摘要 消费\n交易场所 支付宝-示例商店\n交易金额 21.32\n分类 购物消费',
          '21.32', '储蓄卡', '购物', date, '示例商店')

    js("""()=>{
        const prev=L.day(-2),day=L.day(-1),next=L.day();
        persist({...db,rates:{CNY:1,USD:7},
          positions:[{product:'银行理财',bank:'示例银行',value:100,cny:700,ccy:'USD'}],
          securities:[{g:0,c:'TEST12',n:'示例月开',wm:true,q:100,p:1,v:100,d:prev}],
          series:{wmTEST12:[[prev,1],[next,1.01]],fxUSD:[[prev,7],[day,7],[next,7]]}});
        goto('valuation');act('pickPeriod',day+'|'+day);act('perfScope','4');
    }""")
    text = p.inner_text('.valGroup[data-kind="wealth"]')
    assert '待披露' not in text and '部分' not in text and '沿用 '+js('L.day(-2)') in text, text
    assert '¥0.00' in text and '$0.00' in text, text
    assert js('document.documentElement.scrollWidth<=innerWidth && !m.history.length')
    js("()=>goto('home')")
    rides = '交易记录\n消费记录 充值记录\n'+''.join(
        f'消费 -{amount}.00元\n交易成功 {date} {time}\n'
        for time, amount in [('19:08:03', 4), ('18:50:08', 0), ('11:13:32', 4), ('08:30:04', 4)])
    js("s=>receive('image',s)", rides)
    assert js("draft.length===1 && draft[0].transitTime==='19:08:03'")
    tap('review')
    tap('commit')
    assert js("page==='home' && m.history.length===1")
    p.reload()
    js("s=>receive('image',s)", rides)
    assert js("draft.length===1 && draft[0].transitTime==='11:13:32'")
    assert p.locator('#rideChoices').evaluate('e=>e.open')
    choices = p.locator('#rideChoices button')
    assert choices.count() == 3 and choices.nth(0).is_disabled()
    assert choices.nth(1).get_attribute('aria-pressed') == 'true'
    assert '识别 3 笔 · 已选 1 笔' in p.inner_text('#rideChoices summary')
    choices.nth(1).click()
    assert js("!draft.length && !document.querySelector('[data-act=review]')")
    choices.nth(1).click()
    if len(sys.argv) > 2:
        p.screenshot(path=str(Path(sys.argv[2])/f'rides{width}.png'))
    choices.nth(2).click()
    assert js("draft.length===2 && document.documentElement.scrollWidth<=innerWidth")
    choices.nth(1).click()
    assert js("draft.length===1 && draft[0].transitTime==='08:30:04'")
    choices.nth(1).click()
    tap('review')
    assert js("review.results.length===2 && !review.warnings.length && m.history.length===1")
    tap('commit')
    assert js("page==='home' && m.history.length===3 && m.accounts[0].b===488")
    js("s=>receive('image',s)", rides)
    assert js("page==='edit' && !draft.length && m.history.length===3")
    assert p.locator('#rideChoices button:disabled').count()==3
    assert '漏识别' in p.inner_text('body')
    tap('add')
    assert js("draft[0].account==='上海交通卡' && draft[0].category==='交通' && !draft[0].amount")
    assert not errors, errors
    print('PASS: debit card matching, historical carry, transit picker and repeat imports', width)
    p.close()


if __name__ == '__main__':
    if sys.argv[1] == 'source':
        root = Path(__file__).resolve().parents[1]/'app/src/main/assets'
        assets = {f.name: f.read_bytes() for f in root.iterdir() if f.suffix in ('.js', '.css', '.html')}
    else:
        assets = resources(sys.argv[1])
    with sync_playwright() as pt:
        b = pt.chromium.launch(channel='chrome', headless=True, args=['--disable-background-networking','--disable-extensions'])
        for w in (390, 320, 412):
            run(b, assets, w)
        b.close()
