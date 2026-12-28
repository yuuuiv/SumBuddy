'use strict';
const assert=require('node:assert/strict'),src='../app/src/main/assets/';
const R=require(src+'reconcile'),L=require(src+'ledger'),B=require(src+'localbook');
const day=L.day(),ds=R.serial(day),A='钱包';
const head=values=>Object.assign([],values);
const init=()=>[[head({7:'状态',15:'交易编号'})],[head({6:'实收金额',13:'订单编号'})],[[.006,.016]],[[A,'CNY',0,'正常']],
 [head({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})]];
function seed(raw){return {v:1,asof:day,fxDate:day,rates:{CNY:1},accounts:[{n:A,b:0,ccy:'CNY'}],cash:0,orders:[],friends:[],positions:[],history:[],batches:[],sheet14:R.bind(L.copy(raw).slice(0,4))}}
function add(d,r,uid){return {...d,batches:[...d.batches,L.preview(d,[{date:day,account:A,...r}],uid).batch]}}
function server(raw,ops){
 const s=L.copy(raw);
 for(const o of ops){
  if(o.kind==='friend'){
   while(s[4].length<=o.row-5)s[4].push([]);
   s[4][o.row-5]=head({0:o.person,1:o.title,6:o.direction,7:o.amount,10:o.amount*(o.direction==='应收'?1:-1),
     15:o.date||'',16:o.note,17:o.id,23:'有效',24:o.key});
  }else{
   const inc=(o.type==='往来收款'?1:-1)*o.amount;
   s[3][0][2]=L.round(s[3][0][2]+inc);
   s[0].push([o.date,A,o.amount,o.type,o.target,o.memo,'','已入账',inc,'','CNY',1,'',0,'',o.id]);
  }
 }
 for(const f of s[4].slice(1))if(f[24]){
  f[11]=L.round(s[0].slice(1).filter(r=>r[4]===f[24]).reduce((s,r)=>s+r[2],0));
  f[12]=L.round(f[10]-Math.sign(f[10])*f[11]);
  f[13]=f[12]>0?'待收':f[12]<0?'待付':'已结清';
 }
 return s;
}
for(const sign of [1,-1]){
 const cloud=init(),db=seed(cloud),type=sign>0?'收入':'支出',pay=sign>0?'往来收款':'往来付款';
 const start={type,basis:'权责发生',person:'小宇',memo:'演示项目',amount:60,category:'其他'};
 const owed=add(db,start,'manual-1'),claim=L.replay(owed).friends[0],part={type:pay,target:claim.id,amount:16.5};
 const partial=add(owed,part,'manual-2'),full=add(partial,{...part,amount:43.5},'manual-3');
 const p=R.plan(partial,cloud);assert.deepEqual(p.conflicts,[]);assert.equal(p.ops.length,2);assert.equal(p.ops[0].row,1270);
 assert.equal(p.ops[1].target,p.ops[0].key);assert.equal(p.impact.net,sign*60);assert.equal(p.impact.balances[0].delta,sign*16.5);
 assert.equal(sign>0?p.impact.receivable:p.impact.payable,43.5);
 const c1=server(cloud,p.ops);assert.equal(cloud[0].length,1);assert.equal(db.batches.length,0);
 const half=R.finish(p,c1);assert.equal(L.replay(half).friends[0].remain,sign*43.5);
 const retry=R.plan(partial,c1);assert.deepEqual(retry.conflicts,[]);assert.equal(retry.ops.length,0);
 assert.equal(retry.down.length,2);assert.equal(L.replay(R.finish(retry,c1)).friends.length,1);
 const halfPull=R.finish(R.plan(db,c1),c1);
 assert.equal(L.replay(halfPull).friends[0].remain,sign*43.5);
 const last=add(halfPull,{...part,amount:43.5},'finish-4');
 const q=R.plan(last,c1);assert.deepEqual(q.conflicts,[]);assert.equal(q.ops.length,1);
 assert.equal(q.ops[0].id,'FR-'+q.ops[0].target);assert.equal(q.impact.net,0);
 const c2=server(c1,q.ops);const done=R.finish(q,c2);
 const both=R.plan(full,cloud);assert.equal(both.ops.length,3);assert.deepEqual(both.conflicts,[]);
 assert.equal(both.impact.net,sign*60);assert.equal(both.impact.receivable,0);assert.equal(both.impact.payable,0);
 for(const result of [done,R.finish(both,c2),R.finish(R.plan(db,c2),c2),R.finish(R.plan(half,c2),c2)]){
   const m=L.replay(result);assert.equal(m.cash,sign*60);assert.equal(m.friends.length,0);
   assert.equal(m.history.length,3);assert.equal(m.history.filter(r=>r.accrual).length,2);
   const current=R.plan(result,c2);assert.deepEqual(current.conflicts,[]);assert.deepEqual(current.ops,[]);assert.deepEqual(current.down,[]);
 }
 const duplicate=R.plan(add(owed,start,'other-1'),cloud);assert(duplicate.conflicts.length);
 const stale=L.copy(c1);stale[4][1265][12]=100;assert.throws(()=>R.finish(p,stale));
 const removed=L.copy(c1);removed[4].pop();assert.throws(()=>R.plan(half,removed));
 const adjusted=server(c1,[{...q.ops[0],id:'OTHER-1',amount:1}]);
 assert(R.plan(last,adjusted).conflicts.length);
 const manual=server(c1,[{...q.ops[0],id:'manual-cloud',memo:'手工结算'}]);
 const pulled=R.finish(R.plan(half,manual),manual);assert.equal(L.replay(pulled).history.at(-1).memo,'手工结算');
 assert.equal(R.plan(pulled,manual).ops.length,0);
}
const cloud=init(),db=seed(cloud),loc=B.addFriend(db,{person:'测试',title:'期初款项',amount:7,dir:'收'},'xyz-abc');
const p=R.plan(loc,cloud);assert.deepEqual(p.conflicts,[]);assert.equal(p.ops[0].date,0);
const c=server(cloud,p.ops);const d=R.finish(p,c);
const qr=R.plan(add(d,{type:'往来收款',amount:7,target:'LOC-xyz-abc'},'pay-07'),c);
assert.equal(qr.ops.length,1);assert.deepEqual(qr.conflicts,[]);
assert.equal(L.replay(R.finish(qr,server(c,qr.ops))).friends.length,0);
console.log('PASS: new receivables/payables, partial and final settlement, one batch, restore, duplicate guard, stale cells, concurrent overpayment, manual settlement, local opening claims');
