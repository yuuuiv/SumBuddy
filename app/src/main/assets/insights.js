'use strict';
// Valuation changes are stored locally, separate from ledger batches and sheet edits.
const Insights=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
 const R=typeof module==='undefined'?Returns:require('./returns.js');
 const ledger=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const date=ms=>M.fmt(ms).slice(0,10);
 const fine=n=>Math.round(n*1e8)/1e8;
 const fx=(d,c)=>M.activeFX(d,{ccy:c});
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
     (b.exposure==null||Object.entries(b.exposure).every(([c,q])=>M.fx.includes(c)&&Number.isFinite(q)))&&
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
   d=R.trimCache(d);
   const startDay=R.calendarStart(d);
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
       if(start&&!origin?.at)byDate.set(start,{at:start,now:t.purchase?.price||origin.price,cost:true});
       if(t.last)byDate.set(t.last.at,{at:t.last.at,now:t.last.p});
       for(const r of rows)byDate.set(r.at,r);
       // A bank can confirm at the subscription NAV, then publish a
       // different end-of-day NAV. Keep the cost separate from that mark.
       for(const [at,now] of points)if(!start||at>start||t.wm&&at===start)byDate.set(at,{at,now,archive:true});
       const marks=R.bankMarks(d,t);
       for(const x of marks){
         if(!x.at||byDate.has(x.at)&&!x.paid)continue;
         byDate.set(x.at,{...byDate.get(x.at),at:x.at,now:x.nav});
       }
       rows=[...byDate.values()].filter(v=>!start||v.at>=start);
       if(t.wm)map.set(id+'@',bankSchedule(t,rows.sort((a,b)=>b.at.localeCompare(a.at)),marks));
     }else{
       const byDate=new Map(rows.filter(x=>x.close&&x.at.slice(0,10)>=startDay).map(x=>[x.at.slice(0,10),x]));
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
   const closed=M.closure(type==='美股',day);
   let held=false;
   for(const t of d.securities||[]){
     if(kind(t)!==type||d.manualMarks?.[t.g]||t.track&&day<t.d.slice(0,10))continue;
     const fills=t.fills||[],signed=f=>f.side==='买入'?f.q:-f.q;
     const q=fine(t.q-fills.filter(f=>f.date>day).reduce((n,f)=>n+signed(f),0));
     const today=fills.filter(f=>f.date===day);
     if(!q&&!today.length)continue;
     held=true;
     // A scheduled closure has no expected stock observations. Separately
     // posted dividends and brokerage interest still belong to this day.
     if(closed)continue;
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
   return {rows,missing,total,value,day,held,closed,at:rows.map(x=>x.at).sort().pop()};
 }
 function mainland(d,day){return day<R.calendarStart(d)?null:stocks(d,day,'A 股',history(d),(_,x)=>ledger().round(x))}
 const W=typeof module==='undefined'?Wealth:require('./wealth.js');
 // NAV observations and the bank's dated income are different time series.
 // Rebuild this index on each history refresh so delayed disclosures replace
 // estimates. Never mutate the ledger or deposit any of these amounts as cash.
 function bankSchedule(t,points,marks){
   const reported=new Map(),moves=new Map(),used=new Map();
   for(const x of marks)if(x.paid)reported.set(x.paid,x);
   for(let i=0;i<points.length;i++){
     const p=points[i],prev=points[i+1],pair=prev&&(!p.from||prev.at>=p.from);
     const from=pair?prev.at:p.from,old=pair?prev.now:p.old;
     if(!from||from>=p.at||!(old>0))continue;
     const change=fine((p.now-old)*t.q);
     moves.set(p.at,{at:p.at,from,old,now:p.now,change});
   }
   // Reserve dated pairs before matching income-only detail. An explicit
   // zero on a stale NAV never consumes the previous price change.
   const entries=[...reported.values()].sort((a,b)=>Number(!!b.at)-Number(!!a.at));
   for(const x of entries){
     if(!x.payout)continue;
     let hit;
     if(x.at){
       const m=moves.get(x.at);
       if(!m||used.has(m.at))continue;
       // If the bank reported a multi-day move before intermediate NAVs
       // arrived, the sum of the adjacent intervals still matches once.
       const covered=[m];
       let sum=m.change;
       while(Math.abs(sum-x.payout)>.010001&&covered.length<31){
         const prev=moves.get(covered.at(-1).from);
         if(!prev||used.has(prev.at)||Math.sign(prev.change)!==Math.sign(x.payout)||
            Math.abs(sum)>=Math.abs(x.payout))break;
         covered.push(prev);sum+=prev.change;
       }
       if(Math.abs(sum-x.payout)<=.010001){
         for(const part of covered)used.set(part.at,x.paid);
         hit={...m,old:covered.at(-1).old,from:covered.at(-1).from};
       }else if(Math.sign(m.change)===Math.sign(x.payout)){
         // A gap can also include other changes. Only the unexplained
         // remainder may appear as an estimate, never the full difference.
         if(Math.abs(m.change)>Math.abs(x.payout)){
           m.change=fine(m.change-x.payout);m.paid=x.payout;
         }else used.set(m.at,x.paid);
       }
     }else{
       // Income detail has no NAV date. Match by product and rounded
       // amount, never by a fixed T+1 offset or the phone's fetch time.
       hit=[...moves.values()].find(m=>m.at<=x.paid&&R.span(m.at,x.paid)<=14&&
         !used.has(m.at)&&ledger().round(m.change)===x.payout);
       if(hit)used.set(hit.at,x.paid);
     }
     if(hit)reported.set(x.paid,{...x,old:hit.old});
   }
   return {reported,moves,used};
 }
 function bankDay(t,day,quotes,convert,group,id,ccy,points){
   const {reported,moves,used}=quotes.get(id+'@');
   const report=reported.get(day),move=moves.get(day),assigned=used.get(day);
   const q=t.q,prior=points.find(x=>x.at<=day);
   const pending=reason=>group.pending.push({id,t,at:prior?.at,p:prior?.now,reason});
   if(report){
     const change=report.payout;
     group.rows.push({id,ccy,statement:true,at:day,navDate:report.at,q,now:report.nav,
       old:report.old??report.nav??prior?.now,change,cny:convert(ccy,change)});
     if(move&&!assigned&&move.change)group.missing.push(t.n+' · 另有净值变动 '+ledger().round(move.change)+' '+ccy+'，收益日待核对');
     return;
   }
   if(assigned)return pending('已归入 '+assigned.slice(5)+' 银行收益');
   if(!move){
     // Between two NAV observations the whole move belongs to the later
     // date. Carry the earlier mark for valuation only, never as bank income.
     if(prior&&!prior.cost&&prior.at<day&&points[0].at>day){
       group.rows.push({id,q,ccy,at:day,navDate:prior.at,carried:true,old:prior.now,now:prior.now,
         change:0,cny:0});
       return;
     }
     return pending(prior?.at===day?'缺上期净值':'待披露');
   }
   group.rows.push({id,q,ccy,...move,navEstimate:true,cny:convert(ccy,move.change)});
 }
 function nav(d,t,day,quotes,convert,group){
   const id=assetId(t),ccy=d.positions[t.g].ccy,points=quotes.get(id)||[];
   if(t.wm)return bankDay(t,day,quotes,convert,group,id,ccy,points);
   const now=points.find(x=>x.at===day),prior=points.find(x=>x.at<day);
   const split=prior&&(!now?.from||prior.at>=now.from);
   const from=split?prior.at:now?.from,old=split?prior.now:now?.old;
   const days=from&&now?W.span(from,now.at):0;
   const oneSession=days===1||days===3&&new Date(now.at).getUTCDay()===1||
     now?.archive&&prior?.archive&&days<=16;
   if(!days||from>=day||!oneSession){
     const previous=now||prior;
     group.pending.push({id,t,at:previous?.at,p:previous?.now,
       reason:days>1?'缺前一交易日净值':now?'缺上期净值':'待披露'});
     return;
   }
   const q=now.q??t.q,change=fine((now.now-old)*q);
   group.rows.push({id,q,ccy,old,now:now.now,at:now.at,from,backcast:!t.purchase&&day<t.d.slice(0,10),change,cny:convert(ccy,change,now)});
 }
 function snapshot(d,day,live,quotes=history(d)){
   if(day<R.calendarStart(d))return null;
   const L=ledger(),b=d.valuationDays?.find(v=>v.day===day);
   const fxRows=R.exchange(d,day,live);
   const previous=d.returnBasis?.closes?.find(x=>x.day===R.dayAdd(day,-1));
   const rates={CNY:1};
   for(const c of M.request(d).currencies)rates[c]=R.fixing(d,c,day)?.rate;
   const rate=c=>rates[c];
   const convert=(c,change)=>rate(c)?L.round(change*rate(c)):null;
   const groups=['A 股','基金','美股','理财','汇率变动'].map((label,i)=>({
     key:['cn','fund','us','wealth','fx'][i],label,rows:[],pending:[],missing:[]
   }));
   const [cn,fund,us,wealth,exchange]=groups;
   for(const g of [cn,us])Object.assign(g,stocks(d,day,g.label,quotes,convert));
   for(const t of d.securities||[]){
     if(d.manualMarks?.[t.g]||!t.q||!t.wm&&kind(t)!=='基金')continue;
     const start=t.purchase?.start||R.origin(d,t)?.start;
     const first=quotes.get(assetId(t))?.at(-1)?.at||t.d.slice(0,10);
     const reported=t.wm&&quotes.get(assetId(t)+'@').reported.has(day);
     if(start?day<start:day<first&&!reported)continue;
     nav(d,t,day,quotes,convert,t.wm?wealth:fund);
   }
   for(const [i,p] of (d.positions||[]).entries()){
     if(day<(p.firstDate||d.asof)||!d.manualMarks?.[i]&&d.securities?.some(t=>t.g===i))continue;
     const x=quotes.get('m:'+i)?.find(v=>v.at===day);
     const g=/基金/.test(p.product)?fund:/美股/.test(p.product)?us:/A\s*股/.test(p.product)?cn:wealth;
     if(x)g.rows.push({...x,cny:convert(x.ccy,x.change)});
     else if(p.value&&g===wealth)g.missing.push(p.product+' · 仅有总额');
   }
   for(const t of d.termDeposits||[]){
     if(day<t.start||day>=t.end)continue;
     if(live&&day===L.day()&&live.accounts.find(a=>a.n===t.name)?.b!==t.principal){
       wealth.missing.push(t.name+' · 本金已变，请核对');continue;
     }
     const {days,change}=W.daily(t);
     wealth.rows.push({id:'d:'+t.name,term:t,days,ccy:t.ccy,at:day,change,cny:convert(t.ccy,change)});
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
   for(const c of M.request(d).currencies)
     if(!exchange.rows.some(x=>x.ccy===c))exchange.missing.push(c+' · '+(!rates[c]?'缺当日现汇卖出价':
       !R.fixing(d,c,R.dayAdd(day,-1))?'缺前日 23:00 卖出价':'前日外币净额不明'));
   for(const x of exchange.rows){
     exchange.missing.push(...x.issues);
     x.base=L.round(Math.abs(x.q*x.old));
     x.annual=R.annual(x.cny,x.base,1);
   }
   for(const g of [cn,us,fund,wealth]){
     g.rows=g.rows.filter(x=>{
       if(x.cny==null){
         const t=d.securities?.find(t=>assetId(t)===x.id);
         g.missing.push((t?.n||x.term?.name||x.dividend||x.ccy)+' · '+L.round(x.change)+' '+x.ccy+'，缺当日中行现汇卖出价');
         return false;
       }
       if(!x.income&&!x.dividend){
         if(x.statement&&!x.old){x.annual=null;return true}
         const base=x.term?.principal??(x.old*(x.opening??x.q));
         x.base=rate(x.ccy)?L.round(base*rate(x.ccy)):null;
         x.annual=x.traded?null:R.annual(x.change,base,x.navEstimate?R.span(x.from,x.at):1);
       }
       return true;
     });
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
     g.annual=g.rows.some(r=>r.traded||r.wallet||r.statement&&!r.old||r.carried&&!r.base)||g.missing.length||g.pending.length?null:R.annual(g.total,g.base,1);
   }
   const rows=groups.flatMap(g=>g.rows);
   const at=b?.at||(rows.length?day:undefined);
   const base=R.netBase(d,previous);
   const closed=!rows.length&&groups.some(g=>g.held&&g.closed)&&groups.every(g=>!g.missing.length&&!g.pending.length);
   return {day,at,rows,groups,base,closed,total:L.round(groups.reduce((n,g)=>n+g.total,0))};
 }
 // Split each day's five subtotals before summing across days. Never
 // turn price movements into ledger rows or count booked interest twice.
 function includeChanges(result,days,flow=''){
   const round=ledger().round;
   const groups=new Map(),booked=new Set();
   let partial=false,count=0;
   for(const day of days){
     if(!day.rows.length){if(!day.closed)partial=true;continue}
     count++;
     for(const g of day.groups){
       if(g.pending.length||g.missing.length)partial=true;
       for(const x of g.rows)if(x.income)booked.add(JSON.stringify([day.day,x.income]));
       if(!g.rows.length)continue;
       const item=groups.get(g.key)||{label:g.label,inc:0,out:0};
       if(g.total>0&&flow!=='支出')item.inc=round(item.inc+g.total);
       if(g.total<0&&flow!=='收入')item.out=round(item.out-g.total);
       groups.set(g.key,item);
     }
   }
   if(!count)return result;
   const items=[...groups.values()];
   const inc=round(items.reduce((n,x)=>n+x.inc,0)),out=round(items.reduce((n,x)=>n+x.out,0));
   const overlap=round(result.rows.reduce((n,[r])=>n+(r.type==='利息'&&r.net>0&&
     booked.has(JSON.stringify([r.date,r.account]))?r.net:0),0));
   return {...result,inc:round(result.inc+inc-overlap),out:round(result.out+out),
     net:round(result.net+inc-out-overlap),changes:{inc,out,items,partial,count,overlap}};
 }
 // Estimate a missing opening from the nearest dated net asset value.
 // A later closing includes that day's movements, so reverse both endpoints.
 function opening(d,m,start,today,entry){
   const L=ledger(),exact=entry(start)?.base;
   if(Number.isFinite(exact))return {base:exact,estimated:false};
   const prior=R.dayAdd(start,-1);
   const closes=(d.returnBasis?.closes||[]).filter(x=>x.day>=R.dayAdd(R.calendarStart(d),-1)&&x.day<today&&Number.isFinite(x.net));
   const ref=closes.sort((a,b)=>Math.abs(R.span(a.day,prior))-Math.abs(R.span(b.day,prior)))[0];
   const at=ref?.day||today;
   let value=ref?(R.netBase(d,ref)??ref.net):L.totals(m).net;
   const sign=at>prior?-1:1;
   const from=sign===1?at:prior,to=sign===1?prior:at;
   // Ledger net assets include receivables but exclude unshipped/unsettled orders.
   const cash=new Map();
   for(const r of m.history){
     if(!r.date||r.date<=from||r.date>to||!Number.isFinite(r.net)||!r.net)continue;
     if(r.type==='利息'&&entry(r.date)?.rows.some(x=>x.income===r.account))continue;
     cash.set(r.date,(cash.get(r.date)||0)+r.net);
   }
   for(let day=R.dayAdd(from,1);day<=to;day=R.dayAdd(day,1))
     value+=sign*((entry(day)?.total||0)+(cash.get(day)||0));
   return {base:L.round(value),estimated:true,at};
 }
 // Called only on a quote/price commit. A receipt, transfer, purchase or sync never creates a return.
 // Save dated exposure only. Repricing uses the daily series, never cached bid-side deltas.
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
   for(const [g,p] of (after.positions||[]).entries()){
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
   const buckets=days.filter(x=>!updated.has(x.day));
   for(const [key,rows] of updated){
     const prior=days.find(b=>b.day===key);
     const exposure=key===day?R.exposure(after):prior?.exposure;
     buckets.push({day:key,at:M.fmt(ms),exposure,rows:[...rows.values()].filter(x=>!x.id.startsWith('f:'))});
   }
   return {...next,valuationDays:buckets.sort((a,b)=>b.day.localeCompare(a.day)).slice(0,30)};
 }
 return {includeChanges,opening,history,kind,unit,assetId,validate,dueDate,repayments,mergeDates,snapshot,mainland,track};
})();
if(typeof module!=='undefined')module.exports=Insights;
