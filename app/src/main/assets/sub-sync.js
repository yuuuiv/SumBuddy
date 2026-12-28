'use strict';
// Each row describes a schedule, never a cash transaction. The ID survives sorting and renames.
const SubscriptionSync=(()=>{
 const S=typeof module==='undefined'?Subscriptions:require('./subscriptions.js');
 const fields=['订阅名称','计划状态','每次金额','币种','扣款周期','下次扣款','是否估算','扣款账户','权益到期','计划停续','备注','原扣款日','订阅编号'];
 const dates=[5,8,9];
 const serial=s=>s?Date.parse(s+'T00:00:00Z')/86400000+25569:'';
 const blank=v=>v===''||v==null;
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const keyOf=(dict,label)=>Object.keys(dict).find(k=>dict[k]===label);
 function day(v){
   if(blank(v))return '';
   if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v))return v;
   if(!Number.isInteger(v)||v<2||v>109574)throw Error('请使用有效日期');
   return new Date((v-25569)*86400000).toISOString().slice(0,10);
 }
 function encode(p){
   return [p.name,S.states[p.status],p.amount??'',p.ccy,S.cycles[p.cycle],serial(p.next),p.estimated?'是':'否',
     p.account,serial(p.expires),serial(p.stop),p.note,p.next?p.anchor:'',p.id];
 }
 function decode(row){
   const [name,state,amount,ccy,cycle,due,estimate,account,expiry,stop,note,anchor,id]=row;
   const next=day(due),expires=day(expiry);
   if(!['是','否'].includes(estimate)||(!next&&!blank(anchor)))throw Error('请核对估算标记和原扣款日');
   const p={id,name,ccy,status:keyOf(S.states,state),cycle:keyOf(S.cycles,cycle),next,stop:day(stop),
      amount:blank(amount)?null:amount,estimated:estimate==='是',account,note,
      anchor:blank(anchor)?(next?+next.slice(-2):1):anchor,...(expires?{expires}:{})};
   S.validate([p]);
   return p;
 }
 function scan(rows){
   if(!Array.isArray(rows)||!same(rows[0],fields)||rows.length>501)throw Error('请核对「订阅计划」第 3 行标题和列顺序');
   const items=new Map(),names=new Map();
   let last=3;
   rows.slice(1).forEach((row,i)=>{
      const n=i+4;
      if(!row.some(v=>!blank(v)))return;
      const cells=fields.map((_,j)=>row[j]??'');
      let p;
      try{p=decode(cells)}catch(e){throw Error('订阅计划第 '+n+' 行 · '+e.message)}
      if(items.has(p.id))throw Error('订阅编号重复 · 第 '+n+' 行');
      items.set(p.id,{p,cells,row:n});
      names.set(S.key(p.name),p.id);
      last=n;
   });
   return {items,names,last};
 }
 const formatted=(v,i)=>dates.includes(i)&&v?day(v):String(v||'未填');
 function label(p){
   return [p.name,S.states[p.status],p.amount==null?'金额待定':p.ccy+' '+p.amount,S.cycles[p.cycle],
      p.next?(p.estimated?'预计 ':'下次 ')+p.next:'',p.stop&&'停续 '+p.stop,p.expires&&'到期 '+p.expires,
      p.account,p.note].filter(Boolean).join(' · ');
 }
 function diff(a,b){
   const x=encode(a),y=encode(b);
   return a.name+' · '+x.flatMap((v,i)=>v===y[i]?[]:[fields[i]+' '+formatted(v,i)+' → '+formatted(y[i],i)]).join(' · ');
 }
 function merge(db,raw,review,decisions=new Map()){
   const {ops,up,down,data,conflicts}=review, prior=db.sheet14.raw[5];
   const base=prior?scan(prior).items:new Map(),remote=scan(raw[5]);
   const local=new Map(S.validate(db.subscriptions||[]).map(p=>[p.id,p]));
   const names=new Map([...local.values()].map(p=>[S.key(p.name),p.id]));
   const next=new Map(local),choices=[];
   let last=remote.last,matched=0;
   for(const id of new Set([...base.keys(),...remote.items.keys(),...local.keys()])){
     const old=base.get(id)?.p, other=remote.items.get(id), sheet=other?.p, phone=local.get(id);
     if(old&&(!phone||!sheet)){
       conflicts.push('订阅缺失 · '+old.name+'。请恢复原编号的记录，停续请改为「已停用」。');continue;
     }
     if(!phone||!sheet){
       const p=phone||sheet;
       if((phone?remote.names:names).has(S.key(p.name))){
         conflicts.push('订阅同名但编号不同 · '+p.name+'。请核对是否重复，独立套餐请先改名区分。');continue;
       }
     }
     if(phone&&sheet&&same(encode(phone),encode(sheet))){
       if(!old||!same(encode(old),encode(phone)))matched++;
       continue;
     }
     let side;
     if(!sheet)side='phone';
     else if(!phone)side='sheet';
     else if(old&&same(encode(sheet),encode(old)))side='phone';
     else if(old&&same(encode(phone),encode(old)))side='sheet';
     else{
       side=decisions.get(id);
       if(!['phone','sheet'].includes(side)){
         choices.push({id,phone:label(phone),sheet:label(sheet),difference:diff(phone,sheet)});continue;
       }
     }
     if(side==='phone'){
       ops.push({kind:'sub',id,row:other?.row??++last,prior:other?.cells??null,cells:encode(phone)});
       up.push(sheet?'修改订阅 · '+diff(sheet,phone):'新增订阅 · '+label(phone));
     }else{
       next.set(id,sheet);
       down.push(phone?'修改订阅 · '+diff(phone,sheet):'新增订阅 · '+label(sheet));
     }
   }
   if(last>503||next.size>500)conflicts.push('订阅计划已超过 500 项容量，请核对空行及重复记录');
   if(matched&&!up.length&&!down.length&&!choices.length&&!conflicts.length)
     down.push('关联 '+matched+' 项一致的订阅 · 只保存核对结果');
   review.choices=choices;
   if(choices.length)conflicts.push('同一订阅在两端有不同内容，请先选择要保留的版本');
   if(!conflicts.length)data.subscriptions=S.validate([...next.values()]);
 }
 function verify(review,raw){
   const want=scan(review.raw[5]).items,got=scan(raw[5]).items;
   for(const op of review.ops)if(op.kind==='sub')want.set(op.id,{row:op.row,cells:op.cells});
   if(want.size!==got.size)throw Error('订阅数量已变化，请重新读取');
   for(const [id,x] of want){
     const y=got.get(id);
     if(!y||y.row!==x.row||!same(x.cells,y.cells))throw Error('订阅回读不符 · '+x.cells[0]+'。请重新读取核对');
   }
 }
 return {merge,verify,fields,encode,scan};
})();
if(typeof module!=='undefined')module.exports=SubscriptionSync;
