'use strict';
const assert=require('node:assert/strict');
const L=require('../app/src/main/assets/ledger.js');
const B=require('../app/src/main/assets/localbook.js');
const M=require('../app/src/main/assets/market.js');
const now=Date.parse('2025-07-02T20:15:00Z');
const d=B.create([{name:'demo',b:'10',ccy:'CNY'}]);
let db=B.addPosition(d,{name:'example',b:'12',ccy:'USD',fx:'7',track:true,units:'3',symbol:'XYZ',quoteDay:'2025-07-01'});
db=B.addPosition(db,{name:'fund',b:'10',ccy:'CNY',track:true,units:'10',symbol:'111111',quoteDay:'2025-07-01'});
db=B.addPosition(db,{name:'test',b:'10',ccy:'USD',track:true,securityType:'boc',units:'10',symbol:'TESTUSD',quoteDay:'2025-07-01'});
db.fxDate='2025-07-01';delete db.rateDates;
const data='usXYZ|4.2|4|2025-07-02 16:00:01\njj111111|1.02|0|2025-07-02\nwmTESTUSD|1.01|0|2025-07-02\nUSD|710|699|2025-07-03 03:00:00|715';
const midnight=Date.parse('2025-07-03T00:24:00+08:00');
assert.equal(M.usSession(midnight),'2025-07-02');
assert.equal(M.usSession(Date.parse('2026-12-30T00:24:00+08:00')),'2026-12-29');
const tick=M.inspect(db,'usXYZ|4.1|4|2025-07-02 12:00:00\nusXYZ|4.2|4|2025-07-02 12:23:00|east',midnight,true);
assert.equal(tick.patch.securities[0].last.p,4.2);
assert.equal(tick.total,1);
const old=JSON.stringify(db);
assert.deepEqual(M.request(db),{symbols:'usXYZ,jj111111,wmTESTUSD',disclosures:'',currencies:['USD']});
const r=M.inspect(db,data,now);
assert.equal(r.num,4);
assert.equal(r.failed,0);
assert.equal(JSON.stringify(db),old);
const next=L.validate({...db,...r.patch});
const actual=L.replay(next);
assert.equal(actual.positions[0].value,12.6);
assert.equal(actual.positions[1].value,10.2);
assert.equal(actual.positions[2].value,10.1);
assert.equal(next.priceFX.USD,7.15);
assert.equal(next.priceCash.USD,7.15);
assert.equal(next.rates.USD,7);
assert.deepEqual(L.handoff(db),L.handoff(next));
assert.equal(M.inspect(next,data,now).num,0);
assert.equal(M.inspect(db,'',now).failed,4);
for(const bad of [data+ '\n'+data, 'usXYZ|4|4|2025-07-03 16:00:00',
 'usXYZ|4|4|2025-07-02 17:30:00','usXYZ|400|4|2025-07-02 15:55:00',
 'USD|710|699|2025-07-03 03:00:00','USD|92|91|2025-07-03 00:00:00|95','wmTESTUSD|1.22|0|2025-07-02',
 'jj111111|1.03|0|2025-02-30','usU|4|4|2025-07-02 16:00:01',
 'wmTESTUSD|0|0|2025-07-02'])assert.equal(M.inspect(db,bad,now).num,0);
console.log('PASS quote validation, rates, net value, replay, rejection and duplicate guards');
