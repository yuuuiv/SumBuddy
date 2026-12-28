'use strict';
const Market=(()=>{
 const fx=['USD','HKD','JPY','KRW'];
 const rnd=(x,k=100)=>Math.round((x+1e-10)*k)/k;
 const fmt=ms=>new Date(ms+8*3600000).toISOString().replace('T',' ').slice(0,19);
 const key=t=>t.wm&&/^[A-Z0-9]{6,20}$/.test(t.c)?(t.disclosure?'ic':'wm')+t.c:/^\d{6}\.(SH|SZ)$/.test(t.c)?t.c.slice(-2).toLowerCase()+t.c.slice(0,6):/^\d{6}$/.test(t.c)?'jj'+t.c:/^[A-Z]{1,6}$/.test(t.c)?'us'+t.c:'';
 const latest=t=>t.last||{p:t.p,at:t.d};
 const aum=t=>t.wm||t.last?.p&&t.last.p!==t.p?rnd(latest(t).p*t.q):t.v;
 const activeFX=(d,a)=>((d.noteAccounts||[]).includes(a.n)?d.priceCash:d.priceFX)?.[a.ccy]||d.rates[a.ccy];
 function validPrice(x){return typeof x==='number'&&x>0&&x<=1e8&&Number.isFinite(x)}
 function validate(d){
  const sums={},seen=new Set();
  if((d.securities||[]).length>64)throw Error('持仓数量超限');
  for(const t of d.securities||[]){
   const p=d.positions?.[t.g],id=key(t);
   if(t.disclosure&&(!t.wm||!/^\d{22}$/.test(t.disclosure)||!/^Z\d{13}$/.test(t.registration)))throw Error('产品披露编号无效');
   if(t.last&&(!validPrice(t.last.p)||!validAt(t.last.at)||t.last.at<t.d))throw Error('保存的估值无效');
   if(seen.has(t.g+':'+id))throw Error('持仓代码重复');
   seen.add(t.g+':'+id);
   if(!id||!p||!Number.isInteger(t.g)||p.ccy!==(id.startsWith('us')||t.wm?'USD':'CNY')||!validPrice(t.q)||!validPrice(t.p)||!Number.isFinite(t.v)||t.v<0||!validAt(t.d)||typeof t.n!=='string')throw Error('持仓或币种不匹配');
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
  const groups={},rates=m.priceFX||m.rates;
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
  const s=String(input).normalize('NFKC').replace(/[\s,，]/g,'').replace(/[。．]/g,'.');
  if(!/持有份额|持仓详情|工银理财/.test(s))return null;
  const found=(d.securities||[]).filter(t=>t.wm&&s.includes(t.c));
  if(found.length!==1)throw Error('无法确认理财份额代码，请到估值与汇率页核对');
  const t=found[0],g=t.g;
  const match=s.match(/最新净值\((\d{1,2})[.-](\d{1,2})\)(\d{1,3}\.\d{6})(?!\d)/);
  if(!match||!s.includes(t.q.toFixed(2)))throw Error('净值或持有份额与记录不符，请核对银行持仓');
  const md=match[1].padStart(2,'0')+'-'+match[2].padStart(2,'0');
  const stamp=s.match(/业绩周期.{8,16}[-–—](20\d\d)[.-](\d\d)[.-](\d\d)/);
  if(!stamp||stamp[2]+'-'+stamp[3]!==md)throw Error('未识别出完整净值日期，请手动核对');
  const date=stamp[1]+'-'+md;
  const total=s.match(/总金额\(美元\)(\d{1,10}\.\d\d)(?!\d)/);
  if(!total||+total[1]!==rnd(t.q*+match[3]))throw Error('份额乘净值与截图总额不符，请手动核对');
  return {g,preview:mark(d,t,match[3],date,today)};
 }
 return {validDate:s=>typeof s==="string"&&s.length===10&&validAt(s),key,aum,latest,mark,photo,activeFX,value,attach,compatible,fx,fmt,validate};
})();
if(typeof module!=='undefined')module.exports=Market;

