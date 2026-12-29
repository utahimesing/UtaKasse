import {tap,type,ring,warn,idea,list,quiz,mock,app,full,quiet} from '../cues.mjs';
// 登入 Google 沒辦法在示範環境真的做，所以登入是模擬畫面；備份成功的文字照 App 實際的字
const okText=t=>`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('備份到 Google Drive'));let e=document.getElementById('fakeok');if(!e){e=document.createElement('div');e.id='fakeok';e.style.cssText='margin-top:12px;padding:12px 14px;border-radius:12px;background:#F0F4F2;color:#174A41;font-weight:700;font-size:15px';b.parentElement.after(e)}e.textContent='${t}'})()`;
export default {file:'11_備份換手機',badge:'11',mock:true,title:['備份、換手機','帳不會不見'],who:'對象：每一位姬帳使用者',end:['備份好了','手機掉了也不怕！'],next:['課後練習：現在就備份一次','全部教學：齒輪 →「操作說明」'],
lines:[
{part:'',say:'萬一手機掉了，|整場的帳是不是也跟著不見？'},
{say:'花一分鐘備份，|就不用怕了。',cap:'花 *1 分鐘*備份|就不用怕'},
{part:'先懂一個觀念',say:'機帳就像一本紙本的帳本，只在你這支手機裡，|備份，就是影印一份，放在別的地方。',cap:'帳本只在*這支手機*裡|備份＝*影印一份*放別處',do:[idea(0,'copy','備份','影印一份',{sub:'帳只存在你這支手機裡'})]},
{part:'我做你看｜存到雲端',say:'點右上角齒輪，|選備份與還原，再按備份到 Google Drive。',cap:'點右上角*齒輪*|備份與還原 → *備份到 Google Drive*',do:[tap(0.1,'=設定'),tap(1,'備份與還原'),ring(1.6,'備份到 Google Drive','按這顆',{side:'b'})]},
{say:'登入你的 Google 帳號，|看到備份成功，才算真的完成。',cap:'登入*你的 Google 帳號*|看到*備份成功*才算完成',do:[mock(0,'login'),ring(0.5,'你的 Google 帳號','選自己的帳號'),app(0.95),quiet(1,p=>p.evaluate(okText('備份成功！資料已存到 Google Drive'))),ring(1.4,'備份成功','完成了',{side:'b'})]},
{say:'要注意，雲端只會留最新的一份，|想要每一場分開留，就用備份檔。',cap:'雲端只留*最新的一份*|每一場分開留，用*備份檔*',do:[warn(0.3,'備份到 Google Drive','⚠ 每次都會蓋掉上一次',{side:'b'})]},
{say:'按匯出備份檔，沒有網路也可以做，|但是裡面有買家資料，不要傳到公開的地方。',cap:'*匯出備份檔*，沒網路也可以|裡面有*買家資料*，不要公開',do:[tap(0.2,'匯出備份檔'),warn(1.2,'匯出備份檔','⚠ 自己保管好')]},
{part:'一起做｜換手機',say:'接下來換手機，我們一起記順序，|舊手機先備份，新手機再還原。',cap:'換手機，記住*順序*|舊手機*先備份*，新手機*再還原*',do:[mock(0,'move'),ring(1,'#oldp','先做這邊',{side:'b'}),ring(1.55,'#newp','再做這邊',{side:'b'})]},
{say:'新手機登入同一個帳號，按從 Google Drive 還原，|還原好了，再按重新載入。',cap:'同一個帳號，*從 Google Drive 還原*|好了再按*重新載入*',do:[ring(0,'#cloud','要同一個帳號',{side:'t'}),app(0.45),ring(0.6,'從 Google Drive 還原','新手機按這顆',{side:'b'})]},
{say:'千萬不要在新手機先按備份，|空的資料會把舊的蓋掉。',cap:'新手機*不要先按備份*|空的會把舊的*蓋掉*',do:[warn(0.2,'備份到 Google Drive','⚠ 新手機不要先按這顆',{side:'b'})]},
{part:'換你試試',say:'換你想想看，要是還原錯檔案了，|該怎麼辦呢？',cap:'還原*錯檔案*了|怎麼辦？',do:[quiz(0.3,'還原錯檔案了<br>怎麼辦？','按「復原」')]},
{say:'同一頁最下面，會自動保留還原前的資料，|按復原就回來了。',cap:'最下面有*自動保留*的資料|按*復原*就回來了',do:[ring(0.3,'還原前自動保留的資料','自動留的',{side:'b'}),ring(1.2,'=復原','按這顆')]},
{part:'重點整理',say:'記住三件事，|出攤前備份一次，|收攤後再一次，|換手機先備份舊的。',cap:'記住 *3 件事*|出攤前備份|收攤後再備份|換手機先備份舊的',do:[list(0,'記住 3 件事',['出攤前備份','收攤後再備份','換手機先備份舊的'])]},
{say:'現在就打開機帳，|去備份一次吧。',pause:.6},
]};
