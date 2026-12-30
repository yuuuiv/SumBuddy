"""Seller receipt drafts via the same image event used by the Android bridge."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from apk_webview import BASE, resources, route_assets


def run(browser, assets, width):
    p = browser.new_page(viewport={'width': width, 'height': 820}, is_mobile=True,
                         has_touch=True, locale='zh-CN', reduced_motion='reduce', service_workers='block')
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(2500)
    route_assets(p, assets)
    p.add_init_script("""window.App={load:()=>sessionStorage.book||'', ready(){}, night:()=>false,
        appearance:()=>'b', save(s){sessionStorage.book=s;return true}, id:()=>crypto.randomUUID()};
        window.SheetPort={read(){throw Error('no network')},confirm(){throw Error('no writes')}};""")
    p.goto(BASE+'index.html')
    js = p.evaluate
    js("""()=>{
        const base=LocalBook.create([{name:'微信零钱',b:0},{name:'支付宝余额',b:0}]);
        persist({...base,autoPrices:false});goto('home');
    }""")
    date = js('L.day()')
    order = '1000000000000000555'
    desc = '交易成功\n发货凭证 查看详情\nhttps://example.test/event/123\n演示商品 ￥20.00\nx 2\n'
    tail = ('\n订单编号 ^ '+order+' 复制\n交易快照\n支付宝交易号 12345678901234567890 复制\n1111'
            '\n买家昵称 测试\n下单时间 '+date+' 11:00:00\n付款时间 '+date+' 11:01:00\n发货时间 '+date+' 11:02:00')
    first = desc+'预估到手 ￥39.76'+tail+'\n成交时间 '+date+' 11:04:30\n联系买家'
    second = desc+'成交价 （已到达您的支付宝100****11） ￥40.00'+tail+'\n联系买家'

    def check(want):
        assert not errors, errors
        assert js('page') == want, (want, js('page'), p.inner_text('#toast'), p.inner_text('#view')[-200:])
        assert js("document.documentElement.scrollWidth<=innerWidth"), (width, want)

    def tap(action, want, value=None):
        selector = f'[data-act="{action}"]'+('' if value is None else f'[data-id="{value}"]')
        p.locator(selector).first.click()
        check(want)

    def photo(text, want='localForm'):
        js("s=>receive('image',s)", text)
        check(want)

    def save(before):
        tap('localPreview', 'localReview')
        assert js('m.history.length') == before
        tap('localCommit', 'localReview')
        assert js('m.history.length') == before
        p.check('#ack')
        tap('localCommit', 'friends')
        assert js("m.history.length") == before+1
        assert js("m.orders.length===0 && Sales.location().filter==='已到账'")

    val = lambda key: p.input_value('#ob-'+key)
    photo(first)
    assert (val('status'), val('amount'), val('received'), val('account')) == ('已到账', '40', '39.36', '支付宝余额')
    assert val('tier') == '鱼小铺' and '39.76' in p.inner_text('#receivedHint') and '1.6%' in p.inner_text('#receivedHint') and '11:04:30' in p.inner_text('#view')
    tap('back', 'home')
    assert js('m.cash===0 && !m.history.length')
    photo(second)
    assert (val('status'), val('qty'), val('unit'), val('paidOn')) == ('已到账', '2', '20', date)
    assert val('account') == '支付宝余额' and val('received') == '39.36'
    assert '估算' in p.inner_text('#receivedHint') and '暂填今天' in p.inner_text('#view')
    if len(sys.argv)>2:
        p.screenshot(path=str(Path(sys.argv[2])/f'paid-{width}.png'), full_page=True)
    save(0)
    assert js('m.cash===39.36 && m.accounts[1].b===39.36 && db.orders.length===1')
    photo(first, 'friends')
    assert '未重复' in p.inner_text('#toast')
    assert js("m.history.length===1 && !sessionStorage.book.includes('100****11')")
    tap('local-order', 'localForm')
    p.fill('#ob-title', '测试书籍')
    p.fill('#ob-id', '3'*19)
    p.fill('#ob-unit', '10')
    p.fill('#ob-qty', '2')
    p.select_option('#ob-status', '已到账')
    assert val('received') == '19.68'
    p.select_option('#ob-tier', '普通')
    assert val('received') == '19.88'
    p.select_option('#ob-tier', '无忧卖')
    assert val('received') == '' and '至少 2%' in p.inner_text('#receivedHint')
    p.fill('#ob-received', '19.83')
    p.select_option('#ob-tier', '普通')
    p.select_option('#ob-status', '待发货')
    assert not p.locator('#ob-received').count()
    p.select_option('#ob-status', '已到账')
    assert val('received') == '19.83' and val('title') == '测试书籍'
    tap('localPreview', 'localReview')
    tap('back', 'localForm')
    assert val('received') == '19.83'
    save(1)
    assert js('m.cash===59.19 && m.history[1].amount===19.83')
    tap('tab', 'home', 'home')
    tap('manual', 'edit')
    p.select_option('[data-k=type]', '闲鱼到账')
    tap('xyNewPaid', 'localForm')
    assert val('status') == '已到账'
    p.fill('#ob-id', '4'*19)
    p.fill('#ob-title', '手动补录')
    p.fill('#ob-amount', '10')
    assert val('received') == '9.84'
    save(2)
    assert js('m.cash===69.03')
    js("""() => {
        const data=LocalBook.addOrder(db,{id:'7'.repeat(19),status:'待发货',account:'支付宝余额',
            title:'已有订单',unit:20,qty:2,amount:40,tier:'鱼小铺'});
        persist(data);goto('friends');
    }""")
    photo(second.replace(order, '7'*19))
    assert '匹配待收订单' in p.inner_text('#view') and val('received') == '39.36'
    save(3)
    assert js('m.cash===108.39 && db.orders.length===4')
    tap('local-order', 'localForm')
    p.fill('#ob-title', '原待收单')
    p.fill('#ob-id', '8'*19)
    p.fill('#ob-amount', '20')
    tap('localPreview', 'localReview')
    tap('localCommit', 'friends')
    assert js('m.cash===108.39 && m.orders.length===1')
    tap('xyFocus', 'detail')
    tap('editOrder', 'localForm')
    p.select_option('#ob-status', '已到账')
    save(4)
    assert js('m.cash===128.07 && db.orders.length===5')
    assert not errors, errors
    print('PASS', width, 'receipt layouts, draft, manual entry, matching, fee overrides, single settlement and duplicate protection')
    p.close()


if __name__ == '__main__':
    if sys.argv[1] == 'source':
        root = Path(__file__).resolve().parents[1]/'app/src/main/assets'
        assets = {f.name: f.read_bytes() for f in root.iterdir() if f.suffix in ('.js', '.css', '.html')}
    else:
        assets = resources(sys.argv[1])
    with sync_playwright() as pt:
        b = pt.chromium.launch(channel='chrome', headless=True, args=['--disable-background-networking', '--disable-extensions', '--no-first-run'])
        for w in (390, 320, 412):
            run(b, assets, w)
        b.close()
