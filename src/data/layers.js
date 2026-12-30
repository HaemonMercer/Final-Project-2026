// 台灣地圖的圖層；id 對應 VenueMap.jsx 裡 layers 的欄位
// symbol：圖例要畫什麼，樣子寫在 App.css 的 .symbol-...
export const taiwanLayers = [
  { id: 'titles', name: '演出數量', symbol: 'title' },
  { id: 'venues', name: '所有場館（選縣市後出現）', symbol: 'venue' },
  { id: 'names', name: '縣市名稱', symbol: 'text' },
  { id: 'lines', name: '經緯線', symbol: 'line' },
  { id: 'models', name: '3D 模型（選縣市後出現）', symbol: 'none' },
]

// 放大到看得到街道時的圖層
export const streetLayers = [
  { id: 'models', name: '場館和景點 3D 模型', symbol: 'none' },
  { id: 'buildings', name: '立體房子', symbol: 'building' },
  { id: 'roads', name: '道路、橋和隧道', symbol: 'road' },
  { id: 'parks', name: '公園綠地', symbol: 'park' },
  { id: 'water', name: '海和水面', symbol: 'water' },
  { id: 'labels', name: '地名、路名和車站', symbol: 'text' },
]
