import { formatTitles } from '../formatDate.js'
import venues from '../data/venues.js'
import ModelPicture from './ModelPicture.jsx'

// 縣市資料：列出這個縣市的所有場館，按了就能看場館
// type：選了哪一種類型的戲，沒有選是「全部」
// dateText：選的日期，例如 '1/16' 或 '1/16 – 1/20'
// onlyToday：是不是只列出有演出的場館
function CountyPanel({
  countyName,
  playingDramas,
  type,
  dateText,
  onlyToday,
  onSelectVenue,
}) {
  // 選了類型，文字就要寫清楚，例如「1/16 沒有音樂劇」
  const showName = type === '全部' ? '演出' : type

  // 只留下這個縣市的場館，加上選的日期演出的劇名，有演出的排前面，再來是有模型的
  const countyVenues = venues
    .filter((venue) => venue.city === countyName)
    .map((venue) => ({
      ...venue,
      titles: formatTitles(
        playingDramas
          .filter((drama) => drama.venueId === venue.id)
          .map((drama) => drama.title),
      ),
    }))
    .filter((venue) => !onlyToday || venue.titles !== '')
    .sort(
      (a, b) =>
        Number(b.titles !== '') - Number(a.titles !== '') ||
        Number(b.model !== undefined) - Number(a.model !== undefined),
    )

  return (
    <>
      <div>
        <h2>{countyName}</h2>
        <p className="muted">
          {!onlyToday && countyVenues.length + ' 個演出場館'}
          {onlyToday &&
            (countyVenues.length === 0
              ? dateText + ' 沒有' + showName + '，換個日期看看'
              : dateText +
                ' 有 ' +
                countyVenues.length +
                ' 個場館有' +
                showName)}
        </p>
      </div>

      <div>
        {countyVenues.map((venue) => (
          <button
            key={venue.id}
            type="button"
            className="panel-row"
            onClick={() => onSelectVenue(venue.id)}
          >
            {/* 沒有 3D 模型的場館，就只顯示文字 */}
            {venue.model && (
              <span className="small-model">
                <ModelPicture venue={venue} isSmall />
              </span>
            )}
            <span>
              <strong>{venue.name}</strong>
              {venue.titles ? (
                <span className="playing-text">{venue.titles}</span>
              ) : (
                <span className="muted">
                  {dateText} 沒有{showName}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </>
  )
}

export default CountyPanel
