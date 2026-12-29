package app.zhangye.local;

import java.net.URLEncoder;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.*;

/** Explicit, read-only preview. Never expose a whole row or unrelated account notes. */
final class WealthSheet {
    private static final Pattern REF=Pattern.compile("工银披露页\\s*ID\\s*(\\d{22})，登记编码\\s*(Z\\d{13})");
    private static final Pattern BUY=Pattern.compile("购买日 (20\\d\\d-\\d\\d-\\d\\d)，确认日 (20\\d\\d-\\d\\d-\\d\\d)，本金 USD ([0-9.]{1,15})，确认份额 ([0-9.]{1,15})，确认净值 ([0-9.]{1,12})");
    private static final Pattern SUBSCRIPTION=Pattern.compile("申请日 (20\\d\\d-\\d\\d-\\d\\d)，确认日 (20\\d\\d-\\d\\d-\\d\\d)，本金 CNY (\\d+\\.\\d+)，份额 (\\d+\\.\\d+)，净值 (\\d+\\.\\d+)");
    private static final Pattern STATEMENT=Pattern.compile("申购日 (20\\d\\d-\\d\\d-\\d\\d)，本金 USD (\\d+\\.\\d+)。银行持仓详情[\\s　]*份额 (\\d+\\.\\d+)，净值日 (20\\d\\d-\\d\\d-\\d\\d)，单位净值 (\\d+\\.\\d+)，参考市值 USD (\\d+\\.\\d+)，持仓收益 USD (-?\\d+\\.\\d+)，收益日 (20\\d\\d-\\d\\d-\\d\\d)，最新收益 USD (-?\\d+\\.\\d+)");
    private static final Pattern INTEREST=Pattern.compile("证券账户结息 (20\\d\\d-\\d\\d-\\d\\d)，金额 CNY (\\d{1,9}\\.\\d\\d)");
    private static final Pattern DIVIDEND=Pattern.compile("股息到账 (20\\d\\d-\\d\\d-\\d\\d)，金额 (CNY|USD) (\\d{1,9}\\.\\d\\d)");
    private static final Pattern FUND=Pattern.compile("余额宝基金 (20\\d\\d-\\d\\d-\\d\\d)，([一-龥A-Za-z0-9·]{2,32})，金额 CNY (\\d{1,9}\\.\\d\\d)，七日年化 (\\d{1,2}\\.\\d{1,6})%");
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
        String fields="fields="+URLEncoder.encode("sheets(properties(title),data(startColumn,rowData(values(effectiveValue,note))))","UTF-8");
        String optional="ranges="+URLEncoder.encode("'收支流水'!A5:D1205","UTF-8")+"&"+"ranges="+URLEncoder.encode("'收盘跟踪'!B14:D450","UTF-8")+"&ranges="+URLEncoder.encode("'收盘跟踪'!Q14:AB450","UTF-8")+"&";
        try{return extract(api.send(q.toString()+optional+fields,null));}
        catch(SheetSession.Rejected e){
            if(e.status!=400)throw e;
            return extract(api.send(q.toString()+fields,null));
        }
    }
    private static JSONArray fixings(JSONArray capital,JSONArray fx)throws Exception{
        JSONArray out=new JSONArray();
        if(capital==null||fx==null||!"记录时间".equals(text(capital,0,0))||!"净资产".equals(text(capital,0,2)))return out;
        String[] headers={"USD 汇率","HKD 汇率","JPY 汇率","","美元净额","港元净额","日元净额","","中行牌价时间","","KRW 现钞汇率","韩元净额"};
        if("KRW 汇率".equals(text(fx,0,10)))headers[10]="KRW 汇率";
        for(int j=0;j<headers.length;j++)if(!headers[j].isEmpty()&&!headers[j].equals(text(fx,0,j)))return out;
        for(int i=1;i<fx.length();i++){
            double date=number(fx,i,8);
            if(date<=0||number(capital,i,0)<date)continue;
            JSONObject item=new JSONObject().put("at",date).put("net",number(capital,i,2));
            int j=0;
            for(String code:new String[]{"USD","HKD","JPY","KRW"}){
                int amount=j==3?11:j+4;
                double rate=number(fx,i,j==3?10:j);
                if(rate>0&&value(fx,i,amount).has("numberValue"))
                    item.put(code,new JSONArray().put(rate).put(number(fx,i,amount)));
                j++;
            }
            if(item.length()>2)out.put(item);
        }
        return out;
    }
    static JSONObject extract(JSONObject raw)throws Exception{
        JSONArray sheets=raw.getJSONArray("sheets"),names=null,terms=null,products=null,fx=null,capital=null,ledger=null;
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
                if("收盘跟踪".equals(title)&&col==1)capital=block.optJSONArray("rowData");
                if("收支流水".equals(title)&&col==0)ledger=block.optJSONArray("rowData");
                if("收盘跟踪".equals(title)&&col==16)fx=block.optJSONArray("rowData");
            }
        }
        if(names==null||terms==null||products==null||!"记账账户".equals(text(names,0,0))||
           !"到期日".equals(text(terms,0,0))||!"来源及备注".equals(text(terms,0,1)))
            throw new SheetSession.Problem("未找到匹配的定存和持仓明细表头。");
        JSONArray deposits=new JSONArray(),funds=new JSONArray(),payouts=new JSONArray(),wallet=new JSONArray(),costs=new JSONArray(),origins=new JSONArray(),dividends=new JSONArray();
        if(ledger!=null&&"日期".equals(text(ledger,0,0))&&"账户".equals(text(ledger,0,1))&&
           "原币金额".equals(text(ledger,0,2))&&"类型".equals(text(ledger,0,3))){
            for(int i=1;i<ledger.length();i++){
                String account=text(ledger,i,1);
                if(!account.startsWith("余额宝")||!"利息".equals(text(ledger,i,3))||number(ledger,i,2)<=0)continue;
                payouts.put(new JSONObject().put("name",account).put("serial",number(ledger,i,0)).put("amount",number(ledger,i,2)));
            }
        }
        for(int i=1;i<names.length();i++){
            String account=text(names,i,0);
            JSONObject first=cell(names,i,0);
            String note=first==null?"":first.optString("note","");
            if("CNY".equals(text(names,i,4))&&"证券账户可取现金".equals(text(names,i,3))){
                Matcher interest=INTEREST.matcher(note);
                while(interest.find())payouts.put(new JSONObject().put("name",account).put("date",interest.group(1)).put("amount",Double.parseDouble(interest.group(2))));
            }
            if(account.startsWith("余额宝")&&"CNY".equals(text(names,i,4))){
                Matcher part=FUND.matcher(note);
                while(part.find())wallet.put(new JSONObject().put("name",account).put("date",part.group(1)).put("fund",part.group(2))
                    .put("amount",Double.parseDouble(part.group(3))).put("annual",Double.parseDouble(part.group(4))));
            }
            if(!"定期存款".equals(text(names,i,2))||number(names,i,5)<=0)continue;
            String source=text(terms,i,1);
            Matcher m=TERMS.matcher(source);
            String hint=m.find()&&source.indexOf("预计利息")==source.lastIndexOf("预计利息")?m.group(1)+" "+m.group(2):"";
            deposits.put(new JSONObject().put("name",text(names,i,0)).put("ccy",text(names,i,4))
                .put("principal",number(names,i,5)).put("end",number(terms,i,0)).put("terms",hint));
        }
        for(int i=0;i<products.length();i++){
            String ticker=text(products,i,0);
            JSONObject first=cell(products,i,0);
            String note=first==null?"":first.optString("note","");
            Matcher dividend=DIVIDEND.matcher(note);
            while(dividend.find())if(ticker.matches("[A-Z]{1,6}|\\d{6}\\.(SH|SZ)"))
                dividends.put(new JSONObject().put("c",ticker).put("date",dividend.group(1))
                    .put("ccy",dividend.group(2)).put("amount",Double.parseDouble(dividend.group(3))));
            Matcher sub=SUBSCRIPTION.matcher(note),bank=STATEMENT.matcher(note);
            if(ticker.matches("\\d{6}")&&sub.find())
                origins.put(new JSONObject().put("c",ticker).put("order",sub.group(1)).put("start",sub.group(2))
                    .put("principal",Double.parseDouble(sub.group(3))).put("q",Double.parseDouble(sub.group(4))).put("price",Double.parseDouble(sub.group(5))));
            if(ticker.matches("[A-Z0-9]{6,20}")&&bank.find())
                origins.put(new JSONObject().put("c",ticker).put("start",bank.group(1)).put("estimated",true)
                    .put("principal",Double.parseDouble(bank.group(2))).put("q",Double.parseDouble(bank.group(3)))
                    .put("at",bank.group(4)).put("nav",Double.parseDouble(bank.group(5))).put("value",Double.parseDouble(bank.group(6)))
                    .put("gain",Double.parseDouble(bank.group(7))).put("paid",bank.group(8)).put("payout",Double.parseDouble(bank.group(9))));
            if(ticker.matches("\\d{6}\\.(SH|SZ)")&&number(products,i,2)>0&&number(products,i,5)>0&&value(products,i,6).has("numberValue"))
                costs.put(new JSONObject().put("c",ticker).put("q",number(products,i,2)).put("amount",number(products,i,5)-number(products,i,6)));
            if(!"中国工商银行".equals(text(products,i,12))||!"USD".equals(text(products,i,3))||
               !text(products,i,1).startsWith("工银理财"))continue;
            JSONObject code=cell(products,i,0);
            Matcher ref=REF.matcher(code==null?"":code.optString("note",""));
            JSONObject item=new JSONObject().put("c",text(products,i,0)).put("n",text(products,i,1))
                .put("q",number(products,i,2)).put("p",number(products,i,4)).put("total",number(products,i,5))
                .put("date",number(products,i,10)).put("bank",text(products,i,12));
            if(ref.find())item.put("disclosure",ref.group(1)).put("registration",ref.group(2));
            Matcher buy=BUY.matcher(code==null?"":code.optString("note",""));
            if(buy.find())item.put("purchase",new JSONObject().put("order",buy.group(1)).put("start",buy.group(2))
                .put("principal",Double.parseDouble(buy.group(3))).put("q",Double.parseDouble(buy.group(4))).put("price",Double.parseDouble(buy.group(5))));
            funds.put(item);
        }
        return new JSONObject().put("deposits",deposits).put("products",funds)
            .put("basis",new JSONObject().put("dividends",dividends).put("origins",origins).put("wallet",wallet).put("interest",payouts).put("fixings",fixings(capital,fx)).put("costs",costs));
    }
}
