import { Color } from 'three'
import {
  ASPHALT,
  getRoad,
  getRoadHeight,
  getRoadWidth,
  isPath,
  isRail,
} from './roads.js'

// 算出高架道路、橋、天橋和高架捷運的形狀，單位是公尺，(0, 0) 是圖磚的左上角
// 圖磚只有說哪一段是橋、在第幾層，沒有說多高，所以橋頭的斜坡要自己算

// 一條路切成很多小段，每段最多幾公尺，才能慢慢變高
const STEP = 12
// 橋面有多厚、每隔幾公尺一根橋墩
const THICK = 1.3
const PILLAR_SPACE = 36

// 每走 1 公尺最多上升幾公尺：汽車的坡比較緩，天橋是樓梯所以很陡
function getSlope(item) {
  if (isPath(item)) {
    return 0.6
  }
  return isRail(item) ? 0.05 : 0.08
}

// 把很多條路接成一個網路，點（nodes）和點之間的線（edges）
// blocks：這張圖磚和旁邊 8 張 [{ roads, moveX, moveY }]，路才不會在邊界斷掉
function makeNetwork(blocks, width, height) {
  const nodes = []
  const edges = []
  const roads = []

  // 位置差不多（1.5 公尺內）的點算同一個，用格子找比較快
  const cells = {}
  const getKey = (x, y) => Math.floor(x / 3) + ',' + Math.floor(y / 3)
  function findNode(x, y, far, skip) {
    let best = null
    let bestDistance = far
    const range = Math.ceil(far / 3)
    for (let i = -range; i <= range; i++) {
      for (let j = -range; j <= range; j++) {
        ;(cells[getKey(x + i * 3, y + j * 3)] ?? []).forEach((node) => {
          const distance = Math.hypot(node.x - x, node.y - y)
          if (distance < bestDistance && !skip?.includes(node)) {
            best = node
            bestDistance = distance
          }
        })
      }
    }
    return best
  }
  function addNode(x, y, high) {
    let node = findNode(x, y, 1.5)
    if (!node) {
      node = { x, y, high, count: 0, road: null }
      nodes.push(node)
      const key = getKey(x, y)
      cells[key] ??= []
      cells[key].push(node)
    }
    // 兩層不一樣高的路接在一起，用比較低的
    node.high = Math.min(node.high, high)
    return node
  }

  blocks.forEach(({ roads: items, moveX, moveY }) => {
    items.forEach((item) => {
      const high = getRoadHeight(item)
      if (high === 0) {
        return
      }
      item.lines.forEach((line) => {
        let road = null
        for (let i = 2; i < line.length; i += 2) {
          const ax = line[i - 2]
          const ay = line[i - 1]
          const dx = line[i] - ax
          const dy = line[i + 1] - ay

          // 在圖磚的邊界切開，超出去的由旁邊那張負責，才不會重複
          const cuts = [0, 1]
          ;[-ax / dx, (1 - ax) / dx, -ay / dy, (1 - ay) / dy].forEach((cut) => {
            if (cut > 0 && cut < 1) {
              cuts.push(cut)
            }
          })
          cuts.sort((a, b) => a - b)

          cuts.slice(1).forEach((end, number) => {
            const start = cuts[number]
            const middleX = ax + (dx * (start + end)) / 2
            const middleY = ay + (dy * (start + end)) / 2
            if (middleX < 0 || middleX > 1 || middleY < 0 || middleY > 1) {
              road = null
              return
            }

            const long = Math.hypot(dx * width, dy * height) * (end - start)
            const count = Math.max(Math.ceil(long / STEP), 1)
            for (let n = road ? 1 : 0; n <= count; n++) {
              const part = start + ((end - start) * n) / count
              const node = addNode(
                (ax + dx * part + moveX) * width,
                (ay + dy * part + moveY) * height,
                high,
              )
              if (!road) {
                const isMine = moveX === 0 && moveY === 0
                road = { item, nodes: [node], isMine }
                roads.push(road)
              } else if (node !== road.nodes.at(-1)) {
                const last = road.nodes.at(-1)
                edges.push({ a: last, b: node, slope: getSlope(item) })
                last.count += 1
                node.count += 1
                road.nodes.push(node)
              }
              node.road = road
            }
          })
        }
      })
    })
  })

  return { nodes, edges, roads, findNode }
}

