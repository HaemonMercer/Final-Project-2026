import { useState } from 'react'
import { Link } from 'react-router'
import { formatRange } from '../formatDate.js'
import HeartButton from './HeartButton.jsx'
import Poster from './Poster.jsx'
import VenueModel from './VenueModel.jsx'

// 一開始先列出幾部戲，其他的按「看全部」才顯示
const FIRST_COUNT = 5

// 場館資料：名稱、地址、在這裡演出的戲、360 度模型
// type：選了哪一種類型的戲，沒有選是「全部」
// startDate：選的日期從哪天開始，dateText：選的日期，例如 '1/16 – 1/20'
// onlyToday：是不是只列出選的日期的戲（dramas 已經先過濾好了）
function VenuePanel({
  venue,
  dramas,
  playingDramas,
  type,
  startDate,
  dateText,
  onlyToday,
  toggleWant,
}) {
  // 選了類型，文字就要寫清楚，例如「1/16 這裡沒有音樂劇」
  const showName = type === '全部' ? '演出' : type

  // 有沒有按過「看全部」
  const [showAll, setShowAll] = useState(false)

  // 排序用的數字，越小越前面：0 是選的日期有演出，1 是還沒演完，2 是已經演完
  function getOrder(drama) {
    if (playingDramas.includes(drama)) {
      return 0
    }
    return drama.endDate >= startDate ? 1 : 2
  }

  // 只留下在這個場館演出的戲；數字一樣時，先開演的排前面
  const venueDramas = dramas
    .filter((drama) => drama.venueId === venue.id)
    .sort(
      (a, b) =>
        getOrder(a) - getOrder(b) || a.startDate.localeCompare(b.startDate),
    )

  const shownDramas = showAll ? venueDramas : venueDramas.slice(0, FIRST_COUNT)

  return (
    <>
      <div>
        <h2>{venue.name}</h2>
        <p className="muted">{venue.address}</p>
      </div>

      {venueDramas.length === 0 && (
        <p>
          {onlyToday
            ? dateText + ' 這裡沒有' + showName + '，換個日期看看。'
            : '這裡沒有' + showName + '資料。'}
        </p>
      )}

      <div>
        {shownDramas.map((drama) => (
          <div key={drama.id} className="venue-drama">
            <Link
              to={'/dramas/' + drama.id}
              // 詳細頁按「回到戲劇列表」時，會回到地圖
              state={{ from: '?view=map' }}
              className="panel-row"
            >
              <Poster drama={drama} className="small-poster" />
              <span>
                <strong>{drama.title}</strong>
                <span>{formatRange(drama)}</span>
                {playingDramas.includes(drama) && (
                  <span className="playing-text">選的日期有演出</span>
                )}
              </span>
            </Link>
            <HeartButton drama={drama} toggleWant={toggleWant} />
          </div>
        ))}
      </div>

      {shownDramas.length < venueDramas.length && (
        <button type="button" className="button" onClick={() => setShowAll(true)}>
          看全部 {venueDramas.length} 個演出
        </button>
      )}

      {venue.model ? (
        <VenueModel venue={venue} />
      ) : (
        <p className="muted">這個場館沒有 3D 模型，地圖上用紅色圓點標出位置。</p>
      )}
    </>
  )
}

export default VenuePanel
