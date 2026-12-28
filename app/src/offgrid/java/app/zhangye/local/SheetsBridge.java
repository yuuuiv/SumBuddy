package app.zhangye.local;
import android.app.Activity;
import android.content.Intent;
import java.util.function.BiConsumer;

final class SheetsBridge {
    SheetsBridge(Activity activity,BiConsumer<String,String> emit){}
    boolean enabled(){return false;}
    boolean clearSelection(){return true;}
    boolean result(int request,int result,Intent data){return false;}
    void close(){}
}
