import undergrounds from '../data/undergrounds.json'
import { MAX_DATA_LEVEL, toTileX, toTileY } from './tileMath.js'

// 圖磚沒有說房子在地上還是地下，捷運站和地下街會被當成一般的房子
// undergrounds.json 是在地下的建築，points 是每個角落的 [經度, 緯度]
// 如果一棟房子的角落幾乎都在裡面，它就是地下建築，不要蓋出來

// 一張圖磚分成 2200 格，一格大約 1 公尺
const SIZE = 2200

// 所有地下建築的角落，名稱是第幾格，例如 '30212345,15412345'
const corners = new Set()
undergrounds.forEach(({ points }) => {
  points.forEach(([lng, lat]) => {
    const x = Math.round(toTileX(MAX_DATA_LEVEL, lng) * SIZE)
    const y = Math.round(toTileY(MAX_DATA_LEVEL, lat) * SIZE)
    // 圖磚的位置會有一點誤差，所以旁邊的格子也算
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        corners.add(x + i + ',' + (y + j))
      }
    }
  })
})

// 用外圍的面積分辨：正的是房子，負的是房子中間的洞
function getSize(line) {
  let size = 0
  for (let i = 0; i < line.length; i += 2) {
    const next = (i + 2) % line.length
    size += line[i] * line[next + 1] - line[next] * line[i + 1]
  }
  return size
}

function isUnderground(line, level, x, y) {
  const scale = 2 ** (MAX_DATA_LEVEL - level) * SIZE
  let total = 0
  let count = 0
  for (let i = 0; i < line.length; i += 2) {
    // 超出圖磚的部分被切掉了，切出來的角不是真的角落，不算
    const isInTile =
      line[i] >= 0 && line[i] <= 1 && line[i + 1] >= 0 && line[i + 1] <= 1
    if (isInTile) {
      const cornerX = Math.round((x + line[i]) * scale)
      const cornerY = Math.round((y + line[i + 1]) * scale)
      total += 1
      count += corners.has(cornerX + ',' + cornerY) ? 1 : 0
    }
  }
  return total > 0 && count / total >= 0.8
}

// 把地下建築拿掉，回傳剩下的房子；level、x、y 是圖磚的編號
export function removeUnderground(buildings, level, x, y) {
  return buildings.map((item) => {
    // 洞跟在房子的後面，房子拿掉時，它的洞也要一起拿掉
    let isHidden = false
    const lines = item.lines.filter((line) => {
      if (getSize(line) > 0) {
        isHidden = isUnderground(line, level, x, y)
      }
      return !isHidden
    })
    return { ...item, lines }
  })
}
