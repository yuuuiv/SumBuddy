package app.zhangye.local;
import java.util.*;
import java.net.URLEncoder;
import org.json.*;
import java.io.IOException;

final class SheetRequests {
    private static final String TX="收支流水", XY="闲鱼待收货款", FR="朋友往来", SUB="订阅计划";
    interface Read { JSONObject get(String query)throws Exception; }
    static final class Invalid extends IOException {
        Invalid(){this("数据与预览或模板不符");}
        Invalid(String reason){super(reason+"，本次未写入。请重新读取差异。");}
        Invalid(String where,Invalid cause){super(where+" · "+cause.getMessage(),cause);}
    }
    private static void check(boolean ok)throws Invalid {if(!ok)throw new Invalid();}
    private static void check(boolean ok,String reason)throws Invalid {if(!ok)throw new Invalid(reason);}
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
    // Only construct formulas from known templates, row numbers and checked numeric amounts.
    private static void formula(JSONArray out,int sheet,int row,int col,String code)throws Exception{
        JSONObject cell=new JSONObject().put("userEnteredValue",new JSONObject().put("formulaValue",code));
        JSONObject op=new JSONObject().put("start",pos(sheet,row,col)).put("fields","userEnteredValue")
            .put("rows",new JSONArray().put(new JSONObject().put("values",new JSONArray().put(cell))));
        out.put(new JSONObject().put("updateCells",op));
    }
    private static double number(JSONArray cells,int i)throws Exception{
        JSONObject v=cells.getJSONObject(i),raw=v.getJSONObject("userEnteredValue");
        return (raw.has("formulaValue")?v.getJSONObject("effectiveValue"):raw).getDouble("numberValue");
    }
    private static String decimal(double n)throws Invalid{
        check(n>0&&Double.isFinite(n)&&n<1e12);
        return java.math.BigDecimal.valueOf(n).stripTrailingZeros().toPlainString();
    }
    private static String currency(JSONObject op)throws Exception{
        String c=op.optString("ccy","CNY");
        check(Arrays.asList("CNY","JPY","USD","HKD","KRW").contains(c));
        return c;
    }
    private static boolean foreign(JSONObject op)throws Exception{return !"CNY".equals(currency(op));}
    private static void unit(String c,double n)throws Exception{
        decimal(n);
        int digits=c.equals("JPY")||c.equals("KRW")?0:2;
        check(java.math.BigDecimal.valueOf(n).stripTrailingZeros().scale()<=digits);
    }
    private static String rate(double n)throws Exception{
        check(n<10000&&java.math.BigDecimal.valueOf(n).stripTrailingZeros().scale()<=9);
        return decimal(n);
    }
    private static String escapeKey(String ref){
        return "SUBSTITUTE(SUBSTITUTE(SUBSTITUTE("+ref+",\"~\",\"~~\"),\"*\",\"~*\"),\"?\",\"~?\")";
    }
    private static String cleared(int row,JSONObject payment,String current)throws Exception{
        String c=currency(payment),key="Y"+row;
        String start="=IF("+key+"=\"\",\"\",ROUND(";
        String sum="SUMIFS('收支流水'!$C$6:$C$1205,'收支流水'!$E$6:$E$1205,"+escapeKey(key)+",'收支流水'!$H$6:$H$1205,\"已入账\"";
        String factor=c.equals("JPY")?"J"+row:rate(payment.getDouble("projectFx"));
        String match=",'收支流水'!$K$6:$K$1205,";
        String updated=start+sum+match+"\"CNY\")+"+sum+match+"\""+c+"\")*"+factor+",2))";
        check(current.equals(start+sum+"),2))")||current.equals(updated));
        return updated;
    }
    // Only adapt a new row's known template. No account names or free text in formulas.
    private static void crossTransfer(JSONArray out,int sheet,int row,JSONArray cells,JSONArray protect,JSONObject op)throws Exception{
        JSONObject leg=op.getJSONObject("incoming");
        String from=currency(op),to=currency(leg),id=op.getString("id");
        double received=leg.getDouble("amount");
        check("转账".equals(op.getString("type"))&&id.matches("ZY-[a-zA-Z0-9-]{3,90}")&&!from.equals(to)
            &&!op.getString("target").isEmpty()&&!op.getString("target").equals(op.getString("account"))
            &&received==op.getDouble("split"),"跨币转账信息不完整");
        unit(from,op.getDouble("amount"));unit(to,received);
        for(int col:new int[]{7,9}){
            writable(protect,row,col);
            JSONObject cell=cells.getJSONObject(col);
            check(!cell.has("note")&&!cell.has("chipRuns"),"跨币公式列含批注或智能芯片");
        }
        String h=cells.getJSONObject(7).getJSONObject("userEnteredValue").getString("formulaValue");
        String j=cells.getJSONObject(9).getJSONObject("userEnteredValue").getString("formulaValue");
        String gate="IF(G"+row+"<>\"\",\"请清空参与人\",";
        String lookup="IFNA(VLOOKUP(E"+row+",'账户计算'!$A$5:$B$52,2,FALSE),\"\")";
        String block="AND(E"+row+"<>\"\",K"+row+"<>"+lookup+"),\"仅限同币转账\",";
        String start="=IF(AND(H"+row+"=\"已入账\",OR(D"+row+"=\"转账\",D"+row+"=\"还款\")),";
        check(h.startsWith("=IF(OR(D"+row+"=\"AA\",")&&h.contains(gate)&&h.contains(block)
            &&h.indexOf(gate)==h.lastIndexOf(gate)&&h.indexOf(block)==h.lastIndexOf(block)
            &&j.equals(start+"C"+row+",\"\")"),"H 或 J 列跨币转账模板不匹配");
        String match="AND(D"+row+"=\"转账\",K"+row+"=\""+from+"\","+lookup+"=\""+to+"\",P"+row+"=\""+id+
            "\",COUNTIF($P$6:$P$1205,P"+row+")=1)";
        int digits=to.equals("JPY")||to.equals("KRW")?0:2;
        String valid="IF(AND(ISNUMBER(G"+row+"),G"+row+">0,ROUND(G"+row+","+digits+")=G"+row+"),\"已入账\",\"请核对转入金额\")";
        formula(out,sheet,row,8,h.replace(gate,"IF(AND(G"+row+"<>\"\",NOT("+match+")),\"请清空参与人\",")
            .replace(block,match+","+valid+","+block));
        formula(out,sheet,row,10,start+"IF("+match+",G"+row+",C"+row+"),\"\")");
        put(out,sheet,row,7,received);
    }
    private static String paymentStatus(int row,JSONObject op,String original)throws Exception{
        String c=currency(op),f="'朋友往来'!",r=f+"Y"+op.getInt("projectRow");
        String guard="IF(K"+row+"<>\"CNY\",\"请选择人民币账户\",";
        String type=op.getString("type");
        check(original.startsWith("=IF(OR(D"+row+"=")&&original.contains("OR(D"+row+"=\"往来收款\",D"+row+"=\"往来付款\"),"+guard)
            &&original.contains("\"超过待结金额\"")&&original.indexOf(guard)==original.lastIndexOf(guard));
        String total="SUMIFS($C$6:C"+row+",$E$6:E"+row+","+escapeKey("E"+row)+",$D$6:D"+row+",D"+row+")";
        String units=c.equals("JPY")?f+"I"+op.getInt("projectRow"):decimal(op.getDouble("projectUnits"));
        String checkFx="IF(AND(K"+row+"=\""+c+"\",D"+row+"=\""+type+"\",E"+row+"="+r+","+r+"<>\"\",LEFT(E"+row+",2)=\""
            +(type.equals("往来收款")?"收":"付")+"｜\",ROUND("+total+",2)<="+units+"),\"已入账\",\"请核对外币结算\")";
        // Retain the template's date, account, type, direction and debt protections.
        return original.replace(guard,"IF(K"+row+"<>\"CNY\","+checkFx+",");
    }
    static void writable(JSONArray protect,int row,int col)throws Exception{
        if(protect!=null)for(int k=0;k<protect.length();k++){
            JSONObject guard=protect.getJSONObject(k),area=guard.optJSONObject("range");
            if(guard.optBoolean("warningOnly"))continue;
            check(area!=null&&(row<=area.optInt("startRowIndex")||row>area.optInt("endRowIndex",999999)||
                col<area.optInt("startColumnIndex")||col>=area.optInt("endColumnIndex",999999)),"第 "+row+" 行 "+(char)(65+col)+" 列受保护");
        }
    }
    private static void copy(JSONArray requests,int sheet,int row,int c,int end,String mode)throws Exception{
        requests.put(new JSONObject().put("copyPaste",new JSONObject().put("source",range(sheet,5,c,end))
            .put("destination",range(sheet,row,c,end)).put("pasteType",mode)));
    }
    private static String key(String s,int row){return s+"_"+row;}
    private static boolean equalCell(Object a,Object b){
        if(a instanceof Number&&b instanceof Number)
            return Double.compare(((Number)a).doubleValue(),((Number)b).doubleValue())==0;
        return a.equals(b);
    }
    private static void editTx(JSONArray out,int sheet,int row,JSONArray cells,JSONArray protect,JSONObject op)throws Exception{
        JSONObject old=op.getJSONObject("prior"),next=op.getJSONObject("next");
        String id=op.getString("id");
        check(id.equals(old.getString("id"))&&id.equals(next.getString("id"))&&!id.startsWith("XY-")&&
              cells.length()>15&&id.equals(cells.getJSONObject(15).getJSONObject("userEnteredValue").getString("stringValue")));
        check(currency(old).equals(currency(next))&&
              Math.round(old.optDouble("bookFx",1)*1e9)==Math.round(next.optDouble("bookFx",1)*1e9),"币种或入账汇率不同");
        String type=old.getString("type");
        boolean move="转账".equals(type)||"还款".equals(type);
        if(move){
            check(!id.startsWith("L-")&&type.equals(next.getString("type")));
            String to=op.getString("targetCcy");
            boolean cross=!to.equals(currency(old));
            check(Arrays.asList("CNY","JPY","USD","HKD","KRW").contains(to));
            check(!cross||"转账".equals(type)&&(id.startsWith("ZY-")||old.getString("target").equals(next.getString("target"))));
            check(cells.getJSONObject(3).getJSONObject("userEnteredValue").optString("stringValue").equals(type));
            for(int c:new int[]{7,8,9}){
                String code=cells.getJSONObject(c).getJSONObject("userEnteredValue").getString("formulaValue");
                check(!code.isEmpty()&&(!cross||c==8||code.contains("G"+row)),"转账公式已变化");
            }
            for(JSONObject t:new JSONObject[]{old,next}){
                unit(currency(t),t.getDouble("amount"));
                check(!t.getString("target").isEmpty()&&!t.getString("target").equals(t.getString("account")));
                if(cross)unit(to,t.getDouble("split"));else check(t.optString("split").isEmpty());
                JSONArray legs=t.getJSONArray("posted");
                check(legs.getDouble(0)==-t.getDouble("amount")&&legs.getDouble(1)==t.getDouble(cross?"split":"amount"));
            }
            check(number(cells,8)==old.getJSONArray("posted").getDouble(0)&&
                  number(cells,9)==old.getJSONArray("posted").getDouble(1),"转账实额与预览不一致");
        }else for(JSONObject t:new JSONObject[]{old,next}){
            check(Arrays.asList("收入","支出","退款","手续费","利息").contains(t.getString("type"))&&
                  t.optString("target").isEmpty()&&t.optString("split").isEmpty()&&t.getDouble("amount")>0);
        }
        String[] keys=move?new String[]{"date","account","amount","target","memo","split","category"}:
            new String[]{"date","account","amount","type","memo","category"};
        int[] cols=move?new int[]{0,1,2,4,5,6,21}:new int[]{0,1,2,3,5,21};
        for(int i=0;i<keys.length;i++){
            int col=cols[i];
            Object a=old.get(keys[i]),b=next.get(keys[i]);
            if(equalCell(a,b))continue;
            check(col>=5||!id.startsWith("L-"));
            if(col==0){
                a=java.time.LocalDate.parse(a.toString()).toEpochDay()+25569;
                b=java.time.LocalDate.parse(b.toString()).toEpochDay()+25569;
                check(((Long)b)>=46381);
            }
            writable(protect,row,col);
            JSONObject cell=cells.optJSONObject(col);
            if(cell==null)cell=new JSONObject();
            JSONObject value=cell.optJSONObject("userEnteredValue");
            String label=(char)(65+col)+" 列";
            // An existing literal memo and its Sheets note are independent.
            // put() masks only userEnteredValue, leaving the note intact.
            boolean annotatedMemo=col==5&&a instanceof String&&!a.equals("")&&b instanceof String
                    &&value!=null&&value.has("stringValue")&&!value.has("formulaValue");
            boolean annotatedLeg=move&&col==6&&a instanceof Number&&b instanceof Number&&
                    value!=null&&value.has("numberValue")&&!value.has("formulaValue");
            check(!cell.has("chipRuns")&&(!cell.has("note")||annotatedMemo||annotatedLeg),label+" 有批注或智能芯片");
            check(value==null?a.equals("")&&!cell.has("effectiveValue"):
                  equalCell(a,value.opt(a instanceof Number?"numberValue":"stringValue")),label+" 与预览不一致或含公式");
            put(out,sheet,row,col+1,b);
        }
    }
    // Literal fields in a mobile-created claim. A blank is a cleared input, not
    // a formula or zero. Never replace a computed column or its formatting.
    private static Map<Integer,Object> inputs(JSONObject f)throws Exception{
        String c=currency(f),id=f.getString("id"),dir=f.getString("direction"),who=f.getString("person"),title=f.getString("title");
        String note=f.getString("note");
        int date=f.getInt("date");
        check(who.matches("[^|｜]{1,40}")&&title.matches("[^|｜]{1,200}")&&note.length()<=300);
        check(("应收".equals(dir)||"应付".equals(dir))&&date==f.getDouble("date")&&date>=0&&date<109575);
        String key=dir.substring(1)+"｜"+who+"｜"+title+(date==0?"":"｜"+java.time.LocalDate.ofEpochDay(date-25569L));
        check(key.equals(f.getString("key")));
        Map<Integer,Object> fields=new LinkedHashMap<>();
        fields.put(0,who);fields.put(1,title);fields.put(6,dir);fields.put(7,f.getDouble("amount"));
        fields.put(8,"");fields.put(9,"");fields.put(14,"");fields.put(15,date==0?"":date);
        fields.put(16,note);fields.put(17,id);
        unit("CNY",f.getDouble("amount"));
        if(!"CNY".equals(c)){
            double amount=f.getDouble("nativeAmount"),fx=f.getDouble("bookFx");
            unit(c,amount);rate(fx);
            check(java.math.BigDecimal.valueOf(amount).multiply(java.math.BigDecimal.valueOf(fx))
                .setScale(2,java.math.RoundingMode.HALF_UP).doubleValue()==f.getDouble("amount"));
            if("JPY".equals(c)){
                fields.put(7,"");fields.put(8,amount);fields.put(9,fx);
            }else if(!id.equals(key)){
                String prefix="[FX "+c+" "+decimal(amount)+" "+rate(fx)+"] ";
                check(note.startsWith(prefix));note=note.substring(prefix.length());
            }
        }
        if(!id.equals(key))check(id.startsWith("LOC-")?date==0&&note.equals("期初往来"):date>0&&note.startsWith("权责发生｜"));
        return fields;
    }
    private static void editFriend(Read api,JSONArray requests,int sheet,int row,JSONArray cells,JSONArray protect,
                                   JSONObject op,Set<String> changedRates)throws Exception{
        JSONObject prior=op.getJSONObject("prior");
        String id=op.getString("id");
        check(prior.getInt("row")==row&&prior.getString("id").equals(id)&&prior.getDouble("paid")==0);
        check(number(cells,11)==0&&number(cells,12)==number(cells,10)
            &&number(cells,10)==prior.getDouble("amount")*("应收".equals(prior.getString("direction"))?1:-1));
        check(cells.getJSONObject(24).getJSONObject("effectiveValue").getString("stringValue").equals(prior.getString("key"))
            &&"有效".equals(cells.getJSONObject(23).getJSONObject("effectiveValue").getString("stringValue")));
        Map<Integer,Object> old=inputs(prior),next=inputs(op);
        if(op.has("link")){
            for(String field:new String[]{"key","person","title","direction","date","ccy","nativeAmount","note"})
                check(equalCell(prior.get(field),op.get(field)));
            check(!cells.getJSONObject(17).has("userEnteredValue")&&!cells.getJSONObject(14).has("userEnteredValue"));
            int source=LinkedFx.sourceSheet(api,cells,op),sourceRow=op.getJSONObject("link").getInt("row");
            check(source!=sheet&&changedRates.add(source+"_"+sourceRow));
            put(requests,source,sourceRow,6,op.getDouble("bookFx"));
            return;
        }
        check(row>=1270&&id.matches("(AC-ZY-|LOC-)[a-zA-Z0-9-]{3,90}"));
        for(int i=0;i<25;i++){
            JSONObject cell=cells.getJSONObject(i);
            JSONObject raw=cell.optJSONObject("userEnteredValue");
            if(!old.containsKey(i)){
                check(raw!=null&&raw.has("formulaValue"));continue;
            }
            Object was="";
            if(raw!=null){
                check(raw.has("numberValue")||raw.has("stringValue"));
                was=raw.get(raw.has("numberValue")?"numberValue":"stringValue");
            }else check(!cell.has("effectiveValue"));
            check(equalCell(was,old.get(i)));
            Object value=next.get(i);
            if(equalCell(was,value))continue;
            check(!cell.has("note")&&!cell.has("chipRuns")&&i!=17&&i!=14);
            writable(protect,row,i);
            if(!"".equals(value))put(requests,sheet,row,i+1,value);
            else requests.put(new JSONObject().put("updateCells",new JSONObject()
                .put("range",range(sheet,row,i+1,i+1)).put("fields","userEnteredValue")
                .put("rows",new JSONArray().put(new JSONObject().put("values",new JSONArray().put(new JSONObject()))))));
        }
    }
    // The bridge accepts exactly the thirteen literal plan columns. Keep schedule operations
    // separate from both income/expense writes and the cash ledger's formula templates.
    private static void subscription(JSONArray requests,int sheet,int row,JSONArray cells,
                                     JSONArray protect,JSONObject op)throws Exception{
        String id=op.getString("id");
        JSONArray v=op.getJSONArray("cells"),prior=op.optJSONArray("prior");
        check(id.matches("[a-zA-Z0-9_-]{1,90}")&&v.length()==13&&id.equals(v.get(12)));
        check(prior==null?op.isNull("prior"):prior.length()==13&&id.equals(prior.get(12)));
        for(int i:new int[]{0,1,3,4,6,7,10,12})check(v.get(i) instanceof String);
        String name=v.getString(0),state=v.getString(1),cycle=v.getString(4),c=v.getString(3);
        check(!name.trim().isEmpty()&&name.length()<=60&&v.getString(7).length()<=100&&v.getString(10).length()<=240);
        check(Arrays.asList("续费中","待核实","已停用").contains(state));
        check(Arrays.asList("CNY","USD","HKD","JPY","KRW","EUR","TWD","GBP","SGD","AUD","CAD").contains(c));
        check(Arrays.asList("每周","每月","每季","每半年","每年","每 30 天","每 31 天","每 365 天","每 366 天","周期待定").contains(cycle));
        check("是".equals(v.get(6))||"否".equals(v.get(6)));
        if("续费中".equals(state))check(!"周期待定".equals(cycle)&&!"".equals(v.get(2))&&!"".equals(v.get(5)));
        if(!"".equals(v.get(2))){
            check(v.get(2) instanceof Number&&v.getDouble(2)<1e10);
            unit(c,v.getDouble(2));
        }
        for(int i:new int[]{5,8,9,11})if(!"".equals(v.get(i))){
            check(v.get(i) instanceof Number&&v.getDouble(i)==v.getInt(i)&&v.getInt(i)>0&&v.getInt(i)<=(i==11?31:109574));
        }
        check("".equals(v.get(5))=="".equals(v.get(11)));
        JSONArray values=new JSONArray();
        for(int i=0;i<13;i++){
            writable(protect,row,i);
            JSONObject existing=cells.optJSONObject(i);
            Object old="";
            if(existing!=null){
                check(!existing.has("note")&&!existing.has("chipRuns"));
                JSONObject raw=existing.optJSONObject("userEnteredValue");
                if(raw!=null){
                    check(prior!=null&&(raw.has("stringValue")||raw.has("numberValue")));
                    old=raw.has("numberValue")?raw.get("numberValue"):raw.get("stringValue");
                }
                // A spill from another row can have an effective value without an input.
                if(raw==null)check(!existing.has("effectiveValue"));
            }
            check(equalCell(old,prior==null?"":prior.get(i)));
            Object x=v.get(i);
            JSONObject cell=new JSONObject();
            if(!"".equals(x))cell.put("userEnteredValue",new JSONObject().put(x instanceof Number?"numberValue":"stringValue",x));
            values.put(cell);
        }
        if(prior==null&&row>4){
            requests.put(new JSONObject().put("copyPaste",new JSONObject().put("source",range(sheet,4,1,13))
                    .put("destination",range(sheet,row,1,13)).put("pasteType","PASTE_FORMAT")));
        }
        JSONObject update=new JSONObject().put("range",range(sheet,row,1,13)).put("fields","userEnteredValue")
            .put("rows",new JSONArray().put(new JSONObject().put("values",values)));
        requests.put(new JSONObject().put("updateCells",update));
        if(prior==null||!v.get(10).equals(prior.get(10))){
            JSONObject dim=new JSONObject().put("sheetId",sheet).put("dimension","ROWS").put("startIndex",row-1).put("endIndex",row);
            requests.put(new JSONObject().put("autoResizeDimensions",new JSONObject().put("dimensions",dim)));
        }
    }
    private static boolean shared(JSONObject op){
        return "tx".equals(op.optString("kind"))&&Arrays.asList("AA","垫付","指定分摊").contains(op.optString("type"));
    }
    private static void splitInputs(JSONArray out,int sheet,int row,JSONArray cells,JSONObject op)throws Exception{
        String names=op.getString("split"),title=op.getString("memo");
        String[] people=names.split("、",-1);
        JSONArray keys=op.getJSONArray("shareKeys");
        check(op.getString("id").startsWith("ZY-")&&op.getString("target").isEmpty()&&!op.has("incoming")&&
            !title.trim().isEmpty()&&!title.matches(".*[｜|].*")&&names.length()<=500&&people.length<=50&&people.length==keys.length());
        unit(currency(op),op.getDouble("amount"));
        String date=java.time.LocalDate.ofEpochDay(op.getInt("date")-25569L).toString();
        // The sheet can have additional names reserved for the account owner.
        String guard=cells.getJSONObject(24).getJSONObject("userEnteredValue").getString("formulaValue");
        java.util.regex.Matcher reserved=java.util.regex.Pattern.compile("\\(我\\|本人\\|自己\\|([^()]+)\\)").matcher(guard);
        Set<String> used=new HashSet<>(Arrays.asList("我","本人","自己"));
        if(reserved.find())Collections.addAll(used,reserved.group(1).toLowerCase(Locale.ROOT).split("\\|"));
        for(int i=0;i<people.length;i++){
            String[] pair=people[i].split("=",-1);
            boolean fixed="指定分摊".equals(op.getString("type"));
            check(pair.length==(fixed?2:1)&&pair[0].matches("[^|｜,，;；/／:：＝]{1,32}")&&
                used.add(pair[0].toLowerCase(Locale.ROOT))&&
                keys.getString(i).equals("收｜"+pair[0]+"｜"+title+"｜"+date),"请核对分摊名单");
            if(fixed)check(pair[1].matches("[0-9]+(\\.[0-9]{1,2})?"));
        }
        for(int i=22;i<32;i++)check(cells.getJSONObject(i).getJSONObject("userEnteredValue").has("formulaValue"),"分摊计算列缺少公式");
        check(cells.getJSONObject(7).getJSONObject("userEnteredValue").getString("formulaValue").contains("分摊有效")&&
            cells.getJSONObject(22).getJSONObject("userEnteredValue").getString("formulaValue").contains("G"+row)&&
            cells.getJSONObject(25).getJSONObject("userEnteredValue").getString("formulaValue").contains("分摊有效"),"分摊公式与模板不符");
        put(out,sheet,row,7,names);
    }
    static JSONArray prepare(Read metadata,JSONArray ops)throws Exception{
        check(ops.length()>0&&ops.length()<=80);
        // Recheck actual user-entered cells, including apparently empty formulas and notes.
        StringBuilder query=new StringBuilder("?fields=").append(enc("sheets(properties(sheetId,title),protectedRanges(range,warningOnly),data(startRow,rowData(values(note,userEnteredValue,effectiveValue,chipRuns))))"));
        Map<String,JSONObject> targets=new HashMap<>();
        Set<String> unique=new HashSet<>(),changedRates=new HashSet<>();
        Map<Integer,JSONObject> nativePayments=new HashMap<>();
        for(int i=0;i<ops.length();i++){
            JSONObject op=ops.getJSONObject(i);
            boolean txEdit="txEdit".equals(op.getString("kind"));
            boolean tx=txEdit||op.getString("kind").equals("tx");
            check(unique.add(op.getString("id")),"待同步编号重复");
            boolean edit=op.getString("kind").equals("friendEdit");
            boolean friend=edit||op.getString("kind").equals("friend");
            int row=op.getInt("row");
            if("sub".equals(op.getString("kind"))){
                check(row>=4&&row<=503&&targets.put(key(SUB,row),op)==null);
                query.append("&ranges=").append(enc("'"+SUB+"'!A"+row+":M"+row));
                continue;
            }
            String s=tx?TX:friend?FR:XY;
            check(tx?row>=6&&row<=1205:friend?row>=(edit&&op.has("link")?6:1270)&&row<=1705:row>=5&&row<=250);
            check(targets.put(key(s,row),op)==null);
            if(tx&&!txEdit&&foreign(op)&&op.getString("type").startsWith("往来")){
                int fr=op.getInt("projectRow");
                check(fr>=6&&fr<=1705);
                String c=currency(op);
                unit(c,op.getDouble("projectUnits"));rate(op.getDouble("projectFx"));
                JSONObject prior=nativePayments.put(fr,op);
                check(prior==null||(prior.getString("target").equals(op.getString("target"))&&currency(prior).equals(c)
                    &&prior.getDouble("projectFx")==op.getDouble("projectFx")&&prior.getDouble("projectUnits")==op.getDouble("projectUnits")));
            }
            query.append("&ranges=").append(enc("'"+s+"'!A"+row+(shared(op)?":AF":tx?":V":friend?":Y":":P")+row));
            if(shared(op)){
                int start=op.getInt("shareStart"),size=op.getJSONArray("shareKeys").length();
                check(size>0&&size<=50&&start>=65&&start+size<=1265,"分摊区容量不足");
                check(targets.put(key(FR,start),new JSONObject().put("kind","derived").put("size",size))==null);
                query.append("&ranges=").append(enc("'"+FR+"'!A"+start+":AD"+(start+size-1)));
            }
        }
        for(int row:nativePayments.keySet())if(!targets.containsKey(key(FR,row))){
            targets.put(key(FR,row),new JSONObject().put("kind","existing"));
            query.append("&ranges=").append(enc("'"+FR+"'!A"+row+":Y"+row));
        }
        JSONArray pages=metadata.get(query.toString()).getJSONArray("sheets"),requests=new JSONArray();
        for(int i=0;i<pages.length();i++){
            JSONObject sheet=pages.getJSONObject(i),p=sheet.getJSONObject("properties");
            int s=p.getInt("sheetId");
            String title=p.getString("title");
            boolean tx=TX.equals(title),friend=FR.equals(title);
            check(tx||friend||XY.equals(title)||SUB.equals(title));
            JSONArray grid=sheet.getJSONArray("data"),protect=sheet.optJSONArray("protectedRanges");
            for(int j=0;j<grid.length();j++){
                JSONObject block=grid.getJSONObject(j);
                int row=1+block.optInt("startRow");
                JSONObject op=targets.remove(key(title,row));
                check(op!=null,title+" 第 "+row+" 行与预览位置不一致");
                try{
                String kind=op.getString("kind");
                boolean fresh=kind.equals("new");
                JSONArray rows=block.optJSONArray("rowData");
                if(friend&&kind.equals("derived")){
                    check(rows!=null&&rows.length()==op.getInt("size"),"分摊区不完整");
                    for(int k=0;k<rows.length();k++){
                        JSONArray refs=rows.getJSONObject(k).getJSONArray("values");
                        for(int col:new int[]{0,1,6,7,10,11,12,13,15,17,23,24,25,26,27,28,29}){
                            JSONObject cell=refs.getJSONObject(col);
                            String formula=cell.getJSONObject("userEnteredValue").getString("formulaValue");
                            check(!formula.isEmpty()&&(col!=17||formula.contains("分摊-"))&&(col!=26||formula.contains("收支流水")),
                                "分摊区公式不匹配");
                            if(col==0||col==17||col==24){
                                JSONObject v=cell.optJSONObject("effectiveValue");
                                check(v==null||"".equals(v.opt("stringValue")),"分摊区已有项目");
                            }
                        }
                    }
                    continue;
                }
                JSONArray cells=rows==null||rows.length()==0?null:rows.getJSONObject(0).optJSONArray("values");
                if(cells==null)cells=new JSONArray();
                if(tx&&kind.equals("txEdit")){
                    editTx(requests,s,row,cells,protect,op);
                    continue;
                }
                if(SUB.equals(title)){
                    check("sub".equals(kind));
                    subscription(requests,s,row,cells,protect,op);
                    continue;
                }
                if(friend&&nativePayments.containsKey(row)){
                    JSONObject txOp=nativePayments.get(row);
                    String c=currency(txOp);
                    writable(protect,row,11);
                    JSONObject cell=cells.getJSONObject(11);
                    check(!cell.has("note"));
                    String current=cell.getJSONObject("userEnteredValue").getString("formulaValue");
                    String adjusted=cleared(row,txOp,current);
                    if(kind.equals("existing")){
                        if(c.equals("JPY")){
                            check(number(cells,8)==txOp.getDouble("projectUnits")
                                &&number(cells,9)==txOp.getDouble("projectFx"));
                        }else{
                            String marker="[FX "+c+" "+decimal(txOp.getDouble("projectUnits"))+" "+rate(txOp.getDouble("projectFx"))+"] ";
                            JSONObject note=cells.getJSONObject(16).getJSONObject("userEnteredValue");
                            if(note.has("formulaValue"))LinkedFx.checkPayment(metadata,cells,txOp);
                            else check(note.getString("stringValue").startsWith(marker));
                        }
                    }else check(currency(op).equals(c)&&op.getString("key").equals(txOp.getString("target"))&&
                        op.getDouble("nativeAmount")==txOp.getDouble("projectUnits")&&op.getDouble("bookFx")==txOp.getDouble("projectFx"));
                    if(!adjusted.equals(current))formula(requests,s,row,12,adjusted);
                    if(kind.equals("existing"))continue;
                }
                if(friend&&kind.equals("friendEdit")){
                    editFriend(metadata,requests,s,row,cells,protect,op,changedRates);
                    continue;
                }
                for(int col=0;col<(tx?22:friend?25:16);col++){
                    if((tx&&col>=7&&col<=14)||(friend&&((col>=2&&col<=5)||(col>=10&&col<=13)||col>=18))){
                        JSONObject template=cells.optJSONObject(col);
                        JSONObject input=template==null?null:template.optJSONObject("userEnteredValue");
                        check(input!=null&&input.has("formulaValue"),(char)(65+col)+" 列缺少模板公式");continue;
                    }
                    if(!tx&&!friend&&!fresh&&col!=0&&col!=2&&col!=5&&col!=6)continue;
                    writable(protect,row,col);
                    JSONObject v=cells.optJSONObject(col);
                    if(v==null)continue;
                    check(!v.has("note"),(char)(65+col)+" 列有批注");
                    if(tx||friend||fresh||col==5||col==6)check(!v.has("userEnteredValue")&&!v.has("effectiveValue"),(char)(65+col)+" 列已有数据或公式");
                }
                if(friend){
                    String id=op.getString("id"),dir=op.getString("direction"),who=op.getString("person"),item=op.getString("title");
                    check(id.matches("(AC-ZY-|LOC-)[a-zA-Z0-9-]{3,90}")&&("应收".equals(dir)||"应付".equals(dir)));
                    check(who.matches("[^|｜]{1,40}")&&item.matches("[^|｜]{1,200}")&&op.getDouble("amount")>0);
                    put(requests,s,row,1,who,item);
                    String c=currency(op);
                    if(foreign(op)){
                        double units=op.getDouble("nativeAmount"),fx=op.getDouble("bookFx");
                        unit(c,units);rate(fx);
                        double total=java.math.BigDecimal.valueOf(units).multiply(java.math.BigDecimal.valueOf(fx))
                            .setScale(2,java.math.RoundingMode.HALF_UP).doubleValue();
                        check(total==op.getDouble("amount"));
                        if(!c.equals("JPY"))check(op.getString("note").startsWith("[FX "+c+" "+decimal(units)+" "+rate(fx)+"] "));
                    }
                    if(c.equals("JPY")){
                        put(requests,s,row,7,dir);
                        put(requests,s,row,9,op.getDouble("nativeAmount"),op.getDouble("bookFx"));
                    }else put(requests,s,row,7,dir,op.getDouble("amount"));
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
                        if(shared(op))splitInputs(requests,s,row,cells,op);
                        else check(Arrays.asList("支出","收入","退款","利息","手续费","转账","还款").contains(type));
                    }
                    check(op.getDouble("amount")>0);
                    if(foreign(op)){
                        check(!id.startsWith("XY-"));
                        String c=currency(op);unit(c,op.getDouble("amount"));
                        String fx=rate(op.getDouble("bookFx"));
                        writable(protect,row,11);
                        JSONObject cell=cells.getJSONObject(11);
                        String prior=cell.getJSONObject("userEnteredValue").getString("formulaValue");
                        check(!cell.has("note")&&prior.startsWith("=IF(LEFT(P"+row+",2)=\"L-\",S"+row+",IF(OR(A"+row+"=\"\",K"+row+"=\"\"),\"\",IF(K"+row+"=\"CNY\",1,")
                            &&prior.contains("'收盘跟踪'!")&&prior.contains("SWITCH(K"+row+",\"USD\",1,\"HKD\",2,\"JPY\",3)"));
                        formula(requests,s,row,12,"=IF(K"+row+"=\""+c+"\","+fx+",\"\")");
                        if(payment){
                            writable(protect,row,7);
                            JSONObject h=cells.getJSONObject(7);check(!h.has("note"));
                            formula(requests,s,row,8,paymentStatus(row,op,h.getJSONObject("userEnteredValue").getString("formulaValue")));
                        }
                    }
                    if(op.has("incoming"))crossTransfer(requests,s,row,cells,protect,op);
                    put(requests,s,row,1,op.getInt("date"),op.getString("account"),op.getDouble("amount"),op.getString("type"),op.getString("target"),op.getString("memo"));
                    put(requests,s,row,16,op.getString("id"));
                    if(op.has("category"))put(requests,s,row,22,op.getString("category"));
                }else{
                    String id=op.getString("id"),status=op.getString("status");
                    check(id.matches("[0-9]{19}")&&Arrays.asList("已到账","待发货","已发货").contains(status));
                    if(fresh){
                        check(row>5&&op.getInt("qty")>0&&op.getDouble("gross")>0);
                        copy(requests,s,row,1,16,"PASTE_FORMAT");
                        copy(requests,s,row,1,16,"PASTE_DATA_VALIDATION");
                        copy(requests,s,row,2,2,"PASTE_FORMULA");copy(requests,s,row,5,5,"PASTE_FORMULA");copy(requests,s,row,12,12,"PASTE_FORMULA");
                        check(Arrays.asList("普通","鱼小铺","无忧卖").contains(op.getString("tier")));
                        formula(requests,s,row,11,"=IF(ISNUMBER(I"+row+"),SWITCH(J"+row+",\"普通\",$H$2,\"鱼小铺\",$I$2,\"无忧卖\",2%,\"\"),\"\")");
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
                }catch(Invalid error){
                    throw new Invalid(title+" 第 "+row+" 行",error);
                }catch(org.json.JSONException error){
                    throw new Invalid(title+" 第 "+row+" 行缺少预期字段或公式");
                }
            }
        }
        check(targets.isEmpty(),"未返回全部待核对行");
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
            check(count==1,"闲鱼订单与到账流水未一一配对");
        }
        return requests;
    }
}
