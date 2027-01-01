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

// 把地圖切成 250 公尺的小格子，記下每一格會被哪些場館和景點弄平
// 查高度時只要看那一格，不用把附近幾公里的場館全部算一遍
// （查高度一秒鐘會做幾十萬次，這裡慢的話整個地圖都會卡）
const GROUP_CELL = 0.25

// 把地圖切成 2 公里的大格子，記下哪幾格碰得到特別細的地方（terrainAreas.js）
// 大部分的格子都碰不到，查高度時就不用把 30 個地方全部比一遍
const BIG_CELL = 2
const BIG_COLUMNS = Math.ceil((COLUMNS * CELL) / BIG_CELL)
const BIG_ROWS = Math.ceil((ROWS * CELL) / BIG_CELL)

// 第幾欄、第幾列合成一個數字，當成 Map 的名稱；加 4000 是為了不要有負數
function getGroupKey(column, row) {
  return (column + 4000) * 10000 + row + 4000
}

function groupVenues() {
  const groups = new Map()
  ;[...venues, ...landmarks].forEach((venue) => {
    // 山頂和海邊的石頭要跟著原本的地形，旁邊不能弄平
    if (venue.isNature) {
      return
    }
    const place = getVenuePlace(venue)
    // 旁邊這麼大的範圍是平的（公里）；景點比較密，不用留太多
    const least = landmarks.includes(venue) ? 0 : 60
    const flat = Math.max(venue.radius ?? 0, least) / 1000
    if (flat === 0) {
      return
    }
    const item = { x: place.x, y: place.y, ground: venue.ground ?? 0, flat }

    // 離場館 flat 的 2 倍以內才會被弄平，碰得到的格子都要記
    const far = flat * 2
    const lastColumn = Math.floor((place.x + far) / GROUP_CELL)
    const lastRow = Math.floor((place.y + far) / GROUP_CELL)
    for (
      let column = Math.floor((place.x - far) / GROUP_CELL);
      column <= lastColumn;
      column++
    ) {
      for (
        let row = Math.floor((place.y - far) / GROUP_CELL);
        row <= lastRow;
        row++
      ) {
        const key = getGroupKey(column, row)
        if (!groups.has(key)) {
          groups.set(key, [])
        }
        groups.get(key).push(item)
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

  // 特別細的地方，先算好右邊和下面到哪裡，查的時候比較快
  const detailAreas = terrainAreas.map((area, i) => ({
    left: area.left,
    top: area.top,
    right: area.left + (area.count - 1) * area.cell,
    bottom: area.top + (area.count - 1) * area.cell,
    cell: area.cell,
    count: area.count,
    heights: details[i],
  }))

  // 每一個大格子有沒有碰到特別細的地方：1 是有，0 是沒有
  const hasDetail = new Uint8Array(BIG_COLUMNS * BIG_ROWS)
  detailAreas.forEach((area) => {
    const lastColumn = Math.floor((area.right - LEFT) / BIG_CELL)
    const lastRow = Math.floor((area.bottom - TOP) / BIG_CELL)
    for (
      let row = Math.floor((area.top - TOP) / BIG_CELL);
      row <= lastRow;
      row++
    ) {
      for (
        let column = Math.floor((area.left - LEFT) / BIG_CELL);
        column <= lastColumn;
        column++
      ) {
        const isInside =
          column >= 0 && row >= 0 && column < BIG_COLUMNS && row < BIG_ROWS
        if (isInside) {
          hasDetail[row * BIG_COLUMNS + column] = 1
        }
      }
    }
  })

  // 石頭或泥土有特別顏色的地方，只有幾個
  const rockAreas = terrainAreas.filter((area) => area.color)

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
    // 先看這個位置的大格子有沒有碰到特別細的地方，沒有就不用一個一個比
    // 在大格子的範圍外面時（很遠的海上）不確定，所以照樣比
    const column = Math.floor((x - LEFT) / BIG_CELL)
    const row = Math.floor((y - TOP) / BIG_CELL)
    const isOutside =
      column < 0 || row < 0 || column >= BIG_COLUMNS || row >= BIG_ROWS
    if (isOutside || hasDetail[row * BIG_COLUMNS + column] === 1) {
      // 在特別細的地方，就用那裡的格子
      for (let i = 0; i < detailAreas.length; i++) {
        const area = detailAreas[i]
        if (
          x >= area.left &&
          y >= area.top &&
          x < area.right &&
          y < area.bottom
        ) {
          return findHeight(
            area.heights,
            area.count,
            (x - area.left) / area.cell,
            (y - area.top) / area.cell,
          )
        }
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
    const near = venueGroups.get(
      getGroupKey(Math.floor(x / GROUP_CELL), Math.floor(y / GROUP_CELL)),
    )
    if (near) {
      for (let i = 0; i < near.length; i++) {
        const item = near[i]
        const distance = Math.hypot(item.x - x, item.y - y)
        const part = limit(2 - distance / item.flat, 0, 1)
        meters = meters * (1 - part) + item.ground * part
      }
    }
    return meters
  }

  // 這裡的石頭或泥土是什麼顏色：{ color, part }，part 是混多少（0 到 1）
  // 一般的地方回傳 null
  function getRock(x, y) {
    for (const { left, top, cell, count, color, part } of rockAreas) {
      const size = ((count - 1) * cell) / 2
      const distance = Math.hypot(x - left - size, y - top - size) / size
      if (distance < 1) {
        // 越靠近邊緣越淡
        return { color: color, part: part * limit((1 - distance) * 3, 0, 1) }
      }
    }
    return null
  }

  // 這個範圍（左、上、右、下）有沒有碰到石頭顏色特別的地方
  // 大部分的圖磚都沒有，整張就不用一個點一個點查 getRock
  function hasRock(left, top, right, bottom) {
    return rockAreas.some((area) => {
      const size = (area.count - 1) * area.cell
      return (
        left < area.left + size &&
        right > area.left &&
        top < area.top + size &&
        bottom > area.top
      )
    })
  }

  return { getCity, getMeters, getRock, hasRock }
}
