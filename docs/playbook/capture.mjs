// 重拍說明書截圖：node docs/playbook/capture.mjs [網址]（預設用打包好的 dist；需要電腦有 Chrome）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { demo, pictures } from './demo.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), dist = path.join(here, '../../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  const f = path.join(dist, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(dist) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  r.setHeader('Content-Type', types[path.extname(f)] ?? 'application/octet-stream'); fs.createReadStream(f).pipe(r);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = process.argv[2] ?? `http://localhost:${server.address().port}/`;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'playbook-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--lang=zh-TW', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = null;
try {
  const port = await new Promise((ok, no) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/127\.0\.0\.1:(\d+)/); if (m) ok(m[1]); }); setTimeout(() => no(new Error('Chrome 沒有啟動')), 15000); });
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const pending = new Map();
  const send = (method, params = {}) => new Promise((ok, no) => { pending.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.no(new Error(m.error.message)); else p.ok(m.result); }
    if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 720, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Taipei' });
  const js = async (code) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description}\n在：${code.slice(0, 200)}`); return r.result.value; };
  const open = async () => { await send('Page.navigate', { url }); await wait(1800); await js(`
    window.seen=(e)=>e.offsetParent!==null||getComputedStyle(e).position==='fixed';
    window.find=(x,exact)=>{const l=[...document.querySelectorAll('button,summary,label,main [style*="cursor: pointer"]')].filter(e=>seen(e)&&!e.closest('[inert]')).filter(e=>{const s=(e.innerText.trim()+'|'+(e.getAttribute('aria-label')??''));return exact?s.split('|').includes(x):s.includes(x)});const top=[...document.querySelectorAll('[role=dialog]')].at(-1);const inTop=top?l.filter(e=>top.contains(e)):l;const r=(inTop.length?inTop:l)[0];if(!r)throw new Error('找不到：'+x);return r;};
    window.fill=(x,v)=>{const l=[...document.querySelectorAll('label')].filter(e=>e.innerText.includes(x)).at(-1);const el=l?.querySelector('input,select')??document.querySelector('input[placeholder*="'+x+'"]');if(!el)throw new Error('找不到欄位：'+x);const P=el.tagName==='SELECT'?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(P.prototype,'value').set.call(el,v);el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));el.dispatchEvent(new Event('focusout',{bubbles:true}));};`); };
  const tap = async (x, exact = false) => { await js(`find(${JSON.stringify(x)},${exact}).click()`); await wait(380); };
  const fill = async (x, v) => { await js(`fill(${JSON.stringify(x)},${JSON.stringify(v)})`); await wait(120); };
  const shot = async (name) => { await js('document.activeElement?.blur()'); await wait(250); const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 82 }); fs.writeFileSync(path.join(here, 'shots', `${name}.webp`), Buffer.from(data, 'base64')); console.log(name); };
  const calm = () => wait(3300); // 等提示訊息消失
  const nav = (x) => js(`[...document.querySelectorAll('.app-nav button')].find(b=>b.innerText.includes(${JSON.stringify(x)})).click()`).then(() => wait(700));

  await open();
  const img = {};
  for (const [k, src] of Object.entries(pictures)) img[k] = await js(`const i=new Image();i.src=${JSON.stringify(src)};await i.decode();const c=document.createElement('canvas');c.width=c.height=480;c.getContext('2d').drawImage(i,0,0,480,480);return c.toDataURL('image/jpeg',.9)`);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());
  await tap('設定', true); await tap('備份與還原');
  await js(`const i=document.querySelector('input[type=file]');const d=new DataTransfer();d.items.add(new File([${JSON.stringify(JSON.stringify(demo(img, today)))}],'demo.json',{type:'application/json'}));i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}));`);
  await wait(1500); if (!(await js(`return document.body.innerText.includes('還原成功')`))) throw new Error('示範資料沒有還原成功：' + await js('return document.querySelector("main").innerText'));
  await open();

  await shot('home');
  await tap('設定', true); await shot('settings');
  await tap('場次'); await tap('新增場次'); await fill('場次名稱', 'CWT72'); await shot('event'); await tap('關閉', true); await tap('返回', true);
  await tap('付款方式'); await shot('payment'); await tap('返回', true);
  await tap('活動'); await shot('activity'); await js(`[...document.querySelectorAll('main button')].filter(b=>b.innerText.trim()==='編輯')[0].click()`); await wait(500); await shot('activity-edit'); await tap('關閉', true); await tap('返回', true);
  await tap('備份與還原'); await shot('backup');
  await nav('庫存'); await shot('stock'); await tap('新增商品'); await fill('商品名稱', '明信片組'); await fill('售價', '150'); await fill('在庫數量', '15'); await shot('product'); await tap('關閉', true);
  await nav('訂單'); await shot('orders'); await tap('新增預購'); await fill('買家暱稱', '小雨'); await fill('末五碼', '67890'); await tap('月光海報'); await shot('preorder'); await tap('關閉', true);
  // 現金結帳：立牌＋貼紙包 = 450，收 1000
  await nav('收銀'); await tap('壓克力立牌'); await tap('貼紙包'); await shot('cart'); await tap('結帳 2 件'); await tap('500', true); await shot('checkout'); await tap('完成結帳'); await wait(900); await calm();
  // LINE Pay：海報任選 2 張 400
  await tap('星空海報'); await tap('月光海報'); await tap('結帳 2 件'); await tap('LINE Pay', true); await shot('linepay'); await tap('完成結帳'); await wait(900); await calm();
  // 套組 700 → 送明信片
  await tap('應援套組'); await js(`[...document.querySelectorAll('[role=dialog] button')].find(b=>b.innerText.includes('月光海報')).click()`); await wait(300); await shot('bundle'); await tap('加入購物車'); await tap('結帳 1 件'); await tap('剛好', true); await tap('完成結帳'); await wait(900); await calm(); await shot('gift'); await tap('已送');
  // 取件：阿哲尾款 300
  await nav('訂單'); await tap('阿哲'); await tap('500', true); await shot('pickup'); await tap('收款並取件'); await wait(900); await calm();
  await tap('電商', true); await tap('登記電商訂單'); await tap('月光海報'); await shot('online'); await tap('登記並扣庫存'); await wait(900); await calm();
  await nav('報表'); await fill('零用金', '1000'); await calm(); await shot('report');
  await tap('交易明細'); await js(`find('交易明細').scrollIntoView({block:'start'})`); await wait(300); await shot('details');
  await js(`[...document.querySelectorAll('main button')].filter(b=>b.innerText.trim()==='作廢').at(-1).click()`); await wait(500); await js(`find('確定作廢').scrollIntoView({block:'end'})`); await shot('void');
  console.log('報表文字：', await js(`return document.querySelector('main').innerText.replace(/\\n/g,' / ').slice(0,700)`));
  await js(`document.querySelector('main').scrollTop=0`);
  await send('Browser.close').catch(() => {});
} catch (e) { failed = e; }
chrome.kill(); server.close(); await wait(800); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
if (failed) { console.error(failed); process.exit(1); }
process.exit(0);
