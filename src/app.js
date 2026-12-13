/* Editor. All file access starts from a user-picked File, never a URL or a server. */
(() => {
'use strict';
if(new URLSearchParams(location.search).get('render')==='1')return;
const C=FrameletCore,M=FrameletMedia,E=FrameletEncoder;
const $=id=>document.getElementById(id),all=(sel,parent=document)=>[...parent.querySelectorAll(sel)];
const canvas=$('stage'),player=$('player'),panel=$('panel'),modal=$('modal'),strip=$('strip');
const {clamp,fmt}=C;
let state,tab='words',sel=0,n=0,cover=true,selectedKind=null,dirty=false,working=false;
let playing=false,muted=false,epoch=0,clockStart=0,origin=0,sound,actx,source,active=-1;
let toastTimer,animation,downloadURL='',pending='add',fromDrag=-1,job=null;
const info=()=>C.templates[state.template],fps=()=>info().fps,total=()=>Math.round(info().duration*fps());
const mmss=t=>C.timed(Math.floor(t*1000),1000);
const yn=(el,v)=>el.setAttribute('aria-pressed',String(!!v));
function el(tag,cls,text){
 const a=document.createElement(tag);
 if(cls)a.className=cls;
 if(text!=null)a.textContent=text;
 return a;
}
function compose(tag,cls,...parts){const e=el(tag,cls);e.append(...parts);return e}
function ico(id){
 const ns='http://www.w3.org/2000/svg',g=document.createElementNS(ns,'svg'),u=document.createElementNS(ns,'use');
 g.setAttribute('class','glyph');g.setAttribute('aria-hidden','true');u.setAttribute('href','#i-'+id);g.append(u);return g;
}
function glyph(node,key,label){
 node.querySelector('svg')?.remove();
 if(key)node.prepend(ico(key));
 if(label)node.title=label;
 if(node.title&&!node.textContent.trim())node.setAttribute('aria-label',node.title);
}
all('[data-icon]').forEach(b=>glyph(b,b.dataset.icon));
function btn(text,on,cls='light',icon,title){
 const b=el('button',cls,text);b.type='button';if(title)b.title=title;
 if(icon)glyph(b,icon,title);b.onclick=on;return b;
}
const line=(text,cls='hint')=>el('p',cls,text);
const row=(...els)=>compose('div','row',...els);
function rangeUI(r){r.style.setProperty('--pct',100*(+r.value-Number(r.min))/(+r.max-Number(r.min)||1)+'%')}
function toast(text,delay=2900){
 $('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>$('toast').hidden=true,delay);
}
function stopModal(){if(!working)modal.close()}
function dialog(title,blocks,buttons=[],lock=false){
 pause();$('toast').hidden=true;
 $('dialogTitle').textContent=title;$('content').replaceChildren(...blocks);$('buttons').replaceChildren(...buttons);
 $('close').hidden=lock;modal.dataset.lock=lock?'1':'0';
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
function confirmAction(title,desc,verb,fn,extra){
 dialog(title,[line(desc,''),...(extra?[line(extra,'notice')]:[])],[btn('取消',stopModal),btn(verb,()=>{stopModal();fn()},'primary')]);
}
function fail(e,title='操作未完成'){
 const msg=e?.message||String(e);
 working=false;job=null;
 dialog(title,[line(msg,'notice')],[btn('知道了',stopModal,'primary')]);
}
function workingMessage(title,note=''){
 working=true;
 const prog=el('progress'),msg=line(note);prog.max=1;prog.value=0;
 dialog(title,[prog,msg],[],true);
 return (fraction,s)=>{prog.value=clamp(fraction);if(s)msg.textContent=s};
}
function finish(){working=false;job=null;modal.close()}
function safeName(str){return (str||'片语').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,'-').trim().slice(0,88)||'片语'}
function download(file,name){
 const a=el('a');a.href=URL.createObjectURL(file);a.download=safeName(name);document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),45000);
}
function edit(){dirty=true}
function resetAudio(){sound=undefined}
function adjusted(){pause();resetAudio();edit();setSoundButton()}
function setSoundButton(){
 const off=muted||state.sound==='silent'||!state.gain;
 glyph($('mute'),off?'mute':'sound',off?'开启预览声音':'预览静音，不影响导出');
}
function killSource(){
 if(!source)return;
 try{source.stop();source.disconnect()}catch{}
 source=null;
}
function pause(){
 playing=false;epoch++;cancelAnimationFrame(animation);killSource();
 glyph($('play'),'play','播放（空格）');
}
async function mixed(){
 if(sound===undefined)sound=M.soundtrack(state);
 return sound;
}
function animate(){
 if(!playing)return;
 const time=(source?actx.currentTime:performance.now()/1000)-clockStart;
 const frame=Math.min(total(),Math.floor(time*fps())+origin);
 if(frame!==n){n=frame;paint()}
 if(n>=total()){pause();return}
 animation=requestAnimationFrame(animate);
}
async function play(){
 if(working||!state||modal.open)return;
 if(playing){pause();return}
 const token=++epoch;
 if(n>=total()||cover)n=0;
 cover=false;playing=true;
 glyph($('play'),'pause','暂停（空格）');
 try{
   if(!muted&&state.sound!=='silent'&&state.gain>0){
     actx??=new AudioContext();
     const [,mix]=await Promise.all([actx.resume(),mixed()]);
     if(token!==epoch)return;
     if(mix){
       source=actx.createBufferSource();source.buffer=mix;source.connect(actx.destination);
       source.start(0,n/fps());
     }
   }
 }catch(e){
   if(token!==epoch)return;
   muted=true;setSoundButton();killSource();toast('声音暂不可用，已静音预览。'+e.message,5000);
 }
 if(token!==epoch)return;
 clockStart=source?actx.currentTime:performance.now()/1000;origin=n;
 paint();animate();
}
function seek(frame,poster=false){
 pause();cover=poster;n=clamp(Math.round(frame),0,total());paint();
}
function jump(sec){seek(sec*fps())}
function setProgress(){
 const t=n/fps(),target=cover?-1:C.pick(t,info().chapters.map(c=>c[0]));
 if(selectedKind!==target){
   selectedKind=target;
   [...$('chapters').children].forEach((b,j)=>b.classList.toggle('selected',j===target));
 }
 $('elapsed').textContent=C.timed(n,fps());
 const r=$('progress');r.value=n;rangeUI(r);
}
function visibleScore(v){
 const a=Math.max(0,Math.min(1920,v.x+v.w/2)-Math.max(0,v.x-v.w/2));
 const b=Math.max(0,Math.min(1080,v.y+v.h/2)-Math.max(0,v.y-v.h/2));
 return a*b*v.alpha/(1+Math.hypot(v.x-960,v.y-540)/880);
}
function paint(skipSeek=false){
 if(!state?.items.length)return;
 const result=C.draw(canvas,state,n/fps(),{cover});
 let head=-1,largest=0;
 for(const x of result.used){let mass=visibleScore(x);if(mass>largest){head=x.index;largest=mass}}
 if(head!==active){
  strip.children[active]?.classList.remove('active');active=head;
  if(!cover)strip.children[active]?.classList.add('active');
 }
 setProgress();
 $('screenTag').hidden=!cover||state.example;
 if(!skipSeek){
  const moment=epoch;
  for(const [item,at] of result.seek){
   const v=item.video;
   if(playing&&(v.seeking||Math.abs(v.currentTime-at)<.024))continue;
   M.seekVideo(v,at).then(changed=>{
     if(changed&&!playing&&epoch===moment&&!working)paint(true);
   }).catch(e=>{if(epoch===moment)toast(e.message)});
  }
 }
}
function thumbnailTime(index){
 if(state.template==='story'){
   const j=FrameletStory.mapping(state.items.length).indices.indexOf(index);
   return j===24?39.51:FrameletStory.times[j]+Math.min(.56,(FrameletStory.times[j+1]-FrameletStory.times[j])*.58);
 }
 const plan=FrameletAlbum.mapping(state.items.length),idx=plan.recurring.indexOf(index);
 if(idx!==-1)return Math.max(36.1,plan.recurringStarts[idx]+.23);
 const primary=[8.65,10.6,12.72,14.88,18.8,18.8,21.43,21.43,21.43,24.2,24.2,24.2,26.83,30.3];
 if(index<primary.length)return primary[index];
 if(index<18)return 5.52;
 // Find the most legible moment for a background tile, with no pixel rasterization.
 const dummy=document.createElement('canvas');dummy.width=8;dummy.height=5;
 let best=-1,moment=16.85;
 for(let f=16;f<28.4;f+=.15){
   for(const shot of C.draw(dummy,state,f,{still:true,thumb:true}).used){
     if(shot.index!==index)continue;
     const m=visibleScore(shot);
     if(m>best){moment=f;best=m}
   }
 }
 return moment;
}
function setupTime(){
 $('duration').textContent=mmss(info().duration);$('progress').max=total();
 $('specs').textContent='16:9  ·  '+fps()+' FPS';
 const chapters=$('chapters'),ticks=$('ticks');
 chapters.replaceChildren();ticks.replaceChildren();selectedKind=null;
 info().chapters.forEach(([t,label],idx)=>{
   chapters.append(btn(label,()=>jump(t),'',null,mmss(t)+'  '+label));
   if(idx){const tick=el('i');tick.style.left=t*100/info().duration+'%';ticks.append(tick)}
 });
}
function templateCards(){
 for(const b of all('.choice')){
    const id=b.dataset.id;
    C.draw(b.querySelector('canvas'),{...state,template:id},id==='story'?13.14:5.39,{still:true,thumb:true});
    yn(b,state.template===id);
 }
}
function chooseTemplate(id){
 if(working||!state||!C.templates[id])return;
 if(state.template===id){if(cover)jump(id==='story'?13.14:5.39);else jump(0);return}
 pause();state.template=id;resetAudio();if(!state.example)edit();setupTime();templateCards();showTab(tab);
 updateOrder();setSoundButton();jump(id==='story'?13.14:5.39);
 toast(info().name+'  ·  '+info().duration+' 秒，空格播放');
}
function liveName(){
 const input=$('name');
 const width=Array.from(input.value).reduce((w,ch)=>w+(ch.charCodeAt(0)>255?1:.63),0);
 input.style.width=Math.max(4,1.2+width)+'em';
 document.title=(input.value||'未命名')+' · 片语 Framelet';
}
function hydrate(s){
 pause();
 if(state&&s!==state)state.items.forEach(M.dispose);
 state=s;sel=clamp(s.cover,0,s.items.length-1);active=-1;dirty=false;
 $('name').value=state.name;liveName();resetAudio();muted=false;setSoundButton();
 setupTime();templateCards();fillStrip(true);showTab('words');seek(0,true);
 $('loading').hidden=true;

}
function updateOrder(){
 const count=state.items.length,story=state.template==='story',tail=story?FrameletStory.mapping(count).tail:FrameletAlbum.mapping(count).recurring.length;
 $('count').textContent=count+' 张';
 $('demoTag').hidden=!state.example;
 $('resetMedia').hidden=!!state.example;
 $('add').replaceChildren(ico('add'),state.example?'换成我的素材':'添加素材');
 $('add').disabled=!state.example&&count>=M.MAX;
 $('sort').disabled=count<2||!state.items.some(it=>it.date);
 $('orderNote').textContent=count<5?'素材较少时会循环使用，建议加入 12 张以上。':'点「编排」查看全部镜头。最后 '+tail+' 张用于'+(story?'同一处的回望。':'日历段落。');
}
function navStrip(){
 $('back').disabled=strip.scrollLeft<=1;
 $('next').disabled=strip.scrollWidth-strip.clientWidth-strip.scrollLeft<=1;
}
function keepVisible(idx){
 const node=strip.children[idx];if(!node)return;
 const edge=strip.getBoundingClientRect(),box=node.getBoundingClientRect();
 if(box.right>edge.right-4)strip.scrollLeft+=box.right-edge.right+6;
 if(box.left<edge.left+4)strip.scrollLeft-=edge.left-box.left+6;
}
function pickShot(i){
 if(working)return;
 pause();sel=i;
 [...strip.children].forEach((b,j)=>b.classList.toggle('current',i===j));
 keepVisible(i);showTab('picture');jump(thumbnailTime(i));
}
function moveShot(a,b){
 if(a===b||a<0||b<0||a>=state.items.length||b>=state.items.length)return;
 pause();const hero=state.items[state.cover],moving=state.items.splice(a,1)[0];
 state.items.splice(b,0,moving);state.cover=state.items.indexOf(hero);sel=b;
 edit();fillStrip();templateCards();pickShot(sel);
}
function clearDrag(){
 strip.querySelectorAll('.hot,.drag').forEach(b=>b.classList.remove('hot','drag'));fromDrag=-1;
}
function fillStrip(reset=false){
 const x=reset?0:strip.scrollLeft;active=-1;
 strip.replaceChildren();
 state.items.forEach((it,i)=>{
  const node=btn('',()=>pickShot(i),'shot',null,fmt(i+1)+' · '+it.name+(it.date?'  '+it.date:''));
  node.setAttribute('aria-label','调整第 '+(i+1)+' 张，'+it.name);node.draggable=true;
  const im=el('img');im.src=it.thumb;im.alt='';im.draggable=false;
  im.style.objectPosition=it.x*100+'% '+it.y*100+'%';
  node.append(im,el('span','',fmt(i+1)));
  if(it.video)node.append(ico('play'));
  node.classList.toggle('current',tab==='picture'&&i===sel);
  node.ondragstart=e=>{fromDrag=i;e.dataTransfer.setData('text/plain',String(i+1));e.dataTransfer.effectAllowed='move';node.classList.add('drag')};
  node.ondragover=e=>{if(fromDrag<0)return;e.preventDefault();e.dataTransfer.dropEffect='move';node.classList.add('hot')};
  node.ondragleave=()=>node.classList.remove('hot');
  node.ondragend=clearDrag;
  node.ondrop=e=>{if(fromDrag<0)return;e.preventDefault();e.stopPropagation();const j=fromDrag;clearDrag();moveShot(j,i)};
  strip.append(node);
 });
 strip.scrollLeft=x;updateOrder();requestAnimationFrame(navStrip);
}
function roleAt(i){
 const count=state.items.length,id=state.template;
 if(id==='story'){
   const map=FrameletStory.mapping(count);
   if(i>=count-map.tail)return '同一处';
   if(i===map.indices[24])return '暗场光点';
   const slot=map.indices.indexOf(i);
   if(slot===0)return '开窗';
   if(slot>=25)return '回望';
   return ['提问','抬头','相聚','插曲','亮起'][C.pick(slot,[0,8,12,18,21])];
 }
 const p=FrameletAlbum.mapping(count);
 if(p.recurring.includes(i))return '日历';
 if(i===0)return '相册首图';
 if(i<=3)return '横向相册';
 if(i===13)return '双气泡';
 if(i>=14&&i<18)return '环形相册';
 return i<14?'照片墙主图':'照片墙';
}
function arrange(){
 const initial=[...state.items],hero=initial[state.cover],story=state.template==='story';
 const plan=story?FrameletStory.mapping(initial.length):FrameletAlbum.mapping(initial.length);
 const atTail=initial.length-(story?plan.tail:plan.recurring.length);
 let list=initial.slice(),current=-1,drag=-1,moved=false,history=[];
 const grid=el('div','slotgrid'),status=el('span','fileline'),undo=btn('撤销',()=>{
   if(history.length){list=history.pop();current=-1;draw()}
 },'text','return');
 const intro=story?'把故事的主角放在「暗场光点」，相近场景放在最后的「同一处」。':'横向相册先呈现 4 张。双气泡适合人物或宠物，日历组适合反复拍摄的同一场景。';
 function choose(index){
   if(current<0){current=index;draw();return}
   if(index===current){current=-1;draw();return}
   history.push(list.slice());
   [list[index],list[current]]=[list[current],list[index]];
   current=-1;draw();
 }
 function draw(){
   const y=grid.scrollTop;
   grid.replaceChildren();
   list.forEach((it,i)=>{
     const r=roleAt(i);
     const b=btn('',()=>choose(i),'shot',null,fmt(i+1)+' · '+r+' · '+it.name);
     b.draggable=true;b.classList.toggle('current',i===current);yn(b,i===current);
     b.setAttribute('aria-label',b.title);
     const im=el('img');im.src=it.thumb;im.alt='';im.draggable=false;im.style.objectPosition=it.x*100+'% '+it.y*100+'%';
     b.append(im,el('span','',fmt(i+1)),el('b',i>=atTail||r==='暗场光点'||r==='双气泡'?'recur':'',r));
     if(it.video)b.append(ico('play'));
     b.ondragstart=e=>{drag=i;b.classList.add('drag');e.dataTransfer.setData('text/plain',String(i+1));e.dataTransfer.effectAllowed='move'};
     b.ondragover=e=>{if(drag<0)return;e.preventDefault();e.dataTransfer.dropEffect='move';if(i!==drag)b.classList.add('hot')};
     b.ondragleave=()=>b.classList.remove('hot');
     b.ondragend=()=>{drag=-1;all('.hot,.drag',grid).forEach(node=>node.classList.remove('hot','drag'))};
     b.ondrop=e=>{if(drag<0)return;e.preventDefault();e.stopPropagation();
       if(i!==drag){history.push(list.slice());list.splice(i,0,list.splice(drag,1)[0])}
       current=drag=-1;draw();
     };
     grid.append(b);
   });
   grid.scrollTop=y;undo.disabled=!history.length;locate.disabled=current<0;
   moved=list.some((v,j)=>v!==initial[j]);apply.disabled=!moved;
   status.textContent=current<0?'拖动插入，或依次点击两张来交换。':'已选 '+fmt(current+1)+' · '+list[current].name+'，再选一张交换';
 }
 function commit(focus){
   const index=current>=0?current:Math.max(0,list.indexOf(initial[sel]));
   stopModal();
   if(moved){
     state.items=list;state.cover=list.indexOf(hero);sel=index;
     edit();fillStrip();templateCards();showTab(tab);paint();
   }
   if(focus)pickShot(index);
 }
 const locate=btn('定位画面',()=>commit(true),'light','play'),apply=btn('应用顺序',()=>commit(false),'primary','check');
 const head=compose('div','heading',status,undo);head.style.fontSize='13px';
 modal.classList.add('board');
 dialog(info().name+' · 编排素材',[line(intro,'notice'),head,grid],[btn('取消',stopModal),locate,apply]);
 draw();
}
function sortMedia(){
 const chosen=state.items[sel],hero=state.items[state.cover];
 state.items.sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'));
 sel=state.items.indexOf(chosen);state.cover=state.items.indexOf(hero);
 edit();fillStrip(true);templateCards();showTab(tab);paint();toast('已按拍摄日期排列，缺少日期的素材放在最后');
}

function optionGroup(options,current,fn){
 const box=el('div','option');
 for(const [key,label] of options){
   const b=btn(label,()=>{fn(key);[...box.children].forEach(j=>yn(j,b===j))});
   yn(b,key===current);box.append(b);
 }
 return box;
}
function textField(key,title,t,groups=0){
 const id=state.template,d=state.scripts[id],multi=!!groups;
 const wrap=el('div','field'),label=el('label','',title);
 const input=el(multi?'textarea':'input');input.value=d[key];input.autocomplete='off';input.spellcheck=false;
 if(multi)input.rows=2;
 input.maxLength=C.fieldsLimit[key]||120;
 input.id='word-'+key;label.htmlFor=input.id;
 const at=t>=0?t:(id==='story'?2.62:50.37);
 const review={q1:5.03,q2:13.06,q3:21.65,q4:28.45,q5:33.58,answerB:65.33,tags:2.65,opening:2.18,bridge:34,noteA:29.3,noteB:30.28,endingA:47.16,endingB:48.58};
 const stamp=btn(mmss(at),()=>jump(review[key]??at),'jump','play','预览这个段落');
 wrap.append(compose('div','fieldhead',label,stamp),input);
 let foot=null;
 const guide=()=>{
   if(!multi)return;
   const count=d[key].split(/[/／\n]/u).length;
   if(!foot){foot=el('p','hint');wrap.append(foot)}
   foot.textContent=(count===groups?'已分成 '+groups+' 拍':count===1?'自动分成 '+groups+' 拍':count>groups?'多余的词会合入最后一拍':'不足 '+groups+' 拍，部分词会停留更久')+(key==='q1'?'，用 / 调整分词。':'');
 };
 input.oninput=()=>{
   pause();d[key]=input.value;edit();guide();
   if(key==='year'||key==='title'){if(!cover)jump(at);else paint()}
   else if(cover||Math.abs(n/fps()-at)>3)jump(key==='q1'?5.08:at+.35);
   else paint();
 };
 input.onchange=()=>{d[key]=C.cleanText(id,d)[key];input.value=d[key];templateCards()};
 guide();return wrap;
}
function renderWords(){
 const id=state.template,story=id==='story';
 const couple=row(textField('title','片名',-1),textField('year','年份',-1));
 couple.lastElementChild.classList.add('short');panel.append(couple);
 if(!story)couple.firstElementChild.querySelector('label').textContent='片尾标题';
 for(const f of info().fields)panel.append(textField(...f));
 if(story){
   panel.append(el('div','rule fieldhead','字幕位置'),optionGroup([['auto','随画面移动'],['center','居中'],['bottom','靠下']],state.captionPosition,v=>{
      state.captionPosition=v;edit();
      if(n/fps()<4.76||n/fps()>=36.6)jump(16.38);else paint();
      templateCards();
   }));
   const chk=el('input');chk.type='checkbox';chk.checked=state.dates;
   chk.onchange=()=>{state.dates=chk.checked;edit();jump(53)};
   panel.append(compose('label','checkLabel',chk,'回望段落显示日期或序号'));
 }
 const choices=[['general','通用文案'],['original','原片文案']];
 if(state.example)choices.push(['demo','示例文案']);
 const group=el('div','presets');
 for(const [key,label] of choices)group.append(btn(label,()=>{
   confirmAction('换用'+label+'？','只替换当前模板的字幕，片名、年份和素材都会保留。','换用文案',()=>{
    const {title,year}=state.scripts[id];
    state.scripts[id]={...C.copyFor(key)[id],title,year};
    edit();showTab('words');templateCards();jump(story?5.05:1.7);
   });
 }));
 panel.append(el('div','rule fieldhead','整套替换'),group);
}
function slider(id,label,value,min,max,step,format,fn){
 const input=el('input');input.type='range';input.id=id;input.min=min;input.max=max;input.step=step;input.value=value;
 const output=el('span','',format(+input.value)),caption=el('label','',label);caption.htmlFor=id;
 input.oninput=()=>{const x=+input.value;rangeUI(input);output.textContent=format(x);fn(x)};
 rangeUI(input);return compose('div','adjust',compose('div','rangehead',caption,output),input);
}
function previewCover(){
 seek(0,true);if(tab==='picture')showTab('picture',true);
}
function renderPicture(){
 const it=state.items[sel];
 const file=el('span','clipName',fmt(sel+1)+'   '+it.name);file.title=it.name;
 const frameAt=thumbnailTime(sel);
 const pos=btn('定位 '+mmss(frameAt),()=>jump(frameAt),'text','play');
 panel.append(compose('div','setting',file,pos));
 const frame=el('canvas');frame.width=700;frame.height=364;frame.id='focus';frame.tabIndex=0;
 frame.setAttribute('aria-label','点击或用方向键调整主体位置');
 const scale=Math.min(frame.width/it.width,frame.height/it.height),ww=it.width*scale,hh=it.height*scale;
 const left=(frame.width-ww)/2,top=(frame.height-hh)/2;
 const draw=()=>{
   const ctx=frame.getContext('2d',{alpha:false});
   ctx.fillStyle='#eae9e2';ctx.fillRect(0,0,frame.width,frame.height);
   ctx.drawImage(it.image,left,top,ww,hh);
   const r=C.sourceRect(it,it.width,it.height,16,9);
   ctx.fillStyle='rgba(10,10,9,.31)';ctx.beginPath();ctx.rect(left,top,ww,hh);
   ctx.rect(left+r.sx*scale,top+r.sy*scale,r.sw*scale,r.sh*scale);
   ctx.fill('evenodd');ctx.strokeStyle='#fffb';ctx.lineWidth=2;ctx.strokeRect(left+r.sx*scale+1,top+r.sy*scale+1,r.sw*scale-2,r.sh*scale-2);
   ctx.translate(left+it.x*ww,top+it.y*hh);
   ctx.fillStyle='#c85b31';ctx.strokeStyle='#fff';ctx.lineWidth=3;
   ctx.shadowColor='#342b2288';ctx.shadowBlur=7;
   ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.stroke();ctx.fill();
   ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,3.8,0,Math.PI*2);ctx.fill();
   ctx.setTransform(1,0,0,1,0,0);ctx.shadowBlur=0;ctx.shadowColor='transparent';
 };
 function apply(x,y){
   pause();it.x=clamp(x);it.y=clamp(y);edit();draw();paint();
   strip.children[sel].querySelector('img').style.objectPosition=it.x*100+'% '+it.y*100+'%';
 }
 function mark(e){
   const b=frame.getBoundingClientRect();
   apply(((e.clientX-b.left)*frame.width/b.width-left)/ww,((e.clientY-b.top)*frame.height/b.height-top)/hh);
 }
 frame.onpointerdown=e=>{frame.setPointerCapture(e.pointerId);mark(e)};
 frame.onpointermove=e=>{if(frame.hasPointerCapture(e.pointerId))mark(e)};
 frame.onpointerup=templateCards;
 frame.onkeydown=e=>{
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(d){e.preventDefault();e.stopPropagation();apply(it.x+d[0]*.025,it.y+d[1]*.025);templateCards()}
 };
 draw();
 panel.append(compose('div','imageFrame',frame),line('点选要保留的主体。白框示意 16:9 裁切，相册格子会单独取景。'));
 panel.append(slider('zoom','画面缩放',it.zoom,1,3.5,.01,x=>x.toFixed(2)+'×',x=>{it.zoom=x;edit();pause();draw();paint()}));
 $('zoom').onchange=templateCards;
 const restore=btn('重置取景',()=>{it.zoom=1;apply(.5,.5);showTab('picture',true);templateCards()},'text','return');
 const leftButton=btn('前移',()=>moveShot(sel,sel-1),'light','left'),rightButton=btn('后移',()=>moveShot(sel,sel+1),'light','right');
 leftButton.disabled=sel===0;rightButton.disabled=sel===state.items.length-1;
 panel.append(compose('div','heading',compose('div','option',leftButton,rightButton),restore));
 if(it.video){
   const max=Math.max(.001,it.video.duration-.06);
   panel.append(slider('trim','视频起点',it.trim,0,max,.01,x=>x.toFixed(2)+' s',x=>{pause();it.trim=x;edit();paint()}));
   panel.append(slider('rate','播放速度',it.rate,.2,2,.05,x=>x.toFixed(2)+'×',x=>{pause();it.rate=x;edit();paint()}));
   panel.append(line('动态镜头按段落截取，超出时停在最后一帧。短片原声不混入成片。'));
 }
 const date=el('input'),time=el('input');
 date.type='date';time.type='time';date.min='1900-01-01';date.max='2099-12-31';
 date.value=it.date.slice(0,10);time.value=it.date.slice(11);time.disabled=!date.value;
 date.setAttribute('aria-label','拍摄日期');time.setAttribute('aria-label','拍摄时间');
 date.onchange=time.onchange=()=>{
   it.date=M.validateDate(date.value+(time.value?' '+time.value:''));time.disabled=!date.value;
   if(!date.value)time.value='';edit();updateOrder();paint();
 };
 panel.append(el('div','rule fieldhead','拍摄日期与时间'),row(date,time));
 if(!it.date)panel.append(line('没有拍摄日期时，以序号代替。'));
 if(state.template==='story'&&sel===FrameletStory.mapping(state.items.length).indices[24]){
   panel.append(el('div','rule fieldhead','暗场光点'),optionGroup([[1,'单点'],[2,'双点']],state.lights,x=>{state.lights=x;edit();jump(37.45)}),line('光点会跟随这张图的主体位置。'));
 }
 const hero=state.cover===sel;
 panel.append(compose('div','rule row',btn(hero?'预览封面':'设为封面',()=>{
   if(!hero){state.cover=sel;edit()}previewCover();
 },'light','photos'),btn('保存封面',savePoster,'light','download')));
 const del=btn('移除',()=>confirmAction('移除这份素材？','工程中的第 '+(sel+1)+' 份素材将被移除，磁盘上的文件会保留。','移除',()=>{
    const hero=state.items[state.cover];
    M.dispose(state.items.splice(sel,1)[0]);sel=Math.min(sel,state.items.length-1);
    state.cover=Math.max(0,state.items.indexOf(hero));edit();fillStrip();templateCards();pickShot(sel);
 }),'light delete','bin');
 del.disabled=state.items.length<2;
 panel.append(row(btn('替换这张',()=>pickFiles('one'),'light','switch'),del));
}
function renderMusic(){
 const isStory=state.template==='story';
 const track=isStory?'室内乐 · 只留一张':'轻拍与弦音 · 我们的 2026';
 const select=mode=>{state.sound=mode;muted=false;adjusted();showTab('music',true)};
 const soundRow=(key,title,subtitle,icon,action)=>{
   const b=btn('',action||(()=>select(key)),'soundrow',icon);
   b.append(compose('span','',title,el('small','',subtitle)));
   if(key===state.sound)b.append(ico('check'));
   yn(b,key===state.sound);b.dataset.audio=key;panel.append(b);
 };
 soundRow('default','内置配乐',track,'music');
 soundRow('custom',state.custom?state.custom.name:'使用本地音乐',state.custom?'选用这首音乐':'MP3、WAV 或 M4A','folder',()=>state.custom?select('custom'):$('audioInput').click());
 soundRow('silent','无声影片','仅保留画面','mute');
 if(state.custom){
   panel.append(compose('div','heading',btn('更换音乐',()=>$('audioInput').click(),'text','switch'),
      btn('移除自选音乐',()=>{state.custom=null;select(state.sound==='custom'?'default':state.sound)},'text','bin')));
 }
 if(state.sound!=='silent'){
   panel.append(slider('gain','影片音量',state.gain,0,1,.01,x=>Math.round(x*100)+'%',x=>{state.gain=x;adjusted()}));
   panel.append(btn('从当前画面试听',play,'light','play'));
 }
 panel.append(line('短视频只使用画面。自选音乐过短会循环，过长会在片尾淡出。预览栏静音不影响导出。'));
}
function showTab(key,preserve=false){
 tab=key;const old=preserve?panel.scrollTop:0;
 all('#tabs button').forEach(b=>yn(b,b.dataset.tab===key));
 [...strip.children].forEach((b,i)=>b.classList.toggle('current',key==='picture'&&i===sel));
 panel.replaceChildren();({words:renderWords,picture:renderPicture,music:renderMusic})[key]();panel.scrollTop=old;
}


