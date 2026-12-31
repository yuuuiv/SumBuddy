package app.zhangye.local;
import org.json.*;

public final class SheetRequestsTest {
    static final String id="1000000000000000001";
    static final int TX=10,XY=11;
    static JSONObject fixture(boolean occupied,boolean note,boolean locked,boolean newRow)throws Exception{
        JSONArray cells=new JSONArray();
        for(int i=0;i<15;i++){
            JSONObject cell=new JSONObject();
            if(i>=7)cell.put("userEnteredValue",new JSONObject().put("formulaValue","=IF(1=1,\"\",1)"));
            if(occupied&&i==0)cell.put("userEnteredValue",new JSONObject().put("formulaValue","=\"\""));
            if(note&&i==2)cell.put("note","reserved");
            cells.put(cell);
        }
        JSONObject tx=new JSONObject().put("properties",new JSONObject().put("sheetId",TX).put("title","收支流水"))
          .put("data",new JSONArray().put(new JSONObject().put("startRow",38).put("rowData",new JSONArray().put(new JSONObject().put("values",cells)))));
        if(locked)tx.put("protectedRanges",new JSONArray().put(new JSONObject().put("range",new JSONObject().put("sheetId",TX))));
        JSONArray order=new JSONArray();
        for(int i=0;i<14;i++){
            JSONObject x=new JSONObject();
            if(i==0||i==13)x.put("userEnteredValue",new JSONObject().put("stringValue",i==0?"已发货":id));
            order.put(x);
        }
        JSONObject block=new JSONObject().put("startRow",42);
        if(!newRow)block.put("rowData",new JSONArray().put(new JSONObject().put("values",order)));
        JSONObject xy=new JSONObject().put("properties",new JSONObject().put("sheetId",XY).put("title","闲鱼待收货款")).put("data",new JSONArray().put(block));
        return new JSONObject().put("sheets",new JSONArray().put(tx).put(xy));
    }
    static void refused(JSONArray a,JSONObject f)throws Exception{
        try{SheetRequests.prepare(q->f,a);throw new AssertionError("should have refused");}
        catch(SheetRequests.Invalid expected){}
    }
    static JSONObject input(Object v)throws Exception{
        String key=v instanceof Number?"numberValue":v.toString().startsWith("=")?"formulaValue":"stringValue";
        return new JSONObject().put("userEnteredValue",new JSONObject().put(key,v));
    }
    static void sharedBill()throws Exception{
        JSONObject fixture=fixture(false,false,false,false);
        JSONArray tabs=fixture.getJSONArray("sheets");
        tabs.remove(1);
        JSONArray cells=tabs.getJSONObject(0).getJSONArray("data").getJSONObject(0)
            .getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        while(cells.length()<22)cells.put(new JSONObject());
        for(int i=22;i<32;i++)cells.put(input("=IF(G39=\"\",\"\",\"分摊有效\")"));
        cells.put(7,input("=IF(Y39=\"分摊有效\",\"已入账\",\"\")"));
        JSONArray claims=new JSONArray();
        for(int i=0;i<30;i++)claims.put(input(i==17?"=\"分摊-\"":i==26?"='收支流水'!Z6":"=1"));
        JSONObject block=new JSONObject().put("startRow",64).put("rowData",
            new JSONArray().put(new JSONObject().put("values",claims)));
        tabs.put(new JSONObject().put("properties",new JSONObject().put("sheetId",13).put("title","朋友往来"))
            .put("data",new JSONArray().put(block)));
        JSONObject t=new JSONObject().put("kind","tx").put("id","ZY-meal").put("row",39)
            .put("type","AA").put("date",46385).put("account","钱包").put("target","").put("memo","晚餐")
            .put("ccy","CNY").put("amount",50).put("split","小光").put("shareStart",65)
            .put("shareKeys",new JSONArray().put("收｜小光｜晚餐｜"+java.time.LocalDate.ofEpochDay(46385-25569)));
        JSONArray ops=new JSONArray().put(t),writes=SheetRequests.prepare(q->fixture,ops);
        if(writes.length()!=3||writes.toString().contains("formulaValue")||
            writes.getJSONObject(0).getJSONObject("updateCells").getJSONObject("start").getInt("columnIndex")!=6)throw new AssertionError();
        claims.getJSONObject(24).put("effectiveValue",new JSONObject().put("stringValue","occupied"));
        refused(ops,fixture);
        claims.getJSONObject(24).remove("effectiveValue");
        t.put("split","另一个人");refused(ops,fixture);
        tabs.remove(1);
        cells.put(3,input("转账"));cells.put(5,input("换汇"));cells.put(6,input(500).put("note","retain"));
        cells.put(7,input("=IF(G39>0,\"已入账\",\"\")"));
        cells.put(8,input("=-C39").put("effectiveValue",new JSONObject().put("numberValue",-20)));
        cells.put(9,input("=G39").put("effectiveValue",new JSONObject().put("numberValue",500)));
        cells.put(15,input("M-demo"));
        JSONObject old=new JSONObject().put("id","M-demo").put("ccy","CNY").put("date","2026-12-29").put("type","转账")
            .put("account","钱包").put("target","外币").put("split",500).put("amount",20).put("category","").put("memo","换汇")
            .put("posted",new JSONArray().put(-20).put(500));
        JSONObject update=new JSONObject(old.toString()).put("split",480).put("posted",new JSONArray().put(-20).put(480));
        JSONArray edit=new JSONArray().put(new JSONObject().put("kind","txEdit").put("id","M-demo")
            .put("row",39).put("prior",old).put("next",update).put("targetCcy","JPY"));
        JSONArray patch=SheetRequests.prepare(q->fixture,edit);
        if(patch.length()!=1||patch.toString().contains("note")||patch.toString().contains("formulaValue"))throw new AssertionError();
        cells.put(6,input(530));refused(edit,fixture);
        cells.put(6,input("=500"));refused(edit,fixture);
    }
    public static void main(String[] args)throws Exception{
        sharedBill();
        JSONObject f=fixture(false,false,false,false);
        f.getJSONArray("sheets").remove(1);
        JSONArray row=f.getJSONArray("sheets").getJSONObject(0).getJSONArray("data").getJSONObject(0)
            .getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        row.put(new JSONObject().put("userEnteredValue",new JSONObject().put("stringValue","ZY-demo")));
        JSONObject prior=new JSONObject().put("id","ZY-demo").put("ccy","CNY").put("date","2026-12-29")
            .put("amount",10).put("account","钱包").put("type","支出").put("category","").put("memo","");
        JSONObject next=new JSONObject(prior.toString()).put("memo","=literal");
        JSONArray memo=new JSONArray().put(new JSONObject().put("kind","txEdit").put("row",39)
            .put("id","ZY-demo").put("prior",prior).put("next",next));
        JSONArray updates=SheetRequests.prepare(q->f,memo);
        if(updates.length()!=1||updates.getJSONObject(0).getJSONObject("updateCells").getJSONObject("start").getInt("columnIndex")!=5)throw new AssertionError();
        row.getJSONObject(1).put("userEnteredValue",new JSONObject().put("stringValue","钱包"));
        row.getJSONObject(2).put("userEnteredValue",new JSONObject().put("numberValue",10));
        next.put("account","卡").put("amount",13).put("category","餐饮");
        JSONArray edits=SheetRequests.prepare(q->f,memo);
        int[] expected={1,2,5,21};
        if(edits.length()!=4)throw new AssertionError();
        for(int i=0;i<4;i++)if(edits.getJSONObject(i).getJSONObject("updateCells").getJSONObject("start").getInt("columnIndex")!=expected[i])throw new AssertionError();
        row.getJSONObject(2).getJSONObject("userEnteredValue").put("numberValue",12);
        refused(memo,f);
        row.getJSONObject(2).getJSONObject("userEnteredValue").put("numberValue",10);
        row.getJSONObject(5).put("userEnteredValue",new JSONObject().put("formulaValue","=1"));
        refused(memo,f);
        try{SheetRequests.prepare(q->f,memo);throw new AssertionError();}
        catch(SheetRequests.Invalid ex){
            if(!ex.getMessage().contains("收支流水 第 39 行")||!ex.getMessage().contains("F 列"))throw ex;
        }
        JSONObject cell=row.getJSONObject(5).put("note","preserve separately");
        refused(memo,f);
        cell.remove("userEnteredValue");
        refused(memo,f);
        prior.put("memo","old memo");
        cell.put("userEnteredValue",new JSONObject().put("stringValue","old memo"));
        JSONObject patch=SheetRequests.prepare(q->f,memo).getJSONObject(2).getJSONObject("updateCells");
        if(!"userEnteredValue".equals(patch.getString("fields"))||patch.getJSONObject("start").getInt("columnIndex")!=5
                ||patch.toString().contains("preserve separately")||!patch.toString().contains("=literal"))throw new AssertionError();
        cell.put("chipRuns",new JSONArray());refused(memo,f);cell.remove("chipRuns");
        prior.put("memo","stale");refused(memo,f);
        prior.put("memo","");cell.remove("userEnteredValue");cell.remove("note");
        prior.put("ccy","USD").put("bookFx",Math.nextDown(6.5432));
        next.put("ccy","USD").put("bookFx",6.5432);
        if(SheetRequests.prepare(q->f,memo).length()!=4)throw new AssertionError();
        next.put("bookFx",6.543200001);
        refused(memo,f);
        next.put("bookFx",6.5432);
        row.getJSONObject(5).put("effectiveValue",new JSONObject().put("stringValue","spill"));
        refused(memo,f);
        JSONObject transfer=fixture(false,false,false,false);
        transfer.getJSONArray("sheets").remove(1);
        JSONArray cells=transfer.getJSONArray("sheets").getJSONObject(0).getJSONArray("data").getJSONObject(0)
            .getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        cells.getJSONObject(7).getJSONObject("userEnteredValue").put("formulaValue",
            "=IF(OR(D39=\"AA\",FALSE),\"\",IF(G39<>\"\",\"请清空参与人\",IFS(AND(E39<>\"\",K39<>IFNA(VLOOKUP(E39,'账户计算'!$A$5:$B$52,2,FALSE),\"\")),\"仅限同币转账\",TRUE,\"已入账\")))");
        cells.getJSONObject(9).getJSONObject("userEnteredValue").put("formulaValue",
            "=IF(AND(H39=\"已入账\",OR(D39=\"转账\",D39=\"还款\")),C39,\"\")");
        JSONObject leg=new JSONObject().put("amount",4100).put("ccy","JPY");
        JSONArray pair=new JSONArray().put(new JSONObject().put("kind","tx").put("id","ZY-pair").put("row",39)
            .put("type","转账").put("date",46385).put("account","钱包").put("target","外币").put("memo","")
            .put("ccy","CNY").put("amount",200).put("split",4100).put("incoming",leg));
        JSONArray updatesPair=SheetRequests.prepare(q->transfer,pair);
        if(updatesPair.length()!=5||!updatesPair.toString().contains("ROUND(G39,0)")||
            !updatesPair.toString().contains(",G39,C39)"))throw new AssertionError();
        leg.put("amount",4000);refused(pair,transfer);leg.put("amount",4100);
        cells.getJSONObject(9).put("note","reserved");refused(pair,transfer);
        JSONObject t=new JSONObject().put("kind","tx").put("row",39).put("id","XY-"+id).put("amount",19.88).put("date",46384)
             .put("account","电子钱包").put("type","收入").put("target","").put("memo","=should remain literal");
        JSONObject o=new JSONObject().put("kind","change").put("id",id).put("row",43).put("status","已到账").put("received",19.88)
             .put("account","电子钱包").put("paidOn",46384).put("was","已发货");
        JSONArray ops=new JSONArray().put(t).put(o);
        JSONArray writes=SheetRequests.prepare(q->fixture(false,false,false,false),ops);
        if(writes.length()!=5||!writes.toString().contains("\"stringValue\":\"=should remain literal\""))throw new AssertionError();
        for(boolean[] problem:new boolean[][]{{true,false,false},{false,true,false},{false,false,true}})
            refused(ops,fixture(problem[0],problem[1],problem[2],false));
        o.put("received",20);refused(ops,fixture(false,false,false,false));o.put("received",19.88);
        o.put("kind","new").put("title","服务").put("gross",20).put("qty",1).put("tier","普通").put("unit",20).put("ordered",46383);
        writes=SheetRequests.prepare(q->fixture(false,false,false,true),ops);
        if(writes.length()!=15||!writes.toString().contains("鱼小铺")||!writes.toString().contains("2%")||!writes.toString().contains("PASTE_FORMULA")||!writes.toString().contains("\"stringValue\":\""+id+"\""))throw new AssertionError(writes.length());
        refused(ops,fixture(false,false,false,false));
        o.put("tier","鱼小铺");
        SheetRequests.prepare(q->fixture(false,false,false,true),ops);
        o.put("tier","无忧卖");
        SheetRequests.prepare(q->fixture(false,false,false,true),ops);
        o.put("tier","unknown");
        refused(ops,fixture(false,false,false,true));
        System.out.println("PASS: native Sheets request builder, order/receipt pairing, exact IDs, text values, template, occupied, formula, notes and protected range guards");
    }
}
