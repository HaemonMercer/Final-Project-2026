import * as THREE from 'three'
import { limit, VENUE_WIDTH } from '../places.js'
import { makeBuilder, removeBuildings, showParts } from './buildings.js'
import { makeGround } from './ground.js'
import { makeGroundTiles } from './groundTiles.js'
import { getLabels } from './labels.js'
import { makeRoadImages } from './roadImages.js'
import { makeTileLoader } from './tileData.js'
import {
  findArea,
  getTileX,
  getTileY,
  MAX_DATA_LEVEL,
  toTileX,
  toTileY,
} from './tileMath.js'
import { FAR, HOUSE_LEVELS, NEAR } from './viewLayers.js'

// 整個台灣的街道：移動到哪裡，就下載那裡的圖磚，蓋出道路、房子和樹

// 畫面比這個寬度小（公里），才蓋立體的房子
const BUILDING_WIDTH = VENUE_WIDTH * 1.3

// 最多留著幾張圖磚的房子
const MAX_BLOCKS = 36

// 地名和路名最快多久換一次（毫秒）
// 縮放的時候，要標哪些地名幾乎每個畫面都不一樣；每換一次，React 就要把地圖上
// 幾百個文字重新算一遍、重新量大小，所以不能每個畫面都換
const LABEL_TIME = 200

