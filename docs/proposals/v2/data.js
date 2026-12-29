// 範例資料：提案頁的示意稿和「新報表_範例.xlsx」共用，數字才會一致
var DEMO = {
  event: '冬季場_261227', date: '2026-12-27',
  products: [
    { id: 'a', name: '海報A', cat: '海報', price: 220, stock: 5, art: 'poster', c: '#e8927c' },
    { id: 'b', name: '海報B', cat: '海報', price: 220, stock: 12, art: 'poster', c: '#7fa8c9' },
    { id: 'c', name: '海報C', cat: '海報', price: 220, stock: 8, art: 'poster', c: '#c9a24b' },
    { id: 'd', name: '寫真書', cat: '本子', price: 600, stock: 9, art: 'book', c: '#5d7f73' },
    { id: 'e', name: '小卡組', cat: '小物', price: 100, stock: 24, art: 'card', c: '#d98aa5' },
    { id: 'f', name: '立牌A', cat: '小物', price: 350, stock: 6, art: 'stand', c: '#8d86c9' },
    { id: 'g', name: '立牌B', cat: '小物', price: 350, stock: 1, art: 'stand', c: '#e0a05a' },
    { id: 'h', name: '貼紙包', cat: '小物', price: 80, stock: 30, art: 'sticker', c: '#6fb3a5' },
    { id: 'i', name: '明信片', cat: '小物', price: 50, stock: 40, art: 'card', c: '#7c93b8' },
    { id: 'j', name: '徽章A', cat: '小物', price: 60, stock: 0, art: 'badge', c: '#cf7a6a' },
    { id: 'k', name: '徽章B', cat: '小物', price: 60, stock: 15, art: 'badge', c: '#5f9ab0' },
    { id: 'l', name: '帆布袋', cat: '小物', price: 280, stock: 10, art: 'bag', c: '#b99b78' }
  ],
  pre: [
    { id: 1, name: '林小安', last5: '12345', items: [['a', 2], ['d', 1]], paid: 1040 },
    { id: 2, name: '阿澄', last5: '67890', items: [['a', 1], ['f', 1]], paid: 200 },
    { id: 3, name: 'Momo', last5: '24680', items: [['e', 2], ['k', 1]], paid: 260 }
  ],
  // got＝現場收到、before＝場外已收（預購已付或電商）
  tx: [
    { no: 'E001', time: '09:30', ch: '電商', items: [['d', 1], ['e', 1]], pay: '賣貨便', got: 0, before: 700 },
    { no: 'E002', time: '09:32', ch: '電商', items: [['k', 2], ['h', 1]], pay: '蝦皮', got: 0, before: 200 },
    { no: 'R001', time: '10:12', ch: '現場', items: [['a', 1], ['e', 1]], pay: '現金', got: 320, before: 0 },
    { no: 'R002', time: '10:18', ch: '現場', items: [['d', 1]], pay: 'LINE Pay', got: 600, before: 0 },
    { no: 'R003', time: '10:25', ch: '預購', items: [['b', 2]], pay: '已付清', got: 0, before: 440, note: '小雨 13579' },
    { no: 'R004', time: '10:31', ch: '現場', items: [['b', 1], ['c', 1]], disc: 40, discName: '海報任選 2 張 400', pay: '現金', got: 400, before: 0 },
    { no: 'R005', time: '10:40', ch: '現場', items: [['g', 1], ['h', 2]], pay: 'LINE Pay', got: 510, before: 0 },
    { no: 'R006', time: '10:52', ch: '預購', items: [['d', 1], ['f', 1]], pay: '現金', got: 650, before: 300, note: 'Kiki 11223' },
    { no: 'R007', time: '11:05', ch: '現場', items: [['i', 3], ['j', 2]], pay: '現金', got: 270, before: 0 },
    { no: 'R008', time: '11:20', ch: '現場', items: [['l', 1], ['a', 1]], pay: '現金', got: 500, before: 0 }
  ]
};
