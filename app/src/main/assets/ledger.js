'use strict';
const Ledger = (() => {
 const quotes=()=>typeof module==='undefined'?Market:require('./market.js');
 const types=['支出','收入','退款','利息','手续费','转账','还款','AA','垫付','指定分摊','往来收款','往来付款','闲鱼到账'];
 const splitTypes=['AA','垫付','指定分摊'];
 const positive=['收入','退款','利息','往来收款','闲鱼到账'];
 const grouped=['转账','还款','往来收款','往来付款'];
 const day=(offset=0)=>new Date(Date.now()+28800000+offset*86400000).toISOString().slice(0,10);
 const units=c=>['JPY','KRW'].includes(c)?1:100;
 const round=(x,n=100)=>Math.sign(x)*Math.round(Math.abs(x)*n+1e-8)/n;
 function requireThat(b,m){if(!b)throw Error(m)}
 const copy=x=>JSON.parse(JSON.stringify(x));
 function amount(x,ccy='CNY'){
   const t=String(x??'').trim();
   requireThat(/^\d{1,10}(\.\d{1,2})?$/.test(t)&&+t>0,'请填写大于零的金额，最多两位小数');
   requireThat(units(ccy)>1||Number.isInteger(+t),'日元和韩元请填整数');
   return +t;
 }
 function dateOK(s){return /^\d{4}-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s}
 function clean(s){return String(s??'').replace(/[\u0000-\u001F\u202A-\u202E\u2066-\u2069]/g,' ').trim()}
 function name(s){return clean(s)}
 function totals(m){
   const add=(xs,p)=>round(xs.reduce((a,x)=>a+p(x),0));
   const due=add(m.friends,x=>Math.max(0,x.remain)),owed=add(m.friends,x=>Math.max(0,-x.remain));
   const orders=add(m.orders,x=>x.net),shipped=add(m.orders,x=>x.status==='已发货'?x.net:0);
   const net=round(m.cash+due-owed);
   return {cash:round(m.cash),net,due,owed,orders,shipped,earned:round(net+shipped),projected:round(net+orders)};
 }
 function distribute(r,ccy,rate) {
   const spec=r.type==='指定分摊', factor=units(ccy);
   const xs=r.split.split(/[，,;；、/／\n]/).map(s=>s.trim());
   const seen=new Set();
   requireThat(r.memo&&!/[｜|]/.test(r.memo),'请给分摊项目起名，不能含竖线');
   requireThat(xs.length<=50&&r.split.length<=500,'分摊名单过长');
   const list=xs.map(s=>{
     const [p,n,...rest]=s.split(/\s*[=＝:：]\s*/);
     requireThat(p&&p.length<=32&&!/[|｜]/.test(p)&&!/^(我|本人|自己)$/i.test(p),'请只填朋友昵称，多人用顿号分开');
     requireThat(!seen.has(p.toLowerCase()),'分摊名单有重复昵称');seen.add(p.toLowerCase());
     requireThat(rest.length===0&&spec===(n!==undefined),spec?'请按 昵称=金额 填写':'分摊金额请改用指定分摊');
     return {person:p,part:spec?Math.round(amount(n,ccy)*factor):0};
   });
   const total=Math.round(r.amount*factor),sz=list.length;
   const mine=spec?total-list.reduce((a,b)=>a+b.part,0):r.type==='AA'?Math.ceil(total/(sz+1)):0;
   requireThat(mine>=0,'朋友分摊之和超过实付');
   requireThat(total-mine>=sz,'金额不足分摊');
   const cents=q=>Math.round(q/factor*rate*100+1e-8),rest=cents(total)-cents(mine);
   let at=mine;
   const debts=list.map((o,i)=>{
     const owes=spec?cents(at+o.part)-cents(at):Math.floor(rest/sz)+(i<rest%sz?1:0);
     at+=o.part;
     requireThat(owes>0,'分摊折算到分后不能为零');
     return {id:['收',o.person,r.memo,r.date].join('｜'),person:o.person,title:r.memo,remain:owes/100};
   });
   r.split=list.map(o=>o.person+(spec?'='+o.part/factor:'')).join('、');
   return {debts,mine:mine/factor};
 }
 function apply(m,input,id,archive=false){
   const r={date:clean(input.date),account:clean(input.account),type:clean(input.type),memo:name(input.memo),target:clean(input.target),split:clean(input.split),order:clean(input.order)};
   const accrual=input.basis==='权责发生';
   if(accrual){
     requireThat(['收入','支出'].includes(r.type),'权责记账请选择收入或支出');
     r.person=name(input.person);r.basis='权责发生';
     requireThat(r.person&&r.person.length<=40&&!/[|｜]/.test(r.person),'请填写往来对象，最多 40 字，不能含竖线');
     requireThat(r.memo&&!/[|｜]/.test(r.memo),'请填写应收或应付的项目名称，不能含竖线');
     r.account=r.type==='收入'?'应收款':'应付款';
   }
   const acct=accrual?{ccy:'CNY'}:m.accounts.find(x=>x.n===r.account);
   requireThat(acct,'请选择实际付款或收款账户');
   requireThat(types.includes(r.type),'请选择收支类型');
   requireThat(dateOK(r.date)&&r.date>='1900-01-01'&&r.date<=day(),'请核对日期，填入真实日期且不晚于今天');
   requireThat(!acct.debt||['退款','支出','手续费','指定分摊','垫付','AA'].includes(r.type),'信用账户只记消费、分摊、退款或手续费，归还时请从付款账户操作');
   requireThat(r.memo.length<=200,'备注请缩短到 200 字以内');
   r.ccy=acct.ccy;r.amount=amount(input.amount,r.ccy);
   const balanceRate=accrual?1:quotes().activeFX(m,acct),rate=accrual?1:archive?(input.bookFx??m.rates[r.ccy]):balanceRate,sign=positive.includes(r.type)?1:-1;
   r.bookFx=rate;
   r.category=clean(input.category).slice(0,40);
   requireThat(rate>0&&isFinite(rate),'缺少币种汇率');
   const isSplit=splitTypes.includes(r.type),isFriend=r.type.startsWith('往来'),isXY=r.type==='闲鱼到账';
   requireThat(!r.split||isSplit,'请清空分摊栏');
   requireThat(!r.target||grouped.includes(r.type),'请清空转入账户或结算项目');
   requireThat(!r.order||isXY,'请清空闲鱼订单编号');
   const feedback=[],warnings=[];
   const before=totals(m);
   let mine=r.amount;
   function change(a,inc){
     const start=a.b;
     a.b=round(a.b+inc*(a.debt?-1:1),units(a.ccy));
     feedback.push([a.n+(a.debt?' · 待还':''),start,a.b,a.ccy]);
     if(a.b<0)warnings.push(a.n+' 将变为负值，请核对余额及支付账户');
   }
   if(accrual){
     const f={id:'AC-'+id,accrual:id,basis:'权责发生 · '+r.date,person:r.person,title:r.memo,remain:sign*r.amount,date:r.date};
     requireThat(!m.friends.some(x=>x.id===f.id),'该应收或应付已经登记');
     m.friends.push(f);
     feedback.push([r.person+' · '+r.account,0,r.amount,'CNY']);
   }else if(isSplit){
     requireThat(!m.history.some(h=>h.date===r.date&&h.memo===r.memo&&splitTypes.includes(h.type)),'同一天已用过这个分摊项目名，请区分');
     const d=distribute(r,r.ccy,rate);mine=d.mine;
     for(const f of d.debts) {
       requireThat(!m.friends.some(g=>g.id===f.id),'已存在同名分摊项目');
       m.friends.push(f);feedback.push([f.person+' · 应收',0,f.remain,'CNY']);
     }
   }else if(isFriend){
     const f=m.friends.find(x=>x.id===r.target);
     requireThat(f&&f.remain&&Math.sign(f.remain)===sign,'请选择方向正确的未结清项目');
     requireThat(r.ccy==='CNY'&&!acct.debt&&acct.k!=='定期存款','朋友往来请选可用的人民币账户');
     requireThat(r.amount<=Math.abs(f.remain),'金额超过本项目剩余待结款');
     if(f.accrual){
       requireThat(r.date>=f.date,'实际收付不能早于权责发生日');
       r.accrual=f.accrual;r.person=f.person;
     }
     const start=Math.abs(f.remain);
     f.remain=round(f.remain-sign*r.amount);
     feedback.push([f.person+' · '+f.title,start,Math.abs(f.remain),'CNY']);
     if(!f.remain) {r.sheetId='FR-'+f.id;r.memo='朋友结清 · '+f.person+' · '+f.title}
     else if(!r.memo)r.memo='分次结算 · '+f.person+' · '+f.title;
     r.memo=r.memo.slice(0,200);
     if(archive&&input.fromSheet){
       r.sheetId=input.sheetId||id;r.memo=clean(input.memo);r.fromSheet=true;
     }
   }else if(isXY) {
     const index=m.orders.findIndex(o=>o.id===r.order);requireThat(index>=0,'请选择待收订单，已入账的订单不能重记');
     const o=m.orders[index];
     requireThat(acct.ccy==='CNY'&&!acct.debt&&acct.k!=='定期存款','闲鱼到账请选择可用的人民币账户');
     if(o.shipped)requireThat(r.date>=o.shipped.slice(0,10),'到账不能早于发货日');
     if(o.status!=='已发货')warnings.push('订单仍标为待发货，只有实际收到款项才能记账');
     if(r.amount!==o.net)warnings.push('金额与预计净额不同，将按填写的实际金额入账');
     r.memo='闲鱼 · '+o.id.slice(-6)+' · '+o.title;r.sheetId='XY-'+o.id;
     m.orders.splice(index,1);feedback.push(['闲鱼 · 待收净额',o.net,0,'CNY']);
   }else if(['转账','还款'].includes(r.type)) {
     const dest=m.accounts.find(x=>x.n===r.target);
     requireThat(dest&&dest.n!==acct.n,'请选择不同的转入账户');
     requireThat(dest.ccy===r.ccy,'转账和还款只支持相同币种');
     requireThat(!!dest.debt===(r.type==='还款'),'还信用账户请选还款，其他账户请选转账');
     change(dest,r.amount);
   }
   r.id=id;r.sheetId=r.sheetId||id;
   if(!m.usedIds)m.usedIds=new Set(m.history.flatMap(h=>[h.id,h.sheetId||h.id]));
   requireThat(!m.usedIds.has(id)&&!m.usedIds.has(r.sheetId),'该编号已经入账');
   m.usedIds.add(id);m.usedIds.add(r.sheetId);
   if(!archive&&m.history.some(x=>x.date===r.date&&x.amount===r.amount&&((x.account===r.account&&x.type===r.type)||(x.account==='组合支付')||(isXY&&x.type==='收入'))))warnings.push('当天有同金额的相似流水，请排除重复');
   if(!archive&&m.history.some(x=>x.account==='组合支付'&&x.date===r.date&&x.memo.includes(String(r.amount))))warnings.push('历史组合支付中有这笔金额，请勿重复登记');
   if(!accrual)change(acct,sign*r.amount);
   if(!accrual&&!['转账','还款'].includes(r.type))m.cash=round(m.cash+sign*r.amount*balanceRate,100000000);
   else if(r.type==='转账'||r.type==='还款'){
     const dst=m.accounts.find(x=>x.n===r.target);
     m.cash=round(m.cash+r.amount*(quotes().activeFX(m,dst)-balanceRate),100000000);
   }
   r.net=grouped.includes(r.type)?0:round(sign*mine*rate);
   m.history.push(r);
   return {r,feedback,warnings,before,after:totals(m),mine};
 }
 // A transfer is one ledger row. Enrich the view only, never post another movement.
 function transferAmount(r,ccy,line){
   const value=x=>{
     if(typeof x==='string'&&/^\s*\d+(?:\.\d+)?\s*$/.test(x))x=Number(x);
     return Number.isFinite(x)&&x>0&&round(x,units(ccy))===x?x:null;
   };
   if(!ccy)return null;
   const fields=[line?.[9],line?.[6],r.split].filter(x=>x!=null&&x!=='');
   if(!fields.length)return ccy===r.ccy?value(r.amount):null;
   const amount=value(fields[0]);
   return fields.every(x=>value(x)===amount)?amount:null;
 }
 function transferView(m){
   const accounts=new Map(m.accounts.map(a=>[a.n,a.ccy]));
   const rows=new Map();
   for(const line of m.sheet14?.raw?.[0]||[]){
     const id=line[15];
     if(id)rows.set(id,rows.has(id)?null:line);
   }
   // Opening snapshots may already have a separate row for each leg. Keep both IDs.
   const pairs=new Map();
   for(const r of m.history){
     if(['转出','转入'].includes(r.type)){
       const line=rows.get(r.sheetId||r.id),key=line?.[20];
       if(key&&line[1]===r.account&&line[2]===r.amount&&line[3]===r.type&&line[10]===r.ccy){
         if(!pairs.has(key))pairs.set(key,[]);
         pairs.get(key).push(r);
       }
     }
     if(!['转账','还款'].includes(r.type)||!r.target)continue;
     const id=r.sheetId||r.id,raw=rows.get(id),ccy=accounts.get(r.target);
     const valid=!rows.has(id)||raw&&raw[1]===r.account&&raw[2]===r.amount&&raw[3]===r.type&&raw[4]===r.target&&raw[10]===r.ccy;
     r.incoming={account:r.target,ccy,amount:valid?transferAmount(r,ccy,raw):null};
   }
   for(const group of pairs.values()){
     if(group.length!==2||group[0].type===group[1].type)continue;
     group.forEach((r,i)=>{
       const t=group[1-i];
       r.paired={type:t.type,account:t.account,amount:t.amount,ccy:t.ccy};
     });
   }
 }
 function replay(db) {
   const m=copy({...db,batches:undefined});
   if(m.categoryEdits?.length){
     const edited=new Map(m.categoryEdits.map(x=>[x.id,x.category]));
     for(const r of m.history)if(edited.has(r.id))r.category=edited.get(r.id);
   }
   quotes().value(m);
   for(const batch of db.batches)for(const r of batch.rows)apply(m,r,r.id,true);
   transferView(m);
   m.friends=m.friends.filter(f=>f.remain);
   return m;
 }
 function preview(db,rows,uid){
   requireThat(Array.isArray(rows)&&rows.length>0&&rows.length<=12,'一次可核对 1 到 12 条流水');
   const current=replay(db),results=rows.map((r,i)=>apply(current,r,'ZY-'+uid+'-'+(i+1)));
   return {results, batch:{uid,rows:results.map(t=>t.r)},warnings:[...new Set(results.flatMap(t=>t.warnings))]};
 }
 function validate(db) {
   requireThat(db&&db.v===1&&dateOK(db.asof)&&dateOK(db.fxDate)&&Number.isFinite(db.cash)&&db.rates?.CNY===1,'账本格式不正确');
   for(const k of ['accounts','friends','orders','history','batches'])requireThat(Array.isArray(db[k]),'账本缺少 '+k);
   if(db.localCards!==undefined)requireThat(Array.isArray(db.localCards)&&db.localCards.length<=db.accounts.length&&
     db.localCards.every(x=>x&&db.accounts.some(a=>a.n===x.account)&&typeof x.number==='string'&&/^(?:\d{12,19})?$/.test(x.number))&&
     new Set(db.localCards.map(x=>x.account)).size===db.localCards.length,'本机卡号格式有误');
   requireThat(db.accounts.length>0&&db.accounts.every(a=>a.n&&a.ccy&&Number.isFinite(a.b)&&db.rates[a.ccy]>0),'账户数据不完整');
   requireThat(db.friends.every(f=>f.person&&f.title&&f.id&&Number.isFinite(f.remain))&&db.orders.every(o=>/^\d{19}$/.test(o.id)&&Number.isFinite(o.net)&&o.title),'往来或订单信息不完整');
   for(const [rows,key] of [[db.accounts,'n'],[db.orders,'id'],[db.friends,'id'],[db.history,'id'],[db.batches,'uid']])requireThat(new Set(rows.map(x=>x[key])).size===rows.length,'备份中存在重复编号');
   if(db.customCategories!=null)requireThat(Array.isArray(db.customCategories)&&db.customCategories.length<=100&&db.customCategories.every(c=>c&&typeof c.name==='string'&&c.name.length<=40&&Array.isArray(c.words)&&c.words.every(w=>typeof w==='string'&&w.length<=24)),'自定义分类有误');
   if(db.categoryEdits!=null){
     const imported=new Set(db.history.map(r=>r.id));
     requireThat(Array.isArray(db.categoryEdits)&&db.categoryEdits.length<=db.history.length&&db.categoryEdits.every(e=>imported.has(e.id)&&typeof e.category==='string'&&e.category.length<=40),'历史分类有误');
   }
   if(db.subscriptions!=null)(typeof module==='undefined'?Subscriptions:require('./subscriptions.js')).validate(db.subscriptions);
   replay(db);return db;
 }
 function handoff(db){
   return {format:'zhangye.changes.v1',orders:copy(db.orders.filter(o=>o.local14||o.ship14)),demo:!!db.demo,base:db.asof,fxDate:db.fxDate,generated:day(),categoryEdits:copy(db.categoryEdits||[]),batches:db.batches.map(b=>({uid:b.uid,rows:b.rows.map(r=>({id:r.id,sheetId:r.sheetId,date:r.date,account:r.account,amount:r.amount,ccy:r.ccy,type:r.type,category:r.category||"",bookFx:r.bookFx??db.rates[r.ccy],target:r.target,memo:r.memo,split:r.split,order:r.order,...(r.basis?{basis:r.basis,person:r.person}:{}),...(r.accrual?{accrual:r.accrual,person:r.person}:{})}))}))};
 }
 return {types,positive,splitTypes,grouped,transferAmount,day,round,clean,name,copy,amount,totals,replay,preview,validate,handoff};
})();
if(typeof module!=='undefined')module.exports=Ledger;
