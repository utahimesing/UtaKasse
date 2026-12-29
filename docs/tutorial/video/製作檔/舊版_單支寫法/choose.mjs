import fs from 'node:fs';const V='C:/Users/User/voice/';const s=JSON.parse(fs.readFileSync(V+'out/v2/score.json'));const force=JSON.parse(process.env.FORCE||'{}');
const g={};for(const o of s)(g[o.id]??=[]).push(o);const p={};
for(const[id,a]of Object.entries(g)){const c=o=>o.err*2-o.sim*2+Math.abs(o.rate-3.2)*.5;const b=force[id]?a.find(o=>o.seed==force[id]):a.sort((x,y)=>c(x)-c(y))[0];p[id]=V+b.file;console.log(id,b.seed,b.err,b.sim,b.rate,b.heard)}
fs.writeFileSync('pick.json',JSON.stringify(p));
