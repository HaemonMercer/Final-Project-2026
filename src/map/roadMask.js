import * as THREE from 'three'
import {
  getRoad,
  getRoadHeight,
  getRoadWidth,
  isPath,
  isTunnel,
} from './roads.js'
import { loadTile } from './tileData.js'
import {
  areas,
  getTileX,
  getTileY,
  MAX_DATA_LEVEL,
  toTileX,
  toTileY,
} from './tileMath.js'

// 場館的模型都帶著一塊地板（廣場、草地），有時會蓋住旁邊的馬路
// 這裡把場館附近的馬路畫成一張黑白的小圖：白色是馬路
// 模型的著色器（modelLook.js）看到白色的地方就不畫地板，下面的馬路才看得到

// 圖上 1px 是幾公尺；圖最大幾 px
const PIXEL = 0.5
const MAX_SIZE = 1024

// 馬路兩邊還有一條細細的邊線，所以多挖一點（公尺）
const EDGE = 1

// 這條路是不是畫在地上、而且不能被地板蓋住；步道在廣場上是正常的，不用挖
function isGroundRoad(item) {
  return (
    getRoad(item) &&
    !isPath(item) &&
    item.class !== 'track' &&
    !isTunnel(item) &&
    getRoadHeight(item) === 0
  )
}

// 讀過的圖磚留著（只留地上的馬路），附近的場館就不用再下載一次
const saved = {}

function loadRoads(key) {
  if (!saved[key]) {
    saved[key] = loadTile(key, ['transportation']).then((data) =>
      (data.transportation ?? []).filter(isGroundRoad),
    )
    // 下載失敗的話不要留著，下次才能再試
    saved[key].catch(() => delete saved[key])
  }
  return saved[key]
}

// 做出一個場館的馬路圖，回傳 Promise
// 結果是 { texture, size }，size 是整張圖等於幾公尺；附近沒有馬路就是 null
export async function makeRoadMask(venue) {
  // 圖的中心是場館，要包住整個模型
  const half = venue.radius + 10
  const pixel = Math.max(PIXEL, (half * 2) / MAX_SIZE)
  const size = Math.ceil((half * 2) / pixel)

  // 場館在哪幾張圖磚上（金門、馬祖的模型有移過，但這裡只看和場館差幾公尺，不用移）
  const level = MAX_DATA_LEVEL
  const area = areas[0]
  const x = toTileX(level, venue.lng)
  const y = toTileY(level, venue.lat)
  const placeX = getTileX(area, level, x)
  const placeY = getTileY(area, level, y)
  const tileSize = getTileX(area, level, 1) - getTileX(area, level, 0)
  const far = half / 1000 / tileSize

  const keys = []
  for (let i = Math.floor(x - far); i <= Math.floor(x + far); i++) {
    for (let j = Math.floor(y - far); j <= Math.floor(y + far); j++) {
      keys.push([i, j])
    }
  }
  const tiles = await Promise.all(
    keys.map(([i, j]) => loadRoads(level + '/' + i + '/' + j)),
  )

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  // willReadFrequently：等一下要把整張圖讀回來（getImageData），
  // 先說好的話，瀏覽器就不會把圖放到顯示卡，讀回來才不會讓畫面停住
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.fillStyle = '#000'
  pen.fillRect(0, 0, size, size)
  pen.strokeStyle = '#fff'
  pen.lineCap = 'round'
  pen.lineJoin = 'round'

  // 之後畫的時候用公尺，(0, 0) 是場館
  pen.translate(size / 2, size / 2)
  pen.scale(1 / pixel, 1 / pixel)

  let total = 0
  tiles.forEach((roads, n) => {
    const [i, j] = keys[n]
    // 這張圖磚的左上角離場館幾公尺、整張有幾公尺
    const left = (getTileX(area, level, i) - placeX) * 1000
    const top = (getTileY(area, level, j) - placeY) * 1000
    const width = (getTileX(area, level, i + 1) - placeX) * 1000 - left
    const height = (getTileY(area, level, j + 1) - placeY) * 1000 - top

    roads.forEach((item) => {
      pen.lineWidth = getRoadWidth(item) + EDGE
      pen.beginPath()
      item.lines.forEach((line) => {
        // 順便記下場館附近到底有沒有路，都沒有就不需要這張圖
        let isNear = false
        for (let k = 0; k < line.length; k += 2) {
          const px = left + line[k] * width
          const py = top + line[k + 1] * height
          isNear = isNear || Math.hypot(px, py) < half * 1.5 + 30
          if (k === 0) {
            pen.moveTo(px, py)
          } else {
            pen.lineTo(px, py)
          }
        }
        total += isNear ? 1 : 0
      })
      pen.stroke()
    })
  })

  if (total === 0) {
    return null
  }

  // 只需要一種顏色，所以每個點只留一個數字，比較省記憶體
  const { data } = pen.getImageData(0, 0, size, size)
  const pixels = new Uint8Array(size * size)
  for (let i = 0; i < pixels.length; i++) {
    pixels[i] = data[i * 4]
  }
  const texture = new THREE.DataTexture(
    pixels,
    size,
    size,
    THREE.RedFormat,
    THREE.UnsignedByteType,
  )
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true

  return { texture: texture, size: size * pixel }
}
