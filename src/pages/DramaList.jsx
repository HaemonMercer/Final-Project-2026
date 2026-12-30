import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getFestival } from '../data/festivals.js'
import venues from '../data/venues.js'
import { isMatch, NO_DAYS, NO_FILTERS } from '../filters.js'
import { formatRange } from '../formatDate.js'
import {
  dateToDay,
  dayToDate,
  getPlayingDramas,
  getWeekend,
} from '../timeline.js'
import Calendar from '../components/Calendar.jsx'
import CalendarView from '../components/CalendarView.jsx'
import FilterSelects from '../components/FilterSelects.jsx'
import ListView from '../components/ListView.jsx'
import VenueMap from '../components/VenueMap.jsx'

// 三種瀏覽的方式，id 會寫在網址裡，例如 /dramas?view=map
const views = [
  { id: 'list', name: '列表' },
  { id: 'map', name: '地圖' },
  { id: 'calendar', name: '日曆' },
]

// 戲劇列表頁：同一批戲可以用列表、地圖、日曆三種方式看
// filters：篩選的條件，放在 App.jsx，三種方式都用同一份
// onChangeFilters：改變一部分的條件
function DramaList({ dramas, toggleWant, filters, onChangeFilters }) {
  const { region, city, type, festival, onlyWant, days } = filters

  // 網址決定現在用哪一種方式看，沒有寫（或寫錯）就是列表
  const [searchParams, setSearchParams] = useSearchParams()
  const urlView = searchParams.get('view')
  const view = views.some((item) => item.id === urlView) ? urlView : 'list'

  // 網址也可以指定場館和日期，例如 /dramas?view=map&venue=wwy&date=2027-02-06
  const urlVenue = venues.find((item) => item.id === searchParams.get('venue'))
  const urlDate = searchParams.get('date')

  // 網址有指定時，就換成網址的條件，再把網址清乾淨
  // 不然看完一部戲再回來，又會變回網址寫的條件
  // 後面的 [] 代表只在打開這一頁時執行一次
  useEffect(() => {
    if (urlVenue || urlDate) {
      onChangeFilters({
        ...NO_FILTERS,
        city: urlVenue ? urlVenue.city : '全部',
        days: urlDate
          ? { start: dateToDay(urlDate), end: dateToDay(urlDate) }
          : NO_DAYS,
      })
      setSearchParams({ view: view }, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 選日期的小日曆有沒有打開
  const [isOpen, setIsOpen] = useState(false)

  const hasDays = days.start !== null
  const hasFilter =
    region !== '全部' ||
    city !== '全部' ||
    type !== '全部' ||
    festival !== '全部' ||
    onlyWant ||
    hasDays

  // 1. 先留下符合地區、縣市、類型、節日和「想看」的戲，全部的條件都要符合
  const matchedDramas = dramas.filter((drama) => isMatch(drama, filters))

  // 2. 選了日期，就只留下那段時間有演出的戲
  const startDate = hasDays ? dayToDate(days.start) : ''
  const endDate = hasDays ? dayToDate(days.end) : ''
  const shownDramas = hasDays
    ? getPlayingDramas(matchedDramas, startDate, endDate)
    : matchedDramas

  // 換一種方式看：把 view 寫進網址；列表是預設的，所以網址不用寫
  function changeView(id) {
    setSearchParams(id === 'list' ? {} : { view: id })
  }

  // 換日期，只選一天時 start 和 end 一樣
  function changeDays(start, end) {
    onChangeFilters({ days: { start: start, end: end } })
  }

  // 換類型
  function changeType(name) {
    onChangeFilters({ type: name })
  }

  // 選節日：日期也換成節日的第一天到最後一天，換到地圖才看得到節目
  function changeFestival(name) {
    const list = dramas.filter((drama) => getFestival(drama) === name)

    // 選「全部」時找不到任何一部，日期就變回還沒選
    if (list.length === 0) {
      onChangeFilters({ festival: name, days: NO_DAYS })
      return
    }

    // '2026-09-04' 這種日期可以直接排順序，排好後第一個最早、最後一個最晚
    const starts = list.map((drama) => drama.startDate).sort()
    const ends = list.map((drama) => drama.endDate).sort()
    onChangeFilters({
      festival: name,
      days: {
        start: dateToDay(starts[0]),
        end: dateToDay(ends[ends.length - 1]),
      },
    })
  }

  // 關掉小日曆之後，回到打開它的按鈕
  function closeCalendar() {
    setIsOpen(false)
    document.getElementById('date-button').focus()
  }

  // 換地區時，原本選的縣市不在新的地區裡，所以要重新選
  function changeRegion(name) {
    onChangeFilters({ region: name, city: '全部' })
  }

  return (
    // 地圖要填滿整個畫面，所以多加 is-map
    <div className={view === 'map' ? 'browse is-map' : 'browse'}>
      {/* 三個按鈕在每一種方式都看得到，位置也一樣 */}
      <div className="view-bar">
        <div className="view-tabs" role="group" aria-label="瀏覽方式">
          {views.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={view === item.id}
              onClick={() => changeView(item.id)}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      {/* 地圖一定要有日期，還沒選就先看這個週末（週末演出最多） */}
      {view === 'map' && (
        <VenueMap
          dramas={dramas}
          toggleWant={toggleWant}
          filters={filters}
          days={hasDays ? days : getWeekend()}
          onChangeFilters={onChangeFilters}
          onChangeFestival={changeFestival}
        />
      )}

      {view !== 'map' && (
        <div className="page">
          <h1>{view === 'list' ? '戲劇列表' : '演出日曆'}</h1>

          {/* 篩選：地區、縣市、類型、節日、日期、想看，排成一排 */}
          <div className="filter-bar">
            <FilterSelects
              region={region}
              city={city}
              type={type}
              festival={festival}
              onChangeRegion={changeRegion}
              onChangeCity={(name) => onChangeFilters({ city: name })}
              onChangeType={changeType}
              onChangeFestival={changeFestival}
            />

            {/* 日曆本身就可以選日期，所以只有列表需要這個按鈕 */}
            {view === 'list' && (
              <div className="date-filter">
                <button
                  type="button"
                  id="date-button"
                  className="chip"
                  aria-pressed={hasDays}
                  aria-expanded={isOpen}
                  onClick={() => setIsOpen(true)}
                >
                  {hasDays
                    ? formatRange({ startDate: startDate, endDate: endDate })
                    : '全部日期'}
                </button>
                {isOpen && (
                  <Calendar
                    dramas={matchedDramas}
                    start={days.start}
                    end={days.end}
                    onChangeDays={changeDays}
                    onClose={closeCalendar}
                  />
                )}
              </div>
            )}

            <button
              type="button"
              className="chip"
              aria-pressed={onlyWant}
              onClick={() => onChangeFilters({ onlyWant: !onlyWant })}
            >
              想看的
            </button>
          </div>

          {/* 找到幾部，有選條件時可以一次清除 */}
          <div className="result-row">
            <span className="muted" aria-live="polite">
              找到 {shownDramas.length} 個演出
            </span>
            {hasFilter && (
              <button
                type="button"
                className="text-button"
                onClick={() => onChangeFilters(NO_FILTERS)}
              >
                清除條件
              </button>
            )}
          </div>

          {/* 沒有符合的戲時，告訴使用者可以怎麼做 */}
          {dramas.length === 0 && (
            <p>
              目前沒有演出，<Link to="/add">新增一個</Link>。
            </p>
          )}
          {view === 'list' && dramas.length > 0 && shownDramas.length === 0 && (
            <p>
              {onlyWant
                ? '沒有符合的演出。按海報右上角的愛心，就能加入想看。'
                : '沒有符合的演出，換一個條件看看。'}
            </p>
          )}

          {view === 'list' && (
            <ListView
              dramas={shownDramas}
              type={type}
              onChangeType={changeType}
              toggleWant={toggleWant}
            />
          )}

          {view === 'calendar' && (
            <CalendarView
              // 換節日時重新開始，日曆才會跳到節日的月份
              key={festival}
              dramas={matchedDramas}
              start={days.start}
              end={days.end}
              onChangeDays={changeDays}
              onShowMap={() => changeView('map')}
              toggleWant={toggleWant}
            />
          )}
        </div>
      )}
    </div>
  )
}

export default DramaList
