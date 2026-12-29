// 把分集檔的旁白匯出成錄音清單。文字有改才會重錄（檔名帶文字的指紋）
import fs from 'node:fs';import crypto from 'node:crypto';import {loadEp,writeJ,VOICE} from './common.mjs';
export const hash=t=>crypto.createHash('md5').update(t).digest('hex').slice(0,6);
export const EPS=fs.readdirSync(new URL('./episodes',import.meta.url)).filter(f=>/^\d+\.mjs$/.test(f)).map(f=>f.slice(0,2));
export async function exportVoice(nos=EPS){const o=[];for(const n of nos)for(const l of(await loadEp(n)).lines)o.push({id:`${l.id}_${hash(l.text)}`,text:l.text});writeJ(VOICE+'/影片旁白.json',o);return o}
if(process.argv[1]?.endsWith('script-to-voice.mjs')){const o=await exportVoice(process.argv.slice(2).length?process.argv.slice(2):EPS);console.log(o.length,'句',o.reduce((a,l)=>a+l.text.length,0),'字')}
