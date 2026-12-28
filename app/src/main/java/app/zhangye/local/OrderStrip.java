package app.zhangye.local;

import java.text.Normalizer;
import java.util.List;
import java.util.regex.Pattern;

/** Local second pass for pale seller order numbers. Coordinates are relative to the phone screen. */
final class OrderStrip {
    private static final Pattern LABEL=Pattern.compile("[订訂][单單](?:[编編缟])?[号號昜写]");
    private static final Pattern END=Pattern.compile("交易快照|交易[单号]|支付宝交易|微信交易|支付订单|收货地址|买家昵称|下单时间|付款时间|发货时间|成交时间|卖出获|还能赚");
    private static final Pattern PRICE=Pattern.compile("成交[价份]|预估到[手账帐]|实际到[手账帐]|实收金额");
    final int row,left,top,width,height;

    private OrderStrip(int row,int w,int h,int center){
        this.row=row;
        left=Math.round(.265f*w);
        width=Math.round(.85f*w)-left;
        int half=Math.max(16,Math.round(.034f*w));
        top=Math.max(0,center-half);
        height=Math.min(h,center+half)-top;
    }

    private static String compact(String text){
        return Normalizer.normalize(text,Normalizer.Form.NFKC).replaceAll("[\\s\\u200B-\\u200F\\uFEFF]","");
    }

    static OrderStrip find(String[] lines,List<Integer> centers,int w,int h){
        if(w>=h||w<320||w>4200||lines.length!=centers.size())return null;
        boolean price=false;
        int order=-1,copy=-1;
        for(int i=0;i<lines.length;i++){
            String t=compact(lines[i]);
            if(t.contains("商品信息")||t.contains("发货/退款状态"))return null;
            if(PRICE.matcher(t).find()){price=true;continue;}
            if(!price)continue;
            if(END.matcher(t).find())break;
            if(LABEL.matcher(t).find()){
                if(order!=-1||t.matches(".*[订訂][单單].*[订訂][单單].*"))return null;
                order=i;
                String value=LABEL.matcher(t).replaceFirst("").replaceAll("[:#⌃⌄∨∧vV^]|复制","");
                if(value.matches("[0-9]{19}"))return null;
            }else if(t.contains("复制")){
                if(copy!=-1)return null;
                copy=i;
            }
        }
        int index=order<0?copy:order;
        if(index<0)return null;
        OrderStrip strip=new OrderStrip(index,w,h,centers.get(index));
        return strip.height>=28?strip:null;
    }

    // Preserve antialiasing while stretching the low contrast gray digits. Dark themes use inverse polarity.
    static void enhance(int[] pixels){
        int min=255,max=0;
        long total=0;
        for(int i=0;i<pixels.length;i++){
            int c=pixels[i];
            int v=((c>>16&255)*77+(c>>8&255)*150+(c&255)*29)>>8;
            pixels[i]=v;
            min=Math.min(min,v);max=Math.max(max,v);total+=v;
        }
        boolean dark=total<128L*pixels.length;
        int range=Math.max(1,max-min);
        for(int i=0;i<pixels.length;i++){
            int value=(dark?max-pixels[i]:pixels[i]-min)*255/range;
            pixels[i]=0xff000000|(value*0x010101);
        }
    }

    private static String join(String[] lines){
        StringBuilder text=new StringBuilder();
        for(String line:lines)text.append(line).append('\n');
        return text.toString();
    }

    String merge(String[] lines,String detected){
        String digits=compact(detected);
        if(!digits.matches("[0-9]{19}"))return join(lines);
        String old=compact(lines[row]).replaceAll("[^0-9]","");
        if(old.length()>=19&&!old.equals(digits))return join(lines);
        String[] result=lines.clone();
        result[row]="订单编号 "+digits+" 复制";
        return join(result);
    }
}
