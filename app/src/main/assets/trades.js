'use strict';
// A fill changes units, never the opening balance or a cash ledger entry.
// Keep the execution price separate from the valuation feed.
const Trades=(()=>{
 const M=typeof module==='undefined'?Market:require('./market.js');
 const ledger=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const decimal=String.raw`(?:\d{1,3}(?:,\d{3})+|\d{1,8})(?:\.\d{1,8})?`;
 const num=s=>Number(String(s).replace(/,/g,''));
 const valid=x=>Number.isFinite(x)&&x>0&&x<=1e8;
 const scaled=x=>Math.round(x*1e8);
 function units(before,side,q){
   const v=scaled(before)+(side==='买入'?1:-1)*scaled(q);
   check(Number.isSafeInteger(v)&&v>=0&&v<=1e16,'卖出超过持仓，或股数超过可记录范围');
   return v/1e8;
 }
 const stock=t=>!t.wm&&/^(us|sh|sz)/.test(M.key(t));
 const broker=s=>/众安|眾安|ZA\s*BANK/i.test(s)?'众安':/汇丰|滙豐|匯豐|HSBC/i.test(s)?'汇丰':/东方财富|東方財富/.test(s)?'东方财富':'';
 function symbol(raw){
   const s=raw.toUpperCase().replace(/^(SH|SZ)(\d{6})$/,'$2.$1');
   if(/^[036]\d{5}$/.test(s))return s+(s[0]==='6'?'.SH':'.SZ');
   return s;
 }
 function clean(s){
   return String(s).slice(0,20000).normalize('NFKC').toUpperCase()
    .replace(/買/g,'买').replace(/賣/g,'卖').replace(/證/g,'证').replace(/價/g,'价').replace(/詳/g,'详')
    .replace(/數/g,'数').replace(/單/g,'单').replace(/幣/g,'币').replace(/號/g,'号').replace(/額/g,'额')
    .replace(/兌/g,'兑').replace(/細/g,'细').replace(/戶/g,'户').replace(/碼/g,'码').replace(/進/g,'进').replace(/[。．](?=\d)/g,'.')
    .replace(/[‐‑‒–—−]/g,'-').replace(/\s/g,'')
    // A leading zero before the comma cannot be a thousands group.
    .replace(/(^|[^\d.,])0,(\d{1,8})(?=股[@﹫])/g,'$10.$2');
 }
 function one(s,re,what){
   const hits=[...s.matchAll(re)];
   check(hits.length<=1,'识别到多笔或重复的'+what+'，请裁剪为单笔成交');
   return hits[0];
 }
 // Use column positions only for an unambiguous single row with intact separators.
 // A collapsed grid is never parsed by picking the first two numbers.
 function table(raw){
   const lines=String(raw).slice(0,20000).trim().split(/\r?\n/).map(line=>line.trim().split(/[\s|｜]+/).map(clean));
   const headers=lines.filter(line=>line.some(v=>/^(证券|股票)代码$/.test(v))&&line.some(v=>/^成交(股数|数量)$/.test(v)));
   if(!headers.length)return '';
   check(headers.length===1,'请只保留单笔交割单');
   const header=headers[0],rows=lines.slice(lines.indexOf(header)+1).filter(line=>line.some(v=>/买入|买进|卖出/.test(v)));
   check(rows.length===1&&rows[0].length===header.length,'交割单列数或笔数不符，请选单笔成交详情');
   const row=rows[0];
   return header.map((key,i)=>key+':'+row[i]).join('，');
 }
 function parse(raw,today){
   const s=clean(raw);
   if(!/股票(?:买入|买进|卖出)|交割单|成交股数|(?:证券|股票|股份)代码.*(?:成交|买入|卖出)|(?:成交详情|成交明细|买入|买进|卖出).*股[@﹫]|委托(?:买入|卖出)|持仓盈亏.*当日盈亏/.test(s))return null;
   check(!/未成交|待成交|已撤|撤单|已取消|委托失败|尚未成交|等待成交|已拒绝|部分成交/.test(s),'请选已完成的单笔成交，未成交和部分成交的委托不能直接入账');
   const buy=/买入|买进/.test(s),sell=/卖出/.test(s);
   check(buy!==sell,'请截取单笔买入或卖出成交，持仓总览不会改动股数');
   const side=buy?'买入':'卖出',bank=broker(s);
   const fields=table(raw)||s;
   const date=one(fields,/(?:成交日期|成交时间|交易日期|交易时间):?(\d{4})[年.\/-]?(\d{2})[月.\/-]?(\d{2})/g,'日期');
   const ref=one(fields,/(?:成交编号|成交单号|成交序号|成交号码|成交号):?([A-Z0-9-]{4,48})/g,'成交编号');
   const unit='(USD|CNY|RMB|美元|人民币|US\\$|\\$|¥|元)';
   const body=s.split(/成交(?:详情|明细):?/).pop();
   check((s.match(/成交(?:详情|明细)/g)||[]).length<=1,'请按单笔成交截图');
   const detail=one(body,new RegExp('([A-Z]{1,6}|\\d{6}(?:\\.(?:SH|SZ))?)(?:\\(([^()]{1,28})\\))?[-:]?('+decimal+')股[@﹫]'+unit+'('+decimal+')(?![\\d.,])','g'),'成交');
   let c,n='',q,price,ccy;
   if(detail){
     check((s.match(/股[@﹫]/g)||[]).length===1,'请按单笔成交截图');
     [,c,n='',q,ccy,price]=detail;
   }else{
     const code=one(fields,/(?:股票代码|证券代码|股份代码):?((?:SH|SZ)?\d{6}(?:\.(?:SH|SZ))?|[A-Z]{1,6})(?![A-Z0-9])/g,'证券代码');
     const count=one(fields,new RegExp('成交(?:股数|数量|量)[:]?('+decimal+')(?![\\d.,])','g'),'成交股数');
     const px=one(fields,new RegExp('成交(?:单价|均价|价格|价)[:]?'+unit+'?('+decimal+')(?![\\d.,])','g'),'成交单价');
     check(code&&count&&px,'未读全证券代码、成交股数和成交价，请选单笔成交详情或手动补录');
     c=code[1];q=count[1];price=px[2];ccy=px[1]||fields.match(/币种:?(USD|美元|CNY|RMB|人民币)/)?.[1];
     n=fields.match(/(?:股票|证券)名称:?([\u4e00-\u9fa5]{1,10}?)(?=，|成交|买入|卖出|交易|证券|股票|业务)/)?.[1]||'';
   }
   c=symbol(c);
   check(!/港币|HKD|HK\$|港元/.test(s)&&(!ccy?/^\d{6}\./.test(c):/^(USD|美元|US\$|\$)$/.test(ccy)===/^[A-Z]+$/.test(c)),'请核对证券代码与成交币种');
   const order=s.match(new RegExp('(?:委托金额|委托详情)[^@]{0,90}?USD('+decimal+')(?=成交详情|成交明细)'));
   const amount=order?num(order[1]):undefined,notional=num(q)*num(price);
   const mismatch=amount!=null&&Math.abs(amount-notional)>Math.max(0.02,notional*.1);
   return {c,n,bank,side,q:num(q),price:num(price),date:date?date.slice(1).join('-'):today,
     inferred:!date,ref:ref?.[1]||'',order:mismatch?undefined:amount,mismatch};
 }
 function groups(db,c,bank=''){
   const currency=/^[A-Z]{1,6}$/.test(c)?'USD':'CNY';
   return (db.positions||[]).flatMap((p,g)=>{
     if(p.ccy!==currency||db.manualMarks?.[g]||bank&&broker(p.bank+p.product)!==bank)return [];
     const stocks=(db.securities||[]).filter(t=>t.g===g&&stock(t));
     return stocks.length?[{g,label:p.bank+' · '+p.product,t:stocks.find(t=>t.c===c)}]:[];
   });
 }
 const same=(x,f)=>x.side===f.side&&x.q===f.q&&x.price===f.price;
 function validate(t){
   if(t.fills==null)return;
   check(stock(t)&&Array.isArray(t.fills)&&t.fills.length&&t.fills.length<=5000,'成交记录无效');
   let balance=t.fills[0].before,last='';
   const ids=new Set();
   for(const f of t.fills){
     check(Number.isFinite(balance)&&balance>=0&&balance===f.before&&['买入','卖出'].includes(f.side)&&
       valid(f.price)&&valid(f.q)&&M.validDate(f.date)&&f.date>=last&&typeof f.ref==='string'&&
       /^[A-Za-z0-9_-]{0,48}$/.test(f.ref)&&(!f.ref||!ids.has(f.ref)),'请检查成交记录和股数');
     if(f.ref)ids.add(f.ref);
     balance=units(balance,f.side,f.q);last=f.date;
   }
   check(t.q===balance,'成交记录和当前股数不一致');
 }
 function prepare(db,x,today=ledger().day()){
   const L=ledger(),c=symbol(String(x.c).trim());
   check(/^(?:[A-Z]{1,6}|\d{6}\.(SH|SZ))$/.test(c),'请填写美股代码或沪深证券代码');
   const {side,date}=x;
   check(['买入','卖出'].includes(side)&&M.validDate(date)&&date<=today,'请确认买卖方向和成交日期');
   check(/^\d{1,8}(\.\d{1,8})?$/.test(String(x.q))&&valid(+x.q)&&(/^[A-Z]+$/.test(c)||Number.isInteger(+x.q)),'请核对成交股数，A 股需填整数，美股最多 8 位小数');
   check(/^\d{1,8}(\.\d{1,8})?$/.test(String(x.price))&&valid(+x.price),'请核对成交单价，最多 8 位小数');
   const match=groups(db,c,x.bank).find(o=>o.g===x.g);
   check(match,'请选择证券所属的持仓账户');
   const {t,g}=match,ref=String(x.ref||'').trim().toUpperCase();
   check(/^[A-Z0-9_-]{0,48}$/.test(ref),'请核对成交编号');
   check(t||side==='买入','该持仓账户没有这只股票，不能卖出');
   const before=t?.q||0,q=+x.q,price=+x.price,fills=t?.fills||[],f={before,date,side,q,price,ref};
   check(date>=(fills.at(-1)?.date||t?.d.slice(0,10)||db.asof),'日期早于持仓基准或上一笔成交，请核对');
   const after=units(before,side,q);
   check(!fills.some(y=>ref&&ref===y.ref||same(y,f)&&(!ref||!y.ref&&y.date===date)),
     '已有相同成交，请勿重复入账。确为另一笔时请核对并填写独立成交编号');
   if(x.expected!=null)check(after===x.expected&&x.before===before,'手机股数与表格起点不符，已停止补录');
   const n=t?.n||String(x.n||c).trim().slice(0,32)||c;
   const base=t||{g,c,n,q:0,p:price,d:date,v:0,track:true};
   const updated={...base,q:after,fills:[...fills,f]};
   const securities=t?db.securities.map(y=>y===t?updated:y):[...db.securities,updated];
   const data=L.validate({...db,securities});
   return {data,base,updated,f,after,label:match.label,ccy:db.positions[g].ccy};
 }
 function undo(db,i){
   const t=db.securities[i],f=t?.fills?.at(-1);
   check(f&&!db.manualMarks?.[t.g],'没有可撤销的成交');
   const updated={...t,q:f.before,fills:t.fills.slice(0,-1)};
   if(!updated.fills.length)delete updated.fills;
   const securities=db.securities.flatMap((v,j)=>i!==j?v:!updated.q&&!updated.fills?[]:updated);
   return ledger().validate({...db,securities});
 }
 // Optional, read-only backfill. Never replace a local position from a bare
 // quantity. Require a dated fill note and agreement on both endpoints.
 function fromSheet(db,rows,today=ledger().day()){
   check(Array.isArray(rows)&&rows.length<=96,'表格持仓范围无效');
   const pending=[];
   let header='',skipped=0;
   for(const row of rows){
     const [code,name,count]=row.values||[],c=code?.effectiveValue?.stringValue||'';
     if(!name?.effectiveValue){if(c)header=c;continue}
     const note=count?.note||'';
     if(!/原有.*股.*合计.*股/.test(note))continue;
     const f=note.match(/^(\d{4}-\d\d-\d\d)[^\n·]{0,48}·\s*([A-Z]{1,6}|\d{6}\.(?:SH|SZ))\s*(买入|卖出)\s*([\d.]+)\s*股\s*@\s*(USD|CNY)\s*([\d.]+)。(?:委托[^。\n]*。)?原有\s*([\d.]+)\s*股，合计\s*([\d.]+)\s*股。/);
     if(!f||f[2]!==c||+f[8]!==count.effectiveValue?.numberValue){skipped++;continue}
     const bank=broker(header),matches=groups(db,c,bank).filter(o=>o.t);
     if(!bank||matches.length!==1||broker(note)&&broker(note)!==bank||db.positions[matches[0].g].ccy!==f[5]){skipped++;continue}
     const {t,g}=matches[0];
     if(t.q===+f[8])continue;
     const input={date:f[1],bank,c,g,n:t.n,side:f[3],q:f[4],price:f[6],before:+f[7],expected:+f[8],ref:''};
     try{prepare(db,input,today);pending.push(input)}catch{skipped++}
   }
   return {pending,skipped};
 }
 return {parse,prepare,undo,groups,stock,broker,validate,symbol,fromSheet};
})();
if(typeof module!=='undefined')module.exports=Trades;
