import { ShapeUtils, Vector2, Vector3, Color } from 'three'
import landmarks from '../data/allLandmarks.js'
import venueAreas from '../data/venueAreas.json'
import venues from '../data/venues.js'
import { getVenuePlace } from '../places.js'
import { findBridges } from './bridgeData.js'
import { getRoad, getRoadWidth, isRail, isTunnel } from './roads.js'
import {
  BUILDING_CELLS,
  getTileX,
  getTileY,
  MAX_DATA_LEVEL,
} from './tileMath.js'
import { HOUSE_LEVELS } from './viewLayers.js'

// 算出一張圖磚裡的立體房子和樹，單位是公尺，(0, 0) 是圖磚的左上角
// 計算很多，所以在背景執行（buildingWorker.js），畫面才不會停頓

// 房子牆壁和屋頂的顏色，屋頂的最後兩個是鐵皮屋
const WALLS = [
  '#efe9de',
  '#e3dccf',
  '#d8d3ca',
  '#e6d9c6',
  '#cfc8bd',
  '#d9c0ab',
  '#dfe1de',
]
const ROOFS = ['#cdc7bc', '#c2bdb4', '#d6d0c4', '#b8b4ac', '#8fa99b', '#b98573']

// 校舍的牆壁和屋頂；中小學整個學校一樣，大學每一棟不一樣
const SCHOOL_WALLS = [
  '#f1e7d3',
  '#ead2b2',
  '#e6d6be',
  '#dcb79b',
  '#ece3d6',
  '#dde2d8',
  '#cf9a80',
]
const SCHOOL_ROOFS = ['#c9c5bc', '#bdb8ae', '#a5b8a6', '#bf8b78']

// 一張圖磚最多種幾棵樹、最多補幾棟門牌的房子
const MAX_TREES = 1500
const MAX_HOUSES = 5000

// 用來檢查「這裡有沒有房子」的格子，一邊有幾格（一格大約 2 公尺）
const MASK_SIZE = 1024

// 用編號算出 0 到 1 的數字，看起來像隨機，但是每次都一樣
function getRandom(number) {
  const value = Math.sin(number * 127.1 + 311.7) * 43758.5453
  return value - Math.floor(value)
}

// 收集很多個面，最後合在一起畫，才不會卡
function makeCollector() {
  const positions = []
  const normals = []
  const colors = []
  const uvs = []
  const indexes = []
  // 每蓋完一種大小的房子，就記下 indexes 用到哪裡（看 mark）
  const marks = []

  return {
    // 目前有幾個角
    getCount: () => positions.length / 3,

    addPoint(x, y, z, normalX, normalY, normalZ, color, u, v) {
      positions.push(x, y, z)
      normals.push(normalX * 127, normalY * 127, normalZ * 127)
      colors.push(color.r * 255, color.g * 255, color.b * 255)
      uvs.push(u, v)
    },

    addTriangle(a, b, c) {
      indexes.push(a, b, c)
    },

    // 房子是從大到小蓋的：每蓋完一種大小，就記下現在放到哪裡
    // 離得遠的時候只畫前面那一段，後面比較小的房子就不用畫
    mark() {
      marks.push(indexes.length)
    },

    // 變成顯示卡看得懂的格式；顏色和方向不用很精細，1 個 byte 就好
    finish() {
      return {
        positions: new Float32Array(positions),
        normals: new Int8Array(normals),
        colors: new Uint8Array(colors),
        uvs: new Float32Array(uvs),
        indexes: new Uint32Array(indexes),
        marks: marks,
      }
    },
  }
}

// 地圖上大多數的房子沒有寫高度，就用房子的大小推測
// area 是佔地幾平方公尺，round 是繞一圈幾公尺
function guessHeight(area, round, number) {
  const random = getRandom(number + 0.31)
  // 又長又窄的是迴廊、圍牆或車棚，不會是高樓
  if (round > 160 && area / round < 5) {
    return 5
  }
  if (area < 45) {
    return 3.3 + random * 3.5
  }
  if (area < 260) {
    // 透天厝，2 到 4 層樓
    return 7 + Math.floor(random * 3) * 3.3
  }
  if (area < 1100) {
    return 10 + Math.floor(random * 4) * 3.3
  }
  return 8 + random * 7
}

// 多邊形的面積，正負代表方向
const getArea = ShapeUtils.area

