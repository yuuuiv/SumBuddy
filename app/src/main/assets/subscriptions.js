'use strict';
// Schedules are independent of balances. Only a reviewed receipt creates a ledger batch.
const Subscriptions=(()=>{
 const ledger=()=>typeof module==='undefined'?Ledger:require('./ledger.js');
 const cycles={week:'每周',month:'每月',quarter:'每季',half:'每半年',year:'每年',d30:'每 30 天',d31:'每 31 天',d365:'每 365 天',d366:'每 366 天',unknown:'周期待定'};
 const fixed={week:7,d30:30,d31:31,d365:365,d366:366};
 const states={active:'续费中',verify:'待核实',paused:'已停用'};
 const currencies=['CNY','USD','HKD','JPY','KRW','EUR','TWD','GBP','SGD','AUD','CAD'];
 const insist=(ok,why)=>{if(!ok)throw Error(why)};
 const valid=s=>typeof s==='string'&&/^(19|20|21)\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
 const dom=s=>+s.slice(-2);
 const iso=ms=>new Date(ms).toISOString().slice(0,10);
 const plus=(s,n)=>iso(Date.parse(s)+n*86400000);
 const key=s=>s.trim().normalize('NFKC').toLowerCase().replace(/\s+/g,'');
 function validate(items){
   insist(Array.isArray(items)&&items.length<=500,'请核对续费计划数量');
   const ids=new Set();
   for(const p of items){
     insist(p&&typeof p.id==='string'&&/^[a-z0-9_-]{1,90}$/i.test(p.id)&&!ids.has(p.id),'续费计划编号无效或重复');
     ids.add(p.id);
     for(const [k,len] of [['name',60],['note',240],['account',100]])insist(typeof p[k]==='string'&&p[k].length<=len,'请核对续费名称、账户和备注长度');
     insist(p.name.trim(),'请填写订阅名称');
     insist(currencies.includes(p.ccy)&&Object.keys(cycles).includes(p.cycle)&&Object.keys(states).includes(p.status),'请核对续费币种、周期及状态');
     insist(p.cycle!=='unknown'||p.status!=='active','请先选择续费周期');
     insist((p.status!=='active'&&p.amount===null)||(Number.isFinite(p.amount)&&ledger().amount(p.amount,p.ccy)===p.amount),'请填写每次续费金额');
     insist(valid(p.next)||(p.next===''&&p.status!=='active'),'请填写有效的下次扣款日期');
     insist(p.stop==null||p.stop===''||valid(p.stop),'请填写有效的停止预算日期');
     insist(p.expires==null||p.expires===''||valid(p.expires),'请填写有效的权益到期日');
     insist(Number.isInteger(p.anchor)&&p.anchor>=1&&p.anchor<=31,'请核对原始扣款日');
   }
   return items;
 }
 function plan(raw,prior){
   const L=ledger(),next=raw.next||'';
   const p={id:raw.id,name:L.clean(raw.name),amount:raw.status!=='active'&&(raw.amount==null||raw.amount==='')?null:L.amount(raw.amount,raw.ccy),ccy:raw.ccy,estimated:!!raw.estimated,cycle:raw.cycle,
     status:raw.status,next,stop:raw.stop||'',account:L.clean(raw.account),note:L.clean(raw.note),
     anchor:prior&&next===prior.next&&raw.cycle===prior.cycle?prior.anchor:(next?dom(next):1)};
   if(raw.expires)p.expires=raw.expires;
   validate([p]);return p;
 }
 function upsert(d,p){
   const all=d.subscriptions||[],exists=all.some(x=>x.id===p.id);
   const subscriptions=exists?all.map(x=>x.id===p.id?p:x):all.concat(p);
   validate(subscriptions);return {...d,subscriptions};
 }
 // Preserve Jan 31 -> Feb 28 -> Mar 31, and Feb 29 across non-leap years.
 function advance(p,current=p.next){
   insist(valid(current),'请先核实续费日期');
   if(fixed[p.cycle])return plus(current,fixed[p.cycle]);
   insist(p.cycle!=='unknown','请核对扣款周期');
   const [y,m]=current.split('-').map(Number);
   const month=m-1+({month:1,quarter:3,half:6,year:12})[p.cycle];
   const end=new Date(Date.UTC(y,month+1,0)).getUTCDate();
   return iso(Date.UTC(y,month,Math.min(end,p.anchor)));
 }
 const ended=p=>!!p.stop&&p.next>=p.stop;
 function forecast(items,today,span='30'){
   const active=items.filter(p=>p.status==='active').sort((a,b)=>a.next.localeCompare(b.next));
   const overdue=active.filter(x=>!ended(x)&&x.next<today),rows=[],sums=new Map();
   const stop=span==='month'?iso(Date.UTC(+today.slice(0,4),+today.slice(5,7),1)):span==='365'?advance({cycle:'year',anchor:dom(today)},today):plus(today,30);
   for(const p of active){
     if(ended(p))continue;
     let date=p.next;
     const step=fixed[p.cycle];
     if(date<today&&step)date=plus(date,step*Math.floor((Date.parse(today)-Date.parse(date))/(86400000*step)));
     if(date<today&&!step&&+today.slice(0,4)-+date.slice(0,4)>1)date=(+today.slice(0,4)-1)+date.slice(4,8)+'01';
     while(date<today)date=advance(p,date);
     for(;date<stop&&(!p.stop||date<p.stop);date=advance(p,date)){
       rows.push({p,date});sums.set(p.ccy,(sums.get(p.ccy)||0)+Math.round(p.amount*100));
     }
   }
   rows.sort((a,b)=>a.date.localeCompare(b.date));
   return {active,overdue,rows,totals:[...sums].map(([k,v])=>[k,v/100]),end:plus(stop,-1)};
 }
 // Price each occurrence in the same window as forecast. No ledger or plan is mutated.
 function compare(year,excluded=[]){
   const ids=new Set(excluded),byPlan=new Map(),byCurrency=new Map();
   for(const {p} of year.rows){
     const cost=Math.round(p.amount*100);
     if(!byPlan.has(p.id))byPlan.set(p.id,{p,count:0,cents:0});
     const item=byPlan.get(p.id);item.count++;item.cents+=cost;
     if(!byCurrency.has(p.ccy))byCurrency.set(p.ccy,{ccy:p.ccy,save:0,keep:0});
     byCurrency.get(p.ccy)[ids.has(p.id)?'save':'keep']+=cost;
   }
   return {items:[...byPlan.values()],totals:[...byCurrency.values()].map(({ccy,save,keep})=>({ccy,save:save/100,keep:keep/100}))};
 }
 function receipt(d,id,due,details,uid){
   const p=(d.subscriptions||[]).find(p=>p.id===id);
   insist(p&&p.status==='active'&&p.next===due,'续费期次已变更，请刷新核对');
   insist(!d.batches.some(x=>x.renewal?.id===id&&x.renewal.due===due),'这期续费已经记过了');
   const next=advance(p),updated=upsert(d,{...p,next});
   if(!details)return {data:updated,next,warnings:[]};
   const acct=d.accounts.find(x=>x.n===details.account);
   insist(acct&&acct.k!=='定期存款','请选择实际扣款账户');
   const review=ledger().preview(d,[{...details,date:details.date,account:acct.n,type:'支出',category:'订阅',
      amount:details.amount,memo:'续费 · '+p.name}],uid);
   const r=review.results[0].r;
   if(r.date!==due)review.warnings.push('实扣日期与计划不同，下一期仍按原扣款日推算');
   if(r.ccy!==p.ccy||r.amount!==p.amount)review.warnings.push('本次按账单实扣金额入账，后续计划金额不变');
   review.batch.renewal={id,due,next,cycle:p.cycle,anchor:p.anchor};
   return {data:{...updated,batches:d.batches.concat(review.batch)},review,next,warnings:review.warnings};
 }
 function undo(d){
   const last=d.batches[d.batches.length-1],r=last?.renewal;
   const data={...d,batches:d.batches.slice(0,-1)};
   if(last?.receipt){
     const {id,prior}=last.receipt;
     data.orders=prior?d.orders.map(o=>o.id===id?prior:o):d.orders.filter(o=>o.id!==id);
   }
   const p=r&&d.subscriptions?.find(x=>x.id===r.id);
   if(p&&p.next===r.next&&p.cycle===r.cycle&&p.anchor===r.anchor&&valid(r.due))return upsert(data,{...p,next:r.due});
   return data;
 }
 const sameRow=(a,b)=>a&&b&&['id','date','type','account','amount','ccy','net','target','memo'].every(k=>(a[k]??'')===(b[k]??''));
 // Only the explicitly marked, append-only migration is mergeable. Never reset a phone's base balances.
 function merge(local,file,selected){
   const count=file.bundleUpdate?.baseCount,src=file.history,dst=local.history;
   insist(file.bundleUpdate?.v===1&&Number.isInteger(count)&&count>0&&count<=src.length&&count<=dst.length&&
      !file.batches.length&&src.length-count<=100&&local.asof===file.asof&&src.slice(0,count).every((r,i)=>sameRow(r,dst[i])),
      '原始账本不匹配，已停止合并。本机数据未更改');
   const accounts=local.accounts.map(a=>({...a})),history=dst.slice(),entries=[],plans=[],seen=new Set(dst.map(x=>x.id));
   const movable=local.batches.flatMap(b=>b.rows),matched=new Set();
   let cash=local.cash;
   for(const r of src.slice(count,file.bundleUpdate.before14??src.length)){
     if(seen.has(r.id)){
       insist(sameRow(r,history.find(x=>x.id===r.id)),'已有不同内容的同编号流水，合并已停止');continue;
     }
     const a=accounts.find(a=>a.n===r.account);
     insist(a&&a.ccy==='CNY'&&!a.debt&&r.ccy===a.ccy&&r.type==='支出'&&valid(r.date)&&r.net===-r.amount&&ledger().amount(r.amount)===r.amount&&typeof r.memo==='string','补充流水需要人工核对');
     const matches=x=>!matched.has(x.id)&&x.date===r.date&&x.account===a.n&&x.type===r.type&&x.amount===r.amount;
     const duplicate=movable.find(x=>matches(x)&&x.memo===r.memo&&x.memo)||movable.find(matches);
     if(duplicate)matched.add(duplicate.id);
     const add=selected?selected.includes(r.id):!duplicate;
     entries.push({r,duplicate,add});
     if(!add)continue;
     a.b=ledger().round(a.b-r.amount);cash=ledger().round(cash-r.amount,1e8);history.push(r);seen.add(r.id);
   }
   // Only apply a pause if the phone still has the exact unedited source plan.
   const existing=(local.subscriptions||[]).slice(),paused=[],conflicts=[];
   const basis=file.bundleUpdate.pauseFrom||[];
   validate(basis);
   for(const p of file.subscriptions||[]){
     const at=existing.findIndex(x=>x.id===p.id);
     if(at<0){
       if(!existing.some(x=>key(x.name)===key(p.name)))plans.push(p);
       continue;
     }
     const old=existing[at],prior=basis.find(x=>x.id===p.id&&x.name===p.name);
     if(!prior||p.status!=='paused'||p.next||!p.expires||prior.status!=='active')continue;
     const same=x=>Object.keys({...old,...x}).every(k=>old[k]===x[k]);
     if(same(p))continue;
     if(!same(prior)){conflicts.push(old);continue}
     existing[at]=p;paused.push(p);
   }
   // Import only explicitly named new accruals. Never top up a claim already
   // settled locally, including a claim that disappears during batch replay.
   const extraIds=file.bundleUpdate.friendIds??[],friends=local.friends.slice(),addedFriends=[],friendConflicts=[];
   insist(Array.isArray(extraIds)&&extraIds.length<=100&&new Set(extraIds).size===extraIds.length,'待补往来编号有误');
   const localIds=new Set([...friends,...ledger().replay(local).friends].map(f=>f.id));
   for(const id of extraIds){
     const f=file.friends.find(x=>x.id===id);
     insist(f&&typeof id==='string'&&typeof f.person==='string'&&f.person.trim()&&typeof f.title==='string'&&f.title.trim()&&
       Number.isFinite(f.remain)&&f.remain!==0&&ledger().round(f.remain)===f.remain&&
       id.startsWith([f.remain>0?'收':'付',f.person,f.title,''].join('｜'))&&valid(id.split('｜').at(-1))&&
       (f.basis==null||typeof f.basis==='string'),'待补往来的编号、金额或方向有误');
     if(localIds.has(id))continue;
     if(friends.some(x=>key(x.person)===key(f.person)&&key(x.title)===key(f.title)&&Math.sign(x.remain)===Math.sign(f.remain))){
       friendConflicts.push(f);continue;
     }
     const item={...f};
     addedFriends.push(item);friends.push(item);localIds.add(id);
   }
   let data={...local,accounts,cash,history,friends,subscriptions:existing.concat(plans)};
   const attach=!!(!local.securities?.length&&file.securities?.length&&JSON.stringify(local.positions)===JSON.stringify(file.positions));
   if(attach)data={...data,securities:file.securities,fxAt:local.fxAt||file.fxAt,noteAccounts:local.noteAccounts||file.noteAccounts};
   let changes=[];
   if(file.sheet14){
     const sync=typeof module==='undefined'?Reconcile:require('./reconcile.js');
     const patch=sync.upgrade(data,file);data=patch.data;changes=patch.lines;
   }
   return {data:ledger().validate(data),entries,plans,paused,conflicts,attach,addedFriends,friendConflicts,changes};
 }
 // Recognize one plan, never a receipt. Do not treat a sign-up or expiry date as a debit.
 function fromText(input){
   const lines=String(input).normalize('NFKC').replace(/[\u200b\u2060]/g,'').split(/\r?\n/).map(x=>x.replace(/\s+/g,'')).filter(Boolean);
   const s=lines.join('');
   if(!/(?:下次|下期|下一次)(?:续费|扣费|扣款|续订)|每隔\d+天.{0,28}扣款|^.{0,36}(?:自动续费|订阅计划).{0,50}20\d\d[年./-]/.test(s))return null;
   if(/扣款账单|免密支付|先用后付|付款成功|支付成功|交易成功/.test(s))return null;
   const dated=[...s.matchAll(/(?:下次|下期|下一次)(?:续费|扣费|扣款|续订)(?:时间|日期|日|于)?[:为]?(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})/g)];
   const values=[...s.matchAll(/(?:(?:下次|下期|下一次)(?:续费|扣费|扣款|续订)(?:金额|价格)|账户扣款|每(?:个?月|年|周|季)扣款)[:为]?(人民币|日元|美元|欧元|港元|EUR|CNY|USD|HKD|JPY|€|¥|￥)?([0-9,]+(?:\.\d{1,2})?)(?![0-9./-])(?:元|円)?/gi)];
   if(dated.length>1||values.length>1)throw Error('请每次只选一项续费详情，避免混用日期或价格');
   const parts=dated[0],at=parts?parts[1]+'-'+parts[2].padStart(2,'0')+'-'+parts[3].padStart(2,'0'):'';
   let c=values[0]?.[1]?.toUpperCase()||'CNY';
   c=({'人民币':'CNY','日元':'JPY','美元':'USD','欧元':'EUR','港元':'HKD','€':'EUR','¥':'CNY','￥':'CNY'})[c]||c;
   if(/円/.test(values[0]?.[0]||''))c='JPY';
   const amount=values[0]?.[2].replace(/,/g,'')||'';
   const days=s.match(/(?:每隔|每)(30|31|365|366)天|((?:30|31))天连续包月/);
   const cycle=days?'d'+(days[1]||days[2]):/(连续包年|年卡|年费|每年|年付)/.test(s)?'year':
     /半年/.test(s)?'half':/(连续包季|季卡|每季)/.test(s)?'quarter':/(包月|每月|月卡|月付)/.test(s)?'month':/每周/.test(s)?'week':'unknown';
   const candidate=lines.find(x=>x.length<=50&&/(会员|云服务|订阅|包年|包月|骑行卡|VIP)/i.test(x)&&
      !/(?:时间|日期|明细|管理|记录|方案|详情|到期|下次|当前|开通|服务介绍|支付|金额|价格|账号|我已|每隔|[0-9]{7,})/.test(x));
   return {name:(candidate||'').replace(/(?:连续包[年月季]|自动续费(?:服务)?)$/,''),
      next:valid(at)?at:'',amount,ccy:c,cycle,status:'verify',estimated:false,
      account:/扣款方式(?:优先从账户余额扣款|支付宝余额)/.test(s)?'支付宝余额':/扣款方式零钱/.test(s)?'微信零钱':'',note:''};
 }
 return {ended,fromText,cycles,states,currencies,validate,plan,upsert,advance,forecast,compare,receipt,undo,merge,key};
})();
if(typeof module!=='undefined')module.exports=Subscriptions;
