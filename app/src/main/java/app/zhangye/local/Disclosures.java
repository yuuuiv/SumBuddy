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
    // Only public holdings-table fields cross this isolated WebView. The
    // registration identifies the product, the code identifies the share class.
    private static final String READ="(()=>{const text=document.body?.innerText.replace(/\\s/g,'').replace(/，/g,',').replace(/:/g,'：')||'';"
        +"if(!text.includes('产品登记编码：__REG__,币种：美元'))return '';"
        +"const rows=Array.from(document.querySelectorAll('table tr')).slice(0,80)"
        +".map(r=>Array.from(r.cells).slice(0,3).map(c=>c.textContent.trim()));"
        +"if(!rows.some(r=>r.join('|')==='份额代码|净值日期|份额净值'))return '';"
        +"const dated=rows.filter(r=>/^\\d{4}-\\d\\d-\\d\\d$/.test(r[1]));"
        +"if(!dated.length)return '';"
        +"const stamp=dated.map(r=>r[0]+'|'+r[1]).join(';');"
        +"if(stamp===window.__sbRead)return '';window.__sbRead=stamp;"
        +"const hits=dated.filter(r=>r[0]==='__CODE__'&&/^\\d{1,5}\\.\\d{1,8}$/.test(r[2])).sort((a,b)=>b[1].localeCompare(a[1]));"
        +"const next=document.querySelector('button.btn-next:not([disabled])');"
        +"return (next?'1':'0')+dated.at(-1)[1]+'~'+hits.slice(0,40).map(r=>r[2]+'|0|'+r[1]).join(';');})()";
    private static final String NEXT="document.querySelector('button.btn-next:not([disabled])')?.click()";
    private final boolean history;
    private int pageCount;
    private final Activity activity;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Queue<String> pending=new ArrayDeque<>();
    private final StringBuilder output=new StringBuilder();
    private final Consumer<String> onDone;
    private WebView reader;
    private boolean ended;
    Disclosures(Activity a, String keys, Consumer<String> completed){
        this(a,keys,completed,false);
    }
    Disclosures(Activity a,String keys,Consumer<String> completed,boolean archive){
        activity=a;onDone=completed;history=archive;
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
            pageCount=0;
            handler.postDelayed(this::next,history?30000:10500);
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
            if(!page.equals(v.getUrl())||!price.matches("[01]20\\d\\d-\\d\\d-\\d\\d~[0-9;.\\-\\x7c]{0,1500}")){
                handler.postDelayed(()->read(v,ref,page),650);return;
            }
            String[] points=price.substring(12).split(";");
            if(points.length>40){handler.post(this::next);return;}
            if(!history&&RESULT.matcher(points[0]).matches()){
                output.append(ref[0]).append('|').append(points[0]).append('\n');
            }
            for(String point:points)if(RESULT.matcher(point).matches()){
                String[] row=point.split("\\|");
                if(!history)output.append('#');
                output.append(ref[0]).append('|').append(row[2]).append('|').append(row[0]).append('\n');
            }
            String oldest=price.substring(1,11);
            String cutoff=java.time.LocalDate.now(java.time.ZoneId.of("Asia/Shanghai")).minusDays(36).toString();
            boolean more=history?oldest.compareTo(cutoff)>0:points[0].isEmpty();
            if(more&&price.charAt(0)=='1'&&++pageCount<(history?24:3)){
                v.evaluateJavascript(NEXT,null);
                handler.postDelayed(()->read(v,ref,page),520);
            }else handler.post(this::next);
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
