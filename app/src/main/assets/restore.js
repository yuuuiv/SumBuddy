'use strict';
const Restore=(()=>{
 const bundled=()=>!!App.hasHistory?.();
 let waitingKey='',sourceKind='',filePending=false;
 function reset(){
   waitingKey='';sourceKind='';filePending=false;App.cancelImport();
   keyImport=null;patchOnly=false;
 }
 function entry(){
   const help=bundled()?'输入私人迁移包配套的 20 位首次导入码即可解锁快照。':'旧版首次导入码需配合原始 .zyb 文件使用。';
   return head('导入账本')+`<div class="card restoreBox">
     <h2>解析历史码</h2><p class="hint">${help} 也可粘贴以 ZYH1: 开头的完整历史码。</p>
     <label>首次导入码或完整历史码
     <textarea id="historyCode" maxlength="185000" rows="3" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="在这里输入或粘贴"></textarea></label>
     ${btn('parseCode','解析历史码 '+ic('next'),'primary full mt')}</div>`+
     title('从文件恢复')+list(action('file','导入文件',db?'加密备份、历史码文本或 AI 草稿':'选择 .zyb 备份或完整历史码文本',0,'down'))+
     note('核对预览并确认后才会保存。'+(db?'匹配的迁移更新可预览补入。完整备份会替换现有记录，建议先备份。':'解密和预览均在本机完成。'));
 }
 function password(){
   const file=sourceKind==='file';
   return head(file?'解锁账本文件':'解锁历史码')+`<div class="card restoreBox">
     <h2>输入${file?'文件':'备份'}密码</h2>
     <p class="hint">${file?'使用备份时设置的密码。旧版初始文件可勾选下方选项，输入首次导入码。':'输入生成这份完整历史码时设置的密码。'}</p>
     <label>${file?'密码或首次导入码':'备份密码'}<input id="key" type="password" autocomplete="off" maxlength="120"></label>
     ${file?'<label class="check"><input type="checkbox" id="shortKey"><span>使用旧版 20 位首次导入码</span></label>':''}
     ${btn('unlock','解锁并预览','primary full mt')}</div>`+
     note('解密失败时可重新输入。未确认导入前，原账本保持不变。');
 }
 function pick(k=''){
   reset();waitingKey=k;filePending=true;working=true;App.file();
 }
 function decrypt(k,short){
   working=true;toast('正在本机解密…');App.unlock(k,short);
 }
 function act(a){
   if(a==='codeEntry'){reset();goto('historyCode');return true}
   if(a==='file'){pick();return true}
   if(a==='cancelImport'){reset();goto(Navigation.previous(db?'settings':'unlock',['import','restore']));return true}
   if(a==='unlock'){
     const k=$('#key').value.trim();
     if(!k)throw Error('请填写导入码或密码');
     decrypt(k,!!$('#shortKey')?.checked);return true;
   }
   if(a!=='parseCode')return false;
   let s=$('#historyCode').value.trim();
   if(!s)throw Error('请输入首次导入码或粘贴完整历史码');
   const old=!s.startsWith('ZYH1:');
   if(old){
     s=s.normalize('NFKC').replace(/[\s‐‑‒–—−-]/g,'').toUpperCase();
     if(!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{20}$/.test(s))
       throw Error('请核对 20 位首次导入码或完整的 ZYH1: 历史码');
   }
   $('#historyCode').value='';
   if(old&&!bundled()){toast('请选择这组导入码对应的原账本文件');pick(s);return true}
   sourceKind=old?'bundle':'code';working=true;
   toast(old?'正在打开迁移快照…':'正在解析完整历史码…');App.parseHistory(s,old);
   return true;
 }
 function receive(k,s){
   if(k==='fileCancelled'){reset();working=false;toast('');return true}
   if(k==='error'){filePending=false;waitingKey='';working=false;return false}
   if(k==='draft'&&filePending){
     filePending=false;waitingKey='';working=false;
     if(db){homeText=s;parse(s);return true}
     toast('请先创建或恢复账本，再打开草稿文件');return true;
   }
   if(k!=='askkey')return false;
   const key=waitingKey;waitingKey='';filePending=false;working=false;
   sourceKind=s;toast('');goto('import');
   if(key&&s==='file'){$('#shortKey').checked=true;decrypt(key,true)}
   return true;
 }
 function warning(){
   return sourceKind==='bundle'?note('这是随迁移包保存的旧快照。此后在手机上新增的记录不在其中，如需保留请使用手机最新备份。',true):'';
 }
 return {bundled,entry,password,act,receive,reset,warning};
})();
