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
        String tag="v1.7.1",link="https://github.com/"+ReleaseCheck.REPO+"/releases/download/"+tag+"/"+ReleaseCheck.ASSET;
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
        // Synthetic template. A JPY settlement touches only its posting and the matching clearance formula.
        JSONObject fxGrid=new JSONObject(grid.toString());
        JSONArray fCells=fxGrid.getJSONArray("sheets").getJSONObject(0).getJSONArray("data").getJSONObject(0)
              .getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        JSONArray tCells=fxGrid.getJSONArray("sheets").getJSONObject(1).getJSONArray("data").getJSONObject(0)
              .getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        String total="=IF(Y1270=\"\",\"\",ROUND(SUMIFS('收支流水'!$C$6:$C$1205,'收支流水'!$E$6:$E$1205,SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(Y1270,\"~\",\"~~\"),\"*\",\"~*\"),\"?\",\"~?\"),'收支流水'!$H$6:$H$1205,\"已入账\"),2))";
        String status="=IF(OR(D39=\"往来收款\",D39=\"往来付款\"),IF(K39<>\"CNY\",\"请选择人民币账户\",\"超过待结金额\"),\"\")";
        String rate="=IF(LEFT(P39,2)=\"L-\",S39,IF(OR(A39=\"\",K39=\"\"),\"\",IF(K39=\"CNY\",1,INDEX('收盘跟踪'!A1:C1,1,SWITCH(K39,\"USD\",1,\"HKD\",2,\"JPY\",3)))))";
        fCells.getJSONObject(11).getJSONObject("userEnteredValue").put("formulaValue",total);
        tCells.getJSONObject(7).getJSONObject("userEnteredValue").put("formulaValue",status);
        tCells.getJSONObject(11).getJSONObject("userEnteredValue").put("formulaValue",rate);
        JSONObject fxFr=new JSONObject(fr.toString()).put("ccy","JPY").put("bookFx",.04).put("amount",400)
              .put("nativeAmount",10000).put("key",target);
        JSONObject fxTx=new JSONObject(tx.toString()).put("ccy","JPY").put("bookFx",.041).put("amount",10000)
              .put("projectRow",1270).put("projectUnits",10000).put("projectFx",.04);
        JSONArray fxOps=new JSONArray().put(fxFr).put(fxTx);
        JSONArray changed=SheetRequests.prepare(q->fxGrid,fxOps);
        ok(changed.length()==9);
        String serialized=changed.toString().replace("\\\"","\"");
        ok(serialized.contains("=IF(K39=\"JPY\",0.041,\"\")")&&serialized.contains("*J1270")&&serialized.contains("请核对外币结算"));
        for(int k=0;k<changed.length();k++){
            JSONObject start=changed.getJSONObject(k).getJSONObject("updateCells").getJSONObject("start");
            int col=start.getInt("columnIndex");
            if(start.getInt("sheetId")==99)ok(col==0||col==6||col==8||col==11||col==15);
            else ok(col==0||col==7||col==11||col==15);
        }
        tCells.getJSONObject(11).put("note","custom");SheetRequestsTest.refused(fxOps,fxGrid);tCells.getJSONObject(11).remove("note");
        fxFr.put("amount",401);SheetRequestsTest.refused(fxOps,fxGrid);fxFr.put("amount",400);
        fCells.getJSONObject(8).put("userEnteredValue",new JSONObject().put("numberValue",10000));
        fCells.getJSONObject(9).put("userEnteredValue",new JSONObject().put("formulaValue","=4/100"))
            .put("effectiveValue",new JSONObject().put("numberValue",.04));
        JSONArray existing=new JSONArray().put(fxTx);
        ok(SheetRequests.prepare(q->fxGrid,existing).length()==5);
        // Legacy notes with formula-backed, cross-tab original amounts use no mobile source ID.
        JSONObject linkedGrid=new JSONObject(fxGrid.toString());
        JSONArray lc=linkedGrid.getJSONArray("sheets").getJSONObject(0).getJSONArray("data").getJSONObject(0)
            .getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        String note="2,400 HKD · 暂折 ↗",h="=-'分摊示例'!$G$9",q="=HYPERLINK(\"#gid=21&range=A9:G9\",\""+note+"\")";
        lc.put(8,new JSONObject()).put(9,new JSONObject());
        for(int i:new int[]{0,1,6,16,24}){
            String text=i==0?"甲":i==1?"示例 · 车票":i==6?"应付":i==16?note:"付｜甲｜示例 · 车票";
            lc.getJSONObject(i).put("effectiveValue",new JSONObject().put("stringValue",text));
        }
        lc.getJSONObject(7).put("userEnteredValue",new JSONObject().put("formulaValue",h)).put("effectiveValue",new JSONObject().put("numberValue",1999.92));
        lc.getJSONObject(16).put("userEnteredValue",new JSONObject().put("formulaValue",q));
        JSONArray fxSource=new JSONArray();
        for(Object v:new Object[]{"甲","车票","应付","HKD",2400,.8333,-1999.92})
            fxSource.put(new JSONObject().put("effectiveValue",new JSONObject().put(v instanceof String?"stringValue":"numberValue",v)));
        JSONObject original=new JSONObject().put("sheets",new JSONArray().put(new JSONObject()
            .put("properties",new JSONObject().put("title","分摊示例").put("sheetId",21))
            .put("data",new JSONArray().put(new JSONObject().put("startRow",8).put("rowData",
                new JSONArray().put(new JSONObject().put("values",fxSource)))))));
        JSONObject hkTx=new JSONObject(fxTx.toString()).put("type","往来付款").put("target","付｜甲｜示例 · 车票")
            .put("id","ZY-demo-hkd").put("ccy","HKD").put("amount",2400).put("bookFx",.84).put("projectUnits",2400).put("projectFx",.8333);
        SheetRequests.Read fxRead=path->{
            String url=URLDecoder.decode(path,"UTF-8");
            if(url.contains("'分摊示例'!A9:G9"))return original;
            if(url.contains("valueRenderOption=FORMULA")&&url.contains("'朋友往来'!H6:Q6"))
                return new JSONObject().put("valueRanges",new JSONArray().put(new JSONObject().put("values",
                    new JSONArray().put(new JSONArray().put(0,h).put(9,q)))));
            ok(url.contains("'朋友往来'!A1270:Y1270"));return linkedGrid;
        };
        JSONArray oldRow=new JSONArray().put("甲").put("示例 · 车票").put(6,"应付").put(7,1999.92).put(16,note).put(24,hkTx.getString("target"));
        LinkedFx.attach(fxRead,new JSONArray().put(new JSONArray()).put(oldRow));
        ok(oldRow.getDouble(25)==.8333);
        JSONArray hkOps=new JSONArray().put(hkTx);
        JSONArray hkWrites=SheetRequests.prepare(fxRead,hkOps);
        ok(hkWrites.length()==5&&hkWrites.toString().contains("*0.8333"));
        for(int i=0;i<hkWrites.length();i++){
            JSONObject start=hkWrites.getJSONObject(i).getJSONObject("updateCells").getJSONObject("start");
            if(start.getInt("sheetId")==99)ok(start.getInt("columnIndex")==11);
        }
        fxSource.getJSONObject(5).put("userEnteredValue",new JSONObject().put("numberValue",.8333));
        fxSource.getJSONObject(6).put("userEnteredValue",new JSONObject().put("formulaValue","=-ROUND(E9*F9,2)"));
        LinkedFx.attach(fxRead,new JSONArray().put(new JSONArray()).put(oldRow));
        ok(oldRow.getJSONObject(26).getInt("row")==9);
        for(int n:new int[]{10,11,12})lc.getJSONObject(n).put("effectiveValue",new JSONObject().put("numberValue",n==11?0:-1999.92));
        lc.getJSONObject(23).put("effectiveValue",new JSONObject().put("stringValue","有效"));
        String key=hkTx.getString("target");
        JSONObject linkedPrior=new JSONObject().put("id",key).put("key",key).put("person","甲").put("title","示例 · 车票")
            .put("row",1270).put("ccy","HKD").put("nativeAmount",2400).put("amount",1999.92).put("paid",0)
            .put("note",note).put("bookFx",.8333).put("date",0).put("direction","应付");
        JSONObject linkedEdit=new JSONObject(linkedPrior.toString()).put("prior",linkedPrior).put("kind","friendEdit")
            .put("link",oldRow.getJSONObject(26)).put("bookFx",.84).put("amount",2016);
        JSONArray patch=new JSONArray().put(linkedEdit);
        Object omitted=linkedGrid.getJSONArray("sheets").remove(1);
        JSONArray linkedWrites=SheetRequests.prepare(fxRead,patch);
        JSONObject change=linkedWrites.getJSONObject(0).getJSONObject("updateCells"),location=change.getJSONObject("start");
        ok(linkedWrites.length()==1&&location.getInt("columnIndex")==5&&location.getInt("sheetId")==21&&
            location.getInt("rowIndex")==8&&change.toString().contains("0.84"));
        fxSource.getJSONObject(5).put("userEnteredValue",new JSONObject().put("formulaValue","=0.8333"));
        try{SheetRequests.prepare(fxRead,patch);throw new AssertionError("overwrote FX formula");}catch(SheetSession.Problem expected){}
        linkedGrid.getJSONArray("sheets").put(omitted);
        fxSource.getJSONObject(3).getJSONObject("effectiveValue").put("stringValue","USD");
        try{SheetRequests.prepare(fxRead,hkOps);throw new AssertionError("source changed");}catch(SheetSession.Problem expected){}
        System.out.println("PASS: linked foreign originals, rate verification, mismatch protection, unchanged source row");
        // Reprice a literal claim without touching its principal, formulas or source ID.
        JSONObject direct=new JSONObject(page.toString());
        JSONArray values=direct.getJSONArray("data").getJSONObject(0).getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
        JSONObject old=new JSONObject().put("id","LOC-example").put("key","收｜甲｜火车票").put("person","甲").put("title","火车票")
            .put("direction","应收").put("amount",400).put("nativeAmount",10000).put("ccy","JPY")
            .put("bookFx",.04).put("date",0).put("note","期初往来").put("paid",0).put("row",1270);
        for(int i:new int[]{0,1,6,8,9,16,17,23,24}){
            Object v=i==0?"甲":i==1?"火车票":i==6?"应收":i==8?10000:i==9?.04:i==16?"期初往来":i==17?"LOC-example":i==23?"有效":old.getString("key");
            values.getJSONObject(i).put(i<18?"userEnteredValue":"effectiveValue",
                new JSONObject().put(v instanceof Number?"numberValue":"stringValue",v));
        }
        for(int i:new int[]{10,11,12})values.getJSONObject(i).put("effectiveValue",new JSONObject().put("numberValue",i==11?0:400));
        JSONObject literal=new JSONObject().put("sheets",new JSONArray().put(direct));
        JSONArray changes=new JSONArray().put(new JSONObject(old.toString()).put("prior",old).put("kind","friendEdit")
            .put("bookFx",.041).put("amount",410));
        JSONArray output=SheetRequests.prepare(x->literal,changes);
        ok(output.length()==1);
        JSONObject update=output.getJSONObject(0).getJSONObject("updateCells");
        ok(update.getJSONObject("start").getInt("columnIndex")==9&&update.getJSONArray("rows").getJSONObject(0)
            .getJSONArray("values").getJSONObject(0).getJSONObject("userEnteredValue").getDouble("numberValue")==.041);
        old.put("bookFx",.044).put("amount",440);SheetRequestsTest.refused(changes,literal);
        old.put("bookFx",.04).put("amount",400);
        values.getJSONObject(11).getJSONObject("effectiveValue").put("numberValue",50);SheetRequestsTest.refused(changes,literal);
        values.getJSONObject(11).getJSONObject("effectiveValue").put("numberValue",0);
        direct.put("protectedRanges",new JSONArray().put(new JSONObject().put("range",new JSONObject())));
        SheetRequestsTest.refused(changes,literal);direct.remove("protectedRanges");
        values.getJSONObject(9).put("note","手工备注");SheetRequestsTest.refused(changes,literal);
        values.getJSONObject(9).remove("note");
        values.getJSONObject(9).put("userEnteredValue",new JSONObject().put("formulaValue","=0.04"));SheetRequestsTest.refused(changes,literal);
        System.out.println("PASS: selective rate writes, linkage, locked principal, stale quotes, formula, settlement and protection guards");
        fCells.getJSONObject(11).getJSONObject("userEnteredValue").put("formulaValue","=1");
        SheetRequestsTest.refused(existing,fxGrid);
        System.out.println("PASS: locked FX, original yen, guarded settlement formulas and unsupported template rejection");
        tx.put("type","往来付款");SheetRequestsTest.refused(ops,grid);tx.put("type","往来收款");
        fr.put("row",1269);SheetRequestsTest.refused(ops,grid);fr.put("row",1270);
        cells.getJSONObject(17).put("note","reserved");SheetRequestsTest.refused(ops,grid);
        cells.getJSONObject(17).remove("note");cells.getJSONObject(0).put("userEnteredValue",new JSONObject().put("formulaValue","=\"\""));
        SheetRequestsTest.refused(ops,grid);
        if(args.length>0)ok(ReleaseCheck.parse(new JSONObject(java.nio.file.Files.readString(java.nio.file.Path.of(args[0])))).equals(args.length>1?args[1]:"v1.7.1"));
        System.out.println("PASS: pinned release source, version ordering, link validation, exact friend and payment columns, wrong directions, unsafe rows, hidden formulas and notes");
    }
}
