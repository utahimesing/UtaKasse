// 從每句的幾次錄音挑最好的，修頭尾、調音量，算出每一段字幕的時間 → audio/*.wav、tl.json
import fs from 'node:fs';import {execFileSync} from 'node:child_process';import {FF,VOICE,TEMPO,REF,loadEp,dirOf,readJ,writeJ} from './common.mjs';import {hash} from './script-to-voice.mjs';
// 想指定某一句用第幾次錄音，寫在這裡，例如 {'05_03':2}
export const FORCE=fs.existsSync(new URL('./指定錄音.json',import.meta.url))?readJ(new URL('./指定錄音.json',import.meta.url)):{};
export async function voice(no,{estimate}={}){const ep=await loadEp(no),D=dirOf(ep.no);const score=estimate?[]:readJ(VOICE+'/out/影片/score.json').filter(o=>o.ref===REF);const tl={},report=[];
const len=s=>[...s.replace(/[，。？\s]/g,'').replace(/LinePay/g,'拉引佩').replace(/Android/g,'安卓一的').replace(/iPhone/g,'愛鳳機').replace(/Safari/g,'沙發里').replace(/Excel/g,'一個賽').replace(/GoogleDrive/g,'股溝抓夫').replace(/Google/g,'股溝').replace(/Chrome/g,'克弄').replace(/CSV/g,'西斯威')].length;
for(const l of ep.lines){const tot=l.seg.reduce((a,s)=>a+len(s.say),0);
 if(estimate){let a=0;tl[l.id]={dur:tot/4.2,seg:l.seg.map(s=>{const x=a;a+=len(s.say)/4.2;return x})};continue}
 const key=`${l.id}_${hash(l.text)}`,c=score.filter(o=>o.id===key);if(!c.length)throw new Error('還沒有錄音：'+l.id+' '+l.text);
 const cost=o=>o.err*2-o.sim*2+Math.abs(o.rate-3.7)*.35;c.sort((a,b)=>cost(a)-cost(b));const b=c.find(o=>o.seed==FORCE[l.id])??c[0];report.push({...b,id:l.id,key,takes:c.length,want:l.text});
 const raw=execFileSync(FF,['-v','error','-i',VOICE+'/'+b.file,'-af','silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.1,areverse,atempo='+TEMPO+',highpass=f=70,aresample=48000','-ac','1','-f','s16le','-'],{maxBuffer:1e9});
 const x=new Int16Array(raw.buffer,raw.byteOffset,raw.length>>1);const F=480,P=[];for(let i=0;i+F<x.length;i+=F){let s=0;for(let j=0;j<F;j++)s+=(x[i+j]/32768)**2;P.push(s/F)}
 const loud=[...P].sort((a,b)=>b-a).slice(0,Math.ceil(P.length*.5));let g=.105/Math.sqrt(loud.reduce((a,v)=>a+v,0)/loud.length);let pk=0;for(const v of x)pk=Math.max(pk,Math.abs(v));g=Math.min(g,.89*32768/pk);
 const out=Buffer.alloc(44+x.length*2);out.write('RIFF',0);out.writeUInt32LE(36+x.length*2,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(48000,24);out.writeUInt32LE(96000,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(x.length*2,40);
 const fi=240,fo=960;for(let i=0;i<x.length;i++)out.writeInt16LE(Math.round(x[i]*g*Math.min(1,i/fi,(x.length-i)/fo)),44+i*2);fs.writeFileSync(`${D}/audio/${l.id}.wav`,out);
 // 找停頓，對到每一段的開頭
 const mx=Math.max(...P),lv=P.map(v=>10*Math.log10(v/mx+1e-9)),gaps=[];for(let i=0;i<lv.length;){if(lv[i]<-26){let j=i;while(j<lv.length&&lv[j]<-26)j++;if(j-i>=4)gaps.push([i/100,j/100]);i=j}else i++}
 const dur=x.length/48000;let a=0,last=0;const seg=l.seg.map((s,i)=>{const w=a/tot*dur;a+=len(s.say);if(!i)return 0;const n=gaps.filter(q=>q[1]>last+.25&&Math.abs(q[1]-w)<Math.max(.8,dur*.14)).sort((p,q)=>(Math.abs(p[1]-w)-3*(p[1]-p[0]))-(Math.abs(q[1]-w)-3*(q[1]-q[0])))[0];last=n?n[1]:Math.max(w,last+.3);return+last.toFixed(2)});tl[l.id]={dur,seg}}
writeJ(D+'/tl.json',tl);if(!estimate)writeJ(D+'/voice.json',report);return report}
