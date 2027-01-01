import * as THREE from 'three'
import {
  areas,
  BUILDING_CELLS,
  getTileX,
  getTileY,
  MAX_DATA_LEVEL,
} from './tileMath.js'

// 把 buildingData.js 算好的房子和樹變成 3D

// 畫一小塊有窗戶的牆，貼在每棟房子上重複
function makeWindowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const pen = canvas.getContext('2d')

  pen.fillStyle = '#ffffff'
  pen.fillRect(0, 0, 128, 128)

  // 兩層樓、每層兩扇窗
  for (const x of [12, 76]) {
    for (const y of [16, 80]) {
      pen.fillStyle = '#b9c4c8'
      pen.fillRect(x, y, 40, 32)
      pen.fillStyle = '#8fa1a9'
      pen.fillRect(x + 3, y + 3, 16, 26)
      pen.fillRect(x + 21, y + 3, 16, 26)
    }
  }
  pen.fillStyle = '#e9e6e0'
  pen.fillRect(0, 60, 128, 3)
  pen.fillRect(0, 124, 128, 3)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

// 畫學校的走廊：後面是教室的門窗，前面有柱子和欄杆；兩層樓、兩間教室寬
function makeCorridorTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const pen = canvas.getContext('2d')

  for (const y of [0, 64]) {
    // 走廊裡面比較暗
    pen.fillStyle = '#a39f98'
    pen.fillRect(0, y, 128, 64)
    for (const x of [0, 64]) {
      pen.fillStyle = '#6f7f86'
      pen.fillRect(x + 12, y + 14, 28, 24)
      pen.fillStyle = '#7b6552'
      pen.fillRect(x + 46, y + 12, 12, 30)
      pen.fillStyle = '#c9c5bd'
      pen.fillRect(x + 25, y + 14, 2, 24)
      // 柱子
      pen.fillStyle = '#f6f4f0'
      pen.fillRect(x, y, 6, 64)
    }
    // 上面的樑和下面的欄杆
    pen.fillStyle = '#ffffff'
    pen.fillRect(0, y, 128, 8)
    pen.fillRect(0, y + 38, 128, 22)
    pen.fillStyle = '#d6d2ca'
    pen.fillRect(0, y + 38, 128, 2)
    pen.fillRect(0, y + 60, 128, 4)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

// 畫橋面，左、中、右三格：大馬路、小路、鐵軌；上下重複
function makeDeckTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 128
  const pen = canvas.getContext('2d')
  pen.fillStyle = '#e6e6e6'
  pen.fillRect(0, 0, 384, 128)

  // 兩邊的白線
  pen.fillStyle = '#ffffff'
  for (const x of [8, 117, 138, 243]) {
    pen.fillRect(x, 0, 4, 128)
  }
  // 中間的虛線：三個車道
  pen.fillRect(43, 0, 3, 56)
  pen.fillRect(81, 0, 3, 56)

  // 鐵軌和枕木
  pen.fillStyle = '#b5b0a8'
  for (let y = 0; y < 128; y += 8) {
    pen.fillRect(292, y, 56, 4)
  }
  pen.fillStyle = '#77736c'
  pen.fillRect(302, 0, 4, 128)
  pen.fillRect(334, 0, 4, 128)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

// 每張圖磚共用的材質和樹的形狀，只要做一次
function makeBuildingParts() {
  return {
    wall: new THREE.MeshStandardMaterial({
      map: makeWindowTexture(),
      vertexColors: true,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    corridor: new THREE.MeshStandardMaterial({
      map: makeCorridorTexture(),
      vertexColors: true,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    roof: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
    deck: new THREE.MeshStandardMaterial({
      map: makeDeckTexture(),
      vertexColors: true,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
    crown: new THREE.IcosahedronGeometry(2.8, 0),
    trunk: new THREE.CylinderGeometry(0.2, 0.3, 4, 4, 1, true),
    leaf: new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
    wood: new THREE.MeshStandardMaterial({ color: '#7a624c', roughness: 1 }),
  }
}

// 資料交給顯示卡之後，電腦這邊的那一份就不用留著
// 一張圖磚的房子有好幾 MB，幾十張都留著會佔掉很多記憶體
function freeArray() {
  this.array = null
}

// 把 buildingData.js 算好的一組面變成 3D；裡面沒有東西就回傳 null
// 房子有 marks（每一段排到哪裡），橋沒有
function makeMesh(data, material) {
  const { positions, normals, colors, uvs, indexes } = data
  if (indexes.length === 0) {
    return null
  }
  const geometry = new THREE.BufferGeometry()
  const add = (name, array, size, isPart) =>
    geometry.setAttribute(
      name,
      new THREE.BufferAttribute(array, size, isPart).onUpload(freeArray),
    )
  add('position', positions, 3)
  // true 代表用 byte 存的數字要換回 0 到 1
  add('normal', normals, 3, true)
  add('color', colors, 3, true)
  add('uv', uvs, 2)
  geometry.setIndex(new THREE.BufferAttribute(indexes, 1).onUpload(freeArray))

  // 房子的材質放在 [] 裡，three.js 才會照 geometry.groups 一段一段畫（看 showParts）
  // 一開始沒有 groups，所以什麼都不畫，等 city.js 決定要畫哪幾段
  const isHouse = data.marks.length > 0
  const mesh = new THREE.Mesh(geometry, isHouse ? [material] : material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  // 比場館的紅圈晚一點畫，房子才會蓋住紅圈（看 venueModels.js）
  mesh.renderOrder = 2
  mesh.userData.marks = data.marks
  return mesh
}

// 兩段要畫的房子中間，隔著這麼多以內不用畫的（3 個數字是一個三角形），就一起畫
// 多畫兩萬個三角形，比多畫一次還快
const MAX_EXTRA = 60000

// 決定一張圖磚的房子要畫哪幾段
// counts[i]：第 i 格要畫幾種大小的房子，0 是不畫，數字越大連越小的房子也畫
// 房子排的順序是：最大的第 0 格、第 1 格…，再來是第二大的第 0 格…（看 buildingData.js）
export function showParts(mesh, counts) {
  const { marks } = mesh.userData
  const { geometry } = mesh
  geometry.clearGroups()

  // 要畫的段落盡量合成一次畫：這台電腦畫得慢不是因為三角形多，而是畫的次數多
  // start、end 是現在這一次從哪裡畫到哪裡，-1 代表還沒開始
  let start = -1
  let end = 0
  marks.forEach((mark, i) => {
    const from = i === 0 ? 0 : marks[i - 1]
    const size = Math.floor(i / counts.length)
    const isShown = size < counts[i % counts.length]
    // 不用畫的、裡面沒有房子的段落都跳過
    if (!isShown || mark === from) {
      return
    }
    // 和上一段中間隔著不用畫的房子：隔得不多就順便一起畫，隔很多才分成兩次
    if (start !== -1 && from - end > MAX_EXTRA) {
      geometry.addGroup(start, end - start, 0)
      start = -1
    }
    if (start === -1) {
      start = from
    }
    end = mark
  })
  if (start !== -1) {
    geometry.addGroup(start, end - start, 0)
  }
  mesh.visible = geometry.groups.length > 0
}

// 同一種形狀用 InstancedMesh，幾百棵樹也只要畫一次
// 回傳 [樹葉, 樹幹]，沒有樹就是空的
function makeTrees(trees, parts) {
  const count = trees.length / 4
  if (count === 0) {
    return []
  }
  const crowns = new THREE.InstancedMesh(parts.crown, parts.leaf, count)
  const trunks = new THREE.InstancedMesh(parts.trunk, parts.wood, count)
  const matrix = new THREE.Matrix4()
  const color = new THREE.Color()

  for (let i = 0; i < count; i++) {
    const [x, y, z, size] = trees.subarray(i * 4, i * 4 + 4)
    matrix.makeScale(size, size, size)
    matrix.setPosition(x, y + 5 * size, z)
    crowns.setMatrixAt(i, matrix)
    // 每棵樹的深淺不一樣
    color.set('#7f9b5f').offsetHSL(0, 0, ((i * 0.37) % 1) * 0.1 - 0.05)
    crowns.setColorAt(i, color)
    matrix.setPosition(x, y + 2 * size, z)
    trunks.setMatrixAt(i, matrix)
  }

  // 樹幹很細，影子看不出來，就不算了
  crowns.castShadow = true
  crowns.renderOrder = 2
  trunks.renderOrder = 2
  return [crowns, trunks]
}

// 管理在背景蓋房子的程式
// groundData：每一格的高度（ground.js），onDone：一張圖磚蓋好了要做的事
export function makeBuilder(groundData, onDone) {
  const parts = makeBuildingParts()
  const worker = new Worker(new URL('./buildingWorker.js', import.meta.url), {
    type: 'module',
  })
  worker.postMessage(groundData)

  // 正在蓋的圖磚；名稱是圖磚的編號，內容是在哪一區
  const waiting = {}

  worker.onmessage = (event) => {
    const { key, result } = event.data
    const area = waiting[key]
    delete waiting[key]
    if (!result) {
      // 失敗了，5 秒後可以再試一次
      waiting[key] = area
      setTimeout(() => delete waiting[key], 5000)
      return
    }

    const [level, x, y] = key.split('/').map(Number)
    const left = getTileX(area, level, x)
    const top = getTileY(area, level, y)
    // 一格有多寬、多高（公里）
    const cellWidth = (getTileX(area, level, x + 1) - left) / BUILDING_CELLS
    const cellHeight = (getTileY(area, level, y + 1) - top) / BUILDING_CELLS

    // 整張圖磚的牆、走廊、屋頂各是一個 3D 物件，city.js 用 showParts 決定要畫哪幾段
    // （曾經每一格各做一個，結果顯示卡要畫的次數變成 4 倍，反而比較慢）
    const walls = makeMesh(result.walls, parts.wall)
    const corridors = makeMesh(result.corridors, parts.corridor)
    const roofs = makeMesh(result.roofs, parts.roof)
    const houses = [walls, corridors, roofs].filter((mesh) => mesh)
    // 一個一個加：這一張沒有房子的時候，add() 裡面不放東西，three.js 會顯示錯誤訊息
    const houseGroup = new THREE.Group()
    houses.forEach((mesh) => houseGroup.add(mesh))

    // 屋頂的四周都有牆，牆的影子已經包含屋頂的影子，所以屋頂不用再算一次
    if (roofs) {
      roofs.castShadow = false
    }

    // 每一格的樹是分開的；x、y 是這一格的中心，radius 是中心到角落的距離（公里）
    const treeGroup = new THREE.Group()
    const cells = result.trees.map((list, i) => {
      const trees = makeTrees(list, parts)
      trees.forEach((mesh) => treeGroup.add(mesh))
      return {
        x: left + ((i % BUILDING_CELLS) + 0.5) * cellWidth,
        y: top + (Math.floor(i / BUILDING_CELLS) + 0.5) * cellHeight,
        radius: Math.hypot(cellWidth, cellHeight) / 2,
        trees: trees,
      }
    })

    // 橋會跨過很多格，所以整張圖磚放在一起
    const roadGroup = new THREE.Group()
    const roads = [
      makeMesh(result.decks, parts.deck),
      makeMesh(result.sides, parts.roof),
    ].filter((mesh) => mesh)
    roads.forEach((mesh) => roadGroup.add(mesh))

    const group = new THREE.Group()
    group.add(houseGroup, roadGroup, treeGroup)
    group.position.set(left, 0, top)
    group.scale.setScalar(0.001) // 公尺換成公里

    // casters：會照出影子的房子，只有牆
    const casters = [walls, corridors].filter((mesh) => mesh)
    onDone(key, {
      ...{ group, houseGroup, roadGroup, treeGroup },
      ...{ cells, houses, casters },
    })
  }

  return {
    // 開始蓋一張圖磚；最多同時蓋 2 張，移動到別的地方時才不會等太久
    build(area, x, y) {
      const key = MAX_DATA_LEVEL + '/' + x + '/' + y
      if (!waiting[key] && Object.keys(waiting).length < 2) {
        waiting[key] = area
        worker.postMessage({ key, areaNumber: areas.indexOf(area) })
      }
    },

    remove() {
      worker.terminate()
      Object.values(parts).forEach((part) => {
        part.map?.dispose()
        part.dispose()
      })
    },
  }
}

// 不用的時候，把佔用的記憶體還給電腦（材質是共用的，不能刪）
export function removeBuildings({ group, houseGroup, roadGroup, treeGroup }) {
  group.removeFromParent()
  const meshes = [...houseGroup.children, ...roadGroup.children]
  meshes.forEach((mesh) => mesh.geometry.dispose())
  treeGroup.children.forEach((mesh) => mesh.dispose())
}
