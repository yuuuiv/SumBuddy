'use strict';
const assert=require('node:assert/strict'),root='../app/src/main/assets/',S=require(root+'sales'),B=require(root+'localbook'),L=require(root+'ledger'),Sub=require(root+'subscriptions'),R=require(root+'reconcile');
const date=L.day(),wx='微信零钱',ali='支付宝余额',id='1000000000000000511';
const raw=[[Object.assign([],{7:'状态',15:'交易编号'})],[Object.assign([],{6:'实收金额',13:'订单编号'})],[[.006,.016]],[[ali,'CNY',0],[wx,'CNY',0]]];
const db={v:1,asof:date,fxDate:date,rates:{CNY:1},accounts:[wx,ali].map(n=>({n,b:0,ccy:'CNY'})),cash:0,orders:[],friends:[],history:[],batches:[],sheet14:R.bind(L.copy(raw))};
function example(channel,product,net){
 return '交易成功\n评价完成，感谢使用闲鱼\n'+product+'\n预 估 到 手 ￥'+net+'\n订单编号 '+id.slice(0,9)+' '+id.slice(9)+' 复制\n交易快照\n'+channel+'交易号 1234567890123456789123\n9999\n收货地址 测试地址\n买家昵称 测试昵称\n发货时间 '+date+' 12:10:00\n成交时间 '+date+' 12:58:59';
}
for(const [ch,account,text,gross,qty,net] of [['微信',wx,'【测试商品】 ¥75.00',75,1,73.8],['支付宝',ali,'演示商品 ￥5.00\nx 4',20,4,19.88],['',ali,'演示商品 ￥5.00 ×4',20,4,19.88]]){
 const str=example(ch,text,net.toFixed(2)),o=S.receipt(str),expected=gross===20?19.68:net;
 assert(S.looksLike(str));assert.equal(S.parseOrders(str).length,1);
 assert.deepEqual([o.method,o.id,o.qty,o.amount,o.received,o.paidOn,o.title],[account,id,qty,gross,expected,date,ch==='微信'?'测试商品':'演示商品']);
 assert(!JSON.stringify(o).match(/测试地址|测试昵称|123456789/));
 assert(!S.receipt(str.replace('交易成功','买家已付款')));
 assert(!S.receipt(str.replace('交易成功','退款中')));
 const form={...o,account},pending=B.addOrder(db,{...form,status:'待发货',shipped:''});
 for(const d of [db,pending]){
  const result=B.saleReceipt(d,form,'test-001'),m=L.replay(result.data);
  assert.equal(m.orders.length,0);assert.equal(m.history.length,1);assert.equal(m.cash,expected);
  assert.equal(m.accounts.find(x=>x.n===account).b,expected);
  assert.deepEqual(Sub.undo(result.data),d);assert.equal(result.data.orders[0].gross,gross);
  assert.throws(()=>B.saleReceipt(result.data,form,'test-002'));
  const p=R.plan(result.data,raw);assert.deepEqual(p.conflicts,[]);assert.equal(p.ops.length,2);
  assert.equal(p.ops[0].status,'已到账');assert.equal(p.ops[0].received,expected);
  assert.equal(p.ops[1].id,'XY-'+id);assert.equal(p.ops[1].account,account);assert.equal(p.ops[1].amount,expected);
 }
 assert.throws(()=>B.saleReceipt(pending,{...form,amount:gross+1},'test-003'));
}
// The seller's order can change layout after a review. Replay both layouts
// with the same synthetic ID, including wrapped metadata and masked accounts.
const head='22:22\n交易成功\n发货凭证 查看详情\nhttps://example.test/item/123\n演示商品 ￥20.00\nx 2\n';
const tail='\n订单编号 ∧ '+id+' 复制\n交易快照\n支付宝交易号 123456789012345678901234 复制\n1111\n买家昵称 测试\n下单时间 '+date+' 11:00:00\n付款时间 '+date+' 11:01:30\n发货时间 '+date+' 11:02:32';
const estimate=head+'预估到手 ￥39.76'+tail+'\n成交时间 '+date+' 11:04:30';
const arrived=head+'成交价 (已到达您的支付宝100****11) ￥40.00'+tail;
for(const text of [arrived,estimate,arrived.replace('交易成功','').replace('已到达您的支付宝','已 到 达 您 的 支 付 宝'),arrived.replace('￥40.00','\n￥40 . 00')]){
  assert(S.looksLike(text));
  const [o]=S.parseOrders(text);
  assert.deepEqual([o.status,o.title,o.id,o.qty,o.unit,o.amount,o.received,o.method],['已到账','演示商品',id,2,20,40,39.36,ali]);
  assert(!JSON.stringify(o).match(/100\*|测试|123456789|example\.test/));
  assert.equal(o.receivedSource,'fee');
  assert.equal(o.paidOn,text===estimate?date:'');
}
assert.equal(S.receipt(estimate).completed,date+'T11:04:30');
for(const t of [estimate,arrived,arrived.replace(/[()]/g,'')]){
  const pale=S.receipt(t.replace('x 2','').replaceAll('.','·'));
  assert.deepEqual([pale.status,pale.unit,pale.qty,pale.amount,pale.received],['已到账',20,2,40,39.36]);
  assert.match(pale.reminder,/推算/);
}
for(const row of ['订单编号 待核对 复制','']){
  const o=S.receipt(arrived.replace('订单编号 ∧ '+id+' 复制',row));
  assert.deepEqual([o.id,o.status,o.amount,o.received],['','已到账',40,39.36]);
  assert.throws(()=>B.saleReceipt(db,{...o,account:ali,paidOn:date},'missing-id'),/19 位/);
}
const inconsistent=S.receipt(estimate.replace('39.76','59.76'));
assert.deepEqual([inconsistent.received,inconsistent.receivedSource],['','missing']);
const actual=S.receipt(arrived.replace('￥40.00','￥40.00\n预估到手 ￥39.76\n实际到账 ￥39.81'));
assert.deepEqual([actual.amount,actual.received,actual.receivedSource],[40,39.81,'actual']);
const conflict=S.receipt(estimate.replace('￥39.76','￥39.76\n预估到手 ￥9.00'));
assert.deepEqual([conflict.received,conflict.receivedSource],['','missing']);
assert.equal(S.receipt(arrived.replace('￥40.00','')).received,'');
assert.equal(S.receipt(arrived.replace('￥40.00','￥40.00\n无忧卖')).received,'');
assert.equal(S.receipt(estimate).baseEstimate,39.76);
assert.equal(S.receipt(estimate).tier,'鱼小铺');
assert.equal(S.receipt(estimate.replace('交易成功','交易成功 普通订单')).received,39.76);
assert.equal(S.receipt(estimate.replace('交易成功','交易成功 无忧卖')).received,'');
assert.equal(S.receipt(estimate.replace('交易成功','交易成功 无忧卖').replace('预估到手 ￥39.76','实际到账 ￥38.75')).received,38.75);
assert.equal(S.receipt(estimate.replace('预估到手 ￥39.76','实际到账 ￥39.76')).received,39.76);
assert.equal(S.receipt(arrived.replace('支付宝交易号','微信交易号')).method,'');
assert.equal(S.receipt(arrived.replace(id,id.slice(1))).id,'');
for(const state of ['买家已付款','待发货','等待买家确认收货','交易关闭','退款成功','待到账','资金冻结','退款中','已取消订单']){
  assert(!S.receipt(arrived.replace('交易成功',state)));
}
assert(!S.receipt(estimate.replace('交易成功','').split('成交时间')[0]));
assert(!S.receipt(arrived.replace('发货凭证','联系卖家').replace('买家昵称','卖家昵称')));
assert(!S.receipt(arrived+'\n'+estimate));
assert(!S.receipt('交易成功\n成交价 ￥40.00\n订单编号 '+id+' 复制'));
const pending=arrived.replace('交易成功','已发货，待买家确认收货').replace('已到达您的支付宝','在支付宝担保账户中');
assert.equal(S.parseOrders(pending)[0].status,'已发货');
for(const [first,again] of [[estimate,arrived],[arrived,estimate]]){
  const completed=B.saleReceipt(db,{...S.receipt(first),paidOn:date,account:ali},'paired').data;
  assert.throws(()=>B.saleReceipt(completed,{...S.receipt(again),paidOn:date,account:ali},'twice'),/已经到账/);
  assert.equal(L.replay(completed).cash,39.36);
}
console.log('PASS: completed sales, gross vs net, seller safeguards, duplicate review layouts, matching, backfill, reversal and paired sync');
