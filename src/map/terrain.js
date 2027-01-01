import * as THREE from 'three'
import counties from '../data/counties.json'
import { getPart, VENUE_WIDTH } from '../places.js'
import { loadModel } from './loadModel.js'

// 主題圖的顏色，第 0 級是不上色；和 App.css 的 .level-1 到 .level-3 一樣
const LEVEL_COLORS = ['#ffffff', '#e08a98', '#c9354e', '#96182e']

// 地形的檔案裡，高度的單位是公尺，乘 0.001 變成公里
const METER = 0.001

// 山的高度要放大幾倍
// 台灣有 400 公里長，山只有 4 公里高，看全台灣時不放大就會像一張紙
export function getMountainScale(width) {
  return 1 + 3 * getPart(width, VENUE_WIDTH, 160)
}

// 讓材質可以混進另一種顏色：tint 是顏色，part 是混多少（0 到 1）
// 先算出原本的明暗，再乘上新的顏色，山的起伏才不會不見
function makeMaterial() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
  })
  const tint = { value: new THREE.Color('#ffffff') }
  const part = { value: 0 }

  material.onBeforeCompile = (shader) => {
    shader.uniforms.tint = tint
    shader.uniforms.tintPart = part
    shader.fragmentShader =
      'uniform vec3 tint;\nuniform float tintPart;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float light = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        diffuseColor.rgb = mix(diffuseColor.rgb, tint * (0.5 + light * 0.75), tintPart);`,
      )
  }
  material.userData = { tint, part }

  return material
}

// 台灣的立體地形，每個縣市是一塊，可以分開升高和換顏色
export async function makeTerrain() {
  const group = await loadModel('taiwan.glb')

  const lands = counties.map((county) => {
    const mesh = group.getObjectByName(county.name)
    mesh.material = makeMaterial()
    mesh.userData.county = county.name

    // 縣市的界線是白線
    const line = mesh.children[0]
    line.castShadow = false
    line.material = new THREE.LineBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
    })

    return {
      name: county.name,
      mesh: mesh,
      line: line,
      // 現在升高多少（畫面寬度的幾倍）、顏色混多少，換日期時會慢慢改變
      rise: 0,
      part: 0,
    }
  })

  // 更新每個縣市的高度和顏色，回傳還有沒有在動
  // data.levels：每個縣市是第幾級，data.countyName：選了哪個縣市
  function update(width, data, speed) {
    let isMoving = false

    lands.forEach((land) => {
      const level = data.levels[land.name] ?? 0
      const isSelected = land.name === data.countyName
      let part = level > 0 ? 1 : 0

      // 選了縣市之後，旁邊的縣市慢慢變淡，不搶焦點
      if (data.countyName && !isSelected) {
        part *= getPart(width, 100, 250)
      }
      // 快到街道時也要變淡，地面才不會是紅色的
      part *= getPart(width, VENUE_WIDTH, 60)
      // 選到的縣市要看得到原本的地形，所以顏色淡一點
      const strength = isSelected ? 0.35 : 0.88

      const oldRise = land.rise
      const oldPart = land.part
      land.rise += (part - land.rise) * speed
      land.part += (part * strength - land.part) * speed
      if (
        Math.abs(oldRise - land.rise) + Math.abs(oldPart - land.part) >
        0.002
      ) {
        isMoving = true
      }

      const { mesh, line } = land
      mesh.visible = !data.onlyCounty || isSelected
      mesh.scale.y = METER * getMountainScale(width)
      mesh.position.y = getLift(land.name, width)

      if (level > 0) {
        mesh.material.userData.tint.value.set(LEVEL_COLORS[level])
      }
      mesh.material.userData.part.value = land.part

      // 看街道時不用畫縣市的界線
      line.visible = width > VENUE_WIDTH
    })

    return isMoving
  }

  // 整個縣市離海面多高（公里）；用畫面寬度來算，放大之後才不會變得很厚
  function getLift(name, width) {
    const land = lands.find((item) => item.name === name)
    const size = getPart(width, VENUE_WIDTH, 40) * width

    return size * (0.008 + 0.02 * land.rise)
  }

  // 把整個地形往下藏一點（公里）；靠近地面時，上面會蓋著更精細的街道（groundTiles.js）
  function sink(kilometers) {
    group.position.y = -kilometers
    // 藏到最下面時，上面已經被街道蓋滿了；看不到的東西就不用畫，
    // 顯示卡每次可以少畫幾十萬個三角形
    group.visible = kilometers < 0.59
  }

  return { group, lands, update, getLift, sink }
}
