import { Link, useLocation } from 'react-router'
import venues from '../data/venues.js'
import { formatRange } from '../formatDate.js'
import HeartButton from './HeartButton.jsx'
import Poster from './Poster.jsx'

// 一部戲的卡片，按了會到詳細頁
function DramaCard({ drama, toggleWant }) {
  // 網址後面的部分，列表是空的，日曆是 '?view=calendar'
  const { search } = useLocation()

  // 資料裡只有場館的 id，用 find 找出完整的場館資料，才能顯示名稱
  const venue = venues.find((item) => item.id === drama.venueId)

  return (
    <article className="drama-card">
      {/* state 記住現在是列表還是日曆，詳細頁才知道要回到哪裡 */}
      <Link to={'/dramas/' + drama.id} state={{ from: search }}>
        <Poster drama={drama} />
        <h3>{drama.title}</h3>
        <p>{formatRange(drama)}</p>
        <p className="muted">{venue.name}</p>
      </Link>

      {/* 按鈕不能放在連結裡面，所以放在外面，再用 CSS 疊在海報上 */}
      <HeartButton drama={drama} toggleWant={toggleWant} />
    </article>
  )
}

export default DramaCard
