/* A question in five movements. Frame boundaries stay locked to the original score. */
(() => {
'use strict';
const {W,H,serif,sans,mono,fmt,clamp,smooth,mix,ease,out,pick,drawType:txt,pieces}=FrameletCore;
const ink='#242320',cream='#fffdf3',paper='#eae6da';
const times=[4.64,5.6,6.4,7.2,8,8.8,9.6,10.4,12,13.6,15.6,18.4,20,21.2,22.4,23.6,24.8,26,28,29.2,30.4,32,33.2,34.4,37,40.6,41.2,41.8,42.4,43.2,43.8,44.4,45.6,46.4,47.2,48,48.4,48.8,49.6,50.4,51.2,51.8,52.4,52.96,53.44,54,54.4,54.8,55.2,56,57.2,58.8,60.48];
const stops=[
 [4.76,5.6,6.4,7.2,8,8.8,9.6,10.4],
 [12,12.56,13.6,14.61,15.6,16.22,16.88,17.52,18.4],
 [20,20.44,21.2,22.4,23.6,24.8,26],
 [28,29.2,30.4,30.77,31.24],
 [32,33.2,34.4,35.16,35.84]];
const signature=[0,8,10,11,15,16,17,20,19,33,34,39,49,50,51];
function mapping(n,amount=0){
 const tail=clamp(amount||Math.ceil(n*.26),1,Math.min(12,Math.max(1,n-1))),body=Math.max(1,n-tail);
 const first=Array.from({length:25},(_,i)=>body>=25?i:Math.round(i*(body-1)/24));
 // The final body shot (moon, headlights, a glint in an eye) drives the iris.
 if(body>25)first[24]=body-1;
 // Align the climb and the fireworks with their full caption beats in the 22-card set.
 if(body===16){first[10]=7;first[20]=12}
 const gcd=(a,b)=>b?gcd(b,a%b):a;
 let stride=7;while(stride>1&&gcd(stride,body)!==1)stride--;
 const montage=Array.from({length:15},(_,j)=>j+24<body-1?24+j:(j*stride+5)%body);
 if(body<=25)montage[0]=body-1;
 for(let j=1;j<montage.length;j++)if(montage[j]===montage[j-1]&&body>1)montage[j]=(montage[j]+1)%body;
 const home=Array.from({length:12},(_,i)=>n-tail+Math.floor(i*tail/12));
 return {indices:[...first,...montage,...home],tail,body};
}
const caches={};
function rng(seed){
 let x=seed;return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296};
}
function texture(c,kind,frame,op=1){
 const grain=kind==='film';
 const size=grain?320:608;
 if(!caches[kind]){
  let cv=document.createElement('canvas');cv.width=cv.height=size;
  let g=cv.getContext('2d'),data=g.createImageData(size,size),p=data.data,rnd=rng(770);
  for(let i=0;i<p.length;i+=4){
   const v=rnd();p[i]=p[i+1]=p[i+2]=v<.5?3:255;p[i+3]=Math.round(Math.abs(v-.5)*(grain?19:14));
  }
  g.putImageData(data,0,0);
  if(!grain)for(let j=0;j<8400;j++){
   let x=rnd()*size,y=rnd()*size;
   g.strokeStyle=rnd()<.56?'rgba(100,78,42,.033)':'rgba(255,251,237,.12)';
   g.beginPath();g.moveTo(x,y);g.lineTo(x+4+rnd()*19,y+rnd()*1.5);g.stroke();
  }
  caches[kind]=cv;
 }
 const tex=caches[kind];c.save();c.globalAlpha*=op;c.translate(-((frame*159)%size),-((frame*97)%size));c.fillStyle=c.createPattern(tex,'repeat');c.fillRect(0,0,W+size,H+size);c.restore();
}
function paperBase(c,f){
 const grad=c.createRadialGradient(947,519,112,960,540,1150);
 grad.addColorStop(0,'#f2eee2');grad.addColorStop(.79,'#e9e4d6');grad.addColorStop(1,'#dfdbcb');
 c.fillStyle=grad;c.fillRect(0,0,W,H);texture(c,'paper',0);texture(c,'film',f,.53);
}
function circle(c,x,y,r,col){
 c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function polygon(c,pts,col){
 c.fillStyle=col;c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill();
}
function cat(c,x,y,z,color,bg){
 c.save();c.translate(x,y);c.scale(z,z);
 c.fillStyle=color;c.beginPath();c.moveTo(-42,-44);c.lineTo(-17,-25);c.quadraticCurveTo(0,-30,17,-25);c.lineTo(42,-44);c.lineTo(43,-4);c.bezierCurveTo(57,46,-57,46,-43,-4);c.fill();
 circle(c,-18,0,5,bg);circle(c,18,0,5,bg);c.restore();
}
function icon(c,j,x,y,z=1){
 c.save();c.translate(x,y);c.scale(z,z);
 switch(j%7){
  case 0:c.fillStyle=ink;c.beginPath();c.roundRect(-45,-28,90,61,7);c.fill();c.fillRect(-20,-39,40,14);circle(c,0,3,21,paper);circle(c,0,3,12,ink);break;
  case 1:for(let k=0;k<6;k++){c.rotate(Math.PI/3);c.fillStyle=ink;c.beginPath();c.ellipse(0,-25,10,20,0,0,7);c.fill()}break;
  case 2:polygon(c,[[-52,36],[-12,-41],[13,6],[30,-21],[56,36]],ink);polygon(c,[[-24,1],[-12,-21],[2,5],[-11,-3]],paper);break;
  case 3:cat(c,0,5,1,ink,paper);break;
  case 4:polygon(c,[[-40,18],[-5,-46],[-5,18]],ink);polygon(c,[[4,18],[4,-27],[38,18]],ink);polygon(c,[[-42,25],[43,25],[26,40],[-27,40]],ink);break;
  case 5:circle(c,0,0,47,ink);circle(c,0,0,19,paper);for(let k=0;k<6;k++){c.rotate(Math.PI/3);c.fillStyle=paper;c.fillRect(0,-21,45,5)}break;
  case 6:[[0,15,24],[-36,-10,10],[36,-10,10],[-13,-31,11],[13,-31,11]].forEach(([u,v,r])=>circle(c,u,v,r,ink));break;
 }
 c.restore();
}
function masthead(c,t,env,spread=0,z=1,open=false){
 const words=Array.from(env.text.title),date=Array.from(env.text.year);
 const dw=date.map(ch=>/[0-9]/.test(ch)?83:106);
 const inc=1.44/Math.max(1,words.length+date.length);
 const total=words.length*99+dw.reduce((a,v)=>a+v,0)+148;
 const base=Math.min(1,1460/total);
 const offset=(99*words.length-dw.reduce((a,v)=>a+v,0))*.5;
 const center=960+offset*base*(open?1-smooth(0,480,spread):1);
 c.save();c.translate(center,540);c.scale(base*z,base*z);
 const slots=[];
 for(let j=0;j<words.length;j++)slots.push([words[j],-70-(words.length-j-.5)*99-spread,0]);
 slots.push([null,-spread,1]);
 let dx=74+spread;date.forEach((d,k)=>{slots.push([d,dx+dw[k]/2,2]);dx+=dw[k]});
 slots.forEach(([ch,x,kind],j)=>{
   let s=t-inc*j;if(s<0)return;
   if(s<Math.min(inc*.81,.149)){
    icon(c,j,x,0,.79+.21*out(0,.12,s));
   }else if(kind===1){
    c.fillStyle=ink;c.fillRect(x-50,-48,46,86);if(!open)c.fillRect(x+4,-48,46,86);
    c.fillRect(x-55,44,110,8);cat(c,x-27,23,.412,paper,ink);
   }else{
    txt(c,ch,x,kind===0?1:4,kind===0?96:kind===2&&/\d/.test(ch)?131:99,{weight:kind?750:650,family:'"Helvetica Neue", Arial,'+sans,color:ink,max:kind===0?96:107});
   }
   if(s<inc&&t<1.7&&j===Math.min(slots.length-1,Math.floor(t/inc))){
     let d=x+(kind===2?82:101);polygon(c,[[d-27,-46],[d-4,-46],[d+30,46],[d+7,46]],ink);
   }
 });
 c.restore();
 return {center,base};
}
function intro(c,t,env,map){
 paperBase(c,Math.floor(t*25));
 if(t<=3.84){masthead(c,t,env);return}
 const u=clamp((t-3.84)/.8),gain=u**4.22;
 const z=1+.19*u*u+1.65*gain*gain,w=23+231*u**2.25+876*gain,h=42.5+626*u**5.55;
 const s=Math.max(0,(w+27)/z-50),mark=masthead(c,t,env,s,z,true);
 const cx=mark.center+27*mark.base*(1-gain),cy=540-4.5*(1-gain);
 const ext=Math.max(1,mark.base+.98*gain*(1-mark.base));
 c.save();c.beginPath();c.rect(cx-w*ext,cy-h*ext,2*w*ext,2*h*ext);c.clip();
 c.fillStyle=ink;c.fillRect(0,0,W,H);
 env.photo(map[0],960,540,W,H,{zoom:1.17+.14*(1-u),alpha:smooth(0,.39,u)});
 c.restore();
}
function shade(c,x,y,strength,rx=564,ry=260){
 c.save();c.translate(x,y);c.scale(rx,ry);let g=c.createRadialGradient(0,0,0,0,0,1);
 g.addColorStop(0,'rgba(8,11,13,'+strength+')');g.addColorStop(1,'rgba(8,11,13,0)');
 c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
}
function grade(c,frame){
 const g=c.createRadialGradient(960,520,42,960,520,1170);
 g.addColorStop(0,'rgba(28,22,15,0.016)');g.addColorStop(.58,'rgba(35,28,28,.05)');g.addColorStop(1,'rgba(9,11,16,.28)');
 c.fillStyle=g;c.fillRect(0,0,W,H);
 texture(c,'film',frame,.9);
}
function flash(c,alpha){
 if(alpha<=.001)return;c.save();c.globalAlpha*=clamp(alpha);c.fillStyle='#fff4d4';c.fillRect(0,0,W,H);c.restore();
}
function sequence(c,t,env,map){
 const a=pick(t,times),s=times[a],e=times[a+1],k=clamp((t-s)/(e-s-.04));
 let z=1.016+k*.052;
 if([1,3,8,10,12,17,19,26,27,28,31,34,36,38,42,46,50].includes(a))z=1.077-.065*k;
 if(a===0)z=1.17-.11*k;
 if(a===7)z+=.93*k**10;
 if(a===8)z+=.29*(1-k)**10;
 if(a===23)z+=.43*k**4.7;
 if(a===25)z=1.074+2.96*(1.-k)**2.2;
 if([29,37].includes(a))z+=.46*k**5;
 if(a===20)z=1.016+.19*(1-k)**2.5;
 // A repeated still spans several beats. Keep the camera and the media clock continuous.
 const breaks=[0,8,24,25,40,52];let before=a,after=a;
 while(!breaks.includes(before)&&map[before-1]===map[a])before--;
 while(!breaks.includes(after+1)&&map[after+1]===map[a])after++;
 let played=(t-s)*(a===10?.687:1);
 if(before!==after){
   played=t-times[before];
   const u=clamp(played/(times[after+1]-times[before]-.04));
   z=before===0?1.17-.11*u:before===25?1.074+2.96*(1.-k)**2.2:1.016+.062*u;
   if(before===25&&a>25)z=1.074;
   if(a===7)z+=.93*k**10;
   if(a===8)z+=.29*(1-k)**10;
   if(a===23)z+=.43*k**4.7;
 }
 const p={time:played,zoom:z};
 if(a===24)return glints(c,t,env,map[24]);
 if(a===23&&t>36.68)glints(c,t,env,map[24]);
 const blend=a===23?1-smooth(36.68,37,t):1;
 c.save();c.globalAlpha=blend;env.photo(map[a],960,540,W,H,p);
 const warp=a===7?k**6:a===8?(1-k)**10:a===25?(1.-k)**4:[29,37].includes(a)?k**5:0;
 if(warp>.045){
  for(let step=1;step<=7;step++){
   env.photo(map[a],960,540,W,H,{...p,zoom:z*(1+step*warp*.09),alpha:.095});
  }
 }
 grade(c,Math.floor(t*25));c.restore();
 if(a===7)flash(c,.44*k**12);
 if(a===8)flash(c,.16*(1.-k)**11);
 if(a===25)flash(c,.33*(1.-k)**6);
 if(a<24)captions(c,t,env);
 if(a>=25)dateline(c,env,map[a],t);
 if(t>=60.31){
   c.save();c.globalAlpha=smooth(60.31,60.48,t);paperBase(c,t*25|0);c.restore();
 }
}

function glints(c,t,env,index){
 const v=t-37,s=env.item(index);
 c.save();c.fillStyle='#08090f';c.fillRect(0,0,W,H);
 const starRand=rng(113);
 for(let k=0;k<730;k++){
   const x=starRand()*W,y=starRand()*H,r=.15+starRand()*1.67;
   c.globalAlpha=.1+.33*starRand()+.087*Math.cos(k+v*1.9);
   circle(c,x,y,r,'#adc4e3');
 }
 c.globalAlpha=1;
 const q=ease(3.03,3.84,v,2.35);
 const z=1.075+.035*v+6.68*q;
 const b=FrameletCore.sourceRect(s,s.width,s.height,W,H,z);
 const mx=clamp(b.ax,.075,.925)*W,my=clamp(b.ay,.085,.915)*H;
 const glow=1-smooth(.93,1.93,v),dis=40*(1+.04*v);
 if(v>.35){
  env.photo(index,960,540,W,H,{zoom:z});
  if(v<2.37) {
    const rad=Math.pow(smooth(.35,2.32,v),2)*Math.hypot(W,H)*1.4+16;
    let m=c.createRadialGradient(mx,my,rad*.22,mx,my,rad);
    const dim=1-smooth(.30,1.6,v);
    m.addColorStop(0,'rgba(8,9,15,'+dim+')');m.addColorStop(.48,'rgba(8,9,15,'+(.32+dim*.68)+')');m.addColorStop(1,'#08090f');
    c.fillStyle=m;c.fillRect(0,0,W,H);
  }
 }
 if(glow>0){
   const count=env.state.lights??2;
   for(let j=0;j<count;j++){
     const sig=count===2?(j?-1:1):0;
     c.save();c.translate(mx+dis*sig,my+13*sig);
     const size=1+.14*Math.sin(v*3.4+j)+.72*(1-smooth(-.2,.05,v));
     c.scale(size,size);c.globalAlpha=glow;c.globalCompositeOperation='lighter';
     const g=c.createRadialGradient(0,0,0,0,0,74);
     g.addColorStop(0,'#fff5db');g.addColorStop(.115,'#efbf5c8a');g.addColorStop(.38,'#ffd47924');g.addColorStop(1,'#f8bd6100');c.fillStyle=g;c.fillRect(-75,-75,150,150);
     polygon(c,[[-58,0],[-5,-2],[0,-34],[3,-3],[57,0],[3,2],[0,34],[-3,2]],'#ffe7af99');
     circle(c,0,0,4.2,'#fffde5');c.restore();
   }
 }
 grade(c,Math.floor(25*t));flash(c,.64*smooth(3.44,3.63,v));c.restore();
}
function captions(c,t,env){
 if(t<4.76)return;
 let a=pick(t,[4.76,12,20,28,32]),b=pick(t,stops[a]);
 const phrase=pieces(env.text['q'+(a+1)],stops[a].length)[b];
 if(!phrase)return;
 const item=env.item(mapping(env.items.length).indices[pick(t,times)]);
 let x=.5,y=.5,px=111,alpha=a===0&&b===0?out(4.72,4.88,t):1;
 const bold=b===stops[a].length-1||a===1&&b===1;
 const side=(item.x??.5)<.42?-1:1;
 const flip=v=>side===1?v:1-v;
 if(a===1){
  if(b<2)y=.355;
  if(b===2||b===3){x=flip(.32);y=.503}
  if(b===4){x=flip(.265);y=.592-.223*(t-15.6)}
  if(b===5){const v=out(16.22,16.669,t);x=flip(.201-.022*v);y=.403-.194*v}
  if(b===6){const v=smooth(16.88,17.52,t);x=flip(.179+.041*v);y=.209-.024*v}
  if(b===7){const v=smooth(17.46,18.31,t);x=flip(.22+.022*v);y=.185-.026*v}
  if(b===8){x=flip(.293);y=.475}
 }
 if(a===2) {
  if(b===4)y=.285;
  if(b===5){x=flip(.28);y=.738}
  if(b===6)y=.742;
 }
 if(a===3){
  x=flip(b===0?.242:b===1?.35:.26);y=b===0?.47:.209;px=105;
 }
 if(a===4&&b===4)alpha=1.-smooth(36.42,36.8,t);
 if(env.state.captionPosition==='bottom'){x=.5;y=.767}
 if(env.state.captionPosition==='center'){x=.5;y=.5}
 const max=Math.min(W-200,Math.min(x,1-x)*W*1.82);
 let w=Array.from(phrase).length;
 px=Math.min(px,max/Math.max(1,w-.15));
 if(bold)px*=1.035;
 const opt=/[？！。，…]$/.test(phrase)?.27*px:0;
 const tx=x*W+opt,ty=y*H;
 const optx={size:px,weight:bold?800:600,color:cream,track:1,shadow:.58,alpha,max};
 shade(c,tx,ty,.31*alpha,Math.max(476,Math.min(1030,px*w*.95)),278);
 const fly=a===0&&b===7, lift=a===1&&b===7&&w<=4,burst=a===4&&b===4;
 if((fly||lift||burst)&&w<=9&&w>0){
   const p=t-10.4;
   const loose=fly?1-ease(.04,.51,p):0,rush=fly?clamp((p-1.08)/.39)**2.17:0;
   const scatter=burst?smooth(36.39,36.95,t)**1.5:0;
   const up=lift?out(17.57,17.98,t)*46:0;
   const seed=rng(4);
   const scale=1+3.51*rush-.36*scatter;
   const spread=Math.min(620,155*w)*loose+436*scatter;
   Array.from(phrase).forEach((ch,j)=>{
     const across=w===1?0:(j/(w-1)-.5)*2;
     let xx=(j-.5*(w-1))*px*scale+across*(spread+435*rush);
     let yy=(j%2?1:-1)*(loose*276+206*rush+scatter*235)*(.61+.48*seed())-up*j/Math.max(w-1,1);
     if(fly&&rush>.8)optx.alpha=1-smooth(.78,1,rush);
     txt(c,ch,tx+xx,ty+yy,px*scale,{...optx,max:0});
   });
 }else txt(c,phrase,tx,ty,px,optx);
 if(a===3&&b===4&&/[票✓对选]/.test(phrase)){
  const p=out(31.42,31.79,t);
  c.save();c.translate(flip(.694)*W,398);c.strokeStyle=cream;c.lineWidth=11;c.lineCap='round';c.shadowColor='#34251b70';c.shadowBlur=7;
  c.setLineDash([300,300]);c.lineDashOffset=(1-p)*300;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(12,9,40,45);c.quadraticCurveTo(78,-45,144,-86);c.stroke();c.restore();
 }
}
function dateline(c,env,index,t){
 if(env.state.dates===false||t>58.47)return;
 let date=env.item(index).date||'',core=String(index+1).padStart(2,'0')+'  /  '+fmt(env.items.length);
 if(/^\d{4}-\d{2}-\d{2}/.test(date)){
  core=t>=51.2&&date.length>=16?date.slice(5,10).replace('-','.')+'  '+date.slice(11,16):date.slice(0,10).replaceAll('-','.');
 }
 const y=t>=51.2?.774:t>=50.4?.875:t>=43.8?.708:.5;
 const a=smooth(40.6,40.83,t)*(1.-smooth(57.94,58.47,t));
 shade(c,960,y*H,.38*a,446,190);
 txt(c,'\\ '+core+' \\',960,y*H,42,{color:cream,weight:600,family:mono,track:.32,shadow:.75,alpha:a});
}
function outro(c,t,env,map){
 paperBase(c,Math.floor(25*t));
 if(t>=66.8){
   masthead(c,(t-66.8)*1.01,env);
   const f=smooth(71.76,71.992,t);if(f>0){c.save();c.fillStyle='#050504';c.globalAlpha=f;c.fillRect(0,0,W,H);c.restore()}
   return;
 }
 const a=env.text.answerA||'',b=env.text.answerB||'';
 const target=a.indexOf('这张')>=0?'这张':a.indexOf('这儿')>=0?'这儿':'';
 const index=a.indexOf(target);
 const y=540-50*smooth(64.08,64.41,t);
 const size=Math.min(82,1560/Math.max(1,Array.from(a).length,Array.from(b).length));
 const opts={weight:800,color:ink,max:1610};
 if(t>61.46&&t<63.77&&target){
   const left=a.slice(0,index),right=a.slice(index+target.length);
   c.save();c.font='800 '+size+'px '+serif;
   const leftW=c.measureText(left).width,rightW=c.measureText(right).width;
   const w=size*2.24,h=w*9/16;
   let x=960+(leftW-rightW)*.5+size*.16;
   txt(c,left,x-w/2-9,y,size,{...opts,align:'right'});
   txt(c,right,x+w/2+9,y,size,{...opts,align:'left'});
   const j=pick(Math.floor(t*25),[1537,1543,1548,1553,1557,1560,1563,1566,1569,1572,1575,1578,1581,1584,1588]);
   if('filter' in c)c.filter=j<13?'grayscale(1) contrast(1.14) sepia(.19)':'grayscale(.37) sepia(.08)';
   env.photo(map[signature[j]],x,y-2,w,h,{radius:1.4});c.restore();
 }else txt(c,a,960+(/[。？！]$/.test(a)?size*.24:0),y,size,opts);
 if(t>64.21){
   const arr=Array.from(b);let n=Math.min(arr.length,Math.ceil(arr.length*clamp((t-64.21)/.61)));
   c.save();c.font='800 '+size+'px '+serif;
   const start=960-c.measureText(b).width/2+size*.21;
   txt(c,arr.slice(0,n).join(''),start,605,size,{...opts,align:'left'});c.restore();
 }
}
function render(c,t,env){
 const map=mapping(env.items.length).indices;
 if(t<times[0])intro(c,t,env,map);
 else if(t>=60.48)outro(c,t,env,map);
 else sequence(c,t,env,map);
}
window.FrameletStory={render,mapping,times,stops};
})();
