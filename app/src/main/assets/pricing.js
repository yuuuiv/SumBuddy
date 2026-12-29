'use strict';
const Pricing=(()=>{
 const interval=15*60000,retry=2*60000;
 let pendingFx=null;
 let past=null,historyNote='',retryAt=0;
 function historyRequest(manual=false){
   if(page!=='valuation'||!safe()||!enabled()||!App.priceHistory||past||!manual&&db.autoPrices===false)return;
   const {symbols}=Market.request(db),now=Date.now();
   if(!symbols)return;
   if(!manual&&(now<retryAt||db.seriesStamp===L.day()&&db.seriesSymbols===symbols))return;
   retryAt=now+retry;
   const task={symbols,asof:db.asof};
   try{
     past=task;
     if(!App.priceHistory(symbols))throw Error();
     historyNote='正在补历史行情';
   }catch(_){past=null;historyNote='历史行情暂不可用'}
   const n=$('#pastStatus');if(n)n.textContent=historyNote;
 }
 function historyDone(){
   const task=past;
   if(task?.raw==null||active||waiting||!safe())return;
   past=null;
   if(!enabled()||task.asof!==db.asof||Market.request(db).symbols!==task.symbols)return;
   try{
     const {data,count}=Returns.merge(db,task.raw),expected=task.symbols.split(',').length;
     if(count)persist({...data,seriesStamp:count===expected?L.day():null,seriesSymbols:task.symbols});
     historyNote=count?'已补 '+count+' / '+expected+' 项行情':'未取到历史行情';
   }catch(_){historyNote='未能保存历史行情'}
   updateView();
 }
 let until=0,active=null,waiting=null,report=null,message='',basis=null;
 const enabled=()=>!!db&&!db.demo&&SheetUI.enabled()&&typeof App.quotes==='function';
 const hasData=()=>{const q=Market.request(db);return !!(q.symbols||q.disclosures||q.currencies.length)};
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
  past=null;historyNote='';retryAt=0;
  waiting=null;pendingFx=null;basis=null;until=0;report=null;message='';
 }
 function check(manual=false){
  if(!safe()||!db)return;
  Dashboard.rollover();
  if(!enabled())return;
  historyDone();
  const now=Date.now();
  if(waiting){
   const {snapshot,raw,started}=waiting;
   waiting=null;
   if(snapshot===db&&now-started<retry){
    try{
     const lines=raw.split('\n'),prices=lines.filter(x=>!x.startsWith('#')).join('\n');
     const archive=lines.filter(x=>x.startsWith('#')).map(x=>x.slice(1)).join('\n');
     report=Market.inspect(db,prices,now);
     let updated=report.num?Insights.track(m,{...db,...report.patch,marketChecked:now},now):db;
     if(archive){
       const merged=Returns.merge(updated,archive,now);
       if(merged.count&&JSON.stringify(updated.series)!==JSON.stringify(merged.data.series))updated=merged.data;
     }
     if(updated!==db)persist(updated);
     message='';
     if(report.failed)until=now+retry;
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
  const missingClose=db.securities?.some(t=>t.q&&!db.manualMarks?.[t.g]&&/^(sh|sz|us)/.test(Market.key(t))&&t.last?.feed&&!t.last.close);
  if(!manual&&(now<until&&until-now<=interval||!changed&&!missingClose&&!until&&age>=0&&age<interval))return;
  if(manual&&until-now>interval-5000&&until-now<=interval)return toast('刚刚查询过，请稍后再试');
  const task={snapshot:db,started:now,bank:!!req.currencies.length};
  active=task;until=now+interval;message='';
  try{
   if(!App.quotes(req.symbols,req.disclosures,!!req.currencies.length))throw Error();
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
   <p class="hint">前台每 15 分钟检查，失败时保留原值。</p>
   ${hasData()?'':'<p class="hint">登记持仓代码和份额，或添加外币账户后即可查询。</p>'}
   <details class="how"><summary>行情来源与隐私</summary>腾讯行情提供股票报价和基金单位净值。银行理财取中银、工银官方披露。资产估值用中行买入价，记账用现汇卖出价。行情可能延迟，交易时段会变化。查询只使用公开代码和披露编号，不发送名称、金额、份额、流水或 Google 凭据。买卖、分红和拆股后请核对份额。</details>
  </div>`;
 }
 function state(k){
  const value=report?.states[k];
  return value&&value!=='暂无更新'?' · '+esc(value)+'，沿用原值':'';
 }
 function line(t){
  const v=Market.latest(t),from=v.feed?Market.provider(t):t.last?'本机核对':'初始估值';
  return '<br>'+esc(from)+' · '+esc(v.at.slice(0,16))+state(t.g+':'+Market.key(t));
 }
 function fxLine(c){
  const at=db.quoteAt?.[c];
  return (at?'<br>中国银行 · '+esc(String(at).slice(0,16))+' · 钞买 '+localUnits(db.priceCash?.[c])+(Market.selling(db,c)?'<br>记账 · 现汇卖出 '+localUnits(db.sellQuotes[c].rate):''):'<br>本机记录 · '+esc(LocalBook.lastRateDate(db,c)))+state(c);
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(check,100)});
 if(typeof setInterval==='function')setInterval(check,60000);
 return {historyRequest,historyNote:()=>historyNote,requestFx,check,receive,act,reset,summary,panel,line,fxLine,state};
})();
