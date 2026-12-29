// 產生單一檔案的說明書：node docs/playbook/build.mjs → docs/playbook/site/index.html
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import strings from '../../src/i18n/strings.js';
import { parts, quick, checklist } from './content.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..');
const read = (f) => fs.readFileSync(path.join(here, f));
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const image = (n) => `data:image/webp;base64,${read(`shots/${n}.webp`).toString('base64')}`;
const logo = `data:image/png;base64,${fs.readFileSync(path.join(root, 'public/icon-192.png')).toString('base64')}`;
const all = parts.flatMap((p) => p.sections);

// 「」裡的字要在 App 裡找得到（手機系統的字、舊版名稱、例子除外）
const outside = ['加入主畫面', '更多', '加入', '加到主畫面', '安裝應用程式', '安裝', '後台', 'CSV UTF-8（逗號分隔）', '滿 850 送', '海報任選 2 張', '海報 1 張＋寫真書 1 本', '500', '完成結帳　找 NT$50', '範例場次'];
const inApp = Object.values(strings).join('\n');
const unknown = [...new Set([...JSON.stringify([parts, checklist]).matchAll(/「([^」]+)」/g)].map((m) => m[1]))].filter((x) => !outside.includes(x) && !inApp.includes(x));
if (unknown.length) throw new Error(`App 裡找不到這些字：${unknown.join('、')}`);
const ids = new Set([...all.map((s) => s.id), 'checklist']);
const broken = [...JSON.stringify(parts).matchAll(/href=\\"#([^\\]+)\\"/g)].map((m) => m[1]).concat(quick.map((q) => q[1])).filter((x) => !ids.has(x));
if (broken.length) throw new Error(`連結壞掉：${broken.join('、')}`);

const toc = parts.map((p) => `<p>${p.title}</p>${p.sections.map((s) => `<a href="#${s.id}">${s.nav}</a>`).join('')}`).join('') + '<p>帶著走</p><a href="#checklist">出攤前確認清單</a>';
const section = (s) => `<section id="${s.id}"${s.shots ? '' : ' class="plain"'}><h2>${s.title}</h2><div class="cols"><div class="text">${s.body}</div>${s.shots ? `<div class="shots">${s.shots.map(([n, cap]) => `<figure><button type="button" aria-label="放大：${cap}"><img src="${image(n)}" alt="${cap}" width="375" height="720"></button><figcaption>${cap}</figcaption></figure>`).join('')}</div>` : ''}</div></section>`;
const main = parts.map((p) => `<header class="part"><h1>${p.title}</h1>${p.intro ? `<p>${p.intro}</p>` : ''}</header>${p.sections.map(section).join('')}`).join('').replace(/\{\{([\w-]+)\}\}/g, (_, n) => image(n));

const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>姬帳 UtaKasse 操作說明</title>
<meta name="description" content="同人攤位收銀 App 姬帳的操作說明：建場次、收預購、結帳、作廢、收攤對帳、備份。">
<meta name="theme-color" content="#174A41">
<link rel="icon" href="${logo}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>${read('style.css')}</style>
</head>
<body>
<nav class="side" aria-label="目錄"><a class="brand" href="#top"><img src="${logo}" alt="" width="40" height="40"><span><b>姬帳 UtaKasse</b>操作說明 v${version}</span></a><div class="toc">${toc}</div></nav>
<details class="bar"><summary><img src="${logo}" alt="" width="32" height="32"><b>姬帳 操作說明</b><span>目錄</span></summary><div class="toc">${toc}</div></details>
<main id="top">
<div class="hero"><h1>下週就是場次了，準備好了嗎？</h1><p>第一次用就照順序往下看。只想找一件事，從這裡點：</p><div class="quick">${quick.map(([x, id]) => `<a href="#${id}">${x}</a>`).join('')}</div><a class="open" href="https://utakasse.netlify.app">打開姬帳</a></div>
${main}
<section id="checklist" class="plain"><h2>出攤前確認清單 (•̀ω•́)⸝</h2><div class="checks">${checklist.map((x) => `<label><input type="checkbox">${x}</label>`).join('')}</div></section>
<footer><p>說明書對應姬帳 v${version}。App 裡的版本寫在設定頁最下面。截圖裡的買家、商品、價格都是虛構的。</p><p>看完還是卡住，直接用 <a href="https://line.me/R/ti/p/@848nhrpd">LINE 問歌姬</a>。覺得好用，可以 <a href="https://ko-fi.com/utahime_dev">請歌姬喝杯咖啡</a>。</p></footer>
</main>
<dialog id="zoom" aria-label="放大的截圖"><button type="button">關閉</button><img alt=""></dialog>
<script>
const bar = document.querySelector('.bar'), zoom = document.getElementById('zoom');
bar.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => { bar.open = false; }));
document.querySelectorAll('.shots button').forEach((b) => b.addEventListener('click', () => { const i = b.querySelector('img'), z = zoom.querySelector('img'); z.src = i.src; z.alt = i.alt; zoom.showModal(); }));
zoom.addEventListener('click', () => zoom.close());
const links = [...document.querySelectorAll('.side .toc a')];
const seen = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.toggleAttribute('aria-current', a.hash === '#' + e.target.id)); }), { rootMargin: '-20% 0px -70% 0px' });
document.querySelectorAll('.hero, section[id]').forEach((s) => seen.observe(s));
</script>
</body>
</html>`;
fs.mkdirSync(path.join(here, 'site'), { recursive: true });
fs.writeFileSync(path.join(here, 'site/index.html'), html);
console.log(`完成：site/index.html ${(html.length / 1e6).toFixed(2)} MB，${all.length} 節`);
