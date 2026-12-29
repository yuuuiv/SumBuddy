'use strict';
const Period=(()=>{
 const empty=()=>({preset:'全部',start:'',end:'',category:'',type:'',account:'',ccy:'',flow:'',min:'',max:'',origin:''});
 function dates(preset,day){
  const d=new Date(day+'T00:00:00Z'),y=d.getUTCFullYear(),m=d.getUTCMonth();
  const date=(x,i,j)=>new Date(Date.UTC(x,i,j)).toISOString().slice(0,10);
  let start='',end=day;
  switch(preset){
   case '今天':start=day;break;
   case '本周':start=date(y,m,d.getUTCDate()-(d.getUTCDay()+6)%7);break;
   case '近7天':start=date(y,m,d.getUTCDate()-6);break;
   case '近30天':start=date(y,m,d.getUTCDate()-29);break;
   case '本月':start=date(y,m,1);break;
   case '上月':start=date(y,m-1,1);end=date(y,m,0);break;
   case '今年':start=date(y,0,1);break;
   case '全部':end='';break;
   default:return {};
  }
  return {start,end,preset};
 }
 function error(f){
  if(f.start&&f.end&&f.start>f.end)return '开始日期不能晚于结束日期';
  if([f.min,f.max].some(s=>s!==''&&!/^\d{1,10}(\.\d{1,2})?$/.test(s)))return '请填写非负金额，最多两位小数';
  if(f.min!==''&&f.max!==''&&+f.min>+f.max)return '最低金额不能超过最高金额';
  return '';
 }
 // Keep original indices for details & category edits, even when rows are excluded.
 function project(db,m,basis){
  const accrual=basis==='权责发生';
  const byId=new Map(m.history.filter(r=>r.basis==='权责发生').map(r=>[r.id,r]));
  const orders=new Map(db.orders.map(o=>[o.id,o]));
  const xyId=r=>r.order||(/^XY-\d{19}$/.test(r.sheetId||r.id)?(r.sheetId||r.id).slice(3):'');
  const rows=m.history.map(r=>{
   if(r.basis==='权责发生')return accrual?r:null;
   if(r.accrual){
     if(accrual)return null;
     const src=byId.get(r.accrual);
     return {...r,category:r.ownCategory?r.category:src?.category||r.category,net:(r.type==='往来收款'?1:-1)*Math.round(r.amount*(r.bookFx||1)*100+1e-8)/100};
   }
   if(!accrual)return r;
   const id=xyId(r);
   if(!id)return r;
   const day=(orders.get(id)?.shipped||r.shipped||'').slice(0,10);
   return {...r,date:day||r.date,account:'闲鱼待收',booked:r.date,estimated:!day,category:r.category||'二手交易'};
  });
  if(accrual){
   for(const o of m.orders){
     if(o.status!=='已发货')continue;
     // Downstream settlement removes this pending row. Unknown shipment dates stay undated.
     rows.push({id:'XY-'+o.id,pending:o.id,origin:o.local14?'本机新增':'导入记录',
       account:'闲鱼待收',date:o.shipped?.slice(0,10)||'',ccy:'CNY',amount:o.net,
       net:o.net,memo:o.title,category:o.category||'二手交易',type:'闲鱼待收'});
   }
  }
  return rows;
 }
 function run(history,initial,f,query){
  const rows=[],needle=query.toLowerCase().trim().replace(/(\d)[,，](?=\d{3}(?:[,，.]|$|\s))/g,'$1');
  const match=side=>(!f.account||f.account===side.account)&&(!f.ccy||f.ccy===side.ccy)&&
     (f.min===''||Number.isFinite(side.amount)&&side.amount>=+f.min)&&
     (f.max===''||Number.isFinite(side.amount)&&side.amount<=+f.max);
  let inc=0,out=0,neutral=0,missing=0;
  for(let i=history.length-1;i>=0;i--){
   const r=history[i];
   if(!r||(!r.date&&(f.start||f.end)))continue;
   const category=r.category||'未分类',ok=Number.isFinite(r.net),n=ok?Math.round(r.net*100):null;
   if((f.start&&r.date<f.start)||(f.end&&r.date>f.end)||(f.category&&category!==f.category)||(f.type&&r.type!==f.type)||
      (!match(r)&&!(r.incoming?match(r.incoming):['转账','还款'].includes(r.type)&&match({...r,account:r.target})))||
      (f.origin&&(r.origin||(i>=initial?'本机新增':'导入记录'))!==f.origin)||
      (f.flow&&f.flow!==(!ok?'待核对':n===0?'不计收支':n>0?'收入':'支出')))continue;
   if(needle&&![r.date,r.account,r.type,category,r.memo,r.target,r.amount,r.id,r.sheetId,r.order,r.person,r.split,r.ccy,r.incoming?.amount,r.incoming?.ccy].join(' ').toLowerCase().includes(needle))continue;
   if(!ok)missing++;else if(n>0)inc+=n;else if(n<0)out-=n;else neutral++;
   rows.push([r,i]);
  }
  rows.sort((a,b)=>b[0].date.localeCompare(a[0].date)||b[1]-a[1]);
  return {rows,inc:inc/100,out:out/100,net:(inc-out)/100,neutral,missing};
 }
 return {empty,dates,error,run,project};
})();
if(typeof module!=='undefined')module.exports=Period;

