"""Exercise real packaged screens with synthetic books and a fake price bridge."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from apk_webview import BASE, resources, route_assets


def run(browser, assets, width, tone):
    p = browser.new_page(viewport={'width':width,'height':844}, is_mobile=True, has_touch=True,
                         locale='zh-CN', reduced_motion='reduce', service_workers='block')
    errors = []
    p.on('pageerror', lambda err: errors.append(str(err)))
    p.set_default_timeout(2200)
    route_assets(p,assets)
    p.add_init_script("""window.App={load:()=>sessionStorage.book||'',ready(){},night:()=>false,
      appearance:()=>'%s',save(s){sessionStorage.book=s;return true},id:()=>crypto.randomUUID(),
      quotes(){setTimeout(()=>receive('prices','JPY|4.01|3.9|'+Market.fmt(Date.now())+'|4.10'),20);return true}};
      window.SheetPort={read(){throw Error('unexpected access')},confirm(){throw Error('unexpected write')}}"""%tone)
    p.goto(BASE+'index.html')
    js=p.evaluate
    js("""()=>{
      const base=LocalBook.create([{name:'钱包',b:200},{name:'储蓄卡',b:160},{name:'日元账户',b:3000,ccy:'JPY',fx:.04}]);
      const add=(d,r,id)=>({...d,batches:d.batches.concat(L.preview(d,[{date:L.day(),...r}],id).batch)});
      let d=add(base,{basis:'权责发生',type:'收入',person:'甲',memo:'周末车票',amount:100,category:'交通'},'claim');
      d=add(d,{type:'往来收款',account:'钱包',target:'AC-ZY-claim-1',amount:60},'pay');
      d=LocalBook.addFriend(d,{dir:'收',title:'旅行代垫',person:'乙',ccy:'JPY',amount:15000,fxMode:'four'},'holiday');
      d=LocalBook.addOrder(d,{status:'已发货',id:'2'.repeat(19),amount:30,title:'旧书',tier:'普通',account:'钱包'});
      d.subscriptions=[Subscriptions.plan({id:'demo',name:'音乐',cycle:'month',amount:10,ccy:'CNY',next:L.day(),account:'钱包',status:'active'})];
      d=Subscriptions.receipt(d,'demo',L.day(),{date:L.day(),amount:10,account:'钱包'},'renew').data;
      d.history.push({id:'old',date:L.day(),type:'支出',account:'钱包',memo:'旧账',amount:10,net:-10,ccy:'CNY'});
      d.autoPrices=false;
      persist(d);goto('home');
    }""")

    def check(want=None):
        assert not errors,errors
        if want:
            assert js("page")==want,(want,js('page'),p.inner_text('#toast'),p.inner_text('#view')[-260:])
        assert js("document.documentElement.scrollWidth<=innerWidth"),(width,js("page"))
    def tap(k,d=None,want=None):
        selector='[data-act="'+k+'"]'+('' if d is None else '[data-id="'+d+'"]')
        if not p.locator(selector).count():
            raise AssertionError((selector,js('page'),p.inner_text('#view')[-300:],errors))
        p.locator(selector).first.click()
        check(want)
    def fill(k,v):
        p.fill('[data-k="'+k+'"]',v)
    def snap(name):
        if len(sys.argv)>2:
            p.screenshot(path=str(Path(sys.argv[2])/(name+str(width)+'.png')))
    def back(want):
        js('backAction()')
        check(want)
    def edit_amount(amount):
        tap('editRecord',want='edit')
        fill('amount',amount)
        tap('review',want='review')
        tap('commit',want='detail')
    check('home')
    tap('tab','history')
    tap('flowBasis','权责发生')
    tap('detail','ZY-claim-1','detail')
    before=p.inner_text('#view')
    snap('claim')
    tap('editRecord',want='edit')
    fill('amount','50')
    tap('review',want='edit')
    assert '超过' in p.inner_text('#formerror')
    fill('amount','120')
    fill('memo','长途车票')
    tap('review',want='review')
    snap('revision')
    assert js('m.friends[0].remain===40 || m.friends[1].remain===40')
    tap('commit',want='detail')
    expected=p.inner_text('#view')
    assert '长途车票' in expected and before!=expected
    back('history')
    tap('tab','friends')
    tap('friend','AC-ZY-claim-1','detail')
    assert expected==p.inner_text('#view')
    tap('record','ZY-pay-1','detail')
    tap('editRecord',want='edit')
    fill('amount','80')
    p.select_option('[data-k=account]','储蓄卡')
    tap('review',want='review')
    tap('commit',want='detail')
    expected=p.inner_text('#view')
    assert '储蓄卡' in expected and '80.00' in expected
    back('detail')
    assert '40.00' in p.inner_text('#view')
    back('friends')
    tap('tab','history')
    tap('flowBasis','收付实现')
    tap('detail','ZY-pay-1','detail')
    assert expected==p.inner_text('#view')
    edit_amount('120')
    assert js('m.friends.length===1 && m.accounts[1].b===280')
    back('history')
    tap('tab','friends')
    p.locator('.closedProjects summary').click()
    tap('peerRecord','AC-ZY-claim-1','detail')
    tap('record','ZY-pay-1','detail')
    edit_amount('90')
    back('detail')
    back('friends')
    assert js('m.friends.length===2 && m.accounts[1].b===250')
    tap('friend','LOC-holiday','detail')
    tap('editPeer',want='localForm')
    p.fill('#ob-amount','16000')
    p.fill('#ob-title','旅行费用')
    tap('localPreview',want='localReview')
    tap('localCommit',want='detail')
    assert '16,000' in p.inner_text('#view')
    tap('settle',want='edit')
    p.select_option('[data-k=account]','日元账户')
    tap('fxChoice','live')
    expect(p.locator('.fxStatus')).to_contain_text('4.1 元')
    assert '4.01 元' not in p.inner_text('.fxStatus')
    tap('fxChoice','book')
    assert '1.95% × 2 次' in p.inner_text('.fxStatus') and '681.83' in p.inner_text('.fxStatus')
    p.locator('.fxPanel').scroll_into_view_if_needed()
    snap('fxBook')
    p.locator('.fxFee summary').click()
    p.select_option('.feeCount','1')
    assert '668.79' in p.inner_text('.fxStatus')
    p.select_option('.feeCount','2')
    tap('review',want='review')
    tap('commit',want='detail')
    assert '已结清' in p.inner_text('#view')
    tap('record',want='detail')
    assert '1.95% × 2 次' in p.inner_text('#view')
    snap('settlement')
    back('detail')
    back('friends')
    tap('sales')
    tap('xyFocus',want='detail')
    tap('editOrder',want='localForm')
    p.fill('#ob-title','旅行手册')
    p.fill('#ob-amount','50')
    tap('localPreview',want='localReview')
    tap('localCommit',want='detail')
    assert '49.70' in p.inner_text('#view')
    tap('xyPay',want='edit')
    tap('review',want='review')
    tap('commit',want='detail')
    edit_amount('48')
    expected=p.inner_text('#view')
    assert '旅行手册' in expected and '48.00' in expected
    back('friends')
    tap('xyFilter','已到账')
    tap('xyFocus',want='detail')
    assert expected==p.inner_text('#view')
    snap('paid')
    back('friends')
    tap('tab','home')
    tap('subs',want='subs')
    p.locator('details').filter(has_text='已记扣款').locator('summary').click()
    tap('record','ZY-renew-1','detail')
    edit_amount('11')
    back('subs')
    assert '11.00' in p.inner_text('#view')
    back('home')
    tap('tab','history')
    tap('detail','old','detail')
    edit_amount('12')
    back('history')
    assert js('m.accounts[0].b===235 && m.accounts[1].b===250 && m.accounts[2].b===19000 && m.history.length===6')
    p.reload()
    check('home')
    assert js('m.accounts[0].b===235 && m.history.length===6 && m.friends[0].remain===30 && m.orders.length===0')
    tap('tab','assets')
    tap('bankCard','0','bankCard')
    tap('detail','old','detail')
    assert '12.00' in p.inner_text('#view')
    back('bankCard')
    # Change the basis of an unlinked cash entry and look up the resulting payable.
    js("""()=>{const {batch}=L.preview(db,[{account:'钱包',date:L.day(),amount:5,type:'支出',memo:'快递费'}],'cash');
        persist({...db,batches:[...db.batches,batch]});goto('history')}""")
    tap('detail','ZY-cash-1','detail')
    tap('editRecord',want='edit')
    tap('draftBasis','权责发生','edit')
    fill('person','丙')
    tap('review',want='review')
    assert '口径' in p.inner_text('#view') and js('m.accounts[0].b===230')
    tap('commit',want='detail')
    assert js("m.accounts[0].b===235 && m.history.length===7 && m.friends.some(f=>f.person==='丙' && f.remain===-5)")
    expected=p.inner_text('#view')
    back('history')
    tap('tab','friends')
    tap('friend','AC-ZY-cash-1','detail')
    assert p.inner_text('#view')==expected
    tap('editRecord',want='edit')
    tap('draftBasis','收付实现','edit')
    p.select_option('[data-k=account]','钱包')
    tap('review',want='review')
    tap('commit',want='detail')
    assert js("m.accounts[0].b===230 && !m.friends.some(f=>f.person==='丙') && m.history.length===7")
    # Simulate an update from a book whose prior opening claim retained only the CNY valuation.
    js("""()=>{
      const b=LocalBook.create([{name:'港元账户',b:6000,ccy:'HKD',fx:.85},{name:'钱包',b:200,ccy:'CNY'}]);
      const ref='付｜小夏｜代垫',h=Object.assign([],{0:'小夏',1:'代垫',6:'应付',7:1999.92,10:-1999.92,
        16:'2,400 HKD · 暂折 ↗',24:ref});
      b.friends=[{id:ref,person:'小夏',title:'代垫',remain:-1999.92},{id:'second',title:'车票',person:'小夏',remain:100}];
      b.sheet14={v:1,raw:[[],[],[],[],[[],h]]};b.autoPrices=false;
      persist(b);goto('home');
    }""")
    p.reload()
    check('home')
    tap('tab','friends')
    assert '净付 HK$2,400.00' in p.inner_text('.peerName') and '净收 ¥100.00' in p.inner_text('.peerName')
    assert '折合 ¥1,999.92' in p.inner_text('#view')
    snap('currencies')
    tap('friend','付｜小夏｜代垫','detail')
    assert 'HK$2,400.00' in p.inner_text('#view')
    tap('editPeer',want='localForm')
    assert p.input_value('#ob-ccy')=='HKD' and p.input_value('#ob-amount')=='2400'
    back('detail')
    tap('settle',want='edit')
    assert p.input_value('[data-k=ccy]')=='HKD' and p.input_value('[data-k=amount]')=='2400'
    assert set(p.locator('[data-k=ccy] option').evaluate_all('o=>o.map(x=>x.value)'))=={'','CNY','HKD'}
    p.select_option('[data-k=account]','港元账户')
    tap('fxChoice','custom')
    p.fill('.fxRate','0.86')
    fill('amount','600')
    tap('review',want='review')
    tap('commit',want='detail')
    assert 'HK$1,800.00' in p.inner_text('#view')
    back('friends')
    assert '净付 HK$1,800.00' in p.inner_text('.peerName')
    assert js("m.accounts[0].b===5400 && m.accounts[1].b===200 && m.friends[0].remain===-1499.94")
    print('PASS',width,tone,'legacy multi-currency and', 'same views, edits, invalid overdrafts, closed and reopened claims, FX, order, subscription, restart, accounts')
    p.close()


if __name__=='__main__':
    if sys.argv[1]=='source':
        root=Path(__file__).resolve().parents[1]/'app/src/main/assets'
        assets={f.name:f.read_bytes() for f in root.iterdir() if f.suffix in ('.js','.css','.html')}
    else:
        assets=resources(sys.argv[1])
    with sync_playwright() as pt:
        b=pt.chromium.launch(channel='chrome',headless=True,args=['--disable-background-networking','--disable-extensions','--no-first-run'])
        for w,t in [(390,'m'),(320,'g'),(412,'b')]:
            run(b,assets,w,t)
        b.close()
