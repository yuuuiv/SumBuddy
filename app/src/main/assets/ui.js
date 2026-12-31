'use strict';
const $=s=>document.querySelector(s), view=$('#view'),nav=$('#nav'),L=Ledger;
let db=null,m=null,page='home',draft=[],review=null,source='',tip='',pending=[],keyImport=null,mode='friends',pair='',term='',filter='全部',timer,chosen=null,original='',homeText='',working=false;
const paths={
 book:'M5 3h14v9a2 2 0 0 0 0 4v5H5v-5a2 2 0 0 0 0-4z M9 7h6M9 10h4M8 16h1m3 0h1m3 0h.2',
 pen:'M12 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8M10 14l1-4L19 2l3 3-8 8zM20 12v7a1 1 0 0 1-1 1h-3',
 list:'M8 5h12M8 12h12M8 19h12M3 5h.5M3 12h.5M3 19h.5',
 peers:'M9 4a4 4 0 1 0 .01 8A4 4 0 0 0 9 4M2 20v-2a5 5 0 0 1 5-4h4a5 5 0 0 1 5 4v2M16 4a4 4 0 0 1 0 8m2 2q4 1 4 6',
 asset:'M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15v12H5a2 2 0 0 1-2-2V6M21 12h-5a2 2 0 0 0 0 4h5z',
 set:'M10.5 2.5h3q.65 0 .82.65l.39 1.5 1.8 1.04 1.5-.44q.65-.2.98.37l1.5 2.6q.33.56-.15 1.03L19.2 10.4v3.2l1.14 1.15q.48.47.15 1.03l-1.5 2.6q-.33.57-.98.37l-1.5-.44-1.8 1.04-.39 1.5q-.17.65-.82.65h-3q-.65 0-.82-.65l-.39-1.5-1.8-1.04-1.5.44q-.65.2-.98-.37l-1.5-2.6q-.33-.56.15-1.03L4.8 13.6v-3.2L3.66 9.25q-.48-.47-.15-1.03l1.5-2.6q.33-.57.98-.37l1.5.44 1.8-1.04.39-1.5q.17-.65.82-.65Z M15.25 12a3.25 3.25 0 1 0-6.5 0 3.25 3.25 0 1 0 6.5 0Z',
 funnel:'M4.1 4.5h15.8c.85 0 1.27 1.02.69 1.64L14 13.1v4.45c0 .35-.18.67-.47.85l-2.5 1.55c-.5.31-1.14-.05-1.14-.64V13.1L3.41 6.14c-.58-.62-.16-1.64.69-1.64Z',
 img:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2zM3 17l5-5 4 4 4-5 5 5M15 7h.1',
 next:'M9 5l7 7-7 7',back:'M20 12H4m7 7-7-7 7-7',in:'M19 5 5 19M5 6v13h13',out:'M5 19 19 5M6 5h13v13',
 move:'M3 7h17l-4-4M21 17H4l4 4',check:'M4 12l5 5L20 6',lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2M8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 plus:'M12 4v16M4 12h16',x:'M5 5l14 14M5 19 19 5',down:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
 box:'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7 5l9 4'
};
const ic=k=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(x,c='CNY')=>(x<0?'−':'')+({CNY:'¥',JPY:'JP¥',USD:'$',KRW:'₩',HKD:'HK$'}[c]||'')+Math.abs(x).toLocaleString('en-US',{minimumFractionDigits:['JPY','KRW'].includes(c)?0:2,maximumFractionDigits:2});
const signed=(x,c='CNY')=>(x>0?'+':'')+money(x,c);
const num=(x,c)=>`<span class="num">${money(x,c)}</span>`;
const btn=(id,label,cls='link',d='')=>`<button type="button" data-act="${id}" data-id="${esc(d)}" class="${cls}">${label}</button>`;
const head=(name,extra='',back='back')=>`<header><div class="row">${btn(back,ic('back')+'<span>返回</span>')}<h2>${esc(name)}</h2></div>${extra}</header>`;
const title=(s,extra='')=>`<div class="spread section"><h2>${s}</h2>${extra}</div>`;
const seal=`<span class="pill ok">${ic('lock')}本机账本</span>`;
const brand=`<span class="brand">${appMark('b',true)}SumBuddy</span>`;
const tear='<div class="tear"><div></div></div>';
const note=(s,b=false)=>`<div class="note mt ${b?'warn':''}">${s}</div>`;
const empty=s=>`<div class="empty">${s}</div>`;
const slot=(s,v)=>`<div class="slot"><span class="wrap">${s}</span><b class="wrap">${v}</b></div>`;
const list=s=>`<div class="list">${s}</div>`;
const action=(a,b,c,i,k='next')=>btn(a,`<span class="flex wrap"><strong>${b}</strong><small>${c}</small></span>${ic(k)}`,'item',i);
const rowActions=(back,go,text)=>`<div class="bar">${btn(back,'返回','soft')}${btn(go,text,'primary')}</div>`;
const dt=s=>s===L.day()?'今天':s===L.day(-1)?'昨天':esc(s);
function toast(s){
 const el=$('#toast');clearTimeout(timer);el.hidden=!s;el.textContent=s;
 if(!s)return;
 Motion.toast(el);timer=setTimeout(()=>el.hidden=true,s.length<=12?2000:3800);
}
const pages=[['home','pen','记账'],['history','list','流水'],['friends','peers','往来'],['assets','asset','资产'],['settings','set','设置']];
// Navigation state never enters the ledger. Cache positions, not form data.
const Navigation=(()=>{
 const stack=[],tabs=new Map();
 let active=false;
 const root=p=>pages.some(([name])=>p===name);
 function remember(){
  const expanded=Array.from(document.querySelectorAll('#view details'),(x,i)=>x.open?i:-1).filter(i=>i>=0);
  return {page,y:window.scrollY||0,expanded,mode,sales:page==='friends'?Sales.location():null};
 }
 function enter(to,tabClick,forward){
  if(!active){active=true;return null}
  if(page===to)return null;
  const frame=remember();
  if(root(page))tabs.set(page,frame);
  const index=stack.findIndex(entry=>entry.page===to);
  let restore=null;
  if(forward&&root(page)&&root(to)){
    if(index>=0)stack.splice(index,1);
    stack.push(frame);
  }else if(index>=0)restore=stack.splice(index)[0];
  else if(root(to)){
    while(stack.length&&!root(stack[stack.length-1].page))stack.pop();
    if(root(page))stack.push(frame);
    restore=tabs.get(to);
  }else stack.push(frame);
  if(to==='friends'&&!forward&&restore&&(tabClick||!root(page))){
    mode=restore.mode;Sales.restoreLocation(restore.sales);
  }
  return restore;
 }
 function previous(fallback,exclude=[]){
  for(let i=stack.length-1;i>=0;i--)if(!exclude.includes(stack[i].page))return stack[i].page;
  return fallback;
 }
 function clear(){stack.length=0;tabs.clear();active=false}
 return {enter,previous,clear};
})();
function goto(p,top=true,tabClick=false,forward=false){
 if(!db&&!['unlock','historyCode','import','restore','localForm','localReview'].includes(p))p='unlock';
 const point=Navigation.enter(p,tabClick,forward);
 const prior=Motion.capture(page,p);
 if(p!==page&&!$('#toast').hidden)toast('');
 page=p;if(db&&!m)m=L.replay(db);
 const tab=pages.find(a=>a[0]===p);
 nav.innerHTML=tab?`<i class="navCursor" data-at="${pages.indexOf(tab)}" aria-hidden="true"></i>`+pages.map(([k,i,t])=>btn('tab',`<b>${ic(i)}</b>${t}`,k===p?'selected':'',k)).join(''):'';
 view.className=tab?'':'solo';
 let html=({termList:WealthUI.listPage,termEdit:WealthUI.editor,wealthReview:WealthUI.review,tradeLog:TradeUI.log,tradeEdit:TradeUI.editor,tradeReview:TradeUI.review,tradeSheet:TradeUI.sheet,undoTrade:TradeUI.undoPage,
 home,bankCard,worth:Dashboard.worth,portfolio:Dashboard.portfolio,valuation:Dashboard.valuation,allocation:PerformanceUI.allocation,repay:Dashboard.repay,repayDetail:Dashboard.repayDetail,sheet:SheetUI.panel,sheetLink:SheetUI.panel,xyShip:Sales.shipment,xyChoose:Sales.choose,subs:SubUI.overview,subEditor:SubUI.editor,subPlan:SubUI.planReview,subPayment:SubUI.payment,subReceipt:SubUI.payReview,history:historyPage,friends,assets,settings,edit,review:preview,detail:RecordUI.detail,unlock,restore,historyCode:Restore.entry,import:unlock,backup,export:outbox,undo,ai:inbox,quotes:LocalUI.pricePage,localForm:LocalUI.render,localReview:LocalUI.reviewLocal,mark:markPage,markPreview:markPage,categories:categorySettings,catEditor:editCategory,oneCat:singleCategory,oldCats:recommendPage,leave})[p]();
 if(tab){
   const count=pending.length;
   html=`<header>${p==='home'?brand:`<h1>${tab[2]}</h1>`}${count?btn('read','待看草稿 '+count+ic('next'),'pill'):db.demo?'<span class="pill">演示账本</span>':seal}</header>`+html;
 }
 view.innerHTML=html;if(p==='home')resizeEntry();
 if(['edit','localForm','subPayment'].includes(p))FxUI.mount();

  nav.querySelector('.selected')?.setAttribute('aria-current','page');
 document.querySelectorAll('input[type="date"]').forEach(input=>{
    const shell=document.createElement('span'),show=document.createElement('span');shell.className='calendar';show.setAttribute('aria-hidden','true');show.className='dateText';
    const paint=()=>show.textContent=input.value||(input.id==='sd'?'日期未定':'不限');paint();input.parentNode.insertBefore(shell,input);shell.append(input,show);input.addEventListener('input',paint);input.addEventListener('change',paint);
  });
  if(p==='mark'&&!markDraft&&markEntry&&$('#markInput')){
    $('#markInput').value=markEntry.price;$('#markDate').value=markEntry.date;
    $('#markDate').dispatchEvent(new Event('input'));
 }
 if(point){
    const details=document.querySelectorAll('#view details');
    for(const i of point.expanded)if(details[i])details[i].open=true;
    window.scrollTo({top:point.y,left:0,behavior:'instant'});
  }else if(top)window.scrollTo({top:0,left:0,behavior:'instant'});
 if(p==='settings')size();
 Motion.show(prior,p);
 if([`assets`,`home`,`quotes`,`portfolio`,`valuation`].includes(p))setTimeout(Pricing.check,50);
 if(p==='valuation')setTimeout(()=>Pricing.historyRequest(),120);
}
function unlock(){return page==='import'?Restore.password():LocalUI.onboarding()}

