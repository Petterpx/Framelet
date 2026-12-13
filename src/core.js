/* 片语 / Framelet. The same 1920 × 1080 stage feeds playback, frame proofs and export. */
(() => {
'use strict';
const W=1920,H=1080, fmt=(x)=>String(x).padStart(2,'0');
const serif='"Songti SC","STSong","Noto Serif CJK SC","Source Han Serif SC","SimSun","PMingLiU",Georgia,serif';
const sans='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
const mono='"SFMono-Regular",Menlo,Consolas,monospace';
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),mix=(a,b,v)=>a+(b-a)*v;
const smooth=(a,b,t)=>{let k=clamp((t-a)/(b-a));return k*k*(3-2*k)};
const ease=(a,b,t,p=2.3)=>{let k=clamp((t-a)/(b-a));return k**p/(k**p+(1-k)**p)};
const out=(a,b,t)=>1-(1-clamp((t-a)/(b-a)))**3;
const pick=(t,arr)=>{for(let j=arr.length-1;j>=0;j--)if(t>=arr[j])return j;return 0};
const timed=(n,fps)=>fmt(Math.floor(n/fps/60))+':'+fmt(Math.floor(n/fps)%60);
function drawType(c,txt,x,y,size,opts={}) {
  if(!txt||opts.alpha<=0)return;
  c.save();
  c.globalAlpha*=clamp(opts.alpha??1);
  c.font=(opts.weight||600)+' '+size+'px '+(opts.family||serif);
  c.textAlign=opts.align||'center';c.textBaseline='middle';
  c.fillStyle=opts.color||'#252320';
  if(opts.track&&'letterSpacing' in c)c.letterSpacing=opts.track+'px';
  let w=c.measureText(txt).width;
  if(opts.shadow) {
    c.shadowColor='rgba(15,12,11,'+opts.shadow+')';
    c.shadowBlur=Math.max(1,12*c.canvas.width/W);c.shadowOffsetY=2.5*c.canvas.width/W;
  }
  c.translate(x,y);
  if(opts.max&&w>opts.max)c.scale(opts.max/w,opts.max/w);
  c.fillText(txt,0,0);
  c.restore();
}
const templates={
  story:{name:'只留一张',duration:72,fps:25,chapters:[
   [0,'开窗'],[4.64,'提问'],[12,'抬头'],[20,'相聚'],[28,'插曲'],[32,'亮起'],[37,'暗场'],[40.60,'回望'],[51.2,'同一处'],[60.48,'答案'],[66.8,'片尾']
  ],fields:[
   ['q1','开场提问',4.64,8],['q2','第一组回忆',12,9],['q3','第二组回忆',20,7],
   ['q4','意外的一票',28,5],['q5','灯光与暗场',32,5],
   ['answerA','答案 · “这张”会变成照片',60.48,0],['answerB','最后一句',64.25,0]
  ]},
  album:{name:'我们的 2026',duration:52,fps:30,chapters:[
   [0,'提问'],[3.16,'环形相册'],[8.1,'风景与我们'],[15.75,'照片墙'],[28.4,'气泡'],[32,'小窗'],[36,'日历'],[46.42,'结语'],[49.45,'片尾']
  ],fields:[
   ['opening','片头提问',0,0],['tags','四个光标标签',1.8,4],['tabA','左侧标签',8.4,0],['tabB','右侧标签',11.7,0],
   ['noteA','第一个气泡',28.8,0],['noteB','第二个气泡',29.9,0],['bridge','转场句',32.75,0],
   ['endingA','结语上句',46.9,0],['endingB','结语下句',47.8,0]
  ]}
};
const fieldsLimit={title:12,year:8,tabA:5,tabB:5,noteA:9,noteB:9,opening:24,endingA:22,endingB:22,bridge:28,answerA:22,answerB:22,tags:48};
const openingQ='如果 / 今年 / 只能 / 留下 / 一张 / 照片， / 我会选 / 哪一张？';
function copyFor(style='general'){
  const studio=style==='demo',original=style==='original';
  const base={title:'我们的',year:original?'2026':String(new Date().getFullYear())};
  const story={...base,q1:openingQ,
   q2:original?'是 / 雪山， / 还是 / 你把 / 帽子 / 举得 / 比山 / 还高 / 的那张？':
     studio?'是 / 雪山， / 还是 / 那只 / 飞得 / 比山 / 还要 / 高 / 的风筝？':'是 / 那天 / 随手 / 拍下的 / 一角， / 还是 / 盼了 / 很久 / 的风景？',
   q3:original?'是 / 满满 / 一桌菜， / 还是 / 好不容易 / 才凑齐 / 的这群人？':
     studio?'是 / 山顶 / 的帐篷， / 还是 / 等我回家 / 的那 / 一盏灯？':'是 / 那次 / 远行， / 还是 / 路上 / 忍不住 / 回头的一刻？',
   q4:original?'等等。 / 有人 / 已经 / 投了 / 一票。':'等等。 / 这一张 / 我也 / 想 / 留下。',
   q5:original||studio?'那， / 烟花 / 绽开 / 的那 / 一秒呢？':'那， / 平常 / 却念念 / 不忘的 / 一天呢？',
   answerA:'那就选这张吧。',answerB:'明天，再拍一张。'
  };
  const album={...base,opening:'这一年，我们拍了什么？',
   tags:original?'三月 / 七月 / 十月 / 十二月':'春天 / 夏天 / 秋天 / 冬天',tabA:studio?'湖上':'风景',tabB:studio?'岸边':'我们',
   noteA:original?'还有我':'记得吗',noteB:original?'我也在':'当然记得',
   bridge:original||studio?'有一扇窗，我拍了又拍。':'有些时刻，我拍了又拍。',
   endingA:original?'我抬头的时候，':studio?'走过山海，':'翻到最后，',
   endingB:original?'你也在看我。':studio?'还是想回家。':'还是舍不得合上。'};
  return {story,album};
}
function cleanText(kind,values={},style='general') {
 const def=copyFor(style)[kind], result={};
 for(const k of Object.keys(def)){
   const v=Array.isArray(values[k])?values[k].join(' / '):values[k];
   result[k]=typeof v==='string'?Array.from(v.replace(/[\u0000-\u0008\u000b-\u001f]/g,' ')).slice(0,fieldsLimit[k]||120).join(''):def[k];
 }
 return result;
}
function pieces(s,count){
 const raw=String(s).trim();
 if(!raw)return Array(count).fill('');
 const groups=raw.split(/[/／\n]/u).map(x=>x.trim());
 if(groups.length===count)return groups;
 if(groups.length>count)return [...groups.slice(0,count-1),groups.slice(count-1).join('')];
 if(groups.length===1){
   let words=Array.from(raw);if(/\w+\s+\w+/.test(raw))words=raw.split(/\s+/).map(l=>l+' ');
   else {const units=[];for(const ch of words){if(/[，。！？、：,.?!…）”]/.test(ch)&&units.length)units[units.length-1]+=ch;else units.push(ch)}words=units}
   if(words.length>count)return Array.from({length:count},(_,i)=>words.slice(Math.round(words.length*i/count),Math.round(words.length*(i+1)/count)).join('').trim());
   return Array.from({length:count},(_,i)=>words[Math.floor(words.length*i/count)]||'');
 }
 return Array.from({length:count},(_,i)=>groups[Math.floor(groups.length*i/count)]);
}
function sourceRect(item,iw,ih,w,h,z=1) {
 const cx=clamp(item.x??.5),cy=clamp(item.y??.5);
 const zoom=clamp(item.zoom||1,1,4)*Math.max(1,z);
 const scale=Math.max(w/iw,h/ih)*zoom;
 const sw=w/scale,sh=h/scale;
 const sx=clamp(iw*cx-sw*.5,0,Math.max(0,iw-sw)),sy=clamp(ih*cy-sh*.5,0,Math.max(0,ih-sh));
 return {sx,sy,sw,sh,ax:(iw*cx-sx)/sw,ay:(ih*cy-sy)/sh};
}
function cover(c,env) {
 const i=env.state.cover??0;
 env.photo(i,960,540,1920,1080,{zoom:1.002});
 const shade=c.createLinearGradient(0,0,0,1080);
 shade.addColorStop(0,'rgba(10,16,23,.09)');shade.addColorStop(.35,'rgba(8,18,28,.10)');
 shade.addColorStop(1,'rgba(5,11,14,.62)');c.fillStyle=shade;c.fillRect(0,0,1920,1080);
 const white='#fffaf0';
 const name=env.state.name.trim()||env.text.title+env.text.year;
 drawType(c,name,133,795,126,{weight:600,color:white,shadow:.36,track:9,max:1630,align:'left'});
 const base=env.text.year||'',label=env.state.template==='story'?'只留一张':'我们的相册';
 const sub=name===label?'影像手记':label;
 c.fillStyle=white;c.fillRect(137,922,53,3);
 drawType(c,base?base+'   /   '+sub:sub,218,925,35,{family:sans,color:white,weight:500,track:5,align:'left'});
}
function draw(canvas,state,t,options={}){
 const id=state.template,info=templates[id],items=state.items;
 if(!items.length)throw Error('请先加入照片或视频');
 const c=canvas.getContext('2d',{alpha:false});
 const seek=new Map(),used=[],text={...state.scripts[id]};
 if(id==='album')text.tags=pieces(text.tags,4);
 const norm=i=>((Math.round(i)%items.length)+items.length)%items.length;
 const env={items,text,state,item:i=>items[norm(i)],thumb:!!options.thumb,
  photo(index,x,y,w,h,o={}){
    if(w<.03||h<.03||o.alpha<=.001)return;
    const k=norm(index),item=items[k];
    const active=!!item.video&&typeof o.time==='number'&&!options.still;
    if(active){
      const at=clamp((item.trim||0)+Math.max(0,o.time)*(item.rate||1),0,Math.max(0,item.video.duration-.056));
      seek.set(item,at);
    }
    const im=active&&item.video.readyState>=2?item.video:item.image;
    if(!im)return;
    let iw=im.videoWidth||im.naturalWidth||im.width,ih=im.videoHeight||im.naturalHeight||im.height;
    if(!iw||!ih)return;
    const r=sourceRect(item,iw,ih,w,h,o.zoom);
    c.save();c.globalAlpha*=clamp(o.alpha??1);
    if(o.radius>0){c.beginPath();c.roundRect(x-w/2,y-h/2,w,h,Math.min(w/2,h/2,o.radius));c.clip()}
    c.drawImage(im,r.sx,r.sy,r.sw,r.sh,x-w*.5,y-h*.5,w,h);
    c.restore();used.push({index:k,area:w*h,alpha:o.alpha??1,x,y,w,h});
    return r;
  }};
 c.save();c.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
 c.imageSmoothingEnabled=true;c.imageSmoothingQuality=options.high?'high':'medium';
 c.fillStyle='#f7f5ee';c.fillRect(0,0,W,H);
 try {
   t=clamp(t,0,info.duration-1/info.fps);
   if(options.cover)cover(c,env);
   else (id==='story'?window.FrameletStory:window.FrameletAlbum).render(c,t,env);
 }finally{c.restore()}
 return {seek,used};
}
async function exact(canvas,state,n,opts={}){
 const t=n/templates[state.template].fps;
 const obs=draw(canvas,state,t,opts);
 if(obs.seek.size){
   const changes=await Promise.all([...obs.seek].map(([item,at])=>FrameletMedia.seekVideo(item.video,at)));
   if(changes.some(Boolean))draw(canvas,state,t,opts);
 }
 return obs;
}
window.FrameletCore={W,H,serif,sans,mono,fmt,clamp,smooth,mix,out,ease,pick,timed,drawType,templates,copyFor,fieldsLimit,cleanText,pieces,sourceRect,draw,exact};
})();
