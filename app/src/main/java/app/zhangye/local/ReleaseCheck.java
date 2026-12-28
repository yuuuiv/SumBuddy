package app.zhangye.local;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

final class ReleaseCheck {
    static final String REPO="yuuuiv/SumBuddy",ASSET="SumBuddy.apk";
    private static final Pattern TAG=Pattern.compile("v(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})");
    static boolean newer(String tag,String installed){
        Matcher a=TAG.matcher(tag),b=TAG.matcher("v"+installed);
        if(!a.matches()||!b.matches())return false;
        for(int i=1;i<=3;i++){
            int delta=Integer.parseInt(a.group(i))-Integer.parseInt(b.group(i));
            if(delta!=0)return delta>0;
        }
        return false;
    }
    static String parse(JSONObject release)throws Exception{
        String tag=release.getString("tag_name");
        if(!TAG.matcher(tag).matches()||release.getBoolean("draft")||release.getBoolean("prerelease"))return "";
        JSONArray files=release.getJSONArray("assets");
        String expected="https://github.com/"+REPO+"/releases/download/"+tag+"/"+ASSET;
        for(int i=0;i<files.length();i++){
            JSONObject f=files.getJSONObject(i);
            if(ASSET.equals(f.optString("name"))&&"uploaded".equals(f.optString("state"))&&f.optLong("size")>0
                    &&expected.equals(f.optString("browser_download_url")))return tag;
        }
        return "";
    }
    static String fetch()throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://api.github.com/repos/"+REPO+"/releases/latest").openConnection();
        try{
            c.setConnectTimeout(9000);c.setReadTimeout(12000);
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setRequestProperty("Accept","application/vnd.github+json");
            c.setRequestProperty("User-Agent","SumBuddy-Android");
            if(c.getResponseCode()!=200)return "";
            return parse(new JSONObject(new String(Vault.read(c.getInputStream(),524288),StandardCharsets.UTF_8)));
        }finally{c.disconnect();}
    }
}
