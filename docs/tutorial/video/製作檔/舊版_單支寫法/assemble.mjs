// 用挑好的錄音排出時間軸：tl.json
import fs from 'node:fs';import {execFileSync} from 'node:child_process';import {lines} from './lines.mjs';
const FF='./node_modules/ffmpeg-static/ffmpeg.exe',TEMPO=+(process.env.TEMPO||1.1);const pick=JSON.parse(fs.readFileSync('pick.json'));
fs.mkdirSync('audio',{recursive:true});let t=.35;const out=[];
for(const l of lines){const o=`audio/${l.id}.wav`;execFileSync(FF,['-v','error','-y','-i',pick[l.id],'-af',`silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08,areverse,atempo=${TEMPO},loudnorm=I=-18:TP=-2,aresample=48000`,'-ac','1','-c:a','pcm_s16le',o]);
 const b=fs.readFileSync(o),p=b.indexOf('data')+8,n=(b.length-p)>>1,F=480,L=[];for(let i=0;i+F<n;i+=F){let s=0;for(let j=0;j<F;j++)s+=(b.readInt16LE(p+(i+j)*2)/32768)**2;L.push(10*Math.log10(s/F+1e-10))}
 const dur=n/48000,len=s=>[...s.replace(/[，。？\s]/g,'').replace(/LinePay/,'拉引佩')].length,tot=l.c.reduce((a,c)=>a+len(c[0]),0);
 const gaps=[];for(let i=0;i<L.length;){if(L[i]<-36){let j=i;while(j<L.length&&L[j]<-36)j++;if(j-i>=5)gaps.push([i/100,j/100]);i=j}else i++}
 let acc=0,last=0;const cap=l.c.map((c,i)=>{const g=acc/tot*dur;acc+=len(c[0]);if(!i)return{show:c[1],t:0};const near=gaps.filter(x=>x[1]>last+.25&&Math.abs(x[1]-g)<.75).sort((a,b)=>(Math.abs(a[1]-g)-(a[1]-a[0]))-(Math.abs(b[1]-g)-(b[1]-b[0])))[0];last=near?near[1]:g;return{show:c[1],t:+last.toFixed(2),snap:!!near}});
 out.push({id:l.id,gap:l.gap,start:+t.toFixed(3),end:+dur.toFixed(3),cap});t+=dur+l.gap}
fs.writeFileSync('tl.json',JSON.stringify({total:t,lines:out},null,1));console.log('總長',t.toFixed(1));for(const l of out)console.log(l.id,l.start.toFixed(2),l.end.toFixed(2),l.cap.map(c=>c.t+(c.snap===false?'~':'')).join(' '));
