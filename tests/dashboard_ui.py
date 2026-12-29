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
      id:()=>crypto.randomUUID(),save(s){window.saves++;window.saved=JSON.parse(s);return true}};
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
      const day=L.day(),prev=L.day(-4),date=Date.parse(L.day(7))/86400000+25569;
      window.cloud=[[header({7:'状态',15:'交易编号'})],[header({6:'实收金额',13:'订单编号'})],[[.006,.016]],
       [['月结卡','CNY',340,'待还',12,0],['随心付','CNY',110,'待还',0,date],['信用卡','CNY',60,'待还']]];
      db={...sample(),demo:false,autoPrices:false,orders:[],subscriptions:[bill],sheet14:Reconcile.bind(cloud),
        asof:prev,fxDate:prev,positions:[{product:'指数与股票',bank:'模拟证券',ccy:'CNY',value:1200,cny:1200},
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
    def snap(name):
        expect(name)
        if len(sys.argv)>2:
            p.screenshot(path=str(Path(sys.argv[2])/(name+str(width)+'.png')))
    tap('sheet')
    assert js('saves===0&&staged.length===0&&!db.repaymentDays')
    tap('sheetConfirm')
    assert js('saves===1&&db.repaymentDays.length===2&&!db.valuationDays')
    js('backAction()')
    expect('home')
    assert '226.32' in p.locator('#cashFlow').inner_text()
    p.locator('#entry').fill('保留草稿')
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
      receive('prices','USD|660|650|'+Market.fmt(Date.now())+'\\njj000222|1.62|0|'+L.day()+'\\nwmDEMO77|0.99|0|'+L.day());
    }""")
    assert js("saves===2&&document.querySelector('#entry').value==='保留草稿'"),js("[saves,page,document.body.innerText.slice(0,120)]")
    assert js("Insights.snapshot(db,L.day()).total===16.18"),js("db.valuationDays")
    js("document.querySelector('#entry').blur();window.scrollTo(0,0)")
    snap('home')
    tap('valuation')
    snap('valuation')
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
    tap('portfolio','1')
    assert p.locator('.held').count()==2
    tap('allHoldings')
    assert p.locator('.held').count()==4
    js('backAction()')
    expect('assets')
    tap('tab','home')
    tap('dueList')
    snap('repay')
    tap('repayDetail','5')
    p.select_option('#repayMode','0')
    p.select_option('#repayDay','31')
    tap('saveRepay')
    expect('repay')
    assert js('db.repaymentDays.some(x=>x.day===31)')
    tap('repayDetail','5')
    tap('repayDraft')
    assert js("page==='edit'&&draft[0].target==='信用卡'&&draft[0].type==='还款'&&draft[0].amount===''")
    js("backAction();backAction();backAction()")
    expect('home')
    assert not errors,errors
    print('PASS: home, debt preview, weekly range, quote attribution, inventory and navigation',width,tone)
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
