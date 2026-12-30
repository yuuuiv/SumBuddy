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
         const v=R.bankMarks(data,t).filter(x=>x.at).sort((a,b)=>a.at.localeCompare(b.at)).at(-1);
         if(!v?.at||!t.wm||data.manualMarks?.[t.g]||v.at<=M.latest(t).at||Math.abs(v.nav/M.latest(t).p-1)>.08)return t;
         return {...t,last:{at:v.at,p:v.nav,fromSheet:true}};
       });
     }
   }
   if(added.length)ledger().validate(data);
   return {snapshot:db,data,added,skips,kept};
 }
 // Extract dated USD records only from a single holding or the product
 // breakdown of a selected day. Ignore the calendar, which uses other units.
 function bankPhoto(db,input,today=ledger().day()){
   const s=String(input).normalize('NFKC').toUpperCase().replace(/[\s,]/g,'').replace(/[−﹣–]/g,'-').replace(/。/g,'.');
   const detail=s.includes('产品明细')&&s.includes('日收益')&&s.includes('工银');
   const holding=s.includes('最新收益')&&s.includes('持有份额')&&s.includes('净值');
   if(!detail&&!holding)return null;
   const R=typeof module==='undefined'?Returns:require('./returns.js');
   const rows=[],all=(db.securities||[]).filter(t=>t.wm);
   function add(t,paid,payout,at,nav){
     if(!t||all.filter(a=>a.c===t.c).length!==1||db.positions[t.g].ccy!=='USD'||db.manualMarks?.[t.g]||
        rows.some(x=>x.c===t.c))throw Error('请核对产品代码、币种和原持仓');
     const first=t.purchase?.start||R.origin(db,t)?.start;
     if(!M.validDate(paid)||paid>today||first&&(at||paid)<first||at&&at>paid||
        !Number.isFinite(payout)||Math.abs(payout)>M.aum(t)*.08)throw Error('请核对银行收益日期和美元金额');
     if(at){
       const known=db.series?.[M.key(t)]?.find(x=>x[0]===at)?.[1];
       if(known!=null&&known!==nav||M.latest(t).at===at&&M.latest(t).p!==nav||
          Math.abs(nav/M.latest(t).p-1)>.08)throw Error('截图净值与已有报价不符，请核对');
     }
     rows.push({c:t.c,q:t.q,...(at?{at,nav}:{}),paid,payout});
   }
   const iso=(y,m,d)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
   if(detail){
     const parts=s.split('产品明细'),date=parts[1].match(/^(20\d{2})[-./](\d{1,2})[-./](\d{2})/);
     if(parts.length!==2||!date)throw Error('请选含完整产品明细日期的单日收益截图');
     const paid=iso(...date.slice(1));
     const text=parts[1].split('日收益').at(-1);
     const products=text.split('工银').slice(1);
     if(!products.length||products.length>20)throw Error('请选含产品代码和美元日收益的完整明细');
     for(const row of products){
       // Amount and code can wrap in either order, but must be on the same product.
       const codes=[...row.matchAll(/\(([A-Z0-9]{6,20})\)/g)];
       const values=[...row.matchAll(/([+-]?\d{1,9}\.\d{2})(?:美元|USD)/g)];
       if(codes.length!==1||values.length!==1||+values[0][1]&&!/^[+-]/.test(values[0][1]))
         throw Error('请核对每笔产品代码、美元日收益及正负号');
       const t=all.find(x=>x.c===codes[0][1]&&(x.icbc||x.disclosure));
       add(t,paid,+values[0][1]);
     }
   }else{
     const found=all.filter(t=>s.includes(t.c));
     if(!found.length)return null; // Keep the existing first-time ICBC import.
     const t=found[0],ic=!!(t.icbc||t.disclosure);
     const q=s.match(/持有份额(?:\(份\))?(\d{1,10}\.\d{2})(?!\d)/);
     const total=s.match(ic?/总金额\(美元\)(\d{1,10}\.\d\d)(?!\d)/:/参考市值(\d{1,10}\.\d\d)(?!\d)/);
     const price=s.match(/(?:最新)?净值\((\d{1,2})[./-](\d{1,2})\)(\d{1,3}\.\d{4,8})(?!\d)/);
     const stamp=s.match(ic?/业绩周期.{8,16}[-—](20\d\d)[.-](\d\d)[.-](\d\d)/:/(20\d\d)[/.-](\d\d)[/.-](\d\d)单位净值/);
     const gain=s.match(/最新收益\((\d{1,2})[-./](\d{1,2})\)/);
     if(found.length!==1||!q||+q[1]!==t.q||!price||!total||!stamp||!gain||
        !ic&&!s.includes('美元')||ledger().round(+price[3]*t.q)!==+total[1])
       throw Error('请选含完整日期、净值、份额和市值的美元持仓截图');
     const at=iso(...stamp.slice(1)),md=iso(stamp[1],gain[1],gain[2]);
     const paid=iso(+stamp[1]+(md<at?1:0),gain[1],gain[2]);
     const values=s.slice(gain.index+gain[0].length).split('持有份额')[0]
       .replace(/\(\d{1,2}[-./]\d{1,2}\)/g,'').match(/[+-]?\d{1,10}\.\d{2}/g);
     if(!M.validDate(at)||at!==iso(stamp[1],price[1],price[2])||R.span(at,paid)>62||
        !values||values.length<2||+values[0]&&!/^[+-]/.test(values[0]))
       throw Error('请核对净值日期、最新收益日期及正负号');
     add(t,paid,+values[0],at,+price[3]);
   }
   const changes=rows.filter(x=>{
     const t=all.find(t=>t.c===x.c),prior=R.latestIncome(db,t,x.paid);
     return !prior||prior.paid!==x.paid||prior.payout!==x.payout||x.at&&(!prior.at||prior.at!==x.at||prior.nav!==x.nav);
   });
   if(!changes.length)throw Error('已记录这次银行收益，无需重复导入');
   const prior=db.returnBasis||{interest:[],wallet:[],costs:[],closes:[]};
   const bankMarks=R.mergeBankMarks(db,changes,today);
   if(!changes.every(x=>bankMarks.some(y=>y.c===x.c&&y.q===x.q&&y.paid===x.paid&&y.payout===x.payout)))
     throw Error('请核对银行收益与持仓');
   const securities=db.securities.map(t=>{
     const x=changes.find(r=>r.c===t.c&&t.wm);
     return x?.at&&x.at>M.latest(t).at?{...t,last:{at:x.at,p:x.nav}}:t;
   });
   const data=ledger().validate({...db,securities,returnBasis:{...prior,bankMarks}});
   return {snapshot:db,data,added:changes,receipts:changes};
 }
 return {span,validate,setTerm,daily,deposit,fromSheet,bankPhoto};
})();
if(typeof module!=='undefined')module.exports=Wealth;
