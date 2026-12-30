import { useState } from 'react'
import { isInRegion } from '../data/regions.js'
import venues from '../data/venues.js'
import { formatTitles } from '../formatDate.js'

// 資料表：全部場館的表格，按一列，地圖就會標出它的位置
// region、city：選的地區和縣市，沒有選是「全部」
// dateText：選的日期，onlyToday：是不是只列出有演出的場館
// focusId：目前標出來的場館
function TablePanel({
  playingDramas,
  region,
  city,
  dateText,
  onlyToday,
  focusId,
  onFocus,
  onSelectVenue,
}) {
  // 排序的方式
  const [sortBy, setSortBy] = useState('count')

  // 幫每個場館加上「選的日期演出的劇名」
  const rows = venues.map((venue) => ({
    ...venue,
    titles: playingDramas
      .filter((drama) => drama.venueId === venue.id)
      .map((drama) => drama.title),
  }))

  // 先用 filter 篩選，再用 sort 排序
  const shownRows = rows
    .filter(
      (row) =>
        isInRegion(row.city, region) &&
        (city === '全部' || row.city === city) &&
        (!onlyToday || row.titles.length > 0),
    )
    .sort((a, b) => {
      if (sortBy === 'count') {
        return b.titles.length - a.titles.length // 演出多的在前面
      }
      if (sortBy === 'lat') {
        return b.lat - a.lat // 從北到南
      }
      return a.lng - b.lng // 從西到東
    })

  return (
    <>
      <div className="table-tools">
        <select
          className="panel-select"
          aria-label="排序"
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value)}
        >
          <option value="count">演出多的在前面</option>
          <option value="lat">從北到南</option>
          <option value="lng">從西到東</option>
        </select>

        <span className="muted">{shownRows.length} 個場館</span>
      </div>

      <table className="venue-table">
        <thead>
          <tr>
            <th>場館</th>
            <th>縣市</th>
            <th className="number">緯度</th>
            <th className="number">經度</th>
            <th>{dateText} 的演出</th>
          </tr>
        </thead>
        <tbody>
          {shownRows.map((row) => (
            <tr
              key={row.id}
              className={row.id === focusId ? 'selected' : ''}
              onClick={() => onFocus(row.id)}
            >
              <td>
                <button type="button" className="table-name">
                  {row.name}
                </button>
                {/* 選到的那一列，多一個進入街道的按鈕 */}
                {row.id === focusId && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={(event) => {
                      // 不要讓外面的那一列也收到點擊
                      event.stopPropagation()
                      onSelectVenue(row.id)
                    }}
                  >
                    {row.model ? '看街道' : '看場館'}
                  </button>
                )}
              </td>
              <td>{row.city}</td>
              <td className="number">{row.lat.toFixed(4)}</td>
              <td className="number">{row.lng.toFixed(4)}</td>
              <td className={row.titles.length > 0 ? 'playing-text' : 'muted'}>
                {row.titles.length > 0 ? formatTitles(row.titles) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shownRows.length === 0 && <p>沒有符合的場館，換個日期看看。</p>}
    </>
  )
}

export default TablePanel
