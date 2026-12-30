// 地圖位置的計算
// 地圖上的位置用公里表示：x 往東、y 往南，(0, 0) 是台灣中間

// 緯度、經度換成公里
// 在台灣，經度 1 度大約 102 公里，緯度 1 度大約 110.8 公里
export function toKilometer(lat, lng) {
  return {
    x: (lng - 120.95) * 102,
    y: (23.6 - lat) * 110.8,
  }
}

// 和 toKilometer 相反：公里換回緯度、經度
export function toLatLng(x, y) {
  return {
    lat: 23.6 - y / 110.8,
    lng: 120.95 + x / 102,
  }
}

// 兩個場館距離幾公里：用畢氏定理，左右和上下的距離算出直線距離
export function getDistance(venueA, venueB) {
  const a = toKilometer(venueA.lat, venueA.lng)
  const b = toKilometer(venueB.lat, venueB.lng)

  return Math.hypot(a.x - b.x, a.y - b.y)
}