function pickFiles(mode){
 pause();pending=mode;
 const input=$('mediaInput');input.value='';input.multiple=true;input.click();
}
async function inputMedia(files,op='add'){
 if(!files.length||working)return;
 pause();
 const {groups,unsupported}=M.pair(files);
 if(!groups.length){
   fail(Error('没读到照片或短视频。请使用 JPG、PNG、WebP 或 H.264 MP4。HEIC 和 MOV 需要浏览器支持。'),'无法加入素材');return;
 }
 if(op==='one'&&groups.length!==1){
   fail(Error('替换一张时，请只选择一张照片、一段短片或同名的一组照片与短片。'));return;
 }
 const full=op==='all'||(state.example&&op==='add');
 const space=full?M.MAX:op==='one'?1:M.MAX-state.items.length;
 if(groups.length>space){
   fail(Error('这次选了 '+groups.length+' 组。本次可加入 '+space+' 组，请减少选择或使用整组替换。'),'每个工程最多 '+M.MAX+' 组');return;
 }
 const step=workingMessage('正在读取素材','只在本机解码照片与视频…');
 try{
   const {items,warnings}=await M.load(groups,[],f=>step(f,'已读取 '+Math.round(f*groups.length)+' / '+groups.length+' 组'));
   if(full){
     const s=M.defaults();s.template=state.template;s.items=items;
     s.name=state.example&&state.name==='山海来信'?'我们的故事':state.name;
     if(state.example){
       const original=C.copyFor('demo');
       for(const k of ['story','album'])for(const [key,v] of Object.entries(state.scripts[k])){
         if(v!==original[k][key]&&!(key==='year'&&v==='2026'))s.scripts[k][key]=v;
       }
     }else{s.scripts=state.scripts;s.style=state.style}
     Object.assign(s,{gain:state.gain,custom:state.custom,sound:state.sound,dates:state.dates,captionPosition:state.captionPosition});
     hydrate(s);edit();
   }else{
     state.example=false;
     if(op==='one'){M.dispose(state.items[sel]);state.items[sel]=items[0]}
     else{sel=state.items.length;state.items.push(...items)}
     edit();fillStrip();templateCards();pickShot(sel);
   }
   finish();
   const issues=warnings.concat(unsupported.map(s=>s+' · 格式未支持'));
   if(issues.length)dialog('已加入 '+items.length+' 组素材',[line('以下文件已跳过，或只保留了可以读取的部分。',''),line(issues.join('\n'),'errorList')],[btn('继续剪辑',stopModal,'primary')]);
   else toast('已加入 '+items.length+' 组素材'+(items.some(x=>x.movieFile&&x.imageFile)?'，同名照片与视频已配对':''));
 }catch(e){fail(e,'素材读取失败')}
}
async function chooseAudio(f){
 if(!f||working)return;
 workingMessage('正在检查配乐','本机解码中…');
 try{
   await M.decodeSound(f);state.custom=f;state.sound='custom';muted=false;adjusted();
   showTab('music');finish();toast('已换成自选音乐');
 }catch(e){fail(e,'无法更换音乐')}
}
function saveProject(){
 const blob=M.pack(state),privateTip='工程包含所选照片、视频和自选音乐的文件内容，可能带有位置等原始信息。请妥善保管。';
 dialog('保存可编辑工程',[
   line(safeName(state.name)+'.framelet  ·  '+(blob.size/1048576).toFixed(1)+' MB',''),
   line(privateTip,'notice'),line('下次用「打开工程」继续剪。想把这款工具发给朋友，请用「分享工具」。')
 ],[btn('取消',stopModal),btn('下载工程',()=>{
    download(blob,state.name+'.framelet');dirty=false;stopModal();toast('已请求下载，请确认工程文件已保存');
 },'primary','download')]);
}
async function loadProject(file){
 if(!file||working)return;
 async function open(){
   const step=workingMessage('正在打开工程','检查版本与素材…');
   try{
    const s=await M.unpack(file,step);
    if(s.custom)await M.decodeSound(s.custom);
    hydrate(s);finish();toast('工程已恢复，可继续剪辑');
   }catch(e){fail(e,'无法打开工程')}
 }
 if(dirty)confirmAction('打开另一份工程？','当前尚未保存的更改会被替换。','继续打开',open);
 else await open();
}
async function openExample(){
 const step=workingMessage('正在打开示例','山海来信 · 22 张原创插画');
 try{const s=await M.demo();step(1);hydrate(s);finish()}catch(e){fail(e)}
}
function share(){
 const file=FrameletEditorFile();
 dialog('分享片语',[line('把这个 HTML 文件发给朋友。下载后用桌面 Chrome 打开，就能离线试剪两套模板。',''),
   line('这一份只包含工具、22 张示例插画和两首配乐，不含当前工程。','notice'),line('Framelet.html  ·  '+(file.size/1048576).toFixed(1)+' MB')],
   [btn('取消',stopModal),btn('下载工具',()=>{download(file,'Framelet.html');stopModal()},'primary','download')]);
}
function savePoster(){
 const cv=el('canvas');cv.width=1920;cv.height=1080;
 C.draw(cv,state,0,{cover:true,high:true});
 cv.toBlob(b=>{if(!b)return fail(Error('封面生成失败'));download(b,state.name+'-封面.jpg');toast('已生成 1920 × 1080 封面')},'image/jpeg',.95);
}
function filmDialog(){
 if(working)return;
 let size=1920;
 const custom=state.sound==='custom',silent=state.sound==='silent'||!state.gain;
 const spec=line('', 'hint');
 const describe=()=>{spec.textContent=size+' × '+(size*9/16)+'  ·  '+fps()+' fps  ·  H.264'+(silent?'  ·  无声':'  +  AAC  ·  '+(custom?'自选音乐':'内置配乐'))};
 const toggle=optionGroup([[1920,'1080p  高清'],[1280,'720p  轻量']],size,x=>{size=x;describe()});describe();
 const preview=el('canvas');preview.width=640;preview.height=360;C.draw(preview,state,0,{cover:true});
 dialog('导出影片',[preview,compose('div','heading',el('strong','',state.name||'未命名'),el('span','hint',info().name+'  ·  '+info().duration+' 秒')),
  toggle,spec,line('封面可单独保存。影片从模板的片头开始，短片原声不参与混音。','smallPrint')],
  [btn('另存封面',savePoster,'light','photos'),btn('开始导出',()=>runExport(size),'primary','export')]);
}
async function runExport(size){
 if(working)return;
 const progress=el('progress'),status=el('span','','0%'),note=el('span','','准备音画…');
 progress.value=0;progress.max=1;
 const monitor=el('canvas');monitor.width=640;monitor.height=360;
 const mc=monitor.getContext('2d',{alpha:false});mc.drawImage(canvas,0,0,640,360);
 working=true;job=new AbortController();const signal=job.signal;
 const cancel=btn('取消导出',()=>{cancel.disabled=true;note.textContent='正在停止…';job?.abort()});
 dialog('正在生成 MP4',[monitor,compose('div','heading',note,status),progress,line('导出在本机进行，完成前请保持页面打开。')],[cancel],true);
 const cv=el('canvas');cv.width=size;cv.height=size*9/16;
 try{
  const audio=await mixed();
  const count=total();
  let next=0,last=0;
  const blob=await E.exportFilm({
    canvas:cv,frames:count,fps:fps(),audio,signal,
    bitrate:size===1920?13500000:7100000,
    draw:async frame=>{
      await C.exact(cv,state,frame,{high:true});
      if(frame>=next||frame===count-1){
       mc.drawImage(cv,0,0,640,360);next=frame+Math.max(4,Math.floor(fps()*.34));
       note.textContent='画面  '+(frame+1)+' / '+count+'  帧';
      }
    },
    progress:f=>{
      const now=performance.now();
      if(now-last>105||f===1){progress.value=f;status.textContent=Math.round(f*100)+'%';last=now}
    }
  });
  working=false;job=null;
  if(downloadURL)URL.revokeObjectURL(downloadURL);
  downloadURL=URL.createObjectURL(blob);
  const again=el('a','primary','下载 MP4');again.prepend(ico('download'));again.download=safeName(((state.name&&state.name!==info().name?state.name+'-':'')+info().name)+'.mp4');again.href=downloadURL;
  const video=el('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.src=downloadURL;
  video.style.cssText='display:block;width:100%;aspect-ratio:16/9;background:#191916;border-radius:7px';
  dialog('影片已生成',[video,line(info().duration+' 秒  ·  '+size+' × '+cv.height+'  ·  '+(blob.size/1048576).toFixed(1)+' MB',''),
    line('已请求下载。若浏览器没有自动保存，可再次点击「下载 MP4」。')],[btn('返回剪辑',stopModal),again]);
  again.click();paint();
 }catch(e){
   working=false;job=null;paint();
   if(e.name==='AbortError'||signal.aborted){finish();toast('已取消，工程仍然保留');return}
   dialog('导出没有完成',[line(e.message||String(e),'notice'),line('可换用桌面 Chrome，或保存工程后用片语 Skill 在本机通过 FFmpeg 导出。')],
    [btn('返回剪辑',stopModal),btn('保存工程',saveProject,'primary','save')]);
 }
}
function help(){
 const list=el('ol');
 [
   '先选《只留一张》72 秒，或《我们的 2026》52 秒。切换时会沿用同一组素材，各自保留文案。',
   '选「换成我的素材」或拖入 1–52 组照片与短片。推荐 20–40 组，同名照片和视频自动配对。HEIC 若打不开，请转成 JPEG。',
   '把相同地点、人物或宠物的连续画面放最后。用「编排」安排每张图的位置，点缩略图调整主体和日期。短视频可以调整入点。',
   '修改文案，用 / 给节拍分词。片头或片尾的标题和年份在「文案」里。左上角工程名只用于封面和文件名。',
   '空格播放，左右方向键逐帧，按住 Shift 每次跳一秒。播放器音量只管试听，导出音量在「配乐」里。',
   '工程需要手动保存。分享成片发 MP4，分享剪辑工具发 HTML。请妥善保管含有素材的 .framelet 工程。'
 ].forEach(v=>list.append(el('li','',v)));
 dialog('片语 · 快速上手',[list,line('离线版 1.0  ·  建议在最新版桌面 Chrome 使用。','smallPrint')],[btn('知道了',stopModal,'primary')]);
}


async function fullscreen(){
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(player.classList.contains('expanded')){player.classList.remove('expanded');return}
 if(player.requestFullscreen)try{await player.requestFullscreen();return}catch{}
 player.classList.add('expanded');
}
function bind(){
 $('name').oninput=()=>{state.name=$('name').value;liveName();edit();if(cover)paint()};
 $('editName').onclick=()=>{$('name').focus();$('name').select()};
 $('name').onchange=()=>{
   state.name=state.name.trim()||'未命名';$('name').value=state.name;liveName();if(cover)paint();
 };
 $('name').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('name').blur()};
 $('play').onclick=canvas.onclick=play;
 $('start').onclick=()=>jump(0);
 $('progress').oninput=e=>seek(+e.target.value);
 $('mute').onclick=()=>{
   if(state.sound==='silent'||!state.gain){showTab('music');toast('请先在配乐面板开启影片声音');return}
   const resume=playing;pause();muted=!muted;setSoundButton();if(resume)play();
 };
 $('full').onclick=fullscreen;
 all('.choice').forEach(b=>b.onclick=()=>chooseTemplate(b.dataset.id));
 all('#tabs button').forEach(b=>b.onclick=()=>{if(b.dataset.tab==='picture'&&active>=0)sel=active;showTab(b.dataset.tab);if(tab==='picture')keepVisible(sel)});
 $('back').onclick=()=>strip.scrollBy({left:-strip.clientWidth*.8,behavior:'smooth'});
 $('next').onclick=()=>strip.scrollBy({left:strip.clientWidth*.8,behavior:'smooth'});
 strip.addEventListener('scroll',navStrip);window.addEventListener('resize',navStrip);
 $('add').onclick=()=>pickFiles('add');
 $('resetMedia').onclick=()=>confirmAction('整组替换素材？','选好新素材后将保留两套文案与配乐，替换所有照片和视频。请先保存需要保留的工程。','选择新素材',()=>pickFiles('all'));
 $('arrange').onclick=arrange;
 $('sort').onclick=()=>confirmAction('按日期重新排列？','顺序会改变主画面和结尾组。没有日期的素材将放在最后。','重新排列',sortMedia);
 $('mediaInput').onchange=e=>inputMedia([...e.target.files],pending);
 $('audioInput').onchange=e=>{const f=e.target.files[0];e.target.value='';chooseAudio(f)};
 $('open').onclick=()=>{pause();$('projectInput').value='';$('projectInput').click()};
 $('projectInput').onchange=e=>loadProject(e.target.files[0]);
 $('save').onclick=saveProject;$('export').onclick=filmDialog;$('share').onclick=share;
 $('poster').onclick=previewCover;$('help').onclick=help;$('close').onclick=stopModal;
 $('example').onclick=()=>confirmAction('恢复《山海来信》示例？','当前工程会被替换，未保存的更改会丢失。','恢复示例',openExample);
 modal.addEventListener('cancel',e=>{if(working||modal.dataset.lock==='1')e.preventDefault()});
 modal.addEventListener('close',()=>{
   if(modal.open)return;
   modal.classList.remove('board');
   all('video',modal).forEach(v=>{v.pause();v.removeAttribute('src');v.load()});
   $('content').replaceChildren();$('buttons').replaceChildren();
   if(downloadURL){const url=downloadURL;setTimeout(()=>URL.revokeObjectURL(url),45000);downloadURL=''}
 });
 document.addEventListener('keydown',e=>{
  if(working||!state||modal.open||e.isComposing)return;
  if(e.key==='Escape'){player.classList.remove('expanded');return}
  if(e.target.matches('input,select,textarea,[contenteditable]'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveProject();return}
  if(e.key===' '){e.preventDefault();if(!e.repeat)play()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(n+(e.shiftKey?fps():1)*(e.key==='ArrowLeft'?-1:1))}
 });
 window.addEventListener('beforeunload',e=>{if(working||dirty){e.preventDefault();e.returnValue=true}});
 let depth=0;
 const isFiles=e=>e.dataTransfer?.types?.includes('Files');
 window.addEventListener('dragenter',e=>{
   if(!isFiles(e))return;e.preventDefault();if(working||modal.open)return;
   if(++depth>0){$('drop').hidden=false;$('drop').textContent=state.example?'松开以换成你的素材':'松开以加入素材或打开工程'}
 });
 window.addEventListener('dragover',e=>{
   if(isFiles(e)){e.preventDefault();e.dataTransfer.dropEffect='copy'}
   if(fromDrag>=0){const b=strip.getBoundingClientRect();if(e.clientY>=b.top&&e.clientY<b.bottom){if(e.clientX<b.left+45)strip.scrollLeft-=15;if(e.clientX>b.right-45)strip.scrollLeft+=15}}
 });
 window.addEventListener('dragleave',e=>{if(isFiles(e)&&--depth<=0){depth=0;$('drop').hidden=true}});
 window.addEventListener('drop',e=>{
   if(!isFiles(e))return;e.preventDefault();depth=0;$('drop').hidden=true;
   if(working||modal.open)return;
   const files=[...e.dataTransfer.files];
   if(files.length===1&&/\.framelet$/i.test(files[0].name))loadProject(files[0]);else inputMedia(files);
 });
}
const ready=(async()=>{
 try{
  const s=await M.demo();hydrate(s);bind();document.documentElement.dataset.ready='true';
  return true;
 }catch(e){
   $('loading').textContent='无法加载示例，请换用桌面 Chrome 打开。';
   $('close').onclick=stopModal;fail(e,'编辑器启动失败');return false;
 }
})();
window.FrameletStudio=Object.freeze({ready,get state(){return state},get frame(){return n},get playing(){return playing},jump,pause,chooseTemplate,previewCover,showTab,inputMedia,loadProject});
})();