function restore(){
 const d=keyImport,t=L.totals(L.replay(d));
 const wm=(d.securities||[]).filter(x=>x.wm);
 const valuations=wm.length?title('理财净值 · 按份额核对')+list(wm.map(x=>{const v=d.positions[x.g],n=Market.aum(x),delta=L.round(n-v.value);
   return slot(esc(Market.name(x,v))+'<small class="fund">'+esc(x.c)+' · '+esc(Market.latest(x).at)+'<br>'+Dashboard.units(x,v.ccy)+'</small>',money(n,v.ccy)+(delta?'<small class="fund">较快照 '+signed(delta,v.ccy)+'</small>':''));}).join('')):'';
 if(patchOnly?.file)return SubUI.mergePreview();
 if(patchOnly)return head('补充持仓明细')+list(slot('证券及理财',d.securities.length+' 项')+slot('保留已有流水',L.replay(d).history.length+' 条')+slot('净资产',num(t.net)))+valuations+note('按份额和净值更新估值，不计收支。只补入与原账本匹配的持仓资料，保留本机流水。')+rowActions('cancelImport','restore','确认补充');
 return head('导入预览')+`<div class="card"><h2>${d.demo?'演示数据':'账本快照'} · ${esc(d.asof)}</h2>
 ${slot('含朋友往来的净资产',num(t.net))}${slot('记账账户',d.accounts.length+' 个')}${slot('流水记录',L.replay(d).history.length+' 条')}${slot('待收订单',d.orders.length+' 笔')}</div>`+Restore.warning()+SubUI.plansPreview(d.subscriptions)+valuations+
 (db?note('导入会替换整个本机账本，未备份的本机改动将丢失。请先保存加密备份。',true)+check('我已核对，允许替换本机账本'):note('资产估值以快照日期为准。设备断网时可以正常记账。'))+rowActions('cancelImport','restore','确认导入');
}
function check(s){return `<label class="check"><input type="checkbox" id="ack"><span>${s}</span></label>`}
const receivedLabel=t=>t.amount==null?'转入额待核对':signed(t.amount,t.ccy);
const flowMemo=r=>r.order&&r.memo?.startsWith('闲鱼 · ')?r.memo.replace(/^闲鱼 · \d+ · /,'闲鱼 · '+r.order+' · '):r.memo||r.type;
function transferDetail(r){
 const t=r.incoming;
 return `<div class="transferDetail"><div><small>转出 · ${esc(r.account)}</small><strong>−${money(r.amount,r.ccy)}</strong></div>
 <div><small>转入 · ${esc(t.account)}</small><strong>${receivedLabel(t)}</strong></div></div>`;
}
function item(r,i,full=false){
 i=r.id;
 const move=L.grouped.includes(r.type)&&!r.accrual,inc=L.positive.includes(r.type)||r.type==='转入'||!!r.pending;
 const k=move?'move':inc?'in':'out';
 if(r.incoming){
  const t=r.incoming;
  return btn('detail',`<span class="flex"><strong class="clamp">${esc(r.memo||r.type)}</strong><small>${full?esc(r.category||'未分类'):dt(r.date)} · ${esc(r.type)}</small></span>
   <span class="transferPair"><span>${esc(r.account)}</span><b>−${money(r.amount,r.ccy)}</b><span>${esc(t.account)}</span><b>${receivedLabel(t)}</b></span>`,'item transferItem',i);
 }
 return btn(r.pending?'xyFocus':'detail',`<span class="icon ${k}">${ic(k)}</span><span class="flex"><strong class="clamp">${esc(flowMemo(r))}</strong><small>${full?esc(r.category||"未分类"):dt(r.date)} · ${esc(r.account)}</small></span>
 <span class="money ${inc&&!move?'positive':''}">${move?'':inc?'+':'−'}${money(r.amount,r.ccy)}<small>${esc(r.pending?'已发货':r.booked?'闲鱼收入':r.basis?r.account:r.type)}${full&&L.splitTypes.includes(r.type)?"，自付 "+money(-r.net):""}</small></span>`,'item',r.pending||i);
}
function home(){
 const t=L.totals(m);
 return Dashboard.flow()+`<div class="ticket blot"><div class="ticketTop">
 <div class="spread"><h2>记一笔</h2><small id="entryDay">${L.day()}</small></div>
 <textarea rows="1" id="entry" class="entry" aria-label="描述这笔收支" maxlength="22000" placeholder="午饭 32 元，用微信支付">${esc(homeText)}</textarea></div>
 <div class="capture">${btn('pic',ic('img')+'选截图')}${btn('manual',ic('pen')+'手动填单')}${btn('parse','生成预览 '+ic('next'),'primary')}</div></div>
 <div class="card wealthHome">
 ${Dashboard.balances(t)}${Dashboard.projection(t)}
 ${Dashboard.movement()}</div>
 <div class="xyHome">${btn('openPeers',ic('peers')+'朋友往来','soft')}${SheetUI.enabled()&&!db.demo?btn('sheet',ic('move')+'同步表格','soft'):''}</div>
 ${SubUI.summary()}${Dashboard.reminders()}
 ${title('最近流水',btn('history','全部 '+ic('next')))}
 ${list(m.history.slice(-5).reverse().map((r,i)=>item(r,m.history.length-i-1)).join('')||empty('还没有流水'))}`;
}
function resizeEntry(){
 const x=$('#entry');if(!x)return;
 x.style.height='32px';x.style.height=Math.min(135,Math.max(x.scrollHeight,32))+'px';
}
let range=Period.empty(),rangeOpen=false,limit=50,basisMode='收付实现';
const bases=['收付实现','权责发生'];
function basisBar(selected,entry=false){
 return `<div class="picker basisBar" role="group" aria-label="记账口径"><i aria-hidden="true" class="basisThumb" data-at="${selected===bases[1]?1:0}"></i>${bases.map(b=>`<button type="button" class="${selected===b?'selected':''}" data-act="${entry?'draftBasis':'flowBasis'}" data-id="${b}" aria-pressed="${selected===b}">${b}</button>`).join('')}</div>`;
}
function rangeName(){
 if(range.start===range.end)return range.start||'全部日期';
 return (range.start||'最早')+' 至 '+(range.end||'今天');
}
function historyRows(){
 const accrual=basisMode==='权责发生';
 const result=PerformanceUI.flows(range,term);
 const {rows,inc,out,net,neutral,missing}=result;
 const filtered=term.trim()||range.start||range.end||['category','type','account','ccy','flow','origin','min','max'].some(k=>range[k]);
 const clear=filtered&&!rangeOpen?btn('reset',ic('x')+'清除筛选','clearFilters'):'';
 const summary=`<section class="summary flowSummary"><div class="resultsHead"><span>${rangeName()} · ${rows.length} 笔</span>${clear}</div><div class="figures">
 <div>收入<b class="positive">${money(inc)}</b></div><div>支出<b>${money(out)}</b></div><div>结余<b>${signed(net)}</b></div></div>
 ${PerformanceUI.changeDetails(result.changes)}<details class="how"><summary>人民币个人收支${neutral?'，另有 '+neutral+' 笔不计收支':''}${missing?'，'+missing+' 笔待核对':''}</summary>${accrual?'应收应付按发生日计入，后续结算不重复计算。闲鱼按发货日计净额，到账后按实收修正。缺发货日的待收只列在全部日期，已到账的沿用到账日。':'按实际收付款日期计算，未结应收应付和闲鱼待收不计入。'}分摊只算自己的份额，退款计入流入，内部转账、还款与结清本金不计收支。余额宝利息仅计入理财估值，付款与退款照常统计。日期含首尾两天。按日期或收支方向可汇总估值，搜索或筛选具体流水时只统计匹配流水。分类统计仅含流水。</details>${rows.length?categoryStats(result):''}</section>`;
 if(!rows.length){
   const other=!accrual&&filtered&&Period.run(Period.project(db,m,'权责发生'),db.history.length,range,term);
   const switchBasis=other&&other.rows.length?btn('flowBasis','查看权责发生的 '+other.rows.length+' 笔'+ic('next'),'link','权责发生'):'';
   return summary+'<div class="noFlows">'+ic('list')+'<span>'+(switchBasis?'暂无实际收付款':filtered?'没有匹配的流水':'暂无流水')+'</span>'+switchBasis+'</div>';
 }
 let last=null;
 return summary+list(rows.slice(0,limit).map(([r,i])=>{const x=r.date===last?'':`<div class="dateLine">${esc(r.date||'发货日期待核实')}</div>`;last=r.date;return x+item(r,i,true)}).join(''))+(rows.length>limit?btn('more','再看 50 笔','soft full mt'):'');
}
const distinct=a=>[...new Set(a.filter(Boolean))];
function historyPage(){
 const choices=['今天','本周','本月','近7天','近30天','上月','今年','全部'];
 const pickerF=(name,k,a)=>`<label>${name}<select id="f_${k}">${option('','不限',range[k])+a.map(v=>option(v,v,range[k])).join('')}</select></label>`;
 const boxF=(name,k,t='date')=>`<label>${name}<input type="${t}" id="f_${k}" value="${esc(range[k])}" ${t==='date'?'max="'+L.day()+'"':'inputmode="decimal" placeholder="不限"'}></label>`;
 const summary=['category','type','account','ccy','flow','origin'].map(k=>range[k]).filter(Boolean);
 if(range.min||range.max)summary.push((range.min||'0')+' 至 '+(range.max||'不限')+' 原币');
 const advanced=rangeOpen?`<div class="card conditions"><h3>筛选流水</h3><div class="two">
 ${boxF('开始日期','start')}${boxF('结束日期','end')}
 ${pickerF('收支方向','flow',['收入','支出','不计收支','待核对'])}${pickerF('分类','category',categoryList())}
 ${pickerF('交易类型','type',distinct([...L.types,...(basisMode==='权责发生'?['闲鱼待收']:[]),...m.history.map(r=>r.type)]))}${pickerF('账户','account',distinct([...m.accounts.map(a=>a.n),...(basisMode==='权责发生'?['闲鱼待收']:[]),...m.history.map(r=>r.account)]))}
 ${pickerF('币种','ccy',distinct([...Object.keys(db.rates),...m.history.map(r=>r.ccy)]))}${pickerF('来源','origin',['导入记录','本机新增'])}
 ${boxF('最低金额（原币）','min','text')}${boxF('最高金额（原币）','max','text')}</div><div id="rangeError" role="alert"></div>
 <div class="bar">${btn('reset','重置','soft')}${btn('filters','取消','soft')}${btn('applyRange','应用筛选','primary')}</div></div>`:'';
 return basisBar(basisMode)+`<div class="row tools"><input type="search" aria-label="搜索流水" placeholder="搜索金额、账户、订单或备注" id="search" value="${esc(term)}"><button type="button" class="filterControl${rangeOpen||summary.length?' engaged':''}" data-act="filters" aria-expanded="${rangeOpen}">${ic('funnel')}<span>${rangeOpen?'收起':'筛选'}</span>${summary.length?'<b>'+summary.length+'</b>':''}</button></div>
 <div class="dates">${choices.slice(0,3).map(t=>btn('period',t,range.preset===t?'selected':'',t)).join('')}${btn('filters','自选日期',range.preset==='自选'?'selected':'')}</div>
 ${rangeOpen?'<div class="dates">'+choices.slice(3).map(t=>btn('period',t,range.preset===t?'selected':'',t)).join('')+'</div>':''}
 ${advanced}${summary.length?'<div class="hint wrap">'+esc(summary.join('、'))+'</div>':''}
 <div id="matches">${historyRows()}</div>`;
}
function undo(){
 const last=db.batches[db.batches.length-1];
 return head('撤回预览')+list(last.rows.map(r=>slot(esc(r.memo||r.type),money(r.amount,r.ccy))).join(''))+note('会恢复这组操作之前的余额、往来和订单。'+(last.renewal?'若未另改周期或扣款日，将同时恢复上一期续费日期。':'')+'若已同步，须另行核对线上记录。',true)+check('我确认要撤回这组本机记录')+rowActions('back','revert','确认撤回');
}
function friends(){
 const t=L.totals(m),f=mode==='friends';
 const names=[...new Set(m.friends.map(v=>v.person))];
 const header=`<div class="picker basisBar" role="group" aria-label="往来类型"><i aria-hidden="true" class="basisThumb" data-at="${f?0:1}"></i>
 <button type="button" data-act="peers" class="${f?'selected':''}" aria-pressed="${f}">朋友往来</button>
 <button type="button" data-act="sales" class="${f?'':'selected'}" aria-pressed="${!f}">闲鱼待收 · ${m.orders.length}</button></div>`;
 if(!f)return header+Sales.panel();
 return header+Dashboard.friends(t)+title('未结往来',btn('local-friend',ic('plus')+'登记往来'))+
 (names.map(n=>{
   const rows=m.friends.map((f,i)=>[f,i]).filter(([o])=>o.person===n);
   const byCurrency=new Map();
   for(const [entry] of rows){
     const c=entry.ccy||'CNY';
     const signedUnits=Math.sign(entry.remain)*L.payable(entry,c);
     byCurrency.set(c,L.round((byCurrency.get(c)||0)+signedUnits));
   }
   const net=rows.length>1?'<small>'+[...byCurrency].map(([c,x])=>
     '<span>'+(x>=0?'净收':'净付')+' '+money(Math.abs(x),c)+'</span>').join('')+'</small>':'';
   const heading=`<div class="peerName"><strong class="wrap">${esc(n)}</strong>${net}</div>`;
   return list(heading+rows.map(([o,i])=>btn('friend',`<span class="flex wrap">${esc(o.title)}${o.basis?'<small>'+esc(o.basis)+'</small>':''}</span><span class="money ${o.remain>0?'positive':'negative'}">${o.remain>0?'收':'付'} ${money(L.payable(o,o.ccy),o.ccy)}${o.ccy&&o.ccy!=='CNY'?'<small>折合 '+money(Math.abs(o.remain))+'</small>':''}</span>${ic('next')}`,'item',o.id)).join(''));
 }).join('')||empty('没有未结往来'))+closedFriends();
}
function closedFriends(){
 const rows=m.projects.filter(f=>!f.remain);
 if(!rows.length)return '';
 return '<details class="closedProjects"><summary>已结清 · '+rows.length+'</summary>'+
   list(rows.map(f=>action('peerRecord',esc(f.title),esc(f.person),f.id)).join(''))+'</details>';
}
function checkBalances(){
 const rows=['支付宝余额','余额宝可用','余额宝攒着'].map(name=>m.accounts.find(a=>a.n===name&&a.ccy==='CNY'&&!a.debt));
 if(!rows[1]&&!rows[2])return '';
 const total=rows[1]&&rows[2]?'<small>余额宝合计 '+money(L.round(rows[1].b+rows[2].b))+'</small>':'';
 const reconcile=SheetUI.enabled()&&!db.demo&&db.sheet14?btn('sheet','核对表格'+ic('next')):'';
 return title('支付宝与余额宝',reconcile)+list(rows.filter(Boolean).map(a=>accountRow(a,m.accounts.indexOf(a))).join('')+
   (total?'<div class="balanceTotal">'+total+'</div>':''));
}
let bankIndex=-1;
function cardNumber(a){
 return Reader.cardNumber(db,a);
}
function accountRow(a,i){
 const digits=cardNumber(a);
 const text=esc(a.n)+(a.debt?' · 待还':'');
 const numbered=digits?`<small class="cardDigits">${digits.replace(/(.{4})(?=.)/g,'$1 ')}</small>`:'';
 return btn('bankCard',`<span class="flex wrap">${text}</span><b>${num(a.b,a.ccy)}</b>${ic('next')}${numbered}`,'slot accountRow',i);
}
function bankCard(){
 const a=m.accounts[bankIndex];
 const rows=m.history.filter(r=>r.account===a.n||r.incoming?.account===a.n).slice().reverse();
 return head('账户详情')+list(slot('账户',esc(a.n))+slot(a.debt?'待还':'余额',num(a.b,a.ccy)))+
  (a.debt?Dashboard.ruleLink(a,bankIndex):'')+
  `<div class="card mt"><label>银行卡号（选填）<input id="cardNumber" class="cardDigits" value="${cardNumber(a)}" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="输入完整卡号"></label>
  <p class="hint">保存后显示完整卡号，识别借记卡消费时按尾号匹配。清空后保存可移除。</p></div>`+
  note('仅保存在本机加密账本和加密备份中，不参与 Google 表格同步或变更导出。请勿填写密码或安全码。')+
  rowActions('back','saveCard','保存')+
  (rows.length?title('账户流水','<small>'+rows.length+' 笔</small>')+list(rows.map(r=>item(r)).join('')):'');
}
function saveCard(){
 if(page!=='bankCard')return;
 const a=m.accounts[bankIndex],number=$('#cardNumber').value.normalize('NFKC').replace(/[\s-]/g,'');
 if(number&&!/^\d{12,19}$/.test(number))throw Error('请填写完整的 12 至 19 位卡号，或清空后保存');
 const localCards=(db.localCards||[]).filter(x=>x.account!==a.n);
 if(number||a.cardNumber)localCards.push({account:a.n,number});
 persist({...db,localCards});
 goto(Navigation.previous('assets'));
 toast(number?'已在本机保存完整卡号':'已移除卡号');
}
function assets(){
 const t=L.totals(m);
 return `<div class="ticket"><div class="ticketTop"><small>净资产 · 含朋友往来</small><div class="total">${money(t.net)}</div><small>${Pricing.summary()}</small></div>
 <div class="ticketBody worthBase">${slot('账户净额',num(t.cash))}${Dashboard.peerLink(t)}</div></div>`+
 `<div class="localTop">${btn('local-account',ic('plus')+'添加账户','soft')}${btn('quotes',ic('asset')+'估值与汇率','primary')}</div>`+Dashboard.assets()+checkBalances()+Dashboard.expected(t)+
 title('记账账户',`<small>${m.accounts.length} 个</small>`)+list(m.accounts.map(accountRow).join(''));
}

