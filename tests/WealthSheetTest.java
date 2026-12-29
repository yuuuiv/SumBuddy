package app.zhangye.local;
import org.json.*;
import java.net.URLDecoder;

final class WealthSheetTest {
    static void ok(boolean x){if(!x)throw new AssertionError();}
    static JSONObject row(Object... items)throws Exception{
        JSONArray cells=new JSONArray();
        for(Object item:items)cells.put(new JSONObject().put("effectiveValue",new JSONObject()
            .put(item instanceof String?"stringValue":"numberValue",item)));
        return new JSONObject().put("values",cells);
    }
    static JSONObject block(int index,JSONObject... rows)throws Exception{
        JSONArray data=new JSONArray();
        for(JSONObject row:rows)data.put(row);
        return new JSONObject().put("startColumn",index).put("rowData",data);
    }
    static JSONObject tab(String title,JSONObject... blocks)throws Exception{
        JSONArray data=new JSONArray();
        for(JSONObject block:blocks)data.put(block);
        return new JSONObject().put("properties",new JSONObject().put("title",title)).put("data",data);
    }
    public static void main(String[] args)throws Exception{
        JSONObject names=block(0,row("记账账户"),row("不应返回","","活期及余额","","USD",500),
            row("定存","","定期存款","","USD",100),row("无余额","","定期存款","","CNY",0));
        JSONObject dates=block(11,row("到期日","来源及备注"),row(43560,"不应返回"),
            row(46388,"1/1 开立，12 个月，年利率 2%。预计利息 2.00 美元。其他备注不应返回"));
        JSONObject item=row("00ZZ0000","工银理财·样本",100,"USD",1.01,101,0,0,0,0,46111,"不应返回","中国工商银行");
        item.getJSONArray("values").getJSONObject(0).put("note","不应返回。工银披露页 ID "+"1".repeat(22)+"，登记编码 Z"+"2".repeat(13)+"。");
        JSONObject wallet=row("余额宝测试","","投资","","CNY",200);
        wallet.getJSONArray("values").getJSONObject(0).put("note","余额宝基金 2026-01-05，示例货币，金额 CNY 200.00，七日年化 1.2000%。不应返回");
        names.getJSONArray("rowData").put(wallet);
        JSONObject yen=row("外币钱包","","活期","","JPY",200);
        yen.getJSONArray("values").getJSONObject(0).put("note","外币期初　2026-01-01，日元净额 JPY 300。");
        names.getJSONArray("rowData").put(yen);
        JSONObject bank=row("EXAMPLE","样本美元",100);
        bank.getJSONArray("values").getJSONObject(0).put("note","申购日 2025-01-01，本金 USD 100.00。银行持仓详情　份额 100.00，净值日 2026-01-05，单位净值 1.030000，参考市值 USD 103.00，持仓收益 USD 3.00，收益日 2026-01-06，最新收益 USD 0.10。");
        JSONObject mark=item.getJSONArray("values").getJSONObject(0);
        mark.put("note",mark.getString("note")+"银行净值记录　净值日 2026-01-02，单位净值 1.001000。银行收益记录　净值日 2026-01-03，单位净值 1.002000，收益日 2026-01-05，最新收益 USD 0.00。");
        JSONObject raw=new JSONObject().put("sheets",new JSONArray()
            .put(tab("持仓明细",block(1,row("不应返回"),item,bank))).put(tab("账户余额",dates,names))
            .put(tab("收盘跟踪",block(1,row("记录时间","阶段","净资产"),row(46028,"收盘",500)),
                block(16,row("USD 汇率","HKD 汇率","JPY 汇率","","美元净额","港元净额","日元净额","","中行牌价时间","","KRW 汇率","韩元净额"),
                    row(7,.9,.05,"","原备注",30,20,"",46027.9,"",.005,1000))))
            .put(tab("收支流水",block(0,row("日期","账户","原币金额","类型","转入账户 / 往来项目"),
              row(46027,"余额宝测试",.05,"利息"),row(46027,"余额宝测试",20,"转账"),row(46027,"不应返回",5,"利息"),
              row(46028,"外币钱包",100,"转账","余额宝测试"),row(46028,"外币钱包",100,"转账","余额宝测试")),
              block(7,row("状态","付款增减","转入额","币种"),row(),row(),row(),row("已入账",-100,4,"JPY"),row("待核",-100,4,"JPY")),
              block(15,row("交易编号"),row(),row(),row(),row("good"),row("skip")))));
        JSONObject parsed=WealthSheet.read((path,body)->{
            String q=URLDecoder.decode(path,"UTF-8");
            ok(body==null&&q.startsWith("?ranges=")&&!path.contains("batchUpdate")&&q.contains("'持仓明细'!B5:N100")
                &&q.contains("'账户余额'!A7:F100")&&q.contains("'账户余额'!L7:M100"));
            return raw;
        });
        ok(!parsed.toString().contains("不应返回"));
        JSONObject basis=parsed.getJSONObject("basis");
        JSONObject fixing=basis.getJSONArray("fixings").getJSONObject(0);
        ok(fixing.getDouble("at")==46028);
        ok(basis.getJSONArray("conversions").length()==1&&basis.getJSONArray("conversions").getJSONObject(0).getDouble("received")==4);
        ok(basis.getJSONArray("openings").getJSONObject(0).getInt("q")==300);
        JSONArray marks=basis.getJSONArray("bankMarks");
        ok(marks.length()==3&&!marks.getJSONObject(0).has("payout")&&marks.getJSONObject(1).getDouble("payout")==0);
        ok(fixing.getJSONArray("KRW").getInt(1)==1000&&!fixing.has("USD"));
        JSONObject legacy=new JSONObject(raw.toString().replace("KRW 汇率","KRW 现钞汇率"));
        ok(WealthSheet.extract(legacy).getJSONObject("basis").getJSONArray("fixings").length()==1);
        ok(basis.getJSONArray("interest").length()==1&&basis.getJSONArray("wallet").length()==1);
        ok(basis.getJSONArray("origins").getJSONObject(0).getDouble("payout")==.10);
        JSONArray dep=parsed.getJSONArray("deposits"),funds=parsed.getJSONArray("products");
        ok(dep.length()==1&&dep.getJSONObject(0).getString("terms").contains("2.00 美元"));
        ok(funds.length()==1&&funds.getJSONObject(0).getString("disclosure").length()==22);
        ok(funds.getJSONObject(0).getDouble("p")==1.01);
        System.out.println("PASS: optional read-only wealth preview, deposit filter and disclosure reference");
    }
}
