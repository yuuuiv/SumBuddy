'use strict';
const Motion=(()=>{
 const quiet=matchMedia('(prefers-reduced-motion: reduce)');
 const ease='cubic-bezier(.19,.8,.22,1)';
 const enabled=()=>!quiet.matches&&typeof Element.prototype.animate==='function';
 let action='',lastToast;
 quiet.addEventListener?.('change',()=>{if(quiet.matches)document.getAnimations?.().forEach(animation=>animation.cancel())});
 const play=(el,frames,duration,delay=0)=>{
   if(!el||!enabled())return;
   return el.animate(frames,{duration,delay,fill:'backwards',easing:ease});
 };
 function reveal(el,x=0,y=14,delay=0,duration=310){
   return play(el,[{opacity:.18,transform:'translate3d('+x+'px,'+y+'px,0)'},{opacity:1,transform:'none'}],duration,delay);
 }
 function unfold(el){
   if(!el)return;
   play(el,[{opacity:.3,transform:'translateY(-9px)',clipPath:'inset(0 0 85% 0 round 14px)'},
     {opacity:1,transform:'none',clipPath:'inset(0 0 0 0 round 14px)'}],320);
 }
 // A critically damped spring starts at the indicator's current position and velocity.
 // Each track moves in its own parent, so it never changes document width.
 const flight=new WeakMap();
 let pressed=null;
 function track(el){
   if(!el)return null;
   const box=el.getBoundingClientRect(),parent=el.parentElement.getBoundingClientRect();
   const job=flight.get(el);
   return {x:box.left-parent.left,v:job?job.velocity((job.animation.currentTime||0)/1000):0,at:el.dataset.at};
 }
 function glide(el,start){
   if(!el||!start)return;
   const end=track(el),dx=start.x-end.x;
   if(Math.abs(dx)<.25)return;
   const w=Math.abs(dx)>150?21:24,k=start.v+w*dx,duration=400;
   const frames=Array.from({length:26},(_,i)=>{
     const t=i*duration/25000;
     const x=i===25?0:(dx+k*t)*Math.exp(-w*t);
     return {transform:'translate3d('+x+'px,0,0)'};
   });
   const animation=el.animate(frames,{duration,easing:'linear'});
   flight.set(el,{animation,velocity:t=>t<.4?(start.v-w*k*t)*Math.exp(-w*t):0});
 }
 function capture(from,to){
   const intent=action,button=pressed;action='';pressed=null;
   if(!enabled())return null;
   const basis=button?.closest('.basisBar'),row=basis?.closest('[data-index]')?.dataset.index;
   const field=basis?.parentElement.querySelector('.basisBar ~ .two');
   const fieldOffset=field?field.getBoundingClientRect().top-basis.getBoundingClientRect().bottom:null;
   const arcs=new Map();
   if(from==='allocation'&&to===from)for(const el of view.querySelectorAll('.assetRing circle')){
     const css=getComputedStyle(el);
     arcs.set(el.dataset.id,{strokeDasharray:css.strokeDasharray,strokeDashoffset:css.strokeDashoffset,opacity:css.opacity,strokeWidth:css.strokeWidth});
   }
   return {from,intent,pressedId:button?.dataset.id,arcs,segment:track(button?.closest('.pseg')?.querySelector('.segThumb')),fieldOffset,tab:track($('.navCursor')),row,basis:track(basis?.querySelector('.basisThumb')),
     filters:from==='history'&&to===from&&!!$('.conditions')};
 }
 function moveBasis(state){
   const card=state.row==null?view:view.querySelector('[data-index="'+state.row+'"]');
   const bar=card?.querySelector('.basisBar');
   if(!bar)return;
   const cursor=bar.querySelector('.basisThumb');
   glide(cursor,state.basis);
   const selected=bar.querySelector('button.selected'),other=bar.querySelector('button:not(.selected)');
   if(selected&&other){
     const old=getComputedStyle(other).color,next=getComputedStyle(selected).color;
     play(selected,[{color:old},{color:next}],190);
     play(other,[{color:next},{color:old}],190);
   }
   if(state.row==null){
     play($('#matches')||$('#cashFlow .flowRead'),[{opacity:.32,transform:'translateY(4px)'},{opacity:1,transform:'none'}],245);
   }else{
     const fields=Array.from(card.children).slice(Array.from(card.children).indexOf(bar)+1);
     const hint=fields[0]?.classList.contains('hint')?fields.shift():null;
     // Reverse the hint's actual height, including collapsed margins, on a change of basis.
     const delta=state.fieldOffset==null||!fields[0]?0:state.fieldOffset-(fields[0].getBoundingClientRect().top-bar.getBoundingClientRect().bottom);
     if(hint)play(hint,[{opacity:0},{opacity:1}],210,45);
     fields.forEach(el=>play(el,[{opacity:.35,transform:'translateY('+delta+'px)'},{opacity:1,transform:'none'}],290));
   }
 }
 function shift(el,y){
   if(el&&Math.abs(y)>1)reveal(el,0,Math.sign(y)*Math.min(68,Math.abs(y)),0,280);
 }
 function expandCats(render){
   const prev=$('#matches .list')?.getBoundingClientRect().top;
   render();
   if(!enabled())return;
   unfold($('.chartRows'));
   const list=$('#matches .list');
   if(list)shift(list,prev-list.getBoundingClientRect().top);
 }
 function charts(state){
   for(const el of view.querySelectorAll('.assetRing circle')){
     const prior=state.arcs.get(el.dataset.id);
     const css=getComputedStyle(el);
     const end={strokeDasharray:css.strokeDasharray,strokeDashoffset:css.strokeDashoffset,opacity:css.opacity,strokeWidth:css.strokeWidth};
     play(el,[prior||{strokeDasharray:'0px 100px',strokeDashoffset:'0px',opacity:.1,strokeWidth:'14px'},end],prior?360:580);
   }
   for(const el of view.querySelectorAll('.ringCenter'))reveal(el,0,4,0,240);
 }
 function show(state,to){
   if(!state)return;
   const {from,intent,tab,filters}=state;
   if(to==='allocation')charts(state);
   if(state.segment)glide($('.segThumb'),state.segment);
   const current=$('.navCursor');
   if(current&&tab)glide(current,tab);
   if(from===to&&state.basis&&['flowBasis','draftBasis'].includes(intent)){moveBasis(state);return}
   if(from===to){
     if(to==='allocation'){
       if(intent==='cashScope')reveal($('.distribution'),12,0);
       if(intent==='pickCurrency'){
         const chip=Array.from(view.querySelectorAll('.currencyPick button')).find(el=>el.dataset.id===state.pressedId);
         play(chip,[{transform:'scale(.92)'},{transform:'scale(1.04)'},{transform:'none'}],260);
       }
     }else if(to==='valuation'&&/^(perf|moveMonth|pickPeriod|usLive)/.test(intent)){
       reveal($('.pgrid')||$('.perfCal'),0,6);
       reveal($('.perfHero'),0,4);
     }else if(to==='history'){
       const open=$('.conditions');
       if(open&&!filters)unfold(open);
       if(!!open!==filters)shift($('#matches'),open?-60:60);
       else if(['reset','applyRange','narrowCat','period'].includes(intent))reveal($('#matches'));
     }else if(to==='subs'){
       reveal(view.querySelector(intent==='subTab'?'.list':'.subForecast'),0,7);
     }else if(['peers','sales'].includes(intent)){
       if(state.basis)moveBasis(state);
       Array.from(view.children).slice(2,7).forEach((el,i)=>reveal(el,intent==='peers'?-15:15,0,i*20));
     }else if(intent==='theme'||intent==='autoTone'){
       play($('.themeChoice[aria-pressed=true]'),[{transform:'scale(.93)'},{transform:'scale(1.025)'},{transform:'none'}],330);
     }else if(intent==='add')reveal(view.querySelector('.card[data-index]:last-of-type')||view.querySelectorAll('[data-index]')[draft.length-1]);
     return;
   }
   if(current&&tab){
     if(intent==='openPeers'||intent==='back'||intent==='homeHistory')reveal(view,intent==='back'?-22:22,0,0,275);
     else play(view,[{opacity:.54},{opacity:1}],185);
     return;
   }
   if(current)play(nav,[{opacity:.6},{opacity:1}],150);
   const direction=['back','cancelImport','edit','discard'].includes(intent)?-1:1;
   if(intent==='back'||to==='settings'){reveal(view,intent==='back'?-18:18,0,0,245);return}
   const reviewing=['review','localReview','restore'].includes(to);
   const saved=intent==='commit'||intent==='restore'||intent==='localCommit';
   const items=Array.from(to==='unlock'&&$('.start')?$('.start').children:view.children);
   const startY=reviewing?24:saved?16:5;
   const startX=saved||reviewing||to==='unlock'?0:direction*8;
   items.slice(0,6).forEach((el,i)=>{
     if(el.tagName==='HEADER')return;
     if(el.getBoundingClientRect().top<innerHeight+32)reveal(el,startX,startY,0,reviewing?300:245);
   });
   if(reviewing){
     const total=$('.ticket .total');
     reveal(total,0,12,90,350);
     play($('.ticket progress'),[{transform:'scaleX(0)'},{transform:'none'}],420,110);
   }
   if(intent==='commit'&&to==='home'){
     const el=view.querySelector('.list .item');
     play(el,[{opacity:.35,transform:'translateY(-14px)',backgroundColor:'var(--tint)'},
       {opacity:1,transform:'none',backgroundColor:'var(--tint)',offset:.48},
       {opacity:1,transform:'none',backgroundColor:'transparent'}],750,100);
   }
 }
 function toast(el){
   lastToast?.cancel();
   lastToast=play(el,[{opacity:0,transform:'translate(-50%,15px) scale(.97)'},{opacity:1,transform:'translate(-50%,0) scale(1)'}],245);
 }
 return {before:(a,button)=>{action=a;pressed=button},capture,show,expandCats,toast};
})();
