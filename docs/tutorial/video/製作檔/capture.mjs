// 照分集檔操作正式站（全新瀏覽器＋虛構資料）和模擬畫面，每一步拍照並記下按鈕位置
import fs from 'node:fs';import {pathToFileURL} from 'node:url';import {chromium,loadEp,dirOf,writeJ,APP,HERE} from './common.mjs';import {demo,pictures} from './demo.mjs';
export async function capture(no){const ep=await loadEp(no),D=dirOf(ep.no);for(const f of fs.readdirSync(D+'/shots'))fs.unlinkSync(`${D}/shots/${f}`);
const b=await chromium.launch({channel:'chrome',headless:true});try{
const c=await b.newContext({viewport:{width:390,height:780},deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'zh-TW',timezoneId:'Asia/Taipei',acceptDownloads:true});
const A=await c.newPage(),M=await c.newPage();A.setDefaultTimeout(7000);M.setDefaultTimeout(7000);let p=A;A.on('dialog',d=>d.accept());
const img={};for(const[k,s]of Object.entries(pictures))img[k]=await A.evaluate(async s=>{const i=new Image();i.src=s;await i.decode();const v=document.createElement('canvas');v.width=v.height=640;v.getContext('2d').drawImage(i,0,0,640,640);return v.toDataURL('image/jpeg',.92)},s);
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}).format(new Date());const data=demo(img,today);ep.data?.(data);
const wait=ms=>p.waitForTimeout(ms);
await A.goto(APP,{waitUntil:'networkidle'});await A.getByRole('button',{name:'設定',exact:true}).click();await A.getByText('備份與還原').first().click();
await A.locator('input[type=file]').first().setInputFiles({name:'demo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
await A.getByText('還原成功').first().waitFor();await A.goto(APP,{waitUntil:'networkidle'});await A.waitForTimeout(700);
await M.goto(pathToFileURL(HERE+'/mock.html').href);
// 找東西：'文字'＝最上層視窗裡含這個字的按鈕或欄位；'=文字'＝完全一樣；'#css'＝CSS；{t,up,n}＝往外 up 層、第 n 個
async function find(to,ring){const o=typeof to==='string'?{t:to}:to;const h=await p.evaluateHandle(({o,ring})=>{const seen=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
 let root=[...document.querySelectorAll('[role=dialog]')].filter(seen).at(-1)??document;if(o.page)root=document;let L;
 if(o.t[0]==='#')L=[...root.querySelectorAll(/^#(select|\.|\[)/.test(o.t)?o.t.slice(1):o.t)].filter(seen);else{const ex=o.t[0]==='=',x=ex?o.t.slice(1):o.t;const ok=e=>{const s=[(e.innerText??'').trim(),e.getAttribute('aria-label')??'',e.placeholder??''];return s.some(q=>ex?q===x:q.includes(x))};
  const hit=(sel,rt)=>[...rt.querySelectorAll(sel)].filter(e=>seen(e)&&!e.closest('[inert]')&&ok(e));const small=rt=>hit('*',rt).filter(e=>![...e.children].some(ok));
  const click='button,summary,label,a,input,select,[data-go]';L=ring?small(root):hit(click,root);if(!L.length)L=ring?small(document):hit(click,document);if(!L.length)L=small(root)}
 let e=L.at(o.n??0);if(!e)return null;for(let i=0;i<(o.up??0);i++)e=e.parentElement;return e},{o,ring});const e=h.asElement();if(!e)throw new Error(`${ep.no} 找不到「${o.t}」`);return e}
async function field(to){const x=typeof to==='string'?to:to.t;const h0=await p.evaluateHandle(x=>{const vis=e=>e.getBoundingClientRect().width>0;const root=[...document.querySelectorAll('[role=dialog]')].filter(vis).at(-1)??document;const hit=[...root.querySelectorAll('label')].filter(e=>vis(e)&&e.innerText.includes(x)).map(l=>l.querySelector('input:not([type=checkbox]):not([type=radio]),select,textarea')).filter(Boolean);return hit[0]??[...root.querySelectorAll('input,textarea')].find(e=>vis(e)&&((e.placeholder??'').includes(x)||(e.getAttribute('aria-label')??'').includes(x)))??null},x);const e0=h0.asElement();if(e0)return e0;const e=await find(to);const h=await e.evaluateHandle(e=>e.matches('input,select,textarea')?e:(e.querySelector('input,select,textarea')??e.parentElement.querySelector('input,select,textarea')));return h.asElement()??e}
let n=0,cur;const shot=async()=>{cur='s'+String(++n).padStart(3,'0');await p.screenshot({path:`${D}/shots/${cur}.jpg`,type:'jpeg',quality:92});return cur};
const box=async e=>{const r=await e.boundingBox();const x=Math.max(0,r.x),y=Math.max(0,r.y);return[x,y,Math.min(390,r.x+r.width)-x,Math.min(780,r.y+r.height)-y].map(v=>Math.round(v*10)/10)};
const scroll=async(e,side)=>e.evaluate((e,side)=>{const f=()=>{const r=e.getBoundingClientRect();return r.top};const a=f();let s=e.parentElement;while(s&&!(s.scrollHeight>s.clientHeight+4&&/auto|scroll/.test(getComputedStyle(s).overflowY)))s=s.parentElement;if(!s)return 0;const R=s.getBoundingClientRect(),r=e.getBoundingClientRect();if(r.top>=R.top+4&&r.bottom<=R.bottom-4&&!side)return 0;s.scrollTop+=r.top-R.top-(R.height-r.height)*(side==='top'?.05:.45);return Math.abs(f()-a)},side);
async function doStep(s){if(typeof s==='function')return s(p,wait);if(s.k==='tap'){const e=await find(s.to);await scroll(e);if(s.long){const r=await e.boundingBox();await p.evaluate(({x,y})=>{const t=document.elementFromPoint(x,y).closest('button');t.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:1}));window.__t=t},{x:r.x+20,y:r.y+15});await wait(750);await p.evaluate(()=>window.__t.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1})))}else await e.click();await wait(s.wait??380)}
 else if(s.k==='type'){const e=await field(s.to);if(await e.evaluate(e=>e.tagName==='SELECT'))await e.selectOption({label:s.v}).catch(()=>e.selectOption(s.v));else await e.fill(s.v);await wait(150)}else throw new Error('quiet 不支援 '+s.k)}
