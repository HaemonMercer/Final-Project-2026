import counties from '../data/counties.json'
import landmarks from '../data/allLandmarks.js'
import { getVenuePlace } from '../places.js'
import { getTileX, getTileY } from './tileMath.js'

// 從街道圖磚找出畫面附近的地名、路名、車站

// 同時最多顯示幾個
const MAX_LABELS = 90
const MAX_PEAKS = 14

// 每一種文字，畫面寬度（公里）在 from 到 to 之間才顯示
// order 越小越重要，重疊時會留下前面的
const KINDS = {
  landmark: { from: 0, to: 4, order: -1 },
  town: { from: 1.5, to: 70, order: 1 },
  station: { from: 0, to: 3.5, order: 0 },
  village: { from: 0.8, to: 12, order: 3 },
  peak: { from: 0, to: 45, order: 4 },
  spot: { from: 0, to: 2.6, order: 2 },
  street: { from: 0, to: 2.6, order: 5 },
}

// 資料裡的種類換成上面的種類
const PLACE_KINDS = {
  city: 'town',
  town: 'town',
  suburb: 'town',
  village: 'village',
  quarter: 'village',
  neighbourhood: 'village',
  hamlet: 'village',
}
const SPOTS = [
  'attraction',
  'college',
  'hospital',
  'museum',
  'park',
  'school',
  'stadium',
  'theatre',
]

// 找出路的中間點
function getMiddle(line) {
  const middle = Math.floor(line.length / 4) * 2
  return [line[middle], line[middle + 1]]
}

// 一張圖磚裡的所有文字；結果存起來，下次就不用再找
const saved = new WeakMap()

function findLabels(data) {
  if (saved.has(data)) {
    return saved.get(data)
  }
  const list = []

  // 店家很多的地方是市區，那裡的小地名大多是現在很少用的舊地名，不顯示
  const isDowntown = (data.poi ?? []).length > 1500

  // 有些名稱是「中文 (補充)」，只留前面
  const add = (item, kind, line, rank) => {
    let name = (item['name:zh-Hant'] ?? item.name ?? '').split(/[（(/]/)[0]
    // 後面有英文或族語拼音的話，也只留中文
    if (/[\u4e00-\u9fff]/.test(name)) {
      name = name.replace(/\s+[A-Za-z].*$/, '')
    }
    if (name.trim() && line.length >= 2) {
      const [x, y] = getMiddle(line)
      // 圖磚會多給一點旁邊的資料，超出去的不要
      if (x >= 0 && y >= 0 && x < 1 && y < 1) {
        list.push({ name: name.trim(), kind: kind, x: x, y: y, rank: rank })
      }
    }
  }

  ;(data.place ?? []).forEach((item) => {
    const isOldName = isDowntown && item.class === 'hamlet'
    // 縣市的名稱在 MapLabels.jsx 已經有了
    const isCounty = counties.some((county) => county.name === item.name)
    if (PLACE_KINDS[item.class] && !isOldName && !isCounty) {
      add(item, PLACE_KINDS[item.class], item.lines[0], item.rank ?? 20)
    }
  })
  ;(data.mountain_peak ?? []).forEach((item) => {
    add(item, 'peak', item.lines[0], -(item.ele ?? 0) / 1000)
  })
  ;(data.poi ?? []).forEach((item) => {
    const isStation =
      item.class === 'railway' && !/entrance|tram_stop/.test(item.subclass)
    if (isStation) {
      add(item, 'station', item.lines[0], 0)
    } else if (
      SPOTS.includes(item.class) &&
      // 診所太多了，只留大醫院
      item.subclass !== 'clinic' &&
      !/診所|牙醫/.test(item.name ?? '') &&
      (item.name ?? '').length <= 12 &&
      (item.rank ?? 99) < 9
    ) {
      add(item, 'spot', item.lines[0], item.rank)
    }
  })
  ;(data.transportation_name ?? []).forEach((item) => {
    if (item.class !== 'path' && item.class !== 'ferry') {
      // 長的路比較重要
      const line = item.lines.toSorted((a, b) => b.length - a.length)[0]
      add(item, 'street', line, -line.length)
    }
  })

  saved.set(data, list)
  return list
}

// view：現在的畫面，tiles：畫面上的圖磚 [{ area, level, x, y, data }]
// ground：查高度的工具
export function getLabels(view, tiles, ground) {
  const { width } = view
  const labels = []

  // 有模型的景點和學校，名稱放在模型上面
  const nearLandmarks = landmarks
    .map((landmark) => ({ ...landmark, ...getVenuePlace(landmark) }))
    .filter(
      (landmark) =>
        width < KINDS.landmark.to &&
        Math.hypot(landmark.x - view.x, landmark.y - view.y) < width * 0.9,
    )
  nearLandmarks.forEach((landmark) => {
    labels.push({
      name: landmark.name,
      kind: 'landmark',
      x: landmark.x,
      y: landmark.y,
      // 越高的越重要
      order: KINDS.landmark.order * 1000 - landmark.top,
      meters: landmark.ground + landmark.top + 4,
    })
  })

  tiles.forEach(({ area, level, x, y, data }) => {
    findLabels(data).forEach((item) => {
      const kind = KINDS[item.kind]
      if (width < kind.from || width > kind.to) {
        return
      }
      const px = getTileX(area, level, x + item.x)
      const py = getTileY(area, level, y + item.y)
      const distance = Math.hypot(px - view.x, py - view.y)
      // 上面已經有名稱的景點，就不用再寫一次
      const isLandmark =
        item.kind === 'spot' &&
        nearLandmarks.some(
          (landmark) =>
            Math.hypot(landmark.x - px, landmark.y - py) * 1000 <
            Math.min(landmark.radius, 60),
        )
      if (distance < width * 0.9 && !isLandmark) {
        labels.push({
          ...item,
          x: px,
          y: py,
          // 種類最重要，再來是資料裡的排名，最後是離中間多近
          order: kind.order * 1000 + item.rank + (distance / width) * 5,
        })
      }
    })
  })

  // 同名的只留一個（同一條路常常切成很多段）
  // 山太多了，只留最高的幾座
  const names = new Set()
  let peaks = 0
  return labels
    .sort((a, b) => a.order - b.order)
    .filter((label) => {
      const isNew = !names.has(label.name)
      names.add(label.name)
      peaks += label.kind === 'peak' ? 1 : 0
      return isNew && (label.kind !== 'peak' || peaks <= MAX_PEAKS)
    })
    .slice(0, MAX_LABELS)
    .map((label) => ({
      name: label.name,
      kind: label.kind,
      x: label.x,
      y: label.y,
      meters: label.meters ?? Math.round(ground.getMeters(label.x, label.y)),
      city: counties[ground.getCity(label.x, label.y) - 1]?.name,
    }))
}
