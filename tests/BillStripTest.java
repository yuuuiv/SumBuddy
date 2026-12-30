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
        String id="1000000000000000123";
        String[] order={"交易成功","成交价 (已到达您的支付宝) ￥40.00","订单编号 "+id+" 复制","交易快照"};
        strip=OrderStrip.find(order,Arrays.asList(200,900,1000,1100),1080,2200);
        if(strip==null||strip.payment||strip.row!=2)throw new AssertionError();
        if(!strip.merge(order,id).contains(id)||!strip.merge(order,"").contains(id))throw new AssertionError();
        String mismatch=strip.merge(order,"1000000000000000125");
        if(mismatch.contains(id)||!mismatch.contains("订单编号 待核对"))throw new AssertionError();
        order[2]="订单编号 复制";
        if(!strip.merge(order,id).contains(id))throw new AssertionError();
        order[0]="待买家确认收货";
        order[1]="成交价 ￥40.00";
        order[2]="订单编号 "+id+" 复制";
        if(OrderStrip.find(order,Arrays.asList(200,900,1000,1100),1080,2200)!=null)throw new AssertionError();
        System.out.println("PASS conservative second pass on payment row and completed seller ID");
    }
}
