import { useEffect, useRef, useState } from 'react'
import { createModelView } from '../map/createModelView.js'
import { hasWebGL } from '../map/hasWebGL.js'

// 可以從任何角度看的場館模型：拖曳轉動、滾輪放大
function VenueModel({ venue }) {
  // 放 3D 畫面的 div
  const boxRef = useRef(null)

  // 模型下載好了沒有：'loading'、'ready'，失敗就是 'error'
  const [state, setState] = useState(hasWebGL ? 'loading' : 'error')

  useEffect(() => {
    // 換場館或關掉資料卡時，React 會執行回傳的函式，把舊的收掉
    if (hasWebGL) {
      return createModelView(boxRef.current, venue, setState)
    }
  }, [venue])

  return (
    <div>
      <div
        className="model-spin"
        ref={boxRef}
        role="img"
        aria-label={venue.name + '的 3D 模型'}
      ></div>

      <p className="model-hint">
        {state === 'loading' && '3D 模型載入中…'}
        {state === 'ready' && '拖曳可以轉動，滾輪可以放大'}
        {state === 'error' && '3D 模型載入失敗，請重新整理再試一次。'}
      </p>
    </div>
  )
}

export default VenueModel
