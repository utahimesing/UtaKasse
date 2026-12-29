import {chromium} from 'playwright-core';import fs from 'node:fs';import {demo,pictures} from './demo.mjs';
const URL_='https://utakasse.netlify.app/';
const b=await chromium.launch({channel:'chrome',headless:true});
const c=await b.newContext({viewport:{width:390,height:780},deviceScaleFactor:4,isMobile:true,hasTouch:true,locale:'zh-TW',timezoneId:'Asia/Taipei'});
const p=await c.newPage();p.on('dialog',d=>d.accept());
const img={};for(const[k,s]of Object.entries(pictures))img[k]=await p.evaluate(async s=>{const i=new Image();i.src=s;await i.decode();const v=document.createElement('canvas');v.width=v.height=640;v.getContext('2d').drawImage(i,0,0,640,640);return v.toDataURL('image/jpeg',.92)},s);
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}).format(new Date());
const d=demo(img,today);d.preOrders=[];fs.writeFileSync('demo_backup.json',JSON.stringify(d)); // 這支只教結帳，不放預購，庫存才會是 5→4→3
await p.goto(URL_,{waitUntil:'networkidle'});
const gear=()=>p.getByRole('button',{name:'設定',exact:true});const btn=(t,o={})=>p.getByRole('button',{name:t,...o});
await gear().click();const ver=await p.locator('main').innerText();console.log('版本',(ver.match(/v\d+\.\d+\.\d+/)||[])[0]);
await p.getByText('備份與還原').first().click();await p.locator('input[type=file]').first().setInputFiles('demo_backup.json');
await p.getByText('還原成功').first().waitFor();await p.goto(URL_,{waitUntil:'networkidle'});await p.waitForTimeout(900);
const st={};const box=async l=>{const r=await l.first().boundingBox();return r&&[r.x,r.y,r.width,r.height].map(v=>Math.round(v*10)/10)};
async function shot(id,t={}){await p.screenshot({path:`shots/${id}.png`});st[id]={};for(const[k,l]of Object.entries(t))if(await l.count())st[id][k]=await box(l);console.log(id,JSON.stringify(st[id]))}
const card=t=>p.locator('main button').filter({hasText:t});
const base=()=>({event:p.locator('header button, .app button').filter({hasText:'姬帳示範場'}),gear:gear(),std:card('壓克力立牌'),stk:card('貼紙包'),star:card('星空海報'),left:card('壓克力立牌').getByText(/剩 \d/),go:p.locator('button').filter({hasText:/^結帳 \d+ 件/})});
const dlg=p.getByRole('dialog');
const pay=()=>({due:dlg.getByText('應收',{exact:true}).locator('..'),cash:dlg.getByRole('button',{name:'現金'}),line:dlg.getByRole('button',{name:'LINE Pay'}),b500:dlg.getByRole('button',{name:'500',exact:true}),b1000:dlg.getByRole('button',{name:/^1,?000$/}),change:dlg.getByText('找零').locator('..'),hint:dlg.getByText('確認收到款項後'),pay:dlg.locator('button').last(),items:dlg.getByText('壓克力立牌').locator('../..')});
await shot('home',base());
await card('壓克力立牌').click();await p.waitForTimeout(250);await shot('add1',base());
await card('貼紙包').click();await p.waitForTimeout(250);await shot('add2',base());
await base().go.click();await p.waitForTimeout(500);await shot('pay0',pay());
await dlg.getByRole('button',{name:'500',exact:true}).click();await p.waitForTimeout(250);await shot('pay500',pay());
async function done(id,t){await dlg.locator('button').filter({hasText:t}).click();await p.waitForTimeout(120);await shot(id+'_ok',{});const toast=p.getByText(/結帳完成/);await toast.first().waitFor();await p.waitForTimeout(500);await shot(id+'_toast',{...base(),toast});await p.waitForTimeout(3600);await shot(id+'_after',base())}
await done('c1','完成結帳');
await card('壓克力立牌').click();await p.waitForTimeout(250);await shot('l1',base());
await base().go.click();await p.waitForTimeout(500);await shot('l2',pay());
await dlg.getByRole('button',{name:'LINE Pay'}).click();await p.waitForTimeout(250);await shot('l3',pay());
await done('c2','已收到');
await card('星空海報').click();await p.waitForTimeout(250);await shot('y1',base());
await base().go.click();await p.waitForTimeout(500);await shot('y2',pay());
await dlg.getByRole('button',{name:/^1,?000$/}).click();await p.waitForTimeout(250);await shot('y3',pay());
await dlg.locator('button').filter({hasText:'完成結帳'}).click();await p.getByText(/結帳完成/).first().waitFor();await p.waitForTimeout(250);await shot('c3_toast',base());await p.waitForTimeout(3600);await shot('c3_after',base());
await gear().click();await p.waitForTimeout(500);await shot('set',{guide:p.locator('main button, main a').filter({hasText:'操作說明'})});
fs.writeFileSync('states.json',JSON.stringify(st,null,1));await b.close();
