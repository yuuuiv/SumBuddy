'use strict';
const assert=require('node:assert/strict');
const src='../app/src/main/assets/',L=require(src+'ledger'),P=require(src+'range'),R=require(src+'reconcile'),S=require(src+'sales');
const cny='演示储蓄',jpy='演示外币',usd='美金',date=L.day(),serial=Date.parse(date+'T00:00:00Z')/86400000+25569;
const head=Object.assign([],{7:'状态',15:'交易编号'});
const accounts=[[cny,'CNY',9000],[jpy,'JPY',0],[usd,'USD',0]];
const raw=[[head],[Object.assign([],{6:'实收金额',13:'订单编号'})],[[.006,.016]],accounts];
const blank={v:1,asof:date,fxDate:date,rates:{CNY:1,JPY:.05,USD:7},accounts:accounts.map(([n,ccy,b])=>({n,ccy,b})),cash:9000,orders:[],friends:[],history:[],batches:[],sheet14:R.bind(L.copy(raw))};
{
 const id='ZY-sample',base=L.copy(raw);
 base[0].push([serial,cny,10,'支出','','旧备注','','已入账',-10,0,'CNY',1,'',0,'',id]);
 const db={...blank,sheet14:R.bind(base),localCorrections:[{kind:'row',id}],
   history:[{date,id,account:cny,ccy:'CNY',amount:10,type:'支出',memo:'平台 · 旧备注',net:-10}]};
 const p=R.plan(db,base);
 assert.deepEqual(p.ops.map(o=>o.kind),['txMemo']);
 assert.deepEqual(p.impact.balances,[]);
 assert.throws(()=>R.finish(p,base));
 const after=L.copy(base);
 after[0][1][5]='平台 · 旧备注';
 assert.equal(R.plan(db,after).ops.length,0);
 const done=R.finish(p,after);
 assert.equal(R.plan(done,after).ops.length,0);
 assert.equal(L.replay(done).cash,9000);
 after[0][1][5]='另一端';
 assert.throws(()=>R.plan(db,after));
 const wallet={...blank,accounts:[{n:'余额宝可用',ccy:'CNY',b:9000}],history:[{id,date,account:'余额宝可用',ccy:'CNY',type:'利息',amount:1,net:1}]};
 const replay=L.replay(wallet);
 assert.equal(replay.history[0].net,0);
 const g={rows:[],missing:[]};
 require(src+'returns').incomes(wallet,replay,date,{},g);
 assert.equal(g.rows[0].cny,1);
}
const history=[{id:'sample-1',date,account:cny,amount:204,type:'转账',target:jpy,net:0,ccy:'CNY'},{id:'sample-2',date,account:jpy,amount:4000,type:'转账',target:usd,net:0,ccy:'JPY'}];
const legs=[4200,28.6];
const updated=L.copy(raw);
updated[0].push(...history.map((t,i)=>[serial,t.account,t.amount,t.type,t.target,'',legs[i],'已入账',-t.amount,legs[i],t.ccy,1,'',0,'',t.id]));
const current={...blank,history,sheet14:R.bind(updated)};
const original=JSON.stringify(current),m=L.replay(current);
assert.equal(JSON.stringify(current),original);
assert.deepEqual(m.history.map(t=>t.incoming.amount),legs);
assert.equal(m.cash,blank.cash);
for(const mode of ['收付实现','权责发生']){
 const rows=P.project(current,m,mode);
 const run=(q='',filter={})=>P.run(rows,rows.length,{...P.empty(),...filter},q);
 assert.deepEqual([run().rows.length,run().net,run().neutral],[2,0,2]);
 assert.equal(run('4,200',{account:jpy,ccy:'JPY',min:4200,max:4200}).rows.length,1);
 assert.equal(run('4200',{account:jpy,ccy:'CNY'}).rows.length,0);
 assert.equal(run('4200',{ccy:'JPY',max:204}).rows.length,0);
 assert.equal(run('28.6',{ccy:'USD'}).rows.length,1);
 assert.equal(run('JPY').rows.length,2);
}
const missing=L.replay({...blank,history});
assert.equal(missing.history[0].incoming.amount,null);
const plan=R.plan(blank,updated);
assert.deepEqual([plan.ops.length,plan.down.length,plan.conflicts],[0,2,[]]);
assert(plan.down[0].includes('4200 JPY'));
assert.equal(blank.accounts[1].b,0);
const accepted=R.finish(plan,updated);
assert.deepEqual(accepted.accounts.map(x=>x.b),[8796,200,28.6]);
assert.equal(accepted.cash,9006.2);
const again=R.plan(accepted,updated);
assert.deepEqual([again.ops,again.down,again.conflicts],[[],[],[]]);
const bad=L.copy(updated);bad[0][1][9]=4111;
assert(R.plan(blank,bad).conflicts.length);
assert.throws(()=>R.finish(plan,bad),/金额变化/);
const id='1000000010000000001',sample='已发货，待买家确认收货\n商品示例 ￥10.00 × 2\n成交价 ￥20.00\n';
const suffix='\n交易快照\n支付宝交易号 1234567890123456789 1234\n下单时间 '+date+' 01:00:00';
const parse=s=>S.parseOrders(sample+s+suffix)[0]?.id;
for(const stamp of ['订 单 编 号 ⌄ '+id,'订单编号 复制\n'+id,'订单编号 v\n'+id.slice(0,10)+'\n'+id.slice(10)+' 复制',id+' 复制','订单編號 ◇'.replace('◇','∧')+id,id+'\n订单编号 复制','订单编号 '+id.replace('10','IO')]){
 assert.equal(parse(stamp),id,stamp);
 assert.equal(S.receipt('交易成功\n样例 ￥20.00\n预估到手 ¥19.88\n'+stamp+suffix)?.id,id,stamp);
}
for(const bad of [id+'9',id.slice(1),id+' '+id,'微信交易号 '+id,'支付宝交易号 '+id,'交易快照 '+id,'https://example.test/'+id]){
 assert(!parse('订单编号 '+bad+' 复制'));
}
assert(!parse('支付宝交易号 '+id+' 复制'));
assert.equal(S.orderNumber('订单编号：'+id+' 复制'),id);
assert(!S.orderNumber(id+'0'));
console.log('PASS transfer sides, projections, paired filters, preview, read-back, idempotence, malformed amounts and order boundaries');
