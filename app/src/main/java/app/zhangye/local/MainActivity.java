package app.zhangye.local;
import android.app.*;
import android.content.*;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.widget.*;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.*;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import org.json.JSONObject;
import java.io.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    private static final String APPEARANCE="appearance";
    private boolean systemNight(){
        return (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_YES;
    }
    private String savedTone(){
        return getSharedPreferences(APPEARANCE,MODE_PRIVATE).getString("tone","auto-b");
    }
    private void paintChrome(String preference){
        String tone=LaunchColors.active(preference,systemNight());
        boolean night=LaunchColors.dark(tone);
        int color=Color.parseColor(LaunchColors.background(tone));
        if(web!=null)web.setBackgroundColor(color);
        Window window=getWindow();
        window.setStatusBarColor(color);
        window.setNavigationBarColor(night?Color.parseColor(LaunchColors.navigation(tone)):Color.WHITE);
        window.getDecorView().setBackgroundColor(color);
        if(Build.VERSION.SDK_INT>=30){
            WindowInsetsController control=window.getInsetsController();
            int flags=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if(control!=null)control.setSystemBarsAppearance(night?0:flags,flags);
        }else{
            int flags=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            View decor=window.getDecorView();
            decor.setSystemUiVisibility((decor.getSystemUiVisibility()&~flags)|(night?0:flags));
        }
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration cfg){
        super.onConfigurationChanged(cfg);
        paintChrome(savedTone());
        if(web!=null)event("appearance",systemNight()?"dark":"light");
    }
    private static final int PICK=4,WRITE=5,IMPORT=6;
    private static final String BASE="https://appassets.androidplatform.net/";
    private static final Set<String> WEB_ASSETS=new HashSet<>(Arrays.asList(BuildConfig.WEB_ASSETS.split(",")));
    private final ExecutorService bg=Executors.newSingleThreadExecutor();
    private final ExecutorService prices=Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicBoolean querying=new java.util.concurrent.atomic.AtomicBoolean();
    private WebView web;
    private Disclosures disclosures,historyDisclosures;
    private String normalFeed, disclosureFeed;
    private void deliverPrices(){
        if(normalFeed==null||disclosureFeed==null)return;
        String result=normalFeed+disclosureFeed;
        normalFeed=null;disclosureFeed=null;disclosures=null;
        querying.set(false);
        if(!isDestroyed()&&!isFinishing())event("prices",result);
    }
    private Vault vault;
    private volatile Inbox inbox;
    private TextRecognizer reader;
    private byte[] export;
    private volatile byte[] imported;
    private boolean legacyAvailable=false;
    private boolean ready=false,active=false,recognizing=false;
    private Intent shared;
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        setTitle(R.string.app_name);
        vault=new Vault(this);
        try{legacyAvailable=Arrays.asList(getAssets().list("")).contains("history.zyb");}catch(IOException ignored){}
        if(Build.VERSION.SDK_INT>=33)setRecentsScreenshotEnabled(false);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        web=new WebView(this);
        FrameLayout root=new FrameLayout(this);root.addView(web);setContentView(root);
        if(Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((view,ins)->{
            android.graphics.Insets p=ins.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.ime()|WindowInsets.Type.displayCutout());
            view.setPadding(p.left,p.top,p.right,p.bottom);return WindowInsets.CONSUMED;
        });
        paintChrome(savedTone());
        WebSettings w=web.getSettings();
        if(Build.VERSION.SDK_INT>=33)w.setAlgorithmicDarkeningAllowed(false);
        w.setJavaScriptEnabled(true);w.setAllowFileAccess(false);w.setAllowContentAccess(false);
        w.setDomStorageEnabled(false);w.setBlockNetworkLoads(true);
        w.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        w.setCacheMode(WebSettings.LOAD_NO_CACHE);
        w.setJavaScriptCanOpenWindowsAutomatically(false);
        sheets=new SheetsBridge(this,this::event);
        if(sheets.enabled())web.addJavascriptInterface(sheets,"SheetPort");
        web.addJavascriptInterface(new Bridge(),"App");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                String url=req.getUrl().toString();
                if(url.startsWith(BASE)){
                    String path=url.substring(BASE.length());
                    if(WEB_ASSETS.contains(path)){
                        String mime=path.endsWith(".html")?"text/html":path.endsWith(".css")?"text/css":"application/javascript";
                        try{return new WebResourceResponse(mime,"UTF-8",getAssets().open(path));}catch(IOException ignored){}
                    }
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        if(Intent.ACTION_SEND.equals(getIntent().getAction()))shared=getIntent();
        web.loadUrl(BASE+"index.html");
    }
    @Override protected void onNewIntent(Intent i){
        super.onNewIntent(i);if(Intent.ACTION_SEND.equals(i.getAction())){shared=i;consume();}
    }
    @Override protected void onResume(){super.onResume();active=true;consume();if(ready)event("foreground","");}
    @Override protected void onStop(){
        super.onStop();active=false;stopPair();if(disclosures!=null)disclosures.finish();if(historyDisclosures!=null)historyDisclosures.finish();
        if(reader!=null&&!recognizing){reader.close();reader=null;}
        if(cacheSize()>3*1024*1024L)clearTransient(false);
    }
    private long sizeOf(File f,boolean clean) {
        if(f==null||!f.exists()||java.nio.file.Files.isSymbolicLink(f.toPath()))return 0L;
        if(f.isFile()){long n=f.length();if(clean)f.delete();return n;}
        long n=0;File[] files=f.listFiles();
        if(files!=null)for(File child:files)n+=sizeOf(child,clean);
        return n;
    }
    private long cacheSize(){return sizeOf(getCacheDir(),false);}
    private void clearTransient(boolean notify){
        if(recognizing){if(notify)error("识别结束后再清理");return;}
        web.clearCache(true);
        bg.execute(()->{sizeOf(getCacheDir(),true);if(notify)event("cache","");});
    }
    private SheetsBridge sheets;
    @Override protected void onDestroy(){
        prices.shutdownNow();if(disclosures!=null)disclosures.finish();if(historyDisclosures!=null)historyDisclosures.finish();
        if(sheets!=null){sheets.close();web.removeJavascriptInterface("SheetPort");}
        stopPair();bg.shutdownNow();if(reader!=null)reader.close();web.removeJavascriptInterface("App");web.destroy();super.onDestroy();
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("window.backAction && window.backAction()",value->{if(!"true".equals(value))moveTaskToBack(true);});
    }
    private void stopPair(){
        if(inbox!=null){inbox.close();inbox=null;event("pair","");}
    }
    private void consume(){
        if(shared==null||!ready||!active)return;
        Intent i=shared;shared=null;
        try{
            if("text/plain".equals(i.getType())){
                String t=i.getStringExtra(Intent.EXTRA_TEXT);
                if(t!=null&&t.length()<=20000)event("draft",t);else error("分享内容为空或过长");
            }else{
                Uri uri=i.getParcelableExtra(Intent.EXTRA_STREAM);
                if(uri!=null&&"content".equals(uri.getScheme()))picture(uri);else error("请在应用内选择截图");
            }
        }catch(Exception ex){error("分享内容无效");}
    }
    private void event(String key,String text){
        runOnUiThread(()->{
            if(!isDestroyed()&&!isFinishing())
                web.evaluateJavascript("window.receive("+JSONObject.quote(key)+","+JSONObject.quote(text).replace("\u2028","\\u2028").replace("\u2029","\\u2029")+")",null);
        });
    }
    private void error(String message){event("error",message);}
    private void openDoc(String mime,int code){
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_LOCAL_ONLY,true).setType(mime);
        try{startActivityForResult(i,code);}catch(Exception e){error("请使用系统文件管理器选择文件");}
    }
    private void sendFile(byte[] data,String name,String type){
        runOnUiThread(()->{
            export=data;
            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_LOCAL_ONLY,true).setType(type).putExtra(Intent.EXTRA_TITLE,name);
            try{startActivityForResult(i,WRITE);}catch(Exception e){export=null;error("无法打开系统保存窗口");}
        });
    }
    private static volatile boolean modelReady=false;
    private volatile boolean approvedImages=false;
    private void allowImage(Runnable next){
        if(approvedImages){next.run();return;}
        new AlertDialog.Builder(this).setTitle("使用本机识图")
            .setMessage("这次运行期间，只有你选取或分享的图片才会交给随包的 ML Kit 中文模型处理。识别结果将显示为待核对草稿。不上传或保存原图。取消后仍可以打字或填单。")
            .setNegativeButton("取消",null)
            .setPositiveButton("继续识别",(dialog,which)->{approvedImages=true;next.run();}).show();
    }
    private void picture(Uri uri){
        if(!approvedImages){allowImage(()->picture(uri));return;}
        if(recognizing){error("请等当前截图识别完成");return;}
        recognizing=true;
        event("busy","正在本机识别截图");
        try{
            if(!modelReady){
                com.google.mlkit.common.MlKit.initialize(getApplicationContext());
                modelReady=true;
            }
            if(reader==null)reader=TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
        }catch(RuntimeException|LinkageError ex){recognizing=false;error("模型启动失败，请手动填单");return;}
        bg.execute(()->{
            try{
                byte[] raw=Vault.read(getContentResolver().openInputStream(uri),24000000);
                BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(raw,0,raw.length,opt);
                if(opt.outHeight<=0||opt.outWidth<=0)throw new IOException();
                int sample=1;while((long)opt.outWidth*opt.outHeight/(sample*sample)>7000000)sample*=2;
                opt.inSampleSize=sample;opt.inJustDecodeBounds=false;
                Bitmap image=BitmapFactory.decodeByteArray(raw,0,raw.length,opt);
                if(image==null)throw new IOException();
                if(image.getWidth()<900&&image.getHeight()<2400){
                    Bitmap larger=Bitmap.createScaledBitmap(image,image.getWidth()*2,image.getHeight()*2,true);
                    if(larger!=image)image.recycle();image=larger;
                }
                final Bitmap bitmap=image;
                reader.process(InputImage.fromBitmap(bitmap,0))
                  .addOnCompleteListener(task->{
                      try{
                          if(!task.isSuccessful())throw new IllegalStateException();
                          readPicture(bitmap,task.getResult());
                      }catch(RuntimeException|OutOfMemoryError ex){
                          finishPicture(bitmap,null);
                      }
                  });
            }catch(Exception|OutOfMemoryError e){runOnUiThread(()->{recognizing=false;if(reader!=null){reader.close();reader=null;}});error("读取图片失败，请裁剪到单笔详情再试");}
        });
    }
    private void readPicture(Bitmap bitmap,Text result){
        List<Text.Line> lines=new ArrayList<>();
        for(Text.TextBlock block:result.getTextBlocks())lines.addAll(block.getLines());
        lines.removeIf(x->x.getBoundingBox()==null||x.getText().trim().isEmpty());
        lines.sort(Comparator.comparingInt(a->a.getBoundingBox().centerY()));
        StringBuilder s=new StringBuilder();
        List<Integer> centers=new ArrayList<>();
        List<Text.Line> group=new ArrayList<>();
        int y=0;
        for(Text.Line line:lines){
            Rect rect=line.getBoundingBox();
            if(!group.isEmpty()&&rect.centerY()-y>Math.max(4,rect.height()/2)){
                join(s,group);centers.add(y);group.clear();
            }
            if(group.isEmpty())y=rect.centerY();
            group.add(line);
        }
        if(!group.isEmpty()){join(s,group);centers.add(y);}
        String original=s.toString();
        if(s.length()>20000||s.length()==0){finishPicture(bitmap,original);return;}
        String[] rows=original.split("\n");
        if(TransitRows.matches(original)&&bitmap.getWidth()<bitmap.getHeight()&&rows.length==centers.size()){
            bg.execute(()->{
                try{
                    int screen=bitmap.getWidth(),w=Math.round(.46f*screen),h=bitmap.getHeight();
                    int[] pixels=new int[w*h];
                    bitmap.getPixels(pixels,0,w,screen/2,0,w,h);
                    TransitRows grid=TransitRows.find(screen,w,h,pixels);
                    if(grid!=null){
                        String[] fields=grid.originals(rows,centers);
                        runOnUiThread(()->readTransit(bitmap,original,grid,fields));
                        return;
                    }
                }catch(RuntimeException|OutOfMemoryError ignored){}
                runOnUiThread(()->finishPicture(bitmap,original));
            });
            return;
        }
        OrderStrip strip=OrderStrip.find(rows,centers,bitmap.getWidth(),bitmap.getHeight());
        if(strip==null){finishPicture(bitmap,original);return;}
        try{
            int w=strip.width,h=strip.height;
            int[] pixels=new int[w*h];
            bitmap.getPixels(pixels,0,w,strip.left,strip.top,w,h);
            OrderStrip.enhance(pixels);
            Bitmap region=Bitmap.createBitmap(pixels,w,h,Bitmap.Config.ARGB_8888);
            Bitmap crop=(h<68||strip.payment&&w<=2200)?Bitmap.createScaledBitmap(region,2*w,2*h,true):region;
            if(region!=crop)region.recycle();
            reader.process(InputImage.fromBitmap(crop,0)).addOnCompleteListener(task->{
                String text=original;
                try{
                    if(task.isSuccessful())text=strip.merge(rows,task.getResult().getText());
                }finally{
                    crop.recycle();
                    finishPicture(bitmap,text);
                }
            });
        }catch(RuntimeException|OutOfMemoryError ex){
            finishPicture(bitmap,original);
        }
    }
    private void readTransit(Bitmap bitmap,String original,TransitRows grid,String[] fields){
        if(isDestroyed()||reader==null){finishPicture(bitmap,original);return;}
        try{
            Bitmap region=Bitmap.createBitmap(grid.pixels,grid.width,grid.slot*fields.length,Bitmap.Config.ARGB_8888);
            int scale=grid.width<500&&grid.pixels.length<1600000?2:1;
            Bitmap crop=scale==1?region:Bitmap.createScaledBitmap(region,region.getWidth()*scale,region.getHeight()*scale,true);
            if(crop!=region)region.recycle();
            reader.process(InputImage.fromBitmap(crop,0)).addOnCompleteListener(task->{
                String packed=null;
                try{
                    List<Text.Line> lines=new ArrayList<>();
                    if(task.isSuccessful())for(Text.TextBlock b:task.getResult().getTextBlocks())lines.addAll(b.getLines());
                    lines.removeIf(line->line.getBoundingBox()==null);
                    lines.sort(Comparator.comparingInt(a->a.getBoundingBox().left));
                    String[] retry=new String[fields.length];Arrays.fill(retry,"");
                    for(Text.Line line:lines){
                        Rect box=line.getBoundingBox();
                        int i=box.centerY()/(grid.slot*scale);
                        if(i>=0&&i<retry.length&&box.height()<=grid.slot*scale)retry[i]+=line.getText();
                    }
                    org.json.JSONArray pairs=new org.json.JSONArray();
                    for(int i=0;i<fields.length;i+=2)pairs.put(new org.json.JSONArray()
                        .put(fields[i]).put(fields[i+1]).put(retry[i]).put(retry[i+1]));
                    packed=new JSONObject().put("text",original).put("pairs",pairs).toString();
                }catch(Exception|OutOfMemoryError ignored){}
                finally{
                    crop.recycle();
                    if(packed==null||packed.length()>55000)finishPicture(bitmap,original);
                    else finishPicture(bitmap,packed,"transit");
                }
            });
        }catch(RuntimeException|OutOfMemoryError ex){finishPicture(bitmap,original);}
    }
    private void finishPicture(Bitmap bitmap,String text){finishPicture(bitmap,text,"image");}
    private void finishPicture(Bitmap bitmap,String text,String kind){
        bitmap.recycle();recognizing=false;
        if(reader!=null){reader.close();reader=null;}
        if(isDestroyed())return;
        if(text==null)error("本机识别失败，请换一张截图或输入文字");
        else if(text.trim().isEmpty())error("没有识别到文字，请换清晰的账单详情截图");
        else if(text.length()>20000&&kind.equals("image"))error("图片文字太多，请只截一笔账单");
        else event(kind,text);
    }
    private static void join(StringBuilder s,List<Text.Line> group){
        group.sort(Comparator.comparingInt(a->a.getBoundingBox().left));
        for(Text.Line l:group)s.append(l.getText()).append(" ");
        s.append("\n");
    }
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(sheets!=null && sheets.result(code,result,data))return;
        if(result!=RESULT_OK||data==null||data.getData()==null){export=null;if(code==IMPORT)event("fileCancelled","");event("busy","");return;}
        Uri uri=data.getData();
        if(!"content".equals(uri.getScheme())){error("请选择本机文件");return;}
        if(code==PICK){picture(uri);return;}
        byte[] bytes=export;export=null;
        bg.execute(()->{
            try{
                if(code==WRITE&&bytes!=null){
                    try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){out.write(bytes);}
                    event("toast","文件已保存");
                }else if(code==IMPORT){
                    byte[] raw=Vault.read(getContentResolver().openInputStream(uri),8100000);
                    if(HistoryCode.encrypted(raw)){imported=raw;event("askkey","file");}
                    else{
                        if(raw.length>HistoryCode.MAX_TEXT+5000)throw new IOException();
                        String str=new String(raw,StandardCharsets.UTF_8).replace("\uFEFF","").trim();
                        if(str.startsWith(HistoryCode.PREFIX)){imported=HistoryCode.decode(str);event("askkey","code");}
                        else{
                            if(str.length()>22000||str.contains("zhangye.changes.v1")||str.contains("\"history\"")||str.indexOf('\0')>=0||
                               (!str.startsWith("{")&&!str.startsWith("[")))throw new IOException();
                            event("draft",str);
                        }
                    }
                }
            }catch(Exception e){error("文件无法处理，请核对 .zyb 备份、历史码文本或草稿 JSON");}
        });
    }
    private class Bridge {
        private final java.util.concurrent.atomic.AtomicBoolean checking=new java.util.concurrent.atomic.AtomicBoolean();
        private volatile String verifiedTag="";
        @JavascriptInterface public String version(){return BuildConfig.VERSION_NAME;}
        @JavascriptInterface public void checkVersion(){
            if(!checking.compareAndSet(false,true))return;
            bg.execute(()->{
                String result="";
                try{result=ReleaseCheck.fetch();}catch(Exception ignored){}
                verifiedTag=result;
                checking.set(false);
                event("versionResult",result);
            });
        }
        @JavascriptInterface public void downloadUpdate(){
            String tag=verifiedTag;
            if(ReleaseCheck.newer(tag,BuildConfig.VERSION_NAME))openRelease("/download/"+tag+"/"+ReleaseCheck.ASSET);
        }
        @JavascriptInterface public void updatePage(){openRelease("/latest");}
        private void openRelease(String path){
            runOnUiThread(()->{
                try {
                    Intent link=new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/"+ReleaseCheck.REPO+"/releases"+path));
                    link.addCategory(Intent.CATEGORY_BROWSABLE);
                    startActivity(link);
                }catch(android.content.ActivityNotFoundException|SecurityException ex){
                    error("无法打开浏览器，请访问 github.com/yuuuiv/SumBuddy/releases");
                }
            });
        }
        @JavascriptInterface public String currentIcon(){return LaunchColors.current(MainActivity.this);}
        @JavascriptInterface public boolean selectIcon(String key){return LaunchColors.select(MainActivity.this,key);}
        @JavascriptInterface public String appearance(){return savedTone();}
        @JavascriptInterface public boolean night(){return systemNight();}
        @JavascriptInterface public boolean changeAppearance(String tone){
            if(tone==null||!tone.matches("(?:auto-)?[abcdefgm]"))return false;
            getSharedPreferences(APPEARANCE,MODE_PRIVATE).edit().putString("tone",tone).apply();
            runOnUiThread(()->{if(!isDestroyed())paintChrome(tone);});
            return true;
        }
        private final java.util.concurrent.atomic.AtomicBoolean loadingHistory=new java.util.concurrent.atomic.AtomicBoolean();
        @JavascriptInterface public boolean priceHistory(String symbols,String pages,int size) {
            if(!sheets.enabled()||!loadingHistory.compareAndSet(false,true))return false;
            prices.execute(()->{
                String result="";
                try{result=MarketHistory.fetch(symbols,size);}catch(Exception ignored){}
                final String data=result;
                if(!prices.isShutdown())runOnUiThread(()->{
                    if(isDestroyed()||prices.isShutdown())return;
                    historyDisclosures=new Disclosures(MainActivity.this,pages,history->{
                        loadingHistory.set(false);
                        historyDisclosures=null;
                        if(!isDestroyed()&&!prices.isShutdown())event("priceHistory",data+history);
                    },true);
                    if(active)historyDisclosures.next();else historyDisclosures.finish();
                });
            });
            return true;
        }
        @JavascriptInterface public boolean quotes(String publicCodes,String publicPages,boolean fx){
            if(!sheets.enabled()||!querying.compareAndSet(false,true))return false;
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing()||prices.isShutdown())return;
                normalFeed=null;disclosureFeed=null;
                prices.execute(()->{
                    String text="";
                    try{text=Quotes.fetch(publicCodes,fx);}catch(Exception ignored){}
                    final String captured=text;
                    if(!prices.isShutdown())runOnUiThread(()->{normalFeed=captured;deliverPrices();});
                });
                disclosures=new Disclosures(MainActivity.this,publicPages,text->{disclosureFeed=text;deliverPrices();});
                if(active)disclosures.next();else disclosures.finish();
            });
            return true;
        }
        @JavascriptInterface public String space(){return "["+sizeOf(getNoBackupFilesDir(),false)+","+cacheSize()+"]";}
        @JavascriptInterface public void clearCache(){runOnUiThread(()->clearTransient(true));}
        @JavascriptInterface public void cancelImport(){imported=null;}
        @JavascriptInterface public boolean eraseLedger(){
            try{
                if(!sheets.clearSelection()||!vault.eraseLocal())return false;
                imported=null;export=null;shared=null;ready=false;approvedImages=false;
                runOnUiThread(()->{stopPair();clearTransient(false);});
                return true;
            }catch(Exception ex){return false;}
        }
        @JavascriptInterface public String load(){
            try{return vault.load();}catch(Exception e){return "ERROR";}
        }
        @JavascriptInterface public void ready(){runOnUiThread(()->{ready=true;consume();});}
        @JavascriptInterface public String id(){return UUID.randomUUID().toString();}
        @JavascriptInterface public boolean save(String data){
            try{if(new JSONObject(data).getInt("v")!=1)return false;vault.save(data);return true;}
            catch(Exception e){return false;}
        }
        @JavascriptInterface public boolean hasHistory(){return legacyAvailable;}
        @JavascriptInterface public void parseHistory(String text,boolean legacy){
            bg.execute(()->{
                try{
                    imported=null;
                    if(legacy){
                        if(!legacyAvailable)throw new IOException();
                        byte[] snapshot=Vault.read(getAssets().open("history.zyb"),8100000);
                        openBackup(snapshot,HistoryCode.shortKey(text));
                    }else{
                        imported=HistoryCode.decode(text);
                        event("askkey","code");
                    }
                }catch(Exception e){error(legacy?"首次导入码与迁移快照不匹配，请核对原码":"未读到完整历史码，请检查前缀和粘贴内容");}
            });
        }
        private void openBackup(byte[] raw,String password)throws Exception{
            if(!HistoryCode.encrypted(raw))throw new IOException();
            String json=new String(Vault.portable(true,raw,password),StandardCharsets.UTF_8);
            imported=null;event("unlocked",json);
        }
        @JavascriptInterface public void unlock(String key,boolean useShortKey){
            bg.execute(()->{
                try{openBackup(imported,useShortKey?HistoryCode.shortKey(key):key);}
                catch(Exception e){error("密码或导入码不匹配，或文件已损坏。原账本未更改");}
            });
        }
        @JavascriptInterface public void pick(){runOnUiThread(()->allowImage(()->openDoc("image/*",PICK)));}
        @JavascriptInterface public void file(){imported=null;runOnUiThread(()->openDoc("*/*",IMPORT));}
        @JavascriptInterface public void exportChanges(String json,String date){
            if(!date.matches("[0-9-]{10}"))return;
            sendFile(json.getBytes(StandardCharsets.UTF_8),"SumBuddy-待核对-"+date+".json","application/json");
        }
        @JavascriptInterface public void backup(String key,boolean copyCode){
            bg.execute(()->{try{
                String raw=vault.load();if(raw.isEmpty())throw new IOException();
                byte[] sealed=Vault.portable(false,raw.getBytes(StandardCharsets.UTF_8),key);
                if(!copyCode)sendFile(sealed,"SumBuddy-"+System.currentTimeMillis()+".zyb","application/octet-stream");
                else{
                    if(sealed.length>134990){error("账本较大，请改用加密备份文件");return;}
                    String text=HistoryCode.encode(sealed);
                    runOnUiThread(()->{
                        if(!active||isFinishing()||isDestroyed()){error("请在前台重新生成历史码");return;}
                        try{
                            ClipData clip=ClipData.newPlainText("SumBuddy 加密历史码",text);
                            PersistableBundle extras=new PersistableBundle();
                            extras.putBoolean("android.content.extra.IS_SENSITIVE",true);
                            clip.getDescription().setExtras(extras);
                            android.content.ClipboardManager clipboard=getSystemService(android.content.ClipboardManager.class);
                            clipboard.setPrimaryClip(clip);
                            event("toast","加密历史码已复制，密码请分开保管");
                        }catch(Exception e){error("无法复制，请改用备份文件");}
                    });
                }
            }catch(Exception e){error("无法创建备份，请检查密码或存储空间");}});
        }
        @JavascriptInterface public void pair(){
            runOnUiThread(()->{
                if(inbox!=null){stopPair();return;}
                try{
                    inbox=new Inbox(t->runOnUiThread(()->{if(active&&inbox!=null)event("draft",t);}));
                    event("pair",inbox.code);
                    Inbox fresh=inbox;
                    web.postDelayed(()->{if(inbox==fresh)stopPair();},600000);
                }catch(Exception e){error("无法开启 USB 草稿接收");}
            });
        }
    }
}
