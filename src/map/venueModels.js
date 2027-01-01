import * as THREE from 'three'
import venues from '../data/venues.js'
import { getVenuePlace, VENUE_WIDTH } from '../places.js'
import { loadModel, removeModel } from './loadModel.js'
import { cutModelFloor } from './modelLook.js'
import { makeRoadMask } from './roadMask.js'
import { getMountainScale } from './terrain.js'

// 同時最多出現幾個模型
const MAX_MODELS = 60

// 畫面比這個寬度小（公里），才看得清楚模型旁邊的馬路，這時模型的地板才需要讓開馬路
const ROAD_WIDTH = 1.5

// 模型這麼久（毫秒）沒用到，就從記憶體拿掉，要用的時候再下載
// 不拿掉的話，逛過的模型會一直留著，記憶體越用越多
const KEEP_TIME = 20000

// 管理地圖上所有場館的 3D 模型
// 離得很遠時模型會放大，才看得清楚；放大到街道就變成真正的大小
// onLoad：模型下載好了要做的事（重新畫一次畫面）
export function makeVenueModels(terrain, onLoad) {
  const group = new THREE.Group()

  // 地圖是不是已經關掉了
  let isRemoved = false

  // 有演出的場館，底下有一圈紅色；選了場館之後，只有選到的才有
  const ringGeometry = new THREE.RingGeometry(1.02, 1.1, 64)
  ringGeometry.rotateX(-Math.PI / 2)
  // 不檢查前後（depthTest），才不會被山坡切掉一半；
  // 用 renderOrder 讓它在地面之後、模型之前畫，模型就會蓋住它
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: '#c81e3e',
    depthTest: false,
    depthWrite: false,
  })

  const items = venues.map((venue) => {
    const root = new THREE.Group()
    const ring = new THREE.Mesh(ringGeometry, ringMaterial)
    ring.scale.setScalar(venue.radius)
    ring.position.y = 0.6
    ring.renderOrder = 1
    root.add(ring)
    root.visible = false
    root.userData.venueId = venue.id
    group.add(root)

    return {
      venue: venue,
      place: getVenuePlace(venue),
      root: root,
      ring: ring,
      // 要不要顯示，appear 是出現了多少（0 到 1），慢慢變大
      isShown: false,
      appear: 0,
      // 模型現在放大幾倍
      scale: 1,
      // 簡單和精細的模型，還沒下載就是 null
      small: null,
      detail: null,
      isLoadingSmall: false,
      isLoadingDetail: false,
      // 附近馬路的圖（roadMask.js），還沒做就是 null
      roads: null,
      isLoadingRoads: false,
      // 上次出現在畫面上、上次用到精細模型的時間
      shownTime: 0,
      detailTime: 0,
    }
  })

  // 用場館的 id 找，比一個一個找快
  const itemsById = new Map(items.map((item) => [item.venue.id, item]))

  // 場館的地面在畫面裡有多高（公里）
  function getGround(venue, width) {
    return (
      terrain.getLift(venue.city, width) +
      venue.ground * 0.001 * getMountainScale(width)
    )
  }

  // 下載一個模型，好了就放進地圖；name 是 'small' 或 'detail'
  function load(item, name, url) {
    const flag = name === 'small' ? 'isLoadingSmall' : 'isLoadingDetail'
    if (item[flag] || !url) {
      return
    }
    item[flag] = true

    loadModel(url)
      .then((model) => {
        // 下載到一半地圖就關掉了，這個模型用不到了
        if (isRemoved) {
          removeModel(model)
          return
        }
        item[name] = model
        model.traverse((part) => {
          part.renderOrder = 2
        })
        model.visible = false
        if (item.roads) {
          cutModelFloor(model, item.roads)
        }
        item.root.add(model)
        onLoad()
      })
      .catch(() => {
        // 下載失敗，10 秒後才可以再試一次
        setTimeout(() => {
          item[flag] = false
        }, 10000)
      })
  }

  // 把一個場館下載好的模型拿掉；name 是 'small' 或 'detail'
  function unload(item, name) {
    if (item[name]) {
      removeModel(item[name])
      item[name] = null
      item[name === 'small' ? 'isLoadingSmall' : 'isLoadingDetail'] = false
    }
  }

  // 很久沒用到的模型拿掉
  function unloadOld(item, now) {
    if (now - item.detailTime > KEEP_TIME) {
      unload(item, 'detail')
    }
    if (now - item.shownTime > KEEP_TIME) {
      unload(item, 'small')
      // 馬路的圖也不用留著
      if (item.roads) {
        item.roads.texture.dispose()
        item.roads = null
        item.isLoadingRoads = false
      }
    }
  }

  // 模型的地板（廣場、草地）不可以蓋住馬路：查出附近的馬路，交給模型的材質
  function loadRoads(item) {
    if (item.isLoadingRoads) {
      return
    }
    item.isLoadingRoads = true

    makeRoadMask(item.venue)
      .then((roads) => {
        // 附近沒有馬路就不用改
        if (!roads) {
          return
        }
        // 做到一半地圖就關掉了，這張圖用不到了
        if (isRemoved) {
          roads.texture.dispose()
          return
        }
        item.roads = roads
        if (item.small) {
          cutModelFloor(item.small, roads)
        }
        if (item.detail) {
          cutModelFloor(item.detail, roads)
        }
        onLoad()
      })
      .catch(() => {
        // 下載失敗，10 秒後才可以再試一次
        setTimeout(() => {
          item.isLoadingRoads = false
        }, 10000)
      })
  }

  // 決定要顯示哪些模型、放在哪裡、多大
  // view：現在的畫面 { x, y, width }，pixel：畫面上 1px 等於幾公里
  // data：VenueMap 傳來的狀態，speed：動畫一次前進多少
  // viewLayers：查某個地方在近、中、遠哪一層的工具（viewLayers.js）
  function update(view, pixel, data, speed, viewLayers) {
    const { width } = view
    const now = performance.now()
    let isMoving = false

    // 1. 找出可以顯示的場館
    const list = items.filter((item) => {
      if (!item.venue.model3d || !data.layers.models || !data.hasModels) {
        return false
      }
      if (!data.visibleIds.has(item.venue.id)) {
        return false
      }
      // 還沒放大到街道時，只顯示選到的縣市
      if (width > VENUE_WIDTH && item.venue.city !== data.countyName) {
        return false
      }
      return (
        Math.hypot(item.place.x - view.x, item.place.y - view.y) < width * 1.5
      )
    })

    // 2. 選到的場館最優先，再來是有演出的，最後是比較大的
    const getOrder = (item) =>
      (item.venue.id === data.venueId ? 10000 : 0) +
      (data.playingIds.has(item.venue.id) ? 5000 : 0) +
      item.venue.radius
    list.sort((a, b) => getOrder(b) - getOrder(a))

    // 3. 場館越多，模型越小；至少要有這麼多 px 才看得清楚
    const size = list.length > 30 ? 34 : list.length > 7 ? 46 : 60

    // 一個一個放，跟前面的撞在一起就不放（會變成圓點）
    const shown = []
    list.forEach((item) => {
      const radius = item.venue.radius / 1000
      const scale = Math.max(1, (size * pixel) / radius)

      // 放大過的模型不能碰到別人；真正大小的模型本來就不會撞在一起，可以近一點
      // 已經顯示的可以再近一點，才不會一直出現又消失
      const near = (scale > 1.05 ? 0.95 : 0.4) * (item.isShown ? 0.85 : 1)
      const isFree = shown.every(
        (other) =>
          Math.hypot(
            other.place.x - item.place.x,
            other.place.y - item.place.y,
          ) >
          (radius * scale + other.realRadius) * near,
      )

      if (isFree && shown.length < MAX_MODELS) {
        item.scale = scale
        item.realRadius = radius * scale
        shown.push(item)
      }
    })

    // 4. 更新每個模型的位置和大小
    items.forEach((item) => {
      const { root, venue, place } = item
      item.isShown = shown.includes(item)

      const goal = item.isShown ? 1 : 0
      if (Math.abs(goal - item.appear) > 0.01) {
        item.appear += (goal - item.appear) * speed
        isMoving = true
      } else {
        item.appear = goal
      }

      root.visible = item.appear > 0.02
      if (!root.visible) {
        unloadOld(item, now)
        return
      }
      item.shownTime = now

      // 公尺換成公里，所以乘 0.001
      root.scale.setScalar(item.scale * item.appear * 0.001)
      root.position.set(place.x, getGround(venue, width), place.y)

      // 相機看不看得到這個模型；範圍要包含模型的高度和影子，再多算一點，
      // 模型在進到畫面之前就可以先下載
      const distance = Math.hypot(place.x - view.x, place.y - view.y)
      const reach = item.realRadius + venue.top * 0.001 * item.scale + 0.05
      const isSeen = viewLayers.isSeen(place.x, place.y, reach)
      // 選到的場館，還有離相機夠近、看得到的場館，才用精細的模型
      const isDetail =
        venue.id === data.venueId ||
        (isSeen && viewLayers.isDetailed(place.x, place.y, item.realRadius))
      load(item, 'small', venue.model3dSmall)
      if (isDetail) {
        load(item, 'detail', venue.model3d)
      }
      if (width < ROAD_WIDTH && distance < width) {
        loadRoads(item)
      }

      const useDetail = item.detail && (isDetail || !item.small)
      // 精細的模型有在用就記下時間，太久沒用到的會拿掉
      if (isDetail || useDetail) {
        item.detailTime = now
      }
      unloadOld(item, now)
      // 相機看不到的模型不用畫，也不用算它的影子
      if (item.detail) {
        item.detail.visible = Boolean(useDetail) && isSeen
      }
      if (item.small) {
        item.small.visible = !useDetail && isSeen
      }
      item.ring.visible = data.venueId
        ? venue.id === data.venueId
        : data.playingIds.has(venue.id)
    })

    return isMoving
  }

  // 這個場館的圓點，是不是被別的場館放大過的模型蓋住了
  function isCovered(item) {
    return items.some(
      (other) =>
        other.isShown &&
        other !== item &&
        other.scale > 1.05 &&
        Math.hypot(other.place.x - item.place.x, other.place.y - item.place.y) <
          other.realRadius,
    )
  }

  // 離開地圖時，把所有模型都拿掉
  function remove() {
    isRemoved = true
    items.forEach((item) => {
      unload(item, 'small')
      unload(item, 'detail')
      item.roads?.texture.dispose()
      item.roads = null
    })
  }

  return { group, items, itemsById, update, getGround, isCovered, remove }
}
