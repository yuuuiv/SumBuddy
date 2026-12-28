'use strict';
const Motion=(()=>{
 const quiet=matchMedia('(prefers-reduced-motion: reduce)');
 const ease='cubic-bezier(.19,.8,.22,1)';
 const enabled=()=>!quiet.matches&&typeof Element.prototype.animate==='function';
 let action='',lastToast;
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
 function capture(from,to){
   const intent=action;action='';
   if(!enabled())return null;
   return {from,intent,tab:nav.querySelector('.selected b')?.getBoundingClientRect().left,
     filters:from==='history'&&to===from&&!!$('.conditions')};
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
 function show(state,to){
   if(!state)return;
   const {from,intent,tab,filters}=state;
   if(from===to){
     if(to==='history'){
       const open=$('.conditions');
       if(open&&!filters)unfold(open);
       if(!!open!==filters)shift($('#matches'),open?-60:60);
       else if(['reset','applyRange','narrowCat','period'].includes(intent))reveal($('#matches'));
     }else if(to==='subs'){
       reveal(view.querySelector(intent==='subTab'?'.list':'.subForecast'),0,7);
     }else if(['peers','sales'].includes(intent)){
       Array.from(view.children).slice(2,7).forEach((el,i)=>reveal(el,intent==='peers'?-15:15,0,i*20));
     }else if(intent==='theme'||intent==='autoTone'){
       play($('.themeChoice[aria-pressed=true]'),[{transform:'scale(.93)'},{transform:'scale(1.025)'},{transform:'none'}],330);
     }else if(intent==='add')reveal(view.querySelector('.card[data-index]:last-of-type')||view.querySelectorAll('[data-index]')[draft.length-1]);
     return;
   }
   const current=nav.querySelector('.selected b');
   let direction=['back','cancelImport','edit','discard'].includes(intent)?-1:1;
   if(current&&tab!=null){
     const dx=tab-current.getBoundingClientRect().left;
     direction=dx>0?-1:1;
     const indicator=document.createElement('i');
     indicator.className='navCursor';indicator.setAttribute('aria-hidden','true');current.classList.add('moving');current.prepend(indicator);
     play(indicator,[{transform:'translateX('+dx+'px)'},{transform:'none'}],330);

   }else if(current)play(nav,[{opacity:.5},{opacity:1}],160);
   if(to==='settings')return;
   const reviewing=['review','localReview','restore'].includes(to);
   const saved=intent==='commit'||intent==='restore'||intent==='localCommit';
   const items=Array.from(to==='unlock'&&$('.start')?$('.start').children:view.children);
   const startY=reviewing?24:saved?16:current&&tab!=null?0:8;
   const startX=saved||reviewing||to==='unlock'?0:direction*(current&&tab!=null?22:17);
   items.slice(0,6).forEach((el,i)=>{
     if(el.tagName==='HEADER'&&current&&tab!=null)return;
     if(el.getBoundingClientRect().top<innerHeight+32)reveal(el,startX,startY,Math.min(i*31,112),reviewing?375:305);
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
 return {before:a=>{action=a},capture,show,expandCats,toast};
})();
