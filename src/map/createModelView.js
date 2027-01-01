import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { loadModel, removeModel } from './loadModel.js'
import { addLights, addReflection } from './sky.js'

// 場館資料裡的小畫面，只放一個模型，會慢慢自己轉

// 整個網站共用同一個 3D 畫面，換場館時只換裡面的模型
// 每做一個新的 3D 畫面，瀏覽器都要準備顯示卡、重新編譯著色器，畫面會停住大約半秒；
// 在地圖上放大、移動時選到的場館一直換，每換一次就停一次，地圖看起來就像卡住了
let shared = null

function getShared() {
  if (!shared) {
    // alpha：背景是透明的
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = true

    const scene = new THREE.Scene()
    addReflection(renderer, scene)
    const sun = addLights(scene)

    // 圓形的底座，半徑先做成 1 公尺，之後照場館的大小放大
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 0.04, 72),
      new THREE.MeshStandardMaterial({ color: '#e8e2d4', roughness: 1 }),
    )
    floor.receiveShadow = true
    scene.add(floor)

    shared = { renderer, scene, sun, floor }

    // 3D 畫面被瀏覽器收走的話，下次要用的時候重新做一個
    renderer.domElement.addEventListener('webglcontextlost', () => {
      shared = null
    })
  }
  return shared
}

// box：放畫面的 div，onState：下載好了或失敗時要做的事
// 回傳一個函式，不用的時候執行它，就會把東西收乾淨
export function createModelView(box, venue, onState) {
  const { renderer, scene, sun, floor } = getShared()
  const canvas = renderer.domElement
  renderer.setSize(box.clientWidth, box.clientHeight)
  box.append(canvas)

  // 這裡的單位是公尺；燈光、影子和底座都照這個場館的大小調整
  const { radius, top } = venue
  sun.position.set(-radius * 2, radius * 3, radius * 2)
  const shadow = sun.shadow.camera
  shadow.left = -radius * 1.4
  shadow.right = radius * 1.4
  shadow.top = radius * 1.4
  shadow.bottom = -radius * 1.4
  shadow.far = radius * 9
  shadow.updateProjectionMatrix()
  sun.shadow.normalBias = radius * 0.002
  sun.shadow.bias = -0.0005

  floor.scale.setScalar(radius)
  floor.position.y = -radius * 0.02 - 0.1

  const camera = new THREE.PerspectiveCamera(
    30,
    box.clientWidth / box.clientHeight,
    radius * 0.02,
    radius * 30,
  )
  camera.position.set(radius * 1.3, radius * 1.5, radius * 3.1)

  const controls = new OrbitControls(camera, canvas)
  controls.target.set(0, top * 0.3, 0)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = radius * 0.8
  controls.maxDistance = radius * 5
  controls.maxPolarAngle = 1.5

  // 自己慢慢轉；使用者開始拖曳就停下來，電腦設定「減少動畫」時也不轉
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  controls.autoRotate = !reduceMotion.matches
  controls.autoRotateSpeed = 1.2
  controls.addEventListener('start', () => {
    controls.autoRotate = false
  })

  let isRemoved = false
  let shownModel = null
  loadModel(venue.model3d)
    .then((model) => {
      if (isRemoved) {
        // 下載到一半就關掉了，這個模型用不到了
        removeModel(model)
      } else {
        shownModel = model
        scene.add(model)
        onState('ready')
      }
    })
    .catch(() => {
      if (!isRemoved) {
        onState('error')
      }
    })

  renderer.setAnimationLoop(() => {
    controls.update()
    renderer.render(scene, camera)
  })

  // 3D 畫面留著給下一個場館用，這裡只收掉這個場館自己的東西
  return () => {
    isRemoved = true
    renderer.setAnimationLoop(null)
    if (shownModel) {
      removeModel(shownModel)
    }
    controls.dispose()
    canvas.remove()
  }
}
