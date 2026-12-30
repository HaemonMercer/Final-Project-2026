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
const MAX_TILES = 170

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
        vec4 paint = texture2D(map, vMapUv);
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

// 一張圖磚的立體地面：切成很多小格，每個角放在地形的高度
function makeGeometry(tile, ground) {
  const { area, level, x, y, left, top } = tile
  const count = level <= 8 ? 96 : level <= 15 ? 64 : 32
  const isDetail = level >= 12
  const positions = []
  const lands = []
  const slopes = []
  const rocks = []
  const shades = []
  const uvs = []
  const indexes = []
  const color = new THREE.Color()

  // 隔多遠的高度相減來算坡度（公里），越細的圖磚看得到越小的起伏
  const size = tile.right - left
  const gap = Math.max(size / count, 0.02)

  // 最外面多一圈，位置一樣但是低一點，像裙子一樣遮住旁邊圖磚的縫
  const row = count + 3
  for (let j = -1; j <= count + 1; j++) {
    const partY = limit(j, 0, count) / count
    const py = getTileY(area, level, y + partY)
    for (let i = -1; i <= count + 1; i++) {
      const partX = limit(i, 0, count) / count
      const px = getTileX(area, level, x + partX)
      const isSkirt = i < 0 || j < 0 || i > count || j > count
      const city = ground.getCity(px, py)
      const near = findArea(px, py)
      const rock = ground.getRock(px, py)
      const meters = ground.getMeters(px, py)

      positions.push(px - left, 0, py - top)
      uvs.push(partX, 1 - partY)
      lands.push(
        meters - (isSkirt ? size * 25 : 0),
        city === 0 && isDetail ? DETAIL_SEA : city,
        // 不是這一區的就隱藏，例如台灣海峽的圖磚不能蓋住移過來的金門
        near === area ? 0 : 1,
      )
      slopes.push(
        (ground.getMeters(px + gap, py) - ground.getMeters(px - gap, py)) /
          (gap * 2000),
        (ground.getMeters(px, py + gap) - ground.getMeters(px, py - gap)) /
          (gap * 2000),
      )
      // 比旁邊低多少：山谷是正的，山脊是負的
      const around =
        (ground.getMeters(px - 0.2, py) +
          ground.getMeters(px + 0.2, py) +
          ground.getMeters(px, py - 0.2) +
          ground.getMeters(px, py + 0.2)) /
        4
      shades.push(limit((around - meters) / 60, -0.5, 1))
      color.set(rock?.color ?? ROCK_COLOR)
      rocks.push(color.r, color.g, color.b, rock?.part ?? 0)

      if (i <= count && j <= count) {
        const a = (j + 1) * row + i + 1
        const c = a + row
        indexes.push(a, c, a + 1, a + 1, c, c + 1)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  const add = (name, list, size) =>
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
  add('position', positions, 3)
  add('uv', uvs, 2)
  add('land', lands, 3)
  add('slope', slopes, 2)
  add('rock', rocks, 4)
  add('shade', shades, 1)
  geometry.setIndex(indexes)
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

  // 已經用過的圖磚，名稱是「第幾區/級數/x/y」
  const tiles = {}
  let paintedLayers = null
  let version = 0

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
      }
    }
    return tiles[name]
  }

  // 畫出圖片、做出地面
  function build(tile, data) {
    const images = getRoadImages(tile)
    const { level, part } = tile
    const canvas = paintTile(data, paintedLayers, level, part, images)
    tile.roadCount = images.length
    if (!tile.mesh) {
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.anisotropy = maxAnisotropy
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
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(matrix)
    const now = performance.now()
    const eye = camera.position
    const needs = []
    const roadKeys = []

    // 選出這張圖磚的範圍要顯示什麼；isFull 是有沒有全部填滿
    function pick(tile) {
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
        // 路網圖片後來才下載好的話，要再畫一次
        const count = roads ? getRoadImages(tile).length : 0
        if (roads && count < tile.roadParts.length) {
          tile.roadParts.forEach(({ key }) => roadKeys.push({ key, distance }))
        }
        const isOld = tile.version !== version || tile.roadCount < count
        if (!tile.mesh || isOld) {
          needs.push({ tile, distance })
        }
        return tile.mesh
          ? { list: [tile], isFull: true }
          : { list: [], isFull: false }
      }

      const { area, level, x, y } = tile
      const parts = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ].map(([i, j]) => pick(getTile(area, level + 1, x * 2 + i, y * 2 + j)))
      // 細的還沒全部好，就先用粗的；但是太粗的會糊成一片，不如先空著
      const isRough = size > Math.max(distance, 0.05) * SPLIT_SIZE * 9
      if (tile.mesh && !isRough && !parts.every((part) => part.isFull)) {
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
            shown.push(...pick(tile).list)
          }
        }
      }
    })

    // 顯示選出來的，其他的隱藏
    Object.values(tiles).forEach((tile) => {
      if (tile.mesh) {
        tile.mesh.visible = false
      }
    })
    shown.forEach((tile) => {
      tile.mesh.visible = true
    })

    // 遠方的還沒好沒關係，只看附近的；width 差不多就是相機的距離
    const isFull = needs.every(
      ({ tile, distance }) => tile.mesh || distance > width * 2.5,
    )

    // 近的先做；每次最多花 6 毫秒（至少做一張），畫面才不會停頓
    needs.sort((a, b) => a.distance - b.distance)
    const start = performance.now()
    let isBusy = false
    needs.forEach(({ tile }) => {
      const tileData = loader.get(tile.dataKey)
      if (!tileData) {
        return
      }
      if (!isBusy || performance.now() - start < 6) {
        build(tile, tileData)
      }
      isBusy = true
    })

    // 近的路網圖片先下載
    roadKeys.sort((a, b) => a.distance - b.distance)
    roadImages.want(roadKeys.map(({ key }) => key))

    // 圖片太多時，刪掉最久沒用到的
    const names = Object.keys(tiles).filter((name) => tiles[name].mesh)
    if (names.length > MAX_TILES) {
      names
        .sort((a, b) => tiles[a].time - tiles[b].time)
        .slice(0, names.length - MAX_TILES)
        .filter((name) => tiles[name].time !== now)
        .forEach(removeTile)
    }

    return {
      wanted: [...new Set(needs.map(({ tile }) => tile.dataKey))],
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
    },
  }
}
