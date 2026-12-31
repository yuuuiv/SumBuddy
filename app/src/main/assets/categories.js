'use strict';
const Categories=(()=>{
 const common=['餐饮','交通','购物','日用','娱乐','演出门票','周边','旅行','医疗','美容美发','居住','学习','通讯','订阅','工资','理财','二手交易','人情','转账还款','朋友往来','手续费','其他'];
 const empty='未分类';
 const always={'转账':'转账还款','还款':'转账还款','往来收款':'朋友往来','往来付款':'朋友往来','闲鱼到账':'二手交易','手续费':'手续费','利息':'理财'};
 const byLabel={'餐饮美食':'餐饮','交通出行':'交通','日用百货':'日用','文化休闲':'娱乐','休闲娱乐':'娱乐','服饰装扮':'购物','投资理财':'理财','医疗健康':'医疗','酒店旅游':'旅行','工资福利':'工资','人情往来':'人情','充值缴费':'通讯','教育培训':'学习','数码电器':'购物','住房物业':'居住','生活服务':'日用'};
 const rules=[
  ['餐饮',/午饭|早餐|早饭|午餐|晚饭|晚餐|夜宵|外卖|堂食|聚餐|餐厅|火锅|咖啡|奶茶|面包|饭钱|饭店|快餐|汉堡|盒饭|点餐|便利蜂|美食|牛肉面/],
  ['交通',/地铁|公交|打车|出租车|滴滴|网约车|停车费|打的|过路费|交通卡|高铁|火车票|骑行|单车|加油费|icoca/i],
  ['周边',/手办|挂件|挂毯|徽章|毛绒|盲盒|娃娃|周边|场贩|生写|立牌|吧唧|写真集/],
  ['演出门票',/演唱会|音乐节|公演|场票|先行抽选|抽选|演出|演出票|(?<![a-z])live(?![a-z])/i],
  ['娱乐',/展览|游戏|游乐|电影|门票|唱歌|展会|ktv/i],
  ['旅行',/机票|航空|酒店|民宿|住宿费|跟团|旅行|度假/],
  ['医疗',/药店|挂号|诊疗|门诊|住院|药房|体检|看病|牙科|医保/],
  ['居住',/房租|物业费|电费|水费|燃气|宽带/],
  ['学习',/书费|书店|学费|报名费|课程|培训费/],
  ['通讯',/话费|流量包|通讯费/],
  ['订阅',/订阅|续费|月费|会员费|付费会员/],
  ['美容美发',/美发|理发|美甲|护肤|剃须刀/],
  ['日用',/日用品|日用百货|洗衣液|纸巾|防滑套|生活用品/],
  ['购物',/购物|天猫|京东|淘宝|超市|服饰|买衣服|鞋子|小米之家/],
  ['工资',/薪水|工资|薪资|奖金|绩效|兼职收入/],
  ['理财',/余额宝收益|利息|分红|股息|派息|理财收益/],
  ['二手交易',/闲鱼|二手交易/],
  ['人情',/红包|礼金|压岁钱|生活费|家人转账|爸爸?转给我|妈妈?转给我/]
 ];
 const clean=s=>String(s??'').trim().replace(/\s+/g,' ');
 const exist=(d,name)=>common.includes(name)||name===empty||(d.customCategories||[]).some(c=>c.name===name);
 function names(d,rows=[],extra=''){
  const custom=(d.customCategories||[]).map(c=>c.name);
  return [...new Set([...custom,...common,...rows.map(r=>r.category),extra].filter(v=>v&&v!==empty)),empty];
 }
 function suggest(d,r,text=''){
  if(always[r.type])return always[r.type];
  const hint=String(text).normalize('NFKC');
  const label=hint.match(/(?:账单分类|交易分类|收支分类)\s*[:：]?\s*([^\r\n>›》]{1,36})/)?.[1]?.replace(/\s/g,'');
  const desc=(hint.split(/账单管理|推荐服务|支付奖励|优惠券即将/)[0]+' '+(r.memo||'')).toLowerCase().replace(/\s/g,'');
  const matched=(d.customCategories||[]).find(c=>c.words.some(w=>desc.includes(w.toLowerCase().replace(/\s/g,''))));
  if(matched)return matched.name;
  if(label){
   const found=[...Object.keys(byLabel),...names(d)].sort((a,b)=>b.length-a.length).find(k=>label.startsWith(k));
   if(found)return byLabel[found]||found;
  }
  return rules.find(([,re])=>re.test(desc))?.[0]||'';
 }
 function suggestOld(d,rows){
  return rows.filter(r=>(!r.category||r.category===empty)&&r.id).map(r=>({id:r.id,category:suggest(d,r),r})).filter(v=>v.category);
 }
 function revise(d,rows,changes){
  const sel=new Map(changes.map(c=>[c.id,c.category]));
  if(!sel.size||sel.size!==changes.length||new Set(rows.filter(r=>sel.has(r.id)).map(r=>r.id)).size!==sel.size)throw Error('流水记录有变化，请重新选择');
  const allowed=new Set(names(d,rows));
  for(const val of sel.values())if(!allowed.has(val))throw Error('请先选择分类');
  // Keep imported history unchanged so matching the original snapshot still works.
  const edited=new Map((d.categoryEdits||[]).map(x=>[x.id,x.category]));
  for(const r of d.history)if(sel.has(r.id)){
   const next=sel.get(r.id);
   if((r.category||empty)===next&&next!==empty)edited.delete(r.id);else edited.set(r.id,next);
  }
  return {...d,categoryEdits:[...edited].map(([id,category])=>({id,category})),
    batches:d.batches.map(b=>({...b,rows:b.rows.map(r=>sel.has(r.id)?{...r,category:sel.get(r.id),...(r.accrual?{ownCategory:true}:{})}:r)}))};
 }
 function manage(d,rows,index,name,text,remove=false){
  name=clean(name);
  const items=[...(d.customCategories||[])],old=items[index],fresh=index===-1;
  if(!fresh&&!old)throw Error('分类不存在');
  if(remove){
   if(!old||rows.some(r=>r.category===old.name))throw Error('仍有账单使用此分类，请先修改这些账单的分类');
   items.splice(index,1);
   return {...d,customCategories:items};
  }
  if(!name||Array.from(name).length>16||/[\u0000-\u001f\u202a-\u202e\u2066-\u2069<>]/.test(name))throw Error('分类名请输入 1 至 16 个有效字符');
  if(name!==old?.name&&names(d,rows).some(n=>n.toLowerCase()===name.toLowerCase()))throw Error('分类名称重复，请换一个');
  if(fresh&&items.length>=100)throw Error('已达到 100 个自定义分类');
  const words=[...new Set(String(text||'').split(/[,，、;；\n]/).map(clean).filter(Boolean))];
  if(words.length>10||words.some(w=>w.length>24))throw Error('每个分类最多 10 个关键词，每个最多 24 字');
  if(items.some((c,i)=>i!==index&&c.words.some(w=>words.some(v=>w.toLowerCase()===v.toLowerCase()))))throw Error('有关键词已用于别的分类');
  items[fresh?items.length:index]={name,words};
  const next={...d,customCategories:items};
  const affected=old&&old.name!==name?rows.filter(r=>r.category===old.name).map(r=>({id:r.id,category:name})):[];
  return affected.length?revise(next,rows,affected):next;
 }
 function report(pairs){
  const all=new Map();
  for(const [r] of pairs){
   const n=Number.isFinite(r.net)?Math.round(r.net*100):0;
   if(!n)continue;
   const name=r.category||empty, item=all.get(name)||{name,inc:0,out:0,count:0};
   if(n<0)item.out-=n;else item.inc+=n;
   item.count++;all.set(name,item);
  }
  return [...all.values()].sort((a,b)=>b.out-a.out||b.inc-a.inc);
 }
 return {common,empty,names,exist,suggest,suggestOld,revise,manage,report};
})();
if(typeof module!=='undefined')module.exports=Categories;

