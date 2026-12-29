package app.zhangye.local;

import android.app.Activity;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.*;
import org.json.JSONTokener;
import java.util.*;
import java.util.function.Consumer;
import java.util.regex.Pattern;

/** Read visible unit prices from public ICBC disclosure tables. No local file access,
 * credentials, JS bridge, private amounts or arbitrary URLs in this transient view. */
final class Disclosures {
    private static final String HOST="wm.icbc.com.cn";
    private static final String PAGE="https://"+HOST+"/netWorthDisclosureDetails?type=02&id=";
    private static final Pattern KEY=Pattern.compile("ic[A-Z0-9]{6,20}_[0-9]{22}_Z[0-9]{13}");
    private static final Pattern RESULT=Pattern.compile("[0-9]{1,5}\\.[0-9]{1,8}\\|0\\|[0-9]{4}-[0-9]{2}-[0-9]{2}");
    private static final String READ="(()=>{ const lines=document.body?.innerText.replace(/\\s/g,'')||''; if(!lines.includes('产品登记编码：__REG__,币种：美元'))return ''; const table=Array.from(document.querySelectorAll('table')).find(t=>Array.from(t.rows[0]?.cells||[]).slice(0,3).map(c=>c.textContent.trim()).join('|')==='份额代码|净值日期|份额净值'); if(!table)return ''; const hits=Array.from(document.querySelectorAll('tr')).slice(0,80).map(r=>Array.from(r.cells).slice(0,3).map(c=>c.textContent.trim())).filter(r=>r[0]==='__CODE__'&&/^\\d{4}-\\d\\d-\\d\\d$/.test(r[1])&&/^\\d{1,5}\\.\\d{1,8}$/.test(r[2])).sort((a,b)=>b[1].localeCompare(a[1])); if(!hits.length||hits.some(r=>r[1]===hits[0][1]&&r[2]!==hits[0][2]))return ''; return hits.slice(0,40).map(r=>r[2]+'|0|'+r[1]).join(';');})()";
    private final Activity activity;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Queue<String> pending=new ArrayDeque<>();
    private final StringBuilder output=new StringBuilder();
    private final Consumer<String> onDone;
    private WebView reader;
    private boolean ended;
    Disclosures(Activity a, String keys, Consumer<String> completed){
        activity=a;onDone=completed;
        if(keys!=null&&keys.length()<=250)for(String key:keys.split(",")){
            if(KEY.matcher(key).matches()&&!pending.contains(key)&&pending.size()<3)pending.add(key);
        }
    }
    void next(){
        if(ended)return;
        dispose();
        if(pending.isEmpty()||activity.isFinishing()||activity.isDestroyed()){finish();return;}
        String[] ref=pending.remove().split("_");
        String page=PAGE+ref[1];
        try{
            WebView view=new WebView(activity);
            reader=view;
            WebSettings w=view.getSettings();
            w.setJavaScriptEnabled(true);
            w.setJavaScriptCanOpenWindowsAutomatically(false);
            w.setAllowFileAccess(false);w.setAllowContentAccess(false);
            // The public site uses sessionStorage during initialisation.
            w.setDomStorageEnabled(true);w.setGeolocationEnabled(false);
            w.setCacheMode(WebSettings.LOAD_NO_CACHE);w.setLoadsImagesAutomatically(false);
            w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            CookieManager.getInstance().setAcceptThirdPartyCookies(view,false);
            view.setWebViewClient(new WebViewClient(){
                @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){return true;}
                @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                    Uri u=req.getUrl();
                    if("https".equals(u.getScheme())&&HOST.equals(u.getEncodedAuthority())&&(!req.isForMainFrame()||page.equals(u.toString())))return null;
                    return new WebResourceResponse("text/plain","UTF-8",null);
                }
                @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail d){
                    if(v==reader){reader=null;handler.post(Disclosures.this::next);}
                    v.destroy();return true;
                }
            });
            view.loadUrl(page);
            handler.postDelayed(this::next,10500);
            handler.postDelayed(()->read(view,ref,page),900);
        }catch(RuntimeException e){finish();}
    }
    private void read(WebView v,String[] ref,String page){
        if(ended||reader!=v)return;
        if(!page.equals(v.getUrl())){handler.postDelayed(()->read(v,ref,page),600);return;}
        String script=READ.replace("__CODE__",ref[0].substring(2)).replace("__REG__",ref[2]);
        v.evaluateJavascript(script,result->{
            if(ended||reader!=v)return;
            String price="";
            try{Object parsed=new JSONTokener(result).nextValue();if(parsed instanceof String)price=(String)parsed;}catch(Exception ignored){}
            String[] points=price.split(";");
            if(points.length<=40&&RESULT.matcher(points[0]).matches()&&page.equals(v.getUrl())){
                output.append(ref[0]).append('|').append(points[0]).append('\n');
                for(String point:points)if(RESULT.matcher(point).matches()){
                    String[] row=point.split("\\|");
                    output.append('#').append(ref[0]).append('|').append(row[2]).append('|').append(row[0]).append('\n');
                }
                handler.post(this::next);
            }else handler.postDelayed(()->read(v,ref,page),650);
        });
    }
    private void dispose(){
        handler.removeCallbacksAndMessages(null);
        WebView old=reader;reader=null;
        if(old!=null){old.stopLoading();old.destroy();}
    }
    void finish(){
        if(ended)return;
        ended=true;dispose();pending.clear();onDone.accept(output.toString());
    }
}
