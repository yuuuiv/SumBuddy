package app.zhangye.local;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.util.*;
import java.util.regex.*;
import org.json.*;

// Only follow the template's same-workbook, single-row references. Never open
// URLs from cells. The WebView receives just a verified rate beside the note.
final class LinkedFx {
    private static final Pattern CAPTION=Pattern.compile(
        "^((?:[1-9]\\d{0,2}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?)\\s+(HKD|USD|KRW)\\s*·\\s*暂折\\s*↗$");
    private static final Pattern REF=Pattern.compile("^=-?'((?:[^'\\r\\n]|''){1,150})'!\\$?G\\$?([1-9]\\d{0,6})$");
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
        final double units,total;
        final int row;
        final long gid;
        Link(String owner,String title,String direction,double total,String note,String h,String q)throws Exception{
            Matcher caption=CAPTION.matcher(note),ref=REF.matcher(h),link=LINK.matcher(q);
            check(caption.matches()&&ref.matches()&&link.matches()&&ref.group(2).equals(link.group(2))
                &&note.equals(link.group(3))&&!owner.isEmpty()&&total>0);
            sheet=ref.group(1).replace("''","'");row=Integer.parseInt(ref.group(2));gid=Long.parseLong(link.group(1));
            currency=caption.group(2);units=Double.parseDouble(caption.group(1).replace(",",""));
            check(units>0&&units<1e10&&(!currency.equals("KRW")||units==Math.rint(units)));
            this.owner=owner;this.title=title;this.direction=direction;this.total=total;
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
                    check(owner.equals(value(cells,0).optString("stringValue"))&&!item.isEmpty()&&title.endsWith(item)
                        &&direction.equals(value(cells,2).optString("stringValue"))&&currency.equals(value(cells,3).optString("stringValue"))
                        &&units==value(cells,4).getDouble("numberValue"));
                    double rate=value(cells,5).getDouble("numberValue"),signed=value(cells,6).getDouble("numberValue");
                    check(rate>0&&rate<10000&&BigDecimal.valueOf(rate).stripTrailingZeros().scale()<=9
                        &&signed==("应收".equals(direction)?total:-total)
                        &&BigDecimal.valueOf(rate).multiply(BigDecimal.valueOf(units)).setScale(2,RoundingMode.HALF_UP).doubleValue()==total);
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
        String query="?fields="+URLEncoder.encode("sheets(properties(sheetId,title),data(startRow,rowData(values(effectiveValue))))","UTF-8");
        Set<String> ranges=new LinkedHashSet<>();
        for(Link ref:refs)ranges.add(range(ref.sheet,ref.row,"A","G"));
        return api.get(query+String.join("",ranges));
    }
    // The comparison baseline is re-read immediately before every approved write.
    static void attach(SheetRequests.Read api,JSONArray friends)throws Exception{
        List<Integer> rows=new ArrayList<>();
        for(int i=1;i<friends.length();i++){
            JSONArray r=friends.optJSONArray(i);
            if(r==null||r.optDouble(7,0)<=0||r.optDouble(8,0)!=0||r.optDouble(9,0)!=0||
                (!r.isNull(14)&&!r.optString(14).isEmpty())||r.isNull(24)||r.optString(24).isEmpty()||!CAPTION.matcher(r.optString(16)).matches())continue;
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
                refs.put(i,new Link(r.getString(0),r.getString(1),r.getString(6),r.getDouble(7),r.getString(16),f.getString(0),f.getString(9)));
            }
            if(refs.isEmpty())continue;
            JSONObject source=originals(api,refs.values());
            for(Map.Entry<Integer,Link> entry:refs.entrySet())
                friends.getJSONArray(entry.getKey()).put(25,entry.getValue().verify(source));
        }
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
