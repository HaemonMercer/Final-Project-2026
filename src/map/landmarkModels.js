import * as THREE from 'three'
import landmarks from '../data/allLandmarks.js'
import { getVenuePlace, VENUE_WIDTH } from '../places.js'
import { loadModel } from './loadModel.js'
import { getMountainScale } from './terrain.js'

// 畫面比這個寬度小（公里），才顯示景點的模型
const SHOW_WIDTH = VENUE_WIDTH * 1.3

// 畫面比這個寬度小，才下載最精細的模型
const DETAIL_WIDTH = 2.5

// 管理知名景點和學校的 3D 模型，它們是地圖的背景，不能點
// 永遠是真正的大小，所以比 venueModels.js 簡單很多
// onLoad：模型下載好了要做的事（重新畫一次畫面）
export function makeLandmarkModels(terrain, onLoad) {
  const group = new THREE.Group()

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

  // 每次畫之前更新；view：現在的畫面，data：VenueMap 傳來的狀態
  function update(view, data) {
    const { width } = view

    items.forEach((item) => {
      const { landmark, place, root } = item
      const distance = Math.hypot(place.x - view.x, place.y - view.y)
      root.visible =
        data.layers.models && width < SHOW_WIDTH && distance < width + 1.5
      if (!root.visible) {
        return
      }

      root.position.set(
        place.x,
        terrain.getLift(landmark.city, width) +
          landmark.ground * 0.001 * getMountainScale(width),
        place.y,
      )

      // 離中間很近的才用精細的模型
      const isDetail = width < DETAIL_WIDTH && distance < width
      load(item, 'small', landmark.model3dSmall)
      if (isDetail) {
        load(item, 'detail', landmark.model3d)
      }

      const useDetail = Boolean(item.detail && (isDetail || !item.small))
      if (item.detail) {
        item.detail.visible = useDetail
      }
      if (item.small) {
        item.small.visible = !useDetail
      }
    })
  }

  return { group, update }
}
