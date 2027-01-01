import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { loadModel, removeModel } from './loadModel.js'
import { addLights, addReflection } from './sky.js'

// 場館資料裡的小畫面，只放一個模型，會慢慢自己轉
// box：放畫面的 div，onState：下載好了或失敗時要做的事
// 回傳一個函式，不用的時候執行它，就會把東西收乾淨
export function createModelView(box, venue, onState) {
  // alpha：背景是透明的
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(box.clientWidth, box.clientHeight)
  renderer.shadowMap.enabled = true
  box.append(renderer.domElement)

  // 這裡的單位是公尺
  const scene = new THREE.Scene()
  const { radius, top } = venue
  addReflection(renderer, scene)

  const sun = addLights(scene)
  sun.position.set(-radius * 2, radius * 3, radius * 2)
  const shadow = sun.shadow.camera
  shadow.left = -radius * 1.4
  shadow.right = radius * 1.4
  shadow.top = radius * 1.4
  shadow.bottom = -radius * 1.4
  shadow.far = radius * 9
  sun.shadow.normalBias = radius * 0.002
  sun.shadow.bias = -0.0005

  // 圓形的底座
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.05, radius * 1.05, radius * 0.04, 72),
    new THREE.MeshStandardMaterial({ color: '#e8e2d4', roughness: 1 }),
  )
  floor.position.y = -radius * 0.02 - 0.1
  floor.receiveShadow = true
  scene.add(floor)

  const camera = new THREE.PerspectiveCamera(
    30,
    box.clientWidth / box.clientHeight,
    radius * 0.02,
    radius * 30,
  )
  camera.position.set(radius * 1.3, radius * 1.5, radius * 3.1)

  const controls = new OrbitControls(camera, renderer.domElement)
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

  return () => {
    isRemoved = true
    renderer.setAnimationLoop(null)
    if (shownModel) {
      removeModel(shownModel)
    }
    controls.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }
}
