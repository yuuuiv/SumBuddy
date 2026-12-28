package app.zhangye.local;
import java.net.URLDecoder;
import org.json.*;

public final class SubscriptionSheetTest {
    static void check(boolean b){if(!b)throw new AssertionError();}
    static JSONObject sheet(JSONArray cells)throws Exception{
        JSONObject part=new JSONObject().put("startRow",6)
            .put("rowData",new JSONArray().put(new JSONObject().put("values",cells)));
        JSONObject tab=new JSONObject().put("properties",new JSONObject().put("sheetId",99).put("title","订阅计划"))
            .put("data",new JSONArray().put(part));
        return new JSONObject().put("sheets",new JSONArray().put(tab));
    }
    static JSONObject op()throws Exception{
        JSONArray v=new JSONArray().put("测试计划").put("续费中").put(123).put("JPY").put("每月")
            .put(47000).put("是").put("").put("").put("").put("=not a formula").put(8).put("plan-B");
        return new JSONObject().put("kind","sub").put("row",7).put("id","plan-B").put("prior",JSONObject.NULL).put("cells",v);
    }
    public static void main(String[] args)throws Exception{
        JSONObject edit=op();
        JSONArray ops=new JSONArray().put(edit);
        JSONArray fresh=SheetRequests.prepare(q->{
            check(URLDecoder.decode(q,"UTF-8").contains("'订阅计划'!A7:M7"));
            return sheet(new JSONArray());
        },ops);
        check(fresh.length()==3&&fresh.getJSONObject(0).has("copyPaste")&&fresh.getJSONObject(2).has("autoResizeDimensions"));
        JSONObject write=fresh.getJSONObject(1).getJSONObject("updateCells");
        check(write.getString("fields").equals("userEnteredValue")&&write.getJSONObject("range").getInt("sheetId")==99);
        JSONArray cells=write.getJSONArray("rows").getJSONObject(0).getJSONArray("values");
        check(cells.length()==13&&cells.getJSONObject(10).getJSONObject("userEnteredValue").getString("stringValue").equals("=not a formula"));
        SheetRequestsTest.refused(ops,sheet(cells));
        edit.put("prior",op().getJSONArray("cells"));
        edit.getJSONArray("cells").put(1,"待核实").put(2,"").put(5,"").put(11,"");
        JSONArray updates=SheetRequests.prepare(q->sheet(cells),ops);
        check(updates.length()==1&&updates.getJSONObject(0).getJSONObject("updateCells")
            .getJSONArray("rows").getJSONObject(0).getJSONArray("values").getJSONObject(2).length()==0);
        SheetRequestsTest.refused(ops,sheet(new JSONArray()));
        JSONObject altered=sheet(cells);
        altered.getJSONArray("sheets").getJSONObject(0).put("protectedRanges",new JSONArray()
            .put(new JSONObject().put("range",new JSONObject().put("sheetId",99))));
        SheetRequestsTest.refused(ops,altered);
        cells.getJSONObject(2).getJSONObject("userEnteredValue").put("numberValue",111);
        SheetRequestsTest.refused(ops,sheet(cells));
        cells.getJSONObject(2).getJSONObject("userEnteredValue").put("numberValue",123);
        cells.getJSONObject(3).put("note","manual");
        SheetRequestsTest.refused(ops,sheet(cells));
        cells.getJSONObject(3).remove("note");
        edit.getJSONArray("cells").put(1,"续费中");
        SheetRequestsTest.refused(ops,sheet(cells));
        edit.getJSONArray("cells").put(1,"待核实").put(2,123.45);
        SheetRequestsTest.refused(ops,sheet(cells));
        edit.getJSONArray("cells").put(2,"");
        cells.getJSONObject(0).put("userEnteredValue",new JSONObject().put("formulaValue","=1+1"));
        SheetRequestsTest.refused(ops,sheet(cells));
        SheetSession session=new SheetSession(()->100L);
        String legacy=session.preview((path,body)->{
            check(body==null);
            if(path.startsWith("?fields="))return new JSONObject().put("sheets",new JSONArray());
            if(path.split("&ranges=").length>6)throw new SheetSession.Rejected("missing",400);
            JSONArray v=new JSONArray();
            for(int i=0;i<5;i++)v.put(new JSONObject().put("values",new JSONArray()));
            return new JSONObject().put("valueRanges",v);
        });
        check(new JSONArray(legacy).length()==5);
        System.out.println("PASS: subscription row input guards, typed updates, literal notes, protection, optional tab");
    }
}
