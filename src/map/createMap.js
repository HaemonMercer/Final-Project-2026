import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import counties from '../data/counties.json'
import { getPart, limit, TAIWAN_VIEW, VENUE_WIDTH } from '../places.js'
import { makeBackGuard } from './backGuard.js'
import { makeCity } from './city.js'
import { loadGround, makeGround } from './ground.js'
import { makeLandmarkModels } from './landmarkModels.js'
import { makeCircle, makeFrames, makeGrid } from './overlays.js'
import { addLights, addReflection, FAR_COLOR, makeSky } from './sky.js'
import { getMountainScale, makeTerrain } from './terrain.js'
import { makeVenueModels } from './venueModels.js'
import { makeViewLayers } from './viewLayers.js'

// 畫面的寬度最多等於幾公里，也就是可以縮到多小
const MAX_WIDTH = 640

// 相機上下看得到幾度
const FOV = 35

// 最近可以放大到畫面只有幾公里寬
const MIN_WIDTH = 0.12

// 相機可以多斜：越靠近地面，可以看得越平
function getMaxTilt(width) {
  return 1.42 - 0.5 * getPart(width, 5, 250)
}

// 飛到某個地方時，相機要多斜（0 是從正上方往下看）
function getGoalTilt(width) {
  return 1.02 - 0.32 * getPart(width, 2, 400)
}

