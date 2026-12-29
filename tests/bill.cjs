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
