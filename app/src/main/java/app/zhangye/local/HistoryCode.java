package app.zhangye.local;
import java.io.IOException;
import java.util.Base64;
import java.util.Locale;
import java.text.Normalizer;

/** Text representation of the same password-protected archive as a .zyb backup. */
final class HistoryCode {
    static final int MAX_TEXT=180000;
    static final String PREFIX="ZYH1:";
    static boolean encrypted(byte[] raw){
        return raw!=null&&raw.length>=48&&raw[0]=='Z'&&raw[1]=='Y'&&raw[2]=='0'&&raw[3]=='1';
    }
    static String shortKey(String text) throws IOException {
        if(text==null||text.length()>120)throw new IOException();
        String letters=Normalizer.normalize(text,Normalizer.Form.NFKC).toUpperCase(Locale.ROOT)
                .replaceAll("[\\s\\p{Z}‐‑‒–—−-]","");
        if(!letters.matches("[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{20}"))throw new IOException();
        return letters.substring(0,5)+"-"+letters.substring(5,10)+"-"+letters.substring(10,15)+"-"+letters.substring(15);
    }
    static String encode(byte[] archive) throws IOException {
        if(!encrypted(archive)||archive.length>134990)throw new IOException();
        return PREFIX+Base64.getUrlEncoder().withoutPadding().encodeToString(archive);
    }
    static byte[] decode(String text) throws IOException {
        if(text==null||text.length()>MAX_TEXT+5000)throw new IOException();
        String s=text.replaceAll("[\\s\\p{Z}\uFEFF]","");
        if(s.length()>MAX_TEXT||!s.startsWith(PREFIX))throw new IOException();
        try{
            byte[] raw=Base64.getUrlDecoder().decode(s.substring(PREFIX.length()));
            if(!encrypted(raw))throw new IOException();
            return raw;
        }catch(IllegalArgumentException bad){throw new IOException(bad);}
    }
}
