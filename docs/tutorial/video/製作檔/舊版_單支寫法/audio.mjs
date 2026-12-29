import fs from 'node:fs';import {execFileSync} from 'node:child_process';import {taps,pops,dings,hls,states,meta,DUR,count} from './timeline.mjs';
const SR=48000,N=Math.ceil(DUR*SR),mus=new Float32Array(N),fx=new Float32Array(N),vo=new Float32Array(N);
const note=(b,t,f,d,g,k=6)=>{const s=Math.floor(t*SR);for(let i=0;i<d*SR&&s+i<N;i++){if(s+i<0)continue;const x=i/SR,e=Math.min(1,x/.004)*Math.exp(-k*x);b[s+i]+=g*e*(Math.sin(2*Math.PI*f*x)+.28*Math.sin(4*Math.PI*f*x)*Math.exp(-6*x)+.1*Math.sin(6*Math.PI*f*x)*Math.exp(-12*x))}};
const m=n=>440*2**((n-69)/12),beat=60/104,ch=[[53,60,64,69],[55,59,62,67],[52,59,64,67],[57,60,64,72]],pat=[0,2,3,2,1,3,2,3];
for(let k=0,t=0;t<DUR;k++,t=k*beat/2){const c=ch[Math.floor(k/16)%4];if(k%8===0)note(mus,t,m(c[0]-12),1.2,.32,2.5);note(mus,t,m(c[pat[k%8]]+12),.7,k%2?.1:.16,6)}
for(let i=0;i<N;i++){const t=i/SR;mus[i]*=Math.min(1,t/.8)*Math.min(1,(DUR-t)/1.5)}
for(const[t]of taps){note(fx,t,1250,.06,.5,70);note(fx,t+.008,520,.08,.45,50)}
for(const[t]of pops){note(fx,t+.03,880,.18,.22,18);note(fx,t+.09,1318,.2,.2,16)}
for(const[t]of hls)note(fx,t+.06,987,.14,.13,24);
for(const t of dings)[[0,1047],[.09,1319],[.18,1568],[.3,2093]].forEach(([d,f])=>note(fx,t+d,f,.7,.24,6));
for(let i=0;i<3;i++)note(fx,count[0]+i,740,.12,.3,26);
const wh=(t,d)=>{let y=0;const s=Math.floor(t*SR);for(let i=0;i<d*SR&&s+i<N;i++){const q=i/(d*SR);y+=(.04+.25*q)*((Math.random()*2-1)-y);if(s+i>=0)fx[s+i]+=y*.35*Math.sin(Math.PI*q)}};
for(const s of states)if(s[2]==='up')wh(s[0],.3);wh(meta.hookEnd,.3);wh(meta.endAt,.35);
for(const[id,t]of meta.lines){const b=fs.readFileSync(`audio/${id}.wav`);const o=b.indexOf('data')+8,s=Math.floor(t*SR);for(let i=0;o+i*2+1<b.length&&s+i<N;i++)vo[s+i]+=b.readInt16LE(o+i*2)/32768}
const w=(n,a)=>{const b=Buffer.alloc(44+a.length*2);b.write('RIFF',0);b.writeUInt32LE(36+a.length*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(SR,24);b.writeUInt32LE(SR*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(a.length*2,40);a.forEach((v,i)=>b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));fs.writeFileSync(n,b)};
w('vo.wav',vo);w('mus.wav',mus);w('fx.wav',fx);
execFileSync('./node_modules/ffmpeg-static/ffmpeg.exe',['-v','error','-y','-i','vo.wav','-i','mus.wav','-i','fx.wav','-filter_complex','[0]loudnorm=I=-16:TP=-2,aresample=48000,asplit[v][k];[1]volume=0.34[m];[m][k]sidechaincompress=threshold=0.03:ratio=5:attack=20:release=350[md];[2]volume=0.42[f];[v][md][f]amix=inputs=3:normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000,aformat=channel_layouts=stereo[a]','-map','[a]','mix.wav']);
