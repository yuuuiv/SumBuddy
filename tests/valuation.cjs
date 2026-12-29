'use strict';
const assert=require('node:assert/strict'),root='../app/src/main/assets/';
const L=require(root+'ledger.js'),M=require(root+'market.js'),I=require(root+'insights.js'),W=require(root+'wealth.js');
const day='2026-01-06',prev='2026-01-05',later='2026-01-07',serial=d=>Date.parse(d)/86400000+25569;
const bank='中国工商银行',n='工银理财·示例美元产品',c='00ZZ0000',disclosure='1'.repeat(22),registration='Z'+'2'.repeat(13);
const d={v:1,asof:prev,fxDate:prev,rates:{CNY:1,USD:7},cash:3000,history:[],batches:[],friends:[],orders:[],
 accounts:[{n:'测试定存',ccy:'USD',b:100}],positions:[
  {bank,product:n,value:99,ccy:'USD',cny:693},
  {bank:'证券',product:'美股',value:10,ccy:'USD',cny:70},
  {bank:'基金',product:'基金',value:100,ccy:'CNY',cny:100},
  {bank:'证券',product:'股票',value:100,ccy:'CNY',cny:100}],
 securities:[{g:1,c:'XYZ',n:'海外示例',q:1,p:10,v:10,d:prev},
  {g:2,c:'000123',n:'基金示例',q:100,p:1,v:100,d:prev},
  {g:3,c:'600111.SH',n:'境内示例',q:10,p:10,v:100,d:prev}]};
const raw={deposits:[{name:'测试定存',principal:100,ccy:'USD',end:serial('2027-01-05'),terms:'1/5 开立，12 个月 预计利息 3.65 美元'}],
 products:[{n,bank,c,total:100,date:serial(prev),q:100,p:1,disclosure,registration}]};
const snap=JSON.stringify(d),plan=W.fromSheet(d,raw,day);
assert.equal(plan.added.length,2);
assert.equal(JSON.stringify(d),snap);
const book=plan.data;
book.series={fxUSD:[[prev,7],[day,7.1],[later,7.1],['2026-01-08',7.1]]};
book.returnBasis={costs:[],interest:[],wallet:[],closes:[{day:prev,at:prev,net:3000,USD:[6.95,210]}]};
assert.equal(W.fromSheet(book,raw,day).added.length,0);
assert.equal(L.replay(book).positions[0].value,100);
assert.deepEqual(book.accounts,d.accounts);
assert.equal(book.cash,d.cash);
assert.equal(book.batches.length,0);
assert.equal(W.deposit({...raw.deposits[0],terms:'1/7 开立，12 个月，预计利息 3.65 美元'}),null);
assert.equal(W.deposit({...raw.deposits[0],terms:'1/5 开立，12 个月，预计利息 3.65 元'}),null);
assert.equal(W.fromSheet(d,{...raw,products:[{...raw.products[0],total:99}]},day).skips.length,1);
assert.equal(W.fromSheet(d,{...raw,deposits:[{...raw.deposits[0],principal:50}]},day).skips.length,1);
assert.equal(W.fromSheet(d,{...raw,products:raw.products.concat(raw.products)},day).added.length,1);
const t=book.termDeposits[0];
assert.equal(W.daily(t).change,.01);
assert.equal(I.snapshot(book,'2026-01-04').total,0);
assert.equal(I.snapshot(book,prev).total,.07);
assert.equal(I.snapshot(book,'2027-01-05').total,0);
assert.equal(W.daily({...t,start:'2028-02-28',end:'2028-03-01'}).days,2);
assert.throws(()=>L.validate({...book,termDeposits:[t,t]}));
assert.throws(()=>W.setTerm(book,t.name,{...t,end:t.start}));
assert.equal(W.setTerm(book,t.name,null).termDeposits.length,0);
const shot='持仓详情 工银理财·示例美元产品 '+c+' 总金额(美元) 100.00 持有份额(份) 100.00 可用份额(份) 100.00 最新净值(01.05) 1.000000 业绩周期 2023.05.03-2026.01.05';
const {initial}=M.photo(d,shot,day);
assert.equal(initial.c,c);
const added={...d,securities:[...d.securities,initial]};
assert.ok(!M.request(added).symbols.includes(c));
assert.throws(()=>M.photo(added,shot,day),/已记录/);
assert.throws(()=>M.photo(added,shot.replace('持有份额(份) 100','持有份额(份) 102'),day));
assert.throws(()=>M.photo(added,shot.replace('1.000000','1.030000'),day));
assert.ok(M.request(W.fromSheet(added,raw,day).data).disclosures.includes(c));
assert.equal(M.name({...book.securities[3],n:'示例'},book.positions[0]),n);
function refresh(before,lines,time){
 const ms=Date.parse(time+'+08:00'),r=M.inspect(before,lines,ms);
 assert.equal(r.num,lines.split('\n').length);
 return L.validate(I.track(L.replay(before),{...before,...r.patch},ms));
}
const ticks=['sh600111|11|10.2|'+day+' 15:10:00','usXYZ|11|10.5|'+day+' 09:30:00',
 'jj000123|1.01|0|'+day,'ic'+c+'|1.01|0|'+day,'USD|707|705|'+day+' 22:36:00|710'].join('\n');
const result=refresh(book,ticks,day+'T23:00:00');
const s=I.snapshot(result,day);
assert.deepEqual(s.groups.map(g=>g.total),[8,1,3.55,7.17,21]);
assert.equal(s.total,40.72);
assert.equal(s.total,L.round(s.rows.reduce((sum,x)=>sum+x.cny,0)));
const stale=L.copy(result);
delete stale.securities[2].last.close;
delete stale.valuationDays[0].rows.find(x=>x.id===I.assetId(stale.securities[2])).close;
assert.equal(I.snapshot(stale,day).total,32.72);
assert.equal(I.snapshot(stale,day).groups[0].missing.length,1);
const morning=refresh(result,'usXYZ|12|10.5|'+day+' 16:00:00',later+'T07:00:00');
assert.equal(I.snapshot(morning,later).total,.07);
assert.equal(I.snapshot(morning,day).groups[2].rows[0].change,1.5);
const evening=refresh(morning,'usXYZ|13|12|'+later+' 09:30:00',later+'T23:30:00');
assert.equal(I.snapshot(evening,later).groups[2].rows[0].change,1);
assert.equal(I.snapshot(evening,day).groups[2].rows[0].change,1.5);
const gap=refresh(book,'ic'+c+'|1.02|0|'+later+'\njj000123|1.02|0|'+later,later+'T20:00:00');
assert.equal(I.snapshot(gap,day).groups[3].total,7.17);
assert.equal(I.snapshot(gap,later).groups[3].total,7.17);
assert.equal(I.snapshot(gap,day).groups[3].rows[0].parts,2);
assert.equal(I.snapshot(gap,later).groups[1].pending.length,1);
assert.equal(I.snapshot(gap,'2026-01-08').total,.07);
assert.equal(I.snapshot(gap,'2026-01-08').groups[3].pending[0].p,1.02);
assert.equal(W.fromSheet(gap,raw,later).added.length,0);
console.log('PASS: one book, five subtotals, prior closes, US session rollover, NAV intervals, deposit dates, form and sheet deduplication, bank OCR');
