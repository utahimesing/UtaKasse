# UtaKasse 版本紀錄

> 2026-12-25 從 CLAUDE.md 搬過來，內容原文未改。之後每次改版在這裡更新。
> 註：v1.1.4 提到的 qa/UtaKasse_QA_v1.1.3_20261214.md 目前不在專案資料夾裡。

## 已完成功能
- 商品管理、收銀台、報表、預購單管理
- Google Drive 備份還原、本地 JSON 備份還原
- PWA 安裝（Android/iOS）、離線可用
- OAuth 環境變數化（VITE_GOOGLE_CLIENT_ID）
- 備份匯入驗證（validateBackupPayload）
- v1.1.0：活動系統改版（套組／合購優惠／滿額禮）、Excel 報表匯出、Neo-Brutalism 視覺
- v1.1.1：交易作廢
- v1.1.2：結帳防呆、報表收攤對帳（零用金＋錢箱應有）、CSV 公式注入防護、Netlify 安全標頭（_headers）
- v1.1.3：套件更新
- v1.1.4：結帳 CTA 金額不足狀態、購物車按鈕 44px、檔案選擇按鈕（FilePickerButton）、Toast 移到 Nav 上方、清除無用檔案
- v1.1.5：更換聖誕襪 Logo 與 App 圖示（新增 icon-maskable-512.png）
- v1.1.6：修正手機上銷售頁結帳按鈕被底部 Nav 蓋住
- v1.1.7：防止預購重複取件、作廢庫存加回正確數量、匯出 JSON 備份檔、還原前自動保留（可復原）、套件更新
- v1.2.0：庫存連動（可賣＝在庫−預購保留）、手動新增／修改／取消預購、預購 CSV 防重複匯入、電商登記（固定的「電商銷售」場次）
- v1.2.0：資安修補（還原前檢查預購與交易明細、救援畫面、商品圖片只收 App 內上傳）
- v1.3.0：新 Excel 報表（總覽、商品統計、銷售明細）、可匯出整個場次、報表頁可把電商一起算
- v2.0.0：墨綠新介面（收銀／訂單／庫存／報表＋設定）、庫存獨立一頁、每個場次可選幣別與時區
- v2.0.1：修正斗內連結

## 最終狀態備忘

### 2026-05-02 程式碼稽核清理完成
移除死碼：export { db } 重複導出、db.js 日期函式、getTaipeiReportDateKey 空包裝、uiPalette 廢棄別名（coral / coralLight / mintBorder / dangerDeep）、reporting.js 的 totalRevenue 重複變數、Reports.jsx 的 calcTxKind / getTxPaymentLabel 本地重複定義、paymentPill 廢棄參數
Bug 修復：clearAllDataAndToast 改為逐表 clear（不再 db.delete() 斷線）、select 重複 border 宣告
重構：新增 useToast.js，四頁面 Toast 邏輯統一、Reports.jsx loadData 單一入口
ui.coral 全專案無命中，清理完整

### 2026-05-11 上 GitHub 前資安修補完成
高風險：移除 UtaKasse-web-OAth.json（含 client_secret）、OAuth 改為環境變數（VITE_GOOGLE_CLIENT_ID）
中風險：npm audit 0 vulnerabilities（升級 vite-plugin-pwa 等）、db.js 新增 validateBackupPayload()
低風險：.gitignore 補齊敏感檔規則
新增檔案：src/lib/googleDrive.js、.env.example、SECURITY.md
v1.0.0 正式 release，公開上 GitHub，Netlify 重新部署完成

### 2026-09-28 v1.1.0 改版（PR #12、#13）
活動系統改版、Excel 報表、Neo-Brutalism 視覺全面取代 Wisteria Glass（色板 v4，DB 升 v5）

### 2026-10-03 v1.1.1～v1.1.3（PR #14、#15）
交易作廢、結帳防呆、收攤對帳、CSV 公式注入防護、Netlify 安全標頭、套件更新

