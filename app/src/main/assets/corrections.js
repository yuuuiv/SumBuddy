'use strict';
// Everything here proposes a replacement on a detached copy. No I/O, no compensating transactions.
const Corrections=(()=>{
 const L=typeof module==='undefined'?Ledger:require('./ledger.js');
 const B=typeof module==='undefined'?LocalBook:require('./localbook.js');
 const M=typeof module==='undefined'?Market:require('./market.js');
 const check=(test,why)=>{if(!test)throw Error(why)};
 const regular=['收入','支出','退款','利息','手续费','转账','还款'];
 const transfer=r=>['转账','还款'].includes(r.type);
 const payment=r=>['往来收款','往来付款'].includes(r.type);
 const orderId=r=>r.order||(/^XY-\d{19}$/.test(r.sheetId||r.id)?(r.sheetId||r.id).slice(3):'');
 const find=(m,id)=>m.history.find(r=>r.id===id);
 const project=(m,id)=>m.projects.find(f=>f.id===id);
 const source=(d,id)=>d.batches.find(b=>b.rows.some(r=>r.id===id));
 const baseline=(d,r)=>d.sheet14?.raw?.[0]?.find(x=>x[15]===(r.sheetId||r.id));
 const category=(m,r)=>!r.ownCategory&&r.accrual?find(m,r.accrual)?.category||r.category:r.category;
 const sign=r=>L.positive.includes(r.type)||r.type==='转入'?1:-1;
 function starting(d,id){
   return project(L.replay({...d,batches:[]}),id);
 }
 function order(d,id){
   const o=d.orders.find(x=>x.id===id);
   if(o)return o;
   const local=d.history.find(x=>orderId(x)===id)?.saleInfo;
   if(local)return local;
   const row=d.sheet14?.raw?.[1]?.find(x=>x[13]===id);
   if(!row||row[0]!=='已到账')return null;
   const gross=row[8],{fee,net}=B.sheetSaleAmounts(row);
   return {id,title:row[3],tier:row[9],account:row[2],qty:row[7],unit:row[14],ordered:row[12],gross,fee,net,status:'已发货'};
 }
 function initialFx(r){
   if(!r.ccy||r.ccy==='CNY'||!r.bookFx)return {};
   const x={keepFx:r.bookFx};
   for(const key of ['fxMode','fxAt','feePct','feeCount','sellFx'])if(r[key]!=null)x[key]=r[key];
   return x;
 }
 function peerDraft(d,id){
   const f=starting(d,id);
   check(f,'请从原始账单修改这个项目');
   return {person:f.person,title:f.title,dir:f.remain>0?'收':'付',ccy:f.ccy||'CNY',
           amount:f.nativeAmount||Math.abs(f.remain),...initialFx(f)};
 }
 function orderDraft(d,id){
   const o=order(d,id);
   check(o,'没有匹配的原订单');
   const when=o.ordered?new Date(Math.round((o.ordered-25569)*86400)*1000).toISOString().slice(0,19):'';
   return {id,title:o.title,amount:o.gross,qty:o.qty||1,unit:o.unit||L.round(o.gross/(o.qty||1)),
     tier:o.tier,status:o.status,account:o.account,shipped:o.shipped||'',when};
 }
 function makeDraft(d,m,id){
   const r=find(m,id);
   check(r,'记录已变动，请重新打开');
   const batch=source(d,id),order=orderId(r);
   const raw=baseline(d,r);
   const fx=r.bookFx||raw?.[11]||(r.net&&r.amount?Math.abs(r.net/r.amount):d.rates[r.ccy]);
   let opts=[r.type],metadata=false;
   if(!batch&&(!m.accounts.some(a=>a.n===r.account)||!regular.includes(r.type)&&!order||
      transfer(r)&&!r.incoming?.amount||r.basis))metadata=true;
   else if(!batch&&transfer(r)&&r.incoming.ccy!==r.ccy)opts=[r.type];
   else if(!order&&!batch?.renewal&&!payment(r)&&!metadata){
     opts=r.basis?['收入','支出']:batch?[...regular,...L.splitTypes]:regular;
   }
   const input={...r,category:category(m,r)||'',...initialFx({...r,bookFx:fx})};
   if(order){input.order=order;input.type='闲鱼到账';opts=[input.type]}
   if(transfer(r)){input.split='';input.legAmount=r.incoming?.amount}
   const cross=!batch&&!metadata&&transfer(r)&&r.incoming?.ccy!==r.ccy;
   // The amount available to replace a settlement includes that settlement itself.
   let available;
   if(batch&&payment(r)){
     const prior=[];
     for(const b of d.batches){
       if(b===batch){prior.push({...b,rows:b.rows.slice(0,b.rows.findIndex(t=>t.id===id))});break}
       prior.push(b);
     }
     available=L.replay({...d,batches:prior}).friends;
   }
   const canRebase=!!batch&&!batch.renewal&&!order&&!payment(r)&&!batch.fromSheet&&!linkedRow(d,r)&&
     !m.history.some(x=>x.accrual===id||payment(x)&&project(m,x.target)?.splitSource===id);
   const canRetarget=!!available&&!batch.fromSheet&&!linkedRow(d,r)&&
     available.some(f=>f.id!==r.target&&Math.sign(f.remain)===sign(r));
   return {id,input,opts,metadata,cross,available,canRebase,canRetarget,renewal:batch?.renewal};
 }
 function result(d,m,data,warnings=[],localOnly=false){
   const after=L.replay(L.validate(data));
   const balances=after.accounts.flatMap(a=>{
     const prev=m.accounts.find(x=>x.n===a.n);
     return prev&&prev.b!==a.b?[[a.n,prev.b,a.b,a.ccy]]:[];
   });
   const before=L.totals(m),totals=L.totals(after);
   const impacts=['due','owed','orders','net'].map((k,i)=>[['朋友应收','朋友应付','闲鱼待收','净资产'][i],before[k],totals[k],'CNY']).filter(([,a,b])=>a!==b);
   if(localOnly)warnings.push('本次先更正手机账本。请在「同步表格」核对可同步的字段并确认写入。');
   return {snapshot:d,data,after,balances:[...balances,...impacts],warnings:[...new Set(warnings)]};
 }
 function touch(data,kind,id,linked){
   if(!linked)return;
   const marks=data.localCorrections??=[];
   if(!marks.some(x=>x.kind===kind&&x.id===id))marks.push({kind,id});
 }
 function linkedRow(d,r){
   const raw=d.sheet14?.raw;
   if(!raw)return false;
   if(baseline(d,r))return true;
   if(r.basis)return raw[4]?.some(x=>x[17]==='AC-'+r.id);
   const key=payment(r)&&raw[4]?.find(x=>x[17]===r.target)?.[24];
   return !!key&&r.sheetId==='FR-'+r.target&&raw[0].some(t=>t[15]==='FR-'+key);
 }
 // Keep existing external identifiers when a correction reopens a synced claim.
 // Restrict normalization to the affected links and leave all other batches alone.
 function rebuild(data,edit){
   const touched=new Set(edit.projects||[]);
   if(edit.id){
     const old=source(data,edit.id).rows.find(x=>x.id===edit.id);
     for(const x of [old,edit.row])if(payment(x))touched.add(x.target);
     touched.add('AC-'+edit.id);
   }
   edit.cascade=(r,f)=>payment(r)&&(touched.has(r.target)||!!edit.id&&f?.splitSource===edit.id)||
     !!edit.order&&r.order===edit.order;
   edit.fixed=r=>payment(r)&&linkedRow(data,r);
   L.replay(data,edit);
 }
 function savePeer(d,m,id,x){
   const data=L.copy(d);
   const idx=data.friends.findIndex(f=>f.id===id);
   check(idx>=0,'往来已变动');
   const prev=data.friends.splice(idx,1)[0];
   const sample=B.addFriend({...data,batches:[]},x,'check');
   const f=sample.friends.at(-1);
   data.rates=sample.rates;
   for(const key of ['priceFX','priceCash','rateDates'])if(sample[key])data[key]=sample[key];
   data.friends.splice(idx,0,{...f,id,...(prev.basis?{basis:prev.basis}:{}),corrected:true});
   const linked=d.sheet14?.raw[4]?.some(r=>r[17]===id||r[24]===id)||!!d.sheet14&&!id.startsWith('LOC-');
   touch(data,'friend',id,linked);
   rebuild(data,{projects:[id]});
   return result(d,m,data,[],linked);
 }
 function saveOrder(d,m,id,x){
   const data=L.copy(d),i=data.orders.findIndex(o=>o.id===id);
   const old=order(d,id);
   check(old,'没有匹配的原订单');
   const paid=m.history.find(r=>orderId(r)===id);
   const linked=d.sheet14?.raw[1]?.some(r=>r[13]===id);
   const newId=L.clean(x.id);
   check(id===newId||(!linked&&!paid&&old.local14),'已到账或已关联原表的订单需保留原编号');
   check(!paid||x.status==='已发货','已到账的订单不能改成待发货');
   if(i>=0)data.orders.splice(i,1);
   const proposed=B.addOrder({...data,batches:[],history:data.history.filter(r=>orderId(r)!==id)},x);
   const fresh=proposed.orders.at(-1);
   if(id!==newId)check(!m.history.some(r=>orderId(r)===newId),'该订单已到账');
   check(!paid||!fresh.shipped||fresh.shipped.slice(0,10)<=paid.date,'发货不能晚于到账');
   check(!paid||!fresh.ordered||Math.floor(fresh.ordered)<=Date.parse(paid.date)/86400000+25569,'下单不能晚于到账');
   const updated={...fresh,local14:!!old.local14,ship14:old.ship14||old.shipped!==fresh.shipped||old.status!==fresh.status,category:x.category||old.category};
   if(i>=0)data.orders.splice(i,0,updated);
   if(paid){
     const base=find(data,paid.id);
     if(base){
       base.saleInfo=updated;base.shipped=updated.shipped||'';
       if(!base.ownMemo)base.memo='闲鱼 · '+id.slice(-6)+' · '+updated.title;
     }
     const b=source(data,paid.id);
     if(b?.receipt?.prior)b.receipt.prior=updated;
   }
   touch(data,'order',id,linked);
   rebuild(data,{order:id});
   return {...result(d,m,data,[],linked),order:updated};
 }
 // Imported rows are already in the starting balance. Apply only the difference at the
 // original valuation rate; Market.value will revalue the resulting balances exactly once.
 function imported(data,old,r,form,warnings){
   const fresh={...old,date:L.clean(r.date),memo:L.clean(r.memo),category:L.clean(r.category).slice(0,40)};
   check(M.validDate(fresh.date)&&fresh.date>= '1900-01-01'&&fresh.date<=L.day(),'请核对交易日期');
   check(fresh.memo.length<=200,'备注最多 200 字');
   if(form.metadata){
     check(+r.amount===old.amount&&r.account===old.account&&r.type===old.type,'缺少原始分录，无法安全调整金额或账户');
     return fresh;
   }
   const a=data.accounts.find(a=>a.n===r.account);
   check(a&&a.ccy===r.ccy,'请选择同币种账户');
   // Metadata edits must not re-book an old balance or infer a different historic FX rate.
   if(r.type===old.type&&r.account===old.account&&r.ccy===old.ccy&&+r.amount===old.amount&&
      (!transfer(r)||r.target===old.target&&+r.legAmount===old.incoming.amount)&&
      (r.ccy==='CNY'||r.keepFx)&&!orderId(old))return fresh;
   const xy=orderId(old);
   const t=xy?'闲鱼到账':r.type;
   check(regular.includes(t)||xy,'不支持变更此类型');
   check(!a.debt||['支出','手续费','退款'].includes(t),'请选择实际收付款账户');
   check(!xy||a.ccy==='CNY'&&!a.debt&&a.k!=='定期存款','请选择可收款的人民币账户');
   const v=L.amount(r.amount,r.ccy),moving=transfer(r);
   for(const key of ['incoming','legAmount','split','fxAt','fxMode','sellFx','feePct','feeCount','bookFx'])delete fresh[key];
   Object.assign(fresh,{type:t,amount:v,ccy:a.ccy,account:a.n,target:moving?r.target:'',bookFx:1});
   if(xy){
     fresh.order=xy;
     const o=order(data,xy);
     if(fresh.memo!==old.memo)fresh.ownMemo=true;
     check(!o?.shipped||o.shipped.slice(0,10)<=fresh.date,'到账不能早于发货');
     check(!o?.ordered||Math.floor(o.ordered)<=Date.parse(fresh.date)/86400000+25569,'到账不能早于下单');
   }
   if(moving){
     const dest=data.accounts.find(a=>a.n===r.target);
     check(dest&&dest!==a&&!!dest.debt===(t==='还款'),'请核对转入账户');
     check(dest.ccy===a.ccy||form.cross&&old.incoming.ccy===dest.ccy&&a.ccy===old.ccy||t==='转账'&&r.legCcy===dest.ccy,'请核对转账两端币种');
     fresh.legAmount=dest.ccy===a.ccy?v:L.amount(r.legAmount,dest.ccy);
     fresh.bookFx=old.ccy===a.ccy&&old.bookFx||data.rates[a.ccy];
     fresh.net=0;
   }else{
     Object.assign(fresh,L.fxFields(data,a.ccy,r));
     fresh.net=L.round(sign(fresh)*v*fresh.bookFx);
   }
   if(baseline(data,old)?.[7]==='期初已计'){
     warnings.push('原表已将此笔计入期初，改动仅更新历史收支，保留盘点余额。');
     return fresh;
   }
   const movement=(name,value)=>{
     const a=data.accounts.find(v=>v.n===name);
     check(a&&Number.isFinite(value),'缺少原始转入额，无法安全调整余额');
     a.b=L.round(a.b+(a.debt?-value:value),['JPY','KRW'].includes(a.ccy)?1:100);
     data.cash=L.round(data.cash+value*data.rates[a.ccy],1e8);
   };
   movement(old.account,-sign(old)*old.amount);
   if(transfer(old))movement(old.target,-old.incoming.amount);
   movement(fresh.account,sign(fresh)*v);
   if(moving)movement(fresh.target,fresh.legAmount);
   return fresh;
 }
 function saveRow(d,m,id,input){
   const old=find(m,id),form=makeDraft(d,m,id),data=L.copy(d),warnings=[];
   const row={...input},batch=source(data,id);
   check(form.opts.includes(row.type),'此记录需保留原业务类型');
   check(!payment(old)||old.target===row.target||form.canRetarget,'不能改动关联项目');
   check(orderId(old)===orderId(row),'收款不能换绑订单');
   if(row.keepFx)check(row.ccy===old.ccy&&row.keepFx===form.input.keepFx,'请重新选择汇率');
   const linked=linkedRow(d,old);
   if(batch){
     check(form.canRebase||(row.basis==='权责发生')===(old.basis==='权责发生'),'已有结算或外部关联，请保留原记账口径');
     if(payment(old)||orderId(old)){
       if(row.memo!==old.memo)row.ownMemo=!payment(old)||row.target===old.target||
         form.available.find(f=>f.id===row.target)?.title!==row.memo;
       if(row.category!==form.input.category)row.ownCategory=true;
     }
     if(L.splitTypes.includes(old.type)&&L.splitTypes.includes(row.type)){
       row.splitKeys=old.splitKeys;
     }
     if(linked&&payment(old))row.keepSheetId=true;
     const rewrite={id,row};
     rebuild(data,rewrite);
     warnings.push(...rewrite.warnings);
     if(batch.renewal)warnings.push('只修改本期扣款，订阅计划和下次扣款日不变。');
   }else{
     const i=data.history.findIndex(r=>r.id===id);
     data.history[i]=imported(data,old,row,form,warnings);
     data.categoryEdits=data.categoryEdits?.filter(x=>x.id!==id);
   }
   touch(data,'row',id,linked);
   const proposal=result(d,m,data,warnings,linked);
   const changed=find(proposal.after,id);
   check(changed,'原记录已变动');
   L.checkRide(proposal.after.history,changed,old);
   check(proposal.after.history.length===m.history.length,'修改不能新增流水');
   return {...proposal,old,changed};
 }
 return {orderId,source,category,order,project,find,peerDraft,orderDraft,makeDraft,saveRow,savePeer,saveOrder,payment,initialFx,linkedRow};
})();
if(typeof module!=='undefined')module.exports=Corrections;
