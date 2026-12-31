'use strict';
const Ledger = (() => {
 const quotes=()=>typeof module==='undefined'?Market:require('./market.js');
 const types=['支出','收入','退款','利息','手续费','转账','还款','AA','垫付','指定分摊','往来收款','往来付款','闲鱼到账'];
 const splitTypes=['AA','垫付','指定分摊'];
 const walletInterest=r=>r.type==='利息'&&r.ccy==='CNY'&&r.account?.startsWith('余额宝');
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
 // Older books and rows pulled from Sheets carry the ride time in the memo.
 // For new local entries keep it through an edit that only renames the trip.
 function rideTime(r,saved=r.transitTime){
   if(r.type!=='支出'||r.basis==='权责发生'||r.ccy&&r.ccy!=='CNY')return '';
   if(!saved&&!/^上海(?:公共)?交通卡$/.test(r.account)&&!/^上海(?:公共)?交通卡/.test(r.memo))return '';
   const note=clean(r.memo).normalize('NFKC').replace(/\s/g,'');
   const clock=/(?:^|[^\d])((?:[01]?\d|2[0-3]):[0-5]\d:[0-5]\d)(?!\d)/;
   const time=note.match(clock)?.[1]||String(saved||'').match(clock)?.[1];
   return time?time.padStart(8,'0'):'';
 }
 function rideKey(r){
   if(!r.account||!r.date||!(+r.amount>0))return '';
   const time=rideTime(r);
   return time?JSON.stringify([r.account,r.date,time,Math.round(+r.amount*100)]):'';
 }
 function checkRide(history,r,old){
   const key=rideKey(r);
   if(!key||old&&key===rideKey(old))return;
   requireThat(!history.some(x=>x!==r&&x.date===r.date&&x.account===r.account&&rideKey(x)===key),
     r.date+' '+rideTime(r)+' 的交通卡消费已在流水或本次草稿中，请勿重复记账');
 }
 // Friends keep a signed CNY book balance. Original units are carried separately.
 function exchange(m,ccy,manual){
   if(ccy==='CNY')return 1;
   requireThat(quotes().fx.includes(ccy),'请选择支持的币种');
   const value=manual==null||manual===''?m&&quotes().activeFX(m,{ccy,n:''}):manual;
   requireThat(+value>0&&Number.isFinite(+value)&&+value<10000,'请填写 1 '+ccy+' 折合的人民币汇率');
   if(typeof value==='string')requireThat(/^\d{1,4}(?:\.\d{1,9})?$/.test(value.trim()),'汇率最多 9 位小数');
   const rate=round(+value,1e9);
   requireThat(rate>0,'请核对汇率');
   return rate;
 }
 // The fee is a personal estimate. Store the selected rate and its inputs at booking time.
 function feeTerms(input){
   const pct=String(input.feePct??1.95),count=Number(input.feeCount??2);
   requireThat(/^\d{1,2}(?:\.\d{1,4})?$/.test(pct)&&+pct<=20&&[0,1,2].includes(count),'请核对货转费率（0 至 20%）和次数');
   return {feePct:+pct,feeCount:count};
 }
 function fxFields(d,c,input){
   if(c==='CNY')return {};
   if(input.keepFx&&input.ccy===c){
     const fields={bookFx:exchange(d,c,input.keepFx)};
     for(const k of ['fxMode','fxAt','sellFx','feePct','feeCount'])if(input[k]!=null)fields[k]=input[k];
     return fields;
   }
   const mode=input.fxMode||'live';
   if(mode==='four'){
     requireThat(c==='JPY','4 汇只适用于日元');return {fxMode:mode,bookFx:.04};
   }
   if(mode==='custom'){
     requireThat(String(input.fx||'').trim(),'请先填写自定义汇率');
     return {fxMode:mode,bookFx:exchange(d,c,input.fx)};
   }
   requireThat(mode==='book'||mode==='live','请选择汇率');
   const date=input.date||day();
   const pick=quotes().sample(d,c,date);
   const q=date<day()?pick:input.fxCurrency===c&&input.fxAt?.slice(0,10)===date&&input.fx?{rate:input.fx,at:input.fxAt}:
     (!input.fxMode||mode==='book')&&!input.fxStatus?(pick||quotes().selling(d,c)):null;
   requireThat(q||date>=day(),'缺少当天中行现汇卖出价，请补历史行情或核对后手填');
   requireThat(q,'请获取实时现汇卖出价，或选择其他汇率');
   const base=exchange(d,c,q.rate);
   const fee=mode==='book'?feeTerms(input):{};
   const rate=mode==='book'?base*(1+fee.feePct/100)**fee.feeCount:base;
   return {fxMode:mode,sellFx:base,fxAt:q.at,bookFx:exchange(d,c,rate),...fee};
 }
 function selectedRate(d,c,input){return fxFields(d,c,input).bookFx??1}
 function denomination(ccy,original,bookFx){
   if(!ccy||ccy==='CNY')return {};
   const nativeAmount=amount(original,ccy);
   requireThat(round(nativeAmount*bookFx)>0,'折合人民币不足一分，请核对汇率');
   return {ccy,nativeAmount,nativeRemain:nativeAmount,bookFx};
 }
 // Old books may store a CNY total with the original units in the display
 // text of a linked note. Column 25 is local metadata, never a Sheet column.
 const fxMarker=/^\[FX (USD|HKD|KRW) (\d+(?:\.\d{1,2})?) (\d+(?:\.\d{1,9})?)\] /;
 const fxCaption=/^((?:[1-9]\d{0,2}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)\s+(HKD|USD|KRW)\s*·\s*暂折\s*↗$/;
 function originalUnits(row){
   if(!row||row[14]||!Number.isFinite(row[10])||!row[10])return;
   const cny=Math.abs(row[10]);
   if(!row[7]&&Number.isInteger(row[8])&&row[8]>0&&Number.isFinite(row[9])&&row[9]>0&&
      round(row[8]*row[9])===cny)return denomination('JPY',row[8],row[9]);
   if(row[7]!==cny||row[8]||row[9]||row[6]!== (row[10]>0?'应收':'应付'))return;
   const text=clean(row[16]),marker=fxMarker.exec(text),legacy=!marker&&fxCaption.exec(text);
   if(!marker&&!legacy)return;
   const c=marker?marker[1]:legacy[2];
   const units=amount(marker?marker[2]:legacy[1].replace(/,/g,''),c);
   // A rounded CNY amount is not a unique rate. Show a provisional rate for
   // cached notes until the linked original has been checked at sync time.
   const provisional=!!legacy&&row[25]==null;
   const four=round(cny/units,1e4);
   const rate=exchange(null,c,marker?marker[3]:provisional?
     (round(units*four)===cny?four:cny/units):row[25]);
   requireThat(round(units*rate)===cny,'往来原币与折合金额不符');
   return {...denomination(c,units,rate),...(provisional?{provisionalFx:true}:{})};
 }
 const payable=(f,c)=>c&&c!=='CNY'&&f.ccy===c?f.nativeRemain:Math.abs(f.remain);
 function settlePart(f,c,value){
   const start=payable(f,c),base=Math.abs(f.remain);
   requireThat(value<=start,'金额超过本项目剩余待结款');
   const remaining=round(start-value,units(c));
   if(c==='CNY'){
     requireThat(!f.paidInNative,'此项目已按原币部分结算，请继续使用原币');
     if(f.ccy&&f.ccy!=='CNY'){
       f.nativeRemain=remaining?round(remaining/f.bookFx,units(f.ccy)):0;
       f.paidInCny=true;
     }
     f.remain=Math.sign(f.remain)*remaining;
     return value;
   }
   requireThat(!f.paidInCny,'此项目已按人民币部分结算，请继续使用人民币');
   const total=round(f.nativeAmount*f.bookFx);
   const next=remaining?round(total-round((f.nativeAmount-remaining)*f.bookFx)):0;
   requireThat(next>=0&&next<base&&(!remaining||next>0),'折算后不足一分，请合并结算或核对汇率');
   f.nativeRemain=remaining;f.paidInNative=true;
   f.remain=Math.sign(f.remain)*next;
   return round(base-next);
 }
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
   const acct=accrual?{ccy:input.ccy||'CNY'}:m.accounts.find(x=>x.n===r.account);
   requireThat(acct,'请选择实际付款或收款账户');
   requireThat(types.includes(r.type),'请选择收支类型');
   requireThat(dateOK(r.date)&&r.date>='1900-01-01'&&r.date<=day(),'请核对日期，填入真实日期且不晚于今天');
   requireThat(!acct.debt||['退款','支出','手续费','指定分摊','垫付','AA'].includes(r.type),'信用账户只记消费、分摊、退款或手续费，归还时请从付款账户操作');
   requireThat(r.memo.length<=200,'备注请缩短到 200 字以内');
   requireThat(!input.ccy||input.ccy===acct.ccy,'币种与账户不符，请重新选择账户');
   r.ccy=acct.ccy;r.amount=amount(input.amount,r.ccy);
   const time=rideTime(r,input.transitTime);
   if(time)r.transitTime=time;
   const balanceRate=accrual?1:quotes().activeFX(m,acct);
   const transfer=['转账','还款'].includes(r.type);
   const fields=archive||transfer?{}:fxFields(m,r.ccy,input);
   const rate=archive?(input.bookFx??m.rates[r.ccy]):transfer?balanceRate:fields.bookFx??1,sign=positive.includes(r.type)?1:-1;
   r.bookFx=rate;
   if(r.ccy!=='CNY')for(const key of ['fxMode','fxAt','sellFx','feePct','feeCount']){
     const value=(archive?input:fields)[key];if(value!=null)r[key]=value;
   }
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
     const f={id:'AC-'+id,accrual:id,basis:'权责发生 · '+r.date,person:r.person,title:r.memo,remain:sign*round(r.amount*rate),date:r.date,...denomination(r.ccy,r.amount,rate)};
     requireThat(!m.friends.some(x=>x.id===f.id),'该应收或应付已经登记');
     m.friends.push(f);
     feedback.push([r.person+' · '+r.account,0,r.amount,r.ccy]);
   }else if(isSplit){
     requireThat(!m.history.some(h=>h.date===r.date&&h.memo===r.memo&&splitTypes.includes(h.type)),'同一天已用过这个分摊项目名，请区分');
     const d=distribute(r,r.ccy,rate);mine=d.mine;
     r.splitKeys=[];
     for(const f of d.debts) {
       const key=input.splitKeys?.find(k=>k.person===f.person)?.id;
       if(key)f.id=key;
       r.splitKeys.push({person:f.person,id:f.id});
       f.splitSource=id;f.date=r.date;
       requireThat(!m.friends.some(g=>g.id===f.id),'已存在同名分摊项目');
       m.friends.push(f);feedback.push([f.person+' · 应收',0,f.remain,'CNY']);
     }
   }else if(isFriend){
     const f=m.friends.find(x=>x.id===r.target);
     requireThat(f&&f.remain&&Math.sign(f.remain)===sign,'请选择方向正确的未结清项目');
     requireThat(!acct.debt&&acct.k!=='定期存款'&&(r.ccy==='CNY'||r.ccy===f.ccy),'请选择往来原币或人民币收付款账户');
     if(f.accrual||f.splitSource&&!archive)requireThat(r.date>=f.date,'实际收付不能早于项目发生日');
     r.person=f.person;
     if(f.accrual)r.accrual=f.accrual;
     if(input.ownCategory)r.ownCategory=true;
     const start=payable(f,r.ccy);
     const reduced=settlePart(f,r.ccy,r.amount);
     if(r.ccy!=='CNY')r.settledCny=reduced;
     feedback.push([f.person+' · '+f.title,start,payable(f,r.ccy),r.ccy]);
     if(!f.remain)r.sheetId='FR-'+f.id;
     if(!r.memo||(!input.ownMemo&&(r.memo===f.title||/^(朋友结清|分次结算) · /.test(r.memo)))){
       r.memo=(f.remain?'分次结算':'朋友结清')+' · '+f.person+' · '+f.title;
     }else r.ownMemo=true;
     r.memo=r.memo.slice(0,200);
     // A correction can reopen a previously closed claim. Never reuse the former closing ID.
     if(input.keepSheetId) {r.keepSheetId=true;r.sheetId=input.sheetId||id}
     if(!input.keepSheetId&&r.sheetId&&m.usedIds?.has(r.sheetId))r.sheetId=id;
     if(archive&&input.fromSheet){
       r.sheetId=input.sheetId||id;r.memo=clean(input.memo);r.fromSheet=true;
     }
   }else if(isXY) {
     const index=m.orders.findIndex(o=>o.id===r.order);requireThat(index>=0,'请选择待收订单，已入账的订单不能重记');
     const o=m.orders[index];
     requireThat(acct.ccy==='CNY'&&!acct.debt&&acct.k!=='定期存款','闲鱼到账请选择可用的人民币账户');
     if(o.ordered&&!archive)requireThat(Math.floor(o.ordered)<=Date.parse(r.date)/86400000+25569,'到账不能早于下单日');
     if(o.shipped)requireThat(r.date>=o.shipped.slice(0,10),'到账不能早于发货日');
     if(o.status!=='已发货')warnings.push('订单仍标为待发货，只有实际收到款项才能记账');
     if(r.amount!==o.net)warnings.push('金额与预计净额不同，将按填写的实际金额入账');
     r.memo=input.ownMemo&&r.memo?r.memo:'闲鱼 · '+o.id.slice(-6)+' · '+o.title;r.sheetId='XY-'+o.id;
     if(input.ownMemo)r.ownMemo=true;
     m.orders.splice(index,1);feedback.push(['闲鱼 · 待收净额',o.net,0,'CNY']);
   }else if(['转账','还款'].includes(r.type)) {
     const dest=m.accounts.find(x=>x.n===r.target);
     requireThat(dest&&dest.n!==acct.n,'请选择不同的转入账户');
     requireThat(!input.legCcy||input.legCcy===dest.ccy,'转入币种与账户不符');
     if(dest.ccy!==r.ccy){
       requireThat(r.type==='转账','还款请选择相同币种');
       requireThat(+input.legAmount>0,'请填写实际转入金额');
       r.legCcy=dest.ccy;
       r.legAmount=amount(input.legAmount,dest.ccy);
       r.incoming={account:dest.n,ccy:dest.ccy,amount:r.legAmount};
     }
     requireThat(!!dest.debt===(r.type==='还款'),'还信用账户请选还款，其他账户请选转账');
     change(dest,r.legAmount??r.amount);
   }
   r.id=id;r.sheetId=r.sheetId||id;
   if(!m.usedIds)m.usedIds=new Set(m.history.flatMap(h=>[h.id,h.sheetId||h.id]));
   requireThat(!m.usedIds.has(id)&&!m.usedIds.has(r.sheetId),'该编号已经入账');
   m.usedIds.add(id);m.usedIds.add(r.sheetId);
   if(!archive&&m.history.some(x=>{
     if(x.date!==r.date||x.amount!==r.amount)return false;
     if(x.account==='组合支付'||isXY&&x.type==='收入')return true;
     if(x.account!==r.account||x.type!==r.type)return false;
     const other=time&&rideTime(x);
     return !other||time===other;
   }))warnings.push('当天有同金额的相似流水，请排除重复');
   if(!archive&&m.history.some(x=>x.account==='组合支付'&&x.date===r.date&&x.memo.includes(String(r.amount))))warnings.push('历史组合支付中有这笔金额，请勿重复登记');
   if(!accrual)change(acct,sign*r.amount);
   if(!accrual&&!['转账','还款'].includes(r.type))m.cash=round(m.cash+sign*r.amount*balanceRate,100000000);
   else if(r.type==='转账'||r.type==='还款'){
     const dst=m.accounts.find(x=>x.n===r.target);
     m.cash=round(m.cash+(r.legAmount??r.amount)*quotes().activeFX(m,dst)-r.amount*balanceRate,100000000);
   }
   r.net=walletInterest(r)||grouped.includes(r.type)?0:round(sign*mine*rate);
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
     if(r.legAmount>0){r.incoming={account:r.target,ccy,amount:r.legAmount};continue}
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
 function replay(db,rewrite=null) {
   const m=copy({...db,batches:undefined});
   const saved=new Map();
   for(const r of m.sheet14?.raw?.[4]||[]){
     if(!r?.[24])continue;
     for(const key of new Set([r[24],r[17]]))if(key)saved.set(key,saved.has(key)?null:r);
   }
   for(const f of m.friends){
     if(f.corrected||f.ccy&&f.ccy!=='CNY')continue;
     const row=saved.get(f.id);
     // Keep the opening amount intact. A settlement is applied exactly once below.
     if(!row||row[10]!==f.remain)continue;
     try{
       const fields=originalUnits(row);
       if(fields)Object.assign(f,fields);
     }catch{
       // A bad historic note must not lock the user out of the rest of their book.
       f.fxUnverified=true;
     }
   }
   if(m.categoryEdits?.length){
     const edited=new Map(m.categoryEdits.map(x=>[x.id,x.category]));
     for(const r of m.history)if(edited.has(r.id))r.category=edited.get(r.id);
   }
   for(const r of m.history)if(walletInterest(r))r.net=0;
   quotes().value(m);
   // Corrections rebuild a private copy in the original order, including downstream settlements.
   for(const batch of db.batches)for(const [i,r] of batch.rows.entries()){
     const edit=!!rewrite&&rewrite.id===r.id;
     const linked=rewrite?.cascade?.(r,r.target&&m.friends.find(f=>f.id===r.target));
     const input=edit?rewrite.row:r;
     if(linked&&m.friends.some(f=>f.id===r.target&&f.splitSource===rewrite.id&&f.date>r.date))
       throw Error('实际收付不能早于项目发生日');
     const keep=(edit||linked)&&rewrite.fixed(r);
     const result=apply(m,keep?{...input,keepSheetId:true,sheetId:r.sheetId||r.id}:input,r.id,!edit);
     if(edit){
       rewrite.warnings=result.warnings;
       if(r.fromSheet)result.r.fromSheet=true;
       batch.rows[i]=copy(result.r);
     }else if(linked)batch.rows[i]={...r,...copy(result.r)};
   }
   m.projects=m.friends;
   transferView(m);
   m.friends=m.friends.filter(f=>f.remain);
   return m;
 }
 function preview(db,rows,uid){
   requireThat(Array.isArray(rows)&&rows.length>0&&rows.length<=12,'一次可核对 1 到 12 条流水');
   const current=replay(db),results=rows.map((r,i)=>{
     const result=apply(current,r,'ZY-'+uid+'-'+(i+1));
     if(result.r.transitTime)checkRide(current.history,result.r);
     return result;
   });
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
   for(const f of db.friends)if(f.ccy&&f.ccy!=='CNY'){
     requireThat(quotes().fx.includes(f.ccy)&&Number.isFinite(f.bookFx)&&f.bookFx>0&&f.nativeAmount===amount(f.nativeAmount,f.ccy)&&f.nativeRemain===f.nativeAmount&&round(f.nativeAmount*f.bookFx)===Math.abs(f.remain),'往来原币与人民币折算不符，请核对');
   }
   for(const [rows,key] of [[db.accounts,'n'],[db.orders,'id'],[db.friends,'id'],[db.history,'id'],[db.batches,'uid']])requireThat(new Set(rows.map(x=>x[key])).size===rows.length,'备份中存在重复编号');
   if(db.customCategories!=null)requireThat(Array.isArray(db.customCategories)&&db.customCategories.length<=100&&db.customCategories.every(c=>c&&typeof c.name==='string'&&c.name.length<=40&&Array.isArray(c.words)&&c.words.every(w=>typeof w==='string'&&w.length<=24)),'自定义分类有误');
   if(db.categoryEdits!=null){
     const imported=new Set(db.history.map(r=>r.id));
     requireThat(Array.isArray(db.categoryEdits)&&db.categoryEdits.length<=db.history.length&&db.categoryEdits.every(e=>imported.has(e.id)&&typeof e.category==='string'&&e.category.length<=40),'历史分类有误');
   }
   if(db.subscriptions!=null)(typeof module==='undefined'?Subscriptions:require('./subscriptions.js')).validate(db.subscriptions);
   if(db.valuationDays!=null||db.repaymentDays!=null)(typeof module==='undefined'?Insights:require('./insights.js')).validate(db);
   if(db.termDeposits!=null)(typeof module==='undefined'?Wealth:require('./wealth.js')).validate(db);
   if(db.series||db.returnBasis)(typeof module==='undefined'?Returns:require('./returns.js')).validate(db);
   replay(db);return db;
 }
 function handoff(db){
   return {format:'zhangye.changes.v1',orders:copy(db.orders.filter(o=>o.local14||o.ship14)),demo:!!db.demo,base:db.asof,fxDate:db.fxDate,generated:day(),categoryEdits:copy(db.categoryEdits||[]),batches:db.batches.map(b=>({uid:b.uid,rows:b.rows.map(r=>({id:r.id,sheetId:r.sheetId,date:r.date,account:r.account,amount:r.amount,ccy:r.ccy,type:r.type,category:r.category||"",bookFx:r.bookFx??db.rates[r.ccy],target:r.target,memo:r.memo,split:r.split,...(r.legCcy?{legAmount:r.legAmount,legCcy:r.legCcy}:{}),order:r.order,...(r.basis?{basis:r.basis,person:r.person}:{}),...(r.accrual?{accrual:r.accrual,person:r.person}:{})}))}))};
 }
 return {types,positive,splitTypes,grouped,transferAmount,denomination,exchange,selectedRate,fxFields,feeTerms,originalUnits,fxMarker,payable,day,round,clean,name,copy,amount,totals,replay,preview,validate,handoff,rideKey,checkRide,distribute};
})();
if(typeof module!=='undefined')module.exports=Ledger;
