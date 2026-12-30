from pathlib import Path
import sys
from apk_webview import resources,route_assets,BASE
from playwright.sync_api import sync_playwright

def run(b,assets,width,tone):
    p=b.new_page(viewport={'width':width,'height':840},device_scale_factor=1,is_mobile=True,has_touch=True,locale='zh-CN',reduced_motion='reduce')
    errors=[]
    p.on('pageerror',lambda err:errors.append(str(err)))
    p.set_default_timeout(3500)
    served=route_assets(p,assets)
    p.add_init_script("""window.App={appearance:()=>'%s',night:()=>false,load:()=>'',ready(){},
      id:()=>crypto.randomUUID(),space:()=>'[2048,0]',updatePage(){},save(s){window.saves++;window.saved=JSON.parse(s);return true}};
      window.saves=0;
      window.SheetPort={read(){receive('sheetRows',JSON.stringify(window.cloud))},
      stage(s){window.staged=JSON.parse(s);return 'demo'},dismiss(){window.staged=null},
      confirm(){if(staged.length)throw Error('unexpected upload');receive('sheetDone',JSON.stringify(window.cloud))}}"""%tone)
    p.goto(BASE+'index.html')
    js=p.evaluate
    assert served==set(assets)
    js("""()=>{
      const bill=Subscriptions.plan({id:'demo-monthly',name:'音乐会员',ccy:'CNY',cycle:'month',status:'active',amount:13,next:L.day(4),account:'',note:''});
      const header=obj=>Object.assign([],obj);
      const day=L.day(),prev=L.day(-1),date=Date.parse(L.day(7))/86400000+25569;
      window.cloud=[[header({7:'状态',15:'交易编号'})],[header({6:'实收金额',13:'订单编号'})],[[.006,.016]],
       [['月结卡','CNY',340,'待还',12,0],['随心付','CNY',110,'待还',0,date],['信用卡','CNY',60,'待还']]];
      db={...sample(),demo:false,autoPrices:false,orders:[],subscriptions:[bill],sheet14:Reconcile.bind(cloud),
        asof:prev,fxDate:prev,series:{fxUSD:[[prev,6.5]]},returnBasis:{costs:[],interest:[],wallet:[],closes:[{day:prev,at:prev,net:200,USD:[6.4,150]}]},positions:[{product:'指数与股票',bank:'模拟证券',ccy:'CNY',value:1200,cny:1200},
        {product:'美元账户',bank:'海外组合',ccy:'USD',value:50,cny:325},{product:'储蓄',bank:'手动登记',value:35,ccy:'CNY',cny:35}],
        securities:[{g:0,c:'000001.SH',n:'示例 A 股',q:100,p:10,v:1000,d:prev},
        {g:0,c:'000222',n:'示例成长开放式基金',q:125,p:1.6,v:200,d:prev},
        {g:1,c:'DEMO',n:'示例美股',q:1.5,p:20,v:30,d:prev},
        {g:1,c:'DEMO77',n:'示例银行理财',wm:true,q:20,p:1,v:20,d:prev}],
        history:[{id:'a',amount:268.82,account:'工资卡',type:'收入',date:day,net:268.82,ccy:'CNY'},
        {id:'b',amount:42.5,account:'工资卡',type:'支出',date:day,net:-42.5,ccy:'CNY'},
        {id:'p',amount:55,account:'工资卡',type:'转账',date:day,net:0,ccy:'CNY',target:'零钱通'}]};
      db.accounts.find(a=>a.debt).b=60;
      db.accounts.push({n:'月结卡',ccy:'CNY',b:340,debt:true},{n:'随心付',ccy:'CNY',b:110,debt:true},
        {n:'余额宝可用',ccy:'CNY',b:60},{n:'余额宝攒着',ccy:'CNY',b:600});
      db.checked14={date:prev,items:[{name:'过期快照',actual:1}]};
      m=L.replay(db);goto('home');
    }""")
    def tap(a,d=None):
        p.locator('[data-act="'+a+'"]'+('' if d is None else '[data-id="'+d+'"]')).first.click()
        assert not errors,errors
    def expect(page):
        assert js("page") == page,(page,js('page'),js('document.querySelector("#toast").textContent'),errors)
        assert js("document.documentElement.scrollWidth<=innerWidth"),(page,width)
    def snap(name,suffix=''):
        expect(name)
        if len(sys.argv)>2:
            p.screenshot(path=str(Path(sys.argv[2])/(name+suffix+str(width)+'.png')))
    tap('sheet')
    assert js('saves===0&&staged.length===0&&!db.repaymentDays')
    tap('sheetConfirm')
    assert js('saves===1&&db.repaymentDays.length===2&&!db.valuationDays')
    js('backAction()')
    expect('home')
    assert '226.32' in p.locator('#cashFlow').inner_text()
    p.locator('#entry').fill('保留草稿')
    tap('flowBasis','权责发生')
    assert js("page==='home' && basisMode==='权责发生' && $('#entry').value==='保留草稿'")
    tap('flowBasis','收付实现')
    tap('homePeriod','本周')
    tap('homeHistory')
    expect('history')
    assert js("range.start===Period.dates('本周',L.day()).start && range.preset==='本周' && term===''")
    js('backAction()')
    assert js("page==='home'&&$('#entry').value==='保留草稿'")
    tap('homePeriod','今天')
    assert js('saves===1')
    js("""()=>{
      db.autoPrices=true;App.quotes=()=>true;Pricing.check(true);
      receive('prices','USD|655|650|'+Market.fmt(Date.now())+'|660\\njj000222|1.62|0|'+L.day()+'\\nwmDEMO77|0.99|0|'+L.day());
    }""")
    assert js("saves===2&&document.querySelector('#entry').value==='保留草稿'"),js("[saves,page,document.body.innerText.slice(0,120)]")
    assert js("Insights.snapshot(db,L.day()).total===16.18"),js("db.valuationDays")
    assert js("document.querySelector('[data-projected]').textContent===money(L.totals(m).projected)")
    js("document.querySelector('#entry').blur();window.scrollTo(0,0)")
    assert '含估值' in p.inner_text('#cashFlow')
    assert '242.50' in p.inner_text('#cashFlow')
    tap('homeHistory')
    assert '242.50' in p.inner_text('.flowSummary')
    assert '含估值' in p.inner_text('.changeDetails')
    js('backAction()')
    snap('home')
    tap('subs')
    snap('subs')
    js('backAction()')
    tap('tab','settings')
    snap('settings')
    tap('tab','home')
    tap('valuation')
    snap('valuation')
    assert '估值变化日历' in p.inner_text('#view') and '日变动' in p.inner_text('.perfCal')
    assert '收益额' not in p.inner_text('.perfCal')
    assert p.locator('.pgrid.seven .pcell').count()>=28
    tap('perfScope','1')
    assert p.locator('.pgrid.five small').count()==5
    tap('perfMode','1')
    tap('perfTab','1')
    start=js('Returns.calendarStart(db)')
    now=js('L.day()')
    months=int(now[5:7])-(int(start[5:7])-1 if now[:4]==start[:4] else 0)
    assert p.locator('.pgrid button').count()==months
    tap('perfTab','2')
    assert p.locator('.pgrid button').count()>=1
    tap('perfTab','3')
    tap('perfPreset','5')
    p.fill('#perfFrom',max(start,js('L.day(-3)')))
    tap('perfApply')
    tap('perfPreset','0')
    tap('perfScope','0')
    tap('perfTab','0')
    assert p.locator('#monthJump').get_attribute('min')==start[:7]
    if now[:7]==start[:7]:
        assert p.locator('[data-act="moveMonth"][data-id="-1"]').is_disabled()
    else:
        tap('moveMonth','-1')
        tap('moveMonth','1')
    tap('allocation')
    expect('allocation')
    assert p.locator('.assetRing circle').count()==p.locator('.assetKey').count()
    assert p.locator('.assetKey').count()>=4
    ring=p.locator('.assetRing svg').bounding_box()
    p.mouse.click(ring['x']+ring['width']*.6,ring['y']+ring['height']*.11)
    assert p.locator('.assetKey').first.get_attribute('aria-pressed')=='true'
    p.locator('.assetKey').nth(1).click()
    assert p.locator('.assetKey[aria-pressed=true]').count()==1
    assert '现金及活期' in p.inner_text('.distribution')
    assert not js('document.getAnimations().length')
    p.emulate_media(reduced_motion='no-preference')
    tap('cashScope','1')
    assert p.locator('.distribution').count()==1 and '美元' in p.inner_text('.distribution')
    assert js("document.getAnimations().some(a=>a.effect.target.matches('.assetRing circle'))")
    assert js("document.getAnimations().some(a=>a.effect.target.matches('.segThumb'))")
    p.emulate_media(reduced_motion='reduce')
    assert p.locator('.assetKey').count()==2
    assert p.locator('.assetKey b small').count()==2
    tap('allocationFilter')
    tap('allocationNone')
    assert p.locator('[data-act=allocationApply]').is_disabled()
    tap('toggleAllocation','现金及活期')
    snap('allocation','Filter')
    tap('allocationApply')
    assert p.inner_text('.allocationTrigger')=='现金及活期'
    tap('allocationFilter')
    tap('allocationReset')
    js('backAction()')
    assert p.inner_text('.allocationTrigger')=='现金及活期'
    tap('allocationFilter')
    tap('allocationAll')
    tap('allocationApply')
    assert p.inner_text('.allocationTrigger')=='全部资产类型'
    snap('allocation')
    js('backAction()')
    expect('valuation')
    tap('portfolio')
    snap('portfolio')
    assert '100 股' in p.inner_text('body') and '1.5 股' in p.inner_text('body') and '125 份' in p.inner_text('body')
    tap('part','3')
    expect('mark')
    js("backAction()")
    expect('portfolio')
    js('backAction();backAction()')
    expect('home')
    tap('assets')
    snap('assets')
    assert '过期快照' not in p.inner_text('body') and '余额宝合计 ¥660.00' in p.inner_text('body')
    p.locator('.balanceTotal').scroll_into_view_if_needed()
    snap('assets','Balances')
    tap('sheet')
    expect('sheet')
    tap('sheetBack')
    expect('assets')
    tap('portfolio','1')
    assert p.locator('.held').count()==2
    tap('allHoldings')
    assert p.locator('.held').count()==4
    js('backAction()')
    expect('assets')
    tap('tab','home')
    tap('dueList')
    snap('repay')
    def check_dues():
        assert js("""()=>{
          const rows=[...document.querySelectorAll('.list .dueItem')];
          return rows.length===3 && rows.every((r,i)=>getComputedStyle(r).borderTopWidth===(i?'1px':'0px')
              && r.children[1].offsetLeft===rows[0].children[1].offsetLeft);
        }""")
    check_dues()
    tap('repayDetail','5')
    p.select_option('#repayMode','0')
    p.select_option('#repayDay','31')
    tap('saveRepay')
    expect('repay')
    check_dues()
    assert js('db.repaymentDays.some(x=>x.day===31)')
    tap('repayDetail','5')
    tap('repayDraft')
    assert js("page==='edit'&&draft[0].target==='信用卡'&&draft[0].type==='还款'&&draft[0].amount===''")
    js("backAction();backAction();backAction()")
    expect('home')
    assert p.locator('#toast').is_hidden()
    # Large balances and mixed pending statuses. This ledger is entirely synthetic.
    js("""()=>{
      const order=sample().orders[0];
      db={...sample(),cash:621340.12,demo:false,autoPrices:false,
          friends:[{id:'one',person:'小夏',title:'分摊',remain:3200.25},
                   {id:'two',person:'小冬',title:'代购',remain:-210.17}],
          orders:[{...order,gross:50,net:49.70,fee:.30,shipped:L.day()+'T12:00:00'},
             {...order,id:'2'.repeat(19),gross:12000,net:11928,fee:72,status:'待发货'}]};
      m=L.replay(db);range=Period.empty();term='';homeText='';basisMode='收付实现';goto('home')
    }""")
    def check_total():
        assert p.inner_text('[data-projected]')=='¥636,307.90'
    assert p.inner_text('#homeNet')=='¥624,330.20'
    assert js("Array.from(document.querySelectorAll('.balanceCell strong')).every(e=>e.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(e).lineHeight)))")
    snap('home','Expected')
    check_total()
    tap('worth')
    snap('worth')
    check_total()
    assert all(n in p.inner_text('body') for n in ('624,379.90','+¥3,200.25','−¥210.17','¥11,977.70','¥11,928.00'))
    tap('back')
    tap('openPeers')
    snap('friends')
    assert '+¥2,990.08' in p.inner_text('.peerSummary')
    check_total()
    tap('worth')
    js('backAction()')
    expect('friends')
    tap('sales')
    snap('friends','Orders')
    check_total()
    js('backAction()')
    expect('home')
    tap('assets')
    p.locator('.orderParts').scroll_into_view_if_needed()
    snap('assets','Expected')
    check_total()
    tap('allocation')
    expect('allocation')
    tap('allocationFilter')
    tap('allocationNone')
    tap('toggleAllocation','USD')
    tap('allocationApply')
    assert p.inner_text('.allocationTrigger')=='美元'
    assert 'A 股' not in p.inner_text('.distribution')
    tap('cashScope','1')
    assert p.inner_text('.allocationTrigger')=='全部资产类型'
    tap('cashScope','0')
    assert p.inner_text('.allocationTrigger')=='美元'
    js('backAction()')
    expect('assets')
    p.emulate_media(reduced_motion='no-preference')
    tap('openPeers')
    assert p.locator('.peerSummary').count()==1
    assert js('view.getAnimations().length>0')
    js('backAction()')
    assert js('view.getAnimations().length>0')
    p.emulate_media(reduced_motion='reduce')
    expect('assets')
    tap('sales')
    assert p.locator('.xyRow').count()==2
    js('backAction()')
    expect('assets')
    tap('tab','home')
    tap('homeHistory')
    snap('history','Empty')
    assert p.locator('[data-act=reset]').count()==1 and p.locator('.expandCats').count()==0
    assert js("""()=>{
      const clear=document.querySelector('.clearFilters'),h=document.querySelector('.resultsHead');
      return h.contains(clear)&&clear.offsetHeight>=40&&clear.offsetWidth<100&&h.innerText.split(L.day()).length===2
    }""")
    p.locator('.noFlows [data-act="flowBasis"]').click()
    snap('history','Accrual')
    assert '¥49.70' in p.inner_text('.figures') and p.locator('[data-act=xyFocus]').count()==1
    tap('reset')
    assert js("basisMode==='权责发生' && range.preset==='全部' && !term")
    assert p.locator('[data-act=reset]').count()==0
    p.fill('#search','没有这个备注')
    assert p.locator('.clearFilters').count()==1
    tap('reset')
    tap('filters')
    snap('history','Filter')
    assert js("document.querySelectorAll('[data-act=reset]').length===1")
    p.select_option('#f_account','支付宝余额')
    tap('applyRange')
    assert p.locator('[data-act=reset]').count()==1
    tap('reset')
    assert js("range.account==='' && term==='' && saves===3")
    tap('tab','home')
    assert '含闲鱼待收' in p.inner_text('#cashFlow')
    # Moving the receivable to cash at its expected amount must not increase the forecast.
    js("""()=>{
       const order=m.orders.find(o=>o.status==='已发货');
       const row={type:'闲鱼到账',order:order.id,account:order.account,amount:order.net,ccy:'CNY',date:L.day(),memo:order.title};
       db.batches.push(L.preview(db,[row],'paid-in-test').batch);m=L.replay(db);
       goto('home')
    }""")
    check_total()
    assert js("m.orders.length===1 && L.totals(m).shipped===0")
    assert p.inner_text('#homeNet')=='¥624,379.90'
    js("""()=>{
      const date=s=>Date.parse(s)/86400000+25569;
      const bank='中国工商银行',product='工银理财·示例全球稳健投资开放式美元产品';
      const prev=L.day(-1);
      db={...sample(),demo:false,autoPrices:false,asof:prev,fxDate:prev,rates:{CNY:1,USD:7},
        accounts:[{n:'美元定存',ccy:'USD',b:500},{n:'人民币定期存款',ccy:'CNY',b:200}],
        orders:[],history:[],friends:[],batches:[],cash:4393,series:{fxUSD:[[L.day(),7]]},
        positions:[{bank,product,ccy:'USD',value:99,cny:693}],securities:[]};
      const deposit=(name,ccy,principal)=>({name,ccy,principal,end:date(L.day(9)),terms:prev+' 开立，1 个月，预计利息 1.00 '+ccy});
      window.fixture={products:[{bank,n:product,date:date(prev),c:'00ZZ0000',q:100,p:1.002,total:100.2,
        disclosure:'1'.repeat(22),registration:'Z'+'2'.repeat(13)}],
        deposits:[deposit('美元定存','USD',500),deposit('人民币定期存款','CNY',200)]};
      SheetPort.linked=()=>true;SheetPort.readWealth=()=>receive('wealthRows',JSON.stringify(fixture));
      m=L.replay(L.validate(db));goto('home');window.saves=0;
    }""")
    assert p.locator('.dailyMove').count()==1
    tap('valuation')
    p.locator('[data-kind=wealth] summary').click()
    tap('wealthRead')
    snap('wealthReview')
    assert js("saves===0&&db.securities.length===0")
    tap('wealthSave')
    expect('valuation')
    assert js("saves===1&&db.securities.length===1&&db.termDeposits.length===2&&m.positions[0].value===100.2&&m.accounts[0].b===500")
    assert '+¥0.80' in p.inner_text('.total')
    assert '1.002000' in p.inner_text('[data-kind=wealth]') and '工银理财' in p.inner_text('#view')
    snap('valuation','Wealth')
    tap('wealthRead')
    assert '暂无可补齐' in p.inner_text('#view')
    js('backAction()')
    tap('termList')
    tap('termEdit','0')
    p.fill('#termInterest','2.00')
    tap('saveTerm')
    js('backAction()')
    assert '+¥1.50' in p.inner_text('.total')
    if js("L.day(-1).slice(0,7)!==L.day().slice(0,7)"):
        tap('moveMonth','-1')
    tap('pickPeriod',js("L.day(-1)+'|'+L.day(-1)"))
    assert '从表格补齐理财' not in p.inner_text('#view')
    js('backAction()')
    expect('home')
    assert '+¥1.50' in p.inner_text('.dailyMove')
    tap('assets')
    tap('quotes')
    assert '1.002000' in p.inner_text('#view') and '工银理财' in p.inner_text('#view')
    js("""()=>{
        window.originalBook=JSON.stringify(db);
        window.detail='收益明细 产品明细 '+L.day()+' 产品名称 日收益 工银理财·示例美元 +0.20美元 (00ZZ0000)';
        receive('image',detail);
    }""")
    snap('wealthReview','Income')
    assert '核对银行收益' in p.inner_text('#view') and '+$0.20' in p.inner_text('#view')
    assert js('originalBook===JSON.stringify(db)')
    tap('back')
    expect('quotes')
    assert js('originalBook===JSON.stringify(db)')
    js("receive('image',detail)")
    tap('wealthSave')
    expect('quotes')
    assert js("db.returnBasis.bankMarks.length===1 && m.positions[0].value===100.2 && db.history.length===0")
    js("receive('image',detail)")
    expect('quotes')
    assert js('db.returnBasis.bankMarks.length===1')
    js("PerformanceUI.reset();goto('valuation')")
    p.locator('[data-kind=wealth] summary').click()
    assert '银行日收益 +$0.20' in p.inner_text('#view') and 'undefined' not in p.inner_text('#view')
    assert not errors,errors
    js("""()=>{
      Date.now=()=>Date.parse('2026-12-30T13:56:00+08:00');
      db=LocalBook.create([{name:'定期存款',b:10000}]);
      db.asof='2026-12-24';
      db.termDeposits=[{name:'定期存款',ccy:'CNY',start:'2026-12-01',end:'2027-01-01',principal:10000,interest:31}];
      db.returnBasis={costs:[],interest:[],wallet:[],closes:[{day:'2026-12-24',at:'2026-12-24',net:10024}]};
      m=L.replay(db);PerformanceUI.reset();goto('valuation')
    }""")
    tap('perfMode','1')
    assert p.locator('.pgrid .pcell b').count()==30
    assert all('%' in s for s in p.locator('.pgrid .pcell b').all_text_contents())
    assert '估算' in p.inner_text('.perfHero')
    tap('perfPreset','2')
    assert '3.65%' in p.inner_text('.perfHero'),p.inner_text('.perfHero')
    assert '10,000.00' in p.inner_text('.perfHero')
    print('PASS: totals, filters, debt dividers, periods, quotes, holdings and navigation',width,tone)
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
