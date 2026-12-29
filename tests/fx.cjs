'use strict';
const assert=require('node:assert/strict'),src='../app/src/main/assets/';
const R=require(src+'reconcile'),L=require(src+'ledger'),B=require(src+'localbook');
const day=L.day(),ds=R.serial(day),A='钱包';
const head=values=>Object.assign([],values);
const init=()=>[[head({7:'状态',15:'交易编号'})],[head({6:'实收金额',13:'订单编号'})],[[.006,.016]],[[A,'CNY',0,'正常']],
 [head({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})]];
function seed(raw){return {v:1,asof:day,fxDate:day,rates:{CNY:1},accounts:[{n:A,b:0,ccy:'CNY'}],cash:0,orders:[],friends:[],positions:[],history:[],batches:[],sheet14:R.bind(L.copy(raw).slice(0,4))}}
function add(d,r,uid){return {...d,batches:[...d.batches,L.preview(d,[{date:day,account:A,...r}],uid).batch]}}

const Market=require(src+'market'),Period=require(src+'range');
const at=Market.fmt(Date.now()),spot=Market.quote('JPY|4.06|4.0|'+at+'|4.1','JPY');
assert.deepEqual(spot,{rate:.041,at});
assert.equal(Market.quote('JPY|4.1|4.0|'+at,'JPY'),null);
assert.equal(Market.quote('JPY|4.1|4.0|'+at+'|4.02','JPY'),null);
assert.equal(Market.quote('JPY|4.1|4.0|'+at+'|4.2|4.3','JPY'),null);
assert.equal(Market.quote('JPY|4.1|4.0|2000-01-01 00:00:00|4.2','JPY'),null);
assert.equal(Market.quote('JPY|4.1|4|2000-01-01 00:00:00','JPY'),null);
function commit(raw,p){
 const copy=L.copy(raw);
 assert.deepEqual(p.conflicts,[]);assert.deepEqual(p.skips,[]);
 for(const o of p.ops){
  if(o.kind==='friend'){
   const sign=o.direction==='应收'?1:-1;
   while(copy[4].length<=o.row-5)copy[4].push([]);
   copy[4][o.row-5]=head({0:o.person,1:o.title,6:o.direction,7:o.ccy==='JPY'?'':o.amount,
    8:o.ccy==='JPY'?o.nativeAmount:'',9:o.ccy==='JPY'?o.bookFx:'',10:sign*o.amount,11:0,12:sign*o.amount,
    13:sign>0?'待收':'待付',15:o.date||'',16:o.note,17:o.id,23:'有效',24:o.key});
  }else{
   const inc=L.positive.includes(o.type)?o.amount:-o.amount;
   copy[0].push([o.date,o.account,o.amount,o.type,o.target,o.memo,'','已入账',inc,'',o.ccy,o.bookFx||1,'',0,'',o.id]);
   const wallet=copy[3].find(x=>x[0]===o.account);
   assert.equal(wallet[1],o.ccy);wallet[2]=L.round(wallet[2]+inc);
   if(o.projectId){
    const project=copy[4].find(x=>x[24]===o.target);
    const sum=copy[0].filter(r=>r[4]===o.target).reduce((v,r)=>v+r[2],0);
    project[11]=L.round(sum*(o.projectFx||1));
    project[12]=L.round(project[10]-Math.sign(project[10])*project[11]);
    project[13]=project[12]>0?'待收':project[12]<0?'待付':'已结清';
   }
  }
 }
 const result=R.finish(p,copy);
 const again=R.plan(result,copy);
 for(const k of ['ops','up','down','skips','conflicts'])assert.deepEqual(again[k],[]);
 return [copy,result];
}
for(const [ccy,fx,units,part] of [['JPY',.04,10000,2500],['JPY',.040985,12345,3500],['HKD',.925,348.5,120.5],['KRW',.00512,123456,10000],['USD',7.12,104.75,10.77]]){
 const cloud=init(),db=seed(cloud);
 const account=ccy+'账户',base=fx*1.01;
 cloud[3].push([account,ccy,0,'正常']);db.accounts.push({n:account,ccy,b:0});db.rates[ccy]=base;
 const a={ccy,amount:units,account,fxMode:fx===.04?'four':'custom',fx,type:'收入',memo:'演示项目'};
 const amount=L.round(fx*units);
 const bill=add(db,a,'manual-099');
 assert.equal(L.replay(bill).history[0].net,amount);
 const upload=R.plan(bill,cloud);
 assert.equal(upload.impact.net,amount);assert.equal(upload.impact.balances[0].ccy,ccy);
 const [remote,back]=commit(cloud,upload);
 const pull=R.finish(R.plan(db,remote),remote);
 for(const x of [back,pull]){
  assert.equal(L.replay(x).accounts[1].b,units);
  assert.equal(L.replay(x).history[0].net,amount);
  assert.equal(L.replay(x).cash,L.round(units*base,1e8));
 }
 for(const dir of ['收','付']){
  const sign=dir==='收'?1:-1;
  const loc=B.addFriend(db,{...a,dir,person:'同学',title:'期初款'},'native-01');
  const [cr]=commit(cloud,R.plan(loc,cloud));
  const restored=R.finish(R.plan(db,cr),cr);
  assert.equal(L.replay(restored).friends[0].nativeAmount,units);
  const accrued=add(db,{...a,basis:'权责发生',person:'同学',category:'其他',type:sign>0?'收入':'支出'},'first-01');
  const f=L.replay(accrued).friends[0];
  assert.equal(f.remain,sign*amount);assert.equal(f.nativeRemain,units);
  const pay={type:'往来'+dir+'款',ccy,account,amount:part,target:f.id,fxMode:'custom',fx};
  const d=add(accrued,pay,'partial-1');
  assert.throws(()=>add(d,{...pay,amount:1,ccy:'CNY',account:A},'mixed'),/原币/);
  const [cl,d1]=commit(cloud,R.plan(d,cloud));
  const pulled=R.finish(R.plan(db,cl),cl);
  for(const x of [pulled,d1]){
   const m=L.replay(x);
   assert.equal(m.friends[0].nativeRemain,L.round(units-part));
   assert.equal(m.friends[0].remain,sign*L.round(amount-L.round(part*fx)));
   assert.equal(m.history.filter(x=>x.basis).length,1);
   assert.equal(Period.project(x,m,'权责发生').filter(Boolean)[0].net,sign*amount);
   assert.equal(Period.project(x,m,'收付实现').filter(Boolean)[0].net,sign*L.round(part*fx));
  }
  const end=add(d1,{...pay,amount:L.round(units-part)},'last-02');
  const [final,synced]=commit(cl,R.plan(end,cl));
  const C=require(src+'corrections');
  for(const mirror of [synced,R.finish(R.plan(db,final),final)]){
    const before=L.replay(mirror),last=before.history.at(-1);
    const form=C.makeDraft(mirror,before,last.id);
    const changed=C.saveRow(mirror,before,last.id,{...form.input,amount:L.round(last.amount-10)});
    assert.equal(changed.after.history.at(-1).sheetId,last.sheetId);
    assert.equal(changed.after.friends[0].nativeRemain,10);
    assert.equal(changed.data.localCorrections[0].id,last.id);
    const preview=R.plan(changed.data,final);
    assert.deepEqual(preview.ops,[]);
    assert(preview.skips.some(x=>x.includes('手机更正')));
  }
  const justPulled=L.replay(R.finish(R.plan(db,final),final));
  assert.equal(justPulled.friends.length,0);assert.equal(justPulled.accounts[1].b,sign*units);
  const cny=add(accrued,{type:pay.type,target:f.id,amount},'paid-03');
  commit(cloud,R.plan(cny,cloud));
 }
}
// Legacy rows have no app ID. The amount in H is only the CNY equivalent.
for(const [c,n,rate] of [['HKD',2400,.8333],['USD',1080.25,6.91],['KRW',250000,.00512345]]){
 const raw=init(),wallet=c+'卡',key='付｜甲｜代垫｜'+day,total=L.round(n*rate);
 raw[3].push([wallet,c,n,'正常']);
 const note=n.toLocaleString('en-US')+' '+c+' · 暂折 ↗';
 const row=head({0:'甲',1:'代垫',6:'应付',7:total,10:-total,11:0,12:-total,13:'待付',15:ds,16:note,23:'有效',24:key});
 raw[4].push(row);
 const d=seed(raw);
 d.accounts.push({n:wallet,ccy:c,b:n});d.rates[c]=rate;d.cash=total;
 d.friends.push({id:key,person:'甲',title:'代垫',remain:-total});
 const initial=L.totals(L.replay(d));
 d.sheet14=R.bind(L.copy(raw));
 const saved=L.replay(d);
 assert.equal(saved.friends[0].ccy,c);
 assert.equal(saved.friends[0].nativeRemain,n);
 assert.equal(saved.friends[0].provisionalFx,true);
 assert.deepEqual(L.totals(saved),initial);
 assert(!L.originalUnits(head({...row,16:'运费 '+note})));
 assert(!L.originalUnits(head({...row,14:'合并'})));
 assert.throws(()=>L.originalUnits(head({...row,25:rate*2})));
 assert.equal(L.originalUnits(head({...row,16:'[FX '+c+' '+n+' '+rate+'] 已登记'})).ccy,c);
 row[25]=rate;
 const sync=R.plan(d,raw);
 assert.deepEqual(sync.conflicts,[]);
 assert.equal(sync.ops.length,0);
 assert.equal(sync.down.length,1);
 const verified=R.finish(sync,raw),model=L.replay(verified);
 assert.equal(model.friends[0].bookFx,rate);
 assert.equal(model.friends[0].nativeAmount,n);
 assert.equal(R.plan(verified,raw).down.length,0);
 assert.deepEqual(L.totals(model),initial);
 const tx={type:'往来付款',target:key,ccy:c,account:wallet,fxMode:'custom',fx:rate};
 const partial=add(verified,{...tx,amount:200},'foreign-1');
 const [after,synced]=commit(raw,R.plan(partial,raw));
 assert.equal(L.replay(synced).friends[0].nativeRemain,n-200);
 const final=add(synced,{...tx,amount:n-200},'foreign-2');
 const [_,closed]=commit(after,R.plan(final,after));
 assert.equal(L.replay(closed).friends.length,0);
 assert.equal(L.replay(closed).accounts[1].b,0);
}
const db=seed(init()),a={amount:1000,dir:'收',person:'测试',title:'演示',ccy:'JPY'};
assert.equal(B.addFriend(db,{...a,fxMode:'four'},'id1').friends[0].remain,40);
assert.equal(B.addFriend(db,{...a,fxMode:'live',fx:spot.rate,fxAt:at,fxCurrency:'JPY'},'id1').friends[0].remain,41);
assert.throws(()=>B.addFriend(db,{...a,fxMode:'live'},'id1'),/实时/);
assert.throws(()=>B.addFriend(db,{...a,fxMode:'four',amount:100.2},'id1'),/整数/);
assert.throws(()=>B.addFriend(db,{...a,fxMode:'four',ccy:'USD'},'id1'),/日元/);
assert.throws(()=>add(db,{...a,fxMode:'four',type:'收入'},'id1'),/币种/);
console.log('PASS native money, 4 FX and live quote, payments, partial rounding, account validation, preview, cloud restore and retry');
