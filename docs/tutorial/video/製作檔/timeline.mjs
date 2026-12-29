// 把旁白時間和拍好的畫面排成時間軸。點擊、拉近都會自動對到旁白
import {loadEp,dirOf,readJ} from './common.mjs';
export async function timeline(no){const ep=await loadEp(no),D=dirOf(ep.no),tl=readJ(D+'/tl.json'),{first,rec}=readJ(D+'/cues.json');const by={};for(const r of rec)(by[r.line]??=[]).push(r);
const states=[[0,first,'cut']],cams=[[0,.01,[0,0,390,780],.94],[.05,3,[0,0,390,780],1]],hls=[],taps=[],pops=[],dings=[],caps=[],steps=[],cards=[],lines=[];
const F=[0,0,390,780];let t=.35,camZ=1,camB=F;const cam=(at,d,b,z)=>{const l=cams.at(-1);if(at<l[0]+.05)at=l[0]+.05;cams.push([at,d,b,z]);camZ=z;camB=b};
const visible=b=>{if(camZ<1.2)return false;const cy=camB[1]+camB[3]/2,h=300/camZ,cx=camB[0]+camB[2]/2,w=300/camZ;return Math.abs(b[1]+b[3]/2-cy)<h*.55&&(b[2]>300||Math.abs(b[0]+b[2]/2-cx)<w*.5)};
const zoomOf=(b,ringed)=>Math.max(1.12,Math.min(ringed?1.6:1.42,335/b[2],520/b[3]));
let lastTrans=-9;const all=[];
for(const[i,l]of ep.lines.entries()){const a=tl[l.id],start=t,segT=k=>start+(a.seg[Math.min(k,a.seg.length-1)]??0),segE=k=>k+1<a.seg.length?start+a.seg[k+1]:start+a.dur;let prev=-9,prevK='';const cs=by[l.id]??[];
 for(const r of cs){const k=Math.floor(r.at),f=r.at-k;let x=segT(k)+f*(segE(k)-segT(k))+(r.off??0)+(r.k==='tap'?.45:r.k==='type'?.4:r.k==='ring'?.1:-.05);const gap=prevK==='tap'?(r.k==='tap'?1.0:.75):prevK==='type'?1.0:prevK==='quiz'?0:prevK==='ring'?.9:.5;if(x<prev+gap)x=prev+gap;r.t=x;prev=x+(r.k==='type'?.15*(r.post.length-1):0)+(r.k==='quiz'?3.6:0);prevK=r.k;all.push(r)}
 const tail=!cs.length?0:prevK==='quiz'?1.7:prevK==='ring'?1.3:cs.at(-1).done?1.6:.8;let end=Math.max(start+a.dur,cs.length?prev+tail:0);r_end(cs,end,l);
 l.seg.forEach((s,k)=>{const A=segT(k)-(k?.04:.08),B=k+1<l.seg.length?segT(k+1)-.04:Math.max(start+a.dur+Math.min(l.pause,.35),Math.min(end,start+a.dur+1.2));caps.push({a:A,b:B,show:s.cap})});
 if(i===0||l.part!==ep.lines[i-1].part){if(steps.length)steps.at(-1)[1]=start-.12;const[p,sub]=l.part.split('｜');steps.push([start-.12,1e9,p,sub??''])}
 lines.push([l.id,start]);t=end+l.pause}
function r_end(cs,end,l){cs.forEach((r,i)=>r.end=i+1<cs.length?cs[i+1].t:end+Math.min(l.pause,.3))}
const hookEnd=lines[ep.hookLines??1]?.[1]-.1,endAt=t+.1,dur=endAt+3.8;
all.forEach((r,i)=>{const nx=all[i+1];
 if(r.pre)states.push([Math.max(states.at(-1)[0]+.05,r.t-.8),r.pre,'fade']);
 if(r.k==='tap'||r.k==='type'){const z=zoomOf(r.box);if(!visible(r.box)||r.pre)cam(r.t-.75,.55,r.box,z);taps.push([r.t,r.box]);if(r.pop)pops.push([r.t+.08,r.box,r.pop]);
  if(r.done){const o={s:.1,toast:.65,calm:3};for(const[n,s]of r.post)if(n!=='calm'||!nx||r.t+3<nx.t-.9||1)states.push([n==='calm'?Math.max(r.t+.7,Math.min(r.t+3,(nx?.t??1e9)-.85)):r.t+o[n],s,'fade']);dings.push(r.t+.15);cam(r.t+.6,.5,F,1.04)}
  else r.post.forEach(([n,s],j)=>states.push([n==='calm'?Math.min(r.t+2.6,(nx?.t??1e9)-.85):r.t+.1+(r.k==='type'?.15*j:0),s,j===0&&r.up?'up':'fade']));
  if(r.up||r.far)cam(r.t+.2,.45,F,1.03);else if(!r.done&&nx&&nx.t-r.t>2.6&&nx.k!=='quiz'&&r.k==='tap'&&!r.stay)cam(r.t+.7,.6,F,1.06)}
 if(r.k==='ring'){const z=r.z??zoomOf(r.box,true);if(!r.nozoom&&(!visible(r.box)||Math.abs(z-camZ)>.3))cam(r.t-.5,.6,r.box,z);const mid=r.box[1]+r.box[3]/2;hls.push([r.t,Math.max(r.t+1,Math.min(r.end-.05,r.t+(r.hold??9))),r.box,r.label,r.side??(mid<330?'b':'t'),r.red?'r':'']);if(nx&&!nx.box)cam(r.end,.5,F,1.03)}
 if(['mock','app','quiet'].includes(r.k)){for(const[,s]of r.post)states.push([r.t,s,r.k==='quiet'?'fade':'up']);cam(r.t,.5,F,1.03)}
 if(r.k==='full')cam(r.t,.6,r.box??F,r.z??1.03);
 if(r.k==='idea')cards.push({kind:'idea',a:r.t,b:r.end+(nx?0:.1),icon:r.icon,x:r.a,y:r.b,sub:r.sub??''}),cam(r.t,.4,F,1.02);
 if(r.k==='list'){const l=ep.lines.find(l=>l.id===r.line),st=lines.find(x=>x[0]===r.line)[1],a=tl[r.line],k=Math.floor(r.at);cards.push({kind:'list',a:r.t,b:r.end+.05,title:r.title,items:r.items,at:r.items.map((_,j)=>st+(a.seg[Math.min(k+(r.skip??1)+j,a.seg.length-1)]??0))});cam(r.t,.4,F,1.02)}
 if(r.k==='quiz'){cards.push({kind:'quiz',a:r.t,b:r.end,q:r.q,ans:r.ans,c0:r.t+.5,c1:r.t+3.5});dings.push(r.t+3.5);cam(r.t,.4,F,1.02)}});
steps.at(-1)[1]=endAt-.05;states.sort((a,b)=>a[0]-b[0]);
return{ep,D,dur,states,cams,hls,taps,pops,dings,caps,steps,cards,lines,meta:{hookEnd,endAt,dur}}}
