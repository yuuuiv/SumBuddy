'use strict';
const TradeUI=(()=>{
 const T=Trades;
 let input=null,source='',preview=null,backfill=null,reading=false,remove=null;
 const label=t=>esc(t.n)+' · '+esc(t.c);
 const shares=x=>localUnits(x)+' 股';
 const stamp=f=>esc(f.date)+' · '+f.side+' '+shares(f.q);
 const canRead=()=>!db.demo&&SheetUI.enabled()&&typeof SheetPort.readHoldings==='function'&&SheetPort.linked();
 function actions(){
   return '<div class="fillTools">'+btn('pic',ic('img')+'识别成交截图','soft')+btn('tradeLog','成交记录 '+ic('next'))+'</div>';
 }
 function choose(){
   const groups=T.groups(db,T.symbol(input.c),input.bank);
   const known=groups.filter(x=>x.t);
   const picked=known.length===1?known[0]:null;
   return '<option value="">请选择持仓账户</option>'+groups.map(x=>option(x.g,x.label+(x.t?' · '+shares(x.t.q):' · 新股票'),input.g??picked?.g)).join('');
 }
 function receive(s){
   let parsed;
   try{parsed=T.parse(s,L.day())}catch(e){toast(e.message);return true}
   if(!parsed)return false;
   input=parsed;source=s;preview=null;homeText='';
   goto('tradeEdit');return true;
 }
 function editor(){
   const x=input;
   return head('核对成交')+'<div class="card">'+
     '<div class="spread"><h2>'+esc(x.bank||'股票成交')+'</h2><small>'+esc(x.n||'')+'</small></div>'+
     '<div class="two"><label>证券代码<input id="tradeCode" maxlength="9" value="'+esc(x.c)+'" placeholder="代码或代码.SH"></label>'+
     '<label>成交方向<select id="tradeSide">'+['买入','卖出'].map(k=>option(k,k,x.side)).join('')+'</select></label></div>'+
     '<label>持仓账户<select id="tradeGroup">'+choose()+'</select></label>'+
     '<div class="two"><label>成交股数<input inputmode="decimal" id="tradeQty" maxlength="17" value="'+esc(x.q)+'"></label>'+
     '<label>成交单价<input inputmode="decimal" id="tradePrice" maxlength="17" value="'+esc(x.price)+'"></label></div>'+
     '<label>成交日期<input type="date" id="tradeDate" value="'+esc(x.date)+'" max="'+L.day()+'"></label>'+
     (x.inferred?'<p class="hint">未读到成交日期，已填入今天。补录历史成交时请修改。</p>':'')+
     '<label>成交编号（选填）<input id="tradeRef" value="'+esc(x.ref)+'" maxlength="48" placeholder="同价同量的不同成交请填编号"></label>'+
     (x.order?'<p class="hint">委托金额 USD '+localUnits(x.order)+' 仅供核对，以成交股数和单价为准。</p>':'')+'</div>'+
     (x.mismatch?note('委托金额与成交明细相差较大。请对照原图检查股数和价格的小数点。',true):'')+
     (source?'<details class="how"><summary>查看识别文字</summary><pre>'+esc(source)+'</pre></details>':'')+
     note('只调整股票持仓。实际收付款请另行核对，回赠兑换无需再扣活期。')+
     rowActions('back','previewTrade','预览持仓变化');
 }
 document.addEventListener('input',e=>{
   if(e.target.id!=='tradeCode'||!input)return;
   input.c=e.target.value.trim().toUpperCase();input.g=null;input.n='';
   $('#tradeGroup').innerHTML=choose();
 });
 function log(){
   const rows=(db.securities||[]).flatMap((t,i)=>(t.fills||[]).map((f,j)=>({t,i,f,j})))
    .sort((x,y)=>y.f.date.localeCompare(x.f.date)||y.j-x.j);
   const content=rows.map(({t,i,f,j})=>{
     const p=db.positions[t.g];
     const undo=j===t.fills.length-1?btn('undoTrade','撤销','link',i):'';
     return '<div class="changeLine"><div class="posTop"><strong class="wrap">'+label(t)+'</strong>'+undo+'</div>'+
       '<div>'+stamp(f)+' × '+localUnits(f.price)+' '+esc(p.ccy)+'</div>'+
       '<small class="wrap">'+esc(p.bank)+(f.ref?' · '+esc(f.ref):'')+'</small></div>';
   }).join('');
   const pull=canRead()?list(action('tradeRead','从表格补录','仅读取「持仓明细」中带成交备注的股数变化',0,'down')):'';
   return head('成交记录')+'<div class="fillTools">'+btn('pic',ic('img')+'识别成交截图','soft')+btn('manualTrade','手动补录')+'</div>'+
     pull+title('本机成交')+(rows.length?list(content):empty('还没有成交记录'))+
     note('选择单笔股票成交通知或交割单。已提交、待成交的委托请等成交后再录入。每只股票可撤销最近一笔。');
 }
 function sheet(){
   const {pending,skipped}=backfill;
   return head('表格成交')+(pending.length?list(pending.map((x,i)=>action('tradeSelect',esc(x.n)+' · '+esc(x.c),
     stamp(x)+'<br>'+shares(x.before)+' → '+shares(x.expected),i)).join('')):empty('没有可补录的新成交'))+
     (skipped?note(skipped+' 条记录与本机股数、账户或成交明细不符，已跳过。',true):'')+
     note('只列出能核对原股数、成交明细和新股数的记录。逐笔确认后更新本机，不回写表格。');
 }
 function review(){
   const {base,updated,f,after,ccy,label:group}=preview;
   const quote=Market.latest(updated);
   return head('确认持仓变化')+'<div class="card fillPreview"><small class="wrap">'+esc(group)+'</small>'+
     '<div class="posTop"><strong class="wrap">'+label(base)+'</strong><b>'+f.side+'</b></div>'+
     '<div class="total wrap">'+shares(f.before)+' → '+shares(after)+'</div>'+
     slot('成交日期',esc(f.date))+slot('成交股数',shares(f.q))+slot('成交单价',localUnits(f.price)+' '+esc(ccy))+
     (f.ref?slot('成交编号',esc(f.ref)):'')+
     slot('持仓市值',money(Market.aum(base),ccy)+' → '+money(Market.aum(updated),ccy))+
     '<p class="hint">'+(base.q||base.fills?'沿用 '+esc(quote.at)+' 的估值单价':'首次持有，暂按成交价估值')+' '+localUnits(quote.p)+' '+ccy+'</p></div>'+
     note('不扣款，不新增收入或支出，不写入表格。确认后请勿再用另一张凭证重复登记。')+
     '<label class="check"><input type="checkbox" id="ack"><span>已核对股数、成交价和日期，确认未重复</span></label>'+
     rowActions('back','saveTrade','确认更新持仓');
 }
 function undoPage(){
   const {t,f}=remove;
   return head('撤销成交')+list(slot(label(t),stamp(f))+slot('恢复股数',shares(t.q)+' → '+shares(f.before)))+
     note('只撤销本机这笔股数变化。表格和现金余额保持不变。')+rowActions('back','confirmUndoTrade','确认撤销');
 }
 function show(x){
   preview={...T.prepare(db,x),snapshot:db};
   goto('tradeReview');
 }
 function act(a,d){
   switch(a){
    case 'tradeLog':goto('tradeLog');break;
    case 'manualTrade':
      source='';input={date:L.day(),c:'',q:'',price:'',side:'买入',bank:'',ref:''};goto('tradeEdit');break;
    case 'previewTrade':{
      const group=$('#tradeGroup').value;
      if(group==='')throw Error('请选择同币种的证券持仓账户。首次使用请先登记带代码和股数的持仓。');
      Object.assign(input,{c:$('#tradeCode').value.trim(),g:+group,side:$('#tradeSide').value,q:$('#tradeQty').value.trim(),
        price:$('#tradePrice').value.trim(),date:$('#tradeDate').value,ref:$('#tradeRef').value.trim()});
      show(input);break;
    }
    case 'tradeRead':
      if(!canRead())throw Error('请先绑定表格');
      reading=working=true;toast('正在读取持仓，尚未改动本机');SheetPort.readHoldings();break;
    case 'tradeSelect':show(backfill.pending[+d]);break;
    case 'saveTrade':
      if(page!=='tradeReview'||!preview||preview.snapshot!==db)throw Error('账本已变化，请重新核对');
      checkAck();persist(preview.data);
      finish('已更新至 '+shares(preview.after));break;
    case 'undoTrade':{
      const t=db.securities[+d];
      remove={snapshot:db,t,i:+d,f:t.fills.at(-1)};goto('undoTrade');break;
    }
    case 'confirmUndoTrade':
      if(page!=='undoTrade'||remove?.snapshot!==db)throw Error('请重新核对');
      persist(T.undo(db,remove.i));finish('已恢复上一笔股数');break;
    default:return false;
   }
   return true;
 }
 function finish(msg){
   input=preview=backfill=remove=null;source='';Pricing.reset();
   goto(Navigation.previous('portfolio',['tradeReview','tradeEdit','tradeSheet','undoTrade']));toast(msg);
 }
 function back(){
   if(page==='tradeEdit'){source='';input=null}
   if(page==='tradeReview')preview=null;
   if(page==='tradeSheet')backfill=null;
   if(page==='undoTrade')remove=null;
 }
 function onSheet(k,s){
   if(!reading||!['sheetError','holdingRows'].includes(k))return false;
   reading=working=false;toast('');
   if(k==='sheetError')toast(s);
   else{backfill=T.fromSheet(db,JSON.parse(s));goto('tradeSheet')}
   return true;
 }
 return {actions,receive,editor,log,sheet,review,undoPage,act,onSheet,back};
})();