function option(v,t,cur){return `<option value="${esc(v)}"${v===cur?' selected':''}>${esc(t)}</option>`;}
function picker(label,field,vals,now,placeholder='请选择'){
 return `<label>${label}<select data-k="${field}">${option('',placeholder,now)}${vals.map(x=>Array.isArray(x)?option(x[0],x[1],now):option(x,x,now)).join('')}</select></label>`;
}
const field=(title,k,v,type='text',attrs='')=>`<label>${title}<input data-k="${k}" type="${type}" value="${esc(v)}" ${attrs}></label>`;
let rideOptions=[];
function ridePicker(){
 if(!rideOptions.length)return '';
 const picked=rideOptions.filter(x=>draft.includes(x.form)).length;
 const booked=rideOptions.filter(x=>x.ride.booked).length;
 const open=$('#rideChoices')?.open??true;
 return '<details class="rideChoices card" id="rideChoices"'+(open?' open':'')+'><summary>交通卡消费'+
   '<small>识别 '+rideOptions.length+' 笔 · '+(booked===rideOptions.length?'已记 '+booked:'已选 '+picked)+' 笔</small></summary>'+
   rideOptions.map(({ride,form},i)=>{
     const active=draft.includes(form);
     const stamp=esc((ride.date||'日期待核')+' '+ride.transitTime);
     const state=ride.booked?'已记':active?ic('check'):'';
     return '<button type="button" data-act="ride" data-id="'+i+'" aria-pressed="'+active+'"'+(ride.booked?' disabled':'')+'>'+
       '<span>'+state+'</span><time>'+stamp+'</time>'+(ride.amount?num(+ride.amount):'<span class="num">待核</span>')+'</button>';
   }).join('')+'</details>';
}
function toggleRide(index){
 const item=rideOptions[index];
 if(!item||item.ride.booked)return;
 const pos=draft.indexOf(item.form);
 if(pos>=0)draft.splice(pos,1);
 else{
   if(draft.length>=12)return toast('一次最多核对 12 笔');
   const after=rideOptions.slice(index+1).find(x=>draft.includes(x.form));
   draft.splice(after?draft.indexOf(after.form):draft.length,0,item.form);
 }
 edited=true;
 goto('edit',false);
}
function edit(){
 const change=RecordUI.edit(),projects=change?.available||m.friends;
 return (change?head('编辑账单'):head('核对草稿',btn('add',ic('plus')+'加一笔')))+
 (original?`<details><summary>查看识别文字</summary><pre>${esc(original)}</pre></details>`:'')+
 ridePicker()+
 draft.map((r,i)=>{
 const regular=['收入','支出'].includes(r.type),accrual=regular&&r.basis==='权责发生';
 const xy=r.type==='闲鱼到账',fr=r.type.startsWith('往来'),split=L.splitTypes.includes(r.type);
 const acc=m.accounts.find(x=>x.n===r.account);
 const moving=r.type==='转账',dest=m.accounts.find(x=>x.n===r.target);
 const leg=r.legCcy||dest?.ccy||'';
 const claim=fr&&projects.find(x=>x.id===r.target);
 const unit=xy?'CNY':r.ccy||acc?.ccy||(claim&&!claim.paidInCny?claim.ccy:'')||(accrual||fr?'CNY':'');
 const destinations=m.accounts.filter(a=>a.n!==r.account&&!!a.debt===(r.type==='还款')&&
   (moving?(!leg||a.ccy===leg):(!unit||a.ccy===unit))).map(a=>[a.n,a.n+' · '+a.ccy]);
 const choices=fr&&claim?FxUI.options.filter(([c])=>c==='CNY'&&!claim.paidInNative||c===claim.ccy&&!claim.paidInCny):FxUI.options;
 const wallets=m.accounts.filter(a=>(!unit||a.ccy===unit)&&(!moving||!a.debt)&&(!(xy||fr)||!a.debt&&a.k!=='定期存款')).map(a=>[a.n,a.n+' · '+a.ccy]);
 const o=xy&&Corrections.order(db,r.order);
 const fixed=change?.metadata;
 const linked=change&&(fr||xy);
 const typeField=change&&change.opts.length===1?'<label>类型<input disabled value="'+esc(r.type)+'"></label>':picker('类型','type',change?.opts||L.types.map(t=>t==='闲鱼到账'?[t,'闲鱼已到账']:t),r.type);
 return `<div class="card mt" data-index="${i}"><div class="spread"><h3>${draft.length>1?'第 '+(i+1)+' 笔':'交易明细'}</h3>${draft.length>1?btn('remove',ic('x')+'移除','link',i):change?'<span class="pill">修改原记录</span>':'<span class="pill">尚未写入</span>'}</div>
 ${r.notice?note(esc(r.notice),true):''}
  ${regular&&(!change||change.canRebase)?basisBar(accrual?bases[1]:bases[0],true):''}
  ${accrual&&!change?`<p class="hint">先记${r.type==='收入'?'应收':'应付'}，实际收付时在「往来」结算。${SheetUI.enabled()&&db.sheet14?'同步时可预览往来与结算，确认后写入表格。':'先保存到本机。'}</p>`:''}
 <div class="two">${typeField}${field('交易日期','date',r.date,'date',`max="${L.day()}"`)}</div>
 ${fixed?note('这条旧记录缺少完整的账户分录，可修改日期、分类和备注。')+slot('原金额',num(r.amount,r.ccy)):''}
 ${xy&&linked?slot('订单编号',esc(r.order)):xy&&(m.orders.length||draft.length>1)?picker('闲鱼订单','order',m.orders.map(o=>[o.id,o.id+' · '+o.title+' · '+money(o.net)]),r.order):''}
 ${xy&&!linked&&!r.order&&draft.length===1?btn('xyNewPaid',ic('plus')+'补登记已到账订单','soft full mt'):''}
 ${o?note(o.tier==='无忧卖'?'无忧卖费率至少 2%，请按收款明细填写实收，入账时不再扣费。':esc(o.tier)+' · 实付 '+money(o.gross)+' − 手续费 '+money(o.fee)+' = 预计 '+money(o.net)+'。填实收额，不再扣费。'):''}
 ${fr&&linked&&!change.canRetarget?slot('结算项目',esc(claim?claim.person+' · '+claim.title:r.target)):fr?picker('结算项目','target',projects.filter(f=>(f.remain>0)===(r.type==='往来收款')).map(f=>[f.id,f.person+' · '+f.title+' · '+money(L.payable(f,f.ccy),f.ccy)]),r.target):''}
 ${fixed?'':`${accrual?field('往来对象','person',r.person,'text','maxlength="40" placeholder="对方昵称或机构"'):''}
 <div class="${xy?'':'two'}">${xy?'':picker(fr?'结算币种':moving?'转出币种':'币种','ccy',choices,unit,accrual||fr?'请选择':'跟随账户')}
 ${field((xy?'实际收到':fr?'本次结算':moving?'转出金额':'金额')+' · '+esc(unit||'原币'),'amount',r.amount,'text',['JPY','KRW'].includes(unit)?'inputmode="numeric" maxlength="10" placeholder="整数"':'inputmode="decimal" maxlength="13" placeholder="0.00"')}</div>
 ${accrual?'':picker(L.positive.includes(r.type)?'收款账户':moving?'转出账户':'扣款账户','account',wallets,r.account,'选择实际收付款账户')}
 ${!accrual&&unit&&!wallets.length?btn('local-account',ic('plus')+'添加 '+unit+' 账户','soft mt full',unit):''}
 ${moving&&!change?.cross?`<div class="two">${picker('转入币种','legCcy',FxUI.options,leg,'跟随账户')}${unit&&leg&&unit!==leg?field('实际转入 · '+esc(leg),'legAmount',r.legAmount??'','text',['JPY','KRW'].includes(leg)?'inputmode="numeric" placeholder="整数"':'inputmode="decimal" placeholder="0.00"'):'<label>转入金额<input disabled placeholder="'+(unit&&leg?'同转出金额':'先选两端币种')+'"></label>'}</div>`:''}
 ${change?.cross?field('实际转入 · '+esc(change.input.incoming.ccy),'legAmount',r.legAmount,'text','inputmode="decimal"'):''}
 ${['转账','还款'].includes(r.type)?change?.cross?slot('转入账户',esc(r.target)):picker('转入账户','target',destinations,r.target):FxUI.panel(r,unit,acc)}
 ${claim?.ccy&&claim.ccy!=='CNY'?note('项目还剩 '+money(claim.nativeRemain,claim.ccy)+'，按原约定折合 '+money(Math.abs(claim.remain))+'。结算按项目原汇率冲减待结款。'):''}
 ${split?field(r.type==='指定分摊'?'朋友各自金额 · 余款归自己':r.type==='AA'?'朋友昵称 · 加上自己均摊':'朋友昵称 · 只在朋友间均摊','split',r.split,'text',`placeholder="${r.type==='指定分摊'?'甲=80、乙=120':'甲、乙'}"`):''}
`}
 ${categoryPicker(r,i)}
  ${xy&&!change?'':field('项目或备注'+(split||accrual?' · 必填':''),'memo',r.memo,'text','maxlength="200" placeholder="如晚餐、演出票"')}</div>`;
 }).join('')+`<div id="formerror" role="alert"></div>`+(draft.length?btn('review',(change?'预览修改 ':'查看将发生的改动 ')+ic('next'),'primary full mt'):
   note(rideOptions.every(x=>x.ride.booked)?'上面列出的消费已入账。如有漏识别，点右上角「加一笔」补录。':'请选择要登记的消费'));
}
function preview(){
 if(RecordUI.edit())return RecordUI.preview();
 const {r,mine,feedback,before,after}=review.results[0];
 if(review.results.length!==1||!L.splitTypes.includes(r.type))return standardPreview();
 const self=L.round(mine/r.amount*100);
 return head('改动预览')+`<section class="ticket"><div class="ticketTop">
 <div class="spread"><h2>自己承担</h2><small>${esc(r.date)}</small></div>
 <div class="total">${money(mine,r.ccy)}</div>
 <progress aria-label="自己承担的比例" value="${self}" max="100"></progress>
 <div class="spread"><small>实付 ${money(r.amount,r.ccy)}</small><small>朋友合计 ${money(L.round(r.amount-mine),r.ccy)}</small></div></div>
 <div class="ticketBody"><div class="spread"><h3 class="wrap">${esc(r.memo)}</h3><small class="wrap">${esc(labelOf(r))}</small></div>${feedback.map(([n,a,b,c])=>slot(esc(n),`<em>${money(a,c)} →</em> ${money(b,c)}`)).join('')}</div></section>`+
 title('净资产变化')+list(slot('计入朋友应收后',signed(L.round(after.net-before.net)))+slot('确认后净资产',num(after.net)))+
 (review.warnings.length?note(review.warnings.map(esc).join('<br>'),true)+check('我已核对提示'):'')+
 rowActions('edit','commit','确认记账');
}

