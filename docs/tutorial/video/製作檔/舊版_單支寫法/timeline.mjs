import fs from 'node:fs';const tl=JSON.parse(fs.readFileSync('tl.json')),st=JSON.parse(fs.readFileSync('states.json'));
const L=Object.fromEntries(tl.lines.map(l=>[l.id,l]));const C=(id,k=0,o=0)=>L[id].start+L[id].cap[k].t+o,E=(id,o=0)=>L[id].start+L[id].end+o;
const un=(...b)=>{const x=Math.min(...b.map(r=>r[0])),y=Math.min(...b.map(r=>r[1]));return[x,y,Math.max(...b.map(r=>r[0]+r[2]))-x,Math.max(...b.map(r=>r[1]+r[3]))-y]};
const h=st.home,p0=st.pay0,l3=st.l3,y2=st.y2,full=[0,0,390,780],left=[88,432,38,26],grid=[16,114,358,352];
export const DUR=E('cta2')+4;
export const states=[[0,'home','cut'],[C('add1',0,.95),'add1','fade'],[C('add1',1,.5),'add2','fade'],[C('tot1',0,.85),'pay0','up'],[C('cash2',1,.6),'pay500','fade'],
 [C('done1',0,.5),'c1_ok','fade'],[C('done1',0,1.05),'c1_toast','fade'],[C('we1'),'c1_after','fade'],[C('we2',0,.35),'l1','fade'],[C('we2',1,.45),'l2','up'],[C('we2',2,.6),'l3','fade'],
 [C('we5',1,.75),'c2_ok','fade'],[C('we5',1,1.3),'c2_toast','fade'],[C('you1'),'c2_after','fade'],[C('you1',1,1.1),'y1','fade'],[C('you1',2,.75),'y2','up'],[C('you3',0,-.1),'y3','fade'],[E('you3',.15),'c3_toast','fade'],[C('cta1'),'c3_after','fade'],[C('cta2',1,.75),'set','up']];
export const cams=[[0,.01,full,.94],[.05,4,full,1],[C('ev2',0,.5),.8,[0,0,240,150],1.75],[C('add1',0,-.15),.7,un(h.std,h.stk),1.5],[C('tot1',0,-.2),.6,st.add2.go,1.5],[C('tot1',0,.85),.5,full,1.02],[C('tot1',1,-.1),.6,un(p0.due,p0.cash),1.45],
 [C('cash1',0,0),.6,un(p0.cash,p0.b1000),1.5],[C('cash3',0,-.1),.6,un(st.pay500.change,st.pay500.pay),1.4],[C('done1',0,1.05),.5,full,1.05],[C('done1',1,-.1),.7,[16,300,240,170],1.75],
 [C('we1',0),.7,full,1.04],[C('we2',0,-.1),.5,h.std,1.35],[C('we2',1,-.25),.45,st.l1.go,1.35],[C('we2',1,.5),.4,full,1.04],[C('we2',2,.6),.6,un(l3.due,l3.pay),1.35],[C('we3',1,-.1),.6,l3.hint,1.55],[C('we5',0),.6,l3.pay,1.4],[C('we5',1,1.3),.5,full,1.04],
 [C('you1',1,0),.6,h.star,1.4],[C('you1',2,.2),.5,full,1.03],[C('you2',0),.7,un(y2.due,y2.b1000),1.4],[C('you3',0,.1),.6,un(st.y3.change,st.y3.pay),1.4],[E('you3',.15),.5,full,1],[C('cta2',1,-.1),.6,h.gear,1.6],[C('cta2',1,.75),.5,full,1.04],[C('cta2',2,-.1),.6,st.set.guide,1.45]];
export const hls=[[C('ev2',0,1.1),E('ev2',.05),h.event,'今天的場次','b'],[C('ev3',0),E('ev3',.1),h.event,'⚠ 選錯會記到別場','b','r'],[C('add1',2,.05),E('add1',.15),un(h.std,h.stk),'右上角是數量','t'],[C('tot1',1,.05),E('tot1',.05),p0.due,'先跟客人確認','t'],
 [C('cash1',0,.8),E('cash1',.05),p0.cash,'預設是現金','t'],[C('cash3',0,.4),E('cash3',.1),st.pay500.pay,'找 $50','t'],[C('done1',1,.15),E('done1',.45),left,'剩 5 → 4','b'],
 [C('we3',0,.1),E('we3',.1),l3.hint,'⚠ 先看客人手機','t','r'],[C('we4',0,.05),E('we4',.1),l3.hint,'姬帳不會連到 LINE Pay','t','r'],[C('you3',0,.35),E('you3',.05),st.y3.pay,'找 $750','t'],[C('cta2',2),E('cta2',.3),st.set.guide,'操作說明','t']];
export const taps=[[C('add1',0,.85),h.std],[C('add1',1,.4),h.stk],[C('tot1',0,.75),st.add2.go],[C('cash2',1,.5),p0.b500],[C('done1',0,.4),p0.pay],[C('we2',0,.25),h.std],[C('we2',1,.35),st.l1.go],[C('we2',2,.5),st.l2.line],[C('we5',1,.65),l3.pay],[C('you1',1,1),h.star],[C('you1',2,.65),st.y1.go],[C('you3',0,-.2),y2.b1000],[E('you3',.05),y2.pay],[C('cta2',1,.65),h.gear]];
export const pops=[[C('add1',0,.93),h.std,'＋1'],[C('add1',1,.48),h.stk,'＋1'],[C('we2',0,.33),h.std,'＋1'],[C('you1',1,1.08),h.star,'＋1']];
export const dings=[C('done1',0,.55),C('we5',1,.8),C('you3',0,.1)];
export const caps=tl.lines.flatMap(l=>l.cap.map((c,i)=>({a:l.start+c.t-(i?.04:.08),b:i+1<l.cap.length?l.start+l.cap[i+1].t-.04:l.start+l.end+Math.min(l.gap,.35),show:c.show})));
export const steps=[[C('con1',0),C('ev1',0,-.1),'先懂一個觀念',''],[C('ev1',0,-.1),C('we1',0,-.1),'我做你看','收現金'],[C('we1',0,-.1),C('you1',0,-.1),'一起做','收 LINE Pay'],[C('you1',0,-.1),C('sum1',0,-.15),'換你試試','算找零'],[C('sum1',0,-.15),E('cta2',.35),'重點整理','']];
export const cards=[{a:C('con3',0,-.1),b:E('con3',.3),title:'每一筆都是 3 步',items:['點商品','收錢','按橘色按鈕'],at:[C('con3',1),C('con3',2),C('con3',3)]},{a:C('sum1',0,-.1),b:E('sum1',.35),title:'記住 3 件事',items:['先看場次','確認收到錢','再按橘色按鈕'],at:[C('sum1',1),C('sum1',2),C('sum1',3)]}];
export const count=[E('you2',.15),E('you2',3.15)];
export const meta={hookEnd:E('hook2',.15),endAt:E('cta2',.45),dur:DUR,lines:tl.lines.map(l=>[l.id,l.start])};
