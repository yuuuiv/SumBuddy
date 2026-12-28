package app.zhangye.local;
import android.net.*;
import java.nio.charset.StandardCharsets;
import java.io.*;
import org.json.JSONObject;
import java.util.function.Consumer;

/** A paired desktop can deliver drafts while the Android app is visible. No ledger methods. */
final class Inbox implements AutoCloseable {
    private final LocalServerSocket socket;
    final String code=Vault.random(15);
    private volatile boolean open=true;
    private final Consumer<String> deliver;
    Inbox(Consumer<String> sink)throws IOException{
        deliver=sink;
        socket=new LocalServerSocket("zhangye."+code);
        new Thread(this::receive,"draft-inbox").start();
    }
    private void receive(){
        while(open){
            try(LocalSocket s=socket.accept()){
                int uid=s.getPeerCredentials().getUid();
                if(!open||(uid!=0&&uid!=2000))continue;
                s.setSoTimeout(3500);
                InputStream in=s.getInputStream();
                ByteArrayOutputStream b=new ByteArrayOutputStream();
                int ch;while((ch=in.read())>=0&&ch!=10&&b.size()<20000)b.write(ch);
                if(ch!=10||!open)continue;
                JSONObject packet=new JSONObject(new String(b.toByteArray(),StandardCharsets.UTF_8));
                String msg=packet.optString("draft","");
                if(!code.equals(packet.optString("code"))||msg.isEmpty()||msg.length()>12000)continue;
                deliver.accept(msg);
                s.getOutputStream().write("DRAFT\n".getBytes(StandardCharsets.US_ASCII));
            }catch(Exception ignored){if(!open)return;}
        }
    }
    public void close(){
        open=false;
        try{socket.close();}catch(Exception ignored){}
    }
}

