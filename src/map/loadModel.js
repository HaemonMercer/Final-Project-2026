import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { addModelLook } from './modelLook.js'

// 模型檔案（.glb）有壓縮過，所以要先給它解壓縮的工具
const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

// 下載過的模型留著，下次就不用再下載
// 名稱是網址，裡面是 { promise, users, time }
// users：現在有幾個地方正在用這個檔案，time：上次有人用完的時間
const saved = {}

// 沒有人在用的檔案最多留幾個；全台灣有五百多個模型，
// 逛過的如果全部留著，記憶體會越用越多，最後整個網頁會當掉
const MAX_UNUSED = 24

// 下載一個 3D 模型，回傳 Promise；每次都複製一份新的，才能放在不同地方
// 不用的時候要呼叫 removeModel，檔案才有機會還給電腦
export async function loadModel(url) {
  if (!saved[url]) {
    const promise = loader.loadAsync(url).then((file) => {
      // 每個零件的材質都加上花紋（磚縫、瓦片、玻璃反光），一個檔案只要做一次
      file.scene.updateMatrixWorld(true)
      file.scene.traverse((part) => {
        if (part.material) {
          addModelLook(part.material, part.matrixWorld.clone())
        }
      })
      return file
    })
    const item = { promise: promise, users: 0, time: 0 }
    saved[url] = item

    // 下載失敗的話不要留著，下次才能再試
    promise.catch(() => {
      if (saved[url] === item) {
        delete saved[url]
      }
    })
  }

  // 先記下有人要用，下載到一半才不會被當成沒人用而刪掉
  const item = saved[url]
  item.users += 1
  const file = await item.promise
  const model = file.scene.clone()
  model.userData.url = url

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

// 模型不用了：從畫面拿掉，沒有人用的檔案太多時，把最久沒用的還給電腦
export function removeModel(model) {
  model.removeFromParent()

  // cutModelFloor 複製出來的材質是這個模型自己的，可以直接刪
  model.traverse((part) => {
    if (part.material?.isCopy) {
      part.material.dispose()
    }
  })

  const item = saved[model.userData.url]
  if (item) {
    item.users -= 1
    item.time = performance.now()
  }

  const unused = Object.keys(saved).filter((url) => saved[url].users === 0)
  unused
    .sort((a, b) => saved[a].time - saved[b].time)
    .slice(0, Math.max(unused.length - MAX_UNUSED, 0))
    .forEach((url) => {
      // dispose：把放在顯示卡裡的形狀和材質刪掉
      saved[url].promise.then((file) => {
        file.scene.traverse((part) => {
          part.geometry?.dispose()
          part.material?.dispose()
        })
      })
      delete saved[url]
    })
}
