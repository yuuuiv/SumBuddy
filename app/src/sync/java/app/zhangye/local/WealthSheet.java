package app.zhangye.local;

import java.net.URLEncoder;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.*;

/** Explicit, read-only preview. Never expose a whole row or unrelated account notes. */
final class WealthSheet {
    private static final Pattern REF=Pattern.compile("工银披露页\\s*ID\\s*(\\d{22})，登记编码\\s*(Z\\d{13})");
    private static final Pattern TERMS=Pattern.compile("^((?:20\\d\\d[/.年-])?\\d{1,2}[/.月-]\\d{1,2}日?\\s*开立[，, ]+\\s*\\d{1,3}\\s*个月).{0,50}?(预计利息\\s*[0-9.]+\\s*(?:美元|人民币|港元|元|USD|CNY|HKD))");
    private static JSONObject cell(JSONArray rows,int index,int col){
        JSONObject row=rows.optJSONObject(index);
        JSONArray cells=row==null?null:row.optJSONArray("values");
        return cells==null?null:cells.optJSONObject(col);
    }
    private static JSONObject value(JSONArray rows,int index,int col){
        JSONObject c=cell(rows,index,col),v=c==null?null:c.optJSONObject("effectiveValue");
        return v==null?new JSONObject():v;
    }
    private static String text(JSONArray rows,int index,int col){
        return value(rows,index,col).optString("stringValue","");
    }
    private static double number(JSONArray rows,int index,int col){
        return value(rows,index,col).optDouble("numberValue",0);
    }
    static JSONObject read(SheetSession.Api api)throws Exception{
        StringBuilder q=new StringBuilder("?");
        for(String range:new String[]{"'账户余额'!A7:F100","'账户余额'!L7:M100","'持仓明细'!B5:N100"})
            q.append("ranges=").append(URLEncoder.encode(range,"UTF-8")).append("&");
        q.append("fields=").append(URLEncoder.encode("sheets(properties(title),data(startColumn,rowData(values(effectiveValue,note))))","UTF-8"));
        return extract(api.send(q.toString(),null));
    }
    static JSONObject extract(JSONObject raw)throws Exception{
        JSONArray sheets=raw.getJSONArray("sheets"),names=null,terms=null,products=null;
        for(int i=0;i<sheets.length();i++){
            JSONObject sheet=sheets.getJSONObject(i);
            String title=sheet.getJSONObject("properties").getString("title");
            JSONArray blocks=sheet.getJSONArray("data");
            for(int j=0;j<blocks.length();j++){
                JSONObject block=blocks.getJSONObject(j);
                int col=block.optInt("startColumn",0);
                if("账户余额".equals(title)&&col==0)names=block.optJSONArray("rowData");
                if("账户余额".equals(title)&&col==11)terms=block.optJSONArray("rowData");
                if("持仓明细".equals(title)&&col==1)products=block.optJSONArray("rowData");
            }
        }
        if(names==null||terms==null||products==null||!"记账账户".equals(text(names,0,0))||
           !"到期日".equals(text(terms,0,0))||!"来源及备注".equals(text(terms,0,1)))
            throw new SheetSession.Problem("未找到匹配的定存和持仓明细表头。");
        JSONArray deposits=new JSONArray(),funds=new JSONArray();
        for(int i=1;i<names.length();i++){
            if(!"定期存款".equals(text(names,i,2))||number(names,i,5)<=0)continue;
            String source=text(terms,i,1);
            Matcher m=TERMS.matcher(source);
            String hint=m.find()&&source.indexOf("预计利息")==source.lastIndexOf("预计利息")?m.group(1)+" "+m.group(2):"";
            deposits.put(new JSONObject().put("name",text(names,i,0)).put("ccy",text(names,i,4))
                .put("principal",number(names,i,5)).put("end",number(terms,i,0)).put("terms",hint));
        }
        for(int i=0;i<products.length();i++){
            if(!"中国工商银行".equals(text(products,i,12))||!"USD".equals(text(products,i,3))||
               !text(products,i,1).startsWith("工银理财"))continue;
            JSONObject code=cell(products,i,0);
            Matcher ref=REF.matcher(code==null?"":code.optString("note",""));
            JSONObject item=new JSONObject().put("c",text(products,i,0)).put("n",text(products,i,1))
                .put("q",number(products,i,2)).put("p",number(products,i,4)).put("total",number(products,i,5))
                .put("date",number(products,i,10)).put("bank",text(products,i,12));
            if(ref.find())item.put("disclosure",ref.group(1)).put("registration",ref.group(2));
            funds.put(item);
        }
        return new JSONObject().put("deposits",deposits).put("products",funds);
    }
}
