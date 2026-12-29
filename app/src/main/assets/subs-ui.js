'use strict';
const SubUI=(()=>{
 const S=Subscriptions;
 let origin='home',span='30',form=null,charge=null,proposal=null,section='active';
 const all=()=>db.subscriptions||[];
 const find=id=>all().find(x=>x.id===id);
 const fmt=p=>p.amount==null?'金额待定':esc(p.ccy)+' '+p.amount.toLocaleString('en-US',{minimumFractionDigits:['JPY','KRW'].includes(p.ccy)?0:2,maximumFractionDigits:2});
 const options=(dict,v)=>Object.entries(dict).map(([k,n])=>option(k,n,v)).join('');
 const accountOptions=v=>option('','实扣时选择',v)+m.accounts.filter(a=>a.k!=='定期存款').map(a=>option(a.n,a.n+' · '+a.ccy,v)).join('');
 function summary(){
   const a=all().filter(p=>p.status==='active').sort((a,b)=>a.next.localeCompare(b.next));
   const unknown=all().filter(p=>p.status==='verify').length,today=L.day();
   const count=a.filter(p=>p.next<=today||S.ended(p)).length;
   const next=a.find(p=>!S.ended(p));
   const hint=count?count+' 项需核对':next?(next.estimated?'预计 ':'下次 ')+next.next:unknown?'待核实 '+unknown+' 项':'添加计划';
   const line=a.some(S.ended)?'已到计划停续期，请核对商户状态':next?esc(next.name)+' · '+fmt(next):unknown?'核对续费日和金额后再计入预计':'按月、按年查看预计开销';
   return btn('subs',`<span class="flex wrap"><strong>自动续费</strong><small>${line}</small></span><span class="subWhen ${count?'due':''}">${hint}</span>${ic('next')}`,'card subHome');
 }
 const changeSpan=(id,t)=>btn('subSpan',t,id===span?'selected':'',id);
 function savingResults(year,ids){
   const data=S.compare(year,ids);
   const label=(v,cls='')=>data.totals.map(x=>`<span class="num ${cls}">${fmt({ccy:x.ccy,amount:x[v]})}</span>`).join('');
   return `<div class="saveResult"><span>预计少付</span><b>${label('save','saveAmount')}</b><span>预计还需</span><b>${label('keep')}</b></div>`;
 }
 function savings(items,today){
   const year=S.forecast(items,today,'365'),grouped=S.compare(year);
   if(!grouped.items.length)return '';
   return `<details class="subTry"><summary>试算一年能省多少</summary>
     <p class="hint">勾选打算不续的项目。按现有计划算至 ${year.end}，不含替代服务的费用。试算不会修改账本或取消订阅。</p>
     ${grouped.items.map(({p,count,cents})=>`<label class="check savePick"><input type="checkbox" data-avoid="${esc(p.id)}"><span class="flex wrap">${esc(p.name)}<small>${count} 次 × ${fmt(p)}</small></span><b class="num wrap">${fmt({ccy:p.ccy,amount:cents/100})}</b></label>`).join('')}
     <div id="subSaving" aria-live="polite">${savingResults(year,[])}</div>
   </details>`;
 }
 function overview(){
   const items=all(),today=L.day(),f=S.forecast(items,today,span);
   const verify=items.filter(x=>x.status==='verify'),off=items.filter(x=>x.status==='paused');
   const tabs={active:f.active,verify,paused:off},chunk=tabs[section];
   const add=btn('subNew',ic('plus')+' 新增');
   const sync=typeof SheetUI!=='undefined'&&SheetUI.enabled()&&db.sheet14&&!db.demo?
      btn('sheetSubs',ic('move')+' 同步订阅<span class="flex"></span><small>只核对订阅计划</small>'+ic('next'),'soft full mb subLink'):'';
   const h=head('自动续费',`<div class="row">${btn('subPic',ic('img')+' 识图')}${add}</div>`)+sync;
   if(!items.length)return h+`<div class="card"><h2>下次什么时候扣款？</h2><p class="hint">填入订阅名称、金额和周期，就能提前看到要付多少钱。日期不确定可先选「待核实」。</p>${btn('subNew','添加第一项订阅','primary mt full')}</div>`;
   const totals=f.totals.map(([ccy,amount])=>`<b class="num">${fmt({ccy,amount})}</b>`).join('');
   const show=chunk.map(p=>{
     const ending=p.status==='active'&&S.ended(p),expired=p.status==='active'&&(ending||p.next<=today);
     const caption=p.status==='paused'?(p.expires?'停续 · 权益至 '+p.expires:'已停用'):(p.status==='verify'?'待核实 · ':ending?'需确认停续 · ':expired?'待核扣 · ':p.estimated?'预计 ':'下次 ')+(p.next||'日期未定');
     const records=db.batches.filter(b=>b.renewal?.id===p.id).flatMap(b=>b.rows).reverse();
     const history=records.length?'<details class="subBasis"><summary>已记扣款 · '+records.length+' 笔</summary>'+
       records.map(r=>action('record',esc(r.date)+' · '+money(r.amount,r.ccy),esc(r.account),r.id)).join('')+'</details>':'';
     return `<div class="subRow">${btn('subEdit',`<span class="flex wrap"><strong>${esc(p.name)}</strong><small class="${expired?'due':''}">${caption}</small></span><span class="subEnd"><b class="num">${fmt(p)}</b><small>${S.cycles[p.cycle]}</small></span>${ic('next')}`,'item',p.id)}
       ${p.note&&p.status!=='active'?`<p class="hint wrap">${esc(p.note)}</p>`:''}
       ${p.stop&&p.status==='active'?`<p class="hint wrap">${p.stop} 起不计入预计。${ending?'请核对是否已在商户处关闭续费。若已关闭，请编辑为「已停用」。':'需自行在商户处停续。'}</p>`:''}
       ${p.note&&p.status==='active'?`<details class="subBasis"><summary>权益与扣款说明</summary><p class="hint wrap">${esc(p.note)}</p></details>`:''}
       ${history}${p.status==='active'?`<div class="subPay"><small class="flex wrap">${esc(p.account||'扣款账户待选')}</small>${btn('subPaid','核对扣款','soft',p.id)}</div>`:''}</div>`;
   }).join('');
   return h+`<div class="subRange picker">${changeSpan('month','本月剩余')}${changeSpan('30','未来 30 天')}${changeSpan('365','未来一年')}</div>
     <section class="card subForecast"><div class="spread"><strong>预计扣款 · ${f.rows.length} 笔</strong><small>截至 ${f.end}</small></div>
     <div class="subSum">${totals||'<small>这段时间没有已确认的续费</small>'}</div>
     ${f.rows.length?`<details><summary>查看逐笔日期</summary>${f.rows.map(({p,date})=>slot(date+'<small class="fund">'+esc(p.name)+(p.estimated?' · 推算':'')+'</small>',fmt(p))).join('')}</details>`:''}
     ${savings(items,today)}
     <p class="hint">含今天，按原币预计。待核实、已停用、已过期及计划停续日以后的扣款均不计入。</p></section>`+
     (f.overdue.length?note('有 '+f.overdue.length+' 项已过预计扣款日。请逐期核对账单，后续日期按原周期推算。',true):'')+
     title('我的订阅')+`<div class="picker subTabs">${Object.entries(tabs).map(([k,v])=>btn('subTab',S.states[k]+' '+v.length,k===section?'selected':'',k)).join('')}</div>`+
     list(show||empty(section==='active'&&verify.length?'还没有确认的计划，可切换到「待核实」。':'这里还没有订阅'));
 }
 function editor(){
   const p=form,existing=find(p.id);
   return head(existing?'编辑订阅':'新增订阅')+`<div class="card subForm">
     <label>服务或会员名称<input id="sn" maxlength="60" placeholder="例如，音乐会员" value="${esc(p.name)}"></label>
     <div class="two"><label>每次金额<input id="sa" inputmode="decimal" value="${esc(p.amount)}" placeholder="0.00"></label><label>付款币种<select id="sc">${S.currencies.map(k=>option(k,k,p.ccy)).join('')}</select></label></div>
     <div class="two"><label>扣款周期<select id="si">${options(S.cycles,p.cycle)}</select></label><label>计划状态<select id="ss">${options(S.states,p.status)}</select></label></div>
     <label>下次扣款日期<input type="date" id="sd" min="1900-01-01" max="2199-12-31" value="${esc(p.next)}"></label>
     <label>权益到期日（选填，不触发扣款）<input type="date" id="sExpiry" min="1900-01-01" max="2199-12-31" value="${esc(p.expires||'')}"></label>
     <label>计划停续日（选填）<input type="date" id="sx" min="1900-01-01" max="2199-12-31" value="${esc(p.stop)}"></label>
     <p class="hint">从停续日当天起不再预计费用。缺少金额或日期可先选「待核实」。停用计划只影响预算，请到服务商处取消实际订阅。</p>
     <label class="check"><input type="checkbox" id="se" ${p.estimated?'checked':''}><span>金额或日期为估算值</span></label>
     <label>默认扣款账户<select id="sw">${accountOptions(p.account)}</select></label>
     <label>权益与扣款说明<textarea rows="3" id="st" maxlength="240" placeholder="优惠到期日、价格来源等">${esc(p.note)}</textarea></label></div>`+rowActions('back','subReview','预览计划');
 }
 function planReview(){
   const {p,duplicate,old}=proposal;
   return head('核对续费计划')+`<section class="card"><h2 class="wrap">${esc(p.name)}</h2>
     ${old?slot('原计划',S.states[old.status]+' · '+fmt(old)+'<small class="fund">'+S.cycles[old.cycle]+' · '+(old.next||'日期未定')+'</small>'):''}
     ${slot(S.cycles[p.cycle],fmt(p))}${slot('状态',S.states[p.status])}${slot(p.estimated?'预计扣款':'下次扣款',p.status==='paused'?'不再预计':p.next||'日期未定')}
     ${p.expires?slot('权益到期日',esc(p.expires)):''}
     ${p.stop?slot('从这天起不再预计',esc(p.stop)):''}
     ${slot('扣款账户',esc(p.account||'实扣时选择'))}${p.note?`<p class="hint wrap">${esc(p.note)}</p>`:''}</section>`+
     note(p.status==='active'?'仅计入预计开销。实际扣款后再核对入账。':'暂不计入预计开销。确认状态及日期后可改为「续费中」。')+
     (p.stop&&p.status==='active'?note('试算会排除 '+p.stop+' 当天及之后的续费，请另行在商户处确认停止扣款。',true):'')+
     (duplicate?note('已有同名计划，请核对是否重复。',true)+check('我确认是不同的订阅'):'')+rowActions('back','subSave','确认保存');
 }
 function payment(){
   const p=find(charge.id);
   return head('核对本期扣款')+`<section class="card subForm"><h2 class="wrap">${esc(p.name)}</h2>${slot('本期预计 · '+p.next,fmt(p))}
     <label>实际扣款账户<select id="payAccount">${accountOptions(charge.account)}</select></label>
     <label>实际扣款金额 <b id="payUnit">${esc(charge.unit||'')}</b><input id="payAmount" inputmode="decimal" value="${esc(charge.amount)}" placeholder="按扣款账户币种填写"></label>
     <label>实际扣款日期<input type="date" id="payDay" max="${L.day()}" value="${esc(charge.date)}"></label>
     <div id="payFx">${FxUI.panel(charge,charge.unit)}</div>
     <p class="hint">外币订阅按账单实扣金额记录。已有这笔流水或本期免单时，只推进日期。</p></section>`+
     btn('subCheck','预览订阅支出','primary full mt')+btn('subSkip','只推进日期，不记流水','link full mt');
 }
 function payReview(){
   const {review:r,warnings,next}=proposal,p=find(charge.id),v=r?.results[0];
   return head(v?'确认订阅支出':'推进续费日期')+`<section class="card"><h2 class="wrap">${esc(p.name)}</h2>
     ${slot('本期 · '+p.next,fmt(p))}${v?slot('实扣 · '+v.r.date,fmt(v.r))+slot(esc(v.feedback[0][0]),money(v.feedback[0][1],v.r.ccy)+' → '+money(v.feedback[0][2],v.r.ccy))+slot('分类','订阅'):slot('新增流水','0 笔')}
     ${v&&v.r.ccy!=='CNY'?slot('折算依据',FxUI.label(v.r))+slot('折合人民币',num(-v.r.net)):''}
     ${slot('下次预计',next)}</section>`+
     (p.stop&&next>=p.stop?note('下期已超出计划，未计入预计。请在商户处核对并关闭实际续费。',true):'')+
     (v&&p.next>L.day()?note('本期尚未到预计日期，请核实已提前扣款。',true):'')+
     warnings.map(w=>note(esc(w),true)).join('')+
     check(v?'已核对实际扣款，确认没有重复记账':'本期无需记账，仅更新下次日期')+rowActions('back','subSave',v?'确认记一笔':'确认推进');
 }
 function reset(){proposal=null;charge=null;form=null}
 function back(){
   if(page==='subs'){reset();goto(Navigation.previous(origin));return true}
   if(page==='subEditor'||page==='subPayment'){reset();goto(Navigation.previous('subs'));return true}
   if(page==='subPlan'||page==='subReceipt'){proposal=null;goto(page==='subPlan'?'subEditor':'subPayment');return true}
   return false;
 }
 function change(el){
   if(page==='subs'&&el.hasAttribute('data-avoid')){
     const ids=Array.from(view.querySelectorAll('[data-avoid]:checked'),e=>e.dataset.avoid);
     $('#subSaving').innerHTML=savingResults(S.forecast(all(),L.day(),'365'),ids);return true;
   }
   if(el.id!=='payAccount'||page!=='subPayment')return false;
   const p=find(charge.id),unit=m.accounts.find(a=>a.n===el.value)?.ccy||'';
   if(charge.unit!==unit)$('#payAmount').value=unit===p.ccy?p.amount:'';
   if(charge.unit!==unit)FxUI.reset(charge);
   charge.unit=unit;charge.amount=$('#payAmount').value;$('#payUnit').textContent=unit;
   $('#payFx').innerHTML=FxUI.panel(charge,unit);FxUI.mount();return true;
 }
 function act(a,d){
   switch(a){
     case 'subs':
       if(page==='home')homeText=$('#entry').value;
       origin=page==='settings'?'settings':'home';reset();
       section=all().some(p=>p.status==='active')?'active':all().some(p=>p.status==='verify')?'verify':all().length?'paused':'active';
       goto('subs');break;
     case 'subPic':App.pick();break;
     case 'subTab':section=d;goto('subs',false);break;
     case 'subSpan':span=d;goto('subs',false);break;
     case 'subNew':case 'subEdit':
       form=a==='subEdit'?{...find(d)}:{id:App.id(),ccy:'CNY',cycle:'month',status:'active',next:'',name:'',amount:'',note:'',account:''};
       goto('subEditor');break;
     case 'subReview':{
       const old=find(form.id);
       form={id:form.id,name:$('#sn').value,amount:$('#sa').value,ccy:$('#sc').value,cycle:$('#si').value,status:$('#ss').value,next:$('#sd').value,stop:$('#sx').value,estimated:$('#se').checked,account:$('#sw').value,note:$('#st').value};
       form.expires=$('#sExpiry').value;
       const p=S.plan(form,old),duplicate=all().some(x=>x.id!==p.id&&S.key(x.name)===S.key(p.name));
       proposal={p,duplicate,old,data:S.upsert(db,p)};goto('subPlan');break;
     }
     case 'subPaid':{
       const p=find(d),unit=m.accounts.find(x=>x.n===p.account)?.ccy||'';
       charge={id:d,due:p.next,date:p.next>L.day()?L.day():p.next,unit,account:p.account,amount:unit===p.ccy?p.amount:''};
       goto('subPayment');break;
     }
     case 'subCheck':case 'subSkip':
       Object.assign(charge,{account:$('#payAccount').value,amount:$('#payAmount').value,date:$('#payDay').value});
       proposal=S.receipt(db,charge.id,charge.due,a==='subSkip'?null:charge,App.id());
       goto('subReceipt');break;
     case 'subSave':{
       if(!proposal||!['subPlan','subReceipt'].includes(page))break;
       checkAck();persist(proposal.data);
       section=proposal.p?.status||'active';
       const message=proposal.review?'已记订阅支出并更新日期':proposal.p?'续费计划已保存':'已推进一期，余额未变';
       reset();goto('subs');toast(message);break;
     }
     default:return false;
   }
   return true;
 }
 function plansPreview(items){
   if(!items?.length)return '';
   const active=items.filter(x=>x.status==='active');
   return title('续费计划 · '+items.length+' 项')+list(items.map(p=>slot(esc(p.name)+'<small class="fund">'+esc(S.states[p.status])+' · '+(p.status==='paused'&&p.expires?'权益至 '+esc(p.expires):(p.estimated&&p.next?'约 ':'')+esc(p.next||'日期未定'))+(p.stop?'<br>'+esc(p.stop)+' 起不再预计':'')+'</small>',fmt(p)+'<small class="fund">'+S.cycles[p.cycle]+'</small>')).join(''))+
    note(active.length+' 项计入预计。待核实与已停用的项目不计入，所有计划均不改变余额。');
 }
 function buildMerge(file,selected){
   const {data,...changes}=S.merge(db,file,selected);
   keyImport=data;patchOnly={file,...changes};
 }
 function mergePreview(){
   const {entries,plans,paused,conflicts,attach,addedFriends,friendConflicts,changes}=patchOnly,after=L.replay(keyImport),diff=L.round(L.totals(after).net-L.totals(m).net);
   const choice=entries.map(({r,duplicate,add})=>`<label class="check"><input type="checkbox" data-patch="${esc(r.id)}" ${add?'checked':''}><span class="wrap">${esc(r.memo||r.type)} · ${money(r.amount)}<small class="fund">${esc(r.date)} · ${esc(r.account)}${duplicate?'<br>已有相似流水 · '+esc(duplicate.memo||duplicate.type):''}</small></span></label>`).join('');
   const add=entries.filter(x=>x.add).length;
   return head('补充账本')+list(slot('保留本机流水',m.history.length+' 笔')+slot('补入流水',after.history.length-m.history.length+' 笔')+slot('净资产变化',signed(diff))+(attach?slot('补充持仓',keyImport.securities.length+' 项'):''))+
    (changes.length?title('同步基准与新增明细')+list(changes.map(s=>'<div class="syncLine">'+esc(s)+'</div>').join('')):'')+
    (entries.length?title('勾选要补入的支出')+'<div class="card patchRows">'+choice+'</div>':'')+
    (entries.some(e=>e.duplicate)?note('同日、同账户、同金额的相似流水默认跳过。请核对后再勾选，避免重复扣款。',true):'')+
    (addedFriends.length?title('补充未结往来 · '+addedFriends.length+' 笔')+list(addedFriends.map(f=>slot(esc(f.person+' · '+f.title)+(f.basis?'<small class="fund">'+esc(f.basis)+'</small>':''),(f.remain>0?'待收 ':'待付 ')+money(Math.abs(f.remain)))).join(''))+
      note('往来只计入应收应付，现金不变。手机保留导入时的估值，实际收付前请核对金额。'):'')+
    (friendConflicts.length?note('跳过同名往来，请单独核对。'+friendConflicts.map(f=>esc(f.person+' · '+f.title)).join('、'),true):'')+
    plansPreview(plans)+
    (paused.length?title('更新已关闭的续费')+list(paused.map(p=>slot(esc(p.name)+'<small class="fund">停止预计扣款</small>','权益至 '+esc(p.expires))).join('')):'')+
    (conflicts.length?note('以下计划在手机上已修改，保留本机版本，请单独核对。'+conflicts.map(p=>esc(p.name)).join('、'),true):'')+
    note('跳过同编号流水。仅更新上方列出的停续状态，保留本机自行修改的计划。')+
    (add||attach||plans.length||paused.length||addedFriends.length||changes.length||(!db.sheet14&&keyImport.sheet14)?rowActions('cancelImport','restore','确认补充'):btn('cancelImport','没有待补内容，返回','soft full mt'));
 }
 function patchChange(el){
   if(page!=='restore'||!patchOnly?.file||!el.hasAttribute('data-patch'))return false;
   buildMerge(patchOnly.file,Array.from(view.querySelectorAll('[data-patch]:checked'),e=>e.dataset.patch));
   goto('restore',false);return true;
 }
 function recognize(input,force=false){
   const item=S.fromText(input);
   if(!item){
     if(force)throw Error('请选择单项续费详情，包含下次扣款日或金额。实扣凭证可从记账页录入');
     return false;
   }
   if(!m.accounts.some(x=>x.n===item.account))item.account='';
   if(page==='home'){origin='home';homeText=''}
   reset();form={...item,id:App.id()};goto('subEditor');
   toast('已生成待核实计划，请核对名称、周期、金额和日期');
   return true;
 }
 return {paymentDraft:()=>charge,recognize,plansPreview,buildMerge,mergePreview,patchChange,summary,overview,editor,payment,planReview,payReview,back,change,act};
})();
