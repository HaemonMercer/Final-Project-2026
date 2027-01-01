// 國土測繪中心的「道路路網」圖片：官方資料，鄉下的小路和小巷也有
// OpenStreetMap 沒有的路，就用這張圖片補上（看 paintTile.js）
// 圖片裡還有路名和公路編號，而且顏色固定，所以只取出道路的形狀
const ROAD_URL =
  'https://wmts.nlsc.gov.tw/wmts/ROAD/default/GoogleMapsCompatible'

// 第 11 級以下的圖片沒有小路，所以從第 12 級的圖片開始用
export const FIRST_ROAD_LEVEL = 12

const MAX_LOADING = 6
const MAX_SAVED = 260

// 這個像素是不是小路：官方圖片的小路是淡黃色 (255, 249, 219)
// 大馬路是比較深的黃色和粉紅色，OpenStreetMap 已經有了，不用補
function isRoadColor(r, g, b) {
  return r > 245 && g > 238 && b > 200 && b < 240
}

// 把圖片變成只有道路的白色圖片，其他地方是透明的
function findRoads(image) {
  const size = image.width
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.drawImage(image, 0, 0)
  const picture = pen.getImageData(0, 0, size, size)
  const { data } = picture

  // 1. 先找出每個像素有多像道路（0 到 255）
  const roads = new Uint8ClampedArray(size * size)
  for (let i = 0; i < roads.length; i++) {
    const isRoad = isRoadColor(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])
    roads[i] = isRoad ? data[i * 4 + 3] : 0
  }

  // 2. 路名的字會在路上留下洞：左右（或上下）都是路，中間就也是路
  const getRoad = (x, y) =>
    x < 0 || y < 0 || x >= size || y >= size ? 0 : roads[y * size + x]
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      let value = roads[i]
      if (value === 0 && data[i * 4 + 3] > 0) {
        for (let far = 1; far <= 4 && value === 0; far++) {
          const isBetween =
            (getRoad(x - far, y) > 200 && getRoad(x + far, y) > 200) ||
            (getRoad(x, y - far) > 200 && getRoad(x, y + far) > 200)
          value = isBetween ? 255 : 0
        }
      }
      data[i * 4] = 255
      data[i * 4 + 1] = 255
      data[i * 4 + 2] = 255
      data[i * 4 + 3] = value
    }
  }
  pen.putImageData(picture, 0, 0)
  return canvas
}

// 管理下載：want 說要哪些圖片，get 拿下載好的
export function makeRoadImages(onLoad) {
  // 名稱是「級數/x/y」，裡面是 { state, canvas, time }
  const saved = {}
  let loading = 0

  async function load(key) {
    const item = { state: 'loading', canvas: null, time: performance.now() }
    saved[key] = item
    loading += 1
    try {
      const [level, x, y] = key.split('/')
      const response = await fetch([ROAD_URL, level, y, x].join('/'))
      if (!response.ok) {
        throw new Error('路網圖片下載失敗')
      }
      const image = await createImageBitmap(await response.blob())
      item.canvas = findRoads(image)
      image.close()
      item.state = 'ready'
    } catch {
      // 失敗了，20 秒後可以再試一次；沒有這張圖片，地圖還是可以看
      item.state = 'error'
      setTimeout(() => {
        delete saved[key]
        onLoad()
      }, 20000)
    }
    loading -= 1
    onLoad()
  }

  return {
    get(key) {
      if (!saved[key]) {
        return null
      }
      saved[key].time = performance.now()
      return saved[key].canvas
    },

    // 這張圖片是不是有結果了：下載好，或是下載失敗
    isDone(key) {
      return Boolean(saved[key]) && saved[key].state !== 'loading'
    },

    // 寫在前面的先下載
    want(keys) {
      keys.forEach((key) => {
        if (!saved[key] && loading < MAX_LOADING) {
          load(key)
        }
      })

      // 留太多時，刪掉最久沒用到的；現在要用的不刪
      const extra = Object.keys(saved).length - MAX_SAVED
      if (extra > 0) {
        Object.keys(saved)
          .filter((key) => saved[key].state === 'ready' && !keys.includes(key))
          .sort((a, b) => saved[a].time - saved[b].time)
          .slice(0, extra)
          .forEach((key) => delete saved[key])
      }
    },
  }
}
