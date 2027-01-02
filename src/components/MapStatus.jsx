import { useEffect, useState } from 'react'

// 比例尺可以用的長度，單位是公尺
const lengths = [
  10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000,
]

// 地圖下面的經緯度和比例尺
// place：滑鼠指的地方的緯度和經度，firstWidth：剛打開時畫面的寬度等於幾公里
// viewRef：TaiwanMap 給的 ref，用來接收地圖現在的畫面
function MapStatus({ place, firstWidth, viewRef }) {
  // 現在畫面的寬度等於幾公尺
  const [meters, setMeters] = useState(firstWidth * 1000)

  // 把「換成新的寬度」的函式放進 viewRef，地圖縮放時 TaiwanMap 會呼叫它
  // 這樣縮放時只有比例尺重新畫，TaiwanMap 不用整個重算
  useEffect(() => {
    viewRef.current = (view) => setMeters(view.width * 1000)
    return () => {
      viewRef.current = null
    }
  }, [viewRef])

  // 從放得下的長度裡，拿最長的那一個；比例尺最多佔畫面的 20%
  // at(-1) 是最後一個
  const length = lengths.filter((item) => item <= meters * 0.2).at(-1) ?? 10

  return (
    <div className="map-status">
      {place && (
        <span className="map-place">
          北緯 {place.lat.toFixed(4)}°，東經 {place.lng.toFixed(4)}°
        </span>
      )}
      <span className="map-scale">
        <span
          className="map-scale-line"
          style={{ width: 'calc(var(--box-width) * ' + length / meters + ')' }}
        ></span>
        {length < 1000 ? length + ' 公尺' : length / 1000 + ' 公里'}
      </span>
    </div>
  )
}

export default MapStatus
