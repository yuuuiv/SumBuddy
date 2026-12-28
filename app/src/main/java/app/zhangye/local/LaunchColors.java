package app.zhangye.local;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import java.util.ArrayList;
import java.util.List;

/** Persistent launcher choices belong to PackageManager, independent of ledger and in-app theme. */
final class LaunchColors {
    private static final String KEYS="bamgdefc";
    private static final String[] SUFFIX={"Blue","Green","Midnight","Gold","Graphite","Mono","Pearl","Apricot"};
    private static final int ON=PackageManager.COMPONENT_ENABLED_STATE_ENABLED;
    private static final int OFF=PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
    private static final int KEEP=PackageManager.DONT_KILL_APP;
    static String active(String preference,boolean night){
        if(!preference.startsWith("auto-"))return preference;
        String key=preference.substring(5);
        if(night)return key.equals("m")?"midnight":dark(key)?key:"c";
        return dark(key)?key.equals("c")?"b":"f":key;
    }
    static boolean dark(String key){
        return switch(key){case "c","d","e","g","midnight"->true;default->false;};
    }
    static String background(String key){
        return switch(key){
            case "a"->"#eff5f1";case "c"->"#141b23";case "d"->"#18191c";case "e"->"#070707";
            case "f"->"#f4f5f7";case "g"->"#14120f";case "m"->"#efeffb";case "midnight"->"#0d0d29";
            default->"#f0f4fc";
        };
    }
    static String navigation(String key){
        return switch(key){
            case "d"->"#24262b";case "e"->"#141414";case "g"->"#211e19";case "midnight"->"#171739";
            default->"#202934";
        };
    }
    private static ComponentName alias(Context ctx,int index){
        return new ComponentName(ctx,"app.zhangye.local.Launcher"+SUFFIX[index]);
    }
    private static boolean enabled(Context ctx,int i){
        int setting=ctx.getPackageManager().getComponentEnabledSetting(alias(ctx,i));
        return setting==ON||i==0&&setting==PackageManager.COMPONENT_ENABLED_STATE_DEFAULT;
    }
    static synchronized String current(Context ctx){
        for(int i=0;i<KEYS.length();i++)if(enabled(ctx,i))return KEYS.substring(i,i+1);
        return "b";
    }
    static synchronized boolean select(Context ctx,String next){
        if(next==null||next.length()!=1||KEYS.indexOf(next)<0)return false;
        final int index=KEYS.indexOf(next);
        PackageManager pm=ctx.getPackageManager();
        try{
            if(Build.VERSION.SDK_INT>=33){
                Batch.apply(ctx,index);
            }else{
                // Keep at least one launcher available even if the process is interrupted.
                if(!enabled(ctx,index))pm.setComponentEnabledSetting(alias(ctx,index),ON,KEEP);
                if(!enabled(ctx,index))return false;
                for(int i=0;i<KEYS.length();i++)if(i!=index&&enabled(ctx,i))
                    pm.setComponentEnabledSetting(alias(ctx,i),OFF,KEEP);
            }
            for(int i=0;i<KEYS.length();i++)if(enabled(ctx,i)!=(i==index))return false;
            return true;
        }catch(RuntimeException e){return false;}
    }
    @android.annotation.TargetApi(33)
    private static final class Batch {
        static void apply(Context ctx,int index){
            List<PackageManager.ComponentEnabledSetting> ops=new ArrayList<>();
            for(int i=0;i<KEYS.length();i++)if(enabled(ctx,i)!=(i==index))
                ops.add(new PackageManager.ComponentEnabledSetting(alias(ctx,i),i==index?ON:OFF,KEEP));
            if(!ops.isEmpty())ctx.getPackageManager().setComponentEnabledSettings(ops);
        }
    }
}
