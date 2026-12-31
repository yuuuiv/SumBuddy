'use strict';
const assert=require('node:assert/strict');
const root='../app/src/main/assets/', L=require(root+'ledger.js'),R=require(root+'returns.js');
const I=require(root+'insights.js'), W=require(root+'wealth.js'),T=require(root+'trades.js');
const today='2026-03-10',prior='2026-03-09',ms=Date.parse(today+'T16:00:00+08:00');
const serial=d=>Date.parse(d)/86400000+25569;
const d={v:1,asof:prior,fxDate:prior,rates:{CNY:1,USD:7},cash:4000,orders:[],batches:[],friends:[],history:[],
 accounts:[{n:'证券现金',b:50,ccy:'CNY'},{n:'余额宝可用',b:100,ccy:'CNY'},{n:'定存',b:300,ccy:'CNY'},{n:'信用账户',b:300,ccy:'CNY',debt:true}],
 positions:[{product:'股票',bank:'示例证券',ccy:'CNY',value:100,cny:100},{product:'银行理财',bank:'示例银行',ccy:'USD',value:100,cny:700}],
 securities:[{g:0,n:'示例',c:'000222.SZ',p:10,q:10,d:prior,v:100},{g:1,n:'示例美元',c:'WMSAMP',p:1,q:100,d:'2026-03-06',v:100,wm:true}]};
const sample='sz000222|2026-03-05|11\nsz000222|2026-03-06|10.5\nsz000222|2026-03-09|10\nsz000222|2026-03-10|11\nsz000222|2026-03-11|11\nsz000111|2026-03-10|30';
const series=R.merge(d,sample,ms);
assert.equal(series.count,1);
assert.equal(series.data.series.sz000222.length,4);
assert.equal(R.merge(d,sample,ms-3600000*2).data.series.sz000222.length,3);
assert.equal(R.merge(d,sample+'\nsz000222|2026-03-09|9',ms).count,0);
assert.equal(I.mainland(series.data,'2026-03-06').total,-5);
const basis={interest:[{name:'证券现金',date:prior,amount:2},{name:'余额宝可用',serial:serial(today)+.3,amount:.15}],
 wallet:[{name:'余额宝可用',date:today,amount:100,fund:'示例货币',annual:1.2}],
 fixings:[{at:serial(prior)+.9,net:2500,USD:[7,100]},{at:serial(prior)+.1,net:2000,USD:[7.2,120]},
  {at:serial(today)+.1,net:2490,USD:[6.95,98]}],
 costs:[{c:'000222.SZ',q:10,amount:88}],
 origins:[{c:'WMSAMP',start:'2025-01-01',q:100,principal:90,at:prior,nav:1.01,value:101,gain:11,paid:today,payout:1,estimated:true}]};
const raw={deposits:[],products:[],basis};
series.data.series.fxUSD=[[prior,7],[today,6.95]];
const plan=W.fromSheet(series.data,raw,today);
assert.equal(plan.added.length,1);
assert.equal(W.fromSheet(plan.data,raw,today).added.length,0);
assert.equal(d.securities[1].last,undefined);
assert.equal(plan.data.securities[1].last.p,1.01);
const live=L.replay(plan.data);
assert.equal(I.snapshot(plan.data,prior,live).groups[0].total,-3);
assert.equal(I.snapshot(plan.data,prior,live).groups[3].total,0);
const check=I.snapshot(plan.data,today,live);
const more=R.merge(plan.data,'wmWMSAMP|2026-03-06|1\nwmWMSAMP|2026-03-09|1.01',ms);
for(const day of ['2026-03-07','2026-03-08']){
  const group=I.snapshot(more.data,day,live).groups[3];
  assert.deepEqual([group.rows[0].carried,group.rows[0].cny,group.pending.length],[true,0,0]);
  assert.equal(group.annual,null); // No FX fixing for the denominator.
}
assert.equal(I.snapshot(more.data,prior,live).groups[3].rows.length,0);
assert.deepEqual(I.snapshot(more.data,today,live).groups[3].rows.filter(x=>x.statement).map(x=>x.change),[1]);
assert.deepEqual(check.groups.map(g=>g.total),[10,0,0,7.1,-5]);
assert.equal(check.total,12.1);
assert.equal(check.base,2500);
assert.equal(check.groups[0].base,150);
assert.equal(check.groups[4].rows[0].q,100);
live.history.push({date:today,type:'利息',account:'余额宝可用',amount:.15});
assert.equal(I.snapshot(plan.data,today,live).total,12.1);
const withFx={...plan.data,quoteAt:{USD:today+' 11:00:00'},priceFX:{USD:6.93},
 valuationDays:[{day:today,rows:[{id:'f:USD:spot',at:today+' 09:00:00',now:6.94,cny:-3,ccy:'USD'}]}]};
assert.equal(I.snapshot(withFx,today,live).groups[4].total,-5); // legacy bids have no effect
assert.equal(I.snapshot({...withFx,series:{}},today,live).groups[4].rows.length,0);
assert.equal(R.annual(5,1000,10),18.25);
assert.equal(R.annual(5,0,10),null);
assert.equal(R.allocation(live).total,1207);
assert.equal(R.allocation(live,true).total,1257);
assert.equal(R.allocation(live).groups.find(g=>g.key==='余额宝').rows[0].wallet.length,1);
{
 const portfolio={rates:{CNY:1,USD:7,HKD:.9,JPY:.05,KRW:.005},positions:[{product:'美股',ccy:'USD',value:100}],
   accounts:[['现金','CNY',100],['美元活期','USD',50],['港币','HKD',100],['日元','JPY',1000],['韩元','KRW',2000],['欠款','USD',50,true]].map(([n,ccy,b,debt])=>({n,ccy,b,debt}))};
 const fx=R.distribution(portfolio,true);
 assert.equal(fx.groups.length,5);
 assert.equal(fx.total,1300);
 assert.equal(fx.groups[0].original,150);
 assert.equal(fx.groups[0].total,1050);
 assert.equal(R.distribution(portfolio,true,new Set(['美股'])).total,600);
 const only=R.distribution(portfolio,false,new Set(['CNY','HKD','JPY','KRW']));
 assert.equal(only.total,1050);
 assert.deepEqual(only.groups.map(x=>x.total),[700,350]);
 assert.equal(R.distribution(portfolio,false).total,fx.total);
}
const trade=T.prepare(plan.data,{g:0,c:'000222.SZ',date:today,side:'买入',q:'2',price:'10.5',n:'示例'},today);
assert.equal(I.snapshot(trade.data,today).groups[0].total,11);
assert.equal(I.snapshot(trade.data,prior).groups[0].total,-3);
assert.equal(I.snapshot(T.undo(trade.data,0),today).groups[0].total,10);
assert.throws(()=>L.validate({...plan.data,series:{bad:[]}}));
console.log('PASS: verified daily returns, pre-snapshot prices, trade replay, annualization, bank statements, balance-neutral interest, FX reference and allocation');
