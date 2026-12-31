'use strict';
const Reader=(()=>{
const L=typeof module==='undefined'?Ledger:require('./ledger.js');
const aliases=[
 ['兴业信用卡美元',/兴业(?:银行)?(?:信用卡|卡)?/i],['中行人民币',/中国银行(?:储蓄卡|借记卡)?|中行(?:卡|储蓄卡)?/],
 ['工行人民币',/工商银行|工行/],['建行人民币',/建设银行|建行/],['余额宝攒着',/余额宝.{0,3}攒着/],
 ['余额宝可用',/余额宝/],['花呗',/花呗/],['美团月付',/美团月付/],['微信零钱',/微信(?:余额|零钱)?|零钱(?!通)/],
 ['零钱通',/零钱通/],['支付宝余额',/支付宝(?:余额)?|支付寶/],['钱包日元',/(?:日元|日币|日圆)现金/],
 ['钱包人民币',/人民币现金|现金钱包|现金/],['上海交通卡',/上海(?:公共)?交通卡/],['ICOCA',/icoca/i],['QQ 钱包',/qq\s*钱包/i],
 ['现金',/现金/]
];
function account(s,m){
 const ns=m.accounts.map(a=>a.n).sort((a,b)=>b.length-a.length);
 const found=ns.find(a=>a.length>1&&s.includes(a));if(found)return found;
 const hit=aliases.find(([n,re])=>re.test(s)&&ns.includes(n));return hit?hit[0]:'';
}
const num='(\\d{1,9}(?:\\.\\d{1,2})?)(?![\\d.])';
// Prefer the bill's payment field over account names in an offer or description.
function walletPayment(text,m){
 const compact=s=>s.normalize('NFKC').replace(/[\s\u200b-\u200f\u202a-\u202e\u2060\ufeff|丨:·<>›》「」()（）\-]/g,'');
 const block=compact(text);
 const field=block.split(/付款方[式试]|支付方[式试]|扣款方式|支付渠道/);
 if(field.length!==2)return null;
 const method=field[1].split(/商[品晶]说[明朋]|支付奖励|服务详情|交易详情|推荐服务|账单分类|交易单号|商家订单号|订单号|支付时间|付款时间|收款方|商户全称|交易对方|优惠信息/)[0];
 const match=method.match(/^(?:支付宝)?[余餘][额額颌領领颧颔頜頷颜顏頟][宝寶寳室]/);
 if(!match)return null;
 if(/组合|银行卡|储蓄卡|信用卡|花呗|零钱|银行/.test(method)||/组合付款|组合支付/.test(block))return null;
 const saved=/攒着|攢著/.test(method);
 const clean=method.slice(match[0].length);
 const names=m.accounts.filter(a=>a.ccy==='CNY'&&!a.debt).map(a=>[a.n,compact(a.n).replace(/^支付宝/,'')]);
 const find=pattern=>{
   const hits=names.filter(([,n])=>pattern.test(n));
   return hits.length===1?hits[0][0]:'';
 };
 const name=saved?find(/^余额宝攒着$/):find(/^余额宝可用$/)||find(/^余额宝$/);
 const certain=/^(?:可用|攒着|攢著)?[〉»→、.]*$/.test(clean);
 return {name:certain?name:'',label:saved?'余额宝攒着':'余额宝',certain};
}
// Only read the time beside the transaction, never a notification or status bar.
function stamp(value){
 const match=value.match(/^:?(20\d\d)[年./一-](\d{1,2})[月./一-](\d{1,2})日?([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?!\d)/);
 if(!match)return null;
 const [,y,m,d,h,min,sec]=match,date=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
 if(!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return null;
 return {date,time:h+':'+min+':'+sec};
}
function transitBills(s,m,pairs){
 const named=/上海(?:公共)?交通卡/.test(s),tabs=/消费记录[丨|]?充值记录/.test(s);
 const layout=tabs&&/交易记录|消费[-一]\d+\.\d\d元交易成功/.test(s);
 if(!pairs&&!named&&(!layout||/一卡通|交通卡|公交卡/.test(s)))return null;
 if(!pairs&&!tabs&&!/消费记录|消费[-一]/.test(s))return null;
 const list=s.split(/充值记录|消费记录/).pop();
 if(/^(?:充值|\+)/.test(list))throw Error('这是充值记录，请选择消费记录或按转账填写');
 const incomplete=/交易失败|交易关闭|已取消|已撤销|退款|处理中/;
 if(incomplete.test(list.split('交易成功')[0]))throw Error('请只截取已成功的交通卡消费');
 const cards=m.accounts.filter(a=>/^上海(?:公共)?交通卡$/.test(a.n)&&a.ccy==='CNY'&&!a.debt);
 const account=cards.length===1?cards[0].n:'';
 const recorded=new Set((m.history||[]).filter(x=>x.account===account).map(L.rideKey).filter(Boolean));
 const rides=[],seen=new Set();
 const digits=v=>String(v||'').normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]/g,'')
   .replace(/[−﹣–—一]/g,'-').replace(/[Oo〇]/g,'0').replace(/[Il丨]/g,'1').replace(/[·。,](?=\d)/g,'.');
 const fare=v=>digits(v).match(/(?:消费|^|-)[:\-]?¥?(\d{1,5}\.\d\d)(?:元|[^\d]{1,2})?$/)?.[1];
 const moment=v=>{
   const text=digits(v).replace(/^.*?(?=20\d\d)/,'').replace(/(?<=\d)[;；](?=\d)/g,':');
   return stamp(text)||stamp(text.replace(/^(\d{4})[-./]?(\d\d)[-./]?(\d\d)(\d\d)[:.]?(\d\d)[:.]?(\d\d)(?!\d)/,'$1-$2-$3$4:$5:$6'));
 };
 // Keep fare and timestamp in the same visual row. If both passes read
 // different valid numbers, require a human check rather than choosing one.
 function add(row,amount,when,time,notice=''){
   if(amount&&+amount===0)return;
   notice=[notice,!account&&'请选择对应的交通卡账户',!amount&&'请补充扣款金额',!when&&'请核对交易日期和时间'].filter(Boolean).join('。');
   const ride={type:'支出',date:when?.date||'',amount,account,ccy:'CNY',category:'交通',transitTime:time||'',
     memo:'上海公共交通卡'+(time?' · '+time:''),notice};
   const key=L.rideKey(ride);
   const line=when&&amount?ride.date+'|'+time+'|'+Number(amount):'incomplete-'+row;
   if(seen.has(line))return;
   seen.add(line);
   if(recorded.has(key))ride.booked=true;
   rides.push(ride);
 }
 if(pairs?.length){
   pairs.forEach(([top,bottom,cost,clock],i)=>{
     if(incomplete.test(top+bottom)||/充值|[+＋]/.test(top+cost))return;
     const a=fare(top),b=fare(cost),x=moment(bottom),y=moment(clock);
     const amount=a&&b&&+a!==+b?'':a||b||'';
     const when=x&&y&&(x.date!==y.date||x.time!==y.time)?null:x||y;
     add(i,amount,when,when?.time,!/交易成功/.test((top+bottom).replace(/\s/g,''))?'请核对交易是否成功':'');
   });
 }else{
   // Older Android OCR may drop a label or join adjacent lines. Split
   // on the expense heading when available, otherwise use the status.
   const parts=list.split('交易成功');
   const blocks=list.split('消费').slice(1);
   const rows=blocks.length>=parts.length-1&&blocks.length?blocks.map(b=>{
     const fields=b.split(/交易成功|(?=20\d\d[-年./一]\d{1,2}[-月./一])/);
     return ['消费'+fields[0],fields.slice(1).join(''),!b.includes('交易成功')];
   }):parts.slice(0,-1).map((v,i)=>[v.split(incomplete).pop(),parts[i+1],false]);
   rows.forEach(([cost,clock,uncertain],i)=>{
     if(incomplete.test(cost)||uncertain&&!clock)return;
     const amount=fare(cost);
     if(!amount&&/(?:消费|[-一])0\.00.{1,2}$/.test(cost))return;
     if(!amount&&!clock)return;
     const when=moment(clock),time=when?.time||clock.match(/^[^元消费]{0,14}?((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)/)?.[1];
     add(i,amount||'',when,time,uncertain?'请核对交易是否成功':'');
   });
 }
 if(!rides.length)throw Error('没有识别到成功的非零交通卡消费');
 // Keep unreadable dates at their original positions for correction.
 const stampOf=r=>r.date+r.transitTime;
 const dated=rides.filter(r=>r.date).sort((a,b)=>stampOf(b).localeCompare(stampOf(a)));
 let n=0;
 return rides.map(r=>r.date?dated[n++]:r);
}
function cardNumber(m,a){
 const saved=m.localCards?.find(x=>x.account===a.n);
 const digits=String(saved?saved.number:(a.cardNumber||'')).replace(/[\s-]/g,'');
 return /^\d{12,19}$/.test(digits)?digits:'';
}
function cardAccount(m,tail,ccy){
 if(!tail)return '';
 const matches=m.accounts.filter(a=>{
   if(a.debt||a.ccy!==ccy||a.k==='定期存款')return false;
   const digits=cardNumber(m,a);
   if(digits)return digits.endsWith(tail);
   return a.n.match(/(?:尾号|卡|银行|行|[（(·\s])\s*(\d{4})[)）]?$/)?.[1]===tail;
 });
 return matches.length===1?matches[0].n:'';
}
function debitBill(s,m){
 const alert=/借记卡动账提醒|交易账号\/?卡号/.test(s);
 const detail=/交易卡号/.test(s)?/收支详情|业务摘要|交易场所/.test(s):
   /收支详情/.test(s)&&/业务摘要/.test(s)&&/交易场所/.test(s);
 if(!alert&&!detail)return null;
 if(s.split('交易时间').length>2||s.split('借记卡动账提醒').length>2)
   throw Error('识别到多笔银行交易，请只截取一笔消费');
 if(/失败|交易关闭|已撤销|已取消|退款|退货|冲正|待支付|待付款|未付款|待到账|处理中|动账类型:?转入|交易金额.{0,10}收入|收支详情\+/.test(s))
   throw Error('请核对交易状态，选择一笔已完成的借记卡消费');
 if(!/业务摘要:?消费|交易类型:?(?:网上|网络|线下|银联|POS|快捷)*(?:支付|消费)|快捷支付/.test(s))
   throw Error('未能确认是借记卡消费，请核对交易类型');
 const when=stamp(s.split('交易时间')[1]||'');
 const digits=s.match(/交易(?:账号\/?)?卡号:?(?:尾号|尾数)?([\d*·•xX-]{4,26})/)?.[1];
 const tail=digits?.match(/(\d{4})$/)?.[1];
 // The transaction account and payment channel don't identify the card.
 const fields=s.split('交易金额').slice(1).map(v=>v.split(/余额|交易|对方|查看|可用/)[0].slice(0,36));
 const currency=fields.join(' ');
 const ccy=/美元|USD/i.test(currency)?'USD':/日元|日币|JPY/i.test(currency)?'JPY':/港币|港元|HKD/i.test(currency)?'HKD':/韩元|KRW/i.test(currency)?'KRW':'CNY';
 const account=cardAccount(m,tail,ccy);
 const warnings=[];
 if(!account)warnings.push(tail?'尾号 '+tail+' 未匹配到唯一账户，请选择扣款银行卡':'未识别到卡号，请选择扣款银行卡');
 if(!when)warnings.push('请补充交易日期');
 const amounts=[];
 const headline=s.match(/收支详情[-一]¥?(\d{1,10}\.\d\d)余额/)?.[1];
 if(headline)amounts.push(headline);
 for(const field of fields){
   const amount=field.match(/^:?\(?(?:人民币|美元|日元|日币|港币|港元|韩元|[A-Z]{3})?\)?(?:支出)?[-一¥$]?(\d{1,10}\.\d\d)(?!\d)/i)?.[1];
   if(amount||/\d/.test(field))amounts.push(amount||'');
 }
 const amount=new Set(amounts).size===1&&+amounts[0]>0?amounts[0]:'';
 if(!amount)warnings.push(amounts.length>1?'两处交易金额不一致，请核对后填写':'请核对并填写交易金额');
 const merchant=(s.split(/交易场所|对方账户/)[1]||'').split(/交易渠道|交易金额|查看|交易时间|业务摘要|详情设置|余额|交易类型|交易卡号|交易账户|交易户名|订单号/)[0];
 const memo=merchant.replace(/^:?(?:(?:财付通|微信支付|支付宝)[一-])?/,'')
   .replace(/[A-Za-z]\d{3}[*\dA-Za-z]{4,}$/,'').replace(/[\d*]{4,}.*$/,'').slice(0,64);
 return {type:'支出',date:when?.date||'',amount,account,ccy,memo,notice:warnings.join('。')};
}
function parse(text,m,fromImage=false,rideChoices=null,ridePairs=null){
 let s=String(text).normalize('NFKC').replace(/\r/g,'').replace(/[−﹣–—]/g,'-').replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,'').trim();
 if(!s)throw Error('请输入一句话，或选择一张账单');
 if(fromImage){
   s=s.replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g,'').replace(/余\s*[额額颌領领颧颔颜顏]\s*[宝寶]/g,'余额宝').replace(/中國/g,'中国').replace(/銀行/g,'银行').replace(/儲蓄/g,'储蓄').replace(/支付寶/g,'支付宝').replace(/付\s*款\s*方\s*式/g,'付款方式').replace(/花唄/g,'花呗').replace(/支\s*付\s*成\s*功/g,'支付成功');
 }
 if(s.length>22000)throw Error('内容太长，请分几次录入');
 if(!fromImage&&/^[\[{]/.test(s)){
   let v;try{v=JSON.parse(s)}catch{throw Error('草稿格式不完整，请重新复制')}
   let a=Array.isArray(v)?v:v.rows||[v];
   if(!Array.isArray(a)||!a.length||a.length>12||!a.every(p=>p&&typeof p==='object'))throw Error('一次可导入 1 到 12 条草稿');
   if(v.format==='zhangye.changes.v1'||a.some(p=>(p.type&&!L.types.includes(p.type))||(!p.type&&p.amount==null)||Object.values(p).some(x=>!['string','number'].includes(typeof x))))throw Error('只支持纯文本与金额组成的记账草稿，不能回导流水');
   return a.map(x=>({date:x.date||L.day(),type:x.type||'支出',account:x.account||'',amount:x.amount??'',category:x.category||'',target:x.target||'',memo:x.memo||'',split:x.split||'',order:x.order||''}));
 }
 if(fromImage){
   const block=s.replace(/\s/g,'');
   const compact=block.replace(/帐/g,'账').replace(/(?<=\d)[·。](?=\d)/g,'.').replace(/(?<=\d),(?=\d{3}\.)/g,'');
   const draft=debitBill(compact,m);
   if(draft)return [draft];
   const rides=transitBills(compact,m,ridePairs);
   if(rides){
     if(rideChoices)rideChoices.push(...rides);
     const latest=rides.find(x=>!x.booked);
     return latest?[latest]:[];
   }
   if(/余额宝/.test(block)&&/昨日收益|收益日期/.test(block)&&/我的攒着|我的可用/.test(block)){
     const total=block.match(/昨日收益\+?(\d{1,8}\.\d\d)(?!\d)/);
     const date=block.match(/收益日期(\d\d)[-.月](\d\d)/);
     const parts=['可用','攒着'].map(label=>({account:'余额宝'+label,amt:block.match(new RegExp('我的'+label+'\\+?(\\d{1,8}\\.\\d\\d)(?!\\d)'))?.[1]}));
     if(!date||!total||parts.some(p=>!p.amt)||L.round(+parts[0].amt + +parts[1].amt)!==+total[1]||+total[1]<=0)throw Error('请核对余额宝收益明细，合计或分项未识别完整');
     const stamp=date[1]+'-'+date[2];
     const md=L.day(-1).slice(5)===stamp?L.day(-1):stamp;
     return parts.filter(p=>+p.amt>0).map(p=>({date:L.day(),type:'利息',category:'理财',amount:p.amt,account:p.account,memo:'余额宝收益（收益日 '+md+'）',notice:'按通知日预填，请核对实际到账日期。收益日 '+md+'，不另记卡账单提醒。'}));
   }
 }
 const warnings=[];
 const dateMatch=s.match(/(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})日?/);
 const date=dateMatch?dateMatch[1]+'-'+dateMatch[2].padStart(2,'0')+'-'+dateMatch[3].padStart(2,'0'):L.day(s.includes('前天')?-2:s.includes('昨天')||s.includes('昨日')?-1:0);
 s=s.replace(/(\d)\s*\.\s*(\d\d)\b/g,'$1.$2').replace(/(\d)\s*\n\s*([.]\d\d)/g,'$1$2');
 let plain=s.replace(/20\d\d[年./-]\d{1,2}[月./-]\d{1,2}日?/g,' ').replace(/\d\d?:\d\d(:\d\d)?/g,' ').replace(/[（(]\d{4}[)）]|尾号\s*\d{4}/g,' ').replace(/\d+月|\d+张|\d+件/g,' ');
 const parts=plain.split(/付款方式|支付方式|扣款方式/);
 const payment=parts.length>1?parts[1].split(/交易详情|账单分类|商品说明|支付奖励/)[0]:plain;
 let acc=account(payment,m)||account(plain,m),target='',order='',split='';
 let type=/闲鱼|咸鱼/.test(s)&&/到账|到帐|实收|收款/.test(s)?'闲鱼到账':/退[款回]|退货|退钱/.test(s)?'退款':/利息|收益发放|余额宝收益/.test(s)?'利息':/手续费/.test(s)&&!/支付成功/.test(s)?'手续费':/还我|还给我|归还给我/.test(s)?'往来收款':/我还给|我还了|我还(?!款)/.test(s)?'往来付款':/还款/.test(s)?'还款':/转到|转至|转给自己|转入.*(?:银行|余额宝|定存)/.test(s)?'转账':/收到|到账|已收款|收入|转给我|收款成功|转账给你|存入/.test(s)?'收入':'支出';
 if(/交易关闭|支付失败|已取消|未付款|待支付|待解冻|退款中|待到账|处理中|已撤销/.test(s))throw Error('检测到关闭、待处理或失败的交易。请改用单笔成功凭证');
 if(/搜索交易记录|全部账单.*支出.*收入|月账单|共\s*\d+\s*笔/s.test(s)&&!/(自动扣款成功|支付成功|交易成功)/.test(s))throw Error('检测到账单列表，请选择单笔交易的详情截图');
 if(type==='转账'||type==='还款'){
   const pair=plain.split(/转到|转至|转给自己|转入|还款/);acc=account(pair[0],m);target=account(pair[1]||'',m);
 }
 const matches=[...plain.matchAll(new RegExp('(?:^|[，,。;、和\\s])([\\u4e00-\\u9fffA-Za-z0-9_]{1,12}?)(?:要给我|该给我|给我|应付|分摊|承担|出|=)\\s*[¥￥]?'+num,'g'))].filter(a=>!['我','爸','爸爸','我爸','父亲','妈妈','我妈','支','转','微信支','花呗支'].includes(a[1])&&!a[1].endsWith('支'));
 let candidates=matches.filter(x=>!x[1].includes('转')&&!x[1].includes('收')&&!x[1].includes('支付'));
 if(candidates.length&&(/我付|我垫|我出|分摊|剩下|实付|一共|总[计共]/.test(s)||candidates.length>1)&&!fromImage){
   type='指定分摊';split=candidates.map(a=>a[1]+'='+a[2]).join('、');
 }else if(/AA|平摊|均分|垫付/i.test(s)&&!fromImage){
   type=s.includes('垫付')?'垫付':'AA';
   let names=s.match(/(?:和|跟|帮|给)\s*([\u4e00-\u9fffA-Za-z0-9_、,，和 ]{1,60}?)\s*(?:一起|平摊|均分|AA|垫付)/i)||s.match(/(?:AA|均分|平摊|垫付)[:\s]*([A-Za-z\u4e00-\u9fff_、,，和 ]+)/i);
   if(names)split=names[1].replace(/[和,，]/g,'、').replace(/、+$/,'').trim();
 }
 let memo=L.name(s).slice(0,120);
 const merchant=plain.split(/\n/).map(x=>x.trim()).find(l=>l.length>=2&&l.length<32&&/店$|商行|有限公司|超市|商户名称/.test(l));
 if(fromImage)memo=merchant||plain.match(/(?:商品说明|收款方|商户全称|交易对方)[:\s]*([^\n]{1,42})/)?.[1]||'';
 const priority=[new RegExp('(?:^|\\n|\\s)[+-]\\s*[¥￥$]?\\s*'+num,'m'),new RegExp('(?:实付(?:金额)?|实际付款|实际支付|交易金额|扣款金额|实收|付款金额|支付金额|到账金额|我付了?|支出|消费了?|花了?|收到|还我|还给我|转出|总共|一共|收入|花费|付了?|还款)\\s*[:为]?\\s*[¥￥$]?\\s*'+num),new RegExp('[¥￥$]\\s*'+num),new RegExp(num+'\\s*(?:元|块|美元|美金|日元|港币|人民币|韩元|USD|CNY|JPY|KRW|HKD)','i'),/(\d{1,8}\.\d\d)(?!\d)/,/(?:^|[^\d])(\d{1,7})(?!\d)/];
 let value='';for(const re of (fromImage?priority.slice(0,5):priority)){const a=plain.match(re);if(a){value=a[1];break}}
 if(!fromImage&&/[\r\n]/.test(s))throw Error('请逐笔说明，或粘贴包含 rows 的多笔草稿');
 if(!fromImage&&/[，,。；;]\s*(?:我用|再用|用)?(?:微信|支付宝|花呗|兴业|中行|中国银行|余额宝).{0,10}(?:支出|付了|消费|收到|收入|花了)/.test(s))throw Error('检测到多笔交易，请分开输入或在核对页加一笔');
 const row=()=>({date,account:acc,amount:value,type,target,split,memo,order});
 if(/组合支付|组合付款/.test(s)||(/余额宝/.test(payment)&&/(?:中[国]?银行|储蓄卡|花呗)/.test(payment))){
   const pairs=[...payment.matchAll(/(余额宝(?:可用|攒着)?|中国银行(?:储蓄卡|借记卡)?|中行|花呗|支付宝余额|微信零钱|工商银行)(?:\s*\(\s*\d{4}\s*\))?[^\d]{0,6}(\d{1,8}\.\d{2})/g)];
   if(pairs.length>=2&&L.round(pairs.reduce((n,x)=>n+Number(x[2]),0))===Number(value)){
      return pairs.map(a=>({...row(),amount:a[2],account:account(a[1],m),memo:(merchant||'组合支付')+' · 实付合计 '+value,notice:'组合支付已按扣款拆分，请核对每个账户'}));
   } else throw Error('组合支付的分项与总额未核平，请按每个扣款账户逐笔填写');
 }
 if(type==='闲鱼到账'){
   const ids=plain.match(/\d{6,19}/g)||[];
   const byId=m.orders.filter(o=>ids.some(p=>o.id.endsWith(p)));
   const opts=byId.length?byId:m.orders.filter(o=>plain.includes(o.title)||o.net===+value||o.gross===+value);
   if(opts.length===1){const o=opts[0];order=o.id;acc=/微信/.test(s)?'微信零钱':o.account;value=/(实收|实际到账)/.test(s)&&+value>0&&!ids.includes(value)?value:o.tier==='无忧卖'?'':o.net;memo=o.title}
   else {value='';warnings.push('请核对订单，净额会随选择填入')}
 }else if(type.startsWith('往来')){
   const fs=m.friends.filter(x=>s.includes(x.person)&&(x.remain>0)===(type==='往来收款'));
   const one=fs.filter(x=>s.includes(x.title)||Math.abs(x.remain)===+value);
   const f=one.length===1?one[0]:fs.length===1?fs[0]:null;
   if(f){target=f.id;value=value||Math.abs(f.remain)}
   else {warnings.push('请选具体的往来项目')}
 }
 if(fromImage&&!/成功|已到账|已入账|已收款|完成/.test(s))warnings.push('未识别到付款成功提示，请核对凭证');
 if(/(?<![\d.])\d+(\.\d+)?\s*[+\-*/]\s*\d+/.test(plain)&&!fromImage){value='';warnings.push('检测到算式，请填写实际结算额')}
 let currency=/美元|美金|USD/i.test(s)?'USD':/日元|日币|JPY/i.test(s)?'JPY':/港币|港元|HKD/i.test(s)?'HKD':/韩元|KRW/i.test(s)?'KRW':'';
 const wallet=fromImage&&type==='支出'&&walletPayment(s,m);
 if(wallet&&!currency){
   currency='CNY';
   acc=wallet.name;
   if(!acc)warnings.push(wallet.certain?'付款方式为'+wallet.label+'，请选对应的人民币账户':'请核对余额宝扣款账户');
 }
 if(fromImage&&type==='支出'&&/支付成功/.test(s)){
   const shop=s.match(/(?:^|\n)\s*([^\n]{2,30}?)\s*\n\s*-\s*¥?\s*\d+(?:\.\d{1,2})?\s*\n\s*支付成功/);
   const desc=s.match(/商品说明[:\s]*([^\n]{1,90})/)?.[1]?.trim();
   if(shop&&desc&&!/账单详情|全部账单|支付时间|\d{6}/.test(shop[1]))
     memo=desc.includes(shop[1])?desc:shop[1]+' · '+desc;
 }
 if(currency&&acc&&m.accounts.find(a=>a.n===acc)?.ccy!==currency){acc='';warnings.push('币种与账户不一致，请选择实际扣款账户')}
 if(type==='指定分摊'&&memo.length>40)memo='指定分摊 · '+date.slice(5);
 return [{...row(),...(currency&&type!=='闲鱼到账'?{ccy:currency}:{}),notice:warnings.join('。')}];
}
return {parse,account,cardNumber};
})();
if(typeof module!=='undefined')module.exports=Reader;

