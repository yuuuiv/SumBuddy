'use strict';
const PerformanceUI=(()=>{
 const R=Returns,I=Insights,labels=['全账本','A 股','基金','美股','理财','汇率变动'];
 const presets=['当日','本周','本月','今年','近一年','自定义'];
 const tabs=['日变动','月变动','年变动','区间变动'];
 const pct=v=>v==null?'—':(v>0?'+':'')+v.toFixed(2)+'%';
 const short=d=>d.slice(5).replace('-','/');
 const tint=v=>v>0?'gain':v<0?'loss':'flat';
 const iso=(y,m,d)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
 const mon=d=>d.slice(0,7)+'-01';
 const monthEnd=d=>iso(+d.slice(0,4),+d.slice(5,7),0);
 const cap=d=>d>L.day()?L.day():d;
 const wide=(name,v)=>'<div class="spread"><span>'+esc(name)+'</span><strong class="num">'+v+'</strong></div>';
 let state,source,prices,today,firstDay,cache=new Map(),byCurrency=false,selected='';
 const since=d=>d<firstDay?firstDay:d;
 function reset(){state={day:L.day(),start:L.day(),end:L.day(),month:mon(L.day()),preset:0,tab:0,rate:false,scope:0}}
 function prepare(){
   firstDay=R.calendarStart(db);
   if(source!==db||today!==L.day()){
     if(today&&today!==L.day())reset();
     source=db;today=L.day();prices=I.history(db);cache.clear();
   }
 }
 function entry(day){
   if(day<firstDay||day>today)return null;
   if(!cache.has(day))cache.set(day,I.snapshot(db,day,m,prices));
   return cache.get(day);
 }
 function days(start,end){
   const a=[];
   for(let d=since(start);d<=cap(end);d=R.dayAdd(d,1))a.push(entry(d));
   return a;
 }
 function flows(f,query=''){
   const result=Period.run(Period.project(db,m,basisMode),db.history.length,f,query);
   if(query.trim()||['account','category','type','min','max','origin','ccy'].some(k=>f[k])||
     f.flow&&!['收入','支出'].includes(f.flow))return result;
   prepare();
   const start=since(f.start||firstDay),end=cap(f.end||today);
   return start>end?result:I.includeChanges(result,days(start,end),f.flow);
 }
 function changeLine(x){
   if(!x)return '';
   return '<span class="flowChanges"><small>含估值'+(x.partial?'（部分）':'')+'</small><span class="num positive">'+signed(x.inc)+'</span><span class="num negative">'+signed(-x.out)+'</span></span>';
 }
 function changeDetails(x){
   if(!x)return '';
   return '<details class="changeDetails"><summary>'+changeLine(x)+'</summary>'+
     x.items.map(g=>'<div class="flowChanges"><span>'+esc(g.label)+'</span><span class="num positive">'+signed(g.inc)+'</span><span class="num negative">'+signed(-g.out)+'</span></div>').join('')+
     '<p class="hint">按每天五类分别统计，正数计入收入，负数计入支出。共 '+x.count+' 天有估值记录。估值不生成流水，已计利息只算一次。</p></details>';
 }
 function aggregate(start,end,scope=state.scope){
   start=since(start);end=cap(end);
   const parts=days(start,end),n=parts.length;
   const items=parts.map(x=>scope?x.groups[scope-1]:x).filter(x=>x.rows.length);
   if(!items.length)return null;
   const first=items[0],amount=L.round(items.reduce((sum,x)=>sum+x.total,0));
   const rows=items.flatMap(x=>x.rows);
   const missing=x=>x.missing.length||x.pending.length;
   // Exchange holidays carry no quote obligation, even across long closures.
   // A genuine missing session in the middle of a period still matters.
   const partial=parts.some(x=>{
     if(!scope)return !x.rows.length&&!x.closed||x.groups.some(missing);
     const g=x.groups[scope-1];
     return (scope!==2||g.rows.length)&&missing(g);
   });
   const opening=scope?{base:first.base}:I.opening(db,m,start,today,entry);
   const base=opening.base;
   const annual=scope&&(partial||rows.some(x=>x.traded||x.wallet||x.carried&&!x.base))?null:R.annual(amount,base,n);
   return {amount,annual,base,partial,count:items.length,opening,
     estimate:opening.estimated||rows.some(x=>x.backcast||x.term||x.navEstimate||x.approx||x.basis&&!x.sample)};
 }
 function contribution(start,end){
   const parts=days(start,end),len=parts.length;
   const groups=parts[0].groups.map((g,i)=>{
     if(len===1)return {...g,day:start,focus:!!state.scope};
     const map=new Map(),result=aggregate(start,end,i+1);
     for(const day of parts)for(const x of day.groups[i].rows){
       if(!map.has(x.id))map.set(x.id,{id:x.id,base:x.base,range:true,cny:0,count:0});
       const row=map.get(x.id);
       row.cny=L.round(row.cny+x.cny);row.count++;
       if(g.key==='fx'){
         row.trail??=[];
         row.trail.push({...x,day:day.day});
         if(x.approx)row.inferred=L.round((row.inferred||0)+x.spot);
         row.execution=L.round((row.execution||0)+x.execution);
       }
       if(g.key==='wealth'&&x.id.startsWith('p:'))row.navDate=x.statement||x.carried?x.navDate:x.at;
       if(x.traded)row.base=null;
       row.annual=i>=3&&row.count<len?null:R.annual(row.cny,row.base,len);
     }
     const rows=[...map.values()].sort((a,b)=>Math.abs(b.cny)-Math.abs(a.cny));
     const closed=parts.every(x=>x.groups[i].closed)?'区间休市':'';
     return {key:g.key,label:g.label,rows,missing:[],pending:[],range:true,closed,focus:!!state.scope,
       estimate:result?.estimate,partial:result?.partial,count:result?.count||0,annual:result?.annual,total:result?.amount||0};
   });
   return state.scope?[groups[state.scope-1]]:groups;
 }
 function itemName(x){
   const [k,g,mode]=x.id.split(':');
   if(k==='f')return g+' 现汇卖出';
   if(k==='div')return g+' 股息';
   if(k==='d'||k==='i')return x.id.slice(2);
   const t=m.securities?.find(t=>I.assetId(t)===x.id),p=m.positions?.[g];
   return t?Market.name(t,p):p?.product||'持仓';
 }
 function reason(g,current){
   const key=g.key;
   if(g.closed)return g.closed;
   if(g.range)return '无区间记录';
   if(key==='us'||key==='cn'){
     const us=key==='us',at=Market.marketNow(us,Date.now());
     if(current&&(at.slice(0,10)<state.end||at.slice(11)<'09:30:00'))return us?'美东未开盘':'尚未开盘';
     return g.missing.length?'缺当日行情':'无持仓';
   }
   if(key==='fx'&&g.missing.length)return g.missing.some(s=>s.includes('净额'))?'缺外币净额':'缺卖出价';
   if(key==='wealth'&&g.missing.some(x=>x.includes('存期')))return '待补定存';
   if(key==='wealth'&&g.pending.some(x=>x.reason.startsWith('已归入')))return '见银行收益日';
   const limit=g.pending.map(x=>x.at).filter(Boolean).sort().pop();
   if(limit)return limit===state.end?'缺前值':'净值至 '+short(limit);
   if(g.missing.length)return '待补资料';
   return '无当日记录';
 }
 function strip(name,options,active,cls='perfTabs'){
   return '<div class="'+cls+'" role="group">'+(cls==='pseg'?'<i aria-hidden="true" class="segThumb at'+active+'"></i>':'')+options.map((label,i)=>!label?'':'<button type="button" data-act="'+name+'" data-id="'+i+
     '" aria-pressed="'+(i===active)+'">'+esc(label)+'</button>').join('')+'</div>';
 }
 function display(v,compact){
   if(!v)return '—';
   const x=state.rate?v.annual:v.amount;
   if(x==null)return '—';
   const a=Math.abs(x),s=x<0?'−':x>0?'+':'';
   const body=a>=10000&&compact?(a/1e4).toFixed(a>=1e5?0:1)+'万':a.toFixed(compact&&state.rate&&a>=100?0:2);
   return s+body+(state.rate?'%':'');
 }
 function closureLabel(start,end){
   const scope=state.scope;
   if(scope&&scope!==1&&scope!==3||start>end)return '';
   if(start===end){
     if(scope)return Market.closure(scope===3,start);
     return entry(start)?.closed?'休市':'';
   }
   return days(start,end).every(x=>scope?x.groups[scope-1].closed:x.closed)?'区间休市':'';
 }
 function renderTile(label,start,end,compact,legend){
   if(end<firstDay)return '';
   start=since(start);
   const future=start>today,v=future?null:aggregate(start,cap(end));
   if(v?.partial)legend.partial=true;
   const selected=start===state.start&&cap(end)===state.end,within=start>=state.start&&end<=state.end;
   const closed=!v&&(!future||start===end)&&closureLabel(start,future?end:cap(end));
   const cls='pcell '+(v?.partial?'partial ':'')+(v?tint(v.amount):closed?'closed':'')+(display(v,compact).length>6?' narrowNumber':'')+(within?' within':'')+(selected?' chosen':'');
   const full=label+' '+start+(v?' '+(v.partial?'已知部分 ':'')+signed(v.amount)+(v.annual!=null?' 年化 '+pct(v.annual):''):' '+(closed||(future?'':'暂无数据')));
   return '<button type="button" class="'+cls+'" aria-pressed="'+selected+'" aria-label="'+esc(full)+'" data-act="pickPeriod" data-id="'+start+'|'+end+
     '"'+(future?' disabled':'')+'><span>'+esc(label)+'</span>'+(closed?'<b>休市</b>':future?'':'<b>'+display(v,compact)+'</b>')+'</button>';
 }
 function calendar(delta){
   const {month,scope,tab,rate}=state,year=+month.slice(0,4),mo=+month.slice(5,7);
   const legend={partial:false};
   const tile=(label,start,end,compact=false)=>renderTile(label,start,end,compact,legend);
   const five=scope===1;
   let name=year+'年'+mo+'月',grid='',first=month,last=monthEnd(month);
   if(tab===0){
     const offset=(new Date(month).getUTCDay()+6)%7;
     const week=['一','二','三','四','五','六','日'].slice(0,five?5:7);
     grid='<div class="pgrid '+(five?'five':'seven')+'">'+week.map(x=>'<small>周'+x+'</small>').join('');
     const size=Math.ceil((offset+Number(last.slice(-2)))/7)*7;
     for(let j=0;j<size;j++){
       if(five&&j%7>=5)continue;
       const d=R.dayAdd(month,j-offset);
       grid+=d<month||d>last?'<span aria-hidden="true"></span>':tile(String(+d.slice(-2)),d,d,!five);
     }
     grid+='</div>';
   }else if(tab===1){
     first=since(year+'-01-01');last=cap(year+'-12-31');name=year+' 年';
     grid='<div class="pgrid multi">';
     for(let i=+first.slice(5,7)-1;i<+last.slice(5,7);i++)grid+=tile(i+1+' 月',iso(year,i,1),iso(year,i+1,0));
     grid+='</div>';
   }else if(tab===2){
     const y=+today.slice(0,4);
     name='年度记录';first=y+'-01-01';last=today;
     grid='<div class="pgrid multi">';
     for(let i=y;i>=+firstDay.slice(0,4);i--)grid+=tile(i+' 年',i+'-01-01',i+'-12-31');
     grid+='</div>';
   }else{
     name='区间变动';first=state.start;last=state.end;
     grid='<div class="pgrid multi">'+[7,14,30,90,180,365].filter(n=>L.day(1-n)>=firstDay).map(n=>tile('近 '+n+' 天',L.day(1-n),today)).join('')+
       btn('perfPreset','自定义','pcell',5)+'</div>';
   }
   const sum=aggregate(first,cap(last)),canNext=last<today,canPrev=first>firstDay;
   const rest=tab<2&&!sum&&closureLabel(first,cap(last));
   const caption=rest?'截至 '+short(cap(last)):name+(sum?.partial?'已知小计':'合计');
   const subtotal=sum?delta(sum.amount)+(sum.annual!=null?'<small>年化 '+pct(sum.annual)+'</small>':''):
     rest?'本期尚无交易日':'—';
   const move=(i,label,disabled)=>'<button type="button" data-act="moveMonth" data-id="'+i+'" aria-label="'+label+'"'+(disabled?' disabled':'')+'>'+ic(i<0?'back':'next')+'</button>';
   const nav=tab<2?move(-1,'上'+(tab?'一年':'个月'),!canPrev)+'<label class="monthJump">'+name+
     '<input id="monthJump" type="month" min="'+firstDay.slice(0,7)+'" max="'+today.slice(0,7)+'" value="'+month.slice(0,7)+'" aria-label="跳转月份"'+(!canPrev&&!canNext?' disabled':'')+'></label>'+move(1,'下'+(tab?'一年':'个月'),!canNext):name;
   return '<section class="card perfCal" aria-label="估值变化日历">'+strip('perfTab',tabs,tab)+
     '<div class="spread calBar">'+strip('perfMode',['变动额','年化率'],+rate,'pseg')+'<div class="calNav">'+nav+'</div></div>'+
     grid+(tab<2?'<div class="calFoot"><span>'+caption+'</span>'+subtotal+'</div>':'')+
     '<div class="calKey">'+(sum?sum.count+' 天有记录 · '+(sum.estimate?'含估算 · ':''):'')+
       (five?'北京时间 · 周一至周五':scope===3?'美东时间':'含周末')+(legend.partial?' · 圆点表示仅部分数据':'')+'</div></section>';
 }
 function render(section,delta){
   firstDay=R.calendarStart(db);
   if(firstDay>L.day())return head('估值变化日历')+empty('账本的起始月份还未到');
   if(!state||today&&today!==L.day())reset();
   if(state.start<firstDay||state.month<firstDay)reset();
   prepare();
   const {start,end,scope,preset}=state,result=aggregate(start,end);
   const closed=!result&&closureLabel(start,end);
   const current=start===today;
   const ny=Market.usSession();
   const session=ny&&ny<today&&current&&ny>=firstDay&&db.securities?.some(t=>Market.key(t).startsWith('us'))?entry(ny)?.groups[2]:null;
   const shortcut=session?btn('usLive','美东 '+ny.slice(5)+' 盘中 · '+(session.rows.length?(session.missing.length?'部分 ':'')+signed(session.total):'查看报价')+' ›','soft full mt'):'';
   const dates=start===end?end:start+' 至 '+end;
   const titleText=scope===5?labels[scope]:scope?labels[scope]+'估值变动':'全账本估值变动';
   const actions=btn('allocation','持仓分析 '+ic('next'));
   const custom=preset===5?'<div class="card perfRange"><label>起始日<input type="date" id="perfFrom" value="'+start+'" min="'+firstDay+'" max="'+today+'"></label>'+
     '<label>截止日<input type="date" id="perfTo" value="'+end+'" min="'+firstDay+'" max="'+today+'"></label>'+btn('perfApply','查看','soft')+'</div>':'';
   const options=presets.slice();
   if(firstDay===mon(today))options[3]='';
   if(L.day(-364)<firstDay)options[4]='';
   const pull=WealthUI.canRead()&&(!db.returnBasis||!db.returnBasis.closes.some(b=>b.day===L.day(-1)));
   const prompt=btn('wealthRead','从表格补齐估值依据 '+ic('next'),'soft full mt');
   return head('估值变化日历',btn('quotes','估值与汇率'))+'<div class="perf" data-ledger-day="'+today+'">'+
     strip('perfPreset',options,preset,'pPresets')+custom+
     '<section class="card folioTotal perfHero"><div class="spread"><strong>'+titleText+'</strong>'+actions+'</div>'+
     '<small>'+dates+'</small>'+(closed?'<div class="marketRest">'+esc(closed)+'</div>':
     '<div class="perfNum"><div class="total">'+(result?delta(result.amount):'—')+'</div>'+
     '<span class="pRate">单利年化 <b>'+pct(result?.annual)+'</b></span></div>'+
     '<small>'+(result?(result.partial?'已知部分':'人民币合计')+(result.estimate?' · 含估算':'')+(result.annual==null?' · 年化依据不足':''):'这段时间还没有估值记录')+'</small>')+
     (!scope&&result?'<small class="wrap">期初净资产'+(result.opening.estimated?'（估算）':'')+' '+money(result.base)+
       (result.opening.estimated?' · 依据 '+result.opening.at+' 净资产':'')+(result.base<=0?' · 非正数不折算年化':'')+'</small>':'')+
     '</section>'+shortcut+(pull?prompt:'')+
     strip('perfScope',labels,scope,'pScopes')+calendar(delta)+
     title('变动明细',btn('portfolio','持仓明细 '+ic('next')))+
     '<div class="list valGroups">'+contribution(start,end).map(g=>section(g,current)).join('')+'</div>'+
     '<div class="spread perfTools">'+btn('quotes',Pricing.summary()+ic('next'),'quoteStatus wrap')+
     (!db.demo&&typeof App.priceHistory==='function'&&SheetUI.enabled()?btn('pastQuotes','<span id="pastStatus">'+esc(Pricing.historyNote()||'补历史行情')+'</span>'):'')+'</div>'+
     (!pull&&WealthUI.canRead()?prompt:'')+
     '<details class="how"><summary>估值变化和年化怎么算</summary>'+
     '<p>从账本起始月 '+firstDay+' 开始统计。更早的收盘价、净值及汇率只作期初参考，不计入变动额或年化天数。</p>'+
     '<p>全账本汇总五项。空白和横线不当作零。A 股按北京时间，美股按美东交易日。休市不计缺失行情，股息和结息按实际日期单列。历史用未复权收盘价差乘期初股数，按已登记的买卖倒推股数。同日成交按成交价计入价差。首次记录以前按持仓不变估算，未登记的分红和费用可能造成差额。</p>'+
     '<p>基金按净值日计入。银行理财优先按银行收益日列示。两次已知净值之间沿用前值，估值变动为零，整段变化暂计在后一个净值日。最新净值之后仍待披露。核对银行明细后替换对应的暂计金额。定存从起息日算到到期前一天。余额宝按已登记发放金额计入。以上均不增加流水。</p>'+
     '<p>汇率变动＝留存外币的牌价变动＋换汇成交差额。前日净额含外币现金、投资市值，扣除同币种负债。缺少盘点时，用相邻记录、已记流水和历史市值推算。点开币种可逐日核对。</p>'+
     '<p>留存部分用前日净额扣掉当天卖出的期初外币，乘两天中行现汇卖出价之差，再除以 100。卖出部分用实际到账人民币减去前日折算值。新买入用当日折算值减去实际付款。当日买卖同一笔外币，按实际收付差额计算。外币互换只在转出币种列一次。只认两端金额可核对的交易，不重复计本金。</p>'+
     '<p>每 100 单位外币的人民币牌价取自汇率吧留存的中行北京时间 23:00 采样。当天采样前用最新牌价暂估。其他外币资产的价格变动按当日卖出价折算。缺牌价不计入。</p>'+
     '<p>单利年化＝期间变动额 ÷ 期初金额 × 365 ÷ 区间自然日数。全账本优先用前日净资产。缺少完整快照时，用邻近快照或当前净资产，按已知流水和估值变动推算期初，缺失的牌价、收支或估值会影响估算。全账本含交易的日期仍按期初净资产折算。汇率用期初各币种净额折人民币后绝对值之和，其余分类用期初市值。A 股含可识别的券商现金。短期年化可能很大，不能预测未来收益。资料不足时显示横线。</p></details></div>';
 }

 const palette={'银行理财':'#4355cc','A 股':'#00876a','定存':'#ee7818','余额宝':'#af42b6','基金':'#159ece','美股':'#d53450','现金及活期':'#d4aa19','货币基金':'#78a634','其他投资':'#677589'};
 function walletRows(items){
   return items.map(w=>'<div class="walletPiece"><div class="spread"><span>'+esc(w.fund)+'</span><b class="num">'+money(w.amount)+'</b></div>'+
     '<small>'+esc(w.date)+' · 七日年化 '+w.annual.toFixed(4)+'%</small></div>').join('');
 }
 function wallet(){
   const items=R.allocation(m).groups.find(x=>x.key==='余额宝')?.rows;
   if(!items)return '';
   return '<details class="wallet"><summary>余额宝 · 已含在账户</summary>'+items.map(x=>wide(x.name,money(x.value))+walletRows(x.wallet)).join('')+
     '<small>金额按截图日列示，七日年化不作当日入账依据。</small></details>';
 }
 function holding(x,total){
   const t=x.t,b=t?.purchase||x.origin;
   let info='';
   if(t)info='<small class="fund">'+esc(t.c)+' · '+Dashboard.units(t,x.ccy)+'</small>';
   const income=t?.wm&&R.latestIncome(m,t,L.day());
   if(income)info+=wide(short(income.paid)+' 银行最新收益',signed(income.payout,x.ccy));
   if(x.cost!=null){
     const gain=L.round(x.gain??(x.value-x.cost));
     const days=b?R.span(b.start,(x.at||Market.latest(t).at).slice(0,10)):0;
     const ann=R.annual(gain,x.cost,days);
     info+=wide('成本',money(x.cost,x.ccy))+wide('持仓收益',signed(gain,x.ccy))+
       (ann!=null?wide((b.estimated?'估算 · ':'')+days+' 天单利年化',pct(ann)):'');
     if(b)info+='<small class="fund">'+esc(b.start)+' 起 · 截至 '+esc((x.at||Market.latest(t).at).slice(0,10))+'</small>';
   }
   if(x.term){
     const d=Wealth.daily(x.term);
     info+=wide('预计利息',money(x.term.interest,x.ccy))+wide('存期单利年化',pct(R.annual(x.term.interest,x.value,d.days)))+
       '<small>'+x.term.start+' 至 '+x.term.end+'</small>';
   }
   if(x.wallet?.length)info+=walletRows(x.wallet);
   return '<article class="assetPart"><div class="posTop"><strong class="wrap">'+esc(x.name)+'</strong><b class="num">'+money(x.cny)+'</b></div>'+
     '<div class="spread"><small>'+esc(x.bank||'')+(x.ccy!=='CNY'?' · '+money(x.value,x.ccy):'')+'</small><small>占比 '+(x.cny*100/total).toFixed(2)+'%</small></div>'+info+'</article>';
 }
 const currencyNames={CNY:'人民币',USD:'美元',JPY:'日元',HKD:'港币',KRW:'韩元'};
 const currencyColors={CNY:'#d53450',USD:'#4355cc',JPY:'#e69d0a',HKD:'#00876a',KRW:'#af42b6'};
 const filters=[new Set(),new Set()];
 const optionName=key=>byCurrency?key:currencyNames[key]||key;
 function filterSheet(options){
   const entries=options.map(key=>'<button class="allocationOption" data-act="toggleAllocation" data-id="'+esc(key)+'" aria-pressed="'+!filters[+byCurrency].has(key)+'">'+
     '<i>'+ic('check')+'</i>'+esc(optionName(key))+(!byCurrency?'<small>'+esc(key)+'</small>':'')+'</button>').join('');
   return '<dialog id="allocationSheet" aria-labelledby="allocationTitle"><section><div class="spread"><strong id="allocationTitle">选择'+(byCurrency?'资产类型':'币种')+'</strong>'+
     '<div>'+btn('allocationAll','全选')+btn('allocationNone','清空')+'</div></div><div class="allocationOptions">'+entries+'</div>'+
     '<div class="allocationFooter">'+btn('allocationReset','重置','soft')+btn('allocationApply','确定','primary')+'</div></section></dialog>';
 }
 function closeFilter(apply=false){
   const sheet=$('#allocationSheet');
   if(!sheet?.open)return false;
   if(sheet.dataset.closing)return true;
   sheet.dataset.closing='1';
   const finish=()=>{
     if(!sheet.isConnected)return;
     sheet.close();
     if(apply){
       filters[+byCurrency]=new Set([...sheet.querySelectorAll('[aria-pressed=false]')].map(x=>x.dataset.id));
       selected='';goto(page,false);
       $('.allocationTrigger')?.focus({preventScroll:true});
     }
   };
   const anim=Motion.panel(sheet.firstElementChild,true);
   if(anim)anim.finished.then(finish,finish);else finish();
   return true;
 }
 function filterAction(k,d){
   const sheet=$('#allocationSheet');
   if(!sheet)return false;
   if(k==='allocationFilter'){
     for(const el of sheet.querySelectorAll('.allocationOption'))el.setAttribute('aria-pressed',!filters[+byCurrency].has(el.dataset.id));
     sheet.querySelector('.primary').disabled=false;
     delete sheet.dataset.closing;
     sheet.oncancel=e=>{e.preventDefault();closeFilter()};
     sheet.onclick=e=>{if(e.target===sheet)closeFilter()};
     sheet.showModal();Motion.panel(sheet.firstElementChild);
     return true;
   }
   if(!sheet.open)return false;
   if(sheet.dataset.closing)return true;
   if(k==='allocationApply')return closeFilter(true);
   for(const el of sheet.querySelectorAll('.allocationOption')){
     if(k==='toggleAllocation'&&el.dataset.id===d)el.setAttribute('aria-pressed',el.getAttribute('aria-pressed')!=='true');
     if(['allocationReset','allocationAll','allocationNone'].includes(k))el.setAttribute('aria-pressed',k!=='allocationNone');
   }
   sheet.querySelector('.primary').disabled=!sheet.querySelector('[aria-pressed=true]');
   return true;
 }
 function allocation(){
   const {groups,total,options,chosen}=R.distribution(m,byCurrency,filters[+byCurrency]);
   const top=head('持仓分析',btn('portfolio','持仓明细'))+
     '<div class="portfolioScope">'+strip('cashScope',['资产类型分布','币种分布'],+byCurrency,'pseg')+'</div>';
   if(!options.length)return top+empty('暂无可分析的资产');
   const full=chosen.length===options.length;
   const unit=byCurrency?'资产类型':'币种';
   const summary=full?'全部'+unit:chosen.length&&chosen.length<=2?chosen.map(optionName).join('、'):'已选 '+chosen.length+' 种'+unit;
   const label=byCurrency?'币种配置':'资产配置';
   const header='<div class="allocationHead"><strong>'+label+'</strong><button class="allocationTrigger" data-act="allocationFilter" aria-haspopup="dialog"><span>'+esc(summary)+'</span>'+ic('next')+'</button></div>';
   const footer=filterSheet(options);
   if(!total)return top+header+empty('当前筛选没有持仓')+footer;
   const focus=groups.find(g=>g.key===selected);
   const color=g=>(byCurrency?currencyColors:palette)[g.key]||'#677589';
   const name=g=>byCurrency?currencyNames[g.key]||g.key:g.key;
   let offset=0;
   const arcs=groups.map(g=>{
     const size=g.total*100/total;
     const arc='<circle cx="80" cy="80" r="65" pathLength="100" fill="none" stroke="'+color(g)+'" stroke-width="'+
       (g===focus?24:19)+'" stroke-dasharray="'+(size-(groups.length===1?0:Math.min(.48,size*.12)))+' 100" stroke-dashoffset="'+(-offset)+
       '" opacity="'+(!focus||g===focus?1:.28)+'" transform="rotate(-90 80 80)" data-act="pickAsset" data-id="'+esc(g.key)+'"/>';
     offset+=size;return arc;
   }).join('');
   const legend=groups.map(g=>'<button class="assetKey" data-act="pickAsset" data-id="'+esc(g.key)+'" aria-pressed="'+(focus===g)+'">'+
     '<svg viewBox="0 0 12 12"><rect width="12" height="12" rx="3" fill="'+color(g)+'"/></svg><span>'+esc(name(g))+(byCurrency?'<small>'+esc(g.key)+'</small>':'')+'</span>'+
     '<b>'+money(g.total)+(byCurrency?'<small>'+money(g.original,g.key)+'</small>':'')+'</b><small>'+(100*g.total/total).toFixed(2)+'%</small></button>').join('');
   const details=(focus?[focus]:groups).map(g=>title(esc(name(g)),'<span class="num">'+money(g.total)+'</span>')+list(g.rows.map(x=>holding(x,total)).join(''))).join('');
   return top+'<section class="card distribution">'+header+
     '<div class="assetRing"><svg viewBox="0 0 160 160" role="img" aria-label="'+label+'占比">'+arcs+'</svg>'+
     btn('allAssets','<small>'+esc(focus?name(focus):full?'总资产':'所选资产')+'</small><strong class="num">'+money(focus?.total??total)+'</strong><small>'+
     (focus?(100*focus.total/total).toFixed(2)+'% · 全部':'折合人民币')+'</small>','ringCenter')+'</div>'+legend+'</section>'+
     '<p class="hint">'+(byCurrency?'金额上行为折合人民币，下行为原币。':'')+'按所选资产的人民币市值计算占比，不含负债和往来。</p>'+details+footer;
 }
 function choose(start,end,preset=-1){
   if(!Market.validDate(start)||!Market.validDate(end)||start>end||end>today||R.span(start,end)>1095)throw Error('请选择不超过三年且不晚于今天的区间');
   if(start<firstDay)throw Error('估值记录从 '+firstDay+' 开始');
   Object.assign(state,{start,end,preset,month:mon(end)});
 }
 function act(k,d){
   if(k==='allocation'){byCurrency=false;filters.forEach(x=>x.clear());selected='';goto('allocation');return true}
   if(page==='allocation'){
     if(filterAction(k,d))return true;
     if(k==='cashScope')byCurrency=!!+d;
     else if(!['allAssets','pickAsset'].includes(k))return false;
     selected=k==='pickAsset'&&selected!==d?d:'';
     goto(page,false);return true;
   }
   if(page!=='valuation')return false;
   switch(k){
    case 'usLive':{
      const day=Market.usSession();
      if(day&&day>=firstDay){choose(day,day,-1);state.scope=3;state.tab=0}
      break;
    }
    case 'pastQuotes':Pricing.historyRequest(true);return true;
    case 'perfPreset':{
      const i=+d;
      if(i===5){state.preset=i;break}
      const f=i===4?{start:L.day(-364),end:today}:Period.dates(i?presets[i]:'今天',today);
      choose(since(f.start),f.end,i);state.tab=0;break;
    }
    case 'perfApply':choose($('#perfFrom').value,$('#perfTo').value,5);break;
    case 'pickPeriod':{
      const [a,b]=d.split('|');choose(a,cap(b),a===today?0:-1);break;
    }
    case 'moveMonth':{
      const y=+state.month.slice(0,4),i=+state.month.slice(5,7)-1;
      state.month=mon(since(cap(iso(y,i+(state.tab?12:1)*Number(d),1))));break;
    }
    case 'perfScope':state.scope=+d;break;
    case 'perfMode':state.rate=!!+d;break;
    case 'perfTab':state.tab=+d;break;
    default:return false;
   }
   goto(page,false);return true;
 }
 document.addEventListener('change',e=>{
   if(e.target.id!=='monthJump'||!e.target.value)return;
   const d=e.target.value+'-01';
   if(Market.validDate(d)&&d>=firstDay&&d<=today){state.month=d;goto(page,false)}
   else e.target.value=state.month.slice(0,7);
 });
 return {closeFilter,flows,changeLine,changeDetails,act,render,reason,reset,pct,itemName,allocation,wallet};
})();
