import { readTile } from './readTile.js'
import { removeUnderground } from './underground.js'

// 下載街道圖磚：OpenFreeMap 免費提供，不用申請帳號，資料來自 OpenStreetMap
const LIST_URL = 'https://tiles.openfreemap.org/planet'

// 同時最多下載幾張、最多留著幾張
const MAX_LOADING = 8
const MAX_SAVED = 64

// 圖磚的網址裡有資料的日期，會一直更新，所以要先問現在是哪一個
let urlPromise = null

function getUrl() {
  if (!urlPromise) {
    urlPromise = fetch(LIST_URL)
      .then((response) => response.json())
      .then((data) => data.tiles[0])
    urlPromise.catch(() => (urlPromise = null))
  }
  return urlPromise
}

// 下載一張圖磚並讀出內容；key 是「級數/x/y」，names 是需要哪些圖層
export async function loadTile(key, names) {
  const url = await getUrl()
  const [level, x, y] = key.split('/')
  const response = await fetch(
    url.replace('{z}', level).replace('{x}', x).replace('{y}', y),
  )

  // 404 代表那裡什麼都沒有，不是錯誤
  if (response.status === 404) {
    return {}
  }
  if (!response.ok) {
    throw new Error('圖磚下載失敗')
  }
  const data = readTile(await response.arrayBuffer(), names)
  if (data.building) {
    data.building = removeUnderground(data.building, +level, +x, +y)
  }
  return data
}

// 畫地面和寫文字需要的圖層
const MAP_LAYERS = [
  'building',
  'landcover',
  'landuse',
  'mountain_peak',
  'place',
  'poi',
  'transportation',
  'transportation_name',
  'water',
  'waterway',
]

// 管理下載：want 說要哪一張，get 拿下載好的資料
export function makeTileLoader(onLoad) {
  // 下載過的圖磚，名稱是 '14/13721/7014'
  // 裡面是 { state, data, time }，state 是 'loading'、'ready' 或 'error'
  const saved = {}
  let loading = 0
  let errors = 0

  function load(key) {
    const item = { state: 'loading', data: null, time: performance.now() }
    saved[key] = item
    loading += 1

    loadTile(key, MAP_LAYERS)
      .then((data) => {
        item.data = data
        item.state = 'ready'
        errors = 0
      })
      .catch(() => {
        // 失敗了，5 秒後可以再試一次
        item.state = 'error'
        errors += 1
        setTimeout(() => {
          delete saved[key]
          onLoad()
        }, 5000)
      })
      .finally(() => {
        loading -= 1
        onLoad()
      })
  }

  return {
    // 拿資料，還沒下載好就是 null
    get(key) {
      if (!saved[key]) {
        return null
      }
      saved[key].time = performance.now()
      return saved[key].data
    },

    // keys：現在需要的圖磚，寫在前面的先下載
    want(keys) {
      keys.forEach((key) => {
        if (!saved[key] && loading < MAX_LOADING) {
          load(key)
        }
      })

      // 留太多會佔記憶體，刪掉最久沒用到的
      const list = Object.keys(saved).filter(
        (key) => saved[key].state === 'ready',
      )
      if (list.length > MAX_SAVED) {
        list
          .sort((a, b) => saved[a].time - saved[b].time)
          .slice(0, list.length - MAX_SAVED)
          .forEach((key) => delete saved[key])
      }
    },

    // 是不是一直下載失敗（例如沒有網路）
    hasError() {
      return errors >= 3
    },
  }
}