function standardPreview(){
 const first=review.results[0].before,last=review.results[review.results.length-1].after;
 return head('改动预览')+`<div class="ticket"><div class="ticketTop"><div class="spread"><p>确认后 · 本机净资产</p><span class="barcode"></span></div>
 <div class="total">${money(last.net)}</div><small>本次变化 ${signed(L.round(last.net-first.net))}　共 ${review.results.length} 条流水</small></div>${tear}
 <div class="ticketBody">${slot('写入前',num(first.net))}${slot(review.results.some(q=>q.r.accrual||q.r.basis)?'现金变化':'个人净收支',signed(L.round(review.results.some(q=>q.r.accrual||q.r.basis)?last.cash-first.cash:review.results.reduce((a,q)=>a+q.r.net,0))))}</div></div>`+
 review.results.map(({r,feedback,mine})=>`<div class="card mt"><div class="spread"><h3>${esc(r.type)} · ${esc(r.date)}</h3><b>${num(r.amount,r.ccy)}</b></div><p class="hint wrap">${esc(labelOf(r))} · ${esc(r.memo||r.account)}</p>
 ${r.legCcy?transferDetail(r):''}
 ${r.ccy!=='CNY'&&r.bookFx&&!['转账','还款'].includes(r.type)?slot('折算依据',FxUI.label(r))+slot('折合人民币',num(L.round(r.amount*r.bookFx)))+(r.settledCny?slot('冲减往来',num(r.settledCny)):''):''}
 ${r.ccy!=='CNY'&&!r.basis&&r.bookFx&&Math.abs(Market.activeFX(m,m.accounts.find(a=>a.n===r.account))-r.bookFx)>1e-9?note('本笔折合金额按所选汇率固定。账户余额保留原币，净资产按账户估值汇率计算。'):''}
 ${r.basis?note('权责发生 · 只登记'+r.account+'，现金余额不变。'):r.accrual?note('结算往来，只在收付流水中计入本次金额。'):''}
  ${L.splitTypes.includes(r.type)?slot('自己承担',num(mine,r.ccy)):''}
 ${feedback.map(([t,a,b,c])=>slot(esc(t),`<em>${money(a,c)} →</em> ${money(b,c)}`)).join('')}</div>`).join('')+
 (review.warnings.length?note(review.warnings.map(esc).join('<br>'),true)+check('我已核实提示，确定这笔需要入账'):'')+
 '<p class="hint">先保存到本机。需要同步时请到设置操作。</p>'+rowActions('edit','commit','确认记账');
}
let edited=false;
function leave(){return head('放弃修改？')+note('返回会丢失手动修改的草稿。已记入账本的内容不受影响。',true)+btn('edit','继续核对','primary full mt')+btn('discard','放弃本次修改','danger full mt')}
let patchOnly=false,markIndex=-1,markPart=-1,markDraft=null,markEntry=null;
const localUnits=x=>Number(x).toLocaleString('en-US',{maximumFractionDigits:9});

