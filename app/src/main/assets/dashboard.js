'use strict';
const Dashboard=(()=>{
 const I=Insights;
 let period='今天',group=-1,repayIndex=-1;
 const short=s=>s.slice(5).replace('-','/');
 const color=v=>v>0?'positive':v<0?'negative':'';
 const total=()=>L.round((m.positions||[]).reduce((v,p)=>v+p.cny,0));
 const delta=v=>'<b class="num wrap '+color(v)+'">'+signed(v)+'</b>';
 const units=(t,c)=>localUnits(t.q)+' '+I.unit(t)+' × '+Market.unitPrice(t,Market.latest(t).p)+' '+esc(c);
 const plot='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 3v17h18M6 14l5-5 4 3 6-7M16 5h5v5"/></svg>';
 function flow(){
   const week=period==='本周',label=week?'本周':'今日',f=Period.dates(period,L.day());
   const result=PerformanceUI.flows({...Period.empty(),...f});
   const {inc,out,net,missing}=result;
   const heading='<div class="spread"><h2>'+label+'收支</h2><div class="flowSwitch" role="group" aria-label="收支时间" data-week="'+week+'">'+
     ['今天','本周'].map((k,i)=>'<button type="button" data-act="homePeriod" data-id="'+k+'" aria-pressed="'+(k===period)+'">'+(i?k:'今日')+'</button>').join('')+'</div></div>';
   const cells='<span class="flowPair"><span><small>'+ic('in')+'收入</small><b class="num positive">'+money(inc)+'</b></span>'+
    '<span><small>'+ic('out')+'支出</small><b class="num">'+money(out)+'</b></span></span>';
   const pending=result.rows.some(([r])=>r.pending);
   const footer='<span class="flowFoot"><small>'+(week?short(f.start)+' – '+short(f.end)+' · ':'')+basisMode+(pending?' · 含闲鱼待收':'')+(missing?' · '+missing+' 待核':'')+
    '</small><span>结余 '+delta(net)+'</span>'+ic('next')+'</span>';
   return '<section id="cashFlow" data-ledger-day="'+L.day()+'" class="card cashFlow">'+heading+basisBar(basisMode)+btn('homeHistory',cells+PerformanceUI.changeLine(result.changes)+footer,'flowRead')+'</section>';
 }
 function reminders(){
   const rows=I.repayments(m,L.day());
   if(!rows.length)return '';
   const nearest=rows.filter(x=>x.due).slice(0,2);
   return '<div class="card dueBox" id="homeDue">'+btn('dueList','<strong class="flex">最近还款</strong><small>'+
     (rows.length>nearest.length?'全部 '+rows.length+' 笔':'待还余额')+'</small>'+ic('next'),'dueHead')+
     (nearest.length?nearest.map(dueRow).join(''):btn('dueList','设置还款日','link full'))+'</div>';
 }
 function dueRow({a,i,due}){
   const today=L.day(),days=(Date.parse(due)-Date.parse(today))/86400000;
   const when=!due?'日期待定':days<0?'待核对':!days?'今天':days===1?'明天':days+' 天后';
   return btn('repayDetail','<span class="dueDate '+(days<=1?'negative':'')+'">'+(due?short(due):'设置')+'</span>'+
     '<span class="flex wrap">'+esc(a.n)+'<small>'+when+'</small></span><b class="num wrap">'+money(a.b,a.ccy)+'</b>'+ic('next'),'dueItem',i);
 }
 function ruleLink(a,i){
   const r=m.repaymentDays?.find(x=>x.name===a.n);
   return btn('repayDetail','<span class="flex">还款日</span><strong>'+esc(r?.due||(r?.day?'每月 '+r.day+' 日':'设置'))+'</strong>'+ic('next'),'card subHome',i);
 }
 function repay(){
   const rows=I.repayments(m,L.day());
   const without=m.accounts.map((a,i)=>({a,i})).filter(x=>x.a.debt&&x.a.b<=0);
   return head('还款日')+title('待还余额','<small>按还款日排序</small>')+
     (rows.length?list(rows.map(dueRow).join('')):empty('暂无待还余额'))+
     '<p class="hint">含未出账消费，本期应还以账单为准。</p>'+
     (without.length?title('已还清')+list(without.map(x=>action('repayDetail',esc(x.a.n),'设置还款日',x.i)).join('')):'');
 }
 function repayDetail(){
   const a=m.accounts[repayIndex],rule=m.repaymentDays?.find(x=>x.name===a.n);
   const due=rule?.due||(rule?.day?I.dueDate(rule.day,L.day()):'');
   return head('还款详情')+'<section class="card"><div class="spread"><h2 class="wrap">'+esc(a.n)+'</h2><small>待还余额</small></div>'+
    '<div class="total wrap">'+money(a.b,a.ccy)+'</div>'+(due?slot(due<L.day()?'请核对还款状态':'还款日',esc(due)):'')+
    (a.b>0?btn('repayDraft',ic('pen')+'登记还款','primary full mt'):'')+'</section>'+
    title('提醒日期',rule?.fromSheet?'<small>来自表格</small>':'')+
    '<div class="card"><label>重复方式<select id="repayMode">'+['每月','指定日期','关闭'].map((k,i)=>option(''+i,k,rule?.day?'0':rule?.due?'1':'2')).join('')+'</select></label>'+
    '<label id="repayMonthly" '+(rule?.day?'':'hidden')+'>每月几日<select id="repayDay">'+Array.from({length:31},(_,i)=>option(String(i+1),String(i+1)+' 日',String(rule?.day||1))).join('')+'</select></label>'+
    '<label id="repayOnce" '+(rule?.due?'':'hidden')+'>账单还款日<input type="date" id="repayDate" value="'+esc(due||L.day())+'"></label>'+
    '<p class="hint">本机提醒，不自动扣款。每月日期超出当月天数时取月末。</p></div>'+
    rowActions('back','saveRepay','保存到手机');
 }
 document.addEventListener('change',e=>{
   if(e.target.id!=='repayMode')return;
   $('#repayMonthly').hidden=e.target.value!=='0';
   $('#repayOnce').hidden=e.target.value!=='1';
 });
 function saveRule(){
   const name=m.accounts[repayIndex].n,mode=$('#repayMode').value;
   const day=mode==='0'?+$('#repayDay').value:0,due=mode==='1'?$('#repayDate').value:'';
   if(mode==='1'&&!Market.validDate(due))throw Error('请选择还款日');
   const rules=(db.repaymentDays||[]).filter(r=>r.name!==name);
   persist({...db,repaymentDays:[...rules,{name,day,due}]});
   goto(Navigation.previous('home'));toast('已保存还款日');
 }
 // Read from the same replay as the ledger. Settled amounts already moved to accounts.
 const peerNet=t=>L.round(t.due-t.owed);
 const outstanding=t=>L.round(t.orders-t.shipped);
 function balances(t){
   return '<div class="balancePair">'+
    btn('assets','<small>净资产（含往来）'+ic('next')+'</small><strong class="num" id="homeNet">'+money(t.net)+'</strong>','balanceCell')+
    btn('sales','<small>闲鱼待收 · '+m.orders.length+' 笔'+ic('next')+'</small><strong class="num">'+money(t.orders)+'</strong>','balanceCell')+'</div>';
 }
 function projection(t){
   return btn('worth','<span class="flex">预计净资产<small>含全部闲鱼待收</small></span>'+
     '<strong class="num wrap" data-projected>'+money(t.projected)+'</strong>'+ic('next'),'projection');
 }
 function peerLink(t){
   return btn('openPeers','<span class="flex">朋友往来净额</span><b class="num wrap">'+signed(peerNet(t))+'</b>'+ic('next'),'peerLink');
 }
 function friends(t){
   return '<section class="card peerSummary"><div class="flowPair">'+
    '<span><small>朋友应收</small><b class="num positive">'+money(t.due)+'</b></span>'+
    '<span><small>朋友应付</small><b class="num negative">'+money(t.owed)+'</b></span></div>'+
    '<div class="peerBalance"><span>往来净额<small>已计入净资产</small></span>'+delta(peerNet(t))+'</div>'+
    projection(t)+'</section>';
 }
 function orderParts(t){
   return slot('已发货待收',num(t.shipped))+slot('待发货',num(outstanding(t)));
 }
 function expected(t){
   return title('闲鱼待收',btn('sales','查看订单'+ic('next')))+
     '<section class="list orderParts">'+orderParts(t)+slot('扣费后合计',num(t.orders))+projection(t)+'</section>';
 }
 function worth(){
   const t=L.totals(m);
   return head('净资产明细')+
    '<section class="ticket"><div class="ticketTop"><small>预计净资产</small><div class="total wrap" data-projected>'+money(t.projected)+'</div></div>'+
    '<div class="ticketBody worthBase">'+slot('净资产（含往来）',num(t.net))+slot('全部闲鱼待收',signed(t.orders))+'</div></section>'+
    title('净资产（含往来）')+list(slot('账户净额',num(t.cash))+slot('朋友应收',signed(t.due))+slot('朋友应付',signed(-t.owed))+
      slot('当前净资产',num(t.net)))+
    '<p class="hint">账户净额含持仓估值，已扣信用账户欠款。</p>'+
    title('闲鱼待收')+list(orderParts(t)+slot('扣费后合计',num(t.orders)))+
    (outstanding(t)&&t.shipped?'<div class="partialValue">净资产＋已发货待收<span class="num wrap">'+money(t.earned)+'</span></div>':'')+
    '<p class="hint">预计净资产按全部订单收款后计算。待收已扣平台费，未扣后续成本。</p>';
 }
 function movement(){
   const day=L.day(),s=I.snapshot(db,day,m);
   const label='<span class="trendIcon">'+plot+'</span><span class="flex">全账本估值变动</span>';
   return '<div class="valuationLinks" data-ledger-day="'+day+'">'+btn('valuation',label+
     (s?.rows.length?delta(s.total):'<small>'+(s?.closed?'休市':'待更新')+'</small>')+ic('next'),'dailyMove')+'</div>';
 }
 function assets(){
   const rows=m.positions||[];
   const detail=btn('portfolio','<span class="flex">持仓明细</span><strong class="num wrap">'+money(total())+'</strong>'+ic('next'),'dueHead');
   return '<div class="card dueBox">'+btn('allocation','<span class="flex">持仓分析</span><small>按币种与类型</small>'+ic('next'),'dueHead')+detail+movement()+'</div>'+
      (rows.length?title('投资估值')+list(rows.map((p,i)=>btn('portfolio',
       '<span class="flex wrap">'+esc(p.bank)+'<small class="fund">'+esc(p.product)+'</small></span><b class="num wrap">'+money(p.cny)+
       (p.ccy!=='CNY'?'<small class="fund">'+money(p.value,p.ccy)+'</small>':'')+'</b>'+ic('next'),'slot portfolioRow',i)).join('')):'');
 }
 function held(t,i,p){
   const v=Market.latest(t),type=I.kind(t),value=Market.aum(t);
   const head='<span class="posTop"><strong class="flex wrap">'+esc(Market.name(t,p))+'</strong><b class="num wrap">'+money(value,p.ccy)+'</b></span>';
   const code='<span class="posTop"><small class="wrap">'+type+' · '+esc(t.c)+'</small>'+
    (p.ccy!=='CNY'?'<small class="num">≈ '+money(value*Market.activeFX(m,p))+'</small>':'')+'</span>';
   return btn('part',head+code+
    '<span class="posUnits">'+units(t,p.ccy)+'</span><small>'+esc(v.at)+(v.feed&&type==='美股'?' 美东':'')+
    Pricing.state(t.g+':'+Market.key(t))+'</small>','held',i);
 }
 function portfolio(){
   const positions=m.positions||[],specific=positions[group];
   const top=head('持仓明细',btn('quotes','估值与汇率'))+
    '<div class="card folioTotal"><small>'+esc(specific?specific.bank:'总市值')+' · 折合人民币</small><div class="total wrap">'+money(specific?specific.cny:total())+'</div>'+
    (specific?btn('allHoldings','查看全部持仓 '+ic('next')):'')+'</div>';
   return top+btn('allocation','持仓分析 · 按币种与类型查看 '+ic('next'),'soft full mt')+TradeUI.actions()+(positions.length?positions.map((p,g)=>{
     if(specific&&g!==group)return '';
     const entries=(m.securities||[]).map((t,i)=>[t,i]).filter(([t])=>t.g===g&&!db.manualMarks?.[g]);
     return title('<span class="wrap">'+esc(p.bank)+'</span>','<span class="num wrap">'+money(p.value,p.ccy)+'</span>')+
       list(entries.length?entries.filter(([t])=>t.q).map(([t,i])=>held(t,i,p)).join('')||empty('已清仓'):
       action('mark',esc(p.product),'仅有总市值 · '+esc(db.manualMarks?.[g]?.date||p.firstDate||db.asof),g));
   }).join(''):empty('还没有持仓'))+btn('local-holding',ic('plus')+'登记持仓','soft full mt');
 }
 function fxTrail(x){
   const count=x.trail.filter(r=>r.approx).length;
   const direct=L.round(x.cny-(x.inferred||0)-x.execution);
   const parts=[['有净额记录',x.count-count,direct],['推算净额',count,x.inferred]];
   const trades=x.trail.flatMap(r=>r.deals);
   const summary=parts.filter(([,n])=>n).map(([label,n,v])=>'<small>'+label+' '+n+' 天　'+signed(v)+'</small>').join('');
   return '<details class="fxTrail"><summary><span class="flex"><strong>'+esc(PerformanceUI.itemName(x))+'</strong>'+
     '<small>'+x.count+' 日'+(x.annual!=null?' · '+(count?'估算年化 ':'年化 ')+PerformanceUI.pct(x.annual):'')+'</small>'+
     summary+(trades.length?'<small>成交差额 '+trades.length+' 笔　'+signed(x.execution)+'</small>':'')+
     '</span>'+delta(x.cny)+'</summary><div class="fxDays">'+x.trail.slice().reverse().map(line).join('')+'</div></details>';
 }
 function fxLegs(x){
   const legs=x.deals.map(t=>'<div class="fxDeal"><div class="spread"><span>换汇成交差额</span>'+delta(t.cny)+'</div>'+
     '<small>'+esc(money(t.amount,t.ccy)+' → '+money(t.received,t.to))+'</small><br>'+
     '<small>'+esc(t.ccy==='CNY'?'按当日牌价折算 − 实付':t.to==='CNY'?'实际到账 − 卖出部分折算值':'转入折算值 − 转出折算值')+'</small><br>'+
     '<small>'+money(t.proceeds)+' − '+money(t.cost)+'</small></div>').join('');
   return (legs?'<small>留存 '+esc(money(x.remaining,x.ccy))+' · 牌价变动 '+signed(x.spot)+'</small>'+legs:'')+
     '<small>'+esc(x.opening||x.source)+' '+esc(x.via)+(x.approx?' · 推算前日净额':'')+'</small><br>';
 }
 function line(x){
   if(x.trail)return fxTrail(x);
   if(x.carried){
     const t=m.securities.find(t=>I.assetId(t)===x.id);
     return '<div class="changeLine"><div class="posTop"><strong class="flex wrap">'+esc(PerformanceUI.itemName(x))+'</strong>'+delta(x.cny)+'</div>'+
       '<div class="posTop"><small>'+esc(t.c)+' · '+localUnits(x.q)+' 份</small><span class="num">'+money(0,x.ccy)+'</span></div>'+
       '<small>沿用 '+esc(x.navDate)+' 净值 '+Market.unitPrice(t,x.now)+' '+esc(x.ccy)+'</small></div>';
   }
   if(x.dividend)return '<div class="changeLine"><div class="posTop"><strong>'+esc(x.dividend)+' 股息</strong>'+delta(x.cny)+'</div><small>'+esc(x.at)+' · 到账 '+signed(x.change,x.ccy)+'</small></div>';
   if(x.statement)return '<div class="changeLine"><div class="posTop"><strong class="wrap">'+esc(PerformanceUI.itemName(x))+'</strong>'+delta(x.cny)+'</div>'+
     '<small>'+esc(x.at)+' · 银行日收益 '+signed(x.change,x.ccy)+'</small>'+
     (x.navDate?'<div class="changePrice">'+esc(x.navDate)+' 净值 '+x.now.toFixed(6)+'</div>':'')+'</div>';
   if(x.income)return '<div class="changeLine"><div class="posTop"><strong class="wrap">'+esc(x.income)+'</strong>'+delta(x.cny)+'</div><small>'+esc(x.at)+' · '+(x.wallet?'按记账日列示':'证券账户结息')+' · 已含在余额</small></div>';
   if(x.range)return '<div class="changeLine"><div class="posTop"><strong class="wrap">'+esc(PerformanceUI.itemName(x))+'</strong>'+delta(x.cny)+'</div><small>'+x.count+' 日有记录'+(x.navDate?' · 净值日 '+esc(x.navDate):'')+(x.annual!=null?' · 年化 '+PerformanceUI.pct(x.annual):'')+'</small></div>';
   if(x.term)return WealthUI.termLine(x,delta(x.cny));
   const [prefix,g,mode]=x.id.split(':'),fx=prefix==='f',t=m.securities?.find(t=>I.assetId(t)===x.id);
   const p=m.positions?.[+g],type=fx?'汇率':t?I.kind(t):'市值';
   const name=fx?(x.day?x.day.slice(5)+' · '+x.ccy:x.ccy+' 现汇卖出'):t?Market.name(t,p):p?.product||'持仓';
   const quantity=fx?(x.approx?'估算前日净额 ':'前日外币净额 ')+money(x.q,x.ccy):t?localUnits(x.q)+' '+I.unit(t):'手动核对';
   const amounts=fx?'每 100 '+esc(x.ccy)+' 折人民币':(t&&I.unit(t)==='股'?'昨收 → 现价':t?'单位净值':'总额')+' · '+esc(x.ccy);
   const factor=fx?100:1,quote=v=>Market.unitPrice(t||{},v*factor);
   const diff=(x.now-x.old)*factor;
   const perUnit=(diff>0?'+':'')+localUnits(diff);
   const period=x.from?esc(x.from)+' 至 ':'';
   return '<div class="changeLine"><div class="posTop"><strong class="flex wrap">'+esc(name)+'</strong>'+delta(x.cny)+'</div>'+
    '<div class="posTop"><small class="wrap">'+(t?esc(t.c):type)+' · '+esc(quantity)+'</small>'+
    (!fx&&x.ccy!=='CNY'?'<span class="num wrap">'+signed(x.change,x.ccy)+'</span>':'')+'</div>'+
    '<div class="changePrice wrap">'+amounts+'　'+quote(x.old)+' → '+quote(x.now)+' ('+perUnit+')</div>'+
    (x.annual!=null?'<small>'+(x.navEstimate?'净值区间年化 ':'当日折算年化 ')+PerformanceUI.pct(x.annual)+'</small><br>':'')+
    (x.traded?'<small>期初 '+localUnits(x.opening)+' 股 · 已计 '+x.traded+' 笔成交</small><br>':'')+
    (x.paid?'<small>扣除另列的银行收益 '+signed(x.paid,x.ccy)+'</small><br>':'')+
    (x.navEstimate?'<small>按净值日暂计 · 待核对银行收益日</small><br>':'')+
    (fx?fxLegs(x):'')+
    '<small>'+period+esc(x.at)+(fx?(x.sample?' · 北京时间采样':' · 北京时间暂估'):'')+(type==='美股'&&x.at.length>10?' 美东':'')+(p?' · '+esc(p.bank):'')+'</small></div>';
 }
 function pendingLine({t,at,p,reason},day){
   const pos=m.positions[t.g],income=Returns.latestIncome(db,t,day);
   return '<div class="changeLine"><div class="posTop"><strong class="flex wrap">'+esc(Market.name(t,pos))+'</strong><small>'+reason+'</small></div>'+
    '<small>'+esc(pos.bank)+' · '+esc(t.c)+'</small>'+
     (income?'<div class="changePrice">'+esc(income.paid)+' · 银行最新收益 '+signed(income.payout,pos.ccy)+'</div>':'')+
     (at?'<div class="posUnits">'+localUnits(t.q)+' 份 × '+Market.unitPrice(t,p)+' '+esc(pos.ccy)+'</div>'+
     '<small>净值日 '+esc(at)+' · 市值 '+money(L.round(t.q*p),pos.ccy)+'</small>':'')+'</div>';
 }
 function section(g,current){
   const {key,label,rows,missing,pending}=g,waiting=missing.length+pending.length;
   const days=rows.filter(x=>x.term).length;
   const zone=key==='us'?'美东时间':'北京时间';
   const basis=g.closed?(rows.length?g.closed:zone):
     {cn:'较昨收',fund:'单位净值',us:'美东交易日 · 较昨收',wealth:days?'含 '+days+' 笔定存日息':rows.some(r=>r.statement)?'按银行收益日':'理财估值',fx:'外币净额折算'}[key];
   const reason=PerformanceUI.reason(g,current);
   const status=rows.length?(g.range?'已记录 '+g.count+' 天':key==='fx'?'中行现汇卖出价':basis)+
     (g.annual!=null?' · 年化 '+PerformanceUI.pct(g.annual):'')+(key==='fx'&&(g.estimate||rows.some(x=>x.approx||x.basis&&!x.sample))?' · 含估算':'')+(waiting||g.partial?' · 部分':''):basis;
   const breakdown=rows.length?delta(g.total):'<small>'+esc(reason)+'</small>';
   const trades=key==='fx'?rows.flatMap(x=>x.trail||[x]).flatMap(x=>x.deals):[];
   const execution=L.round(trades.reduce((n,t)=>n+t.cny,0));
   const split=trades.length?'<div class="fxTotals"><div class="spread"><span>留存外币牌价变动</span>'+delta(L.round(g.total-execution))+'</div>'+
     '<div class="spread"><span>换汇成交差额 · '+trades.length+' 笔</span>'+delta(execution)+'</div>'+
     '<small>买入看当日牌价折值减实付，卖出看实收减原折值。差额只影响估值。</small></div>':'';
   let detail=split+rows.map(line).join('')+pending.map(x=>pendingLine(x,g.day)).join('');
   if(g.closed&&!g.range){
     const next=Market.nextSession(key==='us',g.day);
     if(next)detail+='<p class="hint">下一交易日　'+next+'</p>';
   }
   const equity=['cn','us'].includes(key);
   const count=rows.filter(x=>x.id.startsWith('p:')).length;
   return '<details class="valGroup" '+(g.focus?'open ':'')+'data-kind="'+key+'"><summary><span class="flex"><strong>'+label+'</strong><small>'+status+'</small></span>'+
      breakdown+'</summary><div class="valBody">'+
      (equity&&!g.range&&count?'<div class="cnValue">市值 '+money(g.value,key==='us'?'USD':'CNY')+' · '+count+' 只</div>':'')+
      (key==='wealth'&&current?WealthUI.tools()+PerformanceUI.wallet():'')+
      (detail||waiting?'':'<p class="hint">当天没有可计入的变动</p>')+detail+
      (missing.length?'<p class="hint wrap">'+(equity&&!g.closed?esc(reason)+'，未计入':'未计入')+'　'+missing.map(esc).join('、')+'</p>':'')+
      '</div></details>';
 }
 function valuation(){return PerformanceUI.render(section,delta)}
 function refreshHome(){
   const t=L.totals(m);
   const summary=$('#cashFlow');if(summary)summary.outerHTML=flow();
   const n=$('#homeNet');if(n)n.textContent=money(t.net);
   const projected=$('[data-projected]');if(projected)projected.textContent=money(t.projected);
   const x=$('.valuationLinks');if(x)x.outerHTML=movement();
 }
 function rollover(){
   if(!['home','assets','portfolio','valuation','quotes'].includes(page))return;
   const old=$('#view [data-ledger-day]');
   if(!old||old.dataset.ledgerDay===L.day())return;
   if(page==='home'){
     $('#entryDay').textContent=L.day();
     $('#homeDue')?.remove();
     const sub=$('.subHome');
     if(sub)sub.outerHTML=SubUI.summary()+reminders();
     refreshHome();
   }else goto(page,false);
 }
 function act(a,d){
   switch(a){
    case 'homePeriod':{
      if(d===period||!['今天','本周'].includes(d))break;
      period=d;
      const old=$('#cashFlow'),next=document.createElement('div');
      next.innerHTML=flow();
      old.querySelector('h2').textContent=next.querySelector('h2').textContent;
      old.querySelector('.flowSwitch').dataset.week=String(period==='本周');
      old.querySelectorAll('[data-act="homePeriod"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===period)));
      old.querySelector('.flowRead').replaceWith(next.querySelector('.flowRead'));
      break;
    }
    case 'homeHistory':
      range={...Period.empty(),...Period.dates(period,L.day())};
      term='';rangeOpen=false;limit=50;showCategoryTotals=false;goto('history',true,false,true);break;
    case 'worth':goto('worth');break;
    case 'openPeers':mode='friends';goto('friends',true,false,true);break;
    case 'portfolio':group=d===''?-1:+d;goto('portfolio');break;
    case 'allHoldings':group=-1;goto('portfolio');break;
    case 'valuation':PerformanceUI.reset();goto('valuation');break;
    case 'dueList':goto('repay');break;
    case 'repayDetail':repayIndex=+d;goto('repayDetail');break;
    case 'saveRepay':saveRule();break;
    case 'repayDraft':{
      const a=m.accounts[repayIndex];
      start([{type:'还款',ccy:a.ccy,target:a.n,memo:a.n+'还款'}]);break;
    }
    default:return false;
   }
   return true;
 }
 return {flow,reminders,repay,repayDetail,ruleLink,movement,units,assets,portfolio,valuation,refreshHome,rollover,act,
   balances,projection,friends,peerLink,expected,worth};
})();
