import {
  ASPHALT,
  getRoad,
  getRoadHeight,
  getRoadWidth,
  isBuilding,
  isOneWay,
  isPath,
  isRail,
  isTunnel,
} from './roads.js'

// 把一張圖磚畫成圖片：綠地、水、房子的位置、道路
// 畫好的圖片會貼在立體的地形上面

// 圖片的寬度（px）
export const PAINT_SIZE = 512

// 綠地和不同用途的土地；最後兩個數字是十六進位的透明度
const LAND_COLORS = {
  wood: '#94b27a90',
  grass: '#c0d3a4c0',
  farmland: '#dbe0b8a0',
  wetland: '#b7ceb4a0',
  sand: '#eee0b8c0',
  rock: '#cfc9bca0',
  cemetery: '#c9d3b2b0',
  pitch: '#b4cf9ec0',
  track: '#d9b9a0c0',
  playground: '#cfdcb0b0',
  park: '#c0d3a4c0',
}
const TOWN_COLORS = {
  residential: '#ddd4c4a0',
  commercial: '#e2d3c4a0',
  retail: '#e4d3c6a0',
  industrial: '#d5d1c9b0',
  school: '#e6d9bdb0',
  university: '#e6d9bdb0',
  college: '#e6d9bdb0',
  hospital: '#ead2ccb0',
  military: '#d6d3c0a0',
}

// 每條線的範圍，4 個數字一組：左、上、右、下；最後多一組，是全部的線合起來的範圍
// 放大之後，同一張圖磚的資料會切成 64 小張來畫，每畫一張都要知道哪些線在外面；
// 如果每次都把所有的線掃一遍會很慢，所以算過就記下來
// WeakMap：圖磚的資料刪掉時，記在這裡的也會跟著刪掉
const savedBoxes = new WeakMap()

function getBoxes(item) {
  let boxes = savedBoxes.get(item)
  if (!boxes) {
    const count = item.lines.length
    boxes = new Float32Array((count + 1) * 4)
    boxes.set([Infinity, Infinity, -Infinity, -Infinity], count * 4)
    item.lines.forEach((line, n) => {
      let left = Infinity
      let right = -Infinity
      let top = Infinity
      let bottom = -Infinity
      for (let i = 0; i < line.length; i += 2) {
        left = Math.min(left, line[i])
        right = Math.max(right, line[i])
        top = Math.min(top, line[i + 1])
        bottom = Math.max(bottom, line[i + 1])
      }
      boxes.set([left, top, right, bottom], n * 4)
      boxes[count * 4] = Math.min(boxes[count * 4], left)
      boxes[count * 4 + 1] = Math.min(boxes[count * 4 + 1], top)
      boxes[count * 4 + 2] = Math.max(boxes[count * 4 + 2], right)
      boxes[count * 4 + 3] = Math.max(boxes[count * 4 + 3], bottom)
    })
    savedBoxes.set(item, boxes)
  }
  return boxes
}

// 畫到一半要用的另外兩張畫布（路網、車道線），每次都用同一張，不用一直做新的
let roadCanvas = null
let laneCanvas = null

// 把畫布變成 PAINT_SIZE 大小的空白畫布；重新設定寬度，上面的東西和畫筆的設定都會清掉
function clearCanvas(canvas) {
  canvas.width = PAINT_SIZE
  canvas.height = PAINT_SIZE
  return canvas
}

