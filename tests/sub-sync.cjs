'use strict';
const assert=require('node:assert/strict'),src='../app/src/main/assets/';
const L=require(src+'ledger'),R=require(src+'reconcile'),S=require(src+'subscriptions'),P=require(src+'sub-sync');
const head=v=>L.copy(Object.assign([],v));
const today=L.day(),currency='CNY',account='钱包';
function plan(id,name,amount,options={}){
 return S.plan({id,name,amount,status:amount?'active':'verify',next:amount?'2028-01-31':'',
  ccy:currency,cycle:'month',account,note:'',...options});
}
const a=plan('one','服务一',10),b=plan('two','服务二',null,{ccy:'JPY',note:'=1+1'}),
 c=plan('three','服务三',22,{ccy:'EUR',cycle:'year',estimated:true});
const raw=[[head({7:'状态',15:'交易编号'})],[head({6:'实收金额',13:'订单编号'})],[[.006,.016]],[[account,currency,0,'正常']],
 [head({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})],
 [P.fields,P.encode(b),P.encode(c)]];
const db={v:1,asof:today,fxDate:today,cash:0,accounts:[{n:account,ccy:currency,b:0}],rates:{CNY:1},orders:[],history:[],
 friends:[],batches:[],positions:[],subscriptions:[a],sheet14:R.bind(raw.slice(0,4))};
const opt={onlySubs:true};
const simulate=(source,review)=>{
 const after=L.copy(source);
 for(const op of review.ops){
   assert.equal(op.kind,'sub');
   after[5][op.row-3]=op.cells;
 }
 return after;
};
const before=JSON.stringify(db);
const review=R.plan(db,raw,opt);
assert.equal(JSON.stringify(db),before);
assert.deepEqual([review.up.length,review.down.length,review.ops.length,review.conflicts.length],[1,2,1,0]);
assert.equal(review.ops[0].row,6);
assert.equal(review.impact.net,0);
assert.throws(()=>R.finish(review,raw),/回读|数量/);
const after=simulate(raw,review),both=R.finish(review,after);
assert.deepEqual(both.subscriptions,[a,b,c]);
assert.deepEqual(both.sheet14.raw.slice(0,4),db.sheet14.raw);
const stable=R.plan(both,after);
assert.equal(stable.ops.length+stable.down.length+stable.conflicts.length,0);
const edit=L.copy(after);
edit[5].reverse();edit[5].pop();edit[5].unshift(P.fields);
edit[5][3][2]=42;edit[5][3][5]=R.serial('2027-03-03');edit[5][3][1]='续费中';
const delta=R.plan(both,edit,opt);
assert.equal(delta.ops.length,0);assert.equal(delta.down.length,1);
const receive=R.finish(delta,edit);
assert.equal(receive.subscriptions[1].amount,42);assert.equal(receive.subscriptions[1].next,'2027-03-03');
const changed=L.copy(both);
changed.subscriptions[1].amount=7;
const conflict=R.plan(changed,edit,opt);
assert.equal(conflict.choices.length,1);
assert.throws(()=>R.finish(conflict,edit));
for(const side of ['sheet','phone']){
 const choice=R.plan(changed,edit,{...opt,decisions:new Map([['two',side]])});
 assert.equal(choice.conflicts.length,0);
 assert.equal(choice.ops.length,side==='sheet'?0:1);
 const cloud=simulate(edit,choice),saved=R.finish(choice,cloud);
 assert.equal(saved.subscriptions[1].amount,side==='sheet'?42:7);
 assert.equal(R.plan(saved,cloud,opt).ops.length,0);
}
const broken=L.copy(after);broken[5].pop();
assert.ok(R.plan(both,broken,opt).conflicts.length);
const duplicate=L.copy(after);duplicate[5].push(P.encode(b));
assert.throws(()=>R.plan(both,duplicate,opt),/重复/);
assert.throws(()=>R.plan(both,raw.slice(0,5),opt),/订阅计划/);
assert.ok(R.plan(both,raw.slice(0,5)).conflicts.length);
assert.ok(R.plan(db,raw.slice(0,5)).skips.length);
const shadow=L.copy(raw);shadow[5].push(P.encode({...a,id:'other'}));
assert.ok(R.plan(db,shadow,opt).conflicts.length);
const missing=L.copy(after);missing[5][1][1]='续费中';
assert.throws(()=>R.plan(db,missing,opt),/第 4 行/);
const moved=L.copy(after);moved[5][1][10]='edited';
assert.throws(()=>R.finish(review,moved),/回读/);
const withTx=L.copy(both);
withTx.batches.push(L.preview(both,[{date:today,account,type:'收入',memo:'收入测试',amount:5}],'example-001').batch);
withTx.subscriptions[0].next=S.advance(a);
const plansOnly=R.plan(withTx,after,opt);
assert.equal(plansOnly.ops.length,1);
const submitted=simulate(after,plansOnly),saved=R.finish(plansOnly,submitted);
assert.equal(S.advance(saved.subscriptions[0]),'2028-03-31');
assert.deepEqual(saved.batches,withTx.batches);
assert.equal(R.plan(saved,submitted).ops[0].kind,'tx');
const all=R.plan(withTx,after);
assert.deepEqual(all.ops.map(x=>x.kind),['tx','sub']);
assert.equal(all.impact.net,5);
const tx=all.ops[0];
submitted[0].push([tx.date,account,5,'收入','',tx.memo,'','已入账',5,'','CNY',1,'',5,'',tx.id]);
submitted[3][0][2]=5;
assert.equal(R.plan(R.finish(all,submitted),submitted).ops.length,0);
console.log('PASS: two-way plans, sort, conflict decisions, missing tabs, failed readback, isolated sync, combined cash and plans');
