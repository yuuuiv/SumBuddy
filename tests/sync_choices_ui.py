"""Use fictitious orders, a mock bridge and the packaged WebView assets."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from apk_webview import BASE, resources, route_assets


def run(browser, assets, width, tone):
    page = browser.new_page(viewport={'width': width, 'height': 850}, is_mobile=True,
                            has_touch=True, reduced_motion='reduce', locale='zh-CN', service_workers='block')
    route_assets(page, assets)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(3000)
    page.add_init_script("""window.App={load:()=>'',appearance:()=>'%s',night:()=>false,
        save(s){window.saved=JSON.parse(s);return true}};
        window.SheetPort={
          read(){receive('sheetRows',JSON.stringify(cloud))},
          dismiss(){window.stage=null},
          stage(s){if(window.stage)throw Error('duplicate stage');window.stage=JSON.parse(s);return 'ticket'},
          confirm(ref){
            if(ref!=='ticket')throw Error('unknown ticket');
            for(const op of window.stage){
              if(op.kind!=='friendEdit')throw Error('unexpected write');
              const r=cloud[4][op.row-5];
              r[8]=op.nativeAmount;r[9]=op.bookFx;r[10]=r[12]=op.amount;
            }
            window.sent=window.stage;window.stage=null;
            receive('sheetDone',JSON.stringify(cloud));
          }}""" % tone)
    page.goto(BASE+'index.html')
    js = page.evaluate
    js("""()=>{
      const head=x=>Object.assign([],x);
      window.cloud=[[head({7:'状态',15:'交易编号'})],[head({6:'实收金额',13:'订单编号'})],
        [[.006,.016]],[['钱包','CNY',100,'正常']],
        [head({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})]];
      let d=LocalBook.create([{name:'钱包',b:100}]);
      while(cloud[4].length<1265)cloud[4].push([]);
      for(const [i,person] of ['小林','晴子','晴日旅行社'].entries()){
        const title='春日旅行 · 往返车票',uid='sample-'+i;
        d=LocalBook.addFriend(d,{person,title,dir:'收',ccy:'JPY',amount:15000,fxMode:'custom',fx:.042123456},uid);
        cloud[4].push(head({0:person,1:title,6:'应收',8:15000,9:.04,10:600,11:0,12:600,13:'待收',
            16:'期初往来',17:'LOC-'+uid,23:'有效',24:'收｜'+person+'｜'+title}));
      }
      d.localCorrections=d.friends.map(f=>({id:f.id,kind:'friend'}));
      d.sheet14=Reconcile.bind(L.copy(cloud));d.autoPrices=false;
      db=d;m=L.replay(db);goto('home');
    }""")
    def tap(k, idx=0):
        page.locator('[data-act="'+k+'"]').nth(idx).click()
        assert not errors, errors
        assert js("document.body.scrollWidth<=innerWidth && [...document.querySelectorAll('.rateSide,.compareHead,.compareBulk,.compareResult')].every(x=>x.scrollWidth<=x.clientWidth+1)")

    def shot(name):
        if len(sys.argv)>2:
            page.screenshot(path=str(Path(sys.argv[2])/(name+str(width)+'.png')))
    tap('sheet')
    assert '仅汇率不同 · 3' in page.inner_text('#view') and 'LOC-' not in page.inner_text('#view')
    assert not page.locator('[data-act="sheetConfirm"]').count()
    shot('rates')
    tap('ratesPhone')
    tap('claimSheet',1)
    assert page.locator('[aria-pressed="true"].rateSide').count()==3
    assert not js("!!window.sent || !!window.saved || !!window.stage")
    js("window.scrollTo(0,0)")
    shot('choice')
    tap('ratesReset')
    assert not page.locator('[aria-pressed="true"].rateSide').count()
    tap('claimPhone')
    tap('sheetBack')
    assert not js("!!window.saved || !!window.sent || !!window.stage")
    tap('sheet')
    tap('ratesSheet')
    tap('claimPhone',2)
    tap('sheetConfirm')
    assert js("window.sent.length===1 && sent[0].row===1272 && saved.friends[0].remain===600 && saved.friends[2].remain===631.85")
    assert js("m.cash===100 && m.history.length===0 && !saved.localCorrections.length")
    tap('sheetRead')
    assert '记录已一致' in page.inner_text('#view')
    js("()=>{const f=cloud[4][1265]; f[8]=20000;f[10]=f[12]=800}")
    tap('sheetRead')
    assert '往来差异' in page.inner_text('#view')
    assert not page.locator('[data-act="sheetConfirm"]').count()
    shot('mismatch')
    tap('claimSheet')
    tap('sheetConfirm')
    assert js("saved.friends[0].nativeAmount===20000 && !window.sent.length && m.cash===100")
    print('PASS: selectable FX, group, undo, dismiss, mixed submit, second read, true conflict', width)
    page.close()


if __name__=='__main__':
    if sys.argv[1]=='source':
        root=Path(__file__).resolve().parents[1]/'app/src/main/assets'
        assets={f.name:f.read_bytes() for f in root.iterdir() if f.suffix in ('.js','.css','.html')}
    else:
        assets=resources(sys.argv[1])
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=['--disable-background-networking','--disable-extensions','--no-first-run'])
        for w,t in [(390,'m'),(320,'g'),(412,'d')]:
            run(browser,assets,w,t)
        browser.close()
