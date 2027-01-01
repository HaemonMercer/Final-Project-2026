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

  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  // 比場館的紅圈晚一點畫，房子才會蓋住紅圈（看 venueModels.js）
  mesh.renderOrder = 2
  // 房子從大排到小，marks 是每一種大小排到哪裡；離得遠時只畫前面那一段（看 city.js）
  mesh.userData.marks = data.marks
  return mesh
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

    // 每一格的房子和樹是分開的 3D 物件，city.js 才能一格一格決定要畫得多仔細
    // x、y 是這一格的中心，radius 是中心到角落的距離（公里）
    const houseGroup = new THREE.Group()
    const treeGroup = new THREE.Group()
    const cells = result.cells.map((cell, i) => {
      const walls = makeMesh(cell.walls, parts.wall)
      const corridors = makeMesh(cell.corridors, parts.corridor)
      const roofs = makeMesh(cell.roofs, parts.roof)
      const houses = [walls, corridors, roofs].filter((mesh) => mesh)
      const trees = makeTrees(cell.trees, parts)
      houseGroup.add(...houses)
      treeGroup.add(...trees)

      // 屋頂的四周都有牆，牆的影子已經包含屋頂的影子，所以屋頂不用再算一次
      if (roofs) {
        roofs.castShadow = false
      }

      return {
        x: left + ((i % BUILDING_CELLS) + 0.5) * cellWidth,
        y: top + (Math.floor(i / BUILDING_CELLS) + 0.5) * cellHeight,
        radius: Math.hypot(cellWidth, cellHeight) / 2,
        houses: houses,
        trees: trees,
        // 會照出影子的只有牆和樹葉
        casters: [walls, corridors, trees[0]].filter((mesh) => mesh),
      }
    })

    // 橋會跨過很多格，所以整張圖磚放在一起
    const roadGroup = new THREE.Group()
    const roads = [
      makeMesh(result.decks, parts.deck),
      makeMesh(result.sides, parts.roof),
    ].filter((mesh) => mesh)
    roadGroup.add(...roads)

    const group = new THREE.Group()
    group.add(houseGroup, roadGroup, treeGroup)
    group.position.set(left, 0, top)
    group.scale.setScalar(0.001) // 公尺換成公里

    onDone(key, { group, houseGroup, roadGroup, treeGroup, cells })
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
