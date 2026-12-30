import landmarks from '../data/allLandmarks.js'
import terrainAreas from '../data/terrainAreas.js'
import venues from '../data/venues.js'
import { getVenuePlace, limit } from '../places.js'

// 查台灣任何一個地方的海拔和縣市，房子和道路才知道要放在多高
// 做法：把台灣切成 100 公尺的小格子，每一格的高度先算好放在檔案裡，之後查表就好
// 名山和特殊的地形（terrainAreas.js）另外有更細的格子

// 每一格的寬度（公里），以及左上角的位置
const CELL = 0.1
const LEFT = -212
const TOP = -195
const COLUMNS = 3520
const ROWS = 4000

// 檔案裡高度的單位是 0.5 公尺，這樣可以存成整數
const UNIT = 0.5

// 每一公里見方有哪些場館和景點，找附近的場館時才不用全部找一遍
function groupVenues() {
  const groups = {}
  ;[...venues, ...landmarks].forEach((venue) => {
    // 山頂和海邊的石頭要跟著原本的地形，旁邊不能弄平
    if (venue.isNature) {
      return
    }
    const place = getVenuePlace(venue)
    // 旁邊這麼大的範圍是平的（公里）；景點比較密，不用留太多
    const least = landmarks.includes(venue) ? 0 : 60
    const flat = Math.max(venue.radius ?? 0, least) / 1000
    const item = { ...place, venue: venue, flat: flat }

    // 旁邊的格子也要放，場館在格子邊緣時才不會漏掉
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const key = Math.floor(place.x + i) + ',' + Math.floor(place.y + j)
        groups[key] = [...(groups[key] ?? []), item]
      }
    }
  })
  return groups
}

// 檔案裡存的是「比前一格高多少」，這樣檔案比較小；這裡加回真正的高度
function addUp(list) {
  for (let i = 1; i < list.length; i++) {
    list[i] += list[i - 1]
  }
  return list
}

// 下載地形的高度，回傳 { heights, cities, details }
// heights：每一格的高度，details：特別細的地方的高度
// cities：每一格在第幾個縣市（0 是海，1 是第一個縣市）
export async function loadGround() {
  const response = await fetch('taiwan-heights.bin')
  if (!response.ok) {
    throw new Error('地形下載失敗')
  }
  // 檔案有壓縮過，先解壓縮
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()

  // 檔案的順序：全台灣的高度、縣市、每一個特別細的地方；一個高度佔 2 個位元組
  const size = COLUMNS * ROWS
  let start = size * 3
  const details = terrainAreas.map(({ count }) => {
    const part = buffer.slice(start, start + count * count * 2)
    start += count * count * 2
    return addUp(new Int16Array(part))
  })
  return {
    heights: addUp(new Int16Array(buffer.slice(0, size * 2))),
    cities: new Uint8Array(buffer.slice(size * 2, size * 3)),
    details: details,
  }
}

// 用旁邊四格的高度，算出中間的高度（公尺）
// px、py：在第幾格（可以有小數），columns：一排有幾格
function findHeight(heights, columns, px, py) {
  const column = Math.floor(px)
  const row = Math.floor(py)
  const partX = px - column
  const partY = py - row
  const i = row * columns + column
  const top = heights[i] * (1 - partX) + heights[i + 1] * partX
  const bottom =
    heights[i + columns] * (1 - partX) + heights[i + columns + 1] * partX
  return (top * (1 - partY) + bottom * partY) * UNIT
}

// 用下載好的格子做出查高度的工具
export function makeGround({ heights, cities, details }) {
  const venueGroups = groupVenues()

  // 這個位置在第幾個縣市，0 是海
  function getCity(x, y) {
    const column = Math.round((x - LEFT) / CELL)
    const row = Math.round((y - TOP) / CELL)
    if (column < 0 || row < 0 || column >= COLUMNS || row >= ROWS) {
      return 0
    }
    return cities[row * COLUMNS + column]
  }

  // 原本的地形有多高（公尺）
  function getLand(x, y) {
    // 在特別細的地方，就用那裡的格子
    for (let i = 0; i < terrainAreas.length; i++) {
      const { left, top, cell, count } = terrainAreas[i]
      const px = (x - left) / cell
      const py = (y - top) / cell
      if (px >= 0 && py >= 0 && px < count - 1 && py < count - 1) {
        return findHeight(details[i], count, px, py)
      }
    }
    return findHeight(
      heights,
      COLUMNS,
      limit((x - LEFT) / CELL, 0, COLUMNS - 1.01),
      limit((y - TOP) / CELL, 0, ROWS - 1.01),
    )
  }

  // 這個位置的海拔（公尺）
  function getMeters(x, y) {
    let meters = getLand(x, y)

    // 場館的旁邊要弄平，模型才不會一半埋在土裡
    const near = venueGroups[Math.floor(x) + ',' + Math.floor(y)] ?? []
    near.forEach((item) => {
      const distance = Math.hypot(item.x - x, item.y - y)
      const part = limit(2 - distance / item.flat, 0, 1)
      meters = meters * (1 - part) + (item.venue.ground ?? 0) * part
    })
    return meters
  }

  // 這裡的石頭或泥土是什麼顏色：{ color, part }，part 是混多少（0 到 1）
  // 一般的地方回傳 null
  function getRock(x, y) {
    for (const { left, top, cell, count, color, part } of terrainAreas) {
      const size = ((count - 1) * cell) / 2
      const distance = Math.hypot(x - left - size, y - top - size) / size
      if (color && distance < 1) {
        // 越靠近邊緣越淡
        return { color: color, part: part * limit((1 - distance) * 3, 0, 1) }
      }
    }
    return null
  }

  return { getCity, getMeters, getRock }
}