const markedSecurity=()=>db.securities?.[markPart];
function markPage(){
 const p=m.positions[markIndex],t=markedSecurity();
 if(t){
  const current=Market.latest(t);
  return head(t.wm?'核对份额净值':'核对持仓单价')+`<div class="card"><h2>${esc(Market.name(t,p))}</h2>${slot(esc(t.c),localUnits(t.q)+' '+Insights.unit(t))}${slot((t.wm?'上次净值 · ':'上次单价 · ')+esc(current.at),current.p.toFixed(6))}${slot('上次市值',num(Market.aum(t),p.ccy))}
  ${markDraft?slot((t.wm?'新净值 · ':'新单价 · ')+esc(markDraft.date),Market.unitPrice(t,markDraft.p))+slot('核对后市值',num(markDraft.value,p.ccy))+slot('估值变动',signed(L.round(markDraft.value-Market.aum(t)),p.ccy)):
  `<label>${t.wm?'份额净值':'持仓单价'}<input id="markInput" type="text" inputmode="decimal" maxlength="14" placeholder="填写每份的价格"></label><label>估值日期<input type="date" id="markDate" min="${esc(current.at.slice(0,10))}" value="${L.day()}" max="${L.day()}"></label>`}</div>`+
  note('核对份额和估值日期。只更新估值，不增加收支。若份额有变化，请先核对持仓。')+
  (markDraft?rowActions('editMark','confirmMark','确认更新'):btn('previewMark','预览变动','primary full mt'));
 }
 return head('手动核对市值')+`<div class="card"><h2>${esc(p.product)}</h2>${slot('上次持仓金额',num(p.value,p.ccy))}${markDraft?slot('新持仓金额',num(markDraft.value,p.ccy))+slot('估值变动',signed(L.round(markDraft.value-p.value),p.ccy))+slot('估值日',esc(markDraft.date)):`<label>持仓金额（${esc(p.ccy)}）<input inputmode="decimal" id="markInput" placeholder="原币总金额"></label><label>估值日<input type="date" id="markDate" value="${L.day()}" max="${L.day()}"></label>`}</div>`+note('填写持仓总市值。只改估值，不计收支。若有买入、卖出或分红请另行核对，避免重复计入。')+(markDraft?rowActions('editMark','confirmMark','确认更新'):btn('previewMark','预览变动','primary full mt'));
}
let versionState='',availableTag='';
const currentVersion=()=>typeof App.version==='function'?App.version():'1.8.1';
function updatePanel(){
 if(typeof App.updatePage!=='function')return '';
 const v=esc(currentVersion());
 const desc=versionState==='busy'?'正在连接 GitHub…':versionState==='error'?'暂时无法检查，可重试或查看发布页':
   versionState==='new'?'可更新到 '+esc(availableTag):versionState==='current'?'已是最新正式版':'从 GitHub 获取最新正式版';
 return title('版本更新','<small>SumBuddy '+v+'</small>')+
   list(action('checkVersion','检查版本',desc,0,'down')+
   (versionState==='new'?action('downloadUpdate','下载 '+esc(availableTag),'SumBuddy.apk · ARM64 · 浏览器下载',0,'down'):'' )+
   action('latestRelease','查看发布页','更新说明和历史版本'))+
   note('下载 SumBuddy.apk 后选择「更新」。保留原应用和本机账本，建议先保存加密备份。检查版本不会同步账本。');
}
function settings(){
 const n=m.history.length-db.history.length;
 return appearancePanel()+title('账本')+list((SheetUI.enabled()&&!db.demo?action('sheet','同步 Google 表格','先查看差异，确认后才写入'):'')+(db.demo?action('local-new','创建自己的账本','结束试用，设置期初余额'):'')+action('local-account','添加账户','余额、外币现金或待还款')+action('subs','自动续费','查看预计扣款、核实订阅和登记实扣')+action('categories','账单分类','管理自定义分类、匹配关键词和旧账单')+action('export','导出流水与分类',n+' 条本机流水 · '+(db.categoryEdits||[]).length+' 条历史分类',0,'down')+action('backup','保存加密备份','完整账本，可在换机后恢复')+action('codeEntry','导入账本','解析历史码、导入备份或 AI 草稿')+action('ai','AI 与 MCP','粘贴草稿或通过 USB 接收'))+
 title('本机存储')+`<div class="card">${slot('加密账本','<span id="disk">读取中</span>')+slot('可清理缓存','<span id="cache">读取中</span>')}
 <p class="hint">截图在本机识别，不保存原图。持仓和汇率设置见「资产 → 估值与汇率」。</p>
 ${btn('clear','清理缓存','soft full mt')}</div>`+
 updatePanel()+
 note('设备丢失或卸载会失去本机账本。请定期备份。系统的「清除应用数据」会删除账本。')+list(action('local-privacy','本地数据说明','截图、备份和 USB 草稿'))+btn('local-erase','清除本机账本','danger full mt')+`<p class="hint">SumBuddy ${esc(currentVersion())}　中文识别使用 ML Kit</p>`;
}
function size(){
 if(!$('#disk'))return;
 const format=b=>b>1048576?(b/1048576).toFixed(2)+' MB':Math.ceil(b/1024)+' KB';
 const s=JSON.parse(App.space());$('#disk').textContent=format(s[0]);$('#cache').textContent=format(s[1]);
}
function inbox(){
 return head('AI 与 MCP')+`<div class="card"><h2>接收一份草稿</h2>
 <p class="hint">将 AI 整理的文字或 JSON 粘贴到记账页，也可以从聊天应用分享给 SumBuddy。只在预览后点确认才会入账。</p>
 ${btn('home','去粘贴','soft full mt')}</div>
 <div class="card mt"><h2>USB 草稿接收</h2>
 <p class="hint">仅用于已信任的电脑和配套 MCP 工具。开启后可在前台接收草稿，十分钟后或切到后台会关闭。不会传出余额、流水或原图。</p><div id="pairCode" class="key">${esc(pair)}</div>
 ${btn('pair',pair?'关闭接收':'开启接收','primary full')}</div>`+
 note('使用有线连接需手机已授权电脑的 USB 调试。也可不连接，直接粘贴草稿。');
}
function backup(){
 return head('保存加密备份')+`<div class="card"><h2>为这次备份设置密码</h2><p class="hint">至少 12 位英文字母或数字。请另外保管密码，遗失后无法恢复。</p><label>备份密码<input type="password" id="pw" maxlength="80" autocomplete="new-password"></label><label>再输一次<input type="password" id="rep" maxlength="80" autocomplete="new-password"></label>
 ${btn('saveBackup','保存 .zyb 文件','primary full mt')}${btn('copyCode','复制加密历史码','soft full mt')}<p class="hint">历史码含加密的完整账本。复制后会进入系统剪贴板，请与密码分开保管。账本较大时请保存文件。</p></div>`;
}
function outbox(){
 const n=m.history.length-db.history.length;
 const edits=db.categoryEdits?.length||0,orderCount=db.orders.filter(x=>x.local14||x.ship14).length;
 return head('导出流水与分类')+(db.demo?note('演示文件只用于测试，请勿同步到真实账本。',true):'')+`<div class="card"><small>自初始快照以来</small><div class="total">${n} 条流水</div>
 <p class="hint">另含 ${orderCount} 条订单和 ${edits} 条历史分类调整。按编号更新已有分类，重复编号不新增流水。导出不含期初余额和原始图片。</p></div>`+
 (n||edits||orderCount?title('交给授权的记账人')+list(m.history.slice(db.history.length).reverse().slice(0,8).map((r,i)=>slot(esc(r.memo||r.type),num(r.amount,r.ccy))).join(''))+
 (n>8?'<p class="hint">仅展示最近八笔，文件包含全部新增。</p>':'')+note('这是明文 JSON，包含账户昵称、金额和备注。请只发给有权限的接收者。',true)+btn('saveChanges','导出流水与分类','primary full mt'):empty('没有需要同步的变动'));
}
function sample(){
 const accounts=[['微信零钱',2000],['支付宝余额',500],['工资卡',3000],['零钱通',800],['现金',300],['信用卡',0,true],['外币账户',100,false,'USD']];
 return {v:1,demo:true,asof:L.day(),fxDate:L.day(),cash:7250,rates:{CNY:1,USD:6.5},accounts:accounts.map(([n,b,debt=false,ccy='CNY'])=>({n,b,debt,ccy})),orders:[{id:'1000000000000000123',gross:40,net:39.76,fee:.24,status:'已发货',tier:'普通',title:'演示 · 海报',account:'支付宝余额'}],friends:[{person:'小夏',title:'演示 · 车票',remain:20,id:'收｜小夏｜演示车票'}],history:[],batches:[]};
}

