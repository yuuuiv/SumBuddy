package app.zhangye.local;
import java.util.*;
import java.net.URLEncoder;
import org.json.*;
import java.io.IOException;

final class SheetRequests {
    private static final String TX="收支流水", XY="闲鱼待收货款", FR="朋友往来";
    interface Read { JSONObject get(String query)throws Exception; }
    static final class Invalid extends IOException {
        Invalid(){super("目标行、订单配对或表格结构有变化，未写入。请重新核对。");}
    }
    private static void check(boolean ok)throws Invalid {if(!ok)throw new Invalid();}
    private static String enc(String s)throws Exception{return URLEncoder.encode(s,"UTF-8");}
    private static JSONObject pos(int s,int r,int c)throws Exception{
        return new JSONObject().put("sheetId",s).put("rowIndex",r-1).put("columnIndex",c-1);
    }
    private static JSONObject range(int s,int r,int c,int end)throws Exception{
        return new JSONObject().put("sheetId",s).put("startRowIndex",r-1).put("endRowIndex",r)
            .put("startColumnIndex",c-1).put("endColumnIndex",end);
    }
    private static void put(JSONArray requests,int sheet,int row,int col,Object... data)throws Exception{
        JSONArray values=new JSONArray();
        for(Object x:data){
            check(x instanceof String||x instanceof Number);
            check(x.toString().length()<=300);
            JSONObject cell=new JSONObject().put("userEnteredValue",new JSONObject().put(x instanceof String?"stringValue":"numberValue",x));
            values.put(cell);
        }
        JSONObject op=new JSONObject().put("start",pos(sheet,row,col)).put("fields","userEnteredValue")
            .put("rows",new JSONArray().put(new JSONObject().put("values",values)));
        requests.put(new JSONObject().put("updateCells",op));
    }
    private static void copy(JSONArray requests,int sheet,int row,int c,int end,String mode)throws Exception{
        requests.put(new JSONObject().put("copyPaste",new JSONObject().put("source",range(sheet,5,c,end))
            .put("destination",range(sheet,row,c,end)).put("pasteType",mode)));
    }
    private static String key(String s,int row){return s+"_"+row;}
    static JSONArray prepare(Read metadata,JSONArray ops)throws Exception{
        check(ops.length()>0&&ops.length()<=80);
        // Recheck actual user-entered cells, including apparently empty formulas and notes.
        StringBuilder query=new StringBuilder("?fields=").append(enc("sheets(properties(sheetId,title),protectedRanges(range,warningOnly),data(startRow,rowData(values(note,userEnteredValue))))"));
        Map<String,JSONObject> targets=new HashMap<>();
        Set<String> unique=new HashSet<>();
        for(int i=0;i<ops.length();i++){
            JSONObject op=ops.getJSONObject(i);
            boolean tx=op.getString("kind").equals("tx");
            check(unique.add(op.getString("id")));
            boolean friend=op.getString("kind").equals("friend");
            int row=op.getInt("row");
            String s=tx?TX:friend?FR:XY;
            check(tx?row>=6&&row<=1205:friend?row>=1270&&row<=1705:row>=5&&row<=250);
            check(targets.put(key(s,row),op)==null);
            query.append("&ranges=").append(enc("'"+s+"'!A"+row+(tx?":V":friend?":Y":":P")+row));
        }
        JSONArray pages=metadata.get(query.toString()).getJSONArray("sheets"),requests=new JSONArray();
        for(int i=0;i<pages.length();i++){
            JSONObject sheet=pages.getJSONObject(i),p=sheet.getJSONObject("properties");
            int s=p.getInt("sheetId");
            String title=p.getString("title");
            boolean tx=TX.equals(title),friend=FR.equals(title);
            check(tx||friend||XY.equals(title));
            JSONArray grid=sheet.getJSONArray("data"),protect=sheet.optJSONArray("protectedRanges");
            for(int j=0;j<grid.length();j++){
                JSONObject block=grid.getJSONObject(j);
                int row=1+block.optInt("startRow");
                JSONObject op=targets.remove(key(title,row));
                check(op!=null);
                String kind=op.getString("kind");
                boolean fresh=kind.equals("new");
                JSONArray rows=block.optJSONArray("rowData");
                JSONArray cells=rows==null||rows.length()==0?null:rows.getJSONObject(0).optJSONArray("values");
                if(cells==null)cells=new JSONArray();
                for(int col=0;col<(tx?22:friend?25:16);col++){
                    if((tx&&col>=7&&col<=14)||(friend&&((col>=2&&col<=5)||(col>=10&&col<=13)||col>=18))){
                        check(cells.getJSONObject(col).getJSONObject("userEnteredValue").has("formulaValue"));continue;
                    }
                    if(!tx&&!friend&&!fresh&&col!=0&&col!=2&&col!=5&&col!=6)continue;
                    if(protect!=null)for(int k=0;k<protect.length();k++){
                        JSONObject guard=protect.getJSONObject(k),area=guard.optJSONObject("range");
                        if(guard.optBoolean("warningOnly"))continue;
                        check(area!=null&&(row<=area.optInt("startRowIndex")||row>area.optInt("endRowIndex",999999)||
                            col<area.optInt("startColumnIndex")||col>=area.optInt("endColumnIndex",999999)));
                    }
                    JSONObject v=cells.optJSONObject(col);
                    if(v==null)continue;
                    check(!v.has("note"));
                    if(tx||friend||fresh||col==5||col==6)check(!v.has("userEnteredValue"));
                }
                if(friend){
                    String id=op.getString("id"),dir=op.getString("direction"),who=op.getString("person"),item=op.getString("title");
                    check(id.matches("(AC-ZY-|LOC-)[a-zA-Z0-9-]{3,90}")&&("应收".equals(dir)||"应付".equals(dir)));
                    check(who.matches("[^|｜]{1,40}")&&item.matches("[^|｜]{1,200}")&&op.getDouble("amount")>0);
                    put(requests,s,row,1,who,item);
                    put(requests,s,row,7,dir,op.getDouble("amount"));
                    if(id.startsWith("AC-")){
                        check(op.getInt("date")>0);
                        put(requests,s,row,16,op.getInt("date"),op.getString("note"),id);
                    }else put(requests,s,row,17,op.getString("note"),id);
                }else if(tx){
                    String type=op.getString("type"),id=op.getString("id"),target=op.getString("target");
                    boolean payment="往来收款".equals(type)||"往来付款".equals(type);
                    if(payment){
                        check(target.startsWith("往来收款".equals(type)?"收｜":"付｜")&&target.split("｜",-1).length>=3);
                        check(id.equals("FR-"+target)||id.matches("ZY-[a-zA-Z0-9-]{3,90}"));
                    }else{
                        check(id.matches("XY-[0-9]{19}|ZY-[a-zA-Z0-9-]{3,90}"));
                        check(Arrays.asList("支出","收入","退款","利息","手续费","转账","还款").contains(type));
                    }
                    check(op.getDouble("amount")>0);
                    put(requests,s,row,1,op.getInt("date"),op.getString("account"),op.getDouble("amount"),op.getString("type"),op.getString("target"),op.getString("memo"));
                    put(requests,s,row,16,op.getString("id"));
                }else{
                    String id=op.getString("id"),status=op.getString("status");
                    check(id.matches("[0-9]{19}")&&Arrays.asList("已到账","待发货","已发货").contains(status));
                    if(fresh){
                        check(row>5&&op.getInt("qty")>0&&op.getDouble("gross")>0);
                        copy(requests,s,row,1,16,"PASTE_FORMAT");
                        copy(requests,s,row,1,16,"PASTE_DATA_VALIDATION");
                        copy(requests,s,row,2,2,"PASTE_FORMULA");copy(requests,s,row,5,5,"PASTE_FORMULA");copy(requests,s,row,11,12,"PASTE_FORMULA");
                        put(requests,s,row,3,op.getString("account"),op.getString("title"));
                        put(requests,s,row,8,op.getInt("qty"),op.getDouble("gross"),op.getString("tier"));
                        if(op.has("ordered"))put(requests,s,row,13,op.getDouble("ordered"));
                        put(requests,s,row,14,id);
                        if(op.has("unit"))put(requests,s,row,15,op.getDouble("unit"));
                    }else{
                        check(kind.equals("change")&&id.equals(cells.getJSONObject(13).getJSONObject("userEnteredValue").getString("stringValue")));
                        String old=cells.getJSONObject(0).getJSONObject("userEnteredValue").getString("stringValue");
                        check(old.equals(op.getString("was"))&&(old.equals("待发货")||old.equals("已发货")));
                        check(status.equals("已到账")||old.equals("待发货")&&status.equals("已发货"));
                    }
                    put(requests,s,row,1,status);
                    if(status.equals("已到账")){
                        check(op.getDouble("received")>0);
                        if(!fresh)put(requests,s,row,3,op.getString("account"));
                        put(requests,s,row,6,op.getInt("paidOn"),op.getDouble("received"));
                    }
                }
            }
        }
        check(targets.isEmpty());
        for(int i=0;i<ops.length();i++){
            JSONObject x=ops.getJSONObject(i);
            boolean receipt=x.getString("kind").equals("tx")&&x.getString("id").startsWith("XY-");
            boolean paid="已到账".equals(x.optString("status"));
            if(!receipt&&!paid)continue;
            int count=0;
            for(int j=0;j<ops.length();j++){
                JSONObject t=receipt?x:ops.getJSONObject(j),o=paid?x:ops.getJSONObject(j);
                if("tx".equals(t.optString("kind"))&&"已到账".equals(o.optString("status"))&&
                   t.getString("id").equals("XY-"+o.getString("id"))){
                    check(t.getString("type").equals("收入")&&t.getString("account").equals(o.getString("account"))&&
                        t.getDouble("amount")==o.getDouble("received")&&t.getInt("date")==o.getInt("paidOn"));
                    count++;
                }
            }
            check(count==1);
        }
        return requests;
    }
}
