package app.zhangye.local;
import java.util.Arrays;

final class BillStripTest {
    public static void main(String[] args){
        String[] bill={"支付成功","|付款方式 余颜宝>","商品说明 示例"};
        OrderStrip strip=OrderStrip.find(bill,Arrays.asList(220,310,380),1080,2200);
        if(strip==null||!strip.payment||!strip.merge(bill,"付款方式 余额宝>").contains("付款方式 余额宝"))throw new AssertionError();
        if(!strip.merge(bill,"付款方式 花呗").contains("余颜宝"))throw new AssertionError();
        for(String method:new String[]{"余额宝","余额宝攒着","银行卡","组合付款","花呗"}){
            bill[1]="付款方式 "+method;
            if(OrderStrip.find(bill,Arrays.asList(220,310,380),1080,2200)!=null)throw new AssertionError();
        }
        System.out.println("PASS conservative second pass on payment row");
    }
}
