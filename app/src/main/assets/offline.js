'use strict';
const LocalUI=(()=>{
 let origin='unlock',kind='',form={},proposed=null,extra='',previous='',snapshot=null;
 let correction='',priorForm=null,proposal=null;
 function beginCorrection(k,id){
   origin=page;kind=k;proposed=null;snapshot=db;extra='';correction=id;
   priorForm=k==='friend'?Corrections.peerDraft(db,id):Corrections.orderDraft(db,id);
   form={...priorForm};
   if(k==='order'&&!m.orders.some(o=>o.id===id))form.status='已发货';
   goto('localForm');
 }
 const presets=['微信零钱','支付宝余额','现金','银行卡'];
 const B=LocalBook;
 const names={new:'新建账本',account:'添加账户',holding:'登记持仓',fx:'更新汇率',friend:'登记往来',order:'登记闲鱼订单',receipt:'核对闲鱼到账',privacy:'本地数据说明',erase:'清除本机账本'};
 const input=(name,k,attr='')=>`<label>${esc(name)}<input id="ob-${k}" value="${esc(form[k]??'')}" ${attr}></label>`;
 const amountBox=(name,k='b',placeholder='0.00')=>input(name,k,`inputmode="decimal" maxlength="14" placeholder="${placeholder}"`);
 const select=(name,k,options)=>`<label>${esc(name)}<select id="ob-${k}">${options.map(v=>Array.isArray(v)?option(v[0],v[1],form[k]):option(v,v,form[k])).join('')}</select></label>`;
 const optional=(key,name)=>`<label class="check"><input type="checkbox" id="ob-${key}" ${form[key]?'checked':''}><span>${esc(name)}</span></label>`;
 const textBox=(name,k,ph,len=40)=>input(name,k,`maxlength="${len}" placeholder="${ph}" autocomplete="off"`);
 const orderInput=()=>input('闲鱼订单号','id','inputmode="numeric" autocomplete="off" placeholder="可粘贴 19 位订单编号"')+
   (!form.id&&form.channelHint&&kind==='receipt'?note('订单号未读全或两次识别不一致，请从闲鱼复制 19 位订单号。',true):'');
 const ccyNames={CNY:'人民币',USD:'美元',JPY:'日元',HKD:'港币',KRW:'韩元'};
 function begin(k,id=''){
   correction='';priorForm=proposal=null;
   origin=page;kind=k;proposed=null;snapshot=db;form={};extra='';
   switch(k){
     case 'new': form={on0:true,on1:true,on2:true};break;
     case 'account':case 'holding':form={ccy:k==='account'&&B.currencies.includes(id)?id:'CNY',type:'asset'};break;
     case 'friend':form={dir:'收',ccy:'CNY'};break;
     case 'fx':{
       if(!B.activeCurrencies(db).includes(id))throw Error('请选择外币');
       form={ccy:id,fx:Market.activeFX(db,{ccy:id}),date:L.day()}; break;
     }
     case 'receipt':{
       const choices=B.wallets(db),account=id.method??id.account??(choices.includes('支付宝余额')?'支付宝余额':choices[0]);
       form={tier:B.defaultSaleTier,qty:1,...id,status:'已到账',account:choices.includes(account)?account:''};
       prepareReceipt();
       break;
     }
     case 'order':form={tier:B.defaultSaleTier,account:B.wallets(db).includes('支付宝余额')?'支付宝余额':B.wallets(db)[0],status:'已发货',qty:1,...(id&&typeof id==='object'?id:{})};break;
   }
   goto('localForm');
 }
 function onboarding(){
   return `<div class="start"><header>${brand}<span class="pill ok">${ic('lock')}${Restore.bundled()?'私用迁移包':'本机保存'}</span></header>
     <div class="ticket"><div class="ticketTop"><h2>从第一笔开始</h2>
     <p>选好常用账户，填入期初余额。以后用一句话或一张截图记账。</p></div>${tear}
     <div class="ticketBody">${btn('local-new',ic('plus')+'新建账本','primary full mt')}
     <div class="restorePair mt">${btn('codeEntry',ic('lock')+'解析历史码','soft')}${btn('file',ic('down')+'导入文件','soft')}</div></div></div>
     ${list(action('sample','先试用演示账本','使用虚构数据体验分摊和分类'))}
     <div class="localFoot">${ic('lock')}<span>账本保存在本机，换机前请备份。<br>${SheetUI.enabled()?'点「同步表格」时才连接 Google。':'无需登录，应用没有联网权限。'}</span></div>
     ${btn('local-privacy','本地数据说明 '+ic('next'),'link full')}</div>`;
 }
 function prepare(){
   let s=title('常用账户','<small>期初余额 · 人民币</small>')+
   `<div class="list initList">${presets.map((name,i)=>`<div class="spread">${optional('on'+i,name)}<input aria-label="${name}起始余额" id="ob-b${i}" value="${esc(form['b'+i]||'')}" maxlength="13" inputmode="decimal" placeholder="0.00" ${form['on'+i]?'':'disabled'}></div>`).join('')}</div>`;
   return s+title('其他人民币账户','<small>选填</small>')+`<div class="card two">${textBox('账户名','name','如工资卡',28)}${amountBox('期初余额')}</div>`+
      note('留空金额按 0 元。建账后可到「资产」添加外币、信用账户和投资。期初余额不计收入。')+
      (db?note('新建后将替换当前演示账本，请先导出想保留的记录。',true):'');
 }
 function financial(){
   const invest=kind==='holding',foreign=form.ccy!=='CNY';
   let html=textBox(invest?'持仓名称':'账户名称','name',invest?'如指数基金':'如工资卡',invest?40:28);
   if(!invest)html+=select('账户性质','type',[['asset','余额账户'],['notes','现金钱包'],['debt','信用账户']]);
   html+=`<div class="two">${select('币种','ccy',B.currencies.map(c=>[c,ccyNames[c]+' '+c]))}${amountBox(invest?'当前总市值':form.type==='debt'?'期初待还金额':'期初余额')}</div>`;
   if(invest&&SheetUI.enabled()&&['CNY','USD'].includes(form.ccy)){
     html+=optional('track','按份额联网更新');
     if(form.track){
       const usd=form.ccy==='USD';
       if(usd)html+=select('产品类型','securityType',[['us','美股 / ETF'],['boc','中银美元理财'],['icbc','工银美元理财']]);
       const icbc=usd&&form.securityType==='icbc';
       html+=textBox('公开代码','symbol',usd?(icbc||form.securityType==='boc'?'银行份额代码':'如 AAPL'):'如 600000.SH、000001.SZ，基金填 6 位代码',20);
       if(icbc)html+=textBox('登记编码','registration','Z 开头的产品登记编码',14)+textBox('官网披露页 ID','disclosure','详情页网址 id 参数的 22 位数字',22);
       html+='<div class="two">'+amountBox('持有份额','units','股数或份额')+input('当前估值日','quoteDay',`type="date" max="${L.day()}"`)+'</div>';
       html+='<p class="hint">只填公开代码和披露编号。用总市值除以份额核对初始单价，后续按持有份额重新估值。</p>';
     }
   }
   if(foreign)html+=db.rates[form.ccy]?note('每 1 '+form.ccy+' 折合 '+localUnits(Market.activeFX(db,{n:'',ccy:form.ccy}))+' 元，确认前可核对折算结果。'):amountBox('每 1 '+form.ccy+' 折合人民币','fx','填写汇率');
   return '<div class="card">'+html+'</div>'+note(invest?'用于补登记已有持仓。市值计入净资产，不从付款账户扣款。避免再次计入已有账户余额。':'余额按原币填写。信用账户输入正数表示尚未偿还，金额会从净资产中扣除。');
 }
 function exchange(){
   const c=form.ccy;
   return `<div class="card"><h2>${ccyNames[c]} · ${esc(c)}</h2><p class="hint">按每 1 单位外币折合人民币填写。若原牌价按 100 单位标示，先除以 100。</p>
   ${amountBox('中行现汇卖出价 · 每 1 单位','fx')}
   ${input('汇率日期','date',`type="date" max="${L.day()}" min="${esc(B.lastRateDate(db,c))}"`)}</div>`+
   note('此币种的资产按新汇率折算。历史流水保留记账时汇率。');
 }
 function peer(){
   return `<div class="card">${select('方向','dir',[['收','别人欠我'],['付','我欠别人']])}${textBox('昵称','person','对方的名字',32)}
    ${textBox('项目','title','如合租押金',60)}
    <div class="two">${select('币种','ccy',FxUI.options)}${amountBox((correction?'原始金额':'待结金额')+' · '+form.ccy,'amount',['JPY','KRW'].includes(form.ccy)?'整数':'0.00')}</div>
    ${FxUI.panel(form,form.ccy)}</div>`+
    note(correction?'填写结算前的原始金额。已登记的收付款会从中扣除。':'只登记已有债权或欠款，暂不动账户余额。已用 AA、垫付或分摊记录的项目无需另记。');
 }
 const tiers=[['鱼小铺','鱼小铺 1.6%'],['普通','普通 0.6%'],['无忧卖','无忧卖 ≥2%']];
 const feeEstimate=(amount,tier)=>tier!=='无忧卖'&&/^\d{1,10}(?:\.\d{1,2})?$/.test(amount)&&+amount>0?
   B.saleAmounts(+amount,tier).net.toFixed(2):'';
 function prepareReceipt(){
   const prior=m.orders.find(o=>o.id===form.id);
   form.paidOn||=L.day();
   form.receivedSource||='fee';
   if(prior&&form.matched!==prior.id){
     const old=Corrections.orderDraft(db,prior.id);
     // Keep conflicting screenshot amounts visible. saleReceipt checks them against the order.
     if(!form.channelHint&&!form.amount&&!form.unit)form.qty=old.qty;
     form.matched=prior.id;
     form.tier=old.tier;form.title=old.title;
     form.amount||=old.amount;form.qty||=old.qty;form.unit||=old.unit;
     form.shipped=old.shipped||form.shipped;form.when=old.when||form.when;
     if(!form.channelHint||form.channelHint==='默认支付宝')form.account=old.account;
   }
   if(form.tier==='无忧卖'&&form.receivedSource==='estimate')form.receivedSource='fee';
   if(form.receivedSource==='fee')form.received=feeEstimate(form.amount,form.tier);
 }
 function receiptHint(){
   if(form.receivedSource==='fee'){
     if(form.tier==='无忧卖')return '无忧卖费率至少 2%，请按收款明细填写实收。';
     if(form.baseEstimate&&form.tier==='鱼小铺')return '截图预估 '+form.baseEstimate.toFixed(2)+' 元只含 0.6%，已按鱼小铺 1.6% 估算，请核对实收。';
   }
   return ({fee:'按成交总额和费率估算，请核对实收。',estimate:'已按「预估到手」预填，请核对实收。',actual:'已读到实收金额。',missing:'未读清到手金额，请按收款记录填写。'})[form.receivedSource]||'';
 }
 function order(){
   const choices=B.wallets(db);
   if(!choices.length)return note('请先在「资产」添加一个可以收款的人民币账户。');
   const settled=correction&&!m.orders.some(o=>o.id===correction);
   const paid=kind==='receipt',known=paid&&form.matched&&form.matched===form.id;
   const status=settled?slot('订单状态','已到账'):select('订单状态','status',['待发货','已发货','已到账']);
   const fee=known?slot('手续费',esc(tiers.find(t=>t[0]===form.tier)?.[1]||form.tier)):select('手续费','tier',tiers);
   const details=(paid&&correction?slot('闲鱼订单号',esc(correction)):orderInput())+
     (known?slot('匹配待收订单',esc(form.title)):textBox('商品名称','title','填一个方便核对的简称',60))+
     '<div class="two">'+amountBox('商品单价','unit')+input('数量','qty','inputmode="numeric" maxlength="4"')+'</div>';
   const dates=input('下单时间（选填）','when','type="datetime-local" step="1"')+
     (form.status==='待发货'?'':input('发货时间（选填）','shipped','type="datetime-local" step="1"'));
   const top=(form.reminder?note(esc(form.reminder),true):'')+'<div class="card"><div class="two">'+status+fee+'</div>';
   if(!paid)return top+details+amountBox('买家实付总额 · 含运费','amount')+select('预计收款账户','account',choices)+dates+'</div>'+
     (settled?'':note('发货后计入权责收入，确认到账后才增加现金。'));
   const amounts='<div class="two">'+amountBox('成交总额 · 含运费','amount')+amountBox('实收金额 · 已扣费','received')+'</div>'+
     '<p class="hint"><span id="receivedHint">'+receiptHint()+'</span>入账时不再扣费。</p>';
   const payment=select('收款账户'+(form.channelHint?' · '+form.channelHint:''),'account',[['','请选择收款账户'],...choices])+
     input('到账日期','paidOn','type="date" max="'+L.day()+'"')+
     (form.completed?slot('成交时间',esc(form.completed.replace('T',' '))):form.channelHint?'<p class="hint">未读到成交时间，暂填今天，请核对日期。</p>':'');
   return top+details+amounts+'</div>'+title('到账信息')+'<div class="card">'+payment+dates+'</div>';
 }
 function orderInputChanged(el){
   if(kind!=='receipt')return;
   if(el.id==='ob-received'){
     form.receivedSource='manual';$('#receivedHint').textContent='';
   }else if((el.id==='ob-tier'&&form.receivedSource==='estimate')||
       (form.receivedSource==='fee'&&['ob-amount','ob-unit','ob-qty','ob-tier'].includes(el.id))){
     form.receivedSource='fee';
     $('#receivedHint').textContent=receiptHint();
     $('#ob-received').value=feeEstimate($('#ob-amount').value,form.tier);
   }
 }
 function privacy(){
   return `<div class="card"><h2>账本留在本机</h2><p>${SheetUI.enabled()?'本版支持联网。手动同步时通过 Google 授权访问指定表格，确认前只读取差异。手动检查版本时会请求 GitHub 公开发布信息，不附带账本或 Google 授权。':'本版本没有联网权限。'}账户、余额、备注和往来以加密文件保存在应用私有目录。${SheetUI.enabled()?'自动估值会按公开代码查询腾讯行情、中银理财、工银理财和中国银行，不发送金额、份额或账户。可在资产的「估值与汇率」中关闭。':''}</p></div>
   ${title('截图与草稿')}<div class="card"><p>文字填单无需识图。你选择图片并同意后，应用才启动随包的 ML Kit 中文识别模型。识别文字用于核对交易，确认后保存账单字段。应用不保存图片副本。</p>
   <p>外部应用分享、粘贴和 USB 配对可把草稿送进本机。配对仅在前台短时有效，不提供账本读取接口。使用其他 AI 服务之前，请自行核对要交给对方的内容。</p></div>
   ${title('你可以控制的文件')}<div class="card"><p>加密备份和完整历史码需要密码。点击复制历史码后，加密内容会进入系统剪贴板，可能被输入法或剪贴板同步服务读取。导出的流水 JSON 是明文，保存位置与后续分享由你选择。其他应用、文档管理器与系统备份可能有独立的数据处理方式。</p>
   <p>在设置中可清理缓存或清除本机账本。清除前请另存需要保留的备份。外部保存的文件需自行管理。${Restore.bundled()?'此安装包含一份加密旧快照。清除本机账本后，快照仍在安装包中。请勿转发私人安装包。':''}</p></div>`;
 }
 function render(){
   let content=head(correction&&kind!=='receipt'?kind==='friend'?'编辑往来':'编辑订单':names[kind]);
   if(kind==='privacy')return content+privacy();
   if(kind==='erase')return content+note('将永久清除本应用中的当前账本、分类、持仓与往来。已导出的文件和另一个版本的数据不受影响。请先备份。',true)+check('我确认清除本机账本')+textBox('输入「清除」确认','erase','清除')+rowActions('back','localErase','确认清除');
   return content+({new:prepare,account:financial,holding:financial,fx:exchange,order,receipt:order,friend:peer})[kind]()+
     (['order','receipt'].includes(kind)&&!B.wallets(db).length?'':btn('localPreview',kind==='new'?'核对期初余额':'预览变动','primary full mt'));
 }
 function capture(){
   for(const el of document.querySelectorAll('[id^="ob-"]'))form[el.id.slice(3)]=el.type==='checkbox'?el.checked:el.value.trim();
 }
 function change(el){
   if(!el.id?.startsWith('ob-'))return false;
   capture();
   if(el.id==='ob-status'){
     kind=form.status==='已到账'?'receipt':'order';
     if(kind==='receipt')prepareReceipt();
   }
   if(kind==='receipt'&&el.id==='ob-id'&&form.matched!==form.id&&(form.matched||m.orders.some(o=>o.id===form.id))){
     form.matched='';prepareReceipt();goto('localForm',false);
   }
   if(el.id==='ob-tier')orderInputChanged(el);
   if(el.id.startsWith('ob-on'))$('#ob-b'+el.id.slice(5)).disabled=!el.checked;
   if(['ob-type','ob-ccy','ob-status','ob-track','ob-securityType'].includes(el.id)){
     if(el.id==='ob-ccy'){FxUI.reset(form);form.fx='';form.track=false;form.symbol='';form.securityType='us'}
     if(el.id==='ob-securityType')form.symbol='';
     goto('localForm',false);
   }
   return true;
 }
 function build(){
   capture();extra='';proposed=null;
   if(snapshot!==db)throw Error('账本已变化，请返回后重试');
   if(correction&&kind!=='receipt'){
     proposal=kind==='friend'?Corrections.savePeer(db,m,correction,form):Corrections.saveOrder(db,m,correction,form);
     proposed=proposal.data;
     const after=kind==='friend'?Corrections.peerDraft(proposed,correction):Corrections.orderDraft(proposed,proposal.order.id);
     extra=RecordUI.localDiff(kind,priorForm,after,proposal);
     goto('localReview');return;
   }
   if(kind==='new'){
     const chosen=presets.flatMap((name,i)=>form['on'+i]?[{name,b:form['b'+i]}]:[]);
     if(form.name||form.b)chosen.push({name:form.name,b:form.b});
     proposed=B.create(chosen);
     extra=proposed.accounts.map(a=>slot(esc(a.n),num(a.b))).join('');
   }else if(kind==='account'||kind==='holding'){
     proposed=kind==='account'?B.addAccount(db,{...form,debt:form.type==='debt',notes:form.type==='notes'}):B.addPosition(db,form);
     extra=slot(esc(form.name)+(kind==='holding'?' · 持仓':form.type==='debt'?' · 待还':''),num(+form.b||0,form.ccy));
     if(kind==='holding'&&form.track){
       const t=proposed.securities[proposed.securities.length-1];
       extra+=slot(esc(Market.provider(t)),esc(t.c))+slot('份额 × 单价',localUnits(t.q)+' × '+localUnits(t.p))+slot('初始估值日',t.d);
     }
   }else if(kind==='fx'){
     const {ccy,fx,date}=form;
     proposed=B.updateRate(db,ccy,fx,fx,date);
     extra=slot('币种与日期',ccy+' · '+date)+slot('现汇卖出',localUnits(Market.activeFX(db,{ccy}))+' → '+localUnits(fx));
   }else if(kind==='friend'){
     proposed=B.addFriend(db,form,App.id());
     const f=proposed.friends[proposed.friends.length-1];
     extra=slot(esc(form.person)+' · '+esc(form.title),(form.dir==='收'?'应收 ':'应付 ')+money(+form.amount,form.ccy))+
       (f.ccy?slot('折算依据',FxUI.label(f))+slot('折合人民币',num(Math.abs(f.remain))):'');
   }else if(kind==='receipt'){
     if(correction&&form.id!==correction)throw Error('请核对原订单编号');
     const result=B.saleReceipt(db,form,App.id()),o=result.order;
     proposed=result.data;
     const current=m.accounts.find(x=>x.n===form.account).b;
     const prev=m.orders.some(x=>x.id===o.id);
     extra=slot(esc(o.title),prev?'待收 → 已到账':'补记订单并到账')+slot('订单号',esc(o.id))+
       slot('买家实付',num(o.gross))+slot(esc(o.tier)+' · 实付减实收',num(L.round(o.gross-form.received)))+slot('实际到账',num(+form.received))+
       slot('到账日期',esc(form.paidOn))+slot(esc(form.account),money(current)+' → '+money(L.round(current+(+form.received))))+
       (result.warnings.length?note(result.warnings.map(esc).join('<br>'),true):'');
   }else if(kind==='order'){
     proposed=B.addOrder(db,form);
     const o=proposed.orders[proposed.orders.length-1];
     extra=slot(esc(o.title),esc(o.status))+slot('订单号',o.id)+(o.shipped?slot('发货时间',esc(o.shipped.replace('T',' '))):'')+slot('数量与单价',o.qty+' × '+money(o.unit))+slot('买家实付',num(o.gross))+slot(esc(o.tier)+(o.tier==='无忧卖'?'手续费 ≥':'手续费'),num(o.fee))+slot((o.tier==='无忧卖'?'预计到账 ≤ · ':'预计到账 · ')+esc(o.account),num(o.net));
   }
   if(proposed)goto('localReview');
 }
 function reviewLocal(){
   if(correction&&kind!=='receipt')return head('核对修改')+title('原记录与修改后')+extra+rowActions('back','localCommit','确认修改');
   const t=L.totals(L.replay(proposed)),delta=kind==='new'?0:L.round(t.net-L.totals(m).net);
   return head('核对'+(kind==='new'?'期初余额':'变动'))+list(extra)+
     title('净资产')+list((kind==='new'?'':slot('变动',signed(delta)))+slot('确认后',num(t.net)))+
     (kind==='receipt'?note(receiptHint()+'确认后只记一笔闲鱼收入。'+(SheetUI.enabled()?'同步到表格需另行确认。':''))+
       check('已核对实收与账户，这笔钱未计入期初余额或其他流水'):note('这次操作不计入收支流水。'))+(kind==='new'&&db?check('替换当前演示账本及演示期间的记录'):'')+
     rowActions('back','localCommit',kind==='new'?'确认建账':kind==='receipt'?'确认到账':'确认保存');
 }
 function reset(){
   Navigation.clear();clearDraft();pending=[];mode='friends';range=Period.empty();rangeOpen=false;showCategoryTotals=false;bulkSuggestions=[];term='';markDraft=null;chosen=null;edited=false;limit=50;patchOnly=false;pair='';
 }
 function finish(){
   checkAck();
   if(page!=='localReview'||!proposed||db!==snapshot)throw Error('请重新预览');
   persist(kind==='fx'?Insights.track(m,proposed):proposed);
   if(correction&&kind!=='receipt'){
     if(kind==='order')RecordUI.renamed(proposal.order.id);
     discard();goto('detail');toast('已修改原记录');return;
   }
   if((kind==='order'||kind==='receipt')&&origin==='edit')clearDraft();
   const create=kind==='new';
   if(create){reset();App.ready()}
   const status=kind==='receipt'?'已到账':kind==='order'?'全部':'';
   previous=create?'home':origin;
   discard();if(status)Sales.saved(status);else goto(previous);toast(create?'账本已创建，可以记第一笔了':'已保存到本机');
 }
 function erase(){
   checkAck();
   if(page!=='localForm'||kind!=='erase'||$('#ob-erase').value.trim()!=='清除')throw Error('请核对清除操作并输入「清除」');
   if(!App.eraseLedger())throw Error('未能清除，请检查本机存储');
   db=m=null;Pricing.reset();reset();discard();App.cancelImport();goto('unlock');toast('本机账本已清除');
 }
 function discard(){correction='';priorForm=proposal=null;form={};extra='';proposed=snapshot=null;kind=''}
 function backLocal(){
   if(page==='localReview'){proposed=null;extra='';goto('localForm');return true}
   if(page==='localForm'){discard();goto(Navigation.previous(origin));return true}
   return false;
 }
 function pricePage(){
   const rows=(m.positions||[]).flatMap((p,i)=>{
     const entries=(db.securities||[]).map((t,j)=>[t,j]).filter(([t])=>t.g===i);
     if(entries.length&&!db.manualMarks?.[i])return entries.map(([t,j])=>action('part',esc(Market.name(t,p)),esc(t.c)+' · '+money(Market.aum(t),p.ccy)+'<br>'+Dashboard.units(t,p.ccy)+Pricing.line(t),j));
     return [action('mark',esc(p.product),esc(db.manualMarks?.[i]?.date||p.firstDate||db.asof)+' · '+money(p.value,p.ccy),i)];
   });
   const currency=B.activeCurrencies(db);
   return head('估值与汇率')+Pricing.panel()+Dashboard.movement()+
     title('持仓',btn('local-holding',ic('plus')+'登记持仓'))+
     (rows.length?list(rows.join('')):empty('还没有登记投资持仓'))+
     ((db.securities||[]).some(t=>t.wm&&!db.manualMarks?.[t.g])||db.positions?.some(p=>/^工银理财/.test(p.product))?btn('pic',ic('img')+'从截图核对净值和收益','soft full mt'):'')+
     title('汇率','<small>每 1 单位折合人民币</small>')+
     (currency.length?list(currency.map(c=>action('local-fx',ccyNames[c]+' · '+c,
       '统一折算 '+localUnits(Market.activeFX(db,{ccy:c}))+' 元'+Pricing.fxLine(c),c)).join('')):empty('添加外币账户或持仓后，可在这里调整汇率'));
 }
 function actLocal(a,id){
   if(a.startsWith('local-')){begin(a.slice(6),id);return true}
   if(a==='localPreview'){build();return true}
   if(a==='localCommit'){finish();return true}
   if(a==='localErase'){erase();return true}
   return false;
 }
 return {beginCorrection,orderInputChanged,capture,friendDraft:()=>kind==='friend'?form:null,onboarding,render,reviewLocal,backLocal,change,actLocal,pricePage,reset};
})();