// 重複調整每一段兩邊的點，直到都不用再改；change 有改東西時回傳 true
function repeat(edges, change) {
  let isChanged = true
  for (let i = 0; i < 300 && isChanged; i++) {
    isChanged = false
    const list = i % 2 === 0 ? edges : edges.toReversed()
    list.forEach((edge) => {
      isChanged = change(edge.a, edge.b, edge) || isChanged
      isChanged = change(edge.b, edge.a, edge) || isChanged
    })
  }
}

// 算出每個點的高度 y
function findHeights({ nodes, edges, findNode }, width, height, getMeters) {
  // 1. 只有連到一段路的點是路的盡頭
  nodes
    .filter((node) => node.count === 1)
    .forEach((node) => {
      // 旁邊有別的高架道路，就是匝道接到主線
      const near = findNode(node.x, node.y, 9, node.road.nodes)
      if (near) {
        edges.push({ a: node, b: near, slope: 0.08 })
        return
      }
      // 不然就是橋頭，要接到地面；太遠的地方沒有資料，不能算是盡頭
      const isFar =
        node.x < 5 - width ||
        node.y < 5 - height ||
        node.x > width * 2 - 5 ||
        node.y > height * 2 - 5
      if (!isFar) {
        node.high = 0
        node.isEnd = true
      }
    })

  edges.forEach((edge) => {
    const { a, b } = edge
    edge.rise = Math.hypot(a.x - b.x, a.y - b.y) * edge.slope
  })

  // 2. 從橋頭慢慢變高：每個點不能比旁邊的點高太多
  repeat(edges, (a, b, { rise }) => {
    if (a.high <= b.high + rise + 0.01) {
      return false
    }
    a.high = b.high + rise
    return true
  })

  // 3. 加上地形的高度；經過山谷時橋面不會跟著掉下去，也是每次差一點點
  nodes.forEach((node) => {
    node.ground = getMeters(node.x, node.y)
    node.y3d = node.ground + node.high
  })
  repeat(edges, (a, b, { rise }) => {
    if (a.isEnd || a.y3d >= b.y3d - rise - 0.01) {
      return false
    }
    a.y3d = b.y3d - rise
    return true
  })
}

