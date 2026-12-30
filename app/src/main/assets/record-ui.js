'use strict';
// Keep a reference (never a copied row) while traversing linked details.
const RecordUI=(()=>{
 const C=Corrections;
 let ref=null,editing=null;
 const trail=[];
 function paymentOf(id){return m.history.find(r=>C.orderId(r)===id)}
 function resolve(kind,id){
   if(kind==='order'){
     const row=paymentOf(id);
     if(row)return {kind:'row',id:row.id};
   }
   if(kind==='peer'){
     const f=C.project(m,id),src=f?.accrual||f?.splitSource;
     if(src)return {kind:'row',id:src};
   }
   return {kind,id};
 }
 function open(kind,id){
   const next=resolve(kind,id);
   if(page!=='detail')trail.length=0;
   else {
     const seen=trail.findIndex(x=>x.ref.id===next.id&&x.ref.kind===next.kind);
     if(seen>=0){const frame=trail.splice(seen)[0];ref=frame.ref;goto('detail');window.scrollTo(0,frame.y);return}
     trail.push({ref,y:window.scrollY});
   }
   ref=next;goto('detail');
 }
 function back(){
   if(page!=='detail'||!trail.length)return false;
   const frame=trail.pop();ref=frame.ref;goto('detail');window.scrollTo(0,frame.y);return true;
 }
 const payments=f=>m.history.filter(x=>C.payment(x)&&x.target===f.id);
 function projectCard(f,standalone=false){
   const rows=payments(f),c=f.ccy||'CNY',due=L.payable(f,c);
   const plus=f.remain?f.remain>0:rows.at(-1)?.type==='往来收款';
   const paid=rows.reduce((n,r)=>n+(r.settledCny||r.amount),0);
   const original=f.nativeAmount||L.round(Math.abs(f.remain)+paid);
   const summary=f.remain?(plus?'待收':'待付'):'已结清';
   const body=`<section class="card projectCard"><div class="spread"><strong class="wrap">${esc(f.person)}</strong><span class="pill">${summary}</span></div>
    ${standalone?'<h2 class="wrap mt">'+esc(f.title)+'</h2>':''}
    <div class="projectSums"><div><small>${plus?'原应收':'原应付'}</small><b>${money(original,c)}</b></div><div><small>剩余</small><b>${money(due,c)}</b></div></div>
    ${standalone&&f.ccy&&f.bookFx?slot(f.provisionalFx?'暂估汇率':'折算依据',f.provisionalFx?esc(FxUI.format(c,f.bookFx)):FxUI.label(f)):''}
    ${f.fxUnverified?note('原币金额与折合额不符，请核对原表。',true):''}
    ${c!=='CNY'?slot('待结折合',num(Math.abs(f.remain))):''}
    ${rows.map(r=>action('record',esc(r.type)+' · '+money(r.amount,r.ccy),esc(r.date)+' · '+esc(r.account),r.id)).join('')}
    ${f.remain?btn('settle',ic('move')+(plus?'登记收款':'登记付款'),'primary full mt',f.id):''}</section>`;
   return body;
 }
 function orderBlock(o,paid){
   const when=o.ordered?new Date(Math.round((o.ordered-25569)*86400)*1000).toISOString().slice(0,16).replace('T',' '):'';
   return `<section class="card orderInfo"><div class="spread"><strong class="wrap">${esc(o.title)}</strong><span class="pill">${paid?'已到账':esc(o.status)}</span></div>
     ${slot('订单号',esc(o.id))}${slot('买家实付 · '+esc(o.qty||1)+' 件',num(o.gross))}
     ${paid?slot(esc(o.tier||'平台')+' · 实付减实收',num(L.round(o.gross-paid.amount)))+slot('实际到账',num(paid.amount)):
       slot(esc(o.tier||'平台')+(o.tier==='无忧卖'?'手续费 ≥':'手续费'),num(o.fee))+slot(o.tier==='无忧卖'?'预计到手 ≤':'预计到手',num(o.net))}
     ${!paid?slot('收款账户',esc(o.account)):''}
     ${when?slot('下单',esc(when)):''}${o.shipped?slot('发货',esc(o.shipped.replace('T',' '))):''}
     ${!paid?btn('xyPay','确认到账','primary full mt',o.id):''}</section>`;
 }
 function detail(){
   ref=resolve(ref.kind,ref.id);
   const id=ref.id;
   if(ref.kind==='peer'){
     const f=C.project(m,id);
     return head('往来详情',btn('editPeer',ic('pen')+'编辑','link',id))+(f?projectCard(f,true):empty('未找到原项目'));
   }
   if(ref.kind==='order'){
     const o=C.order(db,id);
     return head('订单详情',btn('editOrder',ic('pen')+'编辑','link',id))+(o?orderBlock(o,false):empty('未找到原订单'));
   }
   chosen=m.history.findIndex(x=>x.id===id);
   const r=m.history[chosen];
   if(!r)return head('账单详情')+empty('未找到这笔账单');
   const last=db.batches.at(-1),xy=C.orderId(r),o=xy&&C.order(db,xy),f=C.payment(r)&&C.project(m,r.target);
   const related=m.projects.filter(x=>x.accrual===id||x.splitSource===id);
   const renew=C.source(db,id)?.renewal;
   const net=r.accrual?Period.project(db,m,'收付实现')[chosen].net:r.net;
   const paid=xy&&(o?.shipped||r.shipped)?.slice(0,10);
   return head('账单详情',btn('editRecord',ic('pen')+'编辑','link',id))+
    `<section class="card billInfo"><div class="spread"><small>${esc(r.date)} · ${esc(r.type)}</small><span class="pill">${r.basis?'权责发生':'收付实现'}</span></div>
     ${r.incoming?transferDetail(r):'<div class="total">'+money(r.amount,r.ccy)+'</div>'}
     <div class="wrap">${esc(flowMemo(r))}</div>
     ${r.ccy!=='CNY'&&r.bookFx&&!r.incoming?slot('折算依据',FxUI.label(r))+slot('折合人民币',num(L.round(r.amount*r.bookFx))):''}
     ${r.incoming?'':slot('账户',esc(r.account))}${r.paired?slot('配对'+esc(r.paired.type),esc(r.paired.account)+' · '+money(r.paired.amount,r.paired.ccy)):''}
     ${r.person?slot('往来对象',esc(r.person)):''}
     ${r.settledCny?slot('冲减往来',num(r.settledCny)):''}
     ${f?action('peerRecord','往来项目 · '+esc(f.title),esc(f.person)+' · '+(f.remain?'剩余 '+money(L.payable(f,f.ccy),f.ccy):'已结清'),f.id):r.target&&!r.incoming?slot('对方',esc(r.target)):''}
     ${r.split&&!r.incoming?slot('分摊',esc(r.split)):''}
     ${xy?slot('发货日',esc(paid||'待核对'))+slot('到账日',esc(r.date)):''}
     ${renew?slot('订阅期次',esc(renew.due)):''}
     ${slot('分类',esc(C.category(m,r)||'未分类'))}${slot('个人净收支',Number.isFinite(net)?signed(net):'待核对')}
     <details class="recordSource"><summary>记录来源</summary>${slot('来源',chosen<db.history.length?'导入记录':'本机账本')}${slot('编号',esc(r.sheetId||r.id))}</details></section>`+
     (related.length?title('关联往来')+related.map(x=>projectCard(x)).join(''):'')+
     (o?title('闲鱼订单',btn('editOrder',ic('pen')+'编辑订单','link',xy))+orderBlock(o,r):'')+
     (last&&!last.fromSheet&&last.rows.some(x=>x.id===id)&&!last.rows.some(x=>C.linkedRow(db,x))?btn('undo','撤回最近一组','danger full mt'):'');
 }
 function changes(before,after){
   return Object.keys(after).flatMap(k=>before[k]===after[k]?[]:[
     `<div class="revisionLine"><small>${esc(k)}</small><span>${esc(before[k]||'未填')}</span>${ic('next')}<b>${esc(after[k]||'未填')}</b></div>`
   ]).join('');
 }
 function effects(p){
   return (p.balances.length?title('余额与往来')+list(p.balances.map(([name,x,y,c])=>
     changes({[name]:money(x,c)},{[name]:money(y,c)})).join('')):note('账户余额与待结金额不变。'))+
     (p.warnings.length?note(p.warnings.map(esc).join('<br>'),true):'');
 }
 function show(r,m){
   const f=r.target&&C.payment(r)&&C.project(m,r.target);
   return {类型:r.type,口径:r.basis||"收付实现",日期:r.date,金额:money(r.amount,r.ccy),账户:r.account,
     转入:r.incoming?escText(r.incoming):'',对象:r.person||'',项目:f?.title||'',
     冲减往来:r.settledCny?money(r.settledCny):'',
     折算:r.ccy!=='CNY'&&r.bookFx&&!r.incoming?FxUI.format(r.ccy,r.bookFx)+' · '+money(L.round(r.amount*r.bookFx)):'',
     汇率方式:r.ccy!=='CNY'?FxUI.modes[r.fxMode]||'入账汇率':'',
     货转费:r.fxMode==='book'&&r.sellFx?FxUI.terms(r):'',
     牌价时间:r.sellFx?r.fxAt:'',
     分摊:r.incoming?'':r.split||'',分类:C.category(m,r)||'未分类',备注:r.memo||''};
 }
 const escText=t=>t.account+' · '+receivedLabel(t);
 function preview(){
   const p=review;
   const info=changes(show(p.old,m),show(p.changed,p.after));
   return head('核对修改')+title('原记录与修改后')+(info?list(info):note('账单内容没有变化。'))+
     effects(p)+(info?rowActions('edit','commit','确认修改'):btn('edit','继续编辑','soft full mt'));
 }
 function localDiff(kind,before,after,p){
   const map=x=>kind==='friend'?{方向:x.dir==='收'?'应收':'应付',对象:x.person,项目:x.title,金额:money(+x.amount,x.ccy),
      汇率:x.ccy!=='CNY'?FxUI.format(x.ccy,x.keepFx):'',
      汇率方式:FxUI.modes[x.fxMode]||'',货转费:x.sellFx&&x.fxMode==='book'?FxUI.terms(x):'',牌价时间:x.sellFx?x.fxAt:''}:
      {订单号:x.id,商品:x.title,件数:String(x.qty),单价:money(+x.unit),成交:money(+x.amount),状态:x.status,
       费率:x.tier,账户:x.account,下单:x.when||'',发货:x.shipped||''};
   return list(changes(map(before),map(after))||slot('内容','未变'))+effects(p);
 }
 function act(k,id){
   switch(k){
     case 'detail':case 'record':open('row',id);break;
     case 'friend':case 'peerRecord':open('peer',id);break;
     case 'xyFocus':open('order',id);break;
     case 'editPeer':LocalUI.beginCorrection('friend',id);break;
     case 'editOrder':LocalUI.beginCorrection('order',id);break;
     case 'settle':{
       const f=C.project(m,id);
       if(!f?.remain)throw Error('此项已结清');
       start([{type:f.remain>0?'往来收款':'往来付款',target:f.id,ccy:f.paidInCny?'CNY':f.ccy||'CNY',
         amount:L.payable(f,f.paidInCny?'CNY':f.ccy),memo:f.title}]);break;
     }
     case 'editRecord':{
       editing=C.makeDraft(db,m,id);
       start([{...editing.input,_fixed:true}], '',true);
       break;
     }
     default:return false;
   }
   return true;
 }
 function renamed(newId){
   if(ref.kind==='order')ref.id=newId;
 }
 function clear(){editing=null}
 return {act,back,detail,preview,localDiff,renamed,clear,edit:()=>editing};
})();
