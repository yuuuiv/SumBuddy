package app.zhangye.local;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.util.*;
import java.util.regex.*;
import org.json.*;

// Only follow the template's same-workbook, single-row references. Never open
// URLs from cells. Send the verified rate and its location, not the source row.
final class LinkedFx {
    private static final Pattern CAPTION=Pattern.compile(
        "^((?:[1-9]\\d{0,2}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)\\s+(HKD|USD|KRW)\\s*·\\s*暂折\\s*↗$");
    private static final Pattern REF=Pattern.compile("^=-?'((?:[^'\\r\\n]|''){1,150})'!\\$?G\\$?([1-9]\\d{0,6})$");
    private static final Pattern YEN=Pattern.compile("^='((?:[^'\\r\\n]|''){1,150})'!\\$?E\\$?([1-9]\\d{0,6})$");
    private static final Pattern LINK=Pattern.compile(
        "^=HYPERLINK\\(\"#gid=(\\d{1,10})&range=A([1-9]\\d{0,6}):G\\2\",\\s*\"([^\"]+)\"\\)$",Pattern.CASE_INSENSITIVE);
    private static void check(boolean ok)throws SheetSession.Problem{
        if(!ok)throw new SheetSession.Problem("外币往来与关联分摊行不符，请核对币种、原币金额和汇率。");
    }
    private static String range(String title,int row,String first,String last)throws Exception{
        return "&ranges="+URLEncoder.encode("'"+title.replace("'","''")+"'!"+first+row+":"+last+row,"UTF-8");
    }
    private static final class Link {
        final String owner,title,direction,currency,sheet;
        final double units,total,expectedRate;
        final int row;
        final long gid;
        boolean literal;
        Link(String owner,String title,String direction,double total,String note,String h,String q)throws Exception{
            Matcher caption=CAPTION.matcher(note),ref=REF.matcher(h),link=LINK.matcher(q);
            check(caption.matches()&&ref.matches()&&link.matches()&&ref.group(2).equals(link.group(2))
                &&note.equals(link.group(3))&&!owner.isEmpty()&&total>0);
            sheet=ref.group(1).replace("''","'");row=Integer.parseInt(ref.group(2));gid=Long.parseLong(link.group(1));
            currency=caption.group(2);units=Double.parseDouble(caption.group(1).replace(",",""));
            check(units>0&&units<1e10&&(!currency.equals("KRW")||units==Math.rint(units)));
            this.owner=owner;this.title=title;this.direction=direction;this.total=total;expectedRate=0;
        }
        Link(String owner,String title,String direction,double total,String note,String i,String j,String q,double units,double rate)throws Exception{
            Matcher ref=YEN.matcher(i),link=LINK.matcher(q);
            check(ref.matches()&&link.matches()&&ref.group(2).equals(link.group(2))&&note.equals(link.group(3)));
            String prefix="='"+ref.group(1)+"'!";
            check(j.equals(prefix+"$F$"+ref.group(2))||j.equals(prefix+"F"+ref.group(2)));
            check(!owner.isEmpty()&&total>0&&units>0&&units==Math.rint(units)&&rate>0);
            sheet=ref.group(1).replace("''","'");row=Integer.parseInt(ref.group(2));gid=Long.parseLong(link.group(1));
            currency="JPY";this.units=units;this.owner=owner;this.title=title;
            this.direction=direction;this.total=total;expectedRate=rate;
        }
        JSONObject location()throws Exception{
            return new JSONObject().put("sheet",sheet).put("row",row).put("gid",gid);
        }
        double verify(JSONObject json)throws Exception{
            JSONArray pages=json.getJSONArray("sheets");
            for(int i=0;i<pages.length();i++){
                JSONObject page=pages.getJSONObject(i),p=page.getJSONObject("properties");
                if(p.getLong("sheetId")!=gid||!sheet.equals(p.getString("title")))continue;
                JSONArray data=page.getJSONArray("data");
                for(int j=0;j<data.length();j++){
                    JSONObject block=data.getJSONObject(j);
                    if(block.optInt("startRow")+1!=row)continue;
                    JSONArray cells=block.getJSONArray("rowData").getJSONObject(0).getJSONArray("values");
                    String item=value(cells,1).optString("stringValue");
                    boolean matches=title.endsWith(item);
                    if(expectedRate>0&&item.contains(" · "))matches|=title.endsWith(" · "+item.substring(0,item.indexOf(" · ")));
                    check(owner.equals(value(cells,0).optString("stringValue"))&&!item.isEmpty()&&matches
                        &&direction.equals(value(cells,2).optString("stringValue"))&&currency.equals(value(cells,3).optString("stringValue"))
                        &&units==value(cells,4).getDouble("numberValue"));
                    double rate=value(cells,5).getDouble("numberValue"),signed=value(cells,6).getDouble("numberValue");
                    check((expectedRate==0||expectedRate==rate)&&rate>0&&rate<10000&&BigDecimal.valueOf(rate).stripTrailingZeros().scale()<=9
                        &&signed==("应收".equals(direction)?total:-total)
                        &&BigDecimal.valueOf(rate).multiply(BigDecimal.valueOf(units)).setScale(2,RoundingMode.HALF_UP).doubleValue()==total);
                    JSONObject fx=cells.getJSONObject(5),entered=fx.optJSONObject("userEnteredValue");
                    String code=("应收".equals(direction)?"=":"=-")+"ROUND(E"+row+"*F"+row+",2)";
                    JSONObject result=cells.getJSONObject(6).optJSONObject("userEnteredValue");
                    literal=entered!=null&&entered.optDouble("numberValue")==rate&&!fx.has("note")&&!fx.has("chipRuns")
                        &&result!=null&&code.equals(result.optString("formulaValue"));
                    if(literal)try{SheetRequests.writable(page.optJSONArray("protectedRanges"),row,5);}
                    catch(SheetRequests.Invalid denied){literal=false;}
                    return rate;
                }
            }
            throw new SheetRequests.Invalid();
        }
    }
    private static JSONObject value(JSONArray cells,int col)throws Exception{
        return cells.getJSONObject(col).getJSONObject("effectiveValue");
    }
    private static JSONObject originals(SheetRequests.Read api,Collection<Link> refs)throws Exception{
        String query="?fields="+URLEncoder.encode("sheets(properties(sheetId,title),protectedRanges(range,warningOnly),data(startRow,rowData(values(effectiveValue,userEnteredValue,note,chipRuns))))","UTF-8");
        Set<String> ranges=new LinkedHashSet<>();
        for(Link ref:refs)ranges.add(range(ref.sheet,ref.row,"A","G"));
        return api.get(query+String.join("",ranges));
    }
    // The comparison baseline is re-read immediately before every approved write.
    static void attach(SheetRequests.Read api,JSONArray friends)throws Exception{
        List<Integer> rows=new ArrayList<>();
        for(int i=1;i<friends.length();i++){
            JSONArray r=friends.optJSONArray(i);
            if(r==null||(!r.isNull(14)&&!r.optString(14).isEmpty())||r.isNull(24)||r.optString(24).isEmpty())continue;
            boolean caption=r.optDouble(7,0)>0&&r.optDouble(8,0)==0&&r.optDouble(9,0)==0&&CAPTION.matcher(r.optString(16)).matches();
            boolean yen=r.optDouble(7,0)==0&&r.optDouble(8,0)>0&&r.optDouble(9,0)>0&&
                r.optString(17,"").isEmpty()&&r.optString(16).endsWith("↗");
            if(!caption&&!yen)continue;
            rows.add(i);
        }
        for(int offset=0;offset<rows.size();offset+=12){
            List<Integer> group=rows.subList(offset,Math.min(offset+12,rows.size()));
            StringBuilder q=new StringBuilder("/values:batchGet?valueRenderOption=FORMULA");
            for(int i:group)q.append(range("朋友往来",i+5,"H","Q"));
            JSONArray formulas=api.get(q.toString()).getJSONArray("valueRanges");
            check(formulas.length()==group.size());
            Map<Integer,Link> refs=new LinkedHashMap<>();
            for(int j=0;j<group.size();j++){
                int i=group.get(j);
                JSONArray r=friends.getJSONArray(i),f=formulas.getJSONObject(j).getJSONArray("values").getJSONArray(0);
                if(!f.optString(9).startsWith("="))continue;
                if(r.optDouble(8,0)>0){
                    if(!YEN.matcher(f.optString(1)).matches()||!LINK.matcher(f.optString(9)).matches())continue;
                    refs.put(i,new Link(r.getString(0),r.getString(1),r.getString(6),Math.abs(r.getDouble(10)),r.getString(16),
                        f.getString(1),f.getString(2),f.getString(9),r.getDouble(8),r.getDouble(9)));
                }else refs.put(i,new Link(r.getString(0),r.getString(1),r.getString(6),r.getDouble(7),r.getString(16),f.getString(0),f.getString(9)));
            }
            if(refs.isEmpty())continue;
            JSONObject source=originals(api,refs.values());
            for(Map.Entry<Integer,Link> entry:refs.entrySet()){
                Link ref=entry.getValue();
                JSONArray row=friends.getJSONArray(entry.getKey());
                double rate=ref.verify(source);
                if(ref.expectedRate==0)row.put(25,rate);
                if(ref.literal)row.put(26,ref.location());
            }
        }
    }
    private static String formula(JSONArray cells,int col)throws Exception{
        return cells.getJSONObject(col).getJSONObject("userEnteredValue").getString("formulaValue");
    }
    // Only the exact, verified F cell can change. Both the link and original inputs
    // must still match the preview. The formulas on the friends tab stay intact.
    static int sourceSheet(SheetRequests.Read api,JSONArray cells,JSONObject op)throws Exception{
        JSONObject prior=op.getJSONObject("prior"),where=op.getJSONObject("link");
        String owner=value(cells,0).getString("stringValue"),title=value(cells,1).getString("stringValue");
        String dir=value(cells,6).getString("stringValue"),note=value(cells,16).getString("stringValue");
        double total=Math.abs(value(cells,10).getDouble("numberValue"));
        Link ref="JPY".equals(op.getString("ccy"))?
            new Link(owner,title,dir,total,note,formula(cells,8),formula(cells,9),formula(cells,16),
                value(cells,8).getDouble("numberValue"),value(cells,9).getDouble("numberValue")):
            new Link(owner,title,dir,total,note,formula(cells,7),formula(cells,16));
        check(ref.gid==where.getLong("gid")&&ref.gid<=Integer.MAX_VALUE&&ref.sheet.equals(where.getString("sheet"))
            &&ref.row==where.getInt("row")&&!ref.sheet.equals("朋友往来")&&op.getString("key").equals(op.getString("id"))
            &&op.getString("key").equals(value(cells,24).getString("stringValue"))&&ref.currency.equals(op.getString("ccy"))
            &&ref.units==op.getDouble("nativeAmount")&&total==prior.getDouble("amount")
            &&owner.equals(op.getString("person"))&&title.equals(op.getString("title"))&&dir.equals(op.getString("direction"))
            &&note.equals(op.getString("note"))&&ref.verify(originals(api,Collections.singletonList(ref)))==prior.getDouble("bookFx")
            &&ref.literal);
        return (int)ref.gid;
    }
    static void checkPayment(SheetRequests.Read api,JSONArray cells,JSONObject op)throws Exception{
        Link ref=new Link(value(cells,0).getString("stringValue"),value(cells,1).getString("stringValue"),
            value(cells,6).getString("stringValue"),value(cells,7).getDouble("numberValue"),
            value(cells,16).getString("stringValue"),cells.getJSONObject(7).getJSONObject("userEnteredValue").getString("formulaValue"),
            cells.getJSONObject(16).getJSONObject("userEnteredValue").getString("formulaValue"));
        check(op.getString("target").equals(value(cells,24).getString("stringValue"))
            &&op.getString("type").equals("应收".equals(ref.direction)?"往来收款":"往来付款")
            &&ref.currency.equals(op.getString("ccy"))&&ref.units==op.getDouble("projectUnits")
            &&ref.verify(originals(api,Collections.singletonList(ref)))==op.getDouble("projectFx"));
    }
}
