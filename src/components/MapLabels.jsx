import counties from '../data/counties.json'
import { toKilometer } from '../map3d.js'
import { getCountyView, getVenuePlace } from '../places.js'

// 這些縣市和旁邊的縣市很近，所以數量標籤放在靠海的那一邊
const labelSides = {
  新竹市: ' on-left',
  嘉義市: ' on-left',
  臺南市: ' on-left',
  基隆市: ' on-right',
  澎湖縣: ' on-right',
}

// 經緯線的文字：東經寫在台灣上面，北緯寫在台灣右邊
const gridLabels = [
  { name: '119°E', ...toKilometer(25.75, 119) },
  { name: '120°E', ...toKilometer(25.75, 120) },
  { name: '121°E', ...toKilometer(25.75, 121) },
  { name: '122°E', ...toKilometer(25.75, 122) },
  { name: '25°N', ...toKilometer(25, 122.6) },
  { name: '24°N', ...toKilometer(24, 122.6) },
  { name: '23°N', ...toKilometer(23, 122.6) },
  { name: '22°N', ...toKilometer(22, 122.6) },
]

// 地圖上所有的文字
// 這裡只負責寫出文字和它在地圖上的位置（data-x、data-y，單位是公里），
// map/createMap.js 每次畫完 3D，就會把文字移到畫面上對的地方
// 寫在前面的比較重要，重疊的時候會留下前面的
//
// range：地圖現在有多遠，'street' 看得到街道、'far' 看全台灣，中間是 'middle'
// counts：每個縣市有幾部戲
// shownVenues：要標出來的場館，nearId：滑鼠指著的場館
// labels：畫面附近的地名、路名和車站
function MapLabels({
  range,
  layers,
  countyName,
  onlyCounty,
  counts,
  shownVenues,
  playingDramas,
  venueId,
  focusId,
  nearId,
  labels,
  onSelectCounty,
  onSelectVenue,
}) {
  // 每個場館今天演什麼，選到的和有演出的排前面
  // isSelected：是不是選到的場館，選到的才會顯示劇名和場館名稱
  const venueLabels = shownVenues
    .map((venue) => ({
      venue: venue,
      place: getVenuePlace(venue),
      isSelected: venue.id === venueId || venue.id === focusId,
      list: playingDramas.filter((drama) => drama.venueId === venue.id),
    }))
    .sort(
      (a, b) =>
        Number(b.venue.id === venueId) - Number(a.venue.id === venueId) ||
        Number(b.list.length > 0) - Number(a.list.length > 0),
    )

  // 場館文字的樣子
  function getVenueClass({ venue, list, isSelected }) {
    let name = 'map-label venue-label'
    if (list.length > 0) {
      name += ' playing'
    }
    if (venue.id === nearId) {
      name += ' near always'
    }
    if (isSelected) {
      name += ' focus always'
    }
    return name
  }

  return (
    <div className="map-labels">
      {/* 看全台灣時，標出每個縣市有幾部戲 */}
      {Object.keys(counts).map((city) => {
        // 太小的縣市沒有名稱的位置，就放在縣市的中間
        const county = counties.find((item) => item.name === city)
        const center = getCountyView(city)

        return (
          <div
            key={'count-' + city}
            className={'map-label always' + (labelSides[city] ?? '')}
            data-x={county.nameX ?? center.x}
            data-y={county.nameY ?? center.y}
            data-county={city}
            data-ground="0"
            data-city={city}
          >
            <button
              type="button"
              className="marker-title"
              onClick={() => onSelectCounty(city)}
            >
              {/* 手機的地圖比較小，只顯示數量（寫在 App.css） */}
              <span className="count-city">{city} </span>
              {counts[city]} 個
            </button>
          </div>
        )
      })}

      {/* 場館：沒有選的時候只顯示當天有幾部戲，沒有演出就不寫字
          指著它會出現場館名稱，選了才會顯示劇名 */}
      {venueLabels.map((item) => {
        const { venue, place, list, isSelected } = item

        return (
          <div
            key={venue.id}
            className={getVenueClass(item)}
            data-x={place.x}
            data-y={place.y}
            data-county={venue.city}
            data-ground={venue.ground ?? 0}
            data-venue={venue.id}
          >
            <button
              type="button"
              className="marker"
              aria-label={venue.shortName + '，' + list.length + ' 個演出'}
              onClick={() => onSelectVenue(venue.id)}
            >
              {list.length > 0 && (
                <span className="marker-title">
                  {/* 同一天有兩部以上，地圖放不下，也只顯示數量 */}
                  {isSelected && list.length === 1
                    ? list[0].title
                    : list.length + ' 個'}
                </span>
              )}
              {(isSelected || venue.id === nearId) && (
                <span className="marker-name">{venue.shortName}</span>
              )}
              <span className="place"></span>
            </button>
          </div>
        )
      })}

      {/* 地圖上的地名、路名、車站和山，由 map/labels.js 找出來 */}
      {layers.labels &&
        labels
          .filter(
            (label) =>
              !onlyCounty || range === 'street' || label.city === countyName,
          )
          .map((label) => (
            <div
              key={label.kind + '-' + label.name}
              className="map-label"
              data-x={label.x}
              data-y={label.y}
              data-county={label.city}
              data-ground={label.meters}
            >
              <span className={'street-label ' + label.kind}>{label.name}</span>
            </div>
          ))}

      {/* 縣市名稱，太小的縣市沒有 nameX，就不顯示
          數量的標籤裡已經有縣市名稱，所以不用再寫一次 */}
      {layers.names &&
        range !== 'street' &&
        counties
          .filter(
            (county) =>
              county.nameX !== undefined &&
              counts[county.name] === undefined &&
              (!onlyCounty || county.name === countyName),
          )
          .map((county) => (
            <div
              key={'name-' + county.name}
              className="map-label"
              data-x={county.nameX}
              data-y={county.nameY}
              data-county={county.name}
              data-ground="0"
            >
              <span className="county-name">{county.name}</span>
            </div>
          ))}

      {/* 經緯線的文字，只在看全台灣時顯示 */}
      {layers.lines &&
        !countyName &&
        range === 'far' &&
        gridLabels.map((label) => (
          <div
            key={label.name}
            className="map-label"
            data-x={label.x}
            data-y={label.y}
          >
            <span className="grid-label">{label.name}</span>
          </div>
        ))}
    </div>
  )
}

export default MapLabels
