'use strict';
const assert=require('node:assert/strict');
const root='../app/src/main/assets/';
const L=require(root+'ledger.js'), I=require(root+'insights.js'), Range=require(root+'range.js'),M=require(root+'market.js');
const R=require(root+'reconcile.js');
const at=Date.parse('2026-01-06T23:00:00+08:00');
const before='2026-01-05',day='2026-01-06',tomorrow='2026-01-07';
assert.equal(Range.dates('本周','2027-01-03').start,'2026-12-28');
assert.equal(Range.dates('本周','2027-01-04').start,'2027-01-04');
assert.equal(I.dueDate(31,'2028-02-02'),'2028-02-29');
assert.equal(I.dueDate(2,'2026-12-03'),'2027-01-02');
assert.equal(I.dueDate(17,'2026-08-17'),'2026-08-17');
const accounts=[['卡',12,true],['已还清',0,true],['月结',25,true],['钱包',80],['外币',40,false,'USD'],['钞',10,false,'USD'],['外币卡',15,true,'USD']]
 .map(([n,b,debt=false,ccy='CNY'])=>({n,b,debt,ccy}));
const base={v:1,history:[],batches:[],accounts,asof:before,fxDate:before,rates:{CNY:1,USD:7},noteAccounts:['钞'],
 cash:984,friends:[],orders:[],positions:[{product:'组合',bank:'机构',value:20,cny:140,ccy:'USD'},
 {product:'基金账户',bank:'银行',value:100,cny:100,ccy:'CNY'},{product:'自估',bank:'手动',value:30,cny:30,ccy:'CNY'}],
 securities:[{c:'XYZ',g:0,n:'股票',p:10,q:1.5,v:15,d:'2026-01-02'},{c:'ABC001',n:'理财',wm:true,g:0,p:1,q:5,v:5,d:before},
 {c:'123456',n:'基金',g:1,p:1,q:100,v:100,d:before}]};
const feed='usXYZ|12|10|2026-01-06 09:30:00\nwmABC001|1.01|0|2026-01-06\njj123456|0.99|0|2026-01-06\nUSD|710|705|2026-01-06 09:01:00|712';
base.series={fxUSD:[[before,7],[day,7.12]]};
base.returnBasis={costs:[],interest:[],wallet:[],closes:[{day:before,at:before,net:984,USD:[6.9,55]}]};
const report=M.inspect(base,feed,at);
assert.equal(report.num,4);
const change=I.track(L.replay(base),{...base,...report.patch},at);
L.validate(JSON.parse(JSON.stringify(change)));
const s=I.snapshot(change,day);
assert.equal(s.rows.length,4);
assert.equal(s.rows.find(t=>t.id==='f:USD:spot').q,55);
assert.equal(s.rows.some(t=>t.id==='f:USD:cash'),false);
assert.equal(s.total,L.round(3.05*7.12-1+55*.12));
assert.equal(s.total,L.round(L.replay(change).cash-L.replay(base).cash));
assert.deepEqual(I.snapshot(I.track(L.replay(change),change,at),day),s);
assert.equal(M.inspect(change,feed,at).num,0);
assert.equal(M.inspect(change,'bad data',at).num,0);
const withReceipt={...change,batches:[L.preview(change,[{date:L.day(),amount:50,type:'收入',account:'外币',ccy:'USD',memo:'测试',fxMode:'custom',fx:7.1}],'receive').batch]};
const next=I.track(L.replay(withReceipt),{...withReceipt,series:{fxUSD:[[before,7],[day,7.2]]}},at+60000);
assert.equal(I.snapshot(next,day).total,L.round(3.05*7.2-1+55*.2));
assert.equal(I.snapshot(next,tomorrow).at,undefined);
const marked=I.track(L.replay(next),{...next,manualMarks:{2:{value:20,date:tomorrow}}},Date.parse('2026-01-06T16:00:00Z'));
assert.equal(I.snapshot(marked,tomorrow).total,-10);
assert.equal(I.snapshot(marked,day).total,I.snapshot(next,day).total);
assert.deepEqual(marked.batches,withReceipt.batches);
assert.equal(marked.valuationDays.length,2);
const header=obj=>Object.assign([],obj);
const raw=[[header({7:'状态',15:'交易编号'})],[header({6:'实收金额',13:'订单编号'})],[[.006,.016]],
 [['卡','CNY',12,'待还',23,0],['月结','CNY',25,'待还',0,46030],['已还清','CNY',0,'待还',8,0],['钱包','CNY',80,'正常',9,0]]];
const phone={...base,sheet14:R.bind(raw)};
const plan=R.plan(phone,raw);
assert.equal(plan.ops.length,0);
assert.equal(plan.down.length,3);
assert.equal(phone.repaymentDays,undefined);
const accepted=R.finish(plan,raw);
assert.equal(R.plan(accepted,raw).down.length,0);
assert.equal(I.repayments(accepted,day).length,3);
assert.equal(I.repayments(accepted,day)[0].due,'2026-01-08');
assert.equal(I.repayments(accepted,day)[1].due,'2026-01-23');
assert.equal(I.repayments(accepted,day)[2].due,'');
const altered=L.copy(raw);
altered[3][0][4]=2;
assert.throws(()=>R.finish(plan,altered));
accepted.repaymentDays[0]={name:'卡',day:19};
assert.equal(R.plan(accepted,altered).down.length,0);
assert.throws(()=>L.validate({...base,repaymentDays:[{name:'卡',day:43}]}));
console.log('PASS: Monday range, monthly billing, dated bills, read-only sheet preview, valuation and FX attribution, transfers excluded, Beijing reset');
