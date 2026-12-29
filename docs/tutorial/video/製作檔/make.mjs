// 重做一支影片：node make.mjs 05　　可以一次給好幾支：node make.mjs 05 07　　全部：node make.mjs all
// 後面可以加：　不重拍＝沿用上次的 App 畫面　　不重錄＝沿用已經有的錄音　　只要影片＝不輸出剪輯素材
import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {FF,OUT,VOICE,REF,loadEp,readJ,writeJ} from './common.mjs';import {exportVoice,EPS} from './script-to-voice.mjs';import {capture} from './capture.mjs';import {voice} from './voice.mjs';import {audio} from './audio.mjs';import {render} from './render.mjs';import {srt} from './srt.mjs';
const A=process.argv.slice(2),has=x=>A.includes(x),nos=has('all')?EPS:A.filter(x=>/^\d+$/.test(x)).map(x=>x.padStart(2,'0'));
if(!nos.length){console.log('請給影片編號，例如：node make.mjs 05');process.exit(1)}
const ff=a=>{const r=spawnSync(FF,['-v','error','-y',...a],{encoding:'utf8'});if(r.status)throw new Error(r.stderr)};
const py=a=>{const r=spawnSync(VOICE+'/python/python.exe',['-X','utf8',...a],{cwd:VOICE,encoding:'utf8',maxBuffer:1e9});if(r.status)throw new Error('旁白錄製失敗：\n'+r.stderr.slice(-1500))};
if(!has('不重錄')){const all=await exportVoice(),mine=all.filter(l=>nos.includes(l.id.slice(0,2)));const J=VOICE+'/影片補錄.json',S=VOICE+'/out/影片/score.json';
 const rec=(ls,seeds)=>{writeJ(J,ls);py(['make_voice.py','影片補錄.json','out/影片',REF,'--seeds',seeds,'--mem','0.45','--skip','1']);py(['score.py','影片旁白.json','out/影片',REF])};
 const done=()=>fs.existsSync(S)?readJ(S):[];const fresh=mine.filter(l=>!done().some(o=>o.id===l.id));console.log('旁白：有改的 '+fresh.length+' 句');if(fresh.length)rec(fresh,'1');
 for(const seeds of ['2,3','4,5','6,7']){const w=fresh.filter(l=>!done().some(o=>o.id===l.id&&o.err<=.3));if(!w.length)break;console.log('  念錯，補錄 '+w.length+' 句');rec(w,seeds)}}
let bad=0;for(const no of nos){const t0=Date.now();try{const ep=await loadEp(no);console.log(`\n${ep.file}`);
 if(!has('不重拍'))console.log(' '+await capture(no));
 const rep=await voice(no);for(const r of rep.filter(r=>r.err>0))console.log(`  請聽一下 ${r.id}（第 ${r.seed} 次錄音）：稿子「${r.want}」／聽起來像「${r.heard}」`);
 await audio(no);const T=await render(no);const D=T.D;fs.copyFileSync(D+'/out.mp4',path.join(OUT,ep.file+'.mp4'));console.log(`  完成 ${T.dur.toFixed(0)} 秒，用了 ${((Date.now()-t0)/1000).toFixed(0)} 秒`);
 if(!has('只要影片')){await render(no,{clean:true});const S=path.join(OUT,'剪輯素材',ep.file);fs.mkdirSync(S,{recursive:true});fs.copyFileSync(D+'/clean.mp4',S+'/無字幕無旁白.mp4');ff(['-i',D+'/vo.wav','-b:a','192k',S+'/旁白.mp3']);ff(['-i',D+'/bgm.wav','-b:a','192k',S+'/配樂和音效.mp3']);
  await srt(no)}
}catch(e){bad++;console.log('  ✗ 沒做完：'+e.message)}}process.exit(bad?1:0);
