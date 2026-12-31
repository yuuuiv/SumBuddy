'use strict';
const Reconcile=(()=>{
 const L=typeof module==='undefined'?Ledger:require('./ledger.js');
 const B=typeof module==='undefined'?LocalBook:require('./localbook.js');
 const MarketData=typeof module==='undefined'?Market:require('./market.js');
 const day=n=>new Date(Math.floor(n-25569)*86400000).toISOString().slice(0,10);
 const serial=s=>Date.parse(s+'T00:00:00Z')/86400000+25569;
 const supported=['收入','支出','利息','退款','手续费','转账','还款'];
 const ok=(v,msg)=>{if(!v)throw Error(msg)};
 const ta=o=>o.sheetId||o.id;
 const same=(a,b,keys)=>keys.every(k=>(a[k]??'')===(b[k]??''));
 const simple=t=>['支出','收入','退款','利息','手续费'].includes(t.type)&&!t.target&&!t.split;
 const moving=t=>['转账','还款'].includes(t.type);
 const shared=t=>L.splitTypes.includes(t.type);
 const categoryColumn=raw=>['期初分类','分类','账单分类'].includes(raw[0][0][21]);
 const onlyCategory=keys=>keys.length===1&&keys[0]==='category';
 const editable={date:'日期',account:'付款账户',amount:'原币金额',type:'类型',memo:'备注',category:'分类'};
 const moveFields={date:'日期',account:'转出账户',amount:'转出金额',target:'转入账户',split:'转入金额',memo:'备注',category:'分类'};
 function moveOK(db,book,t,posted=true){
   const from=db.accounts.find(a=>a.n===t.account),to=db.accounts.find(a=>a.n===t.target);
   if(!moving(t)||!from||!to||from===to||from.debt||!!to.debt!==(t.type==='还款')||
     from.ccy!==t.ccy||[from,to].some(a=>book.A.get(a.n)!==a.ccy))return false;
   const cross=to.ccy!==t.ccy,received=cross?t.split:t.amount;
   return (cross?t.type==='转账'&&Number.isFinite(received):!t.split)&&
     [from,to].every((a,i)=>{const n=i?received:t.amount;return n>0&&L.round(n,['JPY','KRW'].includes(a.ccy)?1:100)===n})&&
     (!posted||t.posted?.[0]===-t.amount&&t.posted[1]===received);
 }
 const eqT=(a,b)=>same(a,b,['date','account','amount','type','memo','target','split','ccy','category'])&&
   (a.ccy==='CNY'||!a.bookFx||!b.bookFx||L.round(a.bookFx,1e9)===L.round(b.bookFx,1e9));
 const closeT=(a,b)=>same(a,b,['date','account','amount','type','target'])&&
   !(L.rideKey(a)&&L.rideKey(b)&&L.rideKey(a)!==L.rideKey(b));
 const eqO=(a,b)=>same(a,b,['title','gross','qty','tier']);
 const paid=o=>o.status==='已到账';
 const txRow=r=>({id:ta(r),date:r.date,account:r.account,amount:r.amount,type:r.type==='闲鱼到账'?'收入':r.type,
                  target:r.target||'',memo:r.memo||'',split:r.split||'',ccy:r.ccy,...(r.ccy!=='CNY'&&r.bookFx?{bookFx:r.bookFx}:{}),
                  ...(r.type==='转账'&&r.incoming?.amount&&r.incoming.ccy!==r.ccy?{split:r.incoming.amount,incoming:{ccy:r.incoming.ccy,amount:r.incoming.amount}}:
                    r.type==='转账'&&r.legCcy?{split:r.legAmount,incoming:{ccy:r.legCcy,amount:r.legAmount}}:{}),
                  ...(r.settledCny?{settledCny:r.settledCny}:{})});
 const xy=id=>'XY-'+id;
 const pick=(a,i)=>a[i]||'';
 const info=o=>o.id+' · '+o.title;
 const valueT=t=>t.ccy==='CNY'?'¥'+t.amount.toFixed(2):t.amount+' '+t.ccy+
    (t.bookFx?' × '+t.bookFx+' ≈ ¥'+L.round(t.amount*t.bookFx).toFixed(2):'');
 const textT=t=>payment(t)?[t.date,t.account,t.type+' '+valueT(t),t.settledCny&&'冲减 ¥'+t.settledCny.toFixed(2),t.target.slice(2).split('｜').join(' · '),
   /^(朋友结清|分次结算) · /.test(t.memo)?'':t.memo].filter(Boolean).join(' · '):
   [t.date,t.account,t.type,t.ccy==='CNY'?t.amount+' '+t.ccy:valueT(t),t.target&&'→ '+t.target,
     t.incoming&&t.incoming.amount+' '+t.incoming.ccy,t.memo,shared(t)&&t.split].filter(Boolean).join(' · ');
 const textO=o=>{
   const parts=[info(o),o.status];
   if(o.qty)parts.push(o.qty+' 件');
   if(Number.isFinite(o.gross))parts.push('成交 ¥'+o.gross.toFixed(2));
   if(o.tier)parts.push(o.tier);
   if(!paid(o)&&Number.isFinite(o.fee))parts.push((o.tier==='无忧卖'?'手续费至少 ¥':'预计手续费 ¥')+o.fee.toFixed(2));
   parts.push(o.account,(paid(o)?'实收 ¥':'待收 ¥')+(paid(o)?o.received:o.net).toFixed(2));
   return parts.filter(Boolean).join(' · ');
 };
 const payment=t=>['往来收款','往来付款'].includes(t.type);
 const tagged=id=>/^(AC-ZY-|LOC-)[a-zA-Z0-9-]{3,90}$/.test(id);
 const project=f=>(f.direction==='应收'?'收':'付')+'｜'+f.person+'｜'+f.title+(f.date?'｜'+day(f.date):'');
 const describe=f=>[f.date?day(f.date):'期初往来',f.person,f.title,f.direction+' '+(f.ccy?f.nativeAmount+' '+f.ccy+' × '+f.bookFx+' ≈ ':'')+'¥'+f.amount.toFixed(2)].join(' · ');
 const eqF=(a,b)=>same(a,b,['id','key','direction','amount','person','title','date','note','ccy','nativeAmount','bookFx']);
 const otherFx=L.fxMarker;
 function book(f,c,amount,rate){
   if(!c||c==='CNY')return f;
   const fx=L.exchange(null,c,rate);
   const units=L.amount(amount,c);
   ok(L.round(fx*units)===f.amount&&f.amount>0,'往来原币与折合金额不符');
   if(c!=='JPY')f.note='[FX '+c+' '+units+' '+fx.toFixed(9).replace(/\.?0+$/,'')+'] '+f.note;
   return Object.assign(f,{ccy:c,nativeAmount:units,bookFx:fx});
 }
 function nativeFields(f){return L.denomination(f.ccy,f.nativeAmount,f.bookFx)}

 // A shared bill creates one transaction. The sheet's existing formulas derive
 // the receivables from column G. Never append a second, independent claim.
 function shares(t){
   ok(!t.target&&typeof t.split==='string'&&t.split.trim()&&(t.ccy==='CNY'||t.bookFx>0),'请核对分摊名单、账户和汇率');
   const copy={...t},plan=L.distribute(copy,t.ccy,t.bookFx||1);
   ok(plan.debts.every(f=>!/\s{2}/.test(f.person))&&!/\s{2}/.test(t.memo),
     '请核对分摊昵称及项目中的空格 · '+t.memo);
   return plan.debts;
 }
 function derived(t,f,rows){
   const row=rows[f.row-5];
   return row?.[17]==='分摊-'+String(t.row).padStart(4,'0')&&row[6]==='应收'&&row[15]===serial(t.date);
 }

 function projects(rows,T){
   const F=new Map(),sources=new Map(),keys=new Set();
   let lastF=1269;
   if(!rows)return {F,sources,lastF};
   const head=rows[0]||[];
   ok(head[0]==='对象'&&head[1]==='项目'&&head[6]==='方向'&&head[7]==='人民币'&&head[12]==='待结校验'&&head[17]==='来源编号'&&head[24]==='收付项目','朋友往来列名有变，请核对原表');
   const totals=new Map();
   for(const t of T.values())if(payment(t)){
     const paid=totals.get(t.target)||{ccy:t.ccy,value:0};
     ok(paid.ccy===t.ccy,'同一项目存在多种结算币种，请先核对');
     paid.value=L.round(paid.value+t.amount);totals.set(t.target,paid);
   }
   for(let i=1;i<rows.length;i++){
     const r=rows[i]||[],row=i+5,key=r[24],src=r[17]||'';
     if(row>=1270&&[0,1,6,7,8,9,14,15,16,17].some(j=>r[j]!==''&&r[j]!=null))lastF=row;
     if(!key&&!tagged(src))continue;
     const why='朋友往来第 '+row+' 行的项目、结算或公式异常';
     ok(typeof key==='string'&&key&&!keys.has(key.toLowerCase())&&r[23]==='有效',why);
     keys.add(key.toLowerCase());
     const sign=Math.sign(r[10]),parts=totals.get(key),amount=Math.abs(r[10]),remain=r[12];
     const fx=['应收','应付'].includes(r[6])?L.originalUnits(r)||{}:{};
     const yen=fx.ccy==='JPY';
     const foreign=parts&&parts.ccy!=='CNY';
     if(foreign)ok(fx.ccy===parts.ccy&&parts.value<=fx.nativeAmount&&
       (parts.value===fx.nativeAmount||remain),why);
     const paid=foreign?L.round(parts.value*fx.bookFx):parts?.value||0;
     ok(Number.isFinite(r[10])&&sign&&paid<=amount&&r[11]===paid&&remain===L.round(sign*(amount-paid))&&
       r[13]===(remain>0?'待收':remain<0?'待付':'已结清'),why);
     const f={key,row,id:tagged(src)?src:key,person:r[0],title:r[1],direction:sign>0?'应收':'应付',
       amount,date:r[15]||0,note:r[16]||'',remain,paid,...fx,...(parts?{paidIn:parts.ccy}:{})};
     if(tagged(src)){
       ok(!sources.has(src)&&r[6]===f.direction&&(yen||r[7]===amount&&!r[8])&&!r[14]&&
         (src.startsWith('AC-')?Number.isInteger(f.date)&&f.date>0:!f.date)&&key===project(f),why);
       sources.set(src,f);
     }
     F.set(key,f);
   }
   for(const key of totals.keys())ok(F.has(key),'表格结算缺少对应的往来项目');
   return {F,sources,lastF};
 }
 function mobileProjects(db){
   const here=new Map();
   for(const r of db.batches.flatMap(b=>b.rows))if(r.basis==='权责发生'){
     const id='AC-'+r.id;
     here.set(id,book({id,person:r.person,title:r.memo,date:serial(r.date),direction:r.type==='收入'?'应收':'应付',
       amount:r.ccy&&r.ccy!=='CNY'?L.round(r.amount*r.bookFx):r.amount,note:'权责发生｜'+(r.category||'')},r.ccy,r.amount,r.bookFx));
   }
   for(const f of db.friends){
     if(f.id.startsWith('LOC-')){
       here.set(f.id,book({id:f.id,person:f.person,title:f.title,date:0,direction:f.remain>0?'应收':'应付',amount:Math.abs(f.remain),note:'期初往来'},f.ccy,f.nativeAmount,f.bookFx));
     }
   }
   for(const f of here.values())f.key=project(f);
   return here;
 }
 const valueF=f=>f.direction==='应收'?f.amount:-f.amount;
 const noteF=f=>f.note.replace(otherFx,'');
 const onlyRate=(a,b)=>!!a.ccy&&same(a,b,['id','key','person','title','direction','date','ccy','nativeAmount'])&&
   noteF(a)===noteF(b)&&a.bookFx!==b.bookFx;
 function applySheetFriend(d,f){
   const accrual=f.id.startsWith('AC-ZY-');
   const item=accrual?d.batches.flatMap(b=>b.rows).find(r=>'AC-'+r.id===f.id):
     d.friends.find(x=>x.id===f.id);
   for(const k of ['corrected','ccy','bookFx','nativeAmount','nativeRemain','fxMode','fxAt','feePct','feeCount','sellFx','provisionalFx'])delete item[k];
   if(accrual){
     Object.assign(item,{date:day(f.date),person:f.person,memo:f.title,category:noteF(f).replace(/^权责发生｜/,''),
       type:f.direction==='应收'?'收入':'支出',account:f.direction==='应收'?'应收款':'应付款',
       ccy:f.ccy||'CNY',amount:f.nativeAmount||f.amount,bookFx:f.bookFx||1,net:valueF(f)});
   }else Object.assign(item,{person:f.person,title:f.title,remain:valueF(f),...nativeFields(f)});
 }
 // Compare the opening claim, never the outstanding balance after local payments.
 // A quote is not a principal. Keep both valuations unless the user chooses to align them.
 function reviewFriends(d,remote,base,decisions,ops,up,down,conflicts){
   const here=mobileProjects(d),review=[],handled=new Set(),apart=new Map(),ack=new Set();
   const resolved=new Set(),rebuild=new Set();
   for(const f of d.friends){
     if(tagged(f.id))continue;
     const sheet=remote.F.get(f.id),old=base.F.get(f.id);
     if(!sheet||sheet.id!==f.id||!old||!['应收','应付'].includes(remote.rows[sheet.row-5][6])||
        remote.rows[sheet.row-5][14]||(!f.corrected&&!f.ccy&&old.amount===sheet.amount&&old.bookFx===sheet.bookFx))continue;
     const orig=f.ccy&&f.ccy!=='CNY'?f:!f.corrected&&old.ccy&&valueF(old)===f.remain?old:null;
     if(!f.corrected&&!orig&&f.remain!==valueF(old))continue;
     const local={id:f.id,key:f.id,person:f.person,title:f.title,direction:f.remain>0?'应收':'应付',
       date:old.date,amount:Math.abs(f.remain),note:old.note,...(orig?nativeFields(orig):{})};
     here.set(f.id,local);
   }
   for(const [id,phone] of here){
     const managed=tagged(id),sheet=managed?remote.sources.get(id):remote.F.get(id);
     if(!sheet)continue;
     const old=managed?base.sources.get(id):base.F.get(id);
     const enriched=old?.provisionalFx&&!sheet.provisionalFx&&eqF({...old,bookFx:sheet.bookFx},sheet);
     if(enriched&&!managed&&!d.friends.find(x=>x.id===id)?.corrected)continue;
     if(old&&!eqF(old,sheet))ack.add(old.key);
     if(eqF(phone,sheet)){
       resolved.add(id);
       if(old&&!eqF(old,sheet))down.push('核实已一致的往来 · '+describe(sheet));
       continue;
     }
     const rateOnly=onlyRate(phone,sheet);
     const link=remote.rows[sheet.row-5][26];
     const direct=managed&&sheet.row>=1270&&sheet.row<=1705;
     const canPush=!sheet.paid&&!sheet.paidIn&&!sheet.provisionalFx&&(direct||!!link&&rateOnly);
     const side=decisions?.get(id);
     const selected=side==='sheet'||side==='phone'&&canPush?side:'';
     const why=sheet.paid||sheet.paidIn?'已有结算，保留表格原始记录':!canPush?'表格由其他单元格计算，仅可读取':'';
     review.push({id,phone,sheet,rateOnly,selected,canPush,why,...(link&&rateOnly&&canPush?{link}:{})});
     handled.add(id);
     if(!selected){
       if(rateOnly){
         apart.set(id,phone);
         // An older installation may derive the phone rate from its cached
         // Sheet row. Pin it before accepting a newer baseline for other items.
         const local=!managed&&d.friends.find(f=>f.id===id);
         if(local&&!local.ccy)Object.assign(local,nativeFields(phone));
       }
       else conflicts.push('请选择要保留的往来 · '+sheet.person+' · '+sheet.title);
       continue;
     }
     resolved.add(id);
     if(selected==='sheet'){
       applySheetFriend(d,sheet);
       rebuild.add(id);
       down.push('采用表格 · '+describe(sheet));
     }else{
       if([...remote.F.values()].some(x=>x.id!==id&&x.key.toLowerCase()===phone.key.toLowerCase())||
          ops.some(x=>x.key?.toLowerCase()===phone.key.toLowerCase())){
         conflicts.push('同名往来已存在 · '+phone.title);continue;
       }
       const updated={...phone,row:sheet.row,paid:0,remain:valueF(phone)};
       const op={...phone,kind:'friendEdit',row:sheet.row,prior:sheet};
       if(!direct)op.link=link;
       ops.push(op);
       up.push((rateOnly?'更新汇率':'更新往来')+' · '+describe(phone)+' · '+(op.link?op.link.sheet+'!F'+op.link.row:'原行 '+sheet.row));
       remote.F.delete(sheet.key);remote.F.set(updated.key,updated);
       if(managed)remote.sources.set(id,updated);
     }
   }
   if(rebuild.size){
     // Recompute any unsent instalments once, retaining external transaction IDs.
     try{
       const edit={cascade:r=>payment(r)&&rebuild.has(r.target),fixed:r=>base.T.has(ta(r))||
         base.T.has('FR-'+base.sources.get(r.target)?.key)&&r.sheetId==='FR-'+r.target};
       L.replay(d,edit);
     }catch(e){conflicts.push('所选往来与已有结算不符 · '+e.message)}
   }
   if(d.localCorrections)d.localCorrections=d.localCorrections.filter(x=>
     !(x.kind==='friend'&&resolved.has(x.id)||x.kind==='row'&&resolved.has('AC-'+x.id)));
   return {review,handled,apart,ack};
 }
 function prepareFriends(db,d,remote,base,ops,up,down,conflicts,review){
   const refs=new Map(),byKey=new Map(),here=mobileProjects(db),reserved=new Set([...remote.F.keys()].map(k=>k.toLowerCase()));
   let last=remote.lastF;
   const attach=(id,f)=>{refs.set(id,f);byKey.set(f.key,id)};
   for(const f of db.friends){
     if(!f.id.startsWith('LOC-')&&remote.F.has(f.id)){
       const found=remote.F.get(f.id);
       if(!review.handled.has(f.id)&&!f.corrected&&(!f.ccy||f.ccy==='CNY')&&found.ccy&&!found.provisionalFx&&
          found.amount*(found.direction==='应收'?1:-1)===f.remain){
         Object.assign(d.friends.find(v=>v.id===f.id),nativeFields(found));
         if(!base.F.get(f.id)?.ccy||base.F.get(f.id)?.provisionalFx)
           down.push('补全原币 · '+describe(found)+' · 不新增流水');
       }
       attach(f.id,found);
     }
   }
   for(const [id,f] of here){
     const there=remote.sources.get(id);
     if(there){
       if(review.handled.has(id)){attach(id,there);continue}
       if(!eqF(f,there))conflicts.push('同编号往来内容不同 · '+describe(f));
       else if(!base.sources.has(id))down.push('已登记，仅关联往来 · '+describe(f));
     }else if(!tagged(id)||reserved.has(f.key.toLowerCase())||/[|｜]/.test(f.person+f.title)){
       conflicts.push('往来项目重名或编号异常 · '+describe(f));continue;
     }else{
       reserved.add(f.key.toLowerCase());
       f.row=++last;ops.push({...f,kind:'friend'});up.push(describe(f)+' · 现金不变');
     }
     attach(id,there||{...f,remain:(f.direction==='应收'?1:-1)*f.amount});
   }
   for(const [id,f] of remote.sources)if(!here.has(id)){
     if(base.sources.has(id)){conflicts.push('本机缺少已同步往来 · '+f.title);continue}
     if(id.startsWith('AC-')){
       const r={id:id.slice(3),date:day(f.date),type:f.direction==='应收'?'收入':'支出',basis:'权责发生',amount:f.nativeAmount||f.amount,...(f.ccy?{ccy:f.ccy,bookFx:f.bookFx}:{}),
         person:f.person,memo:f.title,category:f.note.replace(otherFx,'').replace(/^权责发生｜/,'')};
       d.batches.push({uid:'sheet-'+id,rows:[r],fromSheet:true});
     }else d.friends.push({id,person:f.person,title:f.title,...nativeFields(f),remain:f.direction==='应收'?f.amount:-f.amount});
     attach(id,f);down.push(describe(f)+' · 补入往来，现金不变');
   }
   // Resolve the sheet key even when a phone edit preserved the original
   // identifier of an already-settled split. Pre-register before settlements.
   const sources=new Set(),titles=new Set([...remote.T.values()].filter(shared).map(t=>t.date+'|'+t.memo.toLowerCase()));
   for(const b of db.batches.flatMap(x=>x.rows).filter(shared)){
     const t=txRow(b),online=remote.T.get(t.id),title=t.date+'|'+t.memo.toLowerCase();
     sources.add(t.id);
     if(online&&!eqT({...t,category:online.category},online)){
       conflicts.push('分摊已入账，名单或流水有变化，请核对原行 · '+t.memo);continue;
     }
     if(!online&&titles.has(title)){conflicts.push('表格已有同日同名分摊 · '+t.memo);continue}
     titles.add(title);
     for(const item of shares(t)){
       const key=item.id,id=b.splitKeys?.find(x=>x.person===item.person)?.id||key;
       if(refs.has(id)||byKey.has(key)||!online&&reserved.has(key.toLowerCase())){
         conflicts.push('分摊与现有往来重名 · '+key);continue;
       }
       reserved.add(key.toLowerCase());
       attach(id,online?remote.F.get(key):{id:key,key,person:item.person,title:t.memo,direction:'应收',
         date:serial(t.date),amount:item.remain,remain:item.remain});
     }
   }
   for(const t of remote.T.values())if(shared(t)&&!sources.has(t.id)&&!base.T.has(t.id)){
     for(const item of shares(t)){
       if(refs.has(item.id))conflicts.push('分摊与现有往来重名 · '+item.id);
       else attach(item.id,remote.F.get(item.id));
     }
   }
   // Include new standalone projects created in Sheets. Keep original grouped/FX rows in the imported book.
   for(const [key,f] of remote.F){
     if(byKey.has(key)||base.F.has(key)||(!f.remain&&[...base.T.values()].some(t=>t.target===key&&payment(t))))continue;
     const r=remote.rows[f.row-5];
     if(/^分摊-/.test(r[17])||!['应收','应付'].includes(r[6])||r[14]||!f.ccy&&(r[8]||r[7]!==f.amount)||base.F.size===0&&f.row<1270)continue;
     d.friends.push({id:key,person:f.person,title:f.title,...nativeFields(f),remain:f.direction==='应收'?f.amount:-f.amount});
     attach(key,f);down.push(describe(f)+' · 表格往来，不补记收支');
   }
   if(last>1705)conflicts.push('朋友往来已无可写行');
   const mapTx=b=>{
     const t=txRow(b),f=refs.get(t.target);
     if(payment(t)&&f){
       if(!b.fromSheet&&t.id==='FR-'+t.target)t.id='FR-'+f.key;
       t.target=f.key;
     }
     return t;
   };
   return {refs,byKey,mapTx};
 }
 function verifyFriends(d,refs,ops,conflicts,apart,cloud){
   const expected=new Map();
   for(const [id,f] of refs)expected.set(id,f.remain);
   for(const op of ops)if(op.kind==='tx'&&payment(op)){
     const id=op.projectId,remain=expected.get(id),value=op.settledCny||op.amount;
     if(!remain||(remain>0)!==(op.type==='往来收款')||Math.abs(remain)<value){
       conflicts.push('结算方向有误或超过线上待结额 · '+op.target);continue;
     }
     expected.set(id,L.round(remain-Math.sign(remain)*value));
   }
   try{
     const after=L.replay(d),values=new Map(after.friends.map(f=>[f.id,f.remain]));
     const rows=new Map(after.history.map(x=>[x.id,x]));
     for(const batch of d.batches)if(batch.fromSheet)batch.rows=batch.rows.map(r=>rows.get(r.id));
     for(const [id,remaining] of expected){
       const f=refs.get(id),local=apart.get(id);
       let want=remaining;
       if(local){
         const settled=[...cloud.T.values(),...ops.filter(x=>x.kind==='tx')].filter(t=>payment(t)&&t.target===f.key);
         const units=L.round(settled.reduce((sum,t)=>sum+t.amount,0));
         const reduced=settled.length&&settled[0].ccy!=='CNY'?L.round(units*local.bookFx):units;
         want=L.round(Math.sign(valueF(local))*(local.amount-reduced));
         if(!!want!==!!remaining)conflicts.push('两边结清状态会不同，请先核对汇率 · '+f.title);
       }
       if((values.get(id)||0)!==want)conflicts.push('双方待结金额不一致 · '+f.title);
     }
   }catch(e){conflicts.push('请复核表格往来与本机记录 · '+e.message)}
   return [...refs].map(([id,f])=>[f.key,expected.get(id)]);
 }
 function parse(raw){
   const [tx,orders,fees,accts]=raw;
   ok(tx[0][15]==='交易编号'&&tx[0][7]==='状态'&&orders[0][13]==='订单编号'&&orders[0][6]==='实收金额','表格列名变化，请先核实原表');
   ok(fees[0][0]===0.006&&fees[0][1]===0.016,'原表费率有变，请先核实手续费');
   const T=new Map(),O=new Map(),A=new Map((accts||[]).map(x=>[x[0],x[1]]));
   let lastT=5,lastO=4;
   for(let i=1;i<tx.length;i++){
     const r=tx[i];if(!r.some((x,j)=>(j<7||j>=15)&&x!==''&&x!=null))continue;
     const id=r[15];lastT=i+5;
     ok(typeof id==='string'&&id.trim()&&!T.has(id),'流水第 '+lastT+' 行编号为空或重复');
     ok(['期初已计','已入账'].includes(r[7])&&Number.isFinite(r[0])&&Number.isFinite(r[2]),'流水第 '+lastT+' 行尚未正确入账');
     T.set(id,{id,row:lastT,date:day(r[0]),account:r[1],amount:r[2],type:r[3],target:pick(r,4),memo:pick(r,5),category:categoryColumn(raw)?pick(r,21):'',split:pick(r,6),ccy:r[10],...(r[10]!=='CNY'&&r[11]>0?{bookFx:r[11]}:{}),posted:['转账','还款'].includes(r[3])?[r[8],r[9]]:null});
   }
   for(let i=1;i<orders.length;i++){
     const r=orders[i];if(!r.some((x,j)=>![1,4,10,11].includes(j)&&x!==''&&x!=null))continue;
     const id=r[13];lastO=i+4;
     ok(typeof id==='string'&&/^\d{19}$/.test(id)&&!O.has(id),'闲鱼第 '+lastO+' 行编号不完整或重复');
     const o={id,row:lastO,status:r[0],account:r[2],title:r[3],qty:r[7],gross:r[8],tier:r[9]};
     if(o.status==='已取消'){O.set(id,o);continue}
     ok(['待发货','已发货','已到账'].includes(o.status)&&B.saleTiers.includes(o.tier)&&typeof o.title==='string'&&o.title.trim()&&Number.isFinite(o.gross)&&o.gross>0&&Number.isInteger(o.qty)&&o.qty>0,'闲鱼第 '+lastO+' 行内容请复核');
     if(Number.isFinite(r[12]))o.ordered=r[12];
     if(Number.isFinite(r[14]))o.unit=r[14];
     Object.assign(o,B.sheetSaleAmounts(r));
     if(orders[0][10]==='预估费率')ok(r[10]===B.saleRate(o.tier),'闲鱼第 '+lastO+' 行费率与订单类型不符');
     const t=T.get(xy(id));
     if(paid(o)){
       ok(t&&t.type==='收入'&&t.account===o.account&&t.amount===r[6]&&t.date===day(r[5])&&String(r[4]).startsWith('已入账'),info(o)+' 到账流水不符');
       o.received=r[6];o.paidOn=r[5];
     }else ok(!t&&!r[4]&&r[1]===o.net&&r[11]===o.fee&&!r[5]&&!r[6],info(o)+' 状态、净额或手续费不符');
     O.set(id,o);
   }
   for(const id of T.keys())if(id.startsWith('XY-'))ok(O.get(id.slice(3))?.status==='已到账','闲鱼流水找不到已到账订单 · '+id);
   const friends=projects(raw[4],T);
   let shareCount=0;
   for(const t of T.values())if(shared(t)&&tx[t.row-5][7]==='已入账'){
     for(const item of shares(t)){
       const f=friends.F.get(item.id);
       ok(f&&derived(t,f,raw[4])&&f.amount===item.remain&&f.row===65+shareCount,
         '分摊来源、应收金额或顺序不符 · '+t.memo+' · '+item.person);
       shareCount++;
     }
   }
   return {T,O,A,lastT,lastO,shareCount,rows:raw[4],...friends};
 }
 // Keep a comparison baseline. Never write the imported archive, portfolio or account balances.
 function bind(raw){
   const baseline=[raw[0],raw[1],raw[2],raw[3].map(x=>x.slice(0,2))];
   if(raw[4])baseline[4]=raw[4].map((r,i)=>i===0||r[24]||r[17]?r:[]);
   if(raw[5])baseline[5]=raw[5];
   return {v:1,raw:L.copy(baseline)};
 }
 function checkBase(old,remote,reviewed=new Set()){
   for(const [key,f] of old.F){
     if(reviewed.has(key))continue;
     const current=remote.F.get(key);
     const previous=f.provisionalFx&&current&&!current.provisionalFx?{...f,bookFx:current.bookFx}:f;
     ok(current&&eqF(previous,current),'旧往来被修改或缺失 · '+f.title+'，请先核对原表');
   }
   for(const [id,t] of old.T){
     const current=remote.T.get(id);
     ok(current&&eqT(t,current),'线上旧流水缺失或被修改 · '+id+'。请核实后重新对账');
     if(t.posted)ok(t.posted.every((n,i)=>!Number.isFinite(n)||n===current.posted[i]),'转账入账金额变化 · '+id+'，请重新核对');
   }
   for(const [id,o] of old.O){
     const r=remote.O.get(id);
     ok(r&&eqO(o,r)&&(!paid(o)||paid(r))&&(o.status!=='已发货'||r.status!=='待发货')&&
       (o.status===r.status||o.status!=='已取消'&&r.status!=='已取消')&&(paid(r)||o.account===r.account),'线上旧订单缺失、撤回或被修改 · '+id);
   }
 }
 // Project only the deltas caused by this reviewed batch. Never write a balance cell.
 function impact(raw,ops){
   const values=new Map(raw[3].map(x=>[x[0],x]));
   const pending=new Map(raw[1].slice(1).map(x=>[x[13],Number(x[1])||0]));
   const movements=new Map();
   let net=0,due=0,receivable=0,payable=0;
   function move(name,amt,c){
     const row=values.get(name);
     if(!row||row[1]!==c)throw Error('找不到表格收付账户 · '+name);
     const delta=amt*(row[3]==='待还'?-1:1);
     movements.set(name,L.round((movements.get(name)||0)+delta));
   }
   for(const op of ops){
     if(op.kind==='sub')continue;
     if(op.kind==='txEdit'){
       if(moving(op.prior)){
         const {prior:a,next:b}=op;
         for(const [t,k] of [[a,-1],[b,1]]){
           if(a.account!==b.account||a.amount!==b.amount)move(t.account,-k*t.amount,t.ccy);
           if(a.target!==b.target||(a.split||a.amount)!==(b.split||b.amount))move(t.target,k*(t.split||t.amount),op.targetCcy);
         }
         net+=((b.split||b.amount)-(a.split||a.amount))*op.targetRate-(b.amount-a.amount)*op.sourceRate;
         continue;
       }
       for(const [t,sign] of [[op.prior,-1],[op.next,1]]){
         const inc=sign*(L.positive.includes(t.type)?1:-1)*t.amount;
         if(op.prior.account!==op.next.account||op.prior.amount!==op.next.amount||op.prior.type!==op.next.type)
           move(t.account,inc,t.ccy);
         net+=L.round(inc*(t.bookFx||1));
       }
       continue;
     }
     if(op.kind==='friendEdit'){
       const prev=op.prior;
       receivable+=Math.max(0,valueF(op))-Math.max(0,valueF(prev));
       payable+=Math.max(0,-valueF(op))-Math.max(0,-valueF(prev));
       net+=valueF(op)-valueF(prev);
       continue;
     }
     if(op.kind==='friend'){
       if(op.direction==='应收'){receivable+=op.amount;net+=op.amount}
       else {payable+=op.amount;net-=op.amount}
       continue;
     }
     if(op.kind!=='tx'){
       if(op.status==='已到账')due-=pending.get(op.id)||0;
       else if(op.kind==='new')due+=op.net;
       continue;
     }
     const inc=(L.positive.includes(op.type)?1:-1)*op.amount;
     move(op.account,inc,op.ccy);
     if(shared(op)){
       receivable+=op.shareTotal;
       net+=op.shareTotal-L.round(op.amount*(op.bookFx||1));
     }else if(payment(op)){
       const cleared=op.settledCny||op.amount;
       if(op.type==='往来收款')receivable-=cleared;else payable-=cleared;
     }else if(op.incoming){
       move(op.target,op.incoming.amount,op.incoming.ccy);
       net+=op.incoming.amount*op.incoming.rate-op.amount*(op.bookFx||1);
     }else if(op.target)move(op.target,op.amount,op.ccy);else net+=L.round(inc*(op.bookFx||1));
   }
   const balances=Array.from(movements,([name,delta])=>{
     const prev=values.get(name)[2];
     const ccy=values.get(name)[1];return {name,delta,prev,...(ccy!=='CNY'?{ccy}:{}),next:Number.isFinite(prev)?L.round(prev+delta):null};
   });
   return {net:L.round(net),due:L.round(due),balances,...(raw[4]?{receivable:L.round(receivable),payable:L.round(payable)}:{})};
 }
 const schedules=()=>typeof module==='undefined'?SubscriptionSync:require('./sub-sync.js');
 function plan(db,raw,options={}){
   let p;
   if(options.onlySubs){
     ok(!db.demo&&db.sheet14?.v===1,'请先绑定个人账本');
     // Subscription previews neither acknowledge nor revalue the ledger.
     const before=parse(db.sheet14.raw),current=parse(raw),quoted=new Set();
     for(const [key,f] of before.F)if(current.F.has(key)&&onlyRate(f,current.F.get(key)))quoted.add(key);
     checkBase(before,current,quoted);
     ok(raw[5],'当前表格没有「订阅计划」页，请先核对绑定的表格');
     p={onlySubs:true,ops:[],up:[],down:[],conflicts:[],skips:[],remaining:[],impact:impact(raw,[]),raw,data:L.copy(db)};
   }else{
     p=ledgerPlan(db,raw,options.friendDecisions,options.fieldDecisions);
     if(raw[3].some(x=>x.length>4))(typeof module==='undefined'?Insights:require('./insights.js')).mergeDates(p,raw[3]);
   }
   if(raw[5]){
     schedules().merge(db,raw,p,options.decisions);
     if(p.ops.length>80)p.conflicts.push('单次最多提交 80 项，可先从自动续费页单独同步订阅');
   }else if(db.sheet14.raw[5])p.conflicts.push('原有「订阅计划」页缺失，请检查是否被重命名');
   else if(db.subscriptions?.length)p.skips.push('此表缺少「订阅计划」页，本次未同步订阅');
   return p;
 }
 // Compare each editable field to the last confirmed sheet. Apply only the
 // remote part to a detached book, then plan uploads against that same row.
 function pullCorrections(db,raw,base,cloud,down,choices,decisions,marked){
   const C=typeof module==='undefined'?Corrections:require('./corrections.js');
   let m;
   const changes=[];
   for(const [id,old] of base.T){
     const next=cloud.T.get(id);
     if(!next||eqT(old,next)||id.startsWith('XY-'))continue;
     const move=moving(old)&&old.type===next.type;
     if(!move&&(!simple(old)||!simple(next)))continue;
     const labels=move?moveFields:editable;
     const keys=Object.keys(labels).filter(k=>old[k]!==next[k]);
     const where='收支流水第 '+next.row+' 行 · '+next.date+' · '+(next.memo||id);
     const opening=db.sheet14.raw[0][old.row-5][7]==='期初已计';
     const categoryOnly=onlyCategory(keys)&&categoryColumn(raw)&&old.bookFx===next.bookFx;
     if(move)ok(!opening&&moveOK(db,base,old)&&moveOK(db,cloud,next)&&base.A.get(old.target)===cloud.A.get(next.target),
       where+' · 请核对转账两端账户及实际金额');
     ok(raw[0][next.row-5][7]===(opening?'期初已计':'已入账')&&
       (!opening||keys.every(k=>k==='memo'||k==='category'))&&
       (opening||serial(next.date)>=46381)&&next.date<=L.day()&&
       old.ccy===next.ccy&&(categoryOnly||cloud.A.get(next.account)===next.ccy&&
       (next.ccy==='CNY'||old.bookFx&&next.bookFx&&L.round(old.bookFx,1e9)===L.round(next.bookFx,1e9)))&&
       categoryColumn(raw)===categoryColumn(db.sheet14.raw)&&
       typeof next.category==='string'&&next.category.length<=40&&typeof next.memo==='string'&&next.memo.length<=200,
       where+' · 请核对期初、日期、分类、账户或入账汇率');
     m??=L.replay(db);
     const r=m.history.find(x=>ta(x)===id);
     ok(r&&(move?r.type===old.type:simple(r))&&!r.order&&!r.basis&&!r.accrual&&r.ccy===next.ccy,where+' · 本机缺少匹配的流水');
     const local={...txRow(r),category:r.category??old.category};
     const change={},diff=[];
     for(const k of keys){
       if(local[k]===next[k])continue;
       if(local[k]!==old[k]){
         const key=id+':'+k,side=decisions?.get(key);
         const selected=side==='sheet'||side==='phone'?side:'';
         choices.push({id:key,txId:id,field:k,label:labels[k],ccy:k==='split'?cloud.A.get(next.target):next.ccy,row:next.row,
           date:old.date,memo:old.memo,original:old[k],phone:local[k],sheet:next[k],selected});
         if(selected!=='sheet'){
           if(selected==='phone')marked.add(r.id);
           continue;
         }
       }
       change[k]=next[k];
       diff.push(labels[k]+'：'+(local[k]||'空')+' → '+(next[k]||'空'));
     }
     changes.push({id,next,where,r,local,change,diff,matched:eqT(local,next)});
   }
   // Never apply a partial combination of unresolved account, type and amount choices.
   if(choices.some(x=>!x.selected))return db;
   for(const {id,next,where,r,local,change,diff,matched} of changes){
     if(onlyCategory(Object.keys(change))&&db.history.some(x=>x.id===r.id)){
       // Historical categories are overlays. Never rebuild an archived payment to relabel it.
       db.categoryEdits=[...(db.categoryEdits||[]).filter(x=>x.id!==r.id),{id:r.id,category:change.category}];
       m=L.replay(db);
     }else if(diff.length){
       const input={...C.makeDraft(db,m,r.id).input,...change};
       if(moving(next)){
         input.split='';
         input.legAmount=change.split??(local.split||input.amount);
       }
       const result=C.saveRow(db,m,r.id,input);
       const actual={...txRow(result.changed),category:result.changed.category||''};
       ok(eqT(actual,{...local,...change}),where+' · 更正后字段不一致，请核对');
       db=result.data;m=result.after;
       // Importing an already-matched spreadsheet edit must not create
       // a spurious "phone-only" correction on an archived transaction.
       if(eqT(actual,next)&&db.localCorrections)db.localCorrections=db.localCorrections.filter(x=>x.kind!=='row'||x.id!==r.id);
     }
     if(diff.length||matched)down.push((diff.length?'更新手机 · ':'已核对相同更正 · ')+where+(diff.length?' · '+diff.join(' · '):''));
     base.T.set(id,next);
   }
   return db;
 }
 // Accept fee revisions only for the same sale. A corrected receipt must
 // have both sides of its XY pair, and must explain the entire fee delta.
 function pullSaleFees(db,raw,base,cloud,down,choices,decisions){
   const C=typeof module==='undefined'?Corrections:require('./corrections.js');
   let m;
   const history=id=>(m??=L.replay(db)).history.find(x=>ta(x)===id);
   function correct(r,next){
     const input={...C.makeDraft(db,m,r.id).input,date:next.date,amount:next.amount};
     const result=C.saveRow(db,m,r.id,input);
     ok(ta(result.changed)===next.id&&result.changed.amount===next.amount&&result.changed.date===next.date,
       '更正后流水不一致 · '+next.id);
     db=result.data;m=result.after;
     if(db.localCorrections)db.localCorrections=db.localCorrections.filter(x=>x.kind!=='row'||x.id!==r.id);
   }
   function update(id,old,next){
     const apply=o=>{
       if(!o)return;
       ok(same(o,next,['title','gross'])&&(o.qty??next.qty)===next.qty&&
         (o.tier===old.tier&&o.net===old.net||o.tier===next.tier&&o.net===next.net),
         '手机的订单也有改动，请先核对 · '+id);
       Object.assign(o,{tier:next.tier,net:next.net,fee:next.fee,feeVersion:2});
     };
     apply(db.orders.find(o=>o.id===id));
     apply(db.history.find(r=>ta(r)===xy(id))?.saleInfo);
     for(const batch of db.batches)if(batch.receipt?.id===id)apply(batch.receipt.prior);
   }
   const pending=new Map();
   for(const [id,old] of base.O){
     const next=cloud.O.get(id);
     if(!next||old.status==='已取消'||next.status==='已取消'||old.tier===next.tier&&old.net===next.net)continue;
     ok(same(old,next,['title','qty','gross','ordered','unit','account'])&&
       (old.tier==='普通'&&next.tier==='鱼小铺'||old.tier==='无忧卖'&&next.tier==='无忧卖'),
       '订单费率或内容发生变化，请核对 · '+id);
     const key=xy(id),before=base.T.get(key),after=cloud.T.get(key);
     const local=history(key);
     if(paid(old)){
       ok(after&&eqT({...before,amount:after.amount},after)&&before.ccy==='CNY'&&
         (after.amount===before.amount||before.amount===old.net&&after.amount===next.net)&&
         db.sheet14.raw[0][before.row-5][7]==='已入账'&&raw[0][after.row-5][7]==='已入账',
         '闲鱼实收与费率变动不符 · '+id);
       ok(local,'本机缺少已同步到账流水 · '+id);
       base.T.set(key,after);
     }
     if(local&&paid(next)){
       ok(same(txRow(local),after,['date','type','account','ccy','target'])&&
          (local.amount===after.amount||local.amount===old.net&&after.amount===next.net),
          '手机实收与表格不一致，请核对 · '+id);
       if(local.amount!==after.amount)correct(local,after);
       down.push(info(next)+' · '+next.tier+' · 实收 '+valueT(txRow(local))+' → '+valueT(after));
     }else if(!paid(next)){
       const entry=pending.get(next.tier)||{count:0,was:0,now:0};
       entry.count++;entry.was+=old.net;entry.now+=next.net;pending.set(next.tier,entry);
     }
     update(id,old,next);
     base.O.set(id,{...old,tier:next.tier,net:next.net,fee:next.fee});
   }
   for(const [tier,p] of pending)down.push(tier+' · '+p.count+' 笔待收'+(tier==='无忧卖'?'（按最低 2% 预估）':'')+
     ' · ¥'+L.round(p.was).toFixed(2)+' → ¥'+L.round(p.now).toFixed(2));
   // A reclassified sheet and a local-only order can arrive in the same
   // preview. Never rewrite an explicit tier from the new editor.
   if(raw[1][0][10]==='预估费率'){
     for(const o of db.orders.slice()){
       if(!o.local14||o.feeVersion||base.O.has(o.id)||o.tier!=='普通'||o.net!==B.saleAmounts(o.gross,'普通').net)continue;
       const next={...o,tier:'鱼小铺',...B.saleAmounts(o.gross,'鱼小铺')},online=cloud.O.get(o.id);
       const r=history(xy(o.id));
       if(online&&(!eqO(online,next)||!!r!==paid(online)||r&&online.received!==next.net))continue;
       if(r){
         if(r.type!=='闲鱼到账'||r.order!==o.id||r.ccy!=='CNY'||r.amount!==o.net&&r.amount!==next.net)continue;
         if(!online){
           const id='saleFee:'+o.id,answer=decisions?.get(id);
           // Preselect the new tier if one combined transfer matches this
           // receipt and another verified sale on the same day, to the cent.
           const siblings=[...cloud.O.values()].filter(x=>paid(x)&&x.tier===next.tier&&x.account===r.account&&day(x.paidOn)===r.date);
           const match=siblings.length===1&&db.batches.some(b=>b.rows.some(t=>t.type==='转账'&&!t.legCcy&&
             t.date===r.date&&t.account===r.account&&t.ccy==='CNY'&&t.amount===L.round(siblings[0].received+next.net)));
           const selected=answer??(match||r.amount===next.net?'sheet':'');
           choices.push({id,field:'saleFee',label:'核对闲鱼实收',memo:info(o),date:r.date,phone:'普通 · ¥'+r.amount.toFixed(2),
             sheet:'鱼小铺 · ¥'+next.net.toFixed(2),selected});
           if(selected!=='sheet')continue;
         }
         if(r.amount!==next.net)correct(r,{...txRow(r),amount:next.net});
       }
       update(o.id,o,next);
       down.push('本机订单 · '+info(next)+' · 改为鱼小铺 · '+(r?'实收':'待收')+' ¥'+(r?.amount??o.net).toFixed(2)+' → ¥'+next.net.toFixed(2));
     }
   }
   return db;
 }
 function ledgerPlan(db,raw,decisions,fieldDecisions){
   ok(!db.demo&&db.sheet14?.v===1,'请先用个人更新包补充这份账本，演示账本不能连接');
   const cloud=parse(raw),base=parse(db.sheet14.raw);
   const remote={...cloud,F:new Map(cloud.F),sources:new Map(cloud.sources)};
   const ops=[],up=[],down=[],skips=[],conflicts=[];
   const fieldChoices=[],marked=new Set((db.localCorrections||[]).filter(x=>x.kind==='row').map(x=>x.id));
   db=pullCorrections(L.copy(db),raw,base,cloud,down,fieldChoices,fieldDecisions,marked);
   if(!fieldChoices.some(x=>!x.selected))db=pullSaleFees(db,raw,base,cloud,down,fieldChoices,fieldDecisions);
   if(fieldChoices.some(x=>!x.selected)){
     conflicts.push('请选择流水冲突字段');
     return {fieldChoices,ops,up,down,skips,remaining:[],conflicts,data:db,raw,impact:null};
   }
   const review=raw[4]?reviewFriends(db,remote,base,decisions,ops,up,down,conflicts):null;
   const edited=new Set();
   for(const x of db.categoryEdits||[])marked.add(x.id);
   for(const r of L.replay(db).history){
     if(r.basis||!simple(r)&&!moving(r)||r.order||r.accrual)continue;
     const local=txRow(r),old=base.T.get(local.id),current=cloud.T.get(local.id);
     if(!old||!current||local.id.startsWith('XY-'))continue;
     const move=moving(r)&&r.type===old.type;
     if(!move&&(!simple(r)||!simple(old)))continue;
     const opening=local.id.startsWith('L-');
     if(!marked.has(r.id)&&!local.id.startsWith('ZY-'))continue;
     local.category=categoryColumn(raw)?r.category??old.category:old.category;
     const labels=move?moveFields:editable;
     const fields=Object.keys(labels).filter(k=>local[k]!==old[k]);
     if(move){
       const targetCcy=cloud.A.get(current.target);
       if(opening||!moveOK(db,cloud,current)||!moveOK(db,cloud,local,false)||!eqT(old,current)||
          cloud.A.get(local.target)!==targetCcy||local.ccy!==old.ccy||serial(local.date)<46381||local.date>L.day()||
          (local.split&&local.target!==old.target&&!local.id.startsWith('ZY-'))){
         if(marked.has(r.id))skips.push('转账 '+local.id+' · 请核对两端账户、币种、日期及实际到账金额');
         continue;
       }
       if(!fields.length){edited.add(r.id);continue}
       if(!marked.has(r.id)&&!onlyCategory(fields))continue;
       // Reuse the verified original rate and formulas. G is the actual
       // incoming amount for a cross-currency transfer, not a split list.
       const next={...current,...Object.fromEntries(fields.map(k=>[k,local[k]])),posted:[-local.amount,local.split||local.amount]};
       const rate=n=>MarketData.activeFX(db,db.accounts.find(x=>x.n===n));
       ops.push({kind:'txEdit',id:current.id,row:current.row,prior:current,next,targetCcy,
         sourceRate:rate(local.account),targetRate:rate(local.target)});
       up.push('更新转账第 '+current.row+' 行 · '+local.id+' · '+local.account+' → '+local.target+' · '+
         fields.map(k=>labels[k]+'：'+(old[k]||'空')+' → '+(local[k]||'空')+
           (k==='split'?' '+targetCcy:k==='amount'?' '+local.ccy:'')).join(' · '));
       edited.add(r.id);continue;
     }
     if(!fields.length){
       if(eqT(old,local))edited.add(r.id);
       continue;
     }
     const label=local.date+' · '+local.account+' · '+valueT(local)+' · '+(local.memo||local.id);
     const account=db.accounts.find(a=>a.n===local.account);
     if(!marked.has(r.id)&&fields.some(k=>k!=='category')){
       skips.push(label+' · 缺少更正记录，请重新核对后编辑');continue;
     }
     // Copy every non-category field from the verified sheet row. A virtual
     // payment account or missing phone FX rate must not cause a rebooking.
     if(onlyCategory(fields)&&categoryColumn(db.sheet14.raw)&&categoryColumn(raw)&&
        same(local,current,['date','account','amount','type','ccy','target','split'])&&
        eqT(old,current)&&raw[0][current.row-5][7]===db.sheet14.raw[0][old.row-5][7]&&
        typeof local.category==='string'&&local.category.length<=40){
       ops.push({kind:'txEdit',id:current.id,row:current.row,prior:current,next:{...current,category:local.category}});
       up.push('更新收支流水第 '+current.row+' 行 · '+label+' · 分类：'+(current.category||'空')+' → '+(local.category||'空'));
       edited.add(r.id);
       continue;
     }
     if(!eqT({...old,...Object.fromEntries(fields.map(k=>[k,local[k]]))},local)||
        (opening&&fields.some(k=>!['memo','category'].includes(k)))||
        (!opening&&(serial(local.date)<46381||local.date>L.day()||raw[0][current.row-5][7]!=='已入账'))||
        !account||cloud.A.get(local.account)!==local.ccy||local.ccy!==old.ccy||
        (account.debt&&!['支出','手续费','退款'].includes(local.type))||
        (local.ccy!=='CNY'&&(!old.bookFx||!local.bookFx))){
       skips.push(label+' · '+fields.map(k=>editable[k]).join('、')+'有变化，期初或账户、汇率条件不符，请核对');
       continue;
     }
     if(eqT(current,local)){
       Object.assign(old,local);
       down.push('已核对相同更正 · '+label);
     }else if(eqT(current,old)){
       ops.push({kind:'txEdit',id:local.id,row:current.row,prior:current,next:local});
       up.push('更新收支流水第 '+current.row+' 行 · '+label+' · '+fields.map(k=>
         editable[k]+'：'+(old[k]||'空')+' → '+(local[k]||'空')).join(' · '));
     }else continue;
     edited.add(r.id);
   }
   for(const x of fieldChoices)if(x.field!=='saleFee'&&x.selected==='phone'&&!ops.some(o=>o.kind==='txEdit'&&o.id===x.txId&&o.next[x.field]===x.phone))
     conflicts.push('第 '+x.row+' 行的'+x.label+'无法写入，请核对账户和币种或保留表格值');
   if(edited.size&&db.localCorrections)db.localCorrections=db.localCorrections.filter(x=>x.kind!=='row'||!edited.has(x.id));
   checkBase(base,cloud,review?.ack);
   const friendChoices=review?.review||[];
   if(conflicts.length)return {fieldChoices,friendChoices,ops,up,down,skips,remaining:[],conflicts,data:db,raw,impact:null};
   const d=L.copy(db),m=L.replay(db);
   // A phone-only correction is not a new transaction or permission to overwrite a remote row.
   for(const {kind,id} of db.localCorrections||[]){
     if(review?.handled.has(kind==='row'?'AC-'+id:id))continue;
     const msg=({row:'流水',friend:'往来',order:'订单'})[kind];
     const friend=kind==='friend'&&db.friends.find(x=>x.id===id);
     if(msg)skips.push(msg+'已在手机更正，原表未覆盖 · '+(friend?friend.person+' · '+friend.title:id));
   }
   const fx=raw[4]?prepareFriends(db,d,remote,base,ops,up,down,conflicts,review):null;
   const mapTx=fx?.mapTx||txRow;
   const byid=new Map(m.history.filter(x=>!x.basis).map(x=>mapTx(x)).map(t=>[t.id,t]));
   if(categoryColumn(raw))for(const r of m.history){
     const t=byid.get(ta(r));
     if(t&&(simple(t)||shared(t)||moving(t)))t.category=r.category||'';
   }
   const local=new Map(m.orders.map(x=>[x.id,x]));
   const mobile=new Map(db.orders.map(o=>[o.id,o]));
   const a=new Map(d.accounts.map(x=>[x.n,x]));
   const cash=n=>a.has(n)&&a.get(n).ccy==='CNY'&&remote.A.get(n)==='CNY';
   const matching=(n,c)=>a.has(n)&&a.get(n).ccy===c&&remote.A.get(n)===c&&d.rates[c]>0;
   const currency=t=>matching(t.account,t.ccy)&&(t.ccy==='CNY'||['JPY','USD','HKD','KRW'].includes(t.ccy)&&
     Number.isFinite(t.bookFx)&&t.bookFx>0&&t.bookFx<10000&&(!['JPY','KRW'].includes(t.ccy)||Number.isInteger(t.amount)));
   const settle=t=>{
     const f=fx&&fx.refs.get(fx.byKey.get(t.target));
     return f&&payment(t)&&currency(t)&&!a.get(t.account).debt&&a.get(t.account).k!=='定期存款'&&
       !t.split&&(t.ccy==='CNY'||t.ccy===f.ccy)&&(!f.paidIn||t.ccy===f.paidIn)&&t.target.startsWith(t.type==='往来收款'?'收｜':'付｜');
   };
   const ordinary=t=>currency(t)&&supported.includes(t.type)&&!t.split&&
     (['转账','还款'].includes(t.type)?matching(t.target,t.ccy)&&t.account!==t.target&&!!a.get(t.target).debt===(t.type==='还款'):!t.target);
   const splitBill=t=>fx&&shared(t)&&currency(t)&&!t.target&&!!t.split;
   function crossTransfer(t){
     const leg=t.incoming;
     if(!leg||t.type!=='转账'||leg.ccy===t.ccy||!currency(t)||!matching(t.target,leg.ccy)||
        a.get(t.account).debt||a.get(t.target).debt||t.account===t.target||!/^ZY-[a-zA-Z0-9-]{3,90}$/.test(t.id))return false;
     leg.rate=MarketData.activeFX(m,a.get(t.target));
     return leg.rate>0&&L.transferAmount(t,leg.ccy)===leg.amount;
   }
   // Only pull a foreign transfer when the two posted legs agree with the sheet and account currencies.
   function postedLeg(t){
     if(!['转账','还款'].includes(t.type)||t.account===t.target)return null;
     const from=a.get(t.account),to=a.get(t.target),line=raw[0][t.row-5];
     if(!from||!to||from.ccy!==t.ccy||!!to.debt!==(t.type==='还款')||
       [from,to].some(x=>remote.A.get(x.n)!==x.ccy)||line[7]!=='已入账'||line[8]!==-t.amount||
       !Number.isFinite(line[9])||['JPY','KRW'].includes(t.ccy)&&!Number.isInteger(t.amount))return null;
     const amount=L.transferAmount(t,to.ccy,line);
     if(!amount||to.ccy===t.ccy&&amount!==t.amount)return null;
     return {ccy:to.ccy,amount};
   }
   const similar=(rows,t)=>Array.from(rows).find(x=>x.id!==t.id&&closeT(x,t)&&
      !(x.id.startsWith('XY-')&&t.id.startsWith('XY-')));
   let tr=remote.lastT,or=remote.lastO,shareCount=remote.shareCount;
   // A paid order and its receipt must pass all checks together or neither is sent.
   for(const [id,o] of remote.O){
     const here=local.get(id),source=mobile.get(id),already=byid.get(xy(id));
     if(o.status==='已取消'){if(source)conflicts.push(info(o)+' 已在线取消');continue}
     if(source&&!eqO({...source,qty:source.qty??o.qty},o)){conflicts.push(info(o)+' 商品、数量或实付不符');continue}
     if(!cash(o.account)||a.get(o.account).debt){conflicts.push(info(o)+' 账户不匹配');continue}
     if(paid(o)){
       if(!already){
         if(here)d.orders=d.orders.filter(x=>x.id!==id);
         down.push(textO(o));
       }
     }else if(already){
       if(!source||base.T.has(xy(id)))conflicts.push(info(o)+' 到账来源待核对');
     }else if(!here){
       if(base.O.has(id)){conflicts.push(info(o)+' 本机订单缺失');continue}
       d.orders.push({...o});down.push(textO(o));
     }else if(here.account!==o.account||here.net!==o.net){conflicts.push(info(o)+' 账户或净额不符')}
     else if(here.status==='待发货'&&o.status==='已发货'){
       d.orders.find(x=>x.id===id).status='已发货';down.push(textO(o));
     }else if(here.status==='已发货'&&o.status==='待发货'){
       ops.push({kind:'change',id,row:o.row,status:'已发货',was:o.status});up.push(textO(here));
     }else if(here&&base.O.get(id)?.status!==o.status){
       down.push('已在表格登记，仅关联订单 · '+textO(o));
     }
   }
   // Restore the shared expense before any of its receipts, even in a sorted sheet.
   for(const [id,t] of [...remote.T].sort((a,b)=>Number(shared(b[1]))-Number(shared(a[1])))){
     const here=byid.get(id);
     if(base.T.has(id)){if(!here)conflicts.push('本机缺少已同步流水 · '+id);continue}
     if(here){
       if(!eqT(here,t)||here.incoming&&postedLeg(t)?.amount!==here.incoming.amount)conflicts.push('同编号流水不同 · '+id);
       else down.push('已在表格入账，仅关联编号 · '+textT(t));
       continue;
     }
     if(serial(t.date)<46381){conflicts.push('线上新增期初记录，请单独核实 · '+textT(t));continue}
     const leg=postedLeg(t);
     if(!(ordinary(t)||settle(t)||leg||splitBill(t))||t.type==='收入'&&a.get(t.account).debt||serial(t.date)>serial(L.day())||t.amount<=0||L.round(t.amount)!==t.amount){
       conflicts.push('需单独核实线上流水 · '+id);continue;
     }
     if(similar(byid.values(),t)){conflicts.push('与本机流水相似 · '+textT(t));continue}
     if(splitBill(t)){
       const {row,posted,...r}=t;
       d.batches.push({uid:'sheet-split-'+id,fromSheet:true,rows:[{...r,fromSheet:true}]});
       down.push(textT(t)+' · 同步分摊应收');continue;
     }
     if(settle(t)){
       const target=fx.byKey.get(t.target);
       const {row,posted,...r}=t;
       d.batches.push({uid:'sheet-pay-'+id,fromSheet:true,rows:[{...r,sheetId:id,target,fromSheet:true,...(target.startsWith('AC-')?{accrual:target.slice(3)}:{})}]});
       down.push(textT(t));continue;
     }
     const from=a.get(t.account),dest=a.get(t.target),idx=id.startsWith('XY-')?id.slice(3):'';
     const inc=(L.positive.includes(t.type)?1:-1)*t.amount;
     from.b=L.round(from.b+inc*(from.debt?-1:1));
     if(dest){
       const received=leg?.amount??t.amount;
       dest.b=L.round(dest.b+received*(dest.debt?-1:1));
       d.cash=L.round(d.cash+received*d.rates[dest.ccy]+inc*d.rates[from.ccy],1e8);
     }else d.cash=L.round(d.cash+inc*d.rates[from.ccy],1e8);
     const {row,posted,...r}=t;
     d.history.push({...r,net:dest?0:L.round(inc*(t.bookFx||1)),...(idx?{order:idx,sheetId:id,type:'闲鱼到账',shipped:mobile.get(idx)?.shipped||''}:{})});
     down.push(textT({...t,incoming:leg}));
   }
   for(const o of db.orders){
     const id=o.id,there=remote.O.get(id),t=byid.get(xy(id));
     if(there||base.O.has(id))continue;
     if(!cash(o.account)){conflicts.push(info(o)+' 收款账户不在原表');continue}
     if(!o.local14){conflicts.push(info(o)+' 未匹配到原表，请先复核');continue}
     if(!t){ops.push({...o,row:++or,kind:'new'});up.push(textO(o))}
   }
   for(const batch of db.batches)for(const b of batch.rows){
     const t=mapTx(b),prev=remote.T.get(t.id);
     if((simple(t)||shared(t)||moving(t))&&categoryColumn(raw)&&b.category)t.category=b.category;
     if(!fx&&(b.basis==='权责发生'||b.accrual)){
       skips.push(textT(t)+' · 旧快照缺少往来表，请联网重新读取');continue;
     }
     if(b.basis==='权责发生')continue;
     if(fx&&payment(t)&&!settle(t)){
       if(b.accrual||fx.refs.has(b.target))conflicts.push('未找到匹配的往来或账户 · '+textT(t));
       else skips.push(textT(t)+' · 该分摊或外部项目未同步');
       continue;
     }
     if(prev){if(!base.T.has(t.id)&&!eqT(t,prev))conflicts.push('流水编号冲突 · '+t.id);continue}
     if(serial(t.date)<46381){conflicts.push('原表期初已计，不能追加 · '+textT(t));continue}
     if(settle(t)){
       if(!/^ZY-[0-9a-zA-Z-]{3,90}$/.test(t.id)&&t.id!=='FR-'+t.target){conflicts.push('结算编号异常 · '+textT(t));continue}
       t.projectId=b.target;
       if(t.ccy!=='CNY'){
         const f=fx.refs.get(b.target);
         if(f.provisionalFx){conflicts.push('未核实原表中的外币汇率 · '+f.title);continue}
         t.projectRow=f.row;t.projectFx=f.bookFx;t.projectUnits=f.nativeAmount;
         if(review.apart.has(b.target)){
           // Same native payment on both sides, each clears its own valuation.
           // Round the cumulative amount to avoid a last-instalment penny.
           const prior=[...remote.T.values(),...ops.filter(x=>x.kind==='tx')].filter(x=>payment(x)&&x.target===f.key);
           const units=L.round(prior.reduce((sum,x)=>sum+x.amount,0)),total=L.round(units+t.amount);
           if(total>f.nativeAmount||prior.some(x=>x.ccy!==t.ccy))conflicts.push('请核对原币结算 · '+f.title);
           t.settledCny=L.round(L.round(total*f.bookFx)-L.round(units*f.bookFx));
         }
         if(!(t.settledCny>0))conflicts.push('请核实外币结算折算额 · '+t.target);
       }
     }else if(shared(t)){
       if(!splitBill(t)||!/^ZY-[a-zA-Z0-9-]{3,90}$/.test(t.id)){
         conflicts.push('请核对分摊账户、币种及往来表 · '+textT(t));continue;
       }
       const items=shares(t);
       t.shareStart=65+shareCount;
       t.shareKeys=items.map(f=>f.id);
       t.shareTotal=L.round(items.reduce((s,f)=>s+f.remain,0));
       shareCount+=items.length;
       if(shareCount>1200){conflicts.push('朋友往来分摊区已满');continue}
     }else if(t.incoming){
       if(!crossTransfer(t)){conflicts.push('跨币转账两端账户、币种或金额不符 · '+textT(t));continue}
     }else if(!ordinary(t)||!(/^(XY-\d{19}|ZY-[0-9a-zA-Z-]{3,90})$/.test(t.id))){
       skips.push(textT(t)+' · 暂不支持此业务或账户');continue;
     }
     if(similar(remote.T.values(),t)){conflicts.push('线上有相似流水 · '+textT(t));continue}
     if(b.type==='闲鱼到账'){
       const o=mobile.get(b.order),online=remote.O.get(b.order);
       if(!o||online&&paid(online)||t.id!==xy(b.order)){conflicts.push('请复核订单 · '+b.order);continue}
       const changed={...o,status:'已到账',account:t.account,received:t.amount,paidOn:serial(t.date)};
       ops.push(online?{...changed,kind:'change',row:online.row,was:online.status}:{...changed,kind:'new',row:++or});
       up.push(textO(changed));
     }
     ops.push({...t,kind:'tx',date:serial(t.date),row:++tr});
     up.push(textT(t)+(t.category?' · 分类 '+t.category:'')+(shared(t)?
       ' · 本人 ¥'+L.round(t.amount*(t.bookFx||1)-t.shareTotal).toFixed(2)+' · 朋友应收 ¥'+t.shareTotal.toFixed(2):''));
   }
   if(tr>1205||or>250||ops.length>80)conflicts.push('超出表格容量或单次 80 项限制，请先核对原表');
   const remaining=fx&&!conflicts.length?verifyFriends(d,fx.refs,ops,conflicts,review.apart,cloud):[];
   return {fieldChoices,friendChoices,ops,up,down,skips,remaining,conflicts:[...new Set(conflicts)],data:d,raw,impact:conflicts.length?null:impact(raw,ops)};
 }
 function finish(p,raw){
   ok(!p.conflicts.length,'存在冲突，不能写入');
   if(p.raw[5])schedules().verify(p,raw);
   if(p.onlySubs){
     // Do not acknowledge other changes without a separate ledger preview.
     const data=L.copy(p.data);
     data.sheet14.raw[5]=L.copy(raw[5]);
     return L.validate(data);
   }
   const dates=rows=>JSON.stringify(rows[3].filter(x=>x.length>4).map(x=>[x[0],x[4],x[5]]));
   ok(dates(p.raw)===dates(raw),'还款日已变化，请重新核对');
   const remote=parse(raw),original=parse(p.raw);
   const edits=p.ops.filter(x=>x.kind==='friendEdit');
   for(const op of edits){
     const prev=original.F.get(op.prior.key);
     ok(prev&&prev.row===op.row&&eqF(prev,op.prior)&&!prev.paid&&prev.id===op.id&&
       (prev.key===op.key||!remote.F.has(prev.key)),'原往来核对失败 · '+op.title);
   }
   for(const op of p.ops.filter(x=>x.kind==='txEdit')){
     const old=original.T.get(op.id);
     ok(old&&old.row===op.row&&eqT(old,op.prior)&&remote.T.get(op.id)?.row===op.row,'流水位置变化');
     Object.assign(old,op.next);
   }
   checkBase(original,remote,new Set(edits.map(x=>x.prior.key)));
   for(const op of p.ops){
     if(op.kind==='sub'||op.kind==='txEdit')continue;
     if(op.kind==='friend'||op.kind==='friendEdit'){
       const f=remote.F.get(op.key);
       ok(f&&eqF(op,f)&&op.row===f.row,'往来回读不符 · '+op.title);
     }else if(op.kind==='tx'){
       const t=remote.T.get(op.id);
       if(shared(op))ok(t?.row===op.row&&op.shareKeys.every((key,i)=>remote.F.get(key)?.row===op.shareStart+i),
         '分摊与应收回读不符 · '+op.memo);
       if(op.incoming)ok(t?.row===op.row&&t.posted?.[0]===-op.amount&&t.posted[1]===op.incoming.amount&&
         remote.A.get(op.target)===op.incoming.ccy,'跨币转账两端回读不符 · '+op.id);
       ok(t&&(op.ccy==='CNY'||t.bookFx>0)&&eqT(t,{...op,date:day(op.date)}),'未核实流水 · '+op.id);
     }else{
       const o=remote.O.get(op.id);
       ok(o&&o.status===op.status&&(op.kind!=='new'||eqO(o,op))&&(!paid(o)||o.received===op.received),'订单未核实 · '+op.id);
     }
   }
   for(const [key,due] of p.remaining||[])ok(remote.F.get(key)?.remain===due,'待结金额回读不符 · '+key);
   const expected=impact(p.raw,p.ops);
   for(const x of expected.balances){
     if(x.next===null)continue;
     const v=raw[3].find(r=>r[0]===x.name)?.[2];
     ok(Number.isFinite(v)&&L.round(v)===x.next,'表格余额回读不符 · '+x.name+'。请检查公式或其他改动');
   }
   const allowed=new Set(p.ops.filter(x=>x.kind!=='sub').map(x=>x.id));
   const generated=new Set(p.ops.flatMap(x=>x.shareKeys||[]));
   for(const [key,f] of remote.F)ok(original.F.has(key)||allowed.has(f.id)||generated.has(key),'核验时发现新的往来，请重新同步');
   for(const k of ['T','O'])for(const [id,item] of remote[k]){
     const old=original[k].get(id);
     ok(allowed.has(id)||old&&(k==='T'||old.status===item.status),'核验时发现另一项变更，请重新同步');
   }
   return L.validate({...p.data,sheet14:bind(raw)});
 }
 function upgrade(db,file){
   if(!file.sheet14||db.sheet14)return {data:db,lines:[]};
   const raw=file.sheet14.raw,n=file.bundleUpdate.before14,prior=[raw[0].slice(0,n+1),raw[1].slice(0,file.bundleUpdate.oldOrders+1),raw[2],raw[3]];
   ok(n===31&&prior[0].slice(1).every(r=>db.history.some(x=>x.id===r[15])),'缺少原有流水，请先核对早期导入记录');
   const p=plan({...db,sheet14:bind(prior)},raw);
   ok(!p.conflicts.length,p.conflicts.join('，'));
   // Keep any additional, unsent mobile operations local.
   const data=finish({...p,ops:[]},raw);
   if(file.checked14){
     data.checked14=L.copy(file.checked14);
     p.down.push('支付宝实测余额 · '+file.checked14.date+' · '+file.checked14.detail);
   }
   return {data,lines:p.down};
 }
 return {plan,finish,bind,parse,upgrade,serial,day};
})();
if(typeof module!=='undefined')module.exports=Reconcile;
