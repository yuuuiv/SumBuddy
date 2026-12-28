package app.zhangye.local;

import org.json.*;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;

final class BridgeTest {
    private static void ok(boolean b){if(!b)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        String sample="A2345678901234567890-xy_z";
        ok(BookLink.parse("https://docs.google.com/spreadsheets/d/"+sample+"/edit?gid=0#gid=0").equals(sample));
        ok(BookLink.parse(sample).equals(sample));
        ok(BookLink.parse("https://docs.google.com.example.org/spreadsheets/d/"+sample).isEmpty());
        ok(BookLink.parse("../"+sample).isEmpty());
        ok(ReleaseCheck.newer("v1.10.0","1.9.0"));
        ok(!ReleaseCheck.newer("v1.9.0","1.10.0"));
        ok(!ReleaseCheck.newer("v1.6.0","1.6.0"));
        ok(!ReleaseCheck.newer("v1.7.0-beta","1.6.0"));
        String tag="v1.7.0",link="https://github.com/"+ReleaseCheck.REPO+"/releases/download/"+tag+"/"+ReleaseCheck.ASSET;
        JSONObject file=new JSONObject().put("name",ReleaseCheck.ASSET).put("size",15).put("state","uploaded").put("browser_download_url",link);
        JSONObject response=new JSONObject().put("tag_name",tag).put("draft",false).put("prerelease",false).put("assets",new JSONArray().put(file));
        ok(ReleaseCheck.parse(response).equals(tag));
        ok(ReleaseCheck.parse(response.put("draft",true)).isEmpty());
        file.put("browser_download_url","https://example.org");ok(ReleaseCheck.parse(response.put("draft",false)).isEmpty());
        String target="收｜甲｜演示｜2026-01-01";
        JSONObject fr=new JSONObject().put("kind","friend").put("row",1270).put("id","AC-ZY-test-1")
            .put("person","甲").put("title","演示").put("amount",55.5).put("direction","应收").put("date",46384).put("note","权责发生｜其他");
        JSONObject tx=new JSONObject().put("kind","tx").put("row",39).put("id","FR-"+target).put("amount",55.5).put("date",46384)
             .put("account","现金").put("type","往来收款").put("target",target).put("memo","结清");
        JSONArray ops=new JSONArray().put(fr).put(tx);
        JSONArray cells=new JSONArray();
        for(int i=0;i<25;i++){
            JSONObject x=new JSONObject();
            if(i>=2&&i<=5||i>=10&&i<=13||i>=18)x.put("userEnteredValue",new JSONObject().put("formulaValue","=1"));
            cells.put(x);
        }
        JSONObject page=new JSONObject().put("properties",new JSONObject().put("sheetId",99).put("title","朋友往来"))
          .put("data",new JSONArray().put(new JSONObject().put("startRow",1269).put("rowData",new JSONArray().put(new JSONObject().put("values",cells)))));
        JSONObject sampleTx=SheetRequestsTest.fixture(false,false,false,false).getJSONArray("sheets").getJSONObject(0);
        JSONObject grid=new JSONObject().put("sheets",new JSONArray().put(page).put(sampleTx));
        SheetRequests.Read api=q->{ok(URLDecoder.decode(q,"UTF-8").contains("'朋友往来'!A1270:Y1270"));return grid;};
        JSONArray writes=SheetRequests.prepare(api,ops);
        ok(writes.length()==5);
        for(int i=0;i<3;i++){
            JSONObject write=writes.getJSONObject(i).getJSONObject("updateCells");
            JSONObject start=write.getJSONObject("start");
            ok(start.getInt("sheetId")==99&&start.getInt("rowIndex")==1269);
            ok(start.getInt("columnIndex")==new int[]{0,6,15}[i]);
            ok(write.getJSONArray("rows").getJSONObject(0).getJSONArray("values").length()==new int[]{2,2,3}[i]);
        }
        tx.put("type","往来付款");SheetRequestsTest.refused(ops,grid);tx.put("type","往来收款");
        fr.put("row",1269);SheetRequestsTest.refused(ops,grid);fr.put("row",1270);
        cells.getJSONObject(17).put("note","reserved");SheetRequestsTest.refused(ops,grid);
        cells.getJSONObject(17).remove("note");cells.getJSONObject(0).put("userEnteredValue",new JSONObject().put("formulaValue","=\"\""));
        SheetRequestsTest.refused(ops,grid);
        if(args.length>0)ok(ReleaseCheck.parse(new JSONObject(java.nio.file.Files.readString(java.nio.file.Path.of(args[0])))).equals("v1.6.2"));
        System.out.println("PASS: pinned release source, version ordering, link validation, exact friend and payment columns, wrong directions, unsafe rows, hidden formulas and notes");
    }
}
