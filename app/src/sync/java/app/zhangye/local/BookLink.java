package app.zhangye.local;

import java.util.regex.*;

final class BookLink {
    private static final Pattern LINK=Pattern.compile(
        "(?:https://docs\\.google\\.com/spreadsheets/(?:u/[0-9]+/)?d/([A-Za-z0-9_-]{20,100})(?:[/?#]\\S*)?|([A-Za-z0-9_-]{20,100}))");
    static String parse(String value){
        if(value==null||value.length()>2048)return "";
        Matcher m=LINK.matcher(value.trim());
        if(!m.matches())return "";
        return m.group(1)==null?m.group(2):m.group(1);
    }
}
