package app.zhangye.local;

import java.text.Normalizer;
import java.util.*;

/** Locate the dark fare and pale timestamp at the right of each transit row.
 *  Their position survives missing labels, line merges and OCR block reordering. */
final class TransitRows {
    static boolean matches(String raw){
        String s=Normalizer.normalize(raw,Normalizer.Form.NFKC).replaceAll("[\\s\\u200B-\\u200F\\uFEFF]","");
        return !s.matches(".*(?:一卡通|公交卡|充值成功|充值\\+|订单编号|支付方式).*")&&
            (s.matches(".*消费记录.{0,4}充值记录.*")||s.contains("上海交通卡")||s.contains("上海公共交通卡"))&&
            (s.contains("交易成功")||s.contains("交易记录")&&s.matches(".*消费[-一−–]?\\d+[.·]\\d{2}元.*"));
    }
    final int width,slot;
    final int[] centers,pixels;
    // Two OCR lines per expense, with equal white padding on each side.
    private TransitRows(int width,int slot,List<int[]> bands,int[] input){
        this.width=width;
        this.slot=slot;
        centers=new int[bands.size()];
        pixels=new int[width*slot*centers.length];
        Arrays.fill(pixels,0xffffffff);
        for(int i=0;i<centers.length;i++){
            int[] band=bands.get(i);
            centers[i]=(band[0]+band[1])/2;
            int y0=i*slot+slot/2-centers[i];
            for(int y=band[0];y<=band[1];y++){
                for(int x=0;x<width;x++){
                    int v=grey(input[y*width+x]);
                    // Darken grey numerals without connecting the thin strokes.
                    if((i&1)==1)v=Math.min(255,Math.max(0,(v-148)*3));
                    pixels[(y0+y)*width+x]=0xff000000|v*0x010101;
                }
            }
        }
    }
    private static int grey(int color){
        return ((color>>16&255)+2*(color>>8&255)+(color&255))/4;
    }
    // Input is the right-hand 46% of the screen, ending at 96% of its width.
    static TransitRows find(int screen,int w,int h,int[] input){
        if(screen<320||h<=screen||w*h!=input.length)return null;
        List<int[]> bands=new ArrayList<>(),pairs=new ArrayList<>();
        int first=-1,last=-1,left=w,right=0,gap=Math.max(2,screen/160);
        for(int y=0;y<=h;y++){
            int x0=w,x1=0,count=0;
            if(y<h)for(int x=0;x<w;x++){
                if(grey(input[y*w+x])<207){count++;x0=Math.min(x0,x);x1=x;}
            }
            if(count>screen/128){
                if(first<0)first=y;
                last=y;left=Math.min(left,x0);right=Math.max(right,x1);
            }else if(first>=0&&(y-last>gap||y==h)){
                if(last-first>screen*.009&&last-first<screen*.062&&right>w*.79)
                    bands.add(new int[]{first,last,left,right});
                first=-1;left=w;right=0;
            }
        }
        for(int i=0;i+1<bands.size();i++){
            int[] fare=bands.get(i),time=bands.get(i+1);
            int spacing=time[0]-fare[1];
            if(spacing>0&&spacing<screen*.055&&time[3]-time[2]>screen*.235&&
               fare[2]-time[2]>screen*.025&&Math.abs(fare[3]-time[3])<screen*.045){
                pairs.add(fare);pairs.add(time);i++;
            }
        }
        int slot=Math.round(.089f*screen);
        if(pairs.size()<2||pairs.size()>80||(long)slot*w*pairs.size()>4500000)return null;
        return new TransitRows(w,slot,pairs,input);
    }
    String[] originals(String[] lines,List<Integer> ys){
        String[] fields=new String[centers.length];
        Arrays.fill(fields,"");
        for(int j=0;j<lines.length;j++){
            int best=-1,dist=slot/2;
            for(int i=0;i<fields.length;i++){
                int dy=Math.abs(ys.get(j)-centers[i]);
                if(dy<dist){best=i;dist=dy;}
            }
            if(best>=0)fields[best]+=lines[j]+" ";
        }
        return fields;
    }
}
