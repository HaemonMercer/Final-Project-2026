import * as THREE from 'three'

// 分層渲染：同一個畫面裡，離相機近的東西看起來大，遠的看起來小
// 所以依照遠近分成三層，越遠的畫得越簡單，顯示卡要畫的東西就少很多
//   近：全部的房子、樹和影子；最靠近的場館和景點用精細的模型
//   中：離得越遠，越小的房子越不用畫；沒有樹和影子，模型用簡單的
//   遠：只畫地面（房子的形狀在地面的圖片上還看得到）
export const NEAR = 1
export const MID = 2
export const FAR = 3

// 怎麼算「看起來多小」：離相機的距離是畫面中間的幾倍，看起來就小幾倍，
// 等於把畫面拉寬了幾倍。例如畫面寬 1 公里、距離是中間的 3 倍，
// 看起來就和畫面寬 3 公里時一樣小
// 這個寬度（公里）比 NEAR_WIDTH 小是近的那一層，比 MID_WIDTH 小是中間那一層
const NEAR_WIDTH = 2
const MID_WIDTH = 7

// 模型的窗框、窗台這些細節很小，要更近才看得出來：
// 看起來像畫面寬這麼多公里以內，才換成精細的模型
const DETAIL_WIDTH = 0.8

// 中間那一層的房子：看起來像畫面寬 width 公里以內，
// 大小在 size 平方公尺以上的才畫，所以越遠的地方剩下越大的房子
// 要從大排到小，buildingData.js 也照這個順序蓋房子
export const HOUSE_LEVELS = [
  { width: MID_WIDTH, size: 1500 },
  { width: 5.5, size: 600 },
  { width: 4, size: 250 },
  { width: 3, size: 100 },
]

export function makeViewLayers() {
  // 相機看得到的範圍
  const frustum = new THREE.Frustum()
  const matrix = new THREE.Matrix4()
  const sphere = new THREE.Sphere()

  // 相機的位置，以及畫面中間的地面有多高（公里）
  const eye = new THREE.Vector3()
  let floor = 0

  // 距離乘上這個數字，就是「看起來像畫面多寬」
  let scale = 1

  // 地圖上的某個地方看起來像畫面多寬（公里）
  // x、y 是位置，radius 是它的半徑，單位都是公里
  function getWidth(x, y, radius) {
    // 用它最靠近相機的那一邊來算
    const distance = Math.hypot(x - eye.x, floor - eye.y, y - eye.z) - radius
    return Math.max(distance, 0) * scale
  }

  return {
    // 每次畫之前，先記下相機現在的樣子
    // target：畫面中間對準的地方，width：畫面寬幾公里
    update(camera, target, width) {
      camera.updateMatrixWorld()
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      )
      frustum.setFromProjectionMatrix(matrix)
      eye.copy(camera.position)
      floor = target.y
      scale = width / eye.distanceTo(target)
    },

    getWidth: getWidth,

    // 地圖上的某個地方在哪一層
    getLayer(x, y, radius) {
      const width = getWidth(x, y, radius)
      if (width < NEAR_WIDTH) {
        return NEAR
      }
      return width < MID_WIDTH ? MID : FAR
    },

    // 這個地方的模型夠不夠近，要不要用精細的
    isDetailed(x, y, radius) {
      return getWidth(x, y, radius) < DETAIL_WIDTH
    },

    // 相機看不看得到這個地方
    // height：那裡的地面有多高（公里），沒有給就當成和畫面中間一樣高
    isSeen(x, y, radius, height = floor) {
      sphere.center.set(x, height, y)
      sphere.radius = radius
      return frustum.intersectsSphere(sphere)
    },
  }
}
