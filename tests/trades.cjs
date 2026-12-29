'use strict';
const assert=require('node:assert/strict');
const root='../app/src/main/assets/';
const L=require(root+'ledger.js'),M=require(root+'market.js'),T=require(root+'trades.js'),I=require(root+'insights.js');
const yesterday='2025-04-07',day='2025-04-08',at=Date.parse(day+'T16:00:00+08:00');
const db={v:1,asof:yesterday,fxDate:yesterday,rates:{CNY:1,USD:7},cash:1028,
  accounts:[{n:'钱包',b:14,ccy:'CNY'}],history:[],orders:[],friends:[],batches:[],
  positions:[{bank:'众安',product:'碎股',value:2,cny:14,ccy:'USD'},
    {bank:'示例',product:'普通',value:1000,cny:1000,ccy:'CNY'}],
  securities:[{g:0,c:'XYZ',n:'示例',q:0.02,p:100,v:2,d:yesterday},
    {g:1,c:'600111.SH',n:'股票甲',q:100,p:10,v:1000,d:yesterday}]};
const image='股票买入成交\n你的下列股票买入指示已成交。\n委托详情：\n序号 买入股票 委托金额\n1 XYZ（示例） USD 1.95\n成交详情：\nXYZ（示例）－ 0.0196 股 ＠ USD\n100.4321\n请登入众安银行';
const x={...T.parse(image,day),g:0};
assert.deepEqual([x.bank,x.side,x.date,x.c,x.order,x.q,x.price,x.inferred],['众安','买入',day,'XYZ',1.95,0.0196,100.4321,true]);
const noisy=T.parse(image.replace('1.95','195').replace('0.0196','0 ， 0196').replace('USD\n100.','U SD\n100 ． '),day);
assert.deepEqual([noisy.q,noisy.price,noisy.order,noisy.mismatch],[0.0196,100.4321,undefined,true]);
assert.equal(T.parse('话费充值 USD 9.00',day),null);
assert.equal(T.parse('股票賣出成交\n成交詳情：XYZ (示例) - 0.015股 @ USD 120.12\n眾安',day).side,'卖出');
for(const bad of ['已撤单','卖出','未成交','成交详情：ABC 10股@USD30','XYZ(示例)-0.2股@USD12']){
  assert.throws(()=>T.parse(image+'\n'+bad,day));
}
assert.throws(()=>T.parse(image.replace('100.4321',''),day));
assert.throws(()=>T.parse(image.replace('USD\n','CNY\n'),day));
const result=T.prepare(db,x,day);
const traded=result.data;
assert.equal(result.after,0.0396);
assert.equal(L.replay(traded).positions[0].value,3.96);
assert.equal(L.replay(traded).cash,1041.72);
assert.equal(db.securities[0].q,0.02);
assert.deepEqual(L.replay(traded).accounts,db.accounts);
assert.equal(I.snapshot(traded,day).at,undefined);
assert.deepEqual(L.handoff(traded),L.handoff(db));
assert.deepEqual(T.undo(traded,0),db);
assert.deepEqual(L.validate(L.copy(traded)),traded);
assert.throws(()=>T.prepare(traded,x,day),/重复/);
assert.throws(()=>T.prepare(traded,{...x,date:'2025-04-09'},'2025-04-09'),/重复/);
for(const invalid of [{side:'卖出',q:0.03},{q:'0'},{q:'0.000000001'},{q:'1e5'},{price:0},{g:1},{g:null},{date:'2025-04-09'},{bank:'汇丰'}]){
  assert.throws(()=>T.prepare(db,{...x,...invalid},day));
}
const broken=L.copy(traded);
broken.securities[0].q+=1;
assert.throws(()=>L.validate(broken));
const sold=T.prepare(traded,{...x,side:'卖出',q:0.0396},day);
assert.equal(L.replay(sold.data).positions[0].value,0);
assert.equal(L.replay(sold.data).cash,1014);
assert.deepEqual(T.undo(sold.data,0),traded);
const newStock=T.prepare(db,{...x,c:'ABC',n:'新标的'},day);
assert.equal(L.replay(newStock.data).positions[0].value,3.97);
assert.deepEqual(T.undo(newStock.data,2),db);
const note=day+' 众安 · XYZ 买入 0.0196 股 @ USD 100.4321。委托 USD 1.95。原有 0.02 股，合计 0.0396 股。';
const str=stringValue=>({effectiveValue:{stringValue}});
const grid=[{values:[str('众安 · 美股')]},{},{values:[str('证券代码'),str('名称')]},
  {values:[str('XYZ'),str('示例'),{effectiveValue:{numberValue:0.0396},note}]}];
