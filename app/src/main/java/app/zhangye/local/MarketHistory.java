package app.zhangye.local;

import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;
import org.json.*;

/** A bounded series per public symbol. No holdings, cash, account or date sent. */
final class MarketHistory {
    private static final Pattern FX=Pattern.compile("fx(?:USD|HKD|JPY|KRW)");
    private static final Pattern DAY=Pattern.compile("<tr><td>(20\\d\\d-\\d\\d-\\d\\d)</td><td>23:00:00</td><td>([0-9.]{1,15})</td></tr>");
    // This is a Beijing 23:00 sample of the bank's spot sell column, not
    // the bank's closing price. Never substitute another hour or a cash rate.
    static String dailySell(String key,String html){
        if(!FX.matcher(key).matches())return "";
        String c=key.substring(2),name=c.equals("USD")?"美元":c.equals("JPY")?"日元":c.equals("HKD")?"港币":"韩元";
        if(!html.contains("<title>中国银行"+name+"外汇牌价")||!html.contains("（"+c+"）"))return "";
        int start=html.indexOf("<table>"),end=html.indexOf("</table>",start);
        if(start<0||end<=start||end-start>12000)return "";
        String table=html.substring(start,end).replaceAll("<!-- -->|\\s+","");
        if(!table.startsWith("<table><caption>现汇卖出价当日最后采样价（北京时间，由新到旧）</caption>"
          +"<thead><tr><thscope=\"col\">日期</th><thscope=\"col\">最后采样时间</th><thscope=\"col\">现汇卖出价</th></tr></thead><tbody>"))return "";
        Matcher m=DAY.matcher(table);
        StringBuilder out=new StringBuilder();
        Set<String> dates=new HashSet<>();
        while(m.find()){
            if(!dates.add(m.group(1))||dates.size()>31||!Quotes.price(m.group(2)))return "";
            out.append(key).append('|').append(m.group(1)).append('|').append(m.group(2)).append('\n');
        }
        return out.toString();
    }
    static String fetch(String symbols) throws Exception {
        return fetch(symbols,50);
    }
    static String fetch(String symbols,int size) throws Exception {
        if(size<50||size>300||size%50!=0)return "";
        if(symbols==null||symbols.length()>1500)return "";
        Set<String> keys=new LinkedHashSet<>();
        for(String code:symbols.split(",")){
            if(!(Quotes.SYMBOL.matcher(code).matches()||FX.matcher(code).matches())||!keys.add(code)||keys.size()>68)return "";
        }
        if(keys.isEmpty())return "";
        List<String> us=new ArrayList<>();
        Map<String,String> listings=new HashMap<>();
        for(String k:keys)if(k.startsWith("us"))us.add(k);
        if(!us.isEmpty())try{
            String feed=Quotes.get("https://qt.gtimg.cn/q="+String.join(",",us),"GBK");
            Matcher m=Pattern.compile("v_(us[A-Z]{1,6})=\"[^~\"]+~[^~\"]+~([A-Z]{1,6}\\.([A-Z]{1,4}))~").matcher(feed);
            while(m.find())if(m.group(2).startsWith(m.group(1).substring(2)+"."))listings.put(m.group(1),"us"+m.group(2));
        }catch(java.io.IOException ignored){}
        List<Callable<String>> tasks=new ArrayList<>();
        for(String k:keys)tasks.add(()->{
            String code=k.substring(2);
            if(FX.matcher(k).matches()){
                return dailySell(k,Quotes.get("https://www.huilv8.com/waihuipaijia/boc/"+code.toLowerCase(Locale.ROOT),"UTF-8"));
            }
            if(k.startsWith("jj")){
                String url="https://api.fund.eastmoney.com/f10/lsjz?fundCode="+code+"&pageSize=20&pageIndex=";
                StringBuilder series=new StringBuilder();
                for(int page=1;page<=3;page++){
                    try{
                        JSONObject body=new JSONObject(Quotes.get(url+page,"UTF-8"));
                        if(body.getInt("PageIndex")!=page)break;
                        String rows=parse(k,body);
                        if(rows.isEmpty())break;
                        series.append(rows);
                        if(body.optInt("TotalCount")<=page*20)break;
                    }catch(Exception ex){break;}
                }
                return series.toString();
            }
            if(k.startsWith("wm")){
                // The bank can cap a requested page at ten rows. Stop at the
                // opening window, a repeated page or the first unavailable page.
                String url="https://www.bocwm.cn/webApi/cms/productNetWorth/getNetWorthByCode?productCode="+code+"&pageNo=";
                Set<String> seen=new LinkedHashSet<>();
                int received=0;
                for(int page=1;page<=6&&seen.size()<Math.min(size,60);page++){
                    try{
                        JSONObject body=new JSONObject(Quotes.get(url+page+"&pageSize=10","UTF-8"));
                        String rows=parse(k,body);
                        if(rows.isEmpty()||!seen.addAll(Arrays.asList(rows.split("\\n"))))break;
                        received+=body.getJSONArray("data").length();
                        if(received>=body.optInt("total",Integer.MAX_VALUE))break;
                    }catch(Exception unavailable){break;}
                }
                return seen.isEmpty()?"":String.join("\n",seen)+"\n";
            }
            String symbol=k.startsWith("us")?listings.get(k):k;
            if(symbol==null)return "";
            String url="https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param="+symbol+",day,,,"+size+",";
            return parse(symbol,new JSONObject(Quotes.get(url,"UTF-8")));
        });
        ExecutorService pool=Executors.newFixedThreadPool(5);
        StringBuilder output=new StringBuilder();
        try{
            for(Future<String> r:pool.invokeAll(tasks,40,TimeUnit.SECONDS)){
                try{if(!r.isCancelled())output.append(r.get());}
                catch(ExecutionException|CancellationException skip){}
            }
        }finally{pool.shutdownNow();}
        return output.toString();
    }
    static String parse(String symbol,JSONObject root)throws Exception {
        String key=symbol.matches("us[A-Z]{1,6}\\.[A-Z]{1,4}")?symbol.split("\\.")[0]:symbol;
        if(!Quotes.SYMBOL.matcher(key).matches())return "";
        StringBuilder out=new StringBuilder();
        String code=key.substring(2);
        if(key.startsWith("jj")){
            if(root.getInt("ErrCode")!=0)return "";
            JSONArray list=root.getJSONObject("Data").getJSONArray("LSJZList");
            if(list.length()>20)return "";
            for(int i=0;i<list.length();i++){
                JSONObject item=list.getJSONObject(i);
                point(out,key,item.getString("FSRQ"),item.getString("DWJZ"));
            }
        }else if(key.startsWith("wm")){
            if(root.getInt("code")!=200||!root.getBoolean("result"))return "";
            JSONArray list=root.getJSONArray("data");
            if(list.length()>100)return "";
            for(int i=0;i<list.length();i++){
                JSONObject item=list.getJSONObject(i);
                if(code.equals(item.optString("productCode"))&&"USD".equals(item.optString("currency")))
                    point(out,key,item.getString("releaseDate"),item.getString("shareNetWorth"));
            }
        }else{
            if(root.getInt("code")!=0)return "";
            JSONArray list=root.getJSONObject("data").getJSONObject(symbol).getJSONArray("day");
            if(list.length()>300)return "";
            for(int i=0;i<list.length();i++){
                JSONArray item=list.getJSONArray(i);
                point(out,key,item.getString(0),item.getString(2));
            }
        }
        return out.toString();
    }
    private static void point(StringBuilder target,String key,String date,String price) {
        if(date.matches("20[0-9]{2}-[0-9]{2}-[0-9]{2}")&&Quotes.price(price))
            target.append(key).append('|').append(date).append('|').append(price).append('\n');
    }
}
