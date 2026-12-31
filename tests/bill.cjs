'use strict';
const assert=require('node:assert/strict');
const root='../app/src/main/assets/',R=require(root+'recognize'),C=require(root+'categories');
const book={accounts:['支付宝余额','余额宝可用','余额宝攒着','花呗'].map(n=>({n,ccy:'CNY'}))};
const bill=method=>['账单详情 全部账单','示例闪购','-32.16','支付成功','支付时间 2026-03-02 12:30:00',
  '|付款方式 '+method+'>','商品说明 示例店外卖订单','支付奖励 领取3积分','推荐服务','点击领3元券',
  '账单分类 餐饮美食)'].join('\n');
for(const method of ['余额宝','余颜宝','余 顏 寶','余\u200b颜\n宝','余额宝(可用)','余额宝攒着','花呗','支付宝余额']){
 const text=bill(method),[r]=R.parse(text,book,true);
 const wallet=!['花呗','支付宝余额'].includes(method);
 assert.equal(r.account,wallet?(method.includes('攒着')?'余额宝攒着':'余额宝可用'):method);
 if(wallet)assert.equal(r.ccy,'CNY');
 assert.deepEqual([r.amount,r.date,r.type,C.suggest(book,r,text),r.memo],['32.16','2026-03-02','支出','餐饮','示例闪购 · 示例店外卖订单']);
}
const one=n=>({accounts:[{n,ccy:'CNY'}]});
assert.equal(R.parse(bill('余颜宝'),one('余额宝'),true)[0].account,'余额宝');
const [missing]=R.parse(bill('余颜宝'),one('余额宝攒着'),true);
assert.equal(missing.account,'');
assert.equal(missing.ccy,'CNY');
assert.match(missing.notice,/核对|请选择|请选/);
assert.throws(()=>R.parse(bill('余颜宝').replace('支付成功','支付失败'),book,true));
assert.equal(R.parse(bill('花呗').replace('示例店','余颜宝'),book,true)[0].account,'花呗');
console.log('PASS payment field, OCR noise, currency, wallet subaccounts, absent accounts and unrelated mentions');

const cards={accounts:['上海交通卡','示例卡','工资卡','卡（3003）','微信零钱','支付宝余额'].map(n=>({n,ccy:'CNY'})),
 localCards:[{account:'示例卡',number:'0'.repeat(12)+'1001'}]};
cards.accounts[2].cardNumber='0'.repeat(12)+'2002';
const scan=(text,m=cards)=>{
 const rows=R.parse(text,m,true);
 assert.equal(rows.length,1);
 return rows[0];
};
const tabs='交易记录\n消费记录 充值记录\n';
const ride=(n,t)=>'消费 − '+n+' 元\n交易成功 2026-03-02 '+t+'\n';
const last=ride('4.00','15:30:05'),old=ride('2.00','07:10:15'),zero=ride('0.00','15:32:01');
const ticket=scan(tabs+last+zero+old);
assert.deepEqual([ticket.type,ticket.amount,ticket.date,ticket.account,ticket.category,ticket.memo],
 ['支出','4.00','2026-03-02','上海交通卡','交通','上海公共交通卡 · 15:30:05']);
