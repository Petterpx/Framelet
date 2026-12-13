/* Local sources only. We retain originals in memory until the user closes or saves. */
(() => {
'use strict';
const {clamp,templates,cleanText,copyFor}=FrameletCore;
const MAX=52, MAGIC='FRAMELET/1\n';
const asNum=(v,d,a=0,b=1)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,a,b):d;
const short=(v,n,d='')=>typeof v==='string'?Array.from(v).slice(0,n).join('').replace(/[\u0000-\u001f]/g,''):d;
const leaf=n=>short(String(n).split(/[\\/]/).pop(),150,'media');
const videoRE=/\.(?:mov|mp4|webm|m4v)$/i, imageRE=/\.(?:jpe?g|png|webp|avif|heic|heif|bmp|gif)$/i;
function validateDate(s){
 if(typeof s!=='string')return '';
 const m=s.match(/^((?:19|20)\d\d)[-:/](\d\d)[-:/](\d\d)(?:[ T](\d\d):(\d\d))?/);
 if(!m)return '';
 const [,y,mo,d,h,mi]=m,when=new Date(Date.UTC(+y,+mo-1,+d));
 if(when.getUTCFullYear()!==+y||when.getUTCMonth()!==+mo-1||when.getUTCDate()!==+d||h&&(+h>23||+mi>59))return '';
 return [y,mo,d].join('-')+(h?' '+h+':'+mi:'');
}
function nameDate(file){
 const m=String(file.name).match(/(?:^|\D)((?:19|20)\d\d)[-.\/_]?([01]\d)[-.\/_]?([0-3]\d)(?:[ T_-]?([0-2]\d)[-:.]?([0-5]\d)(?:[-:.]?[0-5]\d)?)?(?!\d)/);
 return m?validateDate(m[1]+'-'+m[2]+'-'+m[3]+(m[4]?' '+m[4]+':'+m[5]:'')):'';
}
async function photoDate(file){
 if(!/\.jpe?g$/i.test(file.name))return nameDate(file);
 try{
  const b=new DataView(await file.slice(0,512*1024).arrayBuffer());
  if(b.getUint16(0)!==0xffd8)return nameDate(file);
  for(let off=2;off+12<b.byteLength;){
   if(b.getUint8(off)!==255)break;
   const tag=b.getUint8(off+1),size=b.getUint16(off+2);
   if(size<2||tag===218)break;
   if(tag===225&&b.getUint32(off+4)===0x45786966){
    const base=off+10,little=b.getUint16(base)===0x4949,read16=o=>b.getUint16(base+o,little),read32=o=>b.getUint32(base+o,little);
    if(read16(2)!==42)break;
    const scan=(at,k)=>{
      let n=Math.min(512,read16(at));
      for(let j=0;j<n;j++){
       let x=at+2+j*12;
       if(read16(x)===k)return read32(x+8);
      }
      return 0;
    };
    const meta=read32(4),ex=scan(meta,0x8769);
    // Use capture metadata; an editing timestamp would change the story.
    const at=ex&&(scan(ex,0x9003)||scan(ex,0x9004));
    if(at){let s='';for(let k=0;k<19;k++)s+=String.fromCharCode(b.getUint8(base+at+k));
     let d=validateDate(s);if(d)return d}
   }
   off+=size+2;
  }
 }catch{}
 return nameDate(file);
}
function awaitEvent(node,event,action,timeout=12000){
 return new Promise((resolve,reject)=>{
   let timer=setTimeout(()=>done(new Error('读取素材超时')),timeout);
   function done(err){clearTimeout(timer);node.removeEventListener(event,ready);node.removeEventListener('error',error);err?reject(err):resolve(true)}
   function ready(){done()}
   function error(){done(new Error('浏览器无法解码这段视频'))}
   node.addEventListener(event,ready);node.addEventListener('error',error);
   try{action()}catch(err){done(err)}
 });
}
async function seekVideo(vid,at){
 at=clamp(at,0,Math.max(0,vid.duration-.045));
 if(!vid.seeking&&vid.readyState>=2&&Math.abs(vid.currentTime-at)<.002)return false;
 return awaitEvent(vid,'seeked',()=>{vid.currentTime=at});
}
function previewCanvas(source,w,h,limit,quality=false){
 const cv=document.createElement('canvas');let z=Math.min(1,limit/Math.max(w,h));
 cv.width=Math.max(1,Math.round(w*z));cv.height=Math.max(1,Math.round(h*z));
 const ctx=cv.getContext('2d',{alpha:false});ctx.fillStyle='#efece3';ctx.fillRect(0,0,cv.width,cv.height);
 ctx.imageSmoothingQuality=quality?'high':'medium';ctx.drawImage(source,0,0,cv.width,cv.height);
 return cv;
}
async function imageFrom(file){
 let obj=URL.createObjectURL(file);
 try{
  const im=new Image();im.decoding='async';im.src=obj;await im.decode();
  if(!im.naturalWidth||!im.naturalHeight)throw new Error('无法读取照片');
  const cv=previewCanvas(im,im.naturalWidth,im.naturalHeight,2250,true);
  if(window.createImageBitmap)try{return await createImageBitmap(cv)}catch{}
  return cv;
 }finally{URL.revokeObjectURL(obj)}
}
async function videoFrom(file){
 const vid=document.createElement('video');vid.preload='auto';vid.muted=true;vid.playsInline=true;vid.disablePictureInPicture=true;
 const url=URL.createObjectURL(file);
 try{
  await awaitEvent(vid,'loadeddata',()=>{vid.src=url;vid.load()});
  if(!vid.videoWidth||!vid.videoHeight||!Number.isFinite(vid.duration)||!vid.duration)throw Error('没有可用的视频画面');
  return {video:vid,url};
 }catch(e){vid.removeAttribute('src');vid.load();URL.revokeObjectURL(url);throw e}
}
function dispose(item){
 if(!item)return;
 if(item.video){item.video.pause();item.video.removeAttribute('src');item.video.load()}
 if(item.url)URL.revokeObjectURL(item.url);
 item.image?.close?.();
}
async function makeItem(group,settings={},strict=false){
 const item={imageFile:group.image||null,movieFile:group.video||null,video:null,url:null,
  name:leaf((group.image||group.video).name),x:asNum(settings.x,.5),y:asNum(settings.y,.5),zoom:asNum(settings.zoom,1,1,3.5),rate:asNum(settings.rate,1,.2,2),trim:asNum(settings.trim,0,0,86400)};
 try{
  if(group.image){
   try{item.image=await imageFrom(group.image)}
   catch(e){if(!group.video||strict)throw Error('照片解码失败');item.imageFile=null;item.note='照片无法解码，使用同名视频截图'}
  }
  if(group.video){
   try{Object.assign(item,await videoFrom(group.video))}
   catch(e){if(!item.image||strict)throw e;item.movieFile=null;item.note='视频无法解码，已保留静态照片'}
  }
  if(!item.image&&item.video){
   item.trim=clamp(item.trim,0,Math.max(0,item.video.duration-.06));
   await seekVideo(item.video,Math.max(item.trim,Math.min(item.video.duration*.18,.4)));
   item.image=previewCanvas(item.video,item.video.videoWidth,item.video.videoHeight,2160,true);
  }
  if(!item.image)throw Error('没有可用的画面');
  item.width=item.image.width;item.height=item.image.height;
  item.thumb=previewCanvas(item.image,item.width,item.height,400,true).toDataURL('image/jpeg',.88);
  item.date=('date' in settings)?validateDate(settings.date):await photoDate(group.image||group.video);
  return item;
 }catch(err){dispose(item);throw new Error(item.name+' · '+err.message)}
}
function pair(files){
 const groups=[],stems=new Map(),unsupported=[];
 for(const f of files){
  if(!f||!f.size||f.name.startsWith('.'))continue;
  const kind=videoRE.test(f.name)?'video':imageRE.test(f.name)?'image':'';
  if(!kind){unsupported.push(f.name);continue}
  const stem=(f.webkitRelativePath||f.name).replace(/\.[^.]+$/,'').normalize('NFC').toLowerCase();
  let g=stems.get(stem);
  if(!g||g[kind]){g={};stems.set(stem,g);groups.push(g)}
  g[kind]=f;
 }
 return {groups,unsupported};
}
async function load(groups,meta=[],progress=()=>{},strict=false){
 const results=[],warnings=[];
 let done=0;
 try {
  for(let i=0;i<groups.length;i+=2){
    let picks=await Promise.allSettled(groups.slice(i,i+2).map((g,j)=>makeItem(g,meta[i+j],strict)));
    let failure=null;
    for(let p of picks){
     if(p.status==='fulfilled'){
       results.push(p.value);
       if(p.value.note)warnings.push(p.value.name+' · '+p.value.note);
     }else{failure=p.reason;warnings.push(failure.message)}
    }
    if(strict&&failure)throw failure;
    done+=picks.length;progress(done/groups.length);
  }
  if(!results.length)throw Error(warnings[0]||'没有读到可用素材');
  return {items:results,warnings};
 }catch(err){results.forEach(dispose);throw err}
}
function fileFromBase(b64,name,mime){
 const str=atob(b64),a=new Uint8Array(str.length);for(let i=0;i<a.length;i++)a[i]=str.charCodeAt(i);
 return new File([a],name,{type:mime,lastModified:0});
}
function defaults(style='general'){
 return {example:style==='demo',name:style==='demo'?'山海来信':'我们的故事',template:'story',scripts:copyFor(style),style,cover:style==='demo'?1:0,
  items:[],gain:1,sound:'default',custom:null,lights:style==='demo'?1:2,dates:true,captionPosition:'auto'};
}
async function demo(){
 const s=defaults('demo');
 const dates=['01-04','02-18','03-02','03-24','04-17','05-08','05-12','06-06','07-04','07-25','08-14','09-02','10-10','11-01','11-30','12-02','03-24','04-19','05-25','07-12','09-28','12-06'];
 const shots=FrameletAssets.demo.map((j,i)=>({image:fileFromBase(j[1],j[0],'image/webp')}));
 const list=await load(shots,shots.map((_,i)=>({date:'2026-'+dates[i]+' '+FrameletCore.fmt(i%12+7)+':'+FrameletCore.fmt((11*i+8)%60)})),undefined,true);
 s.items=list.items;s.scripts.story.year=s.scripts.album.year='2026';return s;
}
function prefs(s){
 const {template,name,scripts,style,cover,gain,sound,lights,dates,captionPosition,example}=s;
 return {template,name,scripts,style,cover,gain,sound,lights,dates,captionPosition,example};
}
function applySettings(s,p={}){
 if(typeof p.example==='boolean')s.example=p.example&&s.items.every(it=>/^\d{2}\.webp$/.test(it.name)&&!it.movieFile);
 s.template=['story','album'].includes(p.template)?p.template:s.template;
 s.name=short(p.name,28,s.name);s.cover=Math.round(asNum(p.cover,s.cover,0,s.items.length-1));
 s.style=['original','general','demo','custom'].includes(p.style)?p.style:s.style;
 for(let t of ['album','story'])s.scripts[t]=cleanText(t,{...s.scripts[t],...p.scripts?.[t]});
 s.gain=asNum(p.gain,s.gain,0,1);
 s.sound=['default','silent','custom'].includes(p.sound)?p.sound:s.sound;
 if(s.sound==='custom'&&!s.custom)s.sound='default';
 s.lights=[1,2].includes(p.lights)?p.lights:s.lights;
 s.dates=typeof p.dates==='boolean'?p.dates:s.dates;
 s.captionPosition=['auto','center','bottom'].includes(p.captionPosition)?p.captionPosition:s.captionPosition;
 return s;
}
function pack(s){
 const blobs=[];
 function store(f){
   if(!f)return null;
   const desc={name:leaf(f.name),size:f.size};blobs.push(f);return desc;
 }
 const items=s.items.map(({x,y,zoom,date,rate,trim,imageFile,movieFile})=>({x,y,zoom,date,rate,trim,image:store(imageFile),video:store(movieFile)}));
 const manifest={...prefs(s),version:1,items,custom:store(s.custom)};
 const index=new TextEncoder().encode(JSON.stringify(manifest));
 return new Blob([MAGIC,index.length+'\n',index,...blobs],{type:'application/octet-stream'});
}
async function unpack(f,onprogress){
 const lead=await f.slice(0,48).text();
 const invalid=()=>Error('工程文件损坏或版本不匹配');
 if(!lead.startsWith(MAGIC))throw invalid();
 const tail=lead.indexOf('\n',MAGIC.length),sz=Number(lead.slice(MAGIC.length,tail));
 if(tail<0||!Number.isSafeInteger(sz)||sz<1||sz>524288)throw invalid();
 let offset=tail+1;let m;
 try{m=JSON.parse(await f.slice(offset,offset+sz).text())}catch{throw invalid()}
 offset+=sz;
 if(m?.version!==1||!Array.isArray(m.items)||!m.items.length||m.items.length>MAX)throw invalid();
 function asset(meta,kind){
  if(!meta)return null;
  const {name,size}=meta;
  if(typeof name!=='string'||!Number.isSafeInteger(size)||size<1||offset+size>f.size)throw invalid();
  if(kind==='image'&&!imageRE.test(name)||kind==='video'&&!videoRE.test(name))throw invalid();
  const ex=name.split('.').pop().toLowerCase();
  const type=kind+'/'+({jpg:'jpeg',mov:'quicktime',mp3:'mpeg',m4a:'mp4',m4v:'mp4'}[ex]||ex);
  const src=new File([f.slice(offset,offset+size)],leaf(name),{type});offset+=size;return src;
 }
 const groups=m.items.map(it=>{
  if(!it||!(it.image||it.video))throw invalid();
  return {image:asset(it.image,'image'),video:asset(it.video,'video')};
 });
 const custom=asset(m.custom,'audio');
 if(offset!==f.size)throw invalid();
 const s=defaults();s.custom=custom;
 s.items=(await load(groups,m.items,onprogress,true)).items;
 return applySettings(s,m);
}
const soundCache=new Map();
async function decodeSound(file){
 const key=file;
 if(!soundCache.has(key)){
  if(soundCache.size>3)soundCache.clear();
  soundCache.set(key,(async()=>{
   const f=typeof file==='string'?fileFromBase(FrameletAssets.music[file],file+'.mp3','audio/mpeg'):file;
   const off=new OfflineAudioContext(2,4096,48000);
   try{
    const result=await off.decodeAudioData(await f.arrayBuffer());
    if(!result.length||result.duration<.05)throw Error('empty');
    return result;
   }catch{throw Error('无法解码配乐。请试试 MP3、WAV 或 M4A。')}
  })());
 }
 return soundCache.get(key);
}
async function soundtrack(s){
 if(s.sound==='silent'||s.gain<=0)return null;
 const key=s.sound==='custom'&&s.custom?s.custom:s.template;
 const track=await decodeSound(key),sr=48000,d=templates[s.template].duration;
 const mix=new AudioBuffer({numberOfChannels:2,length:d*sr,sampleRate:sr});
 const custom=typeof key!=='string';
 for(let ch=0;ch<2;ch++){
  const input=track.getChannelData(ch%track.numberOfChannels),out=mix.getChannelData(ch);
  const edge=custom?Math.min(Math.round(.024*sr),Math.floor(input.length*.09)):0;
  for(let k=0;k<out.length;k++){
   const j=k%input.length;
   let a=s.gain;
   if(custom)a*=Math.min(1,k/(sr*.09),(out.length-1-k)/(sr*.49),edge?Math.min(j,input.length-1-j)/edge:1);
   out[k]=clamp(a*input[j],-1,1);
  }
 }
 return mix;
}
window.FrameletMedia={MAX,defaults,photoDate,validateDate,pair,load,dispose,makeItem,seekVideo,demo,pack,unpack,prefs,applySettings,decodeSound,soundtrack};
})();
