import venues from '../data/venues.js'
import { formatDays } from '../formatDate.js'
import { getWeekday } from '../timeline.js'
import Poster from './Poster.jsx'

// 選的日期有哪些戲，按了就會飛到那個場館
// startDate、endDate：選的日期，只選一天時兩個一樣
// region、type：選了哪個地區和類型，沒有選是「全部」
function DayPanel({
  startDate,
  endDate,
  playingDramas,
  region,
  type,
  onSelectVenue,
}) {
  const isOneDay = startDate === endDate
  const dayName = isOneDay ? '這天' : '這段時間'

  // 例如「南部這天有 2 個音樂劇」
  const place = region === '全部' ? '' : region
  const typeName = type === '全部' ? '演出' : type

  return (
    <>
      <div>
        <h2>
          {formatDays(startDate, endDate)}
          {isOneDay && '（' + getWeekday(startDate) + '）'}
        </h2>
        <p className="muted" aria-live="polite">
          {playingDramas.length === 0
            ? place +
              dayName +
              '沒有' +
              (type === '全部' ? '演出資料' : type) +
              '，換個日期看看'
            : place + dayName + '有 ' + playingDramas.length + ' 個' + typeName}
        </p>
      </div>

      <div>
        {playingDramas.map((drama) => {
          const venue = venues.find((item) => item.id === drama.venueId)

          return (
            <button
              key={drama.id}
              type="button"
              className="panel-row"
              onClick={() => onSelectVenue(venue.id)}
            >
              <Poster drama={drama} className="small-poster" />
              <span>
                <strong>{drama.title}</strong>
                <span className="muted">
                  {venue.city}・{venue.name}
                </span>
              </span>
            </button>
          )
        })}
      </div>

      {/* 先寫 Shift：有些瀏覽器（Vivaldi、Edge、Opera）把「按住右鍵拖曳」當成滑鼠手勢，
          往左拖會回到上一頁，地圖就不見了 */}
      <p className="map-tip">
        用滾輪可以從全台灣一直放大到街道，中間會出現場館的 3D 模型。按住 Shift
        拖曳（或按住右鍵拖曳），可以旋轉和傾斜。
      </p>
    </>
  )
}

export default DayPanel
