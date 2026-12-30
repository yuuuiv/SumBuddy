package app.zhangye.local;

import java.io.*;
import java.net.URL;
import java.nio.charset.Charset;
import java.util.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.*;
import org.json.*;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;

/** Public prices only. No identifiers, balances, cookies, raw HTML or executable feed data cross the bridge. */
final class Quotes {
    static final Pattern SYMBOL=Pattern.compile("(?:(?:sh|sz|jj)[0-9]{6}|us[A-Z]{1,6}|wm[A-Z0-9]{6,20})");
    private static final Pattern LINE=Pattern.compile("v_([A-Za-z0-9]+)=\"([^\"\\r\\n]{1,4096})\";");
    private static final Pattern ROW=Pattern.compile("(?is)<tr\\b[^>]*>(.*?)</tr>");
    private static final Pattern CELL=Pattern.compile("(?is)<td\\b[^>]*>(.*?)</td>");
    static String fetch(String symbols,boolean fx) {
        if(symbols==null||symbols.length()>1500)return "";
        Set<String> keys=new LinkedHashSet<>();
        for(String key:symbols.split(",")) {
            if(key.isEmpty())continue;
            if(!SYMBOL.matcher(key).matches()||keys.size()>=64)return "";
            keys.add(key);
        }
        List<java.util.concurrent.Callable<String>> calls=new ArrayList<>();
        if(fx)calls.add(()->bank(get("https://www.boc.cn/sourcedb/whpj/","UTF-8")));
        for(String group:new String[]{"cn","us","jj"}){
            List<String> subset=new ArrayList<>();
            for(String k:keys)if(k.startsWith(group)||(group.equals("cn")&&(k.startsWith("sh")||k.startsWith("sz"))))subset.add(k);
            if(group.equals("us")&&!subset.isEmpty()){
                List<String> ids=new ArrayList<>();
                for(String key:subset)for(int market:new int[]{105,106,107})ids.add(market+"."+key.substring(2));
                calls.add(()->east(get("https://push2.eastmoney.com/api/qt/ulist.np/get?secids="+String.join(",",ids)+"&fields=f2,f12,f13,f18,f124&fltt=2","UTF-8"),subset));
            }
            if(!subset.isEmpty())calls.add(()->equities(get("https://qt.gtimg.cn/q="+String.join(",",subset),"GBK"),subset));
        }
        int count=0;
        for(String key:keys)if(key.startsWith("wm")&&count++<3){
            calls.add(()->wealth(key,get("https://www.bocwm.cn/webApi/cms/productNetWorth/getNetWorthByCode?productCode="+key.substring(2)+"&pageNo=1&pageSize=10","UTF-8")));
        }
        if(calls.isEmpty())return "";
        StringBuilder report=new StringBuilder();
        ExecutorService pool=Executors.newFixedThreadPool(4);
        try {
            for(Future<String> row:pool.invokeAll(calls,18,TimeUnit.SECONDS)){
                try{if(!row.isCancelled())report.append(row.get());}
                catch(ExecutionException|CancellationException ignored){}
            }
        }catch(InterruptedException e){Thread.currentThread().interrupt();}
        finally{pool.shutdownNow();}
        return report.toString();
    }
    static String east(String raw,List<String> allowed)throws JSONException{
        JSONObject root=new JSONObject(raw);
        if(root.getInt("rc")!=0)return "";
        JSONArray rows=root.getJSONObject("data").getJSONArray("diff");
        Map<String,String> result=new LinkedHashMap<>();
        DateTimeFormatter fmt=DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm:ss",Locale.US).withZone(ZoneId.of("America/New_York"));
        for(int i=0;i<rows.length();i++){
            JSONObject r=rows.optJSONObject(i);
            if(r==null)continue;
            String key="us"+r.optString("f12"),p=r.optString("f2"),prev=r.optString("f18");
            long epoch=r.optLong("f124");
            if(!allowed.contains(key)||!SYMBOL.matcher(key).matches()||!r.optString("f13").matches("10[567]")||
                !price(p)||!price(prev)||epoch<1000000000L||epoch>4102444800L)continue;
            String at=fmt.format(Instant.ofEpochSecond(epoch));
            if(at.substring(11).compareTo("09:30:00")<0||at.substring(11).compareTo("16:00:00")>0)continue;
            result.put(key,result.containsKey(key)?"":key+"|"+p+"|"+prev+"|"+at+"|east\n");
        }
        return String.join("",result.values());
    }
    static String wealth(String key,String json){
        if(!key.startsWith("wm")||!SYMBOL.matcher(key).matches())return "";
        try{
            JSONObject body=new JSONObject(json);
            if(body.getInt("code")!=200||!body.getBoolean("result"))return "";
            JSONArray rows=body.getJSONArray("data");
            SortedMap<String,String> hits=new TreeMap<>();
            for(int i=0;i<rows.length();i++){
                JSONObject row=rows.getJSONObject(i);
                if(!key.substring(2).equals(row.optString("productCode"))||!"USD".equals(row.optString("currency")))continue;
                String date=row.optString("releaseDate"),amount=row.optString("shareNetWorth");
                if(!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")||!price(amount))continue;
                String old=hits.put(date,amount);
                if(old!=null&&!old.equals(amount))return "";
            }
            if(!hits.isEmpty())return key+"|"+hits.get(hits.lastKey())+"|0|"+hits.lastKey()+"\n";
        }catch(JSONException ignored){}
        return "";
    }
    static String get(String url,String charset)throws IOException {
        HttpsURLConnection conn=(HttpsURLConnection)new URL(url).openConnection();
        conn.setConnectTimeout(5000);conn.setReadTimeout(6000);
        if(url.startsWith("https://api.fund.eastmoney.com/"))conn.setRequestProperty("Referer","https://fundf10.eastmoney.com/");
        conn.setUseCaches(false);conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent","Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/133.0 Mobile Safari/537.36");
        try{
            if(conn.getResponseCode()!=200||conn.getContentLength()>262144)throw new IOException();
            try(InputStream in=conn.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[4096];int n;
                while((n=in.read(buf))!=-1){
                    if(out.size()+n>262144||Thread.currentThread().isInterrupted())throw new IOException();
                    out.write(buf,0,n);
                }
                return new String(out.toByteArray(),Charset.forName(charset));
            }
        } finally {conn.disconnect();}
    }
    static boolean price(String s){return s.matches("[0-9]{1,9}(?:\\.[0-9]{1,9})?") && Double.parseDouble(s)>0;}
    static String bank(String html){
        // Only consume the columns whose meaning we have verified, in order.
        String headers = html.replaceAll("(?s)<[^>]*>", "").replaceAll("\\s+", "");
        if(!headers.contains("货币名称现汇买入价现钞买入价现汇卖出价现钞卖出价中行折算价发布日期"))return "";
        Matcher rows=ROW.matcher(html);
        Map<String,String> names=new HashMap<>();
        names.put("美元","USD");names.put("港币","HKD");names.put("日元","JPY");names.put("韩国元","KRW");names.put("韩元","KRW");
        StringBuilder s=new StringBuilder();
        Set<String> found=new HashSet<>();String stamp=null;
        while(rows.find()){
            Matcher cells=CELL.matcher(rows.group(1));List<String> a=new ArrayList<>();
            while(cells.find())a.add(cells.group(1).replaceAll("(?s)<[^>]+>","").trim());
            if(a.size()<7||!names.containsKey(a.get(0)))continue;
            String key=names.get(a.get(0)),time=a.get(6).replace('/','-');
            if(!found.add(key)||!price(a.get(1))||!price(a.get(2))||!price(a.get(3))
                    ||Double.parseDouble(a.get(3))<Double.parseDouble(a.get(1))||!time.matches("\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d")||(stamp!=null&&!stamp.equals(time)))return "";
            stamp=time;
            s.append(key).append('|').append(a.get(1)).append('|').append(a.get(2)).append('|').append(time).append('|').append(a.get(3)).append('\n');
        }
        return found.size()==4?s.toString():"";
    }
    static String equities(String feed,List<String> allowed){
        Matcher m=LINE.matcher(feed);StringBuilder s=new StringBuilder();
        Set<String> found=new HashSet<>();
        while(m.find()){
            String code=m.group(1),symbol=code.substring(Math.min(code.length(),2));
            if(!allowed.contains(code)||!SYMBOL.matcher(code).matches()||!found.add(code))continue;
            String[] a=m.group(2).split("~",-1);
            String v,at,prev="0";
            if(code.startsWith("jj")){
                if(a.length<9||!a[0].equals(symbol)||!a[8].matches("\\d{4}-\\d{2}-\\d{2}"))continue;
                v=a[5];at=a[8];
            }else{
                if(a.length<36||!price(a[6])||!price(a[4]))continue;
                v=a[3];prev=a[4];at=a[30];
                if(code.startsWith("us")){
                    if(!a[2].split("\\.")[0].equals(symbol)||!"USD".equals(a[35])||!at.matches("\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d"))continue;
                }else{
                    if(!a[2].equals(symbol)||!at.matches("\\d{14}"))continue;
                    at=at.substring(0,4)+"-"+at.substring(4,6)+"-"+at.substring(6,8)+" "+at.substring(8,10)+":"+at.substring(10,12)+":"+at.substring(12);
                }
            }
            if(price(v))s.append(code).append('|').append(v).append('|').append(prev).append('|').append(at).append('\n');
        }
        return s.toString();
    }
}
