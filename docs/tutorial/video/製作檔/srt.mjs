// 輸出字幕檔：node srt.mjs 05
import fs from 'node:fs';import path from 'node:path';import {OUT} from './common.mjs';import {timeline} from './timeline.mjs';
const st=t=>{const m=Math.max(0,Math.round(t*1000)),p=(n,l=2)=>String(n).padStart(l,'0');return `${p(Math.floor(m/36e5))}:${p(Math.floor(m/6e4)%60)}:${p(Math.floor(m/1e3)%60)},${p(m%1000,3)}`};
export async function srt(no){const T=await timeline(no),S=path.join(OUT,'剪輯素材',T.ep.file),c=T.caps.filter(c=>c.a<T.meta.endAt);fs.mkdirSync(S,{recursive:true});fs.writeFileSync(S+'/字幕.srt','\ufeff'+c.map((x,i)=>`${i+1}\n${st(x.a)} --> ${st(Math.min(x.b,T.meta.endAt,c[i+1]?.a??1e9))}\n${x.show.replace(/\*/g,'')}\n`).join('\n'))}
if(process.argv[1]?.endsWith('srt.mjs'))for(const n of process.argv.slice(2))await srt(n);
