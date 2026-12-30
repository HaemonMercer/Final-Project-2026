import * as THREE from 'three'

// 遠方的顏色，天空、海的盡頭和霧都用同一個，看起來才會接在一起
export const FAR_COLOR = '#dfe9ea'

// 做一顆很大的球，從裡面看就是天空：上面是藍色，越靠近地面越白
export function makeSky() {
  const geometry = new THREE.SphereGeometry(1, 32, 24)
  const positions = geometry.attributes.position
  const colors = []
  const low = new THREE.Color(FAR_COLOR)
  const high = new THREE.Color('#7fb0cf')

  for (let i = 0; i < positions.count; i++) {
    // y 是高度，0 是地平線，1 是頭頂
    const part = Math.max(positions.getY(i), 0) ** 0.6
    colors.push(...low.clone().lerp(high, part).toArray())
  }

  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))

  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  )
}

// 太陽光和天空的光；太陽在西南邊，所以影子往東北邊
export function addLights(scene) {
  const sky = new THREE.HemisphereLight('#eef6fb', '#b9a88c', 1.15)
  const sun = new THREE.DirectionalLight('#fff3df', 2.7)

  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  // 影子往後移一點點，模型才不會被自己的影子弄出深色條紋
  sun.shadow.bias = -0.0004
  scene.add(sky, sun, sun.target)

  return sun
}

// 讓玻璃和金屬會反射天空的顏色
export function addReflection(renderer, scene) {
  const maker = new THREE.PMREMGenerator(renderer)
  const room = new THREE.Scene()
  room.add(makeSky())

  scene.environment = maker.fromScene(room).texture
  scene.environmentIntensity = 0.3
  maker.dispose()
}
