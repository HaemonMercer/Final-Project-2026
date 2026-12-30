import Poster from './Poster.jsx'

// 滑鼠指著地圖上的場館時，出現在滑鼠旁邊的小卡片：海報和劇名
// dramas：這個場館當天的戲，number：正在看第幾部，從 0 開始
// screen：滑鼠在地圖的哪裡（px），靠近右邊或下面時，卡片要換到另一邊
function PosterCard({ dramas, number, screen }) {
  const drama = dramas[number]

  // 離滑鼠遠一點，才不會擋住場館
  const style = {}
  if (screen.isRight) {
    style.right = 'calc(100% - ' + (screen.x - 18) + 'px)'
  } else {
    style.left = screen.x + 18 + 'px'
  }
  if (screen.isLow) {
    style.bottom = 'calc(100% - ' + screen.y + 'px)'
  } else {
    style.top = screen.y + 'px'
  }

  return (
    <div className="poster-card" style={style}>
      {/* 換一部戲時 key 也不一樣，海報才會重新載入 */}
      <Poster key={drama.id} drama={drama} className="small-poster" />
      <strong>{drama.title}</strong>
      {dramas.length > 1 && (
        <p className="muted">
          第 {number + 1} 個，共 {dramas.length} 個
          <br />
          滾輪換下一個
        </p>
      )}
    </div>
  )
}

export default PosterCard
