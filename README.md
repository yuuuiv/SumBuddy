# SumBuddy

Sum 是合计，Buddy 是搭子。SumBuddy 是一个 Android 记账工具，可以分别查看钱何时赚到、何时收到。

[下载最新版 SumBuddy.apk](https://github.com/yuuuiv/SumBuddy/releases/latest/download/SumBuddy.apk) · [版本记录](https://github.com/yuuuiv/SumBuddy/releases)

## 开始使用

适用于 Android 8.0 及以上的 ARM64 设备。可先用演示账本体验，也可从零设置自己的账户。已安装同签名旧版时，建议先保存一份加密备份，再直接覆盖更新。卸载或清除应用数据会丢失本机账本。

- 在流水页切换收付实现和权责发生。应收应付可以分次结算，每笔结算更新待结金额。
- 在闲鱼页选择订单截图。待发货和已发货只登记待收。交易成功时，以「预估到手」预填实际到账，支持切换支付宝和微信。请检查订单号、日期、手续费和收款账户，再确认保存。
- 在设置页手动检查正式版本。点下载后用系统安装器确认更新。

## 数据与同步

账本保存在应用私有目录，使用 Android Keystore 加密。截图在设备上识别。请妥善保存备份和密码，注意明文导出文件中的个人信息。

Google 表格同步依赖与本应用匹配的账本模板、已有同步基线、Google Play 服务和获授权的 Google 账号。空白表格无法直接同步。自行编译联网版时，需要为自己的应用签名配置 Google 授权项目并启用 Sheets API。

1. 绑定自己的表格，点同步读取差异。预览会列出两个方向的改动和冲突。
2. 核对后点确认。应用复查表格，按本次预览提交，再回读结果。预览有效期为十分钟。
3. 如果网络中断，请重新读取差异。程序按订单编号和项目编号核对已经提交的内容。

表格同步覆盖支持的人民币流水、闲鱼订单和往来结算。外币、分摊设置、持仓和订阅设置仍需本机备份。检查版本只访问 GitHub 的公开发行信息。

## 本地构建

使用 JDK 17、Gradle 8.11.1、Android SDK 35 和 Node.js 20 或更高版本。在项目根目录运行以下命令。

```sh
node tests/friends.cjs
node tests/receipt.cjs
gradle :app:assembleRelease -Plite -PpersonalSheets
```

构建结果位于 `app/build/outputs/apk/release/`，发布前需自行签名。省略 `-PpersonalSheets` 可生成不带联网权限的版本，省略 `-Plite` 可构建多架构包。为延续旧版应用数据，Android application ID 保持不变。
