'use strict';
// All operations return a proposed copy. The view commits only after confirmation.
const LocalBook=(()=>{
 const L=typeof module==='undefined'?Ledger:require('./ledger.js');
 const M=typeof module==='undefined'?Market:require('./market.js');
 const currencies=['CNY',...M.fx];
 const check=(test,reason)=>{if(!test)throw Error(reason)};
 function label(s,k,max=40){
   const v=L.clean(s);check(v&&v.length<=max&&!/[|｜]/.test(v),'请填写'+k+'，最多 '+max+' 字，不能含竖线');return v;
 }
 function rate(x){
   const t=String(x??'').trim();
   check(/^\d{1,4}(\.\d{1,9})?$/.test(t)&&Number(t)>0,'请填写每 1 单位外币折合多少元人民币，最多 9 位小数');
   return Number(t);
 }
 const activeCurrencies=d=>M.fx.filter(c=>d.accounts.some(a=>a.ccy===c)||(d.positions||[]).some(a=>a.ccy===c));
 const wallets=d=>d.accounts.filter(a=>a.ccy==='CNY'&&!a.debt&&a.k!=='定期存款').map(a=>a.n);
 function ensureCurrency(d,ccy,input){
   check(currencies.includes(ccy),'请选择支持的币种');
   if(!d.rates[ccy]){
     const f=rate(input);
     d.rates[ccy]=f;
     d.rateDates={...d.rateDates,[ccy]:L.day()};
     if(d.priceFX){d.priceFX[ccy]=f;d.priceCash[ccy]=f}
   }
 }
 function opening(d,x){
   const n=label(x.name,'账户名',28),ccy=x.ccy||'CNY',debt=!!x.debt;
   check(!d.accounts.some(a=>a.n.toLowerCase()===n.toLowerCase()),'这个账户名已存在，请换一个');
   check(!['组合支付','未选择'].includes(n),'请使用具体的账户名');
   check(d.accounts.length<100,'每个账本最多可添加 100 个账户');
   ensureCurrency(d,ccy,x.fx);
   const b=/^0(?:\.0{1,2})?$/.test(String(x.b||0).trim())?0:L.amount(x.b,ccy);
   d.accounts.push({n,ccy,debt,b});
   if(x.notes&&ccy!=='CNY'&&!debt)d.noteAccounts=[...(d.noteAccounts||[]),n];
   // Base cash uses the original rate. Replay applies any later FX change once.
   d.cash=L.round(d.cash+b*d.rates[ccy]*(debt?-1:1),1e8);
 }
 function create(accounts){
   const d={v:1,asof:L.day(),fxDate:L.day(),rates:{CNY:1},cash:0,accounts:[],positions:[],orders:[],friends:[],history:[],batches:[]};
   check(Array.isArray(accounts)&&accounts.length,'请选择或填写至少一个记账账户');
   for(const x of accounts)opening(d,x);
   return L.validate(d);
 }
 function addAccount(db,x){
   const d=L.copy(db);opening(d,x);return L.validate(d);
 }
 function addPosition(db,x){
   const d=L.copy(db),product=label(x.name,'资产名称'),ccy=x.ccy;
   const value=L.amount(x.b,ccy);
   ensureCurrency(d,ccy,x.fx);
   if(!d.positions)d.positions=[];
   check(!d.positions.some(p=>p.product===product),'已有同名持仓，点原持仓可更新市值');
   check(d.positions.length<200,'持仓数量已达上限');
   const cny=value*d.rates[ccy];
   d.positions.push({product,bank:'手动登记',value,ccy,cny,firstDate:L.day()});
   if(x.track){
     const c=String(x.symbol||'').trim().toUpperCase(),q=Number(x.units);
     const wm=ccy==='USD'&&['boc','icbc'].includes(x.securityType);
     const ok=ccy==='USD'?(wm?/^[A-Z0-9]{6,20}$/.test(c):/^[A-Z]{1,6}$/.test(c)):ccy==='CNY'&&/^\d{6}(\.(SH|SZ))?$/.test(c);
     check(ok,'请核对证券或理财代码与币种');
     check(/^\d{1,8}(\.\d{1,8})?$/.test(String(x.units))&&q>0&&value>0,'请填写正数份额与总市值');
     check(M.validDate(x.quoteDay)&&x.quoteDay<=L.day(),'请核对当前估值日');
     const t={g:d.positions.length-1,c,n:product,q,p:value/q,v:value,d:x.quoteDay,track:true};
     if(wm)t.wm=true;
     if(wm&&x.securityType==='icbc'){
       check(/^\d{22}$/.test(x.disclosure||'')&&/^Z\d{13}$/.test(x.registration||''),'请核对银行披露页 ID 和登记编码');
       t.disclosure=x.disclosure;t.registration=x.registration;
     }
     delete d.marketChecked;
     d.securities=[...(d.securities||[]),t];
     d.positions[t.g].bank=M.provider(t);
   }
   d.cash=L.round(d.cash+cny,1e8);
   return L.validate(d);
 }
 function updateRate(db,ccy,spot,notes,date){
   check(activeCurrencies(db).includes(ccy),'请选择账本中的外币');
   check(M.validDate(date)&&date<=L.day()&&date>=lastRateDate(db,ccy),'汇率日期不能早于上次或晚于今天');
   const d=L.copy(db),one=rate(spot);
   d.priceFX={...d.rates,...d.priceFX,[ccy]:one};
   d.priceCash={...d.rates,...d.priceCash,[ccy]:one};
   d.manualFX={...d.manualFX,[ccy]:date};
   d.rateDates={...d.rateDates,[ccy]:date};
   if(d.quoteAt){delete d.quoteAt[ccy]}
   return L.validate(d);
 }
 const lastRateDate=(d,c)=>d.rateDates?.[c]||(d.fxAt||d.fxDate).slice(0,10);
 function addFriend(db,x,uid){
   const d=L.copy(db),person=label(x.person,'昵称',32),title=label(x.title,'往来项目名',60);
   const id='LOC-'+uid,ccy=x.ccy||'CNY',original=L.amount(x.amount,ccy),fields=L.fxFields(d,ccy,x),fx=fields.bookFx||1;
   ensureCurrency(d,ccy,fields.sellFx||fx);
   check(['收','付'].includes(x.dir),'请选择收付方向');
   check(!L.replay(db).friends.some(f=>f.title===title&&f.person===person&&Math.sign(f.remain)===(x.dir==='收'?1:-1)),'有同名未结项目，请核实或换个名称');
   d.friends.push({id,person,title,remain:L.round(original*fx)*(x.dir==='收'?1:-1),...L.denomination(ccy,original,fx),...fields});
   return L.validate(d);
 }
 function shipping(old,x){
   const ship=x?.shipped||'',order=x?.when||'';
   const stamp=v=>{
     const iso=v.length===16?v+':00':v;
     const time=Date.parse(iso+'Z');
     check(Number.isFinite(time)&&new Date(time).toISOString().slice(0,19)===iso&&iso.slice(0,10)<=L.day()&&time>=0,'请核对下单和发货时间');
     return time/86400000+25569;
   };
   const ordered=old?.ordered||(order?stamp(order):null);
   if(ship)check(!ordered||stamp(ship)>=ordered,'发货时间不能早于下单时间');
   return {...(ordered?{ordered}:{}),...(ship?{shipped:ship}:{})};
 }
 const defaultSaleTier='鱼小铺';
 const saleTiers=['普通',defaultSaleTier,'无忧卖'];
 function saleRate(tier){
   check(saleTiers.includes(tier),'请核对闲鱼订单费率');
   return tier==='普通'?.006:tier==='鱼小铺'?.016:.02;
 }
 function saleAmounts(gross,tier){
   const fee=L.round(gross*saleRate(tier));
   return {fee,net:L.round(gross-fee)};
 }
 // Older sheets used the second rate for 无忧卖. Keep that baseline readable
 // until the revised estimates have actually been reviewed and synced.
 function sheetSaleAmounts(row){
   const tier=row[9],legacy=tier==='无忧卖'&&row[10]===.016;
   return saleAmounts(row[8],legacy?'鱼小铺':tier);
 }
 function addOrder(db,x){
   x={tier:defaultSaleTier,...x};
   const d=L.copy(db),id=L.clean(x.id),title=label(x.title,'商品名称',60),gross=L.amount(x.amount);
   check(/^\d{19}$/.test(id),'请填写 19 位闲鱼订单号');
   check(!d.orders.some(o=>o.id===id)&&!L.replay(db).history.some(r=>r.order===id||(r.sheetId||r.id)==='XY-'+id),'该订单已登记或已到账');
   check(wallets(d).includes(x.account),'请先在资产页添加可收款的人民币账户');
   check(saleTiers.includes(x.tier)&&['待发货','已发货'].includes(x.status),'请核对订单状态和费率');
   const {fee,net}=saleAmounts(gross,x.tier);
   const qty=Number(x.qty||1);
   check(Number.isInteger(qty)&&qty>=1&&qty<=9999,'请核对件数');
   const unit=x.unit?L.amount(x.unit):L.round(gross/qty);
   const times=shipping(null,{when:x.when,shipped:x.status==='已发货'?x.shipped:''});
   d.orders.push({id,title,gross,fee,net,tier:x.tier,status:x.status,account:x.account,qty,unit,local14:true,feeVersion:2,...times});
   return L.validate(d);
 }
 function saleReceipt(db,x,uid){
   const id=L.clean(x.id),received=L.amount(x.received),current=L.replay(db);
   check(/^\d{19}$/.test(id),'请核对并填全 19 位闲鱼订单号');
   check(wallets(db).includes(x.account),'请选择人民币收款账户');
   check(!current.history.some(r=>r.order===id||(r.sheetId||r.id)==='XY-'+id),'该订单已经到账');
   const prior=current.orders.find(o=>o.id===id);
   const date=L.clean(x.paidOn);
   check(date&&date<=L.day(),'请核实到账日期');
   let d;
   if(prior){
     check((!x.amount||L.amount(x.amount)===prior.gross)&&(!x.qty||!prior.qty||+x.qty===prior.qty),'该订单号的成交价或数量与待收记录不同，请核实后再记');
     d=L.copy(db);
     const o=d.orders.find(o=>o.id===id);
     Object.assign(o,shipping(o,{when:x.when,shipped:o.shipped||x.shipped}),{status:'已发货',ship14:true});
   }else{
     check(!db.orders.some(o=>o.id===id),'该订单已登记，请核对到账记录');
     check(x.qty&&x.amount,'请补充数量和买家实付总额');
     d=addOrder(db,{...x,status:'已发货'});
   }
   const order=d.orders.find(o=>o.id===id);
   if(order.ordered)check(Date.parse(date+'T00:00:00Z')/86400000+25569>=Math.floor(order.ordered),'到账日期不能早于下单日');
   const review=L.preview(d,[{date,type:'闲鱼到账',account:x.account,order:id,amount:received,category:x.category??order.category??'二手交易'}],uid);
   review.batch.receipt={id,prior:prior||null};
   d.batches.push(review.batch);
   return {data:L.validate(d),order,warnings:review.warnings};
 }
 return {defaultSaleTier,saleTiers,saleRate,saleAmounts,sheetSaleAmounts,saleReceipt,create,addAccount,addPosition,updateRate,addFriend,addOrder,shipping,lastRateDate,activeCurrencies,currencies,wallets};
})();
if(typeof module!=='undefined')module.exports=LocalBook;