### 2026-12-14 v1.1.4 修正＋清理
修正：結帳 CTA 金額不足改 disabled 外觀（仍可點、跳 Toast 說明）、購物車 −／＋／🗑 改 44px＋單欄、新增 FilePickerButton 取代三處原生檔案選擇、Toast 移到 Nav 上方、Header 連結 40px、後台商品數不斷行
清理：刪除 Vite 範本殘留 public/favicon.svg、public/icons.svg，根目錄 UtaKasseLogo.png 與兩個舊 CSV 範本；vite.config.js 移除不存在的 includeAssets、manifest 語言改 zh-Hant；index.html 移除重複 manifest 連結
規格：StyleSpec 升 v1.1（--rose 放寬為錯誤訊息專用）
QA：79 個單元測試全過、375px 全流程實測通過（報告見 qa/UtaKasse_QA_v1.1.3_20261214.md）
已知：sandbox 站目前缺 assets（白畫面），需重新 build 後整包部署

### 2026-12-14 v1.1.5 更換 Logo（PR #22）
頁首 Logo 與 PWA 圖示換成聖誕襪（綠底 #174A41）；新增 public/icon-maskable-512.png（Android 圓形圖示用，圖案留邊）

### 2026-12-16 v1.1.6 修正結帳按鈕被蓋住
原因：銷售頁高度寫死 calc(100vh - 188px)，頁首按鈕在手機上排成兩行時多出約 50px，把結帳按鈕推到底部 Nav 下面
修正：App.jsx 銷售頁改用 flex 版面（appFit／contentFit）、index.css 新增 .app-fit（100dvh，最低 560px）、Sales.jsx 高度改 100%

### 2026-12-25 v1.1.7 帳不能錯、資料不能丟
修正：預購連點或重開已取件的單會重複記帳；庫存不足時作廢會加回過多；結帳已存好但畫面更新失敗時誤報「儲存失敗」；關掉 Google 登入視窗會卡在「備份中」
新增：後台「匯出備份檔」、還原前自動保留（另一個資料庫 UtakasseSafety，最多 3 份，主資料庫仍是 v5）
架構：結帳與取件的資料庫寫入集中到 db.js 的 commitSaleTx／commitPreorderPickup，交易多一個選填欄位 stockDeducted（實際扣掉的庫存，作廢用），頁面不要再自己扣庫存
QA：102 個單元測試全過、375px 實測通過（報告見 docs/UtaKasse_v1.1.7_交付報告.md）；Google 真實登入與手機實機尚未測

### 2026-12-27 v1.2.0 庫存連動
問題：預購不會保留庫存，庫存 5、預購 3 時收銀台仍可賣 5 個，之後取件扣 0 個也沒有警告；在預購頁切換場次會連帶改掉營業中的場次；同一份 CSV 匯入兩次會變兩倍
新增：可賣＝在庫−未取件預購保留（所有未封存場次都算，封存場次不算）；存檔時在同一個 transaction 再確認一次，不夠就整筆不存；手動新增／修改／取消預購、取消可改回；電商登記（平台、訂單編號、日期、折扣），存檔即扣庫存，同平台同編號擋重複；超賣時要按「仍要登記」才會存
調整：底部「預購」改名「訂單」，裡面分「預購單／電商登記」；預購頁切換場次只是查看，營業中的場次只在後台改；報表可選「電商銷售」；後台商品卡顯示在庫／保留／可賣；提醒訊息不再擋住下面的按鈕，連續兩則時後一則不會提早消失
資料庫：主資料庫升 v6（加入固定場次 evt-online，索引不變；preOrders.status 多一種 cancelled）；備份格式升 6，仍可還原 3～5 的舊備份，但 v1.2.0 的備份不能還原到舊版
架構：保留量不存資料庫，由 src/lib/inventory.js 即時計算；新增 events.js、orderDraft.js、receipt.js、OrderFormSheet、OrderItemsEditor、OnlineSalesPanel
注意：庫存欄位要填「手上全部的數量，含預購」；舊場次沒取完的預購也會開始保留庫存，結束的場次請封存
QA：143 個單元測試全過（含資安修補、v5 資料升級、舊備份還原）、375px 瀏覽器實測通過；手機實機與 Google 真實登入尚未測
資安修補－還原檢查：validateBackupPayload 多檢查預購單與交易的明細（src/lib/backupRecordChecks.js），壞掉的備份檔在寫入前就擋下；缺欄位、null、數字存成字串的舊備份照樣放行
資安修補－救援畫面：畫面出錯時不再整頁空白，改顯示重新載入、匯出備份檔、還原與復原（src/components/ErrorBoundary.jsx）；救援畫面不提供「備份到 Google Drive」，避免用壞掉的資料蓋掉雲端備份
資安修補－商品圖片：只顯示 App 內上傳的圖片（src/lib/imageSource.js），_headers 的 img-src 不再開放外部網址；商品 CSV 的 imageUrl 若是網址會略過並提示，範本拿掉 imageUrl 欄。之前用網址設定的圖片會變成「無圖」，要重新上傳
資安修補－QA：新增 hardening.test.js，連同上面共 143 個單元測試全過；375px 瀏覽器實測還原擋壞檔、救援畫面、復原、外部圖片被擋

