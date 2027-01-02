import * as THREE from 'three'
import counties from '../data/counties.json'
import { getPart, limit, VENUE_WIDTH } from '../places.js'
import { paintTile } from './paintTile.js'
import { FIRST_ROAD_LEVEL } from './roadImages.js'
import { getMountainScale } from './terrain.js'
import {
  areas,
  findArea,
  getTileX,
  getTileY,
  MAX_DATA_LEVEL,
} from './tileMath.js'

// 貼在地形上面的街道圖：離相機越近的地方，用越細的圖磚
// 最粗和最細是第幾級，每多 1 級就清楚 2 倍
const FIRST_LEVEL = 7
const LAST_LEVEL = 17

// 圖磚看起來比這個大，就換成 4 張更細的（寬度除以距離）
const SPLIT_SIZE = 0.6

// 最多留著幾張畫好的圖片
// 斜斜地看街道時，一個畫面就要用 100 張左右；留太少的話，稍微轉個方向再轉回來，
// 剛才的圖磚已經被刪掉，又要全部重畫。一張大約佔顯示卡 1.4 MB
const MAX_TILES = 200

// 這一級以內的圖磚是看全台灣時用的，只有十幾張，但是每一張要算最久
// 所以做好就一直留著，拉遠時才不用每次重做
const KEEP_LEVEL = 8

// 圖磚要連續這麼久（毫秒）都用得到，才開始下載它的資料、開始做
// 快速縮放時，中間經過的那幾級一下子就用不到了，下載和做了也是白做，還會讓畫面停頓
const WAIT_TIME = 100

// 路網圖片最多等這麼久（毫秒）。平常等它到齊了才畫，一張圖磚只要畫一次；
// 網路慢的時候不能一直等，時間到了就先畫沒有路網的，等它到了再重畫
const ROAD_WAIT = 600

// 記過的圖磚（包含還沒畫的）超過這麼多，就把很久沒用到的忘掉
const MAX_NAMES = 600

// 最多留幾個空的畫布等著再用
const MAX_FREE_CANVASES = 6

// 不同海拔（公尺）的地面顏色：平地、丘陵、森林、高山的草原、山頂的碎石
const LAND_COLORS = [
  [40, '#e8e2d4'],
  [250, '#cdd2ac'],
  [800, '#a9bb8b'],
  [1600, '#8ba379'],
  [2600, '#98a47e'],
  [3150, '#b4b088'],
  [3600, '#cbc4b4'],
]

// 很陡的地方長不出樹，會露出岩石
const ROCK_COLOR = '#b9b1a3'

// 縣市的編號：0 是海，1 到 22 是縣市，23 是「靠近海岸的細圖磚」的海
const CITY_COUNT = 24
const DETAIL_SEA = 23

// 所有圖磚共用的數字，每次畫之前更新一次就好
const shared = {
  // 山放大幾倍
  mountain: { value: 1 },
  // 每個縣市升高多少公里、要不要顯示
  lifts: { value: new Float32Array(CITY_COUNT) },
  shows: { value: new Float32Array(CITY_COUNT).fill(1) },
  // 離地面多近，0 是很遠，1 是看得到街道
  close: { value: 0 },
  // 往相機靠近多少，才不會被下面的地形蓋住；靠近地面時地形會藏起來，就不用了
  pull: { value: 0 },
  // 看全台灣時，道路要淡一點
  fade: { value: 1 },
  landColors: {
    value: LAND_COLORS.map(([, color]) => new THREE.Color(color)),
  },
  landHeights: { value: LAND_COLORS.map(([height]) => height) },
}

