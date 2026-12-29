'use strict';
// Valuation changes are stored locally, separate from ledger batches and sheet edits.
const Insights=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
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
       (x.close==null||Number.isFinite(x.close)&&x.close>0&&x.close<=1e8))))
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
 function snapshot(d,day){
   const b=d.valuationDays?.find(x=>x.day===day);
   const rows=(b?.rows||[]).filter(x=>x.change||x.cny||x.now!==x.old);
   return {day,at:b?.at,rows,total:ledger().round(rows.reduce((n,r)=>n+r.cny,0))};
 }
 // A trading day's return and the change since the last phone valuation answer
 // different questions. Never substitute the latter for a missing exchange close.
 function mainland(d,day){
   const L=ledger(),rows=[],missing=[];
   const saved=d.valuationDays?.find(b=>b.day===day)?.rows||[];
   for(const t of d.securities||[]){
     if(kind(t)!=='A 股'||d.manualMarks?.[t.g]||day<t.d.slice(0,10))continue;
     const fills=t.fills||[],signed=f=>f.side==='买入'?f.q:-f.q;
     const q=t.q-fills.filter(f=>f.date>day).reduce((n,f)=>n+signed(f),0);
     const today=fills.filter(f=>f.date===day);
     if(!q&&!today.length)continue;
     const id=assetId(t),last=t.last;
     const quote=last?.feed&&last.close&&last.at.slice(0,10)===day?
       {close:last.close,now:last.p,at:last.at}:saved.find(x=>x.id===id&&x.close&&x.at.slice(0,10)===day);
     if(!quote){missing.push(t.n);continue}
     const {now,close,at}=quote;
     const opening=q-today.reduce((n,f)=>n+signed(f),0);
     const trades=today.reduce((n,f)=>n+signed(f)*(now-f.price),0);
     const change=L.round(opening*(now-close)+trades);
     rows.push({id,ccy:'CNY',old:close,now,at,q,opening,traded:today.length,change,cny:change});
   }
   const total=L.round(rows.reduce((n,x)=>n+x.change,0));
   const value=L.round(rows.reduce((n,x)=>n+L.round(x.q*x.now),0));
   return {rows,missing,total,value,day,at:rows.map(x=>x.at).sort().pop()};
 }
 // Called only on a quote/price commit. A receipt, transfer, purchase or sync never creates a return.
 // Δ(VR) = ΔV * previous rate + new exposure * ΔR. Re-evaluate exposure at each tick.
 function track(before,next,ms=Date.now()){
   const after=ledger().replay(next),day=date(ms),days=next.valuationDays||[];
   const prior=days.find(b=>b.day===day),rows=new Map((prior?.rows||[]).map(x=>[x.id,x]));
   function add(id,ccy,old,now,q,change,cny,at){
     const row=rows.get(id);
     rows.set(id,{id,ccy,old:row?.old??old,now,q,change:fine((row?.change||0)+change),cny:fine((row?.cny||0)+cny),at});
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
     add('m:'+g,p.ccy,old,p.value,1,delta,delta*fx(before,p.ccy),after.manualMarks[g].date);
   }
   for(const [i,t] of (after.securities||[]).entries()){
     if(after.manualMarks?.[t.g])continue;
     const prev=before.securities[i],a=M.latest(prev),b=M.latest(t);
     if(a.at===b.at&&a.p===b.p&&prev.last?.feed===t.last?.feed&&a.close===b.close)continue;
     const c=after.positions[t.g].ccy,delta=M.aum(t)-M.aum(prev);
     add(assetId(t),c,a.p,b.p,t.q,delta,delta*fx(before,c),b.at);
     if(kind(t)==='A 股'&&b.feed&&b.close&&b.at.slice(0,10)===day)rows.get(assetId(t)).close=b.close;
   }
   for(const [id,q] of amounts){
     const [,c,mode]=id.split(':'),rate=d=>mode==='cash'?d.priceCash?.[c]||d.rates[c]:fx(d,c);
     const a=rate(before),b=rate(after);
     if(!q||a===b)continue;
     add(id,c,a,b,fine(q),0,q*(b-a),after.quoteAt?.[c]||after.rateDates?.[c]||day);
   }
   const bucket={day,at:M.fmt(ms),rows:[...rows.values()]};
   return {...next,valuationDays:[bucket,...days.filter(x=>x.day!==day)].slice(0,30)};
 }
 return {kind,unit,assetId,validate,dueDate,repayments,mergeDates,snapshot,mainland,track};
})();
if(typeof module!=='undefined')module.exports=Insights;
