'use strict';
// Only dated market observations belong here. Quantities and trade prices are
// resolved from the ledger at render time, including when a fill is undone.
const Returns=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
 const L=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const dayAdd=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
 const span=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
 // Public price histories can predate the book by years. Only the opening
 // month and later belong on its calendar. One earlier mark seeds day one.
 const calendarStart=d=>d.asof?d.asof.slice(0,7)+'-01':'';
 function trimCache(d){
   if(!d.series||!d.asof)return d;
   const start=calendarStart(d);
   let series;
   for(const [key,raw] of Object.entries(d.series)){
     // A stale tick labelled with a holiday cannot be the next session's close.
     let rows=raw;
     if(/^(sz|sh|us)/.test(key)){
       const us=key.startsWith('us');
       rows=raw.filter(([day])=>!M.closure(us,day));
     }
     if(rows.length>=2&&rows[1][0]<start){
       const first=rows.findIndex(([day])=>day>=start);
       rows=rows.slice(first<0?-1:first-1);
     }
     if(rows.length!==raw.length){
       series??={...d.series};
       series[key]=rows;
     }
   }
   return series?{...d,series}:d;
 }
 const annual=(gain,base,days)=>base>0&&days>=1&&Number.isFinite(gain)?gain/base*365/days*100:null;
 const rateOK=p=>Number.isFinite(p)&&p>0&&p<=1e8;
 const validCode=s=>/^(?:(?:sh|sz|jj)\d{6}|us[A-Z]{1,6}|(?:ic|wm)[A-Z0-9]{6,20}|fx(?:USD|JPY|HKD|KRW))$/.test(s);
 const safeAmount=a=>Number.isFinite(a)&&Math.abs(a)<1e13;
 const validOpening=x=>x&&M.validDate(x.date)&&M.fx.includes(x.ccy)&&safeAmount(x.q);
 const validConversion=x=>x&&typeof x.id==='string'&&x.id&&x.id.length<=120&&M.validDate(x.date)&&
    typeof x.account==='string'&&typeof x.target==='string'&&x.account!==x.target&&x.ccy!==x.to&&
    [x.ccy,x.to].every(c=>c==='CNY'||M.fx.includes(c))&&[x.amount,x.received].every(n=>safeAmount(n)&&n>0);
 function validate(d){
   const series=Object.entries(d.series||{});
   if(series.length>68||series.some(([k,a])=>!validCode(k)||!Array.isArray(a)||a.length>420||
     a.some((v,i)=>!Array.isArray(v)||v.length!==2||!M.validDate(v[0])||!rateOK(v[1])||i&&a[i-1][0]>=v[0])))
     throw Error('历史行情格式无效');
   if(!d.returnBasis)return;
   const {wallet,interest,costs,closes,origins=[],dividends=[],bankMarks=[],openings=[],conversions=[]}=d.returnBasis;
   const account=x=>x&&M.validDate(x.date)&&typeof x.name==='string'&&safeAmount(x.amount)&&x.amount>0;
   if(![wallet,interest,costs,closes,origins,dividends].every(a=>Array.isArray(a)&&a.length<=500)||
      !Array.isArray(openings)||openings.length>500||!openings.every(validOpening)||
      !Array.isArray(conversions)||conversions.length>1200||!conversions.every(validConversion)||
      !dividends.every(x=>x&&M.validDate(x.date)&&typeof x.c==='string'&&['CNY','USD'].includes(x.ccy)&&safeAmount(x.amount)&&x.amount>0)||
      !origins.every(validOrigin)||!Array.isArray(bankMarks)||bankMarks.length>1500||!bankMarks.every(validMark)||
      !wallet.every(x=>account(x)&&x.name.startsWith('余额宝')&&typeof x.fund==='string'&&Number.isFinite(x.annual)&&x.annual>=0&&x.annual<100)||
      !interest.every(account)||!costs.every(x=>x&&typeof x.c==='string'&&rateOK(x.q)&&safeAmount(x.amount))||
      !closes.every(x=>x&&M.validDate(x.day)&&typeof x.at==='string'&&x.at.slice(0,10)===x.day&&safeAmount(x.net)&&
        M.fx.every(c=>!x[c]||Array.isArray(x[c])&&rateOK(x[c][0])&&safeAmount(x[c][1]))))
      throw Error('估值依据无效');
 }
 function merge(d,raw,now=Date.now()){
   const allowed=new Set((d.securities||[]).map(M.key)),incoming=new Map(),bad=new Set();
   for(const c of M.request(d).currencies)allowed.add('fx'+c);
   const today=M.fmt(now),ny=M.marketNow(true,now);
   for(const line of String(raw).slice(0,850000).split('\n')){
     const [k,day,p,extra]=line.trim().split('|');
     if(!allowed.has(k)||!validCode(k)||extra!==undefined||!M.validDate(day)||!rateOK(+p))continue;
     const stock=/^(sz|sh|us)/.test(k),us=k.startsWith('us'),local=us?ny:today;
     const bank=k.startsWith('fx');
     if(bank){
       const c=k.slice(2),ref=M.activeFX(d,{ccy:c});
       if(day+' 23:00:00'>today||!(ref>0)||Math.abs(+p/100/ref-1)>.25)continue;
     }
     if(day>local.slice(0,10)||stock&&(M.closure(us,day)||
        day===local.slice(0,10)&&local.slice(11)<M.closeTime(us,day)))continue;
     if(!incoming.has(k))incoming.set(k,new Map());
     const points=incoming.get(k);
     const price=bank?Math.round(+p*1e7)/1e9:+p;
     if(points.has(day)&&points.get(day)!==price)bad.add(k);
     points.set(day,price);
   }
   const series={};let count=0;
   for(const k of allowed){
     const rows=new Map(d.series?.[k]||[]);
     if(!bad.has(k)&&incoming.has(k)){
       for(const pair of incoming.get(k))rows.set(...pair);
       count++;
     }
     if(rows.size)series[k]=[...rows].sort((a,b)=>a[0].localeCompare(b[0])).slice(-420);
   }
   const data=trimCache({...d,series});
   // Published NAVs can reach the historical feed before the live feed.
   // Only promote a newer, unambiguous mark for an automatically priced holding.
   if(d.securities)data.securities=d.securities.map(t=>{
     const k=M.key(t),point=series[k]?.at(-1),last=M.latest(t);
     if(!(t.wm||k.startsWith('jj'))||d.manualMarks?.[t.g]||!point||bad.has(k)||
        !incoming.has(k)||point[0]<=last.at||Math.abs(point[1]/last.p-1)>.08)return t;
     return {...t,last:{p:point[1],at:point[0],feed:true,archive:true}};
   });
   return {data,count};
 }
 function validOrigin(x){
   if(!x||!M.validDate(x.start)||!rateOK(x.q)||!safeAmount(x.principal)||x.principal<=0||!x.c)return false;
   if(x.at)return M.validDate(x.at)&&M.validDate(x.paid)&&x.start<=x.at&&x.at<=x.paid&&rateOK(x.nav)&&
     L().round(x.q*x.nav)===x.value&&safeAmount(x.gain)&&safeAmount(x.payout);
   return M.validDate(x.order)&&x.order<=x.start&&rateOK(x.price)&&Math.abs(x.q*x.price-x.principal)<=.02;
 }
 function origin(d,t){return d.returnBasis?.origins?.find(x=>x.c===t.c&&x.q===t.q)}
 function validMark(x){
   if(!x||typeof x.c!=='string'||!/^[A-Z0-9]{6,20}$/.test(x.c)||!rateOK(x.q))return false;
   const reported=M.validDate(x.paid)&&safeAmount(x.payout);
   // Daily income detail can arrive without a unit price. Never invent one.
   if(x.at==null)return x.nav==null&&reported;
   return M.validDate(x.at)&&rateOK(x.nav)&&(x.paid==null?x.payout==null:reported&&x.paid>=x.at);
 }
 const byReport=(a,b)=>(a.paid||a.at).localeCompare(b.paid||b.at);
 function bankMarks(d,t){
   if(!t.wm)return [];
   const marks=(d.returnBasis?.bankMarks||[]).filter(x=>x.c===t.c&&x.q===t.q);
   const x=origin(d,t);
   if(x?.at)marks.unshift(x);
   return marks.sort(byReport);
 }
 function latestIncome(d,t,day){
   return bankMarks(d,t).filter(x=>x.paid&&x.paid<=day).at(-1);
 }
 function mergeBankMarks(db,incoming,today){
   // Keep earlier observations even if the current quote has since moved.
   const key=x=>x.c+'|'+x.q+'|'+(x.paid?'income:'+x.paid:'nav:'+x.at);
   const records=new Map((db.returnBasis?.bankMarks||[]).map(x=>[key(x),x]));
   for(const x of incoming){
     if(!validMark(x)||(x.paid||x.at)>today)continue;
     const match=db.securities?.filter(t=>t.wm&&t.c===x.c&&t.q===x.q&&db.positions[t.g].ccy==='USD');
     if(match?.length!==1||x.at&&Math.abs(x.nav/M.latest(match[0]).p-1)>.08)continue;
     // Don't erase a confirmed NAV when importing the same daily income again.
     const old=records.get(key(x));
     if(old?.at&&!x.at&&old.payout===x.payout)continue;
     records.set(key(x),x);
   }
   return [...records.values()].sort(byReport).slice(-1500);
 }
 function readBasis(db,input,today){
   const matched=x=>x?.date<=today&&db.accounts.some(a=>a.n===x.name&&!a.debt&&a.ccy==='CNY');
   const prior=db.returnBasis||{interest:[],wallet:[],costs:[],closes:[]};
   const unique=(a,id)=>[...new Map(a.map(x=>[id(x),x])).values()];
   const paid=(input.interest||[]).map(x=>x.serial>25569&&x.serial<109574?{name:x.name,amount:x.amount,
     date:new Date((Math.floor(x.serial)-25569)*86400000).toISOString().slice(0,10)}:x).filter(matched);
   const interest=unique([...prior.interest,...paid],x=>[x.name,x.date,x.amount].join('|'));
   const wallet=unique([...prior.wallet,...(input.wallet||[]).filter(matched)],x=>[x.name,x.date,x.fund].join('|'));
   const costs=unique([...prior.costs,...(input.costs||[]).filter(x=>db.securities?.filter(t=>t.c===x.c&&t.q===x.q).length===1)],x=>x.c);
   const map=new Map(prior.closes.map(x=>[x.day,x]));
   for(const r of input.fixings||[]){
     if(!(r.at>25569&&r.at<109574))continue;
     const at=new Date(Math.round((r.at-25569)*86400)*1000).toISOString().replace('T',' ').slice(0,19);
     const day=at.slice(0,10);
     if(day>today||map.get(day)?.at>at)continue;
     map.set(day,{...r,at,day});
   }
   const closes=[...map.values()].sort((a,b)=>a.day.localeCompare(b.day)).slice(-420);
   const origins=unique([...(prior.origins||[]),...(input.origins||[]).filter(x=>validOrigin(x)&&(x.paid||x.start)<=today&&
     db.securities?.filter(t=>t.c===x.c&&t.q===x.q&&!!x.at===!!t.wm&&(t.wm||M.key(t).startsWith('jj'))).length===1)],x=>x.c);
   const dividends=unique([...(prior.dividends||[]),...(input.dividends||[]).filter(x=>x.date<=today&&
     db.securities?.filter(t=>t.c===x.c&&!t.wm&&db.positions[t.g].ccy===x.ccy).length===1)],x=>x.c+'|'+x.date+'|'+x.amount);
   const bankMarks=mergeBankMarks(db,input.bankMarks||[],today);
   const openings=unique((input.openings??prior.openings??[]).filter(x=>validOpening(x)&&x.date<=today),x=>x.ccy+'|'+x.date);
   const accts=new Map(db.accounts.map(a=>[a.n,a.ccy]));
   const conversions=unique((input.conversions??prior.conversions??[]).filter(x=>validConversion(x)&&x.date<=today&&
     accts.get(x.account)===x.ccy&&accts.get(x.target)===x.to),x=>x.id);
   const next={interest,wallet,costs,closes,...(openings.length?{openings}:{}),...(conversions.length?{conversions}:{}),...(dividends.length?{dividends}:{}),...(origins.length?{origins}:{}),...(bankMarks.length?{bankMarks}:{})};
   if(JSON.stringify(prior)===JSON.stringify(next))return null;
   validate({returnBasis:next});return next;
 }
 // Daily observations are *only* BOC spot sell prices. A sheet record
 // supplies exposure, never a quote. In particular a legacy bid/ask spread
 // must not appear as a return on installation.
 function fixing(d,c,day){
   const point=M.sample(d,c,day);
   if(point)return point;
   const s=d.sellQuotes?.[c];
   if(day===L().day()&&s?.at?.slice(0,10)===day&&rateOK(s.rate))return s;
   return null;
 }
 function exposure(m){
   const result={};
   function add(c,q){if(M.fx.includes(c))result[c]=Math.round(((result[c]||0)+q)*1e8)/1e8}
   for(const a of m.accounts||[])add(a.ccy,a.debt?-a.b:a.b);
   for(const p of m.positions||[])add(p.ccy,p.value);
   return result;
 }
 // A preview can supply a missing second leg. A posted transfer and
 // the same sheet transaction must never both move the opening balance.
 function movements(d,m){
   const remote=new Map((d.returnBasis?.conversions||[]).map(x=>[x.id,x]));
   const linked=x=>({account:x.target,amount:x.received,ccy:x.to});
   const rows=(m?.history||d.history||[]).map(r=>{
     const id=r.sheetId||r.id,match=remote.get(id);
     remote.delete(id);
     if(!match||r.incoming?.amount||!['转账','还款'].includes(r.type)||
       !['date','account','target','ccy','amount'].every(k=>match[k]===r[k]))return r;
     return {...r,incoming:linked(match)};
   });
   for(const x of remote.values())rows.push({...x,type:'转账',incoming:linked(x)});
   return rows;
 }
 // Move a dated balance to a nearby day using only recorded cash movements
 // and positions with historical marks. An unchanged unknown part is an estimate.
 function estimate(d,history,c,from,to){
   const Ld=L(),sign=to>from?1:-1;
   const between=day=>day>(sign>0?from:to)&&day<=(sign>0?to:from);
   let delta=0;
   for(const r of history){
     if(!between(r.date)||r.accrual)continue;
     const transfer=['转账','还款'].includes(r.type);
     if(transfer&&r.incoming?.ccy===c&&r.incoming.amount)delta+=r.incoming.amount;
     if(r.ccy!==c||transfer&&!r.incoming||r.account==='应收抵扣')continue;
     delta+=(Ld.positive.includes(r.type)||r.type==='转入'?1:-1)*r.amount;
   }
   for(const t of d.securities||[]){
     if(d.positions[t.g].ccy!==c||d.manualMarks?.[t.g])continue;
     const values=d.series?.[M.key(t)];
     if(!values?.length)continue;
     const value=day=>{
       let i=values.length-1;
       while(i>=0&&values[i][0]>day)i--;
       if(i<0||span(values[i][0],day)>16)return null;
       const q=t.q-(t.fills||[]).filter(x=>x.date>day).reduce((n,x)=>n+(x.side==='买入'?x.q:-x.q),0);
       return Ld.round(values[i][1]*q);
     };
     const a=value(from),b=value(to);
     if(a!=null&&b!=null)delta+=sign*(b-a);
   }
   return sign*delta;
 }
 // Sold units stop at actual proceeds. New units start at actual cost.
 // Together the two components equal the opening net times the rate
 // change plus the value of both conversion legs at today's rate.
 function exchange(d,day,m){
   if(day<calendarStart(d))return [];
   const rows=[],prev=dayAdd(day,-1),closes=d.returnBasis?.closes||[];
   const flows=movements(d,m);
   const today=flows.filter(x=>x.date===day&&!x.accrual);
   for(const c of M.request(d).currencies){
     const left=fixing(d,c,prev),right=fixing(d,c,day);
     if(!left||!right)continue;
     const known=new Map();
     for(const b of d.valuationDays||[])if(b.exposure?.[c]!=null)
       known.set(b.day,{day:b.day,q:b.exposure[c],via:'手机记录'});
     for(const x of closes)if(x[c])known.set(x.day,{day:x.day,q:x[c][1],via:'表格盘点'});
     for(const x of d.returnBasis?.openings||[])if(x.ccy===c){
       const day=dayAdd(x.date,-1);
       known.set(day,{day,q:x.q,via:'期初确认',opening:x.date});
     }
     let anchor=known.get(prev);
     if(!anchor){
       const sorted=[...known.values()].sort((a,b)=>a.day.localeCompare(b.day));
       const prior=sorted.filter(x=>x.day<prev).at(-1);
       if(!prior&&closes.length&&!closes[0][c])continue;
       anchor=prior||sorted[0];
       if(!anchor)anchor={day:L().day(),q:exposure(m||L().replay(d))[c],via:'当前余额'};
     }
     const {day:source,via,opening}=anchor;
     if(anchor.q==null||Math.abs(span(source,prev))>31)continue;
     const approx=source!==prev;
     const q=L().round(anchor.q+(approx?estimate(d,flows,c,source,prev):0));
     rows.push({id:'f:'+c+':spot',ccy:c,q,old:left.rate,now:right.rate,at:right.at,from:left.at,change:0,basis:true,
       source,via,opening,approx,sample:!!right.sample,remaining:q,deals:[],issues:[]});
   }
   const find=c=>rows.find(x=>x.ccy===c);
   for(const r of today){
     // Only the outgoing half of a linked pair owns the conversion.
     const leg=r.type==='转出'?r.paired:['转账','还款'].includes(r.type)?r.incoming:null;
     if(!leg||r.ccy===leg.ccy)continue;
     const sold=find(r.ccy),bought=find(leg.ccy),owner=sold||bought;
     if(!owner)continue;
     if(!(leg.amount>0&&r.amount>0)||!sold&&r.ccy!=='CNY'||!bought&&leg.ccy!=='CNY'){
       // Even if the proceeds are unknown, the sold units no longer
       // move with the fixing. Do not assume a zero sale price.
       if(sold&&r.amount>0)sold.remaining=L().round(sold.remaining-Math.min(Math.max(sold.remaining,0),r.amount));
       owner.issues.push(r.ccy+' → '+leg.ccy+' 换汇缺金额或牌价');continue;
     }
     const units=sold?Math.min(Math.max(sold.remaining,0),r.amount):0;
     const cost=sold?units*sold.old+(r.amount-units)*sold.now:r.amount;
     const proceeds=leg.amount*(bought?.now??1);
     if(sold)sold.remaining=L().round(sold.remaining-units);
     owner.deals.push({ccy:r.ccy,amount:r.amount,to:leg.ccy,received:leg.amount,
       cost:L().round(cost),proceeds:L().round(proceeds),cny:L().round(proceeds-cost)});
   }
   for(const x of rows){
     x.spot=L().round((x.now-x.old)*x.remaining);
     x.execution=L().round(x.deals.reduce((sum,t)=>sum+t.cny,0));
     x.cny=L().round(x.spot+x.execution);
   }
   return rows;
 }
 function netBase(d,previous){
   if(!previous?.net)return null;
   let net=previous.net;
   for(const c of M.request(d).currencies){
     const rate=fixing(d,c,previous.day)?.rate;
     // Revalue opening assets for annualisation without editing the sheet.
     if(!rate||!previous[c])return null;
     net+=(rate-previous[c][0])*previous[c][1];
   }
   return L().round(net);
 }
 function incomes(d,m,day,cn,wealth){
   const accounts=m?.accounts||d.accounts||[],interest=new Map();
   const add=(name,value)=>interest.set(name,L().round((interest.get(name)||0)+value));
   for(const r of m?.history||d.history||[]){
     if(r.date===day&&r.type==='利息'&&r.amount>0&&accounts.some(a=>a.n===r.account&&a.ccy==='CNY'))add(r.account,r.amount);
   }
   const booked=new Set(interest.keys());
   const entries=(d.returnBasis?.interest||[]).filter(x=>x.date===day);
   for(const x of entries)if(!booked.has(x.name))add(x.name,x.amount);
   for(const [name,cny] of interest){
     const wallet=name.startsWith('余额宝');
     if(!wallet&&!/证券|东方财富/.test(name)&&!entries.some(x=>x.name===name))continue;
     const g=wallet?wealth:cn;
     g.rows.push({id:'i:'+name,income:name,at:day,ccy:'CNY',change:cny,cny,wallet});
   }
   if(day===L().day())for(const a of accounts){
     if(a.b>0&&a.n.startsWith('余额宝')&&!interest.has(a.n))wealth.missing.push(a.n+' · 暂无当日收益记录');
   }
 }
 function allocation(m,includeCash=false){
   const groups=new Map(),price=ccy=>M.activeFX(m,{ccy});
   const add=(key,name,ccy,value,rate,info={})=>{
     if(!(value>0&&rate>0))return;
     if(!groups.has(key))groups.set(key,{key,rows:[],total:0});
     const g=groups.get(key),cny=L().round(value*rate);
     g.rows.push({name,ccy,value,cny,...info});g.total=L().round(g.total+cny);
   };
   for(const [g,p] of (m.positions||[]).entries()){
     const items=(m.securities||[]).filter(t=>t.g===g&&!m.manualMarks?.[g]);
     if(!items.length){
       const k=/理财|日日开|QDII/.test(p.product)?'银行理财':/基金/.test(p.product)?'基金':/美股/.test(p.product)?'美股':/A\s*股/.test(p.product)?'A 股':'其他投资';
       add(k,p.product,p.ccy,p.value,price(p.ccy),{bank:p.bank});continue;
     }
     for(const t of items){
       const k=t.wm?'银行理财':({us:'美股',jj:'基金',sh:'A 股',sz:'A 股'})[M.key(t).slice(0,2)];
       const source=origin(m,t);
       const cost=m.returnBasis?.costs.find(x=>x.c===t.c&&x.q===t.q&&!t.fills?.length)?.amount??t.purchase?.principal??source?.principal;
       add(k,M.name(t,p),p.ccy,M.aum(t),price(p.ccy),{t,bank:p.bank,cost,origin:source,
         gain:source?.at===M.latest(t).at?source.gain:undefined,at:M.latest(t).at});
     }
   }
   for(const a of m.accounts){
     if(a.debt||a.b<=0)continue;
     const term=m.termDeposits?.find(x=>x.name===a.n);
     const k=a.n.startsWith('余额宝')?'余额宝':term||/定存|定期存款/.test(a.n)?'定存':/零钱通/.test(a.n)?'货币基金':'现金及活期';
     if(k==='现金及活期'&&!includeCash)continue;
     const wallet=m.returnBasis?.wallet.filter(x=>x.name===a.n)||[];
     const date=wallet.map(x=>x.date).sort().pop();
     add(k,a.n,a.ccy,a.b,M.activeFX(m,a),{term,wallet:wallet.filter(x=>x.date===date)});
   }
   const list=[...groups.values()].sort((a,b)=>b.total-a.total);
   for(const g of list)g.rows.sort((a,b)=>b.cny-a.cny);
   return {groups:list,total:L().round(list.reduce((s,g)=>s+g.total,0))};
 }
 // Use one set of priced rows for both projections. Native amounts are
 // additive only within one currency, never across the chart.
 function distribution(m,byCurrency,excluded=new Set()){
   const entries=allocation(m,true).groups.flatMap(g=>g.rows.map(x=>({...x,type:g.key})));
   const filter=x=>byCurrency?x.type:x.ccy;
   const options=[...new Set(entries.map(filter))];
   if(!byCurrency)options.sort((a,b)=>['CNY',...M.fx].indexOf(a)-['CNY',...M.fx].indexOf(b));
   const chosen=options.filter(k=>!excluded.has(k));
   const map=new Map();
   for(const x of entries){
     if(!chosen.includes(filter(x)))continue;
     const key=byCurrency?x.ccy:x.type;
     if(!map.has(key))map.set(key,{key,total:0,rows:[]});
     const group=map.get(key);
     group.rows.push(x);
     group.total=L().round(group.total+x.cny);
     if(byCurrency)group.original=L().round((group.original||0)+x.value);
   }
   const groups=[...map.values()].sort((a,b)=>b.total-a.total);
   for(const g of groups)g.rows.sort((a,b)=>b.cny-a.cny);
   return {groups,options,chosen,total:L().round(groups.reduce((s,g)=>s+g.total,0))};
 }
 return {mergeBankMarks,distribution,calendarStart,trimCache,origin,bankMarks,latestIncome,validate,merge,readBasis,fixing,exposure,netBase,exchange,incomes,allocation,dayAdd,span,annual};
})();
if(typeof module!=='undefined')module.exports=Returns;
