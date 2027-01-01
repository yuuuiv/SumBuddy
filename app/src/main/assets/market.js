'use strict';
const Market=(()=>{
 const fx=['USD','HKD','JPY','KRW'];
 const rnd=(x,k=100)=>Math.round((x+1e-10)*k)/k;
 const fmt=ms=>new Date(ms+8*3600000).toISOString().replace('T',' ').slice(0,19);
 const key=t=>t.wm&&/^[A-Z0-9]{6,20}$/.test(t.c)?(t.disclosure||t.icbc?'ic':'wm')+t.c:/^\d{6}\.(SH|SZ)$/.test(t.c)?t.c.slice(-2).toLowerCase()+t.c.slice(0,6):/^\d{6}$/.test(t.c)?'jj'+t.c:/^[A-Z]{1,6}$/.test(t.c)?'us'+t.c:'';
 const latest=t=>t.last||{p:t.p,at:t.d};
 // v and positions.value remain the original snapshot, including after a full sale.
 const aum=t=>t.fills||t.wm||t.last?.p&&t.last.p!==t.p?rnd(latest(t).p*t.q):t.v;
 // Old books cache both buy columns. A verified sell observation wins even
 // before the next refresh. The original snapshot remains the accounting base.
 function activeFX(d,a){
   const c=a.ccy,s=d.sellQuotes?.[c];
   if(c==='CNY')return 1;
   if(validPrice(s?.rate)&&validAt(s.at)&&(!d.manualFX?.[c]||s.at.slice(0,10)>d.manualFX[c]))return s.rate;
   return d.manualFX?.[c]?d.priceFX[c]:d.rates[c];
 }
 function validPrice(x){return typeof x==='number'&&x>0&&x<=1e8&&Number.isFinite(x)}
 function validate(d){
  const sums={},seen=new Set();
  if((d.securities||[]).length>64)throw Error('持仓数量超限');
  for(const t of d.securities||[]){
   const p=d.positions?.[t.g],id=key(t);
   if(t.wm&&!/^[A-Z0-9]{6,20}$/.test(t.c))throw Error('理财代码无效');
   if(t.icbc!=null&&(!t.wm||t.icbc!==true))throw Error('理财机构无效');
   if(t.purchase){
     const b=t.purchase;
     if(!t.wm||!validAt(b.order)||!validAt(b.start)||b.order>b.start||b.start>t.d||b.q!==t.q||
       !validPrice(b.price)||!Number.isFinite(b.principal)||b.principal<=0||Math.abs(t.q*b.price-b.principal)>.02)
       throw Error('理财确认份额或成本不符');
   }
   if(t.disclosure&&(!t.wm||typeof t.disclosure!=='string'||!/^\d{22}$/.test(t.disclosure)||!/^Z\d{13}$/.test(t.registration)))throw Error('产品披露编号无效');
   if(t.last&&(!validPrice(t.last.p)||!validAt(t.last.at)||t.last.at<t.d))throw Error('保存的估值无效');
   if(seen.has(t.g+':'+id))throw Error('持仓代码重复');
   seen.add(t.g+':'+id);
   if(t.fills!=null)(typeof module==='undefined'?Trades:require('./trades.js')).validate(t);
   if(t.last?.close!=null&&!validPrice(t.last.close))throw Error('昨收价格无效');
   if(!id||!p||!Number.isInteger(t.g)||p.ccy!==(id.startsWith('us')||t.wm?'USD':'CNY')||!(validPrice(t.q)||t.q===0&&t.fills?.length)||!validPrice(t.p)||!Number.isFinite(t.v)||t.v<0||!validAt(t.d)||typeof t.n!=='string')throw Error('持仓或币种不匹配');
   sums[t.g]=(sums[t.g]||0)+t.v;
  }
  for(const [g,s] of Object.entries(sums))if(rnd(s)!==rnd(d.positions[g].value))throw Error('持仓与账户市值不符，请核对原快照');
  if(d.priceFX||d.priceCash){
   if(![...new Set([...d.accounts,...(d.positions||[])].map(x=>x.ccy))].every(c=>validPrice(d.priceFX?.[c])&&validPrice(d.priceCash?.[c]))||d.priceFX?.CNY!==1||d.priceCash?.CNY!==1)throw Error('汇率不完整');
  }
 }
 // Only recalculate a temporary copy. Imported amounts and trade-time rates remain intact.
 function value(m){
  validate(m);
  const groups={},rates={...m.rates};
  for(const c of fx)if(c in rates)rates[c]=activeFX(m,{ccy:c});
  for(const t of m.securities||[]){
   const v=aum(t);
   groups[t.g]=(groups[t.g]||0)+v;
  }
  let delta=0;
  for(const a of m.accounts)delta+=(a.debt?-1:1)*a.b*(activeFX(m,a)-m.rates[a.ccy]);
  for(const [idx,p] of (m.positions||[]).entries()){
   if(groups[idx]!=null)p.value=rnd(groups[idx]);
   if(m.manualMarks?.[idx])p.value=m.manualMarks[idx].value;
   if(groups[idx]==null&&!m.manualMarks?.[idx]&&rates[p.ccy]===m.rates[p.ccy])continue;
   const result=p.value*(rates[p.ccy]||m.rates[p.ccy]);
   delta+=result-p.cny;p.cny=result;
  }
  m.cash=rnd(m.cash+delta,1e8);
 }
 function validAt(s){
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d( \d\d:\d\d:\d\d)?$/.test(s))return false;
  const full=s.length===10?s+' 00:00:00':s,ms=Date.parse(full.replace(' ','T')+'+08:00');
  return Number.isFinite(ms)&&fmt(ms)===full;
 }
 const eastern=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 function marketNow(us,now){
  if(!us)return fmt(now);
  const parts=eastern.formatToParts(new Date(now));
  const v={};for(const part of parts)v[part.type]=part.value;
  return v.year+'-'+v.month+'-'+v.day+' '+v.hour+':'+v.minute+':'+v.second;
 }
 // Exchange dates, never the device date or a civil working-day calendar.
 // SSE/SZSE annual notices (inclusive MMDD ranges). Working weekends stay closed.
 const cnDays=new Map(),usDays=new Map();
 const isoDay=(year,md)=>year+'-'+md.slice(0,2)+'-'+md.slice(2);
 const festivals=['元旦','春节','清明节','劳动节','端午节','中秋节','国庆节'];
 for(const [year,schedule] of Object.entries({
   2023:'0101-0102 0121-0127 0405 0429-0503 0622-0624 0929-0930 1001-1006',
   2024:'0101 0209-0217 0404-0406 0501-0505 0610 0915-0917 1001-1007',
   2025:'0101 0128-0204 0404-0406 0501-0505 0531-0602 - 1001-1008',
   2026:'0101-0103 0215-0223 0404-0406 0501-0505 0619-0621 0925-0927 1001-1007',
   2027:'0101-0103 0205-0213 0403-0405 0501-0505 0609 0915 1001-1007'
 })){
   schedule.split(' ').forEach((range,i)=>{
     if(range==='-')return;
     const [first,last=first]=range.split('-');
     const name=year==='2025'&&i===6?'国庆中秋':festivals[i];
     for(let ms=Date.parse(isoDay(year,first)),end=Date.parse(isoDay(year,last));ms<=end;ms+=86400000)
       cnDays.set(new Date(ms).toISOString().slice(0,10),name);
   });
 }
 // NYSE cash equities. Dates already include observed holidays. In 2028
 // New Year's Day falls on Saturday without a substitute trading day.
 const holidays=['元旦','马丁·路德·金纪念日','总统日','耶稣受难日','阵亡将士纪念日','六月节','独立日','劳工节','感恩节','圣诞节'];
 for(const [year,schedule] of Object.entries({
   2023:'0102 0116 0220 0407 0529 0619 0704 0904 1123 1225',
   2024:'0101 0115 0219 0329 0527 0619 0704 0902 1128 1225',
   2025:'0101 0120 0217 0418 0526 0619 0704 0901 1127 1225',
   2026:'0101 0119 0216 0403 0525 0619 0703 0907 1126 1225',
   2027:'0101 0118 0215 0326 0531 0618 0705 0906 1125 1224',
   2028:'- 0117 0221 0414 0529 0619 0704 0904 1123 1225',
   2029:'0101 0115 0219 0330 0528 0619 0704 0903 1122 1225'
 }))schedule.split(' ').forEach((md,i)=>{if(md!=='-')usDays.set(isoDay(year,md),holidays[i])});
 usDays.set('2025-01-09','全国哀悼日');
 const early=new Set([
   '2023-07-03','2023-11-24','2024-07-03','2024-11-29','2024-12-24',
   '2025-07-03','2025-11-28','2025-12-24','2026-11-27','2026-12-24','2027-11-26',
   '2028-07-03','2028-11-24','2029-07-03','2029-11-23','2029-12-24'
 ]);
 function closure(us,day){
   const name=(us?usDays:cnDays).get(day);
   if(name)return name+'休市';
   return [0,6].includes(new Date(day).getUTCDay())?'周末休市':'';
 }
 const closeTime=(us,day)=>us?(early.has(day)?'13:00:00':'16:00:00'):'15:00:00';
 function nextSession(us,day){
   let ms=Date.parse(day);
   for(let i=0;i<16;i++){
     const next=new Date(ms+=86400000).toISOString().slice(0,10);
     if(next<'2023-01-01'||next>(us?'2029-12-31':'2027-12-31'))return '';
     if(!closure(us,next))return next;
   }
   return '';
 }
 function usSession(now=Date.now()){
  const at=marketNow(true,now),day=at.slice(0,10);
  return !closure(true,day)&&at.slice(11)>='09:30:00'&&at.slice(11)<closeTime(true,day)?day:'';
 }
 // Only public symbols and disclosure references cross the price bridge.
 function request(d){
  const v=(d.securities||[]).filter(t=>!d.manualMarks?.[t.g]&&(t.q||t.fills?.at(-1)?.date===marketNow(key(t).startsWith('us'),Date.now()).slice(0,10)));
  const symbols=[...new Set(v.filter(t=>!t.disclosure&&!t.icbc).map(key))].join(',');
  const disclosures=[...new Set(v.filter(t=>t.disclosure).map(t=>key(t)+'_'+t.disclosure+'_'+t.registration))].join(',');
  const currencies=fx.filter(c=>d.accounts.some(x=>x.ccy===c)||d.positions?.some(x=>x.ccy===c));
  return {symbols,disclosures,currencies};
 }
 const provider=t=>t.disclosure||t.icbc?'工银理财':t.wm?'中银理财':key(t).startsWith('jj')?'腾讯基金净值':key(t).startsWith('us')?(t.last?.east?'东方财富 · 美东':'腾讯行情 · 美东'):'腾讯行情 · 北京';
 // Older imports stored a short security label alongside the full bank product.
 function name(t,p){
  if(!t.wm)return t.n;
  const brand=provider(t),full=String(p?.product||'');
  if(full.startsWith(brand)&&full.includes(t.n))return full;
  return t.n.startsWith(brand)?t.n:brand+'·'+t.n;
 }
 const unitPrice=(t,p)=>t.wm?p.toFixed(6):Number(p).toLocaleString('en-US',{maximumFractionDigits:9});
 function inspect(d,raw,now=Date.now(),usOnly=false){
  const east=new Map(),data=new Map(),states={},patch={};let num=0,failed=0;
  const status=(k,msg,closed='')=>{states[k]=msg;if(!msg)num++;else if(msg!=='暂无更新'&&msg!==closed)failed++};
  for(const line of String(raw).slice(0,12000).trim().split('\n')){
   const [id,val,second,at,sell,rest]=line.trim().split('|');
   if(sell==='east'&&rest===undefined&&/^us[A-Z]{1,6}$/.test(id)&&validAt(at)&&at.length===19&&
      at<=marketNow(true,now+300000)&&validPrice(+val)&&validPrice(+second)&&Math.abs(val/second-1)<=.30){
     east.set(id,{p:+val,second:+second,at,east:true});continue;
   }
   if(rest!==undefined||sell!==undefined&&!fx.includes(id)||!validAt(at)||!validPrice(+val)||!validPrice(+second)&&second!=='0')continue;
   data.set(id,data.has(id)?null:{p:+val,second:+second,at,sell:+sell});
  }
  for(const [id,q] of east)if(!data.get(id)||data.get(id).at<=q.at)data.set(id,q);
  const {currencies}=request(d);
  for(const c of usOnly?[]:currencies){
   const q=data.get(c),date=d.rateDates?.[c],stamp=d.quoteAt?.[c]||d.fxAt;
   const old=stamp&&(!date||stamp.slice(0,10)>=date)?stamp:(date||d.fxDate)+' 00:00:00';
   let state='';
   if(!q||!q.second)state='未取到牌价';
   else if(q.at.length!==19||q.at>fmt(now+300000))state='发布时间异常';
   else if(!asSell(q,now))state='缺有效现汇卖出价';
   else if(q.at<old||q.at===old&&d.sellQuotes?.[c]?.at===q.at&&d.priceFX?.[c]===d.sellQuotes[c].rate)state='暂无更新';
   else if(Math.abs(q.sell/100/activeFX(d,{ccy:c})-1)>.2)state='牌价波动待核实';
   else {
    const sale=asSell(q,now);
    patch.sellQuotes??={...d.sellQuotes};patch.sellQuotes[c]=sale;
    if(d.manualFX?.[c]){patch.manualFX??={...d.manualFX};delete patch.manualFX[c]}
    if(!patch.priceFX){
     patch.priceFX={...d.rates,...d.priceFX};patch.priceCash={...d.rates,...d.priceCash};
     patch.rateDates={...d.rateDates};patch.quoteAt={...d.quoteAt};
    }
    patch.priceFX[c]=patch.priceCash[c]=sale.rate;
    patch.rateDates[c]=q.at.slice(0,10);patch.quoteAt[c]=q.at;
   }
   status(c,state);
  }
  if(d.securities?.length)patch.securities=d.securities.map(t=>{
   if(usOnly&&!key(t).startsWith("us")||d.manualMarks?.[t.g]||t.icbc&&!t.disclosure)return t;
   const id=key(t),q=data.get(id),us=id.startsWith('us'),fund=id.startsWith('jj')||!!t.wm;
   const prev=latest(t),k=t.g+':'+id;
   // Upgrade a cached tick in place after the market closes, without repricing it.
   const fillClose=!fund&&q&&q.at===prev.at&&q.p===prev.p&&prev.feed&&!prev.close;
   if(!t.q&&!q)return t;
   const closed=fund?'':closure(us,marketNow(us,now).slice(0,10));
   const day=q?.at.slice(0,10),time=q?.at.slice(11);
   let state='';
   if(!q)state=closed||'未取到报价';
   else if(q.at>marketNow(us,now+300000)||fund!==(q.at.length===10))state='报价时间异常';
   else if(!fund&&closure(us,day))state=closed||'交易时段待核实';
   else if(q.at===prev.at&&q.p!==prev.p)state='同一时点报价不同';
   else if(q.at<prev.at||q.at===prev.at&&!fillClose||(!t.last&&day===t.d&&!t.track))state=closed||'暂无更新';
   else if(!fund&&(!validPrice(q.second)||Math.abs(q.p/q.second-1)>.3))state='昨收待核实';
   else if(Math.abs(q.p/prev.p-1)>(fund ? .08 : .30))state='波动待核实';
   else if(!fund&&(us?(time<'09:30:00'||time>(early.has(day)?'13:15:00':'16:15:00')):
     (time<'09:25:00'||time>'17:59:59')))state='交易时段待核实';
   status(k,state,closed);
   return state?t:{...t,last:{p:q.p,at:q.at,feed:true,...(q.east?{east:true}:{}),...(fund?{}:{close:q.second})}};
  });
  return {patch,states,num,failed,total:Object.keys(states).length,seen:fmt(now)};
 }
 function compatible(a,b){
  return !!(a&&!a.demo&&b?.priceSetup&&!a.securities?.length&&b.securities?.length&&a.asof===b.asof&&a.cash===b.cash&&
    ['rates','accounts','positions','history','friends','orders'].every(k=>JSON.stringify(a[k])===JSON.stringify(b[k])));
 }
 function attach(a,b){
  if(!compatible(a,b))throw Error('持仓与原始账本不匹配，已停止');
  return {...a,securities:b.securities,fxAt:b.fxAt,noteAccounts:b.noteAccounts};
 }
 function mark(d,t,v,date,today){
  const prev=latest(t);
  if(!/^\d{1,8}(\.\d{1,8})?$/.test(String(v))||!validPrice(+v))throw Error('请填入单价或份额净值，最多 8 位小数');
  if(!validAt(date)||date.length!==10||date>today||date<prev.at.slice(0,10))throw Error('请填写估值日期，不早于上次且不晚于今天');
  if(+v===prev.p&&date===prev.at)throw Error('净值与日期均未变化，已保留原值');
  if(t.wm&&Math.abs(+v/prev.p-1)>.08)throw Error('净值变化超过 8%，请先核对份额及产品代码');
  const next={...t,last:{p:+v,at:date}};
  return {date,p:+v,value:aum(next),updated:d.securities.map(x=>x===t?next:x)};
 }
 function photo(d,input,today){
  const s=String(input).normalize('NFKC').replace(/[\s,，]/g,'').replace(/[。．]/g,'.').toUpperCase();
  if(!/持有份额|持仓详情|工银理财/.test(s))return null;
  const found=(d.securities||[]).filter(t=>t.wm&&s.includes(t.c));
  const units=s.match(/持有份额(?:\(份\))?(\d{1,8}\.\d{2})(?!\d)/);
  const match=s.match(/最新净值\((\d{1,2})[.-](\d{1,2})\)(\d{1,3}\.\d{6})(?!\d)/);
  if(!match||!units||+units[1]<=0||+match[3]<=0||found.length>1)throw Error('请提供单只产品的完整持仓详情，含持有份额和净值');
  const md=match[1].padStart(2,'0')+'-'+match[2].padStart(2,'0');
  const stamp=s.match(/业绩周期.{8,16}[-–—](20\d\d)[.-](\d\d)[.-](\d\d)/);
  if(!stamp||stamp[2]+'-'+stamp[3]!==md)throw Error('未识别出完整净值日期，请手动核对');
  const date=stamp[1]+'-'+md;
  if(!validAt(date)||date>today)throw Error('请核对净值日期');
  const total=s.match(/总金额\(美元\)(\d{1,10}\.\d\d)(?!\d)/);
  if(!total||+total[1]!==rnd(+units[1]*+match[3]))throw Error('份额乘净值与截图总额不符，请手动核对');
  if(!found.length){
    // A balance-only legacy position can gain a breakdown, never a second balance.
    const codes=s.match(/\d{2}[A-Z]{2}\d{4}(?!\d)/g)||[],c=codes[0];
    const clean=v=>v.toUpperCase().replace(/[\s·•.]/g,'');
    const title=clean(s.split('总金额')[0].replace(c,''));
    const matches=(d.positions||[]).flatMap((p,g)=>p.ccy==='USD'&&p.bank==='中国工商银行'&&/^工银理财.+/.test(p.product)&&
       title.includes(clean(p.product))&&!d.manualMarks?.[g]&&!d.securities?.some(t=>t.g===g)?[g]:[]);
    if(matches.length!==1||codes.length!==1)throw Error('无法唯一匹配已有工银理财，请核对产品名和代码');
    const g=matches[0],p=d.positions[g];
    return {g,initial:{g,c,n:p.product,q:+units[1],p:+match[3],d:date,v:p.value,wm:true,icbc:true}};
  }
  const t=found[0],g=t.g;
  if(t.q!==+units[1])throw Error('持有份额与记录不符，请核对银行持仓');
  if(latest(t).p===+match[3]&&latest(t).at===date)throw Error('已记录 '+date+' 的净值 '+match[3]+'，无需重复导入');
  return {g,preview:mark(d,t,match[3],date,today)};
 }
 function fresh(at,now){
   return validAt(at)&&at.length===19&&at<=fmt(now+300000)&&at>=fmt(now-7*86400000);
 }
 function asSell({p,second,sell,at},now){
   if(!fresh(at,now)||![p,second,sell].every(validPrice)||sell<p||sell>p*1.2)return null;
   return {rate:rnd(sell/100,1e9),at};
 }
 function selling(d,c,now=Date.now()){
   const q=d.sellQuotes?.[c];
   return q&&validPrice(q.rate)&&fresh(q.at,now)&&q.at.slice(0,10)===fmt(now).slice(0,10)?q:null;
 }
 function sample(d,c,date){
   const point=d.series?.['fx'+c]?.find(r=>r[0]===date);
   return point&&validPrice(point[1])?{at:date+' 23:00:00',rate:point[1],sample:true}:null;
 }
 // Missing sell prices (including older four-field responses) are not quotes for a transaction.
 function quote(raw,c,now=Date.now()){
   const lines=String(raw).trim().split('\n').map(x=>x.trim().split('|')).filter(row=>row[0]===c);
   if(!fx.includes(c)||lines.length!==1||lines[0].length!==5)return null;
   const [,spot,cash,at,sell]=lines[0];
   return asSell({p:+spot,second:+cash,at,sell:+sell},now);
 }
 return {closure,closeTime,nextSession,usSession,marketNow,sample,selling,quote,inspect,request,provider,name,unitPrice,validDate:s=>typeof s==="string"&&s.length===10&&validAt(s),key,aum,latest,mark,photo,activeFX,value,attach,compatible,fx,fmt,validate};
})();
if(typeof module!=='undefined')module.exports=Market;

