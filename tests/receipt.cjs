'use strict';
const assert=require('node:assert/strict'),root='../app/src/main/assets/',S=require(root+'sales'),B=require(root+'localbook'),L=require(root+'ledger'),Sub=require(root+'subscriptions'),R=require(root+'reconcile');
const date=L.day(),wx='微信零钱',ali='支付宝余额',id='1000000000000000511';
const raw=[[Object.assign([],{7:'状态',15:'交易编号'})],[Object.assign([],{6:'实收金额',13:'订单编号'})],[[.006,.016]],[[ali,'CNY',0],[wx,'CNY',0]]];
const db={v:1,asof:date,fxDate:date,rates:{CNY:1},accounts:[wx,ali].map(n=>({n,b:0,ccy:'CNY'})),cash:0,orders:[],friends:[],history:[],batches:[],sheet14:R.bind(L.copy(raw))};
function example(channel,product,net){
 return '交易成功\n评价完成，感谢使用闲鱼\n'+product+'\n预 估 到 手 ￥'+net+'\n订单编号 '+id.slice(0,9)+' '+id.slice(9)+' 复制\n交易快照\n'+channel+'交易号 1234567890123456789123\n9999\n收货地址 测试地址\n买家昵称 测试昵称\n发货时间 '+date+' 12:10:00\n成交时间 '+date+' 12:58:59';
}
for(const [ch,account,text,gross,qty,net] of [['微信',wx,'【测试商品】 ¥75.00',75,1,73.8],['支付宝',ali,'演示商品 ￥5.00\nx 4',20,4,19.88],['',ali,'演示商品 ￥5.00 ×4',20,4,19.88]]){
 const str=example(ch,text,net.toFixed(2)),o=S.receipt(str);
 assert(S.looksLike(str));assert.equal(S.parseOrders(str).length,1);
 assert.deepEqual([o.method,o.id,o.qty,o.amount,o.received,o.paidOn,o.title],[account,id,qty,gross,net,date,ch==='微信'?'测试商品':'演示商品']);
 assert(!JSON.stringify(o).match(/测试地址|测试昵称|123456789/));
 assert(!S.receipt(str.replace('交易成功','买家已付款')));
 assert(!S.receipt(str.replace('交易成功','退款中')));
 const form={...o,account},pending=B.addOrder(db,{...form,status:'待发货',shipped:''});
 for(const d of [db,pending]){
  const result=B.saleReceipt(d,form,'test-001'),m=L.replay(result.data);
  assert.equal(m.orders.length,0);assert.equal(m.history.length,1);assert.equal(m.cash,net);
  assert.equal(m.accounts.find(x=>x.n===account).b,net);
  assert.deepEqual(Sub.undo(result.data),d);assert.equal(result.data.orders[0].gross,gross);
  assert.throws(()=>B.saleReceipt(result.data,form,'test-002'));
  const p=R.plan(result.data,raw);assert.deepEqual(p.conflicts,[]);assert.equal(p.ops.length,2);
  assert.equal(p.ops[0].status,'已到账');assert.equal(p.ops[0].received,net);
  assert.equal(p.ops[1].id,'XY-'+id);assert.equal(p.ops[1].account,account);assert.equal(p.ops[1].amount,net);
 }
 assert.throws(()=>B.saleReceipt(pending,{...form,amount:gross+1},'test-003'));
}
console.log('PASS: completed sales, default/payment labels, net once, matching or backfill, reversal, conflicts, duplicate and paired sync');
