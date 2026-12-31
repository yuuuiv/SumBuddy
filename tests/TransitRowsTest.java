package app.zhangye.local;
import java.util.Arrays;

public final class TransitRowsTest {
    public static void main(String[] args){
        if(!TransitRows.matches("交易记录\n消费记录 充值记录\n消费 -4.00元 交易成功")||
           TransitRows.matches("交易记录\n消费记录 充值记录\n充值成功")||
           TransitRows.matches("交易成功\n订单编号"))throw new AssertionError();
        for(int size:new int[]{480,1080,1440}){
            int w=Math.round(.46f*size),h=size*2;
            int[] pixels=new int[w*h];
            Arrays.fill(pixels,0xffffffff);
            for(int row=0;row<9;row++){
                int y=(int)(size*(.36+.17*row));
                for(int k=y;k<y+.033*size;k++)
                    Arrays.fill(pixels,k*w+(int)(.27*size),k*w+(int)(size*.42),0xff151515);
                for(int k=y+(int)(.057*size);k<y+.084*size;k++)
                    Arrays.fill(pixels,k*w+(int)(.1*size),k*w+(int)(size*.42),0xffa4a4a4);
            }
            TransitRows r=TransitRows.find(size,w,h,pixels);
            if(r==null||r.centers.length!=18)throw new AssertionError();
            if((r.pixels[(r.slot+r.slot/2)*w+w/2]&255)>=100)throw new AssertionError();
            String[] first=r.originals(new String[]{"title","消费","交易成功","消费"},
                Arrays.asList(15,r.centers[0],r.centers[1],r.centers[4]));
            if(!first[0].trim().equals("消费")||!first[2].isEmpty()||!first[4].contains("消费"))throw new AssertionError();
            Arrays.fill(pixels,0xffffffff);
            if(TransitRows.find(size,w,h,pixels)!=null)throw new AssertionError();
        }
        System.out.println("PASS: fare and timestamp strip isolation, grey contrast and missing first-pass lines");
    }
}
