'use strict';
const assert=require('node:assert/strict'),root='../app/src/main/assets/';
const L=require(root+'ledger'),R=require(root+'reconcile'),C=require(root+'corrections');
const date=L.day(),ds=R.serial(date),head=o=>Object.assign([],o);
const raw=[[head({7:'状态',15:'交易编号',21:'期初分类'})],[head({6:'实收金额',13:'订单编号'})],[[.006,.016]],
 [['储蓄','CNY',500],['零钱','CNY',10],['外币','JPY',2500]],
 [head({0:'对象',1:'项目',6:'方向',7:'人民币',12:'待结校验',17:'来源编号',24:'收付项目'})]];
const base={v:1,asof:date,fxDate:date,rates:{CNY:1,JPY:.04},cash:610,history:[],friends:[],orders:[],
 accounts:raw[3].map(([n,ccy,b])=>({n,ccy,b})),batches:[],sheet14:R.bind(raw)};
function add(b,r,id){b.batches.push(L.preview(b,[{date,account:'储蓄',...r}],id).batch)}
function apply(src,p){
 const after=L.copy(src);
 for(const op of p.ops){
   const {row,amount,type,memo,id,split,account,target,category}=op;
   assert.equal(op.kind,'tx');
   const delta=type==='往来收款'?amount:-amount;
   after[0][row-5]=head({0:ds,1:account,2:amount,3:type,4:target,5:memo,6:split,7:'已入账',8:delta,10:'CNY',11:1,15:id,21:category||''});
   after[3].find(a=>a[0]===account)[2]+=delta;
   if(op.shareKeys){
     assert.equal(op.shareStart,65);
     for(const [i,key] of op.shareKeys.entries()){
       const n=op.shareTotal;
       while(after[4].length<=60+i)after[4].push([]);
       after[4][60+i]=head({0:key.split('｜')[1],1:memo,6:'应收',7:n,10:n,11:0,12:n,13:'待收',15:ds,
          17:'分摊-'+String(row).padStart(4,'0'),23:'有效',24:key});
     }
   }else if(type==='往来收款'){
     const f=after[4].find(r=>r[24]===target);
     f[11]+=amount;f[12]-=amount;if(!f[12])f[13]='已结清';
   }
 }
 return after;
}
for(const [type,split,total] of [['AA','小光',40],['垫付','小光',80],['指定分摊','小光=25',25]]){
 const b=L.copy(base);
 add(b,{type,amount:80,memo:'晚饭',split,category:'餐饮'},'meal');
 const open=R.plan(b,raw);
 assert.deepEqual(open.conflicts,[]);
 assert.equal(open.ops.length,1);
 assert.equal(open.impact.receivable,total);
 const key=L.replay(b).friends[0].id;
 const pay={type:'往来收款',account:'零钱',target:key,amount:total};
 add(b,pay,'paid');
 const plan=R.plan(b,raw);
 assert.deepEqual([plan.conflicts,plan.skips],[[],[]]);
 assert.deepEqual(plan.ops.map(x=>x.kind),['tx','tx']);
 assert.equal(plan.impact.net,total-80);
 assert.equal(plan.impact.receivable,0);
 assert.deepEqual(plan.remaining,[[key,0]]);
 const sheet=apply(raw,plan),saved=R.finish(plan,sheet);
 assert.deepEqual(R.plan(saved,sheet).ops,[]);
 const retry=R.plan(b,sheet);
 assert.deepEqual([retry.ops,retry.conflicts,retry.skips],[[],[],[]]);
 assert.deepEqual(L.replay(R.finish(retry,sheet)).accounts,L.replay(b).accounts);
 const restored=R.plan(base,sheet);
 assert.deepEqual(restored.conflicts,[]);
 const back=R.finish(restored,sheet),again=R.plan(back,sheet);
 assert.deepEqual([again.ops,again.conflicts,again.skips],[[],[],[]]);
 assert.deepEqual(L.replay(back).accounts,L.replay(saved).accounts);
 assert.equal(L.replay(back).projects.length,1);
 assert.equal(L.replay(back).history.length,2);
 const first=apply(raw,open);
 const later=R.plan(b,first);
 assert.equal(later.ops.length,1);
 assert.equal(later.ops[0].type,'往来收款');
 assert.equal(later.impact.net,0);
 assert.equal(later.impact.receivable,-total);
 assert.deepEqual(R.finish(later,sheet).friends,[]);
 const broken=L.copy(sheet);broken[4][60][17]='manual';
 assert.throws(()=>R.finish(plan,broken),/分摊/);
}
{
 const id='M-demo',sheet=L.copy(raw);
 sheet[0].push([ds,'储蓄',100,'转账','外币','换汇',2500,'已入账',-100,2500,'CNY',1,'',0,'',id]);
 const b={...base,sheet14:R.bind(sheet),history:[{date,id,amount:100,ccy:'CNY',type:'转账',account:'储蓄',target:'外币',memo:'换汇',net:0}]};
 const m=L.replay(b);
 const edited=C.saveRow(b,m,id,{...C.makeDraft(b,m,id).input,amount:96,legAmount:2450,memo:'备注',category:'换汇'}).data;
 const p=R.plan(edited,sheet);
 assert.deepEqual([p.skips,p.conflicts],[[],[]]);
 assert.equal(p.ops.length,1);
 assert.equal(p.ops[0].kind,'txEdit');
 assert.deepEqual(p.impact.balances.map(x=>x.next),[504,2450]);
 assert.equal(p.impact.net,2);
 const after=L.copy(sheet);
 Object.assign(after[0][1],{2:96,5:'备注',6:2450,8:-96,9:2450,21:'换汇'});
 after[3][0][2]=504;after[3][2][2]=2450;
 const saved=R.finish(p,after);
 assert.deepEqual(R.plan(saved,after).ops,[]);
 assert.equal(saved.localCorrections.length,0);
 assert.deepEqual(L.replay(R.finish(R.plan(b,after),after)).accounts,L.replay(edited).accounts);
 const conflict=L.copy(after);
 Object.assign(conflict[0][1],{6:2400,9:2400});conflict[3][2][2]=2400;
 const choice=R.plan(edited,conflict).fieldChoices[0];
 assert.equal(choice.field,'split');
 assert.equal(choice.ccy,'JPY');
 const decide=side=>R.plan(edited,conflict,{fieldDecisions:new Map([[choice.id,side]])});
 assert.equal(decide('phone').ops[0].next.split,2450);
 assert.equal(L.replay(R.finish(decide('sheet'),conflict)).accounts[2].b,2400);
 after[0][1][9]=2500;assert.throws(()=>R.finish(p,after));
}
{
 const b=L.copy(base);
 add(b,{type:'AA',amount:10,memo:'茶水',split:'阿明、小蓝'},'tea');
 const claims=L.replay(b).projects;
 assert.deepEqual(claims.map(x=>x.remain),[3.33,3.33]);
 add(b,{type:'往来收款',account:'零钱',target:claims[0].id,amount:2},'repay');
 const p=R.plan(b,raw);
 assert.deepEqual(p.conflicts,[]);
 assert.equal(p.impact.receivable,4.66);
 assert.equal(p.impact.net,-3.34);
 assert.deepEqual(p.remaining.map(x=>x[1]),[1.33,3.33]);
}
{
 const b=L.copy(base),sheet=L.copy(raw);
 b.accounts[0].n=sheet[3][0][0]='上海交通卡';
 b.sheet14=R.bind(sheet);
 const entry={type:'支出',amount:3,account:'上海交通卡',memo:'上海公共交通卡 · 11:08:01'};
 add(b,entry,'trip');
 sheet[0].push([ds,entry.account,3,'支出','','上海公共交通卡 · 08:02:01','','已入账',-3,'','CNY',1,'',-3,'','ZY-other']);
 sheet[3][0][2]-=3;
 const p=R.plan(b,sheet);
 assert.deepEqual([p.conflicts,p.ops.length,p.down.length],[[],1,1]);
 sheet[0][1][5]=entry.memo;
 assert.ok(R.plan(b,sheet).conflicts.length);
}
console.log('PASS shared payment and receipt, retries, derived records, transit times and cross-currency edits');
