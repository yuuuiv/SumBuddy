package app.zhangye.local;

import java.io.IOException;
import org.json.*;

public final class SheetSessionTest {
    static long clock;
    static final class Mock implements SheetSession.Api {
        int reads,posts,rev;
        boolean failAfterWrite,expireOnRead,failReadback;
        @Override public JSONObject send(String path,JSONObject body)throws Exception{
            if(path.startsWith("/values:batchGet?")){
                if(body!=null||path.split("&ranges=").length!=SheetSession.RANGES.length+1)throw new AssertionError();
                if(failReadback&&posts==3)throw new SheetSession.Rejected("unauthorized");
                ++reads;
                if(expireOnRead)clock+=SheetSession.MAX_AGE;
                JSONArray result=new JSONArray();
                for(int i=0;i<SheetSession.RANGES.length;i++)result.put(new JSONObject().put("values",new JSONArray().put(new JSONArray().put(rev))));
                return new JSONObject().put("valueRanges",result);
            }
            if(path.startsWith("?fields=")&&body==null)return SheetRequestsTest.fixture(false,false,false,false);
            if(!path.equals(":batchUpdate")||body==null||body.getJSONArray("requests").length()!=5)throw new AssertionError();
            posts++;rev++;
            if(failAfterWrite)throw new IOException();
            JSONArray r=new JSONArray();
            for(int i=0;i<5;i++)r.put(new JSONObject());
            return new JSONObject().put("replies",r);
        }
    }
    static void check(boolean b){if(!b)throw new AssertionError();}
    static void rejected(SheetSession session,Mock client,String ticket,String match)throws Exception{
        try{session.commit(client,ticket);throw new AssertionError("accepted an unsafe commit");}
        catch(SheetSession.Problem ex){check(ex.getMessage().contains(match));}
    }
    public static void main(String[] args)throws Exception{
        String id=SheetRequestsTest.id;
        JSONObject t=new JSONObject().put("kind","tx").put("row",39).put("id","XY-"+id).put("amount",19.88).put("date",46384)
             .put("account","支付宝余额").put("type","收入").put("target","").put("memo","测试");
        JSONObject o=new JSONObject().put("kind","change").put("id",id).put("row",43).put("status","已到账").put("received",19.88)
             .put("account","支付宝余额").put("paidOn",46384).put("was","已发货");
        String json=new JSONArray().put(t).put(o).toString();
        SheetSession session=new SheetSession(()->clock);
        Mock client=new Mock();
        check(session.stage(json).isEmpty());
        session.preview(client);
        String ref=session.stage(json);
        check(session.matches(ref)&&session.stage("[]").isEmpty()&&client.posts==0&&client.reads==1);
        rejected(session,client,"other","失效");
        session.dismiss();rejected(session,client,ref,"失效");
        session.preview(client);ref=session.stage(json);
        clock+=SheetSession.MAX_AGE;rejected(session,client,ref,"失效");
        session.preview(client);ref=session.stage(json);
        client.expireOnRead=true;rejected(session,client,ref,"失效");client.expireOnRead=false;
        session.preview(client);ref=session.stage(json);
        client.rev++;rejected(session,client,ref,"有变动");
        session.preview(client);ref=session.stage("[]");session.commit(client,ref);
        check(client.posts==0);
        session.preview(client);ref=session.stage(json);
        int reads=client.reads;
        String after=session.commit(client,ref);
        check(client.posts==1&&client.reads==reads+2&&new JSONArray(after).getJSONArray(0).getJSONArray(0).getInt(0)==2);
        rejected(session,client,ref,"失效");
        session.preview(client);ref=session.stage(json);
        client.failAfterWrite=true;rejected(session,client,ref,"未能核实");
        rejected(session,client,ref,"失效");
        check(client.posts==2&&client.rev==3);
        session.preview(client);session.commit(client,session.stage("[]"));
        check(client.posts==2);
        client.failAfterWrite=false;client.failReadback=true;
        session.preview(client);ref=session.stage(json);
        rejected(session,client,ref,"已接受提交");
        rejected(session,client,ref,"失效");
        check(client.posts==3);
        System.out.println("PASS: read-only preview and pull, frozen batch, cancellation, stale data, expiry before and during verification, single post, readback, lost reply and replay protection");
    }
}
