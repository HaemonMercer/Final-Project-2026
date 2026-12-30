import venues, { cities } from '../data/venues.js'
import { formatTitles } from '../formatDate.js'
import { getDistance } from '../map3d.js'

// 附近：找出某個場館幾公里內的其他場館
// nearby：從哪個場館開始（venue）、多遠以內（radius）
// playingDramas：符合條件的演出，filterText：現在的條件，例如 '1/16、音樂劇'
function NearbyPanel({
  nearby,
  playingDramas,
  filterText,
  onChangeNearby,
  onFocus,
  onSelectVenue,
}) {
  // 這個場館有哪些符合條件的演出，沒有就是空的文字
  function getTitles(venueId) {
    return formatTitles(
      playingDramas
        .filter((drama) => drama.venueId === venueId)
        .map((drama) => drama.title),
    )
  }

  // 1. 幫每個場館加上距離
  // 2. 只留下範圍以內的，而且不要包含自己
  // 3. 由近排到遠
  const list = venues
    .map((venue) => ({ ...venue, distance: getDistance(nearby.venue, venue) }))
    .filter(
      (venue) =>
        venue.distance <= nearby.radius && venue.id !== nearby.venue.id,
    )
    .sort((a, b) => a.distance - b.distance)

  return (
    <>
      <div>
        <label className="field-name" htmlFor="nearby-venue">
          從哪個場館開始
        </label>
        <select
          id="nearby-venue"
          className="panel-select"
          value={nearby.venue.id}
          onChange={(event) =>
            onChangeNearby({
              ...nearby,
              venue: venues.find((venue) => venue.id === event.target.value),
            })
          }
        >
          {/* 場館很多，用 optgroup 依照縣市分組 */}
          {cities.map((city) => (
            <optgroup key={city} label={city}>
              {venues
                .filter((venue) => venue.city === city)
                .map((venue) => (
                  <option key={venue.id} value={venue.id}>
                    {venue.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div>
        <label className="field-name radius-label" htmlFor="radius">
          多遠以內
          <span className="playing-text">{nearby.radius} 公里</span>
        </label>
        <input
          id="radius"
          type="range"
          min="5"
          max="100"
          step="5"
          value={nearby.radius}
          onChange={(event) =>
            // 輸入框的值是文字，要用 Number() 變成數字
            onChangeNearby({ ...nearby, radius: Number(event.target.value) })
          }
        />
      </div>

      <div>
        <p className="muted" aria-live="polite">
          {list.length === 0
            ? '這個範圍內沒有其他場館，拉遠一點看看。'
            : '找到 ' +
              list.length +
              ' 個場館（直線距離），紅字是符合條件的演出：' +
              filterText}
        </p>
        {list.map((venue) => (
          <button
            key={venue.id}
            type="button"
            className="panel-row distance-row"
            // 滑鼠移到這一列，地圖就標出它的位置
            onMouseEnter={() => onFocus(venue.id)}
            onMouseLeave={() => onFocus(null)}
            onClick={() => onSelectVenue(venue.id)}
          >
            <span>
              <strong>{venue.name}</strong>
              <span className="muted">{venue.city}</span>
              <span className="playing-text">{getTitles(venue.id)}</span>
            </span>
            <strong>{venue.distance.toFixed(1)} 公里</strong>
          </button>
        ))}
      </div>
    </>
  )
}

export default NearbyPanel