assert.deepEqual(scan(tabs+zero+last+old),ticket);
assert.deepEqual(scan(tabs+zero.replace('元','3t')+last+old),ticket);
assert.deepEqual(scan('[ '+tabs.replace(' ',' | ')+last),ticket);
assert.deepEqual(scan((tabs+last).replace('消费 −','一').replace('.', '·').split('').join(' ')),ticket);
assert.equal(scan(tabs+last,book).account,'');
assert.equal(scan(tabs+last.replace('03-02','02-30')+old).date,'');
assert.throws(()=>scan(tabs+zero));
assert.throws(()=>scan(tabs+'充值 +30.00元 交易成功 2026-03-02 12:01:23'));
assert.throws(()=>scan(tabs+last.replace('成功','失败')+old));
{
 const L=require(root+'ledger'),B=require(root+'localbook'),C=require(root+'corrections');
 const db=B.create([{name:'上海交通卡',b:80}]);
 const earlier=ride('4.00','09:11:56'),prior=last.replace('03-02','03-01');
 const shot=tabs+prior+earlier+zero+last+earlier;
 const choices=[];
 const [newest]=R.parse(shot,L.replay(db),true,choices);
 assert.deepEqual(choices.map(x=>x.date+' '+x.transitTime),
  ['2026-03-02 15:30:05','2026-03-02 09:11:56','2026-03-01 15:30:05']);
 assert.equal(newest.transitTime,'15:30:05');
 assert.throws(()=>L.preview(db,[newest,newest],'duplicate'),/重复/);
 const ledger=L.preview(db,[{...newest,memo:'上班'}],'one');
 db.batches.push(ledger.batch);
 const m=L.replay(JSON.parse(JSON.stringify(db)));
 const next=scan(shot,m);
 assert.equal(next.transitTime,'09:11:56');
 assert.throws(()=>L.preview(db,[newest],'again'),/重复/);
 assert.deepEqual(R.parse(tabs+last,m,true),[]);
 const second=L.preview(db,[next,choices[2]],'two');
 assert.deepEqual(second.warnings,[]);
 db.batches.push(second.batch);
 let after=L.replay(db);
 assert.deepEqual(R.parse(shot,after,true),[]);
 const id=after.history[1].id;
 assert.throws(()=>C.saveRow(db,after,id,{...C.makeDraft(db,after,id).input,memo:newest.memo}),/重复/);
 db.batches.pop();
 assert.equal(scan(shot,L.replay(db)).transitTime,next.transitTime);
 const historic={...newest,amount:4,memo:'上海交通卡 ｜ 15：30：05',transitTime:undefined};
 assert.equal(scan(shot,{...m,history:[historic]}).transitTime,next.transitTime);
 for(const change of [{type:'收入'},{account:'别的卡'},{amount:3},{date:'2026-03-01'},{memo:'乘车'}]){
   assert.equal(scan(shot,{...m,history:[{...historic,...change}]}).transitTime,newest.transitTime);
 }
 assert.ok(L.preview(db,[{...next,transitTime:'',memo:'未注明时间'}],'unknown').warnings.length);
 // The first pass returned only the rows in the ledger. The second pass
 // found the top fare and reconstructed the low-contrast timestamp.
 const boxes=[
   ['消费','交易成功','−4.00元','2026-03-02 19：08：03'],
   ['消费 -0.00元','交易成功','-0.00','2026-03-02 18:55:31'],
   ['消费 -4.00元','交易成功 2026-03-02 15:30:05','',''],
   ['消费 -4.00元','交易成功 2026-03-02 09:11:56','','20260302091156'],
   ['消费 -2.00元','交易失败','','2026-03-02 07:08:09']];
 const all=[];
 const found=R.parse(tabs+last+earlier,after,true,all,boxes);
 assert.equal(found[0].transitTime,'19:08:03');
 assert.deepEqual(all.map(x=>!!x.booked),[false,true,true]);
 const clash=[['消费 -4.00元','交易成功 2026-03-02 15:30:05','-1.00元','2026-03-02 15:35:05']];
 const unknown=R.parse(tabs+last,after,true,[],clash)[0];
 assert.equal(unknown.date,'');
 assert.equal(unknown.amount,'');
 assert.throws(()=>L.preview(db,[unknown],'unknown'));
 assert.equal(scan(tabs+last.replace('交易成功','')+old).transitTime,newest.transitTime);
 console.log('PASS latest unbooked ride, precise duplicate checks across history, preview, edits and undo');
}

const message=['动账通知 我要转账','2026/03/03 00:01','借记卡动账提醒','交易金额（人民币）',
 '支出 128.50','交易账号/卡号：尾号 1001','交易时间：2026年03月02日 23:59:11','交易类型：网上快捷支付',
 '动账类型：转出','交易金额：人民币 128.50','对方账户：财付通-示例超市Z100****123X','交易渠道：银企对接'].join('\n');
const detail=['收支详情','−21.32','余额：9,588.00','交易卡号 0000****2002','交易账户 1010****3003','交易户名 示例姓名',
 '交易时间 2026-03-01 23:16:20','业务摘要 消费','交易场所 支付宝-示例商店','交易金额 21.32','查看全部 分类 购物消费'].join('\n');
for(const [text,amount,date,account,memo] of [[message,'128.50','2026-03-02','示例卡','示例超市'],
  [detail,'21.32','2026-03-01','工资卡','示例商店']]){
 const r=scan(text);
 assert.deepEqual([r.amount,r.date,r.type,r.ccy,r.account,r.memo,C.suggest(cards,r,text)],
   [amount,date,'支出','CNY',account,memo,'购物']);
 assert.deepEqual(scan(text.split('').join(' ')),r);
 assert.equal(scan(text,book).account,'');
 assert.throws(()=>scan(text+'\n已撤销'));
 assert.throws(()=>scan(text+text));
}
assert.equal(scan(message.replace('128.50','123.00')).amount,'');
assert.equal(scan(detail.replace('−21.32','-27.32')).amount,'');
assert.equal(scan(detail.replaceAll('21.32','1 , 021 . 32')).amount,'1021.32');
assert.equal(scan(detail.replace('交易卡号','卡片')).account,'');
assert.equal(scan(detail.replace('2002','3003')).account,'卡（3003）');
assert.equal(scan(detail.replace('−21.32','').replace('交易金额 21.32','')).amount,'');
assert.equal(scan(message.replace('尾号 1001','尾号 2222')).account,'');
assert.equal(scan(message,{...cards,accounts:[...cards.accounts,{n:'卡1001',ccy:'CNY'}]}).account,'');
assert.equal(scan(message,{...cards,localCards:[{account:'示例卡',number:''}]}).account,'');
assert.equal(scan(detail,{...cards,localCards:[{account:'工资卡',number:''}]}).account,'');
assert.throws(()=>scan(message.replace('转出','转入')));
assert.throws(()=>scan(message.replace('网上快捷支付','跨行转账')));
console.log('PASS transit consumption, debit alerts and details, account collisions and amount checks');