// 回傳 { decks, sides }：橋面（有車道線）、橋的側面和橋墩
// makeCollector 在 buildingData.js，用來收集很多個面
export function findBridges(blocks, width, height, getMeters, makeCollector) {
  const decks = makeCollector()
  const sides = makeCollector()
  const network = makeNetwork(blocks, width, height)
  findHeights(network, width, height, getMeters)

  const deckColor = new Color()
  const sideColor = new Color('#b9b4aa')

  // 一個四邊形；points 是四個角 [x, y, z]
  function addFace(points, nx, ny, nz) {
    const first = sides.getCount()
    points.forEach(([x, y, z]) => {
      sides.addPoint(x, y, z, nx, ny, nz, sideColor, 0, 0)
    })

    // 三個角的順序決定正面朝哪裡，要和 (nx, ny, nz) 同一邊才照得到太陽
    const [a, b, c] = points
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const isFront =
      (uy * vz - uz * vy) * nx +
        (uz * vx - ux * vz) * ny +
        (ux * vy - uy * vx) * nz >
      0
    const order = isFront ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
    sides.addTriangle(...order.slice(0, 3).map((i) => first + i))
    sides.addTriangle(...order.slice(3).map((i) => first + i))
  }

  network.roads
    .filter((road) => road.isMine && road.nodes.length > 1)
    .forEach(({ item, nodes }) => {
      const half = getRoadWidth(item) / 2
      const { order, color, lanes } = getRoad(item)
      // 重要的路高一點點，兩條路重疊的地方才不會閃爍
      const lift = 0.25 + order * 0.06
      deckColor.set(isRail(item) ? '#a8a49b' : isPath(item) ? '#e4ddcf' : color)
      if (!isRail(item) && !isPath(item)) {
        deckColor.lerp(new Color(ASPHALT), 0.7)
      }
      // 圖片分成三格：有車道線的路、小路、鐵軌（看 bridges.js）
      const column = isRail(item) ? 2 : lanes && !item.ramp ? 0 : 1

      // 1. 每個點左右兩邊的位置
      let distance = 0
      const rows = nodes.map((node, i) => {
        const before = nodes[Math.max(i - 1, 0)]
        const after = nodes[Math.min(i + 1, nodes.length - 1)]
        const long = Math.hypot(after.x - before.x, after.y - before.y) || 1
        const sideX = -(after.y - before.y) / long
        const sideY = (after.x - before.x) / long
        if (i > 0) {
          distance += Math.hypot(node.x - before.x, node.y - before.y)
        }
        const y = node.y3d + lift
        return {
          node,
          y,
          sideX,
          sideY,
          distance,
          left: [node.x - sideX * half, node.y - sideY * half],
          right: [node.x + sideX * half, node.y + sideY * half],
        }
      })

      // 2. 橋面
      const first = decks.getCount()
      rows.forEach(({ left, right, y, distance: far }) => {
        const u = column / 3
        decks.addPoint(
          left[0],
          y,
          left[1],
          0,
          1,
          0,
          deckColor,
          u + 0.01,
          far / 12,
        )
        decks.addPoint(
          right[0],
          y,
          right[1],
          0,
          1,
          0,
          deckColor,
          u + 0.323,
          far / 12,
        )
      })
      for (let i = 0; i < rows.length - 1; i++) {
        const a = first + i * 2
        decks.addTriangle(a, a + 1, a + 2)
        decks.addTriangle(a + 1, a + 3, a + 2)
      }

      // 3. 兩邊的側面和下面；側面比橋面高一點，像矮護欄
      const rail = isPath(item) ? 1 : 0.7
      rows.slice(1).forEach((b, i) => {
        const a = rows[i]
        const corner = (row, side, y) => [row[side][0], row.y + y, row[side][1]]
        ;['left', 'right'].forEach((side) => {
          const sign = side === 'left' ? -1 : 1
          addFace(
            [
              corner(a, side, rail),
              corner(b, side, rail),
              corner(b, side, -THICK),
              corner(a, side, -THICK),
            ],
            a.sideX * sign,
            0,
            a.sideY * sign,
          )
        })
        addFace(
          [
            corner(a, 'left', -THICK),
            corner(b, 'left', -THICK),
            corner(b, 'right', -THICK),
            corner(a, 'right', -THICK),
          ],
          0,
          -1,
          0,
        )
      })

      // 4. 橋墩，夠高的地方才有
      let next = PILLAR_SPACE / 2
      rows.forEach(({ node, y, sideX, sideY, distance: far }) => {
        if (far < next) {
          return
        }
        next = far + PILLAR_SPACE - STEP / 2
        const top = y - THICK
        if (top - node.ground < 3) {
          return
        }
        const wide = Math.min(half * 0.45, 2.2)
        const deep = Math.min(half * 0.4, 1)
        const corners = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => [
          node.x + sideX * wide * i + sideY * deep * j,
          node.y + sideY * wide * i - sideX * deep * j,
        ])
        corners.forEach((a, i) => {
          const b = corners[(i + 1) % 4]
          const nx = (a[0] + b[0]) / 2 - node.x
          const nz = (a[1] + b[1]) / 2 - node.y
          const long = Math.hypot(nx, nz)
          addFace(
            [
              [a[0], top, a[1]],
              [b[0], top, b[1]],
              [b[0], node.ground - 3, b[1]],
              [a[0], node.ground - 3, a[1]],
            ],
            nx / long,
            0,
            nz / long,
          )
        })
      })
    })

  return { decks: decks.finish(), sides: sides.finish() }
}
