'use strict';
const WealthUI=(()=>{
 let reading=false,preview=null,index=-1;
 const canRead=()=>!db.demo&&SheetUI.enabled()&&typeof SheetPort.readWealth==='function'&&SheetPort.linked();
 const amount=t=>Wealth.daily(t).change.toFixed(4)+' '+esc(t.ccy)+'/天';
 const summary=t=>esc(t.start)+' 至 '+esc(t.end)+' · '+amount(t);
 function termLine(x,delta){
   const t=x.term;
   return '<div class="changeLine"><div class="posTop"><strong class="flex wrap">'+esc(t.name)+'</strong>'+delta+'</div>'+
     '<small>定存日息估算 · 本金 '+money(t.principal,t.ccy)+'</small>'+
     '<div class="changePrice">预计利息 '+money(t.interest,t.ccy)+' ÷ '+x.days+' 天</div>'+
     '<small>'+summary(t)+'</small></div>';
 }
 function tools(){
   return '<div class="fillTools">'+(canRead()?btn('wealthRead','从表格补齐理财','soft'):'')+
     btn('termList','设置定存日息 '+ic('next'))+'</div>';
 }
 function listPage(){
   const saved=db.termDeposits||[];
   const options=m.accounts.map((a,i)=>({a,i,t:saved.find(x=>x.name===a.n)})).filter(x=>!x.a.debt&&(x.t||x.a.b>0));
   const known=x=>x.t||/定存|定期存款/.test(x.a.n);
   const items=rows=>list(rows.map(({a,i,t})=>action('termEdit',esc(a.n),t?summary(t):money(a.b,a.ccy)+' · 设置存期和预计利息',i)).join(''));
   const matched=options.filter(known);
   return head('定存日息')+note('每个存款账户设置一笔，按实际存期均摊预计总利息。只用于估值变动，不增加本金或收入。')+
     title('定存账户')+(matched.length?items(matched):empty('请从下方选择已有的存款账户'))+
     (options.length>matched.length?'<details class="how"><summary>选择其他账户</summary>'+items(options.filter(x=>!known(x)))+'</details>':'')+
     (canRead()?btn('wealthRead','从表格补齐理财','soft full mt'):'');
 }
 function editor(){
   const a=m.accounts[index],t=db.termDeposits?.find(x=>x.name===a.n);
   return head('设置定存日息')+'<div class="card"><h2>'+esc(a.n)+'</h2>'+slot('账户本金',money(a.b,a.ccy))+
    '<div class="two"><label>起息日<input type="date" id="termStart" value="'+esc(t?.start||L.day())+'"></label>'+
    '<label>到期日<input type="date" id="termEnd" value="'+esc(t?.end||'')+'"></label></div>'+
    '<label>预计总利息 · '+esc(a.ccy)+'<input inputmode="decimal" id="termInterest" value="'+esc(t?.interest||'')+'" placeholder="填写到期利息，不含本金"></label>'+
    '<p class="hint" id="termHint"></p></div>'+note('从起息日算到到期前一天。提前支取可修改存期和实际利息。')+
    rowActions('back','saveTerm','保存日息设置')+
    (t?btn('clearTerm','移除日息设置','link full mt'):'');
 }
 function values(){
   const {n:name,b:principal,ccy}=m.accounts[index],start=$('#termStart').value,end=$('#termEnd').value;
   if(!start||!end||end<=start)throw Error('到期日须晚于起息日');
   if(principal<=0)throw Error('请核对存款账户本金');
   return {name,start,end,principal,ccy,interest:L.amount($('#termInterest').value,ccy)};
 }
 function paint(){
   try{$('#termHint').textContent=amount(values())}
   catch{$('#termHint').textContent='填好存期和预计利息后显示每日估算'}
 }
 document.addEventListener('input',e=>{if(page==='termEdit'&&/^term/.test(e.target.id))paint()});
 function review(){
   const {added,skips,kept,receipts}=preview;
   if(receipts){
     const items=receipts.map(x=>{
       const t=db.securities.find(t=>t.c===x.c&&t.wm),pos=m.positions[t.g];
       const old=Returns.latestIncome(db,t,x.paid);
       const replace=old?.paid===x.paid&&old.payout!==x.payout;
       return '<div class="changeLine"><strong class="wrap">'+esc(Market.name(t,pos))+'</strong>'+
         '<small class="fund">'+esc(x.c)+' · '+esc(x.paid)+' 收益</small>'+
         '<div class="changePrice">'+(replace?signed(old.payout,'USD')+' → ':'')+signed(x.payout,'USD')+'</div>'+
         (x.at?'<small>净值日 '+esc(x.at)+' · '+x.nav.toFixed(6)+'</small>':'')+'</div>';
     }).join('');
     return head('核对银行收益')+list(items)+note('只更新本机估值。按银行收益日记录，保留较新的净值，不增加现金或流水。')+
       rowActions('back','wealthSave','确认更新 '+receipts.length+' 项');
   }
   const rows=added.map(({term,t,before,basis})=>{
     if(basis)return '<div class="changeLine"><strong>估值和持仓依据</strong><small class="fund">收盘参考 '+basis.closes.length+' 天 · 持仓成本 '+basis.costs.length+' 项</small>'+
       (basis.openings||[]).map(x=>'<div>'+esc(x.date+' '+x.ccy)+' 期初净额 '+money(x.q,x.ccy)+'</div>').join('')+
       (basis.conversions||[]).map(x=>'<div>'+esc(x.date)+' 换汇 '+money(x.amount,x.ccy)+' → '+money(x.received,x.to)+'</div>').join('')+
       (basis.origins||[]).map(x=>'<div>'+esc(x.c+' · '+x.start)+' · 本金 '+money(x.principal,x.at?'USD':'CNY')+(x.at?'<br>银行参考市值 '+money(x.value,'USD')+' · '+x.at:'')+'</div>').join('')+
       (basis.bankMarks||[]).filter(x=>x.paid).map(x=>'<div>'+esc(x.c+(x.at?' · 净值日 '+x.at:''))+'<br>'+esc(x.paid)+' 银行收益 '+signed(x.payout,'USD')+'</div>').join('')+
       (basis.dividends||[]).map(x=>'<div>'+esc(x.date+' '+x.c)+' 股息 '+money(x.amount,x.ccy)+'</div>').join('')+
       basis.interest.map(x=>'<div>'+esc(x.date+' '+x.name)+' 利息 '+money(x.amount)+'</div>').join('')+
       basis.wallet.map(x=>'<div>'+esc(x.name+' · '+x.fund)+' '+money(x.amount)+'</div>').join('')+'</div>';
     if(term)return '<div class="changeLine"><strong>'+esc(term.name)+'</strong><div>预计利息 '+money(term.interest,term.ccy)+'</div><small>'+summary(term)+'</small></div>';
     const v=Market.latest(t);
     return '<div class="changeLine"><strong class="wrap">'+esc(t.n)+'</strong><div class="posUnits">'+Dashboard.units(t,'USD')+'</div>'+
       '<small>'+esc(t.c)+' · '+esc(v.at)+'</small>'+(t.purchase?'<div>确认日 '+esc(t.purchase.start)+' · 本金 '+money(t.purchase.principal,'USD')+'</div>':'')+'<div>'+money(before,'USD')+' → '+money(Market.aum(t),'USD')+'</div></div>';
   }).join('');
   return head('核对理财资料')+(rows?list(rows):empty('暂无可补齐的理财资料'))+
     (kept.length?note(kept.map(esc).join('<br>')):'')+(skips.length?note(skips.map(esc).join('<br>'),true):'')+
     note(preview.photo?'将份额和净值补入原持仓，不重复增加本金。截图不含披露编号，可从表格补齐后自动查询。':
       '只补充本机的存期、理财资料和估值依据。换汇按流水编号核对，只用于计算差额。保留较新的净值，不增加现金或收入，不回写表格。')+
     (rows?rowActions('back','wealthSave','确认补齐 '+added.length+' 项'):'');
 }
 function act(k,id){
   switch(k){
    case 'termList':goto('termList');break;
    case 'termEdit':index=+id;goto('termEdit');paint();break;
    case 'saveTerm':
    case 'clearTerm':
      if(page!=='termEdit')return true;
      persist(Wealth.setTerm(db,m.accounts[index].n,k==='saveTerm'?values():null));
      goto(Navigation.previous('termList'));toast(k==='saveTerm'?'日息设置已保存':'日息设置已移除');break;
    case 'wealthRead':
      if(!canRead())throw Error('请先绑定自己的表格');
      reading=working=true;toast('正在读取理财资料，尚未写入');
      try{SheetPort.readWealth()}catch(e){reading=working=false;throw e}
      break;
    case 'wealthSave':
      if(page!=='wealthReview'||!preview?.added.length||db!==preview.snapshot)throw Error('请重新读取理财资料');
      persist(preview.data);preview=null;Pricing.reset();
      goto(Navigation.previous('valuation'));toast('已补齐本机理财资料');break;
    default:return false;
   }
   return true;
 }
 function receive(k,s){
   if(!reading||!['sheetError','wealthRows'].includes(k))return false;
   reading=working=false;toast('');
   if(k==='sheetError')toast(s);
   else{preview=Wealth.fromSheet(db,JSON.parse(s));goto('wealthReview')}
   return true;
 }
 function incomePhoto(text){
   const result=Wealth.bankPhoto(db,text);
   if(!result)return false;
   preview=result;goto('wealthReview');return true;
 }
 function photo(t){
   const data=L.validate({...db,securities:[...db.securities||[],t]});
   preview={snapshot:db,data,added:[{t,before:m.positions[t.g].value}],skips:[],kept:[],photo:true};
   goto('wealthReview');
 }
 return {canRead,termLine,tools,listPage,editor,review,act,receive,photo,incomePhoto,back:()=>{if(page==='wealthReview')preview=null}};
})();
