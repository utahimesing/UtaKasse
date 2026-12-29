import {chromium} from 'playwright-core';import fs from 'node:fs';import http from 'node:http';import * as TL from './timeline.mjs';
const {states,cams,hls,taps,pops,caps,steps,cards,count,meta}=TL;const html=fs.readFileSync('page.html','utf8').replace('__DATA__',()=>JSON.stringify({states,cams,hls,taps,pops,caps,steps,cards,count,meta}));
const srv=http.createServer((q,r)=>{if(q.url==='/'){r.setHeader('content-type','text/html');return r.end(html)}const f='.'+q.url;if(!/^\/(logo|shots\/\w+)\.png$/.test(q.url)||!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type','image/png');fs.createReadStream(f).pipe(r)});await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${srv.address().port}/`,FPS=30,N=Math.ceil(meta.dur*FPS);const mode=process.argv[2];
const list=mode==='frames'?process.argv.slice(3).map(Number):null;
fs.mkdirSync('frames',{recursive:true});fs.mkdirSync('prev',{recursive:true});
async function work(ts,name){const b=await chromium.launch({channel:'chrome',headless:true});const p=await b.newPage({viewport:{width:1080,height:1920}});p.on('pageerror',e=>console.log('PAGEERR',e.message));await p.goto(url);await p.evaluate(()=>window.ready.then(()=>1));
 for(const x of ts){await p.evaluate(t=>window.seek(t),x.t);await p.screenshot({path:x.f,type:'jpeg',quality:93})}await b.close()}
if(list)await work(list.map((t,i)=>({t,f:`prev/${String(i).padStart(2,'0')}.jpg`})));
else{const W=6,all=Array.from({length:N},(_,i)=>({t:i/FPS,f:`frames/${String(i).padStart(5,'0')}.jpg`}));await Promise.all(Array.from({length:W},(_,w)=>work(all.slice(Math.floor(w*N/W),Math.floor((w+1)*N/W)))))}
console.log('frames',N,'dur',meta.dur.toFixed(2));srv.close();
