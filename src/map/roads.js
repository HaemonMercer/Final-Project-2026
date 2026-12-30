// 每一種道路的樣子，畫在地上的路（paintTile.js）和立體的高架橋（bridgeData.js）都用這張表

// meters 是真正的寬度，min 是離很遠時最細幾 px，order 越大畫在越上面
// from 是第幾級開始畫，lanes 是要不要畫車道線
// oneWay 是單行道的寬度：大馬路中間有分隔島時，地圖上是兩條單行道，各佔一半
export const ROADS = {
  path: { meters: 2.5, min: 0.35, order: 0, color: '#d8cbb0', from: 14 },
  track: { meters: 3.5, min: 0.4, order: 0, color: '#d3c7ad', from: 13 },
  service: { meters: 5, min: 0.5, order: 1, color: '#fbf9f5', from: 13 },
  busway: { meters: 7, min: 0.5, order: 1, color: '#fbf9f5', from: 13 },
  minor: {
    meters: 7,
    oneWay: 5.5,
    min: 0.8,
    order: 2,
    color: '#fdfcf9',
    from: 11,
  },
  tertiary: {
    meters: 10,
    oneWay: 7.5,
    min: 0.9,
    order: 3,
    color: '#fdfcf9',
    from: 10,
    lanes: true,
  },
  secondary: {
    meters: 13,
    oneWay: 9.5,
    min: 1,
    order: 4,
    color: '#fdf8ea',
    from: 9,
    lanes: true,
  },
  primary: {
    meters: 15,
    oneWay: 10.5,
    min: 1.1,
    order: 5,
    color: '#fcf0d6',
    from: 8,
    lanes: true,
  },
  trunk: {
    meters: 14,
    oneWay: 10.5,
    min: 1.3,
    order: 6,
    color: '#f7d9a4',
    from: 5,
    lanes: true,
  },
  motorway: {
    meters: 15,
    oneWay: 12,
    min: 1.6,
    order: 7,
    color: '#f0bd80',
    from: 5,
    lanes: true,
  },
  rail: { meters: 5, min: 0.9, order: 8, color: '#a39d92', from: 8 },
  transit: { meters: 5, min: 0.9, order: 8, color: '#a39d92', from: 12 },
}

// 靠近看時，馬路是柏油的灰色
export const ASPHALT = '#bfbfbd'

// 高架橋每高一層，大約高幾公尺
const LAYER_HEIGHT = 5.5

// 施工中的路，種類的名稱是 'primary_construction' 這樣
export function getRoad(item) {
  // 賽車場的跑道畫成小路，碼頭畫成步道
  const others = { raceway: 'service', pier: 'path' }
  const name = item.class.replace('_construction', '')
  return ROADS[others[name] ?? name]
}

export const isRail = (item) => ['rail', 'transit'].includes(item.class)

export const isPath = (item) => item.class === 'path'

export const isBuilding = (item) => item.class.endsWith('_construction')

// 是不是單行道；資料裡順向是 1、逆向是 -1
export const isOneWay = (item) => item.oneway === 1 || item.oneway === -1

// 這條路有幾公尺寬
export function getRoadWidth(item) {
  const road = getRoad(item)
  // 交流道的匝道比較窄
  if (item.ramp) {
    return Math.min(road.meters, 7)
  }
  // 通往停車場或門口的車道
  if (item.class === 'service' && item.service === 'driveway') {
    return 4
  }
  return isOneWay(item) && road.oneWay ? road.oneWay : road.meters
}

// 在地下的路：隧道，或是樓層是負的
// 穿過房子一樓的通道也叫做隧道，但是它在地上（layer 不是負的小路）
export function isTunnel(item) {
  const isPassage = ['service', 'minor', 'path'].includes(item.class)
  return (
    (item.brunnel === 'tunnel' && !(isPassage && !(item.layer < 0))) ||
    item.layer < 0 ||
    item.level < 0
  )
}

// 高架的路離地面幾公尺；在地面上的路是 0
export function getRoadHeight(item) {
  const isBig = !['path', 'service', 'track', 'minor'].includes(item.class)
  const isHigh = item.brunnel === 'bridge' || (isBig && item.layer > 0)
  if (!getRoad(item) || isTunnel(item) || isBuilding(item) || !isHigh) {
    return 0
  }
  return Math.min(item.layer || 1, 5) * LAYER_HEIGHT + 1
}
