"""Smoke-test the packaged UI in Chromium using the WebView allowlist in the APK."""
import argparse
import re
from zipfile import ZipFile

from playwright.sync_api import sync_playwright


BASE = "https://appassets.androidplatform.net/"
MIME = {"html": "text/html", "css": "text/css", "js": "application/javascript"}


def resources(path):
    # Read the generated BuildConfig string from the release, independently of the source tree.
    with ZipFile(path) as apk:
        lists = {m.decode() for part in apk.namelist() if re.fullmatch(r"classes\d*\.dex", part)
                 for m in re.findall(rb"index\.html(?:,[\w-]+\.(?:js|css))+\x00", apk.read(part))}
        assert len(lists) == 1, "Expected one compiled WebView allowlist"
        names = lists.pop().rstrip("\0").split(",")
        return {name: apk.read("assets/" + name) for name in names}


def route_assets(page, assets):
    served = set()

    def serve(route):
        url = route.request.url
        name = url[len(BASE):]
        if not url.startswith(BASE) or name not in assets:
            return route.abort()
        served.add(name)
        mime = MIME[name.rsplit(".", 1)[1]]
        route.fulfill(body=assets[name], content_type=mime + "; charset=UTF-8")

    page.route("**/*", serve)
    return served


def check(browser, assets):
    page = browser.new_page(viewport={"width": 390, "height": 800}, is_mobile=True,
                            has_touch=True, reduced_motion="reduce", service_workers="block")
    page.set_default_timeout(4000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    served = route_assets(page, assets)
    page.add_init_script("""window.App = {
        load:()=>'', appearance:()=> 'auto-b', night:()=>false, hasHistory:()=>false,
        save(){throw Error('Unexpected local save')}
    };
    window.SheetPort = {
        read(){receive('sheetRows',JSON.stringify(window.cloud))},
        stage(s){window.staged=JSON.parse(s);return 'test'},
        dismiss(){window.staged=null},
        confirm(){throw Error('Unexpected write')}
    };""")
    page.goto(BASE + "index.html")
    requested = page.evaluate("""() => ['index.html', ...Array.from(
        document.querySelectorAll('link[href],script[src]'),
        el => el.getAttribute('src') || el.getAttribute('href'))]""")
    assert served == set(requested) == set(assets), (set(requested) - served, set(assets) - served)
    assert page.evaluate("typeof SubscriptionSync === 'object' && typeof FxUI === 'object'")
    page.evaluate("""()=>{
        const head = obj => Object.assign([], obj);
        const plan = id => Subscriptions.plan({id,name:id,status:'active',ccy:'CNY',
            amount:10,cycle:'month',next:'2028-01-10',account:'',note:''});
        window.cloud = [[head({7:'状态',15:'交易编号'})],[head({6:'实收金额',13:'订单编号'})],
            [[.006,.016]],[['钱包','CNY',0,'正常']],
            [head({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})],
            [SubscriptionSync.fields,SubscriptionSync.encode(plan('remote'))]];
        db={...sample(),demo:false,orders:[],friends:[],subscriptions:[plan('local')],
            sheet14:Reconcile.bind(cloud.slice(0,4))};
        m=L.replay(db);goto('home');
    }""")

    def tap(key):
        page.locator('[data-act="' + key + '"]').first.click()
        assert not errors, errors

    for action in ("sheet", "sheetSubs"):
        if action == "sheetSubs":
            tap("subs")
        tap(action)
        assert page.evaluate("window.staged?.length===1 && staged[0].id==='local'")
        assert "remote" in page.locator("body").inner_text()
        assert page.locator('[data-act="sheetConfirm"]').is_visible()
        tap("sheetBack")
        assert page.evaluate("!window.staged && db.subscriptions.length===1")
    page.evaluate("() => start([{}])")
    page.select_option('[data-k="ccy"]', 'JPY')
    assert page.locator('[data-act="fxChoice"][data-id="four"]').is_visible()
    page.evaluate("""()=>{
        App.id=()=> 'test-pair';
        db.accounts.push({n:'日元账户',ccy:'JPY',b:0});
        db.rates.JPY=.05;
        m=L.replay(db);start([{}]);
    }""")
    page.select_option('[data-k="type"]','转账')
    page.select_option('[data-k="ccy"]','CNY')
    page.select_option('[data-k="account"]','工资卡')
    page.fill('[data-k="amount"]','200')
    page.select_option('[data-k="legCcy"]','JPY')
    page.fill('[data-k="legAmount"]','4100')
    page.select_option('[data-k="target"]','日元账户')
    tap("review")
    assert page.evaluate("page==='review'"), page.inner_text('#toast')
    assert '4,100' in page.inner_text('.transferDetail')
    assert page.evaluate("review.results[0].r.net===0 && review.results[0].r.legCcy==='JPY'")
    assert not errors, errors
    page.close()
    print(f"PASS: {len(assets)} packaged assets, both sync previews, cancel and JPY controls")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("apk")
    parser.add_argument("--channel")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel=args.channel, headless=True)
        check(browser, resources(args.apk))
        browser.close()
