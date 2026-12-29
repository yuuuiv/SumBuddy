'use strict';
const FxUI=(()=>{
 const names={CNY:'人民币',JPY:'日元',HKD:'港币',USD:'美元',KRW:'韩元'};
 const options=Object.entries(names).map(([c,label])=>[c,label+' · '+c]);
 const modes={live:'现汇卖出',book:'含货转费',four:'4 汇',custom:'自定义'};
 const format=(c,rate)=>c==='JPY'?'100 日元 = '+Number((rate*100).toFixed(7))+' 元':'1 '+c+' = '+rate+' 元';
 const terms=r=>r.feeCount?'货转费 '+r.feePct+'% × '+r.feeCount+' 次':'不加货转费';
 const label=r=>esc(modes[r.fxMode]||'入账汇率')+' · '+esc(format(r.ccy,r.bookFx))+
   (r.sellFx?'<small class="fund">中行现汇卖出 '+esc(format(r.ccy,r.sellFx))+(r.fxMode==='book'?'<span class="fxCost">'+esc(terms(r))+'</span>':'')+'</small>':'')+
   (r.fxAt?'<small class="fund">'+esc(r.fxAt)+'</small>':'');
 const requests=new WeakMap();
 function reset(r){
   requests.delete(r);
   for(const k of ['fx','fxAt','fxMode','fxCurrency','fxStatus','keepFx','sellFx','feePct','feeCount'])delete r[k];
 }
 function status(r,c){
   if(r.fxStatus&&(!r.date||r.date>=L.day()))return esc(r.fxStatus);
   let f;
   try{f=L.fxFields(db,c,r)}catch(e){return esc(e.message)}
   const amount=+r.amount,valid=amount>0&&Number.isFinite(amount)&&(!['JPY','KRW'].includes(c)||Number.isInteger(amount));
   const parts=[];
   if(r.keepFx)parts.push('沿用入账时汇率');
   if(f.sellFx)parts.push('中行现汇卖出'+(f.fxMode==='book'?' '+format(c,f.sellFx):''));
   if(f.fxAt)parts.push(f.fxAt.slice(5,16));
   const cost=f.sellFx&&f.fxMode==='book'?'<span class="fxCost">'+esc(terms(f))+'</span>':'';
   return (parts.length?'<small>'+esc(parts.join(' · '))+cost+'</small>':'')+
      '<span>'+esc(format(c,f.bookFx))+'</span>'+(valid?'<strong>折合 '+money(L.round(amount*f.bookFx))+'</strong>':'');
 }
 function panel(r,c){
   if(!c||c==='CNY')return '';
   const mode=r.fxMode||'live';
   const buttons=Object.entries(modes).filter(([k])=>k!=='four'||c==='JPY').map(([k,n])=>
     `<button type="button" data-act="fxChoice" data-id="${k}" aria-pressed="${!r.keepFx&&k===mode}">${n}</button>`).join('');
   const fee=mode==='book'&&!r.keepFx?`<details class="fxFee"><summary>调整货转费</summary><div class="two">
     <label>单次费率（%）<input class="feePct" inputmode="decimal" maxlength="7" value="${esc(r.feePct??1.95)}"></label>
     <label>计费次数<select class="feeCount">${[0,1,2].map(i=>option(i,i?i+' 次':'不加费',r.feeCount??2)).join('')}</select></label>
    </div><small>仅用于这笔估算，两次按复利计算。</small></details>`:'';
   return `<div class="fxPanel" data-currency="${esc(c)}"><div class="fxModes" role="group" aria-label="汇率选择">${buttons}</div>`+
    (mode==='custom'&&!r.keepFx?`<label>1 ${esc(c)} 折合人民币<input class="fxRate" inputmode="decimal" value="${esc(r.fx||'')}" placeholder="每 1 单位的汇率"></label>`:'')+
    `<div class="fxStatus" role="status">${status(r,c)}</div>${fee}</div>`;
 }
 function context(el){
   if(page==='localForm')return LocalUI.friendDraft();
   if(page==='subPayment')return SubUI.paymentDraft();
   const row=el.closest('[data-index]');
   if(!row||page!=='edit')return null;
   return draft[+row.dataset.index];
 }
 function request(r,c){
   if(r.date&&r.date<L.day())return;
   if(requests.has(r))return;
   const task={};requests.set(r,task);
   r.fxStatus='正在查询中行现汇卖出价…';
   function done(q){
     if(requests.get(r)!==task)return;
     requests.delete(r);
     if(q&&q.at.slice(0,10)===L.day()){r.fx=q.rate;r.fxAt=q.at;r.fxCurrency=c;delete r.fxStatus}
     else r.fxStatus='未取得中行现汇卖出价。点选汇率重试，或手动输入。';
     for(const box of view.querySelectorAll('.fxPanel')){
       if(context(box)===r&&box.dataset.currency===c)box.querySelector('.fxStatus').innerHTML=status(r,c);
     }
   }
   try{Pricing.requestFx(c,done)}catch{done(null)}
 }
 function mount(){
   for(const box of view.querySelectorAll('.fxPanel')){
     const r=context(box),c=box.dataset.currency;
     if(!r||r.keepFx||r.fxStatus||r.fx||r.fxMode&&r.fxMode!=='book')continue;
     if(!Market.selling(db,c)&&db.autoPrices!==false&&!db.demo)request(r,c);
     box.querySelector('.fxStatus').innerHTML=status(r,c);
   }
 }
 function choose(mode,button){
   const r=context(button),box=button.closest('.fxPanel');
   if(!r||!box||!modes[mode])return;
   const c=box.dataset.currency;
   if(page==='localForm')LocalUI.capture();
   const reuse=mode==='book'&&r.fxMode==='live'&&!r.keepFx&&r.fxCurrency===c&&r.fxAt&&r.fx?{fx:r.fx,fxAt:r.fxAt,fxCurrency:c}:{};
   const fee={feePct:r.feePct,feeCount:r.feeCount};
   const retry=r.fxStatus||r.fxMode==='book'||!r.fxMode;
   reset(r);Object.assign(r,fee,reuse,{fxMode:mode});
   if(mode==='live'||mode==='book'&&!r.fx&&(retry||!Market.selling(db,c)))request(r,c);
   if(box.isConnected)box.outerHTML=panel(r,c);
   if(page==='edit')edited=true;
 }
 function input(el){
   if(!el.matches('.fxRate,.feePct,.feeCount,[data-k="amount"],[data-k="date"],#ob-amount,#payAmount'))return;
   const r=context(el),box=(el.closest('[data-index]')||view).querySelector('.fxPanel');
   if(!r||!box)return;
   if(el.matches('.fxRate'))r.fx=el.value;
   else if(el.matches('.feePct'))r.feePct=el.value;
   else if(el.matches('.feeCount'))r.feeCount=Number(el.value);
   else if(el.dataset.k==='date')r.date=el.value;
   else r.amount=el.value;
   if(page==='edit')edited=true;
   box.querySelector('.fxStatus').innerHTML=status(r,box.dataset.currency);
 }
 return {options,reset,panel,input,choose,format,label,mount,modes,terms};
})();
