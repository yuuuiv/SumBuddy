'use strict';
const assert=require('node:assert/strict'),src='../app/src/main/assets/';
const L=require(src+'ledger'),R=require(src+'reconcile'),B=require(src+'localbook'),C=require(src+'corrections');
const date=L.day(),s=R.serial(date),wallet='收款钱包',bank='储蓄账户',item='测试商品';
const id=n=>String(n).repeat(19),head=x=>Object.assign([],x);
const order=(key,status,tier,rate,net)=>{
  const paid=status==='已到账';
  return [status,paid?'':net,wallet,item,paid?'已入账':'',paid?s:'',paid?net:'',1,50,tier,rate,paid?'':L.round(50-net),'',id(key),50];
};
const income=(key,net)=>head({0:s,1:wallet,2:net,3:'收入',5:'闲鱼 · '+id(key).slice(-6)+' · '+item,
  7:'已入账',8:net,10:'CNY',11:1,15:'XY-'+id(key),21:'二手交易'});
const move=(day,net,key)=>[day,wallet,net,'转账',bank,'转存','','已入账',-net,net,'CNY',1,'',0,'',key];
const fixture=updated=>[
  [head({7:'状态',15:'交易编号',21:'分类'}),income(1,updated?49.2:49.7),move(updated?s-1:s,updated?10:20,'M-1')],
  [head({6:'实收金额',10:updated?'预估费率':'费率',13:'订单编号'}),
   ...[1,2].map(i=>order(i,i===1?'已到账':'已发货',...(updated?['鱼小铺',.016,49.2]:['普通',.006,49.7]))),
   order(3,'待发货','无忧卖',...(updated?[.02,49]:[.016,49.2]))],
  [[.006,.016]],[[wallet,'CNY',updated?49.2:39.7],[bank,'CNY',updated?10:20]]
];
const before=fixture(false),cloud=fixture(true),base=R.parse(before);
const book={v:1,asof:date,fxDate:date,cash:59.7,rates:{CNY:1},friends:[],batches:[],sheet14:R.bind(before),
  accounts:before[3].map(([n,ccy,b])=>({n,ccy,b})),orders:[...base.O.values()].slice(1),
  history:[...base.T.values()].map(t=>({...t,net:t.target?0:t.amount,...(t.target?{}:{order:id(1),type:'闲鱼到账'})}))};
const sale={account:wallet,id:id(4),qty:1,amount:50,paidOn:date,title:item,received:49.7,tier:'普通'};
const phone=B.saleReceipt(book,sale,'receipt').data;
delete phone.orders.at(-1).feeVersion;
phone.batches.push(L.preview(phone,[{date,type:'转账',account:wallet,target:bank,amount:98.4,memo:'转存'}],'deposit').batch);
const untouched=L.copy(phone);
const p=R.plan(phone,cloud);
assert.deepEqual(p.conflicts,[]);assert.deepEqual(p.skips,[]);
assert.deepEqual(p.ops.map(x=>x.kind),['new','tx','tx']);
assert.equal(p.fieldChoices[0].selected,'sheet');
assert.deepEqual([p.ops[0].tier,p.ops[0].received,p.ops[1].amount],['鱼小铺',49.2,49.2]);
assert.deepEqual(L.replay(p.data).orders.map(x=>x.net),[49.2,49]);
assert.deepEqual(L.replay(p.data).accounts.map(x=>x.b),[0,108.4]);
assert.deepEqual(phone,untouched);
const keep=R.plan(phone,cloud,{fieldDecisions:new Map([[p.fieldChoices[0].id,'phone']])});
assert.deepEqual([keep.ops[0].tier,keep.ops[0].received],['普通',49.7]);
const noMatch=L.copy(phone);noMatch.batches.pop();
assert(R.plan(noMatch,cloud).conflicts.length);
const explicit=B.saleReceipt(book,sale,'explicit').data;
assert.equal(R.plan(explicit,cloud).ops[0].received,49.7);
assert.equal(B.addOrder(book,{...sale,tier:B.defaultSaleTier,status:'已发货'}).orders.at(-1).net,49.2);
assert.equal(B.saleReceipt(book,{...sale,id:id(3),received:47.3},'custom').data.batches[0].rows[0].amount,47.3);
const written=L.copy(cloud);
written[1].push(order(4,'已到账','鱼小铺',.016,49.2));
written[0].push(income(4,49.2),move(s,98.4,p.ops[2].id));
written[3][0][2]=0;written[3][1][2]=108.4;
const done=R.finish(p,written);
assert.equal(C.order(done,id(1)).tier,'鱼小铺');
for(const copy of [done,phone]){
  const retry=R.plan(copy,written);
  assert.deepEqual([retry.ops,retry.conflicts,retry.skips],[[],[],[]]);
  assert.deepEqual(L.replay(retry.data).accounts.map(x=>x.b),[0,108.4]);
  assert.equal(L.replay(retry.data).history.filter(x=>x.order).length,2);
}
for(const tamper of [
  x=>x[1][1][6]=49.1,
  x=>{x[1][1][6]=x[0][1][2]=49.1},
  x=>x[1][2][10]=.006,
  x=>x[1][3][1]=49.2,
  x=>x[0][2][9]=9,
  x=>x[0][2][4]=wallet,
  x=>x[1][1][3]='其他商品'
]){
  const bad=L.copy(cloud);tamper(bad);
  assert.throws(()=>R.plan(phone,bad));
}
assert.deepEqual(phone,untouched);
console.log('PASS tier migration, exact receipts, posted transfers, cancellation, offline choices, retry and idempotent sync');
