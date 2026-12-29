// 分集檔用的動作。第一個數字是「旁白的第幾段」：0＝第一段開頭，1.5＝第二段念到一半
export const tap=(at,to,o={})=>({k:'tap',at,to,...o});                 // 點。o.pop:'＋1'、o.up:true（從下面滑出）、o.done:true（結帳完成）、o.long:true
export const type=(at,to,v,o={})=>({k:'type',at,to,v,...o});            // 在欄位打字
export const ring=(at,to,label,o={})=>({k:'ring',at,to,label,...o});    // 橘框標示
export const warn=(at,to,label,o={})=>({k:'ring',at,to,label,red:true,...o}); // 紅框：易錯
export const idea=(at,icon,a,b,o={})=>({k:'idea',at,icon,a,b,...o});    // 觀念字卡：a ＝ b
export const list=(at,title,items,o={})=>({k:'list',at,title,items,...o}); // 條列字卡，每多一段旁白多一條
export const quiz=(at,q,ans,o={})=>({k:'quiz',at,q,ans,...o});           // 出題字卡，倒數 3 秒後公布
export const mock=(at,view,o={})=>({k:'mock',at,view,...o});              // 切到模擬畫面
export const app=(at,o={})=>({k:'app',at,...o});                          // 切回 App
export const full=(at,z,box)=>({k:'full',at,z,box});                      // 鏡頭拉遠；z 放大幾倍（預設 1.03）、box 對準的範圍 [左,上,寬,高]
export const quiet=(at,...steps)=>({k:'quiet',at,steps});                 // 不拍過程，直接跳到做完的樣子