// canvas：要畫在哪一張畫布上，原本的內容會清掉
// data：圖磚的資料，layers：哪些圖層要顯示
// level：第幾級，part：這張圖片是資料裡的哪一塊 { x, y, size }，0 到 1
// images：官方路網的圖片 [{ canvas, x, y, size }]，位置是 0 到 1
export function paintTile(canvas, data, layers, level, part, images) {
  clearCanvas(canvas)
  const pen = canvas.getContext('2d')
  const scale = PAINT_SIZE / part.size
  // 1px 等於幾公尺
  const meters = 36720000 / 2 ** level / PAINT_SIZE

  // 完全在圖片外面的線就不用畫；boxes 是 getBoxes 算好的範圍，n 是第幾條線
  function isOutside(boxes, n, extra) {
    const far = extra / scale
    return (
      boxes[n * 4 + 2] < part.x - far ||
      boxes[n * 4] > part.x + part.size + far ||
      boxes[n * 4 + 3] < part.y - far ||
      boxes[n * 4 + 1] > part.y + part.size + far
    )
  }

  // 整個東西（它全部的線）是不是都在圖片外面
  // 放大之後，一張資料裡大部分的東西都不在這張圖片裡，先用這個跳過比較快
  function isAway(item, extra) {
    return isOutside(getBoxes(item), item.lines.length, extra)
  }

  // 把很多條線加進同一個路徑，之後一次畫完比較快
  function addLines(path, item, extra) {
    const boxes = getBoxes(item)
    item.lines.forEach((line, n) => {
      if (isOutside(boxes, n, extra)) {
        return
      }
      for (let i = 0; i < line.length; i += 2) {
        const x = (line[i] - part.x) * scale
        const y = (line[i + 1] - part.y) * scale
        if (i === 0) {
          path.moveTo(x, y)
        } else {
          path.lineTo(x, y)
        }
      }
    })
  }

  // 塗滿一種顏色；'evenodd' 可以讓中間的洞留空
  function fill(items, color) {
    const inside = items.filter((item) => !isAway(item, 0))
    if (inside.length === 0) {
      return
    }
    const path = new Path2D()
    inside.forEach((item) => addLines(path, item, 0))
    pen.fillStyle = color
    pen.fill(path, 'evenodd')
  }

  // 1. 不同用途的土地和綠地
  //    看全台灣時不畫，才看得清楚哪些縣市有演出
  const lands =
    level < 9 ? [] : [...(data.landuse ?? []), ...(data.landcover ?? [])]
  Object.keys(TOWN_COLORS).forEach((name) => {
    fill(
      lands.filter((item) => item.class === name),
      TOWN_COLORS[name],
    )
  })
  if (layers.parks) {
    // 綠地常常重疊，一個一個畫，重疊的地方才不會變成洞
    lands
      .filter((item) => LAND_COLORS[item.class])
      .forEach((item) => fill([item], LAND_COLORS[item.class]))
  }

  // 2. 海、河流、湖；離得很遠時，海用原本的海面就好
  if (layers.water) {
    ;(data.water ?? [])
      .filter((item) => item.class !== 'ocean' || level >= 12)
      .forEach((item) => {
        fill([item], item.class === 'ocean' ? '#b4d2dc' : '#a5cbd9')
      })

    const path = new Path2D()
    ;(data.waterway ?? [])
      .filter((item) => item.brunnel !== 'tunnel')
      .forEach((item) => addLines(path, item, 4))
    pen.strokeStyle = '#a5cbd9'
    pen.lineWidth = Math.max(5 / meters, 0.8)
    pen.stroke(path)
  }

  // 3. 房子的位置，遠方還看不到立體房子時才知道那裡是市區
  if (layers.buildings && level >= 13) {
    fill(data.building ?? [], '#cdc5b8')
  }

  // 4. 道路
  if (layers.roads) {
    paintRoads()
  }

  // 把一樣的路放在同一組，一次畫完
  // kind：'ground' 在地上、'under' 隧道、'work' 施工中、'bridge' 橋的下面
  function groupRoads() {
    const groups = {}
    ;(data.transportation ?? []).forEach((item) => {
      const road = getRoad(item)
      if (!road || level < road.from) {
        return
      }

      let kind = 'ground'
      if (isBuilding(item)) {
        kind = 'work'
      } else if (isTunnel(item)) {
        // 地下街的走道和地下捷運不是馬路，不畫
        if (isPath(item) || isRail(item)) {
          return
        }
        kind = 'under'
      } else if (level >= 16 && getRoadHeight(item) > 0) {
        // 靠近時已經有立體的橋，地上只留淡淡的影子
        kind = 'bridge'
      }

      // real 是真正的寬度（公尺），width 是畫在圖片上的寬度（px）
      const real = getRoadWidth(item)
      const oneWay = isOneWay(item)
      const name = [kind, item.class, real, oneWay].join(' ')
      groups[name] ??= {
        kind: kind,
        order: road.order - (item.ramp ? 0.5 : 0),
        color: road.color,
        isRoad: !isPath(item) && !isRail(item) && item.class !== 'track',
        lanes: road.lanes && !item.ramp,
        isOneWay: oneWay,
        real: real,
        width: Math.max(real / meters, road.min * (item.ramp ? 0.6 : 1)),
        path: new Path2D(),
      }
      addLines(groups[name].path, item, 30 / meters + 2)
    })
    return Object.values(groups).sort((a, b) => a.order - b.order)
  }

  // 官方的路網畫在最下面，OpenStreetMap 沒有的路才看得到它
  function paintImages(gray) {
    if (images.length === 0) {
      return
    }
    roadCanvas ??= document.createElement('canvas')
    const picture = clearCanvas(roadCanvas)
    const picturePen = picture.getContext('2d')
    picturePen.imageSmoothingQuality = 'high'
    images.forEach(({ canvas: road, x, y, size }) => {
      picturePen.drawImage(
        road,
        x * PAINT_SIZE,
        y * PAINT_SIZE,
        size * PAINT_SIZE,
        size * PAINT_SIZE,
      )
    })

    // 'source-in'：只在有路的地方換顏色
    function setColor(color, alpha) {
      picturePen.globalCompositeOperation =
        alpha < 1 ? 'source-atop' : 'source-in'
      picturePen.globalAlpha = alpha
      picturePen.fillStyle = color
      picturePen.fillRect(0, 0, PAINT_SIZE, PAINT_SIZE)
    }

    // 靠近時，往四個方向各移一點點，畫出路的邊
    if (level >= 14) {
      setColor(level >= 16 ? '#f3efe6' : '#c9c2b4', 1)
      ;[
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ].forEach(([x, y]) => pen.drawImage(picture, x * 0.8, y * 0.8))
    }
    setColor('#fdfcf9', 1)
    setColor(ASPHALT, gray)

    // 遠看時小路很密，畫淡一點，才不會搶過大馬路
    pen.globalAlpha = level >= 14 ? 1 : level === 13 ? 0.75 : 0.55
    pen.drawImage(picture, 0, 0)
    pen.globalAlpha = 1
  }

  function paintRoads() {
    const groups = groupRoads()
    const ground = groups.filter((road) => road.kind === 'ground')
    // order 小於 1 的是步道和產業道路，其他是馬路和鐵路
    const paths = ground.filter((road) => road.order < 1)
    const roads = ground.filter((road) => road.order >= 1)

    // 越靠近，馬路越像柏油的灰色
    const gray = Math.min(Math.max((level - 11) / 3, 0), 1) * 0.85

    function stroke(road, width, color, alpha = 1) {
      pen.globalAlpha = alpha
      pen.strokeStyle = color
      pen.lineWidth = width
      pen.stroke(road.path)
      pen.globalAlpha = 1
    }

    // 先畫步道和產業道路：官方路網也有的話，就會被柏油路蓋過去
    pen.lineJoin = 'round'
    pen.lineCap = 'round'
    paths.forEach((road) => {
      if (road.width > 1.5) {
        stroke(road, road.width + 1.2, '#b3a68a')
      }
    })
    paths.forEach((road) => stroke(road, road.width, road.color))

    paintImages(gray)

    pen.lineCap = 'butt'

    // 隧道和施工中的路用虛線，在地下的比較淡
    groups
      .filter((road) => road.kind === 'under' || road.kind === 'work')
      .forEach((road) => {
        const size = Math.max(road.width, 1)
        pen.setLineDash([size * 1.5 + 2, size + 1.5])
        stroke(road, size + 1, '#a89f8f', 0.55)
        stroke(road, size * 0.7, road.color, 0.75)
      })
    pen.setLineDash([])
    pen.lineCap = 'round'

    groups
      .filter((road) => road.kind === 'bridge')
      .forEach((road) => stroke(road, road.width, '#d5cfc2'))

    // 先畫比較粗的深色邊，再畫中間，路口才會接在一起
    if (level >= 11) {
      roads.forEach((road) => {
        if (road.width > 0.75) {
          const edge = Math.max(0.9, 1.6 / meters)
          stroke(road, road.width + edge, level >= 16 ? '#f3efe6' : '#a8a193')
        }
      })
    }
    roads.forEach((road) => {
      stroke(road, road.width, road.color)
      if (road.isRoad && gray > 0) {
        stroke(road, road.width, ASPHALT, gray)
      }
    })

    // 很近時畫車道線
    if (level >= 16) {
      paintLanes(roads.filter((road) => road.lanes && road.width > 6))
    }
  }

  // 車道線先畫在另一張透明的圖上，把路口裡面的線擦掉，再貼到地圖上
  function paintLanes(roads) {
    laneCanvas ??= document.createElement('canvas')
    const layer = clearCanvas(laneCanvas)
    const layerPen = layer.getContext('2d')
    layerPen.lineJoin = 'round'
    const thin = Math.max(0.25 / meters, 0.6)
    const dash = [4 / meters, 6 / meters]

    // 畫一條線；isEraser 是 true 的時候，變成把畫到的地方擦掉
    function stroke(road, width, color, isEraser) {
      layerPen.globalCompositeOperation = isEraser
        ? 'destination-out'
        : 'source-over'
      layerPen.strokeStyle = color
      layerPen.lineWidth = width
      layerPen.stroke(road.path)
    }

    // 1. 白色的虛線
    roads.forEach((road) => {
      layerPen.setLineDash(dash)
      if (road.isOneWay && road.real < 9) {
        // 比較窄的單行道有兩個車道，中間一條虛線
        stroke(road, thin, '#ffffff')
      } else if (road.isOneWay || road.real > 12) {
        // 單行道分成三個車道；雙向的大馬路，兩個方向各分成兩個車道
        // 先畫一條寬的虛線，再把中間擦掉，就剩下左右兩條
        const apart = road.isOneWay ? road.width / 3 : road.width / 2
        stroke(road, apart + thin, '#ffffff')
        layerPen.setLineDash([])
        stroke(road, apart - thin, '#000000', true)
      }
    })
    layerPen.setLineDash([])

    // 2. 雙向的路，中間有一條黃線，分開兩個方向
    roads
      .filter((road) => !road.isOneWay)
      .forEach((road) => stroke(road, thin, '#f2d58a'))

    // 3. 路口裡面沒有車道線
    layerPen.globalCompositeOperation = 'destination-out'
    findJunctions().forEach(({ x, y, radius }) => {
      layerPen.beginPath()
      layerPen.arc(x, y, radius, 0, Math.PI * 2)
      layerPen.fill()
    })
    pen.drawImage(layer, 0, 0)
  }

  // 找出路口：三段以上的大馬路接在一起的地方
  // 回傳 [{ x, y, radius }]，單位是 px
  function findJunctions() {
    // 1. 這張圖片附近、在地面上的大馬路
    //    每條線是 { points: [x, y, x, y, ...], half: 路寬的一半, box: 範圍 }
    const lines = []
    ;(data.transportation ?? []).forEach((item) => {
      if (isAway(item, 40)) {
        return
      }
      const isPlain =
        getRoad(item)?.lanes &&
        !item.ramp &&
        !isBuilding(item) &&
        !isTunnel(item) &&
        getRoadHeight(item) === 0
      if (!isPlain) {
        return
      }
      const boxes = getBoxes(item)
      item.lines.forEach((line, n) => {
        if (isOutside(boxes, n, 40)) {
          return
        }
        const points = line.map(
          (number, i) => (number - (i % 2 === 0 ? part.x : part.y)) * scale,
        )
        const xs = points.filter((_, i) => i % 2 === 0)
        const ys = points.filter((_, i) => i % 2 === 1)
        lines.push({
          points: points,
          half: getRoadWidth(item) / meters / 2,
          box: [
            Math.min(...xs) - 2,
            Math.min(...ys) - 2,
            Math.max(...xs) + 2,
            Math.max(...ys) + 2,
          ],
        })
      })
    })

    // 兩小段線交叉在哪裡；沒有碰到、或是幾乎平行（同一條路接下去），就是 null
    // 第一段是 a 的第 m 個數字開始的兩個點，第二段是 b 的第 n 個數字開始的兩個點
    function findCross(a, m, b, n) {
      const ax = a[m]
      const ay = a[m + 1]
      const abx = a[m + 2] - ax
      const aby = a[m + 3] - ay
      const cx = b[n]
      const cy = b[n + 1]
      const cdx = b[n + 2] - cx
      const cdy = b[n + 3] - cy
      const longA = Math.hypot(abx, aby)
      const longC = Math.hypot(cdx, cdy)
      const turn = abx * cdy - aby * cdx
      if (
        longA < 0.01 ||
        longC < 0.01 ||
        Math.abs(turn) < longA * longC * 0.25
      ) {
        return null
      }
      // 交叉的點在第一段的幾分之幾（t）、第二段的幾分之幾（u）
      const t = ((cx - ax) * cdy - (cy - ay) * cdx) / turn
      const u = ((cx - ax) * aby - (cy - ay) * abx) / turn
      // 差 1.5px 以內都算碰到
      const farA = 1.5 / longA
      const farC = 1.5 / longC
      if (t < -farA || t > 1 + farA || u < -farC || u > 1 + farC) {
        return null
      }
      return { x: ax + abx * t, y: ay + aby * t }
    }

    // 一條線從這個點伸出去幾段：在線的兩頭是 1 段，在中間是 2 段
    function countArms({ points }, { x, y }) {
      const isEnd =
        Math.hypot(points[0] - x, points[1] - y) < 2 ||
        Math.hypot(points.at(-2) - x, points.at(-1) - y) < 2
      return isEnd ? 1 : 2
    }

    // 2. 找出線和線碰在一起的地方；arms 記下每條線在這裡有幾段
    const spots = []
    lines.forEach((a, i) => {
      lines.slice(i + 1).forEach((b) => {
        const isFar =
          a.box[0] > b.box[2] ||
          a.box[2] < b.box[0] ||
          a.box[1] > b.box[3] ||
          a.box[3] < b.box[1]
        if (isFar) {
          return
        }
        for (let m = 0; m < a.points.length - 2; m += 2) {
          for (let n = 0; n < b.points.length - 2; n += 2) {
            const point = findCross(a.points, m, b.points, n)
            if (!point) {
              continue
            }
            // 很近的算同一個路口
            let spot = spots.find(
              (one) => Math.hypot(one.x - point.x, one.y - point.y) < 3,
            )
            if (!spot) {
              spot = { ...point, arms: new Map(), half: 0 }
              spots.push(spot)
            }
            ;[a, b].forEach((line) => {
              const arms = Math.max(
                spot.arms.get(line) ?? 0,
                countArms(line, point),
              )
              spot.arms.set(line, arms)
            })
            spot.half = Math.max(spot.half, a.half, b.half)
          }
        }
      })
    })

    // 3. 只有兩段的是同一條路換了名字，不是路口
    return spots
      .filter((spot) => {
        const total = [...spot.arms.values()].reduce((sum, arm) => sum + arm, 0)
        return total >= 3
      })
      .map(({ x, y, half }) => ({ x, y, radius: half + 2 / meters }))
  }
}
