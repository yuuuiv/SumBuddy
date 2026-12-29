'use strict';
const assert=require('node:assert/strict'),src='../app/src/main/assets/';
const L=require(src+'ledger'),R=require(src+'reconcile'),B=require(src+'localbook');
const day=L.day(),cols=x=>Object.assign([],x);
function setup(ccy='JPY',units=10000,fx=.041,other=.04,dir='收',accrual=false){
 const raw=[[cols({7:'状态',15:'交易编号'})],[cols({6:'实收金额',13:'订单编号'})],
   [[.006,.016]],[['钱包','CNY',100,'正常'],['原币',ccy,0,'正常']],
   [cols({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})]];
 const input={ccy,person:'小林',title:'火车票',dir,amount:units,fxMode:'custom',fx};
 let d=B.create([{name:'钱包',b:100},{name:'原币',b:0,ccy,fx}]);
 if(accrual)d.batches.push(L.preview(d,[{...input,type:dir==='收'?'收入':'支出',memo:input.title,
   date:day,basis:'权责发生',category:'交通'}],'example-accrual').batch);
 else d=B.addFriend(d,input,'example');
 const item=L.replay(d).friends[0],id=item.id;
 const key=dir+'｜小林｜火车票'+(accrual?'｜'+day:'');
 const mark=accrual?{kind:'row',id:id.slice(3)}:{kind:'friend',id};
 d.localCorrections=[mark];
 const make=(rate,num=units)=>{
   const total=L.round(num*rate),signed=dir==='收'?total:-total;
   const note=(ccy==='JPY'?'':'[FX '+ccy+' '+num+' '+rate+'] ')+(accrual?'权责发生｜交通':'期初往来');
   return cols({0:'小林',1:'火车票',6:'应'+dir,7:ccy==='JPY'?'':total,8:ccy==='JPY'?num:'',9:ccy==='JPY'?rate:'',
     10:signed,11:0,12:signed,13:'待'+dir,15:accrual?R.serial(day):'',16:note,17:id,23:'有效',24:key});
 };
 while(raw[4].length<1265)raw[4].push([]);
 raw[4].push(make(other));
 d.sheet14=R.bind(L.copy(raw));
 const plan=(side,db=d,remote=raw)=>R.plan(db,remote,{friendDecisions:new Map([[id,side]])});
 return {d,raw,make,id,plan};
}
for(const [ccy,n,phone,sheet] of [['JPY',15000,.042123456,.04],['USD',15.1,7.02,7.12],
                                  ['HKD',820,.81,.84098],['KRW',42000,.0051,.005]]){
 for(const dir of ['收','付'])for(const accrual of [true,false]){
   const {d,raw,make,plan}=setup(ccy,n,phone,sheet,dir,accrual);
   const snapshot=JSON.stringify([d,raw]),apart=plan();
   assert.deepEqual(apart.conflicts,[]);assert.deepEqual(apart.skips,[]);
   assert.equal(apart.friendChoices.length,1);assert(apart.friendChoices[0].rateOnly);
   assert.deepEqual([apart.ops,apart.up,apart.down],[[],[],[]]);
   const pull=plan('sheet');
   assert.deepEqual(pull.conflicts,[]);assert.equal(pull.ops.length,0);
   const after=R.finish(pull,raw);
   assert.equal(L.replay(after).friends[0].bookFx,sheet);
   assert.equal(L.replay(after).cash,100);assert.equal(after.localCorrections.length,0);
   assert.equal(R.plan(after,raw).friendChoices.length,0);
   const push=plan('phone'),op=push.ops[0];
   assert.equal(push.ops.length,1);assert.equal(op.kind,'friendEdit');assert.equal(op.row,1270);
   assert.equal(push.impact.net,L.round((dir==='收'?1:-1)*(L.round(n*phone)-L.round(n*sheet))));
   assert.deepEqual(push.impact.balances,[]);assert.throws(()=>R.finish(push,raw));
   const next=L.copy(raw);next[4][1265]=make(phone);
   const done=R.finish(push,next);
   assert.equal(L.replay(done).cash,100);assert.equal(L.replay(done).history.length,+accrual);
   assert.equal(done.localCorrections.length,0);assert.equal(plan(null,done,next).friendChoices.length,0);
   assert.equal(plan(null,d,next).ops.length,0); // a prior write succeeded but its reply was lost
   assert.equal(JSON.stringify([d,raw]),snapshot);
   const altered=L.copy(raw);altered[4][1265]=make(sheet,n+5);
   const clash=plan(null,d,altered);
   assert(!clash.friendChoices[0].rateOnly);assert(clash.conflicts.length);
   assert.throws(()=>R.finish(clash,altered));
   assert.equal(L.replay(R.finish(plan('sheet',d,altered),altered)).friends[0].nativeAmount,n+5);
   assert.equal(plan('phone',d,altered).ops[0].nativeAmount,n);
   altered[4][1265]=make(sheet+.000001);
   assert.deepEqual(plan(null,d,altered).conflicts,[]);
 }
}
{
 const {d,raw,plan,id}=setup(),x=L.copy(d);
 x.batches.push(L.preview(x,[{type:'收入',date:day,amount:3,account:'钱包',memo:'普通收入'}],'normal').batch);
 const preview=plan(null,x);
 assert.deepEqual(preview.conflicts,[]);assert.deepEqual(preview.ops.map(o=>o.kind),['tx']);
 const partial={type:'往来收款',date:day,amount:4500,account:'原币',ccy:'JPY',fxMode:'four',target:id};
 d.batches.push(L.preview(d,[partial],'instalment').batch);
 const apart=plan();
 assert.deepEqual(apart.conflicts,[]);assert.equal(apart.ops[0].settledCny,180);
 assert.equal(apart.remaining[0][1],220);assert.equal(L.replay(apart.data).friends[0].remain,225.5);
 const aligned=plan('sheet');
 assert.deepEqual(aligned.conflicts,[]);assert.equal(aligned.ops[0].settledCny,180);
 assert.equal(L.replay(aligned.data).friends[0].remain,220);
 const paid=L.copy(raw),op=apart.ops[0];
 paid[0].push([op.date,'原币',4500,'往来收款',op.target,op.memo,'','已入账',4500,'','JPY',.04,'',0,'',op.id]);
 paid[3][1][2]=4500;paid[4][1265][11]=180;paid[4][1265][12]=220;
 const done=R.finish(apart,paid);
 assert(!plan('phone',done,paid).friendChoices[0].canPush);
 assert.equal(plan('phone',done,paid).ops.length,0);
 assert.deepEqual(plan(null,done,paid).conflicts,[]);
}
{
 const {d,raw}=setup('HKD',250,.89,.88,'付');
 const f=raw[4][1265],person=d.friends[0],id=f[24];
 f[17]='';f[16]='250 HKD · 暂折 ↗';f[25]=.88;
 f[26]={row:9,sheet:'分摊示例',gid:12};
 d.sheet14=R.bind(L.copy(raw));person.id=id;person.corrected=true;d.localCorrections[0].id=id;
 const p=R.plan(d,raw,{friendDecisions:new Map([[id,'phone']])});
 assert.deepEqual(p.conflicts,[]);assert.deepEqual(p.ops[0].link,f[26]);
 const next=L.copy(raw),r=next[4][1265];r[7]=222.5;r[10]=r[12]=-222.5;r[25]=.89;
 assert.deepEqual(R.plan(R.finish(p,next),next).friendChoices,[]);
 delete f[26];assert.equal(R.plan(d,raw,{friendDecisions:new Map([[id,'phone']])}).ops.length,0);
}
console.log('PASS: independent valuations, native principal changes, rate alignment, accruals, partial payments, linked rates, stale reads and retries');