// 這個檔案負責 3D 的部分：相機、光線、畫出畫面
// React 只要呼叫最下面回傳的函式，不用管 3D 怎麼畫
//
// box：放地圖的 div；裡面要有 .map-box（地圖在畫面上的範圍）和 .map-labels（文字）
export function createMap(box) {
  // ===== 1. 準備畫布、場景、相機 =====
  // powerPreference：有兩張顯示卡的筆電，請瀏覽器用比較快的那一張
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  box.prepend(renderer.domElement)

  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(FAR_COLOR, 1, 10)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 1000)

  const sky = makeSky()
  const sun = addLights(scene)
  addReflection(renderer, scene)

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: '#b4d2dc', roughness: 0.9 }),
  )
  sea.rotation.x = -Math.PI / 2
  sea.receiveShadow = true

  const grid = makeGrid()
  const frames = makeFrames()
  const circle = makeCircle()
  scene.add(sky, sea, grid, frames, circle.group)

  // ===== 2. 用滑鼠或手指操作：左鍵移動、右鍵（或 Shift + 左鍵）旋轉和傾斜、滾輪縮放 =====
  const controls = new MapControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.12
  controls.zoomToCursor = true
  controls.zoomSpeed = 1.6

  // ===== 3. 目前的狀態 =====
  // React 傳來的資料和函式，還沒傳來之前是 null
  let data = null
  let handlers = {}

  // 地形、查高度的工具、場館模型、街道，下載好之前是 null
  let terrain = null
  let ground = null
  let models = null
  let landmarkModels = null
  let city = null

  // 上次交給 React 的地名和路名
  let labels = null

  // 分層渲染：查地圖上的某個地方離相機是近、中還是遠（看 viewLayers.js）
  const viewLayers = makeViewLayers()

  // 正在飛去哪裡，沒有在飛就是 null
  let flight = null

  // 需不需要重新畫；沒有東西改變時不畫，電腦才不會發燙
  let needsDraw = true
  let isRemoved = false

  // 滑鼠在畫布的哪裡（px），還沒指過就是 null
  let mouse = null
  let isMouseMoved = false

  // 上次用滾輪換海報的時間
  let lastTurnTime = 0

  // 上次找「滑鼠指著什麼」的時間；拖曳的時候只要找一次
  let lastPointTime = 0
  let isDragPointed = false

  // 上次告訴 React 的畫面（寬度、方向、傾斜）和時間
  let sentView = null
  let lastViewTime = 0

  // 使用者有沒有自己移動地圖，以及上次告訴 React 的時間
  let isMoved = false
  let lastMoveTime = 0

  // 用滾輪放大時，滑鼠指著的地方；其他時候是 null
  let zoomPlace = null

  // 每個看得到的文字在畫面上的範圍，用來判斷滑鼠有沒有指著它
  let labelRects = []

  // 每個文字的資料和量過的大小（看 getLabelInfo）
  // React 換了文字的內容，或是畫面大小改變時，要全部重新讀
  let labelInfos = new WeakMap()

  // 地圖中間那一塊的寬度（px），以及畫布的大小
  const size = { width: 1, height: 1, box: 1 }

  // ===== 4. 計算的小工具 =====
  // 相機的距離和畫面寬度（公里）互相換算
  const ratio = 2 * Math.tan((FOV * Math.PI) / 360)

  function toDistance(width) {
    return ((width / size.box) * size.height) / ratio
  }

  function toWidth(distance) {
    return ((distance * ratio) / size.height) * size.box
  }

  // 現在的畫面 { x, y, width }
  function getView() {
    return {
      x: controls.target.x,
      y: controls.target.z,
      width: toWidth(camera.position.distanceTo(controls.target)),
    }
  }

  // 把相機放在某個畫面的上方；angle 是方向，tilt 是傾斜，height 是地面的高度
  function setCamera(view, angle, tilt, height) {
    controls.target.set(view.x, height, view.y)
    camera.position
      .setFromSphericalCoords(toDistance(view.width), tilt, angle)
      .add(controls.target)
  }

  // 某個位置的地面在畫面裡有多高（公里）
  function getGroundHeight(x, y, width) {
    if (!ground) {
      return 0
    }
    const name = counties[ground.getCity(x, y) - 1]?.name
    const lift = name ? terrain.getLift(name, width) : 0
    return lift + ground.getMeters(x, y) * 0.001 * getMountainScale(width)
  }

  // 相機要對準的高度：越靠近街道，越要對準那裡的地面
  function getTargetHeight(view) {
    const part = 1 - getPart(view.width, VENUE_WIDTH * 2, 80)
    return part > 0 ? getGroundHeight(view.x, view.y, view.width) * part : 0
  }

  // ===== 5. 滑鼠指著什麼 =====
  const raycaster = new THREE.Raycaster()

  // 從相機往滑鼠的方向射出一條線，看看碰到哪個場館或縣市
  function findPointed(point) {
    raycaster.setFromCamera(
      new THREE.Vector2(
        (point.x / size.width) * 2 - 1,
        1 - (point.y / size.height) * 2,
      ),
      camera,
    )
    const result = { venueId: null, county: null, place: null }
    if (!terrain) {
      return result
    }

    // 1. 文字和圓點
    const label = labelRects.findLast(
      (rect) =>
        point.x > rect.left &&
        point.x < rect.right &&
        point.y > rect.top &&
        point.y < rect.bottom,
    )
    if (label) {
      result.venueId = label.venueId ?? null
      result.labelCounty = label.city ?? null
    }

    // 2. 場館的模型
    const roots = models.items
      .filter((item) => item.root.visible)
      .map((item) => item.root)
    const hit = raycaster.intersectObjects(roots, true)[0]
    if (hit && !label) {
      let part = hit.object
      while (!part.userData.venueId) {
        part = part.parent
      }
      result.venueId = part.userData.venueId
    }

    // 3. 地面：先看有沒有碰到地形，沒有就是海
    const lands = terrain.lands
      .map((land) => land.mesh)
      .filter((mesh) => mesh.visible)
    const landHit = raycaster.intersectObjects(lands, false)[0]
    if (landHit) {
      result.county = landHit.object.userData.county
      result.place = { x: landHit.point.x, y: landHit.point.z }
    } else {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const point3d = raycaster.ray.intersectPlane(plane, new THREE.Vector3())
      result.place = point3d && { x: point3d.x, y: point3d.z }
    }

    return result
  }

  // 把滑鼠的位置換成畫布上的 px
  function getMouse(event) {
    const rect = renderer.domElement.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  // ===== 6. 使用者的操作 =====
  let downPoint = null

  function handlePointerDown(event) {
    // 按下去就先停下來，不要繼續飛
    flight = null
    controls.enabled = true
    zoomPlace = null
    downPoint = event.isPrimary ? getMouse(event) : null
    isDragPointed = false
  }

  function handlePointerMove(event) {
    mouse = getMouse(event)
    isMouseMoved = true
  }

  function handlePointerLeave() {
    mouse = null
    isMouseMoved = true
  }

  // 放開時，移動不到 5px 才算點擊，不然就是拖曳
  function handlePointerUp(event) {
    const point = getMouse(event)
    const isClick =
      downPoint &&
      event.button === 0 &&
      Math.hypot(point.x - downPoint.x, point.y - downPoint.y) < 5
    downPoint = null
    isMouseMoved = true

    if (isClick && data) {
      handlers.onClick(findPointed(point), getView())
    }
  }

  // 滾輪：指著有好幾部戲的場館就換下一部，其他時候是縮放地圖
  function handleWheel(event) {
    // 按住 Ctrl 或在觸控板上兩指縮放時，還是縮放地圖
    if (!event.ctrlKey && handlers.canTurn()) {
      // 不要讓 MapControls 縮放
      event.preventDefault()
      event.stopImmediatePropagation()

      // 觸控板滑一下會送來很多次，所以隔 0.2 秒才換下一部
      const now = performance.now()
      if (event.deltaY !== 0 && now - lastTurnTime > 200) {
        lastTurnTime = now
        handlers.onTurn(event.deltaY > 0 ? 1 : -1)
      }
      return
    }

    // 放大時，記下滑鼠指著哪裡，才知道要進入哪個縣市
    flight = null
    controls.enabled = true
    zoomPlace = event.deltaY < 0 ? findPointed(getMouse(event)).place : null
    needsDraw = true
  }

  // 顯示卡的記憶體不夠，或是驅動程式出問題時，瀏覽器會把 3D 畫面收走，畫布變成一片空白
  // 這時告訴 React，讓它重新做一張地圖
  function handleLost(event) {
    event.preventDefault()
    if (!isRemoved) {
      handlers.onLost?.(getView())
    }
  }

  // capture：比 MapControls 早一點執行
  const canvas = renderer.domElement
  canvas.addEventListener('webglcontextlost', handleLost)
  canvas.addEventListener('pointerdown', handlePointerDown, { capture: true })
  canvas.addEventListener('pointermove', handlePointerMove)
  canvas.addEventListener('pointerleave', handlePointerLeave)
  canvas.addEventListener('pointerup', handlePointerUp)
  // passive: false 才可以用 preventDefault
  canvas.addEventListener('wheel', handleWheel, {
    capture: true,
    passive: false,
  })

  // 用右鍵旋轉時，不要被瀏覽器的滑鼠手勢帶回上一頁（看 backGuard.js）
  const backGuard = makeBackGuard(canvas)

  // ===== 7. 畫面大小改變時 =====
  // .map-box 是 CSS 算好的地圖範圍，會避開左邊的卡片和下面的日期列
  const mapBox = box.querySelector('.map-box')

  function resize() {
    const view = getView()
    const rect = box.getBoundingClientRect()
    const area = mapBox.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) {
      return
    }

    // 畫面大小改變，文字的大小可能也會變（例如手機的版面），要重新量
    labelInfos = new WeakMap()

    const isFirst = size.width === 1
    size.width = rect.width
    size.height = rect.height
    size.box = area.width
    renderer.setSize(size.width, size.height)
    camera.aspect = size.width / size.height

    // 讓相機的中心對準 .map-box 的中心，不是整個畫面的中心
    camera.setViewOffset(
      size.width,
      size.height,
      size.width / 2 - (area.left - rect.left + area.width / 2),
      size.height / 2 - (area.top - rect.top + area.height / 2),
      size.width,
      size.height,
    )

    // 大小改變之後，看到的範圍要一樣
    if (!isFirst) {
      setCamera(
        view,
        controls.getAzimuthalAngle(),
        controls.getPolarAngle(),
        controls.target.y,
      )
    }
    needsDraw = true
  }

  const observer = new ResizeObserver(resize)
  observer.observe(box)
  observer.observe(mapBox)
  resize()

  // ===== 8. 飛到別的地方 =====
  // goal：{ x, y, width }，可以多加 angle（方向）和 tilt（傾斜），單位是弧度
  function flyTo(goal, time) {
    const from = { ...getView() }
    const angle = controls.getAzimuthalAngle()
    let newAngle = goal.angle ?? angle

    // 從比較近的方向轉過去，例如 350 度到 10 度只要轉 20 度
    while (newAngle - angle > Math.PI) {
      newAngle -= Math.PI * 2
    }
    while (newAngle - angle < -Math.PI) {
      newAngle += Math.PI * 2
    }

    flight = {
      from: { ...from, angle: angle, tilt: controls.getPolarAngle() },
      to: {
        x: goal.x,
        y: goal.y,
        width: goal.width,
        angle: newAngle,
        tilt: goal.tilt ?? getGoalTilt(goal.width),
      },
      start: performance.now(),
      time: time,
    }
    // 開始飛和飛到之後，滑鼠指著的東西都會改變
    isMouseMoved = true
    needsDraw = true
  }

  // 算出飛到一半的樣子
  function moveFlight(now) {
    const { from, to, start, time } = flight
    const done = limit((now - start) / time, 0, 1)
    // 一開始慢慢加速，快到的時候慢下來
    const part = done * done * (3 - 2 * done)

    // 每一小段都放大一樣的倍數，看起來才平均
    let width = from.width * (to.width / from.width) ** part

    // 中心移動的比例，要和寬度改變的比例一樣，才像直直飛過去
    const isSameWidth = Math.abs(from.width - to.width) < to.width * 0.01
    const movePart = isSameWidth
      ? part
      : (from.width - width) / (from.width - to.width)

    // 飛很遠的時候，中間先縮小再放大，才看得出來是從哪裡飛到哪裡
    const distance = Math.hypot(to.x - from.x, to.y - from.y)
    const far = Math.max(distance / Math.max(from.width, to.width) - 1, 0)
    width = Math.min(width * (1 + far * Math.sin(Math.PI * part)), MAX_WIDTH)

    const view = {
      x: from.x + (to.x - from.x) * movePart,
      y: from.y + (to.y - from.y) * movePart,
      width: width,
    }
    setCamera(
      view,
      from.angle + (to.angle - from.angle) * part,
      from.tilt + (to.tilt - from.tilt) * part,
      getTargetHeight(view),
    )

    if (done === 1) {
      flight = null
      isMouseMoved = true
    }
  }

  // ===== 9. 每次畫之前，更新跟畫面寬度有關的東西 =====
  function updateScene(view, speed) {
    const distance = camera.position.distanceTo(controls.target)
    let isMoving = false

    // 相機看得到的最近和最遠距離、遠方的霧
    camera.near = distance * 0.02
    camera.far = Math.max(distance * 12, 120)
    camera.updateProjectionMatrix()
    scene.fog.near = distance * 2.5
    scene.fog.far = Math.max(distance * 9, 70)
    sky.position.copy(camera.position)
    sky.scale.setScalar(camera.far * 0.9)
    sea.position.set(view.x, 0, view.y)
    sea.scale.setScalar(camera.far * 2.5)

    // 太陽跟著畫面走，影子的範圍剛好是看得到的地方
    const range = distance * 0.75
    const step = (range * 2) / 2048
    sun.target.position.set(
      Math.round(view.x / step) * step,
      controls.target.y,
      Math.round(view.y / step) * step,
    )
    sun.position
      .set(-0.5, 0.75, 0.45)
      .multiplyScalar(range * 3)
      .add(sun.target.position)
    const shadow = sun.shadow.camera
    shadow.left = -range
    shadow.right = range
    shadow.top = range
    shadow.bottom = -range
    shadow.near = range * 0.5
    shadow.far = range * 5
    shadow.updateProjectionMatrix()
    sun.shadow.normalBias = step * 1.2

    grid.visible = data.layers.lines && !data.nearby && view.width > 20
    frames.visible = !data.countyName && view.width > 60

    // 先記下相機現在的位置，房子和模型才知道自己在近、中、遠哪一層
    viewLayers.update(camera, controls.target, view.width)

    if (terrain) {
      isMoving = terrain.update(view.width, data, speed) || isMoving
      const pixel = view.width / size.box
      isMoving = models.update(view, pixel, data, speed, viewLayers) || isMoving
      landmarkModels.update(view, data, viewLayers)
      circle.update(
        data.nearby,
        data.nearby ? models.getGround(data.nearby.venue, view.width) : 0,
      )
    }

    if (city) {
      isMoving = city.update(camera, view, data, speed, viewLayers) || isMoving
    }

    return isMoving
  }

  // ===== 10. 把文字移到畫面上對的位置 =====
  // 文字是 React 做的，位置寫在 data-x、data-y（公里）
  // data-county：在哪個縣市，用來算地面多高；data-ground：海拔幾公尺
  // data-venue：哪個場館的文字，會放在模型的上面
  const labelBox = box.querySelector('.map-labels')
  const labelPoint = new THREE.Vector3()

  // 讀出一個文字的資料。讀網頁上的東西比讀一般的變數慢很多，
  // 幾百個文字每個畫面都讀一次會卡，所以讀過就記在 labelInfos
  function getLabelInfo(label) {
    let info = labelInfos.get(label)
    if (!info) {
      const { x, y, county, ground, city, venue, model, crowded } =
        label.dataset
      const { visibility } = label.style
      info = {
        label: label,
        x: Number(x),
        y: Number(y),
        county: county,
        meters: Number(ground ?? 0),
        city: city,
        venue: venue,
        isAlways: label.classList.contains('always'),
        item: venue ? models.itemsById.get(venue) : undefined,
        // 目前寫在網頁上的樣子：有沒有模型、數量是不是被隱藏、看不看得到
        // （這三個是之前這裡自己寫上去的，React 不會改）
        model: model ?? null,
        crowded: crowded ?? null,
        isHidden: visibility === '' ? null : visibility === 'hidden',
        // 量大小時的樣子，以及量到的大小；還沒量過是 null
        look: null,
        left: 0,
        top: 0,
        width: 0,
        height: 0,
      }
      labelInfos.set(label, info)
    }
    return info
  }

  function hideLabel(info) {
    if (info.isHidden !== true) {
      info.isHidden = true
      info.label.style.visibility = 'hidden'
    }
  }

  function moveLabels(view) {
    const pixel = view.width / size.box

    // 1. 找出每個文字是哪個場館的，模型出現了沒有
    const labels = Array.from(labelBox.children).map(getLabelInfo)
    labels.forEach((info) => {
      info.hasModel = Boolean(info.item && info.item.isShown)
      const model = info.hasModel ? 'yes' : 'no'
      if (info.item && info.model !== model) {
        // CSS 會看這個決定要顯示名稱還是圓點
        info.model = model
        info.label.dataset.model = model
      }
    })

    // 2. 一次量好所有文字的大小；如果量一個、移一個，瀏覽器每次都要重新排版，會很慢
    //    第一個子元素就是文字。量過的不用再量，除非樣子變了（模型出現、數量被隱藏）
    labels.forEach((info) => {
      const look = info.model + ' ' + info.crowded
      if (info.look !== look) {
        const text = info.label.firstElementChild
        info.look = look
        info.left = info.label.offsetLeft + text.offsetLeft
        info.top = text.offsetTop
        info.width = text.offsetWidth
        info.height = text.offsetHeight
      }
    })

    // 有模型的場館先放，圓點上的數量不會把模型的蓋掉
    labels.sort((a, b) => Number(b.hasModel) - Number(a.hasModel))

    // 3. 移到對的位置；used 是已經放好的，新的跟它們重疊就隱藏
    const used = []
    labelRects = []

    labels.forEach((info) => {
      const { label, item, hasModel, venue, city, isAlways } = info

      // 相機很斜的時候會看到很遠的地方，太遠的場館就不標
      const isFar =
        item &&
        Math.hypot(item.place.x - view.x, item.place.y - view.y) >
          view.width * 2
      if (isFar) {
        hideLabel(info)
        return
      }

      let height = info.meters * 0.001
      if (info.county) {
        height =
          terrain.getLift(info.county, view.width) +
          height * getMountainScale(view.width)
      }
      // 模型出現時，文字在模型上面
      if (hasModel) {
        height += item.venue.top * 0.001 * item.scale + pixel * 4
      }

      labelPoint.set(info.x, height, info.y).project(camera)
      const left = ((labelPoint.x + 1) / 2) * size.width
      const top = ((1 - labelPoint.y) / 2) * size.height

      const isOnScreen =
        labelPoint.z < 1 &&
        left > -50 &&
        left < size.width + 50 &&
        top > -30 &&
        top < size.height + 30
      if (!isOnScreen) {
        hideLabel(info)
        return
      }

      // 沒有演出的圓點如果在別的模型上面，就先不顯示，放大之後才會出現
      const isDot = item && !hasModel
      const isCovered =
        isDot &&
        !isAlways &&
        !data.playingIds.has(venue) &&
        models.isCovered(item)

      const rect = {
        left: left + info.left,
        right: left + info.left + info.width,
        top: top + info.top,
        bottom: top + info.top + info.height,
        venueId: venue,
        city: city,
      }

      // 沒有演出的圓點沒有字，重疊也沒關係；其他的文字重疊時，只留前面的
      const hasText = !isDot || isAlways || data.playingIds.has(venue)
      const isHit =
        hasText &&
        !isAlways &&
        used.some(
          (other) =>
            rect.left < other.right &&
            rect.right > other.left &&
            rect.top < other.bottom &&
            rect.bottom > other.top,
        )

      // 圓點上的數量放不下時，只隱藏數量（寫在 App.css），圓點還是要留著
      if (isDot) {
        const crowded = isHit ? 'yes' : 'no'
        if (info.crowded !== crowded) {
          info.crowded = crowded
          label.dataset.crowded = crowded
        }
        if (isHit) {
          rect.left = left - 8
          rect.right = left + 8
          rect.top = top - 16
        }
      }

      if (isCovered || (isHit && !isDot)) {
        hideLabel(info)
        return
      }

      if (hasText && !isHit) {
        used.push(rect)
      }
      if (venue || city) {
        labelRects.push(rect)
      }
      if (info.isHidden !== false) {
        info.isHidden = false
        label.style.visibility = 'visible'
      }
      label.style.transform =
        'translate(' + left.toFixed(1) + 'px, ' + top.toFixed(1) + 'px)'
    })
  }

  // ===== 11. 一直重複：移動 → 更新 → 畫出來 =====
  let lastTime = performance.now()

  function loop(now) {
    // 兩次之間過了多久，動畫的速度才不會受電腦快慢影響
    const seconds = Math.min((now - lastTime) / 1000, 0.1)
    const speed = 1 - Math.exp(-seconds * 7)
    lastTime = now

    if (!data || size.width === 1) {
      return
    }

    if (flight) {
      moveFlight(now)
      needsDraw = true
    }

    // 不能縮放和傾斜得太多
    const view = getView()
    controls.enabled = !flight
    controls.minDistance = toDistance(MIN_WIDTH)
    controls.maxDistance = toDistance(MAX_WIDTH)
    controls.maxPolarAngle = getMaxTilt(view.width)
    if (!flight) {
      // 對準的高度慢慢變成地面的高度，相機也不可以鑽到山裡面
      const move = (getTargetHeight(view) - controls.target.y) * speed
      if (Math.abs(move) > view.width * 0.00005) {
        controls.target.y += move
        camera.position.y += move
        needsDraw = true
      }
      // 不要離台灣太遠，才不會找不到地圖
      // 畫面越寬，可以離開的距離越短，所以縮小時台灣會慢慢回到中間
      const far = 250 * limit((560 - view.width) / 300, 0.08, 1)
      const { x, y } = TAIWAN_VIEW
      const backX = limit(view.x, x - far, x + far) - view.x
      const backY = limit(view.y, y - far, y + far) - view.y
      controls.target.x += backX
      camera.position.x += backX
      controls.target.z += backY
      camera.position.z += backY

      if (controls.update()) {
        needsDraw = true
        isMoved = true
      }
      const { x: eyeX, z: eyeY } = camera.position
      const lowest = getGroundHeight(eyeX, eyeY, view.width) + view.width * 0.03
      if (camera.position.y < lowest) {
        camera.position.y = lowest
      }
    } else {
      camera.lookAt(controls.target)
    }

    // 使用者移動之後，讓 React 看看現在到了哪個縣市、哪個場館
    if (isMoved && now - lastMoveTime > 120) {
      isMoved = false
      lastMoveTime = now
      handlers.onMove(getView(), zoomPlace)
    }

    // 找出滑鼠指著什麼。這要檢查很多三角形，所以最多 0.04 秒找一次；
    // 拖曳的時候指著什麼不重要，找一次（讓海報消失）就好
    if (
      isMouseMoved &&
      now - lastPointTime > 40 &&
      !(downPoint && isDragPointed)
    ) {
      isMouseMoved = false
      lastPointTime = now
      isDragPointed = Boolean(downPoint)
      const pointed = mouse && !flight ? findPointed(mouse) : null
      // 海報卡片要放在哪裡；按住拖曳的時候不顯示
      if (pointed && !downPoint) {
        pointed.screen = {
          ...mouse,
          isRight: mouse.x > size.width - 230,
          isLow: mouse.y > size.height * 0.42,
        }
      }
      canvas.style.cursor =
        pointed && handlers.canClick(pointed, view) ? 'pointer' : ''
      handlers.onPoint(pointed, view)
    }

    if (needsDraw) {
      needsDraw = false
      const newView = getView()
      const isMoving = updateScene(newView, speed)
      renderer.render(scene, camera)
      if (terrain) {
        moveLabels(newView)
      }
      // 到了新的地方，把那裡的地名和路名交給 React
      if (city && city.getLabels() !== labels) {
        labels = city.getLabels()
        handlers.onLabels(labels)
      }
      handlers.onError(Boolean(city?.hasError()))
      needsDraw = isMoving
    }

    // 寬度、方向、傾斜有改變才告訴 React，而且最多 0.05 秒說一次
    // 每說一次 React 就要把幾百個文字重新算一遍；只是移動地圖的話不用重算
    if (now - lastViewTime > 50) {
      const newView = {
        width: getView().width,
        // 弧度換成角度
        angle: (controls.getAzimuthalAngle() * 180) / Math.PI,
        tilt: (controls.getPolarAngle() * 180) / Math.PI,
      }
      const isChanged =
        !sentView ||
        Math.abs(newView.width / sentView.width - 1) > 0.002 ||
        Math.abs(newView.angle - sentView.angle) > 0.1 ||
        Math.abs(newView.tilt - sentView.tilt) > 0.1
      if (isChanged) {
        sentView = newView
        lastViewTime = now
        handlers.onView(newView)
      }
    }
  }

  // 下載地形，好了才放進場景
  Promise.all([makeTerrain(), loadGround()])
    .then(([result, groundData]) => {
      if (isRemoved) {
        return
      }
      terrain = result
      models = makeVenueModels(terrain, () => {
        needsDraw = true
      })
      landmarkModels = makeLandmarkModels(terrain, () => {
        needsDraw = true
      })
      ground = makeGround(groundData)
      city = makeCity(
        groundData,
        terrain,
        renderer.capabilities.getMaxAnisotropy(),
        () => {
          needsDraw = true
        },
      )
      scene.add(terrain.group, models.group, landmarkModels.group, city.group)
      needsDraw = true
      handlers.onReady(true)
    })
    .catch(() => handlers.onReady(false))

  renderer.setAnimationLoop(loop)

  // ===== 12. 給 React 用的函式 =====
  return {
    // React 換了文字之後，馬上把新的文字放到對的位置
    updateLabels() {
      // React 可能換了文字的內容，資料和大小都要重新讀
      labelInfos = new WeakMap()
      if (terrain && data) {
        moveLabels(getView())
      }
    },

    // 直接跳到某個畫面，不用飛
    jumpTo(goal) {
      setCamera(goal, 0, getGoalTilt(goal.width), 0)
      needsDraw = true
    },

    flyTo: flyTo,

    // 放大或縮小，times 是幾倍
    zoom(times) {
      const view = getView()
      const newView = {
        ...view,
        width: limit(view.width / times, MIN_WIDTH, MAX_WIDTH),
        tilt: controls.getPolarAngle(),
      }
      flyTo(newView, 350)
      handlers.onMove(newView, null)
    },

    // 轉到某個方向或傾斜，單位是度；沒有傳的就不變
    turn({ angle, tilt }) {
      const toRadian = (degree) => (degree * Math.PI) / 180
      flyTo(
        {
          ...getView(),
          angle: angle === undefined ? undefined : toRadian(angle),
          tilt: tilt === undefined ? controls.getPolarAngle() : toRadian(tilt),
        },
        450,
      )
    },

    // 換新的資料（日期、縣市、圖層...）
    setData(newData) {
      data = newData
      needsDraw = true
    },

    // 換成最新的函式：onView、onMove、onPoint、onClick...
    setHandlers(newHandlers) {
      handlers = newHandlers
    },

    // 離開地圖頁時，全部收乾淨
    remove() {
      isRemoved = true
      renderer.setAnimationLoop(null)
      observer.disconnect()
      backGuard.remove()
      controls.dispose()
      terrain?.sink(0)
      city?.remove()
      models?.remove()
      landmarkModels?.remove()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