const read=T.fromSheet(db,grid,day);
assert.equal(read.pending.length,1);
assert.deepEqual(T.prepare(db,read.pending[0],day).data,traded);
assert.equal(T.fromSheet(traded,grid,day).pending.length,0);
assert.equal(T.fromSheet(sold.data,grid,day).skipped,1);
grid[3].values[2].effectiveValue.numberValue=.08;
assert.equal(T.fromSheet(db,grid,day).pending.length,0);
const receipt='交割单\n交易日期:2025/04/08\n证券代码 600111\n证券名称 股票甲\n交易方向 证券买入\n成交数量 100\n成交价格 10.50\n成交编号 A0001';
const cn={...T.parse(receipt,day),g:1};
const table='交割单\n成交日期 证券代码 证券名称 业务名称 成交数量 成交价格 成交金额 成交编号\n20250408 600111 股票甲 证券买入 100 10.50 1050 A0001';
assert.deepEqual(T.parse(table,day),T.parse(receipt,day));
assert.throws(()=>T.parse(table+'\n20250408 600111 股票甲 证券买入 100 10.50 1050 A0002',day));
assert.throws(()=>T.parse(table.replace('100 10.50','10010.50'),day));
assert.deepEqual([cn.c,cn.side,cn.q,cn.price,cn.ref,cn.date,cn.inferred],['600111.SH','买入',100,10.5,'A0001',day,false]);
const tick='sh600111|11|10.25|'+day+' 15:00:01';
function refresh(book,quote=tick){
  const r=M.inspect(book,quote,at);
  return I.track(L.replay(book),{...book,...r.patch},at);
}
const fresh=refresh(db);
assert.equal(I.mainland(fresh,day).total,75);
assert.equal(I.mainland(fresh,day).value,1100);
assert.equal(I.snapshot(fresh,day).total,75);
assert.equal(I.mainland(fresh,'2025-04-09').rows.length,0);
assert.equal(M.inspect(fresh,tick,at).num,0);
assert.equal(M.inspect(db,tick.replace('10.25','0'),at).num,0);
const old=L.copy(fresh);
delete old.securities[1].last.close;
delete old.valuationDays[0].rows[0].close;
assert.equal(I.mainland(old,day).missing.length,1);
assert.equal(I.snapshot(old,day).rows.length,0);
assert.equal(M.inspect(old,tick.replace('|11|','|12|'),at).num,0);
const upgraded=refresh(old);
assert.deepEqual(I.mainland(upgraded,day),I.mainland(fresh,day));
assert.equal(I.snapshot(upgraded,day).total,75);
const buy=T.prepare(upgraded,cn,day).data;
assert.throws(()=>T.prepare(buy,{...cn,price:9},day),/重复/);
assert.equal(I.mainland(buy,day).total,125);
const sell=T.prepare(buy,{...cn,q:200,price:10.8,side:'卖出',ref:'A0002'},day).data;
assert.equal(I.mainland(sell,day).total,85);
assert.equal(I.snapshot(sell,day).total,85);
assert.equal(I.mainland(T.undo(sell,1),day).total,125);
assert.equal(I.mainland(refresh(fresh,tick.replace('15:00:01','15:01:00')),day).total,75);
console.log('PASS: notifications, fills, full sale, duplicates, reversal, sheet backfill, close vs phone valuation, cache upgrade and intraday P&L');
