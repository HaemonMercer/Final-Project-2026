import { findBuildings } from './buildingData.js'
import { makeGround } from './ground.js'
import { getRoadHeight } from './roads.js'
import { loadTile } from './tileData.js'
import { areas } from './tileMath.js'

// 這個檔案在背景執行（Web Worker），和畫面分開，所以算很久也不會卡住
// 收到的第一個訊息是地形的高度，之後每個訊息是要蓋哪一張圖磚的房子
let ground = null

// 下載過的道路；高架橋要知道旁邊的圖磚怎麼接，同一張會用到很多次
const roads = {}

function loadRoads(level, x, y) {
  const key = [level, x, y].join('/')
  if (!roads[key]) {
    // 太多時刪掉最早的
    const names = Object.keys(roads)
    if (names.length > 80) {
      delete roads[names[0]]
    }
    roads[key] = loadTile(key, ['transportation'])
      .then((data) =>
        (data.transportation ?? []).filter((item) => getRoadHeight(item) > 0),
      )
      .catch((error) => {
        delete roads[key]
        throw error
      })
  }
  return roads[key]
}

self.onmessage = async (event) => {
  const { heights, key, areaNumber } = event.data
  if (heights) {
    ground = makeGround(event.data)
    return
  }

  try {
    const data = await loadTile(key, [
      'building',
      'housenumber',
      'landcover',
      'landuse',
      'transportation',
      'water',
    ])
    const [level, x, y] = key.split('/').map(Number)

    // 這張和旁邊 8 張圖磚的高架道路；moveX、moveY 是往右、往下幾張
    const moves = [-1, 0, 1].flatMap((moveX) =>
      [-1, 0, 1].map((moveY) => ({ moveX, moveY })),
    )
    const blocks = await Promise.all(
      moves.map(async (move) => ({
        ...move,
        roads: await loadRoads(level, x + move.moveX, y + move.moveY),
      })),
    )
    const area = areas[areaNumber]
    const result = findBuildings(data, area, x, y, ground, blocks)

    // 第二個參數：直接把資料交出去，不用複製一份
    // 每一格的牆、屋頂，還有橋面，裡面都是好幾個陣列；marks 只是幾個數字，不用交
    const { cells, decks, sides } = result
    const parts = [
      ...cells.flatMap((cell) => [cell.walls, cell.corridors, cell.roofs]),
      decks,
      sides,
    ]
    const arrays = parts
      .flatMap(Object.values)
      .filter((value) => ArrayBuffer.isView(value))
    const trees = cells.map((cell) => cell.trees)
    self.postMessage(
      { key, result },
      [...arrays, ...trees].map((array) => array.buffer),
    )
  } catch {
    self.postMessage({ key, result: null })
  }
}
