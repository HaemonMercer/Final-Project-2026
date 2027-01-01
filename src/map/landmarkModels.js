import * as THREE from 'three'
import landmarks from '../data/allLandmarks.js'
import { getVenuePlace, VENUE_WIDTH } from '../places.js'
import { loadModel, removeModel } from './loadModel.js'
import { getMountainScale } from './terrain.js'
import { FAR } from './viewLayers.js'

// 畫面比這個寬度小（公里），才顯示景點的模型
const SHOW_WIDTH = VENUE_WIDTH * 1.3

// 模型這麼久（毫秒）沒用到，就從記憶體拿掉，要用的時候再下載
const KEEP_TIME = 20000

// 管理知名景點和學校的 3D 模型，它們是地圖的背景，不能點
// 永遠是真正的大小，所以比 venueModels.js 簡單很多
// onLoad：模型下載好了要做的事（重新畫一次畫面）
export function makeLandmarkModels(terrain, onLoad) {
  const group = new THREE.Group()

  // 地圖是不是已經關掉了
  let isRemoved = false

  const items = landmarks.map((landmark) => {
    const root = new THREE.Group()
    root.scale.setScalar(0.001) // 公尺換成公里
    root.visible = false
    group.add(root)

    return {
      landmark: landmark,
      place: getVenuePlace(landmark),
      root: root,
      // 簡單和精細的模型，還沒下載就是 null
      small: null,
      detail: null,
      isLoading: { small: false, detail: false },
      // 上次出現在畫面上、上次用到精細模型的時間
      shownTime: 0,
      detailTime: 0,
    }
  })

  // 下載一個模型，好了就放進地圖；name 是 'small' 或 'detail'
  function load(item, name, url) {
    if (item.isLoading[name]) {
      return
    }
    item.isLoading[name] = true

    loadModel(url)
      .then((model) => {
        // 下載到一半地圖就關掉了，這個模型用不到了
        if (isRemoved) {
          removeModel(model)
          return
        }
        model.traverse((part) => {
          part.renderOrder = 2
        })
        model.visible = false
        item[name] = model
        item.root.add(model)
        onLoad()
      })
      .catch(() => {
        // 下載失敗，10 秒後才可以再試一次
        setTimeout(() => {
          item.isLoading[name] = false
        }, 10000)
      })
  }

  // 把一個景點下載好的模型拿掉；name 是 'small' 或 'detail'
  function unload(item, name) {
    if (item[name]) {
      removeModel(item[name])
      item[name] = null
      item.isLoading[name] = false
    }
  }

  // 很久沒用到的模型拿掉，不然逛過的模型會一直留著，記憶體越用越多
  function unloadOld(item, now) {
    if (now - item.detailTime > KEEP_TIME) {
      unload(item, 'detail')
    }
    if (now - item.shownTime > KEEP_TIME) {
      unload(item, 'small')
    }
  }

  // 每次畫之前更新；view：現在的畫面，data：VenueMap 傳來的狀態
  // viewLayers：查某個地方在近、中、遠哪一層的工具（viewLayers.js）
  function update(view, data, viewLayers) {
    const { width } = view
    const now = performance.now()

    items.forEach((item) => {
      const { landmark, place, root } = item
      const distance = Math.hypot(place.x - view.x, place.y - view.y)
      const radius = landmark.radius / 1000
      // 遠的那一層不畫
      const layer = viewLayers.getLayer(place.x, place.y, radius)
      root.visible =
        data.layers.models &&
        width < SHOW_WIDTH &&
        distance < width + 1.5 &&
        layer !== FAR
      if (!root.visible) {
        unloadOld(item, now)
        return
      }
      item.shownTime = now

      root.position.set(
        place.x,
        terrain.getLift(landmark.city, width) +
          landmark.ground * 0.001 * getMountainScale(width),
        place.y,
      )

      // 相機看不看得到這個模型；範圍要包含模型的高度和影子，再多算一點，
      // 模型在進到畫面之前就可以先下載
      const reach = radius + landmark.top * 0.001 + 0.05
      const isSeen = viewLayers.isSeen(place.x, place.y, reach)
      // 離相機夠近、看得到的，才用精細的模型
      const isDetail = isSeen && viewLayers.isDetailed(place.x, place.y, radius)
      load(item, 'small', landmark.model3dSmall)
      if (isDetail) {
        load(item, 'detail', landmark.model3d)
      }

      const useDetail = Boolean(item.detail && (isDetail || !item.small))
      if (isDetail || useDetail) {
        item.detailTime = now
      }
      unloadOld(item, now)
      // 相機看不到的模型不用畫，也不用算它的影子
      if (item.detail) {
        item.detail.visible = useDetail && isSeen
      }
      if (item.small) {
        item.small.visible = !useDetail && isSeen
      }
    })
  }

  // 離開地圖時，把所有模型都拿掉
  function remove() {
    isRemoved = true
    items.forEach((item) => {
      unload(item, 'small')
      unload(item, 'detail')
    })
  }

  return { group, update, remove }
}
