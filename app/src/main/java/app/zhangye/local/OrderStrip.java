package app.zhangye.local;

import java.text.Normalizer;
import java.util.List;
import java.util.regex.Pattern;

/** Local second pass for short rows in a receipt. */
final class OrderStrip {
    private static final Pattern LABEL=Pattern.compile("[订訂][单單](?:[编編缟])?[号號昜写]");
    private static final Pattern END=Pattern.compile("交易快照|交易[单号]|支付宝交易|微信交易|支付订单|收货地址|买家昵称|下单时间|付款时间|发货时间|成交时间|卖出获|还能赚");
    private static final Pattern PRICE=Pattern.compile("成交[价份]|预估到[手账帐]|实际到[手账帐]|实收金额|到账金额");
    private static final Pattern COMPLETED=Pattern.compile("交易成功|交易完成|已(?:到达|到[账帐][至到]?|存入|转入)[您你]?的?(?:支付宝|微信)");
    final int row,left,top,width,height;

    final boolean payment;
    private OrderStrip(int row,int w,int h,int center,boolean payment){
        this.payment=payment;
        this.row=row;
        left=Math.round((payment ? .04f : .265f)*w);
        width=Math.round((payment ? .96f : .85f)*w)-left;
        int half=Math.max(16,Math.round(.034f*w));
        top=Math.max(0,center-half);
        height=Math.min(h,center+half)-top;
    }

    private static String compact(String text){
        return Normalizer.normalize(text,Normalizer.Form.NFKC).replaceAll("[\\s\\u200B-\\u200F\\uFEFF]","");
    }

    static OrderStrip find(String[] lines,List<Integer> centers,int w,int h){
        if(w>=h||w<320||w>4200||lines.length!=centers.size())return null;
        // A single successful bill can lose part of the small payment row.
        // Never replace a card, a split payment or an explicit wallet subtype.
        String all=compact(join(lines));
        if(all.contains("支付成功")&&!all.contains("组合")&&all.indexOf("支付成功")==all.lastIndexOf("支付成功")){
            int candidate=-1;
            for(int i=0;i<lines.length;i++){
                String value=method(lines[i]);
                if(value==null)continue;
                if(candidate>=0||!value.matches("(?:[余餘][颜顏额額领颌颔]?[宝寶]?|[额額][宝寶]|[宝寶])?")||value.equals("余额宝"))return null;
                candidate=i;
            }
            if(candidate>=0)return new OrderStrip(candidate,w,h,centers.get(candidate),true);
        }
        // A complete-looking number can still contain a wrong digit. Re-read
        // the low-contrast seller ID before matching it against a payment.
        boolean verifySale=COMPLETED.matcher(all).find();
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
                if(value.matches("[0-9]{19}")&&!verifySale)return null;
            }else if(t.contains("复制")){
                if(copy!=-1)return null;
                copy=i;
            }
        }
        int index=order<0?copy:order;
        if(index<0)return null;
        OrderStrip strip=new OrderStrip(index,w,h,centers.get(index),false);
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

    private static String method(String s){
        String t=compact(s).replaceAll("[|丨:>›〉》→]","");
        return t.matches("(?:付款方式|支付方式|扣款方式).*")?t.substring(4):null;
    }

    String merge(String[] lines,String detected){
        if(payment){
            String value=method(detected);
            if(!"余额宝".equals(value)&&!"余额宝可用".equals(value)&&!"余额宝攒着".equals(value))return join(lines);
            String[] copy=lines.clone();
            copy[row]="付款方式 "+value;
            return join(copy);
        }
        String digits=compact(detected);
        if(!digits.matches("[0-9]{19}"))return join(lines);
        String old=compact(lines[row]).replaceAll("[^0-9]","");
        String[] result=lines.clone();
        if(old.length()>=19&&!old.equals(digits)){
            if(old.length()==19&&COMPLETED.matcher(compact(join(lines))).find()){
                result[row]="订单编号 待核对 复制";
                return join(result);
            }
            return join(lines);
        }
        result[row]="订单编号 "+digits+" 复制";
        return join(result);
    }
}
