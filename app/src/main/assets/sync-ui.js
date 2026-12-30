'use strict';
const SheetUI=(()=>{
 let editing=false,onlySubs=false;
 const decisions=new Map(),friendDecisions=new Map(),fieldDecisions=new Map();
 const linked=()=>typeof SheetPort.linked!=='function'||SheetPort.linked();
 let origin='home',preview=null,snapshot=null,error='',busy='',result='',ticket='';
 const enabled=()=>typeof SheetPort!=='undefined'&&!!SheetPort;
 const lines=arr=>'<div class="card">'+arr.map(s=>'<p class="syncLine">'+esc(s)+'</p>').join('')+'</div>';
 const group=(name,items)=>items.length?title(name+' · '+items.length)+lines(items):'';
 const needsFX=p=>p.ops.some(o=>o.kind==='tx'&&(o.ccy!=='CNY'||o.incoming));
 const linkedChanges=p=>p.ops.filter(o=>o.kind==='friendEdit'&&o.link);
 const rateKey=x=>[x.phone.ccy,x.phone.bookFx,x.sheet.bookFx,!!x.link,x.canPush].join('/');
 const quote=f=>{
   if(!f.ccy)return '';
   const unit=['JPY','KRW'].includes(f.ccy)?100:1;
   const name=({JPY:'日元',KRW:'韩元',HKD:'港币',USD:'美元'})[f.ccy]||esc(f.ccy);
   return unit+name+'=<wbr><span>'+L.round(f.bookFx*unit,1e9)+'元</span>';
 };
 function compareFields(items){
   if(!items.length)return '';
   const sales=items.filter(x=>x.field==='saleFee');
   if(sales.length)return title('核对本机闲鱼实收 · '+sales.length)+
     '<p class="rateTip">这些旧订单还没上传。按完整扣费后的实收选择，确认同步后才会更新。</p>'+
     sales.map(x=>{
       const side=(key,act)=>'<button type="button" class="rateSide" data-act="'+act+'" data-id="'+esc(x.id)+'" aria-pressed="'+(x.selected===key)+'">'+
         '<span class="rateSource">'+(key==='phone'?'保留原记录':'按鱼小铺重算')+'<i>'+ic('check')+'</i></span><strong>'+esc(x[key])+'</strong></button>';
       return '<section class="card friendCompare"><p class="compareItem">'+esc(x.date)+' · '+esc(x.memo)+'</p><div class="two">'+
         side('phone','fieldPhone')+side('sheet','fieldSheet')+'</div></section>';
     }).join('')+compareFields(items.filter(x=>x.field!=='saleFee'));
   const left=items.filter(x=>!x.selected).length;
   return title('流水字段冲突 · '+(left?'待选 '+left:'已选完'))+
     '<p class="rateTip">逐项选择保留哪一边，再点一次可撤销。其他字段按各自的改动合并。</p>'+
     items.map(x=>{
       const value=v=>x.field==='amount'?money(v,x.ccy):esc(v||'空');
       const side=(key,label,act)=>'<button type="button" class="rateSide" data-act="'+act+'" data-id="'+esc(x.id)+'" aria-pressed="'+(x.selected===key)+'">'+
         '<span class="rateSource">保留'+label+'<i>'+ic('check')+'</i></span><strong>'+value(x[key])+'</strong></button>';
       return '<section class="card friendCompare"><div class="compareHead"><strong>'+esc(x.label)+'</strong><small>收支流水 · 第 '+x.row+' 行</small></div>'+
         '<p class="compareItem">'+esc(x.date)+' · '+esc(x.memo||'无备注')+'</p>'+
         '<div class="two">'+side('phone','手机','fieldPhone')+side('sheet','表格','fieldSheet')+'</div>'+
         '<div class="compareResult" aria-live="polite">上次同步 '+value(x.original)+' · '+(x.selected==='phone'?'手机 → 表格':x.selected==='sheet'?'表格 → 手机':'待选择')+'</div></section>';
     }).join('');
 }
 function compareFriend(x){
   const {phone:a,sheet:b,selected,canPush,rateOnly}=x;
   const principal=f=>esc(f.direction)+' '+money(f.nativeAmount||f.amount,f.ccy);
   const name=f=>esc(f.person)+' · '+esc(f.title);
   const context=f=>[name(a)===name(b)?'':name(f),f.date?esc(Reconcile.day(f.date)):'期初往来',
       esc(f.note.replace(L.fxMarker,'').replace(/^权责发生｜/,'').replace(/^期初往来$/,''))].filter(Boolean).join(' · ');
   function side(f,id,label,act){
     const locked=id==='phone'&&!canPush,active=selected===id;
     return '<button type="button" class="rateSide" data-act="'+act+'" data-id="'+esc(x.id)+'" aria-pressed="'+active+'"'+(locked?' disabled':'')+'>'+
       '<span class="rateSource">'+(locked?'手机':'保留'+label)+'<i>'+ic('check')+'</i></span>'+
       (rateOnly?'':'<span class="compareMeta">'+context(f)+'</span><strong>'+principal(f)+'</strong>')+
       (rateOnly||f.ccy?'<b class="num">'+money(f.amount)+'</b>':'')+
       (f.ccy?'<span class="quote num">'+quote(f)+'</span>':'')+'</button>';
   }
   const location=x.link?esc(x.link.sheet)+'!F'+x.link.row:'朋友往来 · 第 '+b.row+' 行';
   const hint=selected==='sheet'?'表格 → 手机'+(rateOnly?' · 折合额 '+signed(L.round(b.amount-a.amount)):''):
     selected==='phone'?'手机 → '+location:!canPush?esc(x.why):rateOnly?(a.amount===b.amount?'两边折合额相同':'手机折合额比表格'+(a.amount>b.amount?'多 ':'少 ')+money(L.round(Math.abs(a.amount-b.amount)))):'请点选要保留的版本';
   return '<section class="card friendCompare" data-claim="'+esc(x.id)+'">'+
     (rateOnly?'<div class="compareHead"><strong>'+esc(a.person)+'</strong><b>'+principal(a)+'</b></div><p class="compareItem">'+esc(a.title)+'</p>':
       '<strong class="compareHeading">'+(name(a)===name(b)?name(a):'同一笔往来')+'</strong>')+
     '<div class="two">'+side(a,'phone','手机','claimPhone')+side(b,'sheet','表格','claimSheet')+'</div>'+
     '<div class="compareResult" aria-live="polite">'+hint+'</div></section>';
 }
 function compareGroups(items){
   const groups=new Map(),manual=[];
   for(const x of items){
     if(!x.rateOnly){manual.push(x);continue}
     const key=rateKey(x);
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push(x);
   }
   let out=manual.length?title('往来差异 · '+manual.length)+manual.map(compareFriend).join(''):'';
   if(!groups.size)return out;
   out+=title('仅汇率不同 · '+(items.length-manual.length))+
     '<p class="rateTip">原币金额一致。默认各自保留，点选一边可统一汇率，再点一次撤销。</p>';
   for(const [key,rows] of groups){
     const sum=L.round(rows.reduce((s,x)=>s+(x.phone.amount-x.sheet.amount)*(x.phone.direction==='应收'?1:-1),0));
     if(rows.length>1)out+='<div class="compareBulk"><div class="spread"><strong>'+esc(rows[0].phone.ccy)+' · '+rows.length+' 笔</strong><span>'+(sum===0?'两边净额相同':'手机净额比表格'+(sum>0?'多 ':'少 ')+money(Math.abs(sum)))+'</span></div>'+
       '<div class="row">'+(rows[0].canPush?btn('ratesPhone','全用手机','link',key):'')+btn('ratesSheet','全用表格','link',key)+btn('ratesReset','重置','link',key)+'</div></div>';
     out+=rows.map(compareFriend).join('');
   }
   return out;
 }
 function linkReview(p){
   const items=linkedChanges(p);
   if(!items.length)return '';
   return title('关联分摊页 · 仅改汇率')+
     lines(items.map(x=>x.link.sheet+'!F'+x.link.row+' · '+x.person+' · '+x.title+' · '+x.prior.bookFx+' → '+x.bookFx))+
     '<label class="fxApprove"><input type="checkbox" id="approveLinks"><span>同意更新上述分摊页汇率，保留往来公式</span></label>';
 }
 function rateReview(p){
   const list=p.ops.filter(o=>o.kind==='tx'&&(o.ccy!=='CNY'||o.incoming));
   if(!list.length)return '';
   const targets=[...new Set(list.map(o=>o.projectRow).filter(Boolean))];
   const formulaRows=list.filter(o=>o.ccy!=='CNY').map(o=>'收支流水 L'+o.row+'　固定 1 '+o.ccy+' = '+o.bookFx+' 元'+
     (o.projectRow?'，H'+o.row+' 校验原币结算':''));
   for(const o of list)if(o.incoming)formulaRows.push('收支流水 H'+o.row+' 校验跨币转账，J'+o.row+' 按 G'+o.row+' 实际转入 '+o.incoming.amount+' '+o.incoming.ccy+' 入账');
   for(const row of targets){
     const o=list.find(x=>x.projectRow===row);
     formulaRows.push('朋友往来 L'+row+'　按原约定汇率 '+o.projectFx+' 折算累计结算额');
   }
   return title('外币公式变更')+lines(formulaRows)+
     '<label class="fxApprove"><input type="checkbox" id="approveFX"><span>已核对并同意更新上述单元格的公式</span></label>';
 }
 function panel(){
   const top=head(onlySubs?'同步订阅':'同步 Google 表格','','sheetBack');
   if(!db.sheet14||db.demo)return top+note('请先导入包含同步配置的本机备份，或选择个人快照文件并输入原首次导入码。请核对预览后再确认。')+btn('codeEntry','导入个人更新','primary full mt');
   if(busy)return top+note(busy);
   if(!linked()||editing)return top+title('绑定个人表格')+
     note('本机账本已保留。首次使用公开版时，请粘贴原账本的 Google 表格链接。链接加密保存在这台设备上，今后点同步即可。')+
     '<div class="card"><label>Google 表格链接或文件 ID<input type="text" inputmode="url" placeholder="https://docs.google.com/spreadsheets/d/…" id="bookLink" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" maxlength="2048"></label></div>'+
     btn('saveLink','保存链接并读取差异','primary full mt')+note('只支持原有账本模板。读取差异不会写表。');
   const binding=typeof SheetPort.linkHint==='function'?'<p class="hint">当前表格尾号 '+esc(SheetPort.linkHint())+'　'+btn('editLink','更换表格')+'</p>':'';
   const info=binding+note(onlySubs?'这里只同步「订阅计划」。预计扣款不会改变余额。已经入账的支出请在「同步表格」里核对。':'支持收支、同币及跨币转账、同币还款、闲鱼订单、权责往来、分次结算及订阅计划。外币收付需匹配表格账户，公式变更单独核对。跨币转账按两端实额同步。普通收支可双向更新日期、同币种账户、金额、类型、备注和分类（V 列）。两端修改同一字段且内容不同时可逐项选择保留哪一边。发货时间、分摊和持仓留在本机。')+
     '<details class="how"><summary>Google 授权与数据范围</summary>首次读取会请求 Google 表格读写权限，授权范围涵盖此账号的表格。SumBuddy 仅访问你绑定的表格。读取流水、往来、订单及账户资料后在本机比对，只有你确认的改动才会写入。首次读取成功后，SumBuddy 会在此设备加密记住选定的账号。截图、导入码和备份不会上传。应用不保存登录令牌。重新选择会放弃当前预览。'+btn('sheetChoose','重新选择 Google 账号','soft full mt')+'</details>';
   const retry=btn('sheetRead',ic('down')+(error||result||preview?'重新读取差异':'授权并读取差异'),'soft full mt');
   if(!preview)return top+(result?note(esc(result)):'')+(error?note(esc(error),true)+btn('sheetChoose','重新选择 Google 账号','soft full mt'):'')+info+retry;
   const {up,down,conflicts,skips,friendChoices=[]}=preview;
   let delta='';
   if(!onlySubs&&!conflicts.length&&down.length){
     const after=L.replay(preview.data),total=L.totals(after),prior=L.totals(m);
     const balances=after.accounts.flatMap(x=>{
        const old=m.accounts.find(a=>a.n===x.n);
        return !old||x.b===old.b?[]:[slot(esc(x.n),money(old.b,x.ccy)+' → '+money(x.b,x.ccy))];
     });
     delta=title('确认后的手机账本')+list(balances.join('')+
       slot('净资产变化',signed(L.round(total.net-prior.net)))+
       slot('朋友应收',num(total.due))+slot('朋友应付',num(total.owed))+
       slot('闲鱼待收',num(total.orders))+
       slot('预计净资产',num(total.projected)));
   }
   let amountSummary='';
   if(!onlySubs&&!conflicts.length&&up.length){
     const bill=preview.impact;
     amountSummary=title('预计表格变动')+list(bill.balances.map(item=>slot(esc(item.name),
        item.next===null?money(item.delta,item.ccy):money(item.prev,item.ccy)+' → '+money(item.next,item.ccy))).join('')+
        slot(preview.ops.some(o=>o.incoming)?'预计折合人民币净变动':needsFX(preview)?'按入账汇率折算净变动':'净资产变化',signed(bill.net))+
        (bill.receivable?slot('应收变化',signed(bill.receivable)):'')+
        (bill.payable?slot('应付变化',signed(bill.payable)):'')+slot('闲鱼待收变化',signed(bill.due)));
   }
   const ok=!conflicts.length,changed=up.length||down.length;
   const choose=(preview.choices||[]).map(x=>'<section class="card syncChoice"><strong>选择要保留的订阅</strong><p class="syncLine">手机 · '+esc(x.phone)+'</p>'+
      '<p class="syncLine">表格 · '+esc(x.sheet)+'</p><p class="hint wrap">手机 → 表格的差异 · '+esc(x.difference)+'</p>'+
      '<div class="two">'+btn('subKeepPhone','保留手机值','soft',x.id)+btn('subKeepSheet','保留表格值','soft',x.id)+'</div></section>').join('');
   const save=ok&&changed?rowActions('sheetBack','sheetConfirm',up.length?(down.length?'确认双向同步':'确认同步到表格'):'确认更新手机'):'';
   const unresolved=preview.fieldChoices?.some(x=>!x.selected)||friendChoices.some(x=>!x.rateOnly&&!x.selected);
   const warnings=conflicts.filter(s=>s!=='请选择流水冲突字段'&&!s.startsWith('请选择要保留的往来 · '));
   const status=ok?(changed?note('确认后同步，预览 10 分钟内有效。'):friendChoices.length?'':note(skips.length?'其余项目已一致。':onlySubs?'两端的订阅计划已一致。':'本次核对的记录已一致。')):
      note(choose||unresolved?'请选择要保留的版本。确认前不会写入。':'还有项目需要核实，尚未写入。',true);
   return top+'<div class="card two syncCount"><div><small>手机 → 表格</small><h2>'+up.length+' 项</h2></div><div><small>表格 → 手机</small><h2>'+down.length+' 项</h2></div></div>'+
      status+compareFields(preview.fieldChoices||[])+compareGroups(friendChoices)+choose+
      group('需要核实',warnings)+group('将写入 Google 表格',up)+(ok&&preview.ops.some(x=>x.kind==='friend'||x.type?.startsWith('往来'))?note('应收应付登记到「朋友往来」。结算写入「收支流水」并冲减待结金额，不重复计入收支。'):'')+(ok&&preview.ops.some(x=>x.kind==='tx'&&x.id.startsWith('XY-'))?note('每笔闲鱼到账会同时更新订单和收入流水，收款只算一次。'):'')+amountSummary+group('将更新手机',down)+delta+group('仅保留在本机',skips)+
      (ok&&preview.remaining.length&&preview.ops.some(x=>x.kind==='friend'||x.projectId)?title('提交后待结')+
       list(preview.remaining.filter(([k])=>preview.ops.some(x=>x.key===k||x.target===k)).map(([k,n])=>slot(esc(k.slice(2).split('｜').join(' · ')),n?(n>0?'应收 ':'应付 ')+money(Math.abs(n)):'已结清')).join('')):'')+
      (ok?linkReview(preview)+rateReview(preview):'')+save+retry+info;
 }
 function prepare(rows){
   preview=Reconcile.plan(db,rows,{onlySubs,decisions,friendDecisions,fieldDecisions});
   // A single-use native ticket cannot be amended. Lock interactive previews
   // only when the user accepts the final selection, against the same snapshot.
   if(preview.friendChoices?.length||preview.fieldChoices?.length){
     preview.frozen=JSON.stringify(preview.ops);return;
   }
   if(!preview.conflicts.length&&(preview.up.length||preview.down.length)){
     preview.frozen=JSON.stringify(preview.ops);
     ticket=SheetPort.stage(preview.frozen);
     if(!ticket)throw Error('无法锁定本次预览，请重新读取差异。');
   }else if(!preview.choices?.length)SheetPort.dismiss();
 }
 function act(k,d){
   if(k==='sheet'||k==='sheetSubs'){
     if(db.demo||!enabled())throw Error('仅个人版的真实账本支持同步');
     onlySubs=k==='sheetSubs';
     editing=false;origin=page;toast('');preview=snapshot=null;error=busy=result=ticket='';goto('sheet');
     if(db.sheet14&&linked())return act('sheetRead');
     return true;
   }
   if(k==='editLink'&&page==='sheet'&&!busy){
     SheetPort.dismiss();preview=snapshot=null;ticket='';editing=true;goto('sheetLink');return true;
   }
   if(k==='saveLink'&&['sheet','sheetLink'].includes(page)&&!busy){
     if(!SheetPort.bindLink($('#bookLink').value))throw Error('无法保存链接。请粘贴原始 Google 表格网址或文件 ID');
     editing=false;if(page==='sheetLink')goto('sheet');return act('sheetRead');
   }
   if(k==='sheetBack'){back();return true}
   if(['fieldPhone','fieldSheet','claimPhone','claimSheet','ratesPhone','ratesSheet','ratesReset'].includes(k)){
     const field=k.startsWith('field'),items=field?preview?.fieldChoices:preview?.friendChoices;
     if(page!=='sheet'||busy||ticket||db!==snapshot||!items?.length)return true;
     const one=field||k.startsWith('claim'),side=k.endsWith('Phone')?'phone':'sheet';
     const matches=items.filter(x=>one?x.id===d:x.rateOnly&&rateKey(x)===d);
     if(!matches.length||!field&&k!=='ratesReset'&&side==='phone'&&matches.some(x=>!x.canPush))return true;
     const selections=field?fieldDecisions:friendDecisions;
     const anchor=()=>Array.from(view.querySelectorAll('[data-act="'+k+'"]')).find(el=>el.dataset.id===d);
     const y=anchor()?.getBoundingClientRect().top;
     const prior=new Map(selections);
     for(const x of matches){
       if(field&&x.field==='saleFee')selections.set(x.id,side);
       else if(k==='ratesReset'||one&&x.selected===side)selections.delete(x.id);
       else selections.set(x.id,side);
     }
     try{prepare(preview.raw)}catch(e){
       selections.clear();prior.forEach((v,key)=>selections.set(key,v));
       toast(e.message);return true;
     }
     goto('sheet',false);
     const next=anchor();
     if(next&&Number.isFinite(y))window.scrollBy(0,next.getBoundingClientRect().top-y);
     return true;
   }
   if(k==='subKeepPhone'||k==='subKeepSheet'){
     if(page!=='sheet'||busy||ticket||db!==snapshot||!preview?.choices?.some(x=>x.id===d))return true;
     decisions.set(d,k==='subKeepPhone'?'phone':'sheet');
     try{prepare(preview.raw)}catch(e){SheetPort.dismiss();ticket='';error=e.message;preview=null}
     goto('sheet',false);return true;
   }
   if(k!=='sheetRead'&&k!=='sheetConfirm'&&k!=='sheetChoose')return false;
   if(!enabled()||!db.sheet14||db.demo||page!=='sheet'||busy)return true;
   if(k==='sheetRead'||k==='sheetChoose'){
     decisions.clear();friendDecisions.clear();fieldDecisions.clear();
     snapshot=db;error=result=ticket='';preview=null;busy='正在读取差异，尚未写入。首次使用请选择创建项目的 Google 账号并授权。';
     working=true;goto('sheet');if(k==='sheetChoose')SheetPort.choose();else SheetPort.read();
   }else{
     if(!preview||JSON.stringify(preview.ops)!==preview.frozen||preview.conflicts.length||db!==snapshot||
        !(preview.up.length||preview.down.length))throw Error('预览已变化，请重新核对');
     if(needsFX(preview)&&!$('#approveFX')?.checked)throw Error('请先核对并勾选外币公式变更');
     if(linkedChanges(preview).length&&!$('#approveLinks')?.checked)throw Error('请先确认关联分摊页的汇率变动');
     if(!ticket&&(preview.friendChoices?.length||preview.fieldChoices?.length))ticket=SheetPort.stage(preview.frozen);
     if(!ticket)throw Error('预览已失效，请重新读取差异');
     const ref=ticket;ticket='';working=true;busy='正在复查表格并核验结果，请稍候…';goto('sheet');SheetPort.confirm(ref);
   }
   return true;
 }
 function back(){
   if(page==='sheetLink'){editing=false;goto(Navigation.previous('sheet'));return true}
   if(page!=='sheet')return false;
   if(!busy){ticket='';SheetPort.dismiss();preview=snapshot=null;goto(Navigation.previous(origin))}
   return true;
 }
 function receive(k,s){
   if(!['sheetError','sheetRows','sheetDone'].includes(k))return false;
   busy='';working=false;
   if(page!=='sheet')return true;
   try{
     if(k==='sheetError')throw Error(s);
     if(db!==snapshot)throw Error('本机账本已变动，请重新读取');
     if(k==='sheetRows'){
       prepare(JSON.parse(s));
     }
     else{
       const next=Reconcile.finish(preview,JSON.parse(s));
       persist(next);
       const apart=preview.friendChoices?.filter(x=>x.rateOnly&&!x.selected).length;
       result='已回读核对。表格更新 '+preview.up.length+' 项，手机更新 '+preview.down.length+' 项。'+(apart?apart+' 笔汇率各自保留。':'')+(preview.skips.length?'另有 '+preview.skips.length+' 项未同步。':'');
       preview=snapshot=null;
     }
   }catch(e){ticket='';SheetPort.dismiss();error=e.message+(k==='sheetDone'?' 请重新读取差异，不要重复登记。':'');preview=null}
   goto('sheet');return true;
 }
 return {enabled,panel,act,back,receive};
})();
