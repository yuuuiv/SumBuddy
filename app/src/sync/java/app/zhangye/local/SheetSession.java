package app.zhangye.local;

import java.io.IOException;
import java.net.URLEncoder;
import java.util.UUID;
import java.util.function.LongSupplier;
import org.json.*;

/**
 * One short-lived preview. A read and stage are always read-only. Confirm
 * accepts only a one-use reference to the immutable, previously staged batch.
 */
final class SheetSession {
    interface Api { JSONObject send(String path,JSONObject body)throws Exception; }
    static class Problem extends IOException { Problem(String message){super(message);} }
    static final String[] RANGES={"'收支流水'!A5:V1205","'闲鱼待收货款'!A4:P250","'闲鱼待收货款'!H2:I2","'账户计算'!A5:D52","'朋友往来'!A5:Y1705","'订阅计划'!A3:M503"};
    static final long MAX_AGE=10*60*1000L;
    static final String EXPIRED="预览已失效。请重新读取差异。";
    private final LongSupplier clock;
    private String baseline, staged, ticket;
    private long at;
    SheetSession(LongSupplier clock){this.clock=clock;}
    synchronized void dismiss(){baseline=staged=ticket=null;at=0;}
    private boolean valid(){return baseline!=null&&clock.getAsLong()-at<MAX_AGE;}
    private static JSONArray read(Api api)throws Exception{
        try{return readRanges(api,RANGES.length);}
        catch(Rejected ex){
            if(ex.status!=400)throw ex;
            // Older templates can still sync ledger rows. Never hide a malformed existing tab.
            JSONArray tabs=api.send("?fields=sheets(properties(title))",null).getJSONArray("sheets");
            for(int i=0;i<tabs.length();i++)
                if("订阅计划".equals(tabs.getJSONObject(i).getJSONObject("properties").getString("title")))throw ex;
            return readRanges(api,RANGES.length-1);
        }
    }
    private static JSONArray readRanges(Api api,int count)throws Exception{
        StringBuilder q=new StringBuilder("/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER");
        for(int i=0;i<count;i++)q.append("&ranges=").append(URLEncoder.encode(RANGES[i],"UTF-8"));
        JSONArray values=api.send(q.toString(),null).getJSONArray("valueRanges"),out=new JSONArray();
        if(values.length()!=count)throw new Problem("表格返回的范围不完整，已停止同步。");
        for(int i=0;i<values.length();i++)out.put(values.getJSONObject(i).getJSONArray("values"));
        return out;
    }
    String preview(Api api)throws Exception{
        dismiss();
        String value=read(api).toString();
        synchronized(this){at=clock.getAsLong();baseline=value;}
        return value;
    }
    synchronized String stage(String ops){
        if(!valid()||ticket!=null||ops==null||ops.length()>180000)return "";
        try{if(new JSONArray(ops).length()>80)return "";}catch(Exception ignored){return "";}
        staged=ops;
        ticket=UUID.randomUUID().toString();
        return ticket;
    }
    synchronized boolean matches(String id){return valid()&&ticket!=null&&ticket.equals(id);}
    String commit(Api api,String id)throws Exception{
        final String raw,expected;
        final long created;
        synchronized(this){
            if(!matches(id))throw new Problem(EXPIRED);
            raw=staged;expected=baseline;created=at;
            dismiss();
        }
        JSONArray ops=new JSONArray(raw);
        // Only metadata GETs here. The final comparison is the last network request before the write.
        JSONArray changes=ops.length()>0?SheetRequests.prepare(q->api.send(q,null),ops):null;
        String now=read(api).toString();
        if(!now.equals(expected))throw new Problem("表格在预览后有变动，本次未写入。请重新读取差异。");
        if(clock.getAsLong()-created>=MAX_AGE)throw new Problem(EXPIRED);
        if(changes==null)return now;
        try{
            JSONObject response=api.send(":batchUpdate",new JSONObject().put("requests",changes));
            if(response.getJSONArray("replies").length()!=changes.length())throw new IOException();
        }catch(Rejected e){
            throw e;
        }catch(Exception ex){
            throw new Problem("未能核实提交结果。请重新读取差异，按原编号核对，切勿重复登记。");
        }
        try{return read(api).toString();}
        catch(Exception ex){
            throw new Problem("表格已接受提交，回读失败。请重新读取差异核对原编号，切勿重复登记。");
        }
    }
    // Explicit Google 4xx rejections are distinguishable from an unknown network result.
    static final class Rejected extends Problem {
        final int status;
        Rejected(String s){this(s,0);}
        Rejected(String s,int code){super(s);status=code;}
    }
}
