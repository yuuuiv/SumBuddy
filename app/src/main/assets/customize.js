'use strict';
const tones={b:'海盐蓝',a:'松石绿',c:'夜色杏'};
let toneMode='auto-b',nightOn=false;
try{
 const pref=App.appearance?.();
 if(/^(?:a|b|c|auto-[ab])$/.test(pref))toneMode=pref;
 nightOn=App.night?.()??matchMedia('(prefers-color-scheme: dark)').matches;
}catch{}
let daylight=toneMode.endsWith('a')?'a':'b';
function paintTone(){
 const tone=toneMode.startsWith('auto-')?(nightOn?'c':daylight):toneMode;
 document.documentElement.dataset.tone=tone;
}
paintTone();
function switchTone(next){
 if(typeof App.changeAppearance==='function'&&!App.changeAppearance(next))throw Error('外观未能保存，请重试');
 toneMode=next;
 if(next.endsWith('a')||next.endsWith('b'))daylight=next.slice(-1);
 paintTone();
 goto('settings',false);
}
function appearancePanel(){
 const active=document.documentElement.dataset.tone,auto=toneMode.startsWith('auto-');
 return title('外观',`<small>${tones[active]}${auto?' · 自动':''}</small>`)+
 `<div class="card appearance"><div class="tonePicker" role="group" aria-label="选择固定主题">${Object.entries(tones).map(([k,v])=>
 `<button class="themeChoice" data-act="theme" data-id="${k}" aria-pressed="${active===k}"><span class="themeDemo demo-${k}"><i></i><b></b><em></em></span><span>${v}${active===k?ic('check'):''}</span></button>`).join('')}</div>
 <button type="button" data-act="autoTone" class="autoTone" role="switch" aria-checked="${auto}"><span>跟随系统夜间模式<small>${auto?'日间用'+tones[daylight]+'，夜间用夜色杏':'选定配色后保持不变'}</small></span><i></i></button></div>`;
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