// groundData：每一格的高度（ground.js 的 loadGround），terrain：地形
// onLoad：下載好新的圖磚時要做的事（重新畫一次畫面）
export function makeCity(groundData, terrain, maxAnisotropy, onLoad) {
  const ground = makeGround(groundData)
  const group = new THREE.Group()
  const loader = makeTileLoader(onLoad)
  const roadImages = makeRoadImages(onLoad)
  const tiles = makeGroundTiles(ground, loader, roadImages, maxAnisotropy)
  group.add(tiles.group)

  // 蓋好的房子，名稱是圖磚的編號，例如 '14/13721/7014'
  const blocks = {}
  const builder = makeBuilder(groundData, (key, block) => {
    // shown：現在畫的是哪幾段房子（看 update），還沒決定就是空的
    blocks[key] = { ...block, grow: 0, time: performance.now(), shown: '' }
    // 每一格的地面有多高（公里），用來判斷相機看不看得到這一格
    block.cells.forEach((cell) => {
      cell.height = ground.getMeters(cell.x, cell.y) * 0.001
    })
    group.add(block.group)
    onLoad()
  })

  // 地面填滿了多少（0 到 1），填滿之後才把下面粗糙的地形藏起來
  let full = 0

  // 上一次算文字時的畫面和圖磚，沒有改變就不用再算；labelTime 是上一次什麼時候算的
  let labelKey = ''
  let labels = []
  let labelTime = 0

  // 畫面中間附近需要哪些第 14 級的圖磚，近的排前面
  function findBlocks(view) {
    const area = findArea(view.x, view.y)
    // 看得越遠，需要的範圍越大
    const far = limit(view.width * 0.9 + 1, 1.8, 5)
    const level = MAX_DATA_LEVEL
    const toX = (x) => toTileX(level, 120.95 + (x - area.moveX) / 102)
    const toY = (y) => toTileY(level, 23.6 - (y - area.moveY) / 110.8)
    const list = []

    for (
      let x = Math.floor(toX(view.x - far));
      x <= Math.floor(toX(view.x + far));
      x++
    ) {
      for (
        let y = Math.floor(toY(view.y - far));
        y <= Math.floor(toY(view.y + far));
        y++
      ) {
        const left = getTileX(area, level, x)
        const right = getTileX(area, level, x + 1)
        const top = getTileY(area, level, y)
        const bottom = getTileY(area, level, y + 1)
        const distance = Math.hypot(
          Math.max(left - view.x, 0, view.x - right),
          Math.max(top - view.y, 0, view.y - bottom),
        )
        if (distance < far) {
          list.push({
            ...{ key: level + '/' + x + '/' + y, area, x, y, distance },
            // 這張圖磚的中心，以及中心到角落的距離
            middleX: (left + right) / 2,
            middleY: (top + bottom) / 2,
            radius: Math.hypot(right - left, bottom - top) / 2,
          })
        }
      }
    }
    return list.sort((a, b) => a.distance - b.distance)
  }

  // 每次畫之前更新，回傳還有沒有在動
  // view：現在的畫面，data：VenueMap 傳來的狀態，speed：動畫一次前進多少
  // viewLayers：查某個地方在近、中、遠哪一層的工具（viewLayers.js）
  function update(camera, view, data, speed, viewLayers) {
    const now = performance.now()
    const result = tiles.update(camera, view.width, terrain, data, full)
    let isMoving = result.isBusy

    // 1. 房子
    const isClose = view.width < BUILDING_WIDTH
    const list = isClose ? findBlocks(view) : []
    Object.values(blocks).forEach((block) => {
      block.group.visible = false
    })

    list.forEach((item) => {
      // 整張圖磚都在遠的那一層：只看得到地面，房子不用蓋也不用畫
      const { middleX, middleY, radius } = item
      if (viewLayers.getLayer(middleX, middleY, radius) === FAR) {
        return
      }
      if (!blocks[item.key]) {
        builder.build(item.area, item.x, item.y)
      }

      const block = blocks[item.key]
      if (!block) {
        return
      }
      block.time = now
      block.group.visible = true
      block.houseGroup.visible = data.layers.buildings
      block.treeGroup.visible = data.layers.parks

      // 一格一格看在哪一層，決定畫得多仔細
      // counts：每一格要畫幾種大小的房子，0 是不畫（看 buildings.js 的 showParts）
      let hasNear = false
      const counts = block.cells.map((cell) => {
        const { x, y, radius, height } = cell
        const layer = viewLayers.getLayer(x, y, radius)
        // 相機看不到的那幾格不用畫
        // 範圍多算 150 公尺，畫面外面的高樓照進來的影子才不會不見
        const isSeen =
          layer !== FAR && viewLayers.isSeen(x, y, radius + 0.15, height)
        const isNear = isSeen && layer === NEAR
        hasNear = hasNear || isNear

        // 樹很小，近的才畫
        cell.trees.forEach((mesh) => {
          mesh.visible = isNear
        })

        if (!isSeen) {
          return 0
        }
        // 近的全部畫：HOUSE_LEVELS 的每一種，再加上剩下最小的
        if (isNear) {
          return HOUSE_LEVELS.length + 1
        }
        // 中間那一層：離得越遠，越小的房子越不用畫
        const width = viewLayers.getWidth(x, y, radius)
        return HOUSE_LEVELS.findLastIndex((step) => width < step.width) + 1
      })

      // 和上次不一樣才重新決定要畫哪幾段
      const shown = counts.join(' ')
      if (shown !== block.shown) {
        block.shown = shown
        block.houses.forEach((mesh) => showParts(mesh, counts))
      }

      // 離得遠時影子很小，不用算：有任何一格在近的那一層，房子和橋才算影子
      block.casters.forEach((mesh) => {
        mesh.castShadow = hasNear
      })
      block.roadGroup.visible = data.layers.roads
      block.roadGroup.children.forEach((mesh) => {
        mesh.castShadow = hasNear
      })

      // 剛出現時從地面慢慢升起來
      if (block.grow < 1) {
        block.grow = Math.min(block.grow + speed * 0.3, 1)
        block.group.position.y = -0.06 * (1 - block.grow) ** 3
        isMoving = true
      }
    })

    // 房子太多時，刪掉最久沒看的
    const names = Object.keys(blocks)
    if (names.length > MAX_BLOCKS) {
      names
        .sort((a, b) => blocks[a].time - blocks[b].time)
        .slice(0, names.length - MAX_BLOCKS)
        .filter((name) => blocks[name].time !== now)
        .forEach((name) => {
          removeBuildings(blocks[name])
          delete blocks[name]
        })
    }

    // 2. 下載需要的圖磚：先下載地面，再下載房子
    loader.want([...result.wanted, ...list.map((item) => item.key)])

    // 3. 地面都填滿了，才把下面的地形往下藏
    //    還沒填滿時要馬上把地形放回來，不然會看到下面的海
    const goal = result.isFull && view.width < VENUE_WIDTH * 4 ? 1 : 0
    if (!result.isFull) {
      full = 0
    }
    if (Math.abs(goal - full) > 0.01) {
      full += (goal - full) * speed
      isMoving = true
    } else {
      full = goal
    }
    terrain.sink(full * 0.6)

    // 4. 附近的地名和路名
    const labelTiles = isClose
      ? list.map((item) => ({ ...item, level: MAX_DATA_LEVEL }))
      : result.shown.map((tile) => {
          const [level, x, y] = tile.dataKey.split('/').map(Number)
          return { key: tile.dataKey, area: tile.area, level, x, y }
        })
    const step = view.width * 0.15
    const key = [
      Math.round(view.x / step),
      Math.round(view.y / step),
      Math.round(Math.log2(view.width) * 3),
      ...labelTiles.map((tile) => tile.key + Boolean(loader.get(tile.key))),
    ].join(' ')
    if (key !== labelKey && now - labelTime < LABEL_TIME) {
      // 才剛換過，等一下再換；說「還在動」，下一個畫面才會再來看
      isMoving = true
    } else if (key !== labelKey) {
      labelKey = key
      labelTime = now
      labels = getLabels(
        view,
        labelTiles
          .map((tile) => ({ ...tile, data: loader.get(tile.key) }))
          .filter((tile) => tile.data),
        ground,
      )
    }

    return isMoving
  }

  return {
    group: group,
    update: update,
    getLabels: () => labels,
    hasError: loader.hasError,

    remove() {
      tiles.remove()
      Object.values(blocks).forEach(removeBuildings)
      builder.remove()
    },
  }
}
