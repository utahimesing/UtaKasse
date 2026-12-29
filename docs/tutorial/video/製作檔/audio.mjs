// 旁白＋程式產生的配樂和音效 → mix.wav（完整）、bgm.wav（沒有旁白）
import fs from 'node:fs';import {execFileSync,spawnSync} from 'node:child_process';import {FF} from './common.mjs';import {timeline} from './timeline.mjs';
export async function audio(no){const {D,taps,pops,dings,hls,states,cards,lines,meta:M,dur:DUR}=await timeline(no);const meta={...M,lines};
const SR=48000,N=Math.ceil(DUR*SR),mus=new Float32Array(N),fx=new Float32Array(N),vo=new Float32Array(N);
const note=(b,t,f,d,g,k=6)=>{const s=Math.floor(t*SR);for(let i=0;i<d*SR&&s+i<N;i++){if(s+i<0)continue;const x=i/SR,e=Math.min(1,x/.004)*Math.exp(-k*x);b[s+i]+=g*e*(Math.sin(2*Math.PI*f*x)+.28*Math.sin(4*Math.PI*f*x)*Math.exp(-6*x)+.1*Math.sin(6*Math.PI*f*x)*Math.exp(-12*x))}};
const m=n=>440*2**((n-69)/12),beat=60/104,ch=[[53,60,64,69],[55,59,62,67],[52,59,64,67],[57,60,64,72]],pat=[0,2,3,2,1,3,2,3];
for(let k=0,t=0;t<DUR;k++,t=k*beat/2){const c=ch[Math.floor(k/16)%4];if(k%8===0)note(mus,t,m(c[0]-12),1.2,.32,2.5);note(mus,t,m(c[pat[k%8]]+12),.7,k%2?.1:.16,6)}
for(let i=0;i<N;i++){const t=i/SR;mus[i]*=Math.min(1,t/.8)*Math.min(1,(DUR-t)/1.5)}
for(const[t]of taps){note(fx,t,1250,.06,.5,70);note(fx,t+.008,520,.08,.45,50)}
for(const[t]of pops){note(fx,t+.03,880,.18,.22,18);note(fx,t+.09,1318,.2,.2,16)}
for(const[t]of hls)note(fx,t+.06,987,.14,.13,24);
for(const t of dings)[[0,1047],[.09,1319],[.18,1568],[.3,2093]].forEach(([d,f])=>note(fx,t+d,f,.7,.24,6));
for(const c of cards)if(c.kind==='quiz')for(let i=0;i<3;i++)note(fx,c.c0+i,740,.12,.3,26);
const wh=(t,d)=>{let y=0;const s=Math.floor(t*SR);for(let i=0;i<d*SR&&s+i<N;i++){const q=i/(d*SR);y+=(.04+.25*q)*((Math.random()*2-1)-y);if(s+i>=0)fx[s+i]+=y*.35*Math.sin(Math.PI*q)}};
for(const s of states)if(s[2]==='up')wh(s[0],.3);wh(meta.hookEnd,.3);wh(meta.endAt,.35);
for(const[id,t]of meta.lines){const b=fs.readFileSync(`${D}/audio/${id}.wav`);const o=b.indexOf('data')+8,s=Math.floor(t*SR);for(let i=0;o+i*2+1<b.length&&s+i<N;i++)vo[s+i]+=b.readInt16LE(o+i*2)/32768}
const w=(n,a)=>{const b=Buffer.alloc(44+a.length*2);b.write('RIFF',0);b.writeUInt32LE(36+a.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);a.forEach((v,i)=>b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));fs.writeFileSync(n,b)};
w(D+'/vo.wav',vo);w(D+'/mus.wav',mus);w(D+'/fx.wav',fx);
const ff=a=>execFileSync(FF,['-v','error','-y',...a]);
// 先混好，再量一次音量、用固定的倍數調到 -14 LUFS，不做自動壓縮，語氣才不會被壓平
ff(['-i',D+'/vo.wav','-i',D+'/mus.wav','-i',D+'/fx.wav','-filter_complex','[0]acompressor=threshold=0.2:ratio=1.6:attack=15:release=200,asplit[v][k];[1]volume=0.2[m];[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=350[md];[2]volume=0.3[f];[v][md][f]amix=inputs=3:normalize=0[a]','-map','[a]','-c:a','pcm_f32le',D+'/pre.wav']);
const r=spawnSync(FF,['-hide_banner','-i',D+'/pre.wav','-af','ebur128','-f','null','-'],{encoding:'utf8'}).stderr;const I=+r.slice(r.lastIndexOf('Summary')).match(/I:\s+(-?[\d.]+)/)[1];
ff(['-i',D+'/pre.wav','-af',`volume=${(-14.5-I).toFixed(2)}dB,alimiter=limit=0.84:level=false:attack=3:release=60,aformat=channel_layouts=stereo`,D+'/mix.wav']);
ff(['-i',D+'/mus.wav','-i',D+'/fx.wav','-filter_complex','[0]volume=0.3[m];[1]volume=0.4[f];[m][f]amix=inputs=2:normalize=0,aformat=channel_layouts=stereo[a]','-map','[a]',D+'/bgm.wav'])}
