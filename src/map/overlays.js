import * as THREE from 'three'
import counties from '../data/counties.json'
import { toKilometer } from '../map3d.js'
import { getVenuePlace } from '../places.js'

// 把很多條線合成一個，點是 { x, y }，畫在海面上一點點
function makeLines(lines, material) {
  const points = lines.flatMap(([from, to]) => [
    new THREE.Vector3(from.x, 0.2, from.y),
    new THREE.Vector3(to.x, 0.2, to.y),
  ])
  const mesh = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(points),
    material,
  )

  // 虛線要先算出每條線多長
  mesh.computeLineDistances()
  return mesh
}

// 經緯線：每 1 度一條
export function makeGrid() {
  const lines = []

  for (let lng = 112; lng <= 130; lng++) {
    lines.push([toKilometer(33, lng), toKilometer(14, lng)])
  }
  for (let lat = 14; lat <= 33; lat++) {
    lines.push([toKilometer(lat, 112), toKilometer(lat, 130)])
  }

  return makeLines(
    lines,
    new THREE.LineDashedMaterial({
      color: '#8fb0ba',
      dashSize: 4,
      gapSize: 4,
    }),
  )
}

// 金門和馬祖的外框，表示位置是移過來的；資料是 [x, y, 寬, 高]
export function makeFrames() {
  const lines = counties
    .filter((county) => county.frame)
    .flatMap(({ frame: [x, y, width, height] }) => {
      const a = { x: x, y: y }
      const b = { x: x + width, y: y }
      const c = { x: x + width, y: y + height }
      const d = { x: x, y: y + height }
      return [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
      ]
    })

  return makeLines(lines, new THREE.LineBasicMaterial({ color: '#6d8c96' }))
}

// 查附近的範圍：一個半透明的圓，邊邊有一圈矮牆
export function makeCircle() {
  const group = new THREE.Group()

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1, 96),
    new THREE.MeshBasicMaterial({
      color: '#1c1819',
      transparent: true,
      opacity: 0.14,
      // 不管前面有沒有山都要看得到
      depthTest: false,
    }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.renderOrder = 2

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 0.12, 96, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#b3213a',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  wall.position.y = 0.06
  wall.renderOrder = 3

  group.add(floor, wall)
  group.visible = false

  // 移到某個場館，nearby 是 { venue, radius }，沒有在查就是 null
  function update(nearby, height) {
    group.visible = nearby !== null
    if (nearby) {
      const place = getVenuePlace(nearby.venue)
      group.position.set(place.x, height, place.y)
      group.scale.setScalar(nearby.radius)
    }
  }

  return { group, update }
}
