// 看某幾支拍到的每一張：node sheet.mjs 01 02
import {execFileSync} from 'node:child_process';import fs from 'node:fs';import {FF,WORK} from './common.mjs';
for(const n of process.argv.slice(2)){const c=fs.readdirSync(`${WORK}/${n}/shots`).length;execFileSync(FF,['-v','error','-y','-framerate','1','-i',`${WORK}/${n}/shots/s%03d.jpg`,'-vf',`scale=190:380,tile=13x${Math.ceil(c/13)}:padding=2:color=red,format=yuv444p`,'-frames:v','1',`${WORK}/sheet_${n}.jpg`])}
