import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { getFestival } from '../data/festivals.js'
import venues from '../data/venues.js'
import formatDate, { formatRange } from '../formatDate.js'
import { getToday } from '../timeline.js'
import ModelPicture from '../components/ModelPicture.jsx'
import Poster from '../components/Poster.jsx'

// 戲劇詳細頁，dramas、deleteDrama、toggleWant 是從 App 傳進來的 props
function DramaDetail({ dramas, deleteDrama, toggleWant }) {
  // useParams 取出網址裡的 :id，例如 /dramas/1 會得到 "1"（是文字，不是數字）
  const { id } = useParams()

  // 從列表、地圖或日曆來的，就回到同一種方式；直接打開網址時沒有 state
  const { state } = useLocation()
  const backUrl = state ? '/dramas' + state.from : '/dramas'

  // 用程式切換頁面
  const navigate = useNavigate()

  // 資料裡的 id 是數字，所以要先用 Number() 轉換，才找得到
  const drama = dramas.find((item) => item.id === Number(id))

  // 找不到資料時（例如網址打錯，或這部戲已經刪除），顯示提示文字
  if (!drama) {
    return (
      <div className="page">
        <h1>找不到這個演出</h1>
        <p>它可能已經被刪除，或是網址有誤。</p>
        <Link to="/dramas">回到戲劇列表</Link>
      </div>
    )
  }

  // 用場館 id 找出場館的完整資料
  const venue = venues.find((item) => item.id === drama.venueId)

  // 這部戲是哪一個節日的節目，不是的話會是 undefined
  const festival = getFestival(drama)

  // 地圖要看哪一天：今天之後的第一個演出日，都演完了就用第一個演出日
  // 有些戲沒有 dates（例如自己新增的），就用開始日期
  const dates = drama.dates ? drama.dates : [drama.startDate]
  const nextDate = dates.find((date) => date >= getToday())
  const mapDate = nextDate ? nextDate : dates[0]

  function handleDelete() {
    // confirm 會跳出確認視窗，按「確定」得到 true，按「取消」得到 false
    const ok = window.confirm('確定要刪除《' + drama.title + '》嗎？')

    if (ok) {
      deleteDrama(drama.id)
      navigate(backUrl)
    }
  }

  return (
    <div className="page">
      <Link to={backUrl}>回到戲劇列表</Link>

      <div className="detail">
        <Poster
          drama={drama}
          className="detail-poster"
          alt={drama.title + '的海報'}
        />

        <div className="detail-content">
          <div>
            <h1>{drama.title}</h1>
            <p className="detail-date">
              <strong>{formatRange(drama)}</strong> {drama.type}
            </p>
          </div>

          {/* 自己新增的戲沒有這些資料，所以有資料才顯示 */}
          {drama.description && <p>{drama.description}</p>}
          {drama.fullTitle && <p>{drama.fullTitle}</p>}
          {festival && <p className="muted">節日：{festival}</p>}
          {drama.organizer && (
            <p className="muted">主辦：{drama.organizer}</p>
          )}
          {drama.dates && (
            <p className="muted">
              演出日：{drama.dates.map((date) => formatDate(date)).join('、')}
            </p>
          )}

          <section className="detail-venue">
            {venue.model && <ModelPicture venue={venue} />}
            <div>
              <p className="muted">演出場館</p>
              <h2>{drama.hall ? drama.hall : venue.name}</h2>
              <p className="muted">{venue.address}</p>
              {/* 把場館和日期放在網址裡，地圖就知道要看哪裡 */}
              <Link
                to={
                  '/dramas?view=map&venue=' + venue.id + '&date=' + mapDate
                }
              >
                在地圖上看
              </Link>
            </div>
          </section>

          <div className="button-row">
            <button
              type="button"
              className={
                drama.wantToSee ? 'button' : 'button button-primary'
              }
              onClick={() => toggleWant(drama.id)}
            >
              {drama.wantToSee ? '取消想看' : '加入想看'}
            </button>

            {drama.url && (
              <a
                className="button"
                href={drama.url}
                target="_blank"
                rel="noreferrer"
              >
                到原網頁看場次
              </a>
            )}

            <button type="button" className="text-button" onClick={handleDelete}>
              刪除這個演出
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default DramaDetail
