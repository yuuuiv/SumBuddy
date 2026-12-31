'use strict';
const assert=require('node:assert/strict');
const root='../app/src/main/assets/',R=require(root+'returns'),I=require(root+'insights');
const prev='2026-02-28',day='2026-03-01',next='2026-03-02';
const db={asof:'2026-03-14',accounts:[{n:'钱包',ccy:'JPY',b:40000},{n:'卡',ccy:'CNY',b:2600}],
  series:{fxJPY:[['2026-02-22',.042],[prev,.041],[day,.0408],[next,.0407]]},positions:[],history:[]};
const conversion={id:'abc',date:day,ccy:'JPY',amount:60000,account:'钱包',target:'卡',to:'CNY',received:2454};
const basis=R.readBasis(db,{openings:[{date:day,ccy:'JPY',q:100000}],conversions:[conversion]},next);
const doc=R.trimCache({...db,returnBasis:basis});
assert.equal(R.calendarStart(doc),day);
assert.equal(I.snapshot(doc,prev,doc),null);
assert.deepEqual(R.exchange(doc,prev,doc),[]);
assert.equal(doc.series.fxJPY[0][0],prev);
assert.equal(db.series.fxJPY.length,4);
const posted={...conversion,type:'转账',incoming:{amount:2454,ccy:'CNY'}};
const live={...doc,history:[posted]};
const before=JSON.stringify(live);
const [yen]=R.exchange(doc,day,live);
assert.deepEqual([yen.q,yen.remaining,yen.spot,yen.execution,yen.cny,yen.approx],[100000,40000,-8,-6,-14,false]);
assert.equal(yen.deals.length,1);
assert.equal(R.exchange(doc,day,doc)[0].cny,-14);
assert.equal(I.snapshot(doc,day,live).total,-14);
assert.equal(R.exchange(doc,next,live)[0].q,40000);
assert.equal(R.exchange(doc,next,live)[0].cny,-4);
assert.equal(JSON.stringify(live),before);
const flat={...doc,series:{fxJPY:[[prev,.041],[day,.041]]}};
const execute=history=>R.exchange(flat,day,{history})[0];
assert.equal(execute([{...posted,incoming:{ccy:'CNY',amount:2460}}]).cny,0);
assert.equal(execute([{...posted,amount:100000,incoming:{ccy:'CNY',amount:4100}}]).cny,0);
assert.equal(execute([{...posted,incoming:{ccy:'JPY',amount:60000}}]).deals.length,0);
assert.equal(execute([{...posted,amount:5000,incoming:{ccy:'CNY',amount:null}}]).issues.length,1);
const buy={id:'buy',type:'转账',ccy:'CNY',date:day,amount:400,incoming:{ccy:'JPY',amount:10000}};
const noRemote={...doc,returnBasis:{...basis,conversions:[]}};
const purchase=R.exchange(noRemote,day,{history:[buy]})[0];
assert.deepEqual([purchase.execution,purchase.spot,purchase.cny],[8,-20,-12]);
const pair=[{type:'转出',ccy:'JPY',amount:60000,date:day,paired:{ccy:'CNY',amount:2454}},
  {type:'转入',ccy:'CNY',amount:2454,date:day,paired:{ccy:'JPY',amount:60000}}];
assert.equal(R.exchange(noRemote,day,{history:pair})[0].cny,-14);
const intra={...noRemote,returnBasis:{...basis,conversions:[],openings:[{date:day,ccy:'JPY',q:0}]}};
const roundTrip=R.exchange(intra,day,{history:[buy,{...posted,amount:10000,incoming:{ccy:'CNY',amount:395}}]})[0];
assert.deepEqual([roundTrip.remaining,roundTrip.cny],[0,-5]);
const wallet={...db,positions:[{ccy:'USD'}],securities:[{g:0,c:'TEST01',q:100,wm:true,p:1,d:prev}],
 series:{fxUSD:[[prev,7],[day,7],[next,7]],wmTEST01:[[prev,1],[day,1.02]]}};
const mark={c:'TEST01',q:100,at:day,nav:1.02,paid:next,payout:2};
const notes=R.readBasis(wallet,{bankMarks:[mark,mark]},next);
assert.equal(notes.bankMarks.length,1);
const bankDoc={...wallet,returnBasis:notes};
const income=(data,date)=>I.snapshot(data,date,{...data,history:[]}).groups[3];
assert.equal(income(bankDoc,day).total,0);
assert.equal(income(bankDoc,next).total,14);
const zero={...bankDoc,returnBasis:{...notes,bankMarks:[{...mark,payout:0}]}};
assert.equal(income(zero,day).total,14);
assert.equal(income(zero,next).rows[0].change,0);
{
 const sparse={...wallet,series:{...wallet.series,wmTEST01:[[prev,1],[next,1.02]]}};
 const g=income(sparse,day),row=g.rows[0];
 assert.deepEqual([row.at,row.navDate,row.carried,row.statement,row.change,row.cny],[day,prev,true,undefined,0,0]);
 assert.deepEqual([g.pending.length,g.missing.length,g.base,g.total,g.annual],[0,0,700,0,0]);
 assert.equal(income(sparse,next).total,14);
 assert.equal(income(wallet,next).pending[0].reason,'待披露');
 const statement={...sparse,returnBasis:{bankMarks:[{c:'TEST01',q:100,paid:day,payout:2}]}};
 assert.equal(income(statement,day).rows[0].statement,true);
 assert.equal(income(statement,day).total,14);
 const backfill={...sparse,series:{...wallet.series,wmTEST01:[[prev,1],[day,1.01],[next,1.02]]}};
 assert.deepEqual([income(backfill,day).total,income(backfill,next).total],[7,7]);
 const purchase={...sparse,securities:[{...sparse.securities[0],purchase:{start:prev,price:1}}],
   series:{...sparse.series,wmTEST01:[[next,1.02]]}};
 assert.equal(income(purchase,day).rows.length,0);
 assert.deepEqual(sparse.series.wmTEST01,[[prev,1],[next,1.02]]);
}
{
 const result={rows:[[{date:day,type:'利息',net:2,account:'证券现金'},0]],inc:12,out:4,net:8};
 const one=(date,values)=>({day:date,rows:[{}],groups:values.map((total,i)=>({
   total,key:i,rows:[i===0?{income:'证券现金'}:{}],pending:[],missing:[]}))});
 const days=[one(day,[100,-10,20,-2,1]),one(next,[-50,12,-10,2,-1])];
 const sum=I.includeChanges(result,days);
 assert.deepEqual([sum.inc,sum.out,sum.net],[145,77,68]);
 assert.equal(sum.changes.overlap,2);
 const snap=date=>({total:date===day?10:20,rows:[]});
 const m={cash:1130,orders:[],friends:[],history:[{date:day,net:100}]};
 assert.equal(I.opening(db,m,day,next,snap).base,1000);
 assert.equal(I.opening(db,m,day,next,()=>({base:900})).base,900);
 assert.equal(R.annual(10,0,1),null);
}
console.log('PASS: opening month, dated currency holdings, conversions, matched legs, bank statement date and zero');
