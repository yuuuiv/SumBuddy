package app.zhangye.local;
import org.json.*;

final class MarketHistoryTest {
    static void ok(boolean b){if(!b)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        JSONArray prices=new JSONArray().put(new JSONArray().put("2026-01-06").put("19").put("21"))
            .put(new JSONArray().put("bad").put("20").put("22"));
        JSONObject data=new JSONObject().put("usTEST.OQ",new JSONObject().put("day",prices));
        ok(MarketHistory.parse("usTEST.OQ",new JSONObject().put("code",0).put("data",data)).equals("usTEST|2026-01-06|21\n"));
        ok(MarketHistory.parse("bad",new JSONObject()).isEmpty());
        ok(MarketHistory.fetch("usTEST,../file").isEmpty());
        JSONObject f=new JSONObject().put("FSRQ","2026-01-05").put("DWJZ","1.0030").put("LJJZ","3.198");
        ok(MarketHistory.parse("jj000111",new JSONObject().put("ErrCode",0).put("Data",
            new JSONObject().put("LSJZList",new JSONArray().put(f)))).equals("jj000111|2026-01-05|1.0030\n"));
        JSONObject fund=new JSONObject().put("productCode","SAMPLE1").put("currency","USD")
            .put("releaseDate","2026-02-01").put("shareNetWorth","1.2");
        JSONObject report=new JSONObject().put("code",200).put("result",true).put("data",new JSONArray().put(fund));
        ok(MarketHistory.parse("wmSAMPLE1",report).equals("wmSAMPLE1|2026-02-01|1.2\n"));
        ok(MarketHistory.parse("wmSAMPLE2",report).isEmpty());
        String entry="<tr><td>2026-02-02</td><td>23:00:00</td><td>4.2345</td></tr>";
        String page="<title>中国银行日元外汇牌价（JPY）</title><table><caption>现汇卖出价当日最后采样价（北京时间，由新到旧）</caption>"
            +"<thead><tr><th scope=\"col\">日期</th><th scope=\"col\">最后采样时间</th><th scope=\"col\">现汇卖出价</th></tr></thead>"
            +"<tbody>"+entry+"</tbody></table>";
        ok(MarketHistory.dailySell("fxJPY",page).equals("fxJPY|2026-02-02|4.2345\n"));
        ok(MarketHistory.dailySell("fxUSD",page).isEmpty());
        ok(MarketHistory.dailySell("fxJPY",page.replace("卖出","买入")).isEmpty());
        ok(MarketHistory.dailySell("fxJPY",page.replace("23:00","22:00")).isEmpty());
        ok(MarketHistory.dailySell("fxJPY",page.replace(entry,entry+entry)).isEmpty());
        System.out.println("PASS: raw close, fund NAV, matching disclosure code and dated BOC sell samples");
    }
}
