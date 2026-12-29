package app.zhangye.local;

import java.nio.file.*;

public class BankRatesTest {
    public static void main(String[] args) throws Exception {
        String header = "<table><tr><th>货币名称</th><th>现汇买入价</th><th>现钞买入价</th>"
              + "<th>现汇卖出价</th><th>现钞卖出价</th><th>中行折算价</th><th>发布日期</th></tr>";
        StringBuilder data = new StringBuilder(header);
        for (String name : new String[]{"美元","日元","港币","韩国元"}) {
            data.append("<tr><td>").append(name).append("</td><td>4.0</td><td>3.9</td><td>4.1</td>")
                .append("<td>4.2</td><td>4.3</td><td>2026/01/05 13:00:00</td></tr>");
        }
        String html = data + "</table>";
        if (!Quotes.bank(html).contains("JPY|4.0|3.9|2026-01-05 13:00:00|4.1\n")) throw new AssertionError();
        for (String bad : new String[]{html.replace("现汇卖出价", "现钞卖出价"),
                html.replace("4.1", ""),html.replace("4.1","3.5"),html.replace("日元","美元")}) {
            if (!Quotes.bank(bad).isEmpty()) throw new AssertionError("unexpected quote");
        }
        if (args.length>0) {
            String bank = Quotes.bank(Files.readString(Path.of(args[0])));
            if (bank.lines().count()!=4) throw new AssertionError("missing currency");
            System.out.print(bank);
        }
        System.out.println("PASS: BOC quote schema, buy and sell columns, missing values, invalid and duplicate rows");
    }
}
