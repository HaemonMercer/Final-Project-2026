import counties from '../data/counties.json'

// 街道圖磚的編號和位置
// 整個世界在第 0 級是 1 張，每多 1 級，一張就切成 4 張

// 資料最細只到第 14 級，一張大約 2.2 公里寬
export const MAX_DATA_LEVEL = 14

// 一張圖磚的房子和樹再切成 2 × 2 格，每一格分開畫（大約 1.1 公里寬）
// 相機看不到的那幾格就不用畫，離得遠的那幾格可以畫得簡單一點（看 viewLayers.js）
// 不能切太細：每多一格，顯示卡就要多畫幾次，切成 4 × 4 格反而比較慢
export const BUILDING_CELLS = 2

// 圖磚的編號換成經緯度，x、y 可以有小數
export function toLng(level, x) {
  return (x / 2 ** level) * 360 - 180
}

export function toLat(level, y) {
  const angle = Math.PI * (1 - (2 * y) / 2 ** level)
  return (Math.atan(Math.sinh(angle)) * 180) / Math.PI
}

// 經緯度換成圖磚的編號
export function toTileX(level, lng) {
  return ((lng + 180) / 360) * 2 ** level
}

export function toTileY(level, lat) {
  const angle = (lat * Math.PI) / 180
  return ((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * 2 ** level
}

// 圖磚分三個地方：台灣和澎湖、金門、馬祖
// 金門和馬祖在地圖上移近了，所以要各自移動
export const areas = [
  // box 是左、上、右、下（公里），要包住最北邊的富貴角（-188）
  { county: null, moveX: 0, moveY: 0, box: [-170, -200, 135, 205] },
  ...counties
    .filter((county) => county.frame)
    .map((county) => {
      const [left, top, width, height] = county.frame
      return {
        county: county,
        moveX: county.moveX,
        moveY: county.moveY,
        box: [left, top, left + width, top + height],
      }
    }),
]

// 某個位置在哪一區
export function findArea(x, y) {
  return (
    areas.find(
      ({ county, box }) =>
        county && x > box[0] && x < box[2] && y > box[1] && y < box[3],
    ) ?? areas[0]
  )
}

// 圖磚的編號換成地圖上的位置（公里），計算方法和 map3d.js 一樣
export function getTileX(area, level, x) {
  return (toLng(level, x) - 120.95) * 102 + area.moveX
}

export function getTileY(area, level, y) {
  return (23.6 - toLat(level, y)) * 110.8 + area.moveY
}