function start(rows,img='',correction=false,rides=[]){
 if(!correction)RecordUI.clear();
 original=img;tip='';review=null;edited=false;
 const form=r=>({date:L.day(),amount:'',type:'支出',account:'',target:'',memo:'',split:'',order:'',...r});
 rideOptions=rides.map(ride=>({ride,form:{...form(ride),_fixed:true}}));
 draft=rows.map(r=>rideOptions.find(x=>x.ride===r)?.form||form(r));
 for(const r of draft){if(r.category||correction)r._fixed=true;else setSuggestion(r,img)}
 goto('edit');
}
function persist(data){
 L.validate(data);
 if(!App.save(JSON.stringify(data)))throw Error('本机写入失败，请检查剩余空间。账本未更改');
 db=data;m=L.replay(db);
}
function clearDraft(){RecordUI.clear();review=null;original='';homeText='';draft=[];rideOptions=[];keyImport=null;tip=''}
function back(){
 if(working)return true;
 if(page==='allocation'&&PerformanceUI.closeFilter())return true;
 Motion.before('back');
 TradeUI.back();WealthUI.back();
 if(RecordUI.back()||SheetUI.back())return true;
 if(SubUI.back()||LocalUI.backLocal())return true;
 if(page==='oldCats')bulkSuggestions=[];
 if(page==='markPreview'){markDraft=null;goto(Navigation.previous('mark'));return true}
 if(page==='mark'){markDraft=null;markEntry=null}
 if(page==='edit'){
   if(edited){goto('leave');return true}
   RecordUI.clear();original='';draft=[];rideOptions=[];review=null;
 }
 if(['historyCode','restore','import'].includes(page)||(page==='unlock'&&db)){
   Restore.reset();goto(Navigation.previous(db?'settings':'unlock',['import','restore']));return true;
 }
 const prior=Navigation.previous(db&&page!=='home'?'home':'');
 if(!prior)return false;
 goto(prior,true,true);
 return true;
}
window.backAction=back;
function parse(s,pic=false,pairs=null){
 if(db&&!/^\s*[{[]/.test(s)&&TradeUI.receive(s))return;
 if(pic&&['portfolio','tradeLog'].includes(page))return toast('未识别到股票成交，请选择单笔成交截图或手动补录');
 if(db&&page!=='quotes'&&Sales.looksLike(s))return Sales.receive(s);
 if(page==='home'&&!/^\s*[{[]/.test(s)){
   try{if(SubUI.recognize(s))return}catch(e){return toast(e.message)}
 }
 if(pic){
   try{
     if(WealthUI.incomePhoto(s))return;
     const r=Market.photo(db,s,L.day());
     if(r?.initial)return WealthUI.photo(r.initial);
     if(r){if(db.manualMarks?.[r.g])throw Error('该持仓按总市值记录，请核对市值');markPart=(db.securities||[]).findIndex((t,i)=>r.preview.updated[i]!==t);markIndex=r.g;markEntry=null;markDraft=r.preview;return goto('mark')}
     if(page==='quotes')return toast('请选美元持仓详情或工银单日收益明细截图');
   }catch(e){return toast(e.message)}
 }
 try{
   const rides=[],rows=Reader.parse(s,m,pic,rides,pairs);
   start(rows,pic?s:'',false,rides);
 }
 catch(e){if(pic){homeText='';start([{notice:e.message}],s)}else toast(e.message)}
}
function checkAck(){if($('#ack')&&!$('#ack').checked)throw Error('请先核实并勾选确认')}
function act(a,d,button=null){
 if(working)return;
 Motion.before(a,button);
 if(PerformanceUI.act(a,d)||WealthUI.act(a,d)||RecordUI.act(a,d)||Dashboard.act(a,d)||Pricing.act(a)||SheetUI.act(a,d)||Sales.act(a,d))return;
 if(TradeUI.act(a,d)||SubUI.act(a,d))return;
 if(Restore.act(a))return;
 if(LocalUI.actLocal(a,d))return;
 switch(a){
 case 'back':return back();
 case 'fxChoice':return FxUI.choose(d,button);
 case 'bankCard':bankIndex=+d;return goto('bankCard');
 case 'saveCard':return saveCard();
 case 'latestRelease':return App.updatePage();
 case 'checkVersion':
   if(versionState==='busy')return;
   if(typeof App.checkVersion!=='function')return App.updatePage();
   versionState='busy';availableTag='';goto('settings',false);App.checkVersion();return;
 case 'downloadUpdate':if(versionState==='new')App.downloadUpdate();return;
 case 'theme':return switchTone(d);
 case 'appearanceTab':appearanceTab=d==='desktop'?'desktop':'theme';return goto('settings',false);
 case 'desktopIcon':return switchIcon(d);
 case 'autoTone':return switchTone(toneMode.startsWith('auto-')?document.documentElement.dataset.tone:'auto-'+toneMode);
 case 'categories':return goto('categories');
 case 'newCat':return enterCatEditor('categories');
 case 'modifyCat':return enterCatEditor('categories',+d);
 case 'quickCat':return enterCatEditor('edit',-1,+d);
 case 'newFromDetail':return enterCatEditor('oneCat');
 case 'saveCat':return saveCategory();
 case 'deleteCat':return saveCategory(true);
 case 'recategorize':return goto('oneCat');
 case 'saveOneCat':{
   persist(Categories.revise(db,m.history,[{id:m.history[chosen].id,category:$('#changeCat').value}]));
   goto('detail');toast('已更改分类，金额不变');return;
 }
 case 'oldCats':bulkSuggestions=Categories.suggestOld(db,m.history);return goto('oldCats');
 case 'selectAllCats':case 'selectNoCats':
   document.querySelectorAll('[data-suggestion]').forEach(el=>el.checked=a==='selectAllCats');return updateSelection();
 case 'confirmCats':{
   const picked=[...document.querySelectorAll('[data-suggestion]:checked')].map(x=>bulkSuggestions[+x.dataset.suggestion]);
   persist(Categories.revise(db,m.history,picked));bulkSuggestions=[];goto('categories');toast('已更新 '+picked.length+' 笔分类，金额不变');return;
 }
 case 'toggleCats':return Motion.expandCats(()=>{showCategoryTotals=!showCategoryTotals;$('#matches').innerHTML=historyRows()});
 case 'narrowCat':range.category=d;rangeOpen=false;limit=50;showCategoryTotals=false;return goto('history');
 case 'tab':case 'home':case 'assets':case 'settings':case 'history':case 'backup':case 'export':case 'ai':case 'undo':case 'edit':
   if(a==='tab'&&page===d){window.scrollTo(0,0);return}
   if(page==='home')homeText=$('#entry').value;
   goto(a==='tab'?d:a,true,a==='tab');return;

 case 'read':{const [kind,s,pairs]=pending.shift();homeText=kind==='draft'?s:'';parse(s,kind==='image',pairs);return}
 case 'manual':return start([{}]);
 case 'pic':homeText='';return App.pick();

 case 'pair':return App.pair();

 case 'sample':patchOnly=false;keyImport=sample();return goto('restore');
 case 'restore':checkAck();persist(keyImport);Pricing.reset();Restore.reset();LocalUI.reset();patchOnly=false;range=Period.empty();term='';rangeOpen=false;clearDraft();goto('home');App.ready();toast('账本已保存到本机');return;
   case 'filters':rangeOpen=!rangeOpen;return goto('history');
  case 'reset':showCategoryTotals=false;range=Period.empty();rangeOpen=false;term='';limit=50;return goto('history');
  case 'period':Object.assign(range,Period.dates(d,L.day()));rangeOpen=false;limit=50;return goto('history');
  case 'applyRange':{
   const f={...range};
   for(const key of Object.keys(f)){const el=$('#f_'+key);if(el)f[key]=el.value.trim()}
   if(f.start!==range.start||f.end!==range.end)f.preset='自选';
   const error=Period.error(f)||([f.start,f.end].some(s=>s>L.day())?'日期晚于今天':'');
   if(error){$('#rangeError').textContent=error;return;}
   range=f;rangeOpen=false;limit=50;return goto('history');
  }
  case 'quotes':return goto('quotes');
  case 'part':markEntry=null;markPart=+d;markIndex=markedSecurity().g;markDraft=null;return goto('mark');

  case 'mark':markEntry=null;markPart=-1;markIndex=+d;markDraft=null;return goto('mark');
  case 'editMark':if(page==='markPreview')return back();markDraft=null;return goto('mark');
  case 'previewMark':{
   markEntry={price:$('#markInput').value,date:$('#markDate').value};
   const t=markedSecurity();
   if(t){markDraft=Market.mark(db,t,$('#markInput').value.trim(),$('#markDate').value,L.day());return goto('markPreview')}
   const value=L.amount($('#markInput').value),date=$('#markDate').value;
   if(!Market.validDate(date)||date>L.day()||date<(db.manualMarks?.[markIndex]?.date||db.positions[markIndex].firstDate||db.asof))throw Error('请核对市值日期，不能早于原记录或晚于今天');
   markDraft={value,date};return goto('markPreview');
  }
  case 'confirmMark':{
   if(!markDraft||!['mark','markPreview'].includes(page))return;
   const next=markDraft.updated?{...db,securities:markDraft.updated}:{...db,manualMarks:{...db.manualMarks,[markIndex]:markDraft}};
   persist(Insights.track(m,next));markDraft=null;markEntry=null;goto(Navigation.previous('quotes',['mark']));toast('市值已核对');return;
  }

 case 'more':limit+=50;$('#matches').innerHTML=historyRows();return;
 case 'flowBasis':
   if(!bases.includes(d)||basisMode===d)return;
   basisMode=d;limit=50;
   if(page==='home'){const before=Motion.capture(page,page);$('#cashFlow').outerHTML=Dashboard.flow();Motion.show(before,page);return}
   if(d==='收付实现'){if(range.type==='闲鱼待收')range.type='';if(['应收款','应付款','闲鱼待收'].includes(range.account))range.account=''}
   return goto('history',false);
 case 'draftBasis':{
   if(!bases.includes(d))return;
   const idx=+button.closest('[data-index]').dataset.index;
   const r=draft[idx];
   if((r.basis||bases[0])===d)return;
   edited=true;r.basis=d;r.ccy=r.ccy||m.accounts.find(a=>a.n===r.account)?.ccy||'';r.account='';return goto('edit',false);
 }
 case 'parse':homeText=$('#entry').value;return parse(homeText);
 case 'ride':return toggleRide(+d);
 case 'discard':RecordUI.clear();edited=false;original='';draft=[];rideOptions=[];review=null;return goto(Navigation.previous('home',['edit','leave','review']));
  case 'remove':edited=true;draft.splice(+d,1);return goto('edit',false);
 case 'add':{
   if(draft.length>=12)throw Error('一次最多核对 12 笔');
   const first=rideOptions[0]?.ride;
   edited=true;
   draft.push({date:L.day(),account:'',type:'支出',amount:'',memo:'',order:'',target:'',split:'',
     ...(first?{account:first.account,category:'交通',ccy:'CNY',memo:'上海公共交通卡 · ',_fixed:true,notice:'在备注末尾补上时分秒，方便查重'}:{})});
   goto('edit',false);window.scrollTo(0,document.body.scrollHeight);return;
 }
 case 'review':try{
   const change=RecordUI.edit();
   review=change?Corrections.saveRow(db,m,change.id,draft[0]):L.preview(db,draft,App.id());
   return goto('review');
 }catch(e){$('#formerror').innerHTML=note(esc(e.message),true);$('#formerror').scrollIntoView({block:'center'});return}
 case 'commit':{
   if(!review||page!=='review')return;
   checkAck();
   if(RecordUI.edit()){
     if(db!==review.snapshot)throw Error('账本已变动，请重新预览');
     persist(review.data);clearDraft();goto('detail');toast('已修改原账单');return;
   }
   const next={...db,batches:[...db.batches,review.batch]};
   const msg=review.results.length+' 笔已记入本机';persist(next);clearDraft();goto(Navigation.previous('home',['edit','review','leave']));toast(msg);return;
 }
 case 'revert':{
   checkAck();if(page!=='undo'||!db.batches.length)return;
   const batch=db.batches[db.batches.length-1],raw=db.sheet14?.raw;
   if(batch.fromSheet||raw&&batch.rows.some(b=>{
     const f=raw[4]?.find(r=>r[17]===(b.basis?'AC-'+b.id:b.target));
     return b.basis?!!f:raw[0].some(t=>t[15]===(b.sheetId||b.id)||f&&b.sheetId==='FR-'+b.target&&t[15]==='FR-'+f[24]);
   }))throw Error('该组已有流水同步到表格，请先核对原表');
   persist(Subscriptions.undo(db));goto(Navigation.previous('history',['detail']));toast('已撤回，相关余额已恢复');return;
 }
 case 'peers':case 'sales':
   mode=a==='peers'?'friends':'sales';
   if(page!=='friends'&&a==='sales')Sales.restoreLocation({filter:'全部',query:''});
   return goto('friends',true,false,page!=='friends');
 case 'order':{
   const o=m.orders[+d];return start([{type:'闲鱼到账',account:o.account,amount:o.tier==='无忧卖'?'':o.net,order:o.id,memo:o.title}]);
 }
 case 'clear':return App.clearCache();
 case 'saveChanges':return App.exportChanges(JSON.stringify(L.handoff(db),null,2),L.day());
 case 'copyCode':case 'saveBackup':{
   const k=$('#pw').value;if(!/^[a-zA-Z0-9]{12,80}$/.test(k)||k!==$('#rep').value)throw Error('请两次输入相同密码，12 至 80 位英文字母或数字');
   $('#pw').value='';$('#rep').value='';App.backup(k,a==='copyCode');return;
 }
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;
 try{act(b.dataset.act,b.dataset.id,b)}catch(err){toast(err.message)}
});
document.addEventListener('input',e=>{
 const el=e.target;Sales.input(el);LocalUI.orderInputChanged(el);FxUI.input(el);if(el.dataset.k)edited=true;
 if(el.id==='entry'){homeText=el.value;resizeEntry()}
 if(el.id==='search'){term=el.value;limit=50;$('#matches').innerHTML=historyRows()}
 if(el.dataset.k&&el.tagName!=='SELECT')draft[+el.closest('[data-index]').dataset.index][el.dataset.k]=el.value;
});
document.addEventListener('change',e=>{
 const el=e.target,k=el.dataset.k;if(SubUI.change(el)||SubUI.patchChange(el)||LocalUI.change(el))return;if(el.hasAttribute('data-suggestion'))return updateSelection();if(!k)return;
 edited=true;const r=draft[+el.closest('[data-index]').dataset.index];r[k]=el.value;
 if(k==='category'){r._fixed=true;r._suggested=false;el.closest('label').querySelector('.suggested')?.remove();return}
 if(k==='memo'&&!r._fixed){
    setSuggestion(r,original);
    const box=el.closest('[data-index]').querySelector('.catField');
    if(box)box.outerHTML=categoryPicker(r,+el.closest('[data-index]').dataset.index);
 }
 if(el.tagName!=='SELECT')return;
 if(k==='ccy'){
   FxUI.reset(r);
   if(!r.ccy&&(r.type.startsWith('往来')||r.basis==='权责发生')){
     const f=(RecordUI.edit()?.available||m.friends).find(x=>x.id===r.target);
     r.ccy=f?.paidInNative?f.ccy:'CNY';
   }
   if(r.ccy&&m.accounts.find(x=>x.n===r.account)?.ccy!==r.ccy)r.account='';
   if(!RecordUI.edit()?.cross&&r.type==='还款'&&m.accounts.find(x=>x.n===r.target)?.ccy!==r.ccy)r.target='';
   if(r.type.startsWith('往来')){
     const f=(RecordUI.edit()?.available||m.friends).find(x=>x.id===r.target);
     if(f)r.amount=L.payable(f,r.ccy||'CNY');
   }
   if(!r.ccy)r.account='';
 }
 if(k==='account'){
   const c=m.accounts.find(x=>x.n===r.account)?.ccy;
   if(c&&r.ccy!==c){FxUI.reset(r);r.ccy=c}
   if(!RecordUI.edit()?.cross&&r.type==='还款'&&m.accounts.find(x=>x.n===r.target)?.ccy!==c)r.target='';
 }
 if(k==='type'){delete r.legCcy;delete r.legAmount}
 if(r.type==='转账'&&!RecordUI.edit()?.cross){
   if(k==='legCcy'&&m.accounts.find(a=>a.n===r.target)?.ccy!==r.legCcy)r.target='';
   if(k==='target')r.legCcy=m.accounts.find(a=>a.n===r.target)?.ccy||'';
   if(k==='account'&&r.target===r.account)r.target='';
   if(k==='ccy'||k==='legCcy'||!r.legCcy||r.legCcy===r.ccy)delete r.legAmount;
 }
 if(k==='type'&&['转账','还款'].includes(r.type))FxUI.reset(r);
 if(k==='type'&&(r.type==='闲鱼到账'||r.type.startsWith('往来'))){r.ccy='CNY';r.account='';FxUI.reset(r)}
 if(k==='type'){if(!['收入','支出'].includes(r.type))delete r.basis;r.target='';r.order='';r.split='';if(r.type==='闲鱼到账')r.account=LocalBook.wallets(m).includes('支付宝余额')?'支付宝余额':LocalBook.wallets(m)[0]||''}
 if(k==='order'){const o=m.orders.find(x=>x.id===r.order);if(o){r.amount=o.tier==='无忧卖'?'':o.net;r.memo=o.title;r.account=o.account}}
 if(k==='target'&&r.type.startsWith('往来')){
   const f=(RecordUI.edit()?.available||m.friends).find(x=>x.id===r.target);
   if(f){
     const c=f.paidInCny?'CNY':f.ccy||'CNY';
     if(!RecordUI.edit()||r.ccy!==c){FxUI.reset(r);r.ccy=c;r.amount=L.payable(f,c)}
     if(m.accounts.find(a=>a.n===r.account)?.ccy!==r.ccy)r.account='';
     if(!r.ownMemo)r.memo=f.title;
   }
 }
 if(k==='type'&&!r._fixed)setSuggestion(r,original);
 goto('edit',false);
});
window.receive=(key,s)=>{
 try{
   if(key==='versionResult'){
     availableTag=/^v\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s)?s:'';
     const old=currentVersion().split('.').map(Number);
     const diff=availableTag.slice(1).split('.').map((x,i)=>Number(x)-old[i]).find(x=>x!==0)||0;
     versionState=!availableTag?'error':diff>0?'new':'current';
     if(page==='settings')goto('settings',false);return;
   }
   if(WealthUI.receive(key,s)||TradeUI.onSheet(key,s)||Pricing.receive(key,s)||SheetUI.receive(key,s))return;
   if(Restore.receive(key,s))return;
   if(key==='appearance'){nightOn=s==='dark';paintTone();if(page==='settings')goto('settings',false);return}
   if(['error','unlocked','busy','image','transit'].includes(key))working=false;
   let pairs=null;
   if(key==='transit'){
     const scan=JSON.parse(s);s=scan.text;pairs=scan.pairs;key='image';
   }
   if(key==='unlocked'){
      toast('');const file=Returns.trimCache(L.validate(JSON.parse(s)));patchOnly=false;
      if(file.bundleUpdate&&db&&!db.demo){
        SubUI.buildMerge(file);
      }else if(file.priceSetup&&db&&!db.demo&&Market.compatible(db,file)){

        keyImport=Market.attach(db,file);patchOnly=true;
      }else{delete file.priceSetup;delete file.bundleUpdate;keyImport=file}
      goto('restore')
    }

   if(key==='toast'||key==='error'||key==='busy'){toast(s);if(key==='busy')working=!!s}
   if(key==='cache'){size();toast('缓存已清理，账本未变动')}
   if(key==='pair'){pair=s;if(page==='ai')goto('ai',false)}
   if(key==='draft'||key==='image'){
     toast('');
     if(db&&page==='friends'&&mode==='sales')return Sales.receive(s);
     if(db&&page==='subs'&&key==='image')return SubUI.recognize(s,true);
     if(db&&['quotes','portfolio','tradeLog'].includes(page)&&key==='image')return parse(s,true);
     if(db&&page==='home'&&!homeText.trim()){
       if(key==='draft')homeText=s;
       parse(s,key==='image',pairs);
     }else if(db&&key==='draft'&&page==='ai'){homeText=s;parse(s)}
     else {
       if(pending.length>=4){toast('请先处理之前的草稿');return}
       pending.push([key,s,pairs]);toast('已收到草稿，返回记账页查看');
       if(pages.some(x=>x[0]===page))goto(page,false);
     }
   }
 }catch(e){toast(e.message)}
};
try{
 const raw=App.load();
 if(raw==='ERROR')throw Error('本机账本读取失败，请恢复加密备份');
 if(raw)db=Returns.trimCache(L.validate(JSON.parse(raw)));
 goto(db?'home':'unlock');if(db)App.ready();
}catch(e){view.innerHTML=note(esc(e.message),true)+btn('file','选择加密备份','soft full mt')}
