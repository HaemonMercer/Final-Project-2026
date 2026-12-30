import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { addModelLook } from './modelLook.js'

// 模型檔案（.glb）有壓縮過，所以要先給它解壓縮的工具
const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

// 下載過的模型留著，下次就不用再下載
const saved = {}

// 下載一個 3D 模型，回傳 Promise；每次都複製一份新的，才能放在不同地方
export async function loadModel(url) {
  if (!saved[url]) {
    saved[url] = loader.loadAsync(url).then((file) => {
      // 每個零件的材質都加上花紋（磚縫、瓦片、玻璃反光），一個檔案只要做一次
      file.scene.updateMatrixWorld(true)
      file.scene.traverse((part) => {
        if (part.material) {
          addModelLook(part.material, part.matrixWorld.clone())
        }
      })
      return file
    })

    // 下載失敗的話不要留著，下次才能再試
    saved[url].catch(() => delete saved[url])
  }

  const file = await saved[url]
  const model = file.scene.clone()

  // 每個零件都要有影子
  model.traverse((part) => {
    part.castShadow = true
    part.receiveShadow = true

    // 金屬感太強的話，沒有東西可以反射時會變得很黑
    if (part.material) {
      part.material.metalness = Math.min(part.material.metalness, 0.1)
    }
  })

  return model
}
