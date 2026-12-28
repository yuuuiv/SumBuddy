'use strict';
const palettes=[["b","Blue","海盐蓝","#294AB3","#FAFCFF","#95B4FF"],["a","Green","松石绿","#116456","#F5FFFC","#80DCC2"],["m","Midnight","午夜蓝","#191970","#F5F5FF","#929BFA"],["g","Gold","黑金","#14120F","#F5D893","#B28A46"],["d","Graphite","黑灰","#18191C","#B6B9C1","#686D77"],["e","Mono","黑白","#070707","#FFFFFF","#BFBFBF"],["f","Pearl","白灰","#FAFAFC","#5D626C","#B0B5BF"],["c","Apricot","夜色杏","#202934","#FFD3A5","#C28663"]];
const markPaths=["M40 30 H62 L74 42 V75 Q74 78 71 78 H37 Q34 78 34 75 V36 Q34 30 40 30 Z","M62 30 L74 42 H66 Q62 42 62 38 Z","M60 39 H50 C39 39 38 54 49 55 L57 56 C61 56.5 60 61 57 61 H43 V67 H57 C68 67 69 52 58 51 L50 50 C46 49.5 47 45 50 45 H60 Z M41 71 H47 V73.6 H41 Z M51 71 H57 V73.6 H51 Z M61 71 H67 V73.6 H61 Z M34 64 A3.4 3.4 0 0 1 34 70.8 Z M74 64 A3.4 3.4 0 0 0 74 70.8 Z"];
const tones=Object.fromEntries(palettes.map(([code,,name])=>[code,name]));
let toneMode='auto-b',nightOn=false,appearanceTab='theme',desktopKey='b';
try{
 const pref=App.appearance?.();
 if(/^(?:auto-)?[abcdefgm]$/.test(pref))toneMode=pref;
 nightOn=App.night?.()??matchMedia('(prefers-color-scheme: dark)').matches;
 const icon=App.currentIcon?.();
 if(tones[icon])desktopKey=icon;
}catch{}
const autoLight=k=>k==='c'?'b':'deg'.includes(k)?'f':k;
const autoDark=k=>'degm'.includes(k)?k:'c';
function paintTone(){
 const k=toneMode.slice(-1),auto=toneMode.startsWith('auto-');
 const tone=auto?(nightOn?autoDark(k):autoLight(k)):k;
 const midnight=nightOn&&tone==='m'&&auto;
 document.documentElement.dataset.tone=tone;
 document.documentElement.dataset.dark=String('cdeg'.includes(tone)||midnight);
}
paintTone();
function switchTone(next){
 if(!/^(?:auto-)?[abcdefgm]$/.test(next))throw Error('请选择可用主题');
 if(typeof App.changeAppearance==='function'&&!App.changeAppearance(next))throw Error('外观未能保存，请重试');
 toneMode=next;
 paintTone();
 goto('settings',false);
}
function switchIcon(next){
 if(!tones[next]||!App.selectIcon(next))throw Error('桌面暂时未能切换，请重试');
 desktopKey=next;
 goto('settings',false);toast('已选择'+tones[next]+'，桌面可能稍后刷新');
}
function appMark(key,brand=false){
 const [,,,bg,fg,crease]=palettes.find(x=>x[0]===key)||palettes[0];
 const fields=brand?['currentColor','currentColor','var(--blue)']:[fg,crease,bg];
 return `<svg aria-hidden="true" class="sbMark" viewBox="14 14 80 80"><path fill="${brand?'var(--blue)':bg}" d="M14 14H94V94H14Z"/>${markPaths.map((path,i)=>`<path d="${path}" fill="${fields[i]}"${brand&&i===1?' opacity=".6"':''}/>`).join('')}</svg>`;
}
function appearancePanel(){
 const active=document.documentElement.dataset.tone,auto=toneMode.startsWith('auto-'),base=toneMode.slice(-1);
 const canPick=typeof App.selectIcon==='function',icons=canPick&&appearanceTab==='desktop';
 const selected=icons?desktopKey:active;
 const subtitle=tones[selected]+(selected==='m'?' · #191970':'')+(auto&&!icons?' · 自动':'');
 const tabs=canPick?`<div class="sbTabs" role="group" aria-label="外观选项">
   <button data-act="appearanceTab" data-id="theme" aria-pressed="${!icons}">界面配色</button>
   <button data-act="appearanceTab" data-id="desktop" aria-pressed="${icons}">桌面图标</button></div>`:'';
 const colors=palettes.map(([k,,v])=>{
   const sample=icons?appMark(k):`<span class="themeDemo demo-${k}"><i></i><b></b><em></em></span>`;
   return `<button type="button" class="themeChoice" data-act="${icons?'desktopIcon':'theme'}" data-id="${k}" aria-label="${v}" aria-pressed="${selected===k}">${sample}<span>${v}</span>${selected===k?'<em class="sbCheck">'+ic('check')+'</em>':''}</button>`;
 }).join('');
 const foot=icons?'<p class="sbFoot">点选后应用到桌面，界面配色保持不变。部分桌面需要稍等或重新添加图标。</p>':
  `<button type="button" data-act="autoTone" class="autoTone" role="switch" aria-checked="${auto}"><span>跟随系统夜间模式<small>${auto?'日间用'+tones[autoLight(base)]+'，夜间用'+(base==='m'?'深色午夜蓝':tones[autoDark(base)]):'选定配色后保持不变'}</small></span><i></i></button>`;
 return title('外观',`<small>${subtitle}</small>`)+`<div class="card appearance">${tabs}<div class="tonePicker" role="group" aria-label="${icons?'桌面图标配色':'选择固定主题'}">${colors}</div>${foot}</div>`;
}
let categoryIndex=-1,categoryOrigin='history',categoryDraftIndex=-1,bulkSuggestions=[],showCategoryTotals=false;
const labelOf=r=>r.category||Categories.empty;
const categoryList=(extra='')=>Categories.names(db,m.history,extra);
function categoryStats(result){
 const stats=Categories.report(result.rows);
 return `<div class="byCategory"><button type="button" data-act="toggleCats" aria-expanded="${showCategoryTotals}" class="expandCats"><b>分类统计</b><span>${showCategoryTotals?'收起':(stats.length+' 类')} ${ic('next')}</span></button>`+
 (showCategoryTotals?(stats.length?`<div class="chartRows"><div><small>分类</small><small>收入</small><small>支出</small></div>${stats.map((s,i)=>`<button type="button" data-act="narrowCat" data-id="${esc(s.name)}"><span>${esc(s.name)}<small>${s.count} 笔</small></span><b class="positive">${s.inc?money(s.inc/100):'—'}</b><b>${s.out?money(s.out/100):'—'}</b></button>`).join('')}</div><small>点分类只看该类。按个人收支计算，单位为人民币。</small>`:`<p class="hint">这段时间没有计入收支的账单。</p>`):'')+'</div>';
}
function categoryPicker(r,i){
 return `<div class="catField"><label>账单分类${r._suggested?'<span class="suggested">已推荐</span>':''}
 <select data-k="category">${categoryList(r.category).map(x=>option(x,x,labelOf(r))).join('')}</select></label>${btn('quickCat',ic('plus')+'新建','soft',i)}</div>`;
}
function categorySettings(){
 const custom=db.customCategories||[];
 const known=m.history.reduce((n,r)=>n+(labelOf(r)===Categories.empty?1:0),0);
 const customs=custom.map((c,i)=>action('modifyCat',esc(c.name),c.words.length?esc(c.words.join('、')):'未设关键词',i)).join('');
 return head('账单分类',btn('newCat',ic('plus')+'新建'))+
 list(action('oldCats','为旧账单推荐分类',known+' 笔未分类 · 先预览再应用'))+
 title('自定义分类',`<small>${custom.length} 个</small>`)+
 (customs?list(customs):btn('newCat','添加分类和关键词','soft full'))+
 note('例如，新建「宠物」，填入「猫粮、宠物医院」。识别草稿时，关键词优先于常规建议。')+
 title('常用分类')+`<div class="card labelCloud">${Categories.common.map(s=>'<span>'+s+'</span>').join('')}</div>`+
 note('在流水详情里可更改任意一笔的分类。转账、还款和往来本金不计入收支统计。');
}
function editCategory(){
 const c=db.customCategories?.[categoryIndex];
 const count=c?m.history.filter(r=>r.category===c.name).length:0;
 return head(c?'编辑分类':'新建分类')+`<div class="card"><label>分类名称<input autocomplete="off" id="catName" maxlength="32" placeholder="例如 宠物" value="${esc(c?.name)}"></label>
 <label>匹配关键词（可选）<input id="catWords" maxlength="260" autocomplete="off" placeholder="猫粮、宠物医院" value="${esc(c?.words.join('、'))}"></label>
 <p class="hint">关键词用顿号或逗号分隔，每类最多 10 个。</p>
 <div id="catError" class="negative" role="alert"></div></div>`+
 (count?note('此分类已有 '+count+' 笔流水。保存新名称后，这些流水会同时改名，金额不变。'):'')+
 rowActions('back','saveCat',c?'保存分类':'添加分类')+
 (c&&!count?btn('deleteCat','删除此空分类','danger full mt'):'');
}
function singleCategory(){
 const r=m.history[chosen];
 return head('更改分类')+`<div class="card"><h3 class="wrap">${esc(r.memo||r.type)}</h3><p class="hint">${esc(r.date)} · ${money(r.amount,r.ccy)} · ${esc(r.account)}</p>
 <label>当前分类为${esc(labelOf(r))}<select id="changeCat">${categoryList().map(n=>option(n,n,labelOf(r))).join('')}</select></label></div>`+
 note('仅更改这笔流水的分类，余额和收支金额不变。')+btn('saveOneCat','保存分类','primary full mt')+btn('newFromDetail','新建分类','soft full mt');
}
function recommendPage(){
 return head('旧账单分类')+(bulkSuggestions.length?
 note('仅列出能匹配的未分类账单。取消勾选即可跳过，确认后只更新分类。')+
 `<div class="spread">${btn('selectAllCats','全选') }${btn('selectNoCats','全不选')}</div><div class="list">${bulkSuggestions.map(({r,category},i)=>`<label class="check catCheck"><input type="checkbox" data-suggestion="${i}" checked><span class="flex wrap">${esc(r.memo||r.type)}<small>${esc(r.date)} · ${money(r.amount,r.ccy)}</small></span><b>${esc(category)}</b></label>`).join('')}</div>`+btn('confirmCats','应用所选分类（'+bulkSuggestions.length+'）','primary full mt'):
 empty('没有可推荐的未分类账单，可在流水详情中逐笔指定。'));
}
function updateSelection(){
 const count=document.querySelectorAll('[data-suggestion]:checked').length,b=document.querySelector('[data-act="confirmCats"]');
 if(b){b.textContent='应用所选分类（'+count+'）';b.disabled=!count}
}
function enterCatEditor(parent,index=-1,draftIndex=-1){
 categoryOrigin=parent;categoryIndex=index;categoryDraftIndex=draftIndex;goto('catEditor');
}
function setSuggestion(r,text=''){
 const inferred=Categories.suggest(db,r,text);
 r.category=inferred||'';r._suggested=!!inferred;
}
function saveCategory(remove=false){
 try{
  const name=$('#catName').value;
  const next=Categories.manage(db,m.history,categoryIndex,name,$('#catWords').value,remove);
  persist(next);
  const created=remove?null:next.customCategories[categoryIndex<0?next.customCategories.length-1:categoryIndex];
  if(categoryOrigin==='edit'&&created){
   Object.assign(draft[categoryDraftIndex],{category:created.name,_suggested:false,_fixed:true});edited=true;
  }
  goto(categoryOrigin);
  if(categoryOrigin==='oneCat'&&created)$('#changeCat').value=created.name;
  toast(remove?'已删除空分类':'分类已保存');
 }catch(e){$('#catError').textContent=e.message}
}