// 某個點有沒有在多邊形裡面
function isInside(points, x, y) {
  let result = false
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]
    if (
      a.y > y !== b.y > y &&
      x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)
    ) {
      result = !result
    }
  })
  return result
}

// data：第 14 級的圖磚資料，x、y：圖磚的編號，area：台灣、金門或馬祖
// ground：查高度的工具
// blocks：這張和旁邊 8 張圖磚的道路，用來算高架橋（看 bridgeData.js）
// 回傳 { cells, decks, sides }，由 buildings.js 變成 3D
// cells 是切成的每一格，各有自己的 { walls, corridors, roofs, trees }
export function findBuildings(data, area, x, y, ground, blocks) {
  const left = getTileX(area, MAX_DATA_LEVEL, x)
  const top = getTileY(area, MAX_DATA_LEVEL, y)
  const width = (getTileX(area, MAX_DATA_LEVEL, x + 1) - left) * 1000
  const height = (getTileY(area, MAX_DATA_LEVEL, y + 1) - top) * 1000

  // 這張圖磚附近的場館，那裡要放場館的模型
  const modelVenues = venues.filter((venue) => venue.model3d)
  const nearVenues = modelVenues
    .map((venue) => {
      const place = getVenuePlace(venue)
      return new Vector3(
        (place.x - left) * 1000,
        (place.y - top) * 1000,
        venue.radius,
      )
    })
    .filter(
      (venue) =>
        venue.x > -500 &&
        venue.y > -500 &&
        venue.x < width + 500 &&
        venue.y < height + 500,
    )

  // 離場館太近，part 是半徑的幾倍
  const isNearVenue = (px, py, part) =>
    nearVenues.some(
      (venue) => Math.hypot(venue.x - px, venue.y - py) < venue.z * part,
    )

  // 知名景點和學校有自己的模型，那個範圍裡不放別的房子和樹
  const landmarkAreas = landmarks.map((landmark) => {
    const place = getVenuePlace(landmark)
    return landmark.area.map(
      ([east, south]) =>
        new Vector2(
          (place.x - left) * 1000 + east,
          (place.y - top) * 1000 + south,
        ),
    )
  })
  // 場館的模型實際佔了哪些地方（venueAreas.json 是從模型算出來的）
  // 一個場館可能有好幾棟，每一棟是 [往東幾公尺, 往南幾公尺, ...]
  const venueShapes = modelVenues.flatMap((venue) => {
    const place = getVenuePlace(venue)
    return (venueAreas[venue.id] ?? []).map((list) => {
      const points = []
      for (let i = 0; i < list.length; i += 2) {
        points.push(
          new Vector2(
            (place.x - left) * 1000 + list[i],
            (place.y - top) * 1000 + list[i + 1],
          ),
        )
      }
      return points
    })
  })
  const nearAreas = [...landmarkAreas, ...venueShapes].filter((points) =>
    points.some(
      (point) =>
        point.x > -200 &&
        point.y > -200 &&
        point.x < width + 200 &&
        point.y < height + 200,
    ),
  )
  const isInLandmark = (px, py) =>
    nearAreas.some((points) => isInside(points, px, py))

  const getMeters = (px, py) =>
    ground.getMeters(left + px / 1000, top + py / 1000)

  // 把 0 到 1 的位置變成公尺；最後一點和第一點一樣時要拿掉
  function toPoints(line) {
    const points = []
    for (let i = 0; i < line.length; i += 2) {
      points.push(new Vector2(line[i] * width, line[i + 1] * height))
    }
    if (points.length > 1 && points[0].distanceTo(points.at(-1)) < 0.1) {
      points.pop()
    }
    return points
  }

  // 學校的範圍；center 是校園的中間，走廊會朝向那裡
  const campuses = (data.landuse ?? [])
    .filter((item) => ['school', 'college', 'university'].includes(item.class))
    .flatMap((item) =>
      item.lines.map(toPoints).map((points, i) => ({
        points: points,
        hasCorridor: item.class === 'school',
        color: Math.floor(getRandom(i + points.length + x + y) * 7),
        center: new Vector2(
          points.reduce((sum, a) => sum + a.x, 0) / points.length,
          points.reduce((sum, a) => sum + a.y, 0) / points.length,
        ),
      })),
    )
    .filter(({ points }) => points.length > 2 && getArea(points) > 0)

  // 每一格有自己的牆、屋頂和樹，從左到右、從上到下排
  // corridors 是有走廊的牆，貼的圖不一樣，所以分開放
  // 每棵樹 4 個數字：x、高度、z、大小
  const cells = []
  for (let i = 0; i < BUILDING_CELLS * BUILDING_CELLS; i++) {
    cells.push({
      walls: makeCollector(),
      corridors: makeCollector(),
      roofs: makeCollector(),
      trees: [],
    })
  }

  // 某個位置（公尺）在哪一格
  function findCell(px, py) {
    const last = BUILDING_CELLS - 1
    const column = Math.floor((px / width) * BUILDING_CELLS)
    const row = Math.floor((py / height) * BUILDING_CELLS)
    return cells[
      Math.min(Math.max(row, 0), last) * BUILDING_CELLS +
        Math.min(Math.max(column, 0), last)
    ]
  }

  // 現在正在蓋的那一格的牆和屋頂，addBuilding 一開始會換
  let walls = cells[0].walls
  let corridors = cells[0].corridors
  let roofs = cells[0].roofs
  const color = new Color()

  // 加一面直直的牆，從 a 到 b；u1、u2、v 是貼圖的位置，都是 0 就沒有窗戶
  function addWall(target, a, b, low, high, u1, u2, v) {
    const length = a.distanceTo(b)
    const nx = (b.y - a.y) / length
    const nz = -(b.x - a.x) / length
    const first = target.getCount()
    target.addPoint(a.x, low, a.y, nx, 0, nz, color, u1, 0)
    target.addPoint(b.x, low, b.y, nx, 0, nz, color, u2, 0)
    target.addPoint(b.x, high, b.y, nx, 0, nz, color, u2, v)
    target.addPoint(a.x, high, a.y, nx, 0, nz, color, u1, v)
    target.addTriangle(first, first + 2, first + 1)
    target.addTriangle(first, first + 3, first + 2)
  }

  // 平的屋頂
  function addRoof(outline, holes, high) {
    const list = [outline, ...holes].flat()
    const first = roofs.getCount()
    list.forEach((point) => {
      roofs.addPoint(point.x, high, point.y, 0, 1, 0, color, 0, 0)
    })
    ShapeUtils.triangulateShape(outline, holes).forEach(([a, b, c]) => {
      // 三個角的順序決定正面朝哪裡；朝下的話就反過來，才照得到太陽
      const isDown = getArea([list[a], list[b], list[c]]) > 0
      roofs.addTriangle(
        first + a,
        first + (isDown ? c : b),
        first + (isDown ? b : c),
      )
    })
  }

  // 校舍的屋頂：四周有女兒牆，上面有樓梯間和水塔
  function addSchoolRoof(outline, high) {
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]
      if (a.distanceTo(b) > 0.05) {
        addWall(walls, a, b, high, high + 1.1, 0, 0, 0)
      }
    })

    // 沿著最長的那一面牆，兩邊各放一組；along 是牆的方向，into 是往房子裡面
    const lengths = outline.map((a, i) =>
      a.distanceTo(outline[(i + 1) % outline.length]),
    )
    const longest = Math.max(...lengths)
    const start = outline[lengths.indexOf(longest)]
    const end = outline[(lengths.indexOf(longest) + 1) % outline.length]
    const along = end.clone().sub(start).normalize()
    const into = new Vector2(-along.y, along.x)

    // 加一個方塊，from 是從牆的起點走多遠；放不下就不加
    const addBox = (from, long, deep, tall) => {
      const corners = [
        [from, 1],
        [from + long, 1],
        [from + long, 1 + deep],
        [from, 1 + deep],
      ].map(([along1, into1]) =>
        start
          .clone()
          .addScaledVector(along, along1)
          .addScaledVector(into, into1),
      )
      if (!corners.every((point) => isInside(outline, point.x, point.y))) {
        return
      }
      corners.forEach((a, i) => {
        addWall(walls, a, corners[(i + 1) % 4], high, high + tall, 0, 0, 0)
      })
      addRoof(corners, [], high + tall)
    }

    addBox(3, 5, 5, 3.2)
    if (longest > 30) {
      addBox(longest - 8, 5, 5, 3.2)
    }
    color.set('#c3ccd0')
    addBox(9.5, 2, 2, 2.4)
    addBox(12, 2, 2, 2.4)
  }

  // 蓋一棟房子；outline 是外圍，holes 是中間的洞（天井）
  // campus：在哪個學校裡，不是校舍就是 undefined；cell：放在哪一格
  function addBuilding({
    outline,
    holes,
    bottom,
    roofHeight,
    number,
    isLow,
    campus,
    cell,
  }) {
    walls = cell.walls
    corridors = cell.corridors
    roofs = cell.roofs

    const schoolColor = campus?.hasCorridor
      ? campus.color
      : Math.floor(getRandom(number) * SCHOOL_WALLS.length)

    // 1. 四周的牆
    color.set(
      campus
        ? SCHOOL_WALLS[schoolColor]
        : WALLS[Math.floor(getRandom(number) * WALLS.length)],
    )
    const floors = Math.max(Math.round((roofHeight - bottom) / 3.3), 1) / 2

    ;[outline, ...holes].forEach((points) => {
      let start = 0
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]
        const length = a.distanceTo(b)
        if (length < 0.05) {
          return
        }

        // 太短的牆放不下窗戶；窗戶的寬度調整成剛好放得下整數個
        const count = Math.round(length / 3.6) / 2
        const end = start + count
        const u1 = count === 0 ? 0 : start
        const u2 = count === 0 ? 0 : end
        const v = count === 0 ? 0 : floors

        // 教室的走廊在朝向校園中間的那一面
        const isInner =
          campus?.hasCorridor &&
          length > 14 &&
          (b.y - a.y) * (campus.center.x - a.x) -
            (b.x - a.x) * (campus.center.y - a.y) >
            0
        const target = isInner ? corridors : walls
        addWall(target, a, b, bottom, roofHeight, u1, u2, v)
        start = Math.ceil(end)
      })
    })

    // 2. 屋頂；矮的房子才會是鐵皮屋
    if (campus) {
      addSchoolRoof(outline, roofHeight)
      color.set(SCHOOL_ROOFS[schoolColor % SCHOOL_ROOFS.length])
      addRoof(outline, holes, roofHeight)
      return
    }
    const roofCount = isLow ? ROOFS.length : ROOFS.length - 2
    color.set(ROOFS[Math.floor(getRandom(number + 0.5) * roofCount)])
    addRoof(outline, holes, roofHeight)
  }

  // 記錄哪裡已經有房子
  const mask = new OffscreenCanvas(MASK_SIZE, MASK_SIZE)
  const maskPen = mask.getContext('2d', { willReadFrequently: true })
  const maskPath = new Path2D()

  // 公園和山上的房子，大多是一、兩層樓的
  const greens = (data.landcover ?? [])
    .filter((item) => item.class === 'wood' || item.class === 'grass')
    .flatMap((item) => item.lines.map(toPoints))
    .filter((points) => points.length > 2 && getArea(points) > 0)

  // ===== 1. 地圖上有畫出形狀的房子 =====
  // 先全部找出來放在 found，等一下從大的開始蓋
  const found = []
  let number = x * 7 + y * 13
  ;(data.building ?? []).forEach((item) => {
    // 一筆資料裡可能有很多棟：外圍是正的方向，跟在後面反方向的是它的洞
    const list = []
    item.lines.forEach((line) => {
      const points = toPoints(line)
      if (points.length < 3) {
        return
      }
      const size = getArea(points)
      if (size > 0) {
        list.push({ outline: points, holes: [], size: size })
      } else if (list.length > 0 && size < 0) {
        list.at(-1).holes.push(points)
      }
    })

    list.forEach(({ outline, holes, size }) => {
      number += 1
      outline.forEach((point, i) => {
        const px = (point.x / width) * MASK_SIZE
        const py = (point.y / height) * MASK_SIZE
        if (i === 0) {
          maskPath.moveTo(px, py)
        } else {
          maskPath.lineTo(px, py)
        }
      })

      const centerX = outline.reduce((sum, a) => sum + a.x, 0) / outline.length
      const centerY = outline.reduce((sum, a) => sum + a.y, 0) / outline.length
      // 圖磚會多給一點旁邊的房子，中心不在這張的就不畫，才不會重複
      if (
        centerX < 0 ||
        centerY < 0 ||
        centerX >= width ||
        centerY >= height ||
        isNearVenue(centerX, centerY, 0.5) ||
        isInLandmark(centerX, centerY) ||
        // 有三分之一以上在景點的範圍裡，也會撞到景點的模型
        outline.filter((point) => isInLandmark(point.x, point.y)).length >
          outline.length / 3 ||
        nearVenues.some((venue) => isInside(outline, venue.x, venue.y))
      ) {
        return
      }

      // render_height 是 5 代表沒有人填過高度
      const isUnknown = !item.render_height || item.render_height === 5
      const round = outline.reduce(
        (sum, a, i) => sum + a.distanceTo(outline[(i + 1) % outline.length]),
        0,
      )
      // 太小的是警衛室或車棚，不算校舍
      const campus =
        size > 180 && (round < 160 || size / round > 5)
          ? campuses.find(({ points }) => isInside(points, centerX, centerY))
          : undefined
      let tall = item.render_height
      if (isUnknown) {
        // 校舍大多是 3 到 5 層樓；很寬的是體育館或禮堂
        tall = campus
          ? size / round > 11
            ? 11
            : 10.5 + Math.floor(getRandom(number) * 3) * 3.5
          : guessHeight(size, round, number)
        if (
          !campus &&
          tall > 7 &&
          greens.some((points) => isInside(points, centerX, centerY))
        ) {
          tall = 7
        }
      }
      const meters = getMeters(centerX, centerY)
      found.push({
        outline: outline,
        holes: holes,
        // 沒有懸空的房子要多往下蓋一點，斜坡上才不會露出縫隙
        bottom: meters + (item.render_min_height || -4),
        roofHeight: meters + tall,
        number: number,
        isLow: tall < 16,
        campus: campus,
        cell: findCell(centerX, centerY),
        // 看起來多大：佔地的面積；又高又瘦的大樓遠遠的也看得到，所以也算大
        size: Math.max(size, (tall * tall) / 2),
      })
    })
  })

  // 從大的開始蓋：每蓋完一種大小，就在每一格做記號（看 viewLayers.js 的 HOUSE_LEVELS）
  let rest = found
  HOUSE_LEVELS.forEach((level) => {
    rest.filter((house) => house.size >= level.size).forEach(addBuilding)
    rest = rest.filter((house) => house.size < level.size)
    cells.forEach((cell) => {
      cell.walls.mark()
      cell.corridors.mark()
      cell.roofs.mark()
    })
  })
  // 剩下最小的房子，只有近的那一層才畫
  rest.forEach(addBuilding)
  maskPen.fill(maskPath)
  const maskData = maskPen.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data
  const hasHouse = (px, py) => {
    const column = Math.floor((px / width) * MASK_SIZE)
    const row = Math.floor((py / height) * MASK_SIZE)
    return maskData[(row * MASK_SIZE + column) * 4 + 3] > 0
  }

  // 記錄哪裡是道路，補上去的房子和樹才不會擋在路上
  const roadMask = new OffscreenCanvas(MASK_SIZE, MASK_SIZE)
  const roadPen = roadMask.getContext('2d', { willReadFrequently: true })
  ;(data.transportation ?? []).forEach((item) => {
    if (!getRoad(item) || isTunnel(item)) {
      return
    }
    const path = new Path2D()
    item.lines.forEach((line) => {
      path.moveTo(line[0] * MASK_SIZE, line[1] * MASK_SIZE)
      for (let i = 2; i < line.length; i += 2) {
        path.lineTo(line[i] * MASK_SIZE, line[i + 1] * MASK_SIZE)
      }
    })
    const wide = isRail(item) ? 7 : getRoadWidth(item)
    roadPen.lineWidth = (wide / width) * MASK_SIZE
    roadPen.stroke(path)
  })
  const roadData = roadPen.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data
  const hasRoad = (px, py) => {
    const column = Math.floor((px / width) * MASK_SIZE)
    const row = Math.floor((py / height) * MASK_SIZE)
    return roadData[(row * MASK_SIZE + column) * 4 + 3] > 127
  }

  // ===== 2. 有門牌但是沒有房子的地方，補上簡單的透天厝 =====
  // 先把道路切成小段，放進 60 公尺的格子裡，找最近的路才會快
  const roadGroups = {}
  ;(data.transportation ?? []).forEach((item) => {
    if (
      item.brunnel ||
      !['minor', 'service', 'tertiary', 'secondary', 'primary'].includes(
        item.class,
      )
    ) {
      return
    }
    // 從路的中間到路邊有多遠
    const half = { primary: 11, secondary: 9, tertiary: 6.5 }[item.class] ?? 4
    item.lines.forEach((line) => {
      const points = toPoints(line)
      points.slice(1).forEach((b, i) => {
        const a = points[i]
        const road = { a, b, half }
        const steps = Math.ceil(a.distanceTo(b) / 40) || 1
        for (let step = 0; step <= steps; step++) {
          const px = a.x + ((b.x - a.x) * step) / steps
          const py = a.y + ((b.y - a.y) * step) / steps
          const key = Math.floor(px / 60) + ',' + Math.floor(py / 60)
          roadGroups[key] ??= new Set()
          roadGroups[key].add(road)
        }
      })
    })
  })

  // 找最近的路，回傳方向和距離
  function findRoad(px, py) {
    let best = null
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const key = Math.floor(px / 60 + i) + ',' + Math.floor(py / 60 + j)
        ;(roadGroups[key] ?? []).forEach(({ a, b, half }) => {
          const dx = b.x - a.x
          const dy = b.y - a.y
          const length = Math.hypot(dx, dy)
          if (length < 0.5) {
            return
          }
          // 路上離門牌最近的點
          const part = Math.min(
            Math.max(((px - a.x) * dx + (py - a.y) * dy) / length ** 2, 0),
            1,
          )
          const nearX = a.x + dx * part
          const nearY = a.y + dy * part
          const distance = Math.hypot(px - nearX, py - nearY)
          if (!best || distance < best.distance) {
            best = { distance, half, nearX, nearY }
            best.dx = dx / length
            best.dy = dy / length
          }
        })
      }
    }
    return best
  }

  let houses = 0
  ;(data.housenumber ?? []).forEach((item) => {
    const px = item.lines[0][0] * width
    const py = item.lines[0][1] * height
    if (
      houses >= MAX_HOUSES ||
      px < 8 ||
      py < 8 ||
      px > width - 8 ||
      py > height - 8 ||
      hasHouse(px, py) ||
      isNearVenue(px, py, 1) ||
      isInLandmark(px, py)
    ) {
      return
    }
    const road = findRoad(px, py)
    if (!road || road.distance > 70) {
      return
    }

    // 房子面向路，(dx, dy) 是路的方向，(sideX, sideY) 是離開路的方向
    number += 1
    const { dx, dy } = road
    const isRight = (px - road.nearX) * -dy + (py - road.nearY) * dx > 0
    const sideX = isRight ? -dy : dy
    const sideY = isRight ? dx : -dx
    const halfWidth = 2.5 + getRandom(number) * 1.2
    const halfDepth = 5 + getRandom(number + 0.2) * 2
    // 門牌離路太近的話，房子要往後退，才不會蓋在路上
    const back = Math.max(road.half + 1 + halfDepth - road.distance, 0)
    const cx = px + sideX * back
    const cy = py + sideY * back

    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(
      ([i, j]) =>
        new Vector2(
          cx + dx * halfWidth * i + sideX * halfDepth * j,
          cy + dy * halfWidth * i + sideY * halfDepth * j,
        ),
    )
    // 每個角、每一邊的中間都不能在路上
    const isOnRoad = corners.some((a, i) => {
      const b = corners[(i + 1) % 4]
      return hasRoad(a.x, a.y) || hasRoad((a.x + b.x) / 2, (a.y + b.y) / 2)
    })
    const isFree =
      !isOnRoad &&
      !hasRoad(cx, cy) &&
      !hasHouse(cx, cy) &&
      corners.every(
        (corner) =>
          corner.x > 0 &&
          corner.y > 0 &&
          corner.x < width &&
          corner.y < height &&
          !hasHouse(corner.x * 0.8 + cx * 0.2, corner.y * 0.8 + cy * 0.2),
      )
    if (!isFree) {
      return
    }

    // 記下這裡有房子了，下一棟才不會重疊
    for (let i = -1; i <= 1; i += 0.25) {
      for (let j = -1; j <= 1; j += 0.15) {
        const mx = cx + dx * halfWidth * i * 0.9 + sideX * halfDepth * j
        const my = cy + dy * halfWidth * i * 0.9 + sideY * halfDepth * j
        const column = Math.floor((mx / width) * MASK_SIZE)
        const row = Math.floor((my / height) * MASK_SIZE)
        maskData[(row * MASK_SIZE + column) * 4 + 3] = 255
      }
    }

    const outline = getArea(corners) > 0 ? corners : corners.reverse()
    const meters = getMeters(cx, cy)
    const tall = 7 + Math.floor(getRandom(number + 0.4) * 3) * 3.3
    addBuilding({
      outline: outline,
      holes: [],
      bottom: meters - 4,
      roofHeight: meters + tall,
      number: number,
      isLow: true,
      cell: findCell(cx, cy),
    })
    houses += 1
  })

  // ===== 3. 公園和樹林裡種樹 =====
  // 整張圖磚已經種了幾棵
  let treeCount = 0
  const parks = (data.landcover ?? []).filter(
    (item) => item.class === 'wood' || item.class === 'grass',
  )
  // 綠地太多時種得比較疏，每一塊才都會有樹
  const total = parks
    .flatMap((item) => item.lines)
    .reduce((sum, line) => sum + Math.max(getArea(toPoints(line)), 0), 0)
  const space = Math.max(total / MAX_TREES, 130)

  // 公園的範圍有時候包含海和湖，樹不能種在水裡
  // 在奇數個框裡面才是水：湖中的小島有兩個框，不算水
  const waters = (data.water ?? []).map((item) => item.lines.map(toPoints))
  const isWater = (px, py) =>
    waters.some(
      (lines) =>
        lines.filter((points) => isInside(points, px, py)).length % 2 === 1,
    )

  parks.forEach((item, parkNumber) => {
    item.lines.forEach((line, lineNumber) => {
      const points = toPoints(line)
      if (points.length < 3 || getArea(points) <= 0) {
        return
      }
      const xs = points.map((point) => point.x)
      const ys = points.map((point) => point.y)
      const boxLeft = Math.max(Math.min(...xs), 0)
      const boxTop = Math.max(Math.min(...ys), 0)
      const boxWidth = Math.min(Math.max(...xs), width) - boxLeft
      const boxHeight = Math.min(Math.max(...ys), height) - boxTop
      if (boxWidth <= 0 || boxHeight <= 0) {
        return
      }

      const count = (boxWidth * boxHeight) / space
      for (let i = 0; i < count && treeCount < MAX_TREES; i++) {
        const seed = parkNumber * 31 + lineNumber * 7 + i
        const px = boxLeft + getRandom(seed) * boxWidth
        const py = boxTop + getRandom(seed * 1.7 + 0.3) * boxHeight
        if (
          isInside(points, px, py) &&
          !hasHouse(px, py) &&
          !hasRoad(px, py) &&
          !isNearVenue(px, py, 0.9) &&
          !isInLandmark(px, py) &&
          !isWater(px, py)
        ) {
          // 太高的山上很冷，長不出樹
          const meters = getMeters(px, py)
          if (meters < 3500) {
            const size = 0.7 + getRandom(i) * 0.7
            findCell(px, py).trees.push(px, meters, py, size)
            treeCount += 1
          }
        }
      }
    })
  })

  // ===== 4. 高架道路和橋 =====
  // 三仙台和情人橋這些有自己的模型，不用再蓋一座
  const bridgeAreas = landmarkAreas.filter((points, i) => landmarks[i].isBridge)
  const otherBlocks = blocks.map(({ roads, moveX, moveY }) => ({
    moveX,
    moveY,
    roads: roads.map((item) => ({
      ...item,
      lines: item.lines.filter((line) => {
        const middle = Math.floor(line.length / 4) * 2
        const px = (line[middle] + moveX) * width
        const py = (line[middle + 1] + moveY) * height
        return !bridgeAreas.some((points) => isInside(points, px, py))
      }),
    })),
  }))
  const bridges = findBridges(
    otherBlocks,
    width,
    height,
    getMeters,
    makeCollector,
  )

  return {
    cells: cells.map((cell) => ({
      walls: cell.walls.finish(),
      corridors: cell.corridors.finish(),
      roofs: cell.roofs.finish(),
      trees: new Float32Array(cell.trees),
    })),
    ...bridges,
  }
}
