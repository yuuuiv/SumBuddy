'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// Exercise the same isolated reader that runs in the bank's WebView.
const src=fs.readFileSync(path.join(__dirname,'../app/src/main/java/app/zhangye/local/Disclosures.java'),'utf8');
const pieces=src.split('String READ=')[1].split('private static final String NEXT=')[0].match(/"(?:\\.|[^"\\])*"/g);
const script=pieces.map(JSON.parse).join('').replace('__REG__','Z0000000000000').replace('__CODE__','TEST01');
const read=Function('window','document','return '+script);
const win={},doc={body:{innerText:'产品登记编码：Z0000000000000，币种：美元'},
  querySelector:()=>true,querySelectorAll:()=>lines.map(row=>({cells:row.map(textContent=>({textContent}))}))};
const lines=[['份额代码','净值日期','份额净值'],['TEST02','2026-02-09','1.2222'],['TEST01','2026-02-09','1.1010'],
  ['TEST01','2026-02-06','1.1000'],['TEST02','2026-02-05','1.2020']];
assert.equal(read(win,doc),'12026-02-05~1.1010|0|2026-02-09;1.1000|0|2026-02-06');
assert.equal(read(win,doc),'');
lines.splice(1,4,['TEST02','2026-02-04','1.0950']);
assert.equal(read(win,doc),'12026-02-04~');
lines.push(['TEST01','2026-02-03','1.0900']);
doc.querySelector=()=>null;
assert.equal(read(win,doc),'02026-02-03~1.0900|0|2026-02-03');
doc.body.innerText='产品登记编码：Z0000000000000,币种：人民币';
assert.equal(read({},doc),'');
doc.body.innerText='产品登记编码：Z1000000000000,币种：美元';
assert.equal(read({},doc),'');
console.log('PASS: ICBC exact share class, duplicate page, empty page, currency and registration');