// 圖磚的材質：顯示畫好的圖片，地面的高度在顯示卡裡算
function makeMaterial(texture) {
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 1,
    // 用這種混合方式，才會和地形一起先畫，不會蓋住場館的紅圈
    blending: THREE.CustomBlending,
    // 畫布本身要保持不透明，不然會透出網頁的白色
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared)

    // land：海拔（公尺）、第幾個縣市、是不是要隱藏；slope：往兩個方向的坡度
    // rock：岩石的顏色，最後一個數字是特殊地形的顏色要多明顯
    shader.vertexShader =
      `attribute vec3 land;
      attribute vec2 slope;
      attribute vec4 rock;
      attribute float shade;
      uniform float mountain;
      uniform float pull;
      uniform float lifts[${CITY_COUNT}];
      uniform float shows[${CITY_COUNT}];
      varying float vHide;
      varying float vSea;
      varying float vHeight;
      varying float vSteep;
      varying vec4 vRock;
      varying float vShade;
      varying vec2 vPlace;
      ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `vec3 objectNormal = normalize(
            vec3(-slope.x * mountain, 1.0, -slope.y * mountain));`,
        )
        .replace(
          '#include <begin_vertex>',
          `int city = int(land.y + 0.5);
          vHide = max(land.z, 1.0 - shows[city]);
          vSea = city == 0 ? 1.0 : 0.0;
          vHeight = land.x;
          vSteep = length(slope);
          vRock = rock;
          vShade = shade;
          vPlace = (modelMatrix * vec4(position, 1.0)).xz;
          vec3 transformed = vec3(
            position.x, land.x * 0.001 * mountain + lifts[city], position.z);`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          gl_Position =
            projectionMatrix * vec4(mvPosition.xyz * (1.0 - pull), 1.0);`,
        )

    shader.fragmentShader =
      `uniform float close;
      uniform float fade;
      uniform vec3 landColors[${LAND_COLORS.length}];
      uniform float landHeights[${LAND_COLORS.length}];
      varying float vHide;
      varying float vSea;
      varying float vHeight;
      varying float vSteep;
      varying vec4 vRock;
      varying float vShade;
      varying vec2 vPlace;

      // 看起來亂亂的、但是會慢慢變化的數字（0 到 1），用來畫樹林和岩石的紋理
      float getRandom(vec2 p) {
        p = fract(p * vec2(0.1031, 0.1030));
        p += dot(p, p.yx + 33.33);
        return fract((p.x + p.y) * p.x);
      }
      float getNoise(vec2 p) {
        vec2 a = floor(p);
        vec2 b = smoothstep(0.0, 1.0, fract(p));
        return mix(
          mix(getRandom(a), getRandom(a + vec2(1.0, 0.0)), b.x),
          mix(getRandom(a + vec2(0.0, 1.0)), getRandom(a + 1.0), b.x),
          b.y);
      }
      ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `if (vHide > 0.5 || (vSea > 0.5 && close < 0.5)) discard;
        // 圖片的顏色在這裡換算成算光線用的數字（看 build 的說明）
        vec4 paint = sRGBTransferEOTF(texture2D(map, vMapUv));
        paint.a *= fade;
        // 照海拔決定地面的顏色
        vec3 landColor = landColors[0];
        for (int i = 1; i < ${LAND_COLORS.length}; i++) {
          landColor = mix(landColor, landColors[i],
            smoothstep(landHeights[i - 1], landHeights[i], vHeight));
        }
        // 靠近地面時，沒有畫東西的地方是地面的顏色；遠的時候是透明的
        float land = close * (1.0 - step(0.5, vSea));
        float all = paint.a + land * (1.0 - paint.a);
        if (all < 0.01) discard;
        diffuseColor.rgb =
          (paint.rgb * paint.a + landColor * land * (1.0 - paint.a)) / all;
        // 很陡的地方是岩石；特殊的地形不用很陡就看得到石頭
        float bare = smoothstep(
          mix(0.95, 0.05, vRock.a), mix(1.7, 0.45, vRock.a), vSteep);
        // 很高的山頂沒有樹，都是石頭
        bare = max(bare, smoothstep(3450.0, 3750.0, vHeight));
        diffuseColor.rgb = mix(
          diffuseColor.rgb, vRock.rgb, bare * max(vRock.a, 0.75) * land);
        // 山谷暗一點、山脊亮一點，再加上樹林的紋理；平地不用
        float hill = smoothstep(0.1, 0.4, vSteep) * land;
        float spots =
          getNoise(vPlace * 220.0) * 0.3 + getNoise(vPlace * 45.0) * 0.4 +
          getNoise(vPlace * 13.0) * 0.3;
        diffuseColor.rgb *=
          1.0 + hill * ((spots - 0.55) * 0.5 - vShade * 0.55);
        diffuseColor.a = all;`,
      )
  }
  return material
}

// 每一小格是兩個三角形，要寫出它們是哪幾個角（第幾個數字）
// 切成一樣多格的圖磚，這份清單都一樣，所以算過就記下來
const savedIndexes = {}

function getIndexes(count) {
  if (!savedIndexes[count]) {
    // 一排有 count + 3 個角，因為最外面多一圈（看 makeGeometry 的第 3 步）
    const row = count + 3
    const indexes = new Uint16Array((count + 2) * (count + 2) * 6)
    let n = 0
    for (let j = 0; j < count + 2; j++) {
      for (let i = 0; i < count + 2; i++) {
        const a = j * row + i
        const c = a + row
        indexes.set([a, c, a + 1, a + 1, c, c + 1], n)
        n += 6
      }
    }
    savedIndexes[count] = indexes
  }
  return savedIndexes[count]
}

// 一張圖磚的立體地面：切成很多小格，每個角放在地形的高度
// 查一次高度要花不少時間，所以先把需要的高度查好放進表格，同一個位置不查第二次
function makeGeometry(tile, ground) {
  const { area, level, x, y, left, top, right, bottom } = tile
  const count = level <= 8 ? 96 : level <= 15 ? 64 : 32
  const isDetail = level >= 12
  const size = right - left
  const step = size / count

  // 1. 每個角的高度。算坡度要用旁邊的高度相減，所以外面多查 edge 格
  //    隔大約 20 公尺（至少 1 格）相減，越細的圖磚看得到越小的起伏
  const edge = Math.max(1, Math.round(0.02 / step))
  const columns = count + 1 + edge * 2
  const heights = new Float32Array(columns * columns)
  for (let j = 0; j < columns; j++) {
    const py = getTileY(area, level, y + (j - edge) / count)
    for (let i = 0; i < columns; i++) {
      const px = getTileX(area, level, x + (i - edge) / count)
      heights[j * columns + i] = ground.getMeters(px, py)
    }
  }
  // 第 i 欄、第 j 列的高度；i、j 可以比 0 小、比 count 大（最多 edge 格）
  const getHeight = (i, j) => heights[(j + edge) * columns + i + edge]
  // 相減的兩個點離多遠（公里）
  const gapX = step * edge * 2
  const gapY = ((bottom - top) / count) * edge * 2

  // 2. 旁邊 200 公尺的地方平均多高，用來判斷這裡是山谷還是山脊
  //    這個數字變化得很慢，所以很細的圖磚隔幾格才查一次，中間的用旁邊的來算
  const skip = step < 0.0125 ? 8 : step < 0.025 ? 4 : step < 0.05 ? 2 : 1
  const aroundColumns = count / skip + 1
  const arounds = new Float32Array(aroundColumns * aroundColumns)
  for (let j = 0; j < aroundColumns; j++) {
    const py = getTileY(area, level, y + (j * skip) / count)
    for (let i = 0; i < aroundColumns; i++) {
      const px = getTileX(area, level, x + (i * skip) / count)
      arounds[j * aroundColumns + i] =
        (ground.getMeters(px - 0.2, py) +
          ground.getMeters(px + 0.2, py) +
          ground.getMeters(px, py - 0.2) +
          ground.getMeters(px, py + 0.2)) /
        4
    }
  }
  function getAround(i, j) {
    const column = Math.min(Math.floor(i / skip), aroundColumns - 2)
    const row = Math.min(Math.floor(j / skip), aroundColumns - 2)
    const partX = i / skip - column
    const partY = j / skip - row
    const n = row * aroundColumns + column
    const above = arounds[n] * (1 - partX) + arounds[n + 1] * partX
    const below =
      arounds[n + aroundColumns] * (1 - partX) +
      arounds[n + aroundColumns + 1] * partX
    return above * (1 - partY) + below * partY
  }

  // 3. 每個角的資料。最外面多一圈，位置一樣但是低一點，像裙子一樣遮住旁邊圖磚的縫
  const row = count + 3
  const total = row * row
  const positions = new Float32Array(total * 3)
  const uvs = new Float32Array(total * 2)
  const lands = new Float32Array(total * 3)
  const slopes = new Float32Array(total * 2)
  const rocks = new Float32Array(total * 4)
  const shades = new Float32Array(total)
  const color = new THREE.Color()
  let colorName = null
  let n = 0

  // 大部分的圖磚整張都在同一區、也沒有顏色特別的石頭
  // 先用整張的範圍看一次，就不用每個角都查（一張有幾千個角）
  const isOneArea = areas.every(
    ({ county, box }) =>
      !county ||
      right < box[0] ||
      left > box[2] ||
      bottom < box[1] ||
      top > box[3],
  )
  const hasRock = ground.hasRock(left, top, right, bottom)

  for (let j = -1; j <= count + 1; j++) {
    const cj = limit(j, 0, count)
    const py = getTileY(area, level, y + cj / count)
    for (let i = -1; i <= count + 1; i++) {
      const ci = limit(i, 0, count)
      const px = getTileX(area, level, x + ci / count)
      const isSkirt = i < 0 || j < 0 || i > count || j > count
      const city = ground.getCity(px, py)
      const near = isOneArea ? areas[0] : findArea(px, py)
      const rock = hasRock ? ground.getRock(px, py) : null
      const meters = getHeight(ci, cj)

      positions[n * 3] = px - left
      positions[n * 3 + 2] = py - top
      uvs[n * 2] = ci / count
      uvs[n * 2 + 1] = 1 - cj / count
      lands[n * 3] = meters - (isSkirt ? size * 25 : 0)
      lands[n * 3 + 1] = city === 0 && isDetail ? DETAIL_SEA : city
      // 不是這一區的就隱藏，例如台灣海峽的圖磚不能蓋住移過來的金門
      lands[n * 3 + 2] = near === area ? 0 : 1
      slopes[n * 2] =
        (getHeight(ci + edge, cj) - getHeight(ci - edge, cj)) / (gapX * 1000)
      slopes[n * 2 + 1] =
        (getHeight(ci, cj + edge) - getHeight(ci, cj - edge)) / (gapY * 1000)
      // 比旁邊低多少：山谷是正的，山脊是負的
      shades[n] = limit((getAround(ci, cj) - meters) / 60, -0.5, 1)

      // 顏色的名稱換成數字很慢，和上一個角一樣就不用再換
      const newName = rock?.color ?? ROCK_COLOR
      if (newName !== colorName) {
        colorName = newName
        color.set(newName)
      }
      rocks[n * 4] = color.r
      rocks[n * 4 + 1] = color.g
      rocks[n * 4 + 2] = color.b
      rocks[n * 4 + 3] = rock?.part ?? 0
      n += 1
    }
  }

  const geometry = new THREE.BufferGeometry()
  const add = (name, list, itemSize) =>
    geometry.setAttribute(name, new THREE.BufferAttribute(list, itemSize))
  add('position', positions, 3)
  add('uv', uvs, 2)
  add('land', lands, 3)
  add('slope', slopes, 2)
  add('rock', rocks, 4)
  add('shade', shades, 1)
  geometry.setIndex(new THREE.BufferAttribute(getIndexes(count), 1))
  return geometry
}

// 管理全部的圖磚
// ground：查高度的工具（ground.js），loader：下載圖磚的工具（tileData.js）
// roadImages：下載官方路網圖片的工具（roadImages.js）
export function makeGroundTiles(ground, loader, roadImages, maxAnisotropy) {
  const group = new THREE.Group()
  const frustum = new THREE.Frustum()
  const matrix = new THREE.Matrix4()
  const box = new THREE.Box3()
  // 上一個畫面相機在哪裡、朝哪裡
  const lastCamera = new THREE.Matrix4()

  // 已經用過的圖磚，名稱是「第幾區/級數/x/y」
  const tiles = {}
  let paintedLayers = null
  let version = 0
  // 上一個畫面顯示了哪些圖磚、是什麼時候
  let lastShown = []
  let lastTime = 0

  // 用完的畫布。一張圖片有 512×512 個點，如果每畫一張就做一個新的畫布，
  // 舊的來不及回收，記憶體會一直增加，最後整個網頁會當掉
  // 所以圖片交給顯示卡之後，畫布就拿回來畫下一張
  const freeCanvases = []

  function takeCanvas() {
    return freeCanvases.pop() ?? document.createElement('canvas')
  }

  // 把貼圖用的畫布拿回來
  function freeCanvas(texture) {
    if (texture.image && freeCanvases.length < MAX_FREE_CANVASES) {
      freeCanvases.push(texture.image)
    }
    texture.image = null
  }

  // 這張圖磚要用哪幾張官方路網圖片
  function findRoadParts(level, x, y) {
    // 第 11 級的圖片沒有小路，第 15 級的線太粗，靠近時也需要清楚一點
    // 所以這幾級改用 4 張更細一級的圖片
    if (level === FIRST_ROAD_LEVEL - 1 || level >= 15) {
      return [0, 1, 2, 3].map((i) => {
        const partX = i % 2
        const partY = Math.floor(i / 2)
        return {
          key: [level + 1, x * 2 + partX, y * 2 + partY].join('/'),
          x: partX / 2,
          y: partY / 2,
          size: 1 / 2,
        }
      })
    }
    if (level >= FIRST_ROAD_LEVEL) {
      return [{ key: [level, x, y].join('/'), x: 0, y: 0, size: 1 }]
    }
    return []
  }

  // 已經下載好的路網圖片
  function getRoadImages(tile) {
    return tile.roadParts
      .map((part) => ({ ...part, canvas: roadImages.get(part.key) }))
      .filter((part) => part.canvas)
  }

  // 已經下載好幾張；每個畫面每張圖磚都要問一次，所以只數數量，不做新的陣列
  function countRoadImages(tile) {
    let count = 0
    tile.roadParts.forEach((part) => {
      if (roadImages.get(part.key)) {
        count += 1
      }
    })
    return count
  }

  // 這張圖磚的路網圖片是不是都有結果了（下載好或是失敗）
  function hasAllRoadImages(tile) {
    return tile.roadParts.every((part) => roadImages.isDone(part.key))
  }

  function getTile(area, level, x, y) {
    const name = [areas.indexOf(area), level, x, y].join('/')
    if (!tiles[name]) {
      const left = getTileX(area, level, x)
      const top = getTileY(area, level, y)
      const right = getTileX(area, level, x + 1)
      const bottom = getTileY(area, level, y + 1)

      // 比第 14 級更細的，用第 14 級的資料放大其中一塊
      const dataLevel = Math.min(level, MAX_DATA_LEVEL)
      const times = 2 ** (level - dataLevel)
      const dataX = Math.floor(x / times)
      const dataY = Math.floor(y / times)

      tiles[name] = {
        ...{ area, level, x, y, left, top, right, bottom },
        isInside:
          left < area.box[2] &&
          right > area.box[0] &&
          top < area.box[3] &&
          bottom > area.box[1],
        dataKey: dataLevel + '/' + dataX + '/' + dataY,
        part: {
          x: x / times - dataX,
          y: y / times - dataY,
          size: 1 / times,
        },
        roadParts: findRoadParts(level, x, y),
        roadCount: 0,
        mesh: null,
        version: -1,
        time: 0,
        // 上一次需要它是什麼時候、從什麼時候開始連續需要它
        needTime: -1,
        since: 0,
      }
    }
    return tiles[name]
  }

  // 畫出圖片、做出地面
  function build(tile, data) {
    const images = getRoadImages(tile)
    const { level, part } = tile
    const canvas = takeCanvas()
    paintTile(canvas, data, paintedLayers, level, part, images)
    tile.roadCount = images.length
    if (!tile.mesh) {
      // 不設定 texture.colorSpace：設成 SRGBColorSpace 的話，瀏覽器把畫布交給顯示卡時
      // 要多做一次很慢的換算（一張約 15 毫秒，不設定只要 2 到 3 毫秒），旋轉時一秒要交二十幾張，
      // 畫面會一直卡住。所以顏色改在 makeMaterial 的著色器裡自己換算（sRGBTransferEOTF）
      const texture = new THREE.CanvasTexture(canvas)
      texture.anisotropy = maxAnisotropy
      // 圖片交給顯示卡之後，three.js 會執行 onUpdate，這時畫布就可以拿回來
      texture.onUpdate = freeCanvas
      tile.mesh = new THREE.Mesh(
        makeGeometry(tile, ground),
        makeMaterial(texture),
      )
      tile.mesh.position.set(tile.left, 0, tile.top)
      tile.mesh.receiveShadow = true
      // 高度是在顯示卡裡算的，three.js 不知道，所以自己判斷看不看得到
      tile.mesh.frustumCulled = false
      tile.mesh.renderOrder = 0.5
      tile.mesh.visible = false
      group.add(tile.mesh)
    } else {
      const { map } = tile.mesh.material
      // 上一張還沒交給顯示卡就要換掉的話，先把它的畫布拿回來
      freeCanvas(map)
      map.image = canvas
      map.needsUpdate = true
    }
    tile.version = version
  }

  function removeTile(name) {
    const { mesh } = tiles[name]
    if (mesh) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      freeCanvas(mesh.material.map)
      mesh.material.map.dispose()
      mesh.material.dispose()
    }
    delete tiles[name]
  }

  // 更新共用的數字
  // full：附近的圖磚填滿了多少（0 到 1）
  function updateShared(width, terrain, data, full) {
    shared.mountain.value = getMountainScale(width)
    shared.close.value = 1 - getPart(width, 32, 60)
    shared.pull.value = 0.01 * Math.max(getPart(width, 9, 16), 1 - full)
    shared.fade.value = 1 - 0.55 * getPart(width, 120, 400)
    counties.forEach((county, i) => {
      shared.lifts.value[i + 1] = terrain.getLift(county.name, width)
      shared.shows.value[i + 1] =
        !data.onlyCounty ||
        county.name === data.countyName ||
        width < VENUE_WIDTH
          ? 1
          : 0
    })
  }

  // 每次畫之前：決定要顯示哪些圖磚，需要的先下載
  // 回傳 { wanted, isBusy, isFull }：要下載的、還有沒有事要做、附近填滿了沒有
  function update(camera, width, terrain, data, full) {
    updateShared(width, terrain, data, full)

    // 圖層改變時，全部的圖片都要重畫
    const { roads, parks, water, buildings } = data.layers
    const layers = { roads, parks, water, buildings }
    if (JSON.stringify(layers) !== JSON.stringify(paintedLayers)) {
      paintedLayers = layers
      version += 1
    }

    camera.updateMatrixWorld()
    // 相機的位置和方向跟上一個畫面不一樣，就是正在移動、縮放或旋轉
    const isMoving = !lastCamera.equals(camera.matrixWorld)
    lastCamera.copy(camera.matrixWorld)
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    const now = performance.now()
    const eye = camera.position
    const needs = []
    const roadKeys = []
    let hasWaiting = false

    // 選出這張圖磚的範圍要顯示什麼；isFull 是有沒有全部填滿
    // isCovered：上面有沒有比較粗的圖磚可以先墊著（有的話，這裡不會是空的）
    function pick(tile, isCovered) {
      box.min.set(tile.left, -0.2, tile.top)
      box.max.set(tile.right, 4 * shared.mountain.value, tile.bottom)
      if (!tile.isInside || !frustum.intersectsBox(box)) {
        return { list: [], isFull: true }
      }

      // 看得到的都算正在用。剛畫好的圖磚要等旁邊的也好了才會顯示，
      // 如果只記有顯示的，它會先被刪掉，那裡就永遠沒有道路
      tile.time = now

      // 相機離這張圖磚多遠
      const distance = Math.hypot(
        Math.max(tile.left - eye.x, 0, eye.x - tile.right),
        eye.y,
        Math.max(tile.top - eye.z, 0, eye.z - tile.bottom),
      )
      const size = tile.right - tile.left
      const isSplit =
        tile.level < LAST_LEVEL && size > Math.max(distance, 0.05) * SPLIT_SIZE

      if (!isSplit) {
        // 上一個畫面還沒有要用它的話，從現在開始算等了多久（看 WAIT_TIME）
        if (tile.needTime !== lastTime) {
          tile.since = now
        }
        tile.needTime = now
        const isWaiting = now - tile.since < WAIT_TIME

        // 路網圖片後來才下載好的話，要再畫一次
        // 一張圖磚最多用到 4 張路網圖片，等它們都有結果了（hasRoads）才畫，
        // 不然每到一張就重畫一次，同一張圖磚要畫 5 次
        // 已經用全部的路網圖片畫好的圖磚（isPainted）不需要它們了，不用再下載；
        // 不然路網圖片因為留太多被刪掉之後，每次看到這張圖磚又會白白下載一次
        const count = roads ? countRoadImages(tile) : 0
        const isPainted =
          tile.mesh &&
          tile.version === version &&
          tile.roadCount === tile.roadParts.length
        const lacksRoads = roads && !isPainted && count < tile.roadParts.length
        if (lacksRoads && !isWaiting) {
          tile.roadParts.forEach(({ key }) => roadKeys.push({ key, distance }))
        }
        const hasRoads = !roads || hasAllRoadImages(tile)
        const isLate = now - tile.since > ROAD_WAIT
        const isOld =
          tile.version !== version || (tile.roadCount < count && hasRoads)
        const isNeeded = !tile.mesh || isOld
        // 有兩種情況不等路網圖片，有資料就先畫，等它到了再重畫一次：
        // 等太久了（isLate）；或是這裡現在是空的（isEmpty）：
        // 沒有粗的圖磚墊著，自己也還沒畫過，再等下去使用者只會看到一片空白
        const isEmpty = !isCovered && !tile.mesh
        const canPaint = hasRoads || isLate || isEmpty
        if (isNeeded) {
          needs.push({ tile, distance, isWaiting, canPaint })
        }
        // 還在等的圖磚有事要做：記下來，下一個畫面才會再來看
        if (isWaiting && (lacksRoads || isNeeded)) {
          hasWaiting = true
        }
        return tile.mesh
          ? { list: [tile], isFull: true }
          : { list: [], isFull: false }
      }

      // 細的還沒全部好，就先用粗的（canCover）；但是太粗的會糊成一片，不如先空著
      const isRough = size > Math.max(distance, 0.05) * SPLIT_SIZE * 9
      const canCover = Boolean(tile.mesh) && !isRough
      const { area, level, x, y } = tile
      const parts = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([i, j]) =>
        pick(
          getTile(area, level + 1, x * 2 + i, y * 2 + j),
          isCovered || canCover,
        ),
      )
      if (canCover && !parts.every((part) => part.isFull)) {
        return { list: [tile], isFull: true }
      }
      return {
        list: parts.flatMap((part) => part.list),
        isFull: parts.every((part) => part.isFull),
      }
    }

    const shown = []
    areas.forEach((area) => {
      // 這一區的左上到右下，在第 7 級是哪幾張
      const [left, top, right, bottom] = area.box
      const count = 2 ** FIRST_LEVEL
      const firstX = ((left - area.moveX) / 102 + 120.95 + 180) / 360
      const lastX = ((right - area.moveX) / 102 + 120.95 + 180) / 360
      for (
        let x = Math.floor(firstX * count);
        x <= Math.floor(lastX * count);
        x++
      ) {
        // 台灣附近的緯度在第 7 級只有這幾列
        for (let y = 53; y <= 57; y++) {
          const tile = getTile(area, FIRST_LEVEL, x, y)
          if (tile.top < bottom && tile.bottom > top) {
            shown.push(...pick(tile, false).list)
          }
        }
      }
    })

    // 顯示選出來的，上一個畫面顯示的先隱藏
    lastShown.forEach((tile) => {
      tile.mesh.visible = false
    })
    shown.forEach((tile) => {
      tile.mesh.visible = true
    })
    lastShown = shown

    // 遠方的還沒好沒關係，只看附近的；width 差不多就是相機的距離
    const isFull = needs.every(
      ({ tile, distance }) => tile.mesh || distance > width * 2.5,
    )

    // 近的先做。畫好的圖片交給顯示卡要花好幾毫秒，而且這段時間在這裡量不到，
    // 同一個畫面交兩三張，畫面就會停一下。所以相機在動的時候，一個畫面只做一張；
    // 相機不動時停一下看不出來，最多花 6 毫秒多做幾張（至少做一張），地面才會快點填滿
    // 還沒等夠久的先不做，但是要說還有事（isBusy），下一個畫面才會再來看
    const ready = needs.filter((item) => !item.isWaiting)
    ready.sort((a, b) => a.distance - b.distance)
    const start = performance.now()
    let isBusy = hasWaiting
    let hasBuilt = false
    ready.forEach(({ tile, canPaint }) => {
      const tileData = loader.get(tile.dataKey)
      // 資料還沒到就先不畫，到了會再畫一次畫面（看 city.js 的 onLoad）
      if (!tileData) {
        return
      }
      // 有資料了，說還有事：在等路網圖片的話，下一個畫面要再來看等夠久了沒有
      isBusy = true
      // 路網圖片沒到就先畫的話，等它到了同一張圖磚要再畫一次、再傳一次給顯示卡
      if (!canPaint) {
        return
      }
      const canBuild = !hasBuilt || (!isMoving && performance.now() - start < 6)
      if (canBuild) {
        build(tile, tileData)
        hasBuilt = true
      }
    })
    lastTime = now

    // 近的路網圖片先下載
    roadKeys.sort((a, b) => a.distance - b.distance)
    roadImages.want(roadKeys.map(({ key }) => key))

    // 圖片太多時，刪掉最久沒用到的；看全台灣用的那幾張不算，也不刪
    const names = Object.keys(tiles).filter(
      (name) => tiles[name].mesh && tiles[name].level > KEEP_LEVEL,
    )
    if (names.length > MAX_TILES) {
      names
        .sort((a, b) => tiles[a].time - tiles[b].time)
        .slice(0, names.length - MAX_TILES)
        .filter((name) => tiles[name].time !== now)
        .forEach(removeTile)
    }

    // 還沒畫的圖磚只記了位置，很久沒用到的也忘掉，要用的時候會再算
    const allNames = Object.keys(tiles)
    if (allNames.length > MAX_NAMES) {
      allNames
        .filter((name) => !tiles[name].mesh && tiles[name].time < now - 5000)
        .forEach((name) => delete tiles[name])
    }

    return {
      wanted: [...new Set(ready.map(({ tile }) => tile.dataKey))],
      isBusy: isBusy,
      isFull: isFull,
      shown: shown,
    }
  }

  return {
    group,
    update,
    remove() {
      Object.keys(tiles).forEach(removeTile)
      lastShown = []
      freeCanvases.length = 0
    },
  }
}
