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
              if(op.kind!=='txEdit'||op.next.amount!==12||op.next.category!=='日用')throw Error('unexpected write');
              cloud[0][1][2]=12;cloud[0][1][8]=-12;cloud[3][1][2]=68;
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
      let d=LocalBook.create([{name:'钱包',b:100},{name:'卡',b:80}]);
      const date=L.day(),s=Date.parse(date)/86400000+25569;
      d.batches=[L.preview(d,[{account:'钱包',amount:10,date,type:'支出',category:'餐饮',memo:'午餐'}],'demo').batch];
      cloud[0][0][21]='期初分类';
      cloud[0].push(head({0:s,1:'钱包',2:10,3:'支出',5:'午餐',7:'已入账',8:-10,10:'CNY',11:1,15:'ZY-demo-1',21:'餐饮'}));
      cloud[3][0][2]=90;cloud[3].push(['卡','CNY',80,'正常']);
      d.sheet14=Reconcile.bind(L.copy(cloud));d.autoPrices=false;
      d.batches[0].rows[0].amount=12;d.batches[0].rows[0].category='购物';
      d.localCorrections=[{kind:'row',id:'ZY-demo-1'}];
      db=d;m=L.replay(db);goto('home');
      Object.assign(cloud[0][1],{1:'卡',2:15,8:-15,21:'日用'});
      cloud[3][0][2]=100;cloud[3][1][2]=65;
    }""")
    def tap(k, idx=0):
        page.locator('[data-act="'+k+'"]').nth(idx).click()
        assert not errors, errors
        assert js("document.body.scrollWidth<=innerWidth && [...document.querySelectorAll('.rateSide,.compareHead,.compareBulk,.compareResult')].every(x=>x.scrollWidth<=x.clientWidth+1)")

    tap('sheet')
    view=page.inner_text('#view')
    assert '上次同步' in view and '原币金额' in view and '分类' in view,view
    confirm=page.locator('[data-act="sheetConfirm"]')
    assert not confirm.count()
    tap('fieldPhone')
    assert not confirm.count()
    tap('fieldSheet',1)
    assert confirm.count()==1
    tap('fieldSheet',1)
    assert not confirm.count()
    tap('fieldSheet',1)
    assert not js("!!window.sent || !!window.saved || !!window.stage")
    tap('sheetBack')
    tap('sheet')
    assert not confirm.count()
    tap('fieldPhone')
    tap('fieldSheet',1)
    assert js("m.history[0].category==='购物' && m.accounts[1].b===80")
    tap('sheetConfirm')
    assert js("window.sent.length===1 && m.history.length===1 && m.history[0].category==='日用' && m.accounts[0].b===100 && m.accounts[1].b===68")
    print('PASS: amount from phone, category and account from sheet, undo and cancel',width)
    js("""()=>{
      const a='钱包',b='储蓄卡',date=L.day(),s=Reconcile.serial(date),key='1'.repeat(19);
      const head=x=>Object.assign([],x);
      window.cloud=[[head({7:'状态',15:'交易编号',21:'分类'}),
        head({0:s,1:a,2:49.2,3:'收入',5:'样品',7:'已入账',8:49.2,10:'CNY',15:'XY-'+key})],
        [head({6:'实收金额',10:'预估费率',13:'订单编号'}),
          ['已到账','',a,'样品','已入账',s,49.2,1,50,'鱼小铺',.016,'','',key,50]],
        [[.006,.016]],[[a,'CNY',49.2,'正常'],[b,'CNY',0,'正常']]];
      let d=LocalBook.create([{name:a,b:49.2},{name:b,b:0}]);
      d.sheet14=Reconcile.bind(cloud);d.autoPrices=false;
      d.history=[{date,account:a,id:'XY-'+key,type:'闲鱼到账',order:key,ccy:'CNY',amount:49.2,net:49.2,memo:'样品'}];
      d=LocalBook.saleReceipt(d,{account:a,id:'2'.repeat(19),qty:1,amount:50,paidOn:date,
        title:'第二件样品',received:49.7,tier:'普通'},'second').data;
      delete d.orders[0].feeVersion;
      d.batches.push(L.preview(d,[{date,account:a,type:'转账',amount:98.4,target:b}],'deposit').batch);
      db=d;m=L.replay(db);goto('home');
      window.saved=null;window.sent=null;
      SheetPort.confirm=ref=>{
        const [o,t,v]=window.stage;
        if(ref!=='ticket'||o.received!==49.2||t.amount!==49.2||o.tier!=='鱼小铺'||v.amount!==98.4)throw Error('amounts');
        cloud[1].push(['已到账','',a,o.title,'已入账',s,o.received,1,50,o.tier,.016,'','',o.id,50]);
        cloud[0].push(head({0:s,1:a,2:t.amount,3:t.type,5:t.memo,7:'已入账',8:t.amount,10:'CNY',15:t.id,21:t.category}),
          head({0:s,1:a,2:v.amount,3:v.type,4:b,7:'已入账',8:-v.amount,9:v.amount,10:'CNY',15:v.id}));
        cloud[3][0][2]=0;cloud[3][1][2]=98.4;
        window.sent=window.stage;window.stage=null;
        receive('sheetDone',JSON.stringify(cloud));
      };
    }""")
    tap('sheet')
    assert '核对本机闲鱼实收' in page.inner_text('#view')
    assert page.locator('[data-act=fieldSheet]').get_attribute('aria-pressed')=='true'
    tap('fieldPhone')
    assert '实收 ¥49.70' in page.inner_text('#view')
    tap('fieldSheet')
    assert '实收 ¥49.20' in page.inner_text('#view') and not js('!!window.saved || !!window.sent')
    tap('sheetConfirm')
    assert js("saved.orders[0].tier==='鱼小铺' && m.accounts[0].b===0 && m.accounts[1].b===98.4")
    tap('sheetRead')
    assert not confirm.count() and '已一致' in page.inner_text('#view')
    print('PASS: mobile-only receipt, fee selection, combined transfer, confirm and readback',width)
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
