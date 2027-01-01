'use strict';
const assert=require('node:assert/strict'),root='../app/src/main/assets/';
const M=require(root+'market'),I=require(root+'insights'),R=require(root+'returns');
const cn=day=>M.closure(false,day),us=day=>M.closure(true,day);
const dec='2026-12-25',jan='2027-01-01',prior='2026-12-24',next='2026-12-28';
assert.equal(cn(dec),'');
assert.equal(us(dec),'圣诞节休市');
assert.equal(cn(jan),'元旦休市');
assert.equal(us(jan),'元旦休市');
assert.equal(M.nextSession(true,dec),next);
assert.equal(M.nextSession(false,jan),'2027-01-04');
assert.equal(M.nextSession(false,'2027-02-04'),'2027-02-15');
assert.equal(M.nextSession(false,'2026-02-13'),'2026-02-24');
assert.equal(cn('2027-02-05'),'春节休市');
assert.equal(us('2027-02-05'),'');
assert.equal(cn('2026-10-10'),'周末休市');
assert.equal(us('2026-04-03'),'耶稣受难日休市');
assert.equal(us('2025-01-09'),'全国哀悼日休市');
assert.equal(us('2027-06-18'),'六月节休市');
assert.equal(us('2027-12-24'),'圣诞节休市');
assert.equal(us('2027-12-31'),'');
assert.equal(cn('2027-12-24'),'');
assert.equal(cn('2028-02-07'),''); // No published schedule in this build.
const session=beijing=>M.usSession(Date.parse(beijing+'+08:00'));
assert.equal(session(dec+'T01:59:59'),prior);
assert.equal(session(dec+'T02:00:00'),'');
assert.equal(session(dec+'T23:00:00'),'');
assert.equal(session('2026-12-26T00:10:00'),'');
assert.equal(session(jan+'T00:05:00'),'2026-12-31');
assert.equal(session(jan+'T22:30:00'),'');
assert.equal(session('2026-07-02T21:30:00'),'2026-07-02');
assert.equal(session('2026-07-03T22:00:00'),'');
const book={asof:'2026-12-01',accounts:[],history:[],rates:{CNY:1,USD:7},
 positions:[{ccy:'CNY',value:10},{ccy:'USD',value:20}],
 securities:[{g:0,n:'境内',c:'600111.SH',d:prior,p:10,q:1,v:10},
   {g:1,n:'海外',c:'DEMO',d:'2026-12-23',p:20,q:1,v:20}],
 series:{fxUSD:[[prior,7],[dec,7.1],[next,7.1]]},
 returnBasis:{closes:[{day:prior,at:prior,net:150,USD:[7,20]}]}};
const when=Date.parse(dec+'T23:42:00+08:00');
const tick='sh600111|11|10|'+dec+' 15:00:00';
const stale='usDEMO|20|19|'+prior+' 13:00:00';
const report=M.inspect(book,tick+'\n'+stale,when);
assert.equal(report.num,2); // Can still retrieve the prior session.
assert.equal(report.patch.securities[1].last.at,prior+' 13:00:00');
const cnOnly={...book,positions:book.positions.slice(0,1),securities:book.securities.slice(0,1)};
assert.equal(M.inspect(cnOnly,'',Date.parse(jan+'T16:00:00+08:00')).failed,0);
assert.equal(M.inspect(cnOnly,'',Date.parse('2027-01-04T16:00:00+08:00')).failed,1);
for(const raw of ['',stale,'usDEMO|21|20|'+dec+' 10:00:00','usDEMO|21|20|'+prior+' 15:50:00']){
 const r=M.inspect({...book,...report.patch},raw,when,true);
 assert.equal(r.num,0);
 if(!raw||raw.includes(dec)||raw===stale){
   assert.equal(r.failed,0);
   assert.equal(r.states['1:usDEMO'],'圣诞节休市');
 }
}
const close='usDEMO|'+prior+'|20';
assert.equal(R.merge(book,close,Date.parse(prior+'T17:59:59Z')).count,0);
assert.equal(R.merge(book,close,Date.parse(prior+'T18:00:00Z')).count,1);
const feed=[close,'usDEMO|'+dec+'|21','usDEMO|'+next+'|22','sh600111|'+prior+'|10',
 'sh600111|'+dec+'|11','sh600111|'+jan+'|13','usDEMO|'+jan+'|22'].join('\n');
const {data}=R.merge(book,feed,Date.parse('2027-01-05T09:00:00Z'));
assert.deepEqual(data.series.usDEMO,[[prior,20],[next,22]]);
assert.deepEqual(data.series.sh600111,[[prior,10],[dec,11]]);
const snap=I.snapshot(data,dec,book),[a,,u,,fx]=snap.groups;
assert.equal(a.total,1);
assert.equal(u.closed,'圣诞节休市');
assert.deepEqual([u.rows,u.missing,u.pending,u.annual],[[],[],[],null]);
assert.equal(fx.total,2);
assert.equal(snap.total,3);
const changes=days=>I.includeChanges({rows:[],inc:0,out:0,net:0},days).changes;
assert.equal(changes([snap]).partial,false);
const old=structuredClone(data);
old.series.usDEMO.splice(1,0,[dec,21]);
old.securities[1].last={at:dec+' 12:00:00',p:21,close:20,feed:true};
assert.equal(I.snapshot(old,dec,book).groups[2].rows.length,0);
assert.equal(I.snapshot(old,next,book).groups[2].rows[0].change,2);
assert.equal(old.series.usDEMO.length,3);
const only={...data,positions:data.positions.slice(0,1),securities:data.securities.slice(0,1)};
const first=I.snapshot(only,jan,only);
assert.equal(first.closed,true);
assert.equal(first.groups[0].missing.length,0);
const saturday='2027-01-09';
const staleWeekend={...only,securities:[{...only.securities[0],q:100,
 last:{at:saturday+' 15:00:01',p:11,close:10.35,feed:true}}]};
const off=I.snapshot(staleWeekend,saturday,staleWeekend);
assert.equal(off.groups[0].closed,'周末休市');
assert.equal(off.rows.length,0);
assert.equal(off.total,0);
assert.equal(off.groups[0].missing.length,0);
assert.equal(changes([I.snapshot(only,dec,only),first]).partial,false);
const missing=I.snapshot(only,'2027-01-04',only);
assert.deepEqual(missing.groups[0].missing,['境内']);
assert.equal(changes([snap,missing]).partial,true);
const paid={...only,returnBasis:{dividends:[{date:jan,c:'600111.SH',amount:2,ccy:'CNY'}],
 interest:[{date:jan,name:'券商现金',amount:.1}]}};
const income=I.snapshot(paid,jan,paid);
assert.equal(income.groups[0].closed,'元旦休市');
assert.equal(income.groups[0].total,2.1);
assert.equal(income.closed,false);
assert.equal(changes([income]).partial,false);
console.log('PASS: exchange closures, observed days, early close, dated cache, other markets, FX and payouts');
