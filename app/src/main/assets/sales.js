'use strict';
const Sales=(()=>{
 const B=typeof module==='undefined'?LocalBook:require('./localbook.js');
 let filter='全部',query='',ship='',candidates=[],shippingInfo=null;
 function history(){
   return m.history.filter(x=>x.order||String(x.sheetId||x.id).startsWith('XY-')).map(x=>({
      id:Corrections.orderId(x),title:Corrections.order(db,Corrections.orderId(x))?.title||(x.memo||'').replace(/^闲鱼 · \d+ · /,''),status:'已到账',net:x.amount,date:x.date,account:x.account
   }));
 }
 const tierFor=s=>/无忧卖/.test(s)?'无忧卖':/普通(?:订单|卖家|费率)/.test(s)?'普通':B.defaultSaleTier;
 const find=id=>m.orders.find(o=>o.id===id);
 function rows(){
   const all=filter==='已到账'?history().reverse():m.orders.slice().reverse().filter(o=>filter==='全部'||filter===o.status);
   const hits=all.filter(o=>(o.id+' '+o.title).toLowerCase().includes(query.trim().toLowerCase()));
   return hits.map(o=>{
     const settled=o.status==='已到账';
     const actions=settled?'':`<div class="xyTools">${btn('xyCopy','再记同款','link',o.id)}${o.status==='待发货'?btn('xyShip','标为已发货','soft',o.id):!o.shipped?btn('xyShip','补发货时间','soft',o.id):''}${btn('xyPay','确认到账','primary',o.id)}</div>`;
     return `<div class="card xyRow"><div class="spread"><small>${esc(o.status)} · ${esc(o.id)}</small><strong class="num">${!settled&&o.tier==='无忧卖'?'≤ ':''}${money(o.net)}</strong></div>${btn('xyFocus','<strong class="wrap">'+esc(o.title)+'</strong>'+ic('next'),'xyDetail',o.id)}<small>${settled?esc(o.date)+' · '+esc(o.account):esc(o.qty||1)+' 件 · 成交 '+money(o.gross)+' · '+esc(o.tier)+(o.tier==='无忧卖'?' ≥ ':' ')+money(o.fee)}</small>${actions}</div>`;
   }).join('')||empty('没有匹配的订单');
 }
 function panel(){
    const t=L.totals(m);
    return `<div class="card salesSummary"><small>闲鱼待收净额${m.orders.some(o=>o.tier==='无忧卖')?' · 无忧卖按最低 2% 预估':''}</small><div class="total">${money(t.orders)}</div>
      ${Dashboard.projection(t)}
      <div class="two">${btn('local-order',ic('plus')+'登记订单','primary')}${btn('xyPic',ic('img')+'读订单截图','soft')}</div></div>
      <div class="xyTabs">${['全部','待发货','已发货','已到账'].map(s=>btn('xyFilter',s=== '全部'?'全部待收':s,s===filter?'soft':'link',s)).join('')}</div>
      <input type="search" maxlength="80" value="${esc(query)}" id="xyQuery" aria-label="查找订单" placeholder="搜索商品、订单号或尾号">
      <div id="xyRows">${rows()}</div>`;
 }
 function shipment(){
    const o=find(ship),setTime=o.status==='已发货';
    return head(setTime?'补发货时间':'确认已发货')+list(slot(esc(o.title),esc(ship))+slot('状态',setTime?'已发货':'待发货 → 已发货')+(shippingInfo?.when&&!o.ordered?slot('下单时间',esc(shippingInfo.when.replace('T',' '))):'')+slot('待收净额',num(o.net)))+
      `<label>发货时间${setTime?'':'（选填）'}<input type="datetime-local" id="shipTime" step="1" value="${esc(shippingInfo?.shipped||'')}"></label>`+
      (shippingInfo?.reminder?note(esc(shippingInfo.reminder),true):'')+note('本机更新同一笔待收，不会新增订单或增加余额。实际到账后再确认收款。')+rowActions('back','xyShipOK',setTime?'保存发货时间':'保存发货状态');
 }
 // 手机上的详情页把商品、数量、成交价放在订单编号之前。只提取字段，不保留收件信息和凭证。
 const norm=t=>String(t).normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/[ \t]*(?:\||丨)[ \t]*/g,' ').replace(/(\d)[ \t]*[.。·][ \t]*(?=\d{2}(?!\d))/g,'$1.');
 const orderLabel=/[订訂]\s*[单單]\s*(?:[编編缟]\s*)?[号號昜写]/;
 // Stay inside the numbered field. Never rescue a short order with digits from a payment or address.
 const fieldEnd=/交易快照|(?:支付宝|微信|支付|收款|商户|平台)?交易(?:单)?[号码]|(?:微信|支付宝)支付|收货地址|买家昵称|下单时间|付款时间|发货时间|成交时间|卖出获|还能赚|联系买家/;
 function orderNumber(field){
   let t=norm(field).replace(/\s/g,'').split(fieldEnd)[0].replace(orderLabel,'');
   t=t.replace(/复制|複製|拷贝/g,'').replace(/^[#:\-^⌃⌄><〈〉﹀∨∧↑↓▼▲▾▴vV˅˄]+|[⌃⌄∨∧▼▲^]+$/g,'');
   if(!/^[\dOoIl]{19}$/.test(t)||t.replace(/\D/g,'').length<17)return '';
   return t.replace(/[Oo]/g,'0').replace(/[Il]/g,'1');
 }
 function orderText(text){
   const s=norm(text);
   if(/商品信息|发货\s*\/\s*退款状态/.test(s))return s;
   const anchor=s.search(/成\s*交\s*[价份]|预\s*估\s*到\s*[手账帐]|实\s*际\s*到\s*[手账帐]|实\s*收\s*金\s*额/);
   if(anchor<0)return s;
   const end=s.slice(anchor).split(/交\s*易\s*快\s*照|支\s*付\s*宝\s*交\s*易|微\s*信\s*交\s*易|下\s*单\s*时\s*间|收\s*货\s*地\s*址/)[0];
   const match=orderLabel.exec(end);
   if(match&&orderLabel.test(end.slice(match.index+match[0].length)))return s;
   // ML Kit can put the right-hand number above the label, or return only the copy control.
   const token=/(?:^|\n)[ \t]*([\dOoIl][\dOoIl \t]{17,32})[ \t]*(?:复\s*制|(?=\s*[订訂]\s*[单單]))/g;
   const candidates=[...end.matchAll(token)].filter(x=>orderNumber(x[1])&&(!match||x.index<match.index));
   if(candidates.length!==1)return s;
   const row=candidates[0],start=anchor+row.index;
   if(match){
     const between=end.slice(row.index+row[0].length,match.index);
     if(between.trim()||/[\dOoIl]/.test(end.slice(match.index+match[0].length).split(/\n/)[0]))return s;
   }else if(/交易|支付号|订单|收件|电话|https?:/.test(end.slice(0,row.index).replace(/\s/g,'')))return s;
   return s.slice(0,start)+'\n订单编号 '+orderNumber(row[1])+' 复制\n'+s.slice(anchor+(match?match.index+match[0].length:row.index+row[0].length));
 }
 // These labels describe different amounts even when shown on the same sale.
 const takeLabel=/(?:预估到[手账帐]|实际到[手账帐]|实收金额|到账金额)/;
 const paidChannel=/已(?:到达|到[账帐](?:至|到)?|存入|转入)(?:您|你)?的?(支付宝|微信)/;
 const seller=/发货凭证|买家昵称|联系买家|查看钱款/;
 const blocked=/交易关闭|交易取消|取消订单|已取消|退款中|退款成功|申请退款|退款完成|待退款|退货中|买家已付款|待付款|未付款|未到账|待到账|预计到账|延迟到账|冻结|待发货|等待发货|待买家确认|等待买家确认|请尽快发货|将自动确认收货|担保账[户戶]中|联系卖家|卖家昵称/;
 const success=u=>/交易成功|交易完成/.test(u.slice(0,110));
 const finalOrder=u=>success(u)||paidChannel.test(u)||/交易关闭|已取消订单|退款成功|已确认收货|退款中|已到账/.test(u.slice(0,110));
 function looksLike(t){
   if(!t||/^\s*[\[{]/.test(t))return false;
   const u=orderText(t).replace(/\s/g,'');
   if(paidChannel.test(u)&&(seller.test(u)||orderLabel.test(u)&&/成交[价份]/.test(u)))return true;
   if(success(u)&&(takeLabel.test(u)||seller.test(u))&&/(闲鱼|发货凭证|订单编号|预估到手|查看钱款)/.test(u))return true;
   return (orderLabel.test(u)||u.includes('支付宝担保'))&&/(买家已付款|已发货|请尽快发货|待发货|担保账[户戶]|发货凭证|待买家确认|单价|成交价)/.test(u);
 }
 function timeAfter(text,key){
   const tail=(text.split(key)[1]||'').replace(/[一–—]/g,'-');
   const tm=tail.match(/^[:：]?(20\d\d)[.\-/年](\d{1,2})[.\-/月](\d{1,2})日?T?(\d{1,2}):(\d{2})(?::(\d{2}))?/);
   if(!tm)return '';
   const [,y,m,d,h,n,z='00']=tm.map(x=>x?.padStart(2,'0'));
   const iso=y+'-'+m+'-'+d+'T'+h+':'+n+':'+z;
   return Number.isFinite(Date.parse(iso+'Z'))&&new Date(iso+'Z').toISOString().slice(0,19)===iso?iso:'';
 }
 function mobile(text,match){
   const before=text.slice(0,match.index),after=text.slice(match.index+match[0].length).replace(/\s/g,'');
   const compact=before.replace(/\s/g,'');
   const id=orderNumber(after.split(/复制|複製/)[0]||'')||
     (/^[:#^⌃⌄∨∧vV]*复制/.test(after)?orderNumber(after):'');
   const block=before.split(/成\s*交\s*[价份]/);
   const top=block[0],pricePanel=(block[1]||'').split(/商\s*品\s*总\s*价|运\s*费|优\s*惠/)[0].replace(/\s/g,'');
   const moneyRx=/(?:[¥￥羊丰Y]\s*|(?<![\d.]))(\d{1,8}\.\d{2})(?!\d)/gi;
   const gross=[...pricePanel.matchAll(moneyRx)],prices=[...top.matchAll(moneyRx)];
   const last=prices[prices.length-1];
   let amount=gross.length&&gross.every(g=>g[1]===gross[0][1])?+gross[0][1]:'',unit=last?+last[1]:'';
   const candidate=last?top.slice(0,last.index).trim().split('\n').pop().replace(/^[【\[]([^】\]]+)[】\]]\s*$/, '$1').replace(/[\s$¥￥j:]+$/g,'').replace(/\s/g,''):'';
   const title=(/^[\u3400-\u9fff][\u3400-\u9fffA-Za-z0-9·()]{1,49}$/.test(candidate)&&!/(地址|街道|路|电话|发货|收货|凭证|买家|订单|付款|商家|查看|复制|小区|单元|楼|联系|担保)/.test(candidate)?candidate:'');
   const tail=last?top.slice(last.index+last[0].length):top;
   const count=tail.match(/[xX×✕*]\s*(\d{1,4})(?!\d)/);
   let qty=count?+count[1]:'';
   const notes=[];
   if(!id)notes.push('未读全 19 位订单号，请复制原编号');
   if(!amount)notes.push('请按担保账户的成交价填写总额');
   if(!unit||!amount||Math.round(unit*100)*qty!==Math.round(amount*100)){
     const implied=Math.round(amount*100)/Math.round(unit*100);
     if(/服务$/.test(title)&&Number.isInteger(implied)&&implied>=1&&implied<=9999&&!/运费[¥￥]?[1-9]|优惠|折扣/.test(compact)){
       qty=implied;notes.push('已按成交价和单价推算为 '+qty+' 件，请核对数量');
     }else if(!qty||unit&&amount){
       notes.push('请核对单价、件数及运费，保留截图成交价');
     }
   }
   const header=compact.slice(0,180);
   const shipped=timeAfter(after,'发货时间'),when=timeAfter(after,'下单时间');
   const status=shipped||/已发货|待买家确认收货|发货凭证|后将自动确认收货/.test(header)?'已发货':'待发货';
   return {id,title,qty,status,when,shipped,amount,unit,tier:tierFor(compact),reminder:notes.join('。')};
 }
 // Only the product block can supply unit price and quantity. Keep masked
 // wallet numbers and payment references out of the money and order fields.
 function receipt(text){
   let s=orderText(text),match=orderLabel.exec(s);
   if(!match){
     // Keep a clearly completed seller draft even when OCR lost the ID row.
     // Never borrow digits from the wallet reference.
     const u=s.replace(/\s/g,'');
     if(!seller.test(u)||!success(u)&&!paidChannel.test(u))return null;
     const end=s.search(fieldEnd);
     s=end<0?s+'\n订单编号':s.slice(0,end)+'\n订单编号\n'+s.slice(end);
     match=orderLabel.exec(s);
   }
   if(orderLabel.test(s.slice(match.index+match[0].length)))return null;
   const before=s.slice(0,match.index),header=before.replace(/\s/g,''),compact=s.replace(/\s/g,'');
   const channel=header.match(paidChannel)?.[1];
   if(blocked.test(compact)||/商品信息|发货\/退款状态/.test(compact))return null;
   const hasNet=takeLabel.test(header),hasPrice=/成交[价份]|商品总价/.test(header);
   if(!hasNet&&!hasPrice||!hasNet&&!channel&&!seller.test(compact))return null;
   const tail=s.slice(match.index+match[0].length).replace(/\s/g,'');
   const completed=timeAfter(tail,'成交时间')||timeAfter(tail,'交易成功时间')||timeAfter(tail,'确认收货时间');
   if(!success(header)&&!channel&&!(completed&&seller.test(compact)))return null;
   const label=/预\s*估\s*到\s*[手账帐]|实\s*际\s*到\s*[手账帐]|实\s*收\s*金\s*额|到\s*账\s*金\s*额|商\s*品\s*总\s*价|成\s*交\s*[价份]/;
   const prefix=before.split(label)[0],tmp=prefix+'\n成交价\n'+s.slice(match.index);
   const result=mobile(tmp,orderLabel.exec(tmp));
   const amountFor=rx=>{
     const vals=Array.from(header.matchAll(rx),x=>+x[1]);
     return vals.length&&vals.every(x=>x===vals[0])?vals[0]:'';
   };
   const actual=/实际到[手账帐]|实收金额|到账金额/.test(header);
   const net=actual?amountFor(/(?:实际到[手账帐]|实收金额|到账金额):?[¥羊丰Y]?(\d{1,8}(?:\.\d{1,2})?)(?![\d.])/g):
     amountFor(/预估到[手账帐]:?[¥羊丰Y]?(\d{1,8}(?:\.\d{1,2})?)(?![\d.])/g);
   const price=amountFor(/(?:成交[价份]|商品总价)(?:\([^()]{0,60}\))?:?[¥羊丰Y]?(\d{1,8}\.\d{2})(?![\d.])/g)||
     amountFor(/(?:成交[价份]|商品总价)[^¥.价手账]{0,48}¥(\d{1,8}\.\d{2})(?![\d.])/g);
   const unit=result.unit;
   let qty=result.qty,reminder='';
   if(!qty&&unit){
     const count=price?Math.round(price*100)/Math.round(unit*100):0;
     if(Number.isInteger(count)&&count>0&&count<=9999)qty=count;
     if(!hasPrice&&net){
       // Pale quantity labels can disappear. Only infer multiple pieces if
       // a unique whole count reproduces the shown net down to the cent.
       const matches=new Set();
       for(const tier of B.saleTiers){
         const n=Math.round(net/(unit*(1-B.saleRate(tier))));
         if(n>=1&&n<=9999&&B.saleAmounts(Math.round(unit*100)*n/100,tier).net===net)matches.add(n);
       }
       if(matches.size===1)qty=[...matches][0];
     }
     if(qty>1)reminder='按单价和'+(price?'成交价':'到手金额')+'推算为 '+qty+' 件，请核对数量。';
   }
   const gross=price||(!hasPrice&&unit&&qty?Math.round(unit*100)*qty/100:'');
   const channels=tail.split(/收货地址|买家昵称|下单时间/)[0];
   const wechat=channel==='微信'||/微[信倍]交易(?:单)?[号码]|微信支付(?:订单|交易)号/.test(channels)||/收款(?:账户|方式|渠道)[:：]?微信|到账至微信|已存入微信/.test(compact);
   const ali=channel==='支付宝'||/支付宝交易(?:单)?[号码]/.test(channels);
   const method=wechat&&ali?'':wechat?'微信零钱':'支付宝余额';
   const tier=tierFor(header);
   // A seller view can show only the base fee, even after a second service
   // charge has posted. A labelled actual receipt always takes precedence.
   const baseOnly=!actual&&gross&&net&&net===B.saleAmounts(gross,'普通').net;
   const useRate=!actual&&(!hasNet||baseOnly||tier==='无忧卖');
   const received=useRate?(gross&&tier!=='无忧卖'?B.saleAmounts(gross,tier).net:''):(gross&&net>gross?'':net);
   return {id:result.id,title:result.title,unit,qty,when:result.when,shipped:result.shipped,
     amount:gross,received,reminder,baseEstimate:baseOnly?net:null,receivedSource:useRate?'fee':!received?'missing':actual?'actual':'estimate',
     completed,paidOn:completed.slice(0,10),method,
     channelHint:wechat&&ali?'渠道不一致，请选择':channel?'已到达'+channel:wechat?'微信交易号':ali?'支付宝交易号':'默认支付宝',tier,status:'已到账'};
 }
 function parseOrders(text){
   const done=receipt(text);
   if(done)return [done];
   const s=orderText(text),match=orderLabel.exec(s);
   const compact=s.replace(/\s/g,'');
   if(finalOrder(compact)&&!/商品信息|发货\/退款状态/.test(compact))return [];
   if(match&&!orderLabel.test(s.slice(match.index+match[0].length))&&
     /成交[价份]|在支付宝担保|发货凭证|待买家确认收货|买家已付款/.test(s.slice(0,match.index).replace(/\s/g,''))&&
     !/发货\/退款状态|商品信息.*单价\/数量/.test(compact)){
     return [mobile(s,match)];
   }
   if(/买家已付款|担保账户|发货凭证|待买家确认收货/.test(compact))return [];
   const desktop=s.replace(orderLabel,'订单编号').replace(/(\d{5,})[ \t]+(?=\d{5,})/g,'$1');
   const ids=[...desktop.matchAll(/(?<!微信支付)(?<!支付宝)(?<!支付)订\s*单\s*编?\s*号\s*[:：#]?\s*(\d{19})(?!\d)/g)];
   return ids.slice(0,15).map((match,i)=>{
     const part=desktop.slice(match.index+match[0].length,ids[i+1]?.index??desktop.length);
     const status=desktop.slice(Math.max(0,match.index-12),match.index).includes('已发货')?'已发货':'待发货';
     const prices=[...part.matchAll(/[¥￥]\s*(\d+(?:\.\d{1,2})?)/g)].map(r=>+r[1]);
     const qty=+(part.match(/[xX×*]\s*(\d{1,4})\b/)?.[1]||1);
     const tm=part.match(/20\d\d-\d\d-\d\d\s+\d\d:\d\d:\d\d/);
     const compact=part.replace(/\s+/g,'');
     const name=part.split(/\n/).map(x=>x.split(/(?:已发货|待发货|[¥￥]|\d+\.\d{2})/)[0].trim())
         .find(x=>/[\u4e00-\u9fa5]{3}/.test(x)&&!/(下单|操作|备注|买家|收货|联系|包邮|详情|订单|数量|退款|[|｜])/.test(x)&&x.length<=60);
     const title=name||'';
     const valid=prices.length===2&&Math.round(100*prices[0]*qty)===Math.round(100*prices[1]);
     return {id:match[1],title,qty,status,tier:tierFor(part),when:tm?tm[0].replace(/\s+/,'T'):'',amount:valid?prices[1]:'',unit:valid?prices[0]:''};
   });
 }
 function matchState(o){
   const here=find(o.id);
   if(here&&o.status==='已发货'&&(here.status==='待发货'||here.status==='已发货'&&!here.shipped&&o.shipped)){
     if(!o.amount||o.amount!==here.gross||o.qty&&here.qty&&o.qty!==here.qty)return '金额或数量待核对';
     return here.status==='已发货'?'补发货时间':'更新发货';
   }
   return db.orders.some(x=>x.id===o.id)||history().some(x=>x.id===o.id)?'已登记':'';
 }
 function choose(){
   return head('选择一笔订单')+note('请核对 19 位编号和金额。每次只填一笔，截图不会上传。')+list(candidates.map((o,i)=>{
     const old=matchState(o);
     return btn('xyChoose',`<span class="flex wrap">${esc(o.id||'订单号待填')}<small>${esc(o.title||'商品名待填')}</small><small>${esc(o.status)} · ${o.qty?esc(o.qty)+' 件 · ':''}${o.amount?money(o.amount):'金额待填'}</small></span>${old||ic('next')}`,'item',i);
   }).join(''));
 }
 function receive(s){
   shippingInfo=null;
   const done=receipt(s);
   if(done){
     candidates=[];
     if(done.id&&history().some(o=>o.id===done.id)){
       mode='sales';filter='已到账';query=done.id;goto('friends',true,false,true);toast('这笔已到账，未重复记账');return;
     }
     LocalUI.actLocal('local-receipt',done);return;
   }
   const compact=norm(s).replace(/\s/g,'');
   if((finalOrder(compact)||/预估到手/.test(compact.slice(0,110)))&&!/商品信息|发货\s*\/\s*退款状态/.test(s)){
     toast('请先核对交易状态，到账后从原订单确认收款');return;
   }
   candidates=parseOrders(s);
   if(!candidates.length){LocalUI.actLocal('local-order',{status:'待发货'});toast('没有识别到完整订单号，请手动核对');return}
   goto('xyChoose');
 }
 function act(k,id){
   switch(k){
     case 'sales':query='';filter='全部';return false;
     case 'xyFilter':filter=id;goto('friends',false);break;
     case 'xyPic':App.pick();break;
     case 'xyCopy':{
       const o=find(id);
       LocalUI.actLocal('local-order',{title:o.title,unit:o.unit||L.round(o.gross/(o.qty||1)),qty:1,account:o.account,amount:o.unit||L.round(o.gross/(o.qty||1))});break;
     }
     case 'xyChoose':{
       const o=candidates[+id];
       const state=matchState(o);
       if(state==='更新发货'||state==='补发货时间'){ship=o.id;shippingInfo=o;goto('xyShip');break}
       if(state)throw Error(state==='已登记'?'订单已登记，未重复添加':'同编号金额或数量不符，请手动核对原订单');
       LocalUI.actLocal('local-order',o);break;
     }
     case 'xyShip':shippingInfo=null;ship=id;goto('xyShip');break;
     case 'xyShipOK':{
       const prior=find(ship);
       if(page!=='xyShip'||!prior||prior.status==='已发货'&&prior.shipped)throw Error('请重新核对订单');
       const info=LocalBook.shipping(prior,{...shippingInfo,shipped:$('#shipTime').value});
       if(prior.status==='已发货'&&!info.shipped)throw Error('请先填写发货时间');
       persist({...db,orders:db.orders.map(x=>x.id===ship?{...x,...info,status:'已发货',ship14:true}:x)});
       shippingInfo=null;
       saved('已发货');toast(prior.status==='已发货'?'已补发货时间，余额未变':'发货状态已保存，余额未变');break;
     }
     case 'xyNewPaid':{
       const r=draft[0];
       if(page!=='edit'||draft.length!==1||r.type!=='闲鱼到账'||r.order||RecordUI.edit())throw Error('请从单笔闲鱼到账补登记');
       LocalUI.actLocal('local-receipt',{paidOn:r.date,account:r.account,title:r.memo,category:r.category,
         ...(r.amount?{received:r.amount,receivedSource:'manual'}:{})});
       break;
     }
     case 'xyPay':{
       const o=find(id);if(!o)throw Error('订单状态已变动');
       start([{type:'闲鱼到账',account:o.account,amount:o.tier==='无忧卖'?'':o.net,order:o.id,memo:o.title,notice:'仅在钱款实际到账后确认。到账金额或账户有变化时请改为实收。'}]);break;
     }
     default:return false;
   }
   return true;
 }
 function saved(status){
   mode='sales';candidates=[];filter=status;query='';
   goto('friends',true,false,true);
 }
 function input(el){
   if(el.id==='ob-id'){const id=orderNumber(el.value);if(id&&id!==el.value)el.value=id}
   if(el.id==='xyQuery'){query=el.value;$('#xyRows').innerHTML=rows()}
   if(['ob-unit','ob-qty'].includes(el.id)&&$('#ob-unit')?.value&&$('#ob-qty')?.value){
     $('#ob-amount').value=L.round(+$('#ob-unit').value*+$('#ob-qty').value)||'';
   }
 }
 return {location:()=>({query,filter}),restoreLocation:v=>{if(v){query=v.query;filter=v.filter}},panel,act,shipment,receive,saved,choose,input,parseOrders,looksLike,receipt,orderNumber};
})();
if(typeof module!=='undefined')module.exports=Sales;
