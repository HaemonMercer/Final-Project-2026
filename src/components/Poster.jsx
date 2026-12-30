import { useState } from 'react'

// 戲的海報：先顯示官方海報，載入失敗就換成自製的插圖
function Poster({ drama, className = '', alt = '' }) {
  // 記住官方海報有沒有載入失敗
  const [failed, setFailed] = useState(false)

  // 自己新增的戲沒有 poster，所以直接用 image
  const showOfficial = drama.poster && !failed

  return (
    <img
      className={showOfficial ? className + ' official-poster' : className}
      src={showOfficial ? drama.poster : drama.image}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  )
}

export default Poster
