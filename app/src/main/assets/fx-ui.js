'use strict';
const FxUI=(()=>{
 const names={CNY:'人民币',JPY:'日元',HKD:'港币',USD:'美元',KRW:'韩元'};
 const options=Object.entries(names).map(([c,label])=>[c,label+' · '+c]);
 const modes={book:'账本汇率',live:'实时牌价',four:'4 汇',custom:'自定义'};
 const format=(c,rate)=>c==='JPY'?'100 日元 = '+Number((rate*100).toFixed(7))+' 元':'1 '+c+' = '+rate+' 元';
 const label=r=>esc(modes[r.fxMode]||'入账汇率')+' · '+esc(format(r.ccy,r.bookFx))+(r.fxAt?' · '+esc(r.fxAt):'');
 function reset(r){
   delete r.fx;delete r.fxAt;delete r.fxMode;delete r.fxCurrency;delete r.fxStatus;
 }
 function status(r,c,account){
   if(r.fxStatus)return esc(r.fxStatus);
   let rate;
   try{rate=L.selectedRate(db,c,r,account)}catch(e){return esc(e.message)}
   const when=r.fxMode==='live'?'中行现汇买入 · '+esc(r.fxAt)+'<br>':'';
   const amount=+r.amount,valid=amount>0&&Number.isFinite(amount)&&(!['JPY','KRW'].includes(c)||Number.isInteger(amount));
   return when+esc(format(c,rate))+(valid?'　折合 '+money(L.round(amount*rate)):'');
 }
 function panel(r,c,account){
   if(!c||c==='CNY')return '';
   const mode=r.fxMode||'book';
   const buttons=Object.entries(modes).filter(([k])=>k!=='four'||c==='JPY').map(([k,n])=>
     `<button type="button" data-act="fxChoice" data-id="${k}" aria-pressed="${k===mode}">${n}</button>`).join('');
   return `<div class="fxPanel" data-currency="${c}"><div class="fxModes" role="group" aria-label="汇率选择">${buttons}</div>`+
    (mode==='custom'?`<label>1 ${c} 折合人民币<input class="fxRate" inputmode="decimal" value="${esc(r.fx||'')}" placeholder="每 1 单位的汇率"></label>`:'')+
    `<p class="hint fxStatus" role="status">${status(r,c,account)}</p></div>`;
 }
 function context(el){
   if(page==='localForm')return LocalUI.friendDraft();
   const row=el.closest('[data-index]');
   if(!row||page!=='edit')return null;
   return draft[+row.dataset.index];
 }
 const acct=r=>m.accounts.find(a=>a.n===r.account);
 function choose(mode,button){
   const r=context(button),box=button.closest('.fxPanel');
   if(!r||!box||!modes[mode])return;
   const c=box.dataset.currency;
   if(page==='localForm')LocalUI.capture();
   const repaint=()=>{if(box.isConnected)box.outerHTML=panel(r,c,acct(r))};
   if(mode==='live'){
     const done=q=>{
       if(r.fxCurrency!==c||r.fxMode!=='live')return;
       r.fxStatus='';
       if(q){r.fx=q.rate;r.fxAt=q.at}
       else r.fxStatus='未取到有效中行牌价。点实时牌价重试，或选择其他汇率。';
       if(page==='edit'&&draft.includes(r)||page==='localForm'&&r===LocalUI.friendDraft()){
         const owner=page==='localForm'?view:view.querySelector('[data-index="'+draft.indexOf(r)+'"]');
         const target=owner?.querySelector('.fxPanel');
         if(target?.dataset.currency===c)target.outerHTML=panel(r,c,acct(r));
       }
     };
     reset(r);r.fxMode='live';r.fxCurrency=c;r.fxStatus='查询中行现汇买入价…';repaint();
     try{Pricing.requestFx(c,done)}catch(e){done(null);toast(e.message)}
   }else {reset(r);r.fxMode=mode;repaint()}
   if(page==='edit')edited=true;
 }
 function input(el){
   if(!el.matches('.fxRate,[data-k="amount"],#ob-amount'))return;
   const r=context(el),box=(el.closest('[data-index]')||view).querySelector('.fxPanel');
   if(!r||!box)return;
   if(el.matches('.fxRate'))r.fx=el.value;
   else r.amount=el.value;
   if(page==='edit')edited=true;
   box.querySelector('.fxStatus').innerHTML=status(r,box.dataset.currency,acct(r));
 }
 return {options,reset,panel,input,choose,format,label};
})();
