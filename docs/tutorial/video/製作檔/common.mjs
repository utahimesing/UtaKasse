// 共用設定。大檔案（截圖、錄音、影格）都放在專案外的 WORK 資料夾，不會進 GitHub
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';import {fileURLToPath,pathToFileURL} from 'node:url';
export const HERE=path.dirname(fileURLToPath(import.meta.url));
export const WORK=process.env.UTAKASSE_VIDEO||'C:/Users/User/utakasse-video';
export const VOICE='C:/Users/User/voice';
export const OUT=path.join(HERE,'..');
export const APP='https://utakasse.netlify.app/',VERSION='v2.0.1';
export const TEMPO=1.12; // 旁白整體快慢：1＝原速，1.1＝快一成
export const REF='T3_節奏'; // 用音源庫的哪一段聲音
const req=createRequire(WORK+'/x.js');
export const chromium=req('playwright-core').chromium,FF=req('ffmpeg-static');
export const dirOf=n=>{const d=`${WORK}/${n}`;for(const x of ['shots','audio','frames','prev'])fs.mkdirSync(`${d}/${x}`,{recursive:true});return d};
export const readJ=f=>JSON.parse(fs.readFileSync(f,'utf8')),writeJ=(f,o)=>fs.writeFileSync(f,JSON.stringify(o,null,1));
export async function loadEp(n){n=String(n).padStart(2,'0');const e0=(await import(pathToFileURL(path.join(HERE,'episodes',n+'.mjs')))).default;const e={...e0,no:n};
 let part='';e.lines=e.lines.map((l,i)=>{part=l.part??part;const say=l.say.split('|'),cap=(l.cap??l.say.replace(/[，。]/g,'').replace(/機帳/g,'姬帳')).split('|');if(say.length!==cap.length)throw new Error(`${n} 第 ${i+1} 句：旁白 ${say.length} 段、字幕 ${cap.length} 段，| 的數量要一樣`);
  return{id:`${n}_${String(i+1).padStart(2,'0')}`,part,pause:l.pause??.3,do:l.do??[],seg:say.map((s,k)=>({say:s,cap:cap[k]})),text:say.join('')}});return e}
