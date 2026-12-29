'use strict';
// Estimates live in the encrypted book. They never add principal, cash or receipts.
const Wealth=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
 const ledger=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const span=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
 const valid=n=>Number.isFinite(n)&&n>0&&n<1e12;
 const validTerm=(d,t)=>t&&typeof t.name==='string'&&d.accounts.some(a=>!a.debt&&a.n===t.name&&a.ccy===t.ccy)&&
   M.validDate(t.start)&&M.validDate(t.end)&&t.start<t.end&&valid(t.principal)&&valid(t.interest);
 function validate(d){
   const terms=d.termDeposits;
   if(!Array.isArray(terms)||terms.length>d.accounts.length||!terms.every(t=>validTerm(d,t))||
     new Set(terms.map(t=>t.name)).size!==terms.length)throw Error('定存账户、金额或日期无效');
 }
 function setTerm(d,name,term){
   const terms=(d.termDeposits||[]).filter(t=>t.name!==name);
   if(term)terms.push({...term,name});
   const next={...d,termDeposits:terms};
   validate(next);return next;
 }
 function daily(t){
   const days=span(t.start,t.end);
   return {days,change:t.interest/days};
 }
 function serial(n){
   return Number.isInteger(n)&&n>=25569&&n<109574?new Date((n-25569)*86400000).toISOString().slice(0,10):'';
 }
 // Only a dated opening plus an explicit total interest amount is accepted.
 // For a yearless opening, verify the month count against the exact maturity.
 function deposit(x){
   const end=serial(x.end),s=String(x.terms||'').normalize('NFKC');
   const m=s.match(/^(?:(20\d\d)[/.年-])?(\d{1,2})[/.月-](\d{1,2})日?\s*开立[, ]+\s*(\d{1,3})\s*个月/);
   const a=s.match(/预计利息\s*([0-9]+(?:\.[0-9]{1,2})?)\s*(美元|人民币|元|港元|USD|HKD|CNY)(?![A-Z])/);
   if(!end||!m||!a||s.split('预计利息').length!==2||+m[4]<1||
      (({美元:'USD',人民币:'CNY',元:'CNY',港元:'HKD'})[a[2]]||a[2])!==x.ccy)return null;
   const monthIndex=Number(m[2])-1+Number(m[4]);
   const year=+end.slice(0,4)-Math.floor(monthIndex/12);
   const start=(m[1]||year)+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
   if(!M.validDate(start)||!m[1]&&new Date(Date.UTC(year,monthIndex,+m[3])).toISOString().slice(0,10)!==end)return null;
   return {name:x.name,ccy:x.ccy,start,end,principal:x.principal,interest:+a[1]};
 }
 function product(d,x,today){
   const g=d.positions?.findIndex(p=>p.ccy==='USD'&&p.bank===x.bank&&p.product===x.n);
   const at=serial(x.date);
   if(!(g>=0)||d.manualMarks?.[g]||!at||at>today||!valid(x.q)||!valid(x.p)||
     ledger().round(x.p*x.q)!==x.total||!/^工银理财/.test(x.n)||x.bank!=='中国工商银行'||
     !/^[A-Z0-9]{6,20}$/.test(x.c)||!/^\d{22}$/.test(x.disclosure)||!/^Z\d{13}$/.test(x.registration))return null;
   const securities=d.securities||[],matches=securities.filter(t=>t.g===g),old=matches[0];
   if(matches.length>1||old&&(!old.wm||old.c!==x.c||old.q!==x.q||!old.icbc&&!old.disclosure||
     old.disclosure&&(old.disclosure!==x.disclosure||old.registration!==x.registration)||
     M.latest(old).at===at&&M.latest(old).p!==x.p))return null;
   if(!old&&securities.some(t=>t.wm&&t.c===x.c))return null;
   const t=old?{...old,n:x.n,disclosure:x.disclosure,registration:x.registration}:{g,c:x.c,n:x.n,q:x.q,p:x.p,d:at,v:d.positions[g].value,wm:true,
     disclosure:x.disclosure,registration:x.registration};
   if(old&&M.latest(old).at<at){
     if(Math.abs(x.p/M.latest(old).p-1)>.08)return null;
     t.last={at,p:x.p};
   }
   const b=x.purchase;
   if(b&&b.q===t.q&&M.validDate(b.order)&&M.validDate(b.start)&&b.order<=b.start&&b.start<=t.d&&
      valid(b.principal)&&valid(b.price)&&Math.abs(t.q*b.price-b.principal)<=.02)t.purchase=b;
   return {t,old,g};
 }
 function fromSheet(db,raw,today=ledger().day()){
   const {deposits,products}=raw;
   if(!Array.isArray(deposits)||!Array.isArray(products)||deposits.length>94||products.length>96)
     throw Error('请核对理财表格范围');
   const m=ledger().replay(db),added=[],skips=[],kept=[];
   let data=db;
   for(const x of deposits){
     const t=deposit(x),a=m.accounts.find(a=>a.n===x.name);
     if(!validTerm(db,t)||a.b!==t.principal||deposits.filter(v=>v.name===x.name).length!==1){
       skips.push(x.name+' · 请核对存期、本金与预计利息');continue;
     }
     const old=db.termDeposits?.find(v=>v.name===x.name);
     if(old){kept.push(x.name+' · 已有定存，保留本机设置');continue}
     added.push({term:t});data=setTerm(data,t.name,t);
   }
   for(const x of products){
     const match=product(data,x,today);
     if(!match||products.filter(y=>y.n===x.n||y.c===x.c).length!==1){skips.push(x.n+' · 产品、份额或净值待核对');continue}
     const {old,t,g}=match;
     if(old&&old.n===t.n&&old.last===t.last&&old.disclosure===t.disclosure&&JSON.stringify(t.purchase)===JSON.stringify(old.purchase)){kept.push(t.n+' · 已有相同或更新记录');continue}
     added.push({t,before:m.positions[g].value});
     data={...data,securities:old?data.securities.map(y=>y===old?t:y):[...data.securities||[],t]};
   }
   if(raw.basis){
     const R=typeof module==='undefined'?Returns:require('./returns.js');
     const basis=R.readBasis(data,raw.basis,today);
     if(basis){
       added.push({basis});data={...data,returnBasis:basis};
       if(data.securities)data.securities=data.securities.map(t=>{
         const v=R.bankMarks(data,t).at(-1);
         if(!v?.at||!t.wm||data.manualMarks?.[t.g]||v.at<=M.latest(t).at||Math.abs(v.nav/M.latest(t).p-1)>.08)return t;
         return {...t,last:{at:v.at,p:v.nav,fromSheet:true}};
       });
     }
   }
   if(added.length)ledger().validate(data);
   return {snapshot:db,data,added,skips,kept};
 }
 return {span,validate,setTerm,daily,deposit,fromSheet};
})();
if(typeof module!=='undefined')module.exports=Wealth;
