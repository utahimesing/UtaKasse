// 把做好的 mp4 聽寫回來對稿，並抽格：node verify.mjs 07
import {spawnSync,execFileSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import {FF,OUT,WORK,loadEp} from './common.mjs';
const W='C:/Users/User/whisper/';for(const n of process.argv.slice(2)){const ep=await loadEp(n),f=path.join(OUT,ep.file+'.mp4'),D=`${WORK}/${n}`;
execFileSync(FF,['-v','error','-y','-i',f,'-ar','16000','-ac','1',D+'/final.wav']);spawnSync(W+'bin/Release/whisper-cli.exe',['-m',W+'models/ggml-large-v3-turbo-q5_0.bin','-l','zh','-t','5','-nt','-np','-otxt','-of',D+'/final','--prompt','LINE Pay，立牌，貼紙，場次，庫存。','-f',D+'/final.wav']);
execFileSync(FF,['-v','error','-y','-i',f,'-vf','fps=1/4,scale=180:320,tile=14x2:padding=2:color=red','-frames:v','1',`${WORK}/fin_${n}.jpg`]);
fs.writeFileSync(D+'/want.txt',ep.lines.map(l=>l.text).join(''));console.log('=',n,'\n稿',ep.lines.map(l=>l.text).join('').replace(/\s/g,''),'\n聽',fs.readFileSync(D+'/final.txt','utf8').replace(/\s/g,''))}
