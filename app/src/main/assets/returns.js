'use strict';
// Only dated market observations belong here. Quantities and trade prices are
// resolved from the ledger at render time, including when a fill is undone.
const Returns=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
 const L=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const dayAdd=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
 const span=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
 const annual=(gain,base,days)=>base>0&&days>=1&&Number.isFinite(gain)?gain/base*365/days*100:null;
 const rateOK=p=>Number.isFinite(p)&&p>0&&p<=1e8;
 const validCode=s=>/^(?:(?:sh|sz|jj)\d{6}|us[A-Z]{1,6}|(?:ic|wm)[A-Z0-9]{6,20})$/.test(s);
 const safeAmount=a=>Number.isFinite(a)&&Math.abs(a)<1e13;
 function validate(d){
   const series=Object.entries(d.series||{});
   if(series.length>64||series.some(([k,a])=>!validCode(k)||!Array.isArray(a)||a.length>420||
     a.some((v,i)=>!Array.isArray(v)||v.length!==2||!M.validDate(v[0])||!rateOK(v[1])||i&&a[i-1][0]>=v[0])))
     throw Error('历史行情格式无效');
   if(!d.returnBasis)return;
   const {wallet,interest,costs,closes,origins=[],dividends=[]}=d.returnBasis;
   const account=x=>x&&M.validDate(x.date)&&typeof x.name==='string'&&safeAmount(x.amount)&&x.amount>0;
   if(![wallet,interest,costs,closes,origins,dividends].every(a=>Array.isArray(a)&&a.length<=500)||
      !dividends.every(x=>x&&M.validDate(x.date)&&typeof x.c==='string'&&['CNY','USD'].includes(x.ccy)&&safeAmount(x.amount)&&x.amount>0)||
      !origins.every(validOrigin)||
      !wallet.every(x=>account(x)&&x.name.startsWith('余额宝')&&typeof x.fund==='string'&&Number.isFinite(x.annual)&&x.annual>=0&&x.annual<100)||
      !interest.every(account)||!costs.every(x=>x&&typeof x.c==='string'&&rateOK(x.q)&&safeAmount(x.amount))||
      !closes.every(x=>x&&M.validDate(x.day)&&typeof x.at==='string'&&x.at.slice(0,10)===x.day&&safeAmount(x.net)&&
        M.fx.every(c=>!x[c]||Array.isArray(x[c])&&rateOK(x[c][0])&&safeAmount(x[c][1]))))
      throw Error('估值依据无效');
 }
 function merge(d,raw,now=Date.now()){
   const allowed=new Set((d.securities||[]).map(M.key)),incoming=new Map(),bad=new Set();
   const today=M.fmt(now),ny=M.marketNow(true,now);
   for(const line of String(raw).slice(0,850000).split('\n')){
     const [k,day,p,extra]=line.trim().split('|');
     if(!allowed.has(k)||!validCode(k)||extra!==undefined||!M.validDate(day)||!rateOK(+p))continue;
     const stock=/^(sz|sh|us)/.test(k),us=k.startsWith('us'),local=us?ny:today;
     if(day>local.slice(0,10)||stock&&([0,6].includes(new Date(day).getUTCDay())||
        day===local.slice(0,10)&&local.slice(11)<(us?'16:00:00':'15:00:00')))continue;
     if(!incoming.has(k))incoming.set(k,new Map());
     const points=incoming.get(k);
     if(points.has(day)&&points.get(day)!==+p)bad.add(k);
     points.set(day,+p);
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
   return {data:{...d,series},count};
 }
 function validOrigin(x){
   if(!x||!M.validDate(x.start)||!rateOK(x.q)||!safeAmount(x.principal)||x.principal<=0||!x.c)return false;
   if(x.at)return M.validDate(x.at)&&M.validDate(x.paid)&&x.start<=x.at&&x.at<=x.paid&&rateOK(x.nav)&&
     L().round(x.q*x.nav)===x.value&&safeAmount(x.gain)&&safeAmount(x.payout);
   return M.validDate(x.order)&&x.order<=x.start&&rateOK(x.price)&&Math.abs(x.q*x.price-x.principal)<=.02;
 }
 function origin(d,t){return d.returnBasis?.origins?.find(x=>x.c===t.c&&x.q===t.q)}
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
   const next={interest,wallet,costs,closes,...(dividends.length?{dividends}:{}),...(origins.length?{origins}:{})};
   if(JSON.stringify(prior)===JSON.stringify(next))return null;
   validate({returnBasis:next});return next;
 }
 // Retain only one dated close per currency, never both the sheet and intraday move.
 function exchange(d,day){
   const rows=[],prev=dayAdd(day,-1),closes=d.returnBasis?.closes||[];
   const before=closes.find(x=>x.day===prev),after=closes.find(x=>x.day===day);
   const tick=d.valuationDays?.find(x=>x.day===day);
   for(const c of M.fx){
     if(!before?.[c])continue;
     const [old,q]=before[c],mode=c==='KRW'?'cash':'spot',id='f:'+c+':'+mode;
     const x=tick?.rows.find(v=>v.id===id&&v.at.slice(0,10)===day);
     let at=after?.[c]?after.at:'',now=after?.[c]?.[0];
     if(x&&x.at>at){at=x.at;now=x.now}
     const current=d.quoteAt?.[c];
     if(current?.slice(0,10)===day&&current>at){at=current;now=(mode==='cash'?d.priceCash:d.priceFX)?.[c]}
     if(!now||!q)continue;
     rows.push({id,ccy:c,q,old,now,at,change:0,from:before.at,basis:true,cny:L().round((now-old)*q)});
   }
   return rows;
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
   const groups=new Map(),prices=m.priceFX||m.rates;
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
       add(k,p.product,p.ccy,p.value,prices[p.ccy],{bank:p.bank});continue;
     }
     for(const t of items){
       const k=t.wm?'银行理财':({us:'美股',jj:'基金',sh:'A 股',sz:'A 股'})[M.key(t).slice(0,2)];
       const source=origin(m,t);
       const cost=m.returnBasis?.costs.find(x=>x.c===t.c&&x.q===t.q&&!t.fills?.length)?.amount??t.purchase?.principal??source?.principal;
       add(k,M.name(t,p),p.ccy,M.aum(t),prices[p.ccy],{t,bank:p.bank,cost,origin:source,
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
 return {origin,validate,merge,readBasis,exchange,incomes,allocation,dayAdd,span,annual};
})();
if(typeof module!=='undefined')module.exports=Returns;