### 2026-12-27 v1.3.0 新報表
問題：舊 Excel 一個商品佔一欄，商品越多越寬、大多是 0；SUMMARY 有「區塊二」「A 型／B 型」這類看不懂的字；只能一天一天匯出
新增：Excel 固定 3 張：總覽（現場收到、場外已收、總銷售額、對帳檢查、每天小計）、商品統計（一個商品一列，分現場／預購／電商，有類別小計）、銷售明細（一個品項一列，可篩選，篩選後合計會跟著變）
新增：日期可以選「全部日期」（整個場次）；電商銷售多了「整月」；看場次時可以勾「電商銷售也一起算」；匯出時可以勾「每個類別另外加一張」（合攤分帳用，預設不加）
調整：報表頁用語改成「現場收到的錢／預購尾款／場外已收的錢／總銷售額」；商品統計依類別分組；歷史紀錄清單改成日期選單
修正：總銷售額現在有算到「付過訂金、現場收尾款」的訂金（舊的「所有管道總計」漏算）
修正：預購總價和商品金額不同（運費、優惠）時，明細另列「價差」，總覽寫出單號
架構：新增 src/lib/salesReport.js（報表頁和 Excel 共用同一份計算）、src/lib/period.js；exportXlsx.js 重寫；reportModel.js 只留文字描述；reporting.js 只剩舊 CSV
注意：舊格式 CSV 保留這一版，下一版移除；資料庫與備份格式沒有變（仍是 v6／6）
QA：141 個單元測試全過；用真的 Excel 開啟、篩選、列印版面確認；375px 瀏覽器實測通過；手機實機尚未測

### 2026-12-27 v2.0.0 墨綠新介面
介面：全部重做，規格見 docs/specs/UtaKasse_StyleSpec_v2.0.md。底部分頁改成收銀／訂單／庫存／報表；場次、活動、付款方式、備份、說明、聯絡、斗內都收進右上角齒輪
收銀：商品預設一排 3 個（可切 2 個，每台裝置各自記住）；按鈕直接寫還差多少、要找多少；切到別的分頁購物車不會不見
庫存：長條圖看可賣和預購保留；可篩選快賣完；排序改成獨立模式；商品表單改成面板
訂單：預設只列未取件；有輸入搜尋時會找全部狀態；取件和結帳用同一個收款畫面
場次：可選 9 種幣別、10 個時區。幣別只換符號和現金快捷鍵，不換算售價。電商銷售固定台幣、台北；場次不是台幣時，報表不能把電商一起算
移除：舊格式 CSV 匯出（reporting.js）、public/manifest.webmanifest（打包時本來就會被 vite 產生的蓋掉）
修正：取件、電商登記或作廢之後，庫存頁會重新讀取；商品表單沒改庫存就不寫庫存，不會用舊數字蓋掉
程式：介面文字集中到 src/i18n/strings.js（src/lib/strings.js 併入），新增測試擋寫死的中文；AdminProducts.jsx 拆成 Stock.jsx、Settings.jsx、ProductForm.jsx 和 components/settings/；dateTaipei.js 改名 zonedTime.js
資料庫：Dexie v7，舊場次自動補台幣、台北。備份格式 v7，v3～v6 舊備份照樣能還原；v7 備份不能還原到舊版 App
QA：154 個單元測試全過；375px 瀏覽器實測收銀、訂單、庫存、報表、設定、備份還原、舊資料升級，另測橫放與電腦寬度；打包後的版本在 Netlify 同一套安全標頭下可結帳、匯出 Excel
未測：真手機（安裝、離線、Google 備份）；內建瀏覽器不支援離線功能，沒辦法代測

### 2026-12-27 v2.0.1 修正斗內連結
問題：設定頁的「斗內開發者」連到 ko-fi.com/utakasse，頁面不存在（404）
修正：改成 ko-fi.com/utahime_dev，操作說明書一起改
資料庫與備份格式沒有變
