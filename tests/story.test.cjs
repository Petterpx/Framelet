'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
global.window=global;
require('../src/core.js');
require('../src/story.js');
require('../src/media.js');
const C=FrameletCore,M=FrameletMedia,S=FrameletStory;
test('exactly two movie cadences and a fixed shot grid',()=>{
 assert.deepEqual(Object.keys(C.templates),['story','album']);
 const {story,album}=C.templates;
 assert.equal(story.duration*story.fps,1800);
 assert.equal(album.duration*album.fps,1560);
 assert.equal(S.times.length,53);
 assert.deepEqual(S.stops.map(a=>a.length),[8,9,7,5,5]);
 for(let i=0;i<S.times.length;i++){
   assert.ok(Number.isInteger(Math.round(S.times[i]*25)));
   assert.ok(Math.abs(S.times[i]*25-Math.round(S.times[i]*25))<1e-8);
   if(i)assert.ok(S.times[i]>S.times[i-1]);
 }
});
test('all valid imports reach the film, with a deliberate last sequence',()=>{
 for(let n=1;n<=M.MAX;n++){
   const {indices,tail,body}=S.mapping(n);
   assert.equal(indices.length,52);
   assert.equal(new Set(indices).size,n,'coverage '+n);
   assert.ok(indices.every(x=>Number.isInteger(x)&&x>=0&&x<n));
   assert.equal(indices[24],body-1);
   assert.equal(indices.at(-1),n-1);
   assert.deepEqual([...new Set(indices.slice(40))],Array.from({length:tail},(_,i)=>n-tail+i));
   if(body>1)for(let k=26;k<40;k++)assert.notEqual(indices[k-1],indices[k]);
 }
});
test('text segments, date validation and layout bounds',()=>{
 for(const style of ['demo','original','general']){
  const text=C.copyFor(style);
  for(const [i,a] of S.stops.entries())assert.equal(text.story['q'+(i+1)].split('/').length,a.length);
  assert.equal(text.album.tags.split('/').length,4);
 }
 assert.deepEqual(C.pieces('一/二/三',3),['一','二','三']);
 assert.equal(C.pieces('想要记下的这一年',4).join(''),'想要记下的这一年');
 assert.equal(M.validateDate('2026:02:29 10:00'),'');
 assert.equal(M.validateDate('2024:02:29 10:55:18'),'2024-02-29 10:55');
 assert.equal(M.validateDate('2026-12-30'),'2026-12-30');
 for(const [w,h] of [[1920,1080],[900,1600],[200,9000],[50,50]]){
  for(const x of [0,.29,.5,.81,1]){
   const r=C.sourceRect({x,y:1-x,zoom:1.5},w,h,1600,900);
   assert.ok(r.sx>=0&&r.sy>=0&&r.sx+r.sw<w+1e-6&&r.sy+r.sh<h+1e-6);
  }
 }
});
test('image and video pairing respects directory boundaries and order',()=>{
 const files=['a/1.JPG','b/1.mp4','a/1.MOV','a/2.jpeg','a/.ignore.jpg','a/2.txt'].map(path=>({name:path.split('/').pop(),size:20,webkitRelativePath:path}));
 const out=M.pair(files);
 assert.equal(out.groups.length,3);assert.deepEqual(out.unsupported,['2.txt']);
 assert.equal(out.groups[0].image,files[0]);assert.equal(out.groups[0].video,files[2]);
 assert.equal(out.groups[1].video,files[1]);assert.equal(out.groups[1].image,undefined);
});
test('corrupt project header is rejected before accessing any image decoder',async()=>{
 await assert.rejects(M.unpack(new Blob(['not a project'])),/工程/);
 await assert.rejects(M.unpack(new Blob(['FRAMELET/1\n9999999\n{}'])),/工程/);
 await assert.rejects(M.unpack(new Blob(['FRAMELET/1\n2\n{}'])),/工程/);
});
