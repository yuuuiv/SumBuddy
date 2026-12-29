package app.zhangye.local;

import android.app.Activity;
import android.accounts.Account;
import android.accounts.AccountManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.SystemClock;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.api.ApiException;
import android.webkit.JavascriptInterface;
import com.google.android.gms.auth.api.identity.*;
import com.google.android.gms.common.api.Scope;
import org.json.*;
import java.io.*;
import java.net.*;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;

/** Personal build only. Never give the WebView a Google credential, URL or arbitrary request surface. */
public final class SheetsBridge {
    private static final int AUTH=7184,PICK=7185;
    private static final String GOOGLE="com.google";
    private static final String API="https://sheets.googleapis.com/v4/spreadsheets/";
    private static final String SCOPE="https://www.googleapis.com/auth/spreadsheets";
    private final Activity host;
    // Only the selected account name, separate from the ledger and all portable backups.
    private final Vault preference,link;
    private volatile String document="";
    private volatile String selected="",remembered="";
    private final BiConsumer<String,String> emit;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private final AtomicBoolean busy=new AtomicBoolean();
    private volatile boolean closed;
    private final SheetSession session=new SheetSession(SystemClock::elapsedRealtime);
    private volatile String approval;
    private enum Read { LEDGER, HOLDINGS, WEALTH }
    private volatile Read mode;
    SheetsBridge(Activity a,BiConsumer<String,String> fn){
        host=a;emit=fn;preference=Vault.accountPreference(a);
        link=Vault.linkPreference(a);
        try{document=BookLink.parse(link.load());}catch(Exception ignored){}
    }
    boolean enabled(){return true;}
    boolean clearSelection(){
        if(busy.get())return false;
        selected=remembered="";
        session.dismiss();
        document="";
        return preference.eraseLocal() & link.eraseLocal();
    }
    void close(){closed=true;session.dismiss();approval=null;io.shutdownNow();}
    private void done(String event,String msg){
        approval=null;
        busy.set(false);
        if(!closed)emit.accept(event,msg);
    }
    private void fail(String msg){session.dismiss();done("sheetError",msg);}
    private void authFail(Exception ex){
        int code=ex instanceof ApiException?((ApiException)ex).getStatusCode():-1;
        String message=switch(code){
            case 7 -> "Google 授权服务暂时连不上，请检查网络后重试。";
            case 10 -> "请使用原签名的 SumBuddy，确认 Google 个人项目已生效。";
            case 16,12501 -> "已取消授权，未写入。";
            default -> "未获得 Google 表格授权。请重新选择创建个人项目的 Google 账号。";
        };
        fail(message+(code<0?"":"（Google "+code+"）"));
    }
    @JavascriptInterface public boolean linked(){return !document.isEmpty();}
    @JavascriptInterface public String linkHint(){String s=document;return s.isEmpty()?"":s.substring(s.length()-6);}
    @JavascriptInterface public synchronized boolean bindLink(String value){
        if(closed||!busy.compareAndSet(false,true))return false;
        try{
            String next=BookLink.parse(value);
            if(next.isEmpty())return false;
            session.dismiss();
            link.save(next);
            document=next;
            return true;
        }catch(Exception e){return false;}
        finally{busy.set(false);}
    }
    @JavascriptInterface public void read(){start(null,false,Read.LEDGER);}
    @JavascriptInterface public void choose(){start(null,true,Read.LEDGER);}
    @JavascriptInterface public void readHoldings(){start(null,false,Read.HOLDINGS);}
    @JavascriptInterface public void readWealth(){start(null,false,Read.WEALTH);}
    @JavascriptInterface public String stage(String json){return closed||busy.get()?"":session.stage(json);}
    @JavascriptInterface public void dismiss(){if(!busy.get())session.dismiss();}
    @JavascriptInterface public void confirm(String id){
        if(closed||busy.get())return;
        if(!session.matches(id)){fail(SheetSession.EXPIRED);return;}
        start(id,false,Read.LEDGER);
    }
    private void start(String pending,boolean choose,Read operation){
        if(closed||!busy.compareAndSet(false,true))return;
        mode=operation;
        approval=pending;
        if(pending==null)session.dismiss();
        io.execute(()->{
            if(closed)return;
            if(pending==null){
                if(remembered.isEmpty()){
                    try{remembered=preference.load();}catch(Exception ignored){remembered="";}
                }
                selected=choose?"":remembered;
            }
            host.runOnUiThread(()->beginAuthorization(pending==null&&selected.isEmpty()));
        });
    }
    private void beginAuthorization(boolean pick){
        if(closed)return;
        try{
            int service=GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(host);
            if(service!=ConnectionResult.SUCCESS){
                fail("当前设备的 Google Play 服务不可用。请检查是否已启用并更新，或先在本机记账。（"+service+"）");return;
            }
            if(pick){
                try{
                    Intent picker=AccountManager.newChooseAccountIntent(null,null,new String[]{GOOGLE},null,null,null,null);
                    host.startActivityForResult(picker,PICK);
                    return;
                }catch(ActivityNotFoundException unavailable){
                    // Some Android variants only provide the Google Play Services selector.
                }
            }
            AuthorizationRequest.Builder builder=AuthorizationRequest.builder()
                .setRequestedScopes(Collections.singletonList(new Scope(SCOPE)));
            if(!selected.isEmpty())builder.setAccount(new Account(selected,GOOGLE));
            AuthorizationRequest req=builder.build();
            Identity.getAuthorizationClient(host).authorize(req)
                .addOnSuccessListener(r->{
                    if(closed)return;
                    try{
                        if(r.hasResolution())host.startIntentSenderForResult(r.getPendingIntent().getIntentSender(),AUTH,null,0,0,0);
                        else request(r);
                    }catch(Exception ex){authFail(ex);}
                }).addOnFailureListener(this::authFail);
        }catch(Exception ex){authFail(ex);}
    }
    boolean result(int code,int status,Intent data){
        if(code!=AUTH&&code!=PICK)return false;
        if(!busy.get()||closed)return true;
        if(status!=Activity.RESULT_OK||data==null){fail("已取消授权，账本未改变");return true;}
        if(code==PICK){
            String name=data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
            if(approval!=null||name==null||name.isEmpty()||!GOOGLE.equals(data.getStringExtra(AccountManager.KEY_ACCOUNT_TYPE))){
                fail("未选中 Google 账号，未写入。");return true;
            }
            selected=name;
            beginAuthorization(false);
            return true;
        }
        try{request(Identity.getAuthorizationClient(host).getAuthorizationResultFromIntent(data));}
        catch(Exception ex){authFail(ex);}
        return true;
    }
    private void request(AuthorizationResult auth){
        String token=auth.getAccessToken();
        if(token==null||token.isEmpty()){fail("未获得表格访问权限，请重新授权。");return;}
        final String id=approval;
        io.execute(()->{
            try{
                SheetSession.Api api=(path,body)->http(token,path,body);
                if(mode==Read.WEALTH){
                    done("wealthRows",WealthSheet.read(api).toString());
                    return;
                }
                if(mode==Read.HOLDINGS){
                    // A fixed, read-only request. No sync session or upload ticket is created.
                    String range=URLEncoder.encode("'持仓明细'!B5:D100","UTF-8");
                    String fields=URLEncoder.encode("sheets(data(rowData(values(effectiveValue,note))))","UTF-8");
                    JSONObject data=http(token,"?ranges="+range+"&fields="+fields,null);
                    JSONArray rows=data.getJSONArray("sheets").getJSONObject(0).getJSONArray("data")
                        .getJSONObject(0).getJSONArray("rowData");
                    done("holdingRows",rows.toString());
                    return;
                }
                String data=id==null?session.preview(api):session.commit(api,id);
                if(closed){session.dismiss();return;}
                // A mistaken selection or failed consent must not replace the last usable account.
                if(id==null&&!selected.isEmpty()&&!selected.equals(remembered)){
                    remembered=selected;
                    try{preference.save(selected);}catch(Exception ignored){/* Remember in this process only. */}
                }
                done(id==null?"sheetRows":"sheetDone",data);
            }catch(Exception ex){
                fail(ex instanceof SheetSession.Problem||ex instanceof SheetRequests.Invalid?ex.getMessage():
                    "读取失败，请检查 Google 服务和网络连接后再试。");
            }
        });
    }
    private JSONObject http(String token,String path,JSONObject body)throws Exception{
        if(closed)throw new IOException();
        String book=document;
        if(book.isEmpty())throw new SheetSession.Problem("请先绑定自己的 Google 表格。");
        HttpsURLConnection c=(HttpsURLConnection)new URL(API+book+path).openConnection();
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);
        c.setConnectTimeout(15000);c.setReadTimeout(23000);
        c.setRequestProperty("Authorization","Bearer "+token);
        try{
            if(body!=null){
                byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);
                c.setRequestMethod("POST");c.setDoOutput(true);c.setFixedLengthStreamingMode(bytes.length);
                c.setRequestProperty("Content-Type","application/json; charset=UTF-8");
                try(OutputStream stream=c.getOutputStream()){stream.write(bytes);}
            }
            int status=c.getResponseCode();
            if(status==401||status==403||status==404)throw new SheetSession.Rejected("无法访问指定账本。请重新选择创建个人项目的 Google 账号并允许表格读写。（"+status+"）");
            if(status==429)throw new SheetSession.Rejected("访问过于频繁，请稍后重新读取。");
            if(status==400)throw new SheetSession.Rejected("表格未接受请求，未写入。请检查原表的栏位、保护范围及输入限制。",status);
            if(status<200||status>=300)throw new SheetSession.Problem("Google 表格暂未响应，请稍后重新核对（"+status+"）");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int size;
                while((size=in.read(buf))!=-1){out.write(buf,0,size);if(out.size()>5000000)throw new IOException();}
                return new JSONObject(out.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }
}
