// 地圖要看哪裡：縣市、場館在哪個位置，以及畫面要多寬
// 位置的單位都是公里，(0, 0) 是台灣中間，x 往東、y 往南
// 畫面用 { x, y, width } 表示：x、y 是中心點，width 是畫面的寬度等於幾公里
import counties from './data/counties.json'
import regions from './data/regions.js'
import venues from './data/venues.js'
import { toKilometer } from './map3d.js'

// 看全台灣時的畫面
export const TAIWAN_VIEW = { x: -12, y: 16, width: 450 }

// 畫面比這個寬度小，就進入縣市（公里）
export const COUNTY_WIDTH = 160

// 畫面比這個寬度小，就看得到街道和房子（公里）
export const VENUE_WIDTH = 8

// 讓數字不要小於 min，也不要大於 max
export function limit(number, min, max) {
  return Math.min(Math.max(number, min), max)
}

// 畫面從 from 變到 to 的時候，走了多少（0 到 1），超過也不會變多
// 每放大 2 倍都算走一樣遠，所以用 Math.log
export function getPart(width, from, to) {
  return limit(Math.log(width / from) / Math.log(to / from), 0, 1)
}

// 某個位置在哪個縣市裡，在海上就是 undefined
// 從這個點往右畫一條線，穿過邊界的次數是單數，就是在裡面
export function findCounty(place) {
  const list = counties.filter((county) =>
    county.shapes.some((shape) => {
      let isInside = false

      for (let i = 0; i < shape.length; i += 2) {
        // 邊界的一小段：從 (x1, y1) 到下一個點 (x2, y2)
        const next = (i + 2) % shape.length
        const [x1, y1, x2, y2] = [
          shape[i],
          shape[i + 1],
          shape[next],
          shape[next + 1],
        ]
        const isCrossing = y1 > place.y !== y2 > place.y

        if (
          isCrossing &&
          place.x < x1 + ((place.y - y1) / (y2 - y1)) * (x2 - x1)
        ) {
          isInside = !isInside
        }
      }

      return isInside
    }),
  )

  // 臺北市在新北市的範圍裡面，所以會找到兩個；比較後面的才對
  return list.at(-1)
}

// 某個位置在金門還是馬祖的外框裡，都不是就是 undefined
export function findFrame(place) {
  return counties.find((county) => {
    if (!county.frame) {
      return false
    }

    const [left, top, width, height] = county.frame
    return (
      place.x > left &&
      place.x < left + width &&
      place.y > top &&
      place.y < top + height
    )
  })
}

// 找出幾個縣市合起來的範圍，讓它們剛好在畫面中間
function getCitiesView(cities) {
  const points = counties
    .filter((county) => cities.includes(county.name))
    .flatMap((county) => county.shapes.flat())

  // 資料是 [x, y, x, y, ...]，所以第 0、2、4... 個是 x，其他是 y
  const xs = points.filter((_, i) => i % 2 === 0)
  const ys = points.filter((_, i) => i % 2 === 1)

  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)

  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    // 上下是斜著看的，看起來比較短，所以乘的數字不一樣
    width: Math.max((right - left) * 1.35, (bottom - top) * 1.2),
  }
}

// 看一個縣市時的畫面
export function getCountyView(name) {
  return getCitiesView([name])
}

// 看一個地區（北部、中部...）時的畫面
// 要比 COUNTY_WIDTH 寬，不然一移動就會進入中間的縣市
export function getRegionView(name) {
  const region = regions.find((item) => item.name === name)
  const view = getCitiesView(region.cities)
  return { ...view, width: Math.max(view.width, COUNTY_WIDTH * 1.2) }
}

// 選了縣市之後要飛去哪裡：場館常常集中在一個地方，所以往場館多的地方靠近一點
export function getCountyGoal(name) {
  const view = getCountyView(name)
  const places = venues
    .filter((venue) => venue.city === name)
    .map((venue) => getVenuePlace(venue))

  const xs = places.map((place) => place.x)
  const ys = places.map((place) => place.y)
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...ys)
  const bottom = Math.max(...ys)

  // 場館的範圍旁邊要留位置放模型和文字；不要小於整個縣市的一半
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: limit(
      Math.max(right - left, bottom - top) * 1.9,
      view.width * 0.5,
      view.width,
    ),
  }
}

// 場館在地圖上的哪裡
// 金門和馬祖離台灣很遠，所以整個縣市移近一點，場館也要一起移
export function getVenuePlace(venue) {
  const place = toKilometer(venue.lat, venue.lng)
  const county = counties.find((item) => item.name === venue.city)

  return { x: place.x + county.moveX, y: place.y + county.moveY }
}

// 看一個場館時的畫面
export function getVenueView(venue) {
  const place = getVenuePlace(venue)
  let width = 1

  // 有模型的場館，模型大約佔畫面的三分之一（radius 的單位是公尺）
  if (venue.model3d) {
    width = limit((venue.radius / 1000) * 6.5, 0.18, 0.9)
  }

  return { x: place.x, y: place.y, width: width }
}

// 查附近的場館時，以那個場館為中心，寬度要放得下整個圓
export function getNearbyView(nearby) {
  const place = getVenuePlace(nearby.venue)

  return { x: place.x, y: place.y, width: nearby.radius * 2.6 }
}
