'use strict';
const Pricing=(()=>{
 const interval=15*60000,retry=2*60000;
 let pendingFx=null;
 let past=null,historyNote='',retryAt=0;
 function historySpec(onlyFx){
   const {symbols,disclosures,currencies}=Market.request(db);
   const keys=[...(onlyFx?[]:symbols.split(',').filter(Boolean)),...currencies.map(c=>'fx'+c)];
   // Each disclosure page may list several share classes. Request the archive
   // for the specific classes in this book, independently of live quotes.
   const pages=onlyFx?'':disclosures;
   return {symbols:keys.join(','),pages,id:keys.join(',')+'|'+pages,
     expected:keys.length+(pages?pages.split(',').length:0)};
 }
 function historyRequest(manual=false){
   const onlyFx=page!=='valuation';
   if(!safe()||!enabled()||!App.priceHistory||past||!manual&&db.autoPrices===false)return;
   const task=historySpec(onlyFx),now=Date.now(),day=L.day(),at=Market.fmt(now);
   if(!task.expected)return;
   const end=at.slice(11,13)>='23'?day:L.day(-1);
   const missing=Market.request(db).currencies.some(c=>!db.series?.['fx'+c]?.some(x=>x[0]===end));
   const due=now-(db.historyChecked||0)>=interval;
   if(!manual&&(now<(onlyFx?fxRetryAt:retryAt)||onlyFx&&!missing||!missing&&!due&&db.seriesStamp===day&&db.seriesSymbols===task.id))return;
   if(onlyFx)fxRetryAt=now+retry;else retryAt=now+retry;
   try{
     past={...task,onlyFx,asof:db.asof};
     const age=Returns.span(Returns.calendarStart(db),day);
     const size=Math.min(300,Math.max(50,Math.ceil((age+17)/50)*50));
     if(!App.priceHistory(task.symbols,task.pages,size))throw Error();
     historyNote='正在补历史行情';
   }catch(_){past=null;historyNote='历史行情暂不可用'}
   const n=$('#pastStatus');if(n)n.textContent=historyNote;
 }
 function historyDone(){
   const task=past;
   if(task?.raw==null||active||waiting||!safe())return;
   past=null;
   if(!enabled()||task.asof!==db.asof||historySpec(task.onlyFx).id!==task.id){retryAt=0;return}
   try{
     const {data,count}=Returns.merge(db,task.raw),expected=task.expected;
     if(count)persist(task.onlyFx?data:{...data,seriesStamp:count===expected?L.day():null,seriesSymbols:task.id,historyChecked:Date.now()});
     historyNote=task.onlyFx?'':count?'历史行情 '+count+'/'+expected+' 项 · 再查':'未取到历史行情 · 重试';
   }catch(_){historyNote='未能保存历史行情'}
   if(task.onlyFx&&page==='valuation')retryAt=0;
   updateView();
 }
 let usDue=0,until=0,active=null,waiting=null,report=null,message='',basis=null;
 const enabled=()=>!!db&&!db.demo&&SheetUI.enabled()&&typeof App.quotes==='function';
 const hasData=()=>{const q=Market.request(db);return !!(q.symbols||q.disclosures||q.currencies.length)};
 let fxRetryAt=0;
 const safe=()=>!document.hidden&&['home','quotes','assets','portfolio','valuation','worth'].includes(page)&&!working;
 function updateView(){
  if(page==='home'||page==='friends'){
   Dashboard.refreshHome();
  }else if(['quotes','assets','portfolio','valuation','worth'].includes(page)){
   const opened=Array.from(view.querySelectorAll('details'),el=>el.open);
   goto(page,false);
   view.querySelectorAll('details').forEach((el,i)=>{if(opened[i])el.open=true});
  }
 }
 function reset(){
  if(active)active.ignored=true;
  past=null;historyNote='';retryAt=fxRetryAt=0;
  waiting=null;pendingFx=null;usDue=0;basis=null;until=0;report=null;message='';
 }
 function check(manual=false){
  if(!safe()||!db)return;
  Dashboard.rollover();
  if(!enabled())return;
  historyDone();
  const now=Date.now();
  if(waiting){
   const {snapshot,raw,started,usOnly}=waiting;
   waiting=null;
   if(snapshot===db&&now-started<retry){
    try{
     const lines=raw.split('\n'),prices=lines.filter(x=>!x.startsWith('#')).join('\n');
     const archive=lines.filter(x=>x.startsWith('#')).map(x=>x.slice(1)).join('\n');
     report=Market.inspect(db,prices,now,usOnly);
     let updated=report.num?Insights.track(m,{...db,...report.patch,...(usOnly?{}:{marketChecked:now})},now):db;
     if(archive){
       const merged=Returns.merge(updated,archive,now);
       if(merged.count&&JSON.stringify(updated.series)!==JSON.stringify(merged.data.series))updated=merged.data;
     }
     if(updated!==db)persist(updated);
     message='';
     if(!usOnly&&report.failed)until=now+retry;
    }catch(e){report=null;message='本次更新失败，已保留原估值';until=now+retry}
    updateView();historyDone();return;
   }
   until=0;
  }
  if(active||pendingFx||(!manual&&db.autoPrices===false))return;
  const req=Market.request(db),id=JSON.stringify(req);
  const changed=basis!==null&&basis!==id;
  if(basis!==id){basis=id;until=0;report=null;message=''}
  if(!hasData()){if(manual)toast('请先登记持仓代码或外币');return}
  const age=now-db.marketChecked;
  const needsSell=req.currencies.some(c=>!Market.selling(db,c)||db.priceFX?.[c]!==db.sellQuotes[c].rate);
  if(!active&&!waiting&&page==='valuation')historyRequest();
  const missingClose=db.securities?.some(t=>t.q&&!db.manualMarks?.[t.g]&&/^(sh|sz|us)/.test(Market.key(t))&&t.last?.feed&&!t.last.close);
  const usOnly=!manual&&(now<until&&until-now<=interval||!changed&&!needsSell&&!missingClose&&!until&&age>=0&&age<interval);
  const us=req.symbols.split(',').filter(x=>x.startsWith('us')).join(',');
  if(usOnly&&(!us||!Market.usSession(now)||now<usDue))return;
  if(manual&&until-now>interval-5000&&until-now<=interval)return toast('刚刚查询过，请稍后再试');
  const task={snapshot:db,started:now,usOnly,bank:!usOnly&&!!req.currencies.length};
  active=task;usDue=now+55000;if(!usOnly)until=now+interval;message='';
  try{
   if(!App.quotes(usOnly?us:req.symbols,usOnly?"":req.disclosures,task.bank))throw Error();
   if(page!=='valuation'&&req.currencies.length)historyRequest();
   if(page==='quotes'||page==='assets')updateView();
  }catch(e){active=null;until=now+retry;message='暂时无法联网，已保留原估值';updateView()}
 }
 function requestFx(c,done){
   if(!enabled())throw Error('当前无法联网查询，请选择其他汇率');
   if(pendingFx){pendingFx.jobs.push({c,done});return}
   const req={jobs:[{c,done}]};
   pendingFx=req;
   if(!active)startFx(req);
   setTimeout(()=>{if(pendingFx===req)finishFx(req,'')},35000);
 }
 function startFx(req){
   try{if(App.quotes('','',true))return}catch(_){}
   finishFx(req,'');
 }
 function finishFx(req,raw){
   pendingFx=null;
   for(const {c,done} of req.jobs)done(Market.quote(raw,c));
 }
 function receive(key,raw){
  if(key==='foreground'){setTimeout(check,60);return true}
  if(key==='priceHistory'){if(past){past.raw=raw;historyDone()}return true}
  if(key!=='prices')return false;
  const task=active,req=pendingFx;active=null;
  if(req){
    if(task&&!task.bank)startFx(req);
    else finishFx(req,raw);
  }
  if(task&&!task.ignored)waiting={...task,raw};
  check();return true;
 }
 function act(a){
  if(!['fetchPrice','autoPrice'].includes(a))return false;
  if(!enabled()||page!=='quotes')return true;
  if(a==='fetchPrice'){check(true);return true}
  const on=db.autoPrices===false;
  persist({...db,autoPrices:on});
  reset();goto('quotes',false);
  if(on)check(true);
  return true;
 }
 const stamp=()=>report?.seen||((Number.isSafeInteger(db.marketChecked)&&db.marketChecked>0&&db.marketChecked<=Date.now())?Market.fmt(db.marketChecked):'');
 function summary(){
  if(!enabled()||!hasData())return '本机估值';
  if(active&&!active.ignored)return '行情查询中…';
  if(db.autoPrices===false)return '自动更新已关闭';
  if(message||(report&&report.failed===report.total))return '未取到新报价 · 已保留原值';
  if(report?.failed)return report.failed+' 项沿用旧值';
  return stamp()?'最近查询 '+esc(stamp().slice(5,16)):'联网自动更新';
 }
 function panel(){
  if(!enabled())return note('选择持仓核对估值。'+(db.demo?'演示账本不查询行情。':''));
  const busy=active&&!active.ignored,on=db.autoPrices!==false;
  const status=busy?'正在查询行情与净值…':message||(report?
    (report.num?'已更新 '+report.num+' 项':'暂无新报价')+(report.failed?'，'+report.failed+' 项待核对':''):'行情与净值');
  return `<div class="card">
   <div class="spread"><h2>${status}</h2>${btn('fetchPrice',busy?'查询中':'立即刷新','soft')}</div>
   ${stamp()?'<p class="hint">上次查询 '+esc(stamp())+' 北京时间</p>':''}
   <div class="spread"><b>前台自动更新</b>${btn('autoPrice',on?'已开启 · 关闭':'已关闭 · 开启')}</div>
   <p class="hint">前台美股常规交易时段约每分钟查美股，其他行情每 15 分钟检查，失败时保留原值。</p>
   ${hasData()?'':'<p class="hint">登记持仓代码和份额，或添加外币账户后即可查询。</p>'}
   <details class="how"><summary>行情来源与隐私</summary>腾讯行情提供股票报价和基金单位净值，美股同时查询东方财富。银行理财取中银、工银公开净值。历史行情项数表示取到历史数据的品种数。银行收益日期和金额需从截图或表格核对。资产估值和新记账默认使用中国银行现汇卖出价。汇率历史取汇率吧记录的中行北京时间 23:00 采样。行情可能延迟，交易时段会变化。查询只使用公开代码和披露编号，不发送名称、金额、份额、流水或 Google 凭据。买卖、分红和拆股后请核对份额。</details>
  </div>`;
 }
 function state(k){
  const market=k.split(':')[1]?.slice(0,2);
  if(['us','sh','sz'].includes(market)){
    const us=market==='us',day=Market.marketNow(us,Date.now()).slice(0,10),closed=Market.closure(us,day);
    if(closed)return ' · '+day.slice(5)+' '+closed;
  }
  const value=report?.states[k];
  return value&&value!=='暂无更新'&&!value.endsWith('休市')?' · '+esc(value)+'，沿用原值':'';
 }
 function line(t){
   const v=Market.latest(t),from=v.fromSheet?'表格核对':v.archive&&!t.wm?'天天基金净值':v.feed?Market.provider(t):t.last?'本机核对':'初始估值';
  return '<br>'+esc(from)+' · '+esc(v.at.slice(0,16))+state(t.g+':'+Market.key(t));
 }
 function fxLine(c){
  const sale=db.sellQuotes?.[c];
  if(db.manualFX?.[c])return '<br>手动核对 · '+esc(db.manualFX[c])+state(c);
  return (sale?'<br>中行现汇卖出价 · '+esc(sale.at):'<br>初始折算 · 待获取中行现汇卖出价')+state(c);
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(check,100)});
 if(typeof setInterval==='function')setInterval(check,60000);
 return {historyRequest,historyNote:()=>historyNote,requestFx,check,receive,act,reset,summary,panel,line,fxLine,state};
})();
