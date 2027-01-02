import { useEffect, useState } from 'react'

// 地圖右上角的按鈕：縮放、旋轉、傾斜、指北針
// viewRef：TaiwanMap 給的 ref，用來接收地圖現在的畫面
function MapButtons({ viewRef, onZoom, onTurn }) {
  // angle：地圖轉了幾度，tilt：相機傾斜幾度（0 是從正上方看）
  const [view, setView] = useState({ angle: 0, tilt: 45 })
  const { angle, tilt } = view

  // 把「換成新畫面」的函式放進 viewRef，地圖旋轉時 TaiwanMap 會呼叫它
  // 這樣旋轉時只有這幾個按鈕重新畫，TaiwanMap 不用整個重算
  useEffect(() => {
    viewRef.current = setView
    return () => {
      viewRef.current = null
    }
  }, [viewRef])

  // 從正上方看的時候，按一下變成斜著看；斜著看的時候，按一下變成從正上方看
  const isFlat = tilt < 20

  return (
    <div className="map-buttons">
      <button type="button" aria-label="放大地圖" onClick={() => onZoom(2)}>
        ＋
      </button>
      <button type="button" aria-label="縮小地圖" onClick={() => onZoom(0.5)}>
        －
      </button>
      <button
        type="button"
        className="turn-button"
        aria-label="向左轉地圖"
        onClick={() => onTurn({ angle: angle + 30 })}
      >
        ↺
      </button>
      <button
        type="button"
        className="turn-button"
        aria-label="向右轉地圖"
        onClick={() => onTurn({ angle: angle - 30 })}
      >
        ↻
      </button>
      <button
        type="button"
        className="tilt-button"
        aria-label={isFlat ? '斜著看地圖' : '從正上方看地圖'}
        onClick={() => onTurn({ tilt: isFlat ? 55 : 0 })}
      >
        {isFlat ? '3D' : '2D'}
      </button>
      {/* 指北針：紅色指向北方，按一下就轉回北方朝上 */}
      <button
        type="button"
        aria-label="轉回北方朝上"
        onClick={() => onTurn({ angle: 0 })}
      >
        <svg
          className="compass"
          viewBox="0 0 24 24"
          style={{ transform: 'rotate(' + angle + 'deg)' }}
          aria-hidden="true"
        >
          <path className="compass-north" d="M12 1 L16.5 12 H7.5 Z" />
          <path className="compass-south" d="M12 23 L16.5 12 H7.5 Z" />
        </svg>
      </button>
    </div>
  )
}

export default MapButtons
