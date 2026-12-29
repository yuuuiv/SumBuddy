'use strict';
// Valuation changes are stored locally, separate from ledger batches and sheet edits.
const Insights=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
 const R=typeof module==='undefined'?Returns:require('./returns.js');
 const ledger=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const date=ms=>M.fmt(ms).slice(0,10);
 const fine=n=>Math.round(n*1e8)/1e8;
 const fx=(d,c)=>d.priceFX?.[c]||d.rates[c];
 const kind=t=>t.wm?'理财':({jj:'基金',us:'美股',sh:'A 股',sz:'A 股'})[M.key(t).slice(0,2)];
 const unit=t=>t.wm||kind(t)==='基金'?'份':'股';
 const assetId=t=>'p:'+t.g+':'+M.key(t);
 function validate(d){
   const rules=d.repaymentDays||[],days=d.valuationDays||[];
   if(!Array.isArray(rules)||rules.length>d.accounts.length||!rules.every(x=>x&&d.accounts.some(a=>a.debt&&a.n===x.name)&&
     Number.isInteger(x.day)&&x.day>=0&&x.day<=31&&(!x.due||M.validDate(x.due)))||
     new Set(rules.map(r=>r.name)).size!==rules.length)throw Error('还款日数据无效');
   if(!Array.isArray(days)||days.length>30||!days.every(b=>b&&M.validDate(b.day)&&
     typeof b.at==='string'&&Array.isArray(b.rows)&&b.rows.length<=300&&b.rows.every(x=>x&&typeof x.id==='string'&&
       typeof x.ccy==='string'&&typeof x.at==='string'&&[x.old,x.now,x.q,x.change,x.cny].every(Number.isFinite)&&
       (x.from==null||M.validDate(x.from)&&x.from<x.at)&&(x.close==null||Number.isFinite(x.close)&&x.close>0&&x.close<=1e8))&&
     (b.rates==null||b.rates.CNY===1&&Object.values(b.rates).every(n=>Number.isFinite(n)&&n>0))))
     throw Error('估值变动记录无效');
 }
 function dueDate(day,today){
   const [y,mo]=today.split('-').map(Number);
   const on=i=>new Date(Date.UTC(y,i,Math.min(day,new Date(Date.UTC(y,i+1,0)).getUTCDate()))).toISOString().slice(0,10);
   return on(mo-1)>=today?on(mo-1):on(mo);
 }
 function repayments(d,today){
   return d.accounts.flatMap((a,i)=>{
     if(!a.debt||a.b<=0)return [];
     const rule=d.repaymentDays?.find(r=>r.name===a.n);
     const due=rule?.due||(rule?.day?dueDate(rule.day,today):'');
     return [{a,i,due,day:rule?.day||0}];
   }).sort((a,b)=>(a.due||'9999-12-31').localeCompare(b.due||'9999-12-31'));
 }
 // Import only repayment dates for matching debt accounts. A local override always wins.
 function mergeDates(p,accts){
   const rules=[...(p.data.repaymentDays||[])];
   for(const [name,ccy,,,day,serial] of accts){
     if(!p.data.accounts.some(a=>a.debt&&a.n===name&&a.ccy===ccy))continue;
     const monthly=Number.isInteger(day)&&day>0&&day<=31;
     const due=Number.isInteger(serial)&&serial>=25569&&serial<109574?new Date((serial-25569)*86400000).toISOString().slice(0,10):'';
     if(!monthly&&!due)continue;
     const i=rules.findIndex(x=>x.name===name),old=rules[i];
     const rule={name,day:monthly?day:0,due:monthly?'':due,fromSheet:true};
     if(old&&(!old.fromSheet||(old.day===rule.day&&old.due===rule.due)))continue;
     if(i<0)rules.push(rule);else rules[i]=rule;
     p.down.push('还款日 · '+name+' · '+(monthly?'每月 '+day+' 日':due));
     p.data.repaymentDays=rules;
   }
 }
 // Index by quote date, not the phone's fetch time. One US session can
 // straddle two Beijing dates. Old versions kept only the last tick per bucket.
 function history(d){
   const map=new Map();
   for(const b of d.valuationDays||[]){
     for(const x of b.rows){
       if(!map.has(x.id))map.set(x.id,[]);
       map.get(x.id).push(x);
     }
   }
   for(const t of d.securities||[]){
     const id=assetId(t),points=d.series?.[M.key(t)]||[];
     let rows=map.get(id)||[];
     if(t.wm||kind(t)==='基金'){
       const origin=R.origin(d,t),start=t.purchase?.start||origin?.start;
       const byDate=new Map([[t.d.slice(0,10),{at:t.d.slice(0,10),now:t.p}]]);
       if(start&&!origin?.at)byDate.set(start,{at:start,now:t.purchase?.price||origin.price});
       if(t.last)byDate.set(t.last.at,{at:t.last.at,now:t.last.p});
       for(const r of rows)byDate.set(r.at,r);
       for(const [at,now] of points)if(!start||at>start)byDate.set(at,{at,now,archive:true});
       if(origin?.at)byDate.set(origin.at,{at:origin.at,now:origin.nav,statement:true});
       rows=[...byDate.values()].filter(v=>!start||v.at>=start);
     }else{
       const byDate=new Map(rows.filter(x=>x.close).map(x=>[x.at.slice(0,10),x]));
       for(let i=1;i<points.length;i++){
         const [at,now]=points[i],[from,close]=points[i-1];
         if(R.span(from,at)>16||Math.abs(now/close-1)>.45)continue;
         byDate.set(at,{at,now,close,archive:true});
       }
       map.set(id+'@',byDate);
       rows=[...byDate.values()];
     }
     map.set(id,rows);
   }
   for(const [id,rows] of map)if(!id.endsWith('@'))rows.sort((a,b)=>b.at.localeCompare(a.at));
   return map;
 }
 // A day's trades affect both realized and unrealized P&L. Recompute from
 // fills so a later import or undo doesn't require another tick.
 function stocks(d,day,type,quotes,convert){
   const L=ledger(),rows=[],missing=[];
   for(const t of d.securities||[]){
     if(kind(t)!==type||d.manualMarks?.[t.g]||t.track&&day<t.d.slice(0,10))continue;
     const fills=t.fills||[],signed=f=>f.side==='买入'?f.q:-f.q;
     const q=fine(t.q-fills.filter(f=>f.date>day).reduce((n,f)=>n+signed(f),0));
     const today=fills.filter(f=>f.date===day);
     if(!q&&!today.length)continue;
     const id=assetId(t),last=t.last;
     const cached=quotes.get(id+'@')?.get(day);
     const live=last?.feed&&last.close&&last.at.slice(0,10)===day;
     const quote=live&&(!cached?.archive||day===L.day())?{close:last.close,now:last.p,at:last.at}:cached;
     if(!quote){missing.push(t.n);continue}
     const {now,close,at}=quote;
     const opening=fine(q-today.reduce((n,f)=>n+signed(f),0));
     const trades=today.reduce((n,f)=>n+signed(f)*(now-f.price),0);
     const change=fine(opening*(now-close)+trades),ccy=d.positions[t.g].ccy;
     rows.push({id,ccy,old:close,now,at,q,opening,backcast:day<t.d.slice(0,10),traded:today.length,change,cny:convert(ccy,change,cached?.archive?null:cached)});
   }
   const total=L.round(rows.reduce((n,x)=>n+x.cny,0));
   const value=L.round(rows.reduce((n,x)=>n+L.round(x.q*x.now),0));
   return {rows,missing,total,value,day,at:rows.map(x=>x.at).sort().pop()};
 }
 function mainland(d,day){return stocks(d,day,'A 股',history(d),(_,x)=>ledger().round(x))}
 const W=typeof module==='undefined'?Wealth:require('./wealth.js');
 function nav(d,t,day,quotes,convert,group){
   const id=assetId(t),ccy=d.positions[t.g].ccy,all=quotes.get(id)||[];
   // A new disclosure can split an earlier multi-day interval. Use each
   // adjacent pair once, including a confirmed opening if the bank supplied it.
   const points=all;
   const origin=R.origin(d,t);
   if(origin?.paid===day){
     const change=origin.payout;
     group.rows.push({id,ccy,statement:true,at:day,navDate:origin.at,q:t.q,now:origin.nav,
       old:origin.nav-change/t.q,change,cny:convert(ccy,change,null)});
     return;
   }
   let i=0;
   while(i<points.length&&points[i].at>=day)i++;
   const now=points[i-1],prior=now&&points[i];
   // An explicitly dated bank payout takes precedence over interpolating
   // the same NAV increase across the preceding interval.
   if(now?.statement&&prior&&Math.abs((now.now-prior.now)*t.q-origin.payout)<.015){
     group.pending.push({id,t,at:prior.at,p:prior.now,reason:'已归入 '+origin.paid.slice(5)+' 银行收益'});return;
   }
   const split=prior&&(!now?.from||prior.at>=now.from);
   const from=split?prior.at:now?.from,old=split?prior.now:now?.old;
   const days=from?W.span(from,now.at):0;
   const oneSession=days===1||days===3&&new Date(now.at).getUTCDay()===1||
     now?.archive&&prior?.archive&&days<=16;
   if(!days||from>=day||!t.wm&&(day!==now.at||!oneSession)){
     const previous=points.find(x=>x.at<=day);
     group.pending.push({id,t,at:previous?.at,p:previous?.now,
       reason:!t.wm&&now?.at===day&&days>1?'缺前一交易日净值':previous?.at===day?'缺上期净值':'待披露'});
     return;
   }
   const q=now.q??t.q,parts=t.wm?days:1;
   const paid=now.statement?origin.payout:0;
   const change=fine(((now.now-old)*q-paid)/parts);
   group.rows.push({id,q,ccy,old,now:now.now,at:now.at,from,paid,parts,backcast:!t.purchase&&day<t.d.slice(0,10),change,cny:convert(ccy,change,parts===1?now:null)});
 }
 function snapshot(d,day,live,quotes=history(d)){
   const L=ledger(),b=d.valuationDays?.find(v=>v.day===day);
   const fxRows=R.exchange(d,day),marks=d.returnBasis?.closes||[];
   const start=R.dayAdd(day,-1),previous=marks.find(x=>x.day===start);
   const end=marks.find(x=>x.day===day);
   const current=day===L.day();
   function rate(c){
     if(c==='CNY')return 1;
     const fixed=fxRows.find(x=>x.ccy===c);
     if(fixed)return fixed.now;
     if(end?.[c]&&!current)return end[c][0];
     const id='f:'+c+':spot';
     for(const entry of d.valuationDays||[]){
       if(entry.day>day)continue;
       const r=entry.rates?.[c]||entry.rows.find(x=>x.id===id)?.now;
       if(r)return r;
     }
     return fx(d,c);
   }
   // Price changes use the rate before each tick. Replace the old phone basis
   // with the exchange close at the opening rate, retaining only the FX timing.
   function convert(c,change,x){
     if(c==='CNY')return L.round(change);
     if(fxRows.some(r=>r.ccy===c))return L.round(change*rate(c));
     if(!x||!b?.rows.includes(x))return L.round(change*rate(c));
     const open=b.rows.find(r=>r.id==='f:'+c+':spot')?.old||rate(c);
     return L.round(x.cny+(change-x.change)*open);
   }
   const groups=['A 股','基金','美股','理财','汇率变动'].map((label,i)=>({
     key:['cn','fund','us','wealth','fx'][i],label,rows:[],pending:[],missing:[]
   }));
   const [cn,fund,us,wealth,exchange]=groups;
   for(const g of [cn,us])Object.assign(g,stocks(d,day,g.label,quotes,convert));
   for(const t of d.securities||[]){
     if(d.manualMarks?.[t.g]||!t.q||day<(t.purchase?.start||R.origin(d,t)?.start||quotes.get(assetId(t))?.at(-1)?.at||t.d.slice(0,10)))continue;
     if(t.wm||kind(t)==='基金')nav(d,t,day,quotes,convert,t.wm?wealth:fund);
   }
   for(const [i,p] of (d.positions||[]).entries()){
     if(day<(p.firstDate||d.asof)||!d.manualMarks?.[i]&&d.securities?.some(t=>t.g===i))continue;
     const x=quotes.get('m:'+i)?.find(v=>v.at===day);
     const g=/基金/.test(p.product)?fund:/美股/.test(p.product)?us:/A\s*股/.test(p.product)?cn:wealth;
     if(x)g.rows.push({...x,cny:L.round(x.cny)});
     else if(p.value&&g===wealth)g.missing.push(p.product+' · 仅有总额');
   }
   for(const t of d.termDeposits||[]){
     if(day<t.start||day>=t.end)continue;
     if(live&&day===L.day()&&live.accounts.find(a=>a.n===t.name)?.b!==t.principal){
       wealth.missing.push(t.name+' · 本金已变，请核对');continue;
     }
     const {days,change}=W.daily(t);
     wealth.rows.push({id:'d:'+t.name,term:t,days,ccy:t.ccy,at:day,change,cny:L.round(change*rate(t.ccy))});
   }
   if(live&&day===L.day())for(const a of live.accounts){
     if(!a.debt&&a.b>0&&/定存|定期存款/.test(a.n)&&!d.termDeposits?.some(x=>x.name===a.n))
       wealth.missing.push(a.n+' · 待补存期和利息');
   }
   R.incomes(d,live,day,cn,wealth);
   for(const x of d.returnBasis?.dividends||[]){
     if(x.date!==day)continue;
     const g=x.ccy==='USD'?us:cn;
     g.rows.push({id:'div:'+x.c,dividend:x.c,at:day,change:x.amount,ccy:x.ccy,cny:convert(x.ccy,x.amount,null)});
   }
   exchange.rows.push(...fxRows);
   for(const x of b?.rows||[]){
     if(!x.id.startsWith('f:')||x.at.slice(0,10)!==day||fxRows.some(r=>r.ccy===x.ccy))continue;
     exchange.rows.push({...x,cny:L.round(x.cny)});
   }
   for(const c of M.request(d).currencies)
     if(!exchange.rows.some(x=>x.ccy===c))exchange.missing.push(c+' · 缺当日或前日牌价');
   for(const g of [cn,us,fund,wealth]){
     for(const x of g.rows){
       if(x.income||x.dividend)continue;
       const base=x.term?.principal??(x.old*(x.opening??x.q));
       x.base=L.round(base*rate(x.ccy));
       x.annual=x.traded?null:R.annual(x.change,base,1);
       if(x.ccy!=='CNY'&&!current&&!end?.[x.ccy]&&!b?.rates?.[x.ccy])x.approx=true;
     }
   }
   const cash=(live||d).accounts.filter(a=>!a.debt&&a.ccy==='CNY'&&/证券现金|东方财富现金|券商现金/.test(a.n));
   if(cn.rows.length&&cash.length===1){
     const received=(d.returnBasis?.interest||[]).filter(x=>x.name===cash[0].n&&x.date>=day).reduce((s,x)=>s+x.amount,0);
     cn.cash=L.round(cash[0].b-received);
   }
   for(const g of groups){
     g.rows.sort((a,b)=>Math.abs(b.cny)-Math.abs(a.cny));
     g.total=L.round(g.rows.reduce((n,x)=>n+x.cny,0));
     g.base=L.round(g.rows.reduce((s,x)=>s+(x.base||0),g.cash||0));
     g.annual=g.rows.some(r=>r.traded||r.wallet)||g.missing.length||g.pending.length?null:R.annual(g.total,g.base,1);
   }
   const rows=groups.flatMap(g=>g.rows);
   const at=b?.at||(rows.length?day:undefined);
   const base=previous?.net||null;
   return {day,at,rows,groups,base,total:L.round(groups.reduce((n,g)=>n+g.total,0))};
 }
 // Called only on a quote/price commit. A receipt, transfer, purchase or sync never creates a return.
 // Δ(VR) = ΔV * previous rate + new exposure * ΔR. Re-evaluate exposure at each tick.
 function track(before,next,ms=Date.now()){
   const after=ledger().replay(next),day=date(ms),days=next.valuationDays||[];
   const updated=new Map();
   function on(key){
     if(!updated.has(key)){
       const prior=days.find(b=>b.day===key);
       updated.set(key,new Map((prior?.rows||[]).map(x=>[x.id,x])));
     }
     return updated.get(key);
   }
   on(day);
   function add(id,ccy,old,now,q,change,cny,at,key=day){
     const rows=on(key);
     const row=rows.get(id);
     const x={id,ccy,old:row?.old??old,now,q,change:fine((row?.change||0)+change),cny:fine((row?.cny||0)+cny),at};
     rows.set(id,x);
     return x;
   }
   const amounts=new Map();
   function exposure(c,cash,v){
     if(c==='CNY')return;
     const id='f:'+c+':'+(cash?'cash':'spot');
     amounts.set(id,(amounts.get(id)||0)+v);
   }
   for(const a of after.accounts)exposure(a.ccy,after.noteAccounts?.includes(a.n),a.b*(a.debt?-1:1));
   for(const [g,p] of (after.positions||[]).entries()){
     exposure(p.ccy,false,p.value);
     const old=before.positions[g].value;
     if(!after.manualMarks?.[g]||old===p.value)continue;
     const delta=p.value-old;
     const at=after.manualMarks[g].date;
     add('m:'+g,p.ccy,old,p.value,1,delta,delta*fx(before,p.ccy),at,at);
   }
   for(const [i,t] of (after.securities||[]).entries()){
     if(after.manualMarks?.[t.g])continue;
     const prev=before.securities[i],a=M.latest(prev),b=M.latest(t);
     if(a.at===b.at&&a.p===b.p&&prev.last?.feed===t.last?.feed&&a.close===b.close)continue;
     const c=after.positions[t.g].ccy,delta=M.aum(t)-M.aum(prev);
     const key=b.at.slice(0,10),id=assetId(t);
     const previous=on(key).get(id);
     const row=add(id,c,a.p,b.p,t.q,delta,delta*fx(before,c),b.at,key);
     if(b.feed&&b.close)row.close=b.close;
     if(t.wm||kind(t)==='基金'){
       if(a.at.slice(0,10)<b.at)row.from=a.at.slice(0,10);
       else if(previous?.from)row.from=previous.from;
     }
   }
   for(const [id,q] of amounts){
     const [,c,mode]=id.split(':'),rate=d=>mode==='cash'?d.priceCash?.[c]||d.rates[c]:fx(d,c);
     const a=rate(before),b=rate(after);
     if(!q||a===b)continue;
     add(id,c,a,b,fine(q),0,q*(b-a),after.quoteAt?.[c]||after.rateDates?.[c]||day);
   }
   const buckets=days.filter(x=>!updated.has(x.day));
   for(const [key,rows] of updated){
     const historic=key!==day&&days.find(b=>b.day===key);
     const rates=historic?.rates||{...after.rates,...after.priceFX};
     buckets.push({day:key,at:M.fmt(ms),rates,rows:[...rows.values()]});
   }
   return {...next,valuationDays:buckets.sort((a,b)=>b.day.localeCompare(a.day)).slice(0,30)};
 }
 return {history,kind,unit,assetId,validate,dueDate,repayments,mergeDates,snapshot,mainland,track};
})();
if(typeof module!=='undefined')module.exports=Insights;