const blur=()=>p.evaluate(()=>document.activeElement?.blur());
for(const s of ep.before??[])await doStep(s);if(ep.before?.length)await wait(3600);await blur();
if(ep.startMock){p=M;await M.bringToFront();await M.evaluate(v=>window.view(v),ep.startMock);await wait(200)}else await A.bringToFront();
const rec=[],first=await shot();const toast=()=>p.evaluate(()=>[...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].some(e=>getComputedStyle(e).position==='fixed'&&e.innerText.trim()||e.closest('[style*="fixed"]')?.innerText?.trim()&&!e.closest('[role=dialog]')));
for(const l of ep.lines)for(const q of l.do){const r={line:l.id,...q,steps:undefined,pre:null,post:[]};
 try{if(!q.done&&q.k!=='mock'&&await toast()){for(let i=0;i<14&&await toast();i++)await wait(300);r.pre=await shot()}
  if(q.k==='tap'||q.k==='type'||q.k==='ring'){const e=q.k==='type'?await field(q.to):await find(q.to,q.k==='ring');if(await scroll(e,q.scroll)){await wait(250);r.pre=await shot()}
  r.box=await box(e);if(q.and){const z=await box(await find(q.and,true)),a=r.box,x=Math.min(a[0],z[0]),y=Math.min(a[1],z[1]);r.box=[x,y,Math.max(a[0]+a[2],z[0]+z[2])-x,Math.max(a[1]+a[3],z[1]+z[3])-y]}
  if(q.k==='tap'){if(q.fake){await p.evaluate(q.fake);await wait(300);r.post.push(['s',await shot()])}else if(q.done){await e.click();await wait(120);r.post.push(['s',await shot()]);await wait(900);r.post.push(['toast',await shot()]);await wait(3300);await blur();r.post.push(['calm',await shot()])}
   else{await doStep(q);await blur();r.post.push(['s',await shot()]);if(q.calm){await wait(3300);r.post.push(['calm',await shot()])}}}
  if(q.k==='type'){const isSel=await e.evaluate(e=>e.tagName==='SELECT'||e.type==='date');if(isSel){await doStep(q);await blur();r.post.push(['s',await shot()])}else{const ch=[...q.v],k=Math.min(4,ch.length);for(let i=1;i<=k;i++){await e.fill(ch.slice(0,Math.ceil(ch.length*i/k)).join(''));await wait(60);if(i===k){await blur();await wait(120)}r.post.push(['s',await shot()])}}}}
 else if(q.k==='mock'){p=M;await M.bringToFront();await M.evaluate(v=>window.view(v),q.view);await wait(250);r.post.push(['s',await shot()])}
 else if(q.k==='app'){p=A;await A.bringToFront();await wait(200);for(let i=0;i<14&&await toast();i++)await wait(300);r.post.push(['s',await shot()])}
 else if(q.k==='quiet'){for(const s of q.steps)await doStep(s);await wait(q.calm??3400);await blur();r.post.push(['s',await shot()])}
 }catch(e){await p.screenshot({path:`${D}/error.jpg`,type:'jpeg'}).catch(()=>{});throw new Error(`${ep.no} ${l.id}「${l.text.slice(0,16)}」${q.k} ${JSON.stringify(q.to??'')}：${e.message.split('\n')[0]}`)}
 rec.push(r)}
writeJ(D+'/cues.json',{first,rec});return`${ep.no} 拍好 ${n} 張`}finally{await b.close()}}
